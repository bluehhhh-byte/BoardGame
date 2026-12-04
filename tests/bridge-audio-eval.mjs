// 구름다리 마을 오디오 검증: 효과음 9종 레시피(lose=장악 상실, defeat=게임 패배) + 산속 아침 G펜타토닉 악보 + BridgeAudio API 확인
// 실행: node tests/bridge-audio-eval.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = require(path.join(ROOT, 'bridge', 'js', 'audio-core.js'));
const Core = C.BridgeAudioCore || C;

let failed = 0, total = 0;
const check = (ok, name) => { total++; if (!ok) failed++; console.log(`${ok ? '✅' : '❌'} ${name}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---- 음 높이 ----
check(
  near(Core.noteFreq(69), 440, 1e-9) && near(Core.noteFreq(57), 220, 1e-9) && near(Core.noteFreq(81), 880, 1e-9),
  'noteFreq: 69=440Hz, 57=220Hz, 81=880Hz'
);
check(near(Core.noteFreq(67), 391.9954, 1e-3), 'noteFreq(67) ≈ 392.00Hz (G4)');

// ---- 효과음 레시피 ----
const NAMES = ['pick', 'build', 'cut', 'claim', 'lose', 'take', 'score', 'win', 'defeat'];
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
  check(bad.length === 0, `효과음 9종 레시피가 모두 유효 ${bad.length ? bad.join('; ') : ''}`);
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
    R.pick.duration <= 0.14 && noise(R.pick).length >= 1 && osc(R.pick).some((l) => l.freqEnd < l.freq),
    'pick(가벼운 카드 튕김): 0.14초 이하 짧은 플릭'
  );
  check(
    osc(R.build).some((l) => l.freqEnd > l.freq) && osc(R.build).some((l) => l.freq <= 220 && l.freqEnd < l.freq),
    'build(출렁다리 밧줄 삐걱임 + 나무 판자 노크): 피치 상승 삐걱임 + 저음 나무 덩크'
  );
  check(
    noise(R.cut).some((l) => l.color === 'white' && l.dur <= 0.08) &&
    osc(R.cut).filter((l) => l.freqEnd < l.freq).length >= 3,
    'cut(밧줄 끊어짐 + 판자 낙하): 짧은 스냅 노이즈 + 하강 판자 3음 이상'
  );
  check(
    noise(R.claim).length >= 2 && osc(R.claim).some((l) => l.dur >= 0.5),
    'claim(산악 뿔피리·징 + 깃발 펄럭임): 깃발 2회 + 긴 울림'
  );
  check(
    R.lose.duration <= 0.6 && osc(R.lose).every((l) => l.freqEnd < l.freq && l.gain <= 0.28),
    'lose(마을 장악 상실): 부드럽고 짧은 하강 톤 (게임 패배와 구분)'
  );
  check(
    R.take.duration <= 0.22 && noise(R.take).some((l) => l.filter && l.filter.freqEnd > l.filter.freq),
    'take(카드 뽑기 스윽): 상승 스윕 스위시 노이즈'
  );

  const sc = arp(R.score);
  check(
    sc.length >= 5 && new Set(sc.map((l) => l.start)).size >= 5 &&
    sc.every((l, i) => i === 0 || l.freq > sc[i - 1].freq) && sc[0].freq >= 700,
    'score(맑은 풍경 아르페지오): 고음 상승 5음 이상'
  );

  const up = arp(R.win), down = arp(R.defeat);
  check(
    up.length >= 4 && new Set(up.map((l) => l.start)).size >= 4 && up.every((l, i) => i === 0 || l.freq > up[i - 1].freq),
    'win: 맑은 상승 팡파르(4음 이상)'
  );
  check(
    down.length >= 3 && new Set(down.map((l) => l.start)).size >= 3 && down.every((l, i) => i === 0 || l.freq < down[i - 1].freq),
    'defeat(게임 패배): 잔잔한 하강 선율(3음 이상)'
  );
  check(R.win.duration >= 0.9 && R.defeat.duration >= 0.9 && R.defeat.duration > R.lose.duration,
    'win/defeat는 0.9초 이상이며 defeat가 마을 상실(lose)보다 김');
}

// ---- 음악 (산속 아침 G장조 펜타토닉 루프) ----
const M = Core.buildMusic();
const beat = 60 / 96;
check(
  near(M.bpm, 96, 0) && M.beatsPerBar === 4 && M.timeSignature === '4/4' &&
  near(M.beat, beat, 1e-9) && near(M.lengthSec, 16 * 4 * beat, 1e-9),
  `기본 악보: 96bpm, 4/4박자 16마디, 길이 ${M.lengthSec && M.lengthSec.toFixed(3)}s`
);
check(M.events.every((e, i) => i === 0 || e.t >= M.events[i - 1].t), '이벤트가 시간순으로 정렬');
check(
  M.events.every((e) => e.t >= 0 && e.dur > 0 && e.t + e.dur <= M.lengthSec + 1e-9 && e.gain > 0 && e.gain <= 1),
  '모든 이벤트가 루프 길이 안에 있고 길이·음량이 유효'
);

const V = (v) => M.events.filter((e) => e.voice === v);
check(M.events.every((e) => ['wind', 'pad', 'zither', 'flute'].includes(e.voice)), '성부는 wind/pad/zither/flute');

const G_PENTATONIC = new Set([2, 4, 7, 9, 11]); // D, E, G, A, B
check(
  M.events.filter((e) => e.voice !== 'wind').every((e) => G_PENTATONIC.has(e.midi % 12)),
  '모든 음정 이벤트가 G장조 펜타토닉(G·A·B·D·E)'
);
check(
  V('wind').every((e) => ['breeze', 'swell'].includes(e.kind)),
  '산바람 성부는 breeze/swell'
);
check(
  V('wind').length === 16 && V('pad').length === 32 && V('zither').length === 64 && V('flute').length >= 40,
  `성부 수: wind ${V('wind').length}, pad ${V('pad').length}, zither ${V('zither').length}, flute ${V('flute').length}`
);
check(JSON.stringify(Core.buildMusic()) === JSON.stringify(Core.buildMusic()), '악보는 결정적(같은 입력 → 같은 결과)');
check(
  near(Core.buildMusic({ bars: 8 }).lengthSec, 8 * 4 * beat, 1e-9) &&
  near(Core.buildMusic({ bpm: 120 }).lengthSec, 16 * 4 * 60 / 120, 1e-9),
  'bars/bpm 인자가 4/4 길이에 반영'
);

// ---- 브라우저 래퍼(BridgeAudio) API 스모크 ----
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
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'bridge', 'js', 'audio-core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'bridge', 'js', 'audio.js'), 'utf8'), ctx);
  const A = ctx.BridgeAudio;
  const apiOk = A && typeof A.play === 'function' && typeof A.toggleSfx === 'function' &&
    typeof A.toggleMusic === 'function' && typeof A.isSfxOn === 'function' && typeof A.isMusicOn === 'function';
  check(apiOk, 'BridgeAudio 전역 API(play, toggleSfx, toggleMusic, isSfxOn, isMusicOn)');
  const sfx0 = A.isSfxOn(), mus0 = A.isMusicOn();
  const sfx1 = A.toggleSfx(), mus1 = A.toggleMusic();
  const sfx2 = A.toggleSfx(), mus2 = A.toggleMusic();
  let safePlay = true;
  try { for (const n of NAMES) A.play(n); } catch { safePlay = false; }
  check(sfx0 === true && sfx1 === false && sfx2 === true && mus0 === true && mus1 === false && mus2 === true && safePlay,
    '토글 상태 전환 및 AudioContext 없는 환경에서 안전하게 동작');
}

console.log(`\nBRIDGE AUDIO EVAL: ${failed === 0 ? 'PASS' : 'FAIL'} (${total - failed}/${total})`);
process.exit(failed === 0 ? 0 : 1);
