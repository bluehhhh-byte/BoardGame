/* 가로등 골목 (Gaslight Lane) 오디오 코어 — 순수 데이터(효과음 7종 레시피 + 옛 골목 저녁 3/4 아코디언·뮤제트 왈츠 루프).
 * UMD: 브라우저 전역 GaslightAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GaslightAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'rotate', 'place', 'lamp', 'pass', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 조각 고르기: 부드러운 도면 종이 탭
      pick: {
        name: 'pick',
        duration: 0.12,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.068, gain: 0.22, attack: 0.006, release: 0.052, filter: { type: 'bandpass', freq: 1450, freqEnd: 2450, q: 1.9 } },
          { type: 'osc', wave: 'triangle', freq: 470, freqEnd: 330, start: 0.004, dur: 0.062, gain: 0.16, attack: 0.002, release: 0.052, filter: { type: 'lowpass', freq: 1200 } },
          { type: 'noise', color: 'brown', start: 0, dur: 0.048, gain: 0.14, attack: 0.004, release: 0.038, filter: { type: 'lowpass', freq: 620 } },
        ],
      },
      // 조각 돌리기·뒤집기: 작고 경쾌한 나무 클릭
      rotate: {
        name: 'rotate',
        duration: 0.10,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 860, freqEnd: 410, start: 0, dur: 0.045, gain: 0.28, attack: 0.001, release: 0.038, filter: { type: 'bandpass', freq: 1380, q: 2.2 } },
          { type: 'osc', wave: 'sine', freq: 1520, freqEnd: 980, start: 0.002, dur: 0.036, gain: 0.15, attack: 0.001, release: 0.030 },
          { type: 'noise', color: 'white', start: 0, dur: 0.028, gain: 0.18, attack: 0.001, release: 0.022, filter: { type: 'bandpass', freq: 2100, q: 2.5 } },
        ],
      },
      // 건물 놓기: 기와 지붕을 포석 위에 내려놓는 묵직한 나무 덩크 + 기와 울림
      place: {
        name: 'place',
        duration: 0.28,
        layers: [
          // 바닥 나무/포석 둔탁한 덩크
          { type: 'osc', wave: 'sine', freq: 156, freqEnd: 68, start: 0, dur: 0.16, gain: 0.42, attack: 0.003, release: 0.14, filter: { type: 'lowpass', freq: 420 } },
          { type: 'osc', wave: 'triangle', freq: 290, freqEnd: 135, start: 0.004, dur: 0.11, gain: 0.26, attack: 0.002, release: 0.095, filter: { type: 'lowpass', freq: 820 } },
          { type: 'noise', color: 'brown', start: 0, dur: 0.11, gain: 0.30, attack: 0.004, release: 0.088, filter: { type: 'bandpass', freq: 540, freqEnd: 290, q: 1.4 } },
          // 기와가 살짝 자리 잡는 2차 찰칵 울림
          { type: 'osc', wave: 'triangle', freq: 980, freqEnd: 690, start: 0.036, dur: 0.075, gain: 0.14, attack: 0.002, release: 0.064, filter: { type: 'bandpass', freq: 1120, q: 2.0 } },
        ],
      },
      // 가로등 점화: 가스등이 보오- 켜지는 부드러운 점화음(whoomp) + 따뜻한 불빛 차임
      lamp: {
        name: 'lamp',
        duration: 0.72,
        layers: [
          // 부드러운 가스 점화 whoomp
          { type: 'noise', color: 'brown', start: 0, dur: 0.30, gain: 0.36, attack: 0.048, release: 0.18, filter: { type: 'bandpass', freq: 240, freqEnd: 780, q: 1.3 } },
          { type: 'osc', wave: 'sine', freq: 118, freqEnd: 74, start: 0.015, dur: 0.22, gain: 0.26, attack: 0.035, release: 0.15, filter: { type: 'lowpass', freq: 340 } },
          // 따뜻한 가로등 황금빛 차임 (E5 → A5 → C6 → E6)
          { type: 'osc', wave: 'sine', freq: noteFreq(76), start: 0.09, dur: 0.56, gain: 0.22, attack: 0.010, release: 0.50 },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.15, dur: 0.52, gain: 0.20, attack: 0.010, release: 0.46 },
          { type: 'osc', wave: 'triangle', freq: noteFreq(84), start: 0.21, dur: 0.46, gain: 0.14, attack: 0.010, release: 0.40, filter: { type: 'lowpass', freq: 2600 } },
        ],
      },
      // 쉬기: 조용하고 낮은 회중시계/나무 틱
      pass: {
        name: 'pass',
        duration: 0.14,
        layers: [
          { type: 'osc', wave: 'sine', freq: 245, freqEnd: 148, start: 0, dur: 0.095, gain: 0.20, attack: 0.004, release: 0.082, filter: { type: 'lowpass', freq: 620 } },
          { type: 'noise', color: 'brown', start: 0, dur: 0.055, gain: 0.14, attack: 0.004, release: 0.045, filter: { type: 'lowpass', freq: 520 } },
        ],
      },
      // 승리: 불빛 가득한 옛 골목의 따뜻한 상승 화음 팡파르 (C5 → E5 → G5 → A5 → C6)
      win: {
        name: 'win',
        duration: 1.48,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(72), start: 0, dur: 0.40, gain: 0.28, attack: 0.010, release: 0.32, filter: { type: 'lowpass', freq: 2200, freqEnd: 1200 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(76), start: 0.13, dur: 0.42, gain: 0.30, attack: 0.010, release: 0.34, filter: { type: 'lowpass', freq: 2400, freqEnd: 1300 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(79), start: 0.26, dur: 0.46, gain: 0.32, attack: 0.010, release: 0.38 },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.39, dur: 0.50, gain: 0.34, attack: 0.010, release: 0.42 },
          { type: 'osc', wave: 'sine', freq: noteFreq(84), start: 0.52, dur: 0.92, gain: 0.38, attack: 0.012, release: 0.82 },
        ],
      },
      // 패배: 저녁 안개 속으로 잔잔히 저무는 하강 선율 (E5 → D5 → C5 → A4)
      lose: {
        name: 'lose',
        duration: 1.32,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(76), start: 0, dur: 0.34, gain: 0.26, attack: 0.014, release: 0.26, filter: { type: 'lowpass', freq: 1450 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0.24, dur: 0.34, gain: 0.25, attack: 0.014, release: 0.26, filter: { type: 'lowpass', freq: 1350 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(72), start: 0.48, dur: 0.36, gain: 0.24, attack: 0.016, release: 0.28 },
          { type: 'osc', wave: 'sine', freq: noteFreq(69), start: 0.72, dur: 0.56, gain: 0.28, attack: 0.018, release: 0.46 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 16마디 A단조(자연+화성 단음계 G#) 3/4박자 옛 골목 저녁 아코디언·뮤제트 왈츠 루프
  // 음클래스: {0, 2, 4, 5, 7, 8, 9, 11} = C, D, E, F, G, G#, A, B
  // 진행: Am - Dm - G7 - C | F - Dm - E7 - Am | C - G - Am - Em | F - Dm - E7 - Am
  const BASS_ROOTS = [
    45, 50, 43, 48, // A2, D3, G2, C3
    41, 50, 40, 45, // F2, D3, E2, A2
    48, 43, 45, 40, // C3, G2, A2, E2
    41, 50, 40, 45, // F2, D3, E2, A2
  ];

  const WALTZ_CHORDS = [
    [60, 64, 69], // Am  (C4 E4 A4)
    [62, 65, 69], // Dm  (D4 F4 A4)
    [59, 62, 65], // G7  (B3 D4 F4)
    [60, 64, 67], // C   (C4 E4 G4)
    [60, 65, 69], // F   (C4 F4 A4)
    [62, 65, 69], // Dm  (D4 F4 A4)
    [59, 62, 68], // E7  (B3 D4 G#4)
    [60, 64, 69], // Am  (C4 E4 A4)
    [60, 64, 67], // C   (C4 E4 G4)
    [59, 62, 67], // G   (B3 D4 G4)
    [60, 64, 69], // Am  (C4 E4 A4)
    [59, 64, 67], // Em  (B3 E4 G4)
    [60, 65, 69], // F   (C4 F4 A4)
    [62, 65, 69], // Dm  (D4 F4 A4)
    [59, 62, 68], // E7  (B3 D4 G#4)
    [60, 64, 69], // Am  (C4 E4 A4)
  ];

  // 따뜻하고 향수 어린 오리지널 뮤제트 아코디언 주선율 (3/4박자): [시작 박(0..3), 길이 박, midi]
  const MUSETTE_MELODY = [
    [[0, 1.4, 76], [1.5, 0.45, 72], [2.0, 0.9, 69]],   // Am: E5 - C5 - A4
    [[0, 1.4, 74], [1.5, 0.45, 76], [2.0, 0.9, 77]],   // Dm: D5 - E5 - F5
    [[0, 1.4, 79], [1.5, 0.45, 77], [2.0, 0.9, 74]],   // G7: G5 - F5 - D5
    [[0, 2.5, 76]],                                     // C : E5~
    [[0, 1.4, 77], [1.5, 0.45, 76], [2.0, 0.9, 72]],   // F : F5 - E5 - C5
    [[0, 1.4, 74], [1.5, 0.45, 72], [2.0, 0.9, 69]],   // Dm: D5 - C5 - A4
    [[0, 1.4, 71], [1.5, 0.45, 74], [2.0, 0.9, 76]],   // E7: B4 - D5 - E5
    [[0, 2.2, 72], [2.4, 0.55, 71]],                   // Am: C5~ - B4
    [[0, 1.4, 79], [1.5, 0.45, 76], [2.0, 0.9, 72]],   // C : G5 - E5 - C5
    [[0, 1.4, 74], [1.5, 0.45, 76], [2.0, 0.9, 79]],   // G : D5 - E5 - G5
    [[0, 1.4, 81], [1.5, 0.45, 79], [2.0, 0.9, 76]],   // Am: A5 - G5 - E5
    [[0, 1.85, 71], [2.0, 0.9, 76]],                   // Em: B4~ - E5
    [[0, 1.4, 77], [1.5, 0.45, 76], [2.0, 0.9, 74]],   // F : F5 - E5 - D5
    [[0, 1.4, 72], [1.5, 0.45, 74], [2.0, 0.9, 77]],   // Dm: C5 - D5 - F5
    [[0, 1.4, 76], [1.5, 0.45, 71], [2.0, 0.9, 68]],   // E7: E5 - B4 - G#4
    [[0, 2.6, 69]],                                     // Am: A4~
  ];

  // 3/4 왈츠 은은한 브러시/발걸음 리듬: [시작 박, 길이 박, kind, gain]
  const BRUSH_PATTERN = [
    [0, 0.16, 'tap', 0.11],
    [1.0, 0.24, 'swish', 0.14],
    [2.0, 0.22, 'swish', 0.12],
  ];

  const VOICE_ORDER = { pad: 0, bass: 1, chord: 2, brush: 3, musette: 4 };

  const buildMusic = ({ bars = 16, bpm = 104 } = {}) => {
    const beatsPerBar = 3;
    const beat = 60 / bpm;
    const lengthSec = bars * beatsPerBar * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * beatsPerBar * beat;
      const k = bar % 16;
      const rootMidi = BASS_ROOTS[k];
      const chord = WALTZ_CHORDS[k];

      // 은은한 저녁 가로등 패드 (마디 전체를 감싸는 저음+5도)
      const padDur = Math.min(beatsPerBar * beat * 0.96, lengthSec - start);
      if (padDur > 0) {
        add(start, padDur, 'pad', 0.09, { midi: rootMidi + 12 });
        add(start, padDur, 'pad', 0.07, { midi: chord[1] });
      }

      // 아코디언 왼손 베이스 (1박: 쿵)
      add(start, Math.min(beat * 0.95, lengthSec - start), 'bass', 0.28, { midi: rootMidi });

      // 아코디언 왼손 왈츠 반주 화음 (2박·3박: 짝-짝)
      for (const beatOff of [1, 2]) {
        const t = start + beatOff * beat;
        const dur = Math.min(beat * (beatOff === 1 ? 0.66 : 0.60), lengthSec - t);
        if (dur > 0) {
          const g = beatOff === 1 ? 0.17 : 0.14;
          chord.forEach((midi) => add(t, dur, 'chord', g, { midi }));
        }
      }

      // 뮤제트 아코디언 주선율
      MUSETTE_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.94, lengthSec - t);
        if (dur > 0) add(t, dur, 'musette', idx === 0 ? 0.36 : 0.30, { midi });
      });

      // 은은한 왈츠 브러시 리듬
      BRUSH_PATTERN.forEach(([off, len, kind, gain]) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat, lengthSec - t);
        if (dur > 0) add(t, dur, 'brush', gain, { kind });
      });
    }

    events.sort((x, y) => (x.t - y.t) || (VOICE_ORDER[x.voice] - VOICE_ORDER[y.voice]));
    return { bpm, beatsPerBar, timeSignature: '3/4', beat, lengthSec, events };
  };

  return {
    noteFreq,
    SFX_NAMES,
    sfxRecipe,
    buildMusic,
  };
}));
