// 밀물 썰물 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/tide-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { TideGame, LOW, HIGH, HAND, PILES } = require('../tide/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ p: g.piles, h: g.hist, d: g.deck, k: g.hands, c: g.current, n: g.played, m: g.marks, t: g.turn, x: g.isOver, w: g.won, l: g.left, z: g._rngState });
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
/** 손패·덱을 정해 둔 판. deck은 pop 순서의 반대(마지막이 먼저 나옴) */
const setup = (h0, h1, deck) => {
  const g = new TideGame({ seed: 1 });
  g.hands = [h0.slice().sort((a, b) => a - b), h1.slice().sort((a, b) => a - b)];
  g.deck = deck.slice();
  g.left = g.hands[0].length + g.hands[1].length + g.deck.length;
  g.isOver = false; g.won = false;
  return g;
};
const P = (card, pile) => ({ type: 'play', card, pile });
const END = (mark = null) => ({ type: 'end', mark });

// 1. 상수·새 게임
check('상수', LOW === 2 && HIGH === 79 && HAND === 6 && PILES === 4);
{
  const g = new TideGame({ seed: 4 });
  const all = [...g.hands.flat(), ...g.deck];
  check('78장 보존', all.length === 78 && new Set(all).size === 78 && all.every((v) => v >= 2 && v <= 79));
  check('손패 6장 정렬', g.hands.every((h) => h.length === 6 && h.every((v, i) => i === 0 || h[i - 1] < v)) && g.deck.length === 66);
  check('시작 상태', g.piles.join() === '1,1,80,80' && g.hist.every((h) => h.length === 0) && g.marks.join() === ',' && g.current === 0 && g.played === 0 && g.turn === 0 && g.left === 78);
  check('시작은 안 끝남', !g.isOver && !g.won);
  check('need 2', g.need() === 2);
  check('같은 시드 = 같은 판', snap(new TideGame({ seed: 4 })) === snap(g));
  const ms = g.legalMoves();
  check('처음엔 모든 카드 4줄 가능', ms.length === 24 && ms.every((m) => m.type === 'play'));
  check('처음엔 end 없음', !ms.some((m) => m.type === 'end'));
  check('손 카드 정렬 유지·덱 pop', g.hands[0].length === 6);
}

// 2. canPlay
{
  const g = setup([5, 15, 30, 70, 75, 79], [3, 4, 6, 7, 8, 9], [40, 41, 42]);
  g.piles = [20, 50, 60, 25];
  check('밀물 큰 수', g.canPlay(30, 0) && !g.canPlay(15, 0) && !g.canPlay(20, 0));
  check('밀물 딱 −10 되감기', g.canPlay(10, 0) && !g.canPlay(11, 0) && g.canPlay(40, 1));
  check('썰물 작은 수', g.canPlay(30, 2) && !g.canPlay(65, 2) && !g.canPlay(60, 2));
  check('썰물 딱 +10 되감기', g.canPlay(70, 2) === true ? true : g.canPlay(70, 2), 'canPlay(70,2)');
  check('썰물 +10', g.canPlay(35, 3) && !g.canPlay(36, 3));
}

// 3. 내기·끝내기
{
  const g = setup([5, 15, 30, 70, 75, 79], [3, 4, 6, 7, 8, 9], [40, 41, 42, 43, 44]);
  const s0 = snap(g);
  check('손에 없는 카드 불법', throws(() => g.play(P(40, 0))) && snap(g) === s0);
  check('최소 전 end 불법', throws(() => g.play(END())) && snap(g) === s0);
  check('엉뚱한 수 불법', throws(() => g.play(null)) && throws(() => g.play({ type: 'x' })) && snap(g) === s0);
  const ev = g.play(P(15, 0));
  check('play 이벤트', ev[0].type === 'play' && ev[0].player === 0 && ev[0].card === 15 && ev[0].pile === 0 && ev[0].back === false);
  check('play 결과', g.piles[0] === 15 && g.hist[0].join() === '15' && !g.hands[0].includes(15) && g.played === 1 && g.left === 16);
  check('1장 뒤 end 아직 불가', !g.legalMoves().some((m) => m.type === 'end'));
  g.play(P(5, 0 + 2)); // 썰물 80 → 5
  check('2장 뒤 end 가능(6가지)', g.legalMoves().filter((m) => m.type === 'end').length === 6);
  g.play(P(75, 3));
  check('더 내도 됨', g.played === 3);
  const ev2 = g.play(END(1));
  check('end 이벤트·표시', ev2[0].type === 'end' && ev2[0].player === 0 && ev2[0].mark === 1 && g.marks[0] === 1);
  check('손 채우기', g.hands[0].length === 6 && g.hands[0].includes(44) && g.hands[0].includes(43) && g.hands[0].includes(42) && g.deck.join() === '40,41');
  check('draw 이벤트', ev2.some((e) => e.type === 'draw' && e.player === 0 && e.n === 3));
  check('동료 차례', g.current === 1 && g.played === 0 && g.turn === 1);
  g.play(P(3, 1)); g.play(P(4, 1));
  g.play(END('clear'));
  check('표시 치우기 (내 것만)', g.marks[1] === null && g.marks[0] === 1);
  g.play(P(70, 2 + 1 - 1 + 1)); // 줄 3 (75) → 70
  g.play(P(79, 1)); // 밀물 4 → 79
  g.play(END(null));
  check('표시 그대로', g.marks[0] === 1);
}

