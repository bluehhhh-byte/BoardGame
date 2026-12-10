// 쇼군 영지 원정(v6) 자동 진행 봇(shogun/js/campaign-bot.js) 단위 검증. 사용: node tests/shogun-campaign-bot-unit.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const C = require('../shogun/js/campaign.js');
const B = require('../shogun/js/campaign-bot.js');

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } }

// 전투 상태를 직접 꾸미는 도우미: 첫 전투에 들어간 뒤 손패·적 의도를 바꾼다
function combatWith(hand, intent, opts) {
  opts = opts || {};
  const g = new C.Run({ seed: 7 });
  g.travel(g.mapChoices()[0]);
  const c = g.combat;
  c.hand = hand.map((id, i) => ({ uid: 1000 + i, id, up: false }));
  c.draw = []; c.discard = [];
  c.energy = opts.energy != null ? opts.energy : 3;
  c.block = opts.block || 0;
  c.enemy.hp = opts.enemyHp || 40; c.enemy.maxHp = 48;
  c.enemy.intent = Object.assign({ id: 'test', name: '시험' }, intent);
  return g;
}

// 1) API 모양
ok(typeof B.playCombatTurn === 'function', 'playCombatTurn 있음');
ok(typeof B.chooseNode === 'function', 'chooseNode 있음');
ok(typeof B.chooseReward === 'function', 'chooseReward 있음');
ok(typeof B.cardValue === 'function', 'cardValue 있음');
ok(typeof B.step === 'function', 'step 있음');
ok(typeof B.playRun === 'function', 'playRun 있음');

// 2) 비전 카드를 먼저 쓴다
{
  const g = combatWith(['slash', 'ironwall', 'guard'], { dmg: 5 });
  const played = B.chooseCombatCard(g);
  ok(g.combat.hand[played] && g.combat.hand[played].id === 'ironwall', '비전 먼저: ironwall');
}
// 3) 큰 공격이 오면 방어 카드를 먼저 쓴다
{
  const g = combatWith(['slash', 'guard', 'slash'], { dmg: 20 });
  const i = B.chooseCombatCard(g);
  ok(g.combat.hand[i].id === 'guard', '위협 시 막기 먼저');
}
// 4) 공격이 안 오면 공격 카드를 쓴다
{
  const g = combatWith(['guard', 'slash', 'guard'], { block: 8 });
  const i = B.chooseCombatCard(g);
  ok(g.combat.hand[i].id === 'slash', '위협 없으면 공격');
}
// 5) 이미 방어가 충분하면 공격
{
  const g = combatWith(['guard', 'slash'], { dmg: 6 }, { block: 10 });
  const i = B.chooseCombatCard(g);
  ok(g.combat.hand[i].id === 'slash', '방어 충분하면 공격');
}
// 6) 마무리 가능하면 위협이 있어도 공격
{
  const g = combatWith(['guard', 'slash'], { dmg: 30 }, { enemyHp: 5 });
  const i = B.chooseCombatCard(g);
  ok(g.combat.hand[i].id === 'slash', '처치 가능하면 공격');
}
// 7) 쓸 카드가 없으면 -1
{
  const g = combatWith(['doubt', 'slash'], { dmg: 5 }, { energy: 0 });
  ok(B.chooseCombatCard(g) === -1, '쓸 카드 없으면 -1');
}
// 8) playCombatTurn은 한 차례를 끝까지 하고 차례를 넘긴다
{
  const g = combatWith(['slash', 'slash', 'guard'], { dmg: 4 });
  const t = g.combat.turn;
  B.playCombatTurn(g);
  ok(g.phase !== 'combat' || g.combat.turn === t + 1, 'playCombatTurn 후 다음 차례');
}
// 9) cardValue: 같은 묶음 카드가 많으면 값이 오른다
{
  const g = new C.Run({ seed: 3 });
  const base = B.cardValue(g, 'bleedcut', false);
  g.deck.push({ id: 'needle', up: false }, { id: 'venom', up: false }, { id: 'bleedcut', up: false });
  const more = B.cardValue(g, 'bleedcut', false);
  ok(more > base, '묶음 시너지로 값 상승');
  ok(B.cardValue(g, 'cleave', true) > B.cardValue(g, 'cleave', false), '강화 카드가 더 값짐');
  ok(B.cardValue(g, 'doubt', false) < 0, '번뇌는 음수');
}
// 10) chooseReward smart: 시너지 카드 고르기 / random: 결정론
{
  const g = new C.Run({ seed: 11 });
  g.deck.push({ id: 'needle', up: false }, { id: 'needle', up: false }, { id: 'venom', up: false });
  g.reward = { kind: 'fight', gold: 10, goldTaken: false, cards: [{ id: 'steady', up: false }, { id: 'bleedcut', up: false }, { id: 'taunt', up: false }], cardDone: false, relic: null, relicTaken: false };
  g.phase = 'reward';
  const i = B.chooseReward(g, 'smart', C.rng32(1));
  ok(i === 1, 'smart는 출혈 묶음 카드(1번)');
  const a = B.chooseReward(g, 'random', C.rng32(5)), b = B.chooseReward(g, 'random', C.rng32(5));
  ok(a === b && a >= 0 && a < 3, 'random은 같은 시드면 같은 답, 0~2');
}
// 11) chooseNode: HP가 낮으면 휴식, 높으면 정예 선호(smart)
{
  const g = new C.Run({ seed: 5 });
  g.map.rows[0] = [{ x: 0, y: 0, type: 'elite', next: [] }, { x: 2, y: 0, type: 'rest', next: [] }];
  g.hp = 15;
  ok(B.chooseNode(g, 'smart', C.rng32(1)) === 2, 'HP 낮으면 휴식 칸');
  g.hp = 70;
  ok(B.chooseNode(g, 'smart', C.rng32(1)) === 0, 'HP 높으면 정예 칸');
  const ch = B.chooseNode(g, 'random', C.rng32(9));
  ok(ch === 0 || ch === 2, 'random은 갈 수 있는 칸 중 하나');
}
// 12) playRun: 끝까지 진행하고 결과를 돌려준다(막히지 않음)
{
  let done = 0;
  for (let s = 1; s <= 12; s++) {
    const r = B.playRun({ seed: s }, { pick: s % 2 ? 'smart' : 'random' });
    if (r && typeof r.win === 'boolean' && r.actsCleared >= 0) done++;
  }
  ok(done === 12, 'playRun 12판 모두 끝남');
  const a = B.playRun({ seed: 42 }, { pick: 'smart' }), b = B.playRun({ seed: 42 }, { pick: 'smart' });
  ok(a.score === b.score && a.floor === b.floor, 'playRun 재현성');
}

console.log(`campaign-bot: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
