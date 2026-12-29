// Playing and rendering. One graph for both, so an export is what was heard:
//   clips (with their fades) -> equalizer -> pan -> level (gain, mute, solo) -> out
class Engine {
  constructor(rate) {
    this.rate = rate
    this.ctx = null
    this.live = null
    this.from = 0
    this.startedAt = 0
    this.playing = false
  }

  static filter(ctx, band) {
    const f = ctx.createBiquadFilter()
    f.type = band.type === 'peak' ? 'peaking' : band.type
    f.frequency.value = Math.min(band.freq, ctx.sampleRate / 2 - 1)
    if (f.type === 'peaking' || f.type === 'highshelf' || f.type === 'lowshelf') f.gain.value = band.gain || 0
    // For the pass filters Web Audio takes Q in dB: -3.01 is the flat (Butterworth) one.
    f.Q.value = f.type === 'peaking' || f.type === 'notch' ? band.q || 1 : -3.01
    return f
  }

  // `takes`: play both versions of a track's sound, `heard` says which is let through.
  static build(ctx, out, project, bufferOf, from, when, heard) {
    const anySolo = project.tracks.some((x) => x.solo)
    const nodes = new Map()
    // On whole samples: between two, Web Audio would blend them and dull the highs.
    const grid = (time) => Math.round(time * ctx.sampleRate) / ctx.sampleRate
    from = grid(from)
    for (const track of project.tracks) {
      const level = ctx.createGain(), pan = ctx.createStereoPanner(), input = ctx.createGain()
      // A mono file is taken as the same sound on both sides, or the pan stage would play it 3 dB lower than a stereo one.
      input.channelCount = 2
      input.channelCountMode = 'explicit'
      level.gain.value = Engine.levelOf(track, anySolo)
      pan.pan.value = track.pan
      let tail = input
      const filters = (track.eq || []).map((b) => { const f = Engine.filter(ctx, b); tail.connect(f); tail = f; return f })
      tail.connect(pan).connect(level).connect(out)
      const sources = []
      const voice = (file, open) => {
        const buffer = bufferOf(file)
        if (!buffer) return null
        const gate = ctx.createGain()
        gate.gain.value = open ? 1 : 0
        gate.connect(input)
        for (const c of Model.clipsOf(track, buffer.duration)) {
          const end = grid(Model.endOf(c))
          if (end <= from) continue
          const at = Math.max(from, grid(c.at))
          const src = ctx.createBufferSource(), env = ctx.createGain()
          src.buffer = buffer
          Engine.fades(env.gain, c, at, end, when - from)
          src.connect(env).connect(gate)
          src.start(when + at - from, grid(c.from) + at - grid(c.at), end - at)
          sources.push(src)
        }
        return gate
      }
      const a = voice(track.file, !(track.take && heard === 'take'))
      const b = track.take && heard ? voice(track.take.file, heard === 'take') : null
      nodes.set(track.id, { level, pan, filters, sources, a, b })
    }
    return nodes
  }

  static levelOf(track, anySolo) {
    return track.mute || (anySolo && !track.solo) || track.gain <= -60 ? 0 : 10 ** (track.gain / 20)
  }

  static fades(param, clip, at, end, shift) {
    param.setValueAtTime(Model.envelope(clip, at), Math.max(0, at + shift))
    const ramp = (a, b) => {
      if (b - a < 0.002) return
      const n = Math.max(8, Math.min(256, Math.ceil((b - a) * 100)))
      // A hair short, so that two curves that meet never overlap (Web Audio refuses that).
      param.setValueCurveAtTime(Float32Array.from({ length: n }, (_, i) => Model.envelope(clip, a + ((b - a) * i) / (n - 1))), a + shift, b - a - 1e-4)
    }
    const inEnd = clip.at + clip.fadeIn, outStart = end - clip.fadeOut
    if (clip.fadeIn && clip.fadeOut && inEnd > outStart) return ramp(at, end) // the fades cross: one curve
    if (clip.fadeIn && at < inEnd) ramp(at, inEnd)
    if (clip.fadeOut) ramp(Math.max(at, outStart), end)
  }

  async play(project, bufferOf, from, heard) {
    this.ctx ??= new AudioContext({ sampleRate: this.rate, latencyHint: 'interactive' })
    if (this.ctx.state !== 'running') await this.ctx.resume()
    this.silence()
    const out = this.ctx.createGain()
    out.connect(this.ctx.destination)
    const when = this.ctx.currentTime + 0.04
    this.live = { out, nodes: Engine.build(this.ctx, out, project, bufferOf, from, when, heard) }
    this.from = from
    this.startedAt = when
    this.playing = true
  }

  now() {
    return this.playing ? this.from + Math.max(0, this.ctx.currentTime - this.startedAt - (this.ctx.outputLatency || 0)) : this.from
  }

  stop() {
    this.from = this.now()
    this.playing = false
    this.silence()
  }

  // Let go of what sounds now, over a few milliseconds so it does not click.
  silence() {
    const old = this.live
    this.live = null
    if (!old) return
    const t = this.ctx.currentTime
    old.out.gain.setTargetAtTime(0, t, 0.004)
    for (const n of old.nodes.values()) for (const s of n.sources) { try { s.stop(t + 0.03) } catch { /* not started */ } }
    setTimeout(() => old.out.disconnect(), 60)
  }

  // Levels, pan and equalizer follow the hand while it plays; anything else needs a new graph (false).
  adjust(project) {
    if (!this.live) return true
    const t = this.ctx.currentTime, anySolo = project.tracks.some((x) => x.solo)
    for (const track of project.tracks) {
      const n = this.live.nodes.get(track.id)
      if (!n || n.filters.length !== (track.eq || []).length) return false
      n.level.gain.setTargetAtTime(Engine.levelOf(track, anySolo), t, 0.012)
      n.pan.pan.setTargetAtTime(track.pan, t, 0.012)
      n.filters.forEach((f, i) => {
        const b = track.eq[i]
        f.frequency.setTargetAtTime(Math.min(b.freq, this.rate / 2 - 1), t, 0.012)
        f.gain.setTargetAtTime(b.gain || 0, t, 0.012)
        if (f.type === 'peaking') f.Q.setTargetAtTime(b.q || 1, t, 0.012)
      })
    }
    return true
  }

  hear(id, which) {
    const n = this.live?.nodes.get(id)
    if (!n?.b || !n.a) return
    const t = this.ctx.currentTime
    n.a.gain.setTargetAtTime(which === 'take' ? 0 : 1, t, 0.006)
    n.b.gain.setTargetAtTime(which === 'take' ? 1 : 0, t, 0.006)
  }

  static async render(project, bufferOf, seconds, rate) {
    const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(seconds * rate)), rate)
    Engine.build(ctx, ctx.destination, project, bufferOf, 0, 0, null)
    const out = await ctx.startRendering()
    return [out.getChannelData(0), out.getChannelData(1)]
  }
}
