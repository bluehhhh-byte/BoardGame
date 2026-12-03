// 등롱 잇기 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/lantern-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../lantern/js/engine.js');
const { LanternGame, CELLS, cellIndex, neighbors, DIRS } = E;

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ b: g.board, h: g.hands, d: g.decks, p: g.played, c: g.current, t: g.turn, o: g.isOver, s: g._rngState });
const C = (q, r) => cellIndex(q, r);

// 1. 판 구조
check('칸 37개', CELLS.length === 37);
check('가운데 칸 존재', C(0, 0) >= 0);
check('판 밖은 -1', C(4, 0) === -1 && C(2, 2) === -1);
check('가운데 이웃 6칸', neighbors(C(0, 0)).length === 6);
check('모서리 이웃 3칸', neighbors(C(3, 0)).length === 3);
check('DIRS 6방향', Array.isArray(DIRS) && DIRS.length === 6);

// 2. 새 게임
{
  const g = new LanternGame({ seed: 1 });
  check('손패 2장씩', g.hands[0].length === 2 && g.hands[1].length === 2);
  check('덱 16장씩', g.decks[0].length === 16 && g.decks[1].length === 16);
  const all0 = [...g.hands[0], ...g.decks[0]].sort((a, b) => a - b).join();
  check('카드 구성 1~9 각 2장', all0 === '1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9');
  check('선은 좌석 0', g.current === 0 && !g.isOver);
  const ms = g.legalMoves();
  check('첫 수는 가운데만', ms.length > 0 && ms.every((m) => m.cell === C(0, 0)));
  check('같은 밝기 중복 없음', new Set(ms.map((m) => m.v)).size === ms.length);
  const ev = g.play(ms[0]);
  check('place 이벤트', ev.some((e) => e.type === 'place' && e.cell === C(0, 0) && e.player === 0));
  check('보충 후 손패 2장', g.hands[0].length === 2 && g.decks[0].length === 15);
  check('차례 넘어감', g.current === 1);
  const m2 = g.legalMoves();
  const nb = new Set(neighbors(C(0, 0)));
  check('둘째 수는 이웃 빈칸 또는 덮기', m2.every((m) => nb.has(m.cell) || (m.cell === C(0, 0) && m.v > g.board[C(0, 0)].v)));
  check('이웃 6칸 모두 후보', [...nb].every((c) => m2.some((m) => m.cell === c)));
}

// 3. 덮기 규칙: 같은 밝기 불가, 큰 밝기만
{
  const g = new LanternGame({ seed: 2 });
  g.board[C(0, 0)] = { p: 0, v: 5 }; g.turn = 1; g.current = 1; g.hands[1] = [5, 6];
  const cov = g.legalMoves().filter((m) => m.cell === C(0, 0));
  check('5는 5를 못 덮음, 6은 덮음', cov.length === 1 && cov[0].v === 6);
  const before = snap(g);
  let threw = false;
  try { g.play({ cell: C(0, 0), v: 5 }); } catch (e) { threw = true; }
  check('불법 수는 throw', threw);
  check('불법 수 뒤 상태 그대로', snap(g) === before);
  const ev = g.play({ cell: C(0, 0), v: 6 });
  const pl = ev.find((e) => e.type === 'place');
  check('덮은 카드 기록', pl && pl.covered && pl.covered.p === 0 && pl.covered.v === 5);
  check('맨 위가 바뀜', g.board[C(0, 0)].p === 1 && g.board[C(0, 0)].v === 6);
  check('낸 카드 공개 기록', g.played[1].includes(6));
}

