import { useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from './ui/button'
import IconButton from './ui/IconButton'
import Menu from './ui/Menu'
import Segmented from './ui/Segmented'
import Working from './Working'
import {
  ArrowCounterClockwise,
  Crop,
  DownloadSimple,
  FilePdf,
  Flashlight,
  Images,
  ShareNetwork,
  Warning,
} from './icons'
import type { useScanSession } from '../hooks/useScanSession'

type Session = ReturnType<typeof useScanSession>

interface CaptureViewProps {
  refs: Session['refs']
  capture: Session['capture']
  ocrBusy: boolean
  ocrStatus: string
  fillBusy: boolean
  fillStatus: string
  onCrop: () => void
  onReadText: () => void
  onFill: () => void
}

function SourceButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex h-16 w-20 flex-col items-center justify-center gap-1 rounded-2xl text-xs font-medium text-text-muted active:bg-surface-sunken"
    >
      {icon}
      {label}
    </button>
  )
}

const CORNERS = [
  'left-5 top-5 rounded-tl-xl border-l-[3px] border-t-[3px]',
  'right-5 top-5 rounded-tr-xl border-r-[3px] border-t-[3px]',
  'bottom-5 left-5 rounded-bl-xl border-b-[3px] border-l-[3px]',
  'bottom-5 right-5 rounded-br-xl border-b-[3px] border-r-[3px]',
]

