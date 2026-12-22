import { useEffect, useRef } from 'react'

import CaptureView from '../../components/CaptureView'
import FieldReviewOverlay from '../../components/FieldReviewOverlay'
import FullscreenImageViewer from '../../components/FullscreenImageViewer'
import CropImage from '../../components/CropImage'
import OcrResultDialog from '../../components/dialogs/OcrResultDialog'
import ReviewFillsDialog from '../../components/dialogs/ReviewFillsDialog'
import FillResultDialog from '../../components/dialogs/FillResultDialog'
import { useBackHandler } from '../../hooks/useBackHandler'
import { useScanSession } from '../../hooks/useScanSession'
import type { ScanRecord } from '../../lib/api'

interface CaptureFlowProps {
  active: boolean
  /** File received from Android's share sheet, opened once on arrival. */
  sharedFile: File | null
  onScanCreated: (record: ScanRecord) => void
  onScanUpdated: (record: ScanRecord) => void
  onNeedProfile: () => void
}

export default function CaptureFlow({ active, sharedFile, ...callbacks }: CaptureFlowProps) {
  const s = useScanSession({ active, ...callbacks })
  const { capture, ocr, fill, crop } = s

  useBackHandler(active && !!capture.captured, capture.retake)

  const openedRef = useRef<File | null>(null)
  useEffect(() => {
    if (!sharedFile || openedRef.current === sharedFile) return
    openedRef.current = sharedFile
    void capture.openFile(sharedFile)
    // openFile is recreated each render; the ref keeps this to one call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedFile])

  const original = fill.renderImage ?? capture.captured ?? ''

  return (
    <>
      <CaptureView
        refs={s.refs}
        capture={capture}
        ocrBusy={ocr.ocrBusy}
        ocrStatus={ocr.ocrStatus}
        fillBusy={fill.fillBusy}
        fillStatus={fill.fillStatus}
        onCrop={crop.openCrop}
        onReadText={ocr.extractFromCapture}
        onFill={fill.startFill}
      />

      {ocr.ocrResult && (
        <OcrResultDialog result={ocr.ocrResult} onClose={() => ocr.setOcrResult(null)} />
      )}

      {fill.detection && (
        <FieldReviewOverlay
          imageDataUrl={fill.detection.imageDataUrl}
          detection={fill.detection.detection}
          onConfirm={fill.confirmDetectedFields}
          onCancel={fill.dismissDetection}
        />
      )}

      {fill.analysis && !fill.resultOpen && (
        <ReviewFillsDialog
          analysis={fill.analysis}
          edits={fill.edits}
          busy={fill.fillBusy}
          onUpdateEdit={fill.updateEdit}
          onSelectGroupOption={fill.selectGroupOption}
          onToggleGroup={fill.toggleGroup}
          onCancel={fill.closeFillFlow}
          onApply={fill.applyFill}
        />
      )}

      {fill.resultOpen && fill.filledImage && (
        <FillResultDialog
          originalSrc={original}
          filledImage={fill.filledImage}
          fillSkipped={fill.fillSkipped}
          filledSaved={fill.filledSaved}
          fillBusy={fill.fillBusy}
          onClose={fill.closeFillFlow}
          onEdit={fill.backToReview}
          onSaveToHistory={fill.saveFilledToHistory}
          onInspect={() =>
            s.openFullscreenImage({ originalSrc: original, filledSrc: fill.filledImage! })
          }
        />
      )}

      {crop.cropOpen && capture.captured && (
        <CropImage
          src={capture.captured}
          onCancel={crop.closeCrop}
          onCrop={(cropped) => {
            capture.setCaptured(cropped)
            crop.closeCrop()
          }}
        />
      )}

      {s.fullscreenImage && (
        <FullscreenImageViewer {...s.fullscreenImage} onClose={s.closeFullscreenImage} />
      )}
    </>
  )
}
