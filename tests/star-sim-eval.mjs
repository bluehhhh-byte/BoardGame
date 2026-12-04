// 별빛 공방 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/star-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { StarGame, CARDS, COLORS, DUST, SIZE, MAX_HOLD } = require('../star/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ g: g.grid, b: g.bag, m: g.market, d: g.decks, c: g.crystals, o: g.bonus, s: g.stars, w: g.crowns, r: g.reserved, u: g.built, p: g.current, t: g.turn, x: g.isOver, y: g.winner, z: g._rngState });
const sum = (a) => a.reduce((x, y) => x + y, 0);
const totals = (g) => {
  const t = [0, 0, 0, 0, 0, 0];
  for (const v of g.grid) if (v !== null) t[v]++;
  for (const v of g.bag) t[v]++;
  for (const p of [0, 1]) for (let k = 0; k < 6; k++) t[k] += g.crystals[p][k];
  return t.join();
};
/** 시장 첫 칸에 원하는 카드를 놓는다 */
const putMarket = (g, id) => { const t = CARDS[id].tier; for (const row of g.market) { const k = row.indexOf(id); if (k >= 0) row[k] = null; } g.decks[t] = g.decks[t].filter((x) => x !== id); g.market[t][0] = id; };

// 1. 카드·상수
check('상수', COLORS === 5 && DUST === 5 && SIZE === 4 && MAX_HOLD === 10);
check('카드 55장(25/20/10)', CARDS.length === 55 && CARDS.filter((c) => c.tier === 0).length === 25 && CARDS.filter((c) => c.tier === 1).length === 20 && CARDS.filter((c) => c.tier === 2).length === 10);
check('id 순서', CARDS.every((c, i) => c.id === i));
check('카드 15 = Ⅰ-D 홍옥: 청옥 3, 별 1', CARDS[15].color === 0 && CARDS[15].cost.join() === '0,3,0,0,0' && CARDS[15].stars === 1 && CARDS[15].tier === 0);
check('카드 10 = Ⅰ-C: 한 번 더', CARDS[10].ability === 'again' && CARDS[10].cost.join() === '0,0,2,1,0');
check('카드 5 = Ⅰ-B: 왕관 1', CARDS[5].crowns === 1 && CARDS[5].cost.join() === '0,2,1,0,0');
check('카드 35 = Ⅱ-H: 훔치기', CARDS[35].ability === 'steal' && CARDS[35].cost.join() === '3,3,0,0,0' && CARDS[35].stars === 2);
check('카드 50 = Ⅲ-K 별 5', CARDS[50].stars === 5 && CARDS[50].cost.join() === '2,0,0,0,6');
check('카드 49 = Ⅲ-J 자수정', CARDS[49].color === 4 && CARDS[49].crowns === 1 && CARDS[49].stars === 4);

// 2. 새 게임
{
  const g = new StarGame({ seed: 1 });
  check('광맥 16칸 가득', g.grid.length === 16 && g.grid.every((v) => v !== null));
  check('결정 보존 4×5 + 별가루 3', totals(g) === '4,4,4,4,4,3');
  check('후공 별가루 1', g.crystals[1][5] === 1 && sum(g.crystals[0]) === 0 && sum(g.crystals[1]) === 1);
  check('주머니 6', g.bag.length === 6);
  check('시장 4/3/2', g.market[0].length === 4 && g.market[1].length === 3 && g.market[2].length === 2 && g.market.flat().every((x) => x !== null));
  check('덱 21/17/8', g.decks[0].length === 21 && g.decks[1].length === 17 && g.decks[2].length === 8);
  check('선은 좌석 0', g.current === 0 && !g.isOver && g.turn === 0);
  check('같은 시드 같은 판', snap(new StarGame({ seed: 1 })) === snap(g));
}

