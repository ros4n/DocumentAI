import { useEffect, useRef, useState } from 'react'
import { Button } from './ui/button'
import Sheet from './ui/sheet'

interface CropImageProps {
  src: string
  onCancel: () => void
  onCrop: (dataUrl: string) => void
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se'

const HANDLES: DragMode[] = ['nw', 'ne', 'sw', 'se']
const HANDLE_POS: Record<Exclude<DragMode, 'move'>, string> = {
  nw: '-left-[11px] -top-[11px]',
  ne: '-right-[11px] -top-[11px]',
  sw: '-bottom-[11px] -left-[11px]',
  se: '-bottom-[11px] -right-[11px]',
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export default function CropImage({ src, onCancel, onCrop }: CropImageProps) {
  const imgRef = useRef<HTMLImageElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<{ w: number; h: number; scale: number } | null>(null)
  const [box, setBox] = useState<Box | null>(null)
  const dragRef = useRef<{ mode: DragMode; startX: number; startY: number; box: Box } | null>(null)

  // Runs from the image's onLoad: the sheet mounts its content after this
  // component's own effects, so refs are still empty there.
  const fit = () => {
    const img = imgRef.current
    const area = areaRef.current
    if (!img?.naturalWidth || !area) return
    const scale = Math.min(
      1,
      Math.max(40, area.clientWidth - 24) / img.naturalWidth,
      Math.max(40, area.clientHeight - 24) / img.naturalHeight
    )
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))
    setView({ w, h, scale })
    // Keep the same selection when the screen rotates or resizes.
    setBox((prev) => {
      if (!prev || !view) return { x: w * 0.05, y: h * 0.05, w: w * 0.9, h: h * 0.9 }
      const k = scale / view.scale
      return { x: prev.x * k, y: prev.y * k, w: prev.w * k, h: prev.h * k }
    })
  }

  useEffect(() => {
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  })

  const onPointerDown = (e: React.PointerEvent, mode: DragMode) => {
    e.preventDefault()
    const area = areaRef.current
    if (!area || !box) return
    area.setPointerCapture(e.pointerId)
    dragRef.current = { mode, startX: e.clientX, startY: e.clientY, box: { ...box } }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current
    if (!d || !view) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    let { x, y, w, h } = d.box
    const min = 48
    if (d.mode === 'move') {
      x = clamp(x + dx, 0, view.w - w)
      y = clamp(y + dy, 0, view.h - h)
    } else {
      if (d.mode.includes('w')) {
        const nx = clamp(x + dx, 0, x + w - min)
        w += x - nx
        x = nx
      }
      if (d.mode.includes('e')) w = clamp(w + dx, min, view.w - x)
      if (d.mode.includes('n')) {
        const ny = clamp(y + dy, 0, y + h - min)
        h += y - ny
        y = ny
      }
      if (d.mode.includes('s')) h = clamp(h + dy, min, view.h - y)
    }
    setBox({ x, y, w, h })
  }

  const endDrag = () => {
    dragRef.current = null
  }

  const apply = () => {
    const img = imgRef.current
    if (!img || !view || !box) return
    const sx = Math.round(box.x / view.scale)
    const sy = Math.round(box.y / view.scale)
    const sw = Math.max(1, Math.round(box.w / view.scale))
    const sh = Math.max(1, Math.round(box.h / view.scale))
    const canvas = document.createElement('canvas')
    canvas.width = sw
    canvas.height = sh
    canvas.getContext('2d')!.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
    onCrop(canvas.toDataURL('image/jpeg', 0.92))
  }

  const reset = () => {
    if (view) setBox({ x: 0, y: 0, w: view.w, h: view.h })
  }

  return (
    <Sheet
      full
      title="Crop"
      onClose={onCancel}
      actions={
        <>
          <Button variant="outline" className="flex-1" onClick={reset}>Whole page</Button>
          <Button className="flex-1" onClick={apply}>Crop</Button>
        </>
      }
    >
        <div
          ref={areaRef}
          className="relative flex h-full min-h-64 touch-none select-none items-center justify-center"
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <div className="relative overflow-visible" style={view ? { width: view.w, height: view.h } : undefined}>
          <img
            ref={imgRef}
            src={src}
            alt="Crop preview"
            onLoad={fit}
            className="block max-w-none"
            style={view ? { width: view.w, height: view.h } : undefined}
            draggable={false}
          />
          {view && box && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-black/55"
              style={{
                clipPath: `path(evenodd, 'M0 0H${view.w}V${view.h}H0Z M${box.x} ${box.y}H${box.x + box.w}V${box.y + box.h}H${box.x}Z')`,
              }}
            />
          )}
          {view && box && (
            <div
              className="absolute cursor-move touch-none border-2 border-accent"
              style={{ left: box.x, top: box.y, width: box.w, height: box.h, outline: '1px solid #fff' }}
              onPointerDown={(e) => onPointerDown(e, 'move')}
            >
              {HANDLES.map((corner) => (
                <div
                  key={corner}
                  className={`absolute size-[22px] touch-none rounded-full border-2 border-white bg-accent after:absolute after:-inset-3.5 after:content-[''] ${HANDLE_POS[corner as Exclude<DragMode, 'move'>]}`}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    onPointerDown(e, corner)
                  }}
                />
              ))}
            </div>
          )}
          </div>
        </div>
    </Sheet>
  )
}
