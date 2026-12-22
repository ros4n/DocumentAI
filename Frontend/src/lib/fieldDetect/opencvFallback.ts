/* ============================================================
   Tier 2 — On-device OpenCV.js field detection (WASM, no backend)

   Pass A: horizontal-rule extraction → blank text-line candidates
   Pass B: contours + Hough circles → checkbox / radio candidates
   Pass C: reading-order-aware label pairing against the existing
           Tesseract.js OCR word layout + radio grouping

   Runs entirely in the browser; opencv.js is lazy-loaded only
   when this tier is actually needed (same spirit as Tesseract).
   All math in PIXEL space of the rasterized page image.
   ============================================================ */

import { getOcrWorker } from '../ocr'
import { loadCv, imageToMat, type Cv } from '../opencv'
import type { BoundingBox, DetectedField, FieldDetectionResult } from '../types'

/* eslint-disable @typescript-eslint/no-explicit-any */

interface OcrWord {
  text: string
  x0: number
  y0: number
  x1: number
  y1: number
  confidence: number
}

async function tesseractWords(dataUrl: string): Promise<OcrWord[]> {
  const worker = await getOcrWorker()
  const { data } = await worker.recognize(dataUrl, undefined, { blocks: true })
  const words: OcrWord[] = []
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        for (const word of line.words) {
          const t = word.text.trim()
          // Boxes and rules read as "[]", "|" or "_"; those aren't label text.
          if (word.confidence < 40 || !/[\p{L}\p{N}]/u.test(t)) continue
          words.push({
            text: t,
            x0: word.bbox.x0,
            y0: word.bbox.y0,
            x1: word.bbox.x1,
            y1: word.bbox.y1,
            confidence: word.confidence,
          })
        }
      }
    }
  }
  return words
}

/* ── Geometry helpers ──────────────────────────────────────────────── */

const clampBox = (b: BoundingBox, w: number, h: number): BoundingBox => ({
  x: Math.max(0, Math.round(b.x)),
  y: Math.max(0, Math.round(b.y)),
  width: Math.min(w, Math.round(b.width)),
  height: Math.min(h, Math.round(b.height)),
})

function area(b: BoundingBox): number {
  return b.width * b.height
}

function intersection(a: BoundingBox, b: BoundingBox): BoundingBox {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.width, b.x + b.width)
  const y2 = Math.min(a.y + a.height, b.y + b.height)
  return { x: x1, y: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) }
}

function containsRatio(inner: BoundingBox, outer: BoundingBox): number {
  if (area(outer) === 0) return 0
  return area(intersection(inner, outer)) / area(inner)
}

/* ── Pass A: horizontal rule → text-line candidates ────────────────── */

interface LineSeg {
  x1: number
  y1: number
  x2: number
  y2: number
}

/**
 * Long horizontal strokes, found by keeping only ink that survives an opening
 * with a wide flat kernel. Text never does; ruled lines, and the borders of
 * boxed fields, always do.
 */
function ruleSegments(cv: Cv, bin: any, pageW: number, maxThickness: number): LineSeg[] {
  const mask = new cv.Mat()
  const contours = new cv.MatVector()
  const hierarchy = new cv.Mat()
  // Thickening first lets a slightly tilted line pass a one-pixel-high kernel.
  const thicken = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(1, 3))
  const flat = cv.getStructuringElement(
    cv.MORPH_RECT,
    new cv.Size(Math.max(30, Math.round(pageW * 0.035)), 1)
  )
  const join = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 3))
  try {
    cv.dilate(bin, mask, thicken)
    cv.morphologyEx(mask, mask, cv.MORPH_OPEN, flat)
    cv.dilate(mask, mask, join)
    cv.findContours(mask, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE)
    const segs: LineSeg[] = []
    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i)
      const b = cv.boundingRect(c)
      c.delete()
      if (b.height > maxThickness) continue
      const y = Math.round(b.y + b.height / 2)
      segs.push({ x1: b.x, y1: y, x2: b.x + b.width, y2: y })
    }
    return segs
  } finally {
    mask.delete()
    contours.delete()
    hierarchy.delete()
    thicken.delete()
    flat.delete()
    join.delete()
  }
}

