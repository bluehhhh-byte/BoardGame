/* 물빛 정원 (Koi Garden) 오디오 코어 — 순수 데이터(효과음 6종 레시피 + 낮 연못 5음계 고토·물방울 루프).
 * UMD: 브라우저 전역 KoiAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KoiAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'swim', 'ripple', 'blocked', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 잉어·버튼 선택: 부드러운 물방울 톡 소리
      pick: {
        name: 'pick',
        duration: 0.13,
        layers: [
          { type: 'osc', wave: 'sine', freq: 440, freqEnd: 780, start: 0, dur: 0.085, gain: 0.42, attack: 0.003, release: 0.068 },
          { type: 'noise', color: 'white', start: 0, dur: 0.055, gain: 0.2, attack: 0.002, release: 0.044, filter: { type: 'bandpass', freq: 2200, freqEnd: 1500, q: 2.2 } },
        ],
      },
      // 잉어 헤엄 이동: 미끄러지는 물결 스침 + 부드러운 수면 흐름
      swim: {
        name: 'swim',
        duration: 0.36,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.3, gain: 0.34, attack: 0.035, release: 0.22, filter: { type: 'bandpass', freq: 720, freqEnd: 1680, q: 1.6 } },
          { type: 'noise', color: 'brown', start: 0.015, dur: 0.28, gain: 0.26, attack: 0.03, release: 0.2, filter: { type: 'lowpass', freq: 620, freqEnd: 340 } },
          { type: 'osc', wave: 'sine', freq: 310, freqEnd: 490, start: 0.01, dur: 0.24, gain: 0.24, attack: 0.02, release: 0.19 },
        ],
      },
      // 물결 사용: 퍼져 나가는 물빛 파문 차임 (G5 → B5 → D6 + 물결 잔향)
      ripple: {
        name: 'ripple',
        duration: 0.68,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.22, gain: 0.22, attack: 0.015, release: 0.18, filter: { type: 'bandpass', freq: 1200, freqEnd: 2600, q: 2.0 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(79), freqEnd: noteFreq(79) * 1.015, start: 0, dur: 0.52, gain: 0.44, attack: 0.006, release: 0.44 },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.075, dur: 0.48, gain: 0.36, attack: 0.008, release: 0.4 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.155, dur: 0.48, gain: 0.3, attack: 0.008, release: 0.4 },
        ],
      },
      // 막힘(제자리): 둔하고 먹먹한 돌·대나무 부딪힘
      blocked: {
        name: 'blocked',
        duration: 0.32,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 210, freqEnd: 98, start: 0, dur: 0.22, gain: 0.46, attack: 0.004, release: 0.18, filter: { type: 'lowpass', freq: 480 } },
          { type: 'osc', wave: 'sine', freq: 145, freqEnd: 82, start: 0.01, dur: 0.26, gain: 0.42, attack: 0.006, release: 0.22 },
          { type: 'noise', color: 'brown', start: 0, dur: 0.14, gain: 0.32, attack: 0.003, release: 0.11, filter: { type: 'lowpass', freq: 360 } },
        ],
      },
      // 승리: 밝은 대나무·고토풍 G 장조 5음계 상승 아르페지오 (G5 → A5 → B5 → D6 → G6)
      win: {
        name: 'win',
        duration: 1.42,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(79), start: 0, dur: 0.42, gain: 0.4, attack: 0.005, release: 0.34, filter: { type: 'lowpass', freq: 2800, freqEnd: 1100 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(81), start: 0.11, dur: 0.42, gain: 0.42, attack: 0.005, release: 0.34, filter: { type: 'lowpass', freq: 3000, freqEnd: 1200 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(83), start: 0.22, dur: 0.46, gain: 0.44, attack: 0.005, release: 0.38, filter: { type: 'lowpass', freq: 3200, freqEnd: 1300 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.34, dur: 0.56, gain: 0.48, attack: 0.006, release: 0.46 },
          { type: 'osc', wave: 'sine', freq: noteFreq(91), start: 0.48, dur: 0.9, gain: 0.54, attack: 0.008, release: 0.78 },
        ],
      },
      // 패배: 잔잔히 가라앉는 4음 하강 (D5 → B4 → A4 → G4)
      lose: {
        name: 'lose',
        duration: 1.24,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0, dur: 0.36, gain: 0.38, attack: 0.012, release: 0.28, filter: { type: 'lowpass', freq: 1600 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(71), start: 0.21, dur: 0.36, gain: 0.36, attack: 0.012, release: 0.28, filter: { type: 'lowpass', freq: 1450 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(69), start: 0.42, dur: 0.38, gain: 0.35, attack: 0.012, release: 0.3 },
          { type: 'osc', wave: 'sine', freq: noteFreq(67), start: 0.64, dur: 0.56, gain: 0.4, attack: 0.015, release: 0.46 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 G 장조 5음계(G A B D E — 음클래스 7, 9, 11, 2, 4) 낮 정원 연못 앰비언트 루프
  const BASS_NOTES = [
    [43, 50], // G2, D3
    [40, 47], // E2, B2
    [45, 52], // A2, E3
    [38, 45], // D2, A2
    [43, 50], // G2, D3
    [47, 50], // B2, D3
    [40, 47], // E2, B2
    [43, 50], // G2, D3
  ];
  const PAD_CHORDS = [
    [55, 59, 62], // G3 B3 D4
    [52, 59, 64], // E3 B3 E4
    [57, 62, 64], // A3 D4 E4
    [50, 57, 62], // D3 A3 D4
    [55, 62, 67], // G3 D4 G4
    [59, 62, 67], // B3 D4 G4
    [52, 55, 64], // E3 G3 E4
    [55, 59, 62], // G3 B3 D4
  ];
  // 부드러운 고토풍 5음계 뜯는 현: [시작 박, 길이 박, midi]
  const KOTO_PLUCKS = [
    [[0, 0.9, 67], [1, 0.75, 71], [2, 1.0, 74], [3, 0.85, 79]],
    [[0, 1.0, 76], [1.5, 0.75, 74], [2.5, 0.9, 71], [3.5, 0.45, 67]],
    [[0, 0.9, 69], [1, 0.75, 71], [2, 1.0, 76], [3, 0.85, 74]],
    [[0, 1.1, 74], [1.5, 0.8, 71], [2.5, 1.2, 69]],
    [[0, 0.9, 71], [1, 0.75, 74], [2, 1.0, 79], [3, 0.85, 81]],
    [[0, 1.0, 83], [1.5, 0.75, 79], [2.5, 0.9, 76], [3.5, 0.45, 74]],
    [[0, 0.9, 76], [1, 0.75, 74], [2, 1.0, 71], [3, 0.85, 69]],
    [[0, 1.2, 71], [1.5, 0.8, 69], [2.5, 1.3, 67]],
  ];
  // 연못 물방울 반짝임: [시작 박, 길이 박, midi]
  const WATER_DROPS = [
    [[0.5, 0.35, 86], [2.5, 0.35, 91]],
    [[1.0, 0.35, 83], [3.0, 0.35, 88]],
    [[0.5, 0.35, 81], [2.5, 0.35, 86]],
    [[1.0, 0.35, 86], [3.25, 0.35, 79]],
    [[0.5, 0.35, 91], [2.5, 0.35, 86]],
    [[1.0, 0.35, 88], [3.0, 0.35, 83]],
    [[0.5, 0.35, 83], [2.5, 0.35, 79]],
    [[1.5, 0.4, 91]],
  ];
  const VOICE_ORDER = { bass: 0, pad: 1, koto: 2, drop: 3 };

  const buildMusic = ({ bars = 8, bpm = 72 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;

      // 잔잔한 연못 저음: 1박과 3박
      const [b1, b2] = BASS_NOTES[k];
      add(start, Math.min(beat * 1.9, lengthSec - start), 'bass', 0.44, { midi: b1 });
      const tB2 = start + 2 * beat;
      add(tB2, Math.min(beat * 1.85, lengthSec - tB2), 'bass', 0.36, { midi: b2 });

      // 햇살 비치는 낮 연못 패드: 한 마디 지속
      PAD_CHORDS[k].forEach((midi) => {
        add(start, Math.min(4 * beat * 0.95, lengthSec - start), 'pad', 0.2, { midi });
      });

      // 고토풍 5음계 플럭
      KOTO_PLUCKS[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.95, lengthSec - t);
        if (dur > 0) add(t, dur, 'koto', idx === 0 ? 0.56 : 0.44, { midi });
      });

      // 맑은 물방울 떨어지는 소리
      WATER_DROPS[k].forEach(([off, len, midi]) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat, lengthSec - t);
        if (dur > 0) add(t, dur, 'drop', 0.3, { midi });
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
