// 구름다리 마을 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/bridge-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { BridgeGame, PEAKS, VALUE, LINKS, DEG, HAND, MARKET } = require('../bridge/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ d: g.deck, h: g.hands, m: g.market, x: g.discard, b: g.bridge, c: g.ctrl, s: g.scores, k: g.scoring, cu: g.current, ph: g.phase, t: g.turn, o: g.isOver, w: g.winner, z: g._rngState });
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const mul = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const shuf = (arr, r) => { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(r() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; };
/** 빈 판 + 정해 둔 손·시장·덱 */
const setup = ({ h0 = [], h1 = [], market = [5, 6, 7], deck = [1, 2, 3, 4], discard = [], bridge = {}, ctrl = {}, scores = [0, 0], scoring = 0 } = {}) => {
  const g = new BridgeGame({ seed: 1 });
  g.hands = [h0.slice().sort((a, b) => a - b), h1.slice().sort((a, b) => a - b)]; g.market = market.slice(); g.deck = deck.slice(); g.discard = discard.slice();
  g.bridge = Array(14).fill(null); for (const [l, p] of Object.entries(bridge)) g.bridge[Number(l)] = p;
  g.ctrl = Array(8).fill(null); for (const [q, p] of Object.entries(ctrl)) g.ctrl[Number(q)] = p;
  g.scores = scores.slice(); g.scoring = scoring; g.current = 0; g.phase = 'play'; g.turn = 0; g.isOver = false; g.winner = null;
  return g;
};
const B = (link, card) => ({ type: 'build', link, card });
const C = (link, card) => ({ type: 'cut', link, card });
const END = (take) => ({ type: 'end', take });
const has = (g, m) => g.legalMoves().some((x) => JSON.stringify(x) === JSON.stringify(m));

// 1. 상수
check('상수', PEAKS.length === 8 && LINKS.length === 14 && DEG.join() === '3,3,3,3,7,3,3,3' && VALUE.reduce((a, b) => a + b, 0) === 10 && HAND === 5 && MARKET === 3);

// 2. 생성자
{
  const g = new BridgeGame({ seed: 5 });
  const cards = []; for (let q = 0; q < 8; q++) for (let i = 0; i < 3; i++) cards.push(q);
  const r5 = mul(5); const d = shuf(cards, r5);
  let head; do { head = Math.floor(r5() * 14); } while (LINKS[head].includes(4));
  const h0 = [d.pop(), d.pop(), d.pop()].sort((a, b) => a - b), h1 = [d.pop(), d.pop(), d.pop()].sort((a, b) => a - b), mk = [d.pop(), d.pop(), d.pop()];
  check('손·시장·덱', g.hands[0].join() === h0.join() && g.hands[1].join() === h1.join() && g.market.join() === mk.join() && g.deck.join() === d.join() && g.deck.length === 15);
  check('도담 시작 다리(바깥 자리)', g.bridge.filter((v) => v !== null).length === 1 && g.bridge[head] === 1 && !LINKS[head].includes(4) && g.headStart === head);
  check('시작 상태', g.ctrl.every((v) => v === null) && g.ctrl.every((v) => v === null) && g.scores.join() === '0,0' && g.scoring === 0 && g.current === 0 && g.phase === 'play' && g.turn === 0 && !g.isOver && g.winner === null && g.discard.length === 0);
  check('같은 시드 = 같은 판', snap(new BridgeGame({ seed: 5 })) === snap(g));
}

// 3. 놓기 합법 수
{
  const g = setup({ h0: [0, 1, 4] });
  const ms = g.legalMoves();
  check('놓기 수 13 + 끝 4', ms.filter((m) => m.type === 'build').length === 13 && ms.filter((m) => m.type === 'end').length === 4 && ms.length === 17);
  check('첫 수 = 다리0 솔봉 카드', JSON.stringify(ms[0]) === JSON.stringify(B(0, 0)) && JSON.stringify(ms[1]) === JSON.stringify(B(0, 1)));
  check('끝 수 순서', JSON.stringify(ms.slice(-4)) === JSON.stringify([END(0), END(1), END(2), END('deck')]));
  const ev = g.play(B(0, 0));
  check('놓기 처리', g.bridge[0] === 0 && g.hands[0].join() === '1,4' && g.discard.join() === '0' && ev.length === 1 && ev[0].type === 'build' && ev[0].link === 0 && ev[0].card === 0 && ev[0].player === 0);
  check('놓아도 차례 유지', g.current === 0 && g.turn === 0 && g.phase === 'play');
  check('이미 놓인 자리 불법', throws(() => g.play(B(0, 1))));
}

// 4. 장악 → 상대 다리 끊김
{
  const g = setup({ h0: [0], bridge: { 0: 0, 2: 1 } });
  const ev = g.play(B(3, 0));
  const cl = ev.find((e) => e.type === 'claim');
  check('장악 이벤트', !!cl && cl.player === 0 && cl.peak === 0 && cl.removed.join() === '2');
  check('장악 결과', g.ctrl[0] === 0 && g.bridge[2] === null && g.bridge[0] === 0 && g.bridge[3] === 0 && g.controlValue(0) === 1);
}

// 5. 연쇄: 상대 장악이 풀림
{
  const g = setup({ h0: [0], bridge: { 0: 0, 2: 1, 9: 1 }, ctrl: { 3: 1 } });
  const ev = g.play(B(3, 0));
  check('연쇄 이벤트 순서', ev.map((e) => e.type).join() === 'build,claim,lose' && ev[2].peak === 3);
  check('연쇄 결과', g.ctrl[0] === 0 && g.ctrl[3] === null && g.bridge[2] === null && g.bridge[9] === 1);
}

// 6. 상대 장악 마을엔 못 놓음
{
  const g = setup({ h0: [0, 3, 4], bridge: { 0: 1, 2: 1 }, ctrl: { 0: 1 } });
  const bs = g.legalMoves().filter((m) => m.type === 'build');
  check('장악 마을 막힘', !bs.some((m) => LINKS[m.link].includes(0)) && throws(() => g.play(B(3, 4))));
  check('다른 자리는 됨', has(g, B(7, 3)) && has(g, B(7, 4)));
}

// 7. 끊기
{
  const g = setup({ h0: [3, 3, 5], bridge: { 7: 1 } });
  check('끊기 수', has(g, C(7, 3)) && !has(g, C(7, 4)) && g.legalMoves().filter((m) => m.type === 'cut').length === 1);
  const ev = g.play(C(7, 3));
  check('끊기 처리', g.bridge[7] === null && g.hands[0].join() === '5' && g.discard.join() === '3,3' && ev[0].type === 'cut' && ev.length === 1);
  const g2 = setup({ h0: [3, 4], bridge: { 7: 1 } });
  check('1장으론 못 끊음', !g2.legalMoves().some((m) => m.type === 'cut') && throws(() => g2.play(C(7, 3))));
  const g3 = setup({ h0: [3, 3], bridge: { 7: 0 } });
  check('내 다리는 못 끊음', !g3.legalMoves().some((m) => m.type === 'cut'));
}

// 8. 끊어서 상대 장악 풀기
{
  const g = setup({ h0: [6, 6], bridge: { 2: 1, 9: 1 }, ctrl: { 3: 1 } });
  const ev = g.play(C(9, 6));
  check('끊기 → 장악 풀림', ev.map((e) => e.type).join() === 'cut,lose' && ev[1].peak === 3 && g.ctrl[3] === null);
}

// 9. 구름봉 장악(7곳 중 4)
{
  const g = setup({ h0: [3], bridge: { 3: 0, 4: 0, 5: 0, 10: 1 } });
  const ev = g.play(B(7, 3));
  const cl = ev.find((e) => e.type === 'claim' && e.peak === 4);
  check('구름봉 장악', !!cl && cl.removed.join() === '10' && g.ctrl[4] === 0 && g.controlValue(0) === 3 && g.bridge[10] === null);
  const g2 = setup({ h0: [4], bridge: { 3: 0, 4: 0 } });
  g2.play(B(5, 4));
  check('3개로는 아직', g2.ctrl[4] === null);
}

// 10. 차례 끝: 시장에서
{
  const g = setup({ h0: [0], market: [5, 6, 7], deck: [1, 2] });
  const ev = g.play(END(1));
  check('시장 가져오기', g.hands[0].join() === '0,6' && g.market.join() === '5,7,2' && g.deck.join() === '1' && ev[0].type === 'take' && ev[0].from === 1 && ev[0].card === 6);
  check('차례 넘김', g.current === 1 && g.turn === 1 && g.phase === 'play' && ev.length === 1);
}

// 11. 차례 끝: 덱에서
{
  const g = setup({ h0: [0], market: [5, 6, 7], deck: [1, 2] });
  const ev = g.play(END('deck'));
  check('덱 가져오기', g.hands[0].join() === '0,2' && g.deck.join() === '1' && g.market.join() === '5,6,7' && ev[0].from === 'deck' && ev[0].card === 2 && g.current === 1);
}

// 12. 손 6장 → 버리기
{
  const g = setup({ h0: [0, 0, 1, 4, 7], market: [5, 6, 7], deck: [1, 2] });
  g.play(END(0));
  check('버리기 단계', g.phase === 'discard' && g.current === 0 && g.turn === 0 && g.hands[0].length === 6);
  check('버리기 수', JSON.stringify(g.legalMoves()) === JSON.stringify([0, 1, 4, 5, 7].map((c) => ({ type: 'discard', card: c }))));
  check('버리기 단계엔 놓기·끝 불법', throws(() => g.play(B(0, 0))) && throws(() => g.play(END(0))));
  const ev = g.play({ type: 'discard', card: 0 });
  check('버리기 처리', g.hands[0].join() === '0,1,4,5,7' && g.discard.join() === '0' && ev[0].type === 'discard' && g.phase === 'play' && g.current === 1 && g.turn === 1);
}

// 13. 덱이 비면 점수 계산 1
{
  const g = setup({ h0: [0, 1], market: [7, 7, 6], deck: [3], discard: [0, 1, 2, 5, 5], bridge: { 3: 0, 4: 0, 5: 0, 7: 0, 9: 1, 13: 1 }, ctrl: { 4: 0, 6: 1 } });
  const ev = g.play(END('deck'));
  const sc = ev.find((e) => e.type === 'score');
  check('점수 1', !!sc && sc.round === 1 && sc.gain.join() === '3,1' && sc.scores.join() === '3,1' && g.scores.join() === '3,1' && g.scoring === 1);
  const rs = ev.find((e) => e.type === 'reshuffle');
  check('다시 섞기', !!rs && rs.n === 5 && g.deck.length === 5 && g.discard.length === 0 && [...g.deck].sort().join() === '0,1,2,5,5' && g.market.join() === '7,7,6');
  check('점수 뒤 차례 넘김', g.current === 1 && g.turn === 1 && !g.isOver && ev.map((e) => e.type).join() === 'take,score,reshuffle');
}

// 14. 세 번째 점수 → 끝
{
  const g = setup({ h0: [0, 1], market: [7, 7, 6], deck: [3], discard: [0, 1], bridge: { 3: 0, 4: 0, 5: 0, 7: 0, 9: 1, 13: 1 }, ctrl: { 4: 0, 6: 1 }, scores: [10, 4], scoring: 2 });
  const ev = g.play(END('deck'));
  check('마지막 점수 ×3', g.scores.join() === '19,7' && g.scoring === 3 && ev.find((e) => e.type === 'score').gain.join() === '9,3');
  check('게임 끝', g.isOver && g.winner === 0 && ev[ev.length - 1].type === 'gameOver' && ev[ev.length - 1].winner === 0 && g.current === 0 && g.turn === 0 && g.legalMoves().length === 0);
  check('끝난 뒤 불법', throws(() => g.play(END(0))));
}

// 15. 동점 처리
{
  const g = setup({ h0: [0], market: [7, 7, 6], deck: [3], ctrl: { 4: 0, 6: 1 }, scores: [4, 10], scoring: 2 });
  g.play(END('deck'));
  check('동점 → 장악 값 큰 쪽', g.scores.join() === '13,13' && g.winner === 0);
  const g2 = setup({ h0: [0], market: [7, 7, 6], deck: [3], scores: [6, 6], scoring: 2 });
  g2.play(END('deck'));
  check('완전 동점 → 도담', g2.scores.join() === '6,6' && g2.winner === 1);
}

// 16. 버린 카드가 없으면 점수가 이어짐
{
  const g = setup({ h0: [0], market: [7, 7, 6], deck: [3], ctrl: { 4: 0, 6: 1 } });
  const ev = g.play(END('deck'));
  check('연속 점수 3번', ev.filter((e) => e.type === 'score').length === 3 && g.scores.join() === '18,6' && g.isOver && g.winner === 0);
}

// 17. 시장 가져오다 덱이 빔
{
  const g = setup({ h0: [0], market: [5, 6, 7], deck: [2], discard: [1, 1] });
  const ev = g.play(END(0));
  check('시장 + 마지막 덱', g.market.join() === '6,7,2' && g.scoring === 1 && g.deck.length === 2 && ev.find((e) => e.type === 'reshuffle').n === 2);
}

// 18. 시장이 모자라면 새 덱에서 채움
{
  const g = setup({ h0: [0], market: [5, 6], deck: [2], discard: [1, 1, 3] });
  g.play(END('deck'));
  check('시장 채우기', g.market.length === 3 && g.market.slice(0, 2).join() === '5,6' && g.deck.length === 2);
}

// 19. 불법 수
{
  const g = setup({ h0: [0, 1], bridge: { 0: 1 } });
  const s0 = snap(g);
  check('불법 수는 상태 그대로', throws(() => g.play(null)) && throws(() => g.play(B(2, 3))) && throws(() => g.play(B(0, 0))) && throws(() => g.play(C(0, 0))) &&
    throws(() => g.play(END(3))) && throws(() => g.play({ type: 'discard', card: 0 })) && throws(() => g.play({ type: 'nope' })) && snap(g) === s0);
}

// 20. clone
{
  const g = setup({ h0: [0, 1], bridge: { 7: 1 } });
  const c = g.clone();
  c.play(B(0, 0));
  check('clone 독립', g.bridge[0] === null && g.hands[0].length === 2 && c.bridge[0] === 0 && snap(g.clone()) === snap(g));
}

// 21. 무작위 대국 불변식
let inv = 0, games = 0, turns = 0;
const wins = [0, 0];
const bad = (msg) => { inv++; if (inv <= 8) console.log('  ✗ 불변식: ' + msg); };
const rng = mul(2323);
for (let n = 0; n < 300; n++) {
  const g = new BridgeGame({ seed: 700 + n });
  const log = [];
  let steps = 0, prev = [0, 0];
  while (!g.isOver && steps < 3000) {
    const ms = g.legalMoves();
    if (!ms.length) { bad('끝나지 않았는데 수 없음'); break; }
    // 무작위지만 끝내기는 덜 고르게(행동을 더 해 보게)
    const acts = ms.filter((m) => m.type !== 'end');
    const m = acts.length && rng() < 0.7 ? acts[Math.floor(rng() * acts.length)] : ms[Math.floor(rng() * ms.length)];
    if (n % 30 === 0) { const s = snap(g); if (!throws(() => g.play(B(99, 0))) || s !== snap(g)) bad('불법 수가 상태를 바꿈'); }
    g.play(m); log.push(m); steps++;
    const all = [...g.hands[0], ...g.hands[1], ...g.market, ...g.deck, ...g.discard];
    if (all.length !== 24) bad('카드 수 ' + all.length);
    for (let q = 0; q < 8; q++) if (all.filter((c) => c === q).length !== 3) { bad('마을 카드 수'); break; }
    if (g.phase === 'play' && g.hands.some((h) => h.length > HAND)) bad('손 5장 초과');
    if (g.market.length > 3) bad('시장 3장 초과');
    if (!g.isOver && g.phase === 'play' && !g.deck.length) bad('진행 중 덱 빔'); // 버리기 단계는 점수 계산 직전이라 빌 수 있음
    for (let q = 0; q < 8; q++) {
      const c = [0, 0]; LINKS.forEach((l, i) => { if (l.includes(q) && g.bridge[i] !== null) c[g.bridge[i]]++; });
      const o = c[0] * 2 > DEG[q] ? 0 : c[1] * 2 > DEG[q] ? 1 : null;
      if (o !== g.ctrl[q]) bad('장악 불일치');
      if (o !== null && c[1 - o]) bad('장악 마을에 상대 다리');
    }
    if (g.scores[0] < prev[0] || g.scores[1] < prev[1]) bad('점수 감소');
    prev = g.scores.slice();
    if (g.scoring > 3) bad('점수 4번');
  }
  games++;
  if (!g.isOver) { bad('끝나지 않음'); continue; }
  if (g.scoring !== 3) bad('점수 3번 아님');
  turns += g.turn;
  wins[g.winner]++;
  const r = new BridgeGame({ seed: 700 + n });
  for (const m of log) r.play(m);
  if (snap(r) !== snap(g)) bad('재현 불일치');
}

console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 승리 ${wins.join(' / ')}, 평균 ${(turns / games).toFixed(1)}차례`);
console.log(`• 불변식 실패 건수: ${inv}건 → ${inv ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !inv;
console.log(`BRIDGE EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${inv} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