function Finder({ refs, capture }: Pick<CaptureViewProps, 'refs' | 'capture'>) {
  const { streamActive, cameraError, opening, torch } = capture
  const [flash, setFlash] = useState(false)

  const shoot = () => {
    setFlash(true)
    window.setTimeout(() => {
      setFlash(false)
      capture.takePhoto()
    }, 60)
  }

  return (
    <>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-3xl bg-[#171411] text-white">
        <video
          ref={refs.videoRef}
          autoPlay
          playsInline
          muted
          className={`absolute inset-0 h-full w-full object-cover ${streamActive ? '' : 'invisible'}`}
        />
        {CORNERS.map((c) => (
          <span
            key={c}
            aria-hidden
            className={`pointer-events-none absolute size-9 ${c} ${streamActive ? 'border-white' : 'border-white/25'}`}
          />
        ))}

        {streamActive && torch !== 'unsupported' && (
          <IconButton
            label={torch === 'on' ? 'Turn light off' : 'Turn light on'}
            aria-pressed={torch === 'on'}
            onClick={capture.toggleTorch}
            className={`absolute left-1/2 top-4 -translate-x-1/2 ${
              torch === 'on' ? 'bg-white text-black hover:bg-white' : 'bg-black/50 text-white hover:bg-black/60'
            }`}
          >
            <Flashlight size={22} weight={torch === 'on' ? 'fill' : 'regular'} />
          </IconButton>
        )}

        {!streamActive && (
          <div className="absolute inset-0 flex flex-col justify-center px-10">
            {opening ? (
              <p role="status" className="text-center text-[15px] text-white/80">Opening file…</p>
            ) : (
              <>
                <h1 className="text-2xl font-semibold leading-tight">Scan a paper form</h1>
                <p className="mt-2 text-[15px] leading-relaxed text-white/75" role={cameraError ? 'alert' : undefined}>
                  {cameraError || 'Lay it flat in good light. Snappy straightens the page and finds the blanks.'}
                </p>
                <Button
                  className="mt-6 self-start bg-white text-[#171411] hover:bg-white/90"
                  onClick={capture.startCamera}
                >
                  {cameraError ? 'Try again' : 'Turn on camera'}
                </Button>
              </>
            )}
          </div>
        )}
        {flash && <div className="absolute inset-0 bg-white" />}
      </div>

      <div className="flex shrink-0 items-center justify-between px-3 py-4">
        <SourceButton icon={<Images size={24} />} label="Photos" onClick={() => refs.fileInputRef.current?.click()} />
        <button
          onClick={shoot}
          disabled={!streamActive}
          aria-label="Take photo"
          className="grid size-[76px] place-items-center rounded-full border-4 border-accent transition-transform duration-100 active:scale-95 disabled:border-border-strong"
        >
          <span className={`size-[58px] rounded-full ${streamActive ? 'bg-accent' : 'bg-border-strong'}`} />
        </button>
        <SourceButton icon={<FilePdf size={24} />} label="PDF" onClick={() => refs.pdfInputRef.current?.click()} />
      </div>
      <input ref={refs.fileInputRef} type="file" accept="image/*" onChange={capture.handlePick} className="hidden" />
      <input ref={refs.pdfInputRef} type="file" accept="application/pdf" onChange={capture.handlePick} className="hidden" />
    </>
  )
}

const TOOL =
  'flex h-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium text-text-muted active:bg-surface-sunken'

function Preview({
  capture,
  ocrBusy,
  ocrStatus,
  fillBusy,
  fillStatus,
  onCrop,
  onReadText,
  onFill,
}: Omit<CaptureViewProps, 'refs'>) {
  const busy = ocrBusy || fillBusy
  const isPdf = capture.pdfPages > 0

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-3xl bg-surface-sunken">
        <img
          className="absolute inset-0 h-full w-full object-contain p-3"
          src={capture.preview ?? ''}
          alt={isPdf ? 'First page of the PDF' : 'Your scan'}
        />
        {capture.enhancing && !busy && (
          <span role="status" className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-3 py-1.5 text-sm text-white">
            Straightening and cleaning up…
          </span>
        )}
        {busy && (
          <div className="absolute inset-0 grid place-items-center bg-surface-page/90 p-8">
            <Working
              title={fillBusy ? 'Filling your form' : 'Reading the text'}
              status={fillBusy ? fillStatus : ocrStatus}
            />
          </div>
        )}
      </div>

      <div className={`shrink-0 ${busy ? 'invisible' : ''}`}>
        {capture.enhanceMeta?.blurry && (
          <p className="flex items-center gap-2 pt-3 text-sm text-warning">
            <Warning size={18} weight="fill" className="shrink-0" />
            This scan looks blurry. Retake it for a better result.
          </p>
        )}
        {capture.pdfPages > 1 && (
          <p className="pt-3 text-sm text-text-muted">
            {capture.pdfPages} pages. Snappy can read {capture.pdfPages > 15 ? 'the first 15' : 'them all'}, but only fills page 1.
          </p>
        )}
        {capture.hasEnhanced && (
          <Segmented
            className="mt-3"
            label="Scan version"
            value={capture.useEnhanced ? 'clean' : 'original'}
            options={[
              { value: 'clean', label: 'Cleaned up' },
              { value: 'original', label: 'Original' },
            ]}
            onChange={(v) => {
              if ((v === 'clean') !== capture.useEnhanced) capture.toggleEnhanced()
            }}
          />
        )}

        <div className="flex py-2">
          <button className={TOOL} onClick={capture.retake}>
            <ArrowCounterClockwise size={22} />
            {isPdf ? 'Discard' : 'Retake'}
          </button>
          {!isPdf && (
            <>
              <button className={TOOL} onClick={onCrop}>
                <Crop size={22} />
                Crop
              </button>
              <Menu
                trigger={
                  <button className={TOOL}>
                    <DownloadSimple size={22} />
                    Save
                  </button>
                }
                items={[
                  { label: 'Save as image', onSelect: () => capture.exportScan('image') },
                  { label: 'Save as PDF', onSelect: () => capture.exportScan('pdf') },
                ]}
              />
              <button className={TOOL} onClick={() => capture.exportScan('share')}>
                <ShareNetwork size={22} />
                Share
              </button>
            </>
          )}
        </div>

        <div className="flex gap-2 pb-4">
          <Button variant="outline" className="flex-1 px-3" onClick={onReadText}>Read text</Button>
          <Button className="flex-[1.4] px-3" onClick={onFill}>Fill form</Button>
        </div>
      </div>
    </div>
  )
}

export default function CaptureView(props: CaptureViewProps) {
  return props.capture.captured ? <Preview {...props} /> : <Finder refs={props.refs} capture={props.capture} />
}
