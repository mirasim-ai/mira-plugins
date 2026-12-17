// Immutable page & annotation state model + undo/redo helpers.
let seq = 1
export const nextId = (prefix = 'id') => `${prefix}-${seq++}-${Math.random().toString(36).slice(2, 6)}`

export const HIGHLIGHT_COLORS = [
  { hex: '#fde047', key: 'colorYellow' },
  { hex: '#86efac', key: 'colorGreen' },
  { hex: '#f9a8d4', key: 'colorPink' },
]

export const BOX_COLORS = [
  { hex: '#dc2626', key: 'colorRed' },
  { hex: '#2563eb', key: 'colorBlue' },
  { hex: '#d97706', key: 'colorAmber' },
]

export const TEXT_COLORS = [
  { hex: '#dc2626', key: 'colorRed' },
  { hex: '#1d4ed8', key: 'colorBlue' },
  { hex: '#18181b', key: 'colorInk' },
]

export const INK_COLORS = [
  { hex: '#111827', key: 'inkBlack' },
  { hex: '#1d4ed8', key: 'inkCobalt' },
  { hex: '#b91c1c', key: 'inkRed' },
]

export function createPagesForSource(sourceIndex, pageCount) {
  return Array.from({ length: pageCount }, (_, i) => ({
    id: nextId('pg'),
    sourceIndex,
    sourcePageIndex: i,
    extraRotation: 0,
    annotations: [],
  }))
}

export function clamp01(v) {
  return Math.max(0, Math.min(1, v))
}

export function clampRect(r) {
  const w = Math.max(0.015, Math.min(1, r.w))
  const h = Math.max(0.012, Math.min(1, r.h))
  const x = Math.max(0, Math.min(1 - w, r.x))
  const y = Math.max(0, Math.min(1 - h, r.y))
  return { x, y, w, h }
}

// Transform normalized annotation boxes when a page rotates 90 degrees clockwise.
export function rotateRectCW(ann) {
  return clampRect({
    x: 1 - (ann.y + ann.h),
    y: ann.x,
    w: ann.h,
    h: ann.w,
  })
}

export function clonePages(pages) {
  return pages.map(p => ({
    ...p,
    annotations: p.annotations.map(a => ({ ...a })),
  }))
}

export function countRedactions(pages) {
  let n = 0
  for (const p of pages) {
    for (const a of p.annotations) {
      if (a.type === 'redaction') n++
    }
  }
  return n
}

export function hasAnyEdits(pages, initialCount) {
  if (pages.length !== initialCount) return true
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i]
    if (p.sourceIndex !== 0 || p.sourcePageIndex !== i || p.extraRotation !== 0 || p.annotations.length > 0) {
      return true
    }
  }
  return false
}
