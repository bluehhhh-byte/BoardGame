/* 안개의 다이묘 (Daimyo of Mist) 오디오 코어 — 순수 데이터(효과음 19종 레시피 + 안개 낀 전국시대 D마이너 펜타토닉 배경 음악 루프).
 * UMD: 브라우저 전역 DaimyoAudioCore, Node module.exports */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DaimyoAudioCore = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const noteFreq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  const SFX_NAMES = [
    'pick', 'order', 'confirm', 'reveal', 'tax', 'recruit', 'march',
    'battle', 'win-battle', 'lose-battle', 'build', 'score', 'win', 'defeat',
    'flip', 'tower-in', 'tower-out', 'season', 'tap-map',
  ];

  const sfxRecipe = (name) => {
    const recipes = {
      // 나무 토큰 집기: 가볍고 또렷한 나무 토큰 탭 (wooden token tap)
      pick: {
        name: 'pick',
        duration: 0.09,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.028, gain: 0.22, attack: 0.001, release: 0.022, filter: { type: 'bandpass', freq: 2400, freqEnd: 1500, q: 2.6 } },
          { type: 'osc', wave: 'triangle', freq: 820, freqEnd: 460, start: 0, dur: 0.048, gain: 0.24, attack: 0.001, release: 0.040, filter: { type: 'bandpass', freq: 1100, q: 1.8 } },
          { type: 'osc', wave: 'sine', freq: 380, freqEnd: 240, start: 0.002, dur: 0.055, gain: 0.16, attack: 0.002, release: 0.046 },
        ],
      },
      // 지도에 명령 놓기: 부드럽고 단단한 나무 토큰 안착 딸깍 (soft wooden clack)
      order: {
        name: 'order',
        duration: 0.14,
        layers: [
          { type: 'noise', color: 'brown', start: 0, dur: 0.045, gain: 0.24, attack: 0.001, release: 0.036, filter: { type: 'bandpass', freq: 1200, freqEnd: 650, q: 1.8 } },
          { type: 'osc', wave: 'triangle', freq: 620, freqEnd: 310, start: 0, dur: 0.072, gain: 0.25, attack: 0.002, release: 0.060, filter: { type: 'lowpass', freq: 1450 } },
          { type: 'osc', wave: 'sine', freq: 235, freqEnd: 128, start: 0.002, dur: 0.11, gain: 0.30, attack: 0.002, release: 0.095, filter: { type: 'lowpass', freq: 520 } },
        ],
      },
      // 계획 확정: 묵직한 북(타이코) 단타 (taiko single hit)
      confirm: {
        name: 'confirm',
        duration: 0.48,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.045, gain: 0.28, attack: 0.001, release: 0.038, filter: { type: 'bandpass', freq: 1350, freqEnd: 480, q: 1.4 } },
          { type: 'osc', wave: 'sine', freq: 136, freqEnd: 54, start: 0, dur: 0.44, gain: 0.48, attack: 0.003, release: 0.39, filter: { type: 'lowpass', freq: 340 } },
          { type: 'osc', wave: 'triangle', freq: 248, freqEnd: 108, start: 0, dur: 0.22, gain: 0.26, attack: 0.002, release: 0.19, filter: { type: 'lowpass', freq: 640 } },
        ],
      },
      // 명령 공개: 두루마리 종이가 펼쳐지는 소리 (paper scrolls unrolling)
      reveal: {
        name: 'reveal',
        duration: 0.46,
        layers: [
          { type: 'noise', color: 'white', start: 0, dur: 0.24, gain: 0.22, attack: 0.018, release: 0.14, filter: { type: 'bandpass', freq: 920, freqEnd: 2650, q: 1.4 } },
          { type: 'noise', color: 'brown', start: 0.04, dur: 0.26, gain: 0.20, attack: 0.025, release: 0.16, filter: { type: 'bandpass', freq: 620, freqEnd: 1180, q: 1.2 } },
          { type: 'noise', color: 'white', start: 0.22, dur: 0.18, gain: 0.16, attack: 0.012, release: 0.14, filter: { type: 'bandpass', freq: 2300, freqEnd: 1120, q: 1.8 } },
          // 두루마리 나무 축이 펼쳐지며 톡 닿는 소리
          { type: 'osc', wave: 'triangle', freq: 540, freqEnd: 310, start: 0.36, dur: 0.07, gain: 0.18, attack: 0.002, release: 0.058, filter: { type: 'lowpass', freq: 1200 } },
        ],
      },
      // 징세: 맑고 짧은 엽전·금화 부딪힘 (coins)
      tax: {
        name: 'tax',
        duration: 0.36,
        layers: [
          { type: 'osc', wave: 'sine', freq: 2580, freqEnd: 2520, start: 0.00, dur: 0.18, gain: 0.20, attack: 0.002, release: 0.16 },
          { type: 'osc', wave: 'sine', freq: 3860, start: 0.00, dur: 0.11, gain: 0.11, attack: 0.001, release: 0.10 },
          { type: 'osc', wave: 'sine', freq: 3120, freqEnd: 3060, start: 0.08, dur: 0.20, gain: 0.22, attack: 0.002, release: 0.18 },
          { type: 'osc', wave: 'sine', freq: 4180, start: 0.15, dur: 0.19, gain: 0.17, attack: 0.002, release: 0.17 },
          { type: 'noise', color: 'white', start: 0.00, dur: 0.035, gain: 0.12, attack: 0.001, release: 0.028, filter: { type: 'highpass', freq: 4200 } },
        ],
      },
      // 징병: 짧은 발걸음 + 창대 맞부딪힘 (spears/footsteps, short)
      recruit: {
        name: 'recruit',
        duration: 0.38,
        layers: [
          // 쿵·쿵 발걸음 2회
          { type: 'noise', color: 'brown', start: 0.00, dur: 0.085, gain: 0.30, attack: 0.004, release: 0.068, filter: { type: 'lowpass', freq: 340 } },
          { type: 'osc', wave: 'sine', freq: 118, freqEnd: 62, start: 0.00, dur: 0.09, gain: 0.28, attack: 0.003, release: 0.075 },
          { type: 'noise', color: 'brown', start: 0.13, dur: 0.085, gain: 0.32, attack: 0.004, release: 0.068, filter: { type: 'lowpass', freq: 360 } },
          { type: 'osc', wave: 'sine', freq: 124, freqEnd: 66, start: 0.13, dur: 0.09, gain: 0.28, attack: 0.003, release: 0.075 },
          // 창대/갑옷 철컥
          { type: 'noise', color: 'white', start: 0.23, dur: 0.065, gain: 0.22, attack: 0.001, release: 0.055, filter: { type: 'bandpass', freq: 3200, freqEnd: 1900, q: 3.0 } },
          { type: 'osc', wave: 'triangle', freq: 1480, freqEnd: 1120, start: 0.23, dur: 0.12, gain: 0.16, attack: 0.002, release: 0.10 },
        ],
      },
      // 진군: 짧은 군북 연타 + 소라 고동(호라가이) 울림 (short war drum roll + conch-like horn)
      march: {
        name: 'march',
        duration: 0.80,
        layers: [
          // 짧은 군북(타이코) 3연타
          { type: 'osc', wave: 'sine', freq: 132, freqEnd: 62, start: 0.00, dur: 0.11, gain: 0.32, attack: 0.002, release: 0.09 },
          { type: 'osc', wave: 'sine', freq: 138, freqEnd: 64, start: 0.09, dur: 0.11, gain: 0.34, attack: 0.002, release: 0.09 },
          { type: 'osc', wave: 'sine', freq: 148, freqEnd: 58, start: 0.18, dur: 0.22, gain: 0.42, attack: 0.002, release: 0.19 },
          // 소라 나팔(호라가이): 거칠고 깊게 끌어올리는 관악 울림
          { type: 'osc', wave: 'sawtooth', freq: noteFreq(50), freqEnd: noteFreq(57), start: 0.20, dur: 0.56, gain: 0.20, attack: 0.07, release: 0.28, filter: { type: 'bandpass', freq: 520, freqEnd: 920, q: 2.2 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(57), freqEnd: noteFreq(62), start: 0.24, dur: 0.52, gain: 0.24, attack: 0.08, release: 0.28, filter: { type: 'lowpass', freq: 1400, freqEnd: 880 } },
          { type: 'noise', color: 'white', start: 0.20, dur: 0.44, gain: 0.11, attack: 0.06, release: 0.24, filter: { type: 'bandpass', freq: 1100, freqEnd: 780, q: 3.2 } },
        ],
      },
      // 전투: 안개 우물에서 나무 토큰들이 쏟아져 부딪히는 연쇄 딸깍 (cascading wooden clacks)
      battle: {
        name: 'battle',
        duration: 0.68,
        layers: [
          { type: 'osc', wave: 'triangle', freq: 880, freqEnd: 470, start: 0.00, dur: 0.075, gain: 0.28, attack: 0.001, release: 0.062, filter: { type: 'bandpass', freq: 1300, q: 2.0 } },
          { type: 'noise', color: 'white', start: 0.00, dur: 0.055, gain: 0.24, attack: 0.001, release: 0.044, filter: { type: 'bandpass', freq: 2400, freqEnd: 1200, q: 1.8 } },
          { type: 'osc', wave: 'triangle', freq: 720, freqEnd: 380, start: 0.075, dur: 0.075, gain: 0.27, attack: 0.001, release: 0.062, filter: { type: 'bandpass', freq: 1120, q: 2.0 } },
          { type: 'osc', wave: 'triangle', freq: 960, freqEnd: 520, start: 0.15, dur: 0.075, gain: 0.26, attack: 0.001, release: 0.062, filter: { type: 'bandpass', freq: 1480, q: 2.0 } },
          { type: 'osc', wave: 'triangle', freq: 640, freqEnd: 340, start: 0.23, dur: 0.085, gain: 0.28, attack: 0.001, release: 0.070, filter: { type: 'bandpass', freq: 980, q: 1.8 } },
          { type: 'osc', wave: 'triangle', freq: 810, freqEnd: 410, start: 0.32, dur: 0.09, gain: 0.25, attack: 0.001, release: 0.075, filter: { type: 'bandpass', freq: 1240, q: 1.8 } },
          { type: 'osc', wave: 'sine', freq: 520, freqEnd: 260, start: 0.43, dur: 0.12, gain: 0.22, attack: 0.002, release: 0.10, filter: { type: 'lowpass', freq: 920 } },
          // 우물 돌벽 속 깊은 울림
          { type: 'osc', wave: 'sine', freq: 165, freqEnd: 98, start: 0.02, dur: 0.62, gain: 0.18, attack: 0.015, release: 0.48, filter: { type: 'lowpass', freq: 360 } },
        ],
      },
      // 전투 승리: 힘찬 북 한 방 + 짧은 상승 승전 선율 (D5 → F5 → A5)
      'win-battle': {
        name: 'win-battle',
        duration: 0.72,
        layers: [
          { type: 'osc', wave: 'sine', freq: 142, freqEnd: 62, start: 0.00, dur: 0.24, gain: 0.36, attack: 0.002, release: 0.20, filter: { type: 'lowpass', freq: 380 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0.02, dur: 0.22, gain: 0.24, attack: 0.008, release: 0.17, filter: { type: 'lowpass', freq: 2200 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(77), start: 0.14, dur: 0.24, gain: 0.26, attack: 0.008, release: 0.19, filter: { type: 'lowpass', freq: 2400 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.26, dur: 0.44, gain: 0.32, attack: 0.010, release: 0.38 },
        ],
      },
      // 전투 패배: 낮게 가라앉는 북 + 짧은 하강 피리 음 (F4 → D4 → C4)
      'lose-battle': {
        name: 'lose-battle',
        duration: 0.56,
        layers: [
          { type: 'osc', wave: 'sine', freq: 112, freqEnd: 56, start: 0.00, dur: 0.22, gain: 0.26, attack: 0.004, release: 0.18, filter: { type: 'lowpass', freq: 280 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(65), freqEnd: noteFreq(62), start: 0.04, dur: 0.24, gain: 0.22, attack: 0.012, release: 0.18, filter: { type: 'lowpass', freq: 1200 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(62), freqEnd: noteFreq(60), start: 0.24, dur: 0.30, gain: 0.22, attack: 0.014, release: 0.24 },
        ],
      },
      // 축성: 나무 망치질 3회 (hammer on wood x3)
      build: {
        name: 'build',
        duration: 0.62,
        layers: [
          // 1타
          { type: 'osc', wave: 'triangle', freq: 490, freqEnd: 220, start: 0.00, dur: 0.11, gain: 0.30, attack: 0.001, release: 0.095, filter: { type: 'bandpass', freq: 920, q: 1.5 } },
          { type: 'osc', wave: 'sine', freq: 190, freqEnd: 92, start: 0.00, dur: 0.13, gain: 0.34, attack: 0.002, release: 0.11, filter: { type: 'lowpass', freq: 480 } },
          // 2타
          { type: 'osc', wave: 'triangle', freq: 520, freqEnd: 235, start: 0.18, dur: 0.11, gain: 0.32, attack: 0.001, release: 0.095, filter: { type: 'bandpass', freq: 960, q: 1.5 } },
          { type: 'osc', wave: 'sine', freq: 200, freqEnd: 96, start: 0.18, dur: 0.13, gain: 0.36, attack: 0.002, release: 0.11, filter: { type: 'lowpass', freq: 500 } },
          // 3타 (마무리 묵직하게)
          { type: 'osc', wave: 'triangle', freq: 560, freqEnd: 250, start: 0.36, dur: 0.16, gain: 0.34, attack: 0.001, release: 0.14, filter: { type: 'bandpass', freq: 1020, q: 1.4 } },
          { type: 'osc', wave: 'sine', freq: 215, freqEnd: 88, start: 0.36, dur: 0.24, gain: 0.40, attack: 0.002, release: 0.21, filter: { type: 'lowpass', freq: 520 } },
        ],
      },
      // 점수 계산: 산사 범종(temple bell) 깊고 긴 울림
      score: {
        name: 'score',
        duration: 1.50,
        layers: [
          // 당목(나무 종채) 타격음
          { type: 'noise', color: 'brown', start: 0.00, dur: 0.06, gain: 0.26, attack: 0.002, release: 0.048, filter: { type: 'lowpass', freq: 620 } },
          // 범종 기음 (D3 = 146.83Hz) + 장엄한 비화성 금속 배음들
          { type: 'osc', wave: 'sine', freq: noteFreq(50), start: 0.005, dur: 1.48, gain: 0.38, attack: 0.006, release: 1.42 },
          { type: 'osc', wave: 'sine', freq: noteFreq(50) * 2.0, start: 0.005, dur: 1.24, gain: 0.22, attack: 0.004, release: 1.18 },
          { type: 'osc', wave: 'sine', freq: noteFreq(50) * 2.76, start: 0.005, dur: 0.92, gain: 0.15, attack: 0.003, release: 0.88 },
          { type: 'osc', wave: 'sine', freq: noteFreq(50) * 4.07, start: 0.005, dur: 0.56, gain: 0.09, attack: 0.002, release: 0.53 },
        ],
      },
      // 게임 승리: 장엄한 북 + D마이너 펜타토닉 상승 승전 팡파르 (D5 → F5 → G5 → A5 → D6)
      win: {
        name: 'win',
        duration: 1.68,
        layers: [
          { type: 'osc', wave: 'sine', freq: 146, freqEnd: 58, start: 0.00, dur: 0.38, gain: 0.40, attack: 0.003, release: 0.34, filter: { type: 'lowpass', freq: 360 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(74), start: 0.02, dur: 0.36, gain: 0.25, attack: 0.012, release: 0.28, filter: { type: 'lowpass', freq: 2200, freqEnd: 1300 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(77), start: 0.17, dur: 0.38, gain: 0.27, attack: 0.012, release: 0.30, filter: { type: 'lowpass', freq: 2400, freqEnd: 1400 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(79), start: 0.32, dur: 0.42, gain: 0.29, attack: 0.012, release: 0.34 },
          { type: 'osc', wave: 'sine', freq: noteFreq(81), start: 0.47, dur: 0.46, gain: 0.31, attack: 0.012, release: 0.38 },
          { type: 'osc', wave: 'sine', freq: noteFreq(86), start: 0.62, dur: 1.04, gain: 0.36, attack: 0.016, release: 0.94 },
        ],
      },
      // 게임 패배: 안개 속으로 사라지는 차분한 하강 샤쿠하치 선율 (A4 → G4 → F4 → D4)
      defeat: {
        name: 'defeat',
        duration: 1.54,
        layers: [
          { type: 'osc', wave: 'triangle', freq: noteFreq(69), start: 0.00, dur: 0.38, gain: 0.25, attack: 0.020, release: 0.30, filter: { type: 'lowpass', freq: 1350 } },
          { type: 'osc', wave: 'triangle', freq: noteFreq(67), start: 0.28, dur: 0.38, gain: 0.24, attack: 0.020, release: 0.30, filter: { type: 'lowpass', freq: 1240 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(65), start: 0.56, dur: 0.40, gain: 0.23, attack: 0.022, release: 0.32 },
          { type: 'osc', wave: 'sine', freq: noteFreq(62), start: 0.84, dur: 0.68, gain: 0.28, attack: 0.024, release: 0.58 },
        ],
      },
      // 행동 카드 뒤집기: 나무 패를 탁자 위에 또렷하게 뒤집어 놓는 소리 (crisp wooden card flip)
      flip: {
        name: 'flip',
        duration: 0.16,
        layers: [
          { type: 'noise', color: 'white', start: 0.00, dur: 0.032, gain: 0.15, attack: 0.002, release: 0.024, filter: { type: 'bandpass', freq: 1800, freqEnd: 3400, q: 2.0 } },
          { type: 'noise', color: 'white', start: 0.055, dur: 0.030, gain: 0.24, attack: 0.001, release: 0.024, filter: { type: 'bandpass', freq: 2600, freqEnd: 1400, q: 2.4 } },
          { type: 'osc', wave: 'triangle', freq: 980, freqEnd: 490, start: 0.055, dur: 0.065, gain: 0.26, attack: 0.001, release: 0.054, filter: { type: 'bandpass', freq: 1450, q: 1.9 } },
          { type: 'osc', wave: 'sine', freq: 260, freqEnd: 140, start: 0.058, dur: 0.085, gain: 0.22, attack: 0.002, release: 0.072, filter: { type: 'lowpass', freq: 600 } },
        ],
      },
      // 안개 탑 투입: 여러 나무 큐브가 속 빈 나무 탑 안으로 떨어지며 굴러 부딪히는 소리 (cubes rattling down hollow tower)
      'tower-in': {
        name: 'tower-in',
        duration: 0.62,
        layers: [
          { type: 'noise', color: 'brown', start: 0.00, dur: 0.070, gain: 0.20, attack: 0.002, release: 0.055, filter: { type: 'bandpass', freq: 1400, freqEnd: 850, q: 1.5 } },
          { type: 'osc', wave: 'sine', freq: 195, freqEnd: 135, start: 0.02, dur: 0.56, gain: 0.19, attack: 0.012, release: 0.44, filter: { type: 'lowpass', freq: 420 } },
          { type: 'osc', wave: 'triangle', freq: 940, freqEnd: 540, start: 0.00, dur: 0.068, gain: 0.24, attack: 0.001, release: 0.056, filter: { type: 'bandpass', freq: 1400, q: 2.1 } },
          { type: 'osc', wave: 'triangle', freq: 820, freqEnd: 460, start: 0.075, dur: 0.070, gain: 0.25, attack: 0.001, release: 0.058, filter: { type: 'bandpass', freq: 1220, q: 2.0 } },
          { type: 'osc', wave: 'triangle', freq: 760, freqEnd: 420, start: 0.145, dur: 0.072, gain: 0.24, attack: 0.001, release: 0.060, filter: { type: 'bandpass', freq: 1100, q: 2.0 } },
          { type: 'osc', wave: 'triangle', freq: 670, freqEnd: 370, start: 0.225, dur: 0.078, gain: 0.23, attack: 0.001, release: 0.064, filter: { type: 'bandpass', freq: 980, q: 1.9 } },
          { type: 'osc', wave: 'triangle', freq: 590, freqEnd: 320, start: 0.315, dur: 0.085, gain: 0.21, attack: 0.001, release: 0.070, filter: { type: 'bandpass', freq: 860, q: 1.8 } },
          { type: 'osc', wave: 'triangle', freq: 510, freqEnd: 280, start: 0.420, dur: 0.100, gain: 0.18, attack: 0.002, release: 0.082, filter: { type: 'bandpass', freq: 760, q: 1.7 } },
        ],
      },
      // 안개 탑 배출: 나무 큐브들이 아래 나무 쟁반 위로 쏟아져 구르는 소리 (cubes tumbling out onto wooden tray)
      'tower-out': {
        name: 'tower-out',
        duration: 0.58,
        layers: [
          { type: 'noise', color: 'white', start: 0.00, dur: 0.080, gain: 0.20, attack: 0.002, release: 0.065, filter: { type: 'bandpass', freq: 2100, freqEnd: 1300, q: 1.6 } },
          { type: 'osc', wave: 'sine', freq: 290, freqEnd: 165, start: 0.03, dur: 0.12, gain: 0.22, attack: 0.002, release: 0.10, filter: { type: 'lowpass', freq: 700 } },
          { type: 'osc', wave: 'triangle', freq: 1080, freqEnd: 620, start: 0.020, dur: 0.060, gain: 0.25, attack: 0.001, release: 0.048, filter: { type: 'bandpass', freq: 1850, q: 2.1 } },
          { type: 'osc', wave: 'triangle', freq: 920, freqEnd: 520, start: 0.070, dur: 0.062, gain: 0.26, attack: 0.001, release: 0.050, filter: { type: 'bandpass', freq: 1600, q: 2.0 } },
          { type: 'osc', wave: 'triangle', freq: 1160, freqEnd: 670, start: 0.125, dur: 0.058, gain: 0.24, attack: 0.001, release: 0.046, filter: { type: 'bandpass', freq: 2050, q: 2.1 } },
          { type: 'osc', wave: 'triangle', freq: 860, freqEnd: 480, start: 0.190, dur: 0.068, gain: 0.25, attack: 0.001, release: 0.056, filter: { type: 'bandpass', freq: 1480, q: 1.9 } },
          { type: 'osc', wave: 'triangle', freq: 990, freqEnd: 550, start: 0.275, dur: 0.075, gain: 0.22, attack: 0.001, release: 0.062, filter: { type: 'bandpass', freq: 1700, q: 1.9 } },
          { type: 'osc', wave: 'triangle', freq: 780, freqEnd: 430, start: 0.380, dur: 0.095, gain: 0.19, attack: 0.002, release: 0.078, filter: { type: 'bandpass', freq: 1350, q: 1.8 } },
        ],
      },
      // 새 계절: 부드럽게 퍼지는 작은 징 울림 (soft gong for a new season)
      season: {
        name: 'season',
        duration: 1.25,
        layers: [
          { type: 'noise', color: 'brown', start: 0.00, dur: 0.070, gain: 0.14, attack: 0.006, release: 0.055, filter: { type: 'lowpass', freq: 480 } },
          { type: 'osc', wave: 'sine', freq: noteFreq(57), start: 0.010, dur: 1.22, gain: 0.24, attack: 0.025, release: 1.15 },
          { type: 'osc', wave: 'sine', freq: noteFreq(57) * 1.5, start: 0.015, dur: 1.05, gain: 0.14, attack: 0.030, release: 0.98 },
          { type: 'osc', wave: 'sine', freq: noteFreq(57) * 2.38, start: 0.012, dur: 0.78, gain: 0.09, attack: 0.020, release: 0.72 },
          { type: 'osc', wave: 'triangle', freq: noteFreq(57) * 3.12, start: 0.020, dur: 0.52, gain: 0.05, attack: 0.025, release: 0.46, filter: { type: 'lowpass', freq: 1600, freqEnd: 900 } },
        ],
      },
      // 지도 탭: 아주 부드러운 종이 지도 탭 (very soft paper tap)
      'tap-map': {
        name: 'tap-map',
        duration: 0.07,
        layers: [
          { type: 'noise', color: 'white', start: 0.00, dur: 0.032, gain: 0.11, attack: 0.002, release: 0.026, filter: { type: 'bandpass', freq: 1650, freqEnd: 980, q: 1.6 } },
          { type: 'osc', wave: 'sine', freq: 310, freqEnd: 195, start: 0.001, dur: 0.045, gain: 0.09, attack: 0.002, release: 0.038, filter: { type: 'lowpass', freq: 650 } },
        ],
      },
    };

    if (!recipes[name]) {
      throw new Error(`Unknown SFX name: ${name}`);
    }
    return recipes[name];
  };

  // 16마디 D 마이너 펜타토닉(D, F, G, A, C — 음클래스 {0, 2, 5, 7, 9}) 4/4박자 전국시대 안개 루프
  // 열린 5도/4도 안개 드론 패드: [저음 midi, 상성 midi] (모두 D마이너 펜타토닉)
  const MIST_CHORDS = [
    [50, 57], [50, 57], [48, 55], [50, 57], // D5, D5, C5, D5
    [53, 60], [55, 62], [48, 55], [50, 57], // F5, G5, C5, D5
    [55, 62], [53, 60], [48, 55], [50, 57], // G5, F5, C5, D5
    [53, 60], [48, 55], [55, 62], [50, 57], // F5, C5, G5, D5
  ];

  // 고토(koto) 4박 뜯기 패턴 — 차분하면서 긴장감 있는 전국시대 반주 (모두 {0, 2, 5, 7, 9})
  const KOTO_PATTERNS = [
    [50, 57, 62, 57], [50, 57, 65, 62], [48, 55, 60, 55], [50, 57, 62, 60],
    [53, 60, 65, 60], [55, 62, 67, 62], [48, 55, 60, 62], [50, 57, 62, 57],
    [55, 62, 67, 65], [53, 60, 65, 62], [48, 55, 60, 57], [50, 57, 62, 65],
    [53, 60, 65, 60], [48, 55, 60, 62], [55, 62, 65, 60], [50, 57, 62, 57],
  ];

  // 오리지널 샤쿠하치(shakuhachi) 숨결 대나무 피리 주선율 (4/4박자): [시작박(0..4), 길이박, midi]
  // 여백(間)을 살려 고요하면서 팽팽한 긴장감을 준다 (모두 D마이너 펜타토닉 {0, 2, 5, 7, 9})
  const SHAKUHACHI_MELODY = [
    [[0.0, 1.8, 74], [2.0, 1.6, 77]],                                  // D5~ - F5~
    [[0.0, 1.2, 79], [1.5, 0.5, 77], [2.0, 1.8, 74]],                  // G5 - F5 - D5~
    [[0.0, 1.5, 72], [1.5, 0.5, 74], [2.0, 1.8, 69]],                  // C5 - D5 - A4~
    [[0.0, 2.8, 74]],                                                  // D5~~~ (안개 여백)
    [[0.0, 1.4, 77], [1.5, 0.5, 79], [2.0, 1.8, 81]],                  // F5 - G5 - A5~
    [[0.0, 1.0, 79], [1.0, 1.0, 77], [2.0, 1.8, 74]],                  // G5 - F5 - D5~
    [[0.0, 1.4, 72], [1.5, 0.5, 69], [2.0, 1.8, 67]],                  // C5 - A4 - G4~
    [[0.0, 3.0, 69]],                                                  // A4~~~
    [[0.0, 1.5, 79], [1.5, 0.5, 81], [2.0, 1.8, 84]],                  // G5 - A5 - C6~
    [[0.0, 1.2, 81], [1.5, 0.5, 79], [2.0, 1.8, 77]],                  // A5 - G5 - F5~
    [[0.0, 1.0, 74], [1.0, 1.0, 72], [2.0, 1.8, 69]],                  // D5 - C5 - A4~
    [[0.0, 2.8, 74]],                                                  // D5~~~
    [[0.0, 1.4, 77], [1.5, 0.5, 74], [2.0, 1.0, 72], [3.0, 0.9, 69]], // F5 - D5 - C5 - A4
    [[0.0, 1.5, 72], [1.5, 0.5, 74], [2.0, 1.8, 77]],                  // C5 - D5 - F5~
    [[0.0, 1.2, 74], [1.5, 0.5, 72], [2.0, 1.8, 69]],                  // D5 - C5 - A4~
    [[0.0, 3.3, 62]],                                                  // D4~~~ (깊은 마무리)
  ];

  const VOICE_ORDER = { mist: 0, taiko: 1, koto: 2, shakuhachi: 3 };

  const buildMusic = ({ bars = 16, bpm = 84 } = {}) => {
    const beatsPerBar = 4;
    const beat = 60 / bpm; // 84bpm → 0.7143s/박, 16마디 ≈ 45.714s
    const lengthSec = bars * beatsPerBar * beat;
    const events = [];
    const add = (t, dur, voice, gain, extra) => events.push(Object.assign({ t, dur, voice, gain }, extra));

    for (let bar = 0; bar < bars; bar++) {
      const start = bar * beatsPerBar * beat;
      const k = bar % 16;

      // 안개 드론 패드 (열린 5도 저음 울림)
      const [mLo, mHi] = MIST_CHORDS[k];
      const padDur = Math.min(beatsPerBar * beat * 0.96, lengthSec - start);
      if (padDur > 0) {
        add(start, padDur, 'mist', 0.13, { midi: mLo });
        add(start, padDur, 'mist', 0.09, { midi: mHi });
      }

      // 낮은 타이코(taiko) 맥박 — 1박 묵직한 저음, 3박 은은한 응답, 짝수 마디 3.5박 긴장 림
      const t1Dur = Math.min(0.42 * beat, lengthSec - start);
      if (t1Dur > 0) add(start, t1Dur, 'taiko', 0.24, { kind: 'low' });
      const t3 = start + 2 * beat;
      const t3Dur = Math.min(0.36 * beat, lengthSec - t3);
      if (t3Dur > 0) add(t3, t3Dur, 'taiko', k % 2 === 0 ? 0.16 : 0.19, { kind: 'low' });
      if (k % 2 === 1) {
        const tRim = start + 3.5 * beat;
        const rimDur = Math.min(0.22 * beat, lengthSec - tRim);
        if (rimDur > 0) add(tRim, rimDur, 'taiko', 0.13, { kind: 'rim' });
      }

      // 고토(koto) 4박 뜯기 반주
      const kPat = KOTO_PATTERNS[k];
      for (let b = 0; b < 4; b++) {
        const t = start + b * beat;
        const dur = Math.min(1.4 * beat, lengthSec - t);
        if (dur > 0) {
          add(t, dur, 'koto', b === 0 ? 0.24 : 0.17, { midi: kPat[b] });
        }
      }

      // 샤쿠하치(shakuhachi) 오리지널 주선율
      SHAKUHACHI_MELODY[k].forEach(([off, len, midi], idx) => {
        const t = start + off * beat;
        const dur = Math.min(len * beat * 0.94, lengthSec - t);
        if (dur > 0) {
          add(t, dur, 'shakuhachi', idx === 0 ? 0.30 : 0.25, { midi });
        }
      });
    }

    events.sort((x, y) => (x.t - y.t) || (VOICE_ORDER[x.voice] - VOICE_ORDER[y.voice]));
    return { bpm, beatsPerBar, timeSignature: '4/4', scale: 'D-minor-pentatonic', beat, lengthSec, events };
  };

  return {
    noteFreq,
    SFX_NAMES,
    sfxRecipe,
    buildMusic,
  };
}));
