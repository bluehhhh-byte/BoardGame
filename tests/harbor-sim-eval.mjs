// 항구 상회 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/harbor-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { HarborGame, COLS, ROWS, CELLS, HAND, SHARES, SAFE, END_SIZE, START_MONEY, NCO, TIER, LOOSE, price, cellName } = require('../harbor/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ b: g.board, s: g.size, h: g.hands, d: g.deck, m: g.money, sh: g.shares, bk: g.bank, c: g.current, ph: g.phase, t: g.turn, st: g.stuck, o: g.isOver, w: g.winners, z: g._rngState });
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const mul = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const shuf = (arr, r) => { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(r() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; };
/** 빈 판 + 정해 둔 손·덱 */
const setup = (h0, h1 = [53], h2 = [52], deck = [40, 41, 42]) => {
  const g = new HarborGame({ seed: 1 });
  g.board = Array(54).fill(null); g.size = [0, 0, 0, 0, 0];
  g.hands = [h0.slice().sort((a, b) => a - b), h1.slice(), h2.slice()]; g.deck = deck.slice();
  g.money = [30, 30, 30]; g.shares = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]]; g.bank = [10, 10, 10, 10, 10];
  g.current = 0; g.phase = 'place'; g.turn = 0; g.stuck = 0; g.isOver = false; g.winners = [];
  return g;
};
const co = (g, k, cells) => { for (const i of cells) g.board[i] = k; g.size[k] = cells.length; };
const PL = (tile, found) => (found === undefined ? { type: 'place', tile } : { type: 'place', tile, found });
const BUY = (counts = [0, 0, 0, 0, 0]) => ({ type: 'buy', counts });

// 1. 상수·값
check('상수', COLS === 9 && ROWS === 6 && CELLS === 54 && HAND === 5 && SHARES === 10 && SAFE === 11 && END_SIZE === 25 && START_MONEY === 30 && NCO === 5 && LOOSE === 5 && TIER.join() === '0,0,1,1,2');
check('값 표', [price(0, 2), price(0, 3), price(0, 5), price(0, 6), price(0, 10), price(0, 11), price(0, 20), price(0, 21), price(0, 30), price(0, 31)].join() === '2,3,5,6,6,7,7,8,8,9');
check('등급 더하기', price(2, 4) === 5 && price(4, 11) === 9 && price(1, 2) === 2);
check('칸 이름', cellName(0) === '1A' && cellName(13) === '5B' && cellName(53) === '9F');

// 2. 새 게임
{
  const g = new HarborGame({ seed: 8 });
  const deck = shuf([...Array(54).keys()], mul(8));
  const hs = [[], [], []]; for (let p = 0; p < 3; p++) for (let i = 0; i < 5; i++) hs[p].push(deck.pop());
  check('분배', g.hands.every((h, p) => h.join() === hs[p].slice().sort((a, b) => a - b).join()) && g.deck.join() === deck.join());
  check('시작 상태', g.board.every((v) => v === null) && g.size.join() === '0,0,0,0,0' && g.money.join() === '30,30,30' && g.bank.join() === '10,10,10,10,10' && g.shares.every((s) => s.join() === '0,0,0,0,0'));
  check('시작 진행', g.current === 0 && g.phase === 'place' && g.turn === 0 && g.stuck === 0 && !g.isOver && g.winners.length === 0);
  check('같은 시드 = 같은 판', snap(new HarborGame({ seed: 8 })) === snap(g));
  check('첫 수는 놓기만', g.legalMoves().length === 5 && g.legalMoves().every((m) => m.type === 'place' && m.found === undefined));
}

// 3. 외톨이·사기 없음·차례
{
  const g = setup([0, 30]);
  const s0 = snap(g);
  check('손에 없는 타일 불법', throws(() => g.play(PL(5))) && throws(() => g.play(BUY())) && throws(() => g.play(null)) && snap(g) === s0);
  const ev = g.play(PL(0));
  check('외톨이', g.board[0] === LOOSE && ev[0].type === 'place' && ev[0].tile === 0 && g.phase === 'buy' && g.hands[0].join() === '30');
  check('상회 없으면 사기는 0장만', JSON.stringify(g.legalMoves()) === JSON.stringify([BUY()]));
  const ev2 = g.play(BUY());
  check('buy 이벤트·뽑기', ev2[0].type === 'buy' && ev2[0].cost === 0 && g.hands[0].join() === '30,40,41,42' && g.deck.length === 0 && ev2.some((e) => e.type === 'draw' && e.n === 3));
  check('다음 차례', g.current === 1 && g.phase === 'place' && g.turn === 1);
}

