/* 사막 대상 (Dune Caravan) 오디오 코어 — 순수 데이터(효과음 10종 레시피 + 사막 밤 대상 우드·프레임 드럼 루프).
 * UMD: 브라우저 전역 DuneAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DuneAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'place', 'gain', 'draw', 'buy', 'hold', 'build', 'storm', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 카드 고르기: 종이 카드가 가볍게 스치는 슬라이드
      pick: {
        name: 'pick',
        duration: 0.14,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.085, gain: 0.24, attack: 0.008, release: 0.062, filter: { type: 'bandpass', freq: 1650, freqEnd: 3200, q: 2.1 } },
          { type: 'osc', wave: 'triangle', freq: 580, freqEnd: 430, start: 0.005, dur: 0.072, gain: 0.18, attack: 0.002, release: 0.060, filter: { type: 'lowpass', freq: 1500 } },
          { type: 'osc', wave: 'sine', freq: 1180, start: 0.012, dur: 0.052, gain: 0.09, attack: 0.002, release: 0.044 },
        ],
      },
      // 대상 배치: 모래 위 푹신한 낙타 발걸음 + 맑은 작은 황동 방울
      place: {
        name: 'place',
        duration: 0.34,
        layers: [
          // 모래 밟는 둔탁한 발자국
          { type: 'osc', wave: 'sine', freq: 122, freqEnd: 56, start: 0, dur: 0.14, gain: 0.38, attack: 0.004, release: 0.12, filter: { type: 'lowpass', freq: 380 } },
          { type: 'noise', color: 'brown', start: 0.004, dur: 0.15, gain: 0.32, attack: 0.012, release: 0.11, filter: { type: 'bandpass', freq: 640, freqEnd: 340, q: 1.3 } },
          // 작은 낙타 방울 (맑은 금속 배음 두 개)
          { type: 'osc', wave: 'sine', freq: 2349, start: 0.035, dur: 0.26, gain: 0.20, attack: 0.002, release: 0.24 },
          { type: 'osc', wave: 'sine', freq: 3540, start: 0.042, dur: 0.19, gain: 0.11, attack: 0.002, release: 0.17 },
        ],
      },
      // 물품 획득: 가죽 자루 속으로 대추·소금·향료가 부드럽게 툭 떨어지는 소리
      gain: {
        name: 'gain',
        duration: 0.26,
        layers: [
          { type: 'osc', wave: 'sine', freq: 185, freqEnd: 105, start: 0, dur: 0.10, gain: 0.26, attack: 0.006, release: 0.082, filter: { type: 'lowpass', freq: 520 } },
          { type: 'osc', wave: 'sine', freq: 230, freqEnd: 130, start: 0.065, dur: 0.11, gain: 0.22, attack: 0.006, release: 0.09, filter: { type: 'lowpass', freq: 580 } },
          { type: 'noise', color: 'brown', start: 0.01, dur: 0.19, gain: 0.22, attack: 0.02, release: 0.14, filter: { type: 'bandpass', freq: 920, freqEnd: 540, q: 1.5 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0.08, dur: 0.15, gain: 0.12, attack: 0.008, release: 0.13, filter: { type: 'lowpass', freq: 1400 } },
        ],
      },
      // 카드 뽑기: 양피지 두루마리가 사르륵 펼쳐지는 소리
      draw: {
        name: 'draw',
        duration: 0.30,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.24, gain: 0.24, attack: 0.035, release: 0.15, filter: { type: 'bandpass', freq: 1200, freqEnd: 2900, q: 1.9 } },
          { type: 'noise', color: 'brown', start: 0.02, dur: 0.22, gain: 0.20, attack: 0.03, release: 0.14, filter: { type: 'bandpass', freq: 620, freqEnd: 1180, q: 1.4 } },
          { type: 'osc', wave: 'triangle', freq: 440, freqEnd: 620, start: 0.06, dur: 0.16, gain: 0.10, attack: 0.02, release: 0.12, filter: { type: 'lowpass', freq: 1600 } },
        ],
      },
      // 카드 사기: 금화가 짤랑짤랑 맞부딪히는 소리
      buy: {
        name: 'buy',
        duration: 0.44,
        layers: [
          { type: 'osc', wave: 'sine', freq: 2790, start: 0, dur: 0.24, gain: 0.28, attack: 0.001, release: 0.22 },
          { type: 'osc', wave: 'sine', freq: 4185, start: 0.004, dur: 0.19, gain: 0.16, attack: 0.001, release: 0.17 },
          { type: 'osc', wave: 'sine', freq: 3136, start: 0.068, dur: 0.32, gain: 0.26, attack: 0.001, release: 0.29 },
          { type: 'osc', wave: 'triangle', freq: 4720, start: 0.072, dur: 0.24, gain: 0.14, attack: 0.001, release: 0.22, filter: { type: 'highpass', freq: 2600 } },
          { type: 'noise', color: 'white', start: 0, dur: 0.035, gain: 0.20, attack: 0.001, release: 0.028, filter: { type: 'highpass', freq: 4200 } },
        ],
      },
      // 카드 찜하기: 부드러운 천으로 카드를 폭신하게 감싸는 소리
      hold: {
        name: 'hold',
        duration: 0.28,
        layers: [
          { type: 'noise', color: 'brown', start: 0, dur: 0.22, gain: 0.28, attack: 0.035, release: 0.14, filter: { type: 'lowpass', freq: 860, freqEnd: 420 } },
          { type: 'noise', color: 'white', start: 0.03, dur: 0.16, gain: 0.14, attack: 0.03, release: 0.10, filter: { type: 'bandpass', freq: 1150, freqEnd: 720, q: 1.6 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(62), freqEnd: noteFreq(57), start: 0.05, dur: 0.18, gain: 0.14, attack: 0.018, release: 0.14 },
        ],
      },
      // 손패 짓기: 천막 말뚝을 따뜻하게 탕·탕 박아 세우는 소리
      build: {
        name: 'build',
        duration: 0.42,
        layers: [
          // 첫 번째 나무 망치 타격
          { type: 'osc', wave: 'triangle', freq: 210, freqEnd: 92, start: 0, dur: 0.13, gain: 0.36, attack: 0.002, release: 0.11, filter: { type: 'lowpass', freq: 780 } },
          { type: 'noise', color: 'brown', start: 0, dur: 0.055, gain: 0.28, attack: 0.002, release: 0.045, filter: { type: 'bandpass', freq: 950, q: 1.6 } },
          // 두 번째 말뚝 고정 타격 + 따뜻한 울림
          { type: 'osc', wave: 'triangle', freq: 245, freqEnd: 110, start: 0.135, dur: 0.15, gain: 0.38, attack: 0.002, release: 0.13, filter: { type: 'lowpass', freq: 860 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(62), start: 0.145, dur: 0.25, gain: 0.20, attack: 0.008, release: 0.22 },
          { type: 'osc', wave: 'sine', freq: noteFreq(69), start: 0.165, dur: 0.24, gain: 0.16, attack: 0.008, release: 0.21 },
        ],
      },
      // 모래폭풍 이동: 사막 밤하늘을 스치는 짧은 모래 돌풍
      storm: {
        name: 'storm',
        duration: 0.58,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.54, gain: 0.28, attack: 0.10, release: 0.28, filter: { type: 'bandpass', freq: 460, freqEnd: 1950, q: 1.9 } },
          { type: 'noise', color: 'brown', start: 0.02, dur: 0.52, gain: 0.32, attack: 0.09, release: 0.28, filter: { type: 'lowpass', freq: 380, freqEnd: 1120 } },
          { type: 'osc', wave: 'sine', freq: 190, freqEnd: 310, start: 0.06, dur: 0.40, gain: 0.10, attack: 0.09, release: 0.24 },
        ],
      },
      // 승리: 따뜻하고 신비로운 사막 오아시스 상승 팡파르 (D5 → F#5 → A5 → C6 → D6)
      win: {
        name: 'win',
        duration: 1.52,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0, dur: 0.42, gain: 0.32, attack: 0.006, release: 0.34, filter: { type: 'lowpass', freq: 2400, freqEnd: 1200 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(78), start: 0.12, dur: 0.44, gain: 0.34, attack: 0.006, release: 0.36, filter: { type: 'lowpass', freq: 2600, freqEnd: 1350 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.24, dur: 0.48, gain: 0.36, attack: 0.006, release: 0.40 },
          { type: 'osc', wave: 'sine', freq: noteFreq(84), start: 0.36, dur: 0.52, gain: 0.36, attack: 0.006, release: 0.44 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.48, dur: 0.98, gain: 0.42, attack: 0.008, release: 0.88 },
        ],
      },
      // 패배: 별빛 사막으로 저무는 히자즈 하강 선율 (A4 → G4 → F#4 → Eb4 → D4)
      lose: {
        name: 'lose',
        duration: 1.38,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0, dur: 0.32, gain: 0.28, attack: 0.012, release: 0.25, filter: { type: 'lowpass', freq: 1450 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(67), start: 0.20, dur: 0.32, gain: 0.28, attack: 0.012, release: 0.25, filter: { type: 'lowpass', freq: 1350 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(66), start: 0.40, dur: 0.32, gain: 0.26, attack: 0.012, release: 0.25 },
          { type: 'osc', wave: 'sine', freq: noteFreq(63), start: 0.60, dur: 0.34, gain: 0.26, attack: 0.014, release: 0.27 },
          { type: 'osc', wave: 'sine', freq: noteFreq(62), start: 0.80, dur: 0.54, gain: 0.30, attack: 0.016, release: 0.44 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 D 히자즈(Phrygian Dominant) 사막 밤 대상 루프
  // 음클래스: {0, 2, 3, 6, 7, 9, 10} = C, D, Eb, F#, G, A, Bb
  // 진행: D → Eb → D → Cm → Gm → Eb → Cm7 → D (느리고 신비롭지만 따뜻한 야간 오아시스)
  const BASS_NOTES = [
    [38, 45], // D2, A2
    [39, 46], // Eb2, Bb2
    [38, 45], // D2, A2
    [36, 43], // C2, G2
    [43, 38], // G2, D2
    [39, 46], // Eb2, Bb2
    [36, 43], // C2, G2
    [38, 45], // D2, A2
  ];

  const DRONE_CHORDS = [
    [50, 54, 57],     // D3 F#3 A3 (D)
    [51, 55, 58],     // Eb3 G3 Bb3 (Eb)
    [50, 54, 57],     // D3 F#3 A3 (D)
    [48, 51, 55],     // C3 Eb3 G3 (Cm)
    [55, 58, 62],     // G3 Bb3 D4 (Gm)
    [51, 55, 58],     // Eb3 G3 Bb3 (Eb)
    [48, 51, 55, 58], // C3 Eb3 G3 Bb3 (Cm7)
    [50, 54, 57],     // D3 F#3 A3 (D)
  ];

  // 은은한 사막 하프·카눈 분산 화음: [시작 박, 길이 박, midi]
  const PLUCK_ARP = [
    [[0, 0.9, 57], [1.0, 0.85, 62], [2.0, 0.9, 66], [3.0, 0.85, 62]],
    [[0, 0.9, 58], [1.0, 0.85, 63], [2.0, 0.9, 67], [3.0, 0.85, 63]],
    [[0, 0.9, 57], [1.0, 0.85, 62], [2.0, 0.9, 66], [3.0, 0.85, 69]],
    [[0, 0.9, 55], [1.0, 0.85, 60], [2.0, 0.9, 63], [3.0, 0.85, 67]],
    [[0, 0.9, 58], [1.0, 0.85, 62], [2.0, 0.9, 67], [3.0, 0.85, 62]],
    [[0, 0.9, 58], [1.0, 0.85, 63], [2.0, 0.9, 67], [3.0, 0.85, 70]],
    [[0, 0.9, 55], [1.0, 0.85, 60], [2.0, 0.9, 63], [3.0, 0.85, 67]],
    [[0, 0.9, 57], [1.0, 0.85, 62], [2.0, 0.9, 66], [3.0, 0.85, 62]],
  ];

  // 느리고 유려한 사막 우드(Oud) 선율 (D 히자즈의 증2도 Eb↔F# 색채): [시작 박, 길이 박, midi]
  const OUD_MELODY = [
    [[0, 1.35, 74], [1.5, 0.85, 75], [2.5, 1.35, 78]],
    [[0, 1.25, 79], [1.5, 0.9, 78], [2.5, 1.35, 75]],
    [[0, 1.35, 74], [1.5, 0.85, 78], [2.5, 1.35, 81]],
    [[0, 1.25, 79], [1.5, 0.9, 75], [2.5, 1.35, 72]],
    [[0, 1.35, 79], [1.5, 0.85, 82], [2.5, 1.35, 81]],
    [[0, 1.25, 79], [1.5, 0.9, 75], [2.5, 1.35, 78]],
    [[0, 1.35, 75], [1.5, 0.85, 72], [2.5, 1.35, 75]],
    [[0, 1.45, 78], [1.75, 0.65, 75], [2.5, 1.4, 74]],
  ];

  // 느린 사막 프레임 드럼(벤디르/다프) 마크숨 계열 리듬: [시작 박, 길이 박, kind, gain]
  const DRUM_PATTERN = [
    [0, 0.34, 'dum', 0.28],
    [0.75, 0.20, 'tek', 0.16],
    [1.5, 0.18, 'ka', 0.13],
    [2.0, 0.32, 'dum', 0.24],
    [2.75, 0.20, 'tek', 0.17],
    [3.5, 0.18, 'ka', 0.13],
  ];

  const VOICE_ORDER = { drone: 0, bass: 1, drum: 2, pluck: 3, oud: 4 };

  const buildMusic = ({ bars = 8, bpm = 76 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;

      // 따뜻한 사막 밤 드론 패드
      DRONE_CHORDS[k].forEach((midi) => {
        const dur = Math.min(4 * beat * 0.96, lengthSec - start);
        if (dur > 0) add(start, dur, 'drone', 0.11, { midi });
      });

      // 깊은 저음 베이스 (1박, 3박)
      const [b1, b2] = BASS_NOTES[k];
      add(start, Math.min(beat * 1.92, lengthSec - start), 'bass', 0.28, { midi: b1 });
      const tB2 = start + 2 * beat;
      if (tB2 < lengthSec) {
        add(tB2, Math.min(beat * 1.88, lengthSec - tB2), 'bass', 0.22, { midi: b2 });
      }

      // 은은한 분산 플럭 반주
      PLUCK_ARP[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.94, lengthSec - t);
        if (dur > 0) add(t, dur, 'pluck', idx === 0 ? 0.28 : 0.22, { midi });
      });

      // 사막 우드(Oud) 주선율
      OUD_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.94, lengthSec - t);
        if (dur > 0) add(t, dur, 'oud', idx === 0 ? 0.40 : 0.34, { midi });
      });

      // 프레임 드럼 (dum / tek / ka)
      DRUM_PATTERN.forEach(([off, len, kind, gain]) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat, lengthSec - t);
        if (dur > 0) add(t, dur, 'drum', gain, { kind });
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
