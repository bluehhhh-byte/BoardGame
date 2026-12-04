// 안개의 다이묘 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/daimyo-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { DaimyoGame, PROV, ROADS, NB, ROUNDS, SUPPLY, GRAY, HOME } = require('../daimyo/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ o: g.owner, t: g.troops, c: g.castle, g: g.gold, r: g.reserve, w: g.well, rd: g.round, ph: g.phase, cu: g.current, pl: g.plans, s: g.scores, x: g.isOver, wn: g.winners, z: g._rngState });
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const mul = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const P = (orders) => ({ type: 'plan', orders });
/** 우물 뽑기를 정해 둔 결과로 바꿈: draws = [[색들], ...] 차례대로. 우물에서 그 토큰들을 빼고 반환 */
const rig = (g, draws) => {
  const q = draws.slice();
  g._drawWell = function (k) {
    const want = q.shift();
    if (!want || want.length !== k) throw new Error('rig 길이 불일치 ' + k);
    const w = this.well.slice();
    for (const c of want) { const i = w.indexOf(c); if (i < 0) throw new Error('rig: 우물에 없음 ' + c); w.splice(i, 1); }
    this.well = w;
    return want.slice();
  };
};
/** 0~2는 빈 계획, 좌석 3까지 돌려 처리 */
const runRound = (g, plans) => { let ev = []; for (let p = 0; p < 4; p++) ev = g.play(P(plans[p] || [])); return ev; };
const total = (g, p) => g.troops.reduce((s, t, i) => s + (g.owner[i] === p ? t : 0), 0) + g.well.filter((c) => c === p).length + g.reserve[p];

// 1. 지도
check('구니 18·길 35', PROV.length === 18 && ROADS.length === 35);
check('이웃 대칭', NB.every((ns, i) => ns.every((j) => NB[j].includes(i))));
check('지방 크기 4/5/5/4', [0, 1, 2, 3].map((r) => PROV.filter((p) => p.region === r).length).join() === '4,5,5,4');
{ // 연결성
  const seen = new Set([0]), st = [0]; while (st.length) { const x = st.pop(); for (const y of NB[x]) if (!seen.has(y)) { seen.add(y); st.push(y); } }
  check('지도 연결', seen.size === 18);
}

// 2. 시작
{
  const g = new DaimyoGame({ seed: 3 });
  check('시작 구니', HOME.every((ps, p) => ps.every((i) => g.owner[i] === p)) && [3, 6, 8, 11, 13, 15].every((i) => g.owner[i] === null));
  check('시작 병력·금·우물(운곡 낭인 1)', g.troops.every((t, i) => t === (i === 3 ? 1 : 2)) && g.gold.join() === '4,4,4,4' && g.reserve.join() === '19,19,19,19' && g.well.length === 5 && g.well.every((c) => c === GRAY));
  check('시작 진행', g.round === 1 && g.phase === 'plan' && g.current === 0 && g.scores.join() === '0,0,0,0' && !g.isOver);
  check('같은 시드 = 같은 판', snap(new DaimyoGame({ seed: 3 })) === snap(g));
  check('보존 25', [0, 1, 2, 3].every((p) => total(g, p) === SUPPLY));
}

// 3. 계획 합법성
{
  const g = new DaimyoGame({ seed: 1 });
  check('빈 계획 합법', g.planErrors(0, []).length === 0);
  check('4개 합법', g.planErrors(0, [{ prov: 9, kind: 'tax' }, { prov: 10, kind: 'march', to: 11, n: 1 }, { prov: 12, kind: 'march', to: 13, n: 3 }]).length === 0);
  check('남의 구니 불법', g.planErrors(0, [{ prov: 0, kind: 'tax' }]).length > 0);
  check('같은 구니 둘 불법', g.planErrors(0, [{ prov: 9, kind: 'tax' }, { prov: 9, kind: 'recruit' }]).length > 0);
  check('징세 둘 불법', g.planErrors(0, [{ prov: 9, kind: 'tax' }, { prov: 10, kind: 'tax' }]).length > 0);
  check('이웃 아닌 진군 불법', g.planErrors(0, [{ prov: 9, kind: 'march', to: 12, n: 1 }]).length > 0);
  check('병력 0 진군 불법', g.planErrors(0, [{ prov: 9, kind: 'march', to: 10, n: 0 }]).length > 0);
  check('5개 불법', g.planErrors(0, [1, 2, 3, 4, 5].map(() => ({ prov: 9, kind: 'tax' }))).length > 0);
  const s0 = snap(g);
  check('불법 계획 throw·상태 그대로', throws(() => g.play(P([{ prov: 0, kind: 'tax' }]))) && throws(() => g.play(null)) && throws(() => g.play({ type: 'x' })) && snap(g) === s0);
  const ev = g.play(P([{ prov: 9, kind: 'tax', extra: 1 }]));
  check('계획 제출', ev[0].type === 'planned' && g.current === 1 && JSON.stringify(g.plans[0]) === '[{"prov":9,"kind":"tax"}]');
}

