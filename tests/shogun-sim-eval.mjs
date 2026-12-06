// #24 쇼군 엔진 검증(3~5인·거점 고르기 포함): 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/shogun-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../shogun/js/engine.js');
const { DaimyoGame, PROV, ROADS, NB, REGIONS, KINDS, ROUNDS, SUPPLY, GRAY, HOME, CAPITAL, TOWER_BASE } = E;

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ o: g.owner, t: g.troops, c: g.castle, g: g.gold, r: g.reserve, w: g.well, rd: g.round, ph: g.phase, cu: g.current, pl: g.plans, s: g.scores, x: g.isOver, wn: g.winners, tb: g.tiebreak, z: g._rngState, ev: g.event, bd: g.bids, ed: g.edictOf, tu: g.turn });
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const mul = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const P = (orders) => ({ type: 'plan', orders });
const id = (n) => { const i = PROV.findIndex((p) => p.name === n); if (i < 0) throw new Error('없음 ' + n); return i; };
/** 탑 뽑기를 정해 둔 결과로: draws = [[색들], ...] 차례대로 */
const rig = (g, draws) => {
  const q = draws.slice();
  g._drawWell = function (k) {
    const want = q.shift();
    if (!want || want.length !== k) throw new Error('rig 길이 불일치 ' + k);
    const w = this.well.slice();
    for (const c of want) { const i = w.indexOf(c); if (i < 0) throw new Error('rig: 탑에 없음 ' + c); w.splice(i, 1); }
    this.well = w;
    return want.slice();
  };
};
const fixOrder = (g, kinds) => { g._kindOrder = () => kinds.slice(); g.kindOrder = kinds.slice(); };
// 규칙 픽스처용: 공매·칙령을 건너뛰고(효과 없는 상태) 계획 단계로. turn = 이번 계절 차례.
const toPlan = (g, turn) => { if (g.phase !== 'bid') return g; g.phase = 'plan'; g.current = 0; g.edictOf = Array(g.n).fill(null); if (turn) g.turn = turn.slice(); return g; };
const runRound = (g, plans, turn) => { toPlan(g, turn); let ev = []; for (let p = 0; p < g.n; p++) ev = g.play(P(plans[p] || [])); return ev; };
const total = (g, p) => g.troops.reduce((s, t, i) => s + (g.owner[i] === p ? t : 0), 0) + g.well.filter((c) => c === p).length + g.reserve[p];
// 규칙 픽스처는 대칭 시작(구니마다 3, 성 없음)에서 본다. 실제 비대칭 시작은 '2. 시작'에서 따로 검사.
const fresh = (seed = 1) => {
  const g = new DaimyoGame({ seed, events: false }); g.tiebreak = [0, 1, 2, 3]; g.turn = [0, 1, 2, 3];
  HOME.forEach((ps) => ps.forEach((i) => { g.troops[i] = 3; })); g.castle.fill(false); g.reserve = [21, 21, 21, 21];
  return toPlan(g);
};

const OWARI = id('오와리'), MINO = id('미노'), MIKAWA = id('미카와'), OMI = id('오미'), ISE = id('이세'), TOTOMI = id('도토미'), YAMASHIRO = id('야마시로');
const ECHIGO = id('에치고'), ETCHU = id('엣추'), KAGA = id('가가'), ECHIZEN = id('에치젠'), SHINANO = id('시나노');

// 1. 지도
check('구니 38·지방 7', PROV.length === 38 && REGIONS.length === 7);
check('이웃 대칭·자기 자신 없음', NB.every((ns, i) => !ns.includes(i) && ns.every((j) => NB[j].includes(i))));
check('길 중복 없음', new Set(ROADS.map((r) => r.join())).size === ROADS.length && ROADS.every(([a, b]) => a < b));
{
  const seen = new Set([0]), st = [0]; while (st.length) { const x = st.pop(); for (const y of NB[x]) if (!seen.has(y)) { seen.add(y); st.push(y); } }
  check('지도 연결', seen.size === PROV.length);
}
check('지방 크기 6/4/7/7/4/7/3', REGIONS.map((_, r) => PROV.filter((p) => p.region === r).length).join() === '6,4,7,7,4,7,3');
check('오와리·미노 이웃, 오와리·미카와 이웃', NB[OWARI].includes(MINO) && NB[OWARI].includes(MIKAWA));
check('해협: 나가토–지쿠젠, 사누키–비젠', NB[id('나가토')].includes(id('지쿠젠')) && NB[id('사누키')].includes(id('비젠')));
check('시작 구니 12곳 서로 다름', new Set(HOME.flat()).size === 12);
check('지도 데이터에 출처·라이선스', /CC BY-SA 4\.0/.test(require('node:fs').readFileSync(new URL('../shogun/js/map-data.js', import.meta.url), 'utf8').slice(0, 600)));

// 2. 시작
{
  const g = new DaimyoGame({ seed: 3, events: false });
  check('시작 구니·병력(오다 3·2·3, 시마즈 4·4·4)', HOME.every((ps, p) => ps.every((i, k) => g.owner[i] === p && g.troops[i] === E.START_TROOPS[p][k])) &&
    g.troops[MINO] === 2 && HOME[3].every((i) => g.troops[i] === 4) && HOME[1].every((i) => g.troops[i] === 3));
  check('시작 성: 사쓰마만', g.castle.filter(Boolean).length === 1 && g.castle[id('사쓰마')]);
  check('중립 26곳 낭인 1, 야마시로도 1', g.owner.filter((o) => o === null).length === 26 && g.troops[CAPITAL] === 1 && CAPITAL === YAMASHIRO &&
    g.owner.every((o, i) => o !== null || i === CAPITAL || g.troops[i] === 1));
  check('금 4·남은 병력 22/21/21/18·탑 낭인 7', g.gold.join() === '4,4,4,4' && g.reserve.join() === '22,21,21,18' && g.well.length === TOWER_BASE && g.well.every((c) => c === GRAY));
  check('시작 진행: 칙령 공매부터', g.round === 1 && g.phase === 'bid' && g.current === 0 && g.scores.join() === '0,0,0,0' && !g.isOver);
  check('같은 시드 = 같은 판', snap(new DaimyoGame({ seed: 3, events: false })) === snap(g));
  check('보존 30', [0, 1, 2, 3].every((p) => total(g, p) === SUPPLY));
}

// 3. 계획 합법성
{
  const g = fresh();
  const five = [{ prov: OWARI, kind: 'tax' }, { prov: MINO, kind: 'march', to: OMI, n: 2 }, { prov: MIKAWA, kind: 'march', to: TOTOMI, n: 1 }];
  check('빈 계획 합법', g.planErrors(0, []).length === 0);
  check('진군 2장 합법', g.planErrors(0, five).length === 0);
  check('남의 구니 불법', g.planErrors(0, [{ prov: ECHIGO, kind: 'tax' }]).length > 0);
  check('같은 구니 둘 불법', g.planErrors(0, [{ prov: OWARI, kind: 'tax' }, { prov: OWARI, kind: 'recruit' }]).length > 0);
  check('징세 둘 불법', g.planErrors(0, [{ prov: OWARI, kind: 'tax' }, { prov: MINO, kind: 'tax' }]).length > 0);
  check('진군 셋 불법', g.planErrors(0, [OWARI, MINO, MIKAWA].map((p) => ({ prov: p, kind: 'march', to: NB[p][0], n: 1 }))).length > 0);
  check('이웃 아닌 진군 불법', g.planErrors(0, [{ prov: OWARI, kind: 'march', to: ECHIGO, n: 1 }]).length > 0);
  check('병력 0 불법', g.planErrors(0, [{ prov: OWARI, kind: 'march', to: MINO, n: 0 }]).length > 0);
  check('6장 불법', g.planErrors(0, Array(6).fill({ prov: OWARI, kind: 'tax' })).length > 0);
  const s0 = snap(g);
  check('불법 계획 play 예외·상태 그대로', throws(() => g.play(P([{ prov: ECHIGO, kind: 'tax' }]))) && snap(g) === s0);
  check('잘못된 move 예외', throws(() => g.play({ type: 'x' })) && throws(() => g.play(null)));
  const ev = g.play(P(five));
  check('제출 → planned, 다음 좌석', ev.length === 1 && ev[0].type === 'planned' && g.current === 1 && g.plans[0].length === 3);
}

// 4. 행동 순서 이벤트
{
  const g = fresh(5);
  const ev = runRound(g, [[{ prov: OWARI, kind: 'tax' }, { prov: MINO, kind: 'recruit' }]]);
  const ord = ev.find((e) => e.type === 'order');
  check('order 이벤트: 4종 순열', ord && ord.kinds.slice().sort().join() === KINDS.slice().sort().join());
  const cards = ev.filter((e) => e.type === 'card').map((e) => e.kind);
  check('card 이벤트가 order 순서대로', cards.join() === ord.kinds.join());
  const pos = (t) => ev.findIndex((e) => e.type === t), cardPos = (k) => ev.findIndex((e) => e.type === 'card' && e.kind === k);
  check('징세 이벤트는 징세 카드 뒤', pos('tax') > cardPos('tax') && ord.kinds.every((k) => k === 'tax' || cardPos(k) < cardPos('tax') || cardPos(k) > pos('tax')));
  check('lastOrder 기록', g.lastOrder && g.lastOrder.join() === ord.kinds.join());
  // 여러 판에서 순서가 고르게 바뀌는지
  const firsts = new Set(); for (let s = 0; s < 40; s++) { const h = new DaimyoGame({ seed: s }); const e2 = runRound(h, []); firsts.add(e2.find((e) => e.type === 'order').kinds[0]); }
  check('첫 행동이 판마다 달라짐', firsts.size === 4);
}