// 4. 설립
{
  const g = setup([2]);
  g.board[1] = LOOSE; g.board[10] = LOOSE;
  check('analyze found', g.analyze(2).kind === 'found');
  const ms = g.legalMoves();
  check('설립 = 상회 5곳 중 고르기', ms.length === 5 && ms.every((m, k) => m.tile === 2 && m.found === k));
  check('found 빠지면 불법', throws(() => g.play(PL(2))));
  const ev = g.play(PL(2, 3));
  check('설립: 이어진 외톨이까지', [1, 2, 10].every((i) => g.board[i] === 3) && g.size[3] === 3);
  check('공짜 지분', g.shares[0][3] === 1 && g.bank[3] === 9 && ev.some((e) => e.type === 'found' && e.k === 3 && e.size === 3));
}
{
  const g = setup([2]);
  g.board[1] = LOOSE; co(g, 0, [30, 31]); co(g, 1, [33, 34]); co(g, 2, [36, 37]); co(g, 3, [48, 49]); co(g, 4, [51, 52]);
  check('상회 다 있으면 설립 타일 막힘', g.analyze(2).kind === 'blocked' && JSON.stringify(g.legalMoves()) === '[{"type":"skip"}]');
  const ev = g.play({ type: 'skip' });
  check('skip', ev[0].type === 'skip' && g.phase === 'buy' && g.stuck === 0);
}

// 5. 키우기
{
  const g = setup([2]);
  co(g, 0, [0, 1]); g.board[11] = LOOSE; g.board[20] = LOOSE;
  check('analyze grow', g.analyze(2).kind === 'grow' && g.analyze(2).companies.join() === '0');
  const ev = g.play(PL(2));
  check('키우기 + 이어진 외톨이', g.size[0] === 5 && [2, 11, 20].every((i) => g.board[i] === 0) && ev.some((e) => e.type === 'grow' && e.k === 0 && e.size === 5));
}

// 6. 흡수
{
  const g = setup([3]);
  co(g, 0, [0, 1, 2]); co(g, 1, [4, 5]);
  g.shares[0][1] = 2; g.shares[1][1] = 1; g.bank[1] = 7;
  const a = g.analyze(3);
  check('analyze merge', a.kind === 'merge' && a.companies.join() === '0,1' && a.survivor === 0);
  const ev = g.play(PL(3));
  check('보너스 1위 20 · 2위 10', ev.some((e) => e.type === 'bonus' && e.k === 1 && e.price === 2 && e.pay.join() === '20,10,0'));
  check('지분 매각', g.money.join() === '54,42,30' && g.shares[0][1] === 0 && g.shares[1][1] === 0 && g.bank[1] === 10, g.money.join());
  check('merge 이벤트', ev.some((e) => e.type === 'merge' && e.survivor === 0 && e.defunct === 1 && e.price === 2 && e.sold.join() === '2,1,0'));
  check('흡수 뒤 크기·칸', g.size[0] === 6 && g.size[1] === 0 && [0, 1, 2, 3, 4, 5].every((i) => g.board[i] === 0));
}
{
  const g = setup([3]);
  co(g, 1, [1, 2]); co(g, 3, [4, 5]);
  check('같은 크기면 번호 큰 상회가 살아남음', g.analyze(3).survivor === 3);
  g.shares = [[0, 2, 0, 0, 0], [0, 2, 0, 0, 0], [0, 1, 0, 0, 0]];
  const ev = g.play(PL(3));
  check('1위 동률 = (1위+2위)를 나눔', ev.some((e) => e.type === 'bonus' && e.pay.join() === '15,15,0'));
}
{
  const g = setup([3]);
  co(g, 0, [0, 1, 2]); co(g, 1, [4, 5]); g.shares[2][1] = 1;
  const ev = g.play(PL(3));
  check('혼자면 1·2위 모두', ev.some((e) => e.type === 'bonus' && e.pay.join() === '0,0,30'));
}
{
  const g = setup([3]);
  co(g, 0, [0, 1, 2]); co(g, 1, [4, 5]); g.shares = [[0, 3, 0, 0, 0], [0, 1, 0, 0, 0], [0, 1, 0, 0, 0]];
  const ev = g.play(PL(3));
  check('2위 동률 = 2위 보너스 나눔', ev.some((e) => e.type === 'bonus' && e.pay.join() === '20,5,5'));
}
{
  const g = setup([13]);
  co(g, 0, [14, 15, 16, 17]); co(g, 2, [12, 11]); co(g, 4, [4, 3, 2]);
  const ev = g.play(PL(13));
  const order = ev.filter((e) => e.type === 'merge').map((e) => e.defunct).join();
  check('여러 상회 흡수 순서(큰 것부터)', order === '4,2', order);
  check('셋 흡수 크기', g.size[0] === 10 && g.size[2] === 0 && g.size[4] === 0);
  check('흡수 값은 그 상회 크기·등급 기준', ev.find((e) => e.type === 'merge' && e.defunct === 4).price === price(4, 3) && ev.find((e) => e.type === 'merge' && e.defunct === 2).price === price(2, 2));
}

