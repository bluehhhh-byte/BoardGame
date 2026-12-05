// 상대 고수 3인 서로 대국: node research/rose-sequel/persona-bench.mjs <A> <B> <games> <seedBase>
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const E = require('../../beonjim/js/engine.js'); const AI = require('../../beonjim/js/ai.js');
const [A, B, N = '200', base = '40000'] = process.argv.slice(2);
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const wilson = (k, n) => { const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - m) / d, (c + m) / d]; };
let aw = 0, dec = 0, bleed = [0, 0], heroUse = [0, 0];
for (let i = 0; i < +N; i++) {
  const g = new E.BeonjimGame({ seed: +base + i }); const rng = mulberry(i * 31 + 7); const aSeat = i % 2;
  while (!g.isOver) {
    const who = g.current === aSeat ? A : B; const p = g.current;
    const ev = g.play(AI.choose(g, { persona: who, rng }));
    const k = who === A ? 0 : 1;
    for (const e of ev) { if (e.type === 'bleed' && e.player === p) bleed[k] += e.cells.length; if (e.type === 'hero') heroUse[k]++; }
  }
  if (g.winner == null) continue; dec++; if (g.winner === aSeat) aw++;
}
const [lo, hi] = wilson(aw, dec);
console.log(`${A} vs ${B}: ${A} 승률 ${(100 * aw / dec).toFixed(1)}% (95% CI ${(100 * lo).toFixed(1)}–${(100 * hi).toFixed(1)}%, ${dec}판) | 판당 번짐 ${A} ${(bleed[0] / N).toFixed(1)} / ${B} ${(bleed[1] / N).toFixed(1)} | 덧칠 ${A} ${(heroUse[0] / N).toFixed(1)} / ${B} ${(heroUse[1] / N).toFixed(1)}`);
