(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AzulAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'tick', 'pick', 'place', 'floor', 'score', 'roundEnd', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 가벼운 도자기 UI 탭
      tick: {
        name: 'tick',
        duration: 0.08,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 1200, freqEnd: 880, start: 0, dur: 0.055, gain: 0.4, attack: 0.002, release: 0.04 },
          { type: 'noise', color: 'white', start: 0, dur: 0.025, gain: 0.18, attack: 0.001, release: 0.02, filter: { type: 'highpass', freq: 3200 } },
        ],
      },
      // 타일 집기 달그락: 유약 도자기 타일이 맞부딪히는 맑은 3연타 클릭
      pick: {
        name: 'pick',
        duration: 0.24,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.035, gain: 0.42, attack: 0.001, release: 0.028, filter: { type: 'bandpass', freq: 3600, q: 3.0 } },
          { type: 'osc', wave: 'sine', freq: 2450, freqEnd: 2150, start: 0, dur: 0.07, gain: 0.45, attack: 0.002, release: 0.055 },
          { type: 'osc', wave: 'triangle', freq: 3120, freqEnd: 2840, start: 0.055, dur: 0.08, gain: 0.38, attack: 0.002, release: 0.065 },
          { type: 'noise', color: 'white', start: 0.06, dur: 0.03, gain: 0.32, attack: 0.001, release: 0.024, filter: { type: 'bandpass', freq: 4100, q: 2.8 } },
          { type: 'osc', wave: 'sine', freq: 2780, freqEnd: 2520, start: 0.115, dur: 0.09, gain: 0.34, attack: 0.002, release: 0.075 },
        ],
      },
      // 도자기 놓기: 묵직한 안착감 + 유약 공명
      place: {
        name: 'place',
        duration: 0.24,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 340, freqEnd: 155, start: 0, dur: 0.12, gain: 0.72, attack: 0.002, release: 0.09, filter: { type: 'lowpass', freq: 900 } },
          { type: 'osc', wave: 'sine', freq: 1680, freqEnd: 1420, start: 0.004, dur: 0.11, gain: 0.36, attack: 0.002, release: 0.09 },
          { type: 'noise', color: 'white', start: 0, dur: 0.04, gain: 0.38, attack: 0.001, release: 0.032, filter: { type: 'bandpass', freq: 2200, q: 2.2 } },
        ],
      },
      // 바닥 낙하 깨지는 소리: 충격 + 고역 파열 잡음 + 파편 튕김
      floor: {
        name: 'floor',
        duration: 0.48,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 210, freqEnd: 72, start: 0, dur: 0.15, gain: 0.65, attack: 0.002, release: 0.12, filter: { type: 'lowpass', freq: 600 } },
          { type: 'noise', color: 'white', start: 0, dur: 0.2, gain: 0.72, attack: 0.002, release: 0.16, filter: { type: 'highpass', freq: 2400 } },
          { type: 'osc', wave: 'sine', freq: 1960, freqEnd: 1480, start: 0.045, dur: 0.14, gain: 0.32, attack: 0.002, release: 0.12 },
          { type: 'noise', color: 'white', start: 0.09, dur: 0.25, gain: 0.42, attack: 0.003, release: 0.2, filter: { type: 'bandpass', freq: 4200, freqEnd: 1800, q: 2.0 } },
          { type: 'osc', wave: 'triangle', freq: 2880, freqEnd: 2050, start: 0.14, dur: 0.18, gain: 0.24, attack: 0.002, release: 0.15 },
        ],
      },
      // 점수 획득: 맑게 올라가는 도자기 2음 차임
      score: {
        name: 'score',
        duration: 0.38,
        layers: [
          { type: 'osc', wave: 'sine', freq: noteFreq(76), start: 0, dur: 0.2, gain: 0.48, attack: 0.004, release: 0.16 },
          { type: 'osc', wave: 'triangle', freq: noteFreq(83), start: 0.09, dur: 0.26, gain: 0.44, attack: 0.004, release: 0.21, filter: { type: 'lowpass', freq: 3400 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(88), start: 0.16, dur: 0.2, gain: 0.26, attack: 0.004, release: 0.16 },
        ],
      },
      // 라운드 종료: 따뜻한 3음 종지 아르페지오
      roundEnd: {
        name: 'roundEnd',
        duration: 0.75,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0, dur: 0.38, gain: 0.45, attack: 0.008, release: 0.3, filter: { type: 'lowpass', freq: 2400 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(78), start: 0.14, dur: 0.42, gain: 0.45, attack: 0.008, release: 0.32, filter: { type: 'lowpass', freq: 2600 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.28, dur: 0.45, gain: 0.48, attack: 0.008, release: 0.35 },
        ],
      },
      // 승리: 밝게 상승하는 포르투갈 기타/차임 4음 아르페지오
      win: {
        name: 'win',
        duration: 1.2,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0, dur: 0.42, gain: 0.46, attack: 0.008, release: 0.32, filter: { type: 'lowpass', freq: 2600 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(78), start: 0.14, dur: 0.45, gain: 0.48, attack: 0.008, release: 0.34, filter: { type: 'lowpass', freq: 2800 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.28, dur: 0.5, gain: 0.5, attack: 0.008, release: 0.38 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.44, dur: 0.72, gain: 0.55, attack: 0.01, release: 0.58 },
        ],
      },
      // 패배: 잔잔히 하강하는 파두풍 4음 종지
      lose: {
        name: 'lose',
        duration: 1.15,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(81), start: 0, dur: 0.36, gain: 0.44, attack: 0.01, release: 0.28, filter: { type: 'lowpass', freq: 2000 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(79), start: 0.2, dur: 0.36, gain: 0.42, attack: 0.01, release: 0.28, filter: { type: 'lowpass', freq: 1800 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(77), start: 0.4, dur: 0.36, gain: 0.4, attack: 0.01, release: 0.28 },
          { type: 'osc', wave: 'sine', freq: noteFreq(74), start: 0.62, dur: 0.52, gain: 0.44, attack: 0.012, release: 0.42 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 D 자연단음계 포르투갈 기타(파두풍) 루프: Dm | C | Bb | Am | Dm | Gm | C | Dm
  const CHORD_ROOTS = [38, 36, 34, 33, 38, 31, 36, 38]; // D2 C2 Bb1 A1 D2 G1 C2 D2
  const ARP_CHORDS = [
    [50, 57, 62, 65, 69, 65, 62, 57], // Dm
    [48, 55, 60, 64, 67, 64, 60, 55], // C
    [46, 53, 58, 62, 65, 62, 58, 53], // Bb
    [45, 52, 57, 60, 64, 60, 57, 52], // Am
    [50, 57, 62, 65, 69, 65, 62, 57], // Dm
    [43, 50, 55, 58, 62, 58, 55, 50], // Gm
    [48, 55, 60, 64, 67, 64, 60, 55], // C
    [50, 57, 62, 65, 69, 65, 62, 57], // Dm
  ];
  const PAD_TONES = [
    [62, 65], [60, 64], [58, 62], [57, 60],
    [62, 69], [55, 58], [60, 67], [62, 65],
  ];
  // 선율: [시작 박, 길이 박, midi] — 모두 D 자연단음계(D E F G A Bb C)
  const MELODY = [
    [[0, 1.5, 74], [1.5, 0.5, 76], [2, 1, 77], [3, 1, 74]],
    [[0, 1.5, 72], [1.5, 0.5, 74], [2, 1, 76], [3, 1, 72]],
    [[0, 1.5, 70], [1.5, 0.5, 72], [2, 1, 74], [3, 1, 70]],
    [[0, 2, 69], [2, 1, 72], [3, 1, 69]],
    [[0, 1, 74], [1, 1, 77], [2, 1, 81], [3, 1, 79]],
    [[0, 1.5, 77], [1.5, 0.5, 76], [2, 1, 74], [3, 1, 70]],
    [[0, 1.5, 72], [1.5, 0.5, 74], [2, 1, 76], [3, 1, 79]],
    [[0, 1, 77], [1, 1, 76], [2, 2, 74]],
  ];
  const VOICE_ORDER = { bass: 0, pad: 1, arp: 2, lead: 3 };

  const buildMusic = ({ bars = 8, bpm = 76 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;
      const root = CHORD_ROOTS[k];

      // 잔잔한 어쿠스틱 베이스: 1박 근음, 3박 5도
      add(start, beat * 1.85, 'bass', 0.72, { midi: root });
      add(start + 2 * beat, beat * 1.85, 'bass', 0.56, { midi: root + 7 });

      // 따뜻한 패드: 한 마디 지속
      PAD_TONES[k].forEach((midi) => add(start, 4 * beat * 0.98, 'pad', 0.25, { midi }));

      // 포르투갈 기타 8분음표 아르페지오
      ARP_CHORDS[k].forEach((midi, idx) => {
        const accent = idx === 0 ? 0.62 : idx === 4 ? 0.54 : 0.42;
        const t = start + idx * (beat / 2);
        add(t, Math.min(beat * 0.72, lengthSec - t), 'arp', accent, { midi });
      });

      // 잔잔한 선율
      MELODY[k].forEach(([off, len, midi]) => {
        add(start + off * beat, len * beat * 0.9, 'lead', off === 0 ? 0.72 : 0.6, { midi });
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
