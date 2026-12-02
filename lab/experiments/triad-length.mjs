// Triad 매개변수 탐색: 핵심 순환 3변(rush>boom, boom>turtle, turtle>rush)의 강도와 게임 길이를 함께 본다. noise 0.1, 사건 끔.
// 사용법: node lab/experiments/triad-length.mjs [--games 300] [--out 파일.md]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const { TriadGame, mulberry32 } = require(path.join(ROOT, 'triad', 'js', 'engine.js'));
const { TriadAI } = require(path.join(ROOT, 'triad', 'js', 'ai.js'));
const argv = process.argv.slice(2); const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const N = Number(opt('games', 300)), OUT = opt('out', '');
const wilson = (k, n, z = 1.96) => { const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - h) / d, (c + h) / d]; };
function play(P, a, b, seed) { const g = new TriadGame({ seed, ...P }); const r = [mulberry32(seed ^ 0x1234567), mulberry32(seed ^ 0x7654321)];
  while (!g.isOver) g.playRound([TriadAI.chooseAllocation(g, 0, a, r[0], { noise: 0.1 }), TriadAI.chooseAllocation(g, 1, b, r[1], { noise: 0.1 })]); return g; }
function edge(P, a, b) { let w = 0, l = 0, len = []; for (let s = 1; s <= N; s++) { const sw = s % 2; const g = sw ? play(P, b, a, s) : play(P, a, b, s); len.push(g.history.length);
  if (g.winner === null) continue; if ((g.winner === 0) !== !!sw) w++; else l++; } const n = w + l; return { p: w / n, lo: wilson(w, n)[0], len }; }
const rows = [];
for (const hp of [16, 20, 24, 28, 32]) for (const rounds of [10, 12, 14]) for (const income of [5, 6]) for (const investCost of [4, 5, 6]) for (const reflect of [0.75, 1]) {
  const P = { hp, rounds, income, investCost, reflect };
  const es = [['rush', 'boom'], ['boom', 'turtle'], ['turtle', 'rush']].map(([a, b]) => edge(P, a, b));
  const lens = es.flatMap((e) => e.len).sort((x, y) => x - y);
  rows.push({ P, edges: es.map((e) => e.p), minLo: Math.min(...es.map((e) => e.lo)), med: lens[Math.floor(lens.length / 2)], full: lens.filter((x) => x >= rounds).length / lens.length });
}
rows.sort((a, b) => (b.minLo > 0.7 && b.med >= 8) - (a.minLo > 0.7 && a.med >= 8) || b.med - a.med || b.minLo - a.minLo);
const fmt = (r) => `| ${r.P.hp} | ${r.P.rounds} | ${r.P.income} | ${r.P.investCost} | ${r.P.reflect} | ${r.edges.map((x) => x.toFixed(2)).join(' / ')} | ${r.minLo.toFixed(2)} | ${r.med} | ${(r.full * 100).toFixed(0)}% |`;
const hdr = ['| hp | rounds | income | investCost | reflect | 세 변(rush>boom / boom>turtle / turtle>rush) | 최약변 CI 하한 | 라운드 중앙값 | 끝까지 간 비율 |', '|---|---|---|---|---|---|---|---|---|'];
const good = rows.filter((r) => r.minLo > 0.7 && r.med >= 8);
const lines = ['# Triad 매개변수 탐색: 순환 강도와 게임 길이', '', `180개 조합, 변당 ${N}판(noise 0.1, 사건 끔). 기준값(hp 16, rounds 10, income 5, investCost 4, reflect 0.75)은 아래 표에서 비교용으로 표시했다.`, '',
  `**순환이 강하고(최약변 CI 하한 > 0.7) 게임이 긴(중앙값 ≥ 8라운드) 조합: ${good.length}개 / 180개**`, '', '## 상위 12개 (조건 충족 우선, 그다음 긴 순)', '', ...hdr, ...rows.slice(0, 12).map(fmt), '', '## 기준값', '', ...hdr, ...rows.filter((r) => r.P.hp === 16 && r.P.rounds === 10 && r.P.income === 5 && r.P.investCost === 4 && r.P.reflect === 0.75).map(fmt), ''];
// hp별 요약
lines.push('## hp별 요약', '', '| hp | 순환 유지(최약변 CI 하한 > 0.5) | 강한 순환(> 0.7) | 중앙값 라운드 평균 |', '|---|---|---|---|');
for (const hp of [16, 20, 24, 28, 32]) { const rs = rows.filter((r) => r.P.hp === hp); lines.push(`| ${hp} | ${rs.filter((r) => r.minLo > 0.5).length}/${rs.length} | ${rs.filter((r) => r.minLo > 0.7).length}/${rs.length} | ${(rs.reduce((s, r) => s + r.med, 0) / rs.length).toFixed(1)} |`); }
const text = lines.join('\n'); console.log(text);
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, text + '\n'); }
