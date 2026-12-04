/**
 * 모자이크 광장 소리: 외부 음원 없이 Web Audio로 카드 선택·유리 타일 놓기·무늬 완성·보석 차임·타일 균열·바람·셔플 효과음과
 * 햇살 지중해 광장(만돌린·나일론 기타 플럭 + 가벼운 손타악기) 배경 음악을 합성한다.
 * 레시피(효과음)와 악보(음악)는 audio-core.js의 순수 데이터이고, 이 파일은 그것을 재생만 한다.
 * 전역 PlazaAudio: play(name, delay), startMusic(), stopMusic(), toggleSfx(), toggleMusic(), isSfxOn(), isMusicOn(), unlock()
 *  - 브라우저 정책 때문에 첫 클릭/키 입력 뒤에야 소리가 난다(unlock이 처리).
 *  - 설정은 localStorage에 저장하고(실패해도 동작), 탭이 숨겨지면 음악을 멈춘다.
 */
(function (root) {
  'use strict';
  const Core = root.PlazaAudioCore;
  if (!Core || typeof window === 'undefined') return;

  const KEY_SFX = 'plaza-sound-sfx', KEY_MUSIC = 'plaza-sound-music';
  const LOOKAHEAD = 1.4, TICK_MS = 250;
  const store = {
    get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* 저장 불가 환경은 무시 */ } },
  };

  let ctx = null, master = null, sfxBus = null, musicBus = null;
  let sfxOn = store.get(KEY_SFX) !== 'off';
  let musicOn = store.get(KEY_MUSIC) !== 'off';
  let timer = null, music = null, loopOrigin = 0, loopIndex = 0, evIndex = 0;
  const noiseBuffers = new WeakMap();
  const TRIM = {
    pick: 0.86,
    place: 0.92,
    pattern: 0.92,
    gem: 0.96,
    crack: 0.94,
    wind: 0.88,
    swap: 0.86,
    win: 0.95,
    lose: 0.90,
  };

  // ---- 노이즈 버퍼 (컨텍스트마다 한 번, 결정적 난수) ----
  function noiseBuffer(c, color) {
    let m = noiseBuffers.get(c);
    if (!m) { m = {}; noiseBuffers.set(c, m); }
    if (m[color]) return m[color];
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let seed = color === 'brown' ? 51923 : 73917, last = 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
    for (let i = 0; i < len; i++) {
      const w = rnd();
      if (color === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    m[color] = buf;
    return buf;
  }

  // ---- 레이어 하나를 렌더링: when(초) 시각에 시작 ----
  function renderLayer(c, dest, L, when, gainScale) {
    const t0 = when + L.start, t1 = t0 + L.dur;
    const env = c.createGain();
    const peak = Math.max(0.0001, L.gain * (gainScale || 1));
    const attack = Math.min(L.attack !== undefined ? L.attack : 0.004, L.dur);
    const release = Math.min(L.release !== undefined ? L.release : Math.min(0.08, L.dur * 0.6), L.dur - attack);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + Math.max(0.001, attack));
    env.gain.setValueAtTime(peak, Math.max(t0 + attack, t1 - release));
    env.gain.exponentialRampToValueAtTime(0.0001, t1);

    let src;
    if (L.type === 'osc') {
      src = c.createOscillator();
      src.type = L.wave;
      src.frequency.setValueAtTime(L.freq, t0);
      if (L.freqEnd !== undefined) src.frequency.exponentialRampToValueAtTime(L.freqEnd, t1);
    } else {
      src = c.createBufferSource();
      src.buffer = noiseBuffer(c, L.color);
      src.loop = true;
    }
    let node = src;
    if (L.filter) {
      const f = c.createBiquadFilter();
      f.type = L.filter.type;
      f.Q.value = L.filter.q !== undefined ? L.filter.q : 1;
      f.frequency.setValueAtTime(L.filter.freq, t0);
      if (L.filter.freqEnd !== undefined) f.frequency.exponentialRampToValueAtTime(L.filter.freqEnd, t1);
      node.connect(f); node = f;
    }
    node.connect(env); env.connect(dest);
    src.start(t0); src.stop(t1 + 0.03);
  }

  function renderRecipe(c, dest, recipe, when, gainScale) {
    for (const L of recipe.layers) renderLayer(c, dest, L, when, gainScale);
  }

  // ---- 햇살 지중해 광장 배경 음악 이벤트 렌더링 ----
  function renderMusicEvent(c, dest, e, at) {
    const mk = (o) => renderLayer(c, dest, Object.assign({ start: 0 }, o), at, 1);
    if (e.voice === 'perc') {
      if (e.kind === 'cajon') {
        mk({ type: 'osc', wave: 'sine', freq: 138, freqEnd: 68, dur: Math.min(0.14, e.dur), gain: e.gain * 0.55, attack: 0.002, release: Math.min(0.12, e.dur * 0.85) });
        mk({ type: 'noise', color: 'brown', dur: Math.min(0.09, e.dur), gain: e.gain * 0.25, attack: 0.002, release: Math.min(0.075, e.dur * 0.8), filter: { type: 'lowpass', freq: 480 } });
      } else if (e.kind === 'tap') {
        mk({ type: 'osc', wave: 'triangle', freq: 620, freqEnd: 380, dur: Math.min(0.055, e.dur), gain: e.gain * 0.36, attack: 0.001, release: Math.min(0.048, e.dur * 0.85), filter: { type: 'bandpass', freq: 1450, q: 2.0 } });
        mk({ type: 'noise', color: 'white', dur: Math.min(0.04, e.dur), gain: e.gain * 0.24, attack: 0.001, release: Math.min(0.035, e.dur * 0.85), filter: { type: 'bandpass', freq: 2600, q: 2.2 } });
      } else {
        // shaker
        mk({ type: 'noise', color: 'white', dur: Math.min(0.075, e.dur), gain: e.gain * 0.26, attack: 0.008, release: Math.min(0.058, e.dur * 0.8), filter: { type: 'highpass', freq: 5200 } });
      }
      return;
    }

    const f = Core.noteFreq(e.midi);
    if (e.voice === 'pad') {
      mk({ type: 'osc', wave: 'sine', freq: f, dur: e.dur, gain: e.gain * 0.42, attack: Math.min(0.55, e.dur * 0.30), release: Math.min(0.85, e.dur * 0.42) });
      mk({ type: 'osc', wave: 'triangle', freq: f * 1.002, dur: e.dur, gain: e.gain * 0.16, attack: Math.min(0.6, e.dur * 0.34), release: Math.min(0.85, e.dur * 0.42), filter: { type: 'lowpass', freq: 880 } });
    } else if (e.voice === 'bass') {
      mk({ type: 'osc', wave: 'sine', freq: f, dur: e.dur, gain: e.gain * 0.44, attack: 0.012, release: Math.min(0.52, e.dur * 0.65) });
      mk({ type: 'osc', wave: 'triangle', freq: f, dur: e.dur * 0.78, gain: e.gain * 0.15, attack: 0.008, release: Math.min(0.42, e.dur * 0.55), filter: { type: 'lowpass', freq: 440 } });
    } else if (e.voice === 'guitar') {
      // 나일론 기타 플럭
      mk({ type: 'osc', wave: 'triangle', freq: f, dur: e.dur, gain: e.gain * 0.36, attack: 0.003, release: Math.min(0.48, e.dur * 0.88), filter: { type: 'lowpass', freq: 2300, freqEnd: 780 } });
      mk({ type: 'osc', wave: 'sine', freq: f * 2, dur: e.dur * 0.34, gain: e.gain * 0.10, attack: 0.002, release: Math.min(0.20, e.dur * 0.32) });
    } else if (e.voice === 'mandolin') {
      // 맑고 찰랑이는 지중해 만돌린 이중 현 플럭 (미세한 디튠 쌍현 + 2배 배음)
      mk({ type: 'osc', wave: 'triangle', freq: f, dur: e.dur, gain: e.gain * 0.30, attack: 0.002, release: Math.min(0.36, e.dur * 0.86), filter: { type: 'lowpass', freq: 3400, freqEnd: 1200 } });
      mk({ type: 'osc', wave: 'triangle', freq: f * 1.0035, dur: e.dur * 0.85, gain: e.gain * 0.16, attack: 0.003, release: Math.min(0.30, e.dur * 0.78), filter: { type: 'lowpass', freq: 3100, freqEnd: 1100 } });
      mk({ type: 'osc', wave: 'sine', freq: f * 2, dur: Math.min(0.14, e.dur * 0.35), gain: e.gain * 0.10, attack: 0.001, release: Math.min(0.11, e.dur * 0.30) });
    }
  }

  // ---- 컨텍스트 ----
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
      master = ctx.createGain(); master.gain.value = 0.9;
      sfxBus = ctx.createGain(); sfxBus.gain.value = 1;
      sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
      musicBus = null;
    } catch (e) { ctx = null; }
    return ctx;
  }

  function play(name, delay) {
    if (!sfxOn) return;
    const c = ensure(); if (!c) return;
    try { renderRecipe(c, sfxBus, Core.sfxRecipe(name), c.currentTime + (delay || 0) + 0.01, TRIM[name] || 1); } catch (e) { /* 소리 실패는 게임에 영향을 주지 않는다 */ }
  }

  // ---- 음악 반복 재생(룩어헤드 스케줄러) ----
  function pump() {
    if (!ctx || !musicBus || !music) return;
    const horizon = ctx.currentTime + LOOKAHEAD;
    let guard = 0;
    while (guard++ < 400) {
      const e = music.events[evIndex];
      const at = loopOrigin + loopIndex * music.lengthSec + e.t;
      if (at > horizon) break;
      if (at >= ctx.currentTime - 0.05) renderMusicEvent(ctx, musicBus, e, at);
      evIndex++;
      if (evIndex >= music.events.length) { evIndex = 0; loopIndex++; }
    }
  }
  function startMusic() {
    if (!musicOn || timer) return;
    const c = ensure(); if (!c) return;
    music = music || Core.buildMusic();
    musicBus = c.createGain();
    musicBus.gain.setValueAtTime(0.0001, c.currentTime);
    musicBus.gain.linearRampToValueAtTime(0.28, c.currentTime + 1.5);
    musicBus.connect(sfxBus);
    loopOrigin = c.currentTime + 0.15; loopIndex = 0; evIndex = 0;
    pump();
    timer = setInterval(pump, TICK_MS);
  }
  function stopMusic() {
    if (timer) { clearInterval(timer); timer = null; }
    if (ctx && musicBus) {
      const bus = musicBus; musicBus = null;
      try { bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setValueAtTime(bus.gain.value, ctx.currentTime); bus.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.3); } catch (e) { /* 무시 */ }
      setTimeout(() => { try { bus.disconnect(); } catch (e) { /* 무시 */ } }, 600);
    }
  }

  function setSfx(on) { sfxOn = !!on; store.set(KEY_SFX, sfxOn ? 'on' : 'off'); }
  function setMusic(on) {
    musicOn = !!on; store.set(KEY_MUSIC, musicOn ? 'on' : 'off');
    if (musicOn) { if (unlocked) startMusic(); } else stopMusic();
  }

  // ---- 첫 사용자 입력에서 소리를 연다 ----
  let unlocked = false;
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    ensure();
    if (musicOn) startMusic();
    if (typeof document !== 'undefined') {
      ['pointerdown', 'keydown', 'touchend'].forEach((ev) => document.removeEventListener(ev, unlock, true));
    }
  }
  if (typeof document !== 'undefined') {
    ['pointerdown', 'keydown', 'touchend'].forEach((ev) => document.addEventListener(ev, unlock, true));
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      if (document.hidden) { stopMusic(); ctx.suspend().catch(() => {}); }
      else { ctx.resume().catch(() => {}); if (musicOn && unlocked) startMusic(); }
    });
  }

  root.PlazaAudio = {
    play, startMusic, stopMusic, unlock,
    toggleSfx() { setSfx(!sfxOn); if (sfxOn) play('pick'); return sfxOn; },
    toggleMusic() { setMusic(!musicOn); return musicOn; },
    isSfxOn: () => sfxOn, isMusicOn: () => musicOn,
    _debug: () => ({ state: ctx && ctx.state, unlocked, musicTimer: !!timer, loops: loopIndex, sfxOn, musicOn }),
    _renderRecipe: renderRecipe, _renderMusicEvent: renderMusicEvent,
  };
}(typeof self !== 'undefined' ? self : this));
