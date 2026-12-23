(function (root) {
  'use strict';

  var DICT = {
    title: ['2048', '2048'],
    classic: ['经典', 'Classic'],
    daily: ['每日', 'Daily'],
    score: ['当前', 'SCORE'],
    best: ['最高', 'BEST'],
    dailyBest: ['今日最高', 'TODAY'],
    moves: ['步', 'moves'],
    streak: ['连胜', 'streak'],
    undo: ['撤回 (Z)', 'Undo (Z)'],
    restart: ['重开 (R)', 'New game (R)'],
    soundOn: ['关闭音效', 'Mute sound'],
    soundOff: ['开启音效', 'Enable sound'],
    langSwitch: ['EN', '中文'],
    wonTitle: ['2048 达成', '2048 Reached'],
    wonSub: ['干得漂亮，可以继续冲更高分。', 'Nice run. Keep pushing for a higher tile.'],
    keepGoing: ['继续挑战', 'Keep going'],
    newGame: ['新一局', 'New game'],
    overTitle: ['无路可走', 'No moves left'],
    overSub: ['这局止步于 {tile}，共 {moves} 步。', 'Reached {tile} in {moves} moves.'],
    undoStep: ['撤回一步', 'Undo move'],
    playAgain: ['再来一局', 'Play again'],
    confirmRestart: ['重新开始当前这局？', 'Start a fresh board?'],
    confirmYes: ['重开', 'Restart'],
    confirmNo: ['取消', 'Cancel'],
    dailySeed: ['今日同盘 {date}', 'Daily board {date}'],
    dailyWonBadge: ['今日已达成 2048', '2048 cleared today'],
    newRecord: ['新纪录', 'New best'],
    hintWide: ['方向键 / WASD / 拖拽滑动 · Z 撤回 · R 重开', 'Arrows / WASD / Drag · Z undo · R restart'],
    hintNarrow: ['方向键或拖拽滑动 · Z 撤回', 'Arrows or drag · Z undo'],
    statusLine: ['2048 · 当前 {score} · 最高 {best} · 最大 {tile}', '2048 · Score {score} · Best {best} · Max {tile}'],
    statusDailyLine: ['2048 每日 · 当前 {score} · 今日最高 {best}', '2048 Daily · Score {score} · Best {best}'],
    trialTag: ['离线试用 · 自动存盘', 'Offline trial · Auto-saved'],
    modeSwitchToastClassic: ['已切回经典模式', 'Switched to Classic'],
    modeSwitchToastDaily: ['已切到今日同盘挑战', 'Switched to Daily Challenge'],
  };

  function detectLang() {
    try {
      var nav = (typeof navigator !== 'undefined' && (navigator.language || (navigator.languages && navigator.languages[0]))) || '';
      return /^zh\b/i.test(nav) ? 'zh' : 'en';
    } catch (_) {
      return 'zh';
    }
  }

  function createTranslator(lang) {
    var idx = lang === 'en' ? 1 : 0;
    return function t(key, vars) {
      var pair = DICT[key];
      var raw = pair ? pair[idx] : key;
      if (!vars) return raw;
      return raw.replace(/\{(\w+)\}/g, function (_, k) {
        return vars[k] !== undefined ? String(vars[k]) : '';
      });
    };
  }

  var api = {
    DICT: DICT,
    detectLang: detectLang,
    createTranslator: createTranslator,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Tile2048Words = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
