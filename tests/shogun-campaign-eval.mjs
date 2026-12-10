// #24 쇼군 영지 원정(v6 · 덱빌딩 카드 로그라이크) 엔진 검증 + 측정. 사용: node tests/shogun-campaign-eval.mjs [판 수=200]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const C = require('../shogun/js/campaign.js');
let B = null;
try { B = require('../shogun/js/campaign-bot.js'); } catch (e) { B = null; }

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const N = +process.argv[2] || 200;

// 첫 전투에 들어가 손패를 원하는 카드로 바꾼다
function fight(hand, opts) {
  opts = opts || {};
  const g = new C.Run({ seed: opts.seed || 3 });
  g.travel(g.mapChoices()[0]);
  g.hp = g.maxHp = 70; // 수치 검증은 HP 70 기준
  const c = g.combat;
  c.hand = hand.map((id, i) => ({ uid: 900 + i, id, up: !!(opts.up && opts.up[i]) }));
  c.draw = (opts.draw || ['guard', 'guard', 'guard', 'guard', 'guard', 'guard']).map((id, i) => ({ uid: 950 + i, id, up: false }));
  c.discard = [];
  c.energy = opts.energy != null ? opts.energy : 3;
  c.block = 0; c.status = {};
  const e = c.enemy;
  e.hp = e.maxHp = opts.enemyHp || 100; e.block = 0; e.status = {};
  e.intent = Object.assign({ id: 'test', name: '시험' }, opts.intent || { dmg: 10 });
  return g;
}
const idx = (g, id) => g.combat.hand.findIndex(c => c.id === id);

