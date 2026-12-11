// #24 쇼군 영지 원정 v8 옵션 모드(단계 1: 지휘·잔당·완승·막별 난도, 단계 2: 가문 6개, 단계 3: 지역·정찰, 단계 4: 영지 발전) 검증 + 측정.
// 사용: node tests/shogun-campaign-v8-eval.mjs [판 수=600]   (NO_MEASURE=1 이면 측정 생략)
// 정본: docs/spec/shogun-campaign-v8.md. v7 판이 그대로인지는 tests/shogun-campaign-golden.mjs가 본다.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const C = require('../shogun/js/campaign.js');
const B = require('../shogun/js/campaign-bot.js');

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const N = +process.argv[2] || 600;

// v8 첫 전투를 열고 적을 '장수 + 지정 부대'로 바꾼다. 모두 HP 100, 행동은 시험용.
function fight(units, opts) {
  opts = opts || {};
  const g = new C.Run({ seed: opts.seed || 3, mode: 'v8' });
  g.travel(g.mapChoices()[0]);
  g.hp = g.maxHp = 70;
  const c = g.combat;
  const mk = (role, id) => ({ role, id, name: id, hp: 100, maxHp: 100, block: 0, status: {}, moveIdx: 0, alive: true, intent: { name: '시험', cubes: 0 } });
  c.foes = [mk('general', c.gen)].concat(units.map(u => mk('unit', u)));
  c.foes[0].intent = { name: '시험', cubes: 2, dmg: 5 };
  c.hand = []; c.draw = []; c.discard = []; c.block = 0; c.status = {}; c.put = 0; c.shake = 0; c.peek = 0; c.cut = [];
  g.tower = [];
  c.target = 0;
  return g;
}

