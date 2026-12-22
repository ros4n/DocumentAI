import { Button } from '../ui/button'
import Sheet from '../ui/sheet'
import { copyText, saveText } from '../../lib/exportFile'
import type { OcrResult } from '../../lib/ocr'

const ENGINE: Record<OcrResult['engine'], string> = {
  backend: 'Read on the Snappy server',
  server: 'Read on your own server',
  'on-device': 'Read on this phone',
}

export default function OcrResultDialog({ result, onClose }: { result: OcrResult; onClose: () => void }) {
  const where = ENGINE[result.engine] + (result.serverError ? ' because the server was unreachable' : '')
  return (
    <Sheet
      title="Text"
      detail={result.pages > 1 ? `${where}, ${result.pages} pages` : where}
      onClose={onClose}
      actions={
        result.text ? (
          <>
            <Button variant="outline" className="flex-1" onClick={() => saveText(result.text, 'snappy-text')}>
              Save as file
            </Button>
            <Button className="flex-1" onClick={() => copyText(result.text)}>Copy</Button>
          </>
        ) : undefined
      }
    >
      {result.text ? (
        <p className="select-text whitespace-pre-wrap break-words text-[15px] leading-relaxed">{result.text}</p>
      ) : (
        <p className="py-6 text-[15px] text-text-muted">
          No text found. Try a sharper photo with the page filling the frame.
        </p>
      )}
    </Sheet>
  )
}
