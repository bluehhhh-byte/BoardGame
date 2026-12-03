// "재미"의 측정 가능한 대용물: 접전도(최종 체력 차), 역전(선두 교체) 횟수, 승부가 갈리는 시점, 길이. 실력이 비슷한 쌍끼리 둔다.
// 사람이 느끼는 재미를 재는 것이 아니라, 긴장감이 생길 수 있는 구조인지 보는 간접 지표다.
// 사용법: node lab/experiments/triad-drama.mjs [--games 400] [--out 파일.md]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const { TriadGame, mulberry32 } = require(path.join(ROOT, 'triad', 'js', 'engine.js'));
const { TriadAI } = require(path.join(ROOT, 'triad', 'js', 'ai.js'));
const Adaptive = require(path.join(ROOT, 'triad', 'js', 'adaptive.js'));
const argv = process.argv.slice(2); const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const N = Number(opt('games', 400)), OUT = opt('out', '');

function choose(g, p, persona, rng) {
  if (persona.startsWith('adaptive')) return Adaptive.choose(g, p, rng, { info: persona.split(':')[1] || 'full' });
  if (persona === 'perround') return TriadAI.chooseAllocation(g, p, ['rush', 'turtle', 'boom'][Math.floor(rng() * 3) % 3], rng, { noise: 0 });
  return TriadAI.chooseAllocation(g, p, persona, rng, { noise: 0.1 });
}
function playTrace(a, b, seed) {
  const g = new TriadGame({ seed }); const r = [mulberry32(seed ^ 0x1234567), mulberry32(seed ^ 0x7654321)]; const diffs = [];
  while (!g.isOver) { g.playRound([choose(g, 0, a, r[0]), choose(g, 1, b, r[1])]); diffs.push(g.players[0].hp - g.players[1].hp); }
  return { g, diffs };
}
const sign = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
function metrics({ g, diffs }) {
  let changes = 0, last = 0;
  for (const d of diffs) { const s = sign(d); if (s !== 0) { if (last !== 0 && s !== last) changes++; last = s; } }
  const n = diffs.length, w = g.winner, fin = sign(diffs[n - 1]);
  // 승부가 갈린 라운드: 그 이후 계속 최종 승자가 앞섰던 첫 라운드(무승부면 null)
  let decided = null; if (w !== null) { const target = w === 0 ? 1 : -1; for (let i = n - 1; i >= 0 && sign(diffs[i]) === target; i--) decided = i + 1; }
  const comeback = w !== null && diffs.slice(0, Math.max(1, n - 1)).some((d) => sign(d) === (w === 0 ? -1 : 1) && Math.abs(d) >= 3); // 한때 3 이상 뒤졌다가 이긴 판
  return { rounds: n, changes, margin: Math.abs(diffs[n - 1]), closeEnd: Math.abs(diffs[n - 1]) <= 3, decided, comeback, draw: w === null, ko: g.players[0].hp <= 0 || g.players[1].hp <= 0 };
}
const PAIRS = [['adaptive:coarse', 'adaptive:coarse'], ['adaptive:full', 'adaptive:full'], ['perround', 'perround'], ['reader', 'reader'], ['rush', 'turtle'], ['adaptive:coarse', 'perround'], ['rush', 'rush']];
const avg = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const rows = [];
for (const [a, b] of PAIRS) {
  const ms = []; for (let s = 1; s <= N; s++) ms.push(metrics(playTrace(a, b, s)));
  const dec = ms.filter((m) => m.decided !== null);
  rows.push({ pair: `${a} vs ${b}`, rounds: avg(ms.map((m) => m.rounds)), changes: avg(ms.map((m) => m.changes)), noChange: ms.filter((m) => m.changes === 0).length / ms.length, margin: avg(ms.map((m) => m.margin)), close: ms.filter((m) => m.closeEnd).length / ms.length, decidedAt: dec.length ? avg(dec.map((m) => m.decided / m.rounds)) : null, comeback: ms.filter((m) => m.comeback).length / ms.length, ko: ms.filter((m) => m.ko).length / ms.length, draw: ms.filter((m) => m.draw).length / ms.length });
  console.log(rows[rows.length - 1].pair.padEnd(36), `라운드 ${rows[rows.length - 1].rounds.toFixed(1)} 선두교체 ${rows[rows.length - 1].changes.toFixed(2)} 접전 ${(rows[rows.length - 1].close * 100).toFixed(0)}% 역전 ${(rows[rows.length - 1].comeback * 100).toFixed(0)}%`);
}
const f1 = (x) => x.toFixed(1), pc = (x) => `${(x * 100).toFixed(0)}%`;
const lines = ['# Triad "재미 대용물" 지표', '', `실력이 비슷한 쌍끼리 ${N}판씩. 접전 = 최종 체력 차 ≤ 3. 역전 = 한때 3 이상 뒤졌다가 이긴 판. 선두 교체 = 체력이 앞선 쪽이 바뀐 횟수. 승부가 갈린 시점 = 이후 끝까지 승자가 앞선 첫 라운드를 전체 라운드 수로 나눈 값(1에 가까울수록 막판까지 모름).`, '',
  '| 쌍 | 평균 라운드 | 선두 교체 | 교체 0회 | 최종 체력 차 | 접전 | 승부 시점 | 역전 | 체력 소진 종료 | 무승부 |', '|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.pair} | ${f1(r.rounds)} | ${r.changes.toFixed(2)} | ${pc(r.noChange)} | ${f1(r.margin)} | ${pc(r.close)} | ${r.decidedAt === null ? '-' : r.decidedAt.toFixed(2)} | ${pc(r.comeback)} | ${pc(r.ko)} | ${pc(r.draw)} |`), ''];
const text = lines.join('\n'); console.log('\n' + text);
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, text + '\n'); }
