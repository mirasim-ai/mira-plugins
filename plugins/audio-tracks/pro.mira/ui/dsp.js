// Measuring sound: peaks for the waveforms, the spectrum of a stretch, a spectrogram, what differs between two takes,
// and WAV bytes. Pure (tools/audio-tracks/test.mjs runs it).
const Dsp = (() => {
  const BLOCK = 256
  const db = (v) => 20 * Math.log10(Math.max(v, 1e-9))
  const pdb = (p) => 10 * Math.log10(Math.max(p, 1e-18))

  // Per block of 256 samples: the highest level of any channel, and the mean one.
  function peaks(chans) {
    const n = Math.ceil(chans[0].length / BLOCK)
    const p = new Float32Array(n), r = new Float32Array(n)
    for (const d of chans) {
      for (let b = 0, i = 0; b < n; b++) {
        const end = Math.min(d.length, i + BLOCK)
        const len = end - i
        let hi = 0, sum = 0
        for (; i < end; i++) { const v = d[i] < 0 ? -d[i] : d[i]; if (v > hi) hi = v; sum += v * v }
        if (hi > p[b]) p[b] = hi
        r[b] = Math.max(r[b], Math.sqrt(sum / Math.max(1, len)))
      }
    }
    return { p, r }
  }

  // [peak, rms] of samples s0..s1, from the blocks when the stretch is long enough, else from the samples.
  function level(pk, chans, s0, s1) {
    let hi = 0, sum = 0, n = 0
    if (s1 - s0 >= BLOCK * 2) {
      const b1 = Math.min(pk.p.length, Math.ceil(s1 / BLOCK))
      for (let b = Math.max(0, Math.floor(s0 / BLOCK)); b < b1; b++) { if (pk.p[b] > hi) hi = pk.p[b]; sum += pk.r[b] * pk.r[b]; n++ }
    } else {
      const d = chans[0]
      const e = Math.min(d.length, Math.max(s0 + 1, Math.ceil(s1)))
      for (let i = Math.max(0, Math.floor(s0)); i < e; i++) { const v = Math.abs(d[i]); if (v > hi) hi = v; sum += v * v; n++ }
    }
    return [hi, n ? Math.sqrt(sum / n) : 0]
  }

  const plans = new Map()
  function plan(n) {
    let p = plans.get(n)
    if (p) return p
    const rev = new Uint32Array(n), cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), win = new Float32Array(n)
    const bits = Math.log2(n)
    let sum = 0
    for (let i = 0; i < n; i++) {
      let x = i, y = 0
      for (let b = 0; b < bits; b++) { y = (y << 1) | (x & 1); x >>= 1 }
      rev[i] = y
      win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)
      sum += win[i]
    }
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n) }
    p = { rev, cos, sin, win, scale: 2 / sum, re: new Float32Array(n), im: new Float32Array(n) }
    plans.set(n, p)
    return p
  }

  // Power per frequency bin (n/2 of them) of n samples from `at`; a full-scale sine reads 1.
  function spectrumAt(d, at, n, out) {
    const { rev, cos, sin, win, scale, re, im } = plan(n)
    for (let i = 0; i < n; i++) { const j = rev[i]; re[j] = (d[at + i] || 0) * win[i]; im[j] = 0 }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half
          const tr = re[b] * cos[k] + im[b] * sin[k], ti = im[b] * cos[k] - re[b] * sin[k]
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti
        }
      }
    }
    for (let i = 0; i < n / 2; i++) out[i] = (re[i] * re[i] + im[i] * im[i]) * scale * scale
    return out
  }

  // Mean spectrum of the stretches, quiet frames left out: at most `max` frames, evenly spread.
  function meanSpectrum(d, sr, stretches, max = 400) {
    const n = 2048
    const acc = new Float64Array(n / 2), one = new Float32Array(n / 2)
    const total = stretches.reduce((s, [a, b]) => s + Math.max(0, b - a), 0)
    const hop = Math.max(n / 2, Math.ceil((total * sr) / max))
    let frames = 0
    for (const [a, b] of stretches) {
      const end = Math.min(d.length, Math.floor(b * sr)) - n
      for (let i = Math.max(0, Math.floor(a * sr)); i <= Math.max(end, Math.floor(a * sr)); i += hop) {
        let e = 0
        for (let k = 0; k < n; k += 8) e += (d[i + k] || 0) ** 2
        if (e / (n / 8) < 1e-6) continue
        spectrumAt(d, i, n, one)
        for (let k = 0; k < n / 2; k++) acc[k] += one[k]
        frames++
      }
    }
    if (frames) for (let k = 0; k < n / 2; k++) acc[k] /= frames
    return { power: acc, hz: sr / n, frames }
  }

  function bandPower(sp, lo, hi) {
    let s = 0
    for (let k = Math.max(1, Math.ceil(lo / sp.hz)); k < sp.power.length && k * sp.hz < hi; k++) s += sp.power[k]
    return s
  }

  const BANDS = [[20, 120], [120, 500], [500, 2000], [2000, 5000], [5000, 9000], [9000, 16000]]
  // How strong a band is beside the body of the sound (120 Hz - 4.8 kHz; a band inside it, beside everything).
  function bandShare(sp, [lo, hi]) {
    const body = lo >= 120 && hi <= 5000 ? bandPower(sp, 20, 16000) : bandPower(sp, 120, 4800)
    return pdb(bandPower(sp, lo, hi)) - pdb(body)
  }
  // Each band of `part`, in dB over the same band in the rest of the track.
  function deviations(part, rest, sr) {
    if (!part.frames || !rest.frames) return []
    return BANDS.filter(([lo]) => lo < sr * 0.42).map((band) => ({ band, db: bandShare(part, band) - bandShare(rest, band) }))
  }

  // Level in dB per (bin, column) between t0 and t1; low bin first. Highs are lifted, as the ear weighs them.
  function spectrogram(d, sr, t0, t1, cols, bins, lo, hi) {
    const n = sr > 30000 ? 2048 : 1024
    const out = new Float32Array(cols * bins), one = new Float32Array(n / 2)
    const edge = Array.from({ length: bins + 1 }, (_, i) => lo * (hi / lo) ** (i / bins))
    const hz = sr / n
    for (let c = 0; c < cols; c++) {
      spectrumAt(d, Math.round((t0 + ((t1 - t0) * (c + 0.5)) / cols) * sr - n / 2), n, one)
      for (let b = 0; b < bins; b++) {
        const k0 = Math.ceil(edge[b] / hz), k1 = Math.ceil(edge[b + 1] / hz)
        let v = 0
        if (k1 > k0) for (let k = k0; k < k1; k++) v = Math.max(v, one[k] || 0)
        else {
          const x = (edge[b] + edge[b + 1]) / 2 / hz, k = Math.floor(x)
          v = (one[k] || 0) * (1 - (x - k)) + (one[k + 1] || 0) * (x - k)
        }
        out[b * cols + c] = pdb(v) + Math.max(0, 4.2 * Math.log2(edge[b] / 700))
      }
    }
    return out
  }

  // The first and last sample where two takes differ (in seconds), or null when they are the same.
  function difference(a, b, sr) {
    const n = Math.max(a[0].length, b[0].length)
    let first = n, last = -1
    for (let c = 0; c < Math.max(a.length, b.length); c++) {
      const x = a[Math.min(c, a.length - 1)], y = b[Math.min(c, b.length - 1)]
      let i = 0
      while (i < first && Math.abs((x[i] || 0) - (y[i] || 0)) < 6e-5) i++
      first = Math.min(first, i)
      let j = n - 1
      while (j > last && Math.abs((x[j] || 0) - (y[j] || 0)) < 6e-5) j--
      last = Math.max(last, j)
    }
    return last < first ? null : { from: first / sr, to: (last + 1) / sr }
  }

  // Runs of three or more samples at full scale: where a recording was clipped.
  function clipped(d, s0, s1) {
    let runs = 0, len = 0
    for (let i = s0; i < s1; i++) {
      if (Math.abs(d[i]) >= 0.9995) { if (++len === 3) runs++ } else len = 0
    }
    return runs
  }

  // 24-bit PCM, or 16-bit when that is what fits.
  function wav(chans, sr, bits = 24) {
    const n = chans[0].length, ch = chans.length, bytes = bits / 8
    const size = n * ch * bytes
    const out = new Uint8Array(44 + size), v = new DataView(out.buffer)
    const tag = (at, s) => { for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i) }
    tag(0, 'RIFF'); v.setUint32(4, 36 + size, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true)
    v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sr, true); v.setUint32(28, sr * ch * bytes, true)
    v.setUint16(32, ch * bytes, true); v.setUint16(34, bits, true); tag(36, 'data'); v.setUint32(40, size, true)
    const full = 2 ** (bits - 1) - 1
    for (let i = 0, at = 44; i < n; i++) {
      for (let c = 0; c < ch; c++) {
        const s = Math.round(Math.max(-1, Math.min(1, chans[c][i])) * full)
        out[at++] = s & 255; out[at++] = (s >> 8) & 255
        if (bits === 24) out[at++] = (s >> 16) & 255
      }
    }
    return out
  }

  // The sample rate a WAV says it has; null for anything else.
  function wavRate(bytes) {
    if (bytes.length < 44 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'RIFF') return null
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    for (let at = 12; at + 16 < bytes.length;) {
      if (String.fromCharCode(...bytes.subarray(at, at + 4)) === 'fmt ') return v.getUint32(at + 12, true)
      at += 8 + v.getUint32(at + 4, true) + (v.getUint32(at + 4, true) & 1)
    }
    return null
  }

  return { BLOCK, BANDS, db, peaks, level, spectrumAt, meanSpectrum, bandPower, bandShare, deviations, spectrogram, difference, clipped, wav, wavRate }
})()
if (typeof module !== 'undefined') module.exports = Dsp
