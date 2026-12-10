// #24 쇼군 영지 원정 v8 옵션 모드(단계 1: 지휘·잔당·완승·막별 난도) 검증 + 측정.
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

console.log(`campaign v8 fixtures: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

// ── 측정 ──
if (process.env.NO_MEASURE === '1') process.exit(0);
function runs(target, n) {
  let w = 0, a1 = 0; const death = {}; const hp = [[0, 0], [0, 0], [0, 0]];
  for (let s = 1; s <= n; s++) {
    const g = new C.Run({ seed: s * 7919, mode: 'v8' }); g._botTarget = target;
    const rng = C.rng32(s * 31 + 7); let k = 0, cur = null, last = null;
    while (g.phase !== 'done' && k++ < 8000) {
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
    const g = new C.Run({ seed: s * 7919, mode: 'v8' }); g._botTarget = 'strip';
    const rng = C.rng32(s * 31 + 7); let k = 0;
    const orig = g._startCombat.bind(g);
    g._startCombat = (gen, kind) => { snaps.push({ gen, kind, act: g.act, floor: g.floor, deck: g.deck.map(c => ({ ...c })), hp: g.hp, maxHp: g.maxHp, relics: g.relics.slice(), tower: g.tower.map(c => ({ ...c })), stragglers: g.stragglers.slice() }); return orig(gen, kind); };
    while (g.phase !== 'done' && k++ < 8000) B.step(g, 'smart', rng);
  }
  const play = (sn, pol, r) => {
    const g = new C.Run({ seed: 1000 + r * 977, towerSeed: 50000 + r * 131, mode: 'v8' });
    Object.assign(g, { act: sn.act, floor: sn.floor, deck: sn.deck.map(c => ({ ...c })), hp: sn.hp, maxHp: sn.maxHp, relics: sn.relics.slice(), tower: sn.tower.map(c => ({ ...c })), stragglers: sn.stragglers.slice() });
    g._botTarget = pol; g._startCombat(sn.gen, sn.kind);
    const rng = C.rng32(r * 31 + 7); let n = 0; const c = g.combat;
    while (g.combat === c && g.phase === 'combat' && n++ < 300) { B.playCombatTurn(g, 'smart', rng); g.drainEvents(); }
    return g.phase === 'done' ? sn.hp + 30 : sn.hp - g.hp;
  };
  const t = { rush: 0, part: 0, all: 0, tie: 0 };
  const step = Math.max(1, Math.floor(snaps.length / 200));
  snaps.filter((_, i) => i % step === 0).slice(0, 200).forEach(sn => {
    const nu = C.GENERALS[sn.gen].units.length + (sn.kind === 'boss' ? 0 : sn.stragglers.length);
    const ks = [];
    for (let k = 0; k <= nu; k++) { let s = 0; for (let r = 0; r < R; r++) s += play(sn, 'k' + k, r); ks.push(s / R); }
    const min = Math.min(...ks), kb = ks.indexOf(min);
    t[Math.max(...ks) - min <= 3 ? 'tie' : kb === 0 ? 'rush' : kb === nu ? 'all' : 'part']++;
  });
  return t;
}
const t0 = Date.now();
const sm = runs('smart', N), st = runs('strip', N);
const L = lab(Math.max(40, Math.floor(N / 10)), 6);
const decided = L.rush + L.part + L.all;
const pct = x => (100 * x).toFixed(1) + '%';
console.log(`\n측정 ${N}판 (${((Date.now() - t0) / 1000).toFixed(0)}초)`);
console.log(`  smart 승률 ${pct(sm.win)} · strip(부대부터) ${pct(st.win)} · 차이 ${((sm.win - st.win) * 100).toFixed(1)}%p`);
console.log(`  막별 일반 전투 잃는 HP (smart): ${sm.hp.map(x => x.toFixed(1)).join(' / ')}`);
console.log(`  가장 많이 죽인 적: ${sm.top} ${pct(sm.topShare)}`);
console.log(`  전투별 정답(선택이 갈리는 전투 ${decided}개): 부대 전부 ${L.all} · 일부만 ${L.part} · 장수 직행 ${L.rush} · 비슷함 ${L.tie}`);
let g = 0;
const gate = (c, name) => { if (!c) { g++; console.log('  GATE FAIL', name); } };
gate(sm.win - st.win >= 0.05, 'smart − strip ≥ 5%p');
gate(L.all / decided <= 0.8 && L.rush + L.part >= 0.2 * decided, '어느 한 방식이 늘 정답이 아님 (전부 잡기 ≤ 80%)');
gate(sm.hp[1] >= 4 && sm.hp[2] >= 5, '2막 ≥ 4, 3막 ≥ 5 HP');
gate(sm.topShare <= 0.35, '적 하나가 죽음의 35% 이하');
console.log(g ? `  게이트 ${g}개 불합격` : '  게이트 모두 통과');
if (g) process.exit(1);
