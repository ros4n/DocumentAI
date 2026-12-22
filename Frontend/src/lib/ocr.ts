import type { Worker } from 'tesseract.js'

import { apiOcr, getSession } from './api'

const SERVER_KEY = 'snappy:ocrServerUrl'
const SERVER_KEY_STORAGE = 'snappy:ocrServerKey'
const SERVER_MODEL = 'Unlimited-OCR'

export interface OcrResult {
  text: string
  engine: 'server' | 'backend' | 'on-device'
  pages: number
  serverError?: string
}

let workerPromise: Promise<Worker> | null = null

/** Shared rasterization scale for PDF pages — all detection tiers and the
 *  renderer use this so pixel coordinates stay consistent across the app. */
export const RASTER_SCALE = 2

async function loadPdfJs() {
  const pdfjsLib = await import('pdfjs-dist')
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString()
  return pdfjsLib
}

async function openPdf(file: File | Blob) {
  const pdfjsLib = await loadPdfJs()
  try {
    return await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise
  } catch (err) {
    throw new Error(
      (err as Error).name === 'PasswordException'
        ? 'This PDF is password-protected. Remove the password and try again.'
        : "This PDF couldn't be opened. It may be damaged."
    )
  }
}

export interface RasterizedPage {
  dataUrl: string
  width: number
  height: number
}

/**
 * Rasterize PDF pages to JPEG data URLs with PDF.js. Shared by text OCR,
 * field detection (Tier 1/2), and preview generation.
 */
export async function rasterizePdfPages(
  file: File | Blob,
  onProgress?: (page: number, total: number) => void,
  opts?: { maxPages?: number }
): Promise<RasterizedPage[]> {
  const doc = await openPdf(file)
  const limit = Math.min(doc.numPages, opts?.maxPages ?? doc.numPages)
  const pages: RasterizedPage[] = []
  for (let i = 1; i <= limit; i++) {
    onProgress?.(i, doc.numPages)
    const page = await doc.getPage(i)
    const viewport = page.getViewport({ scale: RASTER_SCALE })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, viewport }).promise
    pages.push({
      dataUrl: canvas.toDataURL('image/jpeg', 0.9),
      width: Math.round(viewport.width),
      height: Math.round(viewport.height),
    })
  }
  return pages
}

export async function getPdfPageCount(file: File | Blob): Promise<number> {
  const doc = await openPdf(file)
  return doc.numPages
}

export function getServerUrl(): string {
  try {
    return localStorage.getItem(SERVER_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setServerUrl(url: string): void {
  try {
    localStorage.setItem(SERVER_KEY, url.trim().replace(/\/+$/, ''))
  } catch {
    /* storage unavailable */
  }
}

export function getServerKey(): string {
  try {
    return localStorage.getItem(SERVER_KEY_STORAGE) ?? ''
  } catch {
    return ''
  }
}

export function setServerKey(key: string): void {
  try {
    localStorage.setItem(SERVER_KEY_STORAGE, key.trim())
  } catch {
    /* storage unavailable */
  }
}

export function serverConfigured(): boolean {
  return getServerUrl().length > 0
}

export function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = import('tesseract.js').then(({ createWorker }) =>
      createWorker('eng')
    )
    // Don't cache a failed download, or every later scan fails too.
    workerPromise.catch(() => {
      workerPromise = null
    })
  }
  return workerPromise
}

function toDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Could not read the file'))
    reader.readAsDataURL(file)
  })
}

function dataUrlToFile(dataUrl: string, name: string): File {
  const [meta, b64] = dataUrl.split(',')
  const mime = (meta.match(/data:(.*?);/) ?? [])[1] ?? 'image/jpeg'
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new File([bytes], name, { type: mime })
}

export { dataUrlToFile }

async function recognizeLocal(image: string): Promise<string> {
  const worker = await getOcrWorker()
  const { data } = await worker.recognize(image)
  return data.text.trim()
}

export function stripGroundingMarkers(raw: string): string {
  return raw
    .replace(/<\|ref\|>[^]*?<\|\/ref\|>/g, '')
    .replace(/<\|det\|>[^]*?<\|\/det\|>/g, '')
    .replace(/<PAGE>/g, '\n\n')
    .replace(/[^\S\n]*\[-?\d+, -?\d+, -?\d+, -?\d+\]/g, '')
    .trim()
}

