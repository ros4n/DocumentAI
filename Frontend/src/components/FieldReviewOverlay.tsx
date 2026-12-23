import { useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Button } from './ui/button'
import IconButton from './ui/IconButton'
import Segmented from './ui/Segmented'
import Sheet from './ui/sheet'
import { MagnifyingGlassMinus, MagnifyingGlassPlus, Trash } from './icons'
import { FIELD_TYPES } from '../lib/types'
import type { BoundingBox, DetectedField, FieldDetectionResult, FieldType } from '../lib/types'

interface FieldReviewOverlayProps {
  imageDataUrl: string
  detection: FieldDetectionResult
  onConfirm: (fields: DetectedField[]) => void
  onCancel: () => void
}

const TYPE_LABELS: Record<FieldType, string> = {
  text_line: 'Text',
  checkbox: 'Checkbox',
  radio: 'Radio',
  signature: 'Signature',
  date: 'Date',
}

/** Worth a look before filling: a weak guess, or nothing to match on. */
const needsCheck = (f: DetectedField) => f.confidence < 0.5 || !f.label.trim()

type Mode = 'select' | 'draw'
/** Two opposite corners are enough, and unlike eight they leave a thin
 *  field line reachable with a thumb. */
type HandleDir = 'nw' | 'se'
const HANDLE_STYLE: Record<HandleDir, string> = {
  nw: '-left-2.5 -top-2.5',
  se: '-bottom-2.5 -right-2.5',
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const MIN_SIZE = 8

export default function FieldReviewOverlay({
  imageDataUrl,
  detection,
  onConfirm,
  onCancel,
}: FieldReviewOverlayProps) {
  const pw = Math.max(1, detection.pageWidth)
  const ph = Math.max(1, detection.pageHeight)

  const [fields, setFields] = useState<DetectedField[]>(detection.fields)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('select')
  const [zoomed, setZoomed] = useState(false)
  const [drawRect, setDrawRect] = useState<BoundingBox | null>(null)

  const canvasRef = useRef<HTMLDivElement>(null)
  /** A drag ends in a click on the page; that one must not deselect. */
  const draggedRef = useRef(false)
  const dragRef = useRef<
    | { id: string; kind: 'move' | HandleDir; startImg: { x: number; y: number }; startBox: BoundingBox }
    | {
        id: '__draw__'
        kind: 'draw'
        startImg: { x: number; y: number }
        startBox: BoundingBox
        rect: BoundingBox
      }
    | null
  >(null)

  const selected = useMemo(
    () => fields.find((f) => f.id === selectedId) ?? null,
    [fields, selectedId]
  )

  const clientToImg = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return { x: 0, y: 0 }
    return {
      x: clamp(((clientX - rect.left) / rect.width) * pw, 0, pw),
      y: clamp(((clientY - rect.top) / rect.height) * ph, 0, ph),
    }
  }

  const updateSelected = (patch: Partial<DetectedField>) => {
    if (!selectedId) return
    setFields((prev) => prev.map((f) => (f.id === selectedId ? { ...f, ...patch } : f)))
  }

  const removeSelected = () => {
    if (!selectedId) return
    setFields((prev) => prev.filter((f) => f.id !== selectedId))
    setSelectedId(null)
  }

  /* ── Pointer interaction ─────────────────────────────────────────── */

  const beginBoxDrag = (
    e: ReactPointerEvent,
    field: DetectedField,
    kind: 'move' | HandleDir
  ) => {
    e.stopPropagation()
    e.preventDefault()
    try { canvasRef.current?.setPointerCapture(e.pointerId) } catch { /* synthetic / unsupported */ }
    draggedRef.current = true
    dragRef.current = {
      id: field.id,
      kind,
      startImg: clientToImg(e.clientX, e.clientY),
      startBox: { ...field.bbox },
    }
  }

  const onCanvasPointerDown = (e: ReactPointerEvent) => {
    if (mode === 'draw') {
      e.preventDefault()
      try { canvasRef.current?.setPointerCapture(e.pointerId) } catch { /* synthetic / unsupported */ }
      const p = clientToImg(e.clientX, e.clientY)
      const zero = { x: p.x, y: p.y, width: 0, height: 0 }
      dragRef.current = { id: '__draw__', kind: 'draw', startImg: p, startBox: zero, rect: zero }
      setDrawRect(zero)
    }
  }

  const onCanvasPointerMove = (e: ReactPointerEvent) => {
    const d = dragRef.current
    if (!d) return
    const cur = clientToImg(e.clientX, e.clientY)
    const dx = cur.x - d.startImg.x
    const dy = cur.y - d.startImg.y

    if (d.kind === 'draw') {
      const rect = {
        x: Math.min(d.startImg.x, cur.x),
        y: Math.min(d.startImg.y, cur.y),
        width: Math.abs(dx),
        height: Math.abs(dy),
      }
      d.rect = rect
      setDrawRect(rect)
      return
    }

    let { x, y, width, height } = d.startBox
    if (d.kind === 'move') {
      x = clamp(x + dx, 0, pw - width)
      y = clamp(y + dy, 0, ph - height)
    } else {
      if (d.kind.includes('w')) {
        const right = x + width
        const nx = clamp(x + dx, 0, right - MIN_SIZE)
        width = right - nx
        x = nx
      }
      if (d.kind.includes('e')) width = clamp(width + dx, MIN_SIZE, pw - x)
      if (d.kind.includes('n')) {
        const bottom = y + height
        const ny = clamp(y + dy, 0, bottom - MIN_SIZE)
        height = bottom - ny
        y = ny
      }
      if (d.kind.includes('s')) height = clamp(height + dy, MIN_SIZE, ph - y)
    }
    setFields((prev) =>
      prev.map((f) => (f.id === d.id ? { ...f, bbox: { x, y, width, height } } : f))
    )
  }

  const onCanvasPointerUp = () => {
    const d = dragRef.current
    dragRef.current = null
    if (d?.kind === 'draw') {
      const r = d.rect
      if (r.width >= MIN_SIZE * 2 && r.height >= MIN_SIZE) {
        const id = `manual_${Date.now().toString(36)}`
        setFields((prev) => [
          ...prev,
          {
            id,
            label: '',
            fieldType: 'text_line',
            bbox: {
              x: Math.round(r.x),
              y: Math.round(r.y),
              width: Math.round(r.width),
              height: Math.round(r.height),
            },
            confidence: 1,
            source: 'cv',
          },
        ])
        setSelectedId(id)
      }
      draggedRef.current = true
      setDrawRect(null)
      setMode('select')
    }
  }

  const pct = (b: BoundingBox) => ({
    left: `${(b.x / pw) * 100}%`,
    top: `${(b.y / ph) * 100}%`,
    width: `${(b.width / pw) * 100}%`,
    height: `${(b.height / ph) * 100}%`,
  })

  const toCheck = fields.filter(needsCheck).length

  return (
    <Sheet
      full
      title="Check the fields"
      detail={
        fields.length === 0
          ? 'No fields found'
          : `${fields.length} found${toCheck > 0 ? `, ${toCheck} to check` : ''}`
      }
      trailing={
        <IconButton label={zoomed ? 'Zoom out' : 'Zoom in'} onClick={() => setZoomed((z) => !z)}>
          {zoomed ? <MagnifyingGlassMinus size={24} /> : <MagnifyingGlassPlus size={24} />}
        </IconButton>
      }
      onClose={onCancel}
      actions={
        selected ? (
          <div className="flex w-full flex-col gap-2">
            <input
              className="field"
              value={selected.label}
              onChange={(e) => updateSelected({ label: e.target.value })}
              placeholder="Field name, e.g. Date of birth"
              aria-label="Field name"
            />
            <div className="flex items-center gap-2">
              <select
                className="field flex-1"
                value={selected.fieldType}
                onChange={(e) => updateSelected({ fieldType: e.target.value as FieldType })}
                aria-label="Field type"
              >
                {FIELD_TYPES.map((t) => (
                  <option key={t} value={t}>{TYPE_LABELS[t]}</option>
                ))}
              </select>
              <IconButton label="Remove field" className="text-danger" onClick={removeSelected}>
                <Trash size={22} />
              </IconButton>
              <Button onClick={() => setSelectedId(null)}>Done</Button>
            </div>
          </div>
        ) : (
          <Button className="flex-1" onClick={() => onConfirm(fields)} disabled={fields.length === 0}>
            Match to my details
          </Button>
        )
      }
    >
      <Segmented
        label="Editing mode"
        value={mode}
        options={[
          { value: 'select', label: 'Edit fields' },
          { value: 'draw', label: 'Add a field' },
        ]}
        onChange={(m) => {
          setMode(m)
          if (m === 'draw') setSelectedId(null)
        }}
      />
      <p className="my-3 text-sm text-text-muted">
        {mode === 'draw'
          ? 'Drag across the blank space where the answer goes.'
          : 'Tap a box to rename, move or remove it.'}
      </p>

      <div className="overflow-x-auto rounded-xl border border-border bg-white">
        <div
          ref={canvasRef}
          className={`relative select-none ${zoomed ? 'w-[200%]' : 'w-full'} ${mode === 'draw' ? 'touch-none cursor-crosshair' : ''}`}
          onPointerDown={onCanvasPointerDown}
          onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp}
          onPointerCancel={onCanvasPointerUp}
          onClick={() => {
            if (!draggedRef.current) setSelectedId(null)
            draggedRef.current = false
          }}
        >
          <img src={imageDataUrl} alt="Form page" draggable={false} className="pointer-events-none block w-full" />

          {fields.map((f) => {
            const isSel = selectedId === f.id
            const tone = needsCheck(f)
              ? 'border-[#b45309] bg-[#b45309]/15'
              : 'border-[#0e7a65] bg-[#0e7a65]/15'
            return (
              <div
                key={f.id}
                style={pct(f.bbox)}
                onClick={(e) => {
                  if (mode !== 'select') return
                  e.stopPropagation()
                  draggedRef.current = false
                  setSelectedId(f.id)
                }}
                onPointerDown={(e) => {
                  // Only the selected box drags, so the page still scrolls.
                  if (mode === 'select' && isSel) beginBoxDrag(e, f, 'move')
                }}
                className={`absolute rounded-[3px] border-[1.5px] after:absolute after:-inset-1.5 after:content-[''] ${tone} ${
                  mode === 'draw' ? 'pointer-events-none' : ''
                } ${isSel ? 'z-10 touch-none cursor-move outline-2 outline-offset-2 outline-[#0e7a65]' : ''}`}
              >
                {isSel &&
                  (['nw', 'se'] as const).map((h) => (
                    <span
                      key={h}
                      onPointerDown={(e) => beginBoxDrag(e, f, h)}
                      className={`absolute z-10 size-4 touch-none rounded-full border-2 border-white bg-[#0e7a65] after:absolute after:-inset-3 after:content-[''] ${HANDLE_STYLE[h]}`}
                    />
                  ))}
              </div>
            )
          })}

          {drawRect && (
            <div
              style={pct(drawRect)}
              className="pointer-events-none absolute border-2 border-dashed border-[#0e7a65] bg-[#0e7a65]/10"
            />
          )}
        </div>
      </div>

      {(detection.warnings ?? []).some((w) => w.includes('only page 1')) && (
        <p className="mt-3 text-sm text-text-muted">Only the first page of this PDF will be filled.</p>
      )}

      {fields.length > 0 && (
        <ul className="mt-5 divide-y divide-border border-t border-border">
          {fields.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => {
                  setMode('select')
                  setSelectedId(f.id)
                }}
                className="flex min-h-12 w-full items-center gap-3 py-2 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[15px] ${f.label ? '' : 'text-text-muted'}`}>
                    {f.label || 'Unnamed field'}
                  </span>
                  {needsCheck(f) && <span className="block text-sm text-warning">Check this one</span>}
                </span>
                <span className="text-sm text-text-muted">{TYPE_LABELS[f.fieldType]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
