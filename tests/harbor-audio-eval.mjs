// 항구 상회 오디오 검증: 효과음 9종 레시피 + 안개 낀 항구 6/8박자 D도리안 악보 + HarborAudio API 확인
// 실행: node tests/harbor-audio-eval.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = require(path.join(ROOT, 'harbor', 'js', 'audio-core.js'));
const Core = C.HarborAudioCore || C;

let failed = 0, total = 0;
const check = (ok, name) => { total++; if (!ok) failed++; console.log(`${ok ? '✅' : '❌'} ${name}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---- 음 높이 ----
check(
  near(Core.noteFreq(69), 440, 1e-9) && near(Core.noteFreq(57), 220, 1e-9) && near(Core.noteFreq(81), 880, 1e-9),
  'noteFreq: 69=440Hz, 57=220Hz, 81=880Hz'
);
check(near(Core.noteFreq(62), 293.6648, 1e-3), 'noteFreq(62) ≈ 293.66Hz (D4)');

// ---- 효과음 레시피 ----
const NAMES = ['pick', 'place', 'found', 'grow', 'merge', 'buy', 'skip', 'win', 'lose'];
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
    R.pick.duration <= 0.15 && osc(R.pick).some((l) => l.freqEnd < l.freq),
    'pick(부드러운 나무 탭): 0.15초 이하 짧은 탭'
  );
  check(
    osc(R.place).some((l) => l.freq <= 180 && l.freqEnd < l.freq) && noise(R.place).some((l) => l.color === 'brown'),
    'place(부두 판자 위 상자): 묵직한 저음 덩크 + 브라운 노이즈'
  );
  check(
    noise(R.found).length >= 2 && osc(R.found).some((l) => l.freq >= 800 && l.dur >= 0.4),
    'found(선박 종 + 작은 깃발): 깃발 펄럭임 + 맑은 선박 종 울림'
  );
  check(
    osc(R.grow).some((l) => l.freqEnd > l.freq) && osc(R.grow).some((l) => l.freq <= 200 && l.freqEnd < l.freq),
    'grow(밧줄 삐걱임 + 가벼운 덩크): 피치 상승 삐걱임 + 저음 덩크'
  );
  check(
    osc(R.merge).filter((l) => l.freq <= 200 && l.dur >= 0.5).length >= 2 &&
    osc(R.merge).filter((l) => l.freq >= 2000).length >= 3,
    'merge(항구 뱃고동 + 쏟아지는 동전): 저음 뱃고동 화음 + 고음 동전 3음 이상'
  );
  check(
    osc(R.buy).filter((l) => l.freq >= 2000).length >= 3 && noise(R.buy).length >= 1,
    'buy(주머니 속 동전 짤랑임): 동전 3음 + 부드러운 주머니 노이즈'
  );
  check(
    R.skip.duration <= 0.16 && osc(R.skip).every((l) => l.freq <= 320 && l.gain <= 0.25),
    'skip(조용한 틱): 낮고 잔잔한 틱'
  );

  const up = arp(R.win), down = arp(R.lose);
  check(
    up.length >= 4 && new Set(up.map((l) => l.start)).size >= 4 && up.every((l, i) => i === 0 || l.freq > up[i - 1].freq),
    'win: 따뜻한 상승 팡파르(4음 이상)'
  );
  check(
    down.length >= 3 && new Set(down.map((l) => l.start)).size >= 3 && down.every((l, i) => i === 0 || l.freq < down[i - 1].freq),
    'lose: 잔잔한 하강 선율(3음 이상)'
  );
  check(R.win.duration >= 0.9 && R.lose.duration >= 0.8, 'win/lose는 0.8초 이상');
}

// ---- 음악 (안개 낀 항구 6/8박자 D도리안 루프) ----
const M = Core.buildMusic();
const beat = 60 / 144;
check(
  near(M.bpm, 144, 0) && M.beatsPerBar === 6 && M.timeSignature === '6/8' &&
  near(M.beat, beat, 1e-9) && near(M.lengthSec, 16 * 6 * beat, 1e-9),
  `기본 악보: 144bpm, 6/8박자 16마디, 길이 ${M.lengthSec && M.lengthSec.toFixed(3)}s`
);
check(M.events.every((e, i) => i === 0 || e.t >= M.events[i - 1].t), '이벤트가 시간순으로 정렬');
check(
  M.events.every((e) => e.t >= 0 && e.dur > 0 && e.t + e.dur <= M.lengthSec + 1e-9 && e.gain > 0 && e.gain <= 1),
  '모든 이벤트가 루프 길이 안에 있고 길이·음량이 유효'
);

const V = (v) => M.events.filter((e) => e.voice === v);
check(M.events.every((e) => ['drone', 'bass', 'wave', 'concertina', 'gull'].includes(e.voice)), '성부는 drone/bass/wave/concertina/gull');
const D_DORIAN = new Set([0, 2, 4, 5, 7, 9, 11]); // C, D, E, F, G, A, B
check(
  M.events.filter((e) => e.voice !== 'wave').every((e) => D_DORIAN.has(e.midi % 12) && (e.midiEnd === undefined || D_DORIAN.has(e.midiEnd % 12))),
  '모든 음정 이벤트가 D도리안 음계'
);
check(
  V('wave').every((e) => ['lap', 'sway'].includes(e.kind)),
  '물결 성부는 lap/sway'
);
check(
  V('drone').length === 32 && V('bass').length === 32 && V('concertina').length >= 40 && V('gull').length === 4 && V('wave').length === 32,
  `성부 수: drone ${V('drone').length}, bass ${V('bass').length}, concertina ${V('concertina').length}, gull ${V('gull').length}, wave ${V('wave').length}`
);
check(JSON.stringify(Core.buildMusic()) === JSON.stringify(Core.buildMusic()), '악보는 결정적(같은 입력 → 같은 결과)');
check(
  near(Core.buildMusic({ bars: 8 }).lengthSec, 8 * 6 * beat, 1e-9) &&
  near(Core.buildMusic({ bpm: 120 }).lengthSec, 16 * 6 * 60 / 120, 1e-9),
  'bars/bpm 인자가 6/8 길이에 반영'
);

// ---- 브라우저 래퍼(HarborAudio) API 스모크 ----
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
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'harbor', 'js', 'audio-core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'harbor', 'js', 'audio.js'), 'utf8'), ctx);
  const A = ctx.HarborAudio;
  const apiOk = A && typeof A.play === 'function' && typeof A.toggleSfx === 'function' &&
    typeof A.toggleMusic === 'function' && typeof A.isSfxOn === 'function' && typeof A.isMusicOn === 'function';
  check(apiOk, 'HarborAudio 전역 API(play, toggleSfx, toggleMusic, isSfxOn, isMusicOn)');
  const sfx0 = A.isSfxOn(), mus0 = A.isMusicOn();
  const sfx1 = A.toggleSfx(), mus1 = A.toggleMusic();
  const sfx2 = A.toggleSfx(), mus2 = A.toggleMusic();
  let safePlay = true;
  try { for (const n of NAMES) A.play(n); } catch { safePlay = false; }
  check(sfx0 === true && sfx1 === false && sfx2 === true && mus0 === true && mus1 === false && mus2 === true && safePlay,
    '토글 상태 전환 및 AudioContext 없는 환경에서 안전하게 동작');
}

console.log(`\nHARBOR AUDIO EVAL: ${failed === 0 ? 'PASS' : 'FAIL'} (${total - failed}/${total})`);
process.exit(failed === 0 ? 0 : 1);