export async function serverRecognize(
  images: string[],
  instruction = ' document parsing.',
  maxTokens = 8192
): Promise<string> {
  const base = getServerUrl()
  const endpoint = base.endsWith('/v1') ? base : `${base}/v1`
  const windowSize = images.length > 1 ? 1024 : 128
  const apiKey = getServerKey()
  const res = await fetch(`${endpoint}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model: SERVER_MODEL,
      messages: [
        {
          role: 'user',
          content: [
            ...images.map((img) => ({
              type: 'image_url',
              image_url: { url: img },
            })),
            { type: 'text', text: instruction },
          ],
        },
      ],
      max_tokens: maxTokens,
      temperature: 0,
      skip_special_tokens: false,
      ngram_size: 35,
      window_size: windowSize,
      custom_params: {
        ngram_size: 35,
        window_size: windowSize,
      },
    }),
  })
  if (!res.ok) {
    throw new Error(`OCR server error (HTTP ${res.status})`)
  }
  const data = await res.json()
  const out: unknown = data?.choices?.[0]?.message?.content
  if (typeof out !== 'string' || out.length === 0) {
    throw new Error('OCR server returned no text')
  }
  return out.trim()
}

/** Tests the values passed in, which may not be saved yet. */
export async function testOcrServer(url: string, key: string): Promise<string> {
  const base = url.trim().replace(/\/+$/, '')
  const endpoint = base.endsWith('/v1') ? base : `${base}/v1`
  const apiKey = key.trim()
  const res = await fetch(`${endpoint}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model: SERVER_MODEL,
      messages: [{ role: 'user', content: 'Reply with the single word: OK' }],
      max_tokens: 10,
      temperature: 0,
    }),
  })
  if (!res.ok) {
    let detail = ''
    try {
      const data = await res.json()
      const errMsg: unknown = data?.error?.message
      if (typeof errMsg === 'string') detail = ` — ${errMsg}`
    } catch {
      /* no response body */
    }
    throw new Error(`OCR server error (HTTP ${res.status}${detail})`)
  }
  const data = await res.json()
  const out: unknown = data?.choices?.[0]?.message?.content
  if (typeof out !== 'string' || out.length === 0) {
    throw new Error('OCR server returned no response')
  }
  return out.trim()
}

export async function extractTextFromImage(
  image: string | File
): Promise<OcrResult> {
  const dataUrl = typeof image === 'string' ? image : await toDataUrl(image)
  const file = typeof image === 'string' ? dataUrlToFile(dataUrl, 'scan.jpg') : image
  const errors: string[] = []

  const session = getSession()
  if (session) {
    try {
      const result = await apiOcr(session.token, file)
      return { text: result.text.trim(), engine: 'backend', pages: result.pages }
    } catch (err) {
      errors.push(`API: ${(err as Error).message}`)
    }
  }

  if (serverConfigured()) {
    try {
      const raw = await serverRecognize([dataUrl])
      const text = stripGroundingMarkers(raw)
      return { text, engine: 'server', pages: 1 }
    } catch (err) {
      errors.push((err as Error).message)
    }
  }

  const text = await recognizeLocal(dataUrl)
  return { text, engine: 'on-device', pages: 1, serverError: errors.join(' · ') || undefined }
}

export async function extractTextFromPdf(
  file: File,
  onProgress?: (page: number, total: number) => void
): Promise<OcrResult> {
  const errors: string[] = []
  const session = getSession()
  if (session) {
    try {
      const result = await apiOcr(session.token, file)
      const text = result.text.replace(/^--- PAGE (\d+) ---$/gm, 'Page $1').trim()
      return { text, engine: 'backend', pages: result.pages }
    } catch (err) {
      errors.push(`API: ${(err as Error).message}`)
    }
  }

  const rendered = await rasterizePdfPages(file, onProgress)
  const pages = rendered.map((p) => p.dataUrl)
  const total = pages.length

  const renderLocal = async (): Promise<string> => {
    let text = ''
    for (let i = 0; i < pages.length; i++) {
      onProgress?.(i + 1, total)
      text += `Page ${i + 1}\n${await recognizeLocal(pages[i])}\n\n`
    }
    return text.trim()
  }

  if (serverConfigured()) {
    try {
      const raw = await serverRecognize(pages)
      let text = stripGroundingMarkers(raw)
      text = text.replace(/--- PAGE (\d+) ---/g, '')
      return { text, engine: 'server', pages: total }
    } catch (err) {
      errors.push((err as Error).message)
    }
  }

  const text = await renderLocal()
  return { text, engine: 'on-device', pages: total, serverError: errors.join(' · ') || undefined }
}

export async function getPdfFirstPage(file: File): Promise<string> {
  const [first] = await rasterizePdfPages(file, undefined, { maxPages: 1 })
  return first.dataUrl
}
