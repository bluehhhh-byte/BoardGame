/**
 * 선인장 선반 소리: 외부 음원 없이 Web Audio로 카드 슬라이드·동시 뒤집기·토기 화분 놓기·물방울 진주 차임·바구니 달그락+가시 따끔 효과음과
 * 가볍고 따스한 온실 시장(우쿨렐레·기타 플럭 + 어쿠스틱 베이스 + 부드러운 쉐이커) 배경 음악을 합성한다.
 * 레시피(효과음)와 악보(음악)는 audio-core.js의 순수 데이터이고, 이 파일은 그것을 재생만 한다.
 * 전역 CactusAudio: play(name, delay), startMusic(), stopMusic(), toggleSfx(), toggleMusic(), isSfxOn(), isMusicOn(), unlock()
 *  - 브라우저 정책 때문에 첫 클릭/키 입력 뒤에야 소리가 난다(unlock이 처리).
 *  - 설정은 localStorage에 저장하고(실패해도 동작), 탭이 숨겨지면 음악을 멈춘다.
 */
(function (root) {
  'use strict';
  const Core = root.CactusAudioCore;
  if (!Core || typeof window === 'undefined') return;

  const KEY_SFX = 'cactus-sound-sfx', KEY_MUSIC = 'cactus-sound-music';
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
    reveal: 0.90,
    place: 0.94,
    tail: 0.94,
    take: 0.92,
    win: 0.95,
    lose: 0.90,
  };

  // ---- 노이즈 버퍼 (컨텍스트마다 한 번, 결정적 난수) ----
  function noiseBuffer(c, color) {
    let m = noiseBuffers.get(c);
    if (!m) { m = {}; noiseBuffers.set(c, m); }
    if (m[color]) return m[color];
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let seed = color === 'brown' ? 53179 : 79241, last = 0;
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

  // ---- 가볍고 따스한 온실 시장 배경 음악 이벤트 렌더링 ----
  function renderMusicEvent(c, dest, e, at) {
    const mk = (o) => renderLayer(c, dest, Object.assign({ start: 0 }, o), at, 1);
    if (e.voice === 'shaker') {
      // 부드러운 온실 쉐이커 (고역 밴드패스 노이즈)
      mk({
        type: 'noise', color: 'white', dur: e.dur, gain: e.gain * 0.45,
        attack: Math.min(0.012, e.dur * 0.25), release: Math.min(0.055, e.dur * 0.7),
        filter: { type: 'bandpass', freq: 5200, freqEnd: 3800, q: 1.8 },
      });
      return;
    }
    const f = Core.noteFreq(e.midi);
    if (e.voice === 'bass') {
      mk({ type: 'osc', wave: 'sine', freq: f, dur: e.dur, gain: e.gain * 0.44, attack: Math.min(0.04, e.dur * 0.15), release: Math.min(0.42, e.dur * 0.65) });
      mk({ type: 'osc', wave: 'triangle', freq: f, dur: e.dur * 0.72, gain: e.gain * 0.14, attack: 0.01, release: Math.min(0.32, e.dur * 0.55), filter: { type: 'lowpass', freq: 440 } });
    } else if (e.voice === 'ukulele') {
      // 밝고 가벼운 나일론 우쿨렐레 플럭 (빠른 어택 + 따뜻한 감쇠)
      mk({ type: 'osc', wave: 'triangle', freq: f, dur: e.dur, gain: e.gain * 0.36, attack: 0.002, release: Math.min(0.24, e.dur * 0.88), filter: { type: 'lowpass', freq: 2900, freqEnd: 1100 } });
      mk({ type: 'osc', wave: 'sine', freq: f * 2, dur: e.dur * 0.42, gain: e.gain * 0.12, attack: 0.002, release: Math.min(0.14, e.dur * 0.36) });
    } else if (e.voice === 'guitar') {
      // 따스한 어쿠스틱 기타 선율
      mk({ type: 'osc', wave: 'triangle', freq: f, dur: e.dur, gain: e.gain * 0.36, attack: 0.003, release: Math.min(0.45, e.dur * 0.86), filter: { type: 'lowpass', freq: 2200, freqEnd: 780 } });
      mk({ type: 'osc', wave: 'sine', freq: f, dur: e.dur, gain: e.gain * 0.18, attack: 0.004, release: Math.min(0.48, e.dur * 0.88) });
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

  root.CactusAudio = {
    play, startMusic, stopMusic, unlock,
    toggleSfx() { setSfx(!sfxOn); if (sfxOn) play('pick'); return sfxOn; },
    toggleMusic() { setMusic(!musicOn); return musicOn; },
    isSfxOn: () => sfxOn, isMusicOn: () => musicOn,
    _debug: () => ({ state: ctx && ctx.state, unlocked, musicTimer: !!timer, loops: loopIndex, sfxOn, musicOn }),
    _renderRecipe: renderRecipe, _renderMusicEvent: renderMusicEvent,
  };
}(typeof self !== 'undefined' ? self : this));