// ── 시작 상태 ──
{
  const g = new C.Run({ seed: 1 });
  ok(g.hp === 80 && g.maxHp === 80 && g.gold === 99, '시작 HP 80 · 금 99');
  ok(g.deck.length === 10 && g.deck.filter(c => c.id === 'slash').length === 5 && g.deck.filter(c => c.id === 'guard').length === 4 && g.deck.some(c => c.id === 'iai'), '시작 덱 베기5·막기4·일섬1');
  ok(g.relics.length === 1 && g.relics[0] === 'charm', '시작 가보 가문의 부적');
  ok(g.phase === 'map' && g.act === 1 && g.mapChoices().length >= 2, '지도에서 시작, 출발 칸 2개 이상');
  ok(g.maxEnergy === 3, '기력 3');
}
// ── 지도 ──
{
  let good = true, reach = true, cross = false;
  for (let s = 1; s <= 60; s++) {
    const m = C.genMap(C.rng32(s), 1);
    if (m.rows.length !== 12) good = false;
    if (m.rows[11].length !== 1 || m.rows[11][0].type !== 'boss') good = false;
    if (!m.rows[5].every(n => n.type === 'chest')) good = false;
    if (!m.rows[10].every(n => n.type === 'rest')) good = false;
    if (!m.rows[0].every(n => n.type === 'fight')) good = false;
    if (m.rows.slice(1, 3).some(r => r.some(n => n.type === 'elite'))) good = false;
    if (!m.rows.some(r => r.some(n => n.type === 'shop'))) good = false;
    for (let y = 0; y < 11; y++) {
      m.rows[y].forEach(n => { if (!n.next.length) reach = false; n.next.forEach(x => { if (!m.rows[y + 1].some(o => o.x === x)) reach = false; }); });
      m.rows[y + 1].forEach(n => { if (!m.rows[y].some(p => p.next.includes(n.x))) reach = false; });
      // 교차 검사: a→b 와 c→d 가 a<c 이면서 b>d
      const es = []; m.rows[y].forEach(n => n.next.forEach(x => es.push([n.x, x])));
      if (y < 10) es.forEach(e1 => es.forEach(e2 => { if (e1[0] < e2[0] && e1[1] > e2[1]) cross = true; }));
    }
  }
  ok(good, '지도 모양: 12층, 0층 전투, 5층 보물, 10층 휴식, 11층 보스, 1~2층 정예 없음, 상점 1개 이상');
  ok(reach, '지도 연결: 모든 칸이 다음 층과 이어지고 들어오는 길이 있음');
  ok(!cross, '지도 길이 서로 엇갈리지 않음');
}
// ── 전투 기본 ──
{
  const g = new C.Run({ seed: 2 });
  g.travel(g.mapChoices()[0]);
  ok(g.phase === 'combat' && g.combat.hand.length === 5 && g.combat.energy === 3, '전투 시작: 손패 5, 기력 3');
  ok(g.combat.enemy.intent && g.combat.enemy.intent.name, '적 의도 공개');
  ok(C.ENEMIES[g.combat.enemy.id].act === 1 && g.combat.enemy.kind === 'fight', '1막 일반 적');
}
{
  const g = fight(['slash', 'guard', 'iai']);
  g.play(idx(g, 'slash'));
  ok(g.combat.enemy.hp === 94 && g.combat.energy === 2, '베기 6 피해, 기력 1 소모');
  g.play(idx(g, 'iai'));
  ok(g.combat.enemy.hp === 86 && g.combat.enemy.status.vuln === 2, '일섬 8 피해 + 허점 2');
  ok(!g.canPlay(idx(g, 'guard')), '기력 0이면 못 씀');
}
{
  const g = fight(['iai', 'slash']);
  g.play(idx(g, 'iai')); g.play(idx(g, 'slash'));
  ok(g.combat.enemy.hp === 100 - 8 - 9, '허점: 받는 피해 1.5배(6→9)');
}
{
  const g = fight(['guard', 'guard'], { intent: { dmg: 12 } });
  g.play(0); g.play(0);
  ok(g.combat.block === 10, '막기 5+5');
  g.endTurn();
  ok(g.hp === 70 - 2, '방어 10이 12 중 10을 막음');
  ok(g.combat.block === 0 && g.combat.turn === 2, '다음 차례 방어 초기화, 차례 2');
}
{
  const g = fight(['sweep'], { intent: { dmg: 12 } });
  g.play(0);
  ok(g.combat.enemy.status.weak === 1, '발걸기 위축 1');
  ok(g.intentDamage() === 9, '위축: 적 공격 12 → 9');
  g.endTurn();
  ok(g.hp === 61, '위축 반영 피해 9');
  ok(!g.combat.enemy.status.weak, '위축 1은 적 차례 끝에 사라짐');
}
{
  const g = fight(['needle', 'bleedcut'], { intent: { block: 5 } });
  g.play(idx(g, 'needle')); g.play(idx(g, 'bleedcut'));
  ok(g.combat.enemy.status.bleed === 9 && g.combat.enemy.hp === 95, '출혈 6+3, 피베기 5 피해');
  g.endTurn();
  ok(g.combat.enemy.hp === 86 && g.combat.enemy.status.bleed === 8, '적 차례 시작 출혈 9 피해 후 8');
}
{
  const g = fight(['warcry', 'twin'], { intent: { block: 5 } });
  g.play(idx(g, 'warcry'));
  ok(g.combat.status.str === 3 && g.combat.exhaust.length === 1, '함성 기세 3, 소멸');
  g.play(idx(g, 'twin'));
  ok(g.combat.enemy.hp === 100 - 16, '기세 3: 쌍칼 (5+3)×2');
}
{
  const g = fight(['kiai', 'heavy'], { intent: { block: 5 } });
  g.play(idx(g, 'kiai')); g.play(idx(g, 'heavy'));
  ok(g.combat.enemy.hp === 100 - 6 - (14 + 3), '내려치기 기세 3배(기세 1 → +3)');
}
{
  const g = fight(['steady', 'bash', 'entrench'], { energy: 4, intent: { block: 5 } });
  g.play(idx(g, 'steady')); g.play(idx(g, 'entrench'));
  ok(g.combat.block === 26, '굳히기: 방어 8 + 5 → 두 배 26');
  ok(g.cardDamage(g.combat.hand[idx(g, 'bash')]) === 30, 'cardDamage: 방패치기 예상 30');
  g.play(idx(g, 'bash'));
  ok(g.combat.block === 30 && g.combat.enemy.hp === 70, '방패치기: 방어 4 얻고 방어만큼(30) 피해');
}
{
  const g = fight(['ironwall', 'guard'], { intent: { block: 5 } });
  g.play(idx(g, 'ironwall')); g.play(idx(g, 'guard'));
  g.endTurn();
  ok(g.combat.block === 5 && g.combat.powers.length === 1, '철벽: 방어 유지, 비전은 덱에서 빠짐');
}
{
  const g = fight(['spikes'], { intent: { dmg: 4, hits: 2 } });
  g.play(0); g.endTurn();
  ok(g.combat.enemy.hp === 94 && g.hp === 62, '가시갑옷 반격 3 × 2번');
}
{
  const g = fight(['slash'], { intent: { block: 5 } });
  g.combat.enemy.status.thorns = 3;
  g.play(0);
  ok(g.hp === 67, '적 반격: 공격하면 3 피해 받음');
}
{
  const g = fight(['flurry', 'chain', 'quick'], { intent: { block: 5 } });
  g.play(idx(g, 'quick')); g.play(idx(g, 'flurry'));
  const before = g.combat.enemy.hp;
  g.play(idx(g, 'chain'));
  ok(before === 100 - 4 - 12 && g.combat.enemy.hp === before - (5 + 2 * 4), '난도질 3×4, 연환 먼저 쓴 2장 × 4 추가');
}
{
  const g = fight(['needle', 'widen', 'venom'], { energy: 3, intent: { block: 5 } });
  g.play(idx(g, 'venom')); g.play(idx(g, 'needle'));
  ok(g.combat.enemy.status.bleed === 9, '맹독술: 출혈 6 + 3');
  g.play(idx(g, 'widen'));
  ok(g.combat.enemy.status.bleed === 18, '상처 벌리기: 출혈 두 배');
}
{
  const g = fight(['execute'], { enemyHp: 10, intent: { dmg: 5 } });
  g.play(0);
  ok(g.maxHp === 73 && g.phase === 'reward', '참수로 처치: 최대 HP +3, 보상으로');
}
{
  const g = fight(['oath', 'surge', 'warcry'], { energy: 1, intent: { block: 5 } });
  g.play(idx(g, 'oath'));
  ok(g.hp === 67 && g.combat.energy === 3, '피의 맹세: HP 3 잃고 기력 +2');
  g.play(idx(g, 'warcry')); g.play(idx(g, 'surge'));
  ok(g.combat.status.str === 6, '기세 폭발: 기세 3 → 6');
}
{
  const g = fight(['mushin', 'slash'], { energy: 3, intent: { block: 5 } });
  g.play(idx(g, 'mushin')); g.endTurn();
  ok(g.combat.energy === 4 && g.combat.hand.length === 6, '무념: 다음 차례 기력 +1, 1장 더 뽑음');
}
{
  const g = fight(['doubt', 'wound']);
  ok(!g.canPlay(0) && !g.canPlay(1), '번뇌·상처는 못 씀');
}
{
  const g = fight(['slash'], { intent: { dmg: 6, pBleed: 3, junk: 'doubt' } });
  g.endTurn();
  ok(g.combat.discard.some(c => c.id === 'doubt'), '적이 번뇌를 버린 패에 섞음');
  ok(g.hp === 70 - 6 - 3 && g.combat.status.bleed === 2, '내 출혈: 차례 시작에 3 잃고 2로');
}
// ── 승리와 보상 ──
{
  const g = fight(['slash'], { enemyHp: 6, intent: { dmg: 5 } });
  g.hp = 50;
  g.play(0);
  ok(g.phase === 'reward' && g.hp === 56, '처치 → 보상, 부적 HP 6 회복');
  ok(g.reward.cards.length === 3 && g.reward.gold >= 12, '보상: 카드 3장, 금');
  ok(g.reward.cards.every(c => !['start', 'junk'].includes(C.CARDS[c.id].rar)), '보상 카드는 기본·잡념 제외');
  const id = g.reward.cards[1].id;
  g.takeCard(1);
  ok(g.deck.length === 11 && g.deck[10].id === id, '카드 받기');
  const gold = g.gold;
  g.leave();
  ok(g.phase === 'map' && g.gold > gold, '떠나면 금 자동 획득, 지도로');
}
{
  const g = fight(['slash'], { enemyHp: 6 });
  g.combat.discard.push({ uid: 1, id: 'doubt', up: false }, { uid: 2, id: 'wound', up: false });
  g.play(0);
  ok(g.deck.filter(c => c.id === 'doubt').length === 1 && !g.deck.some(c => c.id === 'wound'), '번뇌는 덱에 남고 상처는 사라짐');
}
// ── 휴식 ──
{
  const g = new C.Run({ seed: 4 });
  g.hp = 30; g.phase = 'rest';
  g.rest('heal');
  ok(g.hp === 54 && g.phase === 'map', '휴식: 최대 HP 30% 회복(80 → 24)');
  g.phase = 'rest';
  g.rest('upgrade');
  ok(g.phase === 'pickCard' && g.pick.purpose === 'upgrade', '단련 → 강화할 카드 고르기');
  const i = g.pickChoices()[0];
  g.pickCard(i);
  ok(g.deck[i].up && g.phase === 'map', '강화 완료 → 지도');
  g.relics.push('seal'); g.phase = 'rest';
  ok(!g.canRestHeal() && !g.rest('heal'), '쇼군의 인장: 휴식 회복 불가');
  ok(g.maxEnergy === 4, '보스 가보 기력 +1');
}
// ── 상점 ──
{
  const g = new C.Run({ seed: 5 });
  g.gold = 500; g._openShop();
  ok(g.shop.cards.length === 5 && g.shop.cards[0].sale, '상점: 카드 5장, 첫 장 할인');
  const p = g.shop.cards[1].price;
  g.buyCard(1);
  ok(g.gold === 500 - p && g.deck.length === 11 && g.shop.cards[1].sold, '카드 사기');
  ok(!g.buyCard(1), '팔린 카드 다시 못 삼');
  const gold = g.gold;
  g.buyRemove();
  ok(g.phase === 'pickCard' && g.gold === gold - 75, '카드 없애기 75');
  g.cancelPick();
  ok(g.phase === 'shop' && g.gold === gold && !g.shop.removed, '취소하면 환불');
  g.buyRemove(); g.pickCard(0);
  ok(g.deck.length === 10 && g.phase === 'shop' && g.removeCount === 1, '없애고 상점으로 돌아옴');
  g.leave();
  g._openShop();
  ok(g.shop.removePrice === 100, '없애기 값 25씩 오름');
}
// ── 보물·사건 ──
{
  const g = new C.Run({ seed: 6 });
  g._enter('chest');
  const n = g.relics.length, gold = g.gold;
  g.openChest();
  ok(g.relics.length === n + 1 && g.gold > gold, '보물: 가보 + 금');
  g.leave();
  ok(g.phase === 'map', '보물 후 지도');
}
{
  let allOk = true;
  Object.keys(C.EVENTS).forEach(id => {
    C.EVENTS[id].opts.forEach((o, i) => {
      const g = new C.Run({ seed: 9 });
      g.gold = 200;
      g.phase = 'event'; g.event = { id, title: '', text: '', options: [] };
      try {
        if (!g.chooseEvent(i)) { allOk = false; console.log('  사건 선택 실패', id, i); return; }
        if (g.phase === 'pickCard') g.pickCard(g.pickChoices()[0]);
        if (g.phase === 'reward') { g.takeCard(0); g.leave(); }
        if (g.phase !== 'map' && g.phase !== 'done') { allOk = false; console.log('  사건 후 상태', id, i, g.phase); }
      } catch (e) { allOk = false; console.log('  사건 오류', id, i, e.message); }
    });
  });
  ok(allOk, '사건 8종의 모든 선택지가 끝까지 처리됨');
  const g = new C.Run({ seed: 9 }); g.gold = 100;
  g.phase = 'event'; g.event = { id: 'monk', options: [] };
  g.chooseEvent(0); g.cancelPick();
  ok(g.gold === 100 && g.phase === 'map', '승려: 취소하면 금 그대로');
  g.phase = 'event'; g.event = { id: 'monk', options: [] };
  g.chooseEvent(0); g.pickCard(0);
  ok(g.gold === 50 && g.deck.length === 9, '승려: 금 50 내고 1장 없앰');
}
// ── 막 넘기기·클리어 ──
{
  const g = new C.Run({ seed: 10 });
  g.floor = 10; g.x = g.map.rows[10][0].x;
  g.travel(1);
  ok(g.phase === 'combat' && g.combat.enemy.id === 'oni', '1막 보스: 오니가면 산채대장');
  g.hp = 20;
  g.combat.enemy.hp = 1; g.combat.hand = [{ uid: 1, id: 'slash', up: false }]; g.combat.energy = 1;
  g.play(0);
  ok(g.phase === 'reward' && g.reward.cards.every(c => C.CARDS[c.id].rar === 'rare'), '보스 보상: 희귀 카드');
  g.leave();
  ok(g.phase === 'bossRelic' && g.bossOffer.length === 3, '보스 가보 3개 중 고르기');
  g.pickBossRelic(0);
  ok(g.act === 2 && g.phase === 'map' && g.floor === -1 && g.hp === g.maxHp && g.maxEnergy === 4, '2막: HP 전부 회복(보통), 기력 4');
}
{
  const g = new C.Run({ seed: 11, diff: 'hard' });
  g.act = 3; g._newAct();
  g.floor = 10; g.x = g.map.rows[10][0].x;
  g.travel(1);
  ok(g.combat.enemy.id === 'daimyo' && g.combat.enemy.maxHp === Math.round(230 * 1.12), '3막 보스 적 다이묘, 강 난이도 HP 1.12배');
  g.combat.enemy.hp = 1; g.combat.hand = [{ uid: 1, id: 'slash', up: false }]; g.combat.energy = 1;
  g.play(0);
  ok(g.phase === 'done' && g.result.win && g.result.actsCleared === 3, '3막 보스 처치 = 승리');
}
{
  const g = fight(['slash'], { intent: { dmg: 200 } });
  g.endTurn();
  ok(g.phase === 'done' && !g.result.win && g.hp === 0, 'HP 0 = 패배');
}
// ── 도감 ──
{
  ok(C.poolFor(0).cards.length === C.STARTER_CARDS.length && C.poolFor(0).relics.length === C.STARTER_RELICS.length, '처음 도감');
  const full = C.fullPool();
  const playable = Object.keys(C.CARDS).filter(k => !['start', 'junk'].includes(C.CARDS[k].rar));
  ok(playable.every(k => full.cards.includes(k)), '전부 열면 모든 카드');
  ok(Object.keys(C.RELICS).filter(k => C.RELICS[k].rar !== 'start').every(k => full.relics.includes(k)), '전부 열면 모든 가보');
  ok(C.unlockGain(0, false) === 1 && C.unlockGain(2, false) === 3 && C.unlockGain(3, true) === 5, '해금 수: 1 + 통과한 막 + 클리어 1');
  const g = new C.Run({ seed: 12, pool: C.poolFor(0) });
  let leak = false;
  for (let i = 0; i < 40; i++) g._cardOffer(3, true).forEach(c => { if (!C.poolFor(0).cards.includes(c.id)) leak = true; });
  ok(!leak, '안 연 카드는 보상에 안 나옴');
}
// ── 카드 설명·수치 ──
{
  ok(Object.keys(C.CARDS).every(k => C.cardText(k, false).length > 0), '모든 카드 설명 있음');
  ok(Object.keys(C.CARDS).filter(k => C.CARDS[k].up).every(k => C.cardText(k, true) !== C.cardText(k, false) || C.cardStat(k, true).cost !== C.cardStat(k, false).cost), '강화하면 설명이나 비용이 달라짐');
  const g = fight(['slash'], { intent: { block: 5 } });
  g.combat.status.str = 2;
  ok(C.cardText('slash', false, g.cardCtx()) === '8 피해', '전투 중 설명은 기세 반영');
}

