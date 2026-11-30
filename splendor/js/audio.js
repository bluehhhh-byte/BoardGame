/**
 * Splendor Web Audio Synthesizer
 * BoardGame Suite #04
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SplendorAudio = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let ctx = null;
  let isMuted = false;

  function getAudioContext() {
    if (!ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, duration, type = 'sine', gainVal = 0.15) {
    if (isMuted) return;
    const ac = getAudioContext();
    if (!ac) return;

    try {
      const osc = ac.createOscillator();
      const gain = ac.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, ac.currentTime);

      gain.gain.setValueAtTime(gainVal, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);

      osc.connect(gain);
      gain.connect(ac.destination);

      osc.start();
      osc.stop(ac.currentTime + duration);
    } catch (e) {}
  }

  return {
    toggleMute() {
      isMuted = !isMuted;
      return !isMuted;
    },
    isMuted() {
      return isMuted;
    },
    tokenClink() {
      playTone(1200, 0.08, 'triangle', 0.2);
      setTimeout(() => playTone(1800, 0.06, 'sine', 0.15), 30);
    },
    cardBuy() {
      playTone(523.25, 0.12, 'sine', 0.18); // C5
      setTimeout(() => playTone(659.25, 0.12, 'sine', 0.18), 70); // E5
      setTimeout(() => playTone(783.99, 0.2, 'sine', 0.22), 140); // G5
    },
    nobleVisit() {
      [587.33, 739.99, 880.00, 1174.66].forEach((f, i) => {
        setTimeout(() => playTone(f, 0.25, 'triangle', 0.22), i * 90);
      });
    },
    reserveCard() {
      playTone(440, 0.1, 'sine', 0.15);
      setTimeout(() => playTone(554.37, 0.15, 'triangle', 0.18), 60);
    },
    victory() {
      [523.25, 659.25, 783.99, 1046.50, 1318.51].forEach((f, i) => {
        setTimeout(() => playTone(f, 0.35, 'triangle', 0.25), i * 110);
      });
    }
  };
});
