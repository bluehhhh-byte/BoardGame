// 정보를 줄인 변형에서 적응형 AI 시험: 적응형이 상대의 지난 배분을 얼마나 볼 수 있느냐에 따라 우위가 어떻게 달라지는가.
//  full   : 지난 라운드 배분 전부 공개 (현재 규칙)
//  coarse : 지난 라운드 배분을 "공격 위주/방어 위주/투자 위주" 태그로만 공개(동률이면 동률 항목에 균등)
//  delay2 : 기록이 2라운드 늦게 공개(바로 직전 2라운드는 못 봄)
//  blind  : 상대 배분 기록을 전혀 못 봄(체력·자원만 보임 → 사전 분포 가정)
// 정보 제한은 적응형 AI의 관측에만 적용한다(엔진·상대 성향은 그대로). 게임 코드는 수정하지 않는다.
// 사용법: node lab/experiments/triad-info.mjs [--games 600] [--out 파일.md] [--long]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const { TriadGame, mulberry32 } = require(path.join(ROOT, 'triad', 'js', 'engine.js'));
const { TriadAI } = require(path.join(ROOT, 'triad', 'js', 'ai.js'));
const argv = process.argv.slice(2); const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const N = Number(opt('games', 600)), OUT = opt('out', ''), LONG = argv.includes('--long'), W = 0.8;
const PARAMS = LONG ? { hp: 28, rounds: 12, investCost: 5 } : {};

const comps = (E) => { const o = []; for (let a = 0; a <= E; a++) for (let d = 0; d <= E - a; d++) o.push({ a, d, i: E - a - d }); return o; };
const scale = (al, E) => { const t = al.a + al.d + al.i || 1; const a = Math.round(al.a / t * E), d = Math.min(E - a, Math.round(al.d / t * E)); return { a, d, i: E - a - d }; };
const PRIOR = { a: 1, d: 1, i: 1 };
// 적응형이 "관측하는" 상대의 직전 배분(정보 변형에 따라 다름)
function observe(g, o, info) {
  const H = g.history;
  if (info === 'full') return H.length ? H[H.length - 1].allocs[o] : PRIOR;
  if (info === 'coarse') {
    if (!H.length) return PRIOR;
    const al = H[H.length - 1].allocs[o], m = Math.max(al.a, al.d, al.i);
    return { a: al.a === m ? 1 : 0, d: al.d === m ? 1 : 0, i: al.i === m ? 1 : 0 };
  }
  if (info === 'delay2') return H.length >= 2 ? H[H.length - 2].allocs[o] : PRIOR;
  return PRIOR; // blind
}
function value(g, me) {
  if (g.isOver) return g.winner === me ? 1000 : g.winner === null ? 0 : -1000;
  const o = 1 - me, rem = g.opts.rounds - g.round + 1;
  return (g.players[me].hp - g.players[o].hp) + W * rem * (g.players[me].income - g.players[o].income) + 0.2 * (g.players[me].carry - g.players[o].carry);
}
function adaptive(g, me, rng, info) {
  const o = 1 - me, E = g.effectiveIncome(me), pred = scale(observe(g, o, info), g.effectiveIncome(o));
  const ord = (m, t) => (me === 0 ? [m, t] : [t, m]);
  let best = -Infinity, pick = [];
  for (const c of comps(E)) {
    const g1 = g.clone(); g1.playRound(ord(c, pred));
    let v;
    if (g1.isOver) v = value(g1, me);
    else { const p2 = scale(pred, g1.effectiveIncome(o)); v = -Infinity; for (const c2 of comps(g1.effectiveIncome(me))) { const g2 = g1.clone(); g2.playRound(ord(c2, p2)); v = Math.max(v, value(g2, me)); } }
    if (v > best + 1e-9) { best = v; pick = [c]; } else if (Math.abs(v - best) <= 1e-9) pick.push(c);
  }
  return pick[Math.floor(rng() * pick.length) % pick.length];
}
const PLANS = ['rush', 'boom', 'turtle'];
function personaOf(g, p, persona) {
  if (persona === 'mixplan') return PLANS[(g.opts.seed + p) % 3];
  if (persona === 'switcher') return PLANS[(g.opts.seed + p + Math.floor((g.round - 1) / 3)) % 3];
  return persona;
}
function choose(g, p, persona, rng) {
  if (persona.startsWith('adaptive')) return adaptive(g, p, rng, persona.split(':')[1] || 'full');
  if (persona === 'perround') return TriadAI.chooseAllocation(g, p, ['rush', 'turtle', 'boom'][Math.floor(rng() * 3) % 3], rng, { noise: 0 });
  return TriadAI.chooseAllocation(g, p, personaOf(g, p, persona), rng, { noise: 0.1 });
}
function play(a, b, seed) { const g = new TriadGame({ seed, ...PARAMS }); const r = [mulberry32(seed ^ 0x1234567), mulberry32(seed ^ 0x7654321)];
  while (!g.isOver) g.playRound([choose(g, 0, a, r[0]), choose(g, 1, b, r[1])]); return g; }
