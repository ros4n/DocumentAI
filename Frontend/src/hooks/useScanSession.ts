import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { toast } from 'sonner'

import { analyzeForm, analyzeDetectedFields } from '../lib/formFill'
import type { FillDecision, FormAnalysis } from '../lib/formFill'
import { detectFieldsWithImage } from '../lib/fieldDetect'
import type { DetectionWithImage } from '../lib/fieldDetect'
import type { DetectedField } from '../lib/types'
import { renderFilledForm } from '../lib/renderFill'
import { hasProfileData, loadProfile } from '../lib/profile'
import {
  apiCreateScan,
  apiUpdateScan,
  getSession,
} from '../lib/api'
import type { ScanRecord } from '../lib/api'
import {
  dataUrlToFile,
  extractTextFromImage,
  extractTextFromPdf,
  getPdfFirstPage,
  getPdfPageCount,
} from '../lib/ocr'
import type { OcrResult } from '../lib/ocr'
import { downscaleDataUrl, readImageFile } from '../lib/image'
import { defaultScanName } from '../lib/scanFormat'
import { fileBase, saveImage, savePdf, shareImage } from '../lib/exportFile'
import { preprocessScan } from '../lib/preprocess'
import type { PreprocessMeta, PreprocessResult } from '../lib/preprocess'

export type FullscreenImageState = {
  originalSrc: string
  filledSrc: string
}

type Edit = FillDecision & { include: boolean }

interface Options {
  /** The Scan tab is showing. The camera only runs while it is. */
  active: boolean
  /** Append newly-created scans to the shared history list. */
  onScanCreated: (record: ScanRecord) => void
  /** Reflect server-side updates (filled image saved) into the shared list. */
  onScanUpdated: (record: ScanRecord) => void
  /** Profile is empty — the shell should route the user to the Profile tab. */
  onNeedProfile: () => void
}

/**
 * Owns the capture → OCR → field-detect → fill → result flow. Pulled out of
 * HomePage so typing in an unrelated tab (e.g. history search) no longer
 * re-renders the camera view.
 */
