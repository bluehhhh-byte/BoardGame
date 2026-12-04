// 선인장 선반 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/cactus-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { CactusGame, thorns, MAX_CARD, ROWS, ROW_MAX, HAND, ROUNDS, PLAYERS } = require('../cactus/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ r: g.rows, h: g.hands, d: g.deck, k: g.picks, p: g.piles, e: g.pearls, n: g.round, t: g.trick, f: g.phase, c: g.current, q: g.pending, x: g.isOver, w: g.winner, z: g._rngState });
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const sum = (a) => a.reduce((x, y) => x + y, 0);
/** 손패·선반을 정해 둔 판 (덱은 나머지) */
const setup = (hands, rows, seed = 1) => {
  const g = new CactusGame({ seed });
  g.hands = hands.map((h) => h.slice().sort((a, b) => a - b));
  g.rows = rows.map((r) => r.slice());
  const used = new Set([...hands.flat(), ...rows.flat()]);
  g.deck = Array.from({ length: 80 }, (_, i) => i + 1).filter((v) => !used.has(v));
  return g;
};
const pickAll = (g, cards) => { let ev = []; for (const c of cards) ev = ev.concat(g.play({ type: 'pick', card: c })); return ev; };
const H = (a, b, c, d) => [a, b, c, d];

// 1. 상수·가시
check('상수', MAX_CARD === 80 && ROWS === 3 && ROW_MAX === 4 && HAND === 10 && ROUNDS === 3 && PLAYERS === 4);
check('가시 1', thorns(1) === 1 && thorns(7) === 1 && thorns(79) === 1);
check('가시 2 (5의 배수)', thorns(5) === 2 && thorns(35) === 2 && thorns(75) === 2);
check('가시 3 (10의 배수)', thorns(10) === 3 && thorns(40) === 3 && thorns(80) === 3);
check('가시 5 (같은 숫자 둘)', [11, 22, 33, 44, 66, 77].every((v) => thorns(v) === 5));
check('가시 7 (55)', thorns(55) === 7);
check('가시 총합', sum(Array.from({ length: 80 }, (_, i) => thorns(i + 1))) === 58 * 1 + 7 * 2 + 8 * 3 + 6 * 5 + 7, String(sum(Array.from({ length: 80 }, (_, i) => thorns(i + 1)))));

// 2. 새 게임
{
  const g = new CactusGame({ seed: 5 });
  const all = [...g.hands.flat(), ...g.rows.flat(), ...g.deck];
  check('80장 보존', all.length === 80 && new Set(all).size === 80 && all.every((v) => v >= 1 && v <= 80));
  check('손패 10장 정렬', g.hands.every((h) => h.length === 10 && h.every((v, i) => i === 0 || h[i - 1] < v)));
  check('선반 3줄 1장씩', g.rows.length === 3 && g.rows.every((r) => r.length === 1) && g.deck.length === 37);
  check('시작 상태', g.round === 0 && g.trick === 0 && g.phase === 'pick' && g.current === 0 && g.pending === null && !g.isOver && g.winner === null);
  check('시작 벌점', g.piles.every((p) => p.length === 0) && g.pearls.join() === '0,0,0,0' && g.picks.every((x) => x === null));
  check('같은 시드 = 같은 판', snap(new CactusGame({ seed: 5 })) === snap(g));
  const ms = g.legalMoves();
  check('고르기 수 = 손패', ms.length === 10 && ms.every((m) => m.type === 'pick' && g.hands[0].includes(m.card)));
}

