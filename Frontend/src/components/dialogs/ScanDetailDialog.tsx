import { useState } from 'react'
import { Button } from '../ui/button'
import IconButton from '../ui/IconButton'
import Menu from '../ui/Menu'
import Sheet from '../ui/sheet'
import CompareSlider from '../CompareSlider'
import { DotsThreeVertical } from '../icons'
import { dayLabel, defaultScanName, fmtDate, fmtTime } from '../../lib/scanFormat'
import { copyText, fileBase, saveImage, savePdf, shareImage } from '../../lib/exportFile'
import type { ScanRecord } from '../../lib/api'

interface ScanDetailDialogProps {
  scan: ScanRecord
  onRename: (id: number, name: string) => void
  onDelete: (scan: ScanRecord) => void
  onClose: () => void
  onInspect: () => void
}

export default function ScanDetailDialog({ scan, onRename, onDelete, onClose, onInspect }: ScanDetailDialogProps) {
  const name = scan.name || defaultScanName(scan.created_at)
  const [draft, setDraft] = useState<string | null>(null)
  const image = scan.filled_image || scan.preview_image
  const base = fileBase(name)
  const day = dayLabel(scan.created_at)
  const when = `${day === 'Last 7 days' ? fmtDate(scan.created_at) : day}, ${fmtTime(scan.created_at)}`

  const commit = () => {
    const next = draft?.trim()
    if (next && next !== name) onRename(scan.id, next)
    setDraft(null)
  }

  return (
    <Sheet
      full
      title={name}
      detail={scan.pages > 1 ? `${when}, ${scan.pages} pages` : when}
      onClose={onClose}
      trailing={
        <Menu
          trigger={
            <IconButton label="More options"><DotsThreeVertical size={24} weight="bold" /></IconButton>
          }
          items={[
            { label: 'Rename', onSelect: () => setDraft(name) },
            ...(image
              ? [
                  { label: 'Save as PDF', onSelect: () => void savePdf(image, base) },
                  { label: 'Save as image', onSelect: () => saveImage(image, base) },
                ]
              : []),
            { label: 'Delete', danger: true, onSelect: () => onDelete(scan) },
          ]}
        />
      }
      actions={
        <>
          {scan.ocr_text && (
            <Button variant="outline" className="flex-1" onClick={() => copyText(scan.ocr_text)}>Copy text</Button>
          )}
          {image && (
            <Button className="flex-1" onClick={() => void shareImage(image, base)}>Share</Button>
          )}
        </>
      }
    >
      {draft !== null && (
        <form
          className="mb-4 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            commit()
          }}
        >
          <input
            className="field"
            aria-label="Scan name"
            value={draft}
            maxLength={200}
            autoFocus
            onFocus={(e) => e.target.select()}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button type="submit" variant="tonal">Save</Button>
        </form>
      )}

      {scan.filled_image && scan.preview_image ? (
        <>
          <CompareSlider beforeSrc={scan.preview_image} afterSrc={scan.filled_image} />
          <Button variant="text" size="sm" className="mt-1" onClick={onInspect}>Zoom in</Button>
        </>
      ) : (
        image && (
          <img className="mx-auto block max-h-[52dvh] rounded-2xl" src={image} alt="Scanned page" />
        )
      )}

      {scan.ocr_text && (
        <section className="mt-5 border-t border-border pt-4">
          <h3 className="text-[15px] font-semibold">Text</h3>
          <p className="mt-2 select-text whitespace-pre-wrap break-words text-[15px] leading-relaxed text-text-muted">
            {scan.ocr_text}
          </p>
        </section>
      )}
    </Sheet>
  )
}
