(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RoseAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'tick', 'card', 'place', 'hero', 'draw', 'pass', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 가벼운 목재/양피지 UI 탭
      tick: {
        name: 'tick',
        duration: 0.08,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 920, freqEnd: 620, start: 0, dur: 0.048, gain: 0.42, attack: 0.002, release: 0.036 },
        ],
      },
      // 카드 내기: 양피지 쓸림 + 가벼운 탁자 안착
      card: {
        name: 'card',
        duration: 0.18,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.12, gain: 0.48, attack: 0.004, release: 0.085, filter: { type: 'bandpass', freq: 1400, freqEnd: 2600, q: 1.4 } },
          { type: 'osc', wave: 'triangle', freq: 260, freqEnd: 140, start: 0.04, dur: 0.07, gain: 0.45, attack: 0.002, release: 0.055, filter: { type: 'lowpass', freq: 700 } },
        ],
      },
      // 돌 놓기: 묵직한 장미 토큰 착지
      place: {
        name: 'place',
        duration: 0.24,
        layers: [
          { type: 'osc', wave: 'sine', freq: 170, freqEnd: 68, start: 0, dur: 0.15, gain: 0.78, attack: 0.002, release: 0.11 },
          { type: 'osc', wave: 'triangle', freq: 520, freqEnd: 240, start: 0, dur: 0.065, gain: 0.42, attack: 0.002, release: 0.05 },
          { type: 'noise', color: 'brown', start: 0, dur: 0.09, gain: 0.5, attack: 0.002, release: 0.07, filter: { type: 'lowpass', freq: 480 } },
        ],
      },
      // 영웅 카드(검 소리 / 토큰 뒤집기): 금속 검격 + 묵직한 뒤집기 충격
      hero: {
        name: 'hero',
        duration: 0.56,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.28, gain: 0.65, attack: 0.004, release: 0.22, filter: { type: 'bandpass', freq: 1800, freqEnd: 5200, q: 3.2 } },
          { type: 'osc', wave: 'sawtooth', freq: 1240, freqEnd: 1380, start: 0.03, dur: 0.32, gain: 0.32, attack: 0.004, release: 0.26, filter: { type: 'bandpass', freq: 2200, q: 2.5 } },
          { type: 'osc', wave: 'triangle', freq: 1890, freqEnd: 1720, start: 0.05, dur: 0.3, gain: 0.28, attack: 0.004, release: 0.24 },
          { type: 'osc', wave: 'sine', freq: 195, freqEnd: 72, start: 0.22, dur: 0.18, gain: 0.72, attack: 0.003, release: 0.14 },
          { type: 'noise', color: 'brown', start: 0.22, dur: 0.12, gain: 0.42, attack: 0.002, release: 0.09, filter: { type: 'lowpass', freq: 600 } },
        ],
      },
      // 카드 뽑기: 올라가는 양피지 쓸림 + 경쾌한 확인음
      draw: {
        name: 'draw',
        duration: 0.22,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.15, gain: 0.42, attack: 0.005, release: 0.11, filter: { type: 'bandpass', freq: 950, freqEnd: 2300, q: 1.3 } },
          { type: 'osc', wave: 'sine', freq: 380, freqEnd: 540, start: 0.04, dur: 0.14, gain: 0.38, attack: 0.005, release: 0.11 },
        ],
      },
      // 패스: 나지막이 내려가는 2음 뿔피리/목관 신호
      pass: {
        name: 'pass',
        duration: 0.36,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(64), start: 0, dur: 0.18, gain: 0.42, attack: 0.008, release: 0.12, filter: { type: 'lowpass', freq: 1200 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(59), start: 0.14, dur: 0.21, gain: 0.38, attack: 0.008, release: 0.15, filter: { type: 'lowpass', freq: 1000 } },
        ],
      },
      // 승리: 중세 왕실 팡파르(상승하는 4음 트럼펫/혼 화음)
      win: {
        name: 'win',
        duration: 1.25,
        layers: [
          { type: 'osc', wave: 'sawtooth', freq: noteFreq(74), start: 0, dur: 0.35, gain: 0.42, attack: 0.012, release: 0.22, filter: { type: 'lowpass', freq: 2200 } },
          { type: 'osc', wave: 'sawtooth', freq: noteFreq(78), start: 0.16, dur: 0.38, gain: 0.44, attack: 0.012, release: 0.24, filter: { type: 'lowpass', freq: 2400 } },
          { type: 'osc', wave: 'sawtooth', freq: noteFreq(81), start: 0.32, dur: 0.45, gain: 0.48, attack: 0.012, release: 0.3, filter: { type: 'lowpass', freq: 2600 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(86), start: 0.5, dur: 0.72, gain: 0.56, attack: 0.015, release: 0.55, filter: { type: 'lowpass', freq: 2800 } },
        ],
      },
      // 패배: 장중한 하강 중세 만가(4음)
      lose: {
        name: 'lose',
        duration: 1.18,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0, dur: 0.34, gain: 0.46, attack: 0.012, release: 0.24, filter: { type: 'lowpass', freq: 1500 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(67), start: 0.22, dur: 0.34, gain: 0.44, attack: 0.012, release: 0.24, filter: { type: 'lowpass', freq: 1400 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(65), start: 0.44, dur: 0.34, gain: 0.42, attack: 0.012, release: 0.24, filter: { type: 'lowpass', freq: 1300 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(62), start: 0.68, dur: 0.48, gain: 0.46, attack: 0.015, release: 0.38 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 D 도리안 중세 류트/북 행진곡: Dm | C | Dm | G | Dm | C | Am | Dm
  const CHORD_ROOTS = [38, 36, 38, 31, 38, 36, 33, 38]; // D2 C2 D2 G1 D2 C2 A1 D2
  const LUTE_CHORDS = [
    [50, 57, 62, 65], // Dm
    [48, 55, 60, 64], // C
    [50, 57, 62, 65], // Dm
    [47, 55, 59, 62], // G (도리안 6음 B 자연음)
    [50, 57, 62, 65], // Dm
    [48, 55, 60, 64], // C
    [45, 52, 57, 60], // Am
    [50, 57, 62, 65], // Dm
  ];
  // 선율: [시작 박, 길이 박, midi] — 모두 D 도리안 음계(D E F G A B C)
  const MELODY = [
    [[0, 1, 62], [1, 0.5, 65], [1.5, 0.5, 67], [2, 1, 69], [3, 1, 65]],
    [[0, 1, 67], [1, 0.5, 64], [1.5, 0.5, 67], [2, 1, 72], [3, 1, 67]],
    [[0, 1, 69], [1, 0.5, 72], [1.5, 0.5, 74], [2, 1, 72], [3, 1, 69]],
    [[0, 1.5, 71], [1.5, 0.5, 69], [2, 1, 67], [3, 1, 71]],
    [[0, 1, 74], [1, 0.5, 72], [1.5, 0.5, 71], [2, 1, 69], [3, 1, 65]],
    [[0, 1, 67], [1, 0.5, 69], [1.5, 0.5, 67], [2, 1, 64], [3, 1, 60]],
    [[0, 1, 64], [1, 0.5, 67], [1.5, 0.5, 69], [2, 1, 72], [3, 1, 69]],
    [[0, 1, 67], [1, 0.5, 65], [1.5, 0.5, 64], [2, 2, 62]],
  ];
  const VOICE_ORDER = { drum: 0, bass: 1, lute: 2, lead: 3 };

  const buildMusic = ({ bars = 8, bpm = 104 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;
      const root = CHORD_ROOTS[k];

      // 드론·행진 베이스: 1박 근음, 3박 5도
      add(start, beat * 1.85, 'bass', 0.82, { midi: root });
      add(start + 2 * beat, beat * 1.85, 'bass', 0.68, { midi: root + 7 });

      // 중세 류트 반주: 박마다 뜯는 코드 + 8분음표 장식
      const ch = LUTE_CHORDS[k];
      [
        [0, ch[0], 0.62], [0.5, ch[2], 0.45],
        [1, ch[1], 0.52], [1.5, ch[3], 0.44],
        [2, ch[0], 0.58], [2.5, ch[2], 0.45],
        [3, ch[1], 0.52], [3.5, ch[3], 0.44],
      ].forEach(([off, midi, g]) => {
        const t = start + off * beat;
        add(t, Math.min(beat * 0.65, lengthSec - t), 'lute', g, { midi });
      });

      // 중세 선율(류트/리코더)
      MELODY[k].forEach(([off, len, midi]) => {
        add(start + off * beat, len * beat * 0.9, 'lead', off === 0 ? 0.78 : 0.64, { midi });
      });

      // 행진 북(tabor 1·3박, snare 2·4박, tambourine 8분음표)
      add(start, beat * 0.5, 'drum', 0.9, { kind: 'tabor' });
      add(start + 2 * beat, beat * 0.5, 'drum', 0.72, { kind: 'tabor' });
      add(start + beat, beat * 0.45, 'drum', 0.75, { kind: 'snare' });
      add(start + 3 * beat, beat * 0.45, 'drum', 0.78, { kind: 'snare' });
      if (k % 2 === 1) add(start + 3.5 * beat, beat * 0.35, 'drum', 0.55, { kind: 'snare' });
      for (let j = 0; j < 8; j++) {
        add(start + j * (beat / 2), beat * 0.25, 'drum', j % 2 === 0 ? 0.36 : 0.24, { kind: 'tamb' });
      }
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
