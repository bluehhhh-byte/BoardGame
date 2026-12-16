// #24 쇼군 영지 원정 — 버릇 학습(적응) 검증 + 측정. 정본: docs/spec/shogun-campaign-adapt.md
// 사용: node tests/shogun-campaign-adapt-eval.mjs [판 수=600]   (NO_MEASURE=1 이면 측정 생략)
// '끄면 지금 v8과 같다'는 tests/shogun-campaign-v8-golden.mjs가 본다.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const C = require('../shogun/js/campaign.js');
const B = require('../shogun/js/campaign-bot.js');

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const N = +process.argv[2] || 600;
const HK = Object.keys(C.HOUSES);
const prof = (p, n) => ({ v: 1, n: n == null ? 5 : n, p: Object.assign({}, C.ADAPT.base, p) });

// ── 프로필 섞기 ──
{
  let h = C.mixHabits(null, { mainFirst: 1, redShare: null, peekUse: 0, scoutRoute: 0.5, longFights: 0, pack: { assault: 1 } }, 1000);
  ok(h.v === 1 && h.n === 1 && h.p.mainFirst === 1 && h.p.redShare == null && h.p.pack.assault === 1, '첫 판은 그대로, 자료 없는 신호는 비움');
  h = C.mixHabits(h, { mainFirst: 0 }, 2000);
  ok(h.n === 2 && Math.abs(h.p.mainFirst - 0.7) < 1e-9, '지수이동평균 α=0.3: 1 → 0.7');
  const old = C.mixHabits(prof({ mainFirst: 1 }), {}, 1);
  const back = C.mixHabits(old, {}, 1 + 11 * 864e5);
  ok(back.p.mainFirst < 1 && back.p.mainFirst > C.ADAPT.base.mainFirst, '10일 넘게 쉬면 기준선 쪽으로 되돌림');
  ok(JSON.stringify(C.mixHabits(prof({ mainFirst: 1 }), null)).length < 1024, '프로필 1KB 미만');
}
// ── 대응 계산 ──
{
  ok(C.adaptFrom(null, 1) === null, '프로필 없음 → 대응 없음');
  ok(C.adaptFrom(prof({}), 1) === null, '버릇 없음(기준선) → 대응 없음');
  ok(C.adaptFrom(prof({ mainFirst: 1 }, 2), 1) === null, `${C.ADAPT.minRuns}판 전에는 배우지 않음`);
  ok(C.adaptFrom(prof({ mainFirst: 1 }), 0) === null, '세기 0 → 대응 없음');
  const a = C.adaptFrom(prof({ mainFirst: 2, redShare: 2, peekUse: 2, scoutRoute: 2, longFights: 2 }), 1); // 범위 밖 값으로 상한(clamp) 확인
  ok(a.mainBlock === C.ADAPT.caps.mainBlock && a.tateAdd === C.ADAPT.caps.tateAdd && a.guardOpen === C.ADAPT.caps.guardOpen && a.peekCut === 1 && a.scoutHide === 1 && a.longFight === 1, '버릇 끝까지 → 상한');
  ok(a.sideCmd === 0 && a.curseAdd === 0, '반대 버릇 손잡이는 0');
  const h = C.adaptFrom(prof({ mainFirst: 2 }), 0.5), h1 = C.adaptFrom(prof({ mainFirst: 1 }), 1);
  ok(h1.mainBlock === Math.round(C.ADAPT.caps.mainBlock * h1.s.mainHi) && h1.s.mainHi > 0.5 && h1.s.mainHi < 1, '늘 본진부터(1.0) → 세기 비례');
  ok(h.mainBlock === Math.round(C.ADAPT.caps.mainBlock * 0.5) && h.fx.length === 1 && h.fx[0].habit === '본진부터 친다', '세기 0.5는 절반, 알아챈 버릇 한 줄');
  const lo = C.adaptFrom(prof({ mainFirst: 0, redShare: 0 }), 1); // 낮은 쪽
  ok(lo.sideCmd > 0 && lo.sideHp > 0 && lo.curseAdd > 0 && lo.mainBlock === 0, '별동대부터·🟦만 → 별동대 지휘·HP, 요술사 합류');
}
// ── 엔진에 걸리는지 ──
function firstFight(habits, lv, seed) {
  for (let s = seed || 1; s < 400; s++) {
    const g = new C.Run({ seed: s, mode: 'v8', habits, adaptLevel: lv });
    const x = g.mapChoices().find(x => g.nodeAt(0, x).gen && g.nodeAt(0, x).units.length >= 2);
    if (x == null) continue;
    g.travel(x);
    if (g.combat && g.combat.groups.length >= 2) return g;
  }
  return null;
}
{
  const hi = prof({ mainFirst: 2, peekUse: 1, longFights: 1 });
  const g = firstFight(hi, 1), off = firstFight(null, 1);
  ok(g.adapt && g.adapt.mainBlock === 6, '대응 켜짐');
  ok(g.combat.foes[0].block === 6 && off.combat.foes[0].block === 0, '본진부터 → 본진 시작 방어 +6');
  ok(g.combat.groups[0].adapt && g.combat.groups[0].adapt.some(t => t.includes('시작 방어')), '👁 설명이 무리에 붙음');
  ok(g.visibleBottom().length === Math.max(1, off.visibleBottom().length - 1), '탑 읽기 → 보이는 수 −1');
  ok(g.combat.longAt === C.V8.longFight - 1 && off.combat.longAt === C.V8.longFight, '질질 끔 → 지구전 한 차례 빨리');
  const lo = firstFight(prof({ mainFirst: 0 }), 1), base = firstFight(null, 1, 1);
  ok(lo.combat.sideCmd > 0 && lo.combat.groups.slice(1).some(gr => gr.adapt), '별동대부터 → 별동대 지휘 배율 +');
  const gi = 1, L = lo.combat.groups[gi].leader;
  ok(lo.combat.foes[L].maxHp > base.combat.foes[base.combat.groups[gi].leader].maxHp || lo.combat.gen !== base.combat.gen, '별동대 무리장 HP +');
  // 정찰 가림
  const sc = new C.Run({ seed: 5, mode: 'v8', habits: prof({ scoutRoute: 1 }), adaptLevel: 1 });
  const n0 = sc.map.rows[0].find(n => n.gen);
  const v = sc.scout(0, n0.x);
  ok(v.units.includes('?') && v.hidden && !n0.units.includes('?'), '정찰대로만 → 정찰에 부대 하나 가려짐(실제 부대는 그대로)');
  // 보스는 대응 없음
  const bo = new C.Run({ seed: 7, mode: 'v8', habits: hi, adaptLevel: 1 });
  bo._startCombat('lord', 'boss');
  ok(bo.combat.foes[0].block === 0 && bo.combat.longAt === C.V8.longFight && !bo.combat.groups.some(gr => gr.adapt), '보스 전투에는 대응 없음');
  // 🟦만 → 요술사·북잡이 합류(지도에 표시)
  const cu = new C.Run({ seed: 9, mode: 'v8', habits: prof({ redShare: 0 }), adaptLevel: 1 });
  ok(cu.map.rows.some(r => r.some(n => n.adapted === 'redLo')), '🟦만 → 지도 전투 칸 일부에 요술사·북잡이');
  // 같은 시드·같은 프로필 → 같은 결과
  const r1 = B.playRun({ seed: 33, mode: 'v8', habits: hi, adaptLevel: 1 }), r2 = B.playRun({ seed: 33, mode: 'v8', habits: hi, adaptLevel: 1 });
  ok(JSON.stringify(r1) === JSON.stringify(r2), '같은 시드·같은 프로필 → 같은 결과');
  // v7은 적응 없음
  ok(new C.Run({ seed: 3, habits: hi }).adapt === null, 'v7 판에는 대응 없음');
  // 신호 범위
  const g2 = new C.Run({ seed: 41, mode: 'v8' }); g2._botTarget = 'smart';
  const rng = C.rng32(9); let k = 0; while (g2.phase !== 'done' && k++ < 8000) B.step(g2, 'smart', rng);
  const smp = g2.habitSample();
  ok(C.HABIT_KEYS.every(key => smp[key] == null || (smp[key] >= 0 && smp[key] <= 1)), '신호는 0~1 또는 null');
  ok(smp.redShare != null && smp.longFights != null, '한 판이면 🟥 비율·긴 전투 신호가 나옴');
}
console.log(`adapt 시험: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
if (process.env.NO_MEASURE) process.exit(0);

// ── 측정: 버릇 봇이 배운 적을 만나면 ──
// 봇: smart(섞어 씀) · rush(늘 본진부터) · strip(늘 별동대부터) · redonly(🟥만, 🟦 카드 안 씀)
// 학습: 측정과 다른 시드 LEARN판을 그 봇으로 두고 mixHabits로 섞은 프로필(α=0.3이라 마지막 5판 무게 ≈ 83%) → 측정 N판에 그 프로필로.
function play(seed, bot, habits, level) {
  const g = new C.Run({ seed, mode: 'v8', house: HK[seed % HK.length], habits, adaptLevel: level });
  g._botTarget = bot === 'redonly' ? 'smart' : bot; if (bot === 'redonly') g._botRedOnly = true;
  const rng = C.rng32(seed * 31 + 7); let k = 0;
  while (g.phase !== 'done' && k++ < 8000) B.step(g, 'smart', rng);
  return g;
}
const LEARN = 10;
const BOTS = ['smart', 'rush', 'strip', 'redonly'];
const out = {};
const LV = +(process.env.LEVEL || C.ADAPT.levels.normal);
for (const bot of BOTS) {
  let h = null;
  for (let s = 1; s <= LEARN; s++) h = C.mixHabits(h, play(900000 + s * 104729, bot, null).habitSample());
  const a = C.adaptFrom(h, LV);
  let off = 0, on = 0, hard = 0;
  for (let s = 1; s <= N; s++) {
    const seed = s * 7919 + 3;
    off += play(seed, bot, null).result.win;
    on += play(seed, bot, h, LV).result.win;
    hard += play(seed, bot, h, C.ADAPT.levels.hard).result.win;
  }
  out[bot] = { off: off / N, on: on / N, hard: hard / N, fx: a ? a.fx.map(f => `${f.habit} → ${f.text}`).join(' / ') : '(없음)', p: h.p };
}
const pct = x => (x * 100).toFixed(1) + '%';
console.log(`\n측정 ${N}판 · 학습 ${LEARN}판 · 세기 ${LV}(보통) / ${C.ADAPT.levels.hard}(강, 참고)`);
for (const bot of BOTS) {
  const o = out[bot];
  console.log(`  ${bot.padEnd(7)} 끔 ${pct(o.off)} → 켬 ${pct(o.on)} (−${((o.off - o.on) * 100).toFixed(1)}%p) · 세기1 ${pct(o.hard)} | ${o.fx}`);
  console.log(`          프로필 ${C.HABIT_KEYS.map(k => k + '=' + o.p[k]).join(' ')}`);
}
let gf = 0;
const gate = (c, name) => { if (!c) { gf++; console.log('  GATE FAIL', name); } else console.log('  GATE ok  ', name); };
const drop = b => out[b].off - out[b].on;
['rush', 'strip', 'redonly'].forEach(b => gate(drop(b) >= 0.03 && drop(b) <= 0.08, `${b}: 켬에서 3~8%p 떨어짐`));
gate(drop('smart') <= 0.02, 'smart(섞어 씀): 떨어짐 ≤ 2%p');
['rush', 'strip', 'redonly'].forEach(b => gate(out.smart.on - out[b].on >= 0.05, `켬에서 smart − ${b} ≥ 5%p (섞는 게 이득)`));
console.log(gf ? `GATE FAIL ${gf}개` : '게이트 모두 통과');
if (gf) process.exit(2);
