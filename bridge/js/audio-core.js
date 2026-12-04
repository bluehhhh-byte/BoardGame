/* 구름다리 마을 (Cloud Bridges) 오디오 코어 — 순수 데이터(효과음 9종 레시피 + 산속 아침 G펜타토닉 배경 음악 루프).
 * UMD: 브라우저 전역 BridgeAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BridgeAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  // NOTE: 'lose'는 마을 장악 상실, 'defeat'는 게임 패배
  const SFX_NAMES = [
    'pick', 'build', 'cut', 'claim', 'lose', 'take', 'score', 'win', 'defeat',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 카드 고르기: 가벼운 종이 카드 튕김 (light card flick)
      pick: {
        name: 'pick',
        duration: 0.10,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.042, gain: 0.18, attack: 0.002, release: 0.032, filter: { type: 'bandpass', freq: 2300, freqEnd: 1350, q: 2.0 } },
          { type: 'osc', wave: 'triangle', freq: 920, freqEnd: 520, start: 0, dur: 0.048, gain: 0.20, attack: 0.002, release: 0.040, filter: { type: 'lowpass', freq: 2200 } },
          { type: 'osc', wave: 'sine', freq: 1560, freqEnd: 1080, start: 0.004, dur: 0.034, gain: 0.10, attack: 0.002, release: 0.028 },
        ],
      },
      // 다리 놓기: 팽팽하게 당겨진 출렁다리 — 밧줄 삐걱임 + 나무 판자 툭툭 (wooden plank knock + rope creak)
      build: {
        name: 'build',
        duration: 0.34,
        layers: [
          // 팽팽히 당겨지는 밧줄 삐걱임
          { type: 'osc', wave: 'sawtooth', freq: 210, freqEnd: 345, start: 0, dur: 0.15, gain: 0.16, attack: 0.014, release: 0.10, filter: { type: 'bandpass', freq: 640, freqEnd: 1160, q: 3.2 } },
          { type: 'noise', color: 'brown', start: 0.005, dur: 0.14, gain: 0.20, attack: 0.012, release: 0.095, filter: { type: 'bandpass', freq: 760, freqEnd: 1240, q: 2.0 } },
          // 나무 판자 툭! 안착
          { type: 'osc', wave: 'sine', freq: 196, freqEnd: 92, start: 0.095, dur: 0.16, gain: 0.36, attack: 0.003, release: 0.14, filter: { type: 'lowpass', freq: 520 } },
          { type: 'osc', wave: 'triangle', freq: 470, freqEnd: 260, start: 0.10, dur: 0.10, gain: 0.24, attack: 0.002, release: 0.085, filter: { type: 'bandpass', freq: 940, q: 1.6 } },
          // 여운 나무 울림
          { type: 'osc', wave: 'triangle', freq: 380, freqEnd: 230, start: 0.19, dur: 0.09, gain: 0.13, attack: 0.002, release: 0.075, filter: { type: 'lowpass', freq: 860 } },
        ],
      },
      // 다리 끊기: 밧줄 툭 끊어짐 + 아래로 떨어지는 나무 판자들 (rope snap + planks falling)
      cut: {
        name: 'cut',
        duration: 0.50,
        layers: [
          // 팽팽한 밧줄이 끊어지는 날카로운 스냅
          { type: 'noise', color: 'white', start: 0, dur: 0.065, gain: 0.34, attack: 0.001, release: 0.052, filter: { type: 'bandpass', freq: 3100, freqEnd: 980, q: 1.8 } },
          { type: 'osc', wave: 'sawtooth', freq: 690, freqEnd: 145, start: 0, dur: 0.095, gain: 0.26, attack: 0.001, release: 0.082, filter: { type: 'lowpass', freq: 1850, freqEnd: 420 } },
          // 떨어지며 부딪히는 나무 판자 3연타
          { type: 'osc', wave: 'triangle', freq: 440, freqEnd: 235, start: 0.11, dur: 0.09, gain: 0.24, attack: 0.002, release: 0.078, filter: { type: 'bandpass', freq: 820, q: 1.5 } },
          { type: 'noise', color: 'brown', start: 0.11, dur: 0.11, gain: 0.22, attack: 0.004, release: 0.09, filter: { type: 'lowpass', freq: 680, freqEnd: 320 } },
          { type: 'osc', wave: 'triangle', freq: 335, freqEnd: 175, start: 0.22, dur: 0.10, gain: 0.20, attack: 0.002, release: 0.085, filter: { type: 'lowpass', freq: 720 } },
          { type: 'osc', wave: 'sine', freq: 235, freqEnd: 112, start: 0.34, dur: 0.14, gain: 0.18, attack: 0.003, release: 0.12, filter: { type: 'lowpass', freq: 460 } },
        ],
      },
      // 마을 장악: 산악 뿔피리·작은 징 + 깃발 펄럭임 (mountain horn / small gong + flag flutter)
      claim: {
        name: 'claim',
        duration: 0.92,
        layers: [
          // 산바람에 깃발 펄럭임 2회
          { type: 'noise', color: 'white', start: 0, dur: 0.070, gain: 0.17, attack: 0.008, release: 0.048, filter: { type: 'bandpass', freq: 940, freqEnd: 1520, q: 1.7 } },
          { type: 'noise', color: 'white', start: 0.076, dur: 0.074, gain: 0.15, attack: 0.008, release: 0.052, filter: { type: 'bandpass', freq: 1180, freqEnd: 790, q: 1.8 } },
          // 산악 뿔피리 화음 (G4 + D5)
          { type: 'osc', wave: 'sawtooth', freq: noteFreq(67), start: 0.10, dur: 0.68, gain: 0.18, attack: 0.045, release: 0.42, filter: { type: 'lowpass', freq: 1150, freqEnd: 680 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0.11, dur: 0.70, gain: 0.24, attack: 0.035, release: 0.48, filter: { type: 'lowpass', freq: 1800 } },
          // 작은 산사 징(small gong) 기음 + 금속 배음
          { type: 'osc', wave: 'sine', freq: noteFreq(79), start: 0.13, dur: 0.76, gain: 0.28, attack: 0.003, release: 0.70 },
          { type: 'osc', wave: 'sine', freq: noteFreq(79) * 2.41, start: 0.13, dur: 0.36, gain: 0.11, attack: 0.002, release: 0.33 },
        ],
      },
      // 마을 장악 상실: 부드럽게 내려앉는 짧은 하강 톤 (soft descending tone)
      lose: {
        name: 'lose',
        duration: 0.44,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), freqEnd: noteFreq(67), start: 0, dur: 0.22, gain: 0.22, attack: 0.012, release: 0.17, filter: { type: 'lowpass', freq: 1280 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(64), freqEnd: noteFreq(62), start: 0.16, dur: 0.26, gain: 0.20, attack: 0.014, release: 0.21 },
        ],
      },
      // 카드 가져오기: 부드러운 카드 뽑기 스윽 소리 (card draw swish)
      take: {
        name: 'take',
        duration: 0.17,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.12, gain: 0.18, attack: 0.012, release: 0.085, filter: { type: 'bandpass', freq: 1080, freqEnd: 2550, q: 1.5 } },
          { type: 'noise', color: 'brown', start: 0.01, dur: 0.11, gain: 0.16, attack: 0.010, release: 0.080, filter: { type: 'bandpass', freq: 520, freqEnd: 960, q: 1.3 } },
          { type: 'osc', wave: 'sine', freq: 720, freqEnd: 560, start: 0.09, dur: 0.06, gain: 0.11, attack: 0.003, release: 0.048 },
        ],
      },
      // 점수 계산: 맑은 풍경(wind chime) 펜타토닉 아르페지오 (bright wind chime arpeggio)
      score: {
        name: 'score',
        duration: 1.02,
        layers: [
          { type: 'osc', wave: 'sine', freq: noteFreq(79), start: 0.00, dur: 0.44, gain: 0.22, attack: 0.003, release: 0.40 },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.09, dur: 0.44, gain: 0.22, attack: 0.003, release: 0.40 },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.18, dur: 0.46, gain: 0.23, attack: 0.003, release: 0.42 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.27, dur: 0.48, gain: 0.24, attack: 0.003, release: 0.44 },
          { type: 'osc', wave: 'sine', freq: noteFreq(88), start: 0.36, dur: 0.50, gain: 0.24, attack: 0.003, release: 0.46 },
          { type: 'osc', wave: 'sine', freq: noteFreq(91), start: 0.45, dur: 0.56, gain: 0.26, attack: 0.003, release: 0.52 },
        ],
      },
      // 게임 승리: 구름 위로 솟는 맑은 산마루 펜타토닉 상승 팡파르 (D5 → G5 → A5 → B5 → D6)
      win: {
        name: 'win',
        duration: 1.48,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0.00, dur: 0.36, gain: 0.26, attack: 0.012, release: 0.28, filter: { type: 'lowpass', freq: 2200, freqEnd: 1300 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(79), start: 0.13, dur: 0.38, gain: 0.28, attack: 0.012, release: 0.30, filter: { type: 'lowpass', freq: 2400, freqEnd: 1400 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.26, dur: 0.42, gain: 0.30, attack: 0.012, release: 0.34 },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.39, dur: 0.46, gain: 0.32, attack: 0.012, release: 0.38 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.52, dur: 0.92, gain: 0.36, attack: 0.014, release: 0.82 },
        ],
      },
      // 게임 패배: 안개 속 산봉우리로 저무는 잔잔한 하강 선율 (B4 → A4 → G4 → E4)
      defeat: {
        name: 'defeat',
        duration: 1.36,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(71), start: 0.00, dur: 0.34, gain: 0.25, attack: 0.014, release: 0.26, filter: { type: 'lowpass', freq: 1420 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0.25, dur: 0.34, gain: 0.24, attack: 0.014, release: 0.26, filter: { type: 'lowpass', freq: 1320 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(67), start: 0.50, dur: 0.36, gain: 0.23, attack: 0.016, release: 0.28 },
          { type: 'osc', wave: 'sine', freq: noteFreq(64), start: 0.75, dur: 0.58, gain: 0.26, attack: 0.018, release: 0.48 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 16마디 G 장조 펜타토닉(G, A, B, D, E — 음클래스 {2, 4, 7, 9, 11}) 4/4박자 산속 아침 루프
  // 열린 5도 구름 패드: [근음 midi, 상성 5도/화성음 midi]
  const PAD_CHORDS = [
    [55, 62], [52, 59], [55, 62], [50, 57], // G5, Em5, G5, D5
    [52, 59], [57, 64], [50, 57], [55, 62], // Em5, A5, D5, G5
    [59, 62], [52, 59], [50, 57], [55, 62], // Bm/D, Em5, D5, G5
    [52, 59], [57, 64], [50, 57], [55, 62], // Em5, A5, D5, G5
  ];

  // 부드럽게 뜯는 산악 치터(zither/가야금풍) 4박 아르페지오 패턴 (모두 G펜타토닉)
  const ZITHER_PATTERNS = [
    [55, 62, 67, 62], [52, 59, 64, 59], [55, 59, 67, 62], [50, 57, 62, 57],
    [52, 59, 67, 64], [57, 64, 69, 64], [50, 57, 62, 64], [55, 62, 67, 64],
    [59, 62, 67, 64], [52, 59, 64, 67], [50, 57, 62, 67], [55, 62, 67, 62],
    [52, 59, 64, 59], [57, 62, 64, 69], [50, 57, 62, 57], [55, 62, 67, 62],
  ];

  // 오리지널 산속 아침 목관 피리/팬파이프 주선율 (4/4박자): [시작박(0..4), 길이박, midi]
  const FLUTE_MELODY = [
    [[0.0, 1.4, 74], [1.5, 0.5, 76], [2.0, 1.8, 79]],                 // D5 - E5 - G5~
    [[0.0, 1.0, 76], [1.0, 1.0, 74], [2.0, 1.8, 71]],                 // E5 - D5 - B4~
    [[0.0, 1.0, 69], [1.0, 1.0, 71], [2.0, 1.8, 74]],                 // A4 - B4 - D5~
    [[0.0, 2.8, 69]],                                                  // A4~~~ (여백)
    [[0.0, 1.4, 71], [1.5, 0.5, 74], [2.0, 1.0, 76], [3.0, 0.9, 79]], // B4 - D5 - E5 - G5
    [[0.0, 1.4, 81], [1.5, 0.5, 79], [2.0, 1.8, 76]],                 // A5 - G5 - E5~
    [[0.0, 1.0, 74], [1.0, 1.0, 76], [2.0, 1.0, 74], [3.0, 0.9, 71]], // D5 - E5 - D5 - B4
    [[0.0, 3.1, 67]],                                                  // G4~~~
    [[0.0, 1.4, 79], [1.5, 0.5, 81], [2.0, 1.8, 83]],                 // G5 - A5 - B5~
    [[0.0, 1.0, 81], [1.0, 1.0, 79], [2.0, 1.8, 76]],                 // A5 - G5 - E5~
    [[0.0, 1.4, 74], [1.5, 0.5, 76], [2.0, 1.0, 79], [3.0, 0.9, 81]], // D5 - E5 - G5 - A5
    [[0.0, 2.8, 79]],                                                  // G5~~~ (여백)
    [[0.0, 1.0, 76], [1.0, 1.0, 79], [2.0, 1.0, 76], [3.0, 0.9, 74]], // E5 - G5 - E5 - D5
    [[0.0, 1.4, 71], [1.5, 0.5, 74], [2.0, 1.8, 76]],                 // B4 - D5 - E5~
    [[0.0, 1.0, 74], [1.0, 1.0, 71], [2.0, 1.8, 69]],                 // D5 - B4 - A4~
    [[0.0, 3.4, 67]],                                                  // G4~~~
  ];

  const VOICE_ORDER = { wind: 0, pad: 1, zither: 2, flute: 3 };

  const buildMusic = ({ bars = 16, bpm = 96 } = {}) => {
    const beatsPerBar = 4;
    const beat = 60 / bpm; // 4분음표 1박 (96bpm → 0.625s, 16마디 = 40.0s)
    const lengthSec = bars * beatsPerBar * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * beatsPerBar * beat;
      const k = bar % 16;

      // 가벼운 산바람 패드 (매 마디 잔잔하게 숨 쉬듯 스침)
      const wDur = Math.min(3.4 * beat, lengthSec - start);
      if (wDur > 0) {
        add(start, wDur, 'wind', k % 2 === 0 ? 0.08 : 0.06, { kind: k % 4 === 0 ? 'swell' : 'breeze' });
      }

      // 포근한 열린 5도 아침 안개 패드
      const [pLo, pHi] = PAD_CHORDS[k];
      const padDur = Math.min(beatsPerBar * beat * 0.96, lengthSec - start);
      if (padDur > 0) {
        add(start, padDur, 'pad', 0.13, { midi: pLo });
        add(start, padDur, 'pad', 0.10, { midi: pHi });
      }

      // 부드럽게 뜯는 치터(zither) 반주
      const zPat = ZITHER_PATTERNS[k];
      for (let b = 0; b < 4; b++) {
        const t = start + b * beat;
        const dur = Math.min(1.45 * beat, lengthSec - t);
        if (dur > 0) {
          add(t, dur, 'zither', b === 0 ? 0.24 : 0.18, { midi: zPat[b] });
        }
      }

      // 목관 피리/팬파이프 오리지널 주선율
      FLUTE_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.94, lengthSec - t);
        if (dur > 0) {
          add(t, dur, 'flute', idx === 0 ? 0.29 : 0.24, { midi });
        }
      });
    }

    events.sort((x, y) => (x.t - y.t) || (VOICE_ORDER[x.voice] - VOICE_ORDER[y.voice]));
    return { bpm, beatsPerBar, timeSignature: '4/4', scale: 'G-major-pentatonic', beat, lengthSec, events };
  };

  return {
    noteFreq,
    SFX_NAMES,
    sfxRecipe,
    buildMusic,
  };
}));