// 4. 징세·징병·축성
{
  const g = new DaimyoGame({ seed: 1 });
  const ev = runRound(g, [[{ prov: 9, kind: 'tax' }, { prov: 10, kind: 'recruit' }, { prov: 12, kind: 'build' }]]);
  check('reveal 먼저', ev[0].type === 'reveal' && ev[0].plans[0].length === 3);
  check('징세 +2', g.gold[0] === 6 - 3 && ev.some((e) => e.type === 'tax' && e.gain === 2));
  check('징병 +2', g.troops[10] === 4 && g.reserve[0] === 17);
  check('축성 (징세 뒤라 금 6 → 3)', g.castle[12] && ev.some((e) => e.type === 'build' && e.prov === 12));
  check('다음 라운드', g.round === 2 && g.current === 0 && g.plans.every((x) => x === null));
  const g2 = new DaimyoGame({ seed: 1 });
  g2.gold[0] = 2;
  runRound(g2, [[{ prov: 12, kind: 'build' }]]);
  check('금 모자라면 축성 무시', !g2.castle[12] && g2.gold[0] === 2);
  const g3 = new DaimyoGame({ seed: 1 }); g3.castle[9] = true;
  runRound(g3, [[{ prov: 9, kind: 'tax' }]]);
  check('성 있는 구니 징세 +3', g3.gold[0] === 7);
  const g4 = new DaimyoGame({ seed: 1 }); g4.reserve[0] = 1; g4.troops[9] = 20;
  runRound(g4, [[{ prov: 10, kind: 'recruit' }]]);
  check('남은 병력만큼만 징병', g4.troops[10] === 3 && g4.reserve[0] === 0);
}

// 5. 이동
{
  const g = new DaimyoGame({ seed: 1 });
  const ev = runRound(g, [[{ prov: 9, kind: 'march', to: 10, n: 5 }]]);
  check('내 구니로 이동(최대 병력−1)', g.troops[9] === 1 && g.troops[10] === 3 && ev.some((e) => e.type === 'move' && e.n === 1));
}

// 6. 중립 공격 승리
{
  const g = new DaimyoGame({ seed: 1 }); g.troops[10] = 5;
  rig(g, [[0, 0, 0, 0, GRAY, GRAY]]); // 4 공격 + 2 낭인 = 6개 꺼냄: A=4, D=2
  const ev = runRound(g, [[{ prov: 10, kind: 'march', to: 11, n: 4 }]]);
  const b = ev.find((e) => e.type === 'battle');
  check('전투 이벤트', !!b && b.defender === null && b.m === 2 && b.drawn.A === 4 && b.drawn.Dtok === 2 && b.win && b.survivors === 2);
  check('중립 점령', g.owner[11] === 0 && g.troops[11] === 2 && g.troops[10] === 1 && g.reserve[0] === 21 && g.well.length === 5);
}

// 7. 성 보너스로 방어 승리 + 우물에 남는 토큰
{
  const g = new DaimyoGame({ seed: 1 });
  g.owner[11] = 1; g.troops[11] = 2; g.castle[11] = true; g.reserve[1] = 17; g.troops[10] = 5; g.reserve[0] = 16;
  rig(g, [[0, 0, 1, GRAY, GRAY]]); // 공격 3 + 방어 2 = 5개 꺼냄: A=2, Dtok=1(+2)=3
  const ev = runRound(g, [[{ prov: 10, kind: 'march', to: 11, n: 3 }]]);
  const b = ev.find((e) => e.type === 'battle');
  check('성 방어 승리', !!b && !b.win && b.drawn.bonus === 2 && b.survivors === 1 && g.owner[11] === 1 && g.troops[11] === 1);
  check('남은 토큰은 우물에', g.well.filter((c) => c === 0).length === 1 && g.well.filter((c) => c === 1).length === 1 && g.well.filter((c) => c === GRAY).length === 3);
  check('꺼낸 공격 병력은 남은 병력으로', g.reserve[0] === 18 && g.troops[10] === 2);
  check('보존', [0, 1].every((p) => total(g, p) === SUPPLY));
}

// 8. 꺼낸 다른 색은 주인에게
{
  const g = new DaimyoGame({ seed: 1 });
  g.well.push(2, 2); g.reserve[2] = 17;
  g.troops[10] = 3;
  rig(g, [[0, 2, GRAY, GRAY]]); // 공격 2 + 낭인 2 = 4개: A=1, Dtok=2 → 방어 승리
  const ev = runRound(g, [[{ prov: 10, kind: 'march', to: 11, n: 2 }]]);
  const b = ev.find((e) => e.type === 'battle');
  check('제3자 토큰 귀환', !b.win && g.reserve[2] === 18 && g.owner[11] === null && g.troops[11] === 1);
}