// 4. 4줄 승리 (q축 방향 직선)
{
  const g = new LanternGame({ seed: 3 });
  g.board[C(-1, 0)] = { p: 0, v: 2 }; g.board[C(0, 0)] = { p: 0, v: 3 }; g.board[C(1, 0)] = { p: 0, v: 4 };
  g.board[C(0, 1)] = { p: 1, v: 2 }; g.board[C(0, -1)] = { p: 1, v: 2 };
  g.turn = 5; g.current = 0; g.hands[0] = [7, 1];
  check('3줄은 아직 승리 아님', !g.isOver && g.longestLine(0) === 3);
  const ev = g.play({ cell: C(2, 0), v: 7 });
  check('4개 이으면 즉시 승리', g.isOver && g.winner === 0 && g.endReason === 'line');
  check('winLine 4칸', Array.isArray(g.winLine) && g.winLine.length === 4 && g.winLine.includes(C(2, 0)) && g.winLine.includes(C(-1, 0)));
  check('gameOver 이벤트', ev.some((e) => e.type === 'gameOver' && e.winner === 0));
  check('끝난 뒤 legalMoves 비어 있음', g.legalMoves().length === 0);
}

// 5. 대각 축(r축)과 덮어서 끊기
{
  const g = new LanternGame({ seed: 4 });
  g.board[C(0, -1)] = { p: 1, v: 2 }; g.board[C(0, 0)] = { p: 1, v: 3 }; g.board[C(0, 1)] = { p: 1, v: 4 };
  check('r축 3줄 인식', g.longestLine(1) === 3);
  g.turn = 3; g.current = 0; g.hands[0] = [4, 8];
  g.play({ cell: C(0, 0), v: 8 });
  check('가운데를 덮으면 줄이 끊김', g.longestLine(1) === 1 && !g.isOver);
  const sc = g.scores();
  check('scores 형식', sc.length === 2 && sc[0].cells === 1 && sc[1].cells === 2 && sc[0].sum === 8 && sc[1].sum === 6);
}

// 6. clone 결정성
{
  const g = new LanternGame({ seed: 5 });
  for (let k = 0; k < 6; k++) g.play(g.legalMoves()[k % g.legalMoves().length]);
  const c = g.clone();
  check('clone 같은 상태', snap(c) === snap(g));
  const m = g.legalMoves()[0];
  g.play(m); c.play(m);
  check('clone 뒤 같은 수 → 같은 결과(보충 카드 포함)', snap(c) === snap(g));
}

// 7. 무작위 대국 불변식
let bad = 0, games = 0, lineWins = 0, exhausted = 0, draws = 0, firstWins = 0;
for (let s = 0; s < 1500; s++) {
  const g = new LanternGame({ seed: s * 7 + 1 });
  let r = s + 11; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647);
  let guard = 0, places = [0, 0];
  while (!g.isOver && guard++ < 200) {
    const ms = g.legalMoves();
    if (!ms.length) { bad++; console.log('  ✗ 끝나지 않았는데 둘 수가 없음', s); break; }
    const m = ms[Math.floor(rnd() * ms.length)];
    const ev = g.play(m);
    for (const e of ev) if (e.type === 'place') places[e.player]++;
    for (const p of [0, 1]) {
      const n = g.hands[p].length + g.decks[p].length + g.played[p].length;
      if (n !== 18) { bad++; console.log('  ✗ 카드 수', s, p, n); break; }
      if (g.played[p].length !== places[p]) { bad++; console.log('  ✗ played 기록', s); break; }
    }
    if (g.hands[0].length > 2 || g.hands[1].length > 2) { bad++; break; }
  }
  if (!g.isOver) { bad++; console.log('  ✗ 안 끝남', s); continue; }
  games++;
  if (g.endReason === 'line') { lineWins++; if (g.longestLine(g.winner) < 4) { bad++; console.log('  ✗ 승리 줄 없음', s); } if (g.winner === 0) firstWins++; }
  else if (g.endReason === 'exhausted') { exhausted++; if (g.winner === null) draws++; if (g.longestLine(0) >= 4 || g.longestLine(1) >= 4) { bad++; console.log('  ✗ 4줄 있는데 소진 판정', s); } }
  else { bad++; console.log('  ✗ endReason', g.endReason); }
}

console.log('\n=== 등롱 잇기 엔진 검증 ===');
console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 4줄 승리 ${lineWins}, 소진 판정 ${exhausted}(무승부 ${draws}), 선 승리 ${firstWins}`);
console.log(`• 불변식 실패 건수: ${bad}건 → ${bad ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !bad;
console.log(`LANTERN EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${bad} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
