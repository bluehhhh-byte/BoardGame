/* 밀물 썰물 (Tide Keepers) 오디오 코어 — 순수 데이터(효과음 7종 레시피 + 고요한 밤바다 하프·피아노·파도 스웰 루프).
 * UMD: 브라우저 전역 TideAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TideAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'play', 'back', 'mark', 'draw', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 카드 고르기: 부드러운 카드 들어올림 (종이 스윽 + 가벼운 상향 탭)
      pick: {
        name: 'pick',
        duration: 0.14,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.11, gain: 0.20, attack: 0.008, release: 0.085, filter: { type: 'bandpass', freq: 1450, freqEnd: 2950, q: 1.8 } },
          { type: 'osc', wave: 'sine', freq: 390, freqEnd: 540, start: 0.006, dur: 0.065, gain: 0.18, attack: 0.003, release: 0.052, filter: { type: 'lowpass', freq: 1500 } },
        ],
      },
      // 카드 놓기: 모래사장에 잔잔히 밀려드는 파도 물보라
      play: {
        name: 'play',
        duration: 0.36,
        layers: [
          // 부드러운 파도 몸체 (저중역 브라운 노이즈 스웰)
          { type: 'noise', color: 'brown', start: 0, dur: 0.33, gain: 0.34, attack: 0.025, release: 0.25, filter: { type: 'bandpass', freq: 520, freqEnd: 230, q: 1.1 } },
          // 모래 위 잔물결 포말 (고역 화이트 노이즈)
          { type: 'noise', color: 'white', start: 0.01, dur: 0.28, gain: 0.17, attack: 0.02, release: 0.22, filter: { type: 'bandpass', freq: 2100, freqEnd: 920, q: 1.4 } },
          // 맑은 물방울 공명
          { type: 'osc', wave: 'sine', freq: 520, freqEnd: 360, start: 0.008, dur: 0.14, gain: 0.16, attack: 0.004, release: 0.12 },
        ],
      },
      // 딱 10 되감기: 소용돌이치며 역류하는 회오리 바람/물결
      back: {
        name: 'back',
        duration: 0.50,
        layers: [
          // 역방향 소용돌이 스윕 노이즈 (점점 빨려 올라가는 느낌)
          { type: 'noise', color: 'white', start: 0, dur: 0.44, gain: 0.26, attack: 0.24, release: 0.16, filter: { type: 'bandpass', freq: 420, freqEnd: 2900, q: 2.3 } },
          { type: 'noise', color: 'brown', start: 0, dur: 0.42, gain: 0.30, attack: 0.18, release: 0.18, filter: { type: 'bandpass', freq: 190, freqEnd: 780, q: 1.5 } },
          // 상승하는 회오리 톤(두 옥타브 겹침)
          { type: 'osc', wave: 'sine', freq: 290, freqEnd: 760, start: 0.02, dur: 0.42, gain: 0.24, attack: 0.16, release: 0.18 },
          { type: 'osc', wave: 'triangle', freq: 440, freqEnd: 1140, start: 0.08, dur: 0.38, gain: 0.16, attack: 0.14, release: 0.18, filter: { type: 'lowpass', freq: 2600 } },
        ],
      },
      // 부탁 표시: 바닷바람에 작은 깃발이 펄럭이는 소리
      mark: {
        name: 'mark',
        duration: 0.26,
        layers: [
          // 첫 번째 깃발 천 펄럭임
          { type: 'noise', color: 'white', start: 0, dur: 0.09, gain: 0.24, attack: 0.004, release: 0.07, filter: { type: 'bandpass', freq: 950, freqEnd: 1750, q: 1.7 } },
          // 두 번째 깃발 꼬리 잔펄럭임
          { type: 'noise', color: 'brown', start: 0.065, dur: 0.15, gain: 0.30, attack: 0.008, release: 0.12, filter: { type: 'bandpass', freq: 560, freqEnd: 310, q: 1.3 } },
          // 작은 나무 깃대 톡 울림
          { type: 'osc', wave: 'triangle', freq: 640, freqEnd: 430, start: 0.005, dur: 0.085, gain: 0.20, attack: 0.002, release: 0.072, filter: { type: 'lowpass', freq: 1800 } },
        ],
      },
      // 손패 채우기: 카드 여러 장이 스르륵 미끄러져 오는 소리
      draw: {
        name: 'draw',
        duration: 0.28,
        layers: [
          { type: 'noise', color: 'white', start: 0.00, dur: 0.12, gain: 0.22, attack: 0.008, release: 0.095, filter: { type: 'bandpass', freq: 1650, freqEnd: 3250, q: 1.8 } },
          { type: 'noise', color: 'white', start: 0.08, dur: 0.14, gain: 0.24, attack: 0.008, release: 0.11, filter: { type: 'bandpass', freq: 1850, freqEnd: 3600, q: 1.8 } },
          { type: 'noise', color: 'brown', start: 0.02, dur: 0.22, gain: 0.18, attack: 0.015, release: 0.16, filter: { type: 'lowpass', freq: 920, freqEnd: 460 } },
        ],
      },
      // 승리: 등대 황동 종소리 + 밝은 밤바다 상승 아르페지오 (D5 → F#5 → A5 → D6)
      win: {
        name: 'win',
        duration: 1.50,
        layers: [
          // 등대 종(기음 D5 + 맑은 금속 배음)
          { type: 'osc', wave: 'sine', freq: noteFreq(74), start: 0.00, dur: 1.35, gain: 0.34, attack: 0.004, release: 1.25 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.00, dur: 0.85, gain: 0.18, attack: 0.003, release: 0.78 },
          // 밝은 상승 아르페지오 (F#5 → A5 → D6 → F#6)
          { type: 'osc', wave: 'triangle', freq: noteFreq(78), start: 0.14, dur: 0.45, gain: 0.28, attack: 0.005, release: 0.38, filter: { type: 'lowpass', freq: 3400, freqEnd: 1500 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.28, dur: 0.52, gain: 0.30, attack: 0.005, release: 0.44 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.42, dur: 0.72, gain: 0.34, attack: 0.006, release: 0.62 },
          { type: 'osc', wave: 'sine', freq: noteFreq(90), start: 0.56, dur: 0.90, gain: 0.32, attack: 0.008, release: 0.80 },
        ],
      },
      // 패배: 밤안개 너머 부드럽고 낮은 등대 무적(안개 경적) 소리
      lose: {
        name: 'lose',
        duration: 1.36,
        layers: [
          // 부드러운 저음 무적 기음 (D2, 미세 하강)
          { type: 'osc', wave: 'sawtooth', freq: noteFreq(38), freqEnd: noteFreq(37), start: 0.00, dur: 1.28, gain: 0.24, attack: 0.16, release: 0.52, filter: { type: 'lowpass', freq: 420, freqEnd: 220 } },
          // 따뜻한 5도 배음 (A2)
          { type: 'osc', wave: 'triangle', freq: noteFreq(45), freqEnd: noteFreq(44), start: 0.04, dur: 1.20, gain: 0.20, attack: 0.18, release: 0.50, filter: { type: 'lowpass', freq: 520, freqEnd: 260 } },
          // 포근한 저역 사인 보강 (D3)
          { type: 'osc', wave: 'sine', freq: noteFreq(50), freqEnd: noteFreq(48), start: 0.06, dur: 1.12, gain: 0.18, attack: 0.20, release: 0.48 },
          // 안개 낀 밤바다 숨결
          { type: 'noise', color: 'brown', start: 0.00, dur: 1.24, gain: 0.14, attack: 0.20, release: 0.50, filter: { type: 'lowpass', freq: 300, freqEnd: 180 } },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 8마디 D 장조 / B 단조 고요한 밤바다 루프 (음클래스 2, 4, 6, 7, 9, 11, 1 — D E F# G A B C#)
  // 화음 진행: Bm9 → Gmaj7 → Dmaj7 → A6 → Em9 → Gmaj7 → Dmaj7 → Asus4
  const BASS_NOTES = [
    [47, 54], // B2, F#3
    [43, 50], // G2, D3
    [38, 45], // D2, A2
    [45, 52], // A2, E3
    [40, 47], // E2, B2
    [43, 50], // G2, D3
    [38, 45], // D2, A2
    [45, 50], // A2, D3
  ];

  // 느리게 일렁이는 밤바다 하프 아르페지오 코드 (각 마디 4음)
  const HARP_CHORDS = [
    [59, 62, 66, 69], // Bm7
    [55, 59, 62, 66], // Gmaj7
    [62, 66, 69, 73], // Dmaj7
    [57, 61, 64, 66], // A6
    [52, 55, 59, 66], // Em9
    [55, 59, 62, 66], // Gmaj7
    [62, 66, 69, 73], // Dmaj7
    [57, 62, 64, 69], // Asus4
  ];

  // 잔잔한 하프 8분 아르페지오 패턴: [박 오프셋, 길이, 코드 인덱스, gain]
  const HARP_PATTERN = [
    [0.0, 1.35, 0, 0.24],
    [0.5, 1.25, 1, 0.20],
    [1.0, 1.25, 2, 0.22],
    [1.5, 1.25, 3, 0.19],
    [2.0, 1.35, 2, 0.22],
    [2.5, 1.25, 1, 0.19],
    [3.0, 1.20, 3, 0.21],
    [3.5, 0.90, 2, 0.17],
  ];

  // 등대 불빛 같은 여백 있는 밤 피아노 선율: [시작 박, 길이 박, midi]
  const PIANO_MELODY = [
    [[0.0, 2.2, 74], [2.5, 1.4, 73]],
    [[0.0, 1.8, 71], [2.0, 1.9, 66]],
    [[0.0, 2.0, 69], [2.5, 1.4, 73]],
    [[0.0, 3.4, 76]],
    [[0.0, 1.8, 74], [2.0, 1.8, 71]],
    [[0.0, 2.2, 69], [2.5, 1.4, 66]],
    [[0.0, 2.0, 73], [2.0, 1.8, 74]],
    [[0.0, 3.6, 69]],
  ];

  const VOICE_ORDER = { swell: 0, bass: 1, harp: 2, piano: 3 };

  const buildMusic = ({ bars = 8, bpm = 68 } = {}) => {
    const beat = 60 / bpm;
    const lengthSec = bars * 4 * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * 4 * beat;
      const k = bar % 8;

      // 2마디마다 한 번씩 잔잔히 밀려오고 빠지는 바다 파도 스웰
      if (bar % 2 === 0) {
        const swellDur = Math.min(beat * 7.6, lengthSec - start);
        if (swellDur > 0) {
          add(start, swellDur, 'swell', bar % 4 === 0 ? 0.22 : 0.18, {});
        }
      }

      // 깊은 밤바다 저음 베이스 (1박, 3박)
      const [b1, b2] = BASS_NOTES[k];
      add(start, Math.min(beat * 2.1, lengthSec - start), 'bass', 0.26, { midi: b1 });
      const tB2 = start + 2 * beat;
      if (tB2 < lengthSec) {
        add(tB2, Math.min(beat * 1.9, lengthSec - tB2), 'bass', 0.20, { midi: b2 });
      }

      // 느린 아르페지오 하프
      const chord = HARP_CHORDS[k];
      HARP_PATTERN.forEach(([off, len, idx, g]) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat, lengthSec - t);
        if (dur > 0) add(t, dur, 'harp', g, { midi: chord[idx] });
      });

      // 잔잔한 밤 피아노 선율
      PIANO_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat, lengthSec - t);
        if (dur > 0) add(t, dur, 'piano', idx === 0 ? 0.32 : 0.25, { midi });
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