// 3. 채굴 규칙과 중력
{
  const g = new StarGame({ seed: 2 });
  g.grid = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 5]; // 칸 15 = 별가루
  g.bag = [1, 1, 4];
  const takes = g.legalMoves().filter((m) => m.type === 'take').map((m) => m.cells.join());
  check('한 칸 채굴', takes.includes('0') && takes.includes('14'));
  check('가로 3칸', takes.includes('0,1,2') && takes.includes('1,2,3'));
  check('세로 3칸', takes.includes('0,4,8') && takes.includes('4,8,12'));
  check('4칸·대각·떨어진 칸 불가', !takes.includes('0,1,2,3') && !takes.includes('0,5') && !takes.includes('0,2'));
  check('별가루 칸 채굴 불가', !takes.some((t) => t.split(',').includes('15')));
  const before = totals(g);
  const ev = g.play({ type: 'take', cells: [4] });
  check('take 이벤트', ev.some((e) => e.type === 'take' && e.player === 0));
  check('가져온 결정', g.crystals[0][4] === 1);
  check('중력: 위 결정이 내려옴', g.grid[4] === 0 && g.grid[8] === 3 && g.grid[12] === 2);
  check('보충: 맨 위는 주머니에서', g.grid[0] === 4 && g.bag.length === 2);
  check('채굴 후에도 결정 보존', totals(g) === before);
  check('차례 넘어감', g.current === 1 && g.turn === 1);
}
// 손 10개 한도
{
  const g = new StarGame({ seed: 3 });
  g.crystals[0] = [2, 2, 2, 2, 1, 0];
  const takes = g.legalMoves().filter((m) => m.type === 'take');
  check('9개면 1칸만', takes.length > 0 && takes.every((m) => m.cells.length === 1));
  g.crystals[0] = [2, 2, 2, 2, 2, 0];
  check('10개면 채굴 불가', !g.legalMoves().some((m) => m.type === 'take'));
}

// 4. 건설
{
  const g = new StarGame({ seed: 4 });
  putMarket(g, 15);
  g.crystals[0] = [0, 3, 0, 0, 0, 0];
  const bag0 = g.bag.length, deck0 = g.decks[0].length;
  check('살 수 있음', g.canAfford(0, 15) && g.legalMoves().some((m) => m.type === 'build' && m.card === 15));
  const ev = g.play({ type: 'build', card: 15, steal: null });
  const b = ev.find((e) => e.type === 'build');
  check('build 이벤트·지불', b && b.card === 15 && b.paid.join() === '0,3,0,0,0,0');
  check('할인·별·목록', g.bonus[0][0] === 1 && g.stars[0] === 1 && g.built[0].includes(15) && g.crystals[0][1] === 0);
  check('낸 결정은 주머니로', g.bag.length === bag0 + 3);
  check('시장 보충', g.market[0][0] !== null && g.market[0][0] !== 15 && g.decks[0].length === deck0 - 1);
}
{
  const g = new StarGame({ seed: 5 });
  putMarket(g, 15);
  g.bonus[0][1] = 2; g.crystals[0] = [0, 0, 0, 0, 0, 1];
  check('할인 + 별가루로 지불 가능', g.canAfford(0, 15));
  g.play({ type: 'build', card: 15, steal: null });
  check('별가루 소모', g.crystals[0][5] === 0 && g.stars[0] === 1);
}
{
  const g = new StarGame({ seed: 6 });
  putMarket(g, 15);
  g.crystals[0] = [0, 2, 0, 0, 0, 0];
  const before = snap(g);
  let threw = false;
  try { g.play({ type: 'build', card: 15, steal: null }); } catch (e) { threw = true; }
  check('못 사는 건설은 throw, 상태 그대로', threw && snap(g) === before);
}

// 5. 예약 + 별가루
{
  const g = new StarGame({ seed: 7 });
  g.grid = [0, 1, 2, 3, 4, 5, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0];
  const id = g.market[1][1];
  const rs = g.legalMoves().filter((m) => m.type === 'reserve' && m.card === id);
  check('예약은 별가루 칸과 함께', rs.length === 1 && rs[0].dust === 5);
  g.play(rs[0]);
  check('예약칸·별가루', g.reserved[0].includes(id) && g.crystals[0][5] === 1 && g.market[1][1] !== id);
  g.current = 0; g.reserved[0] = [1, 2, 3];
  check('예약 3장이면 더 예약 못 함', !g.legalMoves().some((m) => m.type === 'reserve'));
  g.crystals[0] = [1, 1, 1, 0, 1, 0]; // 카드 3(Ⅰ-A 황옥) = 자수정·홍옥·청옥·녹옥 1씩
  const rb = g.legalMoves().find((m) => m.type === 'build' && m.card === 3);
  check('예약한 카드도 건설', !!rb && g.canAfford(0, 3));
  g.play(rb);
  check('예약칸에서 빠짐', !g.reserved[0].includes(3) && g.built[0].includes(3));
}

