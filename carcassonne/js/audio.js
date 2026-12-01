/**
 * Carcassonne (카르카손) Web Audio Sound Synthesizer
 * Zero external audio assets, pure Web Audio API synthesis
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CarcassonneAudio = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let ctx = null;
  let isMuted = false;

  function getAudioContext() {
    if (!ctx && (typeof window !== 'undefined')) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, type, duration, gainVal = 0.1, decay = true) {
    if (isMuted) return;
    const ac = getAudioContext();
    if (!ac) return;

    try {
      const osc = ac.createOscillator();
      const gain = ac.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, ac.currentTime);
      gain.gain.setValueAtTime(gainVal, ac.currentTime);
      if (decay) {
        gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
      } else {
        gain.gain.linearRampToValueAtTime(0.0001, ac.currentTime + duration);
      }

      osc.connect(gain);
      gain.connect(ac.destination);

      osc.start();
      osc.stop(ac.currentTime + duration);
    } catch (e) {}
  }

  const CarcassonneAudio = {
    toggleMute() {
      isMuted = !isMuted;
      return isMuted;
    },
    isMuted() {
      return isMuted;
    },

    // Tile place wooden thud
    playTilePlace() {
      playTone(180, 'sine', 0.08, 0.15);
      setTimeout(() => playTone(120, 'triangle', 0.06, 0.12), 25);
    },

    // Rotate tile click
    playTileRotate() {
      playTone(600, 'sine', 0.04, 0.06);
    },

    // Meeple place wooden clink
    playMeeplePlace() {
      playTone(520, 'triangle', 0.08, 0.12);
      setTimeout(() => playTone(780, 'sine', 0.07, 0.1), 30);
    },

    // Road completion
    playRoadComplete() {
      playTone(440, 'sine', 0.12, 0.1);
      setTimeout(() => playTone(554.37, 'sine', 0.15, 0.12), 80);
      setTimeout(() => playTone(659.25, 'sine', 0.2, 0.14), 160);
    },

    // City completion fanfare
    playCityComplete() {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        setTimeout(() => playTone(freq, 'triangle', 0.25, 0.15), i * 80);
      });
    },

    // Monastery completion chime
    playMonasteryComplete() {
      playTone(587.33, 'sine', 0.4, 0.15);
      setTimeout(() => playTone(880, 'sine', 0.5, 0.12), 120);
    },

    // Game victory fanfare
    playVictory() {
      [440, 554.37, 659.25, 880, 1108.7].forEach((freq, i) => {
        setTimeout(() => playTone(freq, 'sine', 0.35, 0.2), i * 110);
      });
    }
  };

  return CarcassonneAudio;
}));
