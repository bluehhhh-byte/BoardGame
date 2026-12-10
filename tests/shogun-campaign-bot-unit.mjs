// 쇼군 영지 원정(v7 탑 합전) 자동 진행 봇(shogun/js/campaign-bot.js) 단위 검증. 사용: node tests/shogun-campaign-bot-unit.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const C = require('../shogun/js/campaign.js');
const B = require('../shogun/js/campaign-bot.js');

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } }

// 첫 전투에 들어가 손패·탑·적을 원하는 대로 꾸민다
function combatWith(hand, opts) {
  opts = opts || {};
  const g = new C.Run({ seed: 7 });
  g.travel(g.mapChoices()[0]);
  const c = g.combat;
  c.hand = hand.map((id, i) => ({ uid: 1000 + i, id, up: false }));
  c.draw = []; c.discard = [];
  c.energy = opts.energy != null ? opts.energy : 3;
  c.block = opts.block || 0;
  g.tower = (opts.tower || 'ggg').split('').map(ch => (ch === 'k' ? { c: 'k', u: 1 } : { c: ch }));
  c.put = opts.put != null ? opts.put : 2;
  c.foes.forEach(f => { f.intent = { name: '시험', cubes: 2, dmg: 3 }; f.block = 0; });
  if (opts.genHp != null) c.foes[0].hp = opts.genHp;
  return g;
}
const idOf = (g, i) => g.combat.hand[i] && g.combat.hand[i].id;

// 1) API 모양
['cardValue', 'threat', 'chooseTarget', 'chooseCombatCard', 'playCombatTurn', 'chooseNode', 'chooseReward', 'step', 'playRun'].forEach(k => ok(typeof B[k] === 'function', k + ' 있음'));

