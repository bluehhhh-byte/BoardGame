// AI Lab 검출력 실험: 변 강도를 아는 순환(Triad의 rush>boom>turtle>rush)에서 성향 노이즈를 키워 변을 약하게 만들고,
// 같은 조건에서 lab이 그 순환을 검출하는 비율을 판수(셀당)와 시드(반복 측정)별로 센다.
// 사용법: node lab/experiments/triad-power.mjs [--seeds 12] [--out 파일.md]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../run.mjs';
import { runExperiment } from '../core/runner.mjs';
import { analyze } from '../core/metrics.mjs';
import { makeTriadAdapter } from '../adapters/_triad-common.mjs';
const argv = process.argv.slice(2); const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const SEEDS = Number(opt('seeds', 12)), OUT = opt('out', '');
const cfg0 = loadConfig();
const CORE = [['rush', 'boom'], ['boom', 'turtle'], ['turtle', 'rush']];

// 진짜 변 강도: 같은 어댑터로 직접 3,000판(좌석 교대), 승부가 갈린 판만
async function trueEdges(adapter) {
  return Promise.all(CORE.map(async ([a, b]) => { let w = 0, l = 0;
    for (let s = 1; s <= 3000; s++) { const sw = s % 2; const r = await adapter.runGame({ seed: 5e6 + s, seatPersonas: sw ? [b, a] : [a, b] });
      if (r.winners.length === 2) continue; const aWon = (r.winners[0] === 0) !== !!sw; if (aWon) w++; else l++; }
    return w / (w + l); }));
}
function hasCycle(analysis) { // 설계한 순환 3변이 모두 cycleList의 한 순환에 들어 있는가
  return (analysis.diversity.cycleList || []).some((cyc) => CORE.every(([a, b]) => cyc.some((e) => e.from === a && e.to === b)));
}
const rows = [];
for (const noise of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
  const adapter = makeTriadAdapter({ id: `triad-n${noise}`, name: `noise ${noise}`, events: false, noise });
  const te = await trueEdges(adapter); const minEdge = Math.min(...te);
  const det = {};
  for (const N of [200, 400, 1000]) { let hit = 0;
    for (let s = 0; s < SEEDS; s++) { const raw = await runExperiment(adapter, { ...cfg0, timeBudgetSec: 600 }, { games: N, seed: 31000 + s * 17 + N }); if (hasCycle(analyze(raw, cfg0))) hit++; }
    det[N] = hit / SEEDS; console.log(`noise ${noise} N=${N}: 검출 ${hit}/${SEEDS} (진짜 변 ${te.map((x) => x.toFixed(2)).join('/')})`); }
  rows.push({ noise, te, minEdge, det });
}
const lines = ['# AI Lab 검출력 실험', '', `설계한 순환(rush>boom>turtle>rush)의 진짜 변 강도는 같은 어댑터로 3,000판 직접 측정했다. lab 검출은 "세 변이 모두 0.5를 CI로 벗어난 순환(cycleList)에 포함"이며, 셀당 판수 N별로 서로 다른 시드 ${SEEDS}회 반복한 검출 비율이다.`, '',
  '| noise | 진짜 변 (rush>boom / boom>turtle / turtle>rush) | 가장 약한 변 | N=200 | N=400 | N=1000 |', '|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.noise} | ${r.te.map((x) => x.toFixed(2)).join(' / ')} | ${r.minEdge.toFixed(2)} | ${(r.det[200] * 100).toFixed(0)}% | ${(r.det[400] * 100).toFixed(0)}% | ${(r.det[1000] * 100).toFixed(0)}% |`), ''];
const text = lines.join('\n'); console.log('\n' + text);
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, text); }