/** Merge pieces of one broken rule. The gap stays small so that two fields
 *  side by side are not joined into one. */
export function mergeRowSegments(segs: LineSeg[], rowTol = 5, gap = 14): LineSeg[] {
  const sorted = [...segs].sort((a, b) => a.y1 - b.y1 || a.x1 - b.x1)
  const rows: LineSeg[][] = []
  for (const s of sorted) {
    const row = rows.find((r) => Math.abs(r[0].y1 - s.y1) <= rowTol)
    if (row) row.push(s)
    else rows.push([s])
  }
  const merged: LineSeg[] = []
  for (const row of rows) {
    row.sort((a, b) => a.x1 - b.x1)
    let current = { ...row[0] }
    for (const next of row.slice(1)) {
      if (next.x1 - current.x2 <= gap) {
        current.x2 = Math.max(current.x2, next.x2)
      } else {
        merged.push(current)
        current = { ...next }
      }
    }
    merged.push(current)
  }
  return merged.filter((s) => s.x2 > s.x1)
}

/* ── Candidate containers ──────────────────────────────────────────── */

interface MarkCandidate {
  bbox: BoundingBox
  kind: 'checkbox' | 'radio'
  shapeScore: number
}

/* ── Pass B: checkbox contours + radio circles ─────────────────────── */

function detectCheckboxes(cv: Cv, bin: any, minSide: number, maxSide: number): MarkCandidate[] {
  const contours = new cv.MatVector()
  const hierarchy = new cv.Mat()
  const approx = new cv.Mat()
  const out: MarkCandidate[] = []
  try {
    cv.findContours(bin, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)
    for (let i = 0; i < contours.size(); i++) {
      const cnt = contours.get(i)
      try {
        const peri = cv.arcLength(cnt, true)
        cv.approxPolyDP(cnt, approx, 0.04 * peri, true)
        const rect = cv.boundingRect(cnt)
        const side = (rect.width + rect.height) / 2
        if (side < minSide || side > maxSide) continue
        const aspect = rect.width / Math.max(1, rect.height)
        if (aspect < 0.7 || aspect > 1.35) continue
        const vertices = approx.rows
        if (vertices !== 4 && vertices !== 5) continue // square-ish outline
        const fillRatio = cv.contourArea(cnt) / Math.max(1, rect.width * rect.height)
        if (fillRatio < 0.55) continue // hollow box outline ≈ perimeter/(w*h) small but area ratio ~0.7-1 for thin border bounding? keep loose
        out.push({
          bbox: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          kind: 'checkbox',
          shapeScore: 1 - Math.min(1, Math.abs(aspect - 1)) * 0.5,
        })
      } finally {
        cnt.delete()
      }
    }
  } finally {
    contours.delete()
    hierarchy.delete()
    approx.delete()
  }
  return out
}

function detectRadios(cv: Cv, gray: any, medianH: number): MarkCandidate[] {
  const circles = new cv.Mat()
  const blurred = new cv.Mat()
  const out: MarkCandidate[] = []
  try {
    cv.GaussianBlur(gray, blurred, new cv.Size(3, 3), 1.2)
    const minR = Math.max(5, Math.round(medianH * 0.25))
    const maxR = Math.max(minR + 3, Math.round(Math.min(30, medianH * 0.9)))
    cv.HoughCircles(
      blurred,
      circles,
      cv.HOUGH_GRADIENT,
      1,
      Math.max(12, medianH),
      100,
      17,
      minR,
      maxR
    )
    for (let i = 0; i < circles.cols; i++) {
      const cx = circles.data32F[i * 3]
      const cy = circles.data32F[i * 3 + 1]
      const r = circles.data32F[i * 3 + 2]
      out.push({
        bbox: { x: cx - r, y: cy - r, width: r * 2, height: r * 2 },
        kind: 'radio',
        shapeScore: 0.8,
      })
    }
  } finally {
    circles.delete()
    blurred.delete()
  }
  return out
}

/* ── Label pairing (Pass C) ────────────────────────────────────────── */

