import { Button } from '../ui/button'
import Menu from '../ui/Menu'
import Sheet from '../ui/sheet'
import CompareSlider from '../CompareSlider'
import { savePdf, saveImage, shareImage } from '../../lib/exportFile'

interface FillResultDialogProps {
  originalSrc: string
  filledImage: string
  fillSkipped: string[]
  filledSaved: boolean
  fillBusy: boolean
  onClose: () => void
  onEdit: () => void
  onSaveToHistory: () => void
  onInspect: () => void
}

export default function FillResultDialog({
  originalSrc,
  filledImage,
  fillSkipped,
  filledSaved,
  fillBusy,
  onClose,
  onEdit,
  onSaveToHistory,
  onInspect,
}: FillResultDialogProps) {
  return (
    <Sheet
      full
      title="Filled form"
      detail="Drag the divider to compare"
      onClose={onClose}
      actions={
        <>
          <Menu
            trigger={<Button variant="outline" className="flex-1">Export</Button>}
            items={[
              { label: 'Share', onSelect: () => void shareImage(filledImage, 'filled-form') },
              { label: 'Save as PDF', onSelect: () => void savePdf(filledImage, 'filled-form') },
              { label: 'Save as image', onSelect: () => saveImage(filledImage, 'filled-form') },
            ]}
          />
          <Button className="flex-[1.4]" onClick={onSaveToHistory} loading={fillBusy} disabled={filledSaved}>
            {filledSaved ? 'Saved' : 'Save to My scans'}
          </Button>
        </>
      }
    >
      <CompareSlider beforeSrc={originalSrc} afterSrc={filledImage} />
      <div className="mt-2 flex justify-between">
        <Button variant="text" size="sm" onClick={onEdit}>Edit values</Button>
        <Button variant="text" size="sm" onClick={onInspect}>Zoom in</Button>
      </div>
      {fillSkipped.length > 0 && (
        <div className="mt-3 border-t border-border pt-3 text-sm">
          <p className="font-medium">No room to write in {fillSkipped.length === 1 ? 'one field' : `${fillSkipped.length} fields`}</p>
          <p className="mt-0.5 text-text-muted">{fillSkipped.join(', ')}. Fill these by hand.</p>
        </div>
      )}
    </Sheet>
  )
}
