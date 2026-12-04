// 별빛 공방 오디오 검증: 효과음 9종 레시피 + 고요한 별밤 공방(첼레스타·패드) 악보 + StarforgeAudio API 확인
// 실행: node tests/star-audio-eval.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = require(path.join(ROOT, 'star', 'js', 'audio-core.js'));
const Core = C.StarforgeAudioCore || C;

let failed = 0, total = 0;
const check = (ok, name) => { total++; if (!ok) failed++; console.log(`${ok ? '✅' : '❌'} ${name}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---- 음 높이 ----
check(
  near(Core.noteFreq(69), 440, 1e-9) && near(Core.noteFreq(57), 220, 1e-9) && near(Core.noteFreq(81), 880, 1e-9),
  'noteFreq: 69=440Hz, 57=220Hz, 81=880Hz'
);
check(near(Core.noteFreq(76), 659.2551, 1e-3), 'noteFreq(76) ≈ 659.26Hz (E5)');

// ---- 효과음 레시피 ----
const NAMES = ['pick', 'take', 'build', 'reserve', 'dust', 'again', 'steal', 'win', 'lose'];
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
    R.pick.duration <= 0.18 && osc(R.pick).some((l) => l.freq >= 1000) && noise(R.pick).length >= 1,
    'pick(수정 탭): 0.18초 이하 맑은 고음 결정 탭 + 짧은 노이즈'
  );
  const takeOsc = arp(R.take);
  check(
    takeOsc.length >= 3 && noise(R.take).length >= 1 && takeOsc[2].start > takeOsc[0].start,
    'take(결정 채굴): 3회 이상 수정 찰랑임 + 주머니 노이즈'
  );
  check(
    osc(R.build).length >= 4 && noise(R.build).length >= 1 && R.build.duration >= 0.5,
    'build(모루 + 별빛): 모루 타격 노이즈·저음 + 상승 별빛 배음'
  );
  check(
    noise(R.reserve).length >= 2 && noise(R.reserve).some((l) => l.filter && l.filter.freqEnd > l.filter.freq),
    'reserve(두루마리): 양피지 바스락 필터 스윕 노이즈 2층 이상'
  );
  const dustOsc = arp(R.dust);
  check(
    dustOsc.length >= 4 && dustOsc[1].start < dustOsc[0].start + dustOsc[0].dur && dustOsc.every((l, i) => i === 0 || l.freq > dustOsc[i - 1].freq),
    'dust(별가루 반짝임): 겹치며 상승하는 4음 이상 고음 차임'
  );
  check(
    noise(R.again).some((l) => l.filter && l.filter.freqEnd > l.filter.freq) &&
    osc(R.again).some((l) => l.freqEnd && l.freqEnd > l.freq),
    'again(한 번 더 마법 바람): 상승 필터 스윕 + 상승 음높이 글라이드'
  );
  check(
    noise(R.steal).some((l) => l.filter && l.filter.freqEnd < l.filter.freq) &&
    osc(R.steal).some((l) => l.freqEnd && l.freqEnd < l.freq),
    'steal(은밀한 훔치기): 빠른 하강 스와이프 노이즈 + 재빠른 음 움직임'
  );

  const up = arp(R.win), down = arp(R.lose);
  check(
    up.length >= 4 && new Set(up.map((l) => l.start)).size >= 4 && up.every((l, i) => i === 0 || l.freq > up[i - 1].freq),
    'win: 찬란한 별빛 공방 상승 아르페지오(4음 이상)'
  );
  check(
    down.length >= 3 && new Set(down.map((l) => l.start)).size >= 3 && down.every((l, i) => i === 0 || l.freq < down[i - 1].freq),
    'lose: 잔잔히 저무는 3음 이상 하강 선율'
  );
  check(R.win.duration >= 0.9 && R.lose.duration >= 0.8, 'win/lose는 0.8초 이상');
}

// ---- 음악 (고요한 별밤 공방 C장조/A단조 루프) ----
const M = Core.buildMusic();
const beat = 60 / 80;
check(
  near(M.bpm, 80, 0) && near(M.beat, beat, 1e-9) && near(M.lengthSec, 8 * 4 * beat, 1e-9),
  `기본 악보: 80bpm, 8마디, 길이 ${M.lengthSec && M.lengthSec.toFixed(3)}s`
);
check(M.events.every((e, i) => i === 0 || e.t >= M.events[i - 1].t), '이벤트가 시간순으로 정렬');
check(
  M.events.every((e) => e.t >= 0 && e.dur > 0 && e.t + e.dur <= M.lengthSec + 1e-9 && e.gain > 0 && e.gain <= 1),
  '모든 이벤트가 루프 길이 안에 있고 길이·음량이 유효'
);

const V = (v) => M.events.filter((e) => e.voice === v);
check(M.events.every((e) => ['pad', 'bass', 'celesta', 'twinkle'].includes(e.voice)), '성부는 pad/bass/celesta/twinkle');
const C_DIATONIC = new Set([0, 2, 4, 5, 7, 9, 11]); // C D E F G A B
check(M.events.every((e) => C_DIATONIC.has(e.midi % 12)), '모든 선율·화음 이벤트가 C장조/A단조 온음계(C D E F G A B)');
check(
  V('pad').length >= 24 && V('bass').length >= 16 && V('celesta').length >= 24 && V('twinkle').length >= 8,
  `성부 수: pad ${V('pad').length}, bass ${V('bass').length}, celesta ${V('celesta').length}, twinkle ${V('twinkle').length}`
);
check(JSON.stringify(Core.buildMusic()) === JSON.stringify(Core.buildMusic()), '악보는 결정적(같은 입력 → 같은 결과)');
check(
  near(Core.buildMusic({ bars: 4 }).lengthSec, 4 * 4 * beat, 1e-9) &&
  near(Core.buildMusic({ bpm: 100 }).lengthSec, 8 * 4 * 60 / 100, 1e-9),
  'bars/bpm 인자가 길이에 반영'
);

// ---- 브라우저 래퍼(StarforgeAudio) API 스모크 ----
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
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'star', 'js', 'audio-core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'star', 'js', 'audio.js'), 'utf8'), ctx);
  const A = ctx.StarforgeAudio;
  const apiOk = A && typeof A.play === 'function' && typeof A.toggleSfx === 'function' &&
    typeof A.toggleMusic === 'function' && typeof A.isSfxOn === 'function' && typeof A.isMusicOn === 'function';
  check(apiOk, 'StarforgeAudio 전역 API(play, toggleSfx, toggleMusic, isSfxOn, isMusicOn)');
  const sfx0 = A.isSfxOn(), mus0 = A.isMusicOn();
  const sfx1 = A.toggleSfx(), mus1 = A.toggleMusic();
  const sfx2 = A.toggleSfx(), mus2 = A.toggleMusic();
  let safePlay = true;
  try { for (const n of NAMES) A.play(n); } catch { safePlay = false; }
  check(sfx0 === true && sfx1 === false && sfx2 === true && mus0 === true && mus1 === false && mus2 === true && safePlay,
    '토글 상태 전환 및 AudioContext 없는 환경에서 안전하게 동작');
}

console.log(`\nSTAR AUDIO EVAL: ${failed === 0 ? 'PASS' : 'FAIL'} (${total - failed}/${total})`);
process.exit(failed === 0 ? 0 : 1);
