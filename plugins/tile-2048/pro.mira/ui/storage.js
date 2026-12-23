(function (root) {
  'use strict';

  var STORAGE_KEY = 'tile2048.state.v1';
  var LOCAL_KEY = 'mira.tile2048.state.v1';
  var STATUS_MIN_GAP_MS = 2500;

  function hasMiraSpace() {
    return typeof window !== 'undefined' && !!window.space && !!window.space.storage;
  }

  function loadState() {
    if (hasMiraSpace()) {
      return window.space.storage.get(STORAGE_KEY, { scope: 'user' }).then(
        function (val) { return val && typeof val === 'object' ? val : null; },
        function () { return null; }
      );
    }
    return new Promise(function (resolve) {
      try {
        var raw = window.localStorage.getItem(LOCAL_KEY);
        resolve(raw ? JSON.parse(raw) : null);
      } catch (_) {
        resolve(null);
      }
    });
  }

  function saveState(payload) {
    if (hasMiraSpace()) {
      return window.space.storage.set(STORAGE_KEY, payload, { scope: 'user' }).catch(function () {});
    }
    return new Promise(function (resolve) {
      try {
        window.localStorage.setItem(LOCAL_KEY, JSON.stringify(payload));
      } catch (_) {}
      resolve();
    });
  }

  function formatCompactScore(n) {
    var num = Math.max(0, Math.floor(Number(n) || 0));
    if (num >= 100000) return Math.floor(num / 1000) + 'k';
    if (num >= 10000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(num);
  }

  // Rate-limit-safe right-bar status publisher (Mira host enforces 2s minimum interval).
  function createStatusPublisher() {
    var lastSentAt = 0;
    var lastKey = '';
    var pending = null;
    var timer = null;

    function send(shortText, lineText) {
      if (!hasMiraSpace() || !window.space.ui || typeof window.space.ui.status !== 'function') return;
      var key = shortText + '\u0000' + lineText;
      if (key === lastKey) return;
      var now = Date.now();
      var wait = STATUS_MIN_GAP_MS - (now - lastSentAt);
      if (wait > 0) {
        pending = { shortText: shortText, lineText: lineText };
        if (!timer) {
          timer = setTimeout(function () {
            timer = null;
            if (!pending) return;
            var next = pending;
            pending = null;
            send(next.shortText, next.lineText);
          }, wait + 60);
        }
        return;
      }
      lastSentAt = now;
      lastKey = key;
      try {
        var p = window.space.ui.status(shortText, lineText);
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (_) {}
    }

    return {
      update: send,
      dispose: function () {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        pending = null;
      },
    };
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    hasMiraSpace: hasMiraSpace,
    loadState: loadState,
    saveState: saveState,
    formatCompactScore: formatCompactScore,
    createStatusPublisher: createStatusPublisher,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Tile2048Storage = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
