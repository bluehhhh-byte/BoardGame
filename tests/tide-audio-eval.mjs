// 밀물 썰물 오디오 검증: 효과음 7종 레시피 + 고요한 밤바다(파도 스웰·베이스·하프·피아노) 악보 + TideAudio API 확인
// 실행: node tests/tide-audio-eval.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = require(path.join(ROOT, 'tide', 'js', 'audio-core.js'));
const Core = C.TideAudioCore || C;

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
const NAMES = ['pick', 'play', 'back', 'mark', 'draw', 'win', 'lose'];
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
  check(bad.length === 0, `효과음 7종 레시피가 모두 유효 ${bad.length ? bad.join('; ') : ''}`);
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
    'pick(부드러운 카드 들어올림): 0.16초 이하 상향 슬라이드'
  );
  check(
    noise(R.play).some((l) => l.color === 'brown') && noise(R.play).some((l) => l.color === 'white'),
    'play(모래 위 잔잔한 파도 물보라): 브라운 파도 몸체 + 화이트 포말'
  );
  check(
    noise(R.back).some((l) => l.filter && l.filter.freqEnd > l.filter.freq * 3) &&
    osc(R.back).some((l) => l.freqEnd && l.freqEnd > l.freq * 2),
    'back(되감기 회오리): 역방향 상승 스윕 노이즈 + 회오리 톤'
  );
  const markNoise = noise(R.mark).slice().sort((a, b) => a.start - b.start);
  check(
    markNoise.length >= 2 && markNoise[1].start > markNoise[0].start && osc(R.mark).length >= 1,
    'mark(작은 깃발 펄럭임): 2단 천 펄럭임 노이즈 + 깃대 울림'
  );
  const drawNoise = noise(R.draw).filter((l) => l.color === 'white').sort((a, b) => a.start - b.start);
  check(
    drawNoise.length >= 2 && drawNoise[1].start > drawNoise[0].start,
    'draw(카드 드로우): 연속 카드 슬라이드 스윕'
  );
  const winOsc = arp(R.win);
  const arpNotes = winOsc.filter((l) => l.start > 0);
  check(
    winOsc.some((l) => l.start === 0 && l.dur >= 0.8) &&
    arpNotes.length >= 4 && arpNotes.every((l, i) => i === 0 || l.freq > arpNotes[i - 1].freq),
    'win(등대 종 + 밝은 아르페지오): 긴 종소리 + 4음 이상 상승 아르페지오'
  );
  const loseOsc = osc(R.lose);
  check(
    loseOsc.some((l) => l.freq < 100) && loseOsc.every((l) => l.attack >= 0.10) && R.lose.duration >= 1.0,
    'lose(부드러운 저음 안개 경적): 100Hz 미만 저음 + 완만한 어택 + 1초 이상'
  );
  check(R.win.duration >= 1.0 && R.lose.duration >= 1.0, 'win/lose는 1.0초 이상');
}

// ---- 음악 (고요한 밤바다 D장조/B단조 루프) ----
const M = Core.buildMusic();
const beat = 60 / 68;
check(
  near(M.bpm, 68, 0) && near(M.beat, beat, 1e-9) && near(M.lengthSec, 8 * 4 * beat, 1e-9),
  `기본 악보: 68bpm, 8마디, 길이 ${M.lengthSec && M.lengthSec.toFixed(3)}s`
);
check(M.events.every((e, i) => i === 0 || e.t >= M.events[i - 1].t), '이벤트가 시간순으로 정렬');
check(
  M.events.every((e) => e.t >= 0 && e.dur > 0 && e.t + e.dur <= M.lengthSec + 1e-9 && e.gain > 0 && e.gain <= 1),
  '모든 이벤트가 루프 길이 안에 있고 길이·음량이 유효'
);

const V = (v) => M.events.filter((e) => e.voice === v);
check(M.events.every((e) => ['swell', 'bass', 'harp', 'piano'].includes(e.voice)), '성부는 swell/bass/harp/piano');
const D_MAJOR = new Set([2, 4, 6, 7, 9, 11, 1]); // D E F# G A B C#
const pitched = M.events.filter((e) => e.voice !== 'swell');
check(pitched.every((e) => typeof e.midi === 'number' && D_MAJOR.has(e.midi % 12)), '모든 유음 성부가 D장조/B단조 밤바다 음계(D E F# G A B C#)');
check(
  V('swell').length >= 4 && V('bass').length >= 16 && V('harp').length >= 48 && V('piano').length >= 12,
  `성부 수: swell ${V('swell').length}, bass ${V('bass').length}, harp ${V('harp').length}, piano ${V('piano').length}`
);
check(JSON.stringify(Core.buildMusic()) === JSON.stringify(Core.buildMusic()), '악보는 결정적(같은 입력 → 같은 결과)');
check(
  near(Core.buildMusic({ bars: 4 }).lengthSec, 4 * 4 * beat, 1e-9) &&
  near(Core.buildMusic({ bpm: 80 }).lengthSec, 8 * 4 * 60 / 80, 1e-9),
  'bars/bpm 인자가 길이에 반영'
);

// ---- 브라우저 래퍼(TideAudio) API 스모크 ----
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
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tide', 'js', 'audio-core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tide', 'js', 'audio.js'), 'utf8'), ctx);
  const A = ctx.TideAudio;
  const apiOk = A && typeof A.play === 'function' && typeof A.toggleSfx === 'function' &&
    typeof A.toggleMusic === 'function' && typeof A.isSfxOn === 'function' && typeof A.isMusicOn === 'function';
  check(apiOk, 'TideAudio 전역 API(play, toggleSfx, toggleMusic, isSfxOn, isMusicOn)');
  const sfx0 = A.isSfxOn(), mus0 = A.isMusicOn();
  const sfx1 = A.toggleSfx(), mus1 = A.toggleMusic();
  const sfx2 = A.toggleSfx(), mus2 = A.toggleMusic();
  let safePlay = true;
  try { for (const n of NAMES) A.play(n); } catch { safePlay = false; }
  check(sfx0 === true && sfx1 === false && sfx2 === true && mus0 === true && mus1 === false && mus2 === true && safePlay,
    '토글 상태 전환 및 AudioContext 없는 환경에서 안전하게 동작');
}

console.log(`\nTIDE AUDIO EVAL: ${failed === 0 ? 'PASS' : 'FAIL'} (${total - failed}/${total})`);
process.exit(failed === 0 ? 0 : 1);
