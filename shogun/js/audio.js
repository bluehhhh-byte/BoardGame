/* 쇼군 효과음 — WebAudio 짧은 톤. 외부 파일 없음. */
(function (root) {
  'use strict';
  let ctx = null, on = true;
  try { on = localStorage.getItem('shogun-sound') !== '0'; } catch (e) { /* 저장소 사용 불가 */ }
  const RECIPES = {
    click: [[520, 0.05, 'triangle']],
    build: [[330, 0.07, 'square'], [495, 0.09, 'square']],
    battle: [[140, 0.12, 'sawtooth'], [90, 0.16, 'sawtooth']],
    win: [[392, 0.1, 'triangle'], [523, 0.1, 'triangle'], [659, 0.16, 'triangle']],
    score: [[440, 0.08, 'sine'], [554, 0.08, 'sine'], [660, 0.14, 'sine']]
  };
  function play(name) {
    if (!on) return;
    try {
      const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
      ctx = ctx || new AC();
      let t = ctx.currentTime;
      (RECIPES[name] || RECIPES.click).forEach(([f, d, w]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = w; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + d + 0.02); t += d * 0.9;
      });
    } catch (e) { /* 오디오 불가 환경 무시 */ }
  }
  function toggle() { on = !on; try { localStorage.setItem('shogun-sound', on ? '1' : '0'); } catch (e) { /* ignore */ } return on; }
  root.ShogunAudio = { play, toggle, isOn: () => on };
})(typeof self !== 'undefined' ? self : this);
