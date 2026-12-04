/* 항구 상회 (Harbor Guilds) 오디오 코어 — 순수 데이터(효과음 9종 레시피 + 안개 낀 항구 6/8박자 D도리안 배경 음악 루프).
 * UMD: 브라우저 전역 HarborAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HarborAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'place', 'found', 'grow', 'merge', 'buy', 'skip', 'win', 'lose',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 타일 고르기: 부드러운 나무 탭
      pick: {
        name: 'pick',
        duration: 0.11,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 580, freqEnd: 330, start: 0, dur: 0.055, gain: 0.24, attack: 0.002, release: 0.045, filter: { type: 'lowpass', freq: 1350 } },
          { type: 'osc', wave: 'sine', freq: 1120, freqEnd: 780, start: 0.002, dur: 0.042, gain: 0.12, attack: 0.002, release: 0.034 },
          { type: 'noise', color: 'white', start: 0, dur: 0.036, gain: 0.14, attack: 0.002, release: 0.028, filter: { type: 'bandpass', freq: 1650, freqEnd: 1100, q: 2.2 } },
        ],
      },
      // 타일 놓기: 나무 화물 상자를 부두 판자 위에 내려놓는 소리
      place: {
        name: 'place',
        duration: 0.28,
        layers: [
          { type: 'osc', wave: 'sine', freq: 142, freqEnd: 62, start: 0, dur: 0.16, gain: 0.42, attack: 0.003, release: 0.14, filter: { type: 'lowpass', freq: 380 } },
          { type: 'osc', wave: 'triangle', freq: 270, freqEnd: 122, start: 0.003, dur: 0.12, gain: 0.28, attack: 0.002, release: 0.10, filter: { type: 'lowpass', freq: 760 } },
          { type: 'noise', color: 'brown', start: 0, dur: 0.11, gain: 0.30, attack: 0.003, release: 0.09, filter: { type: 'bandpass', freq: 490, freqEnd: 250, q: 1.3 } },
          { type: 'osc', wave: 'triangle', freq: 420, freqEnd: 260, start: 0.042, dur: 0.08, gain: 0.15, attack: 0.002, release: 0.068, filter: { type: 'bandpass', freq: 880, q: 1.8 } },
        ],
      },
      // 상회 설립: 작은 깃발 펄럭임 + 맑은 선박 종(ship bell) 딩
      found: {
        name: 'found',
        duration: 0.80,
        layers: [
          // 작은 깃발 펄럭임 2회
          { type: 'noise', color: 'white', start: 0, dur: 0.065, gain: 0.16, attack: 0.008, release: 0.045, filter: { type: 'bandpass', freq: 920, freqEnd: 1420, q: 1.7 } },
          { type: 'noise', color: 'white', start: 0.072, dur: 0.070, gain: 0.14, attack: 0.008, release: 0.050, filter: { type: 'bandpass', freq: 1120, freqEnd: 780, q: 1.8 } },
          // 황동 선박 종 딩 (기음 A5 + 따뜻한 하옥타브 A4 + 금속 배음)
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.11, dur: 0.66, gain: 0.30, attack: 0.003, release: 0.60 },
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0.11, dur: 0.56, gain: 0.16, attack: 0.004, release: 0.50, filter: { type: 'lowpass', freq: 1600 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(81) * 2.756, start: 0.11, dur: 0.32, gain: 0.12, attack: 0.002, release: 0.29 },
        ],
      },
      // 상회 키우기: 밧줄 삐걱임 + 가벼운 나무 덩크
      grow: {
        name: 'grow',
        duration: 0.26,
        layers: [
          { type: 'osc', wave: 'sawtooth', freq: 215, freqEnd: 298, start: 0, dur: 0.13, gain: 0.16, attack: 0.014, release: 0.09, filter: { type: 'bandpass', freq: 640, freqEnd: 980, q: 3.1 } },
          { type: 'noise', color: 'brown', start: 0.01, dur: 0.12, gain: 0.18, attack: 0.012, release: 0.085, filter: { type: 'bandpass', freq: 760, freqEnd: 1120, q: 2.0 } },
          { type: 'osc', wave: 'sine', freq: 178, freqEnd: 94, start: 0.085, dur: 0.14, gain: 0.28, attack: 0.003, release: 0.12, filter: { type: 'lowpass', freq: 460 } },
          { type: 'osc', wave: 'triangle', freq: 340, freqEnd: 190, start: 0.09, dur: 0.10, gain: 0.16, attack: 0.002, release: 0.085, filter: { type: 'lowpass', freq: 820 } },
        ],
      },
      // 흡수 합병: 웅장한 항구 뱃고동 + 쏟아지는 동전 소리
      merge: {
        name: 'merge',
        duration: 1.24,
        layers: [
          // 웅장한 안개 뱃고동 (A2 + E3 저음 금관 화음)
          { type: 'osc', wave: 'sawtooth', freq: noteFreq(45), freqEnd: noteFreq(45) * 0.985, start: 0, dur: 0.78, gain: 0.28, attack: 0.085, release: 0.36, filter: { type: 'lowpass', freq: 390, freqEnd: 230, q: 1.2 } },
          { type: 'osc', wave: 'sawtooth', freq: noteFreq(52), freqEnd: noteFreq(52) * 0.985, start: 0.02, dur: 0.72, gain: 0.22, attack: 0.085, release: 0.34, filter: { type: 'lowpass', freq: 520, freqEnd: 310, q: 1.1 } },
          // 쏟아지는 금화 캐스케이드 4음
          { type: 'osc', wave: 'sine', freq: 2349, freqEnd: 2217, start: 0.34, dur: 0.22, gain: 0.22, attack: 0.002, release: 0.20 },
          { type: 'osc', wave: 'sine', freq: 2637, freqEnd: 2489, start: 0.45, dur: 0.24, gain: 0.22, attack: 0.002, release: 0.22 },
          { type: 'osc', wave: 'sine', freq: 3136, freqEnd: 2960, start: 0.57, dur: 0.26, gain: 0.23, attack: 0.002, release: 0.24 },
          { type: 'osc', wave: 'sine', freq: 3520, freqEnd: 3322, start: 0.70, dur: 0.44, gain: 0.24, attack: 0.002, release: 0.41 },
        ],
      },
      // 지분 사기: 주머니 속으로 떨어지는 동전 짤랑임
      buy: {
        name: 'buy',
        duration: 0.36,
        layers: [
          { type: 'noise', color: 'brown', start: 0, dur: 0.09, gain: 0.16, attack: 0.008, release: 0.068, filter: { type: 'bandpass', freq: 680, freqEnd: 410, q: 1.5 } },
          { type: 'osc', wave: 'sine', freq: 2637, freqEnd: 2510, start: 0.02, dur: 0.14, gain: 0.22, attack: 0.002, release: 0.125 },
          { type: 'osc', wave: 'sine', freq: 3136, freqEnd: 2990, start: 0.09, dur: 0.15, gain: 0.21, attack: 0.002, release: 0.135 },
          { type: 'osc', wave: 'sine', freq: 3520, freqEnd: 3360, start: 0.16, dur: 0.18, gain: 0.20, attack: 0.002, release: 0.165 },
        ],
      },
      // 건너뛰기: 조용하고 나지막한 틱
      skip: {
        name: 'skip',
        duration: 0.12,
        layers: [
          { type: 'osc', wave: 'sine', freq: 280, freqEnd: 175, start: 0, dur: 0.075, gain: 0.18, attack: 0.003, release: 0.064, filter: { type: 'lowpass', freq: 620 } },
          { type: 'noise', color: 'brown', start: 0, dur: 0.045, gain: 0.12, attack: 0.003, release: 0.036, filter: { type: 'lowpass', freq: 480 } },
        ],
      },
      // 승리: 안개 갠 항구의 따뜻한 뱃노래풍 상승 팡파르 (D5 → F#5 → A5 → B5 → D6)
      win: {
        name: 'win',
        duration: 1.48,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0, dur: 0.38, gain: 0.28, attack: 0.010, release: 0.30, filter: { type: 'lowpass', freq: 2100, freqEnd: 1200 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(78), start: 0.13, dur: 0.40, gain: 0.30, attack: 0.010, release: 0.32, filter: { type: 'lowpass', freq: 2250, freqEnd: 1300 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.26, dur: 0.44, gain: 0.32, attack: 0.010, release: 0.36 },
          { type: 'osc', wave: 'sine', freq: noteFreq(83), start: 0.39, dur: 0.48, gain: 0.34, attack: 0.010, release: 0.40 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.52, dur: 0.92, gain: 0.38, attack: 0.012, release: 0.82 },
        ],
      },
      // 패배: 안개 속 부두로 잔잔히 저무는 하강 선율 (A4 → G4 → F4 → D4)
      lose: {
        name: 'lose',
        duration: 1.32,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0, dur: 0.34, gain: 0.26, attack: 0.014, release: 0.26, filter: { type: 'lowpass', freq: 1400 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(67), start: 0.24, dur: 0.34, gain: 0.25, attack: 0.014, release: 0.26, filter: { type: 'lowpass', freq: 1300 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(65), start: 0.48, dur: 0.36, gain: 0.24, attack: 0.016, release: 0.28 },
          { type: 'osc', wave: 'sine', freq: noteFreq(62), start: 0.72, dur: 0.56, gain: 0.28, attack: 0.018, release: 0.46 },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 16마디 D도리안(D, E, F, G, A, B, C — 음클래스 {0, 2, 4, 5, 7, 9, 11}) 6/8박자 잔잔한 안개 항구 루프
  // 화성 진행: Dm - C - Dm - Am | F - C - G - Dm | F - C - Am - Dm | C - G - Am - Dm
  const BASS_ROOTS = [
    38, 36, 38, 45, // D2, C2, D2, A2
    41, 36, 43, 38, // F2, C2, G2, D2
    41, 36, 45, 38, // F2, C2, A2, D2
    36, 43, 45, 38, // C2, G2, A2, D2
  ];

  // 2박째(beat 3) 부드러운 5도/경과 베이스 음
  const BASS_FIFTHS = [
    45, 43, 45, 40, // A2, G2, A2, E2
    48, 43, 47, 45, // C3, G2, B2, A2
    48, 43, 40, 45, // C3, G2, E2, A2
    43, 47, 40, 45, // G2, B2, E2, A2
  ];

  // 잔잔한 오리지널 항구 뱃노래풍 콘서티나 주선율 (6/8박자): [시작 8분박(0..6), 길이 8분박, midi]
  const SHANTY_MELODY = [
    [[0, 2.0, 62], [2, 1.0, 65], [3, 2.0, 69], [5, 0.9, 67]], // Dm: D4 - F4 - A4 - G4
    [[0, 2.5, 64], [3, 1.8, 67], [5, 0.9, 64]],               // C : E4~ - G4 - E4
    [[0, 2.0, 65], [2, 1.0, 64], [3, 2.6, 62]],               // Dm: F4 - E4 - D4~
    [[0, 2.5, 69], [3, 2.6, 64]],                             // Am: A4~ - E4~
    [[0, 2.0, 69], [2, 1.0, 72], [3, 2.0, 74], [5, 0.9, 72]], // F : A4 - C5 - D5 - C5
    [[0, 2.5, 67], [3, 1.8, 69], [5, 0.9, 67]],               // C : G4~ - A4 - G4
    [[0, 2.0, 71], [2, 1.0, 69], [3, 2.0, 67], [5, 0.9, 64]], // G : B4 - A4 - G4 - E4
    [[0, 5.2, 62]],                                           // Dm: D4~~~
    [[0, 2.0, 72], [2, 1.0, 74], [3, 2.0, 76], [5, 0.9, 74]], // F : C5 - D5 - E5 - D5
    [[0, 2.5, 72], [3, 1.8, 67], [5, 0.9, 69]],               // C : C5~ - G4 - A4
    [[0, 2.0, 69], [2, 1.0, 67], [3, 2.0, 64], [5, 0.9, 67]], // Am: A4 - G4 - E4 - G4
    [[0, 2.6, 65], [3, 2.6, 62]],                             // Dm: F4~ - D4~
    [[0, 2.0, 64], [2, 1.0, 67], [3, 2.0, 72], [5, 0.9, 69]], // C : E4 - G4 - C5 - A4
    [[0, 2.0, 71], [2, 1.0, 67], [3, 2.6, 69]],               // G : B4 - G4 - A4~
    [[0, 2.0, 67], [2, 1.0, 65], [3, 2.0, 64], [5, 0.9, 62]], // Am: G4 - F4 - E4 - D4
    [[0, 5.4, 62]],                                           // Dm: D4~~~
  ];

  // 안개 너머 가끔 들리는 잔잔한 갈매기 풍 고음 울림: { bar -> [시작박, 길이박, midi, midiEnd] }
  const GULL_CALLS = {
    3: [3.2, 2.2, 86, 84],  // D6 → C6 부드러운 하강
    7: [2.5, 2.4, 88, 86],  // E6 → D6
    11: [3.4, 2.1, 86, 83], // D6 → B5
    15: [2.8, 2.5, 81, 79], // A5 → G5
  };

  const VOICE_ORDER = { drone: 0, bass: 1, wave: 2, concertina: 3, gull: 4 };

  const buildMusic = ({ bars = 16, bpm = 144 } = {}) => {
    const beatsPerBar = 6;
    const beat = 60 / bpm; // 8분음표 1박 (144 -> 0.4167s, 점4분음표 48bpm의 잔잔한 출렁임)
    const lengthSec = bars * beatsPerBar * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * beatsPerBar * beat;
      const k = bar % 16;
      const rootMidi = BASS_ROOTS[k];
      const fifthMidi = BASS_FIFTHS[k];

      // 낮은 콘서티나/안개 드론 (마디 전체를 포근히 받침: D3 + A3 또는 화음 근음+5도)
      const droneDur = Math.min(beatsPerBar * beat * 0.96, lengthSec - start);
      if (droneDur > 0) {
        add(start, droneDur, 'drone', 0.14, { midi: rootMidi + 12 });
        add(start, droneDur, 'drone', 0.10, { midi: 57 }); // 지속 A3 드론 (D도리안 5도)
      }

      // 부드럽게 뜯는 저음 베이스 (6/8박자의 1박·4박)
      const b1Dur = Math.min(2.6 * beat, lengthSec - start);
      if (b1Dur > 0) add(start, b1Dur, 'bass', 0.28, { midi: rootMidi });
      const b2Start = start + 3 * beat;
      const b2Dur = Math.min(2.4 * beat, lengthSec - b2Start);
      if (b2Dur > 0) add(b2Start, b2Dur, 'bass', 0.22, { midi: fifthMidi });

      // 잔잔한 부두 물결/선체 출렁임 리듬
      const w1Dur = Math.min(1.8 * beat, lengthSec - start);
      if (w1Dur > 0) add(start, w1Dur, 'wave', 0.08, { kind: 'lap' });
      const w2Start = start + 3 * beat;
      const w2Dur = Math.min(1.5 * beat, lengthSec - w2Start);
      if (w2Dur > 0) add(w2Start, w2Dur, 'wave', 0.06, { kind: 'sway' });

      // 오리지널 뱃노래풍 콘서티나 주선율
      SHANTY_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.93, lengthSec - t);
        if (dur > 0) add(t, dur, 'concertina', idx === 0 ? 0.30 : 0.25, { midi });
      });

      // 가끔 들리는 먼 갈매기 고음 울림
      const gull = GULL_CALLS[k];
      if (gull) {
        const [off, len, midi, midiEnd] = gull;
        const t = start + off * beat;
        const dur = Math.min(len * beat, lengthSec - t);
        if (dur > 0) add(t, dur, 'gull', 0.11, { midi, midiEnd });
      }
    }

    events.sort((x, y) => (x.t - y.t) || (VOICE_ORDER[x.voice] - VOICE_ORDER[y.voice]));
    return { bpm, beatsPerBar, timeSignature: '6/8', beat, lengthSec, events };
  };

  return {
    noteFreq,
    SFX_NAMES,
    sfxRecipe,
    buildMusic,
  };
}));
