/* 별빛 공방 (Starforge) 오디오 코어 — 순수 데이터(효과음 9종 레시피 + 고요한 별밤 공방 첼레스타·오르골·패드 루프).
 * UMD: 브라우저 전역 StarforgeAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StarforgeAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'take', 'build', 'reserve', 'dust', 'again', 'steal', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 결정 선택: 맑고 짧은 수정 톡 소리
      pick: {
        name: 'pick',
        duration: 0.14,
        layers: [
          { type: 'osc', wave: 'sine', freq: 1480, start: 0, dur: 0.12, gain: 0.36, attack: 0.002, release: 0.105 },
          { type: 'osc', wave: 'triangle', freq: 2960, freqEnd: 2820, start: 0, dur: 0.065, gain: 0.18, attack: 0.001, release: 0.058, filter: { type: 'highpass', freq: 1800 } },
          { type: 'noise', color: 'white', start: 0, dur: 0.028, gain: 0.16, attack: 0.001, release: 0.024, filter: { type: 'bandpass', freq: 4200, freqEnd: 2600, q: 3.2 } },
        ],
      },
      // 결정 채굴: 주머니로 찰랑이며 들어가는 수정들
      take: {
        name: 'take',
        duration: 0.42,
        layers: [
          { type: 'osc', wave: 'sine', freq: noteFreq(88), start: 0, dur: 0.14, gain: 0.30, attack: 0.002, release: 0.12 },
          { type: 'osc', wave: 'sine', freq: noteFreq(91), start: 0.055, dur: 0.16, gain: 0.32, attack: 0.002, release: 0.14 },
          { type: 'osc', wave: 'sine', freq: noteFreq(95), start: 0.115, dur: 0.22, gain: 0.28, attack: 0.002, release: 0.19 },
          { type: 'noise', color: 'brown', start: 0.08, dur: 0.28, gain: 0.22, attack: 0.03, release: 0.21, filter: { type: 'bandpass', freq: 620, freqEnd: 340, q: 1.4 } },
        ],
      },
      // 설계도 건설: 모루 타격 + 반짝이는 별빛 울림
      build: {
        name: 'build',
        duration: 0.78,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 330, freqEnd: 295, start: 0, dur: 0.24, gain: 0.42, attack: 0.002, release: 0.21, filter: { type: 'lowpass', freq: 1800, freqEnd: 700 } },
          { type: 'osc', wave: 'square', freq: 890, freqEnd: 860, start: 0, dur: 0.28, gain: 0.22, attack: 0.002, release: 0.25, filter: { type: 'bandpass', freq: 1950, q: 3.8 } },
          { type: 'noise', color: 'white', start: 0, dur: 0.055, gain: 0.34, attack: 0.001, release: 0.048, filter: { type: 'highpass', freq: 2400 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.09, dur: 0.48, gain: 0.28, attack: 0.01, release: 0.42 },
          { type: 'osc', wave: 'sine', freq: noteFreq(88), start: 0.16, dur: 0.56, gain: 0.30, attack: 0.012, release: 0.48 },
          { type: 'osc', wave: 'sine', freq: noteFreq(95), start: 0.23, dur: 0.52, gain: 0.24, attack: 0.012, release: 0.46 },
        ],
      },
      // 설계도 예약: 양피지 두루마리 바스락거림
      reserve: {
        name: 'reserve',
        duration: 0.36,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.26, gain: 0.26, attack: 0.025, release: 0.18, filter: { type: 'bandpass', freq: 2100, freqEnd: 3400, q: 1.8 } },
          { type: 'noise', color: 'brown', start: 0.04, dur: 0.28, gain: 0.22, attack: 0.03, release: 0.20, filter: { type: 'bandpass', freq: 720, freqEnd: 1100, q: 1.3 } },
          { type: 'osc', wave: 'triangle', freq: 420, freqEnd: 260, start: 0.16, dur: 0.12, gain: 0.20, attack: 0.004, release: 0.095, filter: { type: 'lowpass', freq: 1100 } },
        ],
      },
      // 별가루 획득: 반짝이는 고음 별빛 아르페지오
      dust: {
        name: 'dust',
        duration: 0.72,
        layers: [
          { type: 'osc', wave: 'sine', freq: noteFreq(84), start: 0, dur: 0.36, gain: 0.30, attack: 0.004, release: 0.32 },
          { type: 'osc', wave: 'sine', freq: noteFreq(88), start: 0.06, dur: 0.38, gain: 0.32, attack: 0.004, release: 0.34 },
          { type: 'osc', wave: 'sine', freq: noteFreq(91), start: 0.12, dur: 0.42, gain: 0.32, attack: 0.004, release: 0.38 },
          { type: 'osc', wave: 'sine', freq: noteFreq(95), start: 0.18, dur: 0.46, gain: 0.30, attack: 0.004, release: 0.41 },
          { type: 'osc', wave: 'sine', freq: noteFreq(96), start: 0.25, dur: 0.45, gain: 0.28, attack: 0.004, release: 0.40 },
        ],
      },
      // 한 번 더 발동: 위로 솟구치는 마법 바람 + 별빛 차임
      again: {
        name: 'again',
        duration: 0.68,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.46, gain: 0.30, attack: 0.08, release: 0.26, filter: { type: 'bandpass', freq: 480, freqEnd: 3200, q: 2.2 } },
          { type: 'osc', wave: 'sine', freq: 330, freqEnd: 990, start: 0.02, dur: 0.42, gain: 0.28, attack: 0.06, release: 0.26 },
          { type: 'osc', wave: 'triangle', freq: 495, freqEnd: 1320, start: 0.06, dur: 0.40, gain: 0.22, attack: 0.06, release: 0.25, filter: { type: 'lowpass', freq: 2400 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(91), start: 0.28, dur: 0.38, gain: 0.30, attack: 0.008, release: 0.34 },
        ],
      },
      // 훔치기: 재빠르고 은밀한 가로채기 스와이프
      steal: {
        name: 'steal',
        duration: 0.34,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.20, gain: 0.30, attack: 0.012, release: 0.14, filter: { type: 'bandpass', freq: 2800, freqEnd: 950, q: 2.4 } },
          { type: 'osc', wave: 'triangle', freq: 820, freqEnd: 460, start: 0.01, dur: 0.14, gain: 0.28, attack: 0.004, release: 0.11, filter: { type: 'lowpass', freq: 2000 } },
          { type: 'osc', wave: 'sine', freq: 620, freqEnd: 980, start: 0.13, dur: 0.18, gain: 0.26, attack: 0.005, release: 0.15 },
        ],
      },
      // 승리: 찬란한 별빛 공방 상승 팡파르 (E5 → G#5 → B5 → D#6 → E6)
      win: {
        name: 'win',
        duration: 1.52,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(76), start: 0, dur: 0.44, gain: 0.36, attack: 0.006, release: 0.35, filter: { type: 'lowpass', freq: 2800, freqEnd: 1400 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(80), start: 0.11, dur: 0.44, gain: 0.38, attack: 0.006, release: 0.35, filter: { type: 'lowpass', freq: 3000, freqEnd: 1500 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.22, dur: 0.50, gain: 0.42, attack: 0.006, release: 0.42 },
          { type: 'osc', wave: 'sine', freq: noteFreq(87), start: 0.34, dur: 0.58, gain: 0.42, attack: 0.006, release: 0.48 },
          { type: 'osc', wave: 'sine', freq: noteFreq(88), start: 0.48, dur: 1.00, gain: 0.48, attack: 0.008, release: 0.88 },
        ],
      },
      // 패배: 잔잔히 저무는 별밤 하강 선율 (B4 → A4 → G4 → E4)
      lose: {
        name: 'lose',
        duration: 1.32,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(71), start: 0, dur: 0.38, gain: 0.34, attack: 0.012, release: 0.30, filter: { type: 'lowpass', freq: 1400 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0.22, dur: 0.38, gain: 0.32, attack: 0.012, release: 0.30, filter: { type: 'lowpass', freq: 1300 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(67), start: 0.44, dur: 0.40, gain: 0.32, attack: 0.014, release: 0.32 },
          { type: 'osc', wave: 'sine', freq: noteFreq(64), start: 0.66, dur: 0.62, gain: 0.36, attack: 0.016, release: 0.52 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 C 장조 / A 단조 별밤 공방 루프 (음클래스 0, 2, 4, 5, 7, 9, 11 — C D E F G A B)
  // 화음 진행: Am7 → Fmaj7 → Cmaj7 → G6 → Dm7 → Am7 → Fmaj7 → G
  const BASS_NOTES = [
    [45, 52], // A2, E3
    [41, 48], // F2, C3
    [48, 43], // C3, G2
    [43, 50], // G2, D3
    [38, 45], // D2, A2
    [45, 52], // A2, E3
    [41, 48], // F2, C3
    [43, 50], // G2, D3
  ];

  const PAD_CHORDS = [
    [57, 60, 64, 67], // A3 C4 E4 G4 (Am7)
    [53, 57, 60, 64], // F3 A3 C4 E4 (Fmaj7)
    [60, 64, 67, 71], // C4 E4 G4 B4 (Cmaj7)
    [55, 59, 62, 64], // G3 B3 D4 E4 (G6)
    [50, 53, 57, 60], // D3 F3 A3 C4 (Dm7)
    [57, 60, 64, 67], // A3 C4 E4 G4 (Am7)
    [53, 57, 60, 64], // F3 A3 C4 E4 (Fmaj7)
    [55, 59, 62, 67], // G3 B3 D4 G4 (G)
  ];

  // 고요한 첼레스타/오르골 플럭 선율: [시작 박, 길이 박, midi]
  const CELESTA_MELODY = [
    [[0, 0.95, 76], [1, 0.95, 79], [2, 0.95, 84], [3, 0.95, 83]],
    [[0, 1.4, 81], [1.5, 0.5, 79], [2, 1.0, 76], [3, 0.9, 72]],
    [[0, 0.95, 76], [1, 0.95, 79], [2, 0.95, 83], [3, 0.95, 84]],
    [[0, 1.4, 86], [1.5, 0.5, 84], [2, 1.8, 79]],
    [[0, 0.95, 77], [1, 0.95, 81], [2, 0.95, 84], [3, 0.95, 81]],
    [[0, 0.95, 79], [1, 0.95, 76], [2, 1.0, 72], [3, 0.9, 76]],
    [[0, 0.95, 81], [1, 0.95, 79], [2, 0.95, 76], [3, 0.95, 74]],
    [[0, 1.4, 76], [1.5, 0.5, 74], [2, 1.8, 72]],
  ];

  // 은은한 별빛 반짝임 고음 장식: [시작 박, 길이 박, midi]
  const TWINKLE_NOTES = [
    [[2.5, 1.1, 88]],
    [[3.5, 0.45, 91]],
    [[1.5, 1.2, 91]],
    [[2.5, 1.2, 95]],
    [[2.5, 1.1, 89]],
    [[3.0, 0.9, 88]],
    [[1.5, 1.2, 93]],
    [[2.5, 1.3, 91]],
  ];

  const VOICE_ORDER = { pad: 0, bass: 1, celesta: 2, twinkle: 3 };

  const buildMusic = ({ bars = 8, bpm = 80 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;

      // 따뜻한 밤공기 패드 화음
      PAD_CHORDS[k].forEach((midi) => {
        const dur = Math.min(4 * beat * 0.96, lengthSec - start);
        if (dur > 0) add(start, dur, 'pad', 0.16, { midi });
      });

      // 부드러운 저음 베이스 (1박, 3박)
      const [b1, b2] = BASS_NOTES[k];
      add(start, Math.min(beat * 1.9, lengthSec - start), 'bass', 0.34, { midi: b1 });
      const tB2 = start + 2 * beat;
      if (tB2 < lengthSec) {
        add(tB2, Math.min(beat * 1.85, lengthSec - tB2), 'bass', 0.28, { midi: b2 });
      }

      // 첼레스타 / 오르골 플럭 선율
      CELESTA_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.96, lengthSec - t);
        if (dur > 0) add(t, dur, 'celesta', idx === 0 ? 0.46 : 0.38, { midi });
      });

      // 고음 별빛 반짝임
      TWINKLE_NOTES[k].forEach(([off, len, midi]) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.92, lengthSec - t);
        if (dur > 0) add(t, dur, 'twinkle', 0.22, { midi });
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
