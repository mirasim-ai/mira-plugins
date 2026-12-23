(function (root) {
  'use strict';

  var SIZE = 4;
  var MAX_UNDO = 5;
  var WIN_VALUE = 2048;

  // Deterministic 32-bit FNV-1a hash for date strings -> seed.
  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    var s = String(str || '2048');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 0x9e3779b9;
  }

  // Mulberry32 step: pure state transition (state -> { value, state }).
  function nextRand(state) {
    var t = (state + 0x6d2b79f5) >>> 0;
    var next = t;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    var value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return { value: value, state: next };
  }

  function formatDateKey(date) {
    var d = date instanceof Date ? date : new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function prevDateKey(dateKey) {
    var parts = String(dateKey || '').split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return '';
    var d = new Date(parts[0], parts[1] - 1, parts[2] - 1);
    return formatDateKey(d);
  }

  function emptyGrid() {
    var g = [];
    for (var r = 0; r < SIZE; r++) {
      g.push([null, null, null, null]);
    }
    return g;
  }

  function cloneGrid(grid) {
    var out = emptyGrid();
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var cell = grid[r][c];
        if (cell) out[r][c] = { id: cell.id, value: cell.value };
      }
    }
    return out;
  }

  function maxTileOf(grid) {
    var m = 0;
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var cell = grid[r][c];
        if (cell && cell.value > m) m = cell.value;
      }
    }
    return m;
  }

  function emptyCells(grid) {
    var list = [];
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        if (!grid[r][c]) list.push({ r: r, c: c });
      }
    }
    return list;
  }

  function hasMoves(grid) {
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var cell = grid[r][c];
        if (!cell) return true;
        if (c + 1 < SIZE && grid[r][c + 1] && grid[r][c + 1].value === cell.value) return true;
        if (r + 1 < SIZE && grid[r + 1][c] && grid[r + 1][c].value === cell.value) return true;
      }
    }
    return false;
  }

  function pullRandom(game) {
    if (game.rngState !== null && typeof game.rngState === 'number') {
      var res = nextRand(game.rngState >>> 0);
      game.rngState = res.state;
      return res.value;
    }
    return Math.random();
  }

  function spawnTile(game) {
    var cells = emptyCells(game.grid);
    if (!cells.length) return null;
    var pickIdx = Math.floor(pullRandom(game) * cells.length);
    var spot = cells[Math.min(pickIdx, cells.length - 1)];
    var value = pullRandom(game) < 0.9 ? 2 : 4;
    var tile = { id: game.nextId++, value: value };
    game.grid[spot.r][spot.c] = tile;
    return { id: tile.id, value: tile.value, r: spot.r, c: spot.c };
  }

  function createGame(opts) {
    var o = opts || {};
    var mode = o.mode === 'daily' ? 'daily' : 'classic';
    var dateKey = mode === 'daily' ? (o.dateKey || formatDateKey()) : null;
    var rngState = mode === 'daily'
      ? hashSeed('tile2048-daily-' + dateKey)
      : (typeof o.seed === 'number' ? (o.seed >>> 0) : null);

    var game = {
      mode: mode,
      dateKey: dateKey,
      grid: emptyGrid(),
      score: 0,
      moves: 0,
      nextId: 1,
      rngState: rngState,
      won2048: false,
      keepGoing: false,
      over: false,
      undoStack: [],
    };
    var s1 = spawnTile(game);
    var s2 = spawnTile(game);
    game.lastSpawn = [s1, s2].filter(Boolean);
    return game;
  }

  function snapshotOf(game) {
    return {
      grid: cloneGrid(game.grid),
      score: game.score,
      moves: game.moves,
      nextId: game.nextId,
      rngState: game.rngState,
      won2048: game.won2048,
      keepGoing: game.keepGoing,
      over: game.over,
    };
  }

  // Traverses rows or columns in the slide direction.
  // Returns detailed move metadata so UI can smoothly slide & merge tiles.
  function move(game, dir) {
    if (!game || game.over) {
      return { moved: false, scoreGain: 0, merges: [], slides: [], spawned: null, wonNow: false, over: !!(game && game.over) };
    }
    if (dir !== 'left' && dir !== 'right' && dir !== 'up' && dir !== 'down') {
      return { moved: false, scoreGain: 0, merges: [], slides: [], spawned: null, wonNow: false, over: false };
    }

    var beforeSnap = snapshotOf(game);
    var next = emptyGrid();
    var moved = false;
    var scoreGain = 0;
    var merges = [];
    var slides = [];
    var wonNow = false;

    for (var line = 0; line < SIZE; line++) {
      // Gather non-null items along this line from destination edge outward.
      var items = [];
      for (var step = 0; step < SIZE; step++) {
        var r = dir === 'left' || dir === 'right' ? line : (dir === 'up' ? step : SIZE - 1 - step);
        var c = dir === 'up' || dir === 'down' ? line : (dir === 'left' ? step : SIZE - 1 - step);
        var cell = game.grid[r][c];
        if (cell) items.push({ id: cell.id, value: cell.value, fromR: r, fromC: c });
      }

      var targetStep = 0;
      var i = 0;
      while (i < items.length) {
        var destR = dir === 'left' || dir === 'right' ? line : (dir === 'up' ? targetStep : SIZE - 1 - targetStep);
        var destC = dir === 'up' || dir === 'down' ? line : (dir === 'left' ? targetStep : SIZE - 1 - targetStep);
        var first = items[i];
        var second = items[i + 1];

        if (second && first.value === second.value) {
          var mergedVal = first.value * 2;
          var mergedTile = { id: game.nextId++, value: mergedVal };
          next[destR][destC] = mergedTile;
          scoreGain += mergedVal;
          moved = true;

          slides.push({ id: first.id, value: first.value, fromR: first.fromR, fromC: first.fromC, toR: destR, toC: destC, consumed: true });
          slides.push({ id: second.id, value: second.value, fromR: second.fromR, fromC: second.fromC, toR: destR, toC: destC, consumed: true });
          merges.push({ id: mergedTile.id, value: mergedVal, r: destR, c: destC, sources: [first.id, second.id] });

          if (mergedVal >= WIN_VALUE && !game.won2048) {
            game.won2048 = true;
            wonNow = true;
          }
          i += 2;
        } else {
          next[destR][destC] = { id: first.id, value: first.value };
          if (first.fromR !== destR || first.fromC !== destC) moved = true;
          slides.push({ id: first.id, value: first.value, fromR: first.fromR, fromC: first.fromC, toR: destR, toC: destC, consumed: false });
          i += 1;
        }
        targetStep += 1;
      }
    }

    if (!moved) {
      return { moved: false, scoreGain: 0, merges: [], slides: [], spawned: null, wonNow: false, over: !hasMoves(game.grid) };
    }

    game.undoStack.push(beforeSnap);
    if (game.undoStack.length > MAX_UNDO) {
      game.undoStack.splice(0, game.undoStack.length - MAX_UNDO);
    }

    game.grid = next;
    game.score += scoreGain;
    game.moves += 1;

    var spawned = spawnTile(game);
    game.over = !hasMoves(game.grid);

    return {
      moved: true,
      scoreGain: scoreGain,
      merges: merges,
      slides: slides,
      spawned: spawned,
      wonNow: wonNow,
      over: game.over,
    };
  }

  function undo(game) {
    if (!game || !Array.isArray(game.undoStack) || !game.undoStack.length) {
      return false;
    }
    var prev = game.undoStack.pop();
    game.grid = cloneGrid(prev.grid);
    game.score = prev.score;
    game.moves = prev.moves;
    game.nextId = prev.nextId;
    game.rngState = prev.rngState;
    game.won2048 = prev.won2048;
    game.keepGoing = prev.keepGoing;
    game.over = prev.over;
    return true;
  }

  function sanitizeGrid(raw) {
    if (!Array.isArray(raw) || raw.length !== SIZE) return null;
    var out = emptyGrid();
    var maxId = 0;
    var count = 0;
    for (var r = 0; r < SIZE; r++) {
      if (!Array.isArray(raw[r]) || raw[r].length !== SIZE) return null;
      for (var c = 0; c < SIZE; c++) {
        var cell = raw[r][c];
        if (cell === null || cell === undefined) continue;
        if (typeof cell !== 'object') return null;
        var v = Number(cell.value);
        if (!Number.isInteger(v) || v < 2 || v > 131072 || (v & (v - 1)) !== 0) return null;
        var id = Number.isInteger(cell.id) && cell.id > 0 ? cell.id : ++maxId;
        if (id > maxId) maxId = id;
        out[r][c] = { id: id, value: v };
        count += 1;
      }
    }
    if (count === 0) return null;
    return { grid: out, maxId: maxId };
  }

  function serializeGame(game) {
    return {
      mode: game.mode,
      dateKey: game.dateKey,
      grid: cloneGrid(game.grid),
      score: game.score,
      moves: game.moves,
      nextId: game.nextId,
      rngState: game.rngState,
      won2048: !!game.won2048,
      keepGoing: !!game.keepGoing,
      over: !!game.over,
      undoStack: (game.undoStack || []).slice(-MAX_UNDO).map(function (s) {
        return {
          grid: cloneGrid(s.grid),
          score: s.score,
          moves: s.moves,
          nextId: s.nextId,
          rngState: s.rngState,
          won2048: !!s.won2048,
          keepGoing: !!s.keepGoing,
          over: !!s.over,
        };
      }),
    };
  }

  function deserializeGame(raw, expectedMode, expectedDateKey) {
    if (!raw || typeof raw !== 'object') return null;
    var mode = expectedMode || (raw.mode === 'daily' ? 'daily' : 'classic');
    if (mode === 'daily' && expectedDateKey && raw.dateKey !== expectedDateKey) return null;
    var parsed = sanitizeGrid(raw.grid);
    if (!parsed) return null;

    var nextId = Number.isInteger(raw.nextId) && raw.nextId > parsed.maxId ? raw.nextId : parsed.maxId + 1;
    var stack = [];
    if (Array.isArray(raw.undoStack)) {
      var tail = raw.undoStack.slice(-MAX_UNDO);
      for (var i = 0; i < tail.length; i++) {
        var s = tail[i];
        var sp = s && sanitizeGrid(s.grid);
        if (!sp) continue;
        stack.push({
          grid: sp.grid,
          score: Math.max(0, Math.floor(Number(s.score) || 0)),
          moves: Math.max(0, Math.floor(Number(s.moves) || 0)),
          nextId: Number.isInteger(s.nextId) && s.nextId > sp.maxId ? s.nextId : sp.maxId + 1,
          rngState: typeof s.rngState === 'number' && Number.isFinite(s.rngState) ? (s.rngState >>> 0) : null,
          won2048: !!s.won2048,
          keepGoing: !!s.keepGoing,
          over: !hasMoves(sp.grid),
        });
      }
    }

    return {
      mode: mode,
      dateKey: mode === 'daily' ? (expectedDateKey || String(raw.dateKey || formatDateKey())) : null,
      grid: parsed.grid,
      score: Math.max(0, Math.floor(Number(raw.score) || 0)),
      moves: Math.max(0, Math.floor(Number(raw.moves) || 0)),
      nextId: nextId,
      rngState: typeof raw.rngState === 'number' && Number.isFinite(raw.rngState)
        ? (raw.rngState >>> 0)
        : (mode === 'daily' ? hashSeed('tile2048-daily-' + (expectedDateKey || formatDateKey())) : null),
      won2048: !!raw.won2048 || maxTileOf(parsed.grid) >= WIN_VALUE,
      keepGoing: !!raw.keepGoing,
      over: !hasMoves(parsed.grid),
      undoStack: stack,
    };
  }

  var api = {
    SIZE: SIZE,
    MAX_UNDO: MAX_UNDO,
    WIN_VALUE: WIN_VALUE,
    hashSeed: hashSeed,
    nextRand: nextRand,
    formatDateKey: formatDateKey,
    prevDateKey: prevDateKey,
    emptyGrid: emptyGrid,
    cloneGrid: cloneGrid,
    maxTileOf: maxTileOf,
    hasMoves: hasMoves,
    createGame: createGame,
    move: move,
    undo: undo,
    serializeGame: serializeGame,
    deserializeGame: deserializeGame,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Tile2048Engine = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