// ── 재현성 ──
function scripted(seed) {
  const g = new C.Run({ seed });
  const log = [];
  let n = 0;
  while (g.phase !== 'done' && n++ < 3000) {
    if (g.phase === 'map') g.travel(g.mapChoices()[0]);
    else if (g.phase === 'combat') { const i = g.combat.hand.findIndex((_, k) => g.canPlay(k)); if (i >= 0) g.play(i); else g.endTurn(); }
    else if (g.phase === 'pickCard') g.pickCard(g.pickChoices()[0]);
    else if (g.phase === 'event') g.chooseEvent(g.event.options.findIndex(o => o.ok));
    else if (g.phase === 'bossRelic') g.pickBossRelic(0);
    else if (g.phase === 'rest') g.rest('heal') || g.leave();
    else g.leave();
    log.push(g.phase + g.hp);
  }
  return log.join(',');
}
ok(scripted(77) === scripted(77), '같은 시드·같은 선택 = 같은 결과');

console.log(`campaign fixtures: ${pass}/${pass + fail}`);

// ── 측정(봇) ──
function wilson(k, n) {
  const z = 1.96, p = k / n, d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [c - h, c + h];
}
let metricOk = true;
if (B) {
  const t0 = Date.now();
  const runSet = (pick, extra) => {
    const out = [];
    for (let s = 1; s <= N; s++) out.push(B.playRun(Object.assign({ seed: 1000 + s }, extra || {}), { pick }));
    return out;
  };
  const sm = runSet('smart'), rd = runSet('random');
  const st = runSet('smart', { pool: C.poolFor(0) }), hd = runSet('smart', { diff: 'hard' });
  const rate = a => a.filter(r => r.win).length;
  const pct = (k, n) => (100 * k / n).toFixed(0) + '%';
  const ci = a => { const [lo, hi] = wilson(rate(a), a.length); return `[${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)}]`; };
  const acts = a => [0, 1, 2, 3].map(k => a.filter(r => r.actsCleared === k).length).join('/');
  console.log(`측정 ${N}판씩 (${((Date.now() - t0) / 1000).toFixed(1)}초)`);
  console.log(`  잘 고르는 봇(보통·전체 도감): 승 ${pct(rate(sm), N)} ${ci(sm)}  통과 막 0/1/2/3 = ${acts(sm)}`);
  console.log(`  아무거나 고르는 봇:           승 ${pct(rate(rd), N)} ${ci(rd)}  통과 막 = ${acts(rd)}`);
  console.log(`  잘 고르는 봇(처음 도감):      승 ${pct(rate(st), N)} ${ci(st)}`);
  console.log(`  잘 고르는 봇(강):             승 ${pct(rate(hd), N)} ${ci(hd)}`);
  // 빌드 다양성: 마지막 덱의 주 묶음(가장 많은 묶음, 2장 이상) 분포 — 한 묶음이 60%를 넘지 않아야
  const prim = {};
  sm.forEach(r => {
    const t = Object.entries(r.tags || {}).sort((a, b) => b[1] - a[1])[0];
    const k = t && t[1] >= 2 ? C.TAGS[t[0]] : '없음';
    prim[k] = (prim[k] || 0) + 1;
  });
  const top = Math.max(...Object.values(prim));
  console.log(`  주 묶음 분포: ${Object.entries(prim).map(([k, v]) => k + ' ' + pct(v, N)).join(' · ')}`);
  const winTags = {};
  sm.filter(r => r.win).forEach(r => { const t = Object.entries(r.tags || {}).sort((a, b) => b[1] - a[1])[0]; const k = t ? C.TAGS[t[0]] : '없음'; winTags[k] = (winTags[k] || 0) + 1; });
  console.log(`  이긴 판의 주 묶음: ${Object.entries(winTags).map(([k, v]) => k + ' ' + v).join(' · ')}`);
  // 성장 체감: 잘 고르는 봇이 막마다 한 차례에 주는 평균 피해(덱이 세지는지)
  const per = { 1: [0, 0], 2: [0, 0], 3: [0, 0] };
  for (let s = 1; s <= Math.min(N, 120); s++) {
    const g = new C.Run({ seed: 1000 + s }); const rng = C.rng32((1000 + s) * 31 + 7); let n = 0;
    while (g.phase !== 'done' && n++ < 5000) {
      if (g.phase === 'combat') {
        const c = g.combat, e = c.enemy, hp0 = e.hp + e.block, act = g.act;
        B.playCombatTurn(g);
        const after = g.combat === c ? e.hp + e.block : 0;
        per[act][0] += Math.max(0, hp0 - after); per[act][1] += 1;
        g.drainEvents();
      } else B.step(g, 'smart', rng);
    }
  }
  const dpt = k => per[k][1] ? per[k][0] / per[k][1] : 0;
  console.log(`  한 차례 평균 피해(잘 고르는 봇): 1막 ${dpt(1).toFixed(1)} → 2막 ${dpt(2).toFixed(1)} → 3막 ${dpt(3).toFixed(1)}`);
  const g6 = dpt(3) >= dpt(1) * 1.5;
  const [smLo] = wilson(rate(sm), N), [, rdHi] = wilson(rate(rd), N);
  const gap = (rate(sm) - rate(rd)) / N;
  const g1 = gap >= 0.15, g2 = smLo > rdHi, g3 = rate(sm) / N >= 0.25 && rate(sm) / N <= 0.8, g4 = rate(hd) < rate(sm), g5 = top / N <= 0.6;
  console.log(`  관문: 격차 ≥15%p ${g1 ? 'PASS' : 'FAIL'} · 신뢰구간 분리 ${g2 ? 'PASS' : 'FAIL'} · 잘 고르는 봇 25~80% ${g3 ? 'PASS' : 'FAIL'} · 강 < 보통 ${g4 ? 'PASS' : 'FAIL'} · 한 묶음 ≤60% ${g5 ? 'PASS' : 'FAIL'} · 3막 피해 ≥ 1막 ×1.5 ${g6 ? 'PASS' : 'FAIL'}`);
  metricOk = g1 && g2 && g3 && g4 && g5 && g6;
} else {
  console.log('봇(campaign-bot.js) 없음 — 측정 생략');
}

if (fail || !metricOk) process.exit(1);
