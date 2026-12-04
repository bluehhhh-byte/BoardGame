// #24 쇼군 AI 성향 벤치마크(shogun/js/bench.js) 검증: 끝까지 돌고, 결과 합이 맞고, 같은 설정이면 같은 결과. 사용: node tests/shogun-bench-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.self = globalThis;
globalThis.DaimyoMap = require('../shogun/js/map-data.js');
globalThis.DaimyoEngine = require('../shogun/js/engine.js');
globalThis.DaimyoAI = require('../shogun/js/ai.js');
require('../shogun/js/bench.js');
const B = globalThis.ShogunBench;
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + n + (x ? ' — ' + x : '')); } };
const sum = (r) => r.personas.reduce((a, p) => a + p.win, 0);
for (const opts of [{ players: 4 }, { players: 3 }, { players: 5, draft: true }]) {
  const N = 20, r = await B.run({ games: N, ...opts });
  const tag = `${opts.players}인${opts.draft ? ' 거점' : ''}`;
  check(`${tag}: ${N}판 완주`, r && r.games === N);
  check(`${tag}: 승리 몫 합 = 판 수`, Math.abs(sum(r) - N) < 1e-9, String(sum(r)));
  check(`${tag}: 좌석 수 = 판 × 인원`, r.personas.reduce((a, p) => a + p.seats, 0) === N * opts.players);
  const r2 = await B.run({ games: N, ...opts });
  check(`${tag}: 같은 설정이면 같은 결과`, JSON.stringify(r.personas) === JSON.stringify(r2.personas));
  console.log(`• ${tag} ${N}판: ` + r.personas.map((p) => `${p.name} ${(100 * p.win / Math.max(1, p.seats)).toFixed(0)}%`).join(' / '));
}
const ok = !fail;
console.log(`SHOGUN BENCH EVAL: ${ok ? 'PASS' : 'FAIL'} (${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
