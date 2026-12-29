(() => {
  const { t } = Words
  const app = document.getElementById('app')
  const $ = (s, at = app) => at.querySelector(s)
  const $$ = (s, at = app) => [...at.querySelectorAll(s)]
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const svg = (d, size = 16, more = '') => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${more}>${d}</svg>`
  const ICON = {
    play: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.2 1.6v8.8L10.4 6z" fill="currentColor"/></svg>',
    pause: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.6 1.6h2.3v8.8H2.6zM7.1 1.6h2.3v8.8H7.1z" fill="currentColor"/></svg>',
    back: svg('<path d="m15 6-6 6 6 6"/>'),
    cut: svg('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>'),
    silence: svg('<path d="M11 5 6.5 9H3v6h3.5L11 19zM22 9l-6 6M16 9l6 6"/>'),
    fade: svg('<path d="M3 5c8 0 10 14 18 14M3 5v14h18"/>'),
    heard: svg('<path d="M11 5 6.5 9H3v6h3.5L11 19z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18.6 6a8.5 8.5 0 0 1 0 12"/>', 14),
    check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 14),
  }
  const MEMORY_MAX = 1.5e9
  const EXPORT_MAX = 100 * 1024 * 1024
  const calm = matchMedia('(prefers-reduced-motion: reduce)')

  // What is open and what is on screen. `p` is the project; `base` what the file last held.
  const S = { p: null, base: null, saved: '', hash: '', ro: true, view: null, win: null, sel: null, clip: -1, hear: 'take', eq: null, rate: 48000, thin: false, dirty: false, retry: false, busy: false }
  const past = { undo: [], redo: [], key: null }
  const sounds = new Map()
  const facts = new Map()
  let engine = null

  // ── sound ──
  const sound = (file) => sounds.get(file)
  const bufferOf = (file) => sound(file)?.buffer
  const heardFiles = () => S.p.tracks.map((x) => x.file)
  const track = (id = S.view) => S.p.tracks.find((x) => x.id === id)
  const lengthOf = (file) => sound(file)?.buffer?.duration ?? sound(file)?.length ?? 0
  const clips = (x) => Model.clipsOf(x, lengthOf(x.file))
  const duration = () => Math.max(1, ...S.p.tracks.flatMap((x) => clips(x).map(Model.endOf)))
  const comparing = () => !!(S.view && track()?.take)
  const ready = () => S.p.tracks.length > 0 && heardFiles().every((f) => ['ok', 'bad'].includes(sound(f)?.state)) && heardFiles().some((f) => sound(f)?.buffer)

  let decoding = Promise.resolve()
  function load(file, again) {
    const had = sound(file)
    if (had && !again) return had.done
    const s = { state: 'load', part: 0, kept: had?.kept, length: had?.length }
    sounds.set(file, s)
    s.done = (async () => {
      try {
        const info = await Files.info(file)
        s.hash = info.hash
        s.size = info.size
        const key = `outline.${info.hash.slice(0, 24)}`
        const kept = await space.storage.get(key).catch(() => null)
        if (kept?.o) { s.kept = Uint8Array.from(atob(kept.o), (c) => c.charCodeAt(0)); s.length = kept.d; refresh() }
        const data = await Files.bytes(file, info.size, (part) => { s.part = part * 0.9; progress() })
        // One at a time: decoding holds the file and its samples at once.
        const turn = decoding
        let next
        decoding = new Promise((r) => { next = r })
        await turn
        try { s.buffer = await new OfflineAudioContext(2, 1, S.rate).decodeAudioData(data.buffer) } catch { throw { code: 'undecodable' } } finally { next() }
        s.rate = s.buffer.sampleRate
        s.chans = Array.from({ length: Math.min(2, s.buffer.numberOfChannels) }, (_, i) => s.buffer.getChannelData(i))
        s.peaks = Dsp.peaks(s.chans)
        s.length = s.buffer.duration
        s.state = 'ok'
        s.part = 1
        if (!kept?.o) keepOutline(key, s)
      } catch (e) {
        s.state = 'bad'
        s.why = e?.code === 'undecodable' ? t('undecodable') : t('missing')
      }
      refresh()
    })()
    return s.done
  }
  function keepOutline(key, s) {
    const n = 1400, out = new Uint8Array(n * 2), step = s.buffer.length / n
    for (let i = 0; i < n; i++) { const [p, r] = Dsp.level(s.peaks, s.chans, i * step, (i + 1) * step); out[i] = Math.min(255, p * 255); out[i + n] = Math.min(255, r * 1.25 * 255) }
    space.storage.set(key, { o: btoa(String.fromCharCode(...out)), d: s.length }).catch(() => {})
  }
  async function loadAll() {
    const files = [...new Set(S.p.tracks.flatMap((x) => [x.file, ...(x.take ? [x.take.file] : [])]))]
    if (!engine && files.length) {
      // The project plays at the rate its first WAV was recorded at, so nothing is resampled that need not be.
      const head = await space.artifact.at(files[0]).read(0, 4096).catch(() => null)
      const own = head ? Dsp.wavRate(Uint8Array.from(atob(head.base64), (c) => c.charCodeAt(0))) : null
      S.rate = Model.clamp(own ?? 48000, 8000, 96000)
      const infos = await Promise.all(files.map((f) => Files.info(f).catch(() => null)))
      const held = infos.reduce((sum, i) => sum + (i ? i.size * (/\.(wav|aiff?)$/i.test(i.name) ? 1.7 : 12) : 0), 0)
      if (held > MEMORY_MAX) { S.rate = Math.round(S.rate / 2); S.thin = true }
      engine = new Engine(S.rate)
    }
    await Promise.all(files.map((f) => load(f)))
  }

  // ── what the page may change ──
  function edit(change, key) {
    const before = Model.stringify(S.p)
    change(S.p)
    Model.settle(S.p)
    if (Model.stringify(S.p) === before) return
    if (!key || past.key !== key) { past.undo.push(before); if (past.undo.length > 200) past.undo.shift() }
    past.key = key ?? null
    past.redo.length = 0
    changed()
  }
  function step(from, to) {
    const prev = from.pop()
    if (!prev) return
    to.push(Model.stringify(S.p))
    past.key = null
    S.p = Model.parse(prev)
    if (S.view && !track()) S.view = null
    S.clip = -1
    changed()
    loadAll()
    paint()
  }
  function changed() {
    if (engine?.playing && !engine.adjust(S.p)) replay()
    if (S.ro) return
    S.dirty = true
    space.ui.dirty(true)
    clearTimeout(changed.timer)
    changed.timer = setTimeout(save, 400)
  }
  let saving = null
  function save() {
    if (S.ro || !S.dirty || saving) return
    const body = Model.stringify(S.p)
    saving = Files.saveText(body, S.hash).then((r) => {
      S.hash = r.hash
      S.saved = body
      S.base = Model.parse(body)
      S.dirty = Model.stringify(S.p) !== body
      space.ui.dirty(S.dirty)
    }, (e) => {
      if (e.code === 'needs_gesture') S.retry = true // the press was too long ago (a slow drag): the next one saves
      else if (e.code === 'conflict') return pull()
      else space.ui.toast(t('saveFailed', e.message || e.code))
    }).finally(() => { saving = null; if (S.dirty && !S.retry) changed.timer = setTimeout(save, 400) })
  }

  // The file changed on disk: an agent's work, or another window's.
  async function pull() {
    const r = await Files.text().catch(() => null)
    if (!r) return
    if (r.text === S.saved) { S.hash = r.hash; return }
    let theirs
    try { theirs = Model.parse(r.text) } catch { return } // half written: the next change brings the rest
    const known = new Set(S.p.tracks.filter((x) => x.take).map((x) => x.take.file))
    S.p = S.dirty ? Model.merge(S.base, S.p, theirs) : theirs
    S.base = Model.parse(r.text)
    S.saved = r.text
    S.hash = r.hash
    past.undo.length = past.redo.length = 0
    const fresh = S.p.tracks.find((x) => x.take && !known.has(x.take.file))
    if (fresh) open(fresh.id)
    else if (S.view && !track()) open(null)
    if (S.dirty) changed()
    paint()
    // A sound file written over in place is read again too.
    for (const [file, s] of sounds) if (s.hash) Files.info(file).then((i) => { if (i.hash !== s.hash) { facts.clear(); return load(file, true) } }, () => {})
    await loadAll()
    if (engine?.playing) replay()
  }

  // ── playing ──
  // What repeats: the stretch being judged, or the one selected.
  function loop() {
    if (comparing()) { const r = takeRange(); return r ? [Math.max(0, r.a - 0.5), Math.min(duration(), r.b + 0.5)] : null }
    return S.sel ? [S.sel.a, S.sel.b] : null
  }
  async function play(from = engine.from) {
    if (!ready()) return
    const l = loop()
    if (l && (from < l[0] || from >= l[1] - 0.02)) from = l[0]
    else if (from >= duration() - 0.02) from = 0
    await engine.play(S.p, bufferOf, from, comparing() ? S.hear : null)
    tick()
    playButton()
  }
  function pause() { engine?.stop(); playButton(); place() }
  const toggle = () => (engine?.playing ? pause() : engine && play())
  const replay = () => play(engine.now())
  function seek(time) {
    if (!engine) return
    const to = Model.clamp(time, 0, duration())
    if (engine.playing) play(to)
    else { engine.from = to; place() }
  }
  let raf = 0
  function tick() {
    cancelAnimationFrame(raf)
    if (!engine.playing) return
    const now = engine.now(), l = loop()
    if (l && now >= l[1]) return play(l[0])
    if (now >= duration()) { pause(); engine.from = 0; place(); return }
    if (S.view && !S.sel && !comparing() && S.win && now > S.win[1] && now < S.win[1] + 0.3) glide([S.win[1], S.win[1] + (S.win[1] - S.win[0])])
    place(now)
    raf = requestAnimationFrame(tick)
  }

  // ── the page ──
  const whole = () => [0, duration()]
  const shown = () => (S.view && S.win) || whole()
  const pct = (n) => `${(n * 100).toFixed(3)}%`
  const along = (time, win = shown()) => (time - win[0]) / (win[1] - win[0])

  function place(now = engine?.now() ?? 0) {
    const x = along(now), at = Model.clamp(x, 0, 1)
    app.style.setProperty('--ph', pct(at))
    app.style.setProperty('--phn', at)
    $('.ph')?.classList.toggle('out', x < 0 || x > 1)
    const label = $('.time b')
    if (label) label.textContent = Fmt.clock(now, 1)
  }
  function playButton() {
    const b = $('.play')
    if (!b) return
    b.innerHTML = engine?.playing ? ICON.pause : ICON.play
    b.setAttribute('aria-label', t(engine?.playing ? 'pause' : 'play'))
  }
  function progress() {
    const b = $('.play')
    if (!b) return
    const all = heardFiles().map((f) => sound(f)?.part ?? 0)
    b.disabled = !ready()
    b.style.setProperty('--loaded', pct(all.reduce((a, v) => a + v, 0) / Math.max(1, all.length)))
    const x = $('[data-act=export]')
    if (x) x.disabled = !ready() || S.busy
  }
  let queued = 0
  const refresh = () => { queued ||= requestAnimationFrame(() => { queued = 0; if (S.p) { ruler(); sketch(); progress(); place() } }) }

  // Levels: fine steps near 0 dB, coarse ones far below. The bottom of the fader is silence.
  const faderOf = (g) => 1 - ((6 - g) / 66) ** (2 / 3)
  const gainOf = (x) => 6 - 66 * (1 - x) ** 1.5
  const gainText = (g) => (g <= -59.5 ? '−∞' : Fmt.signed(g))
  const panText = (v) => (Math.abs(v) < 0.005 ? t('centre') : `${t(v < 0 ? 'left' : 'right')} ${Math.round(Math.abs(v) * 100)}`)
  function slider(kind, x) {
    const label = `${x.name} ${t(kind === 'gain' ? 'level' : 'pan')}`
    return `<div class="sl" role="slider" tabindex="0" data-sl="${kind}" data-id="${esc(x.id)}" aria-label="${esc(label)}" aria-valuemin="${kind === 'gain' ? -60 : -100}" aria-valuemax="${kind === 'gain' ? 6 : 100}">${kind === 'gain' ? '<i></i>' : ''}<u></u></div>`
  }
  function drawSlider(el) {
    const x = track(el.dataset.id), gain = el.dataset.sl === 'gain'
    if (!x) return
    const v = gain ? faderOf(x.gain) : (x.pan + 1) / 2
    $('u', el).style.left = pct(v)
    if (gain) $('i', el).style.width = pct(v)
    const words = gain ? gainText(x.gain) : panText(x.pan)
    el.setAttribute('aria-valuenow', gain ? x.gain.toFixed(1) : Math.round(x.pan * 100))
    el.setAttribute('aria-valuetext', words)
    const out = el.parentElement.querySelector('[data-out]')
    if (out) out.textContent = gain && out.dataset.out === 'db' ? `${words} dB` : words
  }
  const switches = (x) => `<span class="ms">${['mute', 'solo'].map((k) => `<button data-act="${k}" data-id="${esc(x.id)}" aria-pressed="${!!x[k]}">${t(k)}</button>`).join('')}</span>`
  const quietTrack = (x) => x.mute || (S.p.tracks.some((y) => y.solo) && !x.solo)

  function bar(right) {
    return `<div class="bar"><button class="play" data-act="play"></button><div class="time"><b style="font-weight:500">0:00.0</b><i>${Fmt.clock(duration())}</i></div><div class="sp"></div>${right}</div>`
  }
  const exportButton = () => (S.ro ? '' : `<button class="quiet" data-act="export">${t('export')}</button>`)
  function lane(x, slim) {
    return `<div class="lane${slim ? ' slim' : ''}${quietTrack(x) ? ' off' : ''}" data-id="${esc(x.id)}"><div class="lh"><div class="nm"><button class="name" data-act="open" data-id="${esc(x.id)}" title="${esc(x.name)}">${esc(x.name)}</button>${x.take ? '<i class="dot"></i>' : ''}${switches(x)}</div>${slim ? '' : `<div class="lv">${slider('gain', x)}<em data-out="n">${gainText(x.gain)}</em></div>`}</div><div class="wv" data-wave="${esc(x.id)}"><canvas class="base"></canvas><canvas class="done"></canvas></div></div>`
  }
  const others = () => `<div class="lanes">${S.p.tracks.filter((x) => x.id !== S.view).map((x) => lane(x, true)).join('')}</div>`
  const title = (x) => `<button class="big" data-act="back" aria-label="${t('back')}">${ICON.back}<span>${esc(x.name)}</span></button>`
  const focusWave = (x) => `<div class="wv" data-wave="${esc(x.id)}" data-main><canvas class="clips"></canvas><canvas class="base"></canvas><canvas class="done"></canvas><canvas class="picked"></canvas><canvas class="fades"></canvas></div>`

  function paint() {
    if (S.bad) { app.innerHTML = `<div class="empty">${esc(S.bad)}</div>`; return }
    if (!S.p) return
    const x = track()
    if (!S.p.tracks.length) paintEmpty()
    else if (!x) app.innerHTML = bar(`${S.ro ? '' : `<button class="quiet" data-act="files" aria-haspopup="true">${t('files')}</button>`}${exportButton()}`) + `<div class="ruler" data-ruler></div><div class="stage"><div class="lanes">${S.p.tracks.map((y) => lane(y)).join('')}</div><div class="ph"></div></div>`
    else if (x.take) paintCompare(x)
    else paintTrack(x)
    $$('.sl').forEach(drawSlider)
    playButton()
    refresh()
  }

  function paintTrack(x) {
    const wide = S.sel
      ? `<div class="lh">${title(x)}<div class="k" data-range></div><div data-fact="peak"></div></div>`
      : `<div class="lh">${title(x)}<div class="ctl"><div class="lb"><span>${t('level')}</span><span data-out="db"></span></div>${slider('gain', x)}</div><div class="ctl"><div class="lb"><span>${t('pan')}</span><span data-out="pan"></span></div>${slider('pan', x)}</div>${switches(x)}</div>`
    const under = S.sel
      ? '<div class="row under"><div class="lh" style="padding-top:2px"><div data-fact="band"></div></div><div class="wv spec" style="margin-block:0 16px" data-spec><canvas></canvas></div></div>'
      : `<div class="row under eqrow"><div class="lh"><div class="k">${t('eq')}</div></div><div class="wv" data-eq><canvas></canvas></div></div>`
    app.innerHTML = bar(exportButton()) + `<div class="ruler" data-ruler></div><div class="stage"><div class="focus${S.sel ? ' picked-in' : ''}"><div class="row wide">${wide}${focusWave(x)}</div>${under}<div class="sel gone"></div>${S.sel ? toolbar() : ''}</div>${others()}<div class="ph"></div></div>`
    markSelection()
    if (S.sel) showFacts()
  }
  const toolbar = () => `<div class="tools" role="toolbar">${S.ro ? '' : ['cut', 'silence', 'fade'].map((k) => `<button class="ic" data-act="${k}" aria-label="${t(k)}" title="${t(k)}">${ICON[k]}</button>`).join('')}<button class="solid" data-act="give">${t('give')}</button></div>`

  function markSelection() {
    const el = $('.sel')
    if (!el) return
    const s = S.sel ?? S.drag, w = shown()
    el.classList.toggle('gone', !s)
    if (!s) return
    const a = Model.clamp(along(s.a, w), 0, 1), b = Model.clamp(along(s.b, w), 0, 1)
    const focus = $('.focus')
    focus.style.setProperty('--s0n', a)
    focus.style.setProperty('--s1n', b)
    focus.style.setProperty('--s0', pct(a))
    focus.style.setProperty('--s1', pct(b))
    const label = $('[data-range]')
    if (label) label.textContent = `${t('selected')} ${Fmt.clock(s.a, 1)}–${Fmt.clock(s.b, 1)}`
  }

  // ── the ruler and the waveforms ──
  function ruler() {
    const el = $('[data-ruler]')
    if (!el?.clientWidth) return
    const [a, b] = el.dataset.ruler ? el.dataset.ruler.split(',').map(Number) : shown()
    const span = b - a, steps = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]
    const gap = steps.find((s) => (s / span) * el.clientWidth >= 62) ?? 1200
    let html = ''
    for (let k = Math.ceil(a / gap - 1e-6); k * gap <= b; k++) {
      const x = (k * gap - a) / span
      if (k * gap === 0) html += `<span class="first" style="left:0">${Fmt.clock(0)}</span>`
      else if (x * el.clientWidth > 16 && x * el.clientWidth < el.clientWidth - 16) html += `<span style="left:${pct(x)}">${Fmt.clock(k * gap, gap < 1 ? (gap < 0.1 ? 2 : 1) : 0)}</span>`
    }
    el.innerHTML = html
    const end = $('.time i')
    if (end) end.textContent = Fmt.clock(duration())
  }

  function sketch() {
    const win = shown()
    for (const el of $$('[data-wave]')) {
      const x = track(el.dataset.wave), s = x && sound(x.file)
      if (!s) continue
      const main = 'main' in el.dataset, base = $('.base', el)
      $('.why', el)?.remove()
      if (s.state === 'ok') {
        const layers = [{ canvas: base, colour: 'foreground', peak: 0.17, body: 0.36 }, { canvas: $('.done', el), colour: 'foreground', peak: 0.2, body: 0.78 }]
        if (main) layers.push({ canvas: $('.picked', el), colour: 'mark', peak: 0.42, body: 0.96, over: true })
        Draw.wave(layers, s, clips(x), el.dataset.mini ? whole() : win)
      } else if (s.kept) Draw.outline(base, s.kept, s.length, win)
      if (s.state === 'bad') el.insertAdjacentHTML('beforeend', `<div class="why">${esc(s.why)}</div>`)
      if (main && !el.dataset.mini) sketchClips(x, el, win)
    }
    const eq = $('[data-eq] canvas')
    if (eq) sketchEq(eq)
    if ($('[data-spec]')) sketchSpec()
    if (comparing()) sketchCompare()
  }

  // The clips behind the wave, and the fades over it.
  function sketchClips(x, el, win) {
    const list = clips(x), w = el.clientWidth, h = el.clientHeight, k = devicePixelRatio || 1
    const ink = getComputedStyle(document.body).color
    const two = [$('.clips', el), $('.fades', el)].map((c) => {
      c.width = Math.round(w * k)
      c.height = Math.round(h * k)
      const g = c.getContext('2d')
      g.scale(k, k)
      g.fillStyle = g.strokeStyle = ink
      return g
    })
    list.forEach((c, i) => {
      const a = along(c.at, win) * w, b = along(Model.endOf(c), win) * w
      if (b < 0 || a > w) return
      const [back, over] = two
      back.globalAlpha = i === S.clip ? 0.08 : 0.04
      back.beginPath()
      back.roundRect(a + 0.5, 0, Math.max(1, b - a - 1), h, 6)
      back.fill()
      if (!c.fadeIn && !c.fadeOut && i !== S.clip) return
      const p = (time) => [along(time, win) * w, 7 + (h / 2 - 7) * (1 - Model.envelope(c, time))]
      over.globalAlpha = 0.9
      over.lineWidth = 1.4
      over.beginPath()
      for (const [from, len] of [[c.at, c.fadeIn], [Model.endOf(c) - c.fadeOut, c.fadeOut]]) {
        if (len) for (let q = 0; q <= 40; q++) { const [px, py] = p(from + (len * q) / 40); q ? over.lineTo(px, py) : over.moveTo(px, py) }
      }
      over.stroke()
      if (S.ro) return
      for (const time of [c.at + c.fadeIn, Model.endOf(c) - c.fadeOut]) {
        over.beginPath()
        over.arc(Model.clamp(along(time, win) * w, a + 7, b - 7), 7, i === S.clip ? 4.2 : 3, 0, 7)
        over.fill()
      }
    })
  }

  // ── the equalizer ──
  const BANDS = [{ type: 'highpass', freq: 30, idle: true }, { type: 'peak', freq: 1000, gain: 0, q: 1, idle: true }, { type: 'highshelf', freq: 8000, gain: 0, idle: true }]
  // The three everyone has, at rest until moved, and any others the file holds.
  const bandsOf = (x) => {
    const own = (x.eq ?? []).map((b, i) => ({ ...b, i }))
    return [...own, ...BANDS.filter((b) => !own.some((o) => o.type === b.type))].sort((a, b) => a.freq - b.freq)
  }
  function sketchEq(canvas) {
    const x = track(), s = sound(x.file)
    if (s?.buffer && !s.mean) s.mean = Dsp.meanSpectrum(s.chans[0], s.rate, [[0, s.buffer.duration]], 300)
    const list = bandsOf(x)
    Draw.equalizer(canvas, list, s?.mean, S.rate, S.eq ? list.findIndex((b) => b.type === S.eq.type && (b.i ?? -1) === S.eq.i) : null)
  }
  function eqPoint(e, el) {
    const box = el.getBoundingClientRect(), x = track(), list = bandsOf(x), h = box.height - 20
    const at = { x: e.clientX - box.left, y: e.clientY - box.top }
    let best = null
    for (const b of list) {
      const p = Draw.pointOf(b, box.width, h), far = Math.abs(p.x - at.x) + (b.type === 'highpass' ? 0 : Math.abs(p.y - at.y) * 0.5)
      if (far < 34 && (!best || far < best.far)) best = { b, far }
    }
    return best?.b ?? null
  }
  function dragEq(e, el) {
    const held = eqPoint(e, el)
    S.eq = held ? { type: held.type, i: held.i ?? -1 } : null
    refresh()
    if (!held || S.ro) return
    const box = el.getBoundingClientRect(), h = box.height - 20, key = `eq${Date.now()}`
    follow(e, (m) => {
      const freq = Model.clamp(Draw.eqF(m.clientX - box.left, box.width), Draw.EQ.lo, Draw.EQ.hi)
      const gain = Model.clamp(Draw.eqG(m.clientY - box.top, h), -Draw.EQ.range, Draw.EQ.range)
      edit(() => {
        const x = track()
        x.eq ??= []
        if (S.eq.i < 0) { S.eq.i = x.eq.length; x.eq.push({ type: held.type, freq: held.freq, ...(held.type === 'highpass' ? {} : { gain: 0 }), ...(held.q ? { q: held.q } : {}) }) }
        const b = x.eq[S.eq.i]
        b.freq = Math.round(freq)
        if (held.type !== 'highpass') b.gain = Math.abs(gain) < 0.25 ? 0 : Math.round(gain * 10) / 10
      }, key)
      refresh()
    })
  }

  // ── a selection: what is unusual about it ──
  const sourceOf = (x, time) => { const list = clips(x), c = list[Model.clipAt(list, time)]; return c ? time - c.at + c.from : null }
  // Of the bands that stand out about as much, the loudest one: that is what the ear hears.
  function loudestOf(by, bands, part) {
    const most = Math.max(...by)
    return by.reduce((best, v, i) => (v > most - 3 && (best < 0 || Dsp.bandPower(part, ...bands[i].band) > Dsp.bandPower(part, ...bands[best].band)) ? i : best), -1)
  }
  function measure(x, a, b) {
    const s = sound(x.file)
    const mid = sourceOf(x, (a + b) / 2)
    if (!s?.buffer || mid == null) return null
    const f0 = Math.max(0, mid - (b - a) / 2), f1 = Math.min(s.buffer.duration, mid + (b - a) / 2), key = `${s.hash}|${f0.toFixed(3)}|${f1.toFixed(3)}`
    if (facts.has(key)) return facts.get(key)
    const s0 = Math.floor(f0 * s.rate), s1 = Math.floor(f1 * s.rate)
    let hi = 0, sum = 0
    for (let i = s0; i < s1; i++) { const v = s.chans[0][i]; if (Math.abs(v) > hi) hi = Math.abs(v); sum += v * v }
    const part = Dsp.meanSpectrum(s.chans[0], s.rate, [[f0, f1]], 240), rest = Dsp.meanSpectrum(s.chans[0], s.rate, [[0, f0], [f1, s.buffer.duration]], 400)
    const all = Dsp.deviations(part, rest, s.rate), top = all[loudestOf(all.map((d) => d.db), all, part)]
    const out = { from: f0, to: f1, moved: Math.abs(f0 - a) > 0.02, peak: Dsp.db(hi), average: Dsp.db(Math.sqrt(sum / Math.max(1, s1 - s0))), clipped: Dsp.clipped(s.chans[0], s0, s1), top: top?.db >= 3 ? top : null }
    if (facts.size > 200) facts.clear()
    facts.set(key, out)
    return out
  }
  const fact = (label, n, unit = 'dB') => `<div class="k">${label}</div><div class="num">${n}<small>${unit}</small></div>`
  function showFacts() {
    const m = measure(track(), S.sel.a, S.sel.b)
    const first = $('[data-fact=peak]'), second = $('[data-fact=band]')
    if (!m || !first) return
    first.innerHTML = m.clipped ? `<div class="k">${t('clips')}</div><div class="num">${m.clipped}</div>` : fact(t('peak'), Fmt.signed(m.peak))
    second.innerHTML = m.top ? fact(`${Fmt.band(m.top.band)} ${t('than')}`, Fmt.signed(m.top.db)) : fact(t('average'), Fmt.signed(m.average))
  }
  let specKey = ''
  function sketchSpec() {
    const x = track(), s = sound(x.file), c = $('[data-spec] canvas'), win = shown()
    if (!s?.buffer || !c || glide.on) return
    const key = `${s.hash}|${win.join()}|${c.clientWidth}|${JSON.stringify(x.clips)}`
    const shift = (sourceOf(x, (S.sel.a + S.sel.b) / 2) ?? 0) - (S.sel.a + S.sel.b) / 2
    const kept = specKey === key ? sketchSpec.data : null
    sketchSpec.data = Draw.spectrogram(c, s, win[0] + shift, win[1] + shift, { data: kept })
    specKey = key
  }
  // The message for the agent: where, which file, what was measured. The person adds what they want done.
  function give() {
    const x = track(), m = measure(x, S.sel.a, S.sel.b)
    const said = []
    if (m?.top) said.push(t('factOver', Fmt.band(m.top.band), m.top.db.toFixed(1)))
    if (m?.clipped) said.push(t('factClips', m.clipped))
    if (m) said.push(t('factPeak', Fmt.signed(m.peak)))
    if (m && !m.top) said.push(t('factAverage', Fmt.signed(m.average)))
    const where = `${x.name} ${Fmt.clock(S.sel.a, 1)}–${Fmt.clock(S.sel.b, 1)}${m?.moved ? ` (${t('factSource', `${Fmt.clock(m.from, 1)}–${Fmt.clock(m.to, 1)}`)})` : ''}`
    space.ui.fillComposer(`${where}\n${Files.meta().name} · ${x.file}\n${said.join(t('comma'))}\n\n`)
  }

  // ── a take: before and after ──
  // Where the take differs, on the timeline: what the project says, else what the samples say.
  function takeRange() {
    const x = track(), a = sound(x.file), b = sound(x.take.file)
    if (!a?.buffer || !b?.buffer) return null
    if (b.against !== a.hash) { b.diff = Dsp.difference(a.chans, b.chans, a.rate); b.against = a.hash }
    const said = typeof x.take.from === 'number' && x.take.to > x.take.from ? { from: x.take.from, to: x.take.to } : b.diff
    if (!said) return null
    const c = clips(x).find((k) => said.from < k.to && said.to > k.from), shift = c ? c.at - c.from : 0
    return { from: said.from, to: said.to, a: said.from + shift, b: said.to + shift, shift, beyond: !!b.diff && (b.diff.from < said.from - 0.1 || b.diff.to > said.to + 0.1) }
  }
  function paintCompare(x) {
    const strip = (k) => `<div class="row cmp" role="button" tabindex="0" data-act="hear" data-hear="${k}" aria-pressed="${S.hear === k}"><div class="lh"><div class="t">${t(k === 'take' ? 'after' : 'before')}${ICON.heard}</div><div data-level></div></div><div class="wv spec"><canvas></canvas></div></div>`
    app.innerHTML = bar(S.ro ? '' : `<button class="quiet" data-act="drop">${t('drop')}</button><button class="solid" data-act="keep">${t('keep')}</button>`)
      + `<div class="mini lane slim"><div class="lh"><div class="nm">${title(x)}${switches(x)}</div></div><div class="wv" data-wave="${esc(x.id)}" data-main data-mini="1"><canvas class="clips"></canvas><canvas class="base"></canvas><canvas class="done" style="clip-path:none"></canvas><canvas class="picked"></canvas><canvas class="fades"></canvas></div></div>`
      + `<div class="ruler" data-ruler style="margin-top:8px"></div><div class="stage">${strip('before')}${strip('take')}<div class="ph" style="bottom:10px"></div></div>`
  }
  function sketchCompare() {
    const x = track(), a = sound(x.file), b = sound(x.take.file), r = takeRange()
    if (b?.state === 'bad') { $('.cmp[data-hear=take] .wv').innerHTML = `<div class="why" style="left:12px">${esc(b.why)}</div>`; return }
    if (!a?.buffer || !b?.buffer) return
    const strips = Object.fromEntries($$('.cmp').map((el) => [el.dataset.hear, el]))
    if (!r) { $('[data-level]', strips.take).innerHTML = `<div class="k">${t('identical')}</div>`; return }
    const pad = Math.max(0.12, (r.to - r.from) * 0.025), win = [Math.max(0, r.a - pad), r.b + pad]
    if (S.win?.join() !== win.join()) { S.win = win; ruler(); place() }
    const mini = $('[data-mini]'), all = duration()
    mini.style.setProperty('--s0', pct(r.a / all))
    mini.style.setProperty('--s1', pct(r.b / all))
    const canvas = $('canvas', strips.before), w = Math.min(1000, Math.round(canvas.clientWidth)), key = `${a.hash}|${b.hash}|${win.join()}|${w}`
    if (sketchCompare.key !== key) {
      const spec = (s) => Dsp.spectrogram(s.chans[0], s.rate, win[0] - r.shift, win[1] - r.shift, w, Draw.SPEC.bins, Draw.SPEC.lo, Draw.specHi(s.rate))
      const part = (s) => Dsp.meanSpectrum(s.chans[0], s.rate, [[r.from, r.to]], 240)
      const rest = Dsp.meanSpectrum(a.chans[0], a.rate, [[0, r.from], [r.to, a.buffer.duration]], 400)
      const was = part(a), before = Dsp.deviations(was, rest, a.rate), after = Dsp.deviations(part(b), rest, b.rate)
      const i = before.length && after.length ? loudestOf(before.map((d, k) => Math.abs(d.db - after[k].db)), before, was) : -1
      Object.assign(sketchCompare, { key, a: spec(a), b: spec(b), level: i >= 0 ? [before[i], after[i]] : null })
    }
    const { a: da, b: db, level } = sketchCompare
    Draw.spectrogram(canvas, a, 0, 1, { data: da, gone: db, dim: S.hear === 'before' ? 1 : 0.42 })
    Draw.spectrogram($('canvas', strips.take), b, 0, 1, { data: db, dim: S.hear === 'take' ? 1 : 0.42 })
    if (level) [strips.before, strips.take].forEach((el, k) => {
      const d = level[k]
      $('[data-level]', el).innerHTML = `<div class="num">${Fmt.signed(d.db)}<small>dB</small></div><div class="k">${Fmt.band(d.band)} ${t('than')}</div>${k && r.beyond ? `<div class="note">${t('beyond')}</div>` : ''}`
    })
  }
  function hear(which) {
    S.hear = which
    $$('.cmp').forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.hear === which)))
    engine?.hear(S.view, which)
    refresh()
  }

  // ── going from one view to another ──
  function open(id) {
    const wasLoop = engine?.playing
    S.view = id
    S.sel = S.drag = null
    S.clip = -1
    S.eq = null
    S.win = null
    S.hear = 'take'
    $('.pop')?.remove()
    paint()
    if (wasLoop) replay()
  }
  function select(a, b) {
    S.sel = a == null ? null : { a: Math.max(0, Math.min(a, b)), b: Math.min(duration(), Math.max(a, b)) }
    S.drag = null
    S.clip = -1
    paint()
    const len = S.sel ? S.sel.b - S.sel.a : 0, pad = Math.max(1, len * 1.05)
    glide(S.sel ? [Math.max(0, S.sel.a - pad), Math.min(duration(), S.sel.b + pad)] : whole())
    if (engine?.playing && S.sel) { const now = engine.now(); if (now < S.sel.a || now > S.sel.b) play(S.sel.a) }
  }
  // Move the stretch on screen to `to`, so the eye can follow where it went.
  function glide(to) {
    const from = shown(), at = performance.now(), run = ++glide.n
    const set = (win) => { S.win = win; ruler(); sketch(); markSelection(); place() }
    if (calm.matches) return set(to)
    glide.on = true
    const move = (now) => {
      if (run !== glide.n) return
      const k = Math.min(1, (now - at) / 240), e = 1 - (1 - k) ** 3
      glide.on = k < 1
      set(k < 1 ? [0, 1].map((i) => from[i] + (to[i] - from[i]) * e) : to)
      if (k < 1) requestAnimationFrame(move)
    }
    requestAnimationFrame(move)
  }
  glide.n = 0

  // ── importing and exporting ──
  const RANK = ['vocal', 'vox', 'drum', 'bass', 'guitar', 'piano', 'key', 'synth', 'string', 'harmon', 'back']
  const rank = (f) => { const i = RANK.findIndex((r) => f.toLowerCase().includes(r)); return i < 0 ? RANK.length : i }
  const inFolders = (list) => { const inside = list.filter((f) => f.includes('/')); return inside.length ? inside : list }
  function addTrack(p, file) {
    const base = file.split('/').pop().replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `track-${p.tracks.length + 1}`
    let id = base
    for (let n = 2; p.tracks.some((x) => x.id === id); n++) id = `${base}-${n}`
    p.tracks.push({ id, name: Words.trackName(file), file, gain: 0, pan: 0, mute: false, solo: false })
  }
  async function paintEmpty() {
    app.innerHTML = '<div class="empty"></div>'
    const all = await Files.sounds().catch(() => []), found = inFolders(all).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    const el = $('.empty')
    if (!el || S.p.tracks.length) return
    el.innerHTML = found.length ? `<ul>${found.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>${S.ro ? '' : `<button class="solid" data-act="import">${t('importAll', found.length)}</button>`}` : t('none')
    paintEmpty.found = found
  }
  async function filesMenu() {
    if ($('.pop')) return $('.pop').remove()
    const all = await Files.sounds().catch(() => [])
    const used = new Set(S.p.tracks.map((x) => x.file)), aside = new Set(S.p.tracks.flatMap((x) => [x.take?.file, ...(x.history ?? [])]))
    const list = [...new Set([...used, ...all.filter((f) => !aside.has(f))])]
    app.insertAdjacentHTML('beforeend', `<div class="pop" role="menu">${list.map((f) => `<button role="menuitemcheckbox" aria-checked="${used.has(f)}" data-act="use" data-file="${esc(f)}">${ICON.check}<span>${esc(f)}</span></button>`).join('')}</div>`)
    $('.pop button')?.focus()
  }
  function use(file) {
    edit((p) => { if (p.tracks.some((x) => x.file === file)) p.tracks = p.tracks.filter((x) => x.file !== file); else addTrack(p, file) })
    const menu = $('.pop')
    paint()
    app.append(menu)
    const on = S.p.tracks.some((x) => x.file === file)
    $$('[data-act=use]', menu).find((b) => b.dataset.file === file)?.setAttribute('aria-checked', String(on))
    loadAll()
  }

  async function exportMix() {
    if (S.busy || !ready()) return
    const seconds = duration(), frames = Math.ceil(seconds * S.rate), name = Files.meta().name
    const bits = 44 + frames * 6 <= EXPORT_MAX ? 24 : 44 + frames * 4 <= EXPORT_MAX ? 16 : 0
    if (!bits || S.thin) {
      space.ui.fillComposer(`${t('exportAsk', name)}\n`)
      return space.ui.toast(t('exportBig'))
    }
    S.busy = true
    progress()
    try {
      const writeId = await Files.beginExport()
      const taken = new Set((await space.artifact.list('.')).entries.map((e) => e.name.toLowerCase()))
      const base = name.replace(/\.mix\.json$/i, '')
      let out = `${base}.wav`
      for (let n = 2; taken.has(out.toLowerCase()); n++) out = `${base}-${n}.wav`
      const mix = await Engine.render(S.p, bufferOf, seconds, S.rate)
      let peak = 0
      for (const d of mix) for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v }
      const over = peak > 1 ? Dsp.db(peak) : 0
      if (over) { const k = 10 ** (-0.3 / 20) / peak; for (const d of mix) for (let i = 0; i < d.length; i++) d[i] *= k }
      const saved = await Files.finishExport(writeId, Dsp.wav(mix, S.rate, bits), out)
      space.ui.toast(over ? t('lowered', saved.name ?? out, over.toFixed(1)) : t('exported', saved.name ?? out))
    } catch (e) {
      space.ui.toast(e.code === 'needs_gesture' ? t('pressAgain') : t('exportFailed', e.message || e.code))
    } finally {
      S.busy = false
      progress()
    }
  }

  // ── the hand ──
  // Follow a press until it is let go.
  function follow(e, move, done) {
    const id = e.pointerId, el = app
    el.setPointerCapture?.(id)
    const on = (m) => { if (m.pointerId === id) move(m) }
    const off = (m) => {
      if (m.pointerId !== id) return
      el.removeEventListener('pointermove', on)
      el.removeEventListener('pointerup', off)
      el.removeEventListener('pointercancel', off)
      done?.(m)
    }
    el.addEventListener('pointermove', on)
    el.addEventListener('pointerup', off)
    el.addEventListener('pointercancel', off)
  }
  const timeAt = (e, el, win = shown()) => { const b = el.getBoundingClientRect(); return win[0] + Model.clamp((e.clientX - b.left) / b.width, 0, 1) * (win[1] - win[0]) }

  function setSlider(el, v, key) {
    const x = track(el.dataset.id)
    edit(() => {
      if (el.dataset.sl === 'gain') { const g = Model.clamp(v, -60, 6); x.gain = g <= -59.5 ? -60 : Math.round(g * 10) / 10 }
      else x.pan = Math.abs(v) < 0.03 && key?.startsWith('drag') ? 0 : Math.round(Model.clamp(v, -1, 1) * 100) / 100
    }, key)
    drawSlider(el)
  }
  function dragSlider(e, el) {
    const box = el.getBoundingClientRect(), key = `drag${Date.now()}`
    const to = (m) => { const v = Model.clamp((m.clientX - box.left) / box.width, 0, 1); setSlider(el, el.dataset.sl === 'gain' ? gainOf(v) : v * 2 - 1, key) }
    el.focus({ preventScroll: true })
    to(e)
    follow(e, to)
  }

  // What lies under the pointer in the big waveform.
  function grip(e, el) {
    const win = shown(), b = el.getBoundingClientRect(), px = e.clientX - b.left, near = (time) => Math.abs(along(time, win) * b.width - px) < 6
    if (S.sel) return near(S.sel.a) ? { sel: 'a' } : near(S.sel.b) ? { sel: 'b' } : null
    if (S.ro) return null
    const list = clips(track())
    if (e.clientY - b.top < 18) for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i]
      if (i !== S.clip && !c.fadeIn && !c.fadeOut) continue
      const x0 = along(c.at, win) * b.width + 7, x1 = along(Model.endOf(c), win) * b.width - 7
      if (Math.abs(Model.clamp(along(Model.endOf(c) - c.fadeOut, win) * b.width, x0, x1) - px) < 9) return { fade: 'fadeOut', i }
      if (Math.abs(Model.clamp(along(c.at + c.fadeIn, win) * b.width, x0, x1) - px) < 9) return { fade: 'fadeIn', i }
    }
    const c = list[S.clip]
    return c && near(c.at) ? { trim: 'start', i: S.clip } : c && near(Model.endOf(c)) ? { trim: 'end', i: S.clip } : null
  }
  const ownClips = (x) => (x.clips ??= clips(x).map((c) => ({ ...c })))

  function pressMain(e, el) {
    const at = timeAt(e, el), g = grip(e, el), x = track(), key = `clip${Date.now()}`
    if (g?.sel) {
      const other = g.sel === 'a' ? S.sel.b : S.sel.a
      return follow(e, (m) => { const now = timeAt(m, el); S.sel = { a: Math.min(now, other), b: Math.max(now, other) }; markSelection() }, () => { if (S.sel.b - S.sel.a < 0.02) select(null); else { showFacts(); refresh() } })
    }
    if (g?.fade) return follow(e, (m) => { edit(() => { const c = ownClips(x)[g.i], k = timeAt(m, el); c[g.fade] = Model.clamp(g.fade === 'fadeIn' ? k - c.at : Model.endOf(c) - k, 0, c.to - c.from) }, key); refresh() }, soundChanged)
    if (g?.trim) return follow(e, (m) => { edit(() => { x.clips = Model.trim(ownClips(x), g.i, g.trim, timeAt(m, el), lengthOf(x.file)) }, key); refresh() }, soundChanged)
    let moved = false
    follow(e, (m) => {
      if (!moved && Math.abs(m.clientX - e.clientX) < 4) return
      moved = true
      const now = timeAt(m, el)
      S.drag = { a: Math.min(at, now), b: Math.max(at, now) }
      if (S.sel) { S.sel = null; $('.tools')?.remove() }
      markSelection()
    }, () => {
      if (moved && S.drag.b - S.drag.a >= 0.02) return select(S.drag.a, S.drag.b)
      S.drag = null
      if (S.sel) select(null)
      else { S.clip = Model.clipAt(clips(x), at); refresh() }
      seek(at)
    })
  }
  // Clips are laid out when playing starts: a moved edge needs them laid out again.
  const soundChanged = () => { if (engine?.playing) replay() }

  app.addEventListener('pointerdown', (e) => {
    if (e.button) return
    const pop = $('.pop')
    if (pop && !pop.contains(e.target) && !e.target.closest('[data-act=files]')) pop.remove()
    const sl = e.target.closest('.sl')
    if (sl) return dragSlider(e, sl)
    if (e.target.closest('button, .cmp')) return
    const eq = e.target.closest('[data-eq]')
    if (eq) return dragEq(e, eq)
    const wave = e.target.closest('[data-wave]')
    if (wave && 'main' in wave.dataset && !wave.dataset.mini) return pressMain(e, wave)
    const line = wave ?? e.target.closest('[data-ruler]')
    if (!line || !engine) return
    const win = line.dataset.mini ? whole() : shown(), was = engine.playing
    if (was) engine.stop()
    seek(timeAt(e, line, win))
    follow(e, (m) => seek(timeAt(m, line, win)), () => { if (was) play() })
  })
  app.addEventListener('pointermove', (e) => {
    if (e.buttons) return
    const el = e.target.closest?.('[data-main]')
    if (el && !el.dataset.mini) { const g = grip(e, el); el.style.cursor = g ? (g.fade ? 'grab' : 'ew-resize') : 'text' }
    const eq = e.target.closest?.('[data-eq]')
    if (eq) eq.style.cursor = eqPoint(e, eq) && !S.ro ? 'grab' : 'default'
  })
  app.addEventListener('dblclick', (e) => {
    const sl = e.target.closest('.sl')
    if (sl) return setSlider(sl, 0)
    const eq = e.target.closest('[data-eq]'), b = eq && !S.ro && eqPoint(e, eq)
    if (b && b.i != null) { edit(() => { const x = track(); x.eq.splice(b.i, 1); if (!x.eq.length) delete x.eq }); S.eq = null; refresh(); return }
    const wave = e.target.closest('[data-main]')
    if (wave && !wave.dataset.mini) { const list = clips(track()), c = list[Model.clipAt(list, timeAt(e, wave))]; if (c) select(c.at, Model.endOf(c)) }
  })
  app.addEventListener('wheel', (e) => {
    const el = $('[data-main]')
    if (!S.view || comparing() || !el) return
    const eq = e.target.closest('[data-eq]'), win = shown(), all = duration()
    if (eq && S.eq?.i >= 0 && !S.ro && track().eq[S.eq.i]?.type === 'peak') {
      e.preventDefault()
      edit(() => { const b = track().eq[S.eq.i]; b.q = Model.round(Model.clamp((b.q || 1) * 2 ** (-e.deltaY / 240), 0.2, 12)) }, 'q')
      return refresh()
    }
    const across = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0
    if (!e.ctrlKey && !e.metaKey && !across) return
    e.preventDefault()
    glide.n++
    glide.on = false
    let [a, b] = win
    if (across) { const d = Model.clamp((across / el.clientWidth) * (b - a), -a, all - b); a += d; b += d }
    else { const mid = timeAt(e, el), k = 2 ** (e.deltaY / 160), len = Model.clamp((b - a) * k, 0.05, all), left = Model.clamp(mid - ((mid - a) / (b - a)) * len, 0, all - len); a = left; b = left + len }
    S.win = [a, b]
    markSelection()
    refresh()
  }, { passive: false })

  const ACTS = {
    play: toggle,
    open: (el) => open(el.dataset.id),
    back: () => open(null),
    mute: (el) => flip(el, 'mute'),
    solo: (el) => flip(el, 'solo'),
    export: exportMix,
    files: filesMenu,
    use: (el) => use(el.dataset.file),
    import: () => { edit((p) => paintEmpty.found.forEach((f) => addTrack(p, f))); paint(); loadAll() },
    cut: () => shape((c, a, b) => Model.splitRange(c, a, b), true),
    silence: () => shape(Model.silence),
    fade: () => shape(Model.fade, true),
    give,
    hear: (el) => hear(el.dataset.hear),
    keep: () => settle((x) => { x.history = [...(x.history ?? []), x.file]; x.file = x.take.file; delete x.take }),
    drop: () => settle((x) => { delete x.take }),
  }
  function flip(el, key) {
    const x = track(el.dataset.id)
    edit(() => { x[key] = !x[key] })
    for (const b of $$(`[data-act=${key}]`)) if (b.dataset.id === x.id) b.setAttribute('aria-pressed', String(x[key]))
    for (const l of $$('.lane[data-id]')) l.classList.toggle('off', quietTrack(track(l.dataset.id)))
  }
  function shape(change, keep) {
    const { a, b } = S.sel, x = track()
    edit(() => { x.clips = change(ownClips(x), a, b) })
    select(null)
    if (keep) { S.clip = Model.clipAt(x.clips, (a + b) / 2); refresh() }
    soundChanged()
  }
  function settle(change) {
    const x = track()
    edit(() => change(x))
    open(x.id)
    loadAll()
  }
  app.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (el && !el.disabled) ACTS[el.dataset.act](el) })

  addEventListener('keydown', (e) => {
    const sl = e.target.closest?.('.sl'), mod = e.metaKey || e.ctrlKey
    if (S.retry) setTimeout(save)
    S.retry = false
    if (!S.p) return
    if (mod && e.key.toLowerCase() === 'z' && !S.ro) { e.preventDefault(); return e.shiftKey ? step(past.redo, past.undo) : step(past.undo, past.redo) }
    if (mod || e.altKey) return
    if (e.code === 'Space') { e.preventDefault(); return toggle() }
    if (e.key === 'Enter' && e.target.matches?.('.cmp')) return hear(e.target.dataset.hear)
    if (e.key === 'Escape') { if ($('.pop')) $('.pop').remove(); else if (S.sel) select(null); else if (S.clip >= 0) { S.clip = -1; refresh() } else if (S.view) open(null); return }
    const dir = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[e.key]
    if (sl && dir) { e.preventDefault(); const x = track(sl.dataset.id), k = e.shiftKey ? 5 : 1; return setSlider(sl, sl.dataset.sl === 'gain' ? x.gain + dir * 0.5 * k : x.pan + dir * 0.05 * k, `keys-${sl.dataset.sl}-${x.id}`) }
    if (dir && e.key.length > 7 && engine) { e.preventDefault(); return seek(engine.now() + dir * (e.shiftKey ? 0.1 : 1)) }
    if (e.key === 'Home') return seek(0)
    if ((e.key === 'Delete' || e.key === 'Backspace') && !S.ro && S.view && !comparing()) {
      if (S.sel) return ACTS.silence()
      if (S.clip >= 0) { const x = track(), i = S.clip; edit(() => { ownClips(x).splice(i, 1) }); S.clip = -1; refresh(); soundChanged() }
    }
  })
  addEventListener('pointerdown', () => { if (S.retry) { S.retry = false; setTimeout(save) } }, true)
  addEventListener('resize', refresh)
  space.ui.onTheme(() => { Draw.readColours(); refresh() })
  space.ui.onSave(save)

  // ── start ──
  async function start() {
    await space.me().catch(() => null) // the hand-off from Mira is done once this answers
    Draw.readColours()
    const meta = Files.meta()
    S.ro = meta?.mode !== 'edit'
    try {
      if (meta?.scope !== 'folder') throw { code: 'no_folder' }
      const r = await Files.text()
      S.p = Model.parse(r.text)
      S.base = Model.parse(r.text)
      S.saved = r.text
      S.hash = r.hash
    } catch (e) {
      S.bad = e.code === 'no_folder' ? t('noFolder') : t('badProject')
      paint()
      return
    }
    const waiting = S.p.tracks.find((x) => x.take)
    if (waiting) S.view = waiting.id
    S.bad = null
    paint()
    await loadAll()
  }
  Files.onChange(() => (S.p ? pull() : start()))
  start()
})()