function verticalOverlapRatio(aY0: number, aY1: number, bY0: number, bY1: number): number {
  const ov = Math.min(aY1, bY1) - Math.max(aY0, bY0)
  const denom = Math.max(1, Math.min(aY1 - aY0, bY1 - bY0))
  return Math.max(0, ov) / denom
}

function horizontalOverlapRatio(ax0: number, ax1: number, bx0: number, bx1: number): number {
  const ov = Math.min(ax1, bx1) - Math.max(ax0, bx0)
  const denom = Math.max(1, Math.min(ax1 - ax0, bx1 - bx0))
  return Math.max(0, ov) / denom
}

/** Grow an anchor word into the whole phrase it belongs to, stepping to
 *  neighbours on its row for as long as the gaps look like word spacing. */
function buildLabel(anchor: OcrWord, all: OcrWord[]): { label: string; conf: number } {
  const row = all
    .filter((w) => verticalOverlapRatio(w.y0, w.y1, anchor.y0, anchor.y1) > 0.5)
    .sort((a, b) => a.x0 - b.x0)
  const maxGap = (anchor.y1 - anchor.y0) * 1.2
  let from = row.indexOf(anchor)
  let to = from
  while (from > 0 && row[from].x0 - row[from - 1].x1 <= maxGap) from -= 1
  while (to < row.length - 1 && row[to + 1].x0 - row[to].x1 <= maxGap) to += 1
  const members = row.slice(from, to + 1)
  const label = members
    .map((w) => w.text)
    .join(' ')
    .replace(/^[^\p{L}\p{N}(]+|[^\p{L}\p{N})]+$/gu, '')
    .slice(0, 60)
    .trim()
  const conf = members.reduce((sum, w) => sum + w.confidence, 0) / members.length
  return { label, conf }
}

interface PairResult {
  label: string
  ocrConfidence: number
  proximity: number // 0..1, closer = higher
  priorityHit: boolean // matched the preferred side
}

function pairMarkLabel(mark: BoundingBox, words: OcrWord[]): PairResult | null {
  const mh = mark.height
  const cx = mark.x + mark.width / 2
  const cy = mark.y + mark.height / 2

  const rightWords = words
    .filter((w) => w.x0 >= mark.x + mark.width - 3)
    .filter((w) => verticalOverlapRatio(w.y0, w.y1, cy - mh * 0.9, cy + mh * 0.9) > 0.4)
    .sort((a, b) => a.x0 - b.x0)
  if (rightWords.length > 0 && rightWords[0].x0 - (mark.x + mark.width) < mh * 2.2) {
    const anchor = rightWords[0]
    const p = buildLabel(anchor, words)
    return { label: p.label, ocrConfidence: p.conf, proximity: 0.95, priorityHit: true }
  }

  const aboveWords = words
    .filter((w) => w.y1 <= mark.y + mh * 0.4)
    .filter((w) => horizontalOverlapRatio(w.x0, w.x1, cx - mh, cx + mh) > 0.25)
    .sort((a, b) => mark.y - a.y1 - (mark.y - b.y1))
  if (aboveWords.length > 0 && mark.y - aboveWords[0].y1 < mh * 3.2) {
    const anchor = aboveWords[0]
    const p = buildLabel(anchor, words)
    return { label: p.label, ocrConfidence: p.conf, proximity: 0.75, priorityHit: false }
  }

  const leftWords = words
    .filter((w) => w.x1 <= mark.x + 3)
    .filter((w) => verticalOverlapRatio(w.y0, w.y1, cy - mh * 0.9, cy + mh * 0.9) > 0.4)
    .sort((a, b) => b.x1 - a.x1)
  if (leftWords.length > 0 && mark.x - leftWords[0].x1 < mh * 2.2) {
    const anchor = leftWords[0]
    const p = buildLabel(anchor, words)
    return { label: p.label, ocrConfidence: p.conf, proximity: 0.7, priorityHit: false }
  }

  return null
}

/**
 * Label for a blank line: the phrase before it on the same row, else the
 * nearest one above, else one printed under the line ("Signature", "Date").
 * A phrase on the far side of another rule belongs to that rule.
 */
