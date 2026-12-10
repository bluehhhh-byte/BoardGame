// #24 쇼군 영지 원정(v7 탑 합전) 엔진 검증 + 측정. 사용: node tests/shogun-campaign-eval.mjs [판 수=200]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const C = require('../shogun/js/campaign.js');
let B = null;
try { B = require('../shogun/js/campaign-bot.js'); } catch (e) { B = null; }

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const N = +process.argv[2] || 200;

// 첫 전투에 들어가 손패·탑·적을 꾸민다. tower 문자열: r R b g k(→ 1번 부대) K(→ 0번 장수)
function fight(hand, opts) {
  opts = opts || {};
  const g = new C.Run({ seed: opts.seed || 3 });
  g.travel(g.mapChoices()[0]);
  g.hp = g.maxHp = 70;
  const c = g.combat;
  c.hand = hand.map((id, i) => ({ uid: 900 + i, id, up: false }));
  c.draw = (opts.draw || ['guard', 'guard', 'guard', 'guard', 'guard', 'guard']).map((id, i) => ({ uid: 950 + i, id, up: false }));
  c.discard = [];
  c.energy = opts.energy != null ? opts.energy : 3;
  c.block = 0; c.status = {}; c.put = 0; c.shake = 0; c.peek = 0;
  g.tower = (opts.tower != null ? opts.tower : '').split('').map(ch => (ch === 'k' ? { c: 'k', u: 1 } : ch === 'K' ? { c: 'k', u: 0 } : { c: ch }));
  c.foes.forEach(f => { f.hp = f.maxHp = 100; f.block = 0; f.status = {}; f.alive = true; f.intent = { name: '시험', cubes: 0 }; });
  c.foes[1].intent = { name: '시험', cubes: 2, dmg: opts.unitDmg || 3 };
  c.foes[0].intent = { name: '시험', cubes: 2, dmg: 5 };
  c.target = 1;
  return g;
}
const idx = (g, id) => g.combat.hand.findIndex(c => c.id === id);
const towerStr = g => g.tower.map(x => (x.c === 'k' ? (x.u === 0 ? 'K' : 'k') : x.c)).join('');

