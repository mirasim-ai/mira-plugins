const ImageEngine = (() => {
  const HANDLE_R = 5.5, MIN_RECT = 8, MAX_HIST = 60
  const FF = '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif'
  const clone = v => JSON.parse(JSON.stringify(v))
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const rrect = (ctx, x, y, w, h, r) => {
    ctx.beginPath()
    if (typeof ctx.roundRect === 'function' && r > 0.5) ctx.roundRect(x, y, w, h, r)
    else ctx.rect(x, y, w, h)
  }
  const distToSeg = (px, py, x1, y1, x2, y2) => {
    const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy
    if (len2 < 1e-4) return Math.hypot(px - x1, py - y1)
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1)
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
  }

  function createEngine() {
    let orig = null, base = null, baseCtx = null, baseRev = 0
    let ops = [], items = [], selectedId = null, draft = null
    let cropRect = null, cropRatio = null, comparing = false
    let nextId = 1, history = [], hIdx = -1, savedIdx = -1
    const mosaicCache = new Map()

    const scaleFactor = () => base ? clamp(Math.max(base.width, base.height) / 1100, 0.75, 2.8) : 1
    const strokePx = lv => Math.round((lv === 's' ? 2.5 : lv === 'l' ? 7.5 : 4.5) * scaleFactor() * 10) / 10
    const fontPx = lv => Math.round((lv === 's' ? 16 : lv === 'l' ? 30 : 22) * scaleFactor())
    const mosaicBlockPx = lv => Math.max(6, Math.round((lv === 's' ? 8 : lv === 'l' ? 20 : 12) * scaleFactor()))

    function rebuildBase() {
      if (!orig) return
      let cur = document.createElement('canvas')
      cur.width = orig.width; cur.height = orig.height
      cur.getContext('2d').drawImage(orig, 0, 0)
      for (const op of ops) {
        const next = document.createElement('canvas')
        if (op.type === 'rotate90') {
          next.width = cur.height; next.height = cur.width
          const g = next.getContext('2d')
          g.translate(next.width, 0); g.rotate(Math.PI / 2); g.drawImage(cur, 0, 0)
        } else if (op.type === 'flipH') {
          next.width = cur.width; next.height = cur.height
          const g = next.getContext('2d')
          g.translate(next.width, 0); g.scale(-1, 1); g.drawImage(cur, 0, 0)
        } else if (op.type === 'crop') {
          const x = clamp(Math.round(op.x), 0, Math.max(0, cur.width - 1))
          const y = clamp(Math.round(op.y), 0, Math.max(0, cur.height - 1))
          const w = clamp(Math.round(op.w), 1, cur.width - x)
          const h = clamp(Math.round(op.h), 1, cur.height - y)
          next.width = w; next.height = h
          next.getContext('2d').drawImage(cur, x, y, w, h, 0, 0, w, h)
        }
        cur = next
      }
      base = cur
      baseCtx = base.getContext('2d', { willReadFrequently: true })
      baseRev++
      mosaicCache.clear()
    }

    function pushHistory() {
      if (hIdx < history.length - 1) {
        history = history.slice(0, hIdx + 1)
        if (savedIdx > hIdx) savedIdx = -1
      }
      history.push({ ops: clone(ops), items: clone(items) })
      if (history.length > MAX_HIST) { history.shift(); savedIdx = savedIdx > 0 ? savedIdx - 1 : -1 }
      hIdx = history.length - 1
    }

    function loadImage(img) {
      const c = document.createElement('canvas')
      c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height
      c.getContext('2d').drawImage(img, 0, 0)
      orig = c; ops = []; items = []; selectedId = null; draft = null
      cropRect = null; cropRatio = null; comparing = false; nextId = 1
      rebuildBase()
      history = [{ ops: [], items: [] }]; hIdx = 0; savedIdx = 0
    }

    const hasImage = () => !!base
    const getSize = () => {
      const s = comparing && orig ? orig : base
      return s ? { width: s.width, height: s.height } : { width: 0, height: 0 }
    }
    const getWorkingSize = () => base ? { width: base.width, height: base.height } : { width: 0, height: 0 }
    const getOriginalSize = () => orig ? { width: orig.width, height: orig.height } : { width: 0, height: 0 }
    const isDirty = () => hIdx !== savedIdx
    const markSaved = () => { savedIdx = hIdx }
    const canUndo = () => hIdx > 0
    const canRedo = () => hIdx < history.length - 1
    const hasEditsFromOriginal = () => ops.length > 0 || items.length > 0

    function applySnapshot(idx) {
      const snap = history[idx]
      if (!snap) return false
      const opsChanged = JSON.stringify(ops) !== JSON.stringify(snap.ops)
      ops = clone(snap.ops); items = clone(snap.items); hIdx = idx
      if (selectedId && !items.some(i => i.id === selectedId)) selectedId = null
      if (opsChanged) rebuildBase()
      return true
    }

    const undo = () => canUndo() ? applySnapshot(hIdx - 1) : false
    const redo = () => canRedo() ? applySnapshot(hIdx + 1) : false
    function resetToOriginal() {
      if (!orig || (!ops.length && !items.length)) return false
      ops = []; items = []; selectedId = null; draft = null; cropRect = null
      rebuildBase(); pushHistory()
      return true
    }

    function addItem(item, opts) { item.id = nextId++; items.push(item); selectedId = opts?.select === false ? null : item.id; pushHistory(); return item }
    function updateItem(id, patch, commit) {
      const it = items.find(i => i.id === id)
      if (!it) return null
      Object.assign(it, patch)
      if (commit) pushHistory()
      return it
    }
    function deleteSelected() {
      const idx = items.findIndex(i => i.id === selectedId)
      if (idx < 0) return false
      items.splice(idx, 1); selectedId = null; pushHistory(); return true
    }
    const getSelected = () => items.find(i => i.id === selectedId) || null
    const setSelected = id => { selectedId = id || null }
    const getItems = () => items
    const setDraft = d => { draft = d }
    const getDraft = () => draft
    const setComparing = v => { comparing = !!v }
    const isComparing = () => comparing

    function measureTextItem(item, ctx) {
      const c = ctx || baseCtx, size = Math.max(10, item.fontSize || 22)
      c.save(); c.font = `600 ${size}px ${FF}`
      const lines = String(item.text || '').split('\n')
      let maxW = 0
      for (const l of lines) maxW = Math.max(maxW, c.measureText(l || ' ').width)
      c.restore()
      const lineH = Math.round(size * 1.32)
      const padX = Math.round(size * (item.pill ? 0.56 : 0.2))
      const padY = Math.round(size * (item.pill ? 0.34 : 0.14))
      return {
        x: item.x, y: item.y,
        w: Math.max(24, Math.ceil(maxW + padX * 2)),
        h: Math.max(lineH + padY * 2, Math.ceil(lines.length * lineH + padY * 2)),
        lineH, padX, padY, lines, size
      }
    }

    function getItemBounds(item, ctx) {
      if (item.type === 'rect' || item.type === 'mosaic') {
        return { x: item.w >= 0 ? item.x : item.x + item.w, y: item.h >= 0 ? item.y : item.y + item.h, w: Math.abs(item.w), h: Math.abs(item.h) }
      }
      if (item.type === 'arrow') {
        return { x: Math.min(item.x1, item.x2), y: Math.min(item.y1, item.y2), w: Math.abs(item.x2 - item.x1), h: Math.abs(item.y2 - item.y1) }
      }
      if (item.type === 'brush') {
        if (!item.points.length) return { x: 0, y: 0, w: 0, h: 0 }
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (const p of item.points) {
          if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y
          if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y
        }
        const pad = (item.strokeWidth || 4) / 2
        return { x: minX - pad, y: minY - pad, w: Math.max(8, maxX - minX + pad * 2), h: Math.max(8, maxY - minY + pad * 2) }
      }
      if (item.type === 'text') {
        const m = measureTextItem(item, ctx)
        return { x: m.x, y: m.y, w: m.w, h: m.h }
      }
      return { x: 0, y: 0, w: 0, h: 0 }
    }

    // True pixel-level mosaic block averaging cached per (baseRev, blockSize) so draw/move/resize stays 60fps.
    function getMosaicSheet(blockSize) {
      if (!base || !baseCtx) return null
      const bs = Math.max(6, Math.round(blockSize || 16))
      const key = `${baseRev}:${bs}`
      const hit = mosaicCache.get(key)
      if (hit) return hit

      const W = base.width, H = base.height
      const cols = Math.ceil(W / bs), rows = Math.ceil(H / bs)
      const src = baseCtx.getImageData(0, 0, W, H).data
      const tinyData = new ImageData(cols, rows), dst = tinyData.data
      for (let gy = 0; gy < rows; gy++) {
        const y0 = gy * bs, y1 = Math.min(y0 + bs, H)
        for (let gx = 0; gx < cols; gx++) {
          const x0 = gx * bs, x1 = Math.min(x0 + bs, W)
          const count = (x1 - x0) * (y1 - y0)
          let sr = 0, sg = 0, sb = 0, sa = 0
          for (let y = y0; y < y1; y++) {
            for (let x = x0, i = (y * W + x0) * 4; x < x1; x++, i += 4) {
              sr += src[i]; sg += src[i + 1]; sb += src[i + 2]; sa += src[i + 3]
            }
          }
          const di = (gy * cols + gx) * 4
          dst[di] = Math.round(sr / count)
          dst[di + 1] = Math.round(sg / count)
          dst[di + 2] = Math.round(sb / count)
          dst[di + 3] = Math.round(sa / count)
        }
      }
      const tiny = document.createElement('canvas')
      tiny.width = cols; tiny.height = rows
      tiny.getContext('2d').putImageData(tinyData, 0, 0)

      const sheet = document.createElement('canvas')
      sheet.width = cols * bs; sheet.height = rows * bs
      const sg = sheet.getContext('2d')
      sg.imageSmoothingEnabled = false
      sg.drawImage(tiny, 0, 0, sheet.width, sheet.height)

      if (mosaicCache.size > 12) mosaicCache.clear()
      mosaicCache.set(key, sheet)
      return sheet
    }

    function drawItem(ctx, item) {
      ctx.save()
      if (item.type === 'mosaic') {
        const b = getItemBounds(item)
        if (b.w >= 2 && b.h >= 2) {
          if (item.mode === 'blackout') {
            ctx.fillStyle = '#111214'; ctx.fillRect(b.x, b.y, b.w, b.h)
          } else {
            const rx = clamp(Math.floor(b.x), 0, base.width), ry = clamp(Math.floor(b.y), 0, base.height)
            const rx2 = clamp(Math.ceil(b.x + b.w), 0, base.width), ry2 = clamp(Math.ceil(b.y + b.h), 0, base.height)
            const rw = rx2 - rx, rh = ry2 - ry
            const sheet = rw > 0 && rh > 0 ? getMosaicSheet(item.blockSize) : null
            if (sheet) { ctx.imageSmoothingEnabled = false; ctx.drawImage(sheet, rx, ry, rw, rh, rx, ry, rw, rh) }
          }
        }
      } else if (item.type === 'rect') {
        const b = getItemBounds(item), sw = item.strokeWidth || 4
        ctx.strokeStyle = item.color; ctx.lineWidth = sw; ctx.lineJoin = 'round'
        ctx.shadowColor = 'rgba(0,0,0,0.16)'; ctx.shadowBlur = Math.max(2, sw * 0.7); ctx.shadowOffsetY = 1
        rrect(ctx, b.x, b.y, b.w, b.h, Math.min(4 * scaleFactor(), b.w / 4, b.h / 4))
        ctx.stroke()
      } else if (item.type === 'arrow') {
        const dx = item.x2 - item.x1, dy = item.y2 - item.y1, dist = Math.hypot(dx, dy)
        if (dist >= 2) {
          const ang = Math.atan2(dy, dx), sw = item.strokeWidth || 4.5
          const headLen = Math.min(dist * 0.52, Math.max(15 * scaleFactor(), sw * 4.2))
          const halfW = headLen * 0.44, shaftEnd = Math.max(0, dist - headLen * 0.72)
          ctx.strokeStyle = ctx.fillStyle = item.color
          ctx.lineWidth = sw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
          ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = Math.max(2, sw * 0.7); ctx.shadowOffsetY = 1
          if (shaftEnd > 1) {
            ctx.beginPath(); ctx.moveTo(item.x1, item.y1)
            ctx.lineTo(item.x1 + Math.cos(ang) * shaftEnd, item.y1 + Math.sin(ang) * shaftEnd); ctx.stroke()
          }
          const bx = item.x2 - Math.cos(ang) * headLen, by = item.y2 - Math.sin(ang) * headLen
          const px = -Math.sin(ang) * halfW, py = Math.cos(ang) * halfW
          const nx = item.x2 - Math.cos(ang) * (headLen * 0.8), ny = item.y2 - Math.sin(ang) * (headLen * 0.8)
          ctx.beginPath(); ctx.moveTo(item.x2, item.y2); ctx.lineTo(bx + px, by + py)
          ctx.lineTo(nx, ny); ctx.lineTo(bx - px, by - py); ctx.closePath(); ctx.fill()
        }
      } else if (item.type === 'brush' && item.points?.length) {
        const pts = item.points, sw = item.strokeWidth || 4
        ctx.strokeStyle = ctx.fillStyle = item.color
        ctx.lineWidth = sw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
        if (pts.length === 1) {
          ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, sw / 2, 0, Math.PI * 2); ctx.fill()
        } else {
          ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y)
          for (let i = 1; i < pts.length - 1; i++) {
            ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2)
          }
          ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y); ctx.stroke()
        }
      } else if (item.type === 'text' && item.text?.trim()) {
        const m = measureTextItem(item, ctx), isWhite = (item.color || '').toLowerCase() === '#ffffff'
        ctx.font = `600 ${m.size}px ${FF}`; ctx.textBaseline = 'top'
        if (item.pill) {
          ctx.save(); ctx.fillStyle = item.color
          ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = Math.max(4, m.size * 0.35); ctx.shadowOffsetY = 2
          rrect(ctx, m.x, m.y, m.w, m.h, Math.min(10 * scaleFactor(), m.h / 2)); ctx.fill(); ctx.restore()
          if (isWhite) { ctx.strokeStyle = 'rgba(24,24,27,0.18)'; ctx.lineWidth = Math.max(1, scaleFactor()); ctx.stroke() }
          ctx.fillStyle = isWhite ? '#18181b' : '#ffffff'
        } else {
          ctx.lineWidth = Math.max(3, m.size * 0.17); ctx.lineJoin = 'round'
          ctx.strokeStyle = isWhite ? 'rgba(17,18,20,0.75)' : 'rgba(255,255,255,0.92)'
          ctx.fillStyle = item.color
        }
        let cy = m.y + m.padY + Math.round(m.size * 0.1)
        for (const l of m.lines) {
          if (!item.pill) ctx.strokeText(l, m.x + m.padX, cy)
          ctx.fillText(l, m.x + m.padX, cy); cy += m.lineH
        }
      }
      ctx.restore()
    }

    function getHandles(item, ctx) {
      if (!item) return []
      if (item.type === 'arrow') return [{ id: 'start', x: item.x1, y: item.y1, cursor: 'grab' }, { id: 'end', x: item.x2, y: item.y2, cursor: 'grab' }]
      const b = getItemBounds(item, ctx)
      const corners = [
        { id: 'nw', x: b.x, y: b.y, cursor: 'nwse-resize' }, { id: 'ne', x: b.x + b.w, y: b.y, cursor: 'nesw-resize' },
        { id: 'se', x: b.x + b.w, y: b.y + b.h, cursor: 'nwse-resize' }, { id: 'sw', x: b.x, y: b.y + b.h, cursor: 'nesw-resize' }
      ]
      if (item.type === 'text' || item.type === 'brush') return corners
      return corners.concat([
        { id: 'n', x: b.x + b.w / 2, y: b.y, cursor: 'ns-resize' }, { id: 'e', x: b.x + b.w, y: b.y + b.h / 2, cursor: 'ew-resize' },
        { id: 's', x: b.x + b.w / 2, y: b.y + b.h, cursor: 'ns-resize' }, { id: 'w', x: b.x, y: b.y + b.h / 2, cursor: 'ew-resize' }
      ])
    }

    function hitTestHandle(px, py, zoom) {
      const sel = getSelected()
      if (!sel) return null
      const tol = Math.max(10, HANDLE_R * 2) / zoom
      return getHandles(sel).find(h => Math.hypot(px - h.x, py - h.y) <= tol) || null
    }

    function hitTestSelected(px, py, zoom) {
      const sel = getSelected()
      if (!sel) return false
      const tol = Math.max(8 / zoom, 6)
      if (sel.type === 'mosaic' || sel.type === 'text' || sel.type === 'rect') {
        const b = getItemBounds(sel), p = 6 / zoom
        return px >= b.x - p && px <= b.x + b.w + p && py >= b.y - p && py <= b.y + b.h + p
      }
      if (sel.type === 'arrow') {
        return distToSeg(px, py, sel.x1, sel.y1, sel.x2, sel.y2) <= Math.max(tol, (sel.strokeWidth || 4) + 8 / zoom)
      }
      if (sel.type === 'brush') {
        const pts = sel.points, t = Math.max(tol, (sel.strokeWidth || 4) / 2 + 6 / zoom)
        if (pts.length === 1) return Math.hypot(px - pts[0].x, py - pts[0].y) <= t
        for (let j = 0; j < pts.length - 1; j++) if (distToSeg(px, py, pts[j].x, pts[j].y, pts[j + 1].x, pts[j + 1].y) <= t) return true
      }
      return false
    }

    function hitTestItem(px, py, zoom) {
      const tol = Math.max(8 / zoom, 6)
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i]
        if (it.type === 'mosaic' || it.type === 'text') {
          const b = getItemBounds(it), p = 4 / zoom
          if (px >= b.x - p && px <= b.x + b.w + p && py >= b.y - p && py <= b.y + b.h + p) return it
        } else if (it.type === 'rect') {
          const b = getItemBounds(it), t = Math.max(tol, (it.strokeWidth || 4) / 2 + 4 / zoom)
          if (px >= b.x - t && px <= b.x + b.w + t && py >= b.y - t && py <= b.y + b.h + t &&
            !(px > b.x + t && px < b.x + b.w - t && py > b.y + t && py < b.y + b.h - t)) return it
        } else if (it.type === 'arrow') {
          if (distToSeg(px, py, it.x1, it.y1, it.x2, it.y2) <= Math.max(tol, (it.strokeWidth || 4) + 6 / zoom)) return it
        } else if (it.type === 'brush') {
          const pts = it.points, t = Math.max(tol, (it.strokeWidth || 4) / 2 + 5 / zoom)
          if (pts.length === 1 && Math.hypot(px - pts[0].x, py - pts[0].y) <= t) return it
          for (let j = 0; j < pts.length - 1; j++) if (distToSeg(px, py, pts[j].x, pts[j].y, pts[j + 1].x, pts[j + 1].y) <= t) return it
        }
      }
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i]
        if (it.type === 'rect') {
          const b = getItemBounds(it)
          if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return it
        }
      }
      return null
    }

    function moveItem(it, dx, dy) {
      if (it.type === 'rect' || it.type === 'mosaic' || it.type === 'text') { it.x += dx; it.y += dy }
      else if (it.type === 'arrow') { it.x1 += dx; it.y1 += dy; it.x2 += dx; it.y2 += dy }
      else if (it.type === 'brush') for (const p of it.points) { p.x += dx; p.y += dy }
    }

    function resizeItemFromSnap(it, snap, hid, px, py) {
      if (it.type === 'arrow') {
        if (hid === 'start') { it.x1 = px; it.y1 = py } else { it.x2 = px; it.y2 = py }
      } else if (it.type === 'rect' || it.type === 'mosaic') {
        let l = snap.x, t = snap.y, r = snap.x + snap.w, b = snap.y + snap.h
        if (hid.includes('w')) l = px; if (hid.includes('e')) r = px
        if (hid.includes('n')) t = py; if (hid.includes('s')) b = py
        it.x = Math.min(l, r); it.y = Math.min(t, b)
        it.w = Math.max(MIN_RECT, Math.abs(r - l)); it.h = Math.max(MIN_RECT, Math.abs(b - t))
      } else if (it.type === 'text') {
        const cx = snap.bounds.x + snap.bounds.w / 2, cy = snap.bounds.y + snap.bounds.h / 2
        const ratio = clamp(Math.max(12, Math.hypot(px - cx, py - cy)) / Math.max(12, Math.hypot(snap.bounds.w / 2, snap.bounds.h / 2)), 0.45, 3.2)
        it.fontSize = Math.round(clamp(snap.fontSize * ratio, 12, 96))
        const nb = getItemBounds(it); it.x = cx - nb.w / 2; it.y = cy - nb.h / 2
      } else if (it.type === 'brush') {
        const b = snap.bounds
        let l = b.x, t = b.y, r = b.x + b.w, bot = b.y + b.h
        if (hid.includes('w')) l = px; if (hid.includes('e')) r = px
        if (hid.includes('n')) t = py; if (hid.includes('s')) bot = py
        const nx = Math.min(l, r), ny = Math.min(t, bot)
        const sx = Math.max(10, Math.abs(r - l)) / Math.max(1, b.w)
        const sy = Math.max(10, Math.abs(bot - t)) / Math.max(1, b.h)
        it.points = snap.points.map(p => ({ x: nx + (p.x - b.x) * sx, y: ny + (p.y - b.y) * sy }))
      }
    }

    function initCropRect(ratio) {
      if (!base) return null
      cropRatio = ratio || null
      const W = base.width, H = base.height
      if (!cropRatio) {
        const mx = Math.round(W * 0.06), my = Math.round(H * 0.06)
        cropRect = { x: mx, y: my, w: Math.max(32, W - mx * 2), h: Math.max(32, H - my * 2) }
      } else {
        let cw = W * 0.88, ch = cw / cropRatio
        if (ch > H * 0.88) { ch = H * 0.88; cw = ch * cropRatio }
        cw = Math.max(32, Math.round(cw)); ch = Math.max(32, Math.round(ch))
        cropRect = { x: Math.round((W - cw) / 2), y: Math.round((H - ch) / 2), w: cw, h: ch }
      }
      return cropRect
    }
    const getCropRect = () => cropRect
    const getCropRatio = () => cropRatio
    const clearCrop = () => { cropRect = null; cropRatio = null }

    function hitTestCrop(px, py, zoom) {
      if (!cropRect) return null
      const c = cropRect, tol = 14 / zoom
      const hs = [
        { id: 'nw', x: c.x, y: c.y, cursor: 'nwse-resize' }, { id: 'ne', x: c.x + c.w, y: c.y, cursor: 'nesw-resize' },
        { id: 'se', x: c.x + c.w, y: c.y + c.h, cursor: 'nwse-resize' }, { id: 'sw', x: c.x, y: c.y + c.h, cursor: 'nesw-resize' },
        { id: 'n', x: c.x + c.w / 2, y: c.y, cursor: 'ns-resize' }, { id: 's', x: c.x + c.w / 2, y: c.y + c.h, cursor: 'ns-resize' },
        { id: 'w', x: c.x, y: c.y + c.h / 2, cursor: 'ew-resize' }, { id: 'e', x: c.x + c.w, y: c.y + c.h / 2, cursor: 'ew-resize' }
      ]
      for (const h of hs) if (Math.hypot(px - h.x, py - h.y) <= tol) return h
      if (px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h) return { id: 'move', cursor: 'move' }
      return null
    }

    function updateCropDrag(snap, hid, dx, dy, px, py) {
      if (!base || !cropRect) return
      const W = base.width, H = base.height, minS = 24
      if (hid === 'move') {
        cropRect = { x: clamp(Math.round(snap.x + dx), 0, W - snap.w), y: clamp(Math.round(snap.y + dy), 0, H - snap.h), w: snap.w, h: snap.h }
        return
      }
      let l = snap.x, t = snap.y, r = snap.x + snap.w, b = snap.y + snap.h
      if (hid.includes('w')) l = clamp(px, 0, r - minS)
      if (hid.includes('e')) r = clamp(px, l + minS, W)
      if (hid.includes('n')) t = clamp(py, 0, b - minS)
      if (hid.includes('s')) b = clamp(py, t + minS, H)
      let nw = r - l, nh = b - t
      if (cropRatio) {
        const anchorRight = hid.includes('w'), anchorBottom = hid.includes('n')
        if (hid === 'n' || hid === 's') {
          nw = Math.min(nh * cropRatio, W); nh = nw / cropRatio
          l = clamp((snap.x + snap.w / 2) - nw / 2, 0, W - nw)
          if (anchorBottom) t = clamp(b - nh, 0, H - nh)
        } else {
          const maxW = anchorRight ? r : W - l
          const maxH = anchorBottom ? b : H - t
          nw = Math.min(nw, maxW, maxH * cropRatio)
          nh = nw / cropRatio
          if (anchorRight) l = r - nw
          if (anchorBottom) t = b - nh
        }
      }
      cropRect = {
        x: clamp(Math.round(l), 0, Math.max(0, W - minS)),
        y: clamp(Math.round(t), 0, Math.max(0, H - minS)),
        w: clamp(Math.round(nw), minS, W),
        h: clamp(Math.round(nh), minS, H)
      }
    }

    function rotate90() {
      if (!base) return
      const oldW = base.width, oldH = base.height
      ops.push({ type: 'rotate90' })
      for (const it of items) {
        if (it.type === 'rect' || it.type === 'mosaic') {
          const b = getItemBounds(it); it.x = oldH - (b.y + b.h); it.y = b.x; it.w = b.h; it.h = b.w
        } else if (it.type === 'arrow') {
          const x1 = oldH - it.y1, y1 = it.x1, x2 = oldH - it.y2, y2 = it.x2
          it.x1 = x1; it.y1 = y1; it.x2 = x2; it.y2 = y2
        } else if (it.type === 'brush') {
          it.points = it.points.map(p => ({ x: oldH - p.y, y: p.x }))
        } else if (it.type === 'text') {
          const b = getItemBounds(it)
          it.x = clamp(oldH - (b.y + b.h / 2) - b.w / 2, 0, Math.max(0, oldH - b.w))
          it.y = clamp((b.x + b.w / 2) - b.h / 2, 0, Math.max(0, oldW - b.h))
        }
      }
      rebuildBase()
      if (cropRect) initCropRect(cropRatio)
      pushHistory()
    }

    function flipH() {
      if (!base) return
      const w = base.width
      ops.push({ type: 'flipH' })
      for (const it of items) {
        if (it.type === 'rect' || it.type === 'mosaic') { const b = getItemBounds(it); it.x = w - (b.x + b.w); it.y = b.y; it.w = b.w; it.h = b.h }
        else if (it.type === 'arrow') { it.x1 = w - it.x1; it.x2 = w - it.x2 }
        else if (it.type === 'brush') it.points = it.points.map(p => ({ x: w - p.x, y: p.y }))
        else if (it.type === 'text') { const b = getItemBounds(it); it.x = w - (b.x + b.w) }
      }
      rebuildBase()
      if (cropRect) cropRect = { x: w - (cropRect.x + cropRect.w), y: cropRect.y, w: cropRect.w, h: cropRect.h }
      pushHistory()
    }

    function applyCrop() {
      if (!base || !cropRect) return false
      const x = clamp(Math.round(cropRect.x), 0, base.width - 1)
      const y = clamp(Math.round(cropRect.y), 0, base.height - 1)
      const w = Math.min(clamp(Math.round(cropRect.w), 1, base.width), base.width - x)
      const h = Math.min(clamp(Math.round(cropRect.h), 1, base.height), base.height - y)
      if (w < 4 || h < 4) return false
      ops.push({ type: 'crop', x, y, w, h })
      items = items.filter(it => {
        moveItem(it, -x, -y)
        const b = getItemBounds(it)
        return b.x + b.w > 0 && b.y + b.h > 0 && b.x < w && b.y < h
      })
      if (selectedId && !items.some(i => i.id === selectedId)) selectedId = null
      cropRect = null; cropRatio = null
      rebuildBase(); pushHistory()
      return true
    }

    function drawSelectionChrome(ctx, item, zoom) {
      const inv = 1 / zoom
      ctx.save()
      if (item.type !== 'arrow') {
        const b = getItemBounds(item, ctx)
        ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.5 * inv; ctx.setLineDash([5 * inv, 4 * inv])
        ctx.strokeRect(b.x - 3 * inv, b.y - 3 * inv, b.w + 6 * inv, b.h + 6 * inv)
        ctx.setLineDash([])
      }
      for (const h of getHandles(item, ctx)) {
        ctx.beginPath(); ctx.arc(h.x, h.y, HANDLE_R * inv, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'; ctx.fill()
        ctx.lineWidth = 2 * inv; ctx.strokeStyle = '#2563eb'; ctx.stroke()
      }
      ctx.restore()
    }

    function drawCropOverlay(ctx, zoom) {
      if (!cropRect || !base) return
      const W = base.width, H = base.height, c = cropRect, inv = 1 / zoom
      ctx.save()
      ctx.fillStyle = 'rgba(12,15,22,0.56)'
      ctx.fillRect(0, 0, W, c.y); ctx.fillRect(0, c.y + c.h, W, H - (c.y + c.h))
      ctx.fillRect(0, c.y, c.x, c.h); ctx.fillRect(c.x + c.w, c.y, W - (c.x + c.w), c.h)

      ctx.strokeStyle = 'rgba(255,255,255,0.34)'; ctx.lineWidth = 1 * inv
      ctx.beginPath()
      for (let k = 1; k <= 2; k++) {
        ctx.moveTo(c.x + (c.w * k) / 3, c.y); ctx.lineTo(c.x + (c.w * k) / 3, c.y + c.h)
        ctx.moveTo(c.x, c.y + (c.h * k) / 3); ctx.lineTo(c.x + c.w, c.y + (c.h * k) / 3)
      }
      ctx.stroke()
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6 * inv; ctx.strokeRect(c.x, c.y, c.w, c.h)

      const arm = Math.min(18 * inv, c.w / 3, c.h / 3), thick = 3.5 * inv
      for (const [x, y, sx, sy] of [[c.x, c.y, 1, 1], [c.x + c.w, c.y, -1, 1], [c.x, c.y + c.h, 1, -1], [c.x + c.w, c.y + c.h, -1, -1]]) {
        for (const [st, lw] of [['rgba(0,0,0,0.45)', thick + 2 * inv], ['#ffffff', thick]]) {
          ctx.strokeStyle = st; ctx.lineWidth = lw; ctx.lineCap = 'square'
          ctx.beginPath(); ctx.moveTo(x + sx * arm, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * arm); ctx.stroke()
        }
      }
      const bar = Math.min(16 * inv, c.w / 4, c.h / 4)
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3 * inv; ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(c.x + c.w / 2 - bar / 2, c.y); ctx.lineTo(c.x + c.w / 2 + bar / 2, c.y)
      ctx.moveTo(c.x + c.w / 2 - bar / 2, c.y + c.h); ctx.lineTo(c.x + c.w / 2 + bar / 2, c.y + c.h)
      ctx.moveTo(c.x, c.y + c.h / 2 - bar / 2); ctx.lineTo(c.x, c.y + c.h / 2 + bar / 2)
      ctx.moveTo(c.x + c.w, c.y + c.h / 2 - bar / 2); ctx.lineTo(c.x + c.w, c.y + c.h / 2 + bar / 2)
      ctx.stroke()

      const label = `${Math.round(c.w)} × ${Math.round(c.h)}`, fz = 12 * inv
      ctx.font = `600 ${fz}px ${FF}`
      const pw = ctx.measureText(label).width + 14 * inv, ph = 22 * inv
      const bx = c.x + 8 * inv, by = c.y + c.h - ph - 8 * inv >= c.y + 6 * inv ? c.y + c.h - ph - 8 * inv : c.y + 8 * inv
      ctx.fillStyle = 'rgba(17,19,24,0.82)'; rrect(ctx, bx, by, pw, ph, 5 * inv); ctx.fill()
      ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle'; ctx.fillText(label, bx + 7 * inv, by + ph / 2)
      ctx.restore()
    }

    function renderViewport(canvas, zoom) {
      if (!base || !orig) return
      const src = comparing ? orig : base, dpr = Math.min(window.devicePixelRatio || 1, 3)
      const cssW = Math.max(1, Math.round(src.width * zoom)), cssH = Math.max(1, Math.round(src.height * zoom))
      const pxW = Math.max(1, Math.round(cssW * dpr)), pxH = Math.max(1, Math.round(cssH * dpr))
      if (canvas.width !== pxW || canvas.height !== pxH) { canvas.width = pxW; canvas.height = pxH }
      canvas.style.width = `${cssW}px`; canvas.style.height = `${cssH}px`
      const ctx = canvas.getContext('2d')
      ctx.setTransform(pxW / src.width, 0, 0, pxH / src.height, 0, 0)
      ctx.clearRect(0, 0, src.width, src.height)
      ctx.drawImage(src, 0, 0)
      if (comparing) return
      for (const it of items) drawItem(ctx, it)
      if (draft) drawItem(ctx, draft)
      if (cropRect) drawCropOverlay(ctx, zoom)
      else { const sel = getSelected(); if (sel) drawSelectionChrome(ctx, sel, zoom) }
    }

    function renderFullResCanvas(mime) {
      if (!base) return null
      const out = document.createElement('canvas')
      out.width = base.width; out.height = base.height
      const ctx = out.getContext('2d')
      if (mime === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, out.width, out.height) }
      ctx.drawImage(base, 0, 0)
      for (const it of items) drawItem(ctx, it)
      return out
    }

    async function exportBytes(mime, quality) {
      const m = mime || 'image/png', out = renderFullResCanvas(m)
      if (!out) throw { code: 'unavailable' }
      const blob = await new Promise((res, rej) => out.toBlob(b => b ? res(b) : rej({ code: 'unavailable' }), m, m === 'image/png' ? undefined : (quality ?? 0.92)))
      return new Uint8Array(await blob.arrayBuffer())
    }

    return {
      loadImage, hasImage, getSize, getWorkingSize, getOriginalSize,
      isDirty, markSaved, canUndo, canRedo, undo, redo, resetToOriginal, hasEditsFromOriginal,
      addItem, updateItem, deleteSelected, getSelected, setSelected, getItems,
      setDraft, getDraft, setComparing, isComparing,
      strokePx, fontPx, mosaicBlockPx,
      getItemBounds, measureTextItem, hitTestHandle, hitTestSelected, hitTestItem, moveItem, resizeItemFromSnap,
      initCropRect, getCropRect, getCropRatio, clearCrop, hitTestCrop, updateCropDrag,
      rotate90, flipH, applyCrop,
      renderViewport, renderFullResCanvas, exportBytes, pushHistory
    }
  }

  return { createEngine }
})()
