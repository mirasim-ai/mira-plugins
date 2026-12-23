(function () {
  'use strict';

  var E = window.Tile2048Engine;
  var W = window.Tile2048Words;
  var A = window.Tile2048Audio;
  var S = window.Tile2048Storage;

  var SLIDE_MS = 118;
  var SWIPE_MIN_PX = 24;

  var $ = function (id) { return document.getElementById(id); };
  var elApp = $('app');
  var elBoard = $('board');
  var elTileLayer = $('tile-layer');
  var elFx = $('fx-canvas');
  var elOverlay = $('overlay');
  var elOverlayBadge = $('overlay-badge');
  var elOverlayTitle = $('overlay-title');
  var elOverlaySub = $('overlay-sub');
  var elOverlayPrimary = $('overlay-primary');
  var elOverlaySecondary = $('overlay-secondary');
  var elConfirmBar = $('confirm-bar');
  var elConfirmYes = $('confirm-yes');
  var elConfirmNo = $('confirm-no');
  var elValScore = $('val-score');
  var elValBest = $('val-best');
  var elLabelBest = $('label-best');
  var elMetricBest = $('metric-best');
  var elScoreFloats = $('score-floats');
  var elMetaPrimary = $('meta-primary');
  var elMetaSecondary = $('meta-secondary');
  var elModeClassic = $('mode-classic');
  var elModeDaily = $('mode-daily');
  var elDailyDot = $('daily-dot');
  var elBtnUndo = $('btn-undo');
  var elUndoCount = $('undo-count');
  var elBtnRestart = $('btn-restart');
  var elBtnSound = $('btn-sound');
  var elIconSoundOn = $('icon-sound-on');
  var elIconSoundOff = $('icon-sound-off');
  var elBtnLang = $('btn-lang');
  var elFootHint = $('foot-hint');
  var elFootTrial = $('foot-trial');

  var audio = A.createAudio();
  var statusPub = S.createStatusPublisher();

  var lang = W.detectLang();
  var t = W.createTranslator(lang);
  var mode = 'classic';
  var todayKey = E.formatDateKey();

  var classicGame = E.createGame({ mode: 'classic' });
  var dailyGame = E.createGame({ mode: 'daily', dateKey: todayKey });

  var classicBest = 0;
  var dailyBest = 0;
  var dailyBestDate = todayKey;
  var dailyStreak = 0;
  var dailyLastWinDate = '';

  var visible = true;
  var confirmOpen = false;
  var pendingAnimTimer = null;
  var bumpTimer = null;
  var recordFlashTimer = null;
  var overlayKind = null; // 'win' | 'over' | null

  // Board geometry cache (updated via ResizeObserver).
  var geom = { size: 400, pad: 10, gap: 10, cell: 87.5 };

  // Subtle celebratory particle engine (runs only while particles exist & tab visible).
  var particles = [];
  var fxRaf = 0;
  var fxCtx = elFx.getContext ? elFx.getContext('2d') : null;

  function activeGame() {
    return mode === 'daily' ? dailyGame : classicGame;
  }

  function activeBest() {
    return mode === 'daily' ? dailyBest : classicBest;
  }

  function syncThemeFromHost(theme) {
    var dark = false;
    if (theme && typeof theme.dark === 'boolean') {
      dark = theme.dark;
    } else if (window.space && window.space.ui && window.space.ui.theme && typeof window.space.ui.theme.dark === 'boolean') {
      dark = window.space.ui.theme.dark;
    } else if (document.documentElement.getAttribute('data-theme') === 'dark') {
      dark = true;
    } else if (document.documentElement.getAttribute('data-theme') === 'light') {
      dark = false;
    } else if (String(getComputedStyle(document.documentElement).colorScheme).indexOf('dark') >= 0) {
      dark = true;
    } else if (window.matchMedia) {
      dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  }

  function updateBoardGeometry() {
    var rect = elBoard.getBoundingClientRect();
    var size = Math.max(240, Math.round(rect.width));
    var gap = Math.max(7, Math.min(12, Math.round(size * 0.025)));
    var pad = gap;
    var cell = (size - pad * 2 - gap * 3) / 4;
    geom = { size: size, pad: pad, gap: gap, cell: cell };

    var rootStyle = document.documentElement.style;
    rootStyle.setProperty('--board-pad', pad + 'px');
    rootStyle.setProperty('--board-gap', gap + 'px');
    rootStyle.setProperty('--tile-size', cell.toFixed(2) + 'px');
    rootStyle.setProperty('--tile-radius', Math.max(8, Math.round(cell * 0.125)) + 'px');

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    elFx.width = Math.round(size * dpr);
    elFx.height = Math.round(size * dpr);
    if (fxCtx) fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    updateHintText();
    renderBoardStatic();
  }

  function posFor(r, c) {
    return {
      x: geom.pad + c * (geom.cell + geom.gap),
      y: geom.pad + r * (geom.cell + geom.gap),
    };
  }

  function tileValAttr(v) {
    return v <= 2048 ? String(v) : 'super';
  }

  function makeTileEl(id, value, r, c, extraClass) {
    var el = document.createElement('div');
    el.className = 'tile' + (extraClass ? ' ' + extraClass : '');
    el.dataset.id = String(id);
    el.dataset.val = tileValAttr(value);
    el.dataset.digits = String(String(value).length);
    var p = posFor(r, c);
    el.style.transform = 'translate3d(' + p.x.toFixed(2) + 'px, ' + p.y.toFixed(2) + 'px, 0)';

    var inner = document.createElement('div');
    inner.className = 'tile-inner';
    inner.textContent = String(value);
    el.appendChild(inner);
    return el;
  }

  function cancelPendingAnim() {
    if (pendingAnimTimer) {
      clearTimeout(pendingAnimTimer);
      pendingAnimTimer = null;
    }
  }

  function renderBoardStatic(spawnList) {
    cancelPendingAnim();
    var g = activeGame();
    var spawnSet = {};
    if (Array.isArray(spawnList)) {
      for (var i = 0; i < spawnList.length; i++) {
        if (spawnList[i]) spawnSet[spawnList[i].id] = true;
      }
    }
    elTileLayer.textContent = '';
    var frag = document.createDocumentFragment();
    for (var r = 0; r < E.SIZE; r++) {
      for (var c = 0; c < E.SIZE; c++) {
        var cell = g.grid[r][c];
        if (!cell) continue;
        frag.appendChild(makeTileEl(cell.id, cell.value, r, c, spawnSet[cell.id] ? 'tile-new' : ''));
      }
    }
    elTileLayer.appendChild(frag);
  }

  function animateMove(res) {
    cancelPendingAnim();
    elTileLayer.textContent = '';
    var frag = document.createDocumentFragment();
    var movingNodes = [];

    for (var i = 0; i < res.slides.length; i++) {
      var sl = res.slides[i];
      var node = makeTileEl(sl.id, sl.value, sl.fromR, sl.fromC, '');
      node.style.transition = 'none';
      frag.appendChild(node);
      movingNodes.push({ node: node, toR: sl.toR, toC: sl.toC });
    }
    elTileLayer.appendChild(frag);

    // Force layout flush so the transition runs cleanly from origin to destination.
    void elTileLayer.offsetWidth;

    for (var j = 0; j < movingNodes.length; j++) {
      var item = movingNodes[j];
      item.node.style.transition = '';
      var dest = posFor(item.toR, item.toC);
      item.node.style.transform = 'translate3d(' + dest.x.toFixed(2) + 'px, ' + dest.y.toFixed(2) + 'px, 0)';
    }

    pendingAnimTimer = setTimeout(function () {
      pendingAnimTimer = null;
      var g = activeGame();
      var mergedSet = {};
      for (var m = 0; m < res.merges.length; m++) {
        mergedSet[res.merges[m].id] = res.merges[m];
      }
      var spawnedId = res.spawned ? res.spawned.id : -1;

      elTileLayer.textContent = '';
      var nextFrag = document.createDocumentFragment();
      for (var r = 0; r < E.SIZE; r++) {
        for (var c = 0; c < E.SIZE; c++) {
          var cell = g.grid[r][c];
          if (!cell) continue;
          var cls = mergedSet[cell.id] ? 'tile-merged' : (cell.id === spawnedId ? 'tile-new' : '');
          nextFrag.appendChild(makeTileEl(cell.id, cell.value, r, c, cls));
        }
      }
      elTileLayer.appendChild(nextFrag);

      // Subtle particle sparks for high merges (>= 128) or 2048 victory.
      if (visible) {
        for (var k = 0; k < res.merges.length; k++) {
          var mg = res.merges[k];
          if (mg.value >= 128) {
            emitSparks(mg.r, mg.c, mg.value >= 2048 ? 26 : mg.value >= 512 ? 14 : 8, mg.value >= 1024);
          }
        }
      }
    }, SLIDE_MS);
  }

  function emitSparks(r, c, count, royal) {
    if (!fxCtx) return;
    var p = posFor(r, c);
    var cx = p.x + geom.cell * 0.5;
    var cy = p.y + geom.cell * 0.5;
    var palette = royal
      ? ['#2a58c0', '#6a96f5', '#f2c14e', '#ffffff']
      : ['#e8be56', '#e78655', '#f2b77d', '#ffffff'];

    for (var i = 0; i < count; i++) {
      var angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      var speed = 1.6 + Math.random() * (royal ? 4.2 : 2.6);
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (royal ? 0.9 : 0.3),
        size: 2 + Math.random() * (royal ? 3.2 : 2.2),
        life: 1,
        decay: 0.024 + Math.random() * 0.02,
        color: palette[i % palette.length],
      });
    }
    if (!fxRaf) fxRaf = requestAnimationFrame(stepParticles);
  }

  function stepParticles() {
    fxRaf = 0;
    if (!fxCtx) return;
    fxCtx.clearRect(0, 0, geom.size, geom.size);
    if (!visible) {
      particles.length = 0;
      return;
    }
    var alive = [];
    for (var i = 0; i < particles.length; i++) {
      var pt = particles[i];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vy += 0.07;
      pt.vx *= 0.97;
      pt.life -= pt.decay;
      if (pt.life <= 0) continue;
      alive.push(pt);
      fxCtx.globalAlpha = Math.max(0, pt.life);
      fxCtx.fillStyle = pt.color;
      fxCtx.beginPath();
      fxCtx.arc(pt.x, pt.y, pt.size * pt.life, 0, Math.PI * 2);
      fxCtx.fill();
    }
    fxCtx.globalAlpha = 1;
    particles = alive;
    if (particles.length && visible) {
      fxRaf = requestAnimationFrame(stepParticles);
    }
  }

  function floatScore(gain) {
    if (!gain || gain <= 0) return;
    var el = document.createElement('span');
    el.className = 'score-delta';
    el.textContent = '+' + gain;
    elScoreFloats.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 660);
  }

  function flashRecord() {
    elMetricBest.classList.remove('record-flash');
    void elMetricBest.offsetWidth;
    elMetricBest.classList.add('record-flash');
    if (recordFlashTimer) clearTimeout(recordFlashTimer);
    recordFlashTimer = setTimeout(function () {
      elMetricBest.classList.remove('record-flash');
    }, 900);
  }

  function bumpBoard(dir) {
    var cls = 'bump-' + dir;
    elBoard.classList.remove('bump-left', 'bump-right', 'bump-up', 'bump-down');
    void elBoard.offsetWidth;
    elBoard.classList.add(cls);
    if (bumpTimer) clearTimeout(bumpTimer);
    bumpTimer = setTimeout(function () {
      elBoard.classList.remove(cls);
    }, 115);
  }

  function setConfirmOpen(open) {
    confirmOpen = !!open;
    elConfirmBar.hidden = !confirmOpen;
  }

  function renderOverlay() {
    var g = activeGame();
    if (g.won2048 && !g.keepGoing) {
      overlayKind = 'win';
      elOverlay.hidden = false;
      elOverlayBadge.hidden = false;
      elOverlayBadge.textContent = String(E.maxTileOf(g.grid));
      elOverlayTitle.textContent = t('wonTitle');
      elOverlaySub.textContent = t('wonSub');
      elOverlayPrimary.textContent = t('keepGoing');
      elOverlaySecondary.textContent = t('newGame');
      elOverlaySecondary.hidden = false;
      return;
    }
    if (g.over) {
      overlayKind = 'over';
      elOverlay.hidden = false;
      elOverlayBadge.hidden = true;
      elOverlayTitle.textContent = t('overTitle');
      elOverlaySub.textContent = t('overSub', { tile: E.maxTileOf(g.grid), moves: g.moves });
      elOverlayPrimary.textContent = t('playAgain');
      if (g.undoStack.length > 0) {
        elOverlaySecondary.textContent = t('undoStep');
        elOverlaySecondary.hidden = false;
      } else {
        elOverlaySecondary.hidden = true;
      }
      return;
    }
    overlayKind = null;
    elOverlay.hidden = true;
  }

  function formatShortDate(dateKey) {
    var parts = String(dateKey || '').split('-');
    return parts.length === 3 ? parts[1] + '·' + parts[2] : dateKey;
  }

  function updateHintText() {
    var narrow = window.innerWidth < 400;
    elFootHint.textContent = narrow ? t('hintNarrow') : t('hintWide');
    if (!S.hasMiraSpace()) {
      elFootTrial.hidden = false;
      elFootTrial.textContent = t('trialTag');
    } else {
      elFootTrial.hidden = true;
    }
  }

  function updateHud() {
    var g = activeGame();
    var best = activeBest();

    elValScore.textContent = g.score.toLocaleString();
    elValBest.textContent = best.toLocaleString();
    elLabelBest.textContent = mode === 'daily' ? t('dailyBest') : t('best');

    elModeClassic.setAttribute('aria-selected', mode === 'classic' ? 'true' : 'false');
    elModeDaily.setAttribute('aria-selected', mode === 'daily' ? 'true' : 'false');
    elDailyDot.hidden = !dailyGame.won2048;

    var undoAvail = g.undoStack.length;
    elBtnUndo.disabled = undoAvail === 0;
    if (undoAvail > 0) {
      elUndoCount.hidden = false;
      elUndoCount.textContent = String(undoAvail);
    } else {
      elUndoCount.hidden = true;
    }

    var muted = audio.isMuted();
    elBtnSound.setAttribute('aria-pressed', muted ? 'false' : 'true');
    var soundLabel = muted ? t('soundOff') : t('soundOn');
    elBtnSound.title = soundLabel;
    elBtnSound.setAttribute('aria-label', soundLabel);
    elIconSoundOn.hidden = muted;
    elIconSoundOff.hidden = !muted;

    if (mode === 'daily') {
      elMetaPrimary.textContent = dailyGame.won2048
        ? t('dailyWonBadge')
        : t('dailySeed', { date: formatShortDate(todayKey) });
      elMetaSecondary.textContent = (dailyStreak > 0 ? t('streak') + ' ' + dailyStreak + ' · ' : '') + g.moves + ' ' + t('moves');
    } else {
      var topTile = E.maxTileOf(g.grid);
      elMetaPrimary.textContent = topTile >= 16 ? 'MAX ' + topTile : '';
      elMetaSecondary.textContent = g.moves + ' ' + t('moves');
    }

    renderOverlay();
    publishRightBarStatus();
  }

  function publishRightBarStatus() {
    var g = activeGame();
    var best = activeBest();
    var topTile = E.maxTileOf(g.grid);
    if (g.score === 0 && best === 0) return;

    var displayNum = g.score > 0 ? g.score : best;
    var shortText = S.formatCompactScore(displayNum);
    var lineText = mode === 'daily'
      ? t('statusDailyLine', { score: g.score.toLocaleString(), best: best.toLocaleString() })
      : t('statusLine', { score: g.score.toLocaleString(), best: best.toLocaleString(), tile: topTile });
    statusPub.update(shortText, lineText);
  }

  function applyTranslations() {
    t = W.createTranslator(lang);
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    var nodes = document.querySelectorAll('[data-text]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].textContent = t(nodes[i].getAttribute('data-text'));
    }
    var titled = document.querySelectorAll('[data-title]');
    for (var j = 0; j < titled.length; j++) {
      var label = t(titled[j].getAttribute('data-title'));
      titled[j].title = label;
      titled[j].setAttribute('aria-label', label);
    }
    updateHintText();
    updateHud();
  }

  function persist() {
    var payload = {
      v: 1,
      mode: mode,
      lang: lang,
      muted: audio.isMuted(),
      classicBest: classicBest,
      dailyBest: dailyBest,
      dailyBestDate: dailyBestDate,
      dailyStreak: dailyStreak,
      dailyLastWinDate: dailyLastWinDate,
      classic: E.serializeGame(classicGame),
      daily: E.serializeGame(dailyGame),
    };
    S.saveState(payload);
  }

  function checkDailyRollover() {
    var nowKey = E.formatDateKey();
    if (nowKey === todayKey) return;
    todayKey = nowKey;
    dailyGame = E.createGame({ mode: 'daily', dateKey: todayKey });
    dailyBest = 0;
    dailyBestDate = todayKey;
    if (mode === 'daily') {
      renderBoardStatic(dailyGame.lastSpawn);
      updateHud();
    }
  }

  function performMove(dir) {
    checkDailyRollover();
    if (confirmOpen) setConfirmOpen(false);
    var g = activeGame();
    if (overlayKind === 'win' || overlayKind === 'over') return;

    var res = E.move(g, dir);
    if (!res.moved) {
      bumpBoard(dir);
      audio.bump();
      if (res.over) {
        g.over = true;
        updateHud();
        persist();
      }
      return;
    }

    var brokeRecord = false;
    if (mode === 'daily') {
      if (g.score > dailyBest) {
        brokeRecord = dailyBest > 0;
        dailyBest = g.score;
        dailyBestDate = todayKey;
      }
      if (res.wonNow && dailyLastWinDate !== todayKey) {
        var yesterday = E.prevDateKey(todayKey);
        dailyStreak = dailyLastWinDate === yesterday ? dailyStreak + 1 : 1;
        dailyLastWinDate = todayKey;
      }
    } else if (g.score > classicBest) {
      brokeRecord = classicBest > 0;
      classicBest = g.score;
    }

    animateMove(res);
    floatScore(res.scoreGain);
    if (brokeRecord) flashRecord();

    if (res.wonNow) {
      audio.win();
    } else if (res.over) {
      audio.over();
    } else if (res.merges.length) {
      audio.merge(res.merges);
    } else {
      audio.slide();
    }

    updateHud();
    persist();
  }

  function performUndo() {
    if (confirmOpen) setConfirmOpen(false);
    var g = activeGame();
    if (!E.undo(g)) return;
    audio.undo();
    renderBoardStatic();
    updateHud();
    persist();
  }

  function restartActive(force) {
    var g = activeGame();
    if (!force && g.score >= 128 && !g.over) {
      setConfirmOpen(!confirmOpen);
      return;
    }
    setConfirmOpen(false);
    if (mode === 'daily') {
      todayKey = E.formatDateKey();
      dailyGame = E.createGame({ mode: 'daily', dateKey: todayKey });
      renderBoardStatic(dailyGame.lastSpawn);
    } else {
      classicGame = E.createGame({ mode: 'classic' });
      renderBoardStatic(classicGame.lastSpawn);
    }
    updateHud();
    persist();
  }

  function switchMode(nextMode) {
    if (nextMode !== 'classic' && nextMode !== 'daily') return;
    if (nextMode === mode) return;
    setConfirmOpen(false);
    checkDailyRollover();
    mode = nextMode;
    renderBoardStatic();
    updateHud();
    persist();
  }

  // ── Event wiring ──
  elModeClassic.addEventListener('click', function () { switchMode('classic'); elApp.focus(); });
  elModeDaily.addEventListener('click', function () { switchMode('daily'); elApp.focus(); });
  elBtnUndo.addEventListener('click', function () { performUndo(); elApp.focus(); });
  elBtnRestart.addEventListener('click', function () { restartActive(false); elApp.focus(); });
  elConfirmYes.addEventListener('click', function () { restartActive(true); elApp.focus(); });
  elConfirmNo.addEventListener('click', function () { setConfirmOpen(false); elApp.focus(); });

  elBtnSound.addEventListener('click', function () {
    audio.setMuted(!audio.isMuted());
    if (!audio.isMuted()) audio.slide();
    updateHud();
    persist();
    elApp.focus();
  });

  elBtnLang.addEventListener('click', function () {
    lang = lang === 'zh' ? 'en' : 'zh';
    applyTranslations();
    persist();
    elApp.focus();
  });

  elOverlayPrimary.addEventListener('click', function () {
    var g = activeGame();
    if (overlayKind === 'win') {
      g.keepGoing = true;
      updateHud();
      persist();
    } else if (overlayKind === 'over') {
      restartActive(true);
    }
    elApp.focus();
  });

  elOverlaySecondary.addEventListener('click', function () {
    if (overlayKind === 'win') {
      restartActive(true);
    } else if (overlayKind === 'over') {
      performUndo();
    }
    elApp.focus();
  });

  // Keyboard controls: Arrows, WASD, HJKL, Z/Cmd+Z undo, R restart.
  window.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && String(e.key || '').toLowerCase() === 'z') {
        e.preventDefault();
        performUndo();
      }
      return;
    }

    var key = e.key;
    if (confirmOpen) {
      if (key === 'Escape') { e.preventDefault(); setConfirmOpen(false); return; }
      if (key === 'Enter' || key === 'r' || key === 'R') { e.preventDefault(); restartActive(true); return; }
    }

    if (key === 'ArrowLeft' || key === 'a' || key === 'A' || key === 'h' || key === 'H') {
      e.preventDefault();
      performMove('left');
    } else if (key === 'ArrowRight' || key === 'd' || key === 'D' || key === 'l' || key === 'L') {
      e.preventDefault();
      performMove('right');
    } else if (key === 'ArrowUp' || key === 'w' || key === 'W' || key === 'k' || key === 'K') {
      e.preventDefault();
      performMove('up');
    } else if (key === 'ArrowDown' || key === 's' || key === 'S' || key === 'j' || key === 'J') {
      e.preventDefault();
      performMove('down');
    } else if (key === 'z' || key === 'Z' || key === 'Backspace') {
      e.preventDefault();
      performUndo();
    } else if (key === 'r' || key === 'R') {
      e.preventDefault();
      restartActive(false);
    }
  });

  // Pointer & touch swipe on board.
  var dragStart = null;
  elBoard.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (overlayKind) return;
    dragStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
    try { elBoard.setPointerCapture(e.pointerId); } catch (_) {}
    elApp.focus();
  });

  elBoard.addEventListener('pointerup', function (e) {
    if (!dragStart || dragStart.id !== e.pointerId) return;
    var dx = e.clientX - dragStart.x;
    var dy = e.clientY - dragStart.y;
    dragStart = null;
    if (Math.abs(dx) < SWIPE_MIN_PX && Math.abs(dy) < SWIPE_MIN_PX) return;
    if (Math.abs(dx) >= Math.abs(dy)) performMove(dx > 0 ? 'right' : 'left');
    else performMove(dy > 0 ? 'down' : 'up');
  });

  elBoard.addEventListener('pointercancel', function () {
    dragStart = null;
  });

  // ── Mira theme & visibility lifecycle ──
  syncThemeFromHost();
  if (window.space && window.space.ui) {
    if (typeof window.space.ui.onTheme === 'function') {
      window.space.ui.onTheme(function (nextTheme) {
        syncThemeFromHost(nextTheme);
      });
    }
    if (typeof window.space.ui.onVisible === 'function') {
      window.space.ui.onVisible(function (isOn) {
        visible = !!isOn;
        if (!visible && fxRaf) {
          cancelAnimationFrame(fxRaf);
          fxRaf = 0;
        }
        if (visible) checkDailyRollover();
      });
    }
  } else if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', function () { syncThemeFromHost(); });
  }

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(updateBoardGeometry).observe(elBoard);
  } else {
    window.addEventListener('resize', updateBoardGeometry);
  }

  // ── Bootstrap ──
  applyTranslations();
  updateBoardGeometry();

  S.loadState().then(function (saved) {
    if (saved && typeof saved === 'object') {
      if (saved.lang === 'zh' || saved.lang === 'en') lang = saved.lang;
      if (typeof saved.muted === 'boolean') audio.setMuted(saved.muted);
      if (typeof saved.classicBest === 'number' && saved.classicBest >= 0) classicBest = Math.floor(saved.classicBest);
      if (saved.dailyBestDate === todayKey && typeof saved.dailyBest === 'number' && saved.dailyBest >= 0) {
        dailyBest = Math.floor(saved.dailyBest);
        dailyBestDate = todayKey;
      }
      if (typeof saved.dailyStreak === 'number' && saved.dailyStreak >= 0) dailyStreak = Math.floor(saved.dailyStreak);
      if (typeof saved.dailyLastWinDate === 'string') dailyLastWinDate = saved.dailyLastWinDate;

      var restoredClassic = E.deserializeGame(saved.classic, 'classic');
      if (restoredClassic) classicGame = restoredClassic;

      var restoredDaily = E.deserializeGame(saved.daily, 'daily', todayKey);
      if (restoredDaily) dailyGame = restoredDaily;

      if (saved.mode === 'daily' || saved.mode === 'classic') mode = saved.mode;
    }
    applyTranslations();
    renderBoardStatic(activeGame().lastSpawn);
    updateHud();
  });
})();
