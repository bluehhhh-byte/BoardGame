// 아줄 AI 검증: 합법 수만 내고, 무작위 상대를 확실히 이긴다.
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const dir = path.dirname(fileURLToPath(import.meta.url));
const E = require(path.join(dir, 'engine.js')); const A = require(path.join(dir, 'ai.js')); const AI = A.AzulAI || A;
let fail = 0; const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fail++; };
check(typeof AI.choose === 'function', 'AzulAI.choose 함수가 있다');
let illegal = 0, aiWins = 0, games = 200;
const same = (a, b) => a.source === b.source && a.color === b.color && a.line === b.line;
for (let s = 1; s <= games; s++) {
  const g = new E.AzulGame({ players: 2, seed: s }); let k = 0; let r = s;
  const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; };
  while (!g.isOver && k++ < 500) {
    const legal = g.legalMoves();
    let mv;
    if (g.current === 0) { mv = AI.choose(g, rnd); if (!mv || !legal.some((m) => same(m, mv))) { illegal++; mv = legal[0]; } }
    else mv = legal[Math.floor(rnd() * legal.length)];
    g.play(mv);
  }
  if (g.winners.includes(0) && g.winners.length === 1) aiWins++;
}
check(illegal === 0, `불법 수 0건 (실제 ${illegal})`);
check(aiWins / games >= 0.85, `무작위 상대 승률 85% 이상 (실제 ${(aiWins / games * 100).toFixed(1)}%)`);
const g = new E.AzulGame({ players: 3, seed: 9 }); const c = g.clone(); AI.choose(g, Math.random);
check(JSON.stringify(g.factories) === JSON.stringify(c.factories), 'choose는 게임 상태를 바꾸지 않는다');
console.log(fail ? `FAIL ${fail}` : 'ALL PASS'); process.exit(fail ? 1 : 0);
