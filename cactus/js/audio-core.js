/* 선인장 선반 (Cactus Shelf) 오디오 코어 — 순수 데이터(효과음 7종 레시피 + 가볍고 따스한 온실 시장 우쿨렐레·기타·쉐이커 루프).
 * UMD: 브라우저 전역 CactusAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CactusAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'reveal', 'place', 'tail', 'take', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 카드 고르기: 부드러운 카드 슬라이드 (종이 스윽 + 가벼운 톡)
      pick: {
        name: 'pick',
        duration: 0.14,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.11, gain: 0.24, attack: 0.008, release: 0.085, filter: { type: 'bandpass', freq: 1800, freqEnd: 3400, q: 1.9 } },
          { type: 'osc', wave: 'triangle', freq: 520, freqEnd: 390, start: 0.01, dur: 0.065, gain: 0.22, attack: 0.002, release: 0.055, filter: { type: 'lowpass', freq: 1600 } },
        ],
      },
      // 동시 공개: 4장의 카드가 한꺼번에 착착착착 뒤집히는 소리
      reveal: {
        name: 'reveal',
        duration: 0.34,
        layers: [
          { type: 'noise', color: 'white', start: 0.00, dur: 0.065, gain: 0.26, attack: 0.002, release: 0.052, filter: { type: 'bandpass', freq: 2400, freqEnd: 4100, q: 2.2 } },
          { type: 'noise', color: 'white', start: 0.035, dur: 0.065, gain: 0.27, attack: 0.002, release: 0.052, filter: { type: 'bandpass', freq: 2650, freqEnd: 4400, q: 2.2 } },
          { type: 'noise', color: 'white', start: 0.070, dur: 0.065, gain: 0.28, attack: 0.002, release: 0.052, filter: { type: 'bandpass', freq: 2900, freqEnd: 4700, q: 2.2 } },
          { type: 'noise', color: 'white', start: 0.105, dur: 0.075, gain: 0.30, attack: 0.002, release: 0.060, filter: { type: 'bandpass', freq: 3150, freqEnd: 5000, q: 2.2 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(77), start: 0.09, dur: 0.20, gain: 0.22, attack: 0.004, release: 0.17, filter: { type: 'lowpass', freq: 2800 } },
        ],
      },
      // 화분 놓기: 나무 선반 위에 토기 화분을 탁 올려놓는 소리
      place: {
        name: 'place',
        duration: 0.28,
        layers: [
          // 나무 선반 울림(저중음 둔탁)
          { type: 'osc', wave: 'sine', freq: 215, freqEnd: 118, start: 0, dur: 0.14, gain: 0.42, attack: 0.002, release: 0.12, filter: { type: 'lowpass', freq: 680 } },
          // 토기 화분 도자기 공명(속 빈 탁 소리)
          { type: 'osc', wave: 'triangle', freq: 780, freqEnd: 590, start: 0.002, dur: 0.11, gain: 0.28, attack: 0.001, release: 0.095, filter: { type: 'bandpass', freq: 920, q: 2.8 } },
          { type: 'osc', wave: 'sine', freq: 1340, freqEnd: 1120, start: 0.003, dur: 0.075, gain: 0.16, attack: 0.001, release: 0.068 },
          // 나무·흙 접촉 질감
          { type: 'noise', color: 'brown', start: 0, dur: 0.12, gain: 0.28, attack: 0.003, release: 0.10, filter: { type: 'lowpass', freq: 950, freqEnd: 380 } },
        ],
      },
      // 꼬리 잇기: 작고 영롱한 물방울 진주 차임
      tail: {
        name: 'tail',
        duration: 0.48,
        layers: [
          // 뽀글 올라가는 물방울 팝
          { type: 'osc', wave: 'sine', freq: 440, freqEnd: 1140, start: 0, dur: 0.11, gain: 0.30, attack: 0.003, release: 0.085 },
          // 영롱한 진주 벨 아르페지오 (F6 → A6 → C7)
          { type: 'osc', wave: 'sine', freq: noteFreq(89), start: 0.07, dur: 0.24, gain: 0.32, attack: 0.003, release: 0.21 },
          { type: 'osc', wave: 'sine', freq: noteFreq(93), start: 0.14, dur: 0.26, gain: 0.30, attack: 0.003, release: 0.23 },
          { type: 'osc', wave: 'triangle', freq: noteFreq(96), start: 0.21, dur: 0.26, gain: 0.24, attack: 0.003, release: 0.23, filter: { type: 'lowpass', freq: 5200 } },
        ],
      },
      // 떠안기: 바구니에 토기 화분들이 달그락 쏟아짐 + 작고 따끔한 가시 '아야!'
      take: {
        name: 'take',
        duration: 0.56,
        layers: [
          // 토기 화분 달그락 3연타
          { type: 'osc', wave: 'triangle', freq: 620, freqEnd: 360, start: 0.00, dur: 0.11, gain: 0.34, attack: 0.002, release: 0.09, filter: { type: 'bandpass', freq: 820, q: 2.2 } },
          { type: 'osc', wave: 'triangle', freq: 520, freqEnd: 290, start: 0.085, dur: 0.12, gain: 0.32, attack: 0.002, release: 0.10, filter: { type: 'bandpass', freq: 720, q: 2.2 } },
          { type: 'osc', wave: 'sine', freq: 390, freqEnd: 185, start: 0.17, dur: 0.16, gain: 0.36, attack: 0.003, release: 0.14, filter: { type: 'lowpass', freq: 920 } },
          // 등나무 바구니 흔들림 노이즈
          { type: 'noise', color: 'brown', start: 0.01, dur: 0.34, gain: 0.30, attack: 0.01, release: 0.26, filter: { type: 'bandpass', freq: 680, freqEnd: 380, q: 1.4 } },
          // 작고 따끔한 선인장 가시 '아야!' 찔림
          { type: 'osc', wave: 'sawtooth', freq: 1780, freqEnd: 940, start: 0.27, dur: 0.11, gain: 0.20, attack: 0.002, release: 0.09, filter: { type: 'bandpass', freq: 2100, q: 3.0 } },
          { type: 'noise', color: 'white', start: 0.27, dur: 0.06, gain: 0.22, attack: 0.001, release: 0.05, filter: { type: 'highpass', freq: 4200 } },
        ],
      },
      // 승리: 햇살 온실 시장 경쾌한 상승 우쿨렐레 팡파르 (F4 → A4 → C5 → F5 → A5)
      win: {
        name: 'win',
        duration: 1.38,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(65), start: 0.00, dur: 0.38, gain: 0.34, attack: 0.005, release: 0.31, filter: { type: 'lowpass', freq: 2400, freqEnd: 1100 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0.10, dur: 0.38, gain: 0.36, attack: 0.005, release: 0.31, filter: { type: 'lowpass', freq: 2600, freqEnd: 1200 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(72), start: 0.20, dur: 0.44, gain: 0.38, attack: 0.005, release: 0.36 },
          { type: 'osc', wave: 'sine', freq: noteFreq(77), start: 0.32, dur: 0.54, gain: 0.40, attack: 0.005, release: 0.46 },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.44, dur: 0.90, gain: 0.44, attack: 0.007, release: 0.80 },
        ],
      },
      // 패배: 해 질 녘 온실 시장 잔잔한 하강 선율 (C5 → A4 → G4 → F4)
      lose: {
        name: 'lose',
        duration: 1.18,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(72), start: 0.00, dur: 0.34, gain: 0.32, attack: 0.010, release: 0.27, filter: { type: 'lowpass', freq: 1500 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0.20, dur: 0.34, gain: 0.30, attack: 0.010, release: 0.27, filter: { type: 'lowpass', freq: 1400 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(67), start: 0.40, dur: 0.36, gain: 0.30, attack: 0.012, release: 0.28 },
          { type: 'osc', wave: 'sine', freq: noteFreq(65), start: 0.62, dur: 0.52, gain: 0.34, attack: 0.014, release: 0.44 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 F 장조 따스한 온실 시장 루프 (음클래스 5, 7, 9, 10, 0, 2, 4 — F G A Bb C D E)
  // 화음 진행: Fmaj7 → Dm7 → Bbmaj7 → C6 → Fmaj7 → Am7 → Gm7 → C
  const BASS_NOTES = [
    [41, 48], // F2, C3
    [38, 45], // D2, A2
    [46, 41], // Bb2, F2
    [48, 43], // C3, G2
    [41, 48], // F2, C3
    [45, 40], // A2, E2
    [43, 50], // G2, D3
    [48, 43], // C3, G2
  ];

  // 경쾌한 우쿨렐레 코드 플럭: 각 마디 [박 오프셋, 길이, midi]
  const UKE_CHORDS = [
    [65, 69, 72, 76], // Fmaj7
    [62, 65, 69, 72], // Dm7
    [58, 62, 65, 69], // Bbmaj7
    [60, 64, 67, 69], // C6
    [65, 69, 72, 76], // Fmaj7
    [64, 67, 69, 72], // Am7
    [62, 65, 67, 70], // Gm7
    [60, 64, 67, 72], // C
  ];

  // 우쿨렐레 스트럼/플럭 리듬: [박 오프셋, 길이, 코드 내 인덱스, gain]
  const UKE_PATTERN = [
    [0.0, 0.45, 0, 0.30], [0.0, 0.45, 2, 0.24],
    [0.5, 0.42, 1, 0.22],
    [1.0, 0.45, 3, 0.28], [1.5, 0.42, 2, 0.24],
    [2.0, 0.45, 0, 0.28], [2.5, 0.42, 1, 0.22],
    [3.0, 0.45, 3, 0.27], [3.5, 0.42, 2, 0.21],
  ];

  // 따스한 어쿠스틱 기타 선율: [시작 박, 길이 박, midi]
  const GUITAR_MELODY = [
    [[0.0, 0.9, 72], [1.0, 0.9, 77], [2.0, 0.85, 76], [3.0, 0.9, 74]],
    [[0.0, 1.3, 72], [1.5, 0.9, 69], [2.5, 1.3, 65]],
    [[0.0, 0.9, 67], [1.0, 0.9, 69], [2.0, 0.9, 70], [3.0, 0.9, 74]],
    [[0.0, 1.4, 72], [2.0, 1.5, 67]],
    [[0.0, 0.9, 77], [1.0, 0.9, 81], [2.0, 0.85, 79], [3.0, 0.9, 77]],
    [[0.0, 1.3, 76], [1.5, 0.9, 72], [2.5, 1.3, 69]],
    [[0.0, 0.9, 70], [1.0, 0.9, 74], [2.0, 0.9, 72], [3.0, 0.9, 69]],
    [[0.0, 1.4, 72], [2.0, 1.6, 69]],
  ];

  // 부드러운 온실 쉐이커 (8분음표, 2·4박 살짝 강조): [박 오프셋, 길이, gain]
  const SHAKER_PATTERN = [
    [0.0, 0.14, 0.12], [0.5, 0.12, 0.08],
    [1.0, 0.16, 0.18], [1.5, 0.12, 0.09],
    [2.0, 0.14, 0.13], [2.5, 0.12, 0.08],
    [3.0, 0.16, 0.18], [3.5, 0.12, 0.09],
  ];

  const VOICE_ORDER = { bass: 0, ukulele: 1, guitar: 2, shaker: 3 };

  const buildMusic = ({ bars = 8, bpm = 104 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;

      // 따스한 어쿠스틱 베이스 (1박, 3박)
      const [b1, b2] = BASS_NOTES[k];
      add(start, Math.min(beat * 1.75, lengthSec - start), 'bass', 0.30, { midi: b1 });
      const tB2 = start + 2 * beat;
      if (tB2 < lengthSec) {
        add(tB2, Math.min(beat * 1.75, lengthSec - tB2), 'bass', 0.25, { midi: b2 });
      }

      // 경쾌한 우쿨렐레 플럭
      const chord = UKE_CHORDS[k];
      UKE_PATTERN.forEach(([off, len, idx, g]) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.95, lengthSec - t);
        if (dur > 0) add(t, dur, 'ukulele', g, { midi: chord[idx] });
      });

      // 따스한 어쿠스틱 기타 선율
      GUITAR_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.94, lengthSec - t);
        if (dur > 0) add(t, dur, 'guitar', idx === 0 ? 0.38 : 0.32, { midi });
      });

      // 부드러운 쉐이커 리듬
      SHAKER_PATTERN.forEach(([off, len, g]) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat, lengthSec - t);
        if (dur > 0) add(t, dur, 'shaker', g, {});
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