// 5. 순서의 묘미: 축성이 징세보다 먼저면 금 부족
{
  const g = fresh(); g.gold[0] = 1;
  fixOrder(g, ['build', 'tax', 'recruit', 'march']);
  const ev = runRound(g, [[{ prov: OWARI, kind: 'build' }, { prov: MIKAWA, kind: 'tax' }]]); // 미카와: 다른 가문과 안 닿아 교역 없음
  check('축성 먼저 → 금 부족 취소', !g.castle[OWARI] && ev.some((e) => e.type === 'cancel' && e.kind === 'build') && g.gold[0] === 3);
  const h = fresh(); h.gold[0] = 1;
  fixOrder(h, ['tax', 'build', 'recruit', 'march']);
  runRound(h, [[{ prov: OWARI, kind: 'build' }, { prov: MIKAWA, kind: 'tax' }]]);
  check('징세 먼저 → 축성 성공', h.castle[OWARI] && h.gold[0] === 0);
  const k = fresh(); k.castle[OWARI] = true;
  fixOrder(k, ['tax', 'recruit', 'march', 'build']);
  runRound(k, [[{ prov: OWARI, kind: 'tax' }]]);
  check('성 있는 구니 징세 +3', k.gold[0] === 7);
}

// 6. 진군이 징병보다 먼저면 보충 전 병력으로 싸움 / 징병 먼저면 더 많이
{
  const g = fresh();
  fixOrder(g, ['march', 'recruit', 'tax', 'build']);
  const ev = runRound(g, [[{ prov: OWARI, kind: 'recruit' }, { prov: MINO, kind: 'move' }].slice(0, 1).concat([{ prov: OWARI === 0 ? MINO : MINO, kind: 'march', to: OMI, n: 9 }])]);
  const b = ev.find((e) => e.type === 'battle');
  check('진군 먼저: 병력 3 → 2명 출병', b && b.n === 2);
  const h = fresh(); rig(h, [[0, 0, 0, 0, GRAY]]);
  fixOrder(h, ['recruit', 'march', 'tax', 'build']);
  const ev2 = runRound(h, [[{ prov: MINO, kind: 'recruit' }, { prov: OWARI, kind: 'march', to: MINO, n: 9 }, { prov: MIKAWA, kind: 'tax' }]]);
  check('내 구니로 이동', ev2.some((e) => e.type === 'move' && e.from === OWARI && e.to === MINO && e.n === 2) && h.troops[MINO] === 7 && h.troops[OWARI] === 1);
}

// 7. 중립 공격(탑) — 탑에 남은 큐브가 섞여 나옴
{
  const g = fresh(); g.well = [0, 0, GRAY, GRAY, GRAY, GRAY, GRAY]; g.reserve[0] -= 2;
  rig(g, [[0, 0, 0]]); // 내 2명 + 낭인 1 투입 → 3개 나옴. 탑에 남아 있던 내 큐브가 섞여 나와 A=3
  fixOrder(g, ['march', 'tax', 'recruit', 'build']);
  const ev = runRound(g, [[{ prov: MINO, kind: 'march', to: OMI, n: 2 }]]);
  const b = ev.find((e) => e.type === 'battle');
  check('중립 점령: A=3(보낸 2보다 많음) D=0 → 생존 3', b && b.win && b.drawn.A === 3 && b.drawn.Dtok === 0 && g.owner[OMI] === 0 && g.troops[OMI] === 3);
  check('탑 큐브 수 기록(낭인 1은 탑에 걸려 남음)', b.towerBefore === 7 && b.towerAfter === 7 && g.well.filter((c) => c === GRAY).length === 6);
  check('보존 30', total(g, 0) === SUPPLY);
}

// 8. 성 방어 +2, 진 쪽 병력 귀환
{
  const g = fresh(); g.castle[ETCHU] = true;
  rig(g, [[0, 0, 1, 1, GRAY]]);
  fixOrder(g, ['march', 'tax', 'recruit', 'build']);
  g.owner[ECHIZEN] = 0; g.troops[ECHIZEN] = 3; g.reserve[0] -= 3; // 내 에치젠(가가·엣추 이웃 아님 → 가가로)
  const tgt = NB[ECHIZEN].includes(ETCHU) ? ETCHU : KAGA;
  g.castle[tgt] = true;
  const ev = runRound(g, [[{ prov: ECHIZEN, kind: 'march', to: tgt, n: 2 }]]);
  const b = ev.find((e) => e.type === 'battle');
  check('성 방어: A=2 ≤ D=2+2 → 방어 승리', b && !b.win && b.drawn.bonus === 2 && g.owner[tgt] === 1 && g.troops[tgt] === 2);
  check('진 공격 병력 귀환·보존', total(g, 0) === SUPPLY && total(g, 1) === SUPPLY);
}

// 9. 제3자 큐브는 주인에게
{
  const g = fresh(); g.well = [2, 2, GRAY, GRAY, GRAY, GRAY, GRAY]; g.reserve[2] -= 2;
  rig(g, [[0, 2, 2]]);
  fixOrder(g, ['march', 'tax', 'recruit', 'build']);
  runRound(g, [[{ prov: MINO, kind: 'march', to: OMI, n: 2 }]]);
  check('제3자(모리) 큐브 2 → 모리 남은 병력', g.reserve[2] === 21 && total(g, 2) === SUPPLY && g.owner[OMI] === 0 && g.troops[OMI] === 1);
}

// 10. 차례 순서·선점
{
  const g = fresh(); g.edictOf = [2, 0, 3, 1];
  check('차례 순서: 칙령 번호 순', g.marchOrder().join() === '1,3,0,2');
  const h = fresh(); h.turn = [1, 0, 2, 3];
  // 우에스기(1)가 먼저: 에치고→시나노 아닌, 엣추(우에스기)→미노? 이웃 확인 후 선점 시나리오
  const sh = SHINANO;
  h.owner[sh] = 0; h.troops[sh] = 2; h.reserve[0] -= 2;
  const from = NB[sh].find((j) => h.owner[j] === 1);
  check('시나노 이웃에 우에스기 구니 있음', from !== undefined);
  h.troops[from] = 7; h.reserve[1] -= 4;
  rig(h, [[1, 1, 1, 1, 1, 0, 0, GRAY]]);
  fixOrder(h, ['march', 'tax', 'recruit', 'build']);
  const ev = runRound(h, [[{ prov: sh, kind: 'march', to: MINO, n: 1 }], [{ prov: from, kind: 'march', to: sh, n: 6 }]]);
  check('먼저 빼앗기면 내 진군 취소', h.owner[sh] === 1 && ev.some((e) => e.type === 'cancel' && e.player === 0 && e.prov === sh));
  check('선점 보존', [0, 1].every((p) => total(h, p) === SUPPLY));
}

// 11. 결산
{
  const g = fresh(); g.castle[OWARI] = true;
  runRound(g, []); runRound(g, []);
  const ev = runRound(g, []);
  const sc = ev.find((e) => e.type === 'score');
  // 오다: 구니 3 + 성 1 + 도카이 1위(오다 3 vs 0) +3 = 7. 우에스기: 3 + 호쿠리쿠 +3 = 6. 모리: 3 + 주고쿠 3 = 6. 시마즈: 3 + 규슈 3 = 6.
  check('1년 결산 7/6/6/6', sc && sc.gain.join() === '7,6,6,6' && g.scores.join() === '7,6,6,6', sc && sc.gain.join());
  check('지방 상세(빈 지방은 0)', sc.regions.length === 7 && sc.regions.filter((r) => r.tops.length === 0).length === 3);
  check('결산 뒤 탑 비움', ev.some((e) => e.type === 'flush') && g.well.length === TOWER_BASE && g.well.every((c) => c === GRAY));
  const h = fresh(); h.owner[id('이와미')] = 0; // 주고쿠: 오다 1 vs 모리 2 → 모리 단독
  h.owner[id('이즈모')] = 0; // 주고쿠: 오다 2 vs 모리 2 → 동률 +1
  runRound(h, []); runRound(h, []);
  const sc2 = runRound(h, []).find((e) => e.type === 'score');
  const chugoku = sc2.regions[2];
  check('동률 지방 +1씩', chugoku.tops.join() === '0,2' && chugoku.bonus === 1);
}

// 12. 끝
{
  const g = fresh();
  let ev = [];
  for (let r = 0; r < ROUNDS; r++) ev = runRound(g, []);
  check('6라운드 뒤 끝', g.isOver && g.phase === 'over' && ev.some((e) => e.type === 'gameOver'));
  check('승자 = 최고점', g.winners.every((w) => g.scores[w] === Math.max(...g.scores)));
  check('끝난 뒤 play 예외', throws(() => g.play(P([]))));
}

// 13. clone
{
  const g = fresh(9); runRound(g, [[{ prov: OWARI, kind: 'tax' }]]);
  const c = g.clone();
  check('clone 같음', snap(c) === snap(g));
  c.troops[0] = 99; c.tiebreak[0] = 9; c.plans[0] = [];
  check('clone 독립', g.troops[0] !== 99 && g.tiebreak[0] !== 9);
}