// 4. 되감기 이벤트
{
  const g = setup([12, 22, 30, 40, 50, 60], [3, 4, 5, 6, 7, 8], [70, 71]);
  g.piles = [22 + 10, 1, 80, 50];
  const ev = g.play(P(22, 0));
  check('밀물 되감기 back', ev[0].back === true && g.piles[0] === 22);
  const ev2 = g.play(P(60, 3));
  check('썰물 되감기 back', ev2[0].back === true && g.piles[3] === 60);
}

// 5. 덱이 비면 need 1, 손 빈 사람 건너뜀
{
  const g = setup([10, 20, 30], [40], []);
  check('덱 없으면 need 1', g.need() === 1);
  g.play(P(10, 0));
  check('1장으로 end 가능', g.legalMoves().some((m) => m.type === 'end'));
  g.play(END());
  check('덱 비어 손 안 채움', g.hands[0].length === 2 && g.current === 1);
  g.play(P(40, 2));
  g.play(END());
  check('손 빈 사람 건너뜀(동료 빔 → 나)', g.current === 0 && g.hands[1].length === 0);
  g.play(P(20, 0));
  g.play(END());
  check('동료 손 비면 계속 나', g.current === 0);
  const ev = g.play(P(30, 0));
  check('모두 내면 승리', g.isOver && g.won && g.left === 0 && ev.some((e) => e.type === 'gameOver' && e.won === true));
  check('승리 별 5', g.stars() === 5);
  check('끝난 뒤 수 없음', g.legalMoves().length === 0 && throws(() => g.play(END())));
}

// 6. 막힘 → 패배
{
  const g = setup([50, 51, 52, 53, 54, 55], [3, 4, 5, 6, 7, 8], [9, 10, 11]);
  g.piles = [72, 72, 38, 38];
  g._checkStuck();
  check('낼 카드 없으면 패배', g.isOver && !g.won);
  check('패배 남은 수', g.left === 15 && g.stars() === 2);
}
{
  const g = setup([65, 30, 31, 32, 33, 34], [3, 4, 5, 6, 7, 8], [9, 10, 11]);
  g.piles = [60, 60, 25, 25];
  const ev = g.play(P(65, 0));
  check('1장 내고 막히면 패배', g.isOver && !g.won && ev.some((e) => e.type === 'gameOver' && e.won === false));
}
{
  const g = setup([65, 66, 30, 31, 32, 33], [3, 4, 5, 6, 7, 8], [9, 10, 11, 12, 13, 14]);
  g.piles = [60, 60, 25, 25];
  g.play(P(65, 0)); g.play(P(66, 1));
  check('최소 채웠으면 막혀도 아직 안 끝남', !g.isOver);
  g.play(END());
  check('동료 차례 시작에 막힘 검사', g.current === 1 && (g.isOver === !g.hands[1].some((c) => [0, 1, 2, 3].some((i) => g.canPlay(c, i)))));
}
{
  const s = [0, 1, 5, 6, 10, 11, 20, 21, 30].map((left) => { const g = new TideGame({ seed: 1 }); g.left = left; return g.stars(); });
  check('별점 구간', s.join() === '5,4,4,3,3,2,2,1,1');
}

// 7. clone
{
  const g = new TideGame({ seed: 3 });
  const c = g.clone();
  check('clone 같음', snap(c) === snap(g));
  c.play(c.legalMoves()[0]);
  check('clone 독립', snap(c) !== snap(g) && g.played === 0);
}

// 8. 무작위 대국 불변식
let inv = 0, games = 0, wins = 0, leftSum = 0;
const rng = (() => { let s = 777; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
const bad = (msg) => { inv++; if (inv <= 8) console.log('  ✗ 불변식: ' + msg); };
for (let n = 0; n < 500; n++) {
  const g = new TideGame({ seed: 100 + n });
  const log = [];
  let steps = 0;
  while (!g.isOver && steps < 2000) {
    const ms = g.legalMoves();
    if (!ms.length) { bad('끝나지 않았는데 수 없음'); break; }
    const ends = ms.filter((m) => m.type === 'end');
    const m = ends.length && rng() < 0.6 ? ends[Math.floor(rng() * ends.length)] : ms[Math.floor(rng() * ms.length)];
    if (n % 50 === 0) { const s = snap(g); if (!throws(() => g.play(P(999, 0))) || s !== snap(g)) bad('불법 수가 상태를 바꿈'); }
    g.play(m); log.push(m); steps++;
    const cnt = g.hands[0].length + g.hands[1].length + g.deck.length;
    if (cnt !== g.left) bad('left 불일치');
    if (g.hist.flat().length + g.left !== 78) bad('카드 보존');
    if (g.piles[0] < 1 || g.piles[2] > 80) bad('줄 범위');
    if (!g.isOver && g.hands[g.current].length === 0) bad('빈 손 차례');
  }
  games++;
  if (!g.isOver) { bad('끝나지 않음'); continue; }
  if (g.won) wins++;
  if (g.won !== (g.left === 0)) bad('승리 판정');
  leftSum += g.left;
  const r = new TideGame({ seed: 100 + n });
  for (const m of log) r.play(m);
  if (snap(r) !== snap(g)) bad('재현 불일치');
}

console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 승리 ${wins}, 평균 남은 카드 ${(leftSum / games).toFixed(1)}`);
console.log(`• 불변식 실패 건수: ${inv}건 → ${inv ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !inv;
console.log(`TIDE EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${inv} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
