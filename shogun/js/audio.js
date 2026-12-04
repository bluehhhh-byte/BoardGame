/* 쇼군 전장 사운드 — 다이코 북 · 호라가이 소라 나팔 · 칼날/큐브 타워 · 축성 고토 · 동전 · 겨울 바람 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShogunAudio = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEY = 'shogun-sound';
  let on = true;
  try { const v = localStorage.getItem(KEY); if (v === '0') on = false; } catch (e) { /* ignore */ }
  let ctx = null;

  function ac() {
    if (!on || typeof window === 'undefined') return null;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    if (!ctx) ctx = new C();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, dur, type, vol, delay, endFreq) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.1, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function taiko(pitch, delay, vol) {
    tone((pitch || 115) * 1.45, 0.28, 'triangle', vol || 0.26, delay || 0, (pitch || 115) * 0.48);
    tone((pitch || 115) * 0.72, 0.22, 'sine', (vol || 0.26) * 0.8, delay || 0, 42);
  }

  // 호라가이(전쟁 소라 나팔)
  function horagai() {
    tone(196, 0.55, 'sawtooth', 0.06, 0, 212);
    tone(293.66, 0.58, 'triangle', 0.09, 0.04, 311);
  }

  // 큐브 타워 낙하 + 칼날 부딪힘
  function battle() {
    horagai();
    for (let i = 0; i < 8; i++) {
      const f = 300 + ((i * 137) % 520);
      tone(f, 0.045, 'square', 0.04, 0.18 + i * 0.045);
    }
    taiko(96, 0.56, 0.3);
  }

  // 고토 + 목수 망치 (축성)
  function build() {
    tone(293.66, 0.24, 'triangle', 0.1, 0);
    tone(440.00, 0.24, 'triangle', 0.1, 0.08);
    tone(587.33, 0.30, 'triangle', 0.11, 0.16);
  }

  // 쌀/세금 징발
  function harvest() {
    tone(587.33, 0.12, 'sine', 0.07, 0);
    tone(880.00, 0.16, 'sine', 0.07, 0.06);
  }

  // 반란/경고
  function revolt() {
    taiko(130, 0, 0.26);
    taiko(90, 0.15, 0.28);
    tone(155, 0.35, 'sawtooth', 0.055, 0.18, 125);
  }

  // 겨울 결산
  function score() {
    [587.33, 466.16, 440.00, 349.23, 293.66].forEach((f, i) => tone(f, 0.28, 'triangle', 0.09, i * 0.09));
  }

  // 최종 승리
  function win() {
    taiko(110, 0, 0.28);
    [293.66, 349.23, 440.00, 587.33, 659.25].forEach((f, i) => tone(f, 0.36, 'triangle', 0.11, 0.06 + i * 0.1));
    taiko(95, 0.55, 0.3);
  }

  function play(kind) {
    if (!on) return;
    if (kind === 'click') tone(520, 0.055, 'triangle', 0.06, 0, 440);
    else if (kind === 'phase') taiko(118, 0, 0.24);
    else if (kind === 'battle') battle();
    else if (kind === 'build') build();
    else if (kind === 'harvest') harvest();
    else if (kind === 'revolt') revolt();
    else if (kind === 'score') score();
    else if (kind === 'win') win();
  }

  function toggle() {
    on = !on;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
    if (on) play('click');
    return on;
  }

  return { play, toggle, isOn: () => on };
});
