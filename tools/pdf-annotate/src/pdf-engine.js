// Zero-network, CSP-safe PDF.js loader & renderer.
// Importing the legacy worker first registers globalThis.pdfjsWorker.WorkerMessageHandler,
// forcing PDF.js into its built-in in-process fake worker with zero Worker/fetch calls.
import 'pdfjs-dist/legacy/build/pdf.worker.mjs'
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs'
import { base64ToBytes } from './artifact.js'

if (pdfjsLib.VerbosityLevel) {
  // Suppress noisy font fallback logs while keeping real errors visible.
  pdfjsLib.GlobalWorkerOptions.workerSrc = ''
}

export async function openPdfDocument(bytes) {
  // Always copy the Uint8Array because PDF.js may detach or retain internal views.
  const task = pdfjsLib.getDocument({
    data: bytes.slice(),
    useSystemFonts: true,
    isEvalSupported: false,
    useWorkerFetch: false,
    verbosity: pdfjsLib.VerbosityLevel?.ERRORS ?? 0,
  })
  const doc = await task.promise
  doc._miraTask = task
  return doc
}

export async function getPageMetrics(pdfDoc, pageIndex, extraRotation = 0) {
  const page = await pdfDoc.getPage(pageIndex + 1)
  const nativeRotation = ((page.rotate || 0) % 360 + 360) % 360
  const totalRotation = (nativeRotation + extraRotation) % 360
  const vp = page.getViewport({ scale: 1, rotation: totalRotation })
  return {
    page,
    width: vp.width,
    height: vp.height,
    nativeRotation,
    totalRotation,
  }
}

export async function renderPageToCanvas(pdfDoc, pageIndex, canvas, cssScale, extraRotation = 0, opts = {}) {
  const { page, totalRotation } = await getPageMetrics(pdfDoc, pageIndex, extraRotation)
  const dpr = opts.dpr ?? Math.min(window.devicePixelRatio || 1, 2.5)
  const viewport = page.getViewport({ scale: cssScale * dpr, rotation: totalRotation })
  const cssViewport = page.getViewport({ scale: cssScale, rotation: totalRotation })

  canvas.width = Math.max(1, Math.round(viewport.width))
  canvas.height = Math.max(1, Math.round(viewport.height))
  if (!opts.offscreen) {
    canvas.style.width = `${cssViewport.width}px`
    canvas.style.height = `${cssViewport.height}px`
  }

  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.restore()

  const task = page.render({ canvasContext: ctx, viewport })
  return { task, width: cssViewport.width, height: cssViewport.height, pixelW: canvas.width, pixelH: canvas.height }
}

// Pure CSP-safe dataURL/canvas -> PNG Uint8Array without calling fetch().
export function dataUrlToPngBytes(dataUrl) {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) throw new Error('Invalid data URL')
  return base64ToBytes(dataUrl.slice(comma + 1))
}

export function canvasToPngBytes(canvas) {
  return dataUrlToPngBytes(canvas.toDataURL('image/png'))
}

export async function extractPageText(pdfDoc, pageIndex) {
  const page = await pdfDoc.getPage(pageIndex + 1)
  const content = await page.getTextContent()
  return content.items.map(item => ('str' in item ? item.str : '')).join(' ')
}