const wilson = (k, n, z = 1.96) => { const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - h) / d, (c + h) / d]; };
const INFOS = ['full', 'coarse', 'delay2', 'blind'];
const OPPS = ['rush', 'boom', 'turtle', 'reader', 'random', 'mixplan', 'switcher', 'perround', 'adaptive:full'];
const res = {}; const t0 = Date.now();
for (const info of INFOS) {
  res[info] = {};
  for (const opp of OPPS) {
    let w = 0, l = 0, dr = 0;
    for (let s = 1; s <= N; s++) { const sw = s % 2; const me = `adaptive:${info}`; const g = sw ? play(opp, me, s) : play(me, opp, s);
      if (g.winner === null) { dr++; continue; } if ((g.winner === 0) !== !!sw) w++; else l++; }
    const n = w + l, p = n ? w / n : 0.5, [lo, hi] = n ? wilson(w, n) : [0, 1];
    res[info][opp] = { p, lo, hi, dr: dr / N };
    console.log(`${info.padEnd(7)} vs ${opp.padEnd(14)} ${p.toFixed(2)} [${lo.toFixed(2)}, ${hi.toFixed(2)}] 무 ${(dr / N * 100).toFixed(1)}% (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
}
const cell = (r) => `${r.p.toFixed(2)} [${r.lo.toFixed(2)}, ${r.hi.toFixed(2)}]${r.lo > 0.5 ? ' ▲' : r.hi < 0.5 ? ' ▼' : ' ·'}`;
const lines = [`# Triad 정보 제한 변형에서 적응형 AI${LONG ? ' (긴 게임: hp 28, rounds 12, investCost 5)' : ''}`, '',
  `적응형(adaptive)의 승률(승부가 갈린 판 기준, 95% 윌슨 CI, ${N}판/칸, 좌석 교대). ▲ = CI 하한 > 0.5(적응형 우위), ▼ = CI 상한 < 0.5(적응형 열세), · = 구분 불가.`, '',
  '정보 변형: **full** 지난 라운드 배분 전체 공개 · **coarse** "공격/방어/투자 위주" 태그만 · **delay2** 기록이 2라운드 늦게 공개 · **blind** 상대 배분 기록 없음.', '',
  '| 적응형의 정보 → / 상대 ↓ | ' + INFOS.join(' | ') + ' |', '|---|' + INFOS.map(() => '---|').join('')];
for (const opp of OPPS) lines.push(`| ${opp} | ` + INFOS.map((i) => cell(res[i][opp])).join(' | ') + ' |');
const avg = (info) => OPPS.filter((o) => !o.startsWith('adaptive')).reduce((s, o) => s + res[info][o].p, 0) / (OPPS.length - 1);
lines.push(`| **고정·섞기 상대 평균** | ` + INFOS.map((i) => avg(i).toFixed(2)).join(' | ') + ' |', '');
const text = lines.join('\n') + '\n'; console.log('\n' + text);
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, text); }
