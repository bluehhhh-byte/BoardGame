/**
 * Tichu (티츄) Web Audio Sound Synthesizer
 * Zero external audio assets, pure Web Audio API synthesis
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TichuAudio = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let ctx = null;
  let isMuted = false;

  function getAudioContext() {
    if (!ctx && (typeof window !== 'undefined')) {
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

  const TichuAudio = {
    toggleMute() {
      isMuted = !isMuted;
      return isMuted;
    },
    isMuted() {
      return isMuted;
    },

    // Card play swoosh/click
    playCardSnap() {
      playTone(520, 'sine', 0.08, 0.12);
      setTimeout(() => playTone(340, 'triangle', 0.06, 0.09), 30);
    },

    // Trick collect
    playTrickCollect() {
      playTone(440, 'sine', 0.12, 0.1);
      setTimeout(() => playTone(660, 'sine', 0.15, 0.12), 60);
    },

    // Pass
    playPass() {
      playTone(220, 'sine', 0.08, 0.06);
    },

    // Mah Jong wish gong/bell
    playWishChime() {
      playTone(880, 'sine', 0.4, 0.15);
      setTimeout(() => playTone(1320, 'sine', 0.5, 0.12), 100);
    },

    // Dog whistle
    playDogWhistle() {
      playTone(980, 'triangle', 0.12, 0.1);
      setTimeout(() => playTone(1200, 'triangle', 0.2, 0.12), 100);
    },

    // Dragon roar (deep bass power)
    playDragonRoar() {
      playTone(90, 'sawtooth', 0.35, 0.2);
      setTimeout(() => playTone(140, 'triangle', 0.3, 0.18), 80);
      setTimeout(() => playTone(70, 'sawtooth', 0.4, 0.15), 180);
    },

    // Bomb explosion
    playBomb() {
      playTone(180, 'sawtooth', 0.25, 0.3);
      setTimeout(() => playTone(90, 'sawtooth', 0.4, 0.35), 40);
      setTimeout(() => playTone(45, 'triangle', 0.6, 0.4), 100);
    },

    // Tichu call fanfare
    playTichuCall() {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        setTimeout(() => playTone(freq, 'triangle', 0.18, 0.15), i * 70);
      });
    },

    // Double victory fanfare (1-2위 완승)
    playDoubleVictory() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
        setTimeout(() => playTone(freq, 'sine', 0.35, 0.2), i * 90);
      });
    },

    // Match victory
    playMatchWin() {
      [440, 554.37, 659.25, 880, 1108.7].forEach((freq, i) => {
        setTimeout(() => playTone(freq, 'triangle', 0.4, 0.2), i * 110);
      });
    }
  };

  return TichuAudio;
}));