// ── 시작 상태 ──
{
  const g = new C.Run({ seed: 1 });
  ok(g.hp === 70 && g.gold === 99 && g.deck.length === 10, '시작 HP 70 · 금 99 · 덱 10');
  ok(g.deck.filter(c => c.id === 'slash').length === 4 && g.deck.filter(c => c.id === 'guard').length === 4 && g.deck.some(c => c.id === 'iai') && g.deck.some(c => c.id === 'peek'), '시작 덱: 베기4·막기4·일섬·들여다보기');
  ok(g.tower.length === C.TOWER_START && g.tower.every(x => x.c === 'g'), '탑은 회색 큐브 5개로 시작');
  ok(g.phase === 'map' && g.mapChoices().length >= 2, '지도에서 시작');
}
// ── 지도 ──
{
  let good = true, reach = true;
  for (let s = 1; s <= 40; s++) {
    const m = C.genMap(C.rng32(s), 1);
    if (m.rows.length !== 12 || m.rows[11][0].type !== 'boss' || !m.rows[5].every(n => n.type === 'chest') || !m.rows[10].every(n => n.type === 'rest')) good = false;
    for (let y = 0; y < 11; y++) m.rows[y + 1].forEach(n => { if (!m.rows[y].some(p => p.next.includes(n.x))) reach = false; });
  }
  ok(good && reach, '지도 모양·연결');
}
// ── 전투 시작: 장수 + 부대, 적이 검은 큐브를 넣음 ──
{
  const g = new C.Run({ seed: 2 });
  g.travel(g.mapChoices()[0]);
  const c = g.combat;
  const G = C.GENERALS[c.gen];
  ok(g.phase === 'combat' && c.foes.length === 1 + G.units.length && c.foes[0].role === 'general', '적 = 장수 + 거느린 부대');
  ok(G.act === 1 && G.kind === 'normal', '1막 일반 장수');
  const blacks = g.tower.filter(x => x.c === 'k').length;
  const expect = c.foes.reduce((a, f) => a + (f.intent && f.intent.cubes ? f.intent.cubes : 0), 0);
  ok(blacks === expect && c.put === expect, '적이 의도만큼 검은 큐브를 탑에 넣음');
  ok(c.hand.length === 5 && c.energy === 3, '손패 5, 기력 3');
  ok(c.foes[c.target].alive, '대상은 살아 있는 적');
}
// ── 큐브 넣기 ──
{
  const g = fight(['slash', 'guard', 'formation', 'ambush']);
  g.play(idx(g, 'slash'));
  ok(g.tower.filter(x => x.c === 'r').length === 2 && g.combat.put === 2, '베기: 붉은 큐브 2개, 넣은 수 2');
  g.play(idx(g, 'formation'));
  ok(towerStr(g).startsWith('bb'), '굳건 진형: 푸른 2개를 맨 아래에');
  g.play(idx(g, 'ambush'));
  ok(towerStr(g).endsWith('RR'), '매복: 무거운 붉은 2개를 맨 위에');
  ok(g.combat.put === 6 && g.dropCount() === 6, '이번에 넣은 6개가 쏟아질 수');
}
// ── 쏟기: 푸른 → 붉은 → 검은 ──
{
  const g = fight([], { tower: 'bbrrkkggR' });
  g.combat.put = 6;
  g.endTurn();
  const c = g.combat;
  ok(c.lastDrop.map(x => x.c).join('') === 'bbrrkk', '아래에서 6개 쏟아짐');
  ok(c.foes[1].hp === 100 - 6, '붉은 2개 → 대상에 3×2');
  ok(g.hp === 70, '푸른 2개(방어 6)가 검은 2개(3×2)를 막음');
  ok(g.tower.filter(x => x.c === 'R').length === 1 && g.tower.filter(x => x.c === 'g').length >= 2, '안 떨어진 큐브는 탑에 남음');
}
{
  const g = fight([], { tower: 'kkk', unitDmg: 4 });
  g.combat.put = 3; g.endTurn();
  ok(g.hp === 70 - 12, '검은 3개 × 4 피해');
}
{
  const g = fight([], { tower: 'RRg' });
  g.combat.put = 2; g.endTurn();
  ok(g.combat.foes[1].hp === 100 - 12, '무거운 붉은 큐브는 2배(6×2)');
}
{
  const g = fight(['kiai'], { tower: '' });
  g.play(0);
  ok(g.combat.status.str === 1, '기합: 기세 +1');
  g.tower = [{ c: 'r' }, { c: 'r' }]; g.combat.put = 2; g.endTurn();
  ok(g.combat.foes[1].hp === 100 - 8, '기세 1: 붉은 큐브 4×2');
}
{
  const g = fight(['feint'], { tower: '' });
  g.play(0);
  ok(g.combat.foes[1].status.vuln === 2, '허초: 대상 허점 2');
  g.tower = [{ c: 'r' }]; g.combat.put = 1; g.tower.push({ c: 'g' }); g.endTurn();
  ok(g.combat.foes[1].hp <= 100 - 4, '허점: 붉은 큐브 피해 1.5배');
}
{
  const g = fight(['smoke'], { tower: 'kk' });
  g.play(0);
  ok(g.combat.foes[1].status.weak === 2, '연막: 위축 2');
  ok(g.cubeDmg(1) === 1, '위축: 검은 큐브 피해 3 → 1');
}
// ── 대상 ──
{
  const g = fight([], { tower: 'rrrr' });
  g.combat.foes[1].hp = 5;
  g.combat.put = 4; g.endTurn();
  ok(!g.combat.foes[1].alive && g.combat.foes[0].hp < 100, '대상이 쓰러지면 남은 붉은 큐브는 장수에게');
}
{
  const g = fight([]);
  ok(g.setTarget(2) && g.combat.target === 2, '대상 바꾸기');
  g.combat.foes[2].alive = false;
  ok(!g.setTarget(2), '퇴각한 부대는 대상이 못 됨');
}
{
  const g = fight(['iai']);
  g.combat.foes[0].hp = 5;
  g.play(0, 0);
  ok(g.phase === 'reward', '장수가 쓰러지면 승리(부대는 퇴각)');
}
// ── 확정 효과 ──
{
  const g = fight(['iai', 'volley', 'palisade']);
  g.play(idx(g, 'iai'));
  ok(g.combat.foes[1].hp === 94 && g.combat.foes[1].status.vuln === 1, '일섬: 바로 6 피해 + 허점 1');
  g.play(idx(g, 'volley'));
  ok(g.combat.foes.every((f, i) => f.hp === (i === 1 ? 90 : 96)), '화살비: 모든 적에 바로 4');
  g.play(idx(g, 'palisade'));
  ok(g.combat.block === 6, '목책: 바로 방어 6');
}
{
  const g = fight(['palisade', 'bash'], { tower: '' });
  g.play(idx(g, 'palisade')); g.play(idx(g, 'bash'));
  ok(g.combat.foes[1].hp === 94, '방패치기: 방어만큼 바로 피해');
}
// ── 탑 다루기 ──
{
  const g = fight(['shake'], { tower: 'rrrrrr' });
  g.combat.put = 1;
  g.play(0);
  ok(g.dropCount() === 4, '흔들기: 이번에 3개 더 쏟음');
}
{
  const g = fight(['peek'], { tower: 'gggggggg' });
  ok(g.visibleBottom().length === C.PEEK_BASE, '탑 아래 기본 2개 보임');
  g.play(0);
  ok(g.visibleBottom().length === C.PEEK_BASE + 3, '들여다보기: 3개 더 보임');
}
{
  const g = fight(['wedge'], { tower: 'kgkk' });
  g.play(0);
  ok(towerStr(g) === 'gggk', '쐐기: 보이는(아래) 검은 큐브 2개 → 회색');
}
{
  const g = fight(['flip'], { tower: 'kkgrk' });
  g.play(0);
  ok(towerStr(g) === 'grkkk', '뒤집기: 아래쪽 검은 큐브 3개 → 맨 위');
}
{
  const g = fight(['scheme'], { tower: 'gkggg' });
  g.play(0);
  ok(towerStr(g) === 'rkrrg', '계략: 회색 3개 → 붉은');
}
{
  const g = fight(['traitor'], { tower: 'kgkk' });
  g.play(0);
  ok(towerStr(g) === 'rgrk', '내통: 검은 2개 → 내 붉은');
}
{
  const g = fight(['signal'], { tower: 'kgRgR' });
  g.play(0);
  ok(towerStr(g) === 'RRkgg', '기습 신호: 무거운 붉은 → 맨 아래');
}
{
  const g = fight(['dump'], { tower: 'rrrrrrrrrr' });
  g.play(0);
  ok(g.dropCount() === 10, '탑 비우기: 탑 전부 쏟음');
  g.endTurn();
  ok(g.combat.foes[1].hp < 100 && g.combat.lastDrop.length === 10, '10개 모두 쏟아짐');
}
// ── 비전 ──
{
  const g = fight(['drum']);
  g.play(0);
  const before = g.tower.filter(x => x.c === 'r').length;
  g.combat.put = 0; g.endTurn();
  ok(g.tower.filter(x => x.c === 'r').length >= before + 1 || g.combat.lastDrop.some(x => x.c === 'r'), '진군 북: 차례 시작마다 붉은 1개');
}
{
  const g = fight(['ironwall', 'palisade'], { tower: '' });
  g.play(idx(g, 'ironwall')); g.play(idx(g, 'palisade'));
  g.endTurn();
  ok(g.combat.block === 6, '철벽: 방어 유지');
}
{
  const g = fight(['counter'], { tower: 'bbk' });
  g.play(0); g.combat.put = 3; g.endTurn();
  ok(g.combat.foes[1].hp === 97, '반격 자세: 검은 큐브를 다 막으면 그 부대에 3');
}
{
  const g = fight(['lurk'], { tower: 'kgrrr', unitDmg: 3 });
  g.play(0); g.combat.put = 1; g.endTurn();
  ok(g.hp === 70, '잠복 진지: 쏟고 남을 내 큐브 3개 → 방어 3, 검은 큐브를 막음');
}
// ── 적 행동 ──
{
  const g = fight([], { tower: '' });
  const c = g.combat;
  c.foes[1].intent = { name: '엄호', guardGen: 7 };
  if (c.foes[2]) c.foes[2].intent = { name: '북', rally: 1 };
  c.foes[0].intent = { name: '치유', heal: 5 }; c.foes[0].hp = 90;
  g.endTurn();
  ok(c.foes[0].hp === 95, '장수 회복');
  if (c.foes[2]) ok(c.foes[1].status.rally === 1, '북잡이: 모든 적 사기 +1');
}
{
  const g = fight([], { tower: '' });
  g.combat.foes[1].intent = { name: '흙먼지', gray: 3 };
  g.endTurn();
  ok(g.tower.filter(x => x.c === 'g').length >= 3, '요술사: 탑에 회색 3');
}
{
  const g = fight([], { tower: '' });
  g.combat.foes[1].intent = { name: '저주', junk: 'doubt' };
  g.endTurn();
  ok(g.combat.discard.some(x => x.id === 'doubt'), '저주: 번뇌가 버린 패에');
}
// ── 승리 후 탑 정리 ──
{
  const g = fight(['iai'], { tower: 'kkkkrrbggggggggg' });
  g.combat.foes[0].hp = 3;
  g.play(0, 0);
  const t = g.towerCounts();
  ok(t.k === 0 && t.g === C.GRAY_KEEP && t.r === 2 && t.b === 1, '승리 후: 검은→회색, 회색은 5개만, 내 큐브는 남음');
}
// ── 보상·휴식·상점·사건 ──
{
  const g = fight(['iai']);
  g.combat.foes[0].hp = 3; g.hp = 50;
  g.play(0, 0);
  ok(g.phase === 'reward' && g.hp === 56 && g.reward.cards.length === 3, '승리 보상, 부적 회복');
  g.takeCard(0); g.leave();
  ok(g.phase === 'map' && g.deck.length === 11, '카드 받고 지도로');
}
{
  const g = new C.Run({ seed: 5 });
  g.gold = 500; g._openShop();
  const p = g.shop.cards[1].price; g.buyCard(1);
  ok(g.gold === 500 - p && g.deck.length === 11, '상점 카드');
  g.buyRemove(); g.cancelPick();
  ok(g.gold === 500 - p, '없애기 취소 환불');
}
{
  let allOk = true;
  Object.keys(C.EVENTS).forEach(id => {
    C.EVENTS[id].opts.forEach((o, i) => {
      const g = new C.Run({ seed: 9 }); g.gold = 200;
      g.phase = 'event'; g.event = { id, options: [] };
      try {
        if (!g.chooseEvent(i)) { allOk = false; return; }
        if (g.phase === 'pickCard') g.pickCard(g.pickChoices()[0]);
        if (g.phase === 'reward') { g.takeCard(0); g.leave(); }
        if (g.phase !== 'map' && g.phase !== 'done') allOk = false;
      } catch (e) { allOk = false; console.log('  사건 오류', id, i, e.message); }
    });
  });
  ok(allOk, '사건 모든 선택지 처리');
}
// ── 막 넘기기·클리어·패배 ──
{
  const g = new C.Run({ seed: 10 });
  g.floor = 10; g.x = g.map.rows[10][0].x; g.travel(g.map.rows[11][0].x);
  ok(g.combat && g.combat.gen === 'oni', '1막 보스: 오니');
  g.combat.foes[0].hp = 1; g.combat.hand = [{ uid: 1, id: 'iai', up: false }]; g.combat.energy = 1;
  g.play(0, 0);
  ok(g.phase === 'reward' && g.reward.cards.every(c => C.CARDS[c.id].rar === 'rare'), '보스 보상 희귀');
  g.leave(); g.pickBossRelic(0);
  ok(g.act === 2 && g.maxEnergy === 4, '2막, 기력 4');
}
{
  const g = fight([], { tower: 'kkkkkkkkkk', unitDmg: 10 });
  g.combat.put = 10; g.endTurn();
  ok(g.phase === 'done' && !g.result.win, 'HP 0 = 패배');
}
// ── 탑 운은 판 운과 따로 ──
{
  const a = new C.Run({ seed: 21, towerSeed: 1 }), b = new C.Run({ seed: 21, towerSeed: 2 });
  ok(JSON.stringify(a.map) === JSON.stringify(b.map), '탑 시드가 달라도 지도는 같음');
  a.travel(a.mapChoices()[0]); b.travel(b.mapChoices()[0]);
  ok(a.combat.gen === b.combat.gen, '같은 적');
}
// ── 도감·카드 설명 ──
{
  const full = C.fullPool();
  ok(Object.keys(C.CARDS).filter(k => !['start', 'junk'].includes(C.CARDS[k].rar) && !C.CARDS[k].house).every(k => full.cards.includes(k)), '전체 도감 = 모든 카드 (가문 카드는 가문 풀이라 제외)');
  ok(Object.keys(C.RELICS).filter(k => C.RELICS[k].rar !== 'start').every(k => full.relics.includes(k)), '전체 도감 = 모든 가보');
  ok(Object.keys(C.CARDS).every(k => C.cardText(k, false).length > 0), '모든 카드 설명');
}

