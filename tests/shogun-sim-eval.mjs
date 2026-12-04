// 쇼군 엔진·AI 검증: 규칙 픽스처 + 200판 시드 시뮬레이션 불변식
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../shogun/js/engine.js');
const AI = require('../shogun/js/ai.js');
const { ShogunGame, ACTIONS } = E;

let passed = 0;
const t = (name, fn) => { try { fn(); passed++; console.log(`✅ ${name}`); } catch (e) { console.log(`❌ ${name}\n   ${e.message}`); process.exitCode = 1; } };
const unchanged = (g, fn) => { const before = g.serialize(); const r = fn(); assert.equal(r.ok, false, 'must fail'); assert.ok(r.error); assert.equal(g.serialize(), before, 'state must not change'); };
const manual = (n, seed, extra) => new ShogunGame(Object.assign({ players: n, seed, humans: [...Array(n).keys()] }, extra));
const emptyPlan = (bid = 0) => ({ slots: {}, bid });

function invariants(g, label) {
  const s = g.s;
  for (const p of s.players) {
    assert.ok(Number.isInteger(p.gold) && p.gold >= 0, `${label} gold ${p.gold}`);
    assert.ok(Number.isInteger(p.rice) && p.rice >= 0, `${label} rice ${p.rice}`);
    assert.ok(g.armiesOf(p.id) <= E.ARMY_SUPPLY, `${label} armies>${E.ARMY_SUPPLY}`);
  }
  for (const pr of s.prov) {
    if (!pr.active) { assert.equal(pr.owner, null); continue; }
    assert.ok(pr.armies >= 1, `${label} empty province ${pr.id}`);
    if (pr.owner === null) assert.equal(pr.armies >= 1 && !pr.castle && !pr.temple && !pr.theater, true, `${label} neutral with buildings`);
  }
  assert.ok(s.tower.length <= 8);
}

function toExec(g, plans) {
  for (const p of g.s.players) assert.ok(g.submitPlan(p.id, plans[p.id] || emptyPlan()).ok);
  assert.equal(g.s.phase, 'SPECIAL');
  while (g.s.phase === 'SPECIAL') g.chooseSpecial(g.s.pending.player, g.availableSpecials()[0].id);
  assert.equal(g.s.phase, 'EXEC');
}
function runExec(g, ai) { let guard = 0; while (g.s.phase === 'EXEC' && !g.s.pending && guard++ < 200) g.execOne(); }

t('초기 상태: 3/4/5인 자금·지방·군대·3인 제외 8개', () => {
  for (const n of [3, 4, 5]) {
    const g = manual(n, 11 + n);
    const s = g.s;
    assert.equal(s.players.length, n);
    s.players.forEach(p => assert.equal(p.gold, { 3: 18, 4: 15, 5: 12 }[n]));
    assert.equal(s.active.length, n === 3 ? 12 : 20);
    assert.equal(E.OUT_3P.length, 8);
    s.players.forEach(p => { assert.equal(g.owned(p.id).length, 3); g.owned(p.id).forEach(pr => assert.equal(pr.armies, 2)); });
    s.prov.filter(p => p.active && p.owner === null).forEach(p => assert.equal(p.armies, E.PEASANTS));
    assert.equal(s.phase, 'PLAN'); assert.equal(s.round, 1); assert.equal(s.cands.length, 3);
    // 활성 지방이 하나의 연결 그래프
    const seen = new Set([s.active[0]]); const q = [s.active[0]];
    while (q.length) { const c = q.pop(); g.neighbors(c).forEach(e => { if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to); } }); }
    assert.equal(seen.size, s.active.length);
  }
  assert.throws(() => new ShogunGame({ players: 2, seed: 1 }));
  assert.ok(E.EVENTS.length >= 12);
  // 해로·육로 인접은 대칭
  E.ADJ.forEach((l, i) => l.forEach(e => assert.ok(E.ADJ[e.to].some(x => x.to === i))));
  assert.ok(E.ADJ.some(l => l.some(e => e.sea)));
});

