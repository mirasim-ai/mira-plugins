// Real PDF export & TRUE permanent redaction writer powered by @cantoo/pdf-lib + PDF.js.
// - Pages with 1+ redaction boxes are rasterized at 2.5x, solid #000000 is burned directly
//   into the pixels, and the page replaces the source page so ZERO underlying text remains.
// - Unredacted pages remain 100% lossless vector pages copied straight from their source PDF.
// - Text notes are rendered onto 3x HiDPI transparent PNG canvases so CJK + Latin glyphs
//   never trigger WinAnsi encoding errors and look sharp in every PDF viewer.
import { BlendMode, PDFDocument, degrees, rgb } from '@cantoo/pdf-lib'
import { canvasToPngBytes, dataUrlToPngBytes, getPageMetrics } from './pdf-engine.js'

const REDACT_RENDER_SCALE = 2.5
const TEXT_RENDER_SCALE = 3
const CJK_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Segoe UI", sans-serif'

function hexToRgb(hex) {
  const clean = (hex || '#000000').replace('#', '')
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean
  const n = parseInt(full, 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/**
 * Map a normalized visual rectangle {x, y, w, h} (origin top-left in displayed orientation)
 * into pdf-lib drawRectangle / drawImage parameters on a page with given cropBox and
 * clockwise totalRotation (0 | 90 | 180 | 270).
 */
export function visualRectToPdfPlacement(cropBox, totalRotation, rect) {
  const rot = ((totalRotation % 360) + 360) % 360
  const { x: bx, y: by, width: bw, height: bh } = cropBox
  const { x, y, w, h } = rect
  if (rot === 90) {
    return {
      x: bx + (y + h) * bw,
      y: by + x * bh,
      width: w * bh,
      height: h * bw,
      rotate: degrees(90),
    }
  }
  if (rot === 180) {
    return {
      x: bx + (1 - x) * bw,
      y: by + (y + h) * bh,
      width: w * bw,
      height: h * bh,
      rotate: degrees(180),
    }
  }
  if (rot === 270) {
    return {
      x: bx + (1 - y - h) * bw,
      y: by + (1 - x) * bh,
      width: w * bh,
      height: h * bw,
      rotate: degrees(270),
    }
  }
  return {
    x: bx + x * bw,
    y: by + (1 - y - h) * bh,
    width: w * bw,
    height: h * bh,
    rotate: degrees(0),
  }
}

function wrapLines(ctx, text, maxWidth) {
  const lines = []
  for (const para of String(text || '').split('\n')) {
    if (!para) {
      lines.push('')
      continue
    }
    let line = ''
    for (const ch of Array.from(para)) {
      const test = line + ch
      if (line && ctx.measureText(test).width > maxWidth) {
        lines.push(line)
        line = ch
      } else {
        line = test
      }
    }
    if (line) lines.push(line)
  }
  return lines.length ? lines : ['']
}

function renderTextAnnotationPng(ann, boxPtsW, boxPtsH) {
  const wPx = Math.max(24, Math.round(boxPtsW * TEXT_RENDER_SCALE))
  const hPx = Math.max(20, Math.round(boxPtsH * TEXT_RENDER_SCALE))
  const canvas = document.createElement('canvas')
  canvas.width = wPx
  canvas.height = hPx
  const ctx = canvas.getContext('2d')
  ctx.scale(TEXT_RENDER_SCALE, TEXT_RENDER_SCALE)

  const fontSize = Math.max(9, Math.min(32, ann.fontSize || 13))
  const padX = 7
  const padY = 5
  const lineH = fontSize * 1.4

  // Crisp translucent note pill behind text so notes stay readable over dense PDFs.
  if (ann.bg !== 'none') {
    const r = 5
    ctx.fillStyle = 'rgba(255, 252, 240, 0.92)'
    ctx.strokeStyle = ann.color || '#dc2626'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(0.5, 0.5, boxPtsW - 1, boxPtsH - 1, r)
    ctx.fill()
    ctx.stroke()
  }

  ctx.font = `600 ${fontSize}px ${CJK_FONT_STACK}`
  ctx.fillStyle = ann.color || '#dc2626'
  ctx.textBaseline = 'top'
  const lines = wrapLines(ctx, ann.text, Math.max(16, boxPtsW - padX * 2))
  for (let i = 0; i < lines.length; i++) {
    const y = padY + i * lineH
    if (y > boxPtsH - padY) break
    ctx.fillText(lines[i], padX, y)
  }
  return canvasToPngBytes(canvas)
}

async function drawNonRedactionAnnotations(outPdf, targetPage, cropBox, totalRotation, visualW, visualH, annotations) {
  const sigCache = new Map()
  for (const ann of annotations) {
    if (ann.type === 'redaction') continue
    if (ann.w <= 0 || ann.h <= 0) continue
    const place = visualRectToPdfPlacement(cropBox, totalRotation, ann)

    if (ann.type === 'highlight') {
      targetPage.drawRectangle({
        ...place,
        color: hexToRgb(ann.color || '#fde047'),
        opacity: 0.36,
        blendMode: BlendMode.Multiply,
      })
    } else if (ann.type === 'box') {
      targetPage.drawRectangle({
        ...place,
        borderColor: hexToRgb(ann.color || '#dc2626'),
        borderWidth: ann.strokeWidth || 2,
        opacity: 0,
        borderOpacity: 0.96,
      })
    } else if (ann.type === 'text') {
      if (!ann.text || !ann.text.trim()) continue
      const pngBytes = renderTextAnnotationPng(ann, ann.w * visualW, ann.h * visualH)
      const img = await outPdf.embedPng(pngBytes)
      targetPage.drawImage(img, place)
    } else if (ann.type === 'signature' && ann.dataUrl) {
      let img = sigCache.get(ann.dataUrl)
      if (!img) {
        img = await outPdf.embedPng(dataUrlToPngBytes(ann.dataUrl))
        sigCache.set(ann.dataUrl, img)
      }
      targetPage.drawImage(img, place)
    }
  }
}

async function buildRedactedPage(outPdf, pdfDoc, pageItem, redactions, others) {
  const { page: jsPage, width: vpW, height: vpH, totalRotation } = await getPageMetrics(
    pdfDoc,
    pageItem.sourcePageIndex,
    pageItem.extraRotation,
  )
  const hiVp = jsPage.getViewport({ scale: REDACT_RENDER_SCALE, rotation: totalRotation })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(hiVp.width))
  canvas.height = Math.max(1, Math.round(hiVp.height))
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await jsPage.render({ canvasContext: ctx, viewport: hiVp }).promise

  // Permanently burn opaque black into raster pixels over every redaction rect.
  ctx.fillStyle = '#000000'
  for (const r of redactions) {
    const rx = Math.max(0, Math.floor(r.x * canvas.width) - 1)
    const ry = Math.max(0, Math.floor(r.y * canvas.height) - 1)
    const rw = Math.min(canvas.width - rx, Math.ceil(r.w * canvas.width) + 2)
    const rh = Math.min(canvas.height - ry, Math.ceil(r.h * canvas.height) + 2)
    ctx.fillRect(rx, ry, rw, rh)
  }

  const pngBytes = canvasToPngBytes(canvas)
  const embedded = await outPdf.embedPng(pngBytes)
  const newPage = outPdf.addPage([vpW, vpH])
  newPage.drawImage(embedded, { x: 0, y: 0, width: vpW, height: vpH })

  if (others.length) {
    const cropBox = { x: 0, y: 0, width: vpW, height: vpH }
    await drawNonRedactionAnnotations(outPdf, newPage, cropBox, 0, vpW, vpH, others)
  }
}

export async function exportAnnotatedPdf({ sources, pdfDocs, pages }) {
  const outPdf = await PDFDocument.create()
  const loadedSources = new Map()

  async function getSrcLibDoc(sourceIndex) {
    if (!loadedSources.has(sourceIndex)) {
      const doc = await PDFDocument.load(sources[sourceIndex], { ignoreEncryption: true })
      loadedSources.set(sourceIndex, doc)
    }
    return loadedSources.get(sourceIndex)
  }

  for (const pageItem of pages) {
    const anns = pageItem.annotations || []
    const redactions = anns.filter(a => a.type === 'redaction')
    const others = anns.filter(a => a.type !== 'redaction')
    const pdfDoc = pdfDocs[pageItem.sourceIndex]

    if (redactions.length > 0) {
      await buildRedactedPage(outPdf, pdfDoc, pageItem, redactions, others)
      continue
    }

    // Zero redactions: preserve 100% lossless vector source page.
    const srcLibDoc = await getSrcLibDoc(pageItem.sourceIndex)
    const [copied] = await outPdf.copyPages(srcLibDoc, [pageItem.sourcePageIndex])
    outPdf.addPage(copied)

    const nativeRot = ((copied.getRotation()?.angle || 0) % 360 + 360) % 360
    const totalRotation = (nativeRot + (pageItem.extraRotation || 0)) % 360
    copied.setRotation(degrees(totalRotation))

    if (others.length > 0) {
      const cropBox = copied.getCropBox() || copied.getMediaBox()
      const visualW = totalRotation === 90 || totalRotation === 270 ? cropBox.height : cropBox.width
      const visualH = totalRotation === 90 || totalRotation === 270 ? cropBox.width : cropBox.height
      await drawNonRedactionAnnotations(outPdf, copied, cropBox, totalRotation, visualW, visualH, others)
    }
  }

  return outPdf.save({ useObjectStreams: false })
}