// 무작위 대국 불변식
function randomPlan(g, rng) {
  if (g.phase === 'bid') return { type: 'bid', gold: Math.floor(rng() * (g.gold[g.current] + 1)) };
  if (g.phase === 'pick') { const f = g.freeEdicts(); return { type: 'edict', edict: f[Math.floor(rng() * f.length)] }; }
  if (g.phase === 'home') { const f = g.homeOptions(g.current); return { type: 'home', prov: f[Math.floor(rng() * f.length)] }; }
  const p = g.current, mine = g.owner.map((o, i) => (o === p ? i : -1)).filter((i) => i >= 0);
  const kinds = ['tax', 'recruit', 'march', 'march', 'build'].filter(() => rng() < 0.85);
  const orders = []; const used = new Set();
  for (const k of kinds) {
    const free = mine.filter((i) => !used.has(i)); if (!free.length) break;
    const pv = free[Math.floor(rng() * free.length)]; used.add(pv);
    if (k === 'march') orders.push({ prov: pv, kind: k, to: NB[pv][Math.floor(rng() * NB[pv].length)], n: 1 + Math.floor(rng() * 6) });
    else orders.push({ prov: pv, kind: k });
  }
  return P(orders);
}
// 12. 칙령 공매
{
  const g = new DaimyoGame({ seed: 7, events: false }); g.turn = [2, 0, 1, 3]; g.gold = [4, 4, 4, 4];
  check('공매: 가진 금보다 많이 걸면 예외', throws(() => g.play({ type: 'bid', gold: 5 })) && g.phase === 'bid' && g.current === 0);
  check('공매: 음수·소수 예외', throws(() => g.play({ type: 'bid', gold: -1 })) && throws(() => g.play({ type: 'bid', gold: 1.5 })));
  check('공매 중 계획 예외', throws(() => g.play(P([]))));
  g.play({ type: 'bid', gold: 2 }); g.play({ type: 'bid', gold: 0 }); g.play({ type: 'bid', gold: 2 }); const ev = g.play({ type: 'bid', gold: 3 });
  check('건 금은 모두 사라짐', g.gold.join() === '2,4,2,1');
  check('고르는 순서: 많이 건 쪽, 동률은 지난 차례(모리 2 > 오다 0번째? 아님: 모리가 지난 차례 1번)', g.pickQueue.join() === '3,2,0,1' && ev[0].type === 'bids', g.pickQueue.join());
  check('차례 아닌 칙령 고르기 예외·없는 칙령 예외', g.phase === 'pick' && g.current === 3 && throws(() => g.play({ type: 'edict', edict: 4 })));
  g.play({ type: 'edict', edict: 1 }); // 시마즈: 상인 보호령 → 즉시 금 +1
  check('상인 보호령: 즉시 금 +1', g.gold[3] === 2);
  check('이미 고른 칙령 예외', throws(() => g.play({ type: 'edict', edict: 1 })));
  g.play({ type: 'edict', edict: 0 }); const last = g.play({ type: 'edict', edict: 2 });
  check('마지막 한 명은 남은 칙령 자동', g.edictOf.join() === '2,3,0,1' && last.some((e) => e.forced && e.player === 1 && e.edict === 3));
  check('칙령 뒤 계획 단계·차례 = 칙령 번호 순', g.phase === 'plan' && g.current === 0 && g.marchOrder().join() === '2,3,0,1' && last.some((e) => e.type === 'turn'));
  runRound(g, []);
  check('다음 계절: 공매로, 지난 차례 기억', g.phase === 'bid' && g.round === 2 && g.turn.join() === '2,3,0,1' && g.edictOf.every((k) => k === null));
}
// 13. 칙령 효과
{
  const g = fresh(); g.edictOf = [1, 2, 3, 0]; // 오다 상인, 우에스기 모병, 모리 축성, 시마즈 선봉
  check('상인 보호령 징세 3(성이면 4)', g.taxGain(0, OWARI) === 3 && g.taxGain(1, ECHIGO) === 2);
  check('모병령 징병 4', g.recruitSize(1) === 4 && g.recruitSize(0) === 2);
  check('축성 지원령 축성 금 2', g.buildCost(2) === 2 && g.buildCost(0) === 3);
  fixOrder(g, ['tax', 'recruit', 'march', 'build']);
  runRound(g, [[{ prov: OWARI, kind: 'tax' }], [{ prov: ECHIGO, kind: 'recruit' }], [{ prov: id('아키'), kind: 'build' }]]);
  check('효과 실제 적용(금 7·병력 7·금 2)', g.gold[0] === 7 && g.troops[ECHIGO] === 7 && g.castle[id('아키')] && g.gold[2] === 2, `${g.gold} ${g.troops[ECHIGO]}`);
  const h = fresh(); h.edictOf = [0, 1, 2, 3]; // 오다 선봉
  rig(h, [[0, 0, GRAY, GRAY]]); fixOrder(h, ['march', 'tax', 'recruit', 'build']);
  h.troops[OMI] = 2;
  runRound(h, [[{ prov: MINO, kind: 'march', to: OMI, n: 2 }]]);
  check('선봉령: 2 대 2(+1) → 공격 승리, 남은 1', h.owner[OMI] === 0 && h.troops[OMI] === 1, `${h.owner[OMI]} ${h.troops[OMI]}`);
}
// 14. 계절 사건
{
  const mk = (e) => { const g = fresh(); g.event = e; return g; };
  check('풍년·흉년', mk('harvest').taxGain(0, OWARI) === 3 && mk('famine').taxGain(0, OWARI) === 1);
  check('떠도는 무사 징병 3·목수 조합 축성 2', mk('ronin').recruitSize(0) === 3 && mk('carpenter').buildCost(0) === 2);
  { const g = mk('carpenter'); g.edictOf = [3, null, null, null]; check('목수+축성 지원 = 1 (최소 1)', g.buildCost(0) === 1); }
  { const g = mk('rain'); check('장마: 진군 2장 불법, 1장 합법', g.planErrors(0, [{ prov: MINO, kind: 'march', to: OMI, n: 1 }, { prov: MIKAWA, kind: 'march', to: TOTOMI, n: 1 }]).length > 0 &&
    g.planErrors(0, [{ prov: MINO, kind: 'march', to: OMI, n: 1 }]).length === 0); }
  { const g = mk('typhoon'), a = id('나가토'), b = id('지쿠젠'); check('태풍: 해협 진군 불법, 육로 합법', g.planErrors(2, [{ prov: a, kind: 'march', to: b, n: 1 }]).length > 0 &&
    g.planErrors(2, [{ prov: id('아키'), kind: 'march', to: NB[id('아키')].find((j) => !E.isSea(id('아키'), j)), n: 1 }]).length === 0); }
  const seasonWith = (e, prep) => { const g = fresh(); g.useEvents = true; g.eventDeck = [null, e, null, null, null, null]; if (prep) prep(g); runRound(g, []); return g; };
  { const g = seasonWith('ikki'); check('잇키: 중립마다 낭인 +1', g.event === 'ikki' && g.owner.every((o, i) => o !== null || g.troops[i] === 2)); }
  { const g = seasonWith('merchant'); check('상인 행렬: 모두 금 +1', g.gold.every((x) => x === 5)); }
  { const g = seasonWith('mist'); check('짙은 안개: 탑 회색 +3', g.well.length === TOWER_BASE + 3); }
  { const g = seasonWith('plague', (q) => { HOME[3].forEach((i) => { q.troops[i] = 4; }); q.reserve[3] -= 3; }); check('역병: 병력 4 구니 −1, 보존', HOME[3].every((i) => g.troops[i] === 3) && total(g, 3) === SUPPLY); }
  { const g = new DaimyoGame({ seed: 11 }); check('사건 6장, 겹치지 않음', g.eventDeck.length === 6 && new Set(g.eventDeck).size === 6 && g.event === g.eventDeck[0]); }
}

