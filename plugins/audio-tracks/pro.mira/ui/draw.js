// Canvas work: waveforms, the equalizer's curve, spectrograms. Colours come from the page's own variables.
const Draw = (() => {
  const colours = {}
  function readColours() {
    const probe = document.createElement('i')
    document.body.append(probe)
    for (const name of ['background', 'foreground', 'mark']) {
      probe.style.color = `var(--${name})`
      const x = new OffscreenCanvas(1, 1).getContext('2d')
      x.fillStyle = getComputedStyle(probe).color
      x.fillRect(0, 0, 1, 1)
      const [r, g, b] = x.getImageData(0, 0, 1, 1).data
      colours[name] = { rgb: [r, g, b], css: `rgb(${r} ${g} ${b})` }
    }
    probe.remove()
  }

  function sized(canvas) {
    const box = canvas.parentElement
    const w = box.clientWidth, h = box.clientHeight, k = devicePixelRatio || 1
    if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k) }
    const x = canvas.getContext('2d')
    x.setTransform(k, 0, 0, k, 0, 0)
    x.clearRect(0, 0, w, h)
    return { x, w, h }
  }

  // One track between win[0] and win[1], drawn once and laid on several canvases: the still one, the played part, the
  // selection. CSS clips each to its stretch, so moving the playhead redraws nothing.
  function wave(layers, sound, clips, win, amp = 0.88) {
    const first = sized(layers[0].canvas)
    const { w, h } = first
    if (!w || !h) return
    const mid = h / 2, span = win[1] - win[0], reach = mid * amp
    const hi = new Path2D(), body = new Path2D()
    for (const c of clips) {
      const x0 = Math.max(0, ((c.at - win[0]) / span) * w), x1 = Math.min(w, ((Model.endOf(c) - win[0]) / span) * w)
      if (x1 <= x0) continue
      const top = [], low = []
      const from = Math.floor(x0), to = Math.ceil(x1)
      for (let q = from; q < to; q++) {
        const time = win[0] + (q / w) * span
        const e = Model.envelope(c, Model.clamp(time + span / w / 2, c.at, Model.endOf(c)))
        const s = (time - c.at + c.from) * sound.rate
        const [p, r] = Dsp.level(sound.peaks, sound.chans, s, s + (span / w) * sound.rate)
        top.push(Math.max(0.35, p * e * reach))
        low.push(Math.max(0.35, Math.min(p, r * 1.25) * e * reach))
      }
      for (const [path, v] of [[hi, top], [body, low]]) {
        path.moveTo(from, mid)
        for (let i = 0; i < v.length; i++) path.lineTo(from + i, mid - v[i])
        path.lineTo(to, mid)
        for (let i = v.length - 1; i >= 0; i--) path.lineTo(from + i, mid + v[i])
        path.closePath()
      }
    }
    for (const l of layers) {
      const { x } = l.canvas === layers[0].canvas ? first : sized(l.canvas)
      // Laid over the grey one: take that out first, or the colours mix.
      if (l.over) { x.fillStyle = colours.background.css; x.fill(hi) }
      x.fillStyle = colours[l.colour].css
      x.globalAlpha = l.peak
      x.fill(hi)
      x.globalAlpha = l.body
      x.fill(body)
      x.globalAlpha = 1
    }
  }

  // Until the sound is here: the outline kept from last time.
  function outline(canvas, kept, length, win) {
    const { x, w, h } = sized(canvas)
    if (!w || !kept) return
    const n = kept.length / 2, mid = h / 2
    x.fillStyle = colours.foreground.css
    for (const [row, alpha] of [[0, 0.1], [1, 0.16]]) {
      x.globalAlpha = alpha
      for (let q = 0; q < w; q++) {
        const i = Math.floor(((win[0] + (q / w) * (win[1] - win[0])) / length) * n)
        const v = i >= 0 && i < n ? (kept[i + row * n] / 255) * mid * 0.88 : 0
        if (v > 0.2) x.fillRect(q, mid - v, 1, v * 2)
      }
    }
    x.globalAlpha = 1
  }

  const EQ = { lo: 30, hi: 18000, range: 18 }
  const eqX = (f, w) => (Math.log(f / EQ.lo) / Math.log(EQ.hi / EQ.lo)) * w
  const eqF = (x, w) => EQ.lo * (EQ.hi / EQ.lo) ** (x / w)
  const eqY = (g, h) => h / 2 - (g / EQ.range) * (h / 2)
  const eqG = (y, h) => ((h / 2 - y) / (h / 2)) * EQ.range

  function equalizer(canvas, bands, spectrum, rate, held) {
    const { x, w, h: full } = sized(canvas)
    const h = full - 20
    if (w < 10 || h < 10) return
    const ink = colours.foreground.css
    x.fillStyle = ink
    if (spectrum?.frames) {
      const pts = []
      let top = -200
      for (let q = 0; q <= w; q += 3) {
        const f0 = eqF(q - 6, w), f1 = eqF(q + 6, w)
        const v = 10 * Math.log10(Dsp.bandPower(spectrum, f0, Math.max(f1, f0 + spectrum.hz)) + 1e-14)
        pts.push([q, v])
        if (v > top) top = v
      }
      x.globalAlpha = 0.09
      x.beginPath()
      x.moveTo(0, h)
      for (const [q, v] of pts) x.lineTo(q, h - Model.clamp((v - top + 60) / 66, 0, 1) * h)
      x.lineTo(w, h)
      x.fill()
    }
    x.globalAlpha = 0.09
    x.fillRect(0, h / 2, w, 1)
    x.globalAlpha = 1
    const ctx = new OfflineAudioContext(1, 1, rate)
    const n = Math.ceil(w) + 1
    const freq = Float32Array.from({ length: n }, (_, q) => Math.min(eqF(q, w), rate / 2 - 1)), mag = new Float32Array(n), phase = new Float32Array(n), sum = new Float32Array(n)
    for (const b of bands) {
      if (b.idle) continue
      Engine.filter(ctx, b).getFrequencyResponse(freq, mag, phase)
      for (let q = 0; q < n; q++) sum[q] += Dsp.db(mag[q])
    }
    x.save()
    x.beginPath()
    x.rect(0, 0, w, h)
    x.clip()
    x.strokeStyle = ink
    x.lineWidth = 1.6
    x.beginPath()
    for (let q = 0; q < n; q++) x.lineTo(q, eqY(sum[q], h))
    x.stroke()
    x.restore()
    bands.forEach((b, i) => {
      const at = pointOf(b, w, h, sum)
      x.beginPath()
      x.arc(at.x, at.y, held === i ? 6.5 : 5, 0, 7)
      x.fillStyle = held === i ? ink : colours.background.css
      x.globalAlpha = b.idle ? 0.55 : 1
      x.strokeStyle = ink
      x.lineWidth = 1.5
      x.fill()
      x.stroke()
      x.globalAlpha = 1
    })
    x.fillStyle = ink
    x.font = `11px ${getComputedStyle(document.body).fontFamily}`
    x.textAlign = 'center'
    if (held != null && bands[held]) {
      const b = bands[held], at = pointOf(b, w, h, sum)
      x.globalAlpha = 0.85
      const words = `${Fmt.hertz(b.freq)}${b.gain ? `  ${Fmt.signed(b.gain)} dB` : ''}`
      const half = x.measureText(words).width / 2 + 2
      x.fillText(words, Model.clamp(at.x, half, w - half), at.y > h - 30 ? at.y - 14 : at.y + 21)
    }
    x.globalAlpha = 0.46
    for (const [f, label] of [[100, '100'], [1000, '1k'], [10000, '10k']]) x.fillText(label, eqX(f, w), full - 3)
    x.globalAlpha = 1
  }
  const pointOf = (b, w, h, sum) => {
    const q = Model.clamp(eqX(b.freq, w), 6, w - 6)
    return { x: q, y: Model.clamp(eqY(sum ? sum[Math.round(q)] : b.gain || 0, h), 6, h - 6) }
  }

  const SPEC = { bins: 160, lo: 120, hi: 16000 }
  const specHi = (rate) => Math.min(SPEC.hi, rate * 0.46)
  const shade = (v) => Model.clamp((v + 58) / 46, 0, 1) ** 1.7

  // `gone`: a second spectrogram; what this one has and that one lacks is drawn in the mark colour.
  function spectrogram(canvas, sound, t0, t1, opt = {}) {
    const { w } = sized(canvas)
    if (!w) return
    const cols = Math.min(1000, Math.round(w)), { bins, lo } = SPEC
    const data = opt.data ?? Dsp.spectrogram(sound.chans[0], sound.rate, t0, t1, cols, bins, lo, specHi(sound.rate))
    const im = new OffscreenCanvas(cols, bins), x = im.getContext('2d'), px = x.createImageData(cols, bins)
    const bg = colours.background.rgb, fg = colours.foreground.rgb, mk = colours.mark.rgb
    for (let b = 0; b < bins; b++) {
      for (let c = 0; c < cols; c++) {
        const k = b * cols + c, at = ((bins - 1 - b) * cols + c) * 4
        const v = shade(data[k])
        const lost = opt.gone ? Model.clamp((data[k] - opt.gone[k] - 1.5) / 7, 0, 1) * Math.min(1, v * 2.2) : 0
        const ink = v * 0.96 * (opt.dim ?? 1) + 0.035
        for (let j = 0; j < 3; j++) { const under = bg[j] + (fg[j] - bg[j]) * ink; px.data[at + j] = under + (mk[j] - under) * lost ** 0.8 }
        px.data[at + 3] = 255
      }
    }
    x.putImageData(px, 0, 0)
    const g = canvas.getContext('2d')
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.imageSmoothingQuality = 'high'
    g.drawImage(im, 0, 0, canvas.width, canvas.height)
    return data
  }

  return { readColours, wave, outline, equalizer, spectrogram, SPEC, specHi, EQ, eqX, eqF, eqY, eqG, pointOf }
})()
