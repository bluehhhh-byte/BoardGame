// 모자이크 광장 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/plaza-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { PlazaGame, SIZE, DESIGNS, WILD, CRACK, CORNERS, GEMS, BOARD, POS, TARGET, HAND } = require('../plaza/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ c: g.cells, h: g.hands, d: g.deck, x: g.discard, cu: g.current, t: g.turn, s: g.swapped, ps: g.passes, pt: g.patterns, sc: g.score, o: g.isOver, w: g.winner, z: g._rngState });
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const mul = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const shuf = (arr, r) => { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(r() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; };
const asc = (a) => a.slice().sort((x, y) => x - y);
/** 빈 판 + 정해 둔 손·덱 */
const setup = (h0, h1, deck = []) => {
  const g = new PlazaGame({ seed: 1 });
  g.cells = Array(64).fill(null);
  g.hands = [asc(h0), asc(h1)];
  g.deck = deck.slice(); g.discard = [];
  g.current = 0; g.turn = 0; g.swapped = false; g.passes = 0;
  g.patterns = [[], []]; g.score = [0, 0]; g.isOver = false; g.winner = null;
  return g;
};
const set = (g, cells, p) => { for (const i of cells) g.cells[i] = p; };
const PL = (card, cell) => ({ type: 'place', card, cell });

// 1. 상수·판 배치
check('상수', SIZE === 8 && DESIGNS === 30 && WILD === 30 && CRACK === 31 && TARGET === 3 && HAND === 6);
check('분수·보석', CORNERS.join() === '0,7,56,63' && GEMS.join() === '27,28,35,36');
{
  const r = mul(1919);
  const ds = shuf([...Array(30).keys(), ...Array(30).keys()], r);
  const exp = []; let k = 0;
  for (let i = 0; i < 64; i++) exp.push(CORNERS.includes(i) ? -1 : ds[k++]);
  check('판 배치 고정(1919)', BOARD.length === 64 && BOARD.join() === exp.join());
  const ok = POS.length === 30 && POS.every((p, d) => p.length === 2 && p[0] < p[1] && BOARD[p[0]] === d && BOARD[p[1]] === d);
  check('POS = 무늬 두 칸', ok);
}

// 2. 새 게임
{
  const g = new PlazaGame({ seed: 5 });
  const all = [...g.hands.flat(), ...g.deck];
  const cnt = (v) => all.filter((x) => x === v).length;
  check('68장 구성', all.length === 68 && [...Array(30).keys()].every((d) => cnt(d) === 2) && cnt(30) === 4 && cnt(31) === 4);
  const base = []; for (let d = 0; d < 30; d++) base.push(d, d); for (let i = 0; i < 4; i++) base.push(30); for (let i = 0; i < 4; i++) base.push(31);
  const deck = shuf(base, mul(5));
  const h0 = [], h1 = []; for (let i = 0; i < 6; i++) h0.push(deck.pop()); for (let i = 0; i < 6; i++) h1.push(deck.pop());
  check('덱 섞기·분배 순서', g.hands[0].join() === asc(h0).join() && g.hands[1].join() === asc(h1).join() && g.deck.join() === deck.join());
  check('시작 상태', g.cells.length === 64 && g.cells.every((c) => c === null) && g.discard.length === 0 && g.current === 0 && g.turn === 0 && !g.swapped && g.passes === 0);
  check('시작 점수·무늬', g.score.join() === '0,0' && g.patterns[0].length === 0 && g.patterns[1].length === 0 && !g.isOver && g.winner === null);
  check('같은 시드 = 같은 판', snap(new PlazaGame({ seed: 5 })) === snap(g));
}

// 3. 합법 수
const d0 = BOARD[9];
const [e1, e2, e3] = [...Array(30).keys()].filter((d) => d !== d0);
const far = (...ex) => { for (let i = 40; i < 64; i++) if (!CORNERS.includes(i) && !ex.flat().includes(i)) return i; };
{
  const g = setup([d0, WILD, CRACK], [1, 2, 3], [5, 6, 7]);
  const ms = g.legalMoves();
  const pl = ms.filter((m) => m.type === 'place' && m.card === d0).map((m) => m.cell);
  check('무늬 카드 = 두 칸', pl.join() === POS[d0].join());
  check('바람 = 빈칸 60', ms.filter((m) => m.card === WILD).length === 60 && !ms.some((m) => m.card === WILD && CORNERS.includes(m.cell)));
  check('균열 대상 없음 → 바꾸기', ms.some((m) => m.type === 'swap' && m.card === CRACK) && !ms.some((m) => m.type === 'remove'));
  check('쓸 수 있는 카드는 바꾸기 없음', !ms.some((m) => m.type === 'swap' && m.card !== CRACK) && ms.length === 63);
  check('카드 순서', ms[0].type === 'place' && ms[0].card === d0 && ms[ms.length - 1].type === 'swap');
}
{
  const g = setup([WILD, WILD], [1], []);
  check('같은 카드 두 장이어도 한 번', g.legalMoves().length === 60);
}

// 4. 놓기·뽑기·차례
{
  const g = setup([d0, WILD, CRACK], [1, 2, 3], [5, 6, 7]);
  const s0 = snap(g);
  check('엉뚱한 칸 불법', throws(() => g.play(PL(d0, far(POS[d0])))) && snap(g) === s0);
  check('손에 없는 카드 불법', throws(() => g.play(PL(e1, POS[e1][0]))) && snap(g) === s0);
  check('바람은 분수 불가', throws(() => g.play(PL(WILD, 0))) && snap(g) === s0);
  check('쓸 수 있는 카드 바꾸기 불법', throws(() => g.play({ type: 'swap', card: d0 })) && snap(g) === s0);
  check('수가 있는데 쉼 불법', throws(() => g.play({ type: 'pass' })) && throws(() => g.play(null)) && snap(g) === s0);
  const ev = g.play(PL(d0, POS[d0][1]));
  check('place 이벤트', ev[0].type === 'place' && ev[0].player === 0 && ev[0].card === d0 && ev[0].cell === POS[d0][1]);
  check('돌·버림', g.cells[POS[d0][1]] === 0 && g.discard.join() === String(d0) && !g.hands[0].includes(d0));
  check('뽑기', g.hands[0].join() === '7,30,31' && g.deck.join() === '5,6' && ev.some((e) => e.type === 'draw' && e.player === 0 && e.n === 1));
  check('차례 넘김', g.current === 1 && g.turn === 1);
}

// 5. 무늬
{
  const g = setup([WILD, 1], [2], [9, 9, 9]);
  set(g, [9, 10, 11, 12], 0);
  const ev = g.play(PL(WILD, 13));
  const pe = ev.find((e) => e.type === 'pattern');
  check('가로 무늬', pe && pe.cells.join() === '9,10,11,12,13' && pe.points === 1 && pe.gem === false && g.score[0] === 1);
  check('무늬 저장·잠김', g.patterns[0].length === 1 && g.isLocked(11) && !g.isLocked(14) && !g.isLocked(0));
  check('무늬 뒤 계속', !g.isOver && g.current === 1);
}
{
  const g = setup([WILD], [2], [9]);
  set(g, [1, 2, 3], 0);
  const ev = g.play(PL(WILD, 4));
  const pe = ev.find((e) => e.type === 'pattern');
  check('분수 포함 무늬', pe && pe.cells.join() === '0,1,2,3,4');
  check('분수는 잠김 아님', !g.isLocked(0));
}
{
  const g = setup([WILD], [2], [9]);
  set(g, [24, 25, 26, 27], 0);
  const ev = g.play(PL(WILD, 28));
  const pe = ev.find((e) => e.type === 'pattern');
  check('보석 무늬 2점', pe && pe.gem === true && pe.points === 2 && g.score[0] === 2);
}
{
  const g = setup([WILD], [2], [9]);
  set(g, [9, 10, 11, 12], 0); set(g, [13], 1);
  g.play(PL(WILD, 14));
  check('상대 돌이 끼면 무늬 아님', g.patterns[0].length === 0 && g.score[0] === 0);
}
{
  const g = setup([WILD], [2], [9]);
  set(g, [16, 17, 18, 19, 20, 21, 22], 0);
  g.patterns[0] = [[16, 17, 18, 19, 20]]; g.score[0] = 1;
  g.play(PL(WILD, 23));
  check('기존 무늬와 2칸 겹치면 안 됨', g.patterns[0].length === 1 && g.score[0] === 1);
}
{
  const g = setup([WILD], [2], [9]);
  set(g, [16, 17, 18, 19, 20], 0); g.patterns[0] = [[16, 17, 18, 19, 20]]; g.score[0] = 1;
  set(g, [2, 10, 26], 0);
  const ev = g.play(PL(WILD, 34));
  const pe = ev.filter((e) => e.type === 'pattern');
  check('1칸 겹침은 허용', pe.length === 1 && pe[0].cells.join() === '2,10,18,26,34' && g.score[0] === 2);
}
{
  const g = setup([WILD], [2], [9]);
  set(g, [41, 42, 44, 45], 0); set(g, [11, 19, 27, 35], 0);
  const ev = g.play(PL(WILD, 43));
  const pe = ev.filter((e) => e.type === 'pattern');
  check('한 수에 두 무늬(가로 먼저)', pe.length === 2 && pe[0].cells.join() === '41,42,43,44,45' && pe[1].cells.join() === '11,19,27,35,43');
  check('두 무늬 점수 1+2 → 3점 승리', g.score[0] === 3 && g.isOver && g.winner === 0);
  check('승리 이벤트·뽑기 없음', ev.some((e) => e.type === 'gameOver' && e.winner === 0) && !ev.some((e) => e.type === 'draw') && g.deck.length === 1);
  check('끝난 뒤 수 없음', g.legalMoves().length === 0 && throws(() => g.play(PL(WILD, 50))));
}
{
  const g = setup([WILD], [2], [9]);
  set(g, [8, 9, 10, 11, 12, 13, 14], 0);
  const ev = g.play(PL(WILD, 15));
  check('8칸 줄 = 무늬 1개(겹침 규칙)', ev.filter((e) => e.type === 'pattern').length === 1 && g.patterns[0][0].join() === '11,12,13,14,15');
}
{
  const g = setup([WILD], [2], [9]);
  set(g, [9, 18, 36, 45], 0);
  const ev = g.play(PL(WILD, 27));
  const pe = ev.find((e) => e.type === 'pattern');
  check('대각선 ↘ 무늬(분수부터)', pe && pe.cells.join() === '0,9,18,27,36' && pe.points === 2);
}
{
  const g = setup([WILD], [2], [9]);
  set(g, [14, 21, 35, 42], 0);
  const ev = g.play(PL(WILD, 28));
  const pe = ev.find((e) => e.type === 'pattern');
  check('대각선 ↙ 무늬(분수부터)', pe && pe.cells.join() === '7,14,21,28,35');
}

// 6. 균열
{
  const g = setup([CRACK, 1], [2], [9, 9]);
  set(g, [10], 1); set(g, [16, 17, 18, 19, 20], 1); g.patterns[1] = [[16, 17, 18, 19, 20]];
  set(g, [30], 0);
  const ms = g.legalMoves().filter((m) => m.type === 'remove');
  check('균열 대상 = 잠기지 않은 상대 돌', ms.map((m) => m.cell).join() === '10');
  const s0 = snap(g);
  check('잠긴 돌·내 돌 불법', throws(() => g.play({ type: 'remove', card: CRACK, cell: 22 })) && throws(() => g.play({ type: 'remove', card: CRACK, cell: 30 })) && snap(g) === s0);
  const ev = g.play({ type: 'remove', card: CRACK, cell: 10 });
  check('remove 이벤트', ev[0].type === 'remove' && ev[0].player === 0 && ev[0].cell === 10 && ev[0].victim === 1 && g.cells[10] === null);
  check('균열 버림·뽑기·차례', g.discard.join() === '31' && g.hands[0].join() === '1,9' && g.current === 1);
}

// 7. 바꾸기·쉼
{
  const g = setup([d0, e1], [2], [e3, e3, e2]);
  set(g, POS[d0], 1);
  const ms = g.legalMoves();
  check('죽은 카드 바꾸기 가능', ms.some((m) => m.type === 'swap' && m.card === d0));
  const ev = g.play({ type: 'swap', card: d0 });
  check('swap 이벤트·차례 유지', ev[0].type === 'swap' && ev[0].player === 0 && ev[0].card === d0 && g.current === 0 && g.swapped === true && g.turn === 0);
  check('바꾼 손', g.hands[0].join() === asc([e1, e2]).join() && g.discard.join() === String(d0) && g.deck.join() === [e3, e3].join());
  set(g, POS[e1], 1);
  const s1 = snap(g);
  check('차례에 두 번 바꾸기 불법', throws(() => g.play({ type: 'swap', card: e1 })) && snap(g) === s1);
  g.play(PL(e2, POS[e2][0]));
  check('차례 넘기면 swapped 초기화', g.swapped === false && g.current === 1);
}
{
  const g = setup([d0], [e1], []);
  set(g, POS[d0], 1); set(g, POS[e1], 0);
  check('덱 없고 쓸 곳 없으면 쉼만', JSON.stringify(g.legalMoves()) === '[{"type":"pass"}]');
  const ev = g.play({ type: 'pass' });
  check('pass 이벤트·뽑기 없음', ev[0].type === 'pass' && !ev.some((e) => e.type === 'draw') && g.passes === 1 && g.current === 1 && !g.isOver);
  set(g, [far(POS[d0], POS[e1])], 1);
  const ev2 = g.play({ type: 'pass' });
  check('연달아 두 번 쉬면 끝', g.isOver && ev2.some((e) => e.type === 'gameOver'));
  check('동점이면 돌 수로', g.winner === 1);
}
{
  const g = setup([WILD], [e1], []);
  set(g, POS[e1], 0);
  g.passes = 1;
  g.play(PL(WILD, far(POS[e1])));
  check('놓으면 연속 쉼 초기화', g.passes === 0 || g.isOver);
  check('상대 손에 쓸 수 없는 카드 → 쉼', !g.isOver && JSON.stringify(g.legalMoves()) === '[{"type":"pass"}]');
}
{
  const g = setup([WILD], [], []);
  const ev = g.play(PL(WILD, 40));
  check('차례 사람 손이 비면 끝', g.isOver && ev.some((e) => e.type === 'gameOver'));
  check('점수 같으면 돌 많은 쪽', g.winner === 0);
}
{
  const g = setup([WILD], [], []);
  g.score = [0, 1];
  g.play(PL(WILD, 40));
  check('점수 높은 쪽 승리', g.isOver && g.winner === 1);
}
{
  const g = setup([WILD], [], []);
  set(g, [41], 1);
  g.play(PL(WILD, 40));
  check('완전 동점 = 무승부', g.isOver && g.winner === null);
}

// 8. clone
{
  const g = new PlazaGame({ seed: 3 });
  const c = g.clone();
  check('clone 같음', snap(c) === snap(g));
  c.play(c.legalMoves()[0]);
  check('clone 독립', snap(c) !== snap(g) && g.turn === 0 && g.cells.every((v) => v === null));
}

// 9. 무작위 대국 불변식
let inv = 0, games = 0, w0 = 0, w1 = 0, draws = 0, turns = 0;
const rng = (() => { let s = 4242; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
const bad = (msg) => { inv++; if (inv <= 8) console.log('  ✗ 불변식: ' + msg); };
for (let n = 0; n < 400; n++) {
  const g = new PlazaGame({ seed: 300 + n });
  const log = [];
  let steps = 0;
  while (!g.isOver && steps < 3000) {
    const ms = g.legalMoves();
    if (!ms.length) { bad('끝나지 않았는데 수 없음'); break; }
    const m = ms[Math.floor(rng() * ms.length)];
    if (n % 40 === 0) { const s = snap(g); if (!throws(() => g.play(PL(WILD, 0))) || s !== snap(g)) bad('불법 수가 상태를 바꿈'); }
    g.play(m); log.push(m); steps++;
    if (g.hands[0].length + g.hands[1].length + g.deck.length + g.discard.length !== 68) bad('카드 보존');
    if (CORNERS.some((i) => g.cells[i] !== null)) bad('분수에 돌');
    for (let p = 0; p < 2; p++) {
      const pts = g.patterns[p].reduce((a, c) => a + (c.some((i) => GEMS.includes(i)) ? 2 : 1), 0);
      if (pts !== g.score[p]) bad('점수 = 무늬 점수 합');
      if (g.patterns[p].some((c) => c.some((i) => !CORNERS.includes(i) && g.cells[i] !== p))) bad('잠긴 돌 사라짐');
    }
    if (g.hands.some((h) => h.some((v, i) => i > 0 && h[i - 1] > v))) bad('손 정렬');
    if (g.hands.some((h) => h.length > HAND)) bad('손 6장 초과');
  }
  games++;
  if (!g.isOver) { bad('끝나지 않음'); continue; }
  turns += g.turn;
  if (g.winner === 0) w0++; else if (g.winner === 1) w1++; else draws++;
  const r = new PlazaGame({ seed: 300 + n });
  for (const m of log) r.play(m);
  if (snap(r) !== snap(g)) bad('재현 불일치');
}

console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 선 ${w0} · 후 ${w1} · 무 ${draws}, 평균 ${(turns / games).toFixed(1)}차례`);
console.log(`• 불변식 실패 건수: ${inv}건 → ${inv ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !inv;
console.log(`PLAZA EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${inv} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
