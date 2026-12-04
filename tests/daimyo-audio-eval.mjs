// 안개의 다이묘 (Daimyo of Mist) 오디오 검증:
// 효과음 19종 레시피(기존 14종 + v2 5종) + 안개 낀 전국시대 D마이너 펜타토닉 배경 음악 악보 + DaimyoAudio API 확인
// 실행: node tests/daimyo-audio-eval.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = require(path.join(ROOT, 'daimyo', 'js', 'audio-core.js'));
const Core = C.DaimyoAudioCore || C;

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
const NAMES = [
  'pick', 'order', 'confirm', 'reveal', 'tax', 'recruit', 'march',
  'battle', 'win-battle', 'lose-battle', 'build', 'score', 'win', 'defeat',
  'flip', 'tower-in', 'tower-out', 'season', 'tap-map',
];
check(JSON.stringify(Core.SFX_NAMES) === JSON.stringify(NAMES), `SFX_NAMES 19종: ${Core.SFX_NAMES && Core.SFX_NAMES.join(',')}`);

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
    if (!Array.isArray(r.layers) || r.layers.length < 1 || r.layers.length > 8) bad.push(`${n}: layers 수 ${r.layers && r.layers.length}`);
    else for (const L of r.layers) { const p = layerProblem(L, r.duration); if (p) bad.push(`${n}: 레이어 ${p}`); }
  }
  check(bad.length === 0, `효과음 19종 레시피가 모두 유효 ${bad.length ? bad.join('; ') : ''}`);
}

let threw = false;
try { Core.sfxRecipe('nope'); } catch { threw = true; }
check(threw, '알 수 없는 효과음 이름은 예외');

// ---- 각 효과음 성격 점검 ----
{
  const R = Object.fromEntries(NAMES.map((n) => [n, Core.sfxRecipe(n)]));
  const osc = (r) => r.layers.filter((l) => l.type === 'osc');
  const noise = (r) => r.layers.filter((l) => l.type === 'noise');
  const arp = (r) => osc(r).slice().sort((a, b) => a.start - b.start);

  check(
    R.pick.duration <= 0.12 && osc(R.pick).some((l) => l.freqEnd < l.freq),
    'pick(나무 토큰 탭): 0.12초 이하 짧은 나무 탭'
  );
  check(
    R.order.duration <= 0.20 && R.order.duration > R.pick.duration && osc(R.order).some((l) => l.freq <= 260),
    'order(지도에 명령 안착): pick보다 깊고 부드러운 나무 딸깍'
  );
  check(
    osc(R.confirm).some((l) => l.freq <= 160 && l.freqEnd < 70 && l.dur >= 0.30),
    'confirm(타이코 단타): 저음 북 타격 + 울림'
  );
  check(
    noise(R.reveal).length >= 2 && noise(R.reveal).some((l) => l.filter && l.filter.freqEnd > l.filter.freq),
    'reveal(두루마리 펼침): 종이 펼침 스윕 노이즈'
  );
  check(
    osc(R.tax).filter((l) => l.freq >= 2000).length >= 3,
    'tax(징세 엽전/금화): 고음 금속 차임 3개 이상'
  );
  check(
    noise(R.recruit).length >= 3 && osc(R.recruit).some((l) => l.freq <= 140),
    'recruit(징병 발걸음+창): 발걸음 저음 + 창대 클랙'
  );
  check(
    osc(R.march).filter((l) => l.freq <= 160).length >= 3 && osc(R.march).some((l) => l.freqEnd > l.freq && l.dur >= 0.4),
    'march(진군 군북+소라 고동): 군북 3연타 + 상승 소라 나팔'
  );
  check(
    new Set(osc(R.battle).map((l) => l.start)).size >= 5,
    'battle(안개 우물 연쇄 딸깍): 5회 이상 시차 나무 클랙'
  );
  const wb = arp(R['win-battle']).filter((l) => l.freq >= 400);
  check(
    wb.length >= 3 && wb.every((l, i) => i === 0 || l.freq > wb[i - 1].freq),
    'win-battle: 상승 승전 3음 이상'
  );
  check(
    R['lose-battle'].duration < R.defeat.duration && osc(R['lose-battle']).some((l) => l.freqEnd < l.freq),
    'lose-battle: 하강 톤이며 전체 패배(defeat)보다 짧음'
  );
  check(
    new Set(osc(R.build).map((l) => l.start)).size === 3,
    'build(축성 나무 망치 3회): 정확히 3타 시차'
  );
  check(
    R.score.duration >= 1.2 && osc(R.score).some((l) => l.freq <= 160 && l.dur >= 1.2) && osc(R.score).length >= 4,
    'score(범종): 1.2초 이상 깊은 저음 기음 + 비화성 배음'
  );
  const up = arp(R.win).filter((l) => l.freq >= 400);
  const down = arp(R.defeat);
  check(
    up.length >= 5 && up.every((l, i) => i === 0 || l.freq > up[i - 1].freq) && R.win.duration >= 1.2,
    'win: 5음 이상 상승 팡파르 (1.2초 이상)'
  );
  check(
    down.length >= 4 && down.every((l, i) => i === 0 || l.freq < down[i - 1].freq) && R.defeat.duration >= 1.2,
    'defeat: 4음 이상 하강 선율 (1.2초 이상)'
  );
  check(
    R.flip.duration <= 0.22 && noise(R.flip).length >= 2 && osc(R.flip).some((l) => l.freq >= 800 && l.freqEnd < l.freq),
    'flip(나무 카드 뒤집기): 0.22초 이하 또렷한 뒤집기+나무 착지'
  );
  const tiKnocks = osc(R['tower-in']).filter((l) => l.wave === 'triangle').sort((a, b) => a.start - b.start);
  check(
    new Set(tiKnocks.map((l) => l.start)).size >= 5 &&
    tiKnocks.every((l, i) => i === 0 || l.freq < tiKnocks[i - 1].freq) &&
    osc(R['tower-in']).some((l) => l.wave === 'sine' && l.freq <= 220 && l.dur >= 0.4),
    'tower-in(안개 탑 투입): 5회 이상 하강 나무 구름 + 속 빈 탑 울림'
  );
  const toKnocks = osc(R['tower-out']).filter((l) => l.wave === 'triangle');
  check(
    new Set(toKnocks.map((l) => l.start)).size >= 5 &&
    noise(R['tower-out']).some((l) => l.color === 'white') &&
    Math.max(...toKnocks.map((l) => l.freq)) > Math.max(...tiKnocks.map((l) => l.freq)),
    'tower-out(안개 탑 배출): 5회 이상 밝은 쟁반 구름 클랙'
  );
  const sMaxGain = Math.max(...R.season.layers.map((l) => l.gain));
  const scMaxGain = Math.max(...R.score.layers.map((l) => l.gain));
  check(
    R.season.duration >= 0.9 && osc(R.season).length >= 4 && sMaxGain < scMaxGain &&
    osc(R.season).every((l) => (l.attack || 0) >= 0.015),
    'season(새 계절 부드러운 징): 0.9초 이상 부드러운 어택, 범종(score)보다 온화한 음량'
  );
  const tmMaxGain = Math.max(...R['tap-map'].layers.map((l) => l.gain));
  check(
    R['tap-map'].duration <= 0.09 && noise(R['tap-map']).length >= 1 && tmMaxGain <= 0.14,
    'tap-map(부드러운 종이 지도 탭): 0.09초 이하 극소 음량 종이 탭'
  );
}

