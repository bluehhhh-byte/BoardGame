(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    // AMD
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    // CommonJS
    module.exports = factory();
  } else {
    // Browser
    root.TriadAudioCore = factory();
  }
}(this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'tick', 'commit', 'fire', 'hit', 'block', 'invest',
    'roundWin', 'roundLose', 'win', 'lose', 'draw'
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      tick: {
        name: 'tick',
        duration: 0.1,
        layers: [
          { type: 'osc', wave: 'square', freq: 1000, start: 0, dur: 0.1, gain: 0.5 }
        ]
      },
      commit: {
        name: 'commit',
        duration: 0.5,
        layers: [
          { type: 'osc', wave: 'square', freq: 200, start: 0, dur: 0.5, gain: 0.8 }
        ]
      },
      fire: {
        name: 'fire',
        duration: 1,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 1, gain: 0.5 },
          { type: 'osc', wave: 'sine', freq: 150, start: 0, dur: 1, gain: 0.3 }
        ]
      },
      hit: {
        name: 'hit',
        duration: 0.4,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.4, gain: 0.8, filter: { type: 'lowpass', freq: 500 } }
        ]
      },
      block: {
        name: 'block',
        duration: 0.5,
        layers: [
          { type: 'osc', wave: 'square', freq: 400, start: 0, dur: 0.5, gain: 0.7 },
          { type: 'osc', wave: 'square', freq: 410, start: 0.1, dur: 0.4, gain: 0.7 }
        ]
      },
      invest: {
        name: 'invest',
        duration: 1,
        layers: [
          { type: 'osc', wave: 'sine', freq: 200, freqEnd: 400, start: 0, dur: 1, gain: 0.6 }
        ]
      },
      roundWin: {
        name: 'roundWin',
        duration: 1,
        layers: [
          { type: 'osc', wave: 'sine', freq: 440, start: 0, dur: 0.5, gain: 0.5 },
          { type: 'osc', wave: 'sine', freq: 660, start: 0.2, dur: 0.3, gain: 0.5 },
          { type: 'osc', wave: 'sine', freq: 880, start: 0.4, dur: 0.2, gain: 0.5 }
        ]
      },
      roundLose: {
        name: 'roundLose',
        duration: 1,
        layers: [
          { type: 'osc', wave: 'sine', freq: 880, start: 0, dur: 0.5, gain: 0.5 },
          { type: 'osc', wave: 'sine', freq: 660, start: 0.2, dur: 0.3, gain: 0.5 },
          { type: 'osc', wave: 'sine', freq: 440, start: 0.4, dur: 0.2, gain: 0.5 }
        ]
      },
      win: {
        name: 'win',
        duration: 1,
        layers: [
          { type: 'osc', wave: 'sine', freq: 440, start: 0, dur: 0.5, gain: 0.5 },
          { type: 'osc', wave: 'sine', freq: 660, start: 0.2, dur: 0.5, gain: 0.5 },
          { type: 'osc', wave: 'sine', freq: 880, start: 0.4, dur: 0.5, gain: 0.5 }
        ]
      },
      lose: {
        name: 'lose',
        duration: 1,
        layers: [
          { type: 'osc', wave: 'sine', freq: 880, start: 0, dur: 0.5, gain: 0.5 },
          { type: 'osc', wave: 'sine', freq: 660, start: 0.2, dur: 0.5, gain: 0.5 },
          { type: 'osc', wave: 'sine', freq: 440, start: 0.4, dur: 0.5, gain: 0.5 }
        ]
      },
      draw: {
        name: 'draw',
        duration: 0.5,
        layers: [
          { type: 'osc', wave: 'sine', freq: 440, start: 0, dur: 0.5, gain: 0.5 },
          { type: 'osc', wave: 'sine', freq: 660, start: 0.2, dur: 0.3, gain: 0.5 }
        ]
      }
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }

    return recipes[name];
  };

  // 8마디 A 단조 행진곡. 코드 진행: Am | F | C | G | Am | Dm | Em | Am. 8마디보다 길면 되풀이한다.
  const CHORD_ROOTS = [33, 29, 36, 31, 33, 38, 40, 33]; // 베이스 근음(A1 F1 C2 G1 A1 D2 E2 A1)
  const PAD_TONES = [[60, 64], [57, 60], [64, 67], [59, 62], [60, 64], [57, 65], [59, 67], [60, 64]];
  // 선율: [시작 박, 길이 박, midi]. 모두 A 자연단음계(A B C D E F G) 음이다.
  const MELODY = [
    [[0, 1, 69], [1, 0.5, 72], [1.5, 0.5, 71], [2, 1, 69], [3, 1, 64]],
    [[0, 1, 65], [1, 0.5, 69], [1.5, 0.5, 67], [2, 1, 65], [3, 1, 60]],
    [[0, 1, 67], [1, 0.5, 72], [1.5, 0.5, 71], [2, 1, 67], [3, 1, 64]],
    [[0, 1, 67], [1, 0.5, 71], [1.5, 0.5, 69], [2, 1, 67], [3, 1, 62]],
    [[0, 1, 69], [1, 0.5, 76], [1.5, 0.5, 74], [2, 1, 72], [3, 1, 69]],
    [[0, 1, 74], [1, 0.5, 72], [1.5, 0.5, 71], [2, 1, 69], [3, 1, 65]],
    [[0, 1, 71], [1, 0.5, 67], [1.5, 0.5, 71], [2, 1, 76], [3, 1, 71]],
    [[0, 1.5, 69], [1.5, 0.5, 71], [2, 1, 72], [3, 1, 69]],
  ];
  const VOICE_ORDER = { drum: 0, bass: 1, pad: 2, lead: 3 };

  const buildMusic = ({ bars = 8, bpm = 96 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat, k = bar % 8, root = CHORD_ROOTS[k];

      // 베이스: 근음 · 근음 · 5도 · 근음 (행진하는 걸음)
      [[0, root, 0.85], [1, root, 0.6], [2, root + 7, 0.7], [3, root, 0.6]].forEach(([i, midi, g]) =>
        add(start + i * beat, beat * 0.9, 'bass', g, { midi }));

      // 패드: 코드의 두 음을 한 마디 동안 길게
      PAD_TONES[k].forEach((midi) => add(start, 4 * beat, 'pad', 0.35, { midi }));

      // 선율
      MELODY[k].forEach(([off, len, midi]) => add(start + off * beat, len * beat * 0.92, 'lead', off === 0 ? 0.8 : 0.65, { midi }));

      // 북소리: 1·3박 킥, 2·4박 스네어, 8분음표 하이햇
      add(start, beat * 0.5, 'drum', 0.9, { kind: 'kick' });
      add(start + 2 * beat, beat * 0.5, 'drum', 0.65, { kind: 'kick' });
      add(start + beat, beat * 0.5, 'drum', 0.8, { kind: 'snare' });
      add(start + 3 * beat, beat * 0.5, 'drum', 0.8, { kind: 'snare' });
      for (let j = 0; j < 8; j++) add(start + j * beat / 2, beat * 0.25, 'drum', j % 2 === 0 ? 0.4 : 0.28, { kind: 'hat' });
    }

    events.sort((x, y) => (x.t - y.t) || (VOICE_ORDER[x.voice] - VOICE_ORDER[y.voice]));
    return { bpm, beat, lengthSec, events };
  };

  return {
    noteFreq,
    SFX_NAMES,
    sfxRecipe,
    buildMusic
  };
}));
