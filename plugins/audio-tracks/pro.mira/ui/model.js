// The project file (*.mix.json) and what can be done to it. Pure: no page, no sound (tools/audio-tracks/test.mjs runs it).
// Everything is a parameter; no operation here touches a sound file.
const Model = (() => {
  const MIN_CLIP = 0.01
  const round = (n) => Math.round(n * 1000) / 1000
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

  function cleanClip(c) {
    if (!isObj(c)) return null
    const from = Math.max(0, num(c.from, 0))
    const to = num(c.to, NaN)
    if (!(to - from >= MIN_CLIP)) return null
    const len = to - from
    return { ...c, at: Math.max(0, num(c.at, from)), from, to, fadeIn: clamp(num(c.fadeIn, 0), 0, len), fadeOut: clamp(num(c.fadeOut, 0), 0, len) }
  }

  // Unknown keys stay: an agent, or a later version, may keep its own things in the file.
  function clean(raw) {
    if (!isObj(raw)) throw { code: 'bad_project' }
    const seen = new Set()
    const tracks = (Array.isArray(raw.tracks) ? raw.tracks : []).filter((x) => isObj(x) && typeof x.file === 'string' && x.file).map((x, i) => {
      let id = typeof x.id === 'string' && x.id ? x.id : `track-${i + 1}`
      while (seen.has(id)) id += '-2'
      seen.add(id)
      const out = {
        ...x, id,
        name: typeof x.name === 'string' && x.name.trim() ? x.name.trim() : id,
        gain: clamp(num(x.gain, 0), -60, 6), pan: clamp(num(x.pan, 0), -1, 1), mute: x.mute === true, solo: x.solo === true,
      }
      if (Array.isArray(x.clips)) out.clips = x.clips.map(cleanClip).filter(Boolean).sort((a, b) => a.at - b.at)
      else delete out.clips
      if (Array.isArray(x.eq)) out.eq = x.eq.filter((b) => isObj(b) && typeof b.type === 'string' && num(b.freq, 0) > 0)
      else delete out.eq
      if (!(isObj(x.take) && typeof x.take.file === 'string' && x.take.file)) delete out.take
      return out
    })
    return { ...raw, version: 1, tracks }
  }

  function parse(text) {
    const s = String(text).trim()
    if (!s) return clean({})
    let raw
    try { raw = JSON.parse(s) } catch { throw { code: 'bad_project' } }
    return clean(raw)
  }

  const tidy = (_k, v) => (typeof v === 'number' ? round(v) : v)
  const stringify = (p) => JSON.stringify(p, tidy, 2) + '\n'

  // A track with no `clips` is its whole file.
  const clipsOf = (track, dur) => track.clips ?? (dur > 0 ? [{ at: 0, from: 0, to: dur, fadeIn: 0, fadeOut: 0 }] : [])
  const endOf = (c) => c.at + (c.to - c.from)
  const clipAt = (clips, time) => clips.findIndex((c) => time >= c.at && time < endOf(c))

  // Cut in two at `time`; the fades stay with the ends they belong to.
  function split(clips, time) {
    return clips.flatMap((c) => {
      const k = time - c.at
      const len = c.to - c.from
      if (k < MIN_CLIP || len - k < MIN_CLIP) return [c]
      return [
        { ...c, to: c.from + k, fadeIn: Math.min(c.fadeIn, k), fadeOut: 0 },
        { ...c, at: c.at + k, from: c.from + k, fadeIn: 0, fadeOut: Math.min(c.fadeOut, len - k) },
      ]
    })
  }
  const splitRange = (clips, a, b) => split(split(clips, a), b)
  const silence = (clips, a, b) => splitRange(clips, a, b).filter((c) => !(c.at >= a - 1e-6 && endOf(c) <= b + 1e-6))

  // Fade over the range: in when it lies nearer its clip's start, out when nearer the end.
  function fade(clips, a, b) {
    const mid = (a + b) / 2
    return clips.map((c) => {
      if (mid < c.at || mid >= endOf(c)) return c
      const len = c.to - c.from
      return mid - c.at < len / 2 ? { ...c, fadeIn: clamp(b - c.at, 0, len) } : { ...c, fadeOut: clamp(endOf(c) - a, 0, len) }
    })
  }

  // Move one edge of a clip to `time`, as far as its file and its neighbours allow.
  function trim(clips, i, edge, time, dur) {
    const c = clips[i]
    if (!c) return clips
    const out = clips.slice()
    if (edge === 'start') {
      const floor = Math.max(i > 0 ? endOf(clips[i - 1]) : 0, c.at - c.from)
      const at = clamp(time, floor, endOf(c) - MIN_CLIP)
      out[i] = cleanClip({ ...c, at, from: c.from + (at - c.at) }) ?? c
    } else {
      const roof = Math.min(i < clips.length - 1 ? clips[i + 1].at : Infinity, c.at + (dur - c.from))
      out[i] = cleanClip({ ...c, to: c.from + (clamp(time, c.at + MIN_CLIP, roof) - c.at) }) ?? c
    }
    return out
  }

  // Equal-power fade: the level at `time` inside clip `c`, 0-1. The player and the export draw the same curve.
  function envelope(c, time) {
    const k = time - c.at
    const left = endOf(c) - time
    if (k < 0 || left < 0) return 0
    let v = 1
    if (c.fadeIn > 0 && k < c.fadeIn) v *= Math.sin((k / c.fadeIn) * Math.PI / 2)
    if (c.fadeOut > 0 && left < c.fadeOut) v *= Math.sin((left / c.fadeOut) * Math.PI / 2)
    return v
  }

  // Times as the file keeps them (to the millisecond), so what plays is what will be read back.
  function settle(p) {
    for (const x of p.tracks) for (const c of x.clips ?? []) for (const k of ['at', 'from', 'to', 'fadeIn', 'fadeOut']) c[k] = round(c[k])
  }

  const same = (a, b) => JSON.stringify(a, tidy) === JSON.stringify(b, tidy)

  function mergeKeys(base, mine, theirs, skip) {
    const out = { ...theirs }
    for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) {
      if (k === skip || same(base[k], mine[k])) continue
      if (mine[k] === undefined) delete out[k]
      else out[k] = mine[k]
    }
    return out
  }

  // The file changed under unsaved edits: what the person changed here, over what is there now.
  function merge(base, mine, theirs) {
    const by = (p) => new Map(p.tracks.map((x) => [x.id, x]))
    const b = by(base), m = by(mine)
    const tracks = []
    for (const x of theirs.tracks) {
      if (b.has(x.id) && !m.has(x.id)) continue // removed here
      tracks.push(b.has(x.id) ? mergeKeys(b.get(x.id), m.get(x.id), x) : x)
    }
    for (const x of mine.tracks) if (!b.has(x.id) && !tracks.some((y) => y.id === x.id)) tracks.push(x)
    return clean({ ...mergeKeys(base, mine, theirs, 'tracks'), tracks })
  }

  return { clean, parse, stringify, clipsOf, clipAt, endOf, split, splitRange, silence, fade, trim, envelope, settle, merge, same, clamp, round }
})()
if (typeof module !== 'undefined') module.exports = Model
