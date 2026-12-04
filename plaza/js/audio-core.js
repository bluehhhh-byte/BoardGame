/* 모자이크 광장 (Mosaic Plaza) 오디오 코어 — 순수 데이터(효과음 9종 레시피 + 햇살 지중해 광장 만돌린·나일론 기타·가벼운 타악기 루프).
 * UMD: 브라우저 전역 PlazaAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PlazaAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'place', 'pattern', 'gem', 'crack', 'wind', 'swap', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 카드 선택: 산뜻하게 스치는 카드 슬라이드
      pick: {
        name: 'pick',
        duration: 0.14,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.085, gain: 0.24, attack: 0.008, release: 0.062, filter: { type: 'bandpass', freq: 1850, freqEnd: 3500, q: 2.2 } },
          { type: 'osc', wave: 'triangle', freq: 680, freqEnd: 510, start: 0.004, dur: 0.075, gain: 0.22, attack: 0.002, release: 0.064, filter: { type: 'lowpass', freq: 1800 } },
          { type: 'osc', wave: 'sine', freq: 1320, start: 0.01, dur: 0.055, gain: 0.10, attack: 0.002, release: 0.048 },
        ],
      },
      // 타일 놓기: 돌바닥 위에 유리 모자이크 타일이 맑게 찰칵 놓이는 소리
      place: {
        name: 'place',
        duration: 0.24,
        layers: [
          { type: 'osc', wave: 'sine', freq: 215, freqEnd: 112, start: 0, dur: 0.11, gain: 0.36, attack: 0.002, release: 0.095, filter: { type: 'lowpass', freq: 650 } },
          { type: 'osc', wave: 'triangle', freq: 1680, freqEnd: 1280, start: 0, dur: 0.095, gain: 0.34, attack: 0.001, release: 0.085, filter: { type: 'bandpass', freq: 2100, q: 1.8 } },
          { type: 'osc', wave: 'sine', freq: 3160, start: 0.002, dur: 0.15, gain: 0.22, attack: 0.001, release: 0.135 },
          { type: 'noise', color: 'white', start: 0, dur: 0.028, gain: 0.26, attack: 0.001, release: 0.024, filter: { type: 'highpass', freq: 3200 } },
        ],
      },
      // 무늬 완성(1점): 맑은 모자이크 반짝임 아르페지오 (D5 → F#5 → A5 → D6)
      pattern: {
        name: 'pattern',
        duration: 0.64,
        layers: [
          { type: 'osc', wave: 'sine', freq: noteFreq(74), start: 0, dur: 0.26, gain: 0.30, attack: 0.003, release: 0.23 },
          { type: 'osc', wave: 'sine', freq: noteFreq(78), start: 0.065, dur: 0.28, gain: 0.32, attack: 0.003, release: 0.25 },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.13, dur: 0.30, gain: 0.33, attack: 0.003, release: 0.27 },
          { type: 'osc', wave: 'triangle', freq: noteFreq(86), start: 0.20, dur: 0.40, gain: 0.30, attack: 0.003, release: 0.36, filter: { type: 'lowpass', freq: 4400 } },
          { type: 'noise', color: 'white', start: 0.04, dur: 0.22, gain: 0.12, attack: 0.02, release: 0.17, filter: { type: 'highpass', freq: 4800 } },
        ],
      },
      // 보석 무늬(2점): pattern보다 한층 크고 영롱한 크리스탈 차임 (D5 → F#5 → A5 → C#6 → D6 → F#6)
      gem: {
        name: 'gem',
        duration: 1.08,
        layers: [
          { type: 'osc', wave: 'sine', freq: noteFreq(74), start: 0, dur: 0.42, gain: 0.30, attack: 0.003, release: 0.38 },
          { type: 'osc', wave: 'sine', freq: noteFreq(78), start: 0.07, dur: 0.44, gain: 0.32, attack: 0.003, release: 0.40 },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.14, dur: 0.46, gain: 0.34, attack: 0.003, release: 0.42 },
          { type: 'osc', wave: 'sine', freq: noteFreq(85), start: 0.22, dur: 0.50, gain: 0.34, attack: 0.003, release: 0.45 },
          { type: 'osc', wave: 'triangle', freq: noteFreq(86), start: 0.30, dur: 0.58, gain: 0.34, attack: 0.004, release: 0.52, filter: { type: 'lowpass', freq: 5200 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(90), start: 0.39, dur: 0.65, gain: 0.28, attack: 0.004, release: 0.58 },
        ],
      },
      // 균열(상대 돌 깨기): 도자기·유리 타일에 금이 가며 부서지는 파열음
      crack: {
        name: 'crack',
        duration: 0.34,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.065, gain: 0.44, attack: 0.001, release: 0.058, filter: { type: 'bandpass', freq: 3800, freqEnd: 1400, q: 2.0 } },
          { type: 'noise', color: 'white', start: 0.045, dur: 0.11, gain: 0.34, attack: 0.001, release: 0.095, filter: { type: 'bandpass', freq: 2900, freqEnd: 950, q: 1.8 } },
          { type: 'osc', wave: 'sawtooth', freq: 340, freqEnd: 88, start: 0, dur: 0.19, gain: 0.30, attack: 0.002, release: 0.17, filter: { type: 'lowpass', freq: 1100, freqEnd: 280 } },
          { type: 'noise', color: 'brown', start: 0.02, dur: 0.28, gain: 0.28, attack: 0.004, release: 0.24, filter: { type: 'lowpass', freq: 720, freqEnd: 220 } },
        ],
      },
      // 바람(만능 카드): 광장을 스쳐 지나가는 부드러운 지중해 바람결
      wind: {
        name: 'wind',
        duration: 0.56,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.52, gain: 0.26, attack: 0.11, release: 0.28, filter: { type: 'bandpass', freq: 520, freqEnd: 2050, q: 1.7 } },
          { type: 'noise', color: 'brown', start: 0.03, dur: 0.48, gain: 0.22, attack: 0.10, release: 0.26, filter: { type: 'lowpass', freq: 580, freqEnd: 1150 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(74), freqEnd: noteFreq(81), start: 0.06, dur: 0.42, gain: 0.14, attack: 0.10, release: 0.24 },
        ],
      },
      // 바꾸기(카드 셔플): 카드를 톡톡 넘겨 갈아 끼우는 셔플 소리
      swap: {
        name: 'swap',
        duration: 0.36,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.065, gain: 0.24, attack: 0.004, release: 0.05, filter: { type: 'bandpass', freq: 2100, freqEnd: 3100, q: 2.3 } },
          { type: 'noise', color: 'white', start: 0.075, dur: 0.065, gain: 0.26, attack: 0.004, release: 0.05, filter: { type: 'bandpass', freq: 2400, freqEnd: 3400, q: 2.3 } },
          { type: 'noise', color: 'white', start: 0.15, dur: 0.08, gain: 0.28, attack: 0.005, release: 0.062, filter: { type: 'bandpass', freq: 1900, freqEnd: 2900, q: 2.1 } },
          { type: 'osc', wave: 'triangle', freq: 520, freqEnd: 690, start: 0.21, dur: 0.11, gain: 0.18, attack: 0.004, release: 0.092, filter: { type: 'lowpass', freq: 1600 } },
        ],
      },
      // 승리: 햇살 가득한 지중해 광장 상승 팡파르 (D5 → F#5 → A5 → B5 → D6)
      win: {
        name: 'win',
        duration: 1.46,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0, dur: 0.40, gain: 0.34, attack: 0.006, release: 0.32, filter: { type: 'lowpass', freq: 2600, freqEnd: 1400 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(78), start: 0.11, dur: 0.42, gain: 0.36, attack: 0.006, release: 0.34, filter: { type: 'lowpass', freq: 2800, freqEnd: 1500 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.22, dur: 0.46, gain: 0.38, attack: 0.006, release: 0.38 },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.33, dur: 0.50, gain: 0.40, attack: 0.006, release: 0.42 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.45, dur: 0.96, gain: 0.44, attack: 0.008, release: 0.86 },
        ],
      },
      // 패배: 해 질 녘 광장의 잔잔한 하강 선율 (A4 → G4 → F#4 → D4)
      lose: {
        name: 'lose',
        duration: 1.26,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0, dur: 0.34, gain: 0.30, attack: 0.012, release: 0.27, filter: { type: 'lowpass', freq: 1450 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(67), start: 0.22, dur: 0.34, gain: 0.29, attack: 0.012, release: 0.27, filter: { type: 'lowpass', freq: 1350 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(66), start: 0.44, dur: 0.36, gain: 0.28, attack: 0.014, release: 0.29 },
          { type: 'osc', wave: 'sine', freq: noteFreq(62), start: 0.66, dur: 0.56, gain: 0.32, attack: 0.016, release: 0.46 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 D 장조 햇살 지중해 광장 루프 (음클래스 1, 2, 4, 6, 7, 9, 11 — C# D E F# G A B)
  // 화음 진행: Dmaj7 → Bm7 → Gmaj7 → A6 → Dmaj7 → F#m7 → Em7 → A
  const BASS_NOTES = [
    [38, 45], // D2, A2
    [47, 42], // B2, F#2
    [43, 50], // G2, D3
    [45, 40], // A2, E2
    [38, 45], // D2, A2
    [42, 49], // F#2, C#3
    [40, 47], // E2, B2
    [45, 52], // A2, E3
  ];

  const PAD_CHORDS = [
    [50, 54, 57, 61], // D3 F#3 A3 C#4 (Dmaj7)
    [47, 50, 54, 57], // B2 D3 F#3 A3 (Bm7)
    [55, 59, 62, 66], // G3 B3 D4 F#4 (Gmaj7)
    [57, 61, 64, 66], // A3 C#4 E4 F#4 (A6)
    [50, 54, 57, 61], // D3 F#3 A3 C#4 (Dmaj7)
    [54, 57, 61, 64], // F#3 A3 C#4 E4 (F#m7)
    [52, 55, 59, 62], // E3 G3 B3 D4 (Em7)
    [57, 61, 64, 69], // A3 C#4 E4 A4 (A)
  ];

  // 따스한 나일론 기타 아르페지오 플럭 (지중해풍 3-3-2 느낌의 여유로운 반주): [시작 박, 길이 박, midi]
  const GUITAR_PLUCK = [
    [[0, 0.85, 57], [0.75, 0.75, 62], [1.5, 0.85, 66], [2.5, 0.75, 61], [3.25, 0.7, 66]],
    [[0, 0.85, 54], [0.75, 0.75, 59], [1.5, 0.85, 62], [2.5, 0.75, 66], [3.25, 0.7, 62]],
    [[0, 0.85, 55], [0.75, 0.75, 59], [1.5, 0.85, 62], [2.5, 0.75, 66], [3.25, 0.7, 62]],
    [[0, 0.85, 57], [0.75, 0.75, 61], [1.5, 0.85, 64], [2.5, 0.75, 66], [3.25, 0.7, 64]],
    [[0, 0.85, 57], [0.75, 0.75, 62], [1.5, 0.85, 66], [2.5, 0.75, 69], [3.25, 0.7, 66]],
    [[0, 0.85, 54], [0.75, 0.75, 57], [1.5, 0.85, 61], [2.5, 0.75, 64], [3.25, 0.7, 61]],
    [[0, 0.85, 55], [0.75, 0.75, 59], [1.5, 0.85, 62], [2.5, 0.75, 64], [3.25, 0.7, 59]],
    [[0, 0.85, 57], [0.75, 0.75, 61], [1.5, 0.85, 64], [2.5, 0.75, 69], [3.25, 0.7, 64]],
  ];

  // 밝고 여유로운 지중해 만돌린 선율 (간간이 가벼운 더블 플럭 장식): [시작 박, 길이 박, midi]
  const MANDOLIN_MELODY = [
    [[0, 0.85, 74], [1.0, 0.75, 78], [2.0, 0.9, 81], [3.0, 0.85, 78]],
    [[0, 0.9, 78], [1.5, 0.75, 74], [2.5, 1.25, 71]],
    [[0, 0.85, 71], [1.0, 0.75, 74], [2.0, 0.9, 78], [3.0, 0.85, 76]],
    [[0, 1.35, 73], [2.0, 0.65, 76], [2.75, 1.05, 74]],
    [[0, 0.85, 78], [1.0, 0.75, 81], [2.0, 0.9, 86], [3.0, 0.85, 81]],
    [[0, 0.9, 81], [1.5, 0.75, 78], [2.5, 1.25, 73]],
    [[0, 0.85, 74], [1.0, 0.75, 76], [2.0, 0.9, 79], [3.0, 0.85, 78]],
    [[0, 1.35, 76], [2.0, 1.6, 73]],
  ];

  // 가벼운 광장 손타악기 패턴(카혼·림탭·셰이커): [시작 박, 길이 초 비율(beat 단위), kind, gain]
  const PERC_PATTERN = [
    [0, 0.22, 'cajon', 0.24],
    [0.5, 0.14, 'shaker', 0.12],
    [1.5, 0.16, 'tap', 0.18],
    [2.0, 0.14, 'shaker', 0.13],
    [2.5, 0.22, 'cajon', 0.19],
    [3.0, 0.16, 'tap', 0.17],
    [3.5, 0.14, 'shaker', 0.12],
  ];

  const VOICE_ORDER = { pad: 0, bass: 1, perc: 2, guitar: 3, mandolin: 4 };

  const buildMusic = ({ bars = 8, bpm = 92 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;

      // 따스한 햇살 패드
      PAD_CHORDS[k].forEach((midi) => {
        const dur = Math.min(4 * beat * 0.96, lengthSec - start);
        if (dur > 0) add(start, dur, 'pad', 0.12, { midi });
      });

      // 여유로운 어쿠스틱 베이스 (1박, 3박)
      const [b1, b2] = BASS_NOTES[k];
      add(start, Math.min(beat * 1.9, lengthSec - start), 'bass', 0.30, { midi: b1 });
      const tB2 = start + 2 * beat;
      if (tB2 < lengthSec) {
        add(tB2, Math.min(beat * 1.85, lengthSec - tB2), 'bass', 0.24, { midi: b2 });
      }

      // 나일론 기타 아르페지오 플럭
      GUITAR_PLUCK[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.95, lengthSec - t);
        if (dur > 0) add(t, dur, 'guitar', idx === 0 ? 0.34 : 0.27, { midi });
      });

      // 지중해 만돌린 선율
      MANDOLIN_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.94, lengthSec - t);
        if (dur > 0) add(t, dur, 'mandolin', idx === 0 ? 0.40 : 0.33, { midi });
      });

      // 가벼운 손타악기 (카혼·림탭·셰이커)
      PERC_PATTERN.forEach(([off, len, kind, gain]) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat, lengthSec - t);
        if (dur > 0) add(t, dur, 'perc', gain, { kind });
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
