// 적응형 AI 착취 가능성 실험. 'adaptive'는 상대의 직전 배분을 반복한다고 예측하고, 게임 복제로 2수 앞(나 → 나, 상대는 같은 배분 반복)까지 보며
// 평가 = 체력 차 + w × 남은 라운드 × 소득 차 로 최선의 배분을 고른다. 게임 코드는 수정하지 않는다(실험 전용 성향).
// 사용법: node lab/experiments/triad-adaptive.mjs [--games 1000] [--w 0.8] [--long] [--out 파일.md]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const { TriadGame, mulberry32 } = require(path.join(ROOT, 'triad', 'js', 'engine.js'));
const { TriadAI } = require(path.join(ROOT, 'triad', 'js', 'ai.js'));
const argv = process.argv.slice(2); const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const N = Number(opt('games', 1000)), W = Number(opt('w', 0.8)), LONG = argv.includes('--long'), OUT = opt('out', '');
const PARAMS = LONG ? { hp: 28, rounds: 12, investCost: 5 } : {};

const comps = (E) => { const out = []; for (let a = 0; a <= E; a++) for (let d = 0; d <= E - a; d++) out.push({ a, d, i: E - a - d }); return out; };
const scale = (al, E) => { const t = al.a + al.d + al.i || 1; const a = Math.round(al.a / t * E), d = Math.min(E - a, Math.round(al.d / t * E)); return { a, d, i: E - a - d }; };
function value(g, me) { // me 입장의 평가
  if (g.isOver) return g.winner === me ? 1000 : g.winner === null ? 0 : -1000;
  const o = 1 - me, rem = g.opts.rounds - g.round + 1;
  return (g.players[me].hp - g.players[o].hp) + W * rem * (g.players[me].income - g.players[o].income) + 0.2 * (g.players[me].carry - g.players[o].carry);
}
function predict(g, o) { const h = g.history[g.history.length - 1]; return scale(h ? h.allocs[o] : { a: 1, d: 1, i: 1 }, g.effectiveIncome(o)); }
function adaptive(g, me, rng) {
  const o = 1 - me, E = g.effectiveIncome(me), pred = predict(g, o);
  let best = -Infinity, pick = [];
  for (const c of comps(E)) {
    const g1 = g.clone(); g1.playRound(me === 0 ? [c, pred] : [pred, c]);
    let v;
    if (g1.isOver) v = value(g1, me);
    else { const pred2 = scale(pred, g1.effectiveIncome(o)); v = -Infinity;
      for (const c2 of comps(g1.effectiveIncome(me))) { const g2 = g1.clone(); g2.playRound(me === 0 ? [c2, pred2] : [pred2, c2]); v = Math.max(v, value(g2, me)); } }
    if (v > best + 1e-9) { best = v; pick = [c]; } else if (Math.abs(v - best) <= 1e-9) pick.push(c);
  }
  return pick[Math.floor(rng() * pick.length) % pick.length];
}
const PLANS = ['rush', 'boom', 'turtle'];
// mixplan: 게임마다 계획 하나를 무작위로 골라 끝까지 / switcher: 3라운드마다 계획을 바꿈 (예측하기 어려운 전략)
function personaOf(g, p, persona) {
  if (persona === 'mixplan') return PLANS[(g.opts.seed + p) % 3];
  if (persona === 'switcher') return PLANS[(g.opts.seed + p + Math.floor((g.round - 1) / 3)) % 3];
  return persona;
}
// perround: 매 라운드 rush/boom/turtle 배분 중 하나를 균등하게 무작위로 고름(계획을 섞는, 가장 예측하기 어려운 전략)
const choose = (g, p, persona, rng) => persona === 'perround' ? TriadAI.chooseAllocation(g, p, ['rush', 'turtle', 'boom'][Math.floor(rng() * 3) % 3], rng, { noise: 0 }) : persona === 'adaptive' ? adaptive(g, p, rng) : TriadAI.chooseAllocation(g, p, personaOf(g, p, persona), rng, { noise: 0.1 });
function play(a, b, seed) { const g = new TriadGame({ seed, ...PARAMS }); const r = [mulberry32(seed ^ 0x1234567), mulberry32(seed ^ 0x7654321)];
  while (!g.isOver) g.playRound([choose(g, 0, a, r[0]), choose(g, 1, b, r[1])]); return g; }
const wilson = (k, n, z = 1.96) => { const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - h) / d, (c + h) / d]; };
const OPP = (opt('opp', '') ? opt('opp', '').split(',') : ['rush', 'boom', 'turtle', 'reader', 'random', 'mixplan', 'switcher', 'perround', 'adaptive']);
const lines = [`# Triad 적응형 AI 착취 가능성${LONG ? ' (긴 게임: hp 28, rounds 12, investCost 5)' : ' (기본 매개변수)'}`, '',
  `adaptive = 상대의 직전 배분이 반복된다고 예측하고 2수 앞을 탐색(평가: 체력 차 + ${W} × 남은 라운드 × 소득 차). 상대 성향은 noise 0.1. 판수 ${N}, 좌석 교대, 95% 윌슨 CI. "이긴 비율"은 승부가 갈린 판만, 무승부 비율은 따로 적는다.`, '',
  '| 상대 | adaptive가 이긴 비율 | 95% CI | 무승부 | 판단 |', '|---|---|---|---|---|'];
const t0 = Date.now();
for (const opp of OPP) {
  let w = 0, l = 0, dr = 0;
  for (let s = 1; s <= N; s++) { const sw = s % 2; const g = sw ? play(opp, 'adaptive', s) : play('adaptive', opp, s);
    if (g.winner === null) { dr++; continue; } if ((g.winner === 0) !== !!sw) w++; else l++; }
  const n = w + l, p = n ? w / n : 0.5, [lo, hi] = n ? wilson(w, n) : [0, 1];
  lines.push(`| ${opp} | ${p.toFixed(2)} | [${lo.toFixed(2)}, ${hi.toFixed(2)}] | ${(dr / N * 100).toFixed(1)}% | ${opp === 'adaptive' ? '(거울)' : lo > 0.5 ? '▲ 이김' : hi < 0.5 ? '▼ 짐' : '·'} |`);
  console.log(`${opp.padEnd(9)} ${p.toFixed(2)} [${lo.toFixed(2)}, ${hi.toFixed(2)}] 무 ${(dr / N * 100).toFixed(1)}%  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
const text = lines.join('\n') + '\n'; if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, text); }
