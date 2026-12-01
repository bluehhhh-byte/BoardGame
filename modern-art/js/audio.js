/**
 * Modern Art Web Audio Synthesizer
 * BoardGame Suite #05
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ModernArtAudio = factory();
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
    gavelBang() {
      playTone(180, 0.18, 'triangle', 0.35);
      setTimeout(() => playTone(120, 0.25, 'sine', 0.3), 40);
    },
    bidPing() {
      playTone(880, 0.08, 'sine', 0.15);
      setTimeout(() => playTone(1320, 0.06, 'triangle', 0.12), 30);
    },
    cashChime() {
      [659.25, 783.99, 1046.50].forEach((f, i) => {
        setTimeout(() => playTone(f, 0.12, 'sine', 0.18), i * 60);
      });
    },
    roundFanfare() {
      [523.25, 659.25, 783.99, 1046.50].forEach((f, i) => {
        setTimeout(() => playTone(f, 0.2, 'triangle', 0.2), i * 80);
      });
    },
    victory() {
      [523.25, 659.25, 783.99, 1046.50, 1318.51].forEach((f, i) => {
        setTimeout(() => playTone(f, 0.35, 'triangle', 0.25), i * 110);
      });
    }
  };
});