function pairTextLineLabel(
  box: BoundingBox,
  words: OcrWord[],
  rules: LineSeg[],
  textH: number
): PairResult | null {
  const bottom = box.y + box.height
  const right = box.x + box.width

  const left = words
    .filter((w) => w.x1 <= box.x + textH * 0.5)
    .filter((w) => verticalOverlapRatio(w.y0, w.y1, box.y, bottom + textH * 0.3) > 0.45)
    .sort((a, b) => b.x1 - a.x1)[0]
  if (left && box.x - left.x1 < textH * 14) {
    // Another blank between the phrase and this one already owns it.
    const taken = rules.some(
      (r) => r.x1 > left.x1 - textH && r.x2 <= box.x && Math.abs(r.y1 - bottom) < textH
    )
    if (!taken) {
      const p = buildLabel(left, words)
      return { label: p.label, ocrConfidence: p.conf, proximity: 0.9, priorityHit: true }
    }
  }

  const crossesRule = (y0: number, y1: number) =>
    rules.some(
      (r) => r.y1 > y0 && r.y1 < y1 && horizontalOverlapRatio(r.x1, r.x2, box.x, right) > 0.3
    )
  const inColumn = words.filter((w) => {
    const mid = (w.x0 + w.x1) / 2
    return mid >= box.x - textH && mid <= right
  })

  const above = inColumn.filter(
    (w) => w.y1 <= box.y + textH * 0.6 && box.y - w.y1 < textH * 3.5 && !crossesRule(w.y1, box.y)
  )
  if (above.length > 0) {
    const nearest = Math.max(...above.map((w) => w.y1))
    const anchor = above
      .filter((w) => nearest - w.y1 < textH * 0.6)
      .sort((a, b) => a.x0 - b.x0)[0]
    const p = buildLabel(anchor, words)
    return { label: p.label, ocrConfidence: p.conf, proximity: 0.85, priorityHit: true }
  }

  const below = inColumn
    .filter((w) => w.y0 >= bottom && w.y0 - bottom < textH * 1.2)
    .sort((a, b) => a.x0 - b.x0)[0]
  if (below) {
    const p = buildLabel(below, words)
    return { label: p.label, ocrConfidence: p.conf, proximity: 0.6, priorityHit: false }
  }
  return null
}

/**
 * The writable part of a ruled line. Returns null when print already sits on
 * it: an underlined heading, a table row with text, or an answered field.
 */
function writableBox(box: BoundingBox, words: OcrWord[]): BoundingBox | null {
  const right = box.x + box.width
  const onLine = words.filter(
    (w) =>
      verticalOverlapRatio(w.y0, w.y1, box.y, box.y + box.height) > 0.5 &&
      w.x1 > box.x + 4 &&
      w.x0 < right - 4
  )
  if (onLine.length === 0) return box
  // A rule that also runs under its own label: write after the label.
  const start = Math.max(...onLine.map((w) => w.x1)) + box.height * 0.3
  if (start > box.x + box.width * 0.5) return null
  return { ...box, x: start, width: right - start }
}

/* ── Radio grouping ────────────────────────────────────────────────── */

function groupRadios(radios: DetectedField[]): void {
  type Cluster = { fields: DetectedField[] }
  const clusters: Cluster[] = []
  for (const f of radios) {
    const best = clusters.find((c) =>
      c.fields.some((g) => {
        const sizeDiff =
          Math.abs(g.bbox.width - f.bbox.width) / Math.max(g.bbox.width, f.bbox.width)
        if (sizeDiff > 0.45) return false
        const gcx = g.bbox.x + g.bbox.width / 2
        const fcx = f.bbox.x + f.bbox.width / 2
        const gcy = g.bbox.y + g.bbox.height / 2
        const fcy = f.bbox.y + f.bbox.height / 2
        const alignedV = Math.abs(gcx - fcx) < f.bbox.width * 1.2
        const alignedH = Math.abs(gcy - fcy) < f.bbox.height * 0.8
        const dist = Math.hypot(gcx - fcx, gcy - fcy)
        return dist < 160 && (alignedV || alignedH)
      })
    )
    if (best) best.fields.push(f)
    else clusters.push({ fields: [f] })
  }
  clusters.forEach((c, i) => {
    if (c.fields.length < 2) return
    const gid = `group_cv_${i}`
    for (const f of c.fields) f.groupId = gid
  })
}