// 단계 1 지휘 시험은 지휘 배율 1에서 수치를 본다(배율은 아래에서 따로 확인)
const CMD_MUL = C.V8.cmdMul; C.V8.cmdMul = 1;
// ── 옵션을 끄면 지휘가 없다 ──
{
  const g = new C.Run({ seed: 3 });
  g.travel(g.mapChoices()[0]);
  ok(!g.v8 && Object.keys(g.commands()).length === 0, 'v7 판: 지휘 없음');
  const h = new C.Run({ seed: 3, mode: 'v8' });
  ok(h.v8 && h.stragglers.length === 0, 'v8 판 켜짐');
}
// ── 지휘 합산: 같은 부대 둘이면 두 번, 죽은 부대·끊긴 부대는 빠짐 ──
{
  const g = fight(['yari', 'yari', 'yumi']);
  ok(g.commands().genBlock === 24 && g.commands().genDmg === 3, '창병 둘 = 방어 +24, 궁병 = 피해 +3');
  g.combat.foes[1].alive = false;
  ok(g.commands().genBlock === 12, '쓰러진 창병의 지휘는 사라짐');
  g.combat.cut = [2];
  ok(!g.commands().genBlock, '끊긴(cut) 부대의 지휘는 사라짐');
}
// ── 창벽: 장수 차례 끝 방어 ──
{
  const g = fight(['yari']);
  g.endTurn();
  ok(g.combat.foes[0].block === 12, '창병 지휘: 장수 방어 +12');
}
// ── 방패: 장수가 받는 붉은 큐브 피해 −3, 최소 1 ──
{
  const g = fight(['tate']);
  g.tower = [{ c: 'r' }, { c: 'R' }]; g.combat.put = 2;
  g.endTurn();
  ok(g.combat.foes[0].hp === 100 - 1 - 1, '방패병 지휘: 붉은 3→1, 무거운 6→1 (장수 대상, 최소 1)');
  const h = fight(['tate']);
  h.combat.target = 1; h.tower = [{ c: 'r' }]; h.combat.put = 1;
  h.endTurn();
  ok(h.combat.foes[1].hp === 97, '방패는 장수에게만: 부대는 3 그대로');
}
// ── 엄호 사격: 장수 검은 큐브 피해 +3 ──
{
  const g = fight(['yumi']);
  ok(g.cubeDmg(0) === 5 + 3, '궁병 지휘: 장수 검은 큐브 5→8 (1막)');
}
// ── 부대 자기 검은 큐브: −2, 최소 1 ──
{
  const g = fight(['yumi']);
  g.combat.foes[1].intent = { name: '시험', cubes: 2, dmg: 2 };
  ok(g.cubeDmg(1) === 1, '부대 검은 큐브 피해 2−2 → 최소 1');
}
// ── 일제 사격·돌격: 장수 차례 시작에 큐브 수·위치 ──
{
  const g = fight(['teppo', 'kiba']);
  const gen = C.GENERALS[g.combat.gen];
  g.combat.foes[0].moveIdx = gen.moves.findIndex(m => m.cubes);
  g.combat.foes[1].alive = true; g.combat.foes.slice(1).forEach(f => { f.moveIdx = 0; });
  g.tower = [{ c: 'g' }, { c: 'g' }, { c: 'g' }];
  g.endTurn();
  const mv = gen.moves[(gen.moves.findIndex(m => m.cubes) + 1) % gen.moves.length];
  const mine = g.tower.filter(x => x.c === 'k' && x.u === 0).length;
  if (mv.cubes) {
    ok(mine === mv.cubes + 3 && g.combat.foes[0].intent.cubes === mv.cubes + 3, '철포병 지휘: 장수 검은 큐브 +3 (의도에도 표시)');
    ok(g.tower[0].c === 'k' && g.tower[0].u === 0, '기마병 지휘: 장수 큐브 1개가 맨 아래');
  } else { ok(true, '철포(다음 행동이 큐브 아님)'); ok(true, '기마(다음 행동이 큐브 아님)'); }
}
// ── 그림자: 보이는 수 −1 ──
{
  const g = fight([]); g.tower = Array.from({ length: 6 }, () => ({ c: 'g' }));
  const base = g.visibleBottom().length;
  const h = fight(['shinobi']); h.tower = Array.from({ length: 6 }, () => ({ c: 'g' }));
  ok(h.visibleBottom().length === base - 1, '닌자 지휘: 탑 아래 보이는 수 −1');
}
// ── 독경·진군 북·결계 ──
{
  const g = fight(['sohei']);
  g.combat.foes[0].hp = 50;
  g.endTurn();
  ok(g.combat.foes[0].hp === 59, '승병 지휘: 장수 HP +9');
  const t = fight(['taiko']);
  const quiet = () => t.combat.foes.forEach(f => { f.intent = { name: '시험', cubes: 0 }; });
  quiet(); t.endTurn(); const r1 = t.combat.foes[0].status.rally || 0;
  quiet(); t.endTurn(); const r2 = t.combat.foes[0].status.rally || 0;
  ok(r1 === 0 && r2 === 3, '북잡이 지휘: 2차례마다 장수 사기 +3');
  const j = fight(['jutsu']);
  j.combat.hand = [{ uid: 1, id: 'feint', up: false }]; j.combat.energy = 3;
  j.play(0, 0);
  ok(!j.combat.foes[0].status.vuln, '요술사 지휘: 장수에게 허점이 걸리지 않음');
  const k = fight([]);
  k.combat.hand = [{ uid: 1, id: 'feint', up: false }]; k.combat.energy = 3;
  k.play(0, 0);
  ok(k.combat.foes[0].status.vuln === 2, '요술사 없으면 허점 걸림');
}
// ── 승리 뒤: 잔당·완승·약탈 ──
function winWith(units, aliveIdx) {
  const g = fight(units);
  g.combat.foes.forEach((f, i) => { if (i > 0) f.alive = aliveIdx.includes(i); });
  g.combat.foes[0].hp = 1;
  g.combat.hand = [{ uid: 1, id: 'iai', up: false }]; g.combat.energy = 3;
  g.play(0, 0);
  return g;
}
{
  const g = winWith(['yari', 'yumi', 'tate'], [1, 2, 3]);
  ok(g.phase === 'reward' && g.stragglers.length === 2 && g.reward.fled === 2, '살아남은 부대 최대 2개가 잔당');
  ok(!g.reward.flawless && g.reward.cards.length === 3, '부대가 남으면 카드 3장');
  const h = winWith(['yari', 'yumi'], []);
  ok(h.reward.flawless && h.reward.cards.length === 4 && h.stragglers.length === 0, '완승: 카드 선택지 +1, 잔당 없음');
  ok(h.stats.flawless === 1, '완승 기록');
  const gold = s => { const x = winWith(['sanzoku'], s); return x.reward.gold; };
  const a = gold([1]), b = gold([]);
  ok(a < b, `산적이 살아 있으면 약탈로 금이 줄어듦 (${a} < ${b})`);
}
{
  // 잔당이 다음 일반 전투에 HP 50%로 합류, 막이 바뀌면 사라짐
  const g = winWith(['kiba'], [1]);
  g.leave();
  ok(g.phase === 'map' && g.stragglers[0] === 'kiba', '잔당 기억');
  const before = g.stragglers.slice();
  let x = g.mapChoices().find(x => ['fight', 'elite'].includes(g.nodeAt(g.floor + 1, x).type));
  if (x != null) {
    g.travel(x);
    const st = g.combat.foes.filter(f => f.straggler);
    ok(st.length === 1 && st[0].id === before[0] && st[0].hp <= Math.ceil(C.UNITS.kiba.hp * 0.5 * 1.1) && g.stragglers.length === 0, '잔당이 다음 전투에 HP 절반으로 합류');
  } else ok(true, '다음 칸이 전투가 아님(건너뜀)');
  const h = new C.Run({ seed: 5, mode: 'v8' }); h.stragglers = ['yari']; h._nextAct();
  ok(h.stragglers.length === 0, '막이 바뀌면 잔당 사라짐');
}
// ── 막별 난도·장수 HP ──
{
  const g = new C.Run({ seed: 9, mode: 'v8' });
  g._startCombat('oni', 'boss');
  ok(g.combat.foes[0].hp === Math.round(C.GENERALS.oni.hp * C.V8.genHp * C.V8.actHp[0] * C.V8.bossHp), '장수 HP = 기본 × 장수 배율 × 막 배율 × 보스 배율');
  g.act = 3;
  ok(g.cubeDmg(0) >= (g.combat.foes[0].intent.dmg || 0) + C.V8.actDmg[2] || !g.combat.foes[0].intent.cubes, '3막 검은 큐브 피해 +2');
}
// ── 봇: 세 대상 방식이 모두 돈다 ──
{
  for (const target of ['strip', 'rush', 'smart']) {
    let r = null; try { r = B.playRun({ seed: 11, mode: 'v8' }, { target }); } catch (e) { console.log(e.message); }
    ok(r && typeof r.win === 'boolean', `봇 ${target} 한 판 끝까지`);
  }
}

