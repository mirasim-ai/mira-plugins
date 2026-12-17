import { useEffect, useRef, useState } from 'react'
import { Check, Eraser, X } from 'lucide-react'
import { INK_COLORS } from '../model.js'

const PAD_W = 560
const PAD_H = 210
const EXPORT_DPR = 2.5

export function SignatureModal({ t, onConfirm, onClose }) {
  const canvasRef = useRef(null)
  const drawingRef = useRef(false)
  const strokesRef = useRef([])
  const currentRef = useRef(null)
  const [ink, setInk] = useState(INK_COLORS[0].hex)
  const [hasInk, setHasInk] = useState(false)
  const [warn, setWarn] = useState(false)

  const redraw = (colorOverride) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.setTransform(EXPORT_DPR, 0, 0, EXPORT_DPR, 0, 0)
    ctx.clearRect(0, 0, PAD_W, PAD_H)

    for (const stroke of strokesRef.current) {
      const pts = stroke.points
      if (!pts.length) continue
      ctx.strokeStyle = colorOverride || stroke.color
      ctx.fillStyle = colorOverride || stroke.color
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      if (pts.length === 1) {
        ctx.beginPath()
        ctx.arc(pts[0].x, pts[0].y, 1.8, 0, Math.PI * 2)
        ctx.fill()
        continue
      }
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1]
        const p1 = pts[i]
        const prev = pts[i - 2] || p0
        const mx0 = (prev.x + p0.x) / 2
        const my0 = (prev.y + p0.y) / 2
        const mx1 = (p0.x + p1.x) / 2
        const my1 = (p0.y + p1.y) / 2
        ctx.lineWidth = p1.w
        ctx.beginPath()
        ctx.moveTo(mx0, my0)
        ctx.quadraticCurveTo(p0.x, p0.y, mx1, my1)
        ctx.stroke()
      }
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = Math.round(PAD_W * EXPORT_DPR)
    canvas.height = Math.round(PAD_H * EXPORT_DPR)
    redraw()
  }, [])

  useEffect(() => {
    // Repaint existing strokes with newly chosen ink color for instant preview.
    for (const s of strokesRef.current) s.color = ink
    redraw(ink)
  }, [ink])

  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const pointOf = e => {
    const rect = canvasRef.current.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) / rect.width) * PAD_W,
      y: ((e.clientY - rect.top) / rect.height) * PAD_H,
      t: performance.now(),
    }
  }

  const onPointerDown = e => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drawingRef.current = true
    setWarn(false)
    const pt = { ...pointOf(e), w: 2.8 }
    const stroke = { color: ink, points: [pt] }
    currentRef.current = stroke
    strokesRef.current.push(stroke)
    setHasInk(true)
    redraw()
  }

  const onPointerMove = e => {
    if (!drawingRef.current || !currentRef.current) return
    const pts = currentRef.current.points
    const prev = pts[pts.length - 1]
    const next = pointOf(e)
    const dist = Math.hypot(next.x - prev.x, next.y - prev.y)
    if (dist < 1.2) return
    const dt = Math.max(1, next.t - prev.t)
    const velocity = dist / dt
    const targetW = Math.max(1.5, Math.min(3.8, 3.6 - velocity * 1.15))
    next.w = prev.w * 0.65 + targetW * 0.35
    pts.push(next)
    redraw()
  }

  const onPointerUp = () => {
    drawingRef.current = false
    currentRef.current = null
  }

  const clear = () => {
    strokesRef.current = []
    currentRef.current = null
    setHasInk(false)
    setWarn(false)
    redraw()
  }

  const confirm = () => {
    const strokes = strokesRef.current
    if (!strokes.length) {
      setWarn(true)
      return
    }
    // Crop tightly around drawn signature strokes with clean transparent padding.
    let minX = PAD_W
    let minY = PAD_H
    let maxX = 0
    let maxY = 0
    for (const s of strokes) {
      for (const p of s.points) {
        minX = Math.min(minX, p.x)
        minY = Math.min(minY, p.y)
        maxX = Math.max(maxX, p.x)
        maxY = Math.max(maxY, p.y)
      }
    }
    const pad = 12
    const sx = Math.max(0, Math.floor((minX - pad) * EXPORT_DPR))
    const sy = Math.max(0, Math.floor((minY - pad) * EXPORT_DPR))
    const ex = Math.min(canvasRef.current.width, Math.ceil((maxX + pad) * EXPORT_DPR))
    const ey = Math.min(canvasRef.current.height, Math.ceil((maxY + pad) * EXPORT_DPR))
    const cw = Math.max(40, ex - sx)
    const ch = Math.max(24, ey - sy)

    const out = document.createElement('canvas')
    out.width = cw
    out.height = ch
    out.getContext('2d').drawImage(canvasRef.current, sx, sy, cw, ch, 0, 0, cw, ch)
    onConfirm({ dataUrl: out.toDataURL('image/png'), aspect: cw / ch })
  }

  return (
    <div className="pdf-modal-backdrop" role="dialog" aria-modal="true" aria-label={t('sigModalTitle')}>
      <div className="pdf-modal sig-modal">
        <div className="pdf-modal-head">
          <div>
            <h2>{t('sigModalTitle')}</h2>
            <p className="pdf-modal-sub">{t('sigModalSub')}</p>
          </div>
          <button type="button" className="icon-btn" aria-label={t('close')} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="sig-controls">
          <div className="sig-inks" role="radiogroup" aria-label="Ink color">
            {INK_COLORS.map(item => (
              <button
                key={item.hex}
                type="button"
                className={`ink-chip${ink === item.hex ? ' active' : ''}`}
                aria-pressed={ink === item.hex}
                onClick={() => setInk(item.hex)}
              >
                <span className="swatch-dot" style={{ background: item.hex }} />
                <span>{t(item.key)}</span>
              </button>
            ))}
          </div>
          <button type="button" className="ghost-btn" onClick={clear} disabled={!hasInk}>
            <Eraser size={14} />
            <span>{t('sigClear')}</span>
          </button>
        </div>

        <div className="sig-pad-wrap">
          <canvas
            ref={canvasRef}
            className="sig-pad-canvas"
            data-testid="signature-canvas"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
          <div className="sig-baseline" aria-hidden="true" />
        </div>

        {warn && <div className="sig-warn">{t('sigEmptyWarn')}</div>}

        <div className="pdf-modal-foot">
          <button type="button" className="ghost-btn" onClick={onClose}>
            {t('sigCancel')}
          </button>
          <button type="button" className="primary-btn" data-testid="signature-confirm" onClick={confirm}>
            <Check size={15} />
            <span>{t('sigConfirm')}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