// 9. 진군 취소
{
  const g = new DaimyoGame({ seed: 1 });
  g.troops[9] = 1;
  const ev = runRound(g, [[{ prov: 9, kind: 'march', to: 10, n: 1 }]]);
  check('병력 1이면 취소', ev.some((e) => e.type === 'cancel' && e.prov === 9) && g.troops[9] === 1);
}

// 10. 진군 순서와 먼저 빼앗긴 구니
{
  const g = new DaimyoGame({ seed: 1 });
  g.scores = [5, 0, 9, 9]; g.tiebreak = [0, 1, 2, 3];
  check('진군 순서', g.marchOrder().join() === '1,0,2,3');
  g.tiebreak = [3, 2, 1, 0];
  check('동률은 제비뽑기 순', g.marchOrder().join() === '1,0,3,2');
  g.tiebreak = [0, 1, 2, 3];
  // 다케루(1)가 먼저 운곡(3, 중립)→ 대신 내 구니를 공격하게 세팅: 서산(9)은 설봉(0)과 이웃
  g.troops[0] = 6; g.reserve[1] = 15;
  rig(g, [[1, 1, 1, 1, 0, 0]]); // 다케루 4 + 내 방어 2 → A=4, D=2 → 점령
  const ev = runRound(g, [[{ prov: 9, kind: 'march', to: 10, n: 1 }], [{ prov: 0, kind: 'march', to: 9, n: 4 }]]);
  check('먼저 빼앗기면 내 진군 취소', g.owner[9] === 1 && ev.some((e) => e.type === 'cancel' && e.player === 0 && e.prov === 9));
  check('빼앗긴 쪽 병력 귀환', g.reserve[0] === 21 && total(g, 0) === SUPPLY && total(g, 1) === SUPPLY);
}

// 10b. 제비뽑기는 계절마다 새로, 순열, 복제됨
{
  const g = new DaimyoGame({ seed: 7 });
  const perm = (t) => Array.isArray(t) && t.slice().sort().join() === '0,1,2,3';
  const seen = new Set([g.tiebreak.join()]);
  let ok = perm(g.tiebreak);
  for (let r = 0; r < 5; r++) { runRound(g, []); ok = ok && perm(g.tiebreak); seen.add(g.tiebreak.join()); }
  check('제비뽑기 순열·계절마다 바뀜', ok && seen.size > 1);
  const c = g.clone(); c.tiebreak[0] = 9;
  check('제비뽑기 복제 독립', g.tiebreak[0] !== 9 && perm(g.clone().tiebreak));
  check('같은 시드 같은 제비', new DaimyoGame({ seed: 7 }).tiebreak.join() === new DaimyoGame({ seed: 7 }).tiebreak.join());
}

// 11. 점수
{
  const g = new DaimyoGame({ seed: 1 });
  g.castle[9] = true;
  runRound(g, []); runRound(g, []);
  const ev = runRound(g, []);
  const sc = ev.find((e) => e.type === 'score');
  // 나: 구니 3 + 성 1 + 서 지방 1위(3, 중립 제외) = 7. 북: 다케루 3 + 3 = 6, 동 세이란 6, 남 하야테 6
  check('3라운드 점수', !!sc && sc.round === 3 && sc.gain.join() === '7,6,6,6' && g.scores.join() === '7,6,6,6');
  check('우물 비움', ev.some((e) => e.type === 'flush') && g.well.length === 5 && g.well.every((c) => c === GRAY) && g.round === 4);
  const g2 = new DaimyoGame({ seed: 1 });
  g2.owner[11] = 1; g2.owner[13] = 1; g2.owner[3] = 0; // 서: 나 3, 다케루 2 / 북: 다케루 3, 나 1
  g2.owner[10] = 1; // 서: 나 2, 다케루 3 → 다케루 1위
  runRound(g2, []); runRound(g2, []);
  const sc2 = runRound(g2, []).find((e) => e.type === 'score');
  check('지방 1위 판정', sc2.gain[0] === 3 && sc2.gain[1] === 6 + 3 + 3);
  const g3 = new DaimyoGame({ seed: 1 });
  g3.owner[11] = 1; g3.owner[13] = 1; g3.owner[10] = 1; g3.owner[9] = 1; g3.owner[3] = 0; g3.owner[6] = 0; g3.owner[8] = 0;
  // 서: 다케루 4, 나 1(12) / 동: 세이란 3, 나 2 / 북: 다케루 3, 나 1
  g3.owner[4] = 0; // 동: 나 3, 세이란 2 → 나 1위
  runRound(g3, []); runRound(g3, []);
  const sc3 = runRound(g3, []).find((e) => e.type === 'score');
  check('동률 없는 지방 보너스', sc3.gain[0] === 5 + 3 && sc3.gain[2] === 2);
  const g4 = new DaimyoGame({ seed: 1 });
  g4.owner[13] = 1; g4.owner[11] = 1; g4.owner[3] = 0; g4.owner[12] = 1; // 서: 나 9·10 =2, 다케루 11·12·13 =3 → 다케루
  g4.owner[11] = 0; // 서: 나 9·10·11 = 3, 다케루 12·13 = 2 ... 다시 동률 만들기
  g4.owner[9] = 1; // 서: 나 10·11 = 2, 다케루 9·12·13 = 3
  g4.owner[13] = null; // 서: 나 2, 다케루 2 → 동률 +1씩
  runRound(g4, []); runRound(g4, []);
  const sc4 = runRound(g4, []).find((e) => e.type === 'score');
  // 나: 구니 10,11,3 = 3 + 서 동률 1 = 4. 다케루: 0,1,2,9,12 = 5 + 북 3(나 1, 다케루 3) + 서 동률 1 = 9
  check('동률 지방 +1씩', sc4.gain[0] === 4 && sc4.gain[1] === 9);
}

