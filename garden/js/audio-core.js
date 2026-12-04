/* 정원사의 시간 (Garden Time) 오디오 코어 — 순수 데이터(효과음 9종 레시피 + 따스한 햇살 정원 어쿠스틱 플럭·마림바·패드·새소리 루프).
 * UMD: 브라우저 전역 GardenAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GardenAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'rotate', 'place', 'rest', 'harvest', 'patch', 'bonus', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 조각 고르기: 부드러운 잎사귀 톡 소리
      pick: {
        name: 'pick',
        duration: 0.13,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 580, freqEnd: 440, start: 0, dur: 0.085, gain: 0.30, attack: 0.002, release: 0.072, filter: { type: 'lowpass', freq: 1450 } },
          { type: 'osc', wave: 'sine', freq: 1160, start: 0, dur: 0.055, gain: 0.14, attack: 0.002, release: 0.048 },
          { type: 'noise', color: 'white', start: 0, dur: 0.045, gain: 0.18, attack: 0.002, release: 0.038, filter: { type: 'bandpass', freq: 2600, freqEnd: 1700, q: 2.4 } },
        ],
      },
      // 조각 회전·뒤집기: 작은 나무 딸깍 소리
      rotate: {
        name: 'rotate',
        duration: 0.11,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 920, freqEnd: 520, start: 0, dur: 0.055, gain: 0.34, attack: 0.001, release: 0.048, filter: { type: 'lowpass', freq: 2200 } },
          { type: 'osc', wave: 'sine', freq: 680, start: 0.004, dur: 0.07, gain: 0.22, attack: 0.001, release: 0.062 },
          { type: 'noise', color: 'white', start: 0, dur: 0.025, gain: 0.22, attack: 0.001, release: 0.021, filter: { type: 'bandpass', freq: 3400, freqEnd: 1900, q: 3.6 } },
        ],
      },
      // 화단 놓기: 포근한 흙 다지기 + 잎사귀 바스락
      place: {
        name: 'place',
        duration: 0.34,
        layers: [
          { type: 'osc', wave: 'sine', freq: 185, freqEnd: 92, start: 0, dur: 0.16, gain: 0.42, attack: 0.003, release: 0.14, filter: { type: 'lowpass', freq: 620 } },
          { type: 'noise', color: 'brown', start: 0, dur: 0.19, gain: 0.32, attack: 0.006, release: 0.16, filter: { type: 'lowpass', freq: 760, freqEnd: 320 } },
          { type: 'noise', color: 'white', start: 0.05, dur: 0.26, gain: 0.20, attack: 0.03, release: 0.20, filter: { type: 'bandpass', freq: 2200, freqEnd: 1300, q: 1.7 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(62), start: 0.04, dur: 0.20, gain: 0.20, attack: 0.005, release: 0.17, filter: { type: 'lowpass', freq: 1100 } },
        ],
      },
      // 쉬기: 산들바람 + 잔잔한 나무 시계 째깍
      rest: {
        name: 'rest',
        duration: 0.52,
        layers: [
          { type: 'osc', wave: 'sine', freq: 840, freqEnd: 660, start: 0, dur: 0.055, gain: 0.24, attack: 0.002, release: 0.048 },
          { type: 'osc', wave: 'sine', freq: 680, freqEnd: 540, start: 0.21, dur: 0.06, gain: 0.20, attack: 0.002, release: 0.052 },
          { type: 'noise', color: 'white', start: 0.02, dur: 0.46, gain: 0.22, attack: 0.12, release: 0.24, filter: { type: 'bandpass', freq: 720, freqEnd: 1650, q: 1.8 } },
          { type: 'noise', color: 'brown', start: 0.04, dur: 0.42, gain: 0.18, attack: 0.10, release: 0.24, filter: { type: 'lowpass', freq: 520 } },
        ],
      },
      // 수확: 맑고 경쾌한 씨앗 징글 (G5 → B5 → D6 → G6)
      harvest: {
        name: 'harvest',
        duration: 0.58,
        layers: [
          { type: 'osc', wave: 'sine', freq: noteFreq(79), start: 0, dur: 0.24, gain: 0.30, attack: 0.003, release: 0.21 },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.06, dur: 0.26, gain: 0.32, attack: 0.003, release: 0.23 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.12, dur: 0.28, gain: 0.32, attack: 0.003, release: 0.25 },
          { type: 'osc', wave: 'triangle', freq: noteFreq(91), start: 0.19, dur: 0.36, gain: 0.28, attack: 0.003, release: 0.32, filter: { type: 'lowpass', freq: 4200 } },
          { type: 'noise', color: 'white', start: 0.02, dur: 0.20, gain: 0.14, attack: 0.015, release: 0.16, filter: { type: 'highpass', freq: 4200 } },
        ],
      },
      // 새싹 화분: 경쾌하게 톡 피어나는 새싹 팝
      patch: {
        name: 'patch',
        duration: 0.38,
        layers: [
          { type: 'osc', wave: 'sine', freq: 360, freqEnd: 880, start: 0, dur: 0.13, gain: 0.36, attack: 0.003, release: 0.10 },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.09, dur: 0.22, gain: 0.30, attack: 0.004, release: 0.19 },
          { type: 'osc', wave: 'triangle', freq: noteFreq(86), start: 0.15, dur: 0.21, gain: 0.24, attack: 0.004, release: 0.18, filter: { type: 'lowpass', freq: 3200 } },
        ],
      },
      // 꽃길 보너스: 화사한 꽃길 차임 아르페지오 (G5 → A5 → B5 → D6 → G6 → B6)
      bonus: {
        name: 'bonus',
        duration: 0.92,
        layers: [
          { type: 'osc', wave: 'sine', freq: noteFreq(79), start: 0, dur: 0.38, gain: 0.28, attack: 0.004, release: 0.34 },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.08, dur: 0.38, gain: 0.30, attack: 0.004, release: 0.34 },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.16, dur: 0.42, gain: 0.32, attack: 0.004, release: 0.38 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.25, dur: 0.46, gain: 0.32, attack: 0.004, release: 0.42 },
          { type: 'osc', wave: 'triangle', freq: noteFreq(91), start: 0.35, dur: 0.52, gain: 0.30, attack: 0.005, release: 0.46, filter: { type: 'lowpass', freq: 4600 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(95), start: 0.45, dur: 0.44, gain: 0.22, attack: 0.006, release: 0.39 },
        ],
      },
      // 승리: 따스한 햇살 정원 상승 팡파르 (G4 → B4 → D5 → G5 → B5)
      win: {
        name: 'win',
        duration: 1.48,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(67), start: 0, dur: 0.42, gain: 0.36, attack: 0.006, release: 0.34, filter: { type: 'lowpass', freq: 2400, freqEnd: 1200 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(71), start: 0.11, dur: 0.42, gain: 0.38, attack: 0.006, release: 0.34, filter: { type: 'lowpass', freq: 2600, freqEnd: 1300 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(74), start: 0.22, dur: 0.48, gain: 0.40, attack: 0.006, release: 0.40 },
          { type: 'osc', wave: 'sine', freq: noteFreq(79), start: 0.34, dur: 0.56, gain: 0.42, attack: 0.006, release: 0.48 },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.47, dur: 0.96, gain: 0.46, attack: 0.008, release: 0.85 },
        ],
      },
      // 패배: 저녁 노을 정원 잔잔한 하강 선율 (D5 → B4 → A4 → G4)
      lose: {
        name: 'lose',
        duration: 1.28,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0, dur: 0.36, gain: 0.32, attack: 0.012, release: 0.28, filter: { type: 'lowpass', freq: 1400 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(71), start: 0.22, dur: 0.36, gain: 0.30, attack: 0.012, release: 0.28, filter: { type: 'lowpass', freq: 1300 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(69), start: 0.44, dur: 0.38, gain: 0.30, attack: 0.014, release: 0.30 },
          { type: 'osc', wave: 'sine', freq: noteFreq(67), start: 0.66, dur: 0.58, gain: 0.34, attack: 0.016, release: 0.48 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 G 장조 햇살 정원 루프 (음클래스 0, 2, 4, 6, 7, 9, 11 — C D E F# G A B)
  // 화음 진행: Gmaj7 → Em7 → Cmaj7 → D6 → Gmaj7 → Bm7 → Am7 → D
  const BASS_NOTES = [
    [43, 50], // G2, D3
    [40, 47], // E2, B2
    [48, 43], // C3, G2
    [38, 45], // D2, A2
    [43, 50], // G2, D3
    [47, 42], // B2, F#2
    [45, 52], // A2, E3
    [38, 45], // D2, A2
  ];

  const PAD_CHORDS = [
    [55, 59, 62, 66], // G3 B3 D4 F#4 (Gmaj7)
    [52, 55, 59, 62], // E3 G3 B3 D4 (Em7)
    [48, 52, 55, 59], // C3 E3 G3 B3 (Cmaj7)
    [50, 54, 57, 59], // D3 F#3 A3 B3 (D6)
    [55, 59, 62, 66], // G3 B3 D4 F#4 (Gmaj7)
    [59, 62, 66, 69], // B3 D4 F#4 A4 (Bm7)
    [57, 60, 64, 67], // A3 C4 E4 G4 (Am7)
    [50, 54, 57, 62], // D3 F#3 A3 D4 (D)
  ];

  // 따스한 어쿠스틱 플럭 반주: [시작 박, 길이 박, midi]
  const PLUCK_ARP = [
    [[0, 0.9, 62], [1, 0.9, 66], [2, 0.9, 67], [3, 0.9, 66]],
    [[0, 0.9, 59], [1, 0.9, 62], [2, 0.9, 64], [3, 0.9, 62]],
    [[0, 0.9, 60], [1, 0.9, 64], [2, 0.9, 67], [3, 0.9, 64]],
    [[0, 0.9, 62], [1, 0.9, 66], [2, 0.9, 69], [3, 0.9, 66]],
    [[0, 0.9, 62], [1, 0.9, 67], [2, 0.9, 71], [3, 0.9, 67]],
    [[0, 0.9, 62], [1, 0.9, 66], [2, 0.9, 69], [3, 0.9, 66]],
    [[0, 0.9, 60], [1, 0.9, 64], [2, 0.9, 67], [3, 0.9, 64]],
    [[0, 0.9, 62], [1, 0.9, 66], [2, 0.9, 69], [3, 0.9, 62]],
  ];

  // 맑고 포근한 마림바 선율: [시작 박, 길이 박, midi]
  const MARIMBA_MELODY = [
    [[0, 0.95, 74], [1.5, 0.9, 79], [2.5, 1.2, 78]],
    [[0, 1.0, 76], [1, 0.9, 74], [2, 1.5, 71]],
    [[0, 0.95, 72], [1, 0.9, 74], [2, 0.95, 76], [3, 0.9, 79]],
    [[0, 1.4, 78], [2, 1.6, 74]],
    [[0, 0.95, 79], [1.5, 0.9, 83], [2.5, 1.2, 81]],
    [[0, 1.0, 78], [1, 0.9, 74], [2, 1.5, 71]],
    [[0, 0.95, 72], [1, 0.9, 76], [2, 0.95, 74], [3, 0.9, 72]],
    [[0, 1.4, 74], [2, 1.6, 71]],
  ];

  // 간간이 들리는 정원 새소리 고음 장식 (짝·홀수 마디 중 드물게): [시작 박, 길이 박, midi]
  const BIRD_NOTES = [
    [],
    [[3.0, 0.35, 91], [3.45, 0.42, 95]],
    [],
    [[2.75, 0.38, 93]],
    [],
    [[3.0, 0.32, 95], [3.4, 0.45, 98]],
    [],
    [[2.75, 0.45, 91]],
  ];

  const VOICE_ORDER = { pad: 0, bass: 1, pluck: 2, marimba: 3, bird: 4 };

  const buildMusic = ({ bars = 8, bpm = 86 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;

      // 따스한 햇살 패드 화음
      PAD_CHORDS[k].forEach((midi) => {
        const dur = Math.min(4 * beat * 0.96, lengthSec - start);
        if (dur > 0) add(start, dur, 'pad', 0.15, { midi });
      });

      // 부드러운 어쿠스틱 베이스 (1박, 3박)
      const [b1, b2] = BASS_NOTES[k];
      add(start, Math.min(beat * 1.9, lengthSec - start), 'bass', 0.32, { midi: b1 });
      const tB2 = start + 2 * beat;
      if (tB2 < lengthSec) {
        add(tB2, Math.min(beat * 1.85, lengthSec - tB2), 'bass', 0.26, { midi: b2 });
      }

      // 어쿠스틱 플럭 반주
      PLUCK_ARP[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.95, lengthSec - t);
        if (dur > 0) add(t, dur, 'pluck', idx === 0 ? 0.34 : 0.27, { midi });
      });

      // 나무 마림바 선율
      MARIMBA_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.95, lengthSec - t);
        if (dur > 0) add(t, dur, 'marimba', idx === 0 ? 0.44 : 0.36, { midi });
      });

      // 드문드문 들리는 정원 새소리 고음
      BIRD_NOTES[k].forEach(([off, len, midi]) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.9, lengthSec - t);
        if (dur > 0) add(t, dur, 'bird', 0.18, { midi });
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
