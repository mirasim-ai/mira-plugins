// Run with Node 24: node tools/tile-2048/test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { checkPlugin, packPage } from '../_shared/mira-pack.mjs'

const require = createRequire(import.meta.url)
const here = import.meta.dirname
const pluginDir = resolve(here, '../../plugins/tile-2048')
const uiDir = join(pluginDir, 'pro.mira/ui')

const E = require(join(uiDir, 'engine.js'))
const W = require(join(uiDir, 'words.js'))
const S = require(join(uiDir, 'storage.js'))

function makeBoard(rows, opts = {}) {
  const g = E.createGame({ mode: opts.mode || 'classic', dateKey: opts.dateKey, seed: opts.seed ?? 42 })
  g.grid = E.emptyGrid()
  let id = 1
  for (let r = 0; r < E.SIZE; r++) {
    for (let c = 0; c < E.SIZE; c++) {
      const v = rows[r][c]
      if (v) g.grid[r][c] = { id: id++, value: v }
    }
  }
  g.nextId = id
  g.score = opts.score || 0
  g.moves = opts.moves || 0
  g.won2048 = !!opts.won2048
  g.keepGoing = !!opts.keepGoing
  g.over = !E.hasMoves(g.grid)
  g.undoStack = []
  return g
}

function valuesOf(grid) {
  return grid.map((row) => row.map((cell) => (cell ? cell.value : 0)))
}

function countNonZero(grid) {
  let n = 0
  for (const row of grid) for (const c of row) if (c) n++
  return n
}

let passed = 0
async function test(name, fn) {
  await fn()
  passed += 1
  console.log(`  ok  ${name}`)
}

await test('initial game spawns exactly two tiles (2 or 4)', () => {
  const g = E.createGame({ mode: 'classic', seed: 12345 })
  assert.equal(countNonZero(g.grid), 2)
  assert.equal(g.score, 0)
  assert.equal(g.moves, 0)
  assert.equal(g.over, false)
  for (const row of g.grid) {
    for (const cell of row) {
      if (cell) assert.ok(cell.value === 2 || cell.value === 4)
    }
  }
})

await test('single-pass merge rules prevent double merging in one move', () => {
  const g = makeBoard([
    [2, 2, 2, 2],
    [2, 2, 4, 0],
    [4, 2, 2, 0],
    [2, 2, 2, 0],
  ])
  const res = E.move(g, 'left')
  assert.equal(res.moved, true)
  // Expect score gain: (4+4) + 4 + 4 + 4 = 20
  assert.equal(res.scoreGain, 20)
  assert.equal(g.score, 20)
  assert.equal(g.moves, 1)
  // Check exact merged cells before counting the single spawned tile
  const v = valuesOf(g.grid)
  assert.equal(v[0][0], 4)
  assert.equal(v[0][1], 4)
  assert.equal(v[1][0], 4)
  assert.equal(v[1][1], 4)
  assert.equal(v[2][0], 4)
  assert.equal(v[2][1], 4)
  assert.equal(v[3][0], 4)
  assert.equal(v[3][1], 2)
  // 8 remaining tiles + 1 spawned = 9
  assert.equal(countNonZero(g.grid), 9)
})

await test('right, up, and down moves slide and merge along the correct axis', () => {
  const gRight = makeBoard([
    [0, 2, 0, 2],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])
  const r1 = E.move(gRight, 'right')
  assert.equal(r1.moved, true)
  assert.equal(r1.scoreGain, 4)
  assert.equal(gRight.grid[0][3].value, 4)

  const gDown = makeBoard([
    [8, 0, 0, 0],
    [0, 0, 0, 0],
    [8, 0, 0, 0],
    [0, 0, 0, 0],
  ])
  const r2 = E.move(gDown, 'down')
  assert.equal(r2.moved, true)
  assert.equal(r2.scoreGain, 16)
  assert.equal(gDown.grid[3][0].value, 16)

  const gUp = makeBoard([
    [0, 0, 0, 0],
    [0, 16, 0, 0],
    [0, 16, 0, 0],
    [0, 16, 0, 0],
  ])
  const r3 = E.move(gUp, 'up')
  assert.equal(r3.moved, true)
  assert.equal(r3.scoreGain, 32)
  assert.equal(gUp.grid[0][1].value, 32)
  assert.equal(gUp.grid[1][1].value, 16)
})

await test('blocked move does not spawn a tile, change score, or push undo', () => {
  const g = makeBoard([
    [2, 4, 8, 16],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])
  const before = valuesOf(g.grid)
  const res = E.move(g, 'up')
  assert.equal(res.moved, false)
  assert.equal(res.spawned, null)
  assert.equal(g.moves, 0)
  assert.equal(g.undoStack.length, 0)
  assert.deepEqual(valuesOf(g.grid), before)
})