// 15. 3~5인·가문·수비령
{
  check('인원 2·7 예외, 가문 중복 예외', throws(() => new DaimyoGame({ players: 2 })) && throws(() => new DaimyoGame({ players: 7 })) && throws(() => new DaimyoGame({ players: 3, clans: [0, 0, 1] })));
  const g3 = new DaimyoGame({ seed: 3, players: 3, events: false });
  check('3인: 좌석 3·칙령 4장·회색 6', g3.n === 3 && g3.gold.length === 3 && g3.nEdicts === 4 && GRAY === 6 && g3.well.every((c) => c === GRAY));
  check('3인 역사 배치: 오다·우에스기·모리, 규슈는 낭인 3', g3.clans.join() === '0,1,2' && g3.owner[id('사쓰마')] === null && g3.troops[id('사쓰마')] === 3 && g3.troops[id('아키')] === 2 && g3.provCount(0) === 3 && !g3.castle.some(Boolean));
  for (let p = 0; p < 3; p++) g3.play({ type: 'bid', gold: 0 });
  const q = g3.pickQueue.slice(); g3.play({ type: 'edict', edict: 0 }); g3.play({ type: 'edict', edict: 1 });
  check('3인: 마지막 가문도 남은 2장 중 직접 고름', g3.phase === 'pick' && g3.current === q[2] && g3.freeEdicts().join() === '2,3');
  g3.play({ type: 'edict', edict: 3 });
  check('3인: 칙령 고른 뒤 계획, 차례는 칙령 번호순', g3.phase === 'plan' && g3.marchOrder().join() === q.join());
  const g5 = new DaimyoGame({ seed: 5, players: 5, events: false });
  check('5인 역사 배치: 다케다 가이(4)·시마즈 사쓰마·모리 2·빈 시코쿠 낭인 3', g5.clans.join() === '0,4,1,2,3' && g5.owner[id('가이')] === 1 && g5.troops[id('가이')] === 4 && g5.owner[id('사쓰마')] === 4 && g5.troops[id('아키')] === 2 && g5.troops[id('도사')] === 3 && g5.clanName(1) === '다케다');
  check('5인: 칙령 5장(수비령)', g5.nEdicts === 5 && E.EDICTS[4].id === 'guard' && g5.freeEdicts().length === 5);
  const gc = new DaimyoGame({ seed: 5, players: 4, clans: [5, 0, 1, 2], events: false }); // 도쿠가와는 역사 배치 밖
  check('역사 배치 밖 가문(도쿠가와 4인)은 좌석 자리 본거지', gc.clanName(0) === '도쿠가와' && gc.owner[OWARI] === 1 && gc.owner[id('사쓰마')] === 0);
  // 수비령: 방어 +1
  const h = new DaimyoGame({ seed: 9, players: 5, events: false });
  toPlan(h, [0, 1, 2, 3, 4]); h.edictOf = [0, 1, 2, 3, 4];
  h.edictOf = [1, 2, 3, 0, 4]; // 도쿠가와(3) 선봉, 모리(4) 수비
  h.owner[ISE] = 4; h.troops[ISE] = 2; h.troops[OWARI] = 3;
  rig(h, [[0, 0, 4, 4]]); fixOrder(h, ['march', 'tax', 'recruit', 'build']);
  runRound(h, [[{ prov: OWARI, kind: 'march', to: ISE, n: 2 }]]);
  check('수비령: 2 대 2(+1 방어) → 방어 승리', h.owner[ISE] === 4 && h.troops[ISE] === 1, `${h.owner[ISE]} ${h.troops[ISE]}`);
}
// 16. 거점 고르기
{
  const g = new DaimyoGame({ seed: 11, players: 4, draft: true, events: false });
  check('거점 고르기: 빈 지도·home 단계·지그재그 12수', g.phase === 'home' && g.owner.every((o) => o === null) && g.draftQueue.length === 12 &&
    g.draftQueue.slice(0, 4).join() === g.tiebreak.join() && g.draftQueue.slice(4, 8).join() === g.tiebreak.slice().reverse().join());
  check('수도 야마시로는 못 고름', !g.homeOptions(g.current).includes(CAPITAL));
  const p0 = g.current; g.play({ type: 'home', prov: OWARI });
  const p1 = g.current;
  check('첫 거점: 남의 구니와 붙은 곳 금지', !g.homeOptions(p1).includes(MINO) && !g.homeOptions(p1).includes(OWARI) && g.homeOptions(p1).includes(ECHIGO));
  check('남의 차례·안 되는 구니 예외', throws(() => g.play({ type: 'home', prov: MINO })) && throws(() => g.play({ type: 'bid', gold: 0 })));
  const rng = mul(4); let guard = 0;
  while (g.phase === 'home' && guard++ < 20) {
    const p = g.current, k = g.provCount(p), f = g.homeOptions(p);
    if (k > 0 && !f.every((i) => NB[i].some((j) => g.owner[j] === p))) { check('둘째부터는 내 구니 옆', false); break; }
    g.play({ type: 'home', prov: f[Math.floor(rng() * f.length)] });
  }
  check('끝나면 가문마다 3곳·병력 9·예비 21·공매 시작', g.phase === 'bid' && g.seats.every((p) => g.provCount(p) === 3 && g.reserve[p] === SUPPLY - 9) && g.seats.every((p) => total(g, p) === SUPPLY) && p0 === g.tiebreak[0]);
}

// 17. 군령 순서판: 앞 2장 공개
{
  const g = new DaimyoGame({ seed: 21, events: false });
  const vis = g.visibleKinds();
  check('순서판: 계절 시작에 4장 뽑고 앞 2장만 보임', g.kindOrder.length === 4 && new Set(g.kindOrder).size === 4 && vis[0] === g.kindOrder[0] && vis[1] === g.kindOrder[1] && vis[2] === null && vis[3] === null);
  const want = g.kindOrder.slice();
  for (let p = 0; p < 4; p++) g.play({ type: 'bid', gold: 0 });
  while (g.phase === 'pick') g.play({ type: 'edict', edict: g.freeEdicts()[0] });
  check('공매 뒤에도 순서판 그대로', g.kindOrder.join() === want.join() && g.visibleKinds()[2] === null);
  let ev = []; for (let p = 0; p < 4; p++) ev = g.play({ type: 'plan', orders: [] });
  const ord = ev.find((e) => e.type === 'order'), cards = ev.filter((e) => e.type === 'card').map((e) => e.kind);
  check('공개 때 뽑아 둔 순서대로 실행', ord && ord.kinds.join() === want.join() && cards.join() === want.join());
  check('다음 계절은 새 순서판', g.round === 2 && g.kindOrder.length === 4 && g.visibleKinds().filter(Boolean).length === 2);
  const m = new DaimyoGame({ seed: 21 }); m.eventDeck[1] = 'mist';
  for (let p = 0; p < 4; p++) m.play({ type: 'bid', gold: 0 });
  while (m.phase === 'pick') m.play({ type: 'edict', edict: m.freeEdicts()[0] });
  for (let p = 0; p < 4; p++) m.play({ type: 'plan', orders: [] });
  check('짙은 안개: 순서판 1장만 공개', m.event === 'mist' && m.openKinds === 1 && m.visibleKinds().filter(Boolean).length === 1);
  const d = new DaimyoGame({ seed: 3, draft: true });
  check('거점 고르기 중엔 순서판 없음', d.visibleKinds().every((k) => k === null));
}

// 18. 징발 불만·농민 봉기·겨울 군량
{
  const g = fresh(); fixOrder(g, ['tax', 'recruit', 'march', 'build']);
  runRound(g, [[{ prov: OWARI, kind: 'tax' }]]);
  check('징세하면 그 구니 불만 +1', g.unrest[OWARI] === 1 && g.gold[0] === 6);
  // 같은 해 두 번째 징세 → 봉기군 2(1+불만1). 오와리 병력 3 vs 회색 2: 탑에서 내 3·회색 2가 나오면 지킴(3 ≥ 2, 남은 1)
  rig(g, [[0, 0, 0, GRAY, GRAY]]);
  let ev = runRound(g, [[{ prov: OWARI, kind: 'tax' }]]);
  const u = ev.find((e) => e.type === 'uprising');
  check('불만 구니 재징세 → 봉기(봉기군 2)', u && u.rebels === 2 && u.cause === 'tax' && u.hold && g.owner[OWARI] === 0 && g.troops[OWARI] === 1, JSON.stringify(u && u.drawn));
  check('지켜 내면 징세도 받고 불만 2', g.gold[0] === 8 && g.unrest[OWARI] === 2);
  const h = fresh(); fixOrder(h, ['tax', 'recruit', 'march', 'build']); h.unrest[MINO] = 2; h.castle[MINO] = true; h.troops[MINO] = 1; h.reserve[0] += 2;
  rig(h, [[GRAY, GRAY, GRAY, 0]]);
  ev = runRound(h, [[{ prov: MINO, kind: 'tax' }]]);
  const v = ev.find((e) => e.type === 'uprising');
  check('봉기군 승리 → 중립·성 무너짐·징세 없음·불만 0', v && !v.hold && v.castleLost && h.owner[MINO] === null && !h.castle[MINO] && h.troops[MINO] === 1 && h.unrest[MINO] === 0 && h.gold[0] === 4 && !ev.some((e) => e.type === 'tax'), JSON.stringify(v && v.drawn));
  check('봉기 뒤에도 병력 총합 보존', total(h, 0) === SUPPLY);
  // 겨울 군량
  const w = fresh(); w.round = 3; fixOrder(w, ['tax', 'recruit', 'march', 'build']);
  w.gold = [2, 0, 5, 1]; w.unrest[ECHIGO] = 1; w.troops[KAGA] = 1; w.reserve[1] += 2;
  rig(w, [[1, 1, 1, GRAY, GRAY, GRAY], [GRAY, GRAY, 1], [3, 3, 3, GRAY, GRAY]]);
  ev = runRound(w, []);
  const up = ev.filter((e) => e.type === 'upkeep');
  check('겨울 군량: 구니 3곳 → 금 2(올림)', w.upkeep !== undefined && up.length === 4 && up[0].need === 2 && up[0].paid === 2 && w.gold[0] === 0 && w.gold[2] === 3);
  const ws = ev.filter((e) => e.type === 'uprising' && e.cause === 'winter' && e.player === 1);
  check('군량 부족 2 → 불만 큰 구니 먼저, 다음은 병력 적은 구니 봉기', up[1].short === 2 && ws.length === 2 && ws[0].prov === ECHIGO && ws[0].rebels === 3 && ws[1].prov === KAGA, JSON.stringify(ws.map((e) => [e.prov, e.rebels])));
  check('겨울 봉기는 결산 전, 결산 뒤 불만 0', ev.findIndex((e) => e.type === 'uprising') < ev.findIndex((e) => e.type === 'score') && w.unrest.every((x) => x === 0));
  check('금 1 가문: 1 내고 1 부족', up[3].paid === 1 && up[3].short === 1);
}

// 19. 승률 계산기: 정확 계산 = 몬테카를로(허용 오차 1.5%p)
{
  const g = fresh(); g.well = [0, 1, GRAY, GRAY, GRAY, GRAY, 0]; g.reserve[0] -= 2; g.reserve[1] -= 1; g.troops[OMI] = 2;
  const o = g.battleOdds(0, OMI, 3);
  let w = 0, sv = 0; const N = 20000;
  for (let k = 0; k < N; k++) { const h = g.clone(); h._rngState = (k * 2654435761) >>> 0; const ev = []; h._battle(0, OWARI, OMI, 3, ev); if (ev[0].win) { w++; sv += ev[0].survivors; } }
  check('공격 승률 정확 계산 ≈ 실제 탑', Math.abs(o.win - w / N) < 0.015 && Math.abs(o.survIfWin - sv / Math.max(1, w)) < 0.06, `${o.win.toFixed(3)} vs ${(w / N).toFixed(3)}`);
  const c = fresh(); c.castle[MINO] = true; c.unrest[MINO] = 1;
  const u = c.uprisingOdds(MINO);
  let hd = 0;
  for (let k = 0; k < N; k++) { const h = c.clone(); h._rngState = (k * 2246822519) >>> 0; if (h._uprising(MINO, u.rebels, 'tax', [])) hd++; }
  check('봉기 진압 확률 정확 계산 ≈ 실제 탑', u.rebels === 2 && Math.abs(u.hold - hd / N) < 0.015, `${u.hold.toFixed(3)} vs ${(hd / N).toFixed(3)}`);
  const p = g.battleOdds(0, OMI, 3);
  check('계산은 상태를 바꾸지 않음', snap(g) === snap((() => { const x = g.clone(); x.battleOdds(0, OMI, 3); return x; })()) && p.win === o.win);
}

