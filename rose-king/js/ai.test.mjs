// 장미전쟁 AI 검증: 합법 수만 내고, 무작위 상대를 확실히 이긴다.
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const dir = path.dirname(fileURLToPath(import.meta.url));
const E = require(path.join(dir, 'engine.js')); const A = require(path.join(dir, 'ai.js')); const AI = A.RoseAI || A;
let fail = 0; const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fail++; };
check(typeof AI.choose === 'function', 'RoseAI.choose 함수가 있다');
let illegal = 0, aiWins = 0, games = 200;
for (let s = 1; s <= games; s++) {
  const g = new E.RoseGame({ seed: s }); let k = 0; let r = s; const ai = s % 2;
  const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; };
  while (!g.isOver && k++ < 1000) {
    const legal = g.legalMoves(); let mv;
    if (g.current === ai) { mv = AI.choose(g, rnd); if (!mv || !legal.some((m) => m.type === mv.type && m.cardId === mv.cardId)) { illegal++; mv = legal[0]; } }
    else mv = legal[Math.floor(rnd() * legal.length)];
    g.play(mv);
  }
  if (g.winner === ai) aiWins++;
}
check(illegal === 0, `불법 수 0건 (실제 ${illegal})`);
check(aiWins / games >= 0.85, `무작위 상대 승률 85% 이상 (실제 ${(aiWins / games * 100).toFixed(1)}%)`);
const g = new E.RoseGame({ seed: 3 }); const b = JSON.stringify(g.board) + JSON.stringify(g.hands); AI.choose(g, Math.random);
check(b === JSON.stringify(g.board) + JSON.stringify(g.hands), 'choose는 게임 상태를 바꾸지 않는다');
console.log(fail ? `FAIL ${fail}` : 'ALL PASS'); process.exit(fail ? 1 : 0);