console.log(`campaign fixtures: ${pass}/${pass + fail}`);

// ── 측정(봇) ──
function wilson(k, n) {
  const z = 1.96, p = k / n, d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [c - h, c + h];
}
let metricOk = true;
if (B && process.env.NO_MEASURE !== '1') {
  const t0 = Date.now();
  const runSet = (pick, extra) => { const out = []; for (let s = 1; s <= N; s++) out.push(B.playRun(Object.assign({ seed: 1000 + s }, extra || {}), { pick })); return out; };
  const sm = runSet('smart'), rd = runSet('random'), hd = runSet('smart', { diff: 'hard' });
  const sm2 = runSet('smart', null).map((_, i) => B.playRun({ seed: 1001 + i, towerSeed: 777001 + i }, { pick: 'smart' }));
  const rate = a => a.filter(r => r.win).length;
  const pct = (k, n) => (100 * k / n).toFixed(0) + '%';
  const ci = a => { const [lo, hi] = wilson(rate(a), a.length); return `[${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)}]`; };
  const acts = a => [0, 1, 2, 3].map(k => a.filter(r => r.actsCleared === k).length).join('/');
  const flips = sm.filter((r, i) => r.win !== sm2[i].win || r.actsCleared !== sm2[i].actsCleared).length;
  const comeback = sm.reduce((a, r) => a + (r.comebacks || 0), 0);
  console.log(`측정 ${N}판씩 (${((Date.now() - t0) / 1000).toFixed(1)}초)`);
  console.log(`  잘 하는 봇(보통):     승 ${pct(rate(sm), N)} ${ci(sm)}  통과 막 0/1/2/3 = ${acts(sm)}`);
  console.log(`  아무렇게나 하는 봇:   승 ${pct(rate(rd), N)} ${ci(rd)}  통과 막 = ${acts(rd)}`);
  console.log(`  잘 하는 봇(강):       승 ${pct(rate(hd), N)} ${ci(hd)}`);
  console.log(`  탑 운: 같은 판·같은 봇, 탑 시드만 바꾸면 결과(승패·도달 막)가 달라진 판 ${pct(flips, N)}`);
  console.log(`  역전(HP 25% 이하까지 몰렸다가 이긴 전투): 판당 ${(comeback / N).toFixed(2)}회`);
  const prim = {};
  sm.forEach(r => { const t = Object.entries(r.tags || {}).sort((a, b) => b[1] - a[1])[0]; const k = t && t[1] >= 2 ? C.TAGS[t[0]] : '없음'; prim[k] = (prim[k] || 0) + 1; });
  console.log(`  주 묶음 분포: ${Object.entries(prim).map(([k, v]) => k + ' ' + pct(v, N)).join(' · ')}`);
  const g1 = flips / N >= 0.15, g2 = comeback / N >= 0.3, g3 = rate(sm) - rate(rd) >= 0.1 * N, g4 = rate(sm) / N >= 0.25 && rate(sm) / N <= 0.8, g5 = rate(hd) < rate(sm);
  console.log(`  관문: 탑 운 ≥15% ${g1 ? 'PASS' : 'FAIL'} · 역전 판당 ≥0.3 ${g2 ? 'PASS' : 'FAIL'} · 실력 격차 ≥10%p ${g3 ? 'PASS' : 'FAIL'} · 잘 하는 봇 25~80% ${g4 ? 'PASS' : 'FAIL'} · 강 < 보통 ${g5 ? 'PASS' : 'FAIL'}`);
  metricOk = g1 && g2 && g3 && g4 && g5;
} else console.log('봇 없음 — 측정 생략');

if (fail || !metricOk) process.exit(1);
