import { useState } from 'react'

import { ZoomableImage } from './ZoomableImage'
import Segmented from './ui/Segmented'
import Sheet from './ui/sheet'

interface FullscreenImageViewerProps {
  onClose: () => void
  originalSrc: string
  filledSrc: string
}

export default function FullscreenImageViewer({ onClose, originalSrc, filledSrc }: FullscreenImageViewerProps) {
  const [show, setShow] = useState<'filled' | 'original'>('filled')
  return (
    <Sheet
      full
      title="Check the form"
      detail="Pinch or double-tap to zoom"
      onClose={onClose}
      actions={
        <Segmented
          className="flex-1"
          label="Version"
          value={show}
          options={[
            { value: 'filled', label: 'Filled' },
            { value: 'original', label: 'Original' },
          ]}
          onChange={setShow}
        />
      }
    >
      <ZoomableImage
        src={show === 'filled' ? filledSrc : originalSrc}
        alt={show === 'filled' ? 'Filled form' : 'Original form'}
        className="h-full"
      />
    </Sheet>
  )
}
