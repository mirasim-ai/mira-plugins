(() => {
  const $ = id => document.getElementById(id)
  const canvas = $('view'), stage = $('stage'), board = $('board'), textInput = $('text-input')
  const engine = ImageEngine.createEngine()

  let lang = /^en\b/i.test(navigator.language || '') && !/^zh/i.test(document.documentElement.lang || '') ? 1 : 0
  const t = key => words[key]?.[lang] ?? words.unavailable[lang]

  let meta = null, currentMime = 'image/png', tool = 'select', color = '#dc2626'
  let sizeLevel = 'm', pillBg = true, mosaicMode = 'pixelate', mosaicSize = 'm'
  let zoom = 1, fitMode = true, busy = false, saved = false, stale = false, dirty = false
  let notice = null, stopWatch = null, drag = null, editingText = null, rafId = 0

  const toolBtns = [...document.querySelectorAll('.tool-btn')]
  const swatchBtns = [...document.querySelectorAll('.swatch')]
  const sizeBtns = [...document.querySelectorAll('.size-btn')]
  const mosaicModeBtns = [...document.querySelectorAll('.mosaic-mode-btn')]
  const mosaicSizeBtns = [...document.querySelectorAll('.msize-btn')]
  const ratioBtns = [...document.querySelectorAll('.ratio-btn')]

  const mimeFromName = (name, fb) => {
    const lo = String(name || '').toLowerCase()
    return /\.jpe?g$/.test(lo) ? 'image/jpeg' : lo.endsWith('.webp') ? 'image/webp' : lo.endsWith('.png') ? 'image/png' : (fb || 'image/png')
  }
  const fmtLabel = m => m === 'image/jpeg' ? 'JPG' : m === 'image/webp' ? 'WebP' : 'PNG'

  function decodeImage(bytes, mime) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(new Blob([bytes], { type: mime || 'image/png' }))
      const img = new Image()
      img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
      img.onerror = () => { URL.revokeObjectURL(url); reject({ code: 'decode_error' }) }
      img.src = url
    })
  }

  function inform(key, error, suffix) {
    notice = key ? { key, error: !!error, suffix: suffix || '' } : null
    const bar = $('notice')
    bar.hidden = !notice
    if (!notice) return
    bar.classList.toggle('error', notice.error)
    $('message').textContent = t(notice.key) + notice.suffix
    $('reload').hidden = !['changed', 'conflict', 'unavailable', 'decode_error'].includes(notice.key)
  }

  function localize() {
    document.querySelectorAll('[data-text]').forEach(el => { el.textContent = t(el.dataset.text) })
    document.querySelectorAll('[data-title]').forEach(el => {
      const s = t(el.dataset.title); el.title = s; el.setAttribute('aria-label', s)
    })
    $('language').textContent = t('langSwitch')
    $('copy-label').textContent = t(files.isTrial ? 'exportImg' : 'copy')
    $('copy').title = $('copy-label').textContent
    textInput.placeholder = t('textPlaceholder')
    if (notice) inform(notice.key, notice.error, notice.suffix)
    updateUI()
  }

  function computeFitZoom() {
    const s = engine.getSize()
    if (!s.width || !s.height) return 1
    return Math.max(0.1, Math.min(1, Math.max(120, stage.clientWidth - 48) / s.width, Math.max(120, stage.clientHeight - 48) / s.height))
  }

  function updateMetaInfo() {
    if (!engine.hasImage()) { $('meta-info').textContent = ''; return }
    const s = engine.getSize(), n = engine.getItems().length
    $('meta-info').textContent = [`${s.width} × ${s.height}`, fmtLabel(currentMime), ...(n ? [`${n} ${t('annotations')}`] : [])].join(' · ')
  }

  function render() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0 }
    if (!engine.hasImage()) return
    if (fitMode) zoom = computeFitZoom()
    engine.renderViewport(canvas, zoom)
    $('zoom-100').textContent = `${Math.round(zoom * 100)}%`
    updateMetaInfo()
    positionTextInput()
  }

  function scheduleRender() {
    if (rafId) return
    rafId = requestAnimationFrame(() => {
      rafId = 0
      render()
    })
  }

  function updateContextControls() {
    const sel = engine.getSelected()
    const showCrop = tool === 'crop'
    const showMosaic = !showCrop && (tool === 'mosaic' || (tool === 'select' && sel?.type === 'mosaic'))
    const showStyle = !showCrop && !showMosaic
    $('crop-controls').hidden = !showCrop
    $('mosaic-controls').hidden = !showMosaic
    $('style-controls').hidden = !showStyle
    $('pill-toggle').hidden = !(showStyle && (tool === 'text' || (tool === 'select' && sel?.type === 'text')))

    const ac = (tool === 'select' && sel?.color) ? sel.color : color
    swatchBtns.forEach(b => b.setAttribute('aria-checked', String(b.dataset.color.toLowerCase() === ac.toLowerCase())))
    sizeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.size === sizeLevel)))
    $('pill-toggle').setAttribute('aria-pressed', String((tool === 'select' && sel?.type === 'text') ? !!sel.pill : pillBg))

    const am = (tool === 'select' && sel?.type === 'mosaic') ? sel.mode : mosaicMode
    mosaicModeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === am)))
    $('mosaic-size-group').hidden = am === 'blackout'
    mosaicSizeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.msize === mosaicSize)))
  }

  function updateUI() {
    const hasImg = engine.hasImage(), writable = meta?.mode === 'edit' && hasImg, changed = hasImg && engine.isDirty()
    if (dirty !== changed) { dirty = changed; files.dirty(dirty) }
    toolBtns.forEach(b => { b.disabled = !writable || busy; b.setAttribute('aria-pressed', String(b.dataset.tool === tool)) })
    $('undo').disabled = !writable || busy || !engine.canUndo()
    $('redo').disabled = !writable || busy || !engine.canRedo()
    $('compare').disabled = !hasImg || busy || !engine.hasEditsFromOriginal()
    $('reset').disabled = !writable || busy || !engine.hasEditsFromOriginal()
    $('copy').disabled = !hasImg || busy || (!files.isTrial && !writable)
    $('save').disabled = !writable || busy || stale || !changed

    const st = $('state')
    st.classList.toggle('dirty', changed)
    st.textContent = busy ? '' : changed ? t('unsaved') : saved ? t(files.isTrial ? 'savedLocal' : 'saved') : ''

    const hints = { select: 'hintSelect', rect: 'hintRect', arrow: 'hintArrow', brush: 'hintBrush', text: 'hintText', mosaic: 'hintMosaic', crop: 'hintCrop' }
    $('hint').textContent = writable ? t(hints[tool] || 'hintSelect') : (hasImg ? t('hintReadonly') : '')
    canvas.style.cursor = engine.isComparing() || tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair'
    updateContextControls()
    updateMetaInfo()
  }

  function setTool(next) {
    if (tool === next) return
    commitTextEdit()
    if (tool === 'crop' && next !== 'crop') engine.clearCrop()
    tool = next
    if (tool === 'crop') {
      engine.setSelected(null); engine.initCropRect(null)
      ratioBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ratio === 'free')))
    } else if (tool !== 'select') engine.setSelected(null)
    updateUI(); render()
  }

  function clientToImage(cx, cy) {
    const r = canvas.getBoundingClientRect(), s = engine.getWorkingSize()
    return r.width && r.height ? { x: (cx - r.left) * (s.width / r.width), y: (cy - r.top) * (s.height / r.height) } : { x: 0, y: 0 }
  }

  function autoSizeTextInput() {
    if (!editingText) return
    textInput.style.height = 'auto'
    textInput.style.height = `${Math.max(30, textInput.scrollHeight + 4)}px`
    const longest = textInput.value.split('\n').reduce((m, l) => Math.max(m, l.length), 6)
    const fz = Math.max(12, Math.round(editingText.fontSize * zoom))
    textInput.style.width = `${Math.min(440, Math.max(132, Math.round(longest * fz * 0.95 + 28)))}px`
  }

  function positionTextInput() {
    if (!editingText) return
    const s = engine.getWorkingSize(), fz = Math.max(12, Math.round(editingText.fontSize * zoom))
    textInput.style.fontSize = `${fz}px`
    textInput.style.left = `${Math.max(4, Math.min(s.width * zoom - 140, editingText.x * zoom))}px`
    textInput.style.top = `${Math.max(4, Math.min(s.height * zoom - 42, editingText.y * zoom))}px`
    const isWhite = editingText.color.toLowerCase() === '#ffffff'
    textInput.style.background = editingText.pill ? editingText.color : 'var(--background)'
    textInput.style.color = editingText.pill ? (isWhite ? '#18181b' : '#ffffff') : (isWhite ? 'var(--foreground)' : editingText.color)
    autoSizeTextInput()
  }

  function openTextEdit(x, y, existing) {
    commitTextEdit()
    editingText = {
      id: existing ? existing.id : null, x: existing ? existing.x : x, y: existing ? existing.y : y,
      fontSize: existing ? existing.fontSize : engine.fontPx(sizeLevel),
      color: existing ? existing.color : color, pill: existing ? !!existing.pill : pillBg,
      prevText: existing ? existing.text : ''
    }
    if (existing) { existing.text = ''; render() }
    textInput.value = editingText.prevText
    textInput.hidden = false
    positionTextInput()
    textInput.focus()
    textInput.setSelectionRange(textInput.value.length, textInput.value.length)
  }

  function commitTextEdit(cancel) {
    if (!editingText) return
    const st = editingText; editingText = null
    const val = textInput.value.trim()
    textInput.hidden = true; textInput.value = ''
    if (st.id) {
      const target = engine.getItems().find(i => i.id === st.id)
      if (target) {
        if (cancel) target.text = st.prevText
        else if (!val) { engine.setSelected(st.id); engine.deleteSelected() }
        else {
          target.text = val; target.color = st.color; target.pill = st.pill
          if (val !== st.prevText) engine.pushHistory()
          engine.setSelected(st.id)
        }
      }
    } else if (!cancel && val) {
      engine.addItem({ type: 'text', x: st.x, y: st.y, text: val, color: st.color, fontSize: st.fontSize, pill: st.pill })
    }
    saved = false; updateUI(); render()
  }

  textInput.addEventListener('input', autoSizeTextInput)
  textInput.addEventListener('keydown', e => {
    if (e.isComposing) return
    if (e.key === 'Escape') { e.preventDefault(); commitTextEdit(true) }
    else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitTextEdit(false) }
  })
  textInput.addEventListener('blur', () => { if (editingText) commitTextEdit(false) })

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || busy || !engine.hasImage() || meta?.mode !== 'edit' || engine.isComparing()) return
    if (editingText) { commitTextEdit(false); return }
    const p = clientToImage(e.clientX, e.clientY)
    if (tool === 'crop') {
      const hit = engine.hitTestCrop(p.x, p.y, zoom)
      if (!hit) return
      canvas.setPointerCapture(e.pointerId)
      drag = { kind: 'crop', handle: hit.id, start: p, snap: { ...engine.getCropRect() } }
      return
    }
    const sel = engine.getSelected()
    if (sel && tool !== 'brush') {
      const h = engine.hitTestHandle(p.x, p.y, zoom)
      if (h) {
        canvas.setPointerCapture(e.pointerId)
        drag = { kind: 'resize', item: sel, handle: h.id, start: p, moved: false, snap: { ...JSON.parse(JSON.stringify(sel)), bounds: engine.getItemBounds(sel) } }
        return
      }
      if (engine.hitTestSelected(p.x, p.y, zoom)) {
        canvas.setPointerCapture(e.pointerId)
        drag = { kind: 'move', item: sel, last: p, moved: false }
        return
      }
    }
    if (tool === 'select') {
      const hit = engine.hitTestItem(p.x, p.y, zoom)
      engine.setSelected(hit?.id || null); updateUI(); render()
      if (hit) { canvas.setPointerCapture(e.pointerId); drag = { kind: 'move', item: hit, last: p, moved: false } }
    } else if (tool === 'text') {
      e.preventDefault()
      engine.setSelected(null)
      const hit = engine.hitTestItem(p.x, p.y, zoom)
      openTextEdit(hit?.type === 'text' ? hit.x : p.x, hit?.type === 'text' ? hit.y : p.y, hit?.type === 'text' ? hit : null)
    } else {
      if (sel) { engine.setSelected(null); updateContextControls() }
      canvas.setPointerCapture(e.pointerId)
      const item = tool === 'rect' ? { type: 'rect', x: p.x, y: p.y, w: 0, h: 0, color, strokeWidth: engine.strokePx(sizeLevel) }
        : tool === 'arrow' ? { type: 'arrow', x1: p.x, y1: p.y, x2: p.x, y2: p.y, color, strokeWidth: engine.strokePx(sizeLevel) }
        : tool === 'brush' ? { type: 'brush', points: [{ x: p.x, y: p.y }], color, strokeWidth: engine.strokePx(sizeLevel) }
        : { type: 'mosaic', x: p.x, y: p.y, w: 0, h: 0, mode: mosaicMode, blockSize: engine.mosaicBlockPx(mosaicSize) }
      engine.setDraft(item); drag = { kind: 'draw', start: p, item }; render()
    }
  })

  canvas.addEventListener('pointermove', e => {
    if (!engine.hasImage() || engine.isComparing()) return
    const p = clientToImage(e.clientX, e.clientY)
    if (!drag) {
      if (tool === 'crop') canvas.style.cursor = engine.hitTestCrop(p.x, p.y, zoom)?.cursor || 'default'
      else if (tool !== 'brush' && engine.getSelected()) {
        const h = engine.hitTestHandle(p.x, p.y, zoom)
        if (h) canvas.style.cursor = h.cursor
        else if (engine.hitTestSelected(p.x, p.y, zoom)) canvas.style.cursor = 'move'
        else if (tool === 'select') canvas.style.cursor = engine.hitTestItem(p.x, p.y, zoom) ? 'move' : 'default'
        else canvas.style.cursor = tool === 'text' ? 'text' : 'crosshair'
      } else if (tool === 'select') canvas.style.cursor = engine.hitTestItem(p.x, p.y, zoom) ? 'move' : 'default'
      else canvas.style.cursor = tool === 'text' ? 'text' : 'crosshair'
      return
    }
    if (drag.kind === 'crop') engine.updateCropDrag(drag.snap, drag.handle, p.x - drag.start.x, p.y - drag.start.y, p.x, p.y)
    else if (drag.kind === 'move') {
      const dx = p.x - drag.last.x, dy = p.y - drag.last.y
      if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) drag.moved = true
      engine.moveItem(drag.item, dx, dy); drag.last = p
    } else if (drag.kind === 'resize') { drag.moved = true; engine.resizeItemFromSnap(drag.item, drag.snap, drag.handle, p.x, p.y) }
    else if (drag.kind === 'draw') {
      const it = drag.item
      if (it.type === 'rect' || it.type === 'mosaic') { it.w = p.x - drag.start.x; it.h = p.y - drag.start.y }
      else if (it.type === 'arrow') { it.x2 = p.x; it.y2 = p.y }
      else if (it.type === 'brush') {
        const last = it.points[it.points.length - 1]
        if (Math.hypot(p.x - last.x, p.y - last.y) >= 2 / zoom) it.points.push({ x: p.x, y: p.y })
      }
    }
    scheduleRender()
  })

  function finishDrag(e) {
    if (!drag) return
    if (e?.pointerId != null) { try { canvas.releasePointerCapture(e.pointerId) } catch {} }
    const cur = drag; drag = null
    if (cur.kind === 'draw') {
      const it = cur.item; engine.setDraft(null)
      if (it.type === 'rect' || it.type === 'mosaic') {
        const x = it.w >= 0 ? it.x : it.x + it.w, y = it.h >= 0 ? it.y : it.y + it.h
        const w = Math.abs(it.w), h = Math.abs(it.h)
        if (w >= 6 && h >= 6) { it.x = x; it.y = y; it.w = w; it.h = h; engine.addItem(it); saved = false }
      } else if (it.type === 'arrow') {
        if (Math.hypot(it.x2 - it.x1, it.y2 - it.y1) >= 8) { engine.addItem(it); saved = false }
      } else if (it.type === 'brush') { engine.addItem(it, { select: false }); saved = false }
      updateUI(); render()
    } else if ((cur.kind === 'move' || cur.kind === 'resize') && cur.moved) {
      engine.pushHistory(); saved = false; updateUI(); render()
    }
  }
  canvas.addEventListener('pointerup', finishDrag)
  canvas.addEventListener('pointercancel', finishDrag)
  canvas.addEventListener('dblclick', e => {
    if (busy || !engine.hasImage() || meta?.mode !== 'edit' || tool === 'crop' || engine.isComparing()) return
    const p = clientToImage(e.clientX, e.clientY)
    const hit = engine.hitTestItem(p.x, p.y, zoom)
    if (hit?.type === 'text') { e.preventDefault(); openTextEdit(hit.x, hit.y, hit) }
  })

  // Keep inline text input focused when toggling color/size/pill in the toolbar.
  for (const el of [...swatchBtns, ...sizeBtns, $('pill-toggle')]) {
    el.addEventListener('mousedown', e => { if (editingText) e.preventDefault() })
  }

  // Toolbar bindings
  toolBtns.forEach(b => { b.onclick = () => setTool(b.dataset.tool) })
  swatchBtns.forEach(b => {
    b.onclick = () => {
      color = b.dataset.color
      const sel = engine.getSelected()
      if (sel && sel.type !== 'mosaic') { engine.updateItem(sel.id, { color }, true); saved = false }
      if (editingText) { editingText.color = color; positionTextInput() }
      updateUI(); render()
    }
  })
  sizeBtns.forEach(b => {
    b.onclick = () => {
      sizeLevel = b.dataset.size
      const sel = engine.getSelected()
      if (sel) {
        if (sel.type === 'text') engine.updateItem(sel.id, { fontSize: engine.fontPx(sizeLevel) }, true)
        else if (sel.type !== 'mosaic') engine.updateItem(sel.id, { strokeWidth: engine.strokePx(sizeLevel) }, true)
        saved = false
      }
      if (editingText) { editingText.fontSize = engine.fontPx(sizeLevel); positionTextInput() }
      updateUI(); render()
    }
  })
  $('pill-toggle').onclick = () => {
    pillBg = !pillBg
    const sel = engine.getSelected()
    if (sel?.type === 'text') { engine.updateItem(sel.id, { pill: pillBg }, true); saved = false }
    if (editingText) { editingText.pill = pillBg; positionTextInput() }
    updateUI(); render()
  }
  mosaicModeBtns.forEach(b => {
    b.onclick = () => {
      mosaicMode = b.dataset.mode
      const sel = engine.getSelected()
      if (sel?.type === 'mosaic') { engine.updateItem(sel.id, { mode: mosaicMode }, true); saved = false }
      updateUI(); render()
    }
  })
  mosaicSizeBtns.forEach(b => {
    b.onclick = () => {
      mosaicSize = b.dataset.msize
      const sel = engine.getSelected()
      if (sel?.type === 'mosaic') { engine.updateItem(sel.id, { blockSize: engine.mosaicBlockPx(mosaicSize) }, true); saved = false }
      updateUI(); render()
    }
  })
  ratioBtns.forEach(b => {
    b.onclick = () => {
      engine.initCropRect({ free: null, '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1 }[b.dataset.ratio] ?? null)
      ratioBtns.forEach(x => x.setAttribute('aria-pressed', String(x === b)))
      render()
    }
  })
  $('rotate-btn').onclick = () => { if (!busy && engine.hasImage()) { engine.rotate90(); saved = false; updateUI(); render() } }
  $('flip-btn').onclick = () => { if (!busy && engine.hasImage()) { engine.flipH(); saved = false; updateUI(); render() } }
  $('crop-cancel').onclick = () => { engine.clearCrop(); setTool('select') }
  $('crop-apply').onclick = () => { if (engine.applyCrop()) { saved = false; fitMode = true; tool = 'select'; updateUI(); render() } }
  $('undo').onclick = () => { commitTextEdit(); if (engine.undo()) { if (tool === 'crop') engine.initCropRect(engine.getCropRatio()); saved = false; updateUI(); render() } }
  $('redo').onclick = () => { commitTextEdit(); if (engine.redo()) { if (tool === 'crop') engine.initCropRect(engine.getCropRatio()); saved = false; updateUI(); render() } }
  $('reset').onclick = () => { if (!busy && engine.hasEditsFromOriginal()) { commitTextEdit(); if (engine.resetToOriginal()) { tool = 'select'; fitMode = true; saved = false; updateUI(); render() } } }

  // Hold to compare original
  function startCompare() {
    if (!engine.hasImage() || !engine.hasEditsFromOriginal() || busy) return
    commitTextEdit(); engine.setComparing(true)
    $('compare').setAttribute('aria-pressed', 'true'); $('compare-badge').hidden = false; render()
  }
  function stopCompare() {
    if (!engine.isComparing()) return
    engine.setComparing(false)
    $('compare').setAttribute('aria-pressed', 'false'); $('compare-badge').hidden = true; render()
  }
  $('compare').addEventListener('pointerdown', e => { if (e.button === 0) { e.preventDefault(); startCompare() } })
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('compare').addEventListener(ev, stopCompare)
  $('compare').addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); startCompare() } })
  $('compare').addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') stopCompare() })
  window.addEventListener('blur', stopCompare)

  // Zoom
  $('zoom-out').onclick = () => { fitMode = false; zoom = Math.max(0.1, Math.round((zoom / 1.25) * 100) / 100); render() }
  $('zoom-in').onclick = () => { fitMode = false; zoom = Math.min(4, Math.round((zoom * 1.25) * 100) / 100); render() }
  $('zoom-100').onclick = () => { fitMode = false; zoom = 1; render() }
  $('zoom-fit').onclick = () => { fitMode = true; render() }
  stage.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault(); fitMode = false; zoom = Math.max(0.1, Math.min(4, zoom * (e.deltaY < 0 ? 1.1 : 0.9))); render()
  }, { passive: false })

  function openDialog(qKey, aKey, defaultName) {
    const dlg = $('dialog'), input = $('filename')
    $('question').textContent = t(qKey); $('accept').textContent = t(aKey); $('invalid').textContent = ''
    input.hidden = defaultName === undefined; input.value = defaultName || ''
    return new Promise(resolve => {
      $('confirm-form').onsubmit = e => {
        e.preventDefault()
        if (defaultName === undefined) { dlg.close('ok'); return }
        const name = input.value.trim()
        if (!name || /[\\/]/.test(name) || !/\.(png|jpe?g|webp)$/i.test(name)) { $('invalid').textContent = t('invalidName'); input.focus(); return }
        dlg.close(name)
      }
      dlg.onclose = () => resolve(dlg.returnValue || '')
      dlg.showModal()
      if (defaultName !== undefined) { const dot = input.value.lastIndexOf('.'); input.focus(); input.setSelectionRange(0, dot > 0 ? dot : input.value.length) }
    })
  }
  $('back').onclick = () => $('dialog').close('')

  function watchFile() { stopWatch?.(); queueMicrotask(() => { stopWatch = files.watch(checkChange) }) }

  async function refresh(openFile) {
    if (busy) return
    if (!openFile && dirty && !await openDialog('discard', 'refresh')) return
    commitTextEdit(true); busy = true; inform('loading'); updateUI()
    try {
      const { meta: next, bytes, mime } = await files.read(openFile)
      const resolvedMime = mime || mimeFromName(next.name, 'image/png')
      engine.loadImage(await decodeImage(bytes, resolvedMime))
      meta = next; currentMime = resolvedMime; tool = 'select'; fitMode = true; saved = stale = false
      board.hidden = false; $('empty').hidden = true
      watchFile(); inform(null); updateUI(); render()
    } catch (e) {
      inform(e?.code || 'unavailable', true)
      if (!engine.hasImage()) { board.hidden = true; $('empty').hidden = false; $('empty').textContent = t(e?.code || 'unavailable') }
    } finally { busy = false; updateUI() }
  }

  const suggestCopy = n => /\.(png|jpe?g|webp)$/i.test(n || '') ? n.replace(/(\.(?:png|jpe?g|webp))$/i, '-annotated$1') : `${n || 'image'}-annotated.png`

  async function save(asCopy) {
    if (busy || !meta || !engine.hasImage()) return
    commitTextEdit()
    if (tool === 'crop') { engine.clearCrop(); tool = 'select'; render() }
    if (asCopy && files.isTrial && files.openExport) {
      files.openExport({
        defaultName: suggestCopy(meta.name), defaultMime: currentMime,
        renderBytes: (m, q) => engine.exportBytes(m, q),
        onExported: name => inform('exported', false, name)
      })
      return
    }
    if (meta.mode !== 'edit' || (!asCopy && (stale || !engine.isDirty()))) return
    const copyName = asCopy ? await openDialog('filename', 'copy', suggestCopy(meta.name)) : ''
    if (asCopy && !copyName) return
    busy = true; inform('saving'); updateUI()
    try {
      const bytes = await engine.exportBytes(copyName ? mimeFromName(copyName, currentMime) : currentMime)
      const res = await files.save(bytes, meta.hash, copyName || undefined)
      if (copyName) inform('copied', false, res?.name || copyName)
      else { meta.hash = res.hash; engine.markSaved(); watchFile(); saved = true; stale = false; inform(null) }
    } catch (e) {
      const code = e?.code || 'unavailable'
      if (code === 'conflict' && !asCopy) stale = true
      inform(code === 'conflict' && asCopy ? 'duplicate' : code, true)
    } finally { busy = false; updateUI() }
  }

  async function checkChange() {
    if (!meta || !files.visible()) return
    const prev = meta.hash
    try {
      const latest = await files.info()
      if (meta.hash !== prev || latest.hash === prev) return
      stale = true; saved = false
      inform(engine.isDirty() ? 'conflict' : 'changed', engine.isDirty())
      updateUI()
    } catch (e) { inform(e?.code || 'unavailable', true) }
  }

  document.addEventListener('keydown', e => {
    if (editingText || document.querySelector('dialog[open]')) return
    const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase()
    if (mod && k === 'z') { e.preventDefault(); (e.shiftKey ? $('redo') : $('undo')).click(); return }
    if (mod && k === 'y') { e.preventDefault(); $('redo').click(); return }
    if (mod && k === 's') { e.preventDefault(); save(false); return }
    if (mod) return
    const toolMap = { v: 'select', r: 'rect', a: 'arrow', p: 'brush', t: 'text', m: 'mosaic', c: 'crop' }
    if (toolMap[k]) { e.preventDefault(); setTool(toolMap[k]) }
    else if (k === 'escape') {
      if (tool === 'crop') { engine.clearCrop(); setTool('select') }
      else if (engine.getSelected()) { engine.setSelected(null); updateUI(); render() }
      else if (tool !== 'select') setTool('select')
    } else if ((k === 'delete' || k === 'backspace') && engine.getSelected()) {
      e.preventDefault(); if (engine.deleteSelected()) { saved = false; updateUI(); render() }
    } else if (k === '+' || k === '=') { e.preventDefault(); $('zoom-in').click() }
    else if (k === '-') { e.preventDefault(); $('zoom-out').click() }
    else if (k === '0') { e.preventDefault(); $('zoom-fit').click() }
  })

  if (files.isTrial) {
    let dragDepth = 0
    window.addEventListener('dragenter', e => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); dragDepth++; $('drop-overlay').hidden = false } })
    window.addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault() })
    window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('drop-overlay').hidden = true })
    window.addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; $('drop-overlay').hidden = true; const f = e.dataTransfer?.files?.[0]; if (f) refresh(f) })
  }

  $('language').onclick = () => { lang = (lang + 1) % 2; localize() }
  $('copy').onclick = () => save(true)
  $('save').onclick = () => save(false)
  $('reload').onclick = () => refresh()
  $('dismiss').onclick = () => inform(null)
  new ResizeObserver(() => { if (fitMode && engine.hasImage()) render() }).observe(stage)

  localize()
  files.onSave(() => { if (!document.querySelector('dialog[open]')) save(false) })
  files.onVisible(v => { if (v) checkChange() })
  files.onOpen?.(f => refresh(f))
  files.ready().then(() => refresh()).catch(e => inform(e?.code || 'unavailable', true))
})()
