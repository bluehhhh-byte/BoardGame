// Azul 오디오 코어(순수 데이터) 검증: 효과음 8종 레시피와 포르투갈 기타풍 악보 규칙 확인
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = require(path.join(ROOT, 'azul', 'js', 'audio-core.js'));
const Core = C.AzulAudioCore || C;

let failed = 0, total = 0;
const check = (ok, name) => { total++; if (!ok) failed++; console.log(`${ok ? '✅' : '❌'} ${name}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---- 음 높이 ----
check(near(Core.noteFreq(69), 440, 1e-9) && near(Core.noteFreq(57), 220, 1e-9) && near(Core.noteFreq(81), 880, 1e-9), 'noteFreq: 69=440Hz, 57=220Hz, 81=880Hz');
check(near(Core.noteFreq(62), 293.6648, 1e-3), 'noteFreq(62) ≈ 293.6648Hz (D4)');

// ---- 효과음 레시피 ----
const NAMES = ['tick', 'pick', 'place', 'floor', 'score', 'roundEnd', 'win', 'lose'];
check(JSON.stringify(Core.SFX_NAMES) === JSON.stringify(NAMES), `SFX_NAMES: ${Core.SFX_NAMES && Core.SFX_NAMES.join(',')}`);
const WAVES = ['sine', 'square', 'sawtooth', 'triangle'], COLORS = ['white', 'brown'], FILTERS = ['lowpass', 'highpass', 'bandpass'];
function layerProblem(L, dur) {
  if (!['osc', 'noise'].includes(L.type)) return 'type';
  if (!(L.start >= 0) || !(L.dur > 0) || L.start + L.dur > dur + 1e-9) return 'timing';
  if (!(L.gain > 0 && L.gain <= 1)) return 'gain';
  for (const k of ['attack', 'release']) if (L[k] !== undefined && !(L[k] >= 0)) return k;
  if ((L.attack || 0) + (L.release || 0) > L.dur + 1e-9) return 'envelope';
  if (L.type === 'osc') { if (!WAVES.includes(L.wave) || !(L.freq > 0) || (L.freqEnd !== undefined && !(L.freqEnd > 0))) return 'osc'; }
  else if (!COLORS.includes(L.color)) return 'noise color';
  if (L.filter !== undefined && (!FILTERS.includes(L.filter.type) || !(L.filter.freq > 0) || (L.filter.freqEnd !== undefined && !(L.filter.freqEnd > 0)))) return 'filter';
  return null;
}
{
  const bad = [];
  for (const n of NAMES) {
    let r; try { r = Core.sfxRecipe(n); } catch (e) { bad.push(`${n}: 예외 ${e.message}`); continue; }
    if (r.name !== n) bad.push(`${n}: name 불일치`);
    if (!(r.duration > 0 && r.duration <= 4)) bad.push(`${n}: duration ${r.duration}`);
    if (!Array.isArray(r.layers) || r.layers.length < 1 || r.layers.length > 6) bad.push(`${n}: layers 수`);
    else for (const L of r.layers) { const p = layerProblem(L, r.duration); if (p) bad.push(`${n}: 레이어 ${p}`); }
  }
  check(bad.length === 0, `효과음 8종 레시피가 모두 유효 ${bad.length ? bad.join('; ') : ''}`);
}
let threw = false; try { Core.sfxRecipe('nope'); } catch { threw = true; }
check(threw, '알 수 없는 효과음 이름은 예외');
{
  const R = Object.fromEntries(NAMES.map((n) => [n, Core.sfxRecipe(n)]));
  const osc = (r) => r.layers.filter((l) => l.type === 'osc');
  const noise = (r) => r.layers.filter((l) => l.type === 'noise');
  check(R.tick.duration <= 0.15, 'tick은 0.15초 이하');
  check(osc(R.pick).length >= 2 && osc(R.pick).some((l) => l.freq >= 2000), 'pick(타일 달그락): 2kHz 이상 도자기 다중 클릭');
  check(osc(R.place).some((l) => l.freq <= 400) && osc(R.place).some((l) => l.freq >= 1000), 'place(도자기 놓기): 저음 안착 + 고음 유약 공명');
  check(noise(R.floor).length >= 1 && R.floor.duration >= 0.35, 'floor(깨지는 소리): 잡음 포함, 0.35초 이상 파열');
  const arp = (r) => osc(r).slice().sort((a, b) => a.start - b.start);
  const sc = arp(R.score), up = arp(R.win), down = arp(R.lose);
  check(sc.length >= 2 && sc.every((l, i) => i === 0 || l.freq >= sc[i - 1].freq), 'score: 올라가는 2음 이상 차임');
  check(up.length >= 3 && new Set(up.map((l) => l.start)).size >= 3 && up.every((l, i) => i === 0 || l.freq >= up[i - 1].freq), 'win: 시간이 갈수록 올라가는 아르페지오(3음 이상)');
  check(down.length >= 3 && new Set(down.map((l) => l.start)).size >= 3 && down.every((l, i) => i === 0 || l.freq <= down[i - 1].freq), 'lose: 시간이 갈수록 내려가는 3음 이상');
  check(R.win.duration >= 0.8 && R.lose.duration >= 0.8, 'win/lose는 0.8초 이상');
}

// ---- 음악 (포르투갈 기타풍 D 자연단음계) ----
const M = Core.buildMusic();
const beat = 60 / 76;
check(near(M.bpm, 76, 0) && near(M.beat, beat, 1e-9) && near(M.lengthSec, 8 * 4 * beat, 1e-9), `기본 악보: 76bpm, 8마디, 길이 ${M.lengthSec && M.lengthSec.toFixed(3)}s`);
check(M.events.every((e, i) => i === 0 || e.t >= M.events[i - 1].t), '이벤트가 시간순으로 정렬');
check(M.events.every((e) => e.t >= 0 && e.dur > 0 && e.t + e.dur <= M.lengthSec + 1e-9 && e.gain > 0 && e.gain <= 1), '모든 이벤트가 루프 길이 안에 있고 길이·음량이 유효');
const V = (v) => M.events.filter((e) => e.voice === v);
check(M.events.every((e) => ['bass', 'arp', 'lead', 'pad'].includes(e.voice)), '성부는 bass/arp/lead/pad');
check(V('bass').every((e) => e.midi >= 28 && e.midi <= 55) && V('lead').every((e) => e.midi >= 60 && e.midi <= 84), '음역: bass 28~55, lead 60~84');
const D_MINOR = new Set([2, 4, 5, 7, 9, 10, 0]); // D E F G A Bb C
check(V('lead').length > 0 && V('lead').every((e) => D_MINOR.has(e.midi % 12)), 'lead는 모두 D 자연단음계 음');
check(V('arp').length >= 64 && V('arp').every((e) => D_MINOR.has(e.midi % 12)), `arp(기타 아르페지오) ${V('arp').length}개 모두 D 자연단음계 음`);
check(V('bass').length >= 16 && V('lead').length >= 16, `bass ${V('bass').length}개, lead ${V('lead').length}개`);
check(JSON.stringify(Core.buildMusic()) === JSON.stringify(Core.buildMusic()), '악보는 결정적(같은 입력 → 같은 결과)');
check(near(Core.buildMusic({ bars: 4 }).lengthSec, 4 * 4 * beat, 1e-9) && near(Core.buildMusic({ bpm: 90 }).lengthSec, 8 * 4 * 60 / 90, 1e-9), 'bars/bpm 인자가 길이에 반영');

console.log(`\n${failed === 0 ? '모든 검증 통과' : `실패 ${failed}건`} (${total - failed}/${total})`);
process.exit(failed === 0 ? 0 : 1);