export function useScanSession({ active, onScanCreated, onScanUpdated, onNeedProfile }: Options) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const trackRef = useRef<MediaStreamTrack | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pdfInputRef = useRef<HTMLInputElement>(null)
  /** Bumped per document, so slow work for a discarded scan is ignored. */
  const docRef = useRef(0)
  const undoToastRef = useRef<string | number | null>(null)
  /** Original source bytes for the field-detection pipeline (PDF → Tier 0). */
  const sourceFileRef = useRef<File | null>(null)
  const sourceTypeRef = useRef<'image' | 'pdf'>('image')
  const originRef = useRef<ScanRecord['source']>('camera')

  const [wantCamera, setWantCamera] = useState(false)
  const [streamActive, setStreamActive] = useState(false)
  const [torch, setTorch] = useState<'unsupported' | 'off' | 'on'>('unsupported')
  /** Page count when the current document is a PDF, otherwise 0. */
  const [pdfPages, setPdfPages] = useState(0)
  const [opening, setOpening] = useState(false)
  const [cameraError, setCameraError] = useState('')
  /** Raw pixels straight off the camera / upload. Kept for the "Original"
   *  toggle and as the crop source. */
  const [captured, setCaptured] = useState<string | null>(null)
  /** Cleaned scan from the pre-processor (perspective, deskew, contrast). */
  const [enhanced, setEnhanced] = useState<string | null>(null)
  const [enhanceMeta, setEnhanceMeta] = useState<PreprocessMeta | null>(null)
  const [enhancing, setEnhancing] = useState(false)
  const [useEnhanced, setUseEnhanced] = useState(true)
  /** In-flight enhancement — OCR / fill await this so they run on the clean image. */
  const enhancePromiseRef = useRef<Promise<PreprocessResult> | null>(null)

  const [ocrBusy, setOcrBusy] = useState(false)
  const [ocrStatus, setOcrStatus] = useState('')
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null)

  const [fillBusy, setFillBusy] = useState(false)
  const [fillStatus, setFillStatus] = useState('')
  const [analysis, setAnalysis] = useState<FormAnalysis | null>(null)
  const [edits, setEdits] = useState<Edit[]>([])
  const [detection, setDetection] = useState<DetectionWithImage | null>(null)
  const [filledImage, setFilledImage] = useState<string | null>(null)
  const [fillSkipped, setFillSkipped] = useState<string[]>([])
  const [filledSaved, setFilledSaved] = useState(false)
  const [activeScanId, setActiveScanId] = useState<number | null>(null)
  /** The exact image the current fill session detected fields on — the
   *  renderer and the before/after must use this, not the raw capture. */
  const [renderImage, setRenderImage] = useState<string | null>(null)

  const [cropOpen, setCropOpen] = useState(false)
  const [resultOpen, setResultOpen] = useState(false)
  const [fullscreenImage, setFullscreenImage] = useState<FullscreenImageState | null>(null)

  // Skip the "turn on camera" step for anyone who already allowed it.
  useEffect(() => {
    navigator.permissions
      ?.query({ name: 'camera' as PermissionName })
      .then((p) => {
        if (p.state === 'granted') setWantCamera(true)
      })
      .catch(() => {
        /* not queryable here; the button still works */
      })
  }, [])

  // The stream follows what's on screen: it stops behind a captured scan, on
  // other tabs and in the background, and comes back by itself.
  const [pageVisible, setPageVisible] = useState(() => !document.hidden)
  useEffect(() => {
    const onChange = () => setPageVisible(!document.hidden)
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  const cameraOn = wantCamera && active && pageVisible && !captured
  useEffect(() => {
    if (!cameraOn) return
    let cancelled = false
    let stream: MediaStream | null = null
    const start = async () => {
      try {
        if (!navigator.mediaDevices) throw new Error('no camera API')
        stream = await navigator.mediaDevices.getUserMedia({
          // Without a size hint Chrome hands back 640x480, too coarse for OCR.
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 2560 },
            height: { ideal: 1440 },
          },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        const track = stream.getVideoTracks()[0]
        trackRef.current = track
        const caps = track.getCapabilities?.() as { torch?: boolean } | undefined
        setTorch(caps?.torch ? 'off' : 'unsupported')
        if (videoRef.current) videoRef.current.srcObject = stream
        setStreamActive(true)
      } catch (err) {
        if (cancelled) return
        const name = (err as Error).name
        setWantCamera(false)
        setCameraError(
          name === 'NotAllowedError'
            ? "Camera access is blocked. Allow it in your browser's site settings, or add a photo or PDF."
            : name === 'NotReadableError'
              ? 'Another app is using the camera. Close it and try again.'
              : 'No camera found. Add a photo or PDF instead.'
        )
      }
    }
    void start()
    return () => {
      cancelled = true
      stream?.getTracks().forEach((t) => t.stop())
      trackRef.current = null
      setStreamActive(false)
      setTorch('unsupported')
    }
  }, [cameraOn])

  const toggleTorch = async () => {
    const next = torch !== 'on'
    try {
      await trackRef.current?.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      })
      setTorch(next ? 'on' : 'off')
    } catch {
      setTorch('unsupported')
    }
  }

  const saveScanToHistory = async (
    preview: string,
    result: OcrResult,
    scanType: 'image' | 'pdf',
    doc: number
  ) => {
    const session = getSession()
    if (!session) return
    try {
      const text = { ocr_text: result.text, ocr_engine: result.engine, pages: result.pages }
      // Reading the same document twice updates its entry, not a second copy.
      if (activeScanId) {
        onScanUpdated(await apiUpdateScan(session.token, activeScanId, text))
        return
      }
      const record = await apiCreateScan(session.token, {
        scan_type: scanType,
        source: originRef.current,
        name: docName(),
        preview_image: preview,
        ...text,
      })
      if (docRef.current === doc) setActiveScanId(record.id)
      onScanCreated(record)
    } catch {
      toast.error("This scan couldn't be added to your scans. Check your connection.")
    }
  }

  /** Uploaded files keep their own name; camera shots get a dated one. */
  const docName = () => {
    const file = sourceFileRef.current?.name.replace(/\.[^.]+$/, '').trim()
    return (file || defaultScanName(new Date().toISOString())).slice(0, 200)
  }

  const resetEnhance = () => {
    enhancePromiseRef.current = null
    setEnhanced(null)
    setEnhanceMeta(null)
    setEnhancing(false)
  }

  /** Kick off (and remember) a background clean-up pass for an image capture. */
  const runEnhance = (originalDataUrl: string) => {
    resetEnhance()
    setEnhancing(true)
    const p = preprocessScan(originalDataUrl)
    enhancePromiseRef.current = p
    p.then((res) => {
      // ignore if a newer capture superseded this one
      if (enhancePromiseRef.current !== p) return
      setEnhanced(res.dataUrl)
      setEnhanceMeta(res.meta)
      setEnhancing(false)
    }).catch(() => {
      if (enhancePromiseRef.current !== p) return
      setEnhancing(false)
    })
  }

  /** The image OCR / detection / rendering should run on: the cleaned scan
   *  when enhancement is on and finished, otherwise the raw capture.
   *  Awaits an in-flight enhancement so downstream never races it. */
  const resolveScanImage = async (): Promise<string> => {
    if (!useEnhanced) return captured ?? ''
    if (enhanced) return enhanced
    const pending = enhancePromiseRef.current
    if (pending) {
      try {
        const res = await pending
        return res.dataUrl
      } catch {
        /* fall through to raw */
      }
    }
    return captured ?? ''
  }

  const startCamera = () => {
    setCameraError('')
    setWantCamera(true)
  }

  /** Start on a new document. Everything tied to the previous one goes, in
   *  particular its record id: a later fill must not overwrite that entry. */
  const begin = (file: File | null, type: 'image' | 'pdf', origin: ScanRecord['source']) => {
    docRef.current += 1
    // An Undo for the previous scan no longer applies.
    if (undoToastRef.current !== null) toast.dismiss(undoToastRef.current)
    undoToastRef.current = null
    sourceFileRef.current = file
    sourceTypeRef.current = type
    originRef.current = origin
    setActiveScanId(null)
    setPdfPages(0)
    setUseEnhanced(true)
    setOcrResult(null)
    closeFillFlow()
    resetEnhance()
    return docRef.current
  }

  const capture = () => {
    const video = videoRef.current
    if (!video || !streamActive || !video.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')!.drawImage(video, 0, 0)
    navigator.vibrate?.(12)
    begin(null, 'image', 'camera')
    const shot = canvas.toDataURL('image/jpeg', 0.92)
    setCaptured(shot)
    runEnhance(shot)
  }

  /** Any file: the photo picker, the PDF picker or Android's share sheet. */
  const openFile = async (file: File) => {
    if (ocrBusy || fillBusy) return
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
    const doc = begin(file, isPdf ? 'pdf' : 'image', isPdf ? 'pdf' : 'upload')
    setCaptured(null)
    setOpening(true)
    try {
      if (isPdf) {
        const [page, count] = await Promise.all([getPdfFirstPage(file), getPdfPageCount(file)])
        if (docRef.current !== doc) return
        setPdfPages(count)
        setCaptured(page)
      } else {
        const shot = await readImageFile(file)
        if (docRef.current !== doc) return
        setCaptured(shot)
        runEnhance(shot)
      }
    } catch (err) {
      if (docRef.current === doc) toast.error((err as Error).message)
    } finally {
      if (docRef.current === doc) setOpening(false)
    }
  }

  const handlePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void openFile(file)
  }

  const shown = useEnhanced && enhanced ? enhanced : captured
  const exportScan = (kind: 'image' | 'pdf' | 'share') => {
    if (!shown) return
    const name = fileBase(docName())
    if (kind === 'image') saveImage(shown, name)
    else if (kind === 'pdf') void savePdf(shown, name)
    else void shareImage(shown, name)
  }

  /** Back to the camera. The scan can be brought back from the snackbar. */
  const retake = () => {
    if (!captured || ocrBusy || fillBusy) return
    const prev = {
      captured, enhanced, enhanceMeta, useEnhanced, activeScanId, pdfPages,
      file: sourceFileRef.current,
      type: sourceTypeRef.current,
      origin: originRef.current,
    }
    const doc = begin(null, 'image', 'camera')
    setCaptured(null)
    if (prev.activeScanId) return // already in the scan list
    undoToastRef.current = toast('Scan discarded', {
      action: {
        label: 'Undo',
        onClick: () => {
          if (docRef.current !== doc) return
          begin(prev.file, prev.type, prev.origin)
          setCaptured(prev.captured)
          setPdfPages(prev.pdfPages)
          setUseEnhanced(prev.useEnhanced)
          if (prev.enhanced) {
            setEnhanced(prev.enhanced)
            setEnhanceMeta(prev.enhanceMeta)
          } else if (prev.type === 'image') {
            runEnhance(prev.captured)
          }
        },
      },
    })
  }

  const recropped = (cropped: string) => {
    setCaptured(cropped)
    runEnhance(cropped)
  }

  const extractFromCapture = async () => {
    if (!captured || ocrBusy) return
    const doc = docRef.current
    const pdf = sourceTypeRef.current === 'pdf' ? sourceFileRef.current : null
    setOcrBusy(true)
    setOcrStatus(enhancing ? 'Cleaning up the scan…' : 'Reading text…')
    try {
      const img = pdf ? captured : await resolveScanImage()
      setOcrStatus('Reading text…')
      const result = pdf
        ? await extractTextFromPdf(pdf, (page, total) =>
            setOcrStatus(`Reading page ${page} of ${total}…`)
          )
        : await extractTextFromImage(img)
      setOcrResult(result)
      const preview = await downscaleDataUrl(img, 480)
      await saveScanToHistory(preview, result, pdf ? 'pdf' : 'image', doc)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setOcrBusy(false)
      setOcrStatus('')
    }
  }

  const startFill = async () => {
    if (!captured || fillBusy) return
    const profile = loadProfile()
    if (!hasProfileData(profile)) {
      toast('Add your details first. Snappy fills forms from them.')
      onNeedProfile()
      return
    }
    setFillBusy(true)
    setFillStatus(enhancing ? 'Cleaning up the scan…' : 'Detecting fields…')
    try {
      let file = sourceFileRef.current
      let inputType = sourceTypeRef.current
      let sessionImage = captured
      if (!file || inputType === 'image') {
        sessionImage = await resolveScanImage()
        file = dataUrlToFile(sessionImage, 'scan.jpg')
        inputType = 'image'
      }
      setFillStatus('Detecting fields…')
      const result = await detectFieldsWithImage(file, inputType, (stage) => {
        setFillStatus(stage)
      })
      // Boxes are measured on this exact raster, so render on it too.
      sessionImage = result.imageDataUrl
      setRenderImage(sessionImage)

      if (
        result.detection.fields.length === 0 &&
        result.detection.tierUsed !== 'acroform'
      ) {
        setFillStatus('Analyzing form…')
        const legacy = await analyzeForm(sessionImage, profile)
        setAnalysis(legacy)
        setEdits(legacy.decisions.map((d) => ({ ...d, include: true })))
        if (legacy.error) toast("AI matching isn't responding. Matched by keyword instead.")
        return
      }

      setDetection(result)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setFillBusy(false)
      setFillStatus('')
    }
  }

  const confirmDetectedFields = async (fields: DetectedField[]) => {
    if (!detection) return
    setDetection(null)
    setFillBusy(true)
    setFillStatus('Matching profile values…')
    try {
      const merged = { ...detection.detection, fields }
      const result = await analyzeDetectedFields(merged, loadProfile())
      setAnalysis(result)
      setEdits(result.decisions.map((d) => ({ ...d, include: true })))
      if (result.error) toast("AI matching isn't responding. Matched by keyword instead.")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setFillBusy(false)
      setFillStatus('')
    }
  }

  const applyFill = async () => {
    const base = renderImage ?? captured
    if (!analysis || !base) return
    setFillBusy(true)
    setFillStatus('Rendering filled form…')
    try {
      const cleanDecisions: FillDecision[] = edits
        .filter((d) => d.include)
        .map(({ fieldId, value, checked, confidence }) => ({
          fieldId,
          value,
          checked,
          confidence,
        }))
      const filled = await renderFilledForm(base, analysis.fields, cleanDecisions)
      setFilledImage(filled.dataUrl)
      setFillSkipped(filled.skipped)
      setFilledSaved(false)
      setResultOpen(true)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setFillBusy(false)
      setFillStatus('')
    }
  }

  const saveFilledToHistory = async () => {
    if (!filledImage || filledSaved) return
    const session = getSession()
    if (!session) {
      toast('Log in to save scans')
      return
    }
    setFillBusy(true)
    setFillStatus('Saving filled form…')
    try {
      const storedImage = await downscaleDataUrl(filledImage, 1600, 0.85)
      if (activeScanId) {
        const updated = await apiUpdateScan(session.token, activeScanId, {
          filled_image: storedImage,
        })
        onScanUpdated(updated)
      } else {
        const preview = shown ? await downscaleDataUrl(shown, 480) : ''
        const record = await apiCreateScan(session.token, {
          scan_type: sourceTypeRef.current,
          source: originRef.current,
          name: docName(),
          preview_image: preview,
          filled_image: storedImage,
        })
        setActiveScanId(record.id)
        onScanCreated(record)
      }
      setFilledSaved(true)
    } catch {
      toast.error("Couldn't save the form. Check your connection and try again.")
    } finally {
      setFillBusy(false)
      setFillStatus('')
    }
  }

  const updateEdit = (fieldId: string, patch: Partial<Edit>) => {
    setEdits((prev) => prev.map((d) => (d.fieldId === fieldId ? { ...d, ...patch } : d)))
  }

  const selectGroupOption = (group: string, fieldId: string | null) => {
    if (!analysis) return
    setEdits((prev) =>
      prev.map((d) => {
        const f = analysis.fields.find((x) => x.id === d.fieldId)
        if (f?.group !== group) return d
        const selected = d.fieldId === fieldId
        return {
          ...d,
          checked: selected,
          value: '',
          include: selected ? true : d.include,
          confidence: selected ? Math.max(d.confidence, 0.7) : d.confidence,
        }
      })
    )
  }

  const toggleGroup = (group: string, include: boolean) => {
    if (!analysis) return
    setEdits((prev) =>
      prev.map((x) => {
        const f2 = analysis.fields.find((y) => y.id === x.fieldId)
        if (f2?.group !== group) return x
        return { ...x, include }
      })
    )
  }

  const closeFillFlow = () => {
    setAnalysis(null)
    setEdits([])
    setDetection(null)
    setFilledImage(null)
    setFillSkipped([])
    setFilledSaved(false)
    setResultOpen(false)
    setRenderImage(null)
  }

  return {
    refs: { videoRef, fileInputRef, pdfInputRef },
    capture: {
      streamActive,
      cameraError,
      captured,
      setCaptured: recropped,
      startCamera,
      takePhoto: capture,
      torch,
      toggleTorch,
      handlePick,
      openFile,
      opening,
      pdfPages,
      retake,
      exportScan,
      // scan clean-up
      enhancing,
      enhanceMeta,
      useEnhanced,
      hasEnhanced: !!enhanced,
      toggleEnhanced: () => setUseEnhanced((v) => !v),
      /** what's shown in the captured preview */
      preview: shown,
    },
    ocr: {
      ocrBusy,
      ocrStatus,
      ocrResult,
      setOcrResult,
      extractFromCapture,
    },
    fill: {
      fillBusy,
      fillStatus,
      analysis,
      edits,
      detection,
      filledImage,
      fillSkipped,
      filledSaved,
      resultOpen,
      renderImage,
      startFill,
      confirmDetectedFields,
      applyFill,
      saveFilledToHistory,
      updateEdit,
      selectGroupOption,
      toggleGroup,
      closeFillFlow,
      /** From the result back to the values, keeping every edit. */
      backToReview: () => setResultOpen(false),
      dismissDetection: () => setDetection(null),
    },
    crop: { cropOpen, openCrop: () => setCropOpen(true), closeCrop: () => setCropOpen(false) },
    fullscreenImage,
    openFullscreenImage: setFullscreenImage,
    closeFullscreenImage: () => setFullscreenImage(null),
  }
}
