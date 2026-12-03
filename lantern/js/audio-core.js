/* 등롱 잇기 (Lantern Lines) 오디오 코어 — 순수 데이터(효과음 레시피 + 밤 호수 펜타토닉 루프).
 * UMD: 브라우저 전역 LanternAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LanternAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'place', 'cover', 'pass', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 한지 등롱 카드 집기: 부드러운 종이 스침 + 가벼운 클릭
      pick: {
        name: 'pick',
        duration: 0.11,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.055, gain: 0.34, attack: 0.002, release: 0.042, filter: { type: 'bandpass', freq: 1900, freqEnd: 3100, q: 1.8 } },
          { type: 'osc', wave: 'triangle', freq: 760, freqEnd: 510, start: 0.006, dur: 0.052, gain: 0.32, attack: 0.002, release: 0.04, filter: { type: 'lowpass', freq: 1600 } },
        ],
      },
      // 등롱 띄우기: 물결 안착감 + 따뜻하게 번지는 등롱 차임(D5 + A5)
      place: {
        name: 'place',
        duration: 0.44,
        layers: [
          { type: 'osc', wave: 'sine', freq: 185, freqEnd: 92, start: 0, dur: 0.095, gain: 0.38, attack: 0.003, release: 0.075 },
          { type: 'osc', wave: 'sine', freq: noteFreq(74), start: 0.008, dur: 0.38, gain: 0.46, attack: 0.008, release: 0.32 },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.032, dur: 0.36, gain: 0.24, attack: 0.01, release: 0.3 },
          { type: 'noise', color: 'brown', start: 0, dur: 0.08, gain: 0.22, attack: 0.003, release: 0.06, filter: { type: 'lowpass', freq: 520 } },
        ],
      },
      // 덮기: 한 옥타브 깊은 공명과 겹쳐 울리는 3중 차임(D4 + A4 + D5)
      cover: {
        name: 'cover',
        duration: 0.56,
        layers: [
          { type: 'noise', color: 'brown', start: 0, dur: 0.14, gain: 0.34, attack: 0.003, release: 0.11, filter: { type: 'lowpass', freq: 440 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(62), start: 0, dur: 0.48, gain: 0.54, attack: 0.008, release: 0.38, filter: { type: 'lowpass', freq: 1400 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(69), start: 0.055, dur: 0.45, gain: 0.42, attack: 0.01, release: 0.36 },
          { type: 'osc', wave: 'sine', freq: noteFreq(74), start: 0.115, dur: 0.41, gain: 0.28, attack: 0.012, release: 0.34 },
        ],
      },
      // 패스: 잔잔하게 내려앉는 낮은 2음(A3 → E3)
      pass: {
        name: 'pass',
        duration: 0.4,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(57), start: 0, dur: 0.2, gain: 0.38, attack: 0.012, release: 0.14, filter: { type: 'lowpass', freq: 950 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(52), start: 0.14, dur: 0.24, gain: 0.36, attack: 0.012, release: 0.18 },
        ],
      },
      // 승리: D 장조 5음계 상승 아르페지오 (D5 → E5 → F#5 → A5 → D6)
      win: {
        name: 'win',
        duration: 1.38,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0, dur: 0.42, gain: 0.4, attack: 0.008, release: 0.32, filter: { type: 'lowpass', freq: 2400 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(76), start: 0.13, dur: 0.42, gain: 0.42, attack: 0.008, release: 0.32, filter: { type: 'lowpass', freq: 2500 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(78), start: 0.26, dur: 0.46, gain: 0.44, attack: 0.008, release: 0.36 },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.4, dur: 0.52, gain: 0.48, attack: 0.01, release: 0.4 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.56, dur: 0.78, gain: 0.54, attack: 0.012, release: 0.64 },
        ],
      },
      // 패배: 밤 호수로 스러지는 잔잔한 4음 하강 (A4 → F#4 → E4 → D4)
      lose: {
        name: 'lose',
        duration: 1.24,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0, dur: 0.36, gain: 0.4, attack: 0.012, release: 0.28, filter: { type: 'lowpass', freq: 1500 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(66), start: 0.22, dur: 0.36, gain: 0.38, attack: 0.012, release: 0.28, filter: { type: 'lowpass', freq: 1400 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(64), start: 0.44, dur: 0.36, gain: 0.36, attack: 0.012, release: 0.28 },
          { type: 'osc', wave: 'sine', freq: noteFreq(62), start: 0.66, dur: 0.54, gain: 0.4, attack: 0.015, release: 0.44 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 D 장조 5음계(D E F# A B — 음클래스 2,4,6,9,11) 밤 호수 앰비언트 루프
  const BASS_NOTES = [
    [38, 45], // D2, A2
    [35, 42], // B1, F#2
    [33, 40], // A1, E2
    [38, 45], // D2, A2
    [42, 45], // F#2, A2
    [35, 42], // B1, F#2
    [33, 40], // A1, E2
    [38, 45], // D2, A2
  ];
  const PAD_CHORDS = [
    [50, 57, 62], // D3 A3 D4
    [47, 54, 59], // B2 F#3 B3
    [45, 52, 57], // A2 E3 A3
    [50, 54, 62], // D3 F#3 D4
    [54, 57, 66], // F#3 A3 F#4
    [47, 54, 62], // B2 F#3 D4
    [45, 52, 64], // A2 E3 E4
    [50, 57, 62], // D3 A3 D4
  ];
  // 5음계 뜯는 현(가야금/고토풍): [시작 박, 길이 박, midi]
  const PLUCKS = [
    [[0, 1.0, 62], [1, 0.75, 66], [2, 1.0, 69], [3, 0.9, 74]],
    [[0, 1.0, 71], [1.5, 0.75, 69], [2.5, 1.0, 66], [3.5, 0.45, 62]],
    [[0, 1.0, 64], [1, 0.75, 69], [2, 1.0, 71], [3, 0.9, 69]],
    [[0, 1.2, 66], [1.5, 0.75, 64], [2.5, 1.2, 62]],
    [[0, 1.0, 66], [1, 0.75, 69], [2, 1.0, 74], [3, 0.9, 76]],
    [[0, 1.0, 78], [1.5, 0.75, 74], [2.5, 1.0, 71], [3.5, 0.45, 69]],
    [[0, 1.0, 69], [1, 0.75, 66], [2, 1.0, 64], [3, 0.9, 69]],
    [[0, 1.2, 66], [1.5, 0.75, 64], [2.5, 1.3, 62]],
  ];
  // 잔잔한 물빛 종소리(고음 등롱 반짝임): [시작 박, 길이 박, midi]
  const BELLS = [
    [[2, 1.8, 86]],
    [[1, 1.8, 83]],
    [[2.5, 1.4, 81]],
    [[0, 2.2, 78]],
    [[2, 1.8, 81]],
    [[1, 1.8, 86]],
    [[2, 1.8, 76]],
    [[0, 2.4, 74]],
  ];
  const VOICE_ORDER = { bass: 0, pad: 1, pluck: 2, bell: 3 };

  const buildMusic = ({ bars = 8, bpm = 64 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;

      // 저음 호수 드론: 1박과 3박에 부드럽게 울림
      const [b1, b2] = BASS_NOTES[k];
      add(start, Math.min(beat * 1.95, lengthSec - start), 'bass', 0.52, { midi: b1 });
      const tB2 = start + 2 * beat;
      add(tB2, Math.min(beat * 1.9, lengthSec - tB2), 'bass', 0.42, { midi: b2 });

      // 부드러운 밤 호수 패드: 한 마디 지속
      PAD_CHORDS[k].forEach((midi) => {
        add(start, Math.min(4 * beat * 0.96, lengthSec - start), 'pad', 0.24, { midi });
      });

      // 5음계 플럭
      PLUCKS[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.95, lengthSec - t);
        if (dur > 0) add(t, dur, 'pluck', idx === 0 ? 0.58 : 0.46, { midi });
      });

      // 잔잔한 등롱 종소리
      BELLS[k].forEach(([off, len, midi]) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.95, lengthSec - t);
        if (dur > 0) add(t, dur, 'bell', 0.34, { midi });
      });
    }

    events.sort((x, y) => (x.t - y.t) || (VOICE_ORDER[x.voice] - VOICE_ORDER[y.voice]));
    return { bpm, beat, lengthSec, events };
  };

  return {
    noteFreq,
    SFX_NAMES,
    sfxRecipe,
    buildMusic,
  };
}));