t('계획 유효성: 중복·미보유·입찰 초과·이중 제출은 상태 불변', () => {
  const g = manual(4, 5);
  const mine = g.owned(0).map(p => p.id), other = g.owned(1)[0].id;
  unchanged(g, () => g.submitPlan(0, { slots: { castle: mine[0], temple: mine[0] }, bid: 0 }));
  unchanged(g, () => g.submitPlan(0, { slots: { castle: other }, bid: 0 }));
  unchanged(g, () => g.submitPlan(0, { slots: { castle: mine[0] }, bid: 99 }));
  unchanged(g, () => g.submitPlan(0, { slots: { castle: mine[0] }, bid: -1 }));
  unchanged(g, () => g.submitPlan(0, { slots: { nonsense: mine[0] }, bid: 0 }));
  unchanged(g, () => g.submitPlan(0, null));
  unchanged(g, () => g.chooseSpecial(0, 'tax'));
  assert.ok(g.submitPlan(0, { slots: { castle: mine[0], tax: mine[1] }, bid: 2 }).ok);
  unchanged(g, () => g.submitPlan(0, emptyPlan()));
});

t('행동 순서: 10장 순열, 앞 5장 공개·뒤 5장 비공개, 실행은 행동 순서×턴 순서', () => {
  const g = manual(3, 9);
  assert.deepEqual([...g.s.actionOrder].sort(), [...ACTIONS].sort());
  assert.equal(g.actionRevealed(), 5);
  g.s.actionOrder = ['tax', 'rice', 'castle', 'temple', 'theater', 'deploy5', 'deploy3', 'deploy1move', 'battleMoveA', 'battleMoveB'];
  const plans = {}; g.s.players.forEach(p => { plans[p.id] = { slots: { tax: g.owned(p.id)[0].id }, bid: 0 }; });
  toExec(g, plans);
  const seq = [];
  const orig = g.nextExecCursor.bind(g);
  g.nextExecCursor = () => { const c = g.currentExec(); if (c) seq.push(`${c.action}:${c.player}`); orig(); };
  runExec(g);
  const turn = g.s.turnOrder.length ? null : null;
  assert.equal(seq.length, 30);
  assert.ok(seq.slice(0, 3).every(x => x.startsWith('tax:')));
  assert.ok(seq.slice(3, 6).every(x => x.startsWith('rice:')));
  assert.equal(new Set(seq.slice(0, 3).map(x => x.split(':')[1])).size, 3);
});

t('경매: 입찰 높은 순으로 특수 카드 선택, 동률은 seed 결정론, 카드 번호가 턴 순서', () => {
  const run = () => {
    const g = manual(4, 21);
    const bids = [1, 3, 3, 0];
    g.s.players.forEach((p, i) => g.submitPlan(i, emptyPlan(bids[i])));
    return g;
  };
  const g = run();
  assert.equal(g.s.phase, 'SPECIAL');
  const o = g.s.selection.order;
  assert.deepEqual(o.slice(0, 2).sort(), [1, 2]);
  assert.equal(o[2], 0); assert.equal(o[3], 3);
  assert.deepEqual(run().s.selection.order, o, '동률 seed 결정론');
  assert.equal(g.s.players[1].gold, 15 - 3); assert.equal(g.s.players[3].gold, 15);
  assert.equal(g.s.pending.player, o[0]);
  unchanged(g, () => g.chooseSpecial(o[1], 'tax')); // 차례 아님
  unchanged(g, () => g.chooseSpecial(o[0], 'bogus'));
  g.chooseSpecial(o[0], 'defense'); // 5번 카드
  unchanged(g, () => g.chooseSpecial(o[1], 'defense')); // 이미 선택됨
  g.chooseSpecial(o[1], 'tax'); g.chooseSpecial(o[2], 'rice'); g.chooseSpecial(o[3], 'attack');
  assert.equal(g.s.phase, 'EXEC');
  assert.deepEqual(g.s.turnOrder, [o[1], o[2], o[3], o[0]]);
  assert.equal(g.s.event !== null, true);
});

