// 사막 대상 오디오 검증: 효과음 10종 레시피 + 사막 밤 대상(우드·프레임 드럼·드론) 악보 + DuneAudio API 확인
// 실행: node tests/dune-audio-eval.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = require(path.join(ROOT, 'dune', 'js', 'audio-core.js'));
const Core = C.DuneAudioCore || C;

let failed = 0, total = 0;
const check = (ok, name) => { total++; if (!ok) failed++; console.log(`${ok ? '✅' : '❌'} ${name}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---- 음 높이 ----
check(
  near(Core.noteFreq(69), 440, 1e-9) && near(Core.noteFreq(57), 220, 1e-9) && near(Core.noteFreq(81), 880, 1e-9),
  'noteFreq: 69=440Hz, 57=220Hz, 81=880Hz'
);
check(near(Core.noteFreq(74), 587.3295, 1e-3), 'noteFreq(74) ≈ 587.33Hz (D5)');

// ---- 효과음 레시피 ----
const NAMES = ['pick', 'place', 'gain', 'draw', 'buy', 'hold', 'build', 'storm', 'win', 'lose'];
check(JSON.stringify(Core.SFX_NAMES) === JSON.stringify(NAMES), `SFX_NAMES: ${Core.SFX_NAMES && Core.SFX_NAMES.join(',')}`);

const WAVES = ['sine', 'square', 'sawtooth', 'triangle'];
const COLORS = ['white', 'brown'];
const FILTERS = ['lowpass', 'highpass', 'bandpass'];

function layerProblem(L, dur) {
  if (!['osc', 'noise'].includes(L.type)) return 'type';
  if (!(L.start >= 0) || !(L.dur > 0) || L.start + L.dur > dur + 1e-9) return 'timing';
  if (!(L.gain > 0 && L.gain <= 1)) return 'gain';
  for (const k of ['attack', 'release']) if (L[k] !== undefined && !(L[k] >= 0)) return k;
  if ((L.attack || 0) + (L.release || 0) > L.dur + 1e-9) return 'envelope';
  if (L.type === 'osc') {
    if (!WAVES.includes(L.wave) || !(L.freq > 0) || (L.freqEnd !== undefined && !(L.freqEnd > 0))) return 'osc';
  } else if (!COLORS.includes(L.color)) {
    return 'noise color';
  }
  if (L.filter !== undefined && (!FILTERS.includes(L.filter.type) || !(L.filter.freq > 0) || (L.filter.freqEnd !== undefined && !(L.filter.freqEnd > 0)))) return 'filter';
  return null;
}

{
  const bad = [];
  for (const n of NAMES) {
    let r;
    try { r = Core.sfxRecipe(n); } catch (e) { bad.push(`${n}: 예외 ${e.message}`); continue; }
    if (r.name !== n) bad.push(`${n}: name 불일치`);
    if (!(r.duration > 0 && r.duration <= 4)) bad.push(`${n}: duration ${r.duration}`);
    if (!Array.isArray(r.layers) || r.layers.length < 1 || r.layers.length > 6) bad.push(`${n}: layers 수`);
    else for (const L of r.layers) { const p = layerProblem(L, r.duration); if (p) bad.push(`${n}: 레이어 ${p}`); }
  }
  check(bad.length === 0, `효과음 10종 레시피가 모두 유효 ${bad.length ? bad.join('; ') : ''}`);
}

let threw = false;
try { Core.sfxRecipe('nope'); } catch { threw = true; }
check(threw, '알 수 없는 효과음 이름은 예외');

{
  const R = Object.fromEntries(NAMES.map((n) => [n, Core.sfxRecipe(n)]));
  const osc = (r) => r.layers.filter((l) => l.type === 'osc');
  const noise = (r) => r.layers.filter((l) => l.type === 'noise');
  const arp = (r) => osc(r).slice().sort((a, b) => a.start - b.start);

  check(
    R.pick.duration <= 0.16 && noise(R.pick).some((l) => l.filter && l.filter.freqEnd > l.filter.freq),
    'pick(카드 슬라이드): 0.16초 이하 산뜻한 카드 슬라이드 노이즈'
  );
  check(
    osc(R.place).some((l) => l.freq <= 160) && osc(R.place).some((l) => l.freq >= 2000) && noise(R.place).some((l) => l.color === 'brown'),
    'place(낙타 발걸음+방울): 저음 모래 발걸음 + 브라운 노이즈 + 고음 작은 방울'
  );
  check(
    osc(R.gain).some((l) => l.freq <= 250) && noise(R.gain).some((l) => l.color === 'brown'),
    'gain(물품 자루): 부드러운 자루 낙하음 + 브라운 마찰음'
  );
  check(
    noise(R.draw).some((l) => l.filter && l.filter.freqEnd > l.filter.freq) && R.draw.duration >= 0.2,
    'draw(두루마리 펼치기): 상승 필터 스윕 양피지 마찰 노이즈'
  );
  check(
    osc(R.buy).filter((l) => l.freq >= 2500).length >= 3 && new Set(osc(R.buy).map((l) => l.start)).size >= 2,
    'buy(금화 짤랑): 고음 금속음 3레이어 이상 연속 타격'
  );
  check(
    noise(R.hold).some((l) => l.color === 'brown' && l.filter && l.filter.freqEnd < l.filter.freq),
    'hold(천 감싸기): 저역으로 부드럽게 가라앉는 천 마찰 노이즈'
  );
  check(
    osc(R.build).filter((l) => l.freqEnd && l.freqEnd < l.freq).length >= 2,
    'build(천막 말뚝 짓기): 2회 나무 망치 타격 + 따뜻한 공명'
  );
  check(
    noise(R.storm).length >= 2 && noise(R.storm).some((l) => l.filter && l.filter.freqEnd > l.filter.freq) && R.storm.duration >= 0.4,
    'storm(모래폭풍 돌풍): 다중 바람 노이즈 필터 스윕'
  );

  const up = arp(R.win), down = arp(R.lose);
  check(
    up.length >= 4 && new Set(up.map((l) => l.start)).size >= 4 && up.every((l, i) => i === 0 || l.freq > up[i - 1].freq),
    'win: 사막 오아시스 상승 팡파르(4음 이상)'
  );
  check(
    down.length >= 3 && new Set(down.map((l) => l.start)).size >= 3 && down.every((l, i) => i === 0 || l.freq < down[i - 1].freq),
    'lose: 별빛 사막으로 저무는 3음 이상 하강 선율'
  );
  check(R.win.duration >= 0.9 && R.lose.duration >= 0.8, 'win/lose는 0.8초 이상');
}

// ---- 음악 (사막 밤 대상 D 히자즈 루프) ----
const M = Core.buildMusic();
const beat = 60 / 76;
check(
  near(M.bpm, 76, 0) && near(M.beat, beat, 1e-9) && near(M.lengthSec, 8 * 4 * beat, 1e-9),
  `기본 악보: 76bpm, 8마디, 길이 ${M.lengthSec && M.lengthSec.toFixed(3)}s`
);
check(M.events.every((e, i) => i === 0 || e.t >= M.events[i - 1].t), '이벤트가 시간순으로 정렬');
check(
  M.events.every((e) => e.t >= 0 && e.dur > 0 && e.t + e.dur <= M.lengthSec + 1e-9 && e.gain > 0 && e.gain <= 1),
  '모든 이벤트가 루프 길이 안에 있고 길이·음량이 유효'
);

const V = (v) => M.events.filter((e) => e.voice === v);
check(M.events.every((e) => ['drone', 'bass', 'pluck', 'oud', 'drum'].includes(e.voice)), '성부는 drone/bass/pluck/oud/drum');
const D_HIJAZ = new Set([0, 2, 3, 6, 7, 9, 10]); // C, D, Eb, F#, G, A, Bb
check(
  M.events.filter((e) => e.voice !== 'drum').every((e) => D_HIJAZ.has(e.midi % 12)),
  '모든 음정 이벤트가 D 히자즈 음계(D Eb F# G A Bb C)'
);
check(
  V('drum').every((e) => ['dum', 'tek', 'ka'].includes(e.kind)),
  '프레임 드럼 성부는 dum/tek/ka'
);
check(
  V('drone').length >= 24 && V('bass').length >= 16 && V('pluck').length >= 32 && V('oud').length >= 24 && V('drum').length >= 32,
  `성부 수: drone ${V('drone').length}, bass ${V('bass').length}, pluck ${V('pluck').length}, oud ${V('oud').length}, drum ${V('drum').length}`
);
check(JSON.stringify(Core.buildMusic()) === JSON.stringify(Core.buildMusic()), '악보는 결정적(같은 입력 → 같은 결과)');
check(
  near(Core.buildMusic({ bars: 4 }).lengthSec, 4 * 4 * beat, 1e-9) &&
  near(Core.buildMusic({ bpm: 84 }).lengthSec, 8 * 4 * 60 / 84, 1e-9),
  'bars/bpm 인자가 길이에 반영'
);

// ---- 브라우저 래퍼(DuneAudio) API 스모크 ----
{
  const mem = new Map();
  const mockWin = {
    localStorage: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => { mem.set(k, String(v)); },
    },
  };
  const mockDoc = {
    hidden: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  const ctx = {
    window: mockWin,
    document: mockDoc,
    Math, Object, Array, WeakMap, Map, Set, Number, String, Error,
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
  };
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'dune', 'js', 'audio-core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'dune', 'js', 'audio.js'), 'utf8'), ctx);
  const A = ctx.DuneAudio;
  const apiOk = A && typeof A.play === 'function' && typeof A.toggleSfx === 'function' &&
    typeof A.toggleMusic === 'function' && typeof A.isSfxOn === 'function' && typeof A.isMusicOn === 'function';
  check(apiOk, 'DuneAudio 전역 API(play, toggleSfx, toggleMusic, isSfxOn, isMusicOn)');
  const sfx0 = A.isSfxOn(), mus0 = A.isMusicOn();
  const sfx1 = A.toggleSfx(), mus1 = A.toggleMusic();
  const sfx2 = A.toggleSfx(), mus2 = A.toggleMusic();
  let safePlay = true;
  try { for (const n of NAMES) A.play(n); } catch { safePlay = false; }
  check(sfx0 === true && sfx1 === false && sfx2 === true && mus0 === true && mus1 === false && mus2 === true && safePlay,
    '토글 상태 전환 및 AudioContext 없는 환경에서 안전하게 동작');
}

console.log(`\nDUNE AUDIO EVAL: ${failed === 0 ? 'PASS' : 'FAIL'} (${total - failed}/${total})`);
process.exit(failed === 0 ? 0 : 1);