// 12. 끝
{
  const g = new DaimyoGame({ seed: 1 });
  let ev = [];
  for (let r = 0; r < ROUNDS; r++) ev = runRound(g, []);
  const go = ev.find((e) => e.type === 'gameOver');
  check('6라운드 끝', g.isOver && g.phase === 'over' && !!go && g.scores.join() === '12,12,12,12' && g.winners.join() === '0,1,2,3');
  check('끝난 뒤 불법', throws(() => g.play(P([]))));
}

// 13. clone
{
  const g = new DaimyoGame({ seed: 1 });
  g.play(P([{ prov: 9, kind: 'tax' }]));
  const c = g.clone();
  check('clone 같음', snap(c) === snap(g));
  c.play(P([]));
  check('clone 독립', g.current === 1 && c.current === 2);
}

// 14. 무작위 대국 불변식
let inv = 0, games = 0;
const wins = [0, 0, 0, 0];
const bad = (msg) => { inv++; if (inv <= 8) console.log('  ✗ 불변식: ' + msg); };
const rng = mul(2424);
const randomPlan = (g, p) => {
  const mine = g.owner.map((o, i) => (o === p ? i : -1)).filter((i) => i >= 0);
  const kinds = ['tax', 'recruit', 'march', 'march', 'build'];
  const orders = [];
  for (const i of mine.sort(() => rng() - 0.5)) {
    if (orders.length >= 4 || !kinds.length || rng() < 0.2) continue;
    const kind = kinds.splice(Math.floor(rng() * kinds.length), 1)[0];
    if (kind === 'march') orders.push({ prov: i, kind, to: NB[i][Math.floor(rng() * NB[i].length)], n: 1 + Math.floor(rng() * 6) });
    else orders.push({ prov: i, kind });
  }
  return orders;
};
for (let n = 0; n < 300; n++) {
  const g = new DaimyoGame({ seed: 500 + n });
  const log = [];
  while (!g.isOver) {
    const orders = randomPlan(g, g.current);
    if (g.planErrors(g.current, orders).length) { bad('무작위 계획이 불법: ' + g.planErrors(g.current, orders)); break; }
    if (n % 30 === 0) { const s = snap(g); if (!throws(() => g.play(P([{ prov: 99, kind: 'tax' }]))) || s !== snap(g)) bad('불법 수가 상태를 바꿈'); }
    g.play(P(orders)); log.push(orders);
    for (let p = 0; p < 4; p++) if (total(g, p) !== SUPPLY) { bad('병력 보존 ' + p + ' = ' + total(g, p)); break; }
    if (g.troops.some((t) => t < 0) || g.reserve.some((t) => t < 0) || g.gold.some((t) => t < 0)) bad('음수');
    if (g.owner.some((o, i) => o === null && g.troops[i] > 2 + 5)) bad('낭인 과다');
    if (g.castle.some((c, i) => c && g.owner[i] === null)) bad('중립 구니에 성');
  }
  games++;
  if (!g.isOver || g.round !== ROUNDS) { bad('끝나지 않음'); continue; }
  for (const w of g.winners) wins[w]++;
  const r = new DaimyoGame({ seed: 500 + n });
  for (const o of log) r.play(P(o));
  if (snap(r) !== snap(g)) bad('재현 불일치');
}

console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 승리(공동 포함) ${wins.join(' / ')}`);
console.log(`• 불변식 실패 건수: ${inv}건 → ${inv ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !inv;
console.log(`DAIMYO EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${inv} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