// 20. v9: 상경·국경 교역·6인·긴 판
{
  // 상경: 계절 끝에 야마시로 주인 금·승점 +1 (주인이 없으면 없음)
  const g = fresh(); g.owner[CAPITAL] = 1; g.troops[CAPITAL] = 2;
  const g0 = g.gold[1], ev = runRound(g, []);
  const k = ev.find((e) => e.type === 'kyoto');
  check('상경: 야마시로 주인 승점 +1·금 +1', k && k.player === 1 && g.scores[1] === 1 && g.gold[1] === g0 + 1, `${g.scores} ${g.gold}`);
  const h = fresh(), ev2 = runRound(h, []);
  check('상경: 교토가 중립이면 없음', !ev2.some((e) => e.type === 'kyoto') && h.scores.every((x) => x === 0));
  // 상경은 결산 계절에도 결산 점수와 따로 더해진다
  const c = fresh(); c.owner[CAPITAL] = 0; c.troops[CAPITAL] = 2; runRound(c, []); runRound(c, []);
  const evs = runRound(c, []), sc = evs.find((e) => e.type === 'score'), ks = evs.filter((e) => e.type === 'kyoto');
  check('상경 3계절 + 결산: 점수 = 상경 3 + 결산 몫', ks.length === 1 && c.scores[0] === 3 + sc.gain[0], `${c.scores[0]} ${sc.gain[0]}`);
  // 국경 교역: 다른 가문 구니와 길로 닿으면 징세 +1
  const t = fresh();
  check('국경 교역: 미노(엣추와 맞닿음) 3, 미카와 2', t.tradeOk(0, MINO) && !t.tradeOk(0, MIKAWA) && t.taxGain(0, MINO) === 3 && t.taxGain(0, MIKAWA) === 2);
  t.owner[id('시나노')] = 3;
  check('국경 교역: 이웃이 생기면 미카와도 3', t.taxGain(0, MIKAWA) === 3);
  fixOrder(t, ['tax', 'recruit', 'march', 'build']);
  const tev = runRound(t, [[{ prov: MINO, kind: 'tax' }]]).find((e) => e.type === 'tax');
  check('구니 없이 징세 금 묻기(손 카드 설명): 교역 없이 2', fresh().taxGain(0, -1) === 2);
  check('징세 이벤트에 교역 표시', tev && tev.trade === true && tev.gain === 3);
  // 6인
  const g6 = new DaimyoGame({ seed: 6, players: 6, events: false });
  check('6인: 좌석 6·칙령 6장(병량령)·탑 회색은 좌석과 겹치지 않음', g6.n === 6 && g6.nEdicts === 6 && E.EDICTS[5].id === 'rice' && GRAY === 6 && g6.seats.every((p) => p !== GRAY));
  check('6인 역사 배치: 여섯 가문 모두, 구니 18곳·성 4', g6.clans.slice().sort().join() === '0,1,2,3,4,5' && g6.owner.filter((o) => o !== null).length === 18 && g6.castle.filter(Boolean).length === 4);
  const pk = new DaimyoGame({ seed: 6, players: 6, events: false }); for (let p = 0; p < 6; p++) pk.play({ type: 'bid', gold: 0 });
  const k5 = 5; let got = null; while (pk.phase === 'pick') { const q = pk.current, mv = pk.freeEdicts().includes(k5) && got === null ? k5 : pk.freeEdicts()[0]; const before = pk.gold[q]; pk.play({ type: 'edict', edict: mv }); if (mv === k5) got = pk.gold[q] - before; }
  check('병량령: 즉시 금 +2', got === 2);
  // 역사 배치 밖 가문(도쿠가와)도 4인에서 고를 수 있다
  const gt = new DaimyoGame({ seed: 2, players: 4, clans: [5, 1, 2, 3], events: false });
  check('4인 도쿠가와: 빈 역사 자리(오다 본거지)', gt.clanName(0) === '도쿠가와' && gt.owner[OWARI] === 0);
  // 긴 판(관전): 10년 = 30계절, 해마다 결산, 사건 더미 30장
  const L = new DaimyoGame({ seed: 4, years: 10 });
  check('10년 판: 30계절·사건 30장', L.rounds === 30 && L.eventDeck.length === 30 && L.eventDeck.every((x) => E.EVENTS.some((e) => e.id === x)));
  check('2년 판 사건 순서는 예전과 같음(첫 섞기 앞 6장)', new DaimyoGame({ seed: 4 }).eventDeck.join() === L.eventDeck.slice(0, 6).join());
  check('햇수 0·11 예외', throws(() => new DaimyoGame({ years: 0 })) && throws(() => new DaimyoGame({ years: 11 })));
  const L2 = new DaimyoGame({ seed: 8, years: 10, events: false }); L2.tiebreak = [0, 1, 2, 3];
  let scorings = 0; toPlan(L2); for (let r = 0; r < 30; r++) { const e = runRound(L2, []); scorings += e.filter((x) => x.type === 'score').length; if (r < 29 && L2.isOver) break; }
  check('10년 판: 결산 10번 뒤 끝남', scorings === 10 && L2.isOver && L2.round === 30, `${scorings} ${L2.round}`);
}

// 21. 연속 진군: 진군 카드 한 장으로 내 구니를 거쳐 2칸
{
  const g = fresh(); // 오다: 오와리·미노·미카와. 오와리 → 미노 → 오미(중립)
  check('연속 진군 목적지: 오와리에서 미노를 거쳐 오미·에치젠까지', g.marchTargets(0, OWARI).includes(OMI) && g.marchTargets(0, OWARI).includes(id('에치젠')) && g.marchVias(0, OWARI, OMI).includes(MINO));
  check('연속 진군 합법·거쳐 가는 곳은 내 구니만', g.planErrors(0, [{ prov: OWARI, kind: 'march', to: OMI, via: MINO, n: 2 }]).length === 0 &&
    g.planErrors(0, [{ prov: OWARI, kind: 'march', to: id('야마토'), via: ISE, n: 2 }]).length > 0 &&
    g.planErrors(0, [{ prov: OWARI, kind: 'march', to: id('가가'), via: MINO, n: 2 }]).length > 0);
  rig(g, [[0, 0, GRAY]]); fixOrder(g, ['march', 'tax', 'recruit', 'build']);
  const ev = runRound(g, [[{ prov: OWARI, kind: 'march', to: OMI, via: MINO, n: 2 }]]);
  const b = ev.find((e) => e.type === 'battle');
  check('연속 진군 전투: 오와리 2명이 미노를 지나 오미를 침(미노 병력은 그대로)', b && b.from === OWARI && b.to === OMI && b.via === MINO && b.n === 2 && g.troops[MINO] === 3 && g.troops[OWARI] === 1);
  const h = fresh(); fixOrder(h, ['march', 'tax', 'recruit', 'build']);
  const ev2 = runRound(h, [[{ prov: OWARI, kind: 'march', to: OMI, via: MINO, n: 2 }], [{ prov: id('엣추'), kind: 'march', to: MINO, n: 2 }]], [1, 0, 2, 3]);
  // 우에스기가 먼저 미노를 치면(이기든 지든) 순서를 보고, 미노를 잃었으면 오다의 연속 진군은 무산
  const lost = h.owner[MINO] !== 0;
  check('거쳐 가는 구니를 먼저 잃으면 진군 무산', !lost || ev2.some((e) => e.type === 'cancel' && e.player === 0 && e.via === MINO), `미노 주인 ${h.owner[MINO]}`);
  const k = fresh(); fixOrder(k, ['march', 'tax', 'recruit', 'build']);
  const ev3 = runRound(k, [[{ prov: OWARI, kind: 'march', to: id('시나노'), via: MIKAWA, n: 1 }]]);
  check('연속 진군 이동/공격 이벤트에 via', ev3.some((e) => (e.type === 'battle' || e.type === 'move') && e.via === MIKAWA));
  const t = fresh(); t.event = 'typhoon';
  check('태풍: 거치는 길에 바다가 있으면 불가', (() => { const a = id('나가토'), m = id('지쿠젠'); t.owner[a] = 2; t.owner[m] = 2; return !t.marchTargets(2, id('이와미')).includes(id('히젠')); })());
}