C.V8.cmdMul = CMD_MUL;
{
  const g = fight(['yari', 'yumi']);
  ok(g.commands().genBlock === Math.round(12 * C.V8.cmdMul), `지휘 배율 ${C.V8.cmdMul}: 창벽 12 → ${Math.round(12 * C.V8.cmdMul)}`);
}
// ════════ 단계 2: 가문 ════════
function hfight(house, opts) {
  opts = opts || {};
  const g = new C.Run({ seed: opts.seed || 3, mode: 'v8', house });
  g.travel(g.mapChoices()[0]);
  g.hp = g.maxHp = 70;
  const c = g.combat;
  const mk = (role, id) => ({ role, id, name: id, hp: 100, maxHp: 100, block: 0, status: {}, moveIdx: 0, alive: true, intent: { name: '시험', cubes: 0 } });
  c.foes = [mk('general', c.gen)].concat((opts.units || ['yari']).map(u => mk('unit', u)));
  c.hand = (opts.hand || []).map((id, i) => ({ uid: 900 + i, id, up: false }));
  c.draw = ['guard', 'guard', 'guard', 'guard', 'guard'].map((id, i) => ({ uid: 950 + i, id, up: false }));
  c.discard = []; c.block = 0; c.status = {}; c.put = 0; c.shake = 0; c.peek = 0; c.cut = []; c.turnLog = []; c.hold = 0; c.decoy = 0; c.seki = false; c.retortUsed = false;
  c.energy = opts.energy != null ? opts.energy : 3;
  g.tower = [];
  c.target = opts.target != null ? opts.target : 0;
  return g;
}
const hi = (g, id) => g.combat.hand.findIndex(c => c.id === id);
{
  for (const h of Object.keys(C.HOUSES)) {
    const g = new C.Run({ seed: 1, mode: 'v8', house: h });
    const ids = g.deck.map(c => c.id);
    ok(ids.length === 10 && ids.filter(x => x === 'slash').length === 3 && ids.filter(x => x === 'guard').length === 3 && C.HOUSES[h].start.every(x => ids.includes(x)), `${C.HOUSES[h].name}: 시작 덱 = 베기3 · 막기3 + 가문 4장`);
  }
  const v7 = new C.Run({ seed: 1, house: 'oda' });
  ok(!v7.house && v7.deck.length === 10 && v7.deck.some(c => c.id === 'iai'), 'v8이 아니면 가문 없음');
  const g = new C.Run({ seed: 1, mode: 'v8', house: 'oda' });
  ok(g.pool.cards.every(id => !C.CARDS[id].house || C.CARDS[id].house === 'oda'), '다른 가문 카드는 보상 풀에 없음');
}
{ // 오다 연사
  const g = hfight('oda', { hand: ['oda_pistol', 'slash', 'oda_gun'] });
  ok(g.playStat(g.combat.hand[hi(g, 'oda_gun')]).red === 1, '연사: 앞선 공격 없으면 철포대 🟥1');
  g.play(hi(g, 'oda_pistol')); g.play(hi(g, 'slash'));
  ok(g.playStat(g.combat.hand[hi(g, 'oda_gun')]).red === 3, '연사: 앞선 공격 2장 → 🟥 +2');
  const before = g.tower.length; g.play(hi(g, 'oda_gun'));
  ok(g.tower.length - before === 3 && g.tower[0].c === 'r', '연사 큐브가 실제로 들어감(맨 아래)');
  const n = hfight('oda', { hand: ['oda_pistol', 'oda_pistol', 'oda_naga'], energy: 2 });
  n.play(0); n.play(0); const e0 = n.combat.energy; n.play(0);
  ok(n.combat.energy === e0 - 2 + 1, '나가시노: 공격 3장째면 기력 +1');
}
{ // 다케다 연계
  const g = hfight('takeda', { hand: ['tk_wind', 'tk_forest', 'tk_fire', 'tk_mount'], energy: 9 });
  ok(!g.playStat(g.combat.hand[hi(g, 'tk_fire')]).chained, '연계: 앞 카드가 없으면 안 붙음');
  g.play(hi(g, 'tk_wind'));
  const f = g.playStat(g.combat.hand[hi(g, 'tk_forest')]);
  ok(f.chained && f.blue === 3 && f.at === 'bottom', '풍 → 림 연계: 🟦+1, 맨 아래');
  g.play(hi(g, 'tk_forest')); g.play(hi(g, 'tk_fire'));
  const e0 = g.combat.energy; g.play(hi(g, 'tk_mount'));
  ok(g.combat.energy === e0 - 1 + 1 && g.combat.keepBlock, '풍림화산 네 장: 기력 +1, 방어 유지');
  const blk = g.combat.block; g.endTurn();
  ok(g.combat.block >= blk - 100 && g.combat.turn === 2 && (g.combat.block > 0 || blk === 0), '부동 연계: 다음 차례에도 방어가 남음');
}
{ // 우에스기 장수 겨냥·일기토
  const g = hfight('uesugi', { hand: ['us_blade'], target: 0 });
  g.play(0);
  ok(g.combat.foes[0].hp === 100 - (6 + C.V8H.kenshin) && g.combat.foes[0].status.vuln === 1, '의의 칼: 장수에게 6+군신, 허점 1');
  const u = hfight('uesugi', { hand: ['us_duel'], units: ['tate', 'yumi'], target: 2 });
  u.play(0);
  ok(u.combat.target === 0 && u.combat.cut.includes(1) && !u.commands().redCut, '일기토: 장수에게 가고 방패병 지휘를 끊음');
  ok(u.combat.foes[0].hp === 100 - (10 + C.V8H.kenshin), '일기토 10 + 군신');
  const w = hfight('uesugi', { units: ['yari', 'yari'] });
  w.tower = [{ c: 'r', wheel: true }, { c: 'r', wheel: true }, { c: 'r', wheel: true }]; w.combat.put = 3; w.combat.target = 1;
  w.endTurn();
  ok(w.combat.foes[1].hp < 100 && w.combat.foes[2].hp < 100 && w.combat.foes[0].hp < 100, '차륜진: 큐브마다 다음 적으로 돎');
  const s = new C.Run({ seed: 3, mode: 'v8', house: 'uesugi' }); s.travel(s.mapChoices()[0]);
  ok(s.combat.block >= 4, '군신: 전투 시작 방어 4');
}
{ // 모리 세 화살
  const g = hfight('mori', { hand: ['mo_arrow'] });
  g.tower = [{ c: 'b' }, { c: 'g' }, { c: 'g' }, { c: 'g' }];
  ok(g.playStat(g.combat.hand[0]).trioOn && g.playStat(g.combat.hand[0]).dmg === 4, '세 화살: 넣을 🟥2 + 보이는 🟦1 = 3개 → 바로 4 피해');
  const n = hfight('mori', { hand: ['mo_arrow'] }); n.tower = [{ c: 'g' }, { c: 'g' }, { c: 'g' }, { c: 'g' }];
  ok(!n.playStat(n.combat.hand[0]).trioOn, '세 화살: 2개뿐이면 안 붙음');
  ok(n.visibleBottom().length === C.PEEK_BASE + 1, '수군 교역: 탑 아래 보기 +1');
  const o = hfight('mori', { hand: ['mo_oath'] }); o.tower = [{ c: 'r' }, { c: 'b' }, { c: 'k', u: 1 }];
  o.play(0);
  ok(o.combat.block === 4, '삼시의 맹세: 보이는 내 큐브 2개 → 방어 4');
}
{ // 시마즈 되치기
  const g = hfight('shimazu', { units: ['yari'] });
  g.tower = [{ c: 'k', u: 1 }, { c: 'g' }, { c: 'R' }]; g.combat.put = 1;
  g.combat.foes[1].intent = { name: '시험', cubes: 1, dmg: 5 };
  g.endTurn();
  ok(g.tower.findIndex(x => x.c === 'R') <= 1, '되치기: 맞으면 탑의 무거운 🟥가 맨 아래로');
  const h = hfight('shimazu', { units: ['yari'] });
  h.tower = [{ c: 'k', u: 1 }]; h.combat.put = 1; h.combat.foes[1].intent = { name: '시험', cubes: 1, dmg: 5 };
  h.endTurn();
  ok(h.tower.some(x => x.c === 'R'), '귀신 시마즈: 숨길 게 없으면 무거운 🟥 하나를 숨김');
}
{ // 도쿠가와 묵힘·두견새
  const g = hfight('tokugawa', { hand: ['tg_cuckoo'] });
  g.tower = [{ c: 'r', t: g._clock - 1 }]; g.combat.put = 1; g.combat.target = 1;
  g.endTurn();
  ok(g.combat.foes[1].hp === 100 - (3 + 3), '묵힘: 한 차례 넘게 걸린 🟥는 피해 +3');
  const k = hfight('tokugawa', { hand: ['tg_cuckoo', 'slash'] });
  k.play(hi(k, 'slash')); k.play(hi(k, 'tg_cuckoo'));
  ok(k.dropCount() === 0, '두견새: 쏟아지는 수 −2');
  const s = new C.Run({ seed: 3, mode: 'v8', house: 'tokugawa' }); s.travel(s.mapChoices()[0]);
  ok(s.tower.filter(x => x.c === 'b').length >= 2, '인내: 전투 시작 때 탑에 🟦2');
}

