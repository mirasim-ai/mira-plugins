(function (root) {
  'use strict';

  // Pentatonic C-major scale (Hz) ascending cleanly as tile values double.
  var SCALE = [
    261.63, // 4   C4
    293.66, // 8   D4
    329.63, // 16  E4
    392.00, // 32  G4
    440.00, // 64  A4
    523.25, // 128 C5
    587.33, // 256 D5
    659.25, // 512 E5
    783.99, // 1024 G5
    880.00, // 2048 A5
    1046.50 // 4096+ C6
  ];

  function createAudio() {
    var ctx = null;
    var muted = false;

    function ensureCtx() {
      if (muted) return null;
      var AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AudioCtx) return null;
      if (!ctx) {
        try {
          ctx = new AudioCtx();
        } catch (_) {
          return null;
        }
      }
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (_) {}
      }
      return ctx;
    }

    function playTone(ac, freq, startOffset, duration, peakGain, type) {
      var now = ac.currentTime + startOffset;
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    function slide() {
      var ac = ensureCtx();
      if (!ac) return;
      // Soft wooden tactile click
      playTone(ac, 185, 0, 0.045, 0.032, 'sine');
    }

    function bump() {
      var ac = ensureCtx();
      if (!ac) return;
      playTone(ac, 118, 0, 0.055, 0.04, 'sine');
    }

    function merge(merges) {
      var ac = ensureCtx();
      if (!ac || !merges || !merges.length) return;
      var sorted = merges.slice().sort(function (a, b) { return a.value - b.value; });
      var limit = Math.min(sorted.length, 4);
      for (var i = 0; i < limit; i++) {
        var val = sorted[i].value;
        var tier = Math.max(0, Math.min(SCALE.length - 1, Math.round(Math.log2(val)) - 2));
        var freq = SCALE[tier];
        var delay = i * 0.028;
        playTone(ac, freq, delay, 0.14, 0.065, 'triangle');
        // Gentle harmonic shimmer for >= 128
        if (val >= 128) {
          playTone(ac, freq * 2, delay + 0.005, 0.12, 0.024, 'sine');
        }
      }
    }

    function win() {
      var ac = ensureCtx();
      if (!ac) return;
      // Warm major-9th arpeggio
      var chord = [523.25, 659.25, 783.99, 987.77, 1174.66];
      for (var i = 0; i < chord.length; i++) {
        playTone(ac, chord[i], i * 0.065, 0.34, 0.06, 'triangle');
      }
    }

    function over() {
      var ac = ensureCtx();
      if (!ac) return;
      var notes = [329.63, 293.66, 220.0];
      for (var i = 0; i < notes.length; i++) {
        playTone(ac, notes[i], i * 0.085, 0.22, 0.045, 'sine');
      }
    }

    function undo() {
      var ac = ensureCtx();
      if (!ac) return;
      playTone(ac, 330, 0, 0.07, 0.04, 'sine');
      playTone(ac, 262, 0.045, 0.08, 0.035, 'sine');
    }

    return {
      isMuted: function () { return muted; },
      setMuted: function (v) { muted = !!v; },
      slide: slide,
      bump: bump,
      merge: merge,
      win: win,
      over: over,
      undo: undo,
    };
  }

  var api = { createAudio: createAudio };

  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Tile2048Audio = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