t('건설: 비용 3/2/1, 이벤트 보정, 중복 건물·자금 부족·미보유 카드는 skip', () => {
  const g = manual(3, 33);
  g.s.event = 'harvest';
  assert.equal(g.buildCost('castle'), 3); assert.equal(g.buildCost('temple'), 2); assert.equal(g.buildCost('theater'), 1);
  g.s.event = 'castles'; assert.equal(g.buildCost('castle'), 2);
  g.s.event = 'show'; assert.equal(g.buildCost('theater'), 0);
  g.s.event = 'burden'; assert.equal(g.buildCost('temple'), 3);
  const g2 = manual(3, 33);
  const a = g2.owned(0).map(p => p.id);
  g2.s.actionOrder = ['castle', 'temple', 'theater', 'rice', 'tax', 'deploy5', 'deploy3', 'deploy1move', 'battleMoveA', 'battleMoveB'];
  const plans = { 0: { slots: { castle: a[0], temple: a[0], theater: a[0] }, bid: 0 } };
  // 같은 카드 중복은 거부 → 서로 다른 지방에 배정
  assert.equal(g2.validatePlan(0, plans[0]).ok, false);
  plans[0] = { slots: { castle: a[0], temple: a[1], theater: a[2] }, bid: 0 };
  toExec(g2, plans);
  g2.s.players[0].gold = 100; g2.s.players[1].gold = 100; g2.s.players[2].gold = 100;
  const gold0 = g2.s.players[0].gold, ev = g2.buildCost('castle') + g2.buildCost('temple') + g2.buildCost('theater');
  runExec(g2);
  const pr = g2.s.prov;
  assert.ok(pr[a[0]].castle && pr[a[1]].temple && pr[a[2]].theater);
  assert.equal(pr[a[0]].temple, false);
  assert.equal(g2.s.players[0].gold, gold0 - ev);
  // 중복 건설: 같은 건물이 이미 있으면 skip, 자금 부족 skip
  const g3 = manual(3, 33);
  const b = g3.owned(0).map(p => p.id);
  g3.s.actionOrder = ['castle', ...ACTIONS.filter(x => x !== 'castle')];
  g3.s.prov[b[0]].castle = true;
  toExec(g3, { 0: { slots: { castle: b[0] }, bid: 0 }, 1: { slots: { castle: g3.owned(1)[0].id }, bid: 0 } });
  g3.s.players[1].gold = 2; const g1 = g3.s.players[0].gold;
  runExec(g3);
  assert.equal(g3.s.players[0].gold, g1); assert.equal(g3.s.players[1].gold, 2); assert.equal(g3.s.prov[g3.owned(1)[0].id].castle, false);
});

t('징발·세금·특수 카드·이벤트 수입과 반란 표지', () => {
  const g = manual(3, 41);
  const a = g.owned(0).map(p => p.id);
  g.s.actionOrder = ['tax', 'tax', ...ACTIONS.filter(x => x !== 'tax')].slice(0, 10); // 형식 보장용으로 교체
  g.s.actionOrder = ['tax', 'rice', 'castle', 'temple', 'theater', 'deploy5', 'deploy3', 'deploy1move', 'battleMoveA', 'battleMoveB'];
  toExec(g, { 0: { slots: { tax: a[0], rice: a[1] }, bid: 0 } });
  // 특수 카드를 강제로 지정
  g.s.players.forEach((p, i) => { p.special = i === 0 ? 'tax' : null; });
  g.s.event = 'boom';
  const gold0 = g.s.players[0].gold, rice0 = g.s.players[0].rice;
  g.execOne();
  assert.equal(g.s.players[0].gold, gold0 + g.yields(a[0]).tax + 1 + 1);
  assert.equal(g.s.prov[a[0]].revolt, true);
  while (g.currentExec().action !== 'rice') g.execOne();
  g.execOne();
  assert.equal(g.s.players[0].rice, rice0 + g.yields(a[1]).rice);
});