// ════════ 단계 4: 영지 발전 ════════
{
  const v7 = new C.Run({ seed: 3 });
  ok(v7.castle === null && v7.bld('tenshu') === 0 && v7.buildCost('tenshu') === null, 'v7 판: 영지 없음');
  let bad = 0;
  for (let s = 1; s <= 40; s++) {
    const g = new C.Run({ seed: s, mode: 'v8' });
    const cs = g.map.rows.flat().filter(n => n.type === 'castle');
    if (cs.length < 1 || cs.length > 2 || cs.some(n => n.y < 2 || n.y > C.ROWS - 3 || n.y === 5)) bad++;
  }
  ok(bad === 0, '성 칸: 막마다 1~2개, 2층~보스 셋째 앞 층(보물 층 제외)');
}
function atCastle(house, gold) {
  const g = new C.Run({ seed: 5, mode: 'v8', house });
  g.phase = 'castle'; g.gold = gold; return g;
}
{
  const g = atCastle('oda', 300);
  ok(g.buildCost('tenshu') === 80 && g.buildAt('tenshu') && g.gold === 220 && g.maxHp === C.START_HP + 8 && g.hp === C.START_HP + 8, '천수각 1단계: 금 80, 최대 HP +8');
  ok(g.buildCost('tenshu') === 140 && g.buildAt('tenshu') && g.gold === 80 && g.bld('tenshu') === 2, '2단계: 금 140');
  ok(g.buildCost('tenshu') === null && !g.buildAt('tenshu'), '2단계가 끝');
  ok(g.buildAt('yagura') && g.gold === 0 && g.bld('yagura') === 1, '남은 금 80으로 망루 1단계');
  const m = atCastle('mori', 59);
  ok(m.buildCost('heiei') === 60 && !m.buildAt('heiei'), '모리 25% 싸게(60), 금이 모자라면 못 지음');
  m.gold = 60; ok(m.buildAt('heiei') && m.gold === 0, '모리: 금 60으로 병영');
  ok(m.leave() && m.phase === 'map', '성 칸에서 나가기');
}
{ // 효과
  const mk = (b, house) => { const g = new C.Run({ seed: 3, mode: 'v8', house: house || 'oda' }); Object.assign(g.castle, b); return g; };
  const y = mk({ yagura: 1 }); y.travel(y.mapChoices()[0]);
  ok(y.visibleBottom().length === C.PEEK_BASE + 1 - (y.commands().peekCut || 0) || y.visibleBottom().length === y.tower.length, '망루 1: 탑 아래 보기 +1');
  const h0 = mk({}); h0.travel(h0.mapChoices()[0]);
  const h2 = mk({ heiei: 2 }); h2.travel(h2.mapChoices()[0]);
  ok(h2.tower[0].c === 'r' && h2.tower[1].c === 'r' && h2.combat.put === h0.combat.put + 2, '병영 2: 전투 시작 🟥2 맨 아래');
  const w0 = mk({}); w0.travel(w0.mapChoices()[0]);
  const w2 = mk({ yagura: 2 }); w2.travel(w2.mapChoices()[0]);
  ok(w2.tower.filter(x => x.c === 'k').length === w0.tower.filter(x => x.c === 'k').length - 1, '망루 2: 첫 차례 검은 큐브 1 → 회색');
  const k0 = mk({}), k1 = mk({ kura: 1 });
  k0._makeReward('fight', null); k1._makeReward('fight', null);
  ok(k1.reward.gold === k0.reward.gold + 10, '곳간 1: 전투 금 +10');
  const k2 = mk({ kura: 2 }); k2.phase = 'rest';
  ok(k2.restHealAmount() === mk({}).restHealAmount() + 10, '곳간 2: 휴식 회복 +10');
  const sh = atCastle('takeda', 80); sh.buildAt('shrine');
  ok(sh.deck.filter(c => c.up && C.CARDS[c.id].house).length === 3, '가문 사당 1: 가문 카드 3장 강화');
}
{ // 영지 정비: 보스 뒤 무료 1단계 → 다음 막
  const g = new C.Run({ seed: 3, mode: 'v8', house: 'oda' });
  g.phase = 'bossRelic'; g.bossOffer = [Object.keys(C.RELICS).find(k => C.RELICS[k].rar === 'boss')];
  g.pickBossRelic(0);
  ok(g.phase === 'domain' && g.act === 1, '보스 가보 뒤 영지 정비');
  ok(!g.buildFree('nope') && g.buildFree('tenshu') && g.act === 2 && g.phase === 'map' && g.bld('tenshu') === 1, '무료 1단계 뒤 다음 막');
  const t = fight([]); Object.assign(t.castle, { tenshu: 2 }); t.hp = 40;
  t.combat.foes[0].hp = 1; t.tower = [{ c: 'r' }]; t.combat.put = 1; t.endTurn();
  ok(t.phase === 'reward', '천수각 2 시험 전투: 이김');
  const t0 = fight([]); t0.hp = 40; t0.combat.foes[0].hp = 1; t0.tower = [{ c: 'r' }]; t0.combat.put = 1; t0.endTurn();
  ok(t.hp - t0.hp === C.V8.tenshuWinHeal, '천수각 2: 승리 회복 +3');
}
{ // 봇: 가문마다 한 판 끝까지
  for (const h of Object.keys(C.HOUSES)) {
    let r = null; try { r = B.playRun({ seed: 21, mode: 'v8', house: h }, { target: 'smart' }); } catch (e) { console.log(e.message); }
    ok(r && typeof r.win === 'boolean', `봇 ${C.HOUSES[h].name} 한 판 끝까지`);
  }
}

