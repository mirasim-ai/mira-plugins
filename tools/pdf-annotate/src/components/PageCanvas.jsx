import { memo, useEffect, useRef, useState } from 'react'
import { Check, Pencil, Trash2 } from 'lucide-react'
import { clamp01, clampRect, nextId } from '../model.js'
import { renderPageToCanvas } from '../pdf-engine.js'

const HANDLES = ['nw', 'ne', 'sw', 'se']

export const PageCanvas = memo(function PageCanvas({
  pageItem,
  pageIndex,
  pdfDoc,
  zoom,
  tool,
  activeColor,
  savedSignature,
  selectedId,
  editingTextId,
  readonly,
  onSelectAnnotation,
  onStartEditText,
  onFinishEditText,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onRequestSignature,
  onRegisterEl,
  t,
}) {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)
  const overlayRef = useRef(null)
  const composingRef = useRef(false)
  const [size, setSize] = useState({ w: 595 * zoom, h: 842 * zoom })
  const [draft, setDraft] = useState(null)
  const [liveGeom, setLiveGeom] = useState(null)
  const dragRef = useRef(null)
  const draftRef = useRef(null)
  const rafRef = useRef(0)

  useEffect(() => () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
  }, [])

  useEffect(() => {
    onRegisterEl(pageIndex, wrapRef.current)
    return () => onRegisterEl(pageIndex, null)
  }, [pageIndex, onRegisterEl])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !pdfDoc) return
    let cancelled = false
    let renderTask = null

    async function render() {
      const res = await renderPageToCanvas(pdfDoc, pageItem.sourcePageIndex, canvas, zoom, pageItem.extraRotation)
      if (cancelled) {
        try {
          res.task.cancel()
        } catch {}
        return
      }
      renderTask = res.task
      setSize({ w: res.width, h: res.height })
      await res.task.promise
    }

    render().catch(() => {})
    return () => {
      cancelled = true
      try {
        renderTask?.cancel()
      } catch {}
    }
  }, [pdfDoc, pageItem.sourcePageIndex, pageItem.extraRotation, zoom])

  const normOf = e => {
    const rect = overlayRef.current.getBoundingClientRect()
    return {
      x: clamp01((e.clientX - rect.left) / rect.width),
      y: clamp01((e.clientY - rect.top) / rect.height),
    }
  }

  const onOverlayPointerDown = e => {
    if (readonly || e.button !== 0) return
    // Ignore clicks on child annotation controls or inline textarea.
    if (e.target !== overlayRef.current) return

    if (editingTextId) {
      onFinishEditText()
      return
    }

    if (tool === 'select') {
      if (selectedId) onSelectAnnotation(null)
      return
    }

    if (selectedId) onSelectAnnotation(null)

    const pt = normOf(e)

    if (tool === 'text') {
      e.preventDefault()
      const w = 0.30
      const h = 0.060
      const rect = clampRect({ x: pt.x, y: pt.y, w, h })
      const ann = {
        id: nextId('txt'),
        type: 'text',
        ...rect,
        text: '',
        color: activeColor,
        fontSize: 13,
        bg: 'translucent',
      }
      onAddAnnotation(pageIndex, ann, { editText: true })
      return
    }

    if (tool === 'signature') {
      if (!savedSignature) {
        onRequestSignature()
        return
      }
      const w = 0.24
      const aspect = Math.max(0.4, Math.min(8, savedSignature.aspect || 2.5))
      const pageAspect = size.w / Math.max(1, size.h)
      const h = (w * pageAspect) / aspect
      const rect = clampRect({ x: pt.x - w / 2, y: pt.y - h / 2, w, h })
      const ann = {
        id: nextId('sig'),
        type: 'signature',
        ...rect,
        dataUrl: savedSignature.dataUrl,
        aspect,
      }
      onAddAnnotation(pageIndex, ann, { switchSelect: true })
      return
    }

    // Drag-to-draw: highlight, box, redaction
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { kind: 'draw', start: pt }
    const init = { x: pt.x, y: pt.y, w: 0, h: 0 }
    draftRef.current = init
    setDraft(init)
  }

  const flushDragFrame = () => {
    rafRef.current = 0
    const drag = dragRef.current
    if (!drag) return
    if (drag.kind === 'draw' && draftRef.current) {
      setDraft({ ...draftRef.current })
    } else if ((drag.kind === 'move' || drag.kind === 'resize') && drag.latest) {
      setLiveGeom({ id: drag.id, ...drag.latest })
    }
  }

  const scheduleDragFrame = () => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(flushDragFrame)
  }

  const onOverlayPointerMove = e => {
    const drag = dragRef.current
    if (!drag) return
    const pt = normOf(e)

    if (drag.kind === 'draw') {
      const x = Math.min(drag.start.x, pt.x)
      const y = Math.min(drag.start.y, pt.y)
      const w = Math.abs(pt.x - drag.start.x)
      const h = Math.abs(pt.y - drag.start.y)
      draftRef.current = { x, y, w, h }
      scheduleDragFrame()
      return
    }

    if (drag.kind === 'move') {
      const dx = pt.x - drag.start.x
      const dy = pt.y - drag.start.y
      drag.latest = clampRect({
        x: drag.orig.x + dx,
        y: drag.orig.y + dy,
        w: drag.orig.w,
        h: drag.orig.h,
      })
      scheduleDragFrame()
      return
    }

    if (drag.kind === 'resize') {
      const o = drag.orig
      let left = o.x
      let top = o.y
      let right = o.x + o.w
      let bottom = o.y + o.h
      if (drag.handle.includes('w')) left = Math.min(pt.x, right - 0.02)
      if (drag.handle.includes('e')) right = Math.max(pt.x, left + 0.02)
      if (drag.handle.includes('n')) top = Math.min(pt.y, bottom - 0.015)
      if (drag.handle.includes('s')) bottom = Math.max(pt.y, top + 0.015)
      let w = right - left
      let h = bottom - top
      // Preserve signature aspect ratio cleanly during resize.
      if (drag.aspect) {
        const pageAspect = size.w / Math.max(1, size.h)
        h = (w * pageAspect) / drag.aspect
        if (drag.handle.includes('n')) top = bottom - h
      }
      drag.latest = clampRect({ x: left, y: top, w, h })
      scheduleDragFrame()
    }
  }

  const onOverlayPointerUp = e => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    if (e?.pointerId != null) {
      try {
        overlayRef.current?.releasePointerCapture(e.pointerId)
      } catch {}
    }

    if (drag.kind === 'draw') {
      const box = draftRef.current
      draftRef.current = null
      setDraft(null)
      if (box && box.w >= 0.012 && box.h >= 0.008) {
        const base = {
          id: nextId(tool.slice(0, 3)),
          type: tool === 'redaction' ? 'redaction' : tool,
          ...clampRect(box),
        }
        if (tool === 'highlight') base.color = activeColor
        if (tool === 'box') {
          base.color = activeColor
          base.strokeWidth = 2
        }
        onAddAnnotation(pageIndex, base, {})
      }
      return
    }

    setLiveGeom(null)
    if ((drag.kind === 'move' || drag.kind === 'resize') && drag.latest) {
      onUpdateAnnotation(pageIndex, drag.id, drag.latest, { commitFrom: drag.snapshot })
    }
  }

  const startMove = (e, ann) => {
    if (readonly || e.button !== 0) return
    if (editingTextId === ann.id) return
    // Allow immediate move of any annotation in select mode, or of the currently selected annotation right after drawing.
    if (tool !== 'select' && selectedId !== ann.id) return
    e.stopPropagation()
    if (selectedId !== ann.id) onSelectAnnotation(ann.id)
    overlayRef.current.setPointerCapture(e.pointerId)
    dragRef.current = {
      kind: 'move',
      id: ann.id,
      start: normOf(e),
      orig: { x: ann.x, y: ann.y, w: ann.w, h: ann.h },
      snapshot: { x: ann.x, y: ann.y, w: ann.w, h: ann.h },
      latest: null,
    }
  }

  const startResize = (e, ann, handle) => {
    if (readonly || e.button !== 0) return
    e.stopPropagation()
    overlayRef.current.setPointerCapture(e.pointerId)
    dragRef.current = {
      kind: 'resize',
      id: ann.id,
      handle,
      aspect: ann.type === 'signature' ? ann.aspect : null,
      orig: { x: ann.x, y: ann.y, w: ann.w, h: ann.h },
      snapshot: { x: ann.x, y: ann.y, w: ann.w, h: ann.h },
      latest: null,
    }
  }

  const cursorClass =
    readonly
      ? 'cursor-default'
      : tool === 'select'
        ? 'cursor-select'
        : tool === 'text'
          ? 'cursor-text'
          : tool === 'signature'
            ? 'cursor-copy'
            : 'cursor-crosshair'

  return (
    <section
      ref={wrapRef}
      className="pdf-page-shell"
      data-page-index={pageIndex}
      data-testid={`pdf-page-${pageIndex + 1}`}
    >
      <div className="pdf-page-surface" style={{ width: size.w, height: size.h }}>
        <canvas ref={canvasRef} className="pdf-page-canvas" />
        <div
          ref={overlayRef}
          className={`pdf-overlay ${cursorClass}`}
          data-testid={`page-overlay-${pageIndex + 1}`}
          onPointerDown={onOverlayPointerDown}
          onPointerMove={onOverlayPointerMove}
          onPointerUp={onOverlayPointerUp}
          onPointerCancel={onOverlayPointerUp}
        >
          {pageItem.annotations.map(ann => {
            const isSel = selectedId === ann.id
            const isEditing = editingTextId === ann.id
            const geom = liveGeom && liveGeom.id === ann.id ? liveGeom : ann
            const style = {
              left: `${geom.x * 100}%`,
              top: `${geom.y * 100}%`,
              width: `${geom.w * 100}%`,
              height: `${geom.h * 100}%`,
            }

            return (
              <div
                key={ann.id}
                className={`ann-item ann-${ann.type}${isSel ? ' selected' : ''}${isEditing ? ' is-editing' : ''}`}
                data-ann-id={ann.id}
                data-ann-type={ann.type}
                style={style}
                onPointerDown={e => startMove(e, ann)}
                onDoubleClick={e => {
                  if (ann.type === 'text' && !readonly) {
                    e.stopPropagation()
                    onSelectAnnotation(ann.id)
                    onStartEditText(ann.id)
                  }
                }}
              >
                {ann.type === 'highlight' && (
                  <div className="ann-highlight-fill" style={{ background: ann.color || '#fde047' }} />
                )}

                {ann.type === 'box' && (
                  <div className="ann-box-frame" style={{ borderColor: ann.color || '#dc2626' }} />
                )}

                {ann.type === 'redaction' && (
                  <div className="ann-redaction-fill">
                    <span className="ann-redaction-tag">{t('redactionTag')}</span>
                  </div>
                )}

                {ann.type === 'signature' && ann.dataUrl && (
                  <img className="ann-signature-img" src={ann.dataUrl} alt="" draggable={false} />
                )}

                {ann.type === 'text' && (
                  <div
                    className={`ann-text-card${isEditing ? ' editing' : ''}`}
                    style={{
                      borderColor: ann.color || '#dc2626',
                      color: ann.color || '#dc2626',
                      fontSize: `${Math.max(10, Math.round((ann.fontSize || 13) * zoom))}px`,
                    }}
                  >
                    {isEditing ? (
                      <textarea
                        className="ann-text-input"
                        data-testid="inline-text-input"
                        autoFocus
                        value={ann.text}
                        placeholder={t('textPlaceholder')}
                        onPointerDown={e => e.stopPropagation()}
                        onCompositionStart={() => {
                          composingRef.current = true
                        }}
                        onCompositionEnd={() => {
                          composingRef.current = false
                        }}
                        onChange={e => onUpdateAnnotation(pageIndex, ann.id, { text: e.target.value }, { transient: true })}
                        onKeyDown={e => {
                          if (composingRef.current) return
                          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                            e.preventDefault()
                            onFinishEditText(ann.id)
                          } else if (e.key === 'Escape') {
                            e.preventDefault()
                            onFinishEditText(ann.id)
                          }
                        }}
                        onBlur={() => onFinishEditText(ann.id)}
                      />
                    ) : (
                      <div className="ann-text-display">{ann.text}</div>
                    )}
                  </div>
                )}

                {isSel && !isEditing && !readonly && (
                  <>
                    <div className="ann-actions" onPointerDown={e => e.stopPropagation()}>
                      {ann.type === 'text' && (
                        <button
                          type="button"
                          className="ann-action-btn"
                          title={t('editText')}
                          aria-label={t('editText')}
                          onClick={() => onStartEditText(ann.id)}
                        >
                          <Pencil size={12} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="ann-action-btn danger"
                        title={t('deleteItem')}
                        aria-label={t('deleteItem')}
                        onClick={() => onDeleteAnnotation(pageIndex, ann.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    {HANDLES.map(h => (
                      <span
                        key={h}
                        className={`ann-handle handle-${h}`}
                        onPointerDown={e => startResize(e, ann, h)}
                      />
                    ))}
                  </>
                )}

                {isEditing && !readonly && (
                  <div className="ann-actions" onPointerDown={e => e.preventDefault()}>
                    <button
                      type="button"
                      className="ann-action-btn confirm"
                      title={t('textDone')}
                      aria-label={t('textDone')}
                      onClick={() => onFinishEditText(ann.id)}
                    >
                      <Check size={12} />
                    </button>
                  </div>
                )}
              </div>
            )
          })}

          {draft && (
            <div
              className={`ann-draft ann-draft-${tool}`}
              style={{
                left: `${draft.x * 100}%`,
                top: `${draft.y * 100}%`,
                width: `${draft.w * 100}%`,
                height: `${draft.h * 100}%`,
                background: tool === 'highlight' ? activeColor : tool === 'redaction' ? '#000000' : 'transparent',
                borderColor: tool === 'box' ? activeColor : tool === 'redaction' ? '#ef4444' : undefined,
              }}
            />
          )}
        </div>
      </div>
      <div className="pdf-page-caption">
        <span>{t('pageLabel', pageIndex + 1)}</span>
        {pageItem.extraRotation !== 0 && <span>· {pageItem.extraRotation}°</span>}
      </div>
    </section>
  )
})