// 3. 고르기 흐름
{
  const g = setup([[30, 1, 2, 3, 4, 5, 6, 7, 8, 9], [31, 12, 13, 14, 15, 16, 17, 18, 19, 20], [32, 21, 23, 24, 25, 26, 27, 28, 29, 34], [36, 37, 38, 39, 41, 42, 43, 45, 46, 47]], [[10], [50], [60]]);
  const s0 = snap(g);
  check('손에 없는 카드 불법', throws(() => g.play({ type: 'pick', card: 50 })) && snap(g) === s0);
  check('row 단계 아닐 때 row 불법', throws(() => g.play({ type: 'row', row: 0 })) && snap(g) === s0);
  check('엉뚱한 수 불법', throws(() => g.play(null)) && throws(() => g.play({ type: 'x' })) && snap(g) === s0);
  const ev = g.play({ type: 'pick', card: 30 });
  check('고르기 이벤트(카드 숨김)', ev.length === 1 && ev[0].type === 'pick' && ev[0].player === 0 && ev[0].card === undefined);
  check('고른 뒤', g.picks[0] === 30 && !g.hands[0].includes(30) && g.current === 1);
  check('좌석 1 차례 수', g.legalMoves().every((m) => g.hands[1].includes(m.card)));
  g.play({ type: 'pick', card: 31 }); g.play({ type: 'pick', card: 32 });
  const ev2 = g.play({ type: 'pick', card: 36 });
  check('공개 이벤트', ev2[0].type === 'pick' && ev2[1].type === 'reveal' && ev2[1].picks.join() === '30,31,32,36');
  check('5번째 → 떠안음', g.piles[3].join() === '10,30,31,32' && g.rows[0].join() === '36', g.piles[3].join() + ' / ' + g.rows[0].join());
  check('꼬리 잇기 진주', g.pearls[1] === 1 && g.pearls[2] === 1 && g.pearls[0] === 0 && g.pearls[3] === 0);
  const tails = ev2.filter((e) => e.type === 'tail');
  check('tail 이벤트 2', tails.length === 2);
  const tk = ev2.find((e) => e.type === 'take');
  check('take 이벤트', tk && tk.player === 3 && tk.row === 0 && tk.cards.join() === '10,30,31,32' && tk.thorns === 3 + 3 + 1 + 1);
  const pl = ev2.filter((e) => e.type === 'place');
  check('place 이벤트 순서', pl.map((e) => e.card).join() === '30,31,32');
  check('트릭 끝', g.trick === 1 && g.phase === 'pick' && g.current === 0 && g.picks.every((x) => x === null));
  check('점수', g.score(3) === 8 && g.score(1) === -1 && g.scores().join() === '0,-1,-1,8');
}

// 4. 가장 가까운 줄
{
  const g = setup([[25, 1, 2, 3, 4, 5, 6, 7, 8, 9], [55, 12, 13, 14, 15, 16, 17, 18, 19, 22], [65, 21, 23, 24, 26, 27, 28, 29, 31, 32], [79, 33, 34, 35, 36, 37, 38, 39, 41, 42]], [[10], [20], [60]]);
  pickAll(g, [25, 55, 65, 79]);
  check('끝이 가장 가까운 줄', g.rows[1].join() === '20,25,55' && g.rows[2].join() === '60,65,79' && g.rows[0].join() === '10');
}

// 5. 너무 작은 카드 → 줄 고르기
{
  const g = setup([[3, 1, 2, 4, 5, 6, 7, 8, 9, 12], [40, 13, 14, 15, 16, 17, 18, 19, 21, 23], [41, 24, 25, 26, 27, 28, 29, 31, 32, 34], [70, 35, 36, 37, 38, 39, 42, 43, 45, 46]], [[10, 11], [20, 22], [50]]);
  const ev = pickAll(g, [3, 40, 41, 70]);
  check('needRow 이벤트', ev.some((e) => e.type === 'needRow' && e.player === 0 && e.card === 3));
  check('row 단계', g.phase === 'row' && g.current === 0 && g.pending === 3);
  const ms = g.legalMoves();
  check('row 수 3개', ms.length === 3 && ms.every((m, i) => m.type === 'row' && m.row === i));
  const s0 = snap(g);
  check('row 단계에서 pick 불법', throws(() => g.play({ type: 'pick', card: 1 })) && snap(g) === s0);
  check('줄 범위 밖 불법', throws(() => g.play({ type: 'row', row: 3 })) && snap(g) === s0);
  const ev2 = g.play({ type: 'row', row: 1 });
  check('고른 줄 떠안음', g.piles[0].join() === '20,22' && ev2[0].type === 'take' && ev2[0].thorns === 3 + 5);
  check('나머지 해결 계속', g.rows[1][0] === 3 && g.rows[2].join() === '50,70' && g.rows[0].join() === '10,11,40,41');
  check('해결 뒤 다음 트릭', g.phase === 'pick' && g.trick === 1 && g.current === 0);
  check('진주(41)', g.pearls[2] === 1);
}