// 2) threat: 탑 속 검은 큐브가 많을수록 큼, 없으면 0
{
  const a = combatWith(['slash'], { tower: 'ggg' });
  const b = combatWith(['slash'], { tower: 'kkkkk' });
  ok(B.threat(a) === 0, '검은 큐브 없으면 위협 0');
  ok(B.threat(b) > 0, '검은 큐브 있으면 위협 > 0');
}
// 3) 비전 카드 먼저
{
  const g = combatWith(['slash', 'ironwall', 'guard']);
  ok(idOf(g, B.chooseCombatCard(g)) === 'ironwall', '비전 먼저');
}
// 4) 위협이 크면 방어(푸른) 카드
{
  const g = combatWith(['slash', 'guard', 'slash'], { tower: 'kkkkkkk', put: 4 });
  ok(idOf(g, B.chooseCombatCard(g)) === 'guard', '위협 크면 막기');
}
// 5) 위협 없으면 공격
{
  const g = combatWith(['guard', 'slash', 'guard'], { tower: 'ggg' });
  ok(idOf(g, B.chooseCombatCard(g)) === 'slash', '위협 없으면 베기');
}
// 6) 보이는 검은 큐브가 있으면 쐐기를 막기보다 먼저
{
  const g = combatWith(['guard', 'wedge'], { tower: 'kkkg', put: 4 });
  ok(idOf(g, B.chooseCombatCard(g)) === 'wedge', '보이는 검은 큐브엔 쐐기');
}
// 7) 장수를 바로 쓰러뜨릴 수 있으면 확정 피해 카드
{
  const g = combatWith(['guard', 'iai'], { tower: 'kkkkkk', genHp: 5 });
  const i = B.chooseCombatCard(g);
  ok(idOf(g, i) === 'iai' && g.combat.target === 0, '장수 마무리: 일섬, 대상 장수');
}
// 8) 쓸 카드 없으면 -1
{
  const g = combatWith(['doubt', 'slash'], { energy: 0 });
  ok(B.chooseCombatCard(g) === -1, '쓸 카드 없으면 -1');
}
// 9) chooseTarget: smart는 살아 있는 적 번호, random은 결정론
{
  const g = combatWith(['slash']);
  const t = B.chooseTarget(g, 'smart', C.rng32(1));
  ok(g.combat.foes[t] && g.combat.foes[t].alive, 'smart 대상은 살아 있는 적');
  g.combat.foes[1].alive = false; g.combat.foes[1].hp = 0;
  ok(B.chooseTarget(g, 'smart', C.rng32(1)) !== 1, '죽은 부대는 대상 아님');
  const a = B.chooseTarget(g, 'random', C.rng32(3)), b = B.chooseTarget(g, 'random', C.rng32(3));
  ok(a === b && g.combat.foes[a].alive, 'random 대상 결정론·생존');
}
// 10) playCombatTurn: 차례를 끝까지 하고 넘긴다
{
  const g = combatWith(['slash', 'slash', 'guard']);
  const t = g.combat.turn;
  B.playCombatTurn(g, 'smart', C.rng32(1));
  ok(g.phase !== 'combat' || g.combat.turn === t + 1, 'playCombatTurn 후 다음 차례');
  const h = combatWith(['slash', 'guard']);
  B.playCombatTurn(h, 'random', C.rng32(2));
  ok(h.phase !== 'combat' || h.combat.turn === 2, 'random도 차례 넘김');
}
// 11) cardValue: 묶음 시너지, 강화, 잡념
{
  const g = new C.Run({ seed: 3 });
  const base = B.cardValue(g, 'flip', false);
  g.deck.push({ id: 'wedge', up: false }, { id: 'shake', up: false }, { id: 'scheme', up: false });
  ok(B.cardValue(g, 'flip', false) > base, '탑술 묶음 시너지');
  ok(B.cardValue(g, 'charge', true) > B.cardValue(g, 'charge', false), '강화가 더 값짐');
  ok(B.cardValue(g, 'doubt', false) < 0, '번뇌 음수');
}
// 12) chooseReward
{
  const g = new C.Run({ seed: 11 });
  g.deck.push({ id: 'ambush', up: false }, { id: 'hidden', up: false }, { id: 'ambush', up: false });
  g.reward = { kind: 'fight', gold: 10, goldTaken: false, cards: [{ id: 'breath', up: false }, { id: 'signal', up: false }, { id: 'palisade', up: false }], cardDone: false, relic: null, relicTaken: false };
  g.phase = 'reward';
  ok(B.chooseReward(g, 'smart', C.rng32(1)) === 1, 'smart는 매복 묶음 카드(기습 신호)');
  const a = B.chooseReward(g, 'random', C.rng32(5)), b = B.chooseReward(g, 'random', C.rng32(5));
  ok(a === b && a >= 0 && a < 3, 'random 결정론');
}
// 13) chooseNode
{
  const g = new C.Run({ seed: 5 });
  g.map.rows[0] = [{ x: 0, y: 0, type: 'elite', next: [] }, { x: 2, y: 0, type: 'rest', next: [] }];
  g.hp = 15;
  ok(B.chooseNode(g, 'smart', C.rng32(1)) === 2, 'HP 낮으면 휴식');
  g.hp = 70;
  ok(B.chooseNode(g, 'smart', C.rng32(1)) === 0, 'HP 높으면 정예');
}
// 14) playRun: 끝까지, 재현성, 탑 시드만 바꿀 수 있음
{
  let done = 0;
  for (let s = 1; s <= 12; s++) { const r = B.playRun({ seed: s }, { pick: s % 2 ? 'smart' : 'random' }); if (r && typeof r.win === 'boolean') done++; }
  ok(done === 12, 'playRun 12판 끝남');
  const a = B.playRun({ seed: 42 }, { pick: 'smart' }), b = B.playRun({ seed: 42 }, { pick: 'smart' });
  ok(a.score === b.score && a.floor === b.floor, 'playRun 재현성');
  const c = B.playRun({ seed: 42, towerSeed: 999 }, { pick: 'smart' });
  ok(typeof c.win === 'boolean', '탑 시드 지정 가능');
}

console.log(`campaign-bot: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