console.log(`campaign v8 fixtures: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

// ── 측정 ──
if (process.env.NO_MEASURE === '1') process.exit(0);
// 실제 v8 판: 가문을 시드마다 돌려 가며. route: 'smart'(정찰) · 'noscout'(칸 종류만) · 'random'
const HK = Object.keys(C.HOUSES);
function runs(target, n, route) {
  let w = 0, a1 = 0; const death = {}; const hp = [[0, 0], [0, 0], [0, 0]];
  for (let s = 1; s <= n; s++) {
    const g = new C.Run({ seed: s * 7919, mode: 'v8', house: HK[s % HK.length] }); g._botTarget = target;
    const rng = C.rng32(s * 31 + 7), nr = C.rng32(s * 97 + 3); let k = 0, cur = null, last = null;
    while (g.phase !== 'done' && k++ < 8000) {
      if (route && route !== 'smart' && g.phase === 'map') { const xs = g.mapChoices(); g.travel(route === 'random' ? xs[Math.floor(nr() * xs.length)] : B.chooseNode(g, 'noscout', nr)); g.drainEvents(); continue; }
      if (g.phase === 'combat' && (!cur || cur.c !== g.combat)) cur = { c: g.combat, hp0: g.hp, act: g.act };
      const b = g.phase === 'combat' ? g.combat : null;
      B.step(g, 'smart', rng);
      if (b && g.combat !== b) { last = b.gen; if (b.kind === 'fight') { hp[cur.act - 1][0] += cur.hp0 - g.hp; hp[cur.act - 1][1]++; } cur = null; }
    }
    if (g.result.win) w++; else death[last] = (death[last] || 0) + 1;
    if (g.result.actsCleared >= 1) a1++;
  }
  const top = Object.entries(death).sort((a, b) => b[1] - a[1])[0] || ['-', 0];
  return { win: w / n, act1: a1 / n, hp: hp.map(([a, b]) => a / Math.max(1, b)), top: top[0], topShare: top[1] / Math.max(1, n - w) };
}
// 전투 실험실: 실제 판의 전투 직전 상태를 떠서, '부대 k개 먼저' 정책마다 탑 운만 바꿔 R번 싸운 평균으로 정답이 갈리는지 본다
function lab(S, R) {
  const snaps = [];
  for (let s = 1; s <= S; s++) {
    const g = new C.Run({ seed: s * 7919, mode: 'v8', house: HK[s % HK.length] }); g._botTarget = 'strip';
    const rng = C.rng32(s * 31 + 7); let k = 0;
    const orig = g._startCombat.bind(g);
    g._startCombat = (gen, kind, units) => { snaps.push({ gen, kind, units, house: g.house, act: g.act, floor: g.floor, deck: g.deck.map(c => ({ ...c })), hp: g.hp, maxHp: g.maxHp, relics: g.relics.slice(), tower: g.tower.map(c => ({ ...c })), stragglers: g.stragglers.slice() }); return orig(gen, kind, units); };
    while (g.phase !== 'done' && k++ < 8000) B.step(g, 'smart', rng);
  }
  const play = (sn, pol, r) => {
    const g = new C.Run({ seed: 1000 + r * 977, towerSeed: 50000 + r * 131, mode: 'v8', house: sn.house });
    Object.assign(g, { act: sn.act, floor: sn.floor, deck: sn.deck.map(c => ({ ...c })), hp: sn.hp, maxHp: sn.maxHp, relics: sn.relics.slice(), tower: sn.tower.map(c => ({ ...c })), stragglers: sn.stragglers.slice() });
    g._botTarget = pol; g._startCombat(sn.gen, sn.kind, sn.units);
    const rng = C.rng32(r * 31 + 7); let n = 0; const c = g.combat;
    while (g.combat === c && g.phase === 'combat' && n++ < 300) { B.playCombatTurn(g, 'smart', rng); g.drainEvents(); }
    return g.phase === 'done' ? sn.hp + 30 : sn.hp - g.hp;
  };
  const t = { rush: 0, part: 0, all: 0, tie: 0 };
  const step = Math.max(1, Math.floor(snaps.length / 200));
  snaps.filter((_, i) => i % step === 0).slice(0, 200).forEach(sn => {
    const nu = (sn.units || C.GENERALS[sn.gen].units).length + (sn.kind === 'boss' ? 0 : sn.stragglers.length);
    const ks = [];
    for (let k = 0; k <= nu; k++) { let s = 0; for (let r = 0; r < R; r++) s += play(sn, 'k' + k, r); ks.push(s / R); }
    const min = Math.min(...ks), kb = ks.indexOf(min);
    t[Math.max(...ks) - min <= 3 ? 'tie' : kb === 0 ? 'rush' : kb === nu ? 'all' : 'part']++;
  });
  return t;
}
// 가문별: 승률·가문 카드 사용 비율·법칙 발동 수
function houseRuns(h, n) {
  let w = 0, combats = 0, kw = 0, plays = 0, hplays = 0;
  for (let s = 1; s <= n; s++) {
    const g = new C.Run({ seed: s * 7919, mode: 'v8', house: h }); g._botTarget = 'smart';
    const rng = C.rng32(s * 31 + 7); let k = 0;
    const de = g.drainEvents.bind(g);
    g.drainEvents = () => { const e = de(); for (const x of e) { if (x.type === 'combat') combats++; if (x.type === 'kw') kw++; if (x.type === 'play') { plays++; if (C.CARDS[x.id].house) hplays++; } } return e; };
    while (g.phase !== 'done' && k++ < 8000) B.step(g, 'smart', rng);
    g.drainEvents();
    if (g.result.win) w++;
  }
  return { win: w / n, share: hplays / Math.max(1, plays), kw: kw / Math.max(1, combats) };
}
const t0 = Date.now();
const sm = runs('smart', N), st = runs('strip', N), rNo = runs('smart', N, 'noscout'), rRand = runs('smart', N, 'random');
const L = lab(Math.max(40, Math.floor(N / 10)), 6);
const decided = L.rush + L.part + L.all;
const pct = x => (100 * x).toFixed(1) + '%';
console.log(`\n측정 ${N}판 (${((Date.now() - t0) / 1000).toFixed(0)}초)`);
console.log(`  smart 승률 ${pct(sm.win)} · strip(부대부터) ${pct(st.win)} · 차이 ${((sm.win - st.win) * 100).toFixed(1)}%p`);
console.log(`  막별 일반 전투 잃는 HP (smart): ${sm.hp.map(x => x.toFixed(1)).join(' / ')}`);
console.log(`  길 고르기: 정찰 ${pct(sm.win)} · 칸 종류만 ${pct(rNo.win)} · 무작위 ${pct(rRand.win)}`);
console.log(`  가장 많이 죽인 적: ${sm.top} ${pct(sm.topShare)}`);
console.log(`  전투별 정답(선택이 갈리는 전투 ${decided}개): 부대 전부 ${L.all} · 일부만 ${L.part} · 장수 직행 ${L.rush} · 비슷함 ${L.tie}`);

// 영지 발전: 끈 판(영지 없음) · 건물마다 '그것부터' 올리는 봇
function domainRuns(n, cfg) {
  let w = 0, buys = 0;
  for (let s = 1; s <= n; s++) {
    const g = new C.Run({ seed: s * 7919, mode: 'v8', house: HK[s % HK.length] }); g._botTarget = 'smart';
    if (cfg.off) g.castle = null; if (cfg.first) g._botBuild = [cfg.first].concat(B.BUILD_ORDER.filter(k => k !== cfg.first)); // 그 건물부터, 나머지는 봇 순서
    const rng = C.rng32(s * 31 + 7); let k = 0;
    while (g.phase !== 'done' && k++ < 8000) { const ph = g.phase, gold = g.gold; B.step(g, 'smart', rng); if (ph === 'castle' && g.gold < gold) buys++; }
    if (g.result.win) w++;
  }
  return { win: w / n, buys: buys / n };
}
const dOff = domainRuns(N, { off: true }), dOn = domainRuns(N, {});
const BF = {}; for (const k of Object.keys(C.BUILDINGS)) BF[k] = domainRuns(N, { first: k }).win;
console.log(`  영지 발전: 켬 ${pct(dOn.win)} · 끔 ${pct(dOff.win)} · 성 칸에서 지은 수 판당 ${dOn.buys.toFixed(2)}`);
console.log(`  건물부터: ${Object.keys(BF).map(k => C.BUILDINGS[k].name + ' ' + pct(BF[k])).join(' · ')}`);
const HR = {};
for (const h of Object.keys(C.HOUSES)) HR[h] = houseRuns(h, N);
console.log('  가문별 (승률 · 가문 카드 비율 · 법칙 발동/전투):');
for (const h of Object.keys(HR)) console.log(`    ${C.HOUSES[h].name.padEnd(4)} ${pct(HR[h].win)} · ${pct(HR[h].share)} · ${HR[h].kw.toFixed(2)}`);
const wins = Object.values(HR).map(x => x.win);
let g = 0;
const gate = (c, name) => { if (!c) { g++; console.log('  GATE FAIL', name); } };
gate(sm.win - st.win >= 0.05, 'smart − strip ≥ 5%p');
gate(L.all / decided <= 0.8 && L.rush + L.part >= 0.2 * decided, '어느 한 방식이 늘 정답이 아님 (전부 잡기 ≤ 80%)');
gate(sm.hp[1] >= 4 && sm.hp[2] >= 5, '2막 ≥ 4, 3막 ≥ 5 HP');
gate(sm.win - rRand.win >= 0.08, '고른 길 − 무작위 길 ≥ 8%p');
gate(sm.win - rNo.win >= 0.04, '정찰 − 정찰 없이 ≥ 4%p');
gate(sm.topShare <= 0.35, '적 하나가 죽음의 35% 이하');
gate(wins.every(x => x >= 0.25 && x <= 0.5), '가문 승률 모두 25~50%');
gate(Math.max(...wins) - Math.min(...wins) <= 0.12, '가문 승률 차이 ≤ 12%p');
gate(Object.values(HR).every(x => x.share >= 0.3), '가문 카드 비율 ≥ 30%');
gate(Object.values(HR).every(x => x.kw >= 1.5), '법칙 발동 전투당 ≥ 1.5');
gate(Math.max(...Object.values(BF)) - Math.min(...Object.values(BF)) <= 0.08, '건물부터 승률 차이 ≤ 8%p (한 건물이 늘 정답이 아님)');
gate(dOn.win - dOff.win >= 0.03, '영지 발전 켬 − 끔 ≥ 3%p (건물이 쓸모 있음)');
console.log(g ? `  게이트 ${g}개 불합격` : '  게이트 모두 통과');
if (g) process.exit(1);
