// 측정: 탐색 AI 강도, 역전 지표, 운의 몫
// 사용: [W='{...}'] [RULE='{"infect":"orth","heroes":4}'] node research/rose-sequel/measure.mjs <matchup> <games> [depth] [samples] [seedBase]
//   matchup: search-vs-old | old-vs-old | search-vs-search
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { RoseAI } = require('../../rose-king/js/ai.js');
const S = require('./search-ai.js');
const { VariantGame } = require('./variants.js');

const [matchup = 'search-vs-old', N = '100', depth = '4', samples = '3', seedBase = '1000'] = process.argv.slice(2);
const games = +N;
const RULE = JSON.parse(process.env.RULE || '{}');
const W = JSON.parse(process.env.W || '{}');
const HERO_VALUE = 25; // 6.1절에서 측정한 영웅 카드 1장의 값어치

function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const wilson = (k, n) => { if (!n) return [0, 0]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - m) / d, (c + m) / d]; };
const pct = (k, n) => { const [lo, hi] = wilson(k, n); return `${(100 * k / n).toFixed(1)}% (95% CI ${(100 * lo).toFixed(1)}–${(100 * hi).toFixed(1)}%, ${k}/${n})`; };

const agents = {
  old: (rng) => (g) => RoseAI.choose(g, rng),
  search: (rng) => (g) => S.choose(g, { depth: +depth, samples: +samples, rng, ...W }),
};
const [a0, a1] = { 'search-vs-old': ['search', 'old'], 'old-vs-old': ['old', 'old'], 'search-vs-search': ['search', 'search'] }[matchup];

function playOne(seed, swap, aiSeed) {
  const g = new VariantGame({ seed, rule: RULE });
  const rng = mulberry(aiSeed);
  const who = swap ? [agents[a1](rng), agents[a0](rng)] : [agents[a0](rng), agents[a1](rng)];
  const raw = [], adj = [];
  while (!g.isOver) {
    const m = who[g.current](g);
    if (!m) break;
    g.play(m);
    const s = g.scores(); const d = s[0].total - s[1].total;
    raw.push(d); adj.push(d + HERO_VALUE * (g.heroes[0] - g.heroes[1]));
  }
  return { g, raw, adj };
}

let aWins = 0, decided = 0, ties = 0, seat0 = 0, rawCb = 0, rawN = 0, adjCb = 0, adjN = 0, def25 = 0, plies = 0, infections = 0, sameSeed = 0, sameN = 0;
const t0 = Date.now();
for (let i = 0; i < games; i++) {
  const seed = +seedBase + i, swap = i % 2 === 1;
  const { g, raw, adj } = playOne(seed, swap, seed * 7 + 3);
  plies += raw.length; infections += g.infections;
  if (g.winner == null) { ties++; continue; }
  decided++;
  if (g.winner === (swap ? 1 : 0)) aWins++;
  if (g.winner === 0) seat0++;
  const sign = g.winner === 0 ? 1 : -1, k = Math.floor(raw.length * 2 / 3);
  if (raw[k]) { rawN++; if (raw[k] * sign < 0) rawCb++; }
  if (adj[k]) { adjN++; if (adj[k] * sign < 0) adjCb++; }
  if (Math.min(0, ...raw.slice(10).map((d) => d * sign)) <= -25) def25++;
  // 운의 몫: 같은 판(같은 더미 순서·같은 좌석)을 AI 난수만 바꿔 다시 둔다 → 같은 쪽이 이기는 비율
  if (process.env.LUCK) {
    const r2 = playOne(seed, swap, seed * 13 + 11);
    if (r2.g.winner != null) { sameN++; if (r2.g.winner === g.winner) sameSeed++; }
  }
}
const sec = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`matchup=${matchup} rule=${JSON.stringify(RULE)} games=${games} depth=${depth} samples=${samples} seeds=${seedBase}.. (${sec}s, 평균 ${(plies / games).toFixed(1)}수, 판당 감염 ${(infections / games).toFixed(1)})`);
if (a0 !== a1) console.log(`${a0} 승률: ${pct(aWins, decided)}  무승부 ${ties}`);
console.log(`선(빨강) 승률: ${pct(seat0, decided)}`);
console.log(`2/3 지점 역전(점수 기준): ${pct(rawCb, rawN)}`);
console.log(`2/3 지점 역전(점수+영웅 카드 기준): ${pct(adjCb, adjN)}`);
console.log(`승자가 한때 25점 이상 뒤짐: ${pct(def25, decided)}`);
if (sameN) console.log(`같은 판 재대국에서 같은 쪽 승리: ${pct(sameSeed, sameN)}`);
