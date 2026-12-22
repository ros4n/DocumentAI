import { toast } from 'sonner'

import { dataUrlToFile } from './ocr'

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  // Android starts the download asynchronously; revoking at once cancels it.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function saveImage(dataUrl: string, baseName: string): void {
  download(dataUrlToFile(dataUrl, `${baseName}.jpg`), `${baseName}.jpg`)
  toast('Saved to Downloads')
}

export function saveText(text: string, baseName: string): void {
  download(new Blob([text], { type: 'text/plain' }), `${baseName}.txt`)
  toast('Saved to Downloads')
}

/** One page, A4 width, height following the scan's own proportions. */
export async function savePdf(dataUrl: string, baseName: string): Promise<void> {
  try {
    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.create()
    const bytes = await dataUrlToFile(dataUrl, 'page').arrayBuffer()
    const img = dataUrl.startsWith('data:image/png')
      ? await doc.embedPng(bytes)
      : await doc.embedJpg(bytes)
    const width = 595.28
    const height = (img.height / img.width) * width
    doc.addPage([width, height]).drawImage(img, { x: 0, y: 0, width, height })
    const out = await doc.save()
    download(new Blob([out as BlobPart], { type: 'application/pdf' }), `${baseName}.pdf`)
    toast('Saved to Downloads')
  } catch {
    toast.error("Couldn't create the PDF. Try saving as an image.")
  }
}

/** Android share sheet, falling back to a download where files can't be shared. */
export async function shareImage(dataUrl: string, baseName: string): Promise<void> {
  const file = dataUrlToFile(dataUrl, `${baseName}.jpg`)
  if (!navigator.canShare?.({ files: [file] })) {
    saveImage(dataUrl, baseName)
    return
  }
  try {
    await navigator.share({ files: [file] })
  } catch (err) {
    if ((err as Error).name !== 'AbortError') toast.error("Couldn't open the share menu")
  }
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast('Text copied')
  } catch {
    toast.error("Couldn't copy the text")
  }
}

/** Safe file name from a scan's title. */
export function fileBase(name: string): string {
  return name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'snappy-scan'
}