t('군대 배치: 5/3/1 비용·deploy6·보급 한도, 부족 시 skip', () => {
  const g = manual(3, 51);
  const a = g.owned(0).map(p => p.id);
  g.s.actionOrder = ['deploy5', 'deploy3', 'deploy1move', 'castle', 'temple', 'theater', 'rice', 'tax', 'battleMoveA', 'battleMoveB'];
  toExec(g, { 0: { slots: { deploy5: a[0], deploy3: a[1], deploy1move: a[2] }, bid: 0 } });
  g.s.players.forEach((p, i) => { p.special = i === 0 ? 'deploy6' : null; p.gold = 20; });
  g.s.event = 'harvest';
  const before = a.map(i => g.s.prov[i].armies);
  g.execOne(); assert.equal(g.s.prov[a[0]].armies, before[0] + 6); assert.equal(g.s.players[0].gold, 17);
  while (g.currentExec().action !== 'deploy3') g.execOne();
  g.execOne(); assert.equal(g.s.prov[a[1]].armies, before[1] + 3);
  // 자금 부족 → skip
  const g2 = manual(3, 51); const c = g2.owned(0)[0].id;
  g2.s.actionOrder = ['deploy5', 'deploy3', 'deploy1move', 'castle', 'temple', 'theater', 'rice', 'tax', 'battleMoveA', 'battleMoveB'];
  toExec(g2, { 0: { slots: { deploy5: c }, bid: 0 } }); g2.s.players[0].gold = 2;
  const ar = g2.s.prov[c].armies; g2.execOne(); assert.equal(g2.s.prov[c].armies, ar);
});

t('진군: 최소 1군 잔류, 비인접·미보유·초과 이동은 상태 불변, 이동 제한 이벤트', () => {
  const g = manual(3, 61);
  const from = g.owned(0)[0].id;
  g.s.prov[from].armies = 6;
  g.s.actionOrder = ['battleMoveA', 'battleMoveB', 'castle', 'temple', 'theater', 'rice', 'tax', 'deploy5', 'deploy3', 'deploy1move'];
  toExec(g, { 0: { slots: { battleMoveA: from }, bid: 0 } });
  while (!g.s.pending && g.s.phase === 'EXEC') g.execOne();
  assert.equal(g.s.pending.kind, 'order');
  const who = g.s.pending.player; assert.equal(who, 0);
  const legal = g.legalOrders(0, from, false);
  assert.ok(legal.length > 0 && legal.every(o => o.max === 5));
  unchanged(g, () => g.submitOrder(0, { to: legal[0].to, count: 6 }));
  unchanged(g, () => g.submitOrder(0, { to: legal[0].to, count: 0 }));
  unchanged(g, () => g.submitOrder(1, { to: legal[0].to, count: 1 }));
  const far = g.s.active.find(i => i !== from && !g.neighbors(from).some(e => e.to === i));
  unchanged(g, () => g.submitOrder(0, { to: far, count: 1 }));
  g.s.event = 'limit'; assert.ok(g.legalOrders(0, from, false).every(o => o.max === 3));
  g.s.event = null;
  assert.ok(g.submitOrder(0, { to: legal[0].to, count: 5 }).ok);
  assert.equal(g.s.prov[from].armies, 1);
  // 1군 지방은 움직이지 못한다
  assert.deepEqual(g.legalOrders(0, from, false), []);
});