// 7. 안전·죽은 타일
{
  const g = setup([11, 45], [53], [52], [40, 41]);
  co(g, 0, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); co(g, 1, [18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28]);
  check('안전 둘 잇기 = dead', g.analyze(11).kind === 'dead' && !g.legalMoves().some((m) => m.tile === 11));
  g.play(PL(45));
  const ev = g.play(BUY());
  check('죽은 타일 버리고 채움', g.hands[0].join() === '40,41' && ev.some((e) => e.type === 'dead' && e.tiles.join() === '11'));
}
{
  const g = setup([12]);
  co(g, 0, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]); co(g, 1, [13, 14]);
  const a = g.analyze(12);
  check('안전 하나 + 작은 상회 = 흡수 가능', a.kind === 'merge' && a.survivor === 0);
}

// 8. 사기
{
  const g = setup([0]);
  co(g, 2, [20, 21]);
  g.play(PL(0));
  const ms = g.legalMoves();
  check('한 상회 0~3장', ms.length === 4 && ms.map((m) => m.counts[2]).join() === '0,1,2,3');
  const s0 = snap(g);
  check('4장 불법', throws(() => g.play(BUY([0, 0, 4, 0, 0]))) && throws(() => g.play(BUY([1, 0, 0, 0, 0]))) && snap(g) === s0);
  const ev = g.play(BUY([0, 0, 3, 0, 0]));
  check('사기', g.money[0] === 30 - 3 * price(2, 2) && g.shares[0][2] === 3 && g.bank[2] === 7 && ev[0].cost === 9 && ev[0].counts.join() === '0,0,3,0,0');
}
{
  const g = setup([0]);
  co(g, 0, [20, 21]); co(g, 1, [30, 31]);
  g.play(PL(0));
  check('두 상회 조합 10가지', g.legalMoves().length === 10);
  g.money[0] = 5;
  check('돈 5면 합 2장까지 6가지', g.legalMoves().length === 6);
  g.money[0] = 30; g.bank[0] = 1;
  check('은행 지분 한도', !g.legalMoves().some((m) => m.counts[0] > 1));
}

