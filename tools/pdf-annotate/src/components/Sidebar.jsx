import { memo, useEffect, useRef } from 'react'
import { ArrowDown, ArrowUp, FilePlus2, RotateCw, ShieldAlert, Trash2 } from 'lucide-react'
import { renderPageToCanvas } from '../pdf-engine.js'

const THUMB_WIDTH = 148

const ThumbItem = memo(function ThumbItem({
  pageItem,
  index,
  active,
  pdfDoc,
  onSelect,
  t,
}) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !pdfDoc) return
    let cancelled = false
    let task = null

    async function paint() {
      const page = await pdfDoc.getPage(pageItem.sourcePageIndex + 1)
      if (cancelled) return
      const rot = (((page.rotate || 0) + pageItem.extraRotation) % 360 + 360) % 360
      const base = page.getViewport({ scale: 1, rotation: rot })
      const scale = Math.min(THUMB_WIDTH / base.width, 196 / base.height)
      const res = await renderPageToCanvas(pdfDoc, pageItem.sourcePageIndex, canvas, scale, pageItem.extraRotation, {
        dpr: Math.min(window.devicePixelRatio || 1, 2),
      })
      task = res.task
      await task.promise
    }

    paint().catch(() => {})
    return () => {
      cancelled = true
      try {
        task?.cancel()
      } catch {}
    }
  }, [pdfDoc, pageItem.sourcePageIndex, pageItem.extraRotation])

  const redactions = pageItem.annotations.filter(a => a.type === 'redaction').length
  const totalAnns = pageItem.annotations.length

  return (
    <button
      type="button"
      className={`thumb-card${active ? ' active' : ''}`}
      data-testid={`thumb-page-${index + 1}`}
      aria-current={active ? 'page' : undefined}
      onClick={() => onSelect(index)}
    >
      <div className="thumb-frame">
        <canvas ref={canvasRef} className="thumb-canvas" />
        <div className="thumb-mini-overlay" aria-hidden="true">
          {pageItem.annotations.map(a => (
            <span
              key={a.id}
              className={`thumb-mark thumb-mark-${a.type}`}
              style={{
                left: `${a.x * 100}%`,
                top: `${a.y * 100}%`,
                width: `${a.w * 100}%`,
                height: `${a.h * 100}%`,
                background:
                  a.type === 'redaction'
                    ? '#000'
                    : a.type === 'highlight'
                      ? a.color || '#fde047'
                      : 'transparent',
                borderColor: a.type === 'box' || a.type === 'text' ? a.color || '#dc2626' : undefined,
              }}
            />
          ))}
        </div>
      </div>
      <div className="thumb-meta">
        <span className="thumb-num">{index + 1}</span>
        {pageItem.extraRotation !== 0 && <span className="thumb-pill">{pageItem.extraRotation}°</span>}
        {redactions > 0 && (
          <span className="thumb-pill redact" title={t('redactionTag')}>
            <ShieldAlert size={11} />
            {redactions}
          </span>
        )}
        {totalAnns > redactions && <span className="thumb-pill count">{totalAnns - redactions}</span>}
      </div>
    </button>
  )
})

export const Sidebar = memo(function Sidebar({
  pages,
  activeIndex,
  pdfDocs,
  onSelectPage,
  onRotate,
  onMoveUp,
  onMoveDown,
  onDelete,
  onMergeClick,
  readonly,
  t,
}) {
  const canDelete = !readonly && pages.length > 1
  const canUp = !readonly && activeIndex > 0
  const canDown = !readonly && activeIndex < pages.length - 1

  return (
    <aside className="pdf-sidebar" aria-label={t('toggleSidebar')}>
      <div className="sidebar-head">
        <span className="sidebar-count">{t('pagesCount', pages.length)}</span>
        {!readonly && (
          <button
            type="button"
            className="sidebar-merge-btn"
            data-testid="btn-merge-pdf"
            title={t('mergePdf')}
            onClick={onMergeClick}
          >
            <FilePlus2 size={13} />
            <span>{t('mergeShort')}</span>
          </button>
        )}
      </div>

      <div className="sidebar-list">
        {pages.map((pageItem, idx) => (
          <ThumbItem
            key={pageItem.id}
            pageItem={pageItem}
            index={idx}
            active={idx === activeIndex}
            pdfDoc={pdfDocs[pageItem.sourceIndex]}
            onSelect={onSelectPage}
            t={t}
          />
        ))}
      </div>

      {!readonly && (
        <div className="sidebar-foot" aria-label="Page controls">
          <button
            type="button"
            className="icon-btn"
            data-testid="btn-rotate-page"
            title={t('rotatePage')}
            aria-label={t('rotatePage')}
            onClick={() => onRotate(activeIndex)}
          >
            <RotateCw size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            data-testid="btn-move-up"
            title={t('moveUp')}
            aria-label={t('moveUp')}
            disabled={!canUp}
            onClick={() => onMoveUp(activeIndex)}
          >
            <ArrowUp size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            data-testid="btn-move-down"
            title={t('moveDown')}
            aria-label={t('moveDown')}
            disabled={!canDown}
            onClick={() => onMoveDown(activeIndex)}
          >
            <ArrowDown size={15} />
          </button>
          <button
            type="button"
            className="icon-btn danger"
            data-testid="btn-delete-page"
            title={canDelete ? t('deletePage') : t('lastPageTip')}
            aria-label={t('deletePage')}
            disabled={!canDelete}
            onClick={() => onDelete(activeIndex)}
          >
            <Trash2 size={15} />
          </button>
        </div>
      )}
    </aside>
  )
})