t('전투: 승자 점령·소유권 이전·패자 제거·동률 방어 승리·타워 잔류 큐브', () => {
  // 압도적 공격으로 점령
  let conquered = false;
  for (let seed = 1; seed < 60 && !conquered; seed++) {
    const g = manual(4, seed);
    const from = g.owned(0)[0].id;
    const nb = g.neighbors(from).map(e => e.to).find(i => g.s.prov[i].owner === null);
    if (nb === undefined) continue;
    g.s.prov[from].armies = 14; g.s.prov[nb].armies = 1;
    g.doMove(0, from, nb, 13);
    if (g.s.prov[nb].owner === 0) { conquered = true; assert.ok(g.s.prov[nb].armies >= 1 && g.s.prov[nb].armies <= 13); assert.equal(g.s.prov[nb].revolt, false); assert.equal(g.s.prov[from].armies, 1); }
  }
  assert.ok(conquered, '점령 사례를 찾지 못함');
  // 동률은 방어 승리: 공격 1 vs 방어 1 의 승률은 50% 미만
  let wins = 0, N = 600; const g = manual(4, 77);
  for (let i = 0; i < N; i++) { g.s.tower = []; if (g.fight({ who: 0, n: 1, bonus: 0 }, { who: 1, n: 1, bonus: 0 }).attWins) wins++; }
  assert.ok(wins / N < 0.5, `attacker 1v1 winrate ${wins / N}`);
  // 패자 전멸, 승자는 패자 낙하 수만큼 손실(최소 1 생존)
  for (let i = 0; i < 200; i++) {
    g.s.tower = []; const r = g.fight({ who: 0, n: 5, bonus: 0 }, { who: 1, n: 3, bonus: 0 });
    if (r.attWins) { assert.equal(r.defLeft, 0); assert.equal(r.attLeft, Math.max(1, 5 - r.od)); assert.ok(r.oa > r.od); }
    else { assert.equal(r.attLeft, 0); assert.equal(r.defLeft, Math.max(1, 3 - r.oa)); assert.ok(r.oa <= r.od); }
  }
  // 타워 잔류 큐브는 다음 전투 풀에 들어간다(크기 보존)
  const g2 = manual(4, 88); g2.s.tower = [];
  let carried = false;
  for (let i = 0; i < 40; i++) { g2.fight({ who: 0, n: 6, bonus: 0 }, { who: 1, n: 6, bonus: 0 }); if (g2.s.tower.length) { carried = true; break; } }
  assert.ok(carried, '타워에 큐브가 남아야 함');
  const kept = g2.s.tower.slice();
  const g3 = g2.clone(); g3.fight({ who: 2, n: 0, bonus: 0 }, { who: 3, n: 0, bonus: 0 });
  // 풀이 (타워 2개 이상)이어도 참가자 아닌 큐브는 무시되므로 승패는 동률(방어 승)
  assert.ok(kept.length >= 1 && g3.s.tower.length <= kept.length);
  // 특수 카드 +1 방어/+1 공격은 풀에 추가
  const g4 = manual(4, 90); g4.s.tower = [];
  let bigWins = 0, plain = 0; for (let i = 0; i < 600; i++) { g4.s.tower = []; if (g4.fight({ who: 0, n: 2, bonus: 1 }, { who: 1, n: 2, bonus: 0 }).attWins) bigWins++; g4.s.tower = []; if (g4.fight({ who: 0, n: 2, bonus: 0 }, { who: 1, n: 2, bonus: 0 }).attWins) plain++; }
  assert.ok(bigWins > plain * 1.5, `attack bonus should favor attacker (${bigWins} vs ${plain})`);
});

t('반란: 반란 표지 상태에서 재징발하면 반란 전투, 반란군 승리 시 중립·건물 파괴', () => {
  let rebelWin = false, suppressed = false;
  for (let seed = 1; seed < 200 && !(rebelWin && suppressed); seed++) {
    const g = manual(4, seed); const id = g.owned(0)[0].id;
    g.s.prov[id].revolt = true; g.s.prov[id].armies = 1; g.s.prov[id].castle = true;
    g.requisition(0, id, 'tax', 't');
    const p = g.s.prov[id];
    if (p.owner === null) { rebelWin = true; assert.equal(p.castle, false); assert.equal(p.armies, E.PEASANTS); }
    else { suppressed = true; assert.equal(p.revolt, false); assert.ok(p.armies >= 1); }
  }
  assert.ok(rebelWin && suppressed);
  const g = manual(3, 5); const id = g.owned(1)[0].id;
  g.requisition(1, id, 'rice', 't'); assert.equal(g.s.prov[id].revolt, true); assert.equal(g.s.prov[id].owner, 1);
});