// 9. 끝
{
  const g = setup([24]);
  const cells = []; for (let i = 0; i < 24; i++) if (i !== 23 && cells.length < 24) cells.push(i);
  // 0..22 (23칸) + 25 → 24칸, 타일 24 가 붙으면 25칸
  co(g, 0, [...Array(23).keys(), 25]);
  g.shares = [[3, 0, 0, 0, 0], [1, 0, 0, 0, 0], [0, 0, 0, 0, 0]]; g.bank[0] = 6;
  g.play(PL(24));
  const ev = g.play(BUY());
  check('25칸이면 끝', g.isOver && g.size[0] === 25);
  const pr = price(0, 25);
  check('끝 보너스·매각', g.money.join() === [30 + 10 * pr + 3 * pr, 30 + 5 * pr + pr, 30].join() && g.winners.join() === '0', g.money.join());
  check('gameOver 이벤트', ev.some((e) => e.type === 'gameOver' && e.winners.join() === '0' && e.money.join() === g.money.join()));
  check('끝난 뒤 수 없음', g.legalMoves().length === 0 && throws(() => g.play(BUY())));
}
{
  const g = setup([50]);
  co(g, 1, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  g.play(PL(50)); g.play(BUY());
  check('상회가 모두 안전하면 끝', g.isOver && g.winners.join() === '0,1,2');
}
{
  const g = setup([2], [3], [4], []);
  co(g, 0, [30, 31]); co(g, 1, [33, 34]); co(g, 2, [36, 37]); co(g, 3, [48, 49]); co(g, 4, [51, 52]);
  g.board[1] = LOOSE; g.board[12] = LOOSE; g.board[13] = LOOSE;
  g.play({ type: 'skip' }); g.play(BUY());
  g.play({ type: 'skip' }); g.play(BUY());
  check('덱 빈 뒤 연속 건너뜀 2', g.stuck === 2 && !g.isOver);
  g.play({ type: 'skip' }); g.play(BUY());
  check('세 번이면 끝', g.isOver);
}

// 10. clone
{
  const g = new HarborGame({ seed: 3 });
  const c = g.clone();
  check('clone 같음', snap(c) === snap(g));
  c.play(c.legalMoves()[0]);
  check('clone 독립', snap(c) !== snap(g) && g.phase === 'place');
}

// 11. 무작위 대국 불변식
let inv = 0, games = 0, wins = [0, 0, 0], turns = 0;
const rng = (() => { let s = 2024; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
const bad = (msg) => { inv++; if (inv <= 8) console.log('  ✗ 불변식: ' + msg); };
for (let n = 0; n < 300; n++) {
  const g = new HarborGame({ seed: 900 + n });
  const log = [];
  let steps = 0;
  while (!g.isOver && steps < 1000) {
    const ms = g.legalMoves();
    if (!ms.length) { bad('끝나지 않았는데 수 없음'); break; }
    const m = ms[Math.floor(rng() * ms.length)];
    if (n % 30 === 0) { const s = snap(g); if (!throws(() => g.play({ type: 'place', tile: -1 })) || s !== snap(g)) bad('불법 수가 상태를 바꿈'); }
    g.play(m); log.push(m); steps++;
    for (let k = 0; k < 5; k++) {
      if (g.shares.reduce((a, s) => a + s[k], 0) + g.bank[k] !== 10) bad('지분 보존');
      if (g.board.filter((v) => v === k).length !== g.size[k]) bad('크기 = 칸 수');
      if (g.size[k] === 1) bad('1칸 상회');
    }
    if (g.money.some((v) => v < 0)) bad('돈 음수');
    if (g.board.filter((v) => v !== null).length + g.hands.flat().length + g.deck.length > 54) bad('타일 수');
    if (new Set([...g.hands.flat(), ...g.deck]).size !== g.hands.flat().length + g.deck.length) bad('타일 중복');
    if (g.hands.flat().some((t) => g.board[t] !== null)) bad('손 타일 칸이 이미 참');
    for (let i = 0; i < 54; i++) if (g.board[i] === LOOSE) {
      const r = Math.floor(i / 9), c = i % 9; const nb = [r > 0 ? i - 9 : -1, r < 5 ? i + 9 : -1, c > 0 ? i - 1 : -1, c < 8 ? i + 1 : -1];
      if (nb.some((j) => j >= 0 && g.board[j] !== null && g.board[j] !== LOOSE)) bad('상회 옆 외톨이');
    }
  }
  games++;
  if (!g.isOver) { bad('끝나지 않음'); continue; }
  if (g.shares.flat().some((v) => v)) bad('끝난 뒤 지분 남음');
  turns += g.turn;
  for (const w of g.winners) wins[w]++;
  const r = new HarborGame({ seed: 900 + n });
  for (const m of log) r.play(m);
  if (snap(r) !== snap(g)) bad('재현 불일치');
}

console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 승리 ${wins.join(' / ')}, 평균 ${(turns / games).toFixed(1)}차례`);
console.log(`• 불변식 실패 건수: ${inv}건 → ${inv ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !inv;
console.log(`HARBOR EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${inv} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