// 6. 라운드·끝
{
  const g = new CactusGame({ seed: 9 });
  let rounds = 0;
  while (!g.isOver) {
    const ms = g.legalMoves();
    const ev = g.play(ms[0]);
    if (ev.some((e) => e.type === 'roundEnd')) {
      rounds++;
      if (!g.isOver) check(`라운드 ${rounds} 뒤 새로 나눔`, g.hands.every((h) => h.length === 10) && g.rows.every((r) => r.length === 1) && g.trick === 0 && g.round === rounds);
    }
  }
  check('3라운드', rounds === 3 && g.round === 3 && g.phase === 'over');
  const sc = g.scores();
  const best = Math.min(...sc);
  const cand = [0, 1, 2, 3].filter((p) => sc[p] === best);
  const minCards = Math.min(...cand.map((p) => g.piles[p].length));
  const c2 = cand.filter((p) => g.piles[p].length === minCards);
  check('승자 판정', g.winner === (c2.length === 1 ? c2[0] : null));
  check('끝난 뒤 수 없음', g.legalMoves().length === 0 && throws(() => g.play({ type: 'pick', card: 1 })));
}
{
  const g = setup([[3], [4], [5], [6]], [[1], [2], [80]]);
  g.round = 2; g.trick = 9; g.piles = [[11], [7, 9], [5], [5, 7]];
  const ev = pickAll(g, [3, 4, 5, 6]);
  const go = ev.find((e) => e.type === 'gameOver');
  check('gameOver 이벤트', go && g.isOver && go.scores.length === 4);
  check('동점 → 카드 수 적은 쪽', g.winner === 2, `scores=${g.scores()} winner=${g.winner}`);
}

// 7. clone
{
  const g = new CactusGame({ seed: 3 });
  const c = g.clone();
  check('clone 같음', snap(c) === snap(g));
  c.play(c.legalMoves()[0]);
  check('clone 독립', snap(c) !== snap(g) && g.picks[0] === null);
}

// 8. 무작위 대국 불변식
let inv = 0, games = 0;
const wins = [0, 0, 0, 0, 0];
const rng = (() => { let s = 4242; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
const bad = (msg) => { inv++; if (inv <= 8) console.log('  ✗ 불변식: ' + msg); };
for (let n = 0; n < 400; n++) {
  const g = new CactusGame({ seed: 300 + n });
  const log = [];
  let steps = 0;
  while (!g.isOver && steps < 1000) {
    const ms = g.legalMoves();
    if (!ms.length) { bad('수 없음'); break; }
    const m = ms[Math.floor(rng() * ms.length)];
    if (n % 40 === 0) { const s = snap(g); if (!throws(() => g.play({ type: 'pick', card: 999 })) || s !== snap(g)) bad('불법 수가 상태를 바꿈'); }
    g.play(m); log.push(m); steps++;
    const cards = [...g.hands.flat(), ...g.rows.flat(), ...g.deck, ...g.picks.filter((x) => x !== null), ...(g.phase === 'row' ? [] : [])];
    const inPlay = new Set(cards);
    if (inPlay.size !== cards.length) bad('카드 중복');
    if (g.rows.some((r) => r.length < 1 || r.length > ROW_MAX)) bad('줄 길이');
    if (g.rows.some((r) => r.some((v, i) => i > 0 && r[i - 1] >= v))) bad('줄 오름차순');
    if (g.phase === 'pick' && g.picks[g.current] !== null) bad('이미 고른 사람 차례');
  }
  games++;
  if (!g.isOver) { bad('끝나지 않음'); continue; }
  if (steps < 120) bad('행동 수가 너무 적음 ' + steps);
  wins[g.winner === null ? 4 : g.winner]++;
  const totalPile = sum(g.piles.map((p) => p.length));
  if (g.scores().some((s, p) => s !== sum(g.piles[p].map(thorns)) - g.pearls[p])) bad('점수 계산');
  void totalPile;
  const r = new CactusGame({ seed: 300 + n });
  for (const m of log) r.play(m);
  if (snap(r) !== snap(g)) bad('재현 불일치');
}

console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 좌석별 승 ${wins.slice(0, 4).join('/')}, 무승부 ${wins[4]}`);
console.log(`• 불변식 실패 건수: ${inv}건 → ${inv ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !inv;
console.log(`CACTUS EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${inv} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
