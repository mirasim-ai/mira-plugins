// The parts of the Tracks plugin that need no page: the project file and its operations, the measuring, the WAV bytes,
// and the skill's splice script. Run: node --test tools/audio-tracks/test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.join(import.meta.dirname, '../../plugins/audio-tracks')
const load = (name) => {
  const module = { exports: {} }
  new Function('module', fs.readFileSync(path.join(root, 'pro.mira/ui', name), 'utf8'))(module)
  return module.exports
}
const Model = load('model.js')
const Dsp = load('dsp.js')

const whole = [{ at: 0, from: 0, to: 10, fadeIn: 0, fadeOut: 0 }]
const spans = (clips) => clips.map((c) => [c.at, c.from, c.to])

test('a project keeps what it does not know and refuses what is not one', () => {
  const p = Model.parse('{"tempo":92,"tracks":[{"file":"a.wav","colour":"red","gain":99},{"nofile":1},{"file":"b.wav","id":"track-1"}]}')
  assert.equal(p.tempo, 92)
  assert.equal(p.tracks[0].colour, 'red')
  assert.equal(p.tracks[0].gain, 6)
  assert.deepEqual(p.tracks.map((t) => t.id), ['track-1', 'track-1-2'])
  assert.equal(Model.parse('').tracks.length, 0)
  assert.throws(() => Model.parse('{ not json'))
  assert.throws(() => Model.parse('[]'))
})

test('cutting, silencing, trimming and fading leave the rest where it was', () => {
  assert.deepEqual(spans(Model.splitRange(whole, 3, 5)), [[0, 0, 3], [3, 3, 5], [5, 5, 10]])
  assert.deepEqual(spans(Model.silence(whole, 3, 5)), [[0, 0, 3], [5, 5, 10]])
  assert.deepEqual(spans(Model.silence(whole, 0, 10)), [])
  const moved = [{ at: 20, from: 4, to: 8, fadeIn: 1, fadeOut: 1 }]
  const [a, b] = Model.split(moved, 21.5)
  assert.deepEqual([a.at, a.from, a.to, a.fadeIn, a.fadeOut, b.at, b.from, b.to, b.fadeIn, b.fadeOut], [20, 4, 5.5, 1, 0, 21.5, 5.5, 8, 0, 1])
  assert.deepEqual(spans(Model.trim(moved, 0, 'start', 10, 9)), [[16, 0, 8]]) // no further than the file goes
  assert.deepEqual(spans(Model.trim(moved, 0, 'end', 90, 9)), [[20, 4, 9]])
  assert.equal(Model.fade(whole, 0, 2)[0].fadeIn, 2)
  assert.equal(Model.fade(whole, 7, 10)[0].fadeOut, 3)
  assert.ok(Math.abs(Model.envelope({ ...whole[0], fadeOut: 4 }, 8) - Math.SQRT1_2) < 1e-9)
})

test('an agent and a person can change the project at the same time', () => {
  const base = Model.parse('{"tracks":[{"id":"a","file":"a.wav"},{"id":"b","file":"b.wav"},{"id":"c","file":"c.wav"}]}')
  const mine = structuredClone(base), theirs = structuredClone(base)
  mine.tracks[1].gain = -6
  mine.tracks.splice(2, 1)
  theirs.tracks[0].take = { file: 'a.take2.wav', from: 1, to: 2 }
  theirs.tracks[1].pan = 0.5
  theirs.tracks.push({ id: 'd', file: 'd.wav' })
  const out = Model.merge(base, mine, theirs)
  assert.deepEqual(out.tracks.map((t) => t.id), ['a', 'b', 'd'])
  assert.equal(out.tracks[0].take.file, 'a.take2.wav')
  assert.deepEqual([out.tracks[1].gain, out.tracks[1].pan], [-6, 0.5])
})

const tone = (sr, seconds, parts) => Float32Array.from({ length: sr * seconds }, (_, i) => parts.reduce((s, [hz, amp, from = 0, to = 1e9]) => s + (i / sr >= from && i / sr < to ? amp * Math.sin((2 * Math.PI * hz * i) / sr) : 0), 0))

test('measuring finds the band that sticks out, and where two takes differ', () => {
  const sr = 48000
  const d = tone(sr, 6, [[400, 0.3], [7000, 0.01], [7000, 0.1, 2, 3]])
  const part = Dsp.meanSpectrum(d, sr, [[2, 3]]), rest = Dsp.meanSpectrum(d, sr, [[0, 2], [3, 6]])
  const top = Dsp.deviations(part, rest, sr).sort((a, b) => b.db - a.db)[0]
  assert.deepEqual(top.band, [5000, 9000])
  assert.ok(Math.abs(top.db - 20 * Math.log10(11)) < 1, String(top.db))
  const out = new Float32Array(1024)
  Dsp.spectrumAt(tone(sr, 1, [[3000, 1]]), 0, 2048, out)
  assert.ok(Math.abs(Math.max(...out) - 1) < 0.01) // a full-scale sine reads 0 dB
  const e = d.slice()
  for (let i = 100000; i < 100100; i++) e[i] += 0.01
  const diff = Dsp.difference([d], [e], sr)
  assert.deepEqual([Math.round(diff.from * sr), Math.round(diff.to * sr)], [100000, 100100])
  assert.equal(Dsp.difference([d], [d.slice()], sr), null)
})

test('WAV bytes say what they are, and the splice changes its stretch only', { skip: !fs.existsSync('/usr/bin/python3') && 'no python3' }, () => {
  const sr = 24000, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tracks-'))
  try {
    const dry = tone(sr, 3, [[300, 0.4]]), wet = tone(sr, 3, [[300, 0.2]])
    for (const bits of [16, 24]) {
      const a = Dsp.wav([dry, dry], sr, bits), b = Dsp.wav([wet, wet], sr, bits)
      assert.equal(Dsp.wavRate(a), sr)
      fs.writeFileSync(path.join(dir, 'dry.wav'), a)
      fs.writeFileSync(path.join(dir, 'wet.wav'), b)
      const run = (...args) => execFileSync('python3', [path.join(root, 'skills/audio-tracks/scripts/mix.py'), ...args], { cwd: dir, encoding: 'utf8', stdio: 'pipe' })
      run('splice', 'dry.wav', 'wet.wav', `out${bits}.wav`, '--from', '1', '--to', '2')
      const out = fs.readFileSync(path.join(dir, `out${bits}.wav`)), step = (bits / 8) * 2, from = 44 + sr * step, to = 44 + 2 * sr * step
      assert.equal(out.length, a.length)
      assert.ok(out.subarray(44, from).equals(Buffer.from(a.subarray(44, from))) && out.subarray(to).equals(Buffer.from(a.subarray(to))))
      const mid = 44 + Math.round(1.5 * sr) * step
      assert.ok(out.subarray(mid, mid + 600).equals(Buffer.from(b.subarray(mid, mid + 600))))
      assert.throws(() => run('splice', 'dry.wav', 'wet.wav', 'dry.wav', '--from', '1', '--to', '2')) // never over a file
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