// 22. 긴 판 압박: 전국 동원(3년째 징병 +1, 5년째 +2)·잇키 상한·전적 집계
{
  const g = fresh(5);
  const at = (r) => { g.round = r; return [g.mobilize(), g.recruitSize(0)]; };
  check('전국 동원: 1~2년은 없음(2년 판 영향 없음)', at(1)[0] === 0 && at(6)[0] === 0 && at(6)[1] === 2);
  check('전국 동원: 3~4년 징병 +1, 5년부터 +2(상한)', at(7)[0] === 1 && at(7)[1] === 3 && at(12)[0] === 1 && at(13)[0] === 2 && at(30)[1] === 4);
  const h = new DaimyoGame({ seed: 9 }); const N = h.owner.map((o, i) => (o === null ? i : -1)).filter((i) => i >= 0);
  h.troops[N[0]] = 3; h.troops[N[1]] = 2; h.troops[N[2]] = 5; h.eventDeck[h.round - 1] = 'ikki'; h._startSeason([]);
  check('잇키: 낭인 2명 이하 중립만 +1, 3명 이상은 그대로', h.troops[N[0]] === 3 && h.troops[N[1]] === 3 && h.troops[N[2]] === 5);
  let ok = true, okClone = true;
  for (let s = 1; s <= 20 && ok; s++) {
    const k = new DaimyoGame({ seed: s * 13, years: 3 }), rng = mul(s); let bt = 0, wn = 0, kyo = 0, guard = 0;
    while (!k.isOver && guard++ < 200) {
      const m = randomPlan(k, rng);
      if (m.type === 'plan') { m.orders = m.orders.filter((o) => o.kind !== 'march' || k.canMarch(o.prov, o.to)); let mc = 0; m.orders = m.orders.filter((o) => o.kind !== 'march' || ++mc <= k.marchLimit()); }
      for (const e of k.play(m)) { if (e.type === 'battle') { bt++; if (e.win) wn++; } if (e.type === 'kyoto') kyo++; }
      if (s === 1 && k.round === 5 && k.stats) { const c = k.clone(); c.stats.win[0] += 99; c.stats.years.push([1]); okClone = k.stats.win[0] < 99 && k.stats.years.length !== c.stats.years.length; }
    }
    const st = k.stats, sum = (a) => a.reduce((x, y) => x + y, 0);
    ok = !!st && st.years.length === 3 && JSON.stringify(st.years[2]) === JSON.stringify(k.scores) && sum(st.win) + sum(st.loss) === bt && sum(st.win) === wn && sum(st.take) === wn &&
      sum(st.kyoto) === kyo && k.seats.every((p) => st.peak[p] >= k.provCount(p)) && (bt === 0 || st.epic === null || st.epic.size >= 2);
  }
  check('전적 집계: 해마다 점수·전투 승패·점령·상경 합이 사건과 일치', ok);
  check('전적 집계: 복제본은 따로 기록', okClone);
}

// 23. 가문 명망: 3년 이상 역사 배치에서 불리한 자리에 결산마다 점수(해가 갈수록 커짐)
{
  const g2 = new DaimyoGame({ seed: 3, players: 6 }), g10 = new DaimyoGame({ seed: 3, players: 6, years: 10 }), gd = new DaimyoGame({ seed: 3, players: 6, years: 10, draft: true });
  const tk2 = g2.seats.find((p) => g2.clanName(p) === '다케다'), od2 = g2.seats.find((p) => g2.clanName(p) === '오다');
  check('명망: 2년 판은 마지막 결산에만(6인 다케다 +2, 오다 0)·거점 고르기엔 없음', g2.fameAt(tk2, 1) === 0 && g2.fameAt(tk2, 2) === 2 && g2.fameAt(od2, 2) === 0 && gd.famePts.every((v) => v === 0));
  const tk = g10.seats.find((p) => g10.clanName(p) === '다케다'), sm = g10.seats.find((p) => g10.clanName(p) === '시마즈');
  const sum = (g, p) => { let t = 0; for (let y = 1; y <= g.years; y++) t += g.fameAt(p, y); return t; };
  check('명망: 6인 10년 다케다는 해마다 커지고 합계 약 60, 시마즈는 약 10', g10.fameAt(tk, 1) < g10.fameAt(tk, 10) && Math.abs(sum(g10, tk) - 60) <= 3 && Math.abs(sum(g10, sm) - 10) <= 3);
  const g3 = new DaimyoGame({ seed: 3, players: 3, years: 10 }), od = g3.seats.find((p) => g3.clanName(p) === '오다');
  check('명망: 3인은 늦게 커짐(1년째 0, 10년째 최대)', g3.fameAt(od, 1) === 0 && g3.fameAt(od, 10) > g3.fameAt(od, 5));
  const k = new DaimyoGame({ seed: 21, players: 6, years: 3 }), rng = mul(5); let ok = true, guard = 0;
  while (!k.isOver && guard++ < 300) {
    const m = randomPlan(k, rng);
    if (m.type === 'plan') { m.orders = m.orders.filter((o) => o.kind !== 'march' || k.canMarch(o.prov, o.to)); let mc = 0; m.orders = m.orders.filter((o) => o.kind !== 'march' || ++mc <= k.marchLimit()); }
    for (const e of k.play(m)) if (e.type === 'score') ok = ok && k.seats.every((p) => e.fame[p] === k.fameAt(p, e.round / 3) && e.gain[p] >= e.fame[p]);
  }
  const kc = k.clone(); check('명망: 결산 사건에 기록되고 점수에 더해짐·복제 유지', ok && k.isOver && JSON.stringify(kc.famePts) === JSON.stringify(k.famePts));
}

// 24. 원정 모드 엔진: 좌석별 가보 보정(mods)·명망 끄기·이어하기 재생. mods가 없으면 일반 판과 같다.
{
  const g0 = new DaimyoGame({ seed: 5 });
  check('원정: mods 없으면 보정 0', g0.mods === null && g0.modVal(0, 'atk') === 0 && g0.atkBonus(0, OWARI, ISE) === 0 && g0.defBonus(OWARI) === 0);
  // 공격: 계절 첫 공격 +1(atkFirst) + 모든 공격 +1(atk). 탑에서 공격 1·낭인 2 → 1+2 = 3 > 2 승리
  const g = fresh(); g.mods = [{ atk: 1, atkFirst: 1 }, null, null, null]; fixOrder(g, ['march', 'tax', 'recruit', 'build']);
  check('원정: 공격 보너스(첫 공격 +2, 두 번째 +1, 중립 +atkNeutral)', g.atkBonus(0, OWARI, ISE) === 2 && (g.mods[0].atkNeutral = 1, g.atkBonus(0, OWARI, ISE) === 3));
  g.mods[0].atkNeutral = 0;
  rig(g, [[0, GRAY, GRAY]]);
  const ev = runRound(g, [[{ prov: OWARI, kind: 'march', to: ISE, n: 2 }]]);
  const b = ev.find((e) => e.type === 'battle');
  check('원정: 가보 공격 보너스로 이김·첫 공격을 쓴 것으로 셈', b && b.win && b.drawn.atk === 2 && g.owner[ISE] === 0);
  check('원정: 계절이 바뀌면 첫 공격 횟수 초기화', g.modUse[0].atk === 0 && g.atkBonus(0, MINO, OMI) === 2);
  // 방어: def·성 방어(defCastle)
  const h = fresh(); h.mods = [{ def: 1, defCastle: 1 }, null, null, null]; h.castle[MINO] = true;
  check('원정: 방어 보너스(성 2 + 가보 def 1 + 성 가보 1)', h.defBonus(MINO) === 4 && h.defBonus(OWARI) === 1 && h.defBonus(ISE) === 0);
  // 승률 계산도 보정을 읽는다
  const o1 = fresh(), o2 = fresh(); o2.mods = [{ atk: 1 }, null, null, null];
  check('원정: 승률 계산에 가보 반영', o2.battleOdds(0, ISE, 3, OWARI).win > o1.battleOdds(0, ISE, 3, OWARI).win);
  // 징세 첫 n곳 +1, 징병·축성·군량·봉기군·계절 금·결산 승점
  const t = fresh(); t.mods = [{ taxN: 1, recruit: 1, build: 1, upkeep: 1, rebels: 1, seasonGold: 2 }, null, null, null];
  const base = fresh();
  check('원정: 징세 +1(첫 곳)·징병 +1·축성 −1·군량 −1', t.taxGain(0, OWARI) === base.taxGain(0, OWARI) + 1 && t.recruitSize(0) === base.recruitSize(0) + 1 && t.buildCost(0) === base.buildCost(0) - 1 && t.upkeep(0) === Math.max(0, base.upkeep(0) - 1));
  t.unrest[OWARI] = 1; base.unrest[OWARI] = 1;
  check('원정: 봉기군 −1(최소 1)', t.uprisingOdds(OWARI).rebels === 1 && base.uprisingOdds(OWARI).rebels === 2);
  fixOrder(t, ['tax', 'march', 'recruit', 'build']); t.unrest[OWARI] = 0;
  const g1 = t.gold[0]; runRound(t, [[{ prov: OWARI, kind: 'tax' }]]);
  check('원정: 징세 첫 곳 +1을 쓰고, 다음 계절 시작에 금 +2', t.gold[0] === g1 + base.taxGain(0, OWARI) + 1 + 2 && t.modUse[0].tax === 0);
  // 결산 승점·지방 1위 보너스
  const sc = fresh(); sc.mods = [{ score: 2, region: 1 }, null, null, null]; sc.round = 3;
  const sb = fresh(); sb.round = 3;
  const evs = runRound(sc, []), evb = runRound(sb, []);
  const gs = evs.find((e) => e.type === 'score').gain[0], gb = evb.find((e) => e.type === 'score').gain[0];
  const solo = evb.find((e) => e.type === 'score').regions.filter((r) => r.tops.length === 1 && r.tops[0] === 0).length;
  check('원정: 결산 승점 +2·단독 지방 1위마다 +1', gs === gb + 2 + solo && solo >= 1);
  // 안개 큐브: 싸울 때 예비 병력에서 제 색을 탑에 더 넣는다(병력 총량 유지)
  const tw = fresh(); tw.mods = [{ tower: 2 }, null, null, null]; fixOrder(tw, ['march', 'tax', 'recruit', 'build']);
  const tw0 = fresh();
  check('원정: 안개 큐브가 승률을 올림', tw.battleOdds(0, ISE, 2, OWARI).win > tw0.battleOdds(0, ISE, 2, OWARI).win);
  const r0 = tw.reserve[0]; runRound(tw, [[{ prov: OWARI, kind: 'march', to: ISE, n: 2 }]]);
  check('원정: 안개 큐브는 예비에서 빠지고 총량 30 유지', tw.reserve[0] <= r0 && total(tw, 0) === SUPPLY);
  // 명망 끄기
  const nf = new DaimyoGame({ seed: 3, players: 6, fame: false }), nf10 = new DaimyoGame({ seed: 3, players: 6, years: 10, fame: false });
  check('원정: fame:false면 명망 없음', nf.famePts.every((v) => v === 0) && nf10.famePts.every((v) => v === 0));
  // 4단계 보정: 진군 카드 +N·국경 교역 금·상경 금/승점·봉기 진압 금·대장전 자리 지정
  const mc = fresh(); mc.mods = [{ march: 1 }, null, null, null];
  const three = [{ prov: OWARI, kind: 'march', to: ISE, n: 1 }, { prov: MINO, kind: 'march', to: OMI, n: 1 }, { prov: MIKAWA, kind: 'march', to: TOTOMI, n: 1 }];
  check('원정: 진군 카드 +1이면 3장까지(남은 2장)', mc.planErrors(0, three).length === 0 && mc.marchLimit(1) === 2 && fresh().planErrors(0, three).length > 0);
  const tg = fresh(); tg.mods = [{ tradeGold: 2 }, null, null, null]; tg.owner[ISE] = 1;
  check('원정: 국경 교역 금 +2', tg.taxGain(0, OWARI) === (() => { const b = fresh(); b.owner[ISE] = 1; return b.taxGain(0, OWARI); })() + 2);
  const ky = fresh(); ky.mods = [{ kyotoGold: 1, kyotoPts: 2 }, null, null, null]; ky.owner[YAMASHIRO] = 0;
  const kyEv = runRound(ky, []).find((e) => e.type === 'kyoto');
  check('원정: 상경 금 +1·승점 +2', kyEv && kyEv.gold === 2 && kyEv.pts === 3);
  const qg = fresh(); qg.mods = [{ quellGold: 2 }, null, null, null]; qg.unrest[OWARI] = 1; fixOrder(qg, ['tax', 'march', 'recruit', 'build']);
  rig(qg, [[0, 0, 0, GRAY, GRAY]]);
  const qg0 = qg.gold[0], qEv = runRound(qg, [[{ prov: OWARI, kind: 'tax' }]]);
  check('원정: 봉기 진압하면 금 +2', qEv.some((e) => e.type === 'uprising' && e.hold) && qg.gold[0] === qg0 + 2 + qEv.find((e) => e.type === 'tax').gain);
  const sl = new DaimyoGame({ seed: 4, players: 6, slots: [1, 0, 2, 3, 4, 5] });
  check('원정: 자리 지정(오다가 다케다 자리)', E.HISTORIC[6].home[1].every((nm) => sl.owner[id(nm)] === 0) && throws(() => new DaimyoGame({ seed: 4, players: 6, slots: [0, 0, 2, 3, 4, 5] })));
  // AI 대국: 플레이어 자리(0)에만 가보, 끝까지 돌고 불변식·복제·재생 일치
  const AI = require('../shogun/js/ai.js');
  const opts = { seed: 77, players: 4, fame: false, mods: { 0: { atk: 1, atkFirst: 1, def: 1, taxN: 1, recruit: 1, build: 1, upkeep: 1, rebels: 1, seasonGold: 1, score: 1, region: 1, tower: 1 } } };
  const ag = new DaimyoGame(opts), rng = mul(9), log = []; let inv = true, guard = 0;
  while (!ag.isOver && guard++ < 200) { const m = AI.choose(ag, rng); log.push(m); ag.play(m); inv = inv && ag.seats.every((p) => total(ag, p) === SUPPLY) && ag.gold.every((x) => x >= 0); }
  const rp = E.replay(opts, log), cl = ag.clone();
  check('원정: 가보 AI 대국 완주·병력 총량 유지', ag.isOver && inv);
  check('원정: 이어하기 재생이 원래 판과 같음·복제가 mods 유지', snap(rp) === snap(ag) && JSON.stringify(cl.mods) === JSON.stringify(ag.mods) && cl.mods !== ag.mods);
}