// ---- 음악 (안개 낀 전국시대 D마이너 펜타토닉 루프) ----
const M = Core.buildMusic();
const beat = 60 / 84;
check(
  near(M.bpm, 84, 0) && M.beatsPerBar === 4 && M.timeSignature === '4/4' &&
  near(M.beat, beat, 1e-9) && near(M.lengthSec, 16 * 4 * beat, 1e-9),
  `기본 악보: 84bpm, 4/4박자 16마디, 길이 ${M.lengthSec && M.lengthSec.toFixed(3)}s`
);
check(M.events.every((e, i) => i === 0 || e.t >= M.events[i - 1].t), '이벤트가 시간순으로 정렬');
check(
  M.events.every((e) => e.t >= 0 && e.dur > 0 && e.t + e.dur <= M.lengthSec + 1e-9 && e.gain > 0 && e.gain <= 1),
  '모든 이벤트가 루프 길이 안에 있고 길이·음량이 유효'
);

const V = (v) => M.events.filter((e) => e.voice === v);
check(M.events.every((e) => ['mist', 'taiko', 'koto', 'shakuhachi'].includes(e.voice)), '성부는 mist/taiko/koto/shakuhachi');

const D_MIN_PENTATONIC = new Set([0, 2, 5, 7, 9]); // C, D, F, G, A
check(
  M.events.filter((e) => e.voice !== 'taiko').every((e) => D_MIN_PENTATONIC.has(e.midi % 12)),
  '모든 음정 이벤트가 D마이너 펜타토닉(D·F·G·A·C)'
);
check(
  V('taiko').every((e) => ['low', 'rim'].includes(e.kind)),
  '타이코 성부는 low/rim'
);
check(
  V('mist').length === 32 && V('taiko').length >= 32 && V('koto').length === 64 && V('shakuhachi').length >= 36,
  `성부 수: mist ${V('mist').length}, taiko ${V('taiko').length}, koto ${V('koto').length}, shakuhachi ${V('shakuhachi').length}`
);
check(JSON.stringify(Core.buildMusic()) === JSON.stringify(Core.buildMusic()), '악보는 결정적(같은 입력 → 같은 결과)');
check(
  near(Core.buildMusic({ bars: 8 }).lengthSec, 8 * 4 * beat, 1e-9) &&
  near(Core.buildMusic({ bpm: 100 }).lengthSec, 16 * 4 * 60 / 100, 1e-9),
  'bars/bpm 인자가 4/4 길이에 반영'
);

// ---- 브라우저 래퍼(DaimyoAudio) API 스모크 ----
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
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'daimyo', 'js', 'audio-core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'daimyo', 'js', 'audio.js'), 'utf8'), ctx);
  const A = ctx.DaimyoAudio;
  const apiOk = A && typeof A.play === 'function' && typeof A.toggleSfx === 'function' &&
    typeof A.toggleMusic === 'function' && typeof A.isSfxOn === 'function' && typeof A.isMusicOn === 'function';
  check(apiOk, 'DaimyoAudio 전역 API(play, toggleSfx, toggleMusic, isSfxOn, isMusicOn)');
  const sfx0 = A.isSfxOn(), mus0 = A.isMusicOn();
  const sfx1 = A.toggleSfx(), mus1 = A.toggleMusic();
  const sfx2 = A.toggleSfx(), mus2 = A.toggleMusic();
  let safePlay = true;
  try { for (const n of NAMES) A.play(n); } catch { safePlay = false; }
  check(sfx0 === true && sfx1 === false && sfx2 === true && mus0 === true && mus1 === false && mus2 === true && safePlay,
    '토글 상태 전환 및 AudioContext 없는 환경에서 안전하게 동작');
}

console.log(`\nDAIMYO AUDIO EVAL: ${failed === 0 ? 'PASS' : 'FAIL'} (${total - failed}/${total})`);
process.exit(failed === 0 ? 0 : 1);