// 6. 능력
{
  const g = new StarGame({ seed: 8 });
  putMarket(g, 10);
  g.crystals[0] = [0, 0, 2, 1, 0, 0];
  const ev = g.play({ type: 'build', card: 10, steal: null });
  check('한 번 더', g.current === 0 && ev.some((e) => e.type === 'again'));
}
{
  const g = new StarGame({ seed: 9 });
  putMarket(g, 35);
  g.crystals[0] = [3, 3, 0, 0, 0, 0];
  g.crystals[1] = [0, 0, 2, 0, 1, 1];
  const st = g.legalMoves().filter((m) => m.type === 'build' && m.card === 35).map((m) => m.steal).sort().join();
  check('훔칠 색 = 상대가 가진 색(별가루 제외)', st === '2,4');
  g.play({ type: 'build', card: 35, steal: 4 });
  check('훔치기', g.crystals[1][4] === 0 && g.crystals[0][4] === 1 && g.crystals[1][2] === 2);
}

// 7. 승리
{
  const g = new StarGame({ seed: 10 });
  putMarket(g, 15);
  g.crystals[0] = [0, 3, 0, 0, 0, 0]; g.stars[0] = 14;
  const ev = g.play({ type: 'build', card: 15, steal: null });
  check('별 15 승리', g.isOver && g.winner === 0 && g.endReason === 'stars' && ev.some((e) => e.type === 'gameOver'));
  check('끝나면 수 없음', g.legalMoves().length === 0);
}
{
  const g = new StarGame({ seed: 11 });
  putMarket(g, 5);
  g.crystals[0] = [0, 2, 1, 0, 0, 0]; g.crowns[0] = 4;
  g.play({ type: 'build', card: 5, steal: null });
  check('왕관 5 승리', g.isOver && g.winner === 0 && g.endReason === 'crowns');
}

// 8. clone
{
  const g = new StarGame({ seed: 12 });
  for (let k = 0; k < 9 && !g.isOver; k++) { const ms = g.legalMoves(); g.play(ms[(k * 7) % ms.length]); }
  const c = g.clone();
  check('clone 같은 상태', snap(c) === snap(g));
  if (!g.isOver) { const m = g.legalMoves()[0]; g.play(m); c.play(m); check('clone 뒤 같은 결과', snap(c) === snap(g)); }
}

// 9. 무작위 대국 불변식 (건설을 우선하는 무작위 정책 — 순수 무작위는 거의 안 짓기 때문)
let bad = 0, games = 0, firstWins = 0, draws = 0;
const reasons = { stars: 0, crowns: 0, limit: 0 };
for (let s = 0; s < 800; s++) {
  const g = new StarGame({ seed: s * 17 + 2 });
  let r = s + 3; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647);
  let guard = 0;
  while (!g.isOver && guard++ < 400) {
    const ms = g.legalMoves();
    if (!ms.length) { bad++; console.log('  ✗ 수가 없음', s); break; }
    const builds = ms.filter((m) => m.type === 'build');
    const pool = builds.length && rnd() < 0.8 ? builds : ms;
    g.play(pool[Math.floor(rnd() * pool.length)]);
    if (totals(g) !== '4,4,4,4,4,3') { bad++; console.log('  ✗ 결정 보존', s, totals(g)); break; }
    if (g.held(0) > 10 || g.held(1) > 10) { bad++; console.log('  ✗ 10개 초과', s); break; }
    if (g.reserved.some((x) => x.length > 3)) { bad++; break; }
    if (g.crystals.some((c) => c.some((x) => x < 0))) { bad++; console.log('  ✗ 음수', s); break; }
  }
  if (!g.isOver) { bad++; console.log('  ✗ 안 끝남', s); continue; }
  games++;
  reasons[g.endReason] = (reasons[g.endReason] || 0) + 1;
  if (g.endReason === 'stars' && g.stars[g.winner] < 15) { bad++; console.log('  ✗ 별 부족', s); }
  if (g.endReason === 'crowns' && g.crowns[g.winner] < 5) { bad++; console.log('  ✗ 왕관 부족', s); }
  if (g.winner === 0) firstWins++; if (g.winner === null) draws++;
}

console.log('\n=== 별빛 공방 엔진 검증 ===');
console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 별 ${reasons.stars}, 왕관 ${reasons.crowns}, 한도 ${reasons.limit}, 선 승리 ${firstWins}, 무승부 ${draws}`);
console.log(`• 불변식 실패 건수: ${bad}건 → ${bad ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !bad;
console.log(`STAR EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${bad} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