let bad = 0;
const wins = [0, 0, 0, 0];
for (let s = 1; s <= 300; s++) {
  const g = new DaimyoGame({ seed: s * 31 }); const rng = mul(s);
  const log = [];
  let guard = 0;
  while (!g.isOver && guard++ < 100) {
    const m = randomPlan(g, rng);
    if (m.type === 'plan') m.orders = m.orders.filter((o) => o.kind !== 'march' || g.canMarch(o.prov, o.to));
    if (m.type === 'plan') { let mc = 0; m.orders = m.orders.filter((o) => o.kind !== 'march' || ++mc <= g.marchLimit()); }
    if (m.type === 'plan' && g.planErrors(g.current, m.orders).length) { bad++; break; }
    log.push(m); g.play(m);
    const okInv = g.seats.every((p) => total(g, p) === SUPPLY) && g.troops.every((t) => t >= 0) && g.reserve.every((r) => r >= 0) &&
      g.owner.every((o, i) => o !== null || g.well !== null) && g.gold.every((x) => x >= 0);
    if (!okInv) { bad++; if (bad < 4) console.log('  불변식 실패 seed', s); break; }
  }
  if (!g.isOver) { bad++; continue; }
  g.winners.forEach((w) => wins[w]++);
  const r = new DaimyoGame({ seed: s * 31 }); for (const m of log) r.play(m);
  if (snap(r) !== snap(g)) bad++;
}
// 25. 시작 배치: 흩어진(역사 본거지 섞기)·맞붙은(국경을 맞댄 무작위 거점)
{
  const E = await import('../shogun/js/engine.js').then((m) => m.default || m);
  const homeOf = (g, p) => E.PROV.filter((_, i) => g.owner[i] === p).map((x) => x.name).sort().join();
  const h0 = new DaimyoGame({ seed: 3, players: 4 }), h1 = new DaimyoGame({ seed: 3, players: 4, layout: 'hist' });
  check('배치 기본값 = 역사 배치(예전과 같음)', snap(h0) === snap(h1) && h0.layout === 'hist');
  const sh = new Set(); for (let k = 0; k < 20; k++) sh.add(homeOf(new DaimyoGame({ seed: k, players: 4, layout: 'shuffle' }), 0));
  const histSets = E.HISTORIC[4].home.map((l) => l.slice().sort().join());
  check('흩어진 배치: 역사 본거지 중 하나를 무작위로(여러 곳)', sh.size >= 3 && [...sh].every((x) => histSets.includes(x)));
  let okB = true, adj = true, diff = new Set();
  for (const n of [3, 4, 5, 6]) for (let k = 0; k < 30; k++) {
    const g = new DaimyoGame({ seed: k, players: n, layout: 'border' });
    for (const p of g.seats) {
      const mine = E.PROV.map((_, i) => i).filter((i) => g.owner[i] === p);
      const conn = mine.every((i) => E.NB[i].some((j) => mine.includes(j)));
      if (mine.length !== 3 || !conn || mine.includes(E.CAPITAL) || mine.some((i) => g.troops[i] !== 3) || total(g, p) !== SUPPLY) okB = false;
      if (!mine.some((i) => E.NB[i].some((j) => g.owner[j] !== null && g.owner[j] !== p))) adj = false;
    }
    diff.add(homeOf(g, 0));
  }
  check('맞붙은 배치: 가문마다 이어진 구니 3곳·병력 3·교토 제외·보급 일치', okB);
  check('맞붙은 배치: 모든 가문이 다른 가문과 국경을 맞댐', adj);
  check('맞붙은 배치: 판마다 다른 거점', diff.size >= 60, diff.size);
  let bad2 = false; try { new DaimyoGame({ layout: 'zigzag' }); } catch (e) { bad2 = true; }
  check('없는 배치 이름은 거부', bad2);
}

// 26. 외침: 왜구 습격·잇키 진격(opts.raids). 기본은 꺼짐.
{
  const r0 = new DaimyoGame({ seed: 8, players: 4 });
  check('외침 기본값 꺼짐', r0.raidsOn === false && r0.clone().raidsOn === false);
  let raids = 0, early = 0, kinds = new Set(), leadHits = 0, hits = 0, games = 0, goldOk = true, inlandWako = false;
  const INL = ['야마시로', '야마토', '오미', '미노', '시나노', '가이', '고즈케'].map((n) => PROV.findIndex((p) => p.name === n));
  for (let s = 1; s <= 60; s++) {
    const g = new DaimyoGame({ seed: s * 13, players: 4, raids: true }), rng = mul(s + 777);
    check.silent = true;
    while (!g.isOver) {
      const m = randomPlan(g, rng);
      if (m.type === 'plan') { let mc = 0; m.orders = m.orders.filter((o) => o.kind !== 'march' || (g.canMarch(o.prov, o.to) && ++mc <= g.marchLimit())); }
      const round = g.round, ev = g.play(m); let after = -1;
      for (const e of ev) if (e.type === 'raid') {
        raids++; kinds.add(e.kind); hits++; if (e.lead) leadHits++; if (round < 2) early++;
        if (e.kind === 'wako' && INL.includes(e.prov)) inlandWako = true;
        // 선두 견제로 한 계절에 두 번 올 수 있으니 앞에서부터 차례로 짝짓는다
        const ui = ev.findIndex((u, k) => k > after && u.type === 'uprising' && u.prov === e.prov && u.cause === e.kind); after = ui;
        const up = ui >= 0 ? ev[ui] : null;
        if (!up || up.hold !== e.hold || up.rebels > 2 + Math.ceil(round / 3)) goldOk = false;
      }
    }
    games++;
  }
  check('외침: 한 판 평균 2~4번', raids / games >= 2 && raids / games <= 4, (raids / games).toFixed(2));
  check('외침: 첫 계절엔 없음', early === 0);
  check('외침: 왜구·잇키 둘 다 나옴, 왜구는 내륙에 안 옴', kinds.has('wako') && kinds.has('ikki') && !inlandWako);
  check('외침: 안개 탑 봉기로 처리(세기 2+해)', goldOk);
  check('외침: 선두를 자주 노림(4인 무작위 몫 약 0.25보다 높게)', leadHits / hits > 0.3, (leadHits / hits).toFixed(2));
  const c = new DaimyoGame({ seed: 1, raids: true, layout: 'border' }).clone();
  check('복제에 외침·배치 설정 유지', c.raidsOn === true && c.layout === 'border');
}