/* ── Main entry ────────────────────────────────────────────────────── */

/** Cap on the CV working resolution. Hough transforms and contour scans
 *  are O(area) in WASM — running them on full-res camera photos (12 MP)
 *  takes minutes; everything runs fine at ≤1400 px and coordinates are
 *  mapped back to source pixels afterwards. */
const WORK_MAX_SIDE = 1400

export async function detectFieldsViaOpenCV(
  dataUrl: string,
  pageWidth: number,
  pageHeight: number,
  onStage?: (message: string) => void
): Promise<FieldDetectionResult> {
  const warnings: string[] = []
  if (pageWidth > 0 && pageHeight > 0) {
    warnings.push('Backend detection unavailable — using on-device shape analysis')
  }
  const cv = await loadCv(onStage)

  // Downscaled workspace — all OpenCV passes run here
  const { mat: src, width: W, height: H } = await imageToMat(cv, dataUrl, WORK_MAX_SIDE)
  const scale = pageWidth > 0 ? W / pageWidth : 1
  const gray = new cv.Mat()
  const binLines = new cv.Mat()
  const binShapes = new cv.Mat()
  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)
    // Ink-white threshold for line extraction and contour work
    cv.adaptiveThreshold(gray, binLines, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 21, 12)
    cv.adaptiveThreshold(gray, binShapes, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 15, 6)

    /* ---- OCR layout first: everything pairs against it ---- */
    // Tesseract runs on the FULL-RESOLUTION image for best accuracy;
    // its word boxes are then scaled into the workspace.
    onStage?.('Reading page text (on-device OCR)…')
    const rawWords = await tesseractWords(dataUrl)
    // Defensive bounds check — guards against decoder/EXIF divergence where
    // Tesseract's reported boxes wouldn't match our workspace scaling
    const words = rawWords
      .map((w) => ({
        ...w,
        x0: w.x0 * scale,
        y0: w.y0 * scale,
        x1: w.x1 * scale,
        y1: w.y1 * scale,
      }))
      .filter(
        (w) =>
          w.x0 >= -2 && w.y0 >= -2 && w.x1 <= W + 4 && w.y1 <= H + 4
      )
    const heights = words.map((w) => w.y1 - w.y0).sort((a, b) => a - b)
    const medianH = heights.length > 0 ? heights[Math.floor(heights.length / 2)] : 22
    const estTextH = Math.min(48, Math.max(12, medianH))

    /* ---- Pass A + B ---- */
    onStage?.('Analyzing page shapes…')
    const segs = mergeRowSegments(ruleSegments(cv, binLines, W, estTextH)).filter(
      (s) => s.x2 - s.x1 < W * 0.92 && s.y1 < H - 8 && s.y1 > 8
    )
    // Handwriting-sized room above the rule, clear of the rule itself.
    const boxH = Math.round(estTextH * 1.4)
    const textCandidates: Array<{ bbox: BoundingBox }> = segs.flatMap((s) => {
      const full = clampBox(
        { x: s.x1, y: s.y1 - 3 - boxH, width: s.x2 - s.x1, height: boxH },
        W,
        H
      )
      const bbox = writableBox(full, words)
      return bbox ? [{ bbox }] : []
    })

    /* ---- Pass B: marks ---- */
    const minSide = Math.max(9, Math.round(estTextH * 0.5))
    const maxSide = Math.max(24, Math.round(estTextH * 1.9))
    let marks: MarkCandidate[] = [
      ...detectCheckboxes(cv, binShapes, minSide, maxSide),
      ...detectRadios(cv, gray, estTextH),
    ]

    // Drop candidates nested inside another accepted candidate (>70% contained)
    marks.sort((a, b) => area(b.bbox) - area(a.bbox))
    const keptMarks: MarkCandidate[] = []
    for (const m of marks) {
      const nested = keptMarks.some((k) => containsRatio(m.bbox, k.bbox) > 0.7)
      if (!nested) keptMarks.push(m)
    }
    marks = keptMarks

    // Drop "checkboxes" that are actually glyphs: heavy overlap with a
    // multi-character OCR word bbox means it's probably an 'o' or '0'.
    marks = marks.filter((m) => {
      const overlappingWord = words.find(
        (w) => w.text.replace(/\W/g, '').length > 1 && containsRatio(m.bbox, { x: w.x0, y: w.y0, width: w.x1 - w.x0, height: w.y1 - w.y0 }) > 0.55
      )
      return !overlappingWord
    })

    // A mark sitting inside a text-line candidate means that candidate is
    // actually the answer row of that mark — drop the text candidate.
    const filteredText = textCandidates.filter(
      (t) => !marks.some((m) => containsRatio(m.bbox, t.bbox) > 0.15)
    )

    /* ---- Assemble DetectedFields with Pass C pairing ---- */
    // Workspace boxes are mapped back to SOURCE pixel space (÷ scale) so
    // every tier emits coordinates in the same space as the page image.
    const toSourceBox = (b: BoundingBox): BoundingBox =>
      clampBox(
        {
          x: b.x / scale,
          y: b.y / scale,
          width: b.width / scale,
          height: b.height / scale,
        },
        pageWidth || W,
        pageHeight || H
      )

    const fields: DetectedField[] = []
    let index = 0
    const lowConfidence: string[] = []

    for (const t of filteredText) {
      const pair = pairTextLineLabel(t.bbox, words, segs, estTextH)
      const label = pair?.label ?? ''
      let confidence = 0.5 + (pair ? 0.25 : 0) + (pair?.priorityHit ? 0.1 : 0)
      if (!label) confidence *= 0.5
      fields.push({
        id: `field_${index++}`,
        label,
        fieldType: /\b(signature|signed|sign here)\b/i.test(label)
          ? 'signature'
          : /\b(date|dob|expir\w*)\b/i.test(label)
            ? 'date'
            : 'text_line',
        bbox: toSourceBox(t.bbox),
        confidence,
        source: 'cv',
      })
    }

    for (const m of marks) {
      const pair = pairMarkLabel(m.bbox, words)
      // Round shapes with nothing beside them are nearly always letters or logos.
      if (m.kind === 'radio' && !pair?.label) continue
      let confidence =
        m.shapeScore * 0.4 +
        (pair ? 0.3 : 0) +
        (pair?.priorityHit ? 0.15 : 0) +
        Math.min(0.15, ((pair?.ocrConfidence ?? 0) / 100) * 0.15)
      if (!pair || !pair.label) confidence *= 0.5
      const field: DetectedField = {
        id: `field_${index++}`,
        label: pair?.label ?? '',
        fieldType: m.kind,
        bbox: toSourceBox(m.bbox),
        confidence: Math.min(0.9, confidence),
        source: 'cv',
      }
      fields.push(field)
    }

    // Top to bottom, then left to right, so the lists follow the page.
    const rowOf = (f: DetectedField) => Math.round((f.bbox.y + f.bbox.height) / (boxH / scale))
    fields.sort((a, b) => rowOf(a) - rowOf(b) || a.bbox.x - b.bbox.x)

    groupRadios(fields.filter((f) => f.fieldType === 'radio'))

    for (const f of fields) {
      if (!f.label) {
        lowConfidence.push(f.id)
      }
    }
    if (lowConfidence.length > 0) {
      warnings.push(
        `${lowConfidence.length} field(s) had no adjacent label and need manual review`
      )
    }
    const weak = fields.filter((f) => f.confidence < 0.5).length
    if (weak > 0) warnings.push(`${weak} field(s) below 0.5 confidence — review before filling`)
    if (words.length < 5) {
      warnings.push('Very little text detected — the photo may be low-light or skewed')
    }

    return {
      pageWidth: pageWidth > 0 ? pageWidth : W,
      pageHeight: pageHeight > 0 ? pageHeight : H,
      fields,
      tierUsed: 'cv',
      warnings,
    }
  } finally {
    src.delete()
    gray.delete()
    binLines.delete()
    binShapes.delete()
  }
}
