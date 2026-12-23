(() => {
  const $ = id => document.getElementById(id)
  const page = $('page')
  const shadow = page.attachShadow({ mode: 'open' })
  const languages = ['zh', 'en', 'ja']
  let lang = languages.indexOf(navigator.language.split('-')[0])
  if (lang < 0) lang = 1
  const t = key => words[key]?.[lang] ?? words.unavailable[lang]
  let meta, preview, editing, hover, notice
  let phone = false
  let busy = false
  let saved = false
  let stale = false
  let dirty = false
  let blank = ''
  let checked = true
  let stopWatch
  const toggle = (id, on) => $(id).setAttribute('aria-pressed', String(on))

  function update() {
    const writable = meta?.mode === 'edit'
    const changed = !!preview?.dirty
    if (dirty !== changed) {
      dirty = changed
      files.dirty(dirty)
    }
    $('copy').disabled = !writable || busy
    $('refresh').disabled = $('reload').disabled = busy
    $('save').disabled = !writable || !changed || busy || stale
    $('state').textContent = changed ? t('unsaved') : saved ? t('saved') : ''
    $('state').classList.toggle('dirty', dirty)
    $('hint').textContent = !meta || blank ? '' : !writable ? t('readonly') : t('hintEdit')
    $('hint').title = $('hint').textContent
    $('notice').hidden = !notice
    $('notice').classList.toggle('error', !!notice?.error)
    $('message').textContent = notice ? t(notice.key) + (notice.copyName ? ' · ' + notice.copyName + ' · ' + t('original') : '') : ''
    $('reload').hidden = !['changed', 'conflict'].includes(notice?.key)
    toggle('desktop', !phone)
    toggle('phone', phone)
  }

  function localize() {
    document.documentElement.lang = languages[lang]
    for (const button of document.querySelectorAll('[data-label]')) {
      const label = t(button.dataset.label)
      button.setAttribute('aria-label', label)
      button.title = label
      const span = button.querySelector('span')
      if (span) span.textContent = label
    }
    for (const el of document.querySelectorAll('[data-text]')) el.textContent = t(el.dataset.text)
    page.setAttribute('aria-label', t('keyboard'))
    $('empty').textContent = blank && t(blank)
    $('language').textContent = ['中文', 'EN', '日本語'][lang]
    $('language').title = '中文 / English / 日本語'
    update()
  }

  function inform(key, error = false, copyName = '') {
    notice = key ? { key, error, copyName } : null
    update()
  }

  // Say why there is nothing to edit instead of leaving a bare background.
  function showBlank(key) {
    blank = key
    page.hidden = !!key
    $('empty').hidden = !key
    $('empty').textContent = key && t(key)
    update()
  }

  // Nothing here to edit, and the native preview runs the page: let it take over.
  function handBack() {
    showBlank('scripted')
    files.decline('needs_script')
  }

  function resize() {
    $('stage').classList.toggle('phone', phone)
    const width = Math.max(1, $('stage').clientWidth - (phone ? 16 : 0))
    const pixels = phone ? 390 : Math.max(1024, width)
    page.style.width = pixels + 'px'
    page.style.zoom = Math.min(1, width / pixels)
    $('size').textContent = pixels + ' px'
    toggle('desktop', !phone)
    toggle('phone', phone)
    // A covered tab may have no layout yet. Look once per load, when there is one.
    if (!checked && page.getClientRects().length) {
      checked = true
      const missing = preview.missing()
      if (missing === 'most') handBack()
      else if (missing) inform('partial')
    }
  }

  function dialog(key, action, proposed) {
    $('question').textContent = t(key)
    $('accept').textContent = t(action)
    $('invalid').textContent = ''
    const input = $('filename')
    input.hidden = proposed === undefined
    input.value = proposed ?? ''
    $('dialog').showModal()
    if (proposed) input.setSelectionRange(0, proposed.lastIndexOf('.'))
    return new Promise(resolve => {
      $('dialog').onclose = () => resolve($('dialog').returnValue === 'ok' && (input.hidden || input.value.trim()))
      $('confirm').onsubmit = e => {
        e.preventDefault()
        const name = input.value.trim()
        if (!input.hidden && (!/^[^/\\\x00-\x1f<>:"|?*]+\.html?$/i.test(name) || name === meta.name)) {
          $('invalid').textContent = t('invalid')
          input.focus()
          return
        }
        $('dialog').close('ok')
      }
      $('dialog').returnValue = ''
    })
  }

  function finish(cancel = false) {
    if (!editing) return
    const { field, node, start, wrapped } = editing
    editing = null
    const value = cancel ? start : field.textContent
    const run = preview.run(node)
    node.data = run.before + value + run.after
    if (wrapped) field.replaceWith(node)
    else {
      field.removeAttribute('contenteditable')
      field.removeAttribute('mira-edit')
      field.replaceChildren(node)
    }
    preview.update(node, value)
    update()
  }

  function startEdit(el, node) {
    const wrapped = el.childNodes.length !== 1
    const field = wrapped ? document.createElement('span') : el
    if (wrapped) {
      node.replaceWith(field)
      field.append(node)
    }
    node.data = preview.run(node).value
    editing = { field, node, start: node.data, wrapped }
    field.setAttribute('mira-edit', '')
    field.contentEditable = 'plaintext-only'
    field.spellcheck = false
    field.focus({ preventScroll: true })
    const range = document.createRange()
    range.selectNodeContents(field)
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  }

  function point(el, event) {
    if (busy || meta?.mode !== 'edit' || el === editing?.field) return
    finish()
    const node = preview.textAt(el, event)
    if (!node) return
    if (!stale) inform(null)
    startEdit(el, node)
  }

  function highlight(el) {
    if (hover === el) return
    hover?.removeAttribute('mira-hover')
    hover = el
    el?.setAttribute('mira-hover', '')
  }
  shadow.addEventListener('pointerover', e => highlight(meta?.mode === 'edit' && preview.editable(e.target) ? e.target : null))
  page.addEventListener('pointerleave', () => highlight(null))
  shadow.addEventListener('click', e => {
    e.preventDefault()
    if (!editing?.field.contains(e.target)) point(e.target, e)
  })
  shadow.addEventListener('submit', e => e.preventDefault())
  shadow.addEventListener('drop', e => e.preventDefault())
  shadow.addEventListener('focusout', e => { if (e.target === editing?.field) finish() })
  shadow.addEventListener('input', () => {
    if (!editing) return
    preview.update(editing.node, editing.field.textContent)
    update()
  })
  shadow.addEventListener('keydown', e => {
    if (e.isComposing || !editing || !['Escape', 'Enter'].includes(e.key)) return
    e.preventDefault()
    finish(e.key === 'Escape')
  })
  page.tabIndex = 0
  page.addEventListener('keydown', e => {
    if (meta?.mode !== 'edit' || busy || editing || e.defaultPrevented || e.isComposing) return
    const active = shadow.activeElement
    if (e.key === 'Enter' && active) {
      e.preventDefault()
      point(active, e)
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const step = e.key === 'ArrowDown' ? 1 : -1
    const items = preview.focusable
    let i = active ? items.indexOf(active) : step === 1 ? -1 : items.length
    while (items[i += step]) {
      if (items[i].getClientRects().length) {
        items[i].focus()
        break
      }
    }
  })

  // Atomic replacement leaves file watchers on the previous inode. Let the
  // SDK send the unsubscribe before asking it to watch the new file.
  function watchFile() {
    stopWatch?.()
    queueMicrotask(() => { stopWatch = files.watch(checkChange) })
  }

  async function refresh(openFile) {
    if (busy) return
    if (openFile && (dirty || saved)) {
      if (!await dialog('replace', 'open')) return
    } else if (dirty && !await dialog('discard', 'refresh')) return
    finish()
    busy = true
    inform('loading')
    try {
      const { meta: next, source } = await files.read(openFile)
      const prepared = htmlPreview.prepare(source)
      const top = page.scrollTop
      shadow.adoptedStyleSheets = prepared.sheets
      shadow.replaceChildren(prepared.root)
      preview = prepared
      meta = next
      const body = shadow.querySelector('body')
      showBlank(body?.textContent.trim() || body?.childElementCount ? '' : 'empty')
      checked = !!blank
      if (blank && preview.missing()) handBack()
      watchFile()
      stale = saved = false
      highlight(null)
      inform(null)
      resize()
      page.scrollTop = openFile ? 0 : top
    } catch (e) {
      inform(e.code || 'unavailable', true)
    } finally {
      busy = false
      update()
    }
  }

  async function save(copy) {
    if (busy || !meta || meta.mode !== 'edit' || (!copy && (stale || !preview.dirty))) return
    finish()
    const name = copy ? await dialog('filename', 'copy', meta.name.replace(/(\.html?)$/i, '-copy$1')) : ''
    if (copy && !name) return
    busy = true
    inform('saving')
    try {
      const result = await files.save(preview.serialize(), meta.hash, name)
      if (copy) {
        inform('copied', false, result.name)
      } else {
        meta.hash = result.hash
        preview.saved()
        watchFile()
        saved = true
        stale = false
        inform(null)
      }
    } catch (e) {
      if (e.code === 'conflict' && !copy) stale = true
      inform(e.code === 'conflict' && copy ? 'duplicate' : e.code || 'unavailable', true)
    } finally {
      busy = false
      update()
    }
  }

  async function checkChange() {
    if (!meta || !files.visible()) return
    const previous = meta.hash
    try {
      const latest = await files.info()
      if (meta.hash !== previous || latest.hash === previous) return
      stale = true
      saved = false
      inform(preview.dirty ? 'conflict' : 'changed', preview.dirty)
    } catch (e) {
      inform(e.code || 'unavailable', true)
    }
  }

  $('language').onclick = () => { lang = (lang + 1) % languages.length; localize() }
  $('desktop').onclick = () => { phone = false; resize() }
  $('phone').onclick = () => { phone = true; resize() }
  $('back').onclick = () => $('dialog').close()
  $('refresh').onclick = $('reload').onclick = () => refresh()
  $('copy').onclick = () => save(true)
  $('save').onclick = () => save(false)
  $('dismiss').onclick = () => inform(null)
  new ResizeObserver(resize).observe($('stage'))
  localize()
  files.onSave(() => { if (!$('dialog').open) save(false) })
  files.onVisible(visible => { if (visible) checkChange() })
  files.onOpen?.(refresh)
  files.ready().then(() => refresh()).catch(e => inform(e.code || 'unavailable', true))
})()