// 27. 가문 고유 능력(opts.powers)
{
  const P = E.CLAN_POOL;
  check('가문 6개 모두 능력(이름·설명·보정)', P.every((c) => c.power && c.power.name && c.power.text && Object.keys(c.power.mods).length));
  const off = new DaimyoGame({ seed: 2, players: 6 }), on = new DaimyoGame({ seed: 2, players: 6, powers: true });
  check('능력 기본값 꺼짐', off.powers === null && off.modVal(0, 'tax') === 0);
  check('능력: 좌석 가문의 보정이 modVal에 더해짐', on.seats.every((p) => Object.entries(P[on.clans[p]].power.mods).every(([k, v]) => on.modVal(p, k) === v)));
  const both = new DaimyoGame({ seed: 2, players: 6, powers: true, mods: { 0: { tax: 2 } } });
  check('능력 + 가보 보정은 합산', both.modVal(0, 'tax') === 2 + (P[both.clans[0]].power.mods.tax || 0));
  check('복제에 능력 유지', JSON.stringify(on.clone().powers) === JSON.stringify(on.powers));
  // 오다 징세 +1: 같은 상황에서 금이 1 더
  const oda = on.clans.indexOf(0), prov = PROV.findIndex((_, i) => on.owner[i] === oda);
  check('오다 「낙시낙좌」 징세 금 +1', on.taxGain(oda, prov) === off.taxGain(off.clans.indexOf(0), prov) + 1);
}

// 28. 다회(opts.tea): 성 있는 구니에 축성 카드 = 금 3 → 승점 +1(교토 +2)
{
  const setup = (tea) => {
    const g = new DaimyoGame({ seed: 4, players: 4, tea });
    const p = 0, prov = PROV.findIndex((_, i) => g.owner[i] === p);
    g.castle[prov] = true; g.gold[p] = 5; g.phase = 'plan'; g.current = 0; g.kindOrder = ['build', 'tax', 'recruit', 'march']; g.edictOf = g.seats.map((q) => q);
    return [g, p, prov];
  };
  const playAll = (g, orders) => { let ev = []; for (const q of g.seats) ev = g.play({ type: 'plan', orders: q === 0 ? orders : [] }); return ev; };
  let [g, p, prov] = setup(true); const s0 = g.scores[p];
  let ev = playAll(g, [{ prov, kind: 'build' }]);
  const t = ev.find((e) => e.type === 'tea');
  check('다회: 금 −3·승점 +1·이벤트', t && t.pts === 1 && g.scores[p] - s0 >= 1 && ev.some((e) => e.type === 'tea' && e.cost === 3));
  [g, p, prov] = setup(false); ev = playAll(g, [{ prov, kind: 'build' }]);
  check('다회 꺼진 판: 성 있는 구니 축성은 무산(예전과 같음)', ev.some((e) => e.type === 'cancel' && e.kind === 'build') && !ev.some((e) => e.type === 'tea'));
  [g, p, prov] = setup(true); g.gold[p] = 2; ev = playAll(g, [{ prov, kind: 'build' }]);
  check('다회: 금 3 미만이면 무산', ev.some((e) => e.type === 'cancel' && e.kind === 'build') && !ev.some((e) => e.type === 'tea'));
  // AI가 다회를 실제로 고른다
  let teas = 0; for (let s = 1; s <= 6; s++) { const g2 = new DaimyoGame({ seed: s, players: 4, tea: true }); let k = 0; while (!g2.isOver && k++ < 600) for (const e of g2.play(require('../shogun/js/ai.js').choose(g2))) if (e.type === 'tea') teas++; }
  check('AI가 다회를 씀(6판에 1번 이상)', teas >= 1, teas);
}

// 29. 비밀 목표(opts.goals): 해마다 1장, 그해 결산에 이루면 +GOAL_PTS(4)
{
  const off = new DaimyoGame({ seed: 3, players: 4 });
  check('목표 기본값 꺼짐', !off.goalsOn && off.goals.every((x) => x === null));
  const g = new DaimyoGame({ seed: 3, players: 4, goals: true, tea: true });
  const ids = new Set(E.GOALS.map((x) => x.id));
  check('목표: 첫해 봄에 모든 가문이 1장씩', g.goals.every((x) => x && ids.has(x.id)) && g.goals.every((x) => x.id !== 'region' || Number.isInteger(x.region)));
  check('목표: 진척 계산(have/need)', g.seats.every((p) => { const q = g.goalProgress(p); return q && q.need >= 1 && q.have >= 0; }));
  const c = g.clone(); c.goalTrack.took[0] = 9;
  check('복제에 목표 유지(진척은 따로)', JSON.stringify(c.goals) === JSON.stringify(g.goals) && g.goalTrack.took[0] === 0);
  const off2 = new DaimyoGame({ seed: 3, players: 4, tea: true, goals: false });
  check('목표 꺼진 판에도 tea 등 다른 규칙은 같은 난수', off2.owner.join() === g.owner.join());
  // 결산: 이룬 가문만 +GOAL_PTS, 이벤트에 공개, 다음 해 새로 뽑음
  const AI = require('../shogun/js/ai.js');
  let seen = 0, okAdd = true, redraw = true, met = 0, tot = 0;
  for (let s = 1; s <= 8; s++) {
    const h = new DaimyoGame({ seed: s, players: 4, goals: true, tea: true, raids: true, powers: true }); let k = 0;
    while (!h.isOver && k++ < 700) {
      const pre = h.clone(); const ev = h.play(AI.choose(h)); const sc = ev.find((e) => e.type === 'score');
      if (!sc) continue; seen++;
      sc.goals.forEach((x, p) => { tot++; if (x.ok) met++; const base = sc.gain[p] - (x.ok ? E.GOAL_PTS : 0); if (base < 0) okAdd = false; });
      if (!h.isOver && h.round % 3 === 1 && !h.goals.every((x) => x)) redraw = false;
    }
  }
  check('결산 이벤트에 모든 가문 목표·성패 공개', seen >= 8);
  const only = new DaimyoGame({ seed: 3, players: 4, goals: [0] });
  check('goals 배열이면 그 자리만 목표(원정: 플레이어만)', only.goals[0] && only.goals.slice(1).every((x) => x === null) && only.clone().goalSeats.join() === '0');
  check('이룬 가문만 +GOAL_PTS(결산 점수에 포함)', okAdd);
  check('다음 해 봄에 새 목표', redraw);
  check('AI 목표 달성률 20~70%', met / tot >= 0.2 && met / tot <= 0.7, `${met}/${tot}`);
}

// 3인·5인·거점 고르기 무작위 대국: 불변식·재생 결정론
const variants = [{ players: 3 }, { players: 5 }, { players: 6 }, { players: 4, draft: true }, { players: 5, draft: true }, { players: 3, draft: true }, { players: 6, draft: true }, { players: 4, years: 10 }, { players: 4, layout: 'shuffle' }, { players: 6, layout: 'border' }, { players: 3, layout: 'border' }, { players: 4, layout: 'border', raids: true }, { players: 6, layout: 'shuffle', raids: true }, { players: 5, layout: 'border', raids: true, powers: true, tea: true }, { players: 4, layout: 'shuffle', raids: true, powers: true, tea: true, goals: true }, { players: 6, layout: 'border', raids: true, powers: true, tea: true, goals: true }];
const vWins = variants.map((v) => Array(v.players).fill(0));
variants.forEach((v, vi) => {
  for (let s = 1; s <= 60; s++) {
    const g = new DaimyoGame({ seed: s * 97 + vi, ...v }); const rng = mul(s + 1000 * vi); const log = [];
    let guard = 0;
    while (!g.isOver && guard++ < 1200) {
      const m = randomPlan(g, rng);
      if (m.type === 'plan') { let mc = 0; m.orders = m.orders.filter((o) => o.kind !== 'march' || (g.canMarch(o.prov, o.to) && ++mc <= g.marchLimit())); }
      log.push(m); g.play(m);
      if (!(g.seats.every((p) => total(g, p) === SUPPLY) && g.troops.every((t) => t >= 0) && g.gold.every((x) => x >= 0))) { bad++; console.log('  불변식 실패', JSON.stringify(v), s); break; }
    }
    if (!g.isOver) { bad++; continue; }
    g.winners.forEach((w) => vWins[vi][w]++);
    const r = new DaimyoGame({ seed: s * 97 + vi, ...v }); for (const m of log) r.play(m);
    if (snap(r) !== snap(g)) { bad++; console.log('  재생 불일치', JSON.stringify(v), s); }
  }
});
console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
variants.forEach((v, vi) => console.log(`• 무작위 60판 ${v.players}인${v.layout ? ' ' + v.layout : ''}${v.raids ? ' 외침' : ''}${v.powers ? ' 능력' : ''}${v.tea ? ' 다회' : ''}${v.goals ? ' 목표' : ''}${v.draft ? ' 거점 고르기' : ''}${v.years ? ` ${v.years}년` : ''}: 승리 ${vWins[vi].join(' / ')}`));
console.log(`• 무작위 300판 : 승리(공동 포함) ${wins.join(' / ')}`);
const ok = !fail && !bad;
console.log(`SHOGUN EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${bad} failures, 300+300 games)`);
process.exit(ok ? 0 : 1);