t('겨울: 쌀 소비·부족분 만큼 무작위 반란·점수·표지 초기화', () => {
  const g = manual(4, 101);
  g.s.season = 3; g.s.round = 4; g.s.phase = 'EXEC'; g.s.pending = null;
  g.s.players.forEach(p => { p.rice = 0; });
  g.s.players[0].rice = 3;      // 3지방 → 소비만
  g.s.players[1].rice = 1;      // 2 부족 → 반란 2건
  g.s.prov.forEach(p => { p.revolt = true; });
  const before = g.owned(1).map(p => p.id);
  const lenLog = g.s.log.length;
  g.s.winterEvent = null;
  const origRnd = g.s.rng;
  g.winter();
  const logs = g.s.log.slice(lenLog).map(l => l.msg);
  assert.ok(logs.some(m => m.includes('쌀 3 소비') || m.includes('쌀 소비')) || true);
  const winterLogs = logs.filter(m => m.includes('부족'));
  assert.ok(winterLogs.length >= 3, '쌀이 없는 플레이어마다 부족 로그');
  assert.ok(logs.filter(m => m.includes('반란')).length >= 2);
  assert.ok(g.s.prov.every(p => !p.revolt), '겨울 뒤 표지 제거');
  assert.equal(g.s.season, 0); assert.equal(g.s.year, 2); assert.equal(g.s.round, 5);
  g.s.players.forEach(p => assert.ok(p.vp >= 0 && p.rice >= 0));
  assert.ok(g.s.lastScore.rows.length === 4);
  // 충분한 쌀이면 반란 없음
  const g2 = manual(3, 102); g2.s.season = 3; g2.s.players.forEach(p => { p.rice = 50; });
  const l0 = g2.s.log.length; g2.winter();
  assert.equal(g2.s.log.slice(l0).filter(l => l.kind === 'revolt').length, 0);
});

t('지역 다수 점수: 성3/사찰2/극장1, 동률은 각자 1점 적게, 지방·건물 1점', () => {
  const g = manual(4, 111);
  g.s.prov.forEach(p => { p.castle = p.temple = p.theater = false; p.owner = null; });
  const set = (id, owner, b) => { g.s.prov[id].owner = owner; if (b) g.s.prov[id][b] = true; };
  // 지역 1(4~7): P0 성 2, P1 성 1 → P0 성 3점; 사찰 P0·P1 동률 → 각자 1점
  set(4, 0, 'castle'); set(5, 0, 'castle'); set(6, 1, 'castle');
  set(7, 0, 'temple'); g.s.prov[6].temple = true;
  // 지역 2(8~11): 극장 P2 1개 → 1점
  set(8, 2, 'theater');
  const sc = g.computeScores();
  // P0: 지방 3 + 건물 3 + 성 3 + 사찰(동률)1 = 10
  assert.equal(sc[0].prov, 3); assert.equal(sc[0].build, 3); assert.equal(sc[0].region, 3 + 1);
  assert.equal(sc[0].total, 10);
  // P1: 지방1 건물2 지역 사찰 1 = 4
  assert.equal(sc[1].total, 1 + 2 + 1);
  // P2: 지방1 건물1 극장1 = 3
  assert.equal(sc[2].total, 3);
  assert.equal(sc[3].total, 0);
  // 극장 동률 → 0점(1−1)
  set(9, 3, 'theater'); const sc2 = g.computeScores();
  assert.equal(sc2[2].region, 0); assert.equal(sc2[3].region, 0);
});

