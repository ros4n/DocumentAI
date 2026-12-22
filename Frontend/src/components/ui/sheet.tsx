import { useRef } from 'react'
import type { PointerEvent, ReactNode } from 'react'
import { Dialog } from 'radix-ui'

import { useBackHandler } from '../../hooks/useBackHandler'
import { X } from '../icons'
import IconButton from './IconButton'

interface SheetProps {
  title: string
  /** Shown under the title. */
  detail?: ReactNode
  /** Cover the whole screen (editing tasks) instead of rising from the bottom. */
  full?: boolean
  /** Extra control beside the close button. */
  trailing?: ReactNode
  /** Pinned below the scrolling body. */
  actions?: ReactNode
  onClose: () => void
  children: ReactNode
}

const DISMISS_PX = 110

/** The app's one modal surface. Closes on Back, Escape, scrim tap, the X, and
 *  (bottom sheets) a downward drag on the header. */
export default function Sheet({
  title,
  detail,
  full = false,
  trailing,
  actions,
  onClose,
  children,
}: SheetProps) {
  useBackHandler(true, onClose)

  const contentRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; t: number } | null>(null)

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (full || (e.target as HTMLElement).closest('button, input')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { y: e.clientY, t: e.timeStamp }
  }
  const onMove = (e: PointerEvent) => {
    const el = contentRef.current
    if (!drag.current || !el) return
    el.style.transition = 'none'
    el.style.transform = `translateY(${Math.max(0, e.clientY - drag.current.y)}px)`
  }
  const onUp = (e: PointerEvent) => {
    const el = contentRef.current
    const start = drag.current
    drag.current = null
    if (!start || !el) return
    const dy = e.clientY - start.y
    const flick = dy > 24 && dy / Math.max(1, e.timeStamp - start.t) > 0.6
    if (e.type === 'pointerup' && (dy > DISMISS_PX || flick)) {
      onClose()
      return
    }
    el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
    el.style.transform = ''
  }

  return (
    <Dialog.Root open onOpenChange={(o) => { if (!o) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          ref={contentRef}
          aria-describedby={undefined}
          className={`sheet ${full ? 'sheet-full' : ''}`}
          // Focusing the first field would throw the keyboard over the sheet.
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            contentRef.current?.focus()
          }}
          // Snackbars sit outside the sheet; tapping one must not dismiss it.
          onInteractOutside={(e) => {
            if ((e.target as HTMLElement | null)?.closest?.('[data-sonner-toaster]')) e.preventDefault()
          }}
        >
          <div
            className={`shrink-0 ${full ? '' : 'touch-none'}`}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            {!full && (
              <div className="mx-auto mt-2.5 h-1 w-8 rounded-full bg-border-strong sm:hidden" aria-hidden />
            )}
            <div className="flex items-start gap-1 py-2 pl-5 pr-2">
              <div className="min-w-0 flex-1 py-2.5">
                <Dialog.Title className="truncate text-xl font-semibold leading-7">{title}</Dialog.Title>
                {detail && <div className="mt-0.5 text-sm text-text-muted">{detail}</div>}
              </div>
              {trailing}
              <IconButton label="Close" onClick={onClose}>
                <X size={22} />
              </IconButton>
            </div>
          </div>
          <div className="sheet-body">{children}</div>
          {actions && <div className="sheet-actions">{actions}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
