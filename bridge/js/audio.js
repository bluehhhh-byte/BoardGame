/**
 * 구름다리 마을 소리: 외부 음원 없이 Web Audio로 카드 튕김·출렁다리 밧줄+판자·밧줄 끊어짐+낙하·산악 뿔피리+징+깃발·
 * 장악 상실·카드 뽑기·풍경 아르페지오·승패 효과음과 산속 아침 G펜타토닉 목관 피리·치터·산바람 패드 배경 음악을 합성한다.
 * 레시피(효과음)와 악보(음악)는 audio-core.js의 순수 데이터이고, 이 파일은 그것을 재생만 한다.
 * 전역 BridgeAudio: play(name, delay), startMusic(), stopMusic(), toggleSfx(), toggleMusic(), isSfxOn(), isMusicOn(), unlock()
 */
(function (root) {
  'use strict';
  const Core = root.BridgeAudioCore;
  if (!Core || typeof window === 'undefined') return;

  const KEY_SFX = 'bridge-sound-sfx', KEY_MUSIC = 'bridge-sound-music';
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
    pick: 0.84,
    build: 0.94,
    cut: 0.96,
    claim: 0.92,
    lose: 0.84,
    take: 0.85,
    score: 0.90,
    win: 0.95,
    defeat: 0.88,
  };

  // ---- 노이즈 버퍼 (컨텍스트마다 한 번, 결정적 난수) ----
  function noiseBuffer(c, color) {
    let m = noiseBuffers.get(c);
    if (!m) { m = {}; noiseBuffers.set(c, m); }
    if (m[color]) return m[color];
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let seed = color === 'brown' ? 51721 : 91433, last = 0;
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

  // ---- 산속 아침 G펜타토닉 배경 음악 이벤트 렌더링 ----
  function renderMusicEvent(c, dest, e, at) {
    const mk = (o) => renderLayer(c, dest, Object.assign({ start: 0 }, o), at, 1);
    if (e.voice === 'wind') {
      // 가볍게 스치는 고산 아침 바람 패드
      const f0 = e.kind === 'swell' ? 520 : 680;
      const f1 = e.kind === 'swell' ? 980 : 460;
      mk({
        type: 'noise', color: 'white', dur: e.dur, gain: e.gain * 0.24,
        attack: Math.min(0.65, e.dur * 0.35), release: Math.min(0.85, e.dur * 0.45),
        filter: { type: 'bandpass', freq: f0, freqEnd: f1, q: 2.2 },
      });
      return;
    }

    const f = Core.noteFreq(e.midi);
    if (e.voice === 'pad') {
      // 맑고 포근한 구름 패드 (부드러운 사인 + 삼각파)
      mk({
        type: 'osc', wave: 'sine', freq: f, dur: e.dur, gain: e.gain * 0.36,
        attack: Math.min(0.55, e.dur * 0.28), release: Math.min(0.70, e.dur * 0.36),
      });
      mk({
        type: 'osc', wave: 'triangle', freq: f * 1.0014, dur: e.dur, gain: e.gain * 0.16,
        attack: Math.min(0.60, e.dur * 0.30), release: Math.min(0.75, e.dur * 0.38),
        filter: { type: 'lowpass', freq: 780 },
      });
    } else if (e.voice === 'zither') {
      // 부드럽게 뜯는 치터(zither/가야금풍 플럭)
      mk({
        type: 'osc', wave: 'triangle', freq: f, dur: e.dur, gain: e.gain * 0.44,
        attack: 0.005, release: Math.min(0.65, e.dur * 0.85),
        filter: { type: 'lowpass', freq: 2200, freqEnd: 560, q: 1.1 },
      });
      mk({
        type: 'osc', wave: 'sine', freq: f * 2, dur: Math.min(0.24, e.dur * 0.45), gain: e.gain * 0.14,
        attack: 0.003, release: Math.min(0.20, e.dur * 0.40),
      });
    } else if (e.voice === 'flute') {
      // 숨결이 묻어나는 목관 피리/팬파이프 주선율
      const atk = Math.min(0.065, e.dur * 0.26);
      const rel = Math.min(0.28, e.dur * 0.44);
      mk({
        type: 'osc', wave: 'sine', freq: f, dur: e.dur, gain: e.gain * 0.42,
        attack: atk, release: rel,
      });
      mk({
        type: 'osc', wave: 'triangle', freq: f * 1.0012, dur: e.dur, gain: e.gain * 0.16,
        attack: atk, release: rel,
        filter: { type: 'lowpass', freq: 1850, freqEnd: 1150 },
      });
      // 팬파이프 특유의 가벼운 공기 숨결 어택
      const breathDur = Math.min(0.14, e.dur * 0.5);
      if (breathDur > 0.02) {
        mk({
          type: 'noise', color: 'white', dur: breathDur, gain: e.gain * 0.09,
          attack: 0.014, release: breathDur - 0.016,
          filter: { type: 'bandpass', freq: Math.min(3600, f * 2.2), q: 3.0 },
        });
      }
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
    musicBus.gain.linearRampToValueAtTime(0.24, c.currentTime + 1.6);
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

  root.BridgeAudio = {
    play, startMusic, stopMusic, unlock,
    toggleSfx() { setSfx(!sfxOn); if (sfxOn) play('pick'); return sfxOn; },
    toggleMusic() { setMusic(!musicOn); return musicOn; },
    isSfxOn: () => sfxOn, isMusicOn: () => musicOn,
    _debug: () => ({ state: ctx && ctx.state, unlocked, musicTimer: !!timer, loops: loopIndex, sfxOn, musicOn }),
    _renderRecipe: renderRecipe, _renderMusicEvent: renderMusicEvent,
  };
}(typeof self !== 'undefined' ? self : this));