await test('reaching 2048 triggers wonNow once and allows keep-going', () => {
  const g = makeBoard([
    [1024, 1024, 0, 0],
    [1024, 1024, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])
  const r1 = E.move(g, 'left')
  assert.equal(r1.wonNow, true)
  assert.equal(g.won2048, true)
  assert.equal(g.grid[0][0].value, 2048)

  g.keepGoing = true
  const r2 = E.move(g, 'up')
  assert.equal(r2.wonNow, false)
  assert.equal(g.grid[0][0].value, 4096)
})

await test('detects game over accurately on full board with and without merges', () => {
  const stuck = makeBoard([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2],
  ])
  assert.equal(E.hasMoves(stuck.grid), false)
  assert.equal(stuck.over, true)

  const playable = makeBoard([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 8, 8],
  ])
  assert.equal(E.hasMoves(playable.grid), true)
  assert.equal(playable.over, false)
})

await test('undo restores grid, score, moves, rngState and caps stack at MAX_UNDO', () => {
  const g = E.createGame({ mode: 'daily', dateKey: '2026-12-23' })
  const snapshots = []
  const dirs = ['left', 'up', 'right', 'down', 'left', 'up', 'right', 'down']
  for (const d of dirs) {
    const pre = E.serializeGame(g)
    const r = E.move(g, d)
    if (r.moved) snapshots.push(pre)
  }
  assert.ok(snapshots.length > E.MAX_UNDO, 'expected > MAX_UNDO valid moves')
  assert.equal(g.undoStack.length, E.MAX_UNDO)

  const lastSnap = snapshots[snapshots.length - 1]
  assert.equal(E.undo(g), true)
  assert.deepEqual(valuesOf(g.grid), valuesOf(lastSnap.grid))
  assert.equal(g.score, lastSnap.score)
  assert.equal(g.moves, lastSnap.moves)
  assert.equal(g.rngState, lastSnap.rngState)
})

await test('daily mode generates identical deterministic boards for same date and differs across dates', () => {
  const d1a = E.createGame({ mode: 'daily', dateKey: '2026-12-23' })
  const d1b = E.createGame({ mode: 'daily', dateKey: '2026-12-23' })
  const d2 = E.createGame({ mode: 'daily', dateKey: '2026-12-24' })

  assert.deepEqual(valuesOf(d1a.grid), valuesOf(d1b.grid))
  assert.equal(d1a.rngState, d1b.rngState)

  for (const dir of ['left', 'down', 'right', 'up']) {
    E.move(d1a, dir)
    E.move(d1b, dir)
  }
  assert.deepEqual(valuesOf(d1a.grid), valuesOf(d1b.grid))
  assert.equal(d1a.score, d1b.score)

  // Different dates should have different PRNG states
  assert.notEqual(E.hashSeed('tile2048-daily-2026-12-23'), E.hashSeed('tile2048-daily-2026-12-24'))
  assert.notEqual(d1a.rngState, d2.rngState)
})

await test('serialization round-trips cleanly and rejects corrupted payloads', () => {
  const g = makeBoard([
    [2, 4, 8, 16],
    [32, 64, 128, 256],
    [512, 1024, 0, 0],
    [0, 0, 0, 0],
  ], { score: 8420, moves: 91 })
  E.move(g, 'left')
  const raw = JSON.parse(JSON.stringify(E.serializeGame(g)))
  const restored = E.deserializeGame(raw, 'classic')
  assert.ok(restored)
  assert.deepEqual(valuesOf(restored.grid), valuesOf(g.grid))
  assert.equal(restored.score, g.score)
  assert.equal(restored.moves, g.moves)
  assert.equal(restored.undoStack.length, g.undoStack.length)

  // Reject non-power-of-two tile
  assert.equal(E.deserializeGame({ grid: [[{ id: 1, value: 3 }, null, null, null], [null, null, null, null], [null, null, null, null], [null, null, null, null]] }, 'classic'), null)
  // Reject stale daily date
  assert.equal(E.deserializeGame({ mode: 'daily', dateKey: '2026-12-22', grid: raw.grid }, 'daily', '2026-12-23'), null)
})

await test('compact status score fits within Mira 6-column right-bar limit', () => {
  for (const n of [0, 64, 2048, 9999, 10000, 12450, 99999, 128000]) {
    const s = S.formatCompactScore(n)
    assert.ok(s.length <= 6, `compact score "${s}" exceeds 6 columns`)
  }
})

await test('all translation keys have both Chinese and English strings', () => {
  for (const [k, pair] of Object.entries(W.DICT)) {
    assert.ok(Array.isArray(pair) && pair.length === 2, `key ${k} must have [zh, en]`)
    assert.ok(typeof pair[0] === 'string' && pair[0].length > 0, `missing zh for ${k}`)
    assert.ok(typeof pair[1] === 'string' && pair[1].length > 0, `missing en for ${k}`)
  }
})

await test('plugin manifest and packed UI pass checkPlugin and packPage with zero findings', async () => {
  const packed = await packPage(uiDir, 'game.html')
  assert.equal(packed.findings.length, 0, `unexpected pack findings: ${JSON.stringify(packed.findings)}`)
  assert.ok(packed.bytes > 8000 && packed.bytes < 100 * 1024, `packed size ${packed.bytes} out of expected range`)

  const check = await checkPlugin(pluginDir)
  assert.equal(check.status, 'ok')
  assert.equal(check.findings.length, 0)
  console.log(`      checkMode=${check.mode}, packedBytes=${packed.bytes}`)
})

console.log(`\nAll ${passed} tests passed.`)