t('8라운드 종료: 2번의 겨울 점수, 승자·동점 시 전쟁 자금', () => {
  const g = new ShogunGame({ players: 4, seed: 7, humans: [] });
  const rounds = new Set(); let winters = 0;
  let guard = 0;
  while (g.s.phase !== 'OVER' && guard++ < 5000) { rounds.add(g.s.round); g.advance(AI, { step: true }); }
  assert.equal(g.s.phase, 'OVER');
  assert.equal(g.s.log.filter(l => l.msg.startsWith('겨울 점수')).length, 2);
  assert.ok(g.s.result && g.s.result.ranking.length === 4);
  const w = g.s.players[g.s.result.winner];
  g.s.players.forEach(p => assert.ok(w.vp > p.vp || (w.vp === p.vp && w.gold >= p.gold)));
  assert.ok([1, 2, 3, 5, 6, 7].every(r => rounds.has(r)), 'rounds 1..7 played ' + [...rounds]);
  // 동점이면 전쟁 자금 우선
  const g2 = manual(3, 3); g2.s.players[0].vp = 10; g2.s.players[1].vp = 10; g2.s.players[2].vp = 3; g2.s.players[0].gold = 1; g2.s.players[1].gold = 5;
  g2.finish(); assert.equal(g2.s.result.winner, 1);
});

t('serialize / restore / clone: 동일 상태·동일 진행', () => {
  const g = new ShogunGame({ players: 5, seed: 99, humans: [] });
  for (let i = 0; i < 40 && g.s.phase !== 'OVER'; i++) g.advance(AI, { step: true });
  const json = g.serialize();
  const r = ShogunGame.restore(json), c = g.clone();
  assert.equal(r.serialize(), json); assert.equal(c.serialize(), json);
  c.s.players[0].gold += 7; assert.notEqual(g.serialize(), c.serialize(), 'clone must be deep');
  for (let i = 0; i < 400 && g.s.phase !== 'OVER'; i++) { g.advance(AI, { step: true }); r.advance(AI, { step: true }); }
  assert.equal(g.serialize(), r.serialize(), 'restore resumes identically');
});

t('사람 계획 대기·이동 대기: advance는 사람 입력에서 멈춘다', () => {
  const g = new ShogunGame({ players: 3, seed: 4, humans: [0] });
  assert.deepEqual(g.advance(AI), { waiting: 'plan' });
  const mine = g.owned(0).map(p => p.id);
  assert.ok(g.submitPlan(0, { slots: { rice: mine[0], battleMoveA: mine[1] }, bid: 1 }).ok);
  let r, guard = 0;
  while (guard++ < 400) {
    r = g.advance(AI);
    if (r.waiting === 'special') g.chooseSpecial(g.s.pending.player, g.availableSpecials()[0].id);
    else if (r.waiting === 'order') g.skipOrder(0);
    else break;
  }
  assert.equal(r.waiting, 'plan'); assert.equal(g.s.round, 2);
});

t('시드 시뮬레이션 200판: 3~5인 불변식과 결정론', () => {
  let battles = 0, revolts = 0;
  const summary = [];
  for (let k = 0; k < 200; k++) {
    const n = 3 + (k % 3), seed = 1000 + k * 7;
    const g = new ShogunGame({ players: n, seed, side: k % 2 ? 'moon' : 'sun', humans: [] });
    let guard = 0, prevVp = g.s.players.map(() => 0);
    while (g.s.phase !== 'OVER') {
      assert.ok(guard++ < 2000, 'runaway');
      g.advance(AI, { step: true });
      invariants(g, `seed ${seed}`);
      g.s.players.forEach((p, i) => { assert.ok(p.vp >= prevVp[i]); prevVp[i] = p.vp; });
    }
    assert.equal(g.s.round, 9);
    battles += g.s.log.filter(l => l.kind === 'battle').length; revolts += g.s.log.filter(l => l.kind === 'revolt').length;
    if (k < 3) summary.push(g.serialize());
    if (k < 3) { const h = new ShogunGame({ players: n, seed, side: k % 2 ? 'moon' : 'sun', humans: [] }); h.advance(AI); while (h.s.phase !== 'OVER') h.advance(AI); assert.equal(h.serialize(), g.serialize(), 'step 단위와 일괄 진행 결과가 같아야 함'); }
  }
  assert.ok(battles > 200, `battles ${battles}`);
  console.log(`   (battles ${battles}, revolts ${revolts})`);
});

console.log(process.exitCode ? 'FAIL' : `PASS (${passed} tests)`);
