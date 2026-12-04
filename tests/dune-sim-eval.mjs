// 사막 대상 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/dune-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { DuneGame, CARDS, CELL, OPP, ACTIONS, ROUNDS, HAND_MAX, TABLE_MAX } = require('../dune/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ d: g.deck, c: g.center, h: g.hands, t: g.table, g: g.goods, v: g.caravans, s: g.storm, r: g.round, st: g.start, cu: g.current, pl: g.placed, ph: g.phase, pe: g.pending, o: g.isOver, w: g.winner, q: g._queue, z: g._rngState });
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const mul = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const shuf = (arr, r) => { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(r() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; };
const PL = (a) => ({ type: 'place', a });
/** 배치 순서대로 두기: 선 a0, 후 b0, 선 a1, 후 b1, 선 a2, 후 b2 */
const placeAll = (g, mine, theirs) => { for (let i = 0; i < 3; i++) { g.play(PL(mine[i])); g.play(PL(theirs[i])); } };

// 1. 상수·카드
check('상수', ROUNDS === 12 && HAND_MAX === 3 && TABLE_MAX === 10 && CARDS.length === 40);
check('맞은편', OPP.join() === '8,7,6,11,10,9,2,1,0,5,4,3' && OPP.every((o, a) => OPP[o] === a));
check('칸 위치', CELL.map((c) => c.join(':')).join() === '0:1,0:2,0:3,1:4,2:4,3:4,4:3,4:2,4:1,3:0,2:0,1:0');
{
  let ok = true;
  for (let t = 0; t < 5; t++) for (let k = 0; k < 8; k++) {
    const c = CARDS[t * 8 + k];
    const n = [2, 2, 3, 3, 3, 4, 4, 5][k], pts = [1, 1, 2, 2, 2, 3, 3, 4][k];
    const cost = [0, 0, 0]; const off = (t + k) % 3; for (let j = 0; j < n; j++) cost[(off + j) % 3]++;
    if (c.id !== t * 8 + k || c.tribe !== t || c.pts !== pts || c.cost.join() !== cost.join()) ok = false;
  }
  check('카드 표', ok);
}
check('행동 표', JSON.stringify(ACTIONS) === JSON.stringify([
  { gain: [2, 0, 0, 0] }, { gain: [0, 1, 0, 0] }, { gain: [0, 0, 1, 0] }, { gain: [0, 0, 0, 1] }, { gain: [1, 1, 0, 0] }, { build: true },
  { gain: [1, 0, 1, 0] }, { gain: [0, 1, 1, 0] }, { draw: true }, { gain: [0, 0, 2, 0] }, { gain: [0, 0, 0, 1] }, { build: true }]));

// 2. 새 게임
{
  const g = new DuneGame({ seed: 7 });
  const deck = shuf([...Array(40).keys()], mul(7));
  const center = []; for (let i = 0; i < 9; i++) center.push(deck.pop());
  check('덱·가운데', g.center.join() === center.join() && g.deck.join() === deck.join());
  check('시작 상태', g.hands.every((h) => !h.length) && g.table.every((h) => !h.length) && g.goods.every((x) => x.join() === '1,1,1,1'));
  check('시작 진행', g.caravans.every((v) => v === null) && g.storm === 0 && g.round === 0 && g.start === 0 && g.current === 0 && g.placed.join() === '0,0' && g.phase === 'place' && g.pending === null && !g.isOver && g.winner === null);
  check('같은 시드 = 같은 판', snap(new DuneGame({ seed: 7 })) === snap(g));
  const ms = g.legalMoves();
  check('첫 배치 = 폭풍 뺀 11칸', ms.length === 11 && ms.every((m) => m.type === 'place') && !ms.some((m) => m.a === 0));
}

// 3. 배치 규칙
{
  const g = new DuneGame({ seed: 1 });
  const s0 = snap(g);
  check('폭풍 칸 불법', throws(() => g.play(PL(0))) && snap(g) === s0);
  check('엉뚱한 수 불법', throws(() => g.play(null)) && throws(() => g.play(PL(12))) && throws(() => g.play({ type: 'claim', act: 'skip' })) && snap(g) === s0);
  const ev = g.play(PL(1));
  check('place 이벤트·차례', ev[0].type === 'place' && ev[0].player === 0 && ev[0].a === 1 && g.caravans[1] === 0 && g.current === 1 && g.placed.join() === '1,0');
  check('찬 칸 불법', throws(() => g.play(PL(1))));
  check('상대 맞은편 불법', throws(() => g.play(PL(7))) && !g.legalMoves().some((m) => m.a === 7));
  g.play(PL(3));
  check('내 맞은편은 가능', g.legalMoves().some((m) => m.a === 7) && !g.legalMoves().some((m) => m.a === 11));
}
{
  const g = new DuneGame({ seed: 1 });
  g.play(PL(1)); g.play(PL(2)); g.play(PL(3)); g.play(PL(4)); g.play(PL(5)); g.play(PL(6));
  check('여섯 개 놓으면 해결 시작', g.phase !== 'place' || g.round === 1);
}
{
  const g = new DuneGame({ seed: 1 });
  g.caravans = [null, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]; g.placed = [0, 3];
  // 남은 칸 0은 폭풍, 나머지는 다 참 → 건너뛰기만
  check('놓을 곳 없으면 skip', JSON.stringify(g.legalMoves()) === '[{"type":"skip"}]');
  const ev = g.play({ type: 'skip' });
  check('skip 이벤트', ev[0].type === 'skip' && ev[0].player === 0 && g.placed[0] === 1);
}

// 4. 해결: 물품·교차·사기·찜하기
{
  const g = new DuneGame({ seed: 2 });
  g.center = [0, 8, 16, 24, 32, 1, 9, 17, 25]; g.deck = [33, 34, 35];
  // 나: A1(열2), A2(열3), A4(행2) → 교차 (2,2)=ci4, (2,3)=ci5 / 상대: A3(행1), A9(행3), A10(행2? 맞은편 A4=내 것 → 불법) → A6(열3? 맞은편 A2 내 것 → 불법) → A8(열1)
  g.goods = [[1, 1, 1, 1], [1, 1, 1, 1]];
  g.play(PL(1)); g.play(PL(3)); g.play(PL(2)); g.play(PL(9)); g.play(PL(4));
  check('맞은편 막힘 확인', !g.legalMoves().some((m) => m.a === 10 || m.a === 6));
  const ev = g.play(PL(8));
  check('나 물품: A1 소금 + A2 향료 + A4 대추·소금', g.goods[0].join() === '2,3,2,1', g.goods[0].join());
  check('gain 이벤트', ev.filter((e) => e.type === 'gain' && e.player === 0).map((e) => e.a).join() === '1,2,4');
  check('교차 목록', g.claims(0).join() === '4,5' && g.claims(1).join() === '0,6');
  check('첫 교차 결정 대기', g.phase === 'claim' && g.current === 0 && g.pending.p === 0 && g.pending.kind === 'claim' && g.pending.ci === 4);
  const ms = g.legalMoves().map((m) => m.act).join();
  check('claim 수(살 수 있음)', ms === 'buy,hold,skip', ms);
  const e2 = g.play({ type: 'claim', act: 'buy' });
  check('사기: 카드 32 = 마을4 k0 값', CARDS[32].cost.join() === '0,1,1' && g.table[0].join() === '32' && g.center[4] === null && g.goods[0].join() === '2,2,1,1');
  check('buy 이벤트', e2[0].type === 'buy' && e2[0].card === 32 && e2[0].ci === 4);
  check('다음 교차', g.pending.ci === 5);
  g.play({ type: 'claim', act: 'hold' });
  check('찜하기', g.hands[0].join() === '1' && g.center[5] === null);
  check('상대 해결: 물품', g.goods[1].join() === '1,1,3,2', g.goods[1].join());
  check('상대 교차 대기', g.phase === 'claim' && g.current === 1 && g.pending.ci === 0);
  g.play({ type: 'claim', act: 'skip' });
  const e3 = g.play({ type: 'claim', act: 'hold' });
  check('라운드 끝: 채우기', g.center[0] === 0 && g.center[4] === 34 && g.center[5] === 33 && g.center[6] === null && g.deck.length === 0 && g.hands[1].join() === '35,9');
  check('roundEnd 이벤트', e3.some((e) => e.type === 'roundEnd' && e.round === 0));
  check('다음 라운드', g.round === 1 && g.storm === 1 && g.start === 1 && g.current === 1 && g.phase === 'place' && g.caravans.every((v) => v === null) && g.placed.join() === '0,0');
}

// 5. 짓기·뽑기·금 지불
{
  const g = new DuneGame({ seed: 3 });
  g.storm = 0;
  g.hands = [[39, 0], []]; // 39 = 마을4 k7: 값 5, 0 = 마을0 k0: 값 2
  g.goods = [[0, 0, 0, 3], [1, 1, 1, 1]];
  g.deck = [20, 21];
  // 나: A5(짓기), A8(뽑기), A11(짓기) / 상대: A1, A2, A7? A7 맞은편 A1 상대 자신 → 가능
  g.play(PL(5)); g.play(PL(1)); g.play(PL(8)); g.play(PL(2)); g.play(PL(11));
  g.play(PL(7));
  check('짓기 결정 대기(A5)', g.phase === 'build' && g.pending.kind === 'build' && g.pending.a === 5 && g.current === 0);
  const ms = g.legalMoves();
  check('지을 수 있는 카드만 + null', ms.map((m) => m.card).join() === '0,' && ms.length === 2, JSON.stringify(ms));
  check('canAfford 금으로', g.canAfford(0, 0) && !g.canAfford(0, 39));
  const ev = g.play({ type: 'build', card: 0 });
  check('짓기·금 지불(이어서 A8 뽑기)', g.table[0].join() === '0' && g.hands[0].join() === '39,21' && g.goods[0].join() === '0,0,0,1' && ev[0].type === 'build' && ev[0].card === 0);
  check('뽑기(A8) 후 A11 짓기는 낼 카드 없어 넘어감', g.hands[0].join() === '39,21' && g.phase !== 'build' || g.pending?.p === 1, JSON.stringify({ h: g.hands[0], ph: g.phase, pe: g.pending }));
  check('draw 이벤트', ev.some((e) => e.type === 'draw' && e.player === 0 && e.card === 21 && e.a === 8));
}
{
  const g = new DuneGame({ seed: 3 });
  g.hands = [[1, 2, 3], []]; g.deck = [20];
  g.play(PL(8)); g.play(PL(1)); g.play(PL(9)); g.play(PL(2)); g.play(PL(10)); g.play(PL(3));
  check('손 3장이면 뽑기 못 함', g.hands[0].length === 3 && g.deck.join() === '20');
}
{
  const g = new DuneGame({ seed: 3 });
  g.hands = [[5], []]; g.goods = [[9, 9, 9, 9], [1, 1, 1, 1]];
  g.table = [[0, 1, 2, 3, 4, 8, 9, 10, 11, 12], []];
  g.play(PL(5)); g.play(PL(1)); g.play(PL(4)); g.play(PL(2)); g.play(PL(9)); g.play(PL(3));
  check('지은 카드 10장이면 짓기 없음', g.table[0].length === 10 && g.hands[0].join() === '5');
}

// 6. 점수·끝
{
  const g = new DuneGame({ seed: 4 });
  g.table = [[0, 8, 16, 24, 32, 7], [39, 31]];
  g.goods = [[0, 0, 0, 5], [0, 0, 0, 1]];
  const s = g.scores();
  check('점수 = 카드 + 4×세트 + 금/2', s[0] === (1 + 1 + 1 + 1 + 1 + 4) + 4 + 2 && s[1] === 4 + 4 + 0, s.join());
}
{
  const g = new DuneGame({ seed: 4 });
  g.round = 11; g.storm = 11; g.start = 1; g.current = 1;
  g.table = [[0], []];
  g.play(PL(1)); g.play(PL(2)); g.play(PL(3)); g.play(PL(4)); g.play(PL(5)); g.play(PL(6));
  let n = 0; while (!g.isOver && n++ < 20) g.play(g.legalMoves().find((m) => m.act === 'skip' || m.card === null) || g.legalMoves()[0]);
  check('12라운드 뒤 끝', g.isOver && g.phase === 'over' && g.round === 12);
  check('승자', g.winner === (g.scores()[0] > g.scores()[1] ? 0 : g.scores()[1] > g.scores()[0] ? 1 : g.table[0].length > g.table[1].length ? 0 : g.table[1].length > g.table[0].length ? 1 : null));
  check('끝난 뒤 수 없음', g.legalMoves().length === 0 && throws(() => g.play(PL(1))));
}
{
  const g = new DuneGame({ seed: 5 });
  g.table = [[0, 1, 2, 3, 4, 5, 6, 8, 9], []];
  g.hands = [[10], []]; g.goods = [[9, 9, 9, 9], [0, 0, 0, 0]];
  g.play(PL(5)); g.play(PL(1)); g.play(PL(8)); g.play(PL(2)); g.play(PL(9)); g.play(PL(3));
  g.play({ type: 'build', card: 10 });
  let n = 0; while (!g.isOver && g.round === 0 && n++ < 20) g.play(g.legalMoves().find((m) => m.act === 'skip' || m.card === null) || g.legalMoves()[0]);
  check('10장 지으면 라운드 끝에 끝', g.isOver && g.round === 1 && g.table[0].length === 10);
}

// 7. clone
{
  const g = new DuneGame({ seed: 6 });
  const c = g.clone();
  check('clone 같음', snap(c) === snap(g));
  c.play(c.legalMoves()[0]);
  check('clone 독립', snap(c) !== snap(g) && g.placed[0] === 0);
}

// 8. 무작위 대국 불변식
let inv = 0, games = 0, w0 = 0, w1 = 0, dr = 0, sum = 0;
const rng = (() => { let s = 99; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
const bad = (msg) => { inv++; if (inv <= 8) console.log('  ✗ 불변식: ' + msg); };
for (let n = 0; n < 400; n++) {
  const g = new DuneGame({ seed: 500 + n });
  const log = [];
  let steps = 0;
  while (!g.isOver && steps < 3000) {
    const ms = g.legalMoves();
    if (!ms.length) { bad('끝나지 않았는데 수 없음'); break; }
    const m = ms[Math.floor(rng() * ms.length)];
    if (n % 40 === 0) { const s = snap(g); if (!throws(() => g.play({ type: 'zzz' })) || s !== snap(g)) bad('불법 수가 상태를 바꿈'); }
    g.play(m); log.push(m); steps++;
    const cnt = g.deck.length + g.center.filter((c) => c !== null).length + g.hands.flat().length + g.table.flat().length;
    if (cnt !== 40) bad('카드 보존 ' + cnt);
    if (g.goods.flat().some((v) => v < 0)) bad('물품 음수');
    if (g.hands.some((h) => h.length > 3)) bad('손 3장 초과');
    if (g.table.some((h) => h.length > 10)) bad('지은 카드 10장 초과');
    if (g.phase === 'place' && g.caravans[g.storm] !== null) bad('폭풍 칸에 대상');
    if (g.caravans.some((v, a) => v !== null && g.caravans[OPP[a]] !== null && g.caravans[OPP[a]] !== v)) bad('상대끼리 마주 봄');
  }
  games++;
  if (!g.isOver) { bad('끝나지 않음'); continue; }
  const s = g.scores(); sum += s[0] + s[1];
  if (g.winner === 0) w0++; else if (g.winner === 1) w1++; else dr++;
  const r = new DuneGame({ seed: 500 + n });
  for (const m of log) r.play(m);
  if (snap(r) !== snap(g)) bad('재현 불일치');
}

console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 좌석0 ${w0} · 좌석1 ${w1} · 무 ${dr}, 평균 점수 ${(sum / games / 2).toFixed(1)}`);
console.log(`• 불변식 실패 건수: ${inv}건 → ${inv ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !inv;
console.log(`DUNE EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${inv} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
