/* 군도 쟁탈 (Isle Claim) 오디오 코어 — 순수 데이터(효과음 8종 레시피 + 잔잔한 항해·아코디언·플럭·파도 루프).
 * UMD: 브라우저 전역 IsleAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.IsleAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'place', 'claim', 'lose-isle', 'storm', 'pearl', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 나무 깃발 타일 선택: 경쾌한 나무 톡 클릭
      pick: {
        name: 'pick',
        duration: 0.11,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 540, freqEnd: 290, start: 0, dur: 0.065, gain: 0.44, attack: 0.002, release: 0.052, filter: { type: 'lowpass', freq: 1800 } },
          { type: 'noise', color: 'white', start: 0, dur: 0.042, gain: 0.24, attack: 0.001, release: 0.034, filter: { type: 'bandpass', freq: 1900, freqEnd: 1100, q: 2.4 } },
        ],
      },
      // 해협에 깃발 꽂기: 나무 기둥 착지 + 부드러운 물보라
      place: {
        name: 'place',
        duration: 0.34,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 240, freqEnd: 125, start: 0, dur: 0.11, gain: 0.42, attack: 0.003, release: 0.085, filter: { type: 'lowpass', freq: 640 } },
          { type: 'noise', color: 'white', start: 0.015, dur: 0.24, gain: 0.28, attack: 0.018, release: 0.19, filter: { type: 'bandpass', freq: 950, freqEnd: 2200, q: 1.5 } },
          { type: 'noise', color: 'brown', start: 0.01, dur: 0.28, gain: 0.26, attack: 0.025, release: 0.21, filter: { type: 'lowpass', freq: 620, freqEnd: 280 } },
          { type: 'osc', wave: 'sine', freq: 360, freqEnd: 540, start: 0.04, dur: 0.12, gain: 0.18, attack: 0.008, release: 0.095 },
        ],
      },
      // 내 섬 차지: 승리의 짧은 뱃고동·선박 종 화음 (D5 → A5 + 밝은 종 배음)
      claim: {
        name: 'claim',
        duration: 0.64,
        layers: [
          { type: 'osc', wave: 'sawtooth', freq: noteFreq(74), start: 0, dur: 0.26, gain: 0.28, attack: 0.018, release: 0.16, filter: { type: 'lowpass', freq: 1450, freqEnd: 950 } },
          { type: 'osc', wave: 'sawtooth', freq: noteFreq(81), start: 0.09, dur: 0.44, gain: 0.32, attack: 0.018, release: 0.3, filter: { type: 'lowpass', freq: 1850, freqEnd: 1100 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.1, dur: 0.48, gain: 0.34, attack: 0.006, release: 0.42 },
        ],
      },
      // 상대 섬 차지: 낮고 묵직하게 가라앉는 종소리 (F4 → D4)
      'lose-isle': {
        name: 'lose-isle',
        duration: 0.58,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(65), start: 0, dur: 0.28, gain: 0.36, attack: 0.008, release: 0.22, filter: { type: 'lowpass', freq: 920, freqEnd: 520 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(62), start: 0.13, dur: 0.4, gain: 0.38, attack: 0.01, release: 0.33, filter: { type: 'lowpass', freq: 780, freqEnd: 420 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(50), start: 0.13, dur: 0.4, gain: 0.26, attack: 0.012, release: 0.32 },
        ],
      },
      // 무주도(동점)·폭풍: 먼 천둥 울림
      storm: {
        name: 'storm',
        duration: 0.82,
        layers: [
          { type: 'noise', color: 'brown', start: 0, dur: 0.76, gain: 0.52, attack: 0.06, release: 0.56, filter: { type: 'lowpass', freq: 260, freqEnd: 92 } },
          { type: 'osc', wave: 'sine', freq: 94, freqEnd: 46, start: 0.02, dur: 0.64, gain: 0.4, attack: 0.04, release: 0.5 },
          { type: 'noise', color: 'white', start: 0.08, dur: 0.52, gain: 0.14, attack: 0.08, release: 0.36, filter: { type: 'bandpass', freq: 440, freqEnd: 210, q: 1.4 } },
        ],
      },
      // 진주 보너스: 반짝이는 고음 차임 (A5 → D6 → F#6 → A6)
      pearl: {
        name: 'pearl',
        duration: 0.68,
        layers: [
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0, dur: 0.36, gain: 0.34, attack: 0.004, release: 0.31 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.065, dur: 0.4, gain: 0.36, attack: 0.004, release: 0.35 },
          { type: 'osc', wave: 'sine', freq: noteFreq(90), start: 0.13, dur: 0.44, gain: 0.34, attack: 0.004, release: 0.38 },
          { type: 'osc', wave: 'sine', freq: noteFreq(93), start: 0.2, dur: 0.46, gain: 0.32, attack: 0.004, release: 0.4 },
        ],
      },
      // 승리: 산뜻한 항해 팡파르 D 장조 상승 아르페지오 (D5 → F#5 → A5 → B5 → D6)
      win: {
        name: 'win',
        duration: 1.48,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0, dur: 0.42, gain: 0.38, attack: 0.008, release: 0.33, filter: { type: 'lowpass', freq: 2400, freqEnd: 1100 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(78), start: 0.11, dur: 0.42, gain: 0.4, attack: 0.008, release: 0.33, filter: { type: 'lowpass', freq: 2600, freqEnd: 1200 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(81), start: 0.22, dur: 0.46, gain: 0.44, attack: 0.008, release: 0.36, filter: { type: 'lowpass', freq: 2800, freqEnd: 1300 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.34, dur: 0.56, gain: 0.46, attack: 0.008, release: 0.46 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.48, dur: 0.94, gain: 0.52, attack: 0.01, release: 0.82 },
        ],
      },
      // 패배: 잔잔한 항구 석양 하강 4음 (A4 → G4 → F4 → D4)
      lose: {
        name: 'lose',
        duration: 1.28,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0, dur: 0.36, gain: 0.36, attack: 0.014, release: 0.28, filter: { type: 'lowpass', freq: 1400 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(67), start: 0.21, dur: 0.36, gain: 0.34, attack: 0.014, release: 0.28, filter: { type: 'lowpass', freq: 1300 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(65), start: 0.42, dur: 0.38, gain: 0.33, attack: 0.014, release: 0.3 },
          { type: 'osc', wave: 'sine', freq: noteFreq(62), start: 0.64, dur: 0.6, gain: 0.38, attack: 0.016, release: 0.5 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 D 믹소리디안(D E F# G A B C — 음클래스 2, 4, 6, 7, 9, 11, 0) 잔잔한 뱃노래(Sea-Shanty) 루프
  const BASS_NOTES = [
    [38, 45], // D2, A2
    [36, 43], // C2, G2
    [43, 50], // G2, D3
    [38, 45], // D2, A2
    [45, 40], // A2, E2
    [43, 50], // G2, D3
    [36, 43], // C2, G2
    [38, 45], // D2, A2
  ];
  const ACCORDION_CHORDS = [
    [50, 54, 57], // D3 F#3 A3 (D)
    [48, 52, 55], // C3 E3 G3 (C)
    [55, 59, 62], // G3 B3 D4 (G)
    [50, 54, 57], // D3 F#3 A3 (D)
    [52, 57, 61 - 1], // E3 A3 C4 (Am/E — D Mixolydian)
    [55, 59, 62], // G3 B3 D4 (G)
    [48, 52, 55], // C3 E3 G3 (C)
    [50, 54, 57], // D3 F#3 A3 (D)
  ];
  // 선선한 바닷바람 만돌린·기타 플럭 뱃노래 선율: [시작 박, 길이 박, midi]
  const PLUCK_MELODY = [
    [[0, 0.9, 62], [1, 0.45, 66], [1.5, 0.45, 69], [2, 0.9, 74], [3, 0.85, 71]],
    [[0, 0.9, 72], [1, 0.45, 71], [1.5, 0.45, 69], [2, 1.0, 67], [3, 0.85, 64]],
    [[0, 0.9, 67], [1, 0.45, 69], [1.5, 0.45, 71], [2, 0.9, 74], [3, 0.85, 69]],
    [[0, 1.3, 66], [1.5, 0.45, 64], [2, 1.6, 62]],
    [[0, 0.9, 69], [1, 0.45, 72], [1.5, 0.45, 74], [2, 0.9, 76], [3, 0.85, 74]],
    [[0, 0.9, 71], [1, 0.45, 69], [1.5, 0.45, 67], [2, 0.9, 74], [3, 0.85, 71]],
    [[0, 0.9, 72], [1, 0.45, 71], [1.5, 0.45, 69], [2, 0.9, 67], [3, 0.85, 64]],
    [[0, 0.9, 66], [1, 0.45, 64], [1.5, 0.45, 62], [2, 1.7, 62]],
  ];
  const VOICE_ORDER = { wave: 0, bass: 1, accordion: 2, pluck: 3 };

  const buildMusic = ({ bars = 8, bpm = 96 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;

      // 잔잔한 바다 파도 숨결: 2마디마다 부드럽게 밀려왔다 빠짐
      if (bar % 2 === 0) {
        const wDur = Math.min(8 * beat * 0.96, lengthSec - start);
        if (wDur > 0) add(start, wDur, 'wave', 0.24, {});
      }

      // 뱃노래 콘서티나 저음: 1박과 3박
      const [b1, b2] = BASS_NOTES[k];
      add(start, Math.min(beat * 1.85, lengthSec - start), 'bass', 0.42, { midi: b1 });
      const tB2 = start + 2 * beat;
      add(tB2, Math.min(beat * 1.8, lengthSec - tB2), 'bass', 0.34, { midi: b2 });

      // 따뜻한 아코디언 패드 화음: 한 마디 부드러운 호흡
      ACCORDION_CHORDS[k].forEach((midi) => {
        add(start, Math.min(4 * beat * 0.92, lengthSec - start), 'accordion', 0.19, { midi });
      });

      // 경쾌하고 잔잔한 플럭 선율
      PLUCK_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.95, lengthSec - t);
        if (dur > 0) add(t, dur, 'pluck', idx === 0 ? 0.5 : 0.4, { midi });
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
