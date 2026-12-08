// #24 쇼군 영지 모드(v5 · 영지 로그라이크) 검증 + 측정. 사용: node tests/shogun-domain-eval.mjs [판 수=60]
//  ① 규칙 픽스처 ② 무작위 대국 불변식·재현 ③ 측정: 보상 고르는 실력(시너지 봇 vs 무작위 봇) · 빌드 다양성 · 도감 처음/다 열림 · 강도
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../shogun/js/domain.js');
const { DomainGame, LV_PTS, VARIETY, ALL_DEV, COST, NO_ARTISAN, LINE_IDS, SEASONS, TROOP_SEASON, START_OWNED, REGION, playGame } = D;
const N = +process.argv[2] || 60;

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const toPlan = (g) => { g.season = TROOP_SEASON; return g; };
// 계절을 하나 넘기고 보상 단계로(문턱은 0으로)
const toReward = (g) => { g.quotas = g.quotas.map(() => 0); g.raids = []; g.plan([]); g.resolve(); return g; };

// ---------- ① 규칙 ----------
{
  const g = new DomainGame({ seed: 1 });
  check(`지역 ${REGION}곳 중 ${START_OWNED}곳으로 시작`, g.n === REGION && g.mine().length === START_OWNED && g.lv.every((l) => l === 0));
  check('처음 땅은 지형 2가지 이상', new Set(g.mine().map((i) => g.terrain[i])).size >= 2);
  check('1계절 시작 상태', g.season === 1 && g.phase === 'plan' && g.artisans.length === D.ARTISANS && g.quota === D.QUOTA[0]);
  check('약 강도 없음', throws(() => new DomainGame({ diff: 1 })));
  check('펼치는 순서 고정: 개발→징병→이동→침공', D.KINDS.join() === 'build,recruit,march,raid');
  check('징세 군령 없음', g.validate([{ kind: 'tax', prov: 0 }]) !== null);
  check('이웃은 서로 대칭', g.nb.every((l, i) => l.every((j) => g.nb[j].includes(i))));
  check('지역 = 실제 지도 구니', g.provs.length === g.n && new Set(g.provs).size === g.n && g.provs.every((m, i) => D.MAP.TERR[m].name === g.names[i]));
  const own = g.mine(), seen = new Set([own[0]]), stk = [own[0]];
  while (stk.length) { const i = stk.pop(); for (const j of g.nb[i]) if (g.owned[j] && !seen.has(j)) { seen.add(j); stk.push(j); } }
  check('처음 땅이 길로 이어짐', seen.size === own.length);
  check('적 진지는 지역 밖', g.camp.every((m) => !g.provs.includes(m)));
  const wild = g.provs.map((_, i) => i).find((i) => !g.owned[i]);
  check('내 땅 아닌 구니엔 군령 거부', g.validate([{ kind: 'build', prov: wild, line: g.canLines(wild)[0] }]) !== null);
  check('판마다 다른 영지', new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => new DomainGame({ seed: s }).provs.slice().sort().join())).size >= 5);
}
{
  const g = toPlan(new DomainGame({ seed: 3 }));
  const i = 0, L = g.canLines(i)[0];
  g.artisans = [L, L];
  check('장인 있으면 기본 비용', g.buildCost(i, L) === COST[0]);
  g.artisans = [];
  check('장인 없으면 +' + NO_ARTISAN, g.buildCost(i, L) === COST[0] + NO_ARTISAN);
  check('지형에 없는 줄기 거부', g.validate([{ kind: 'build', prov: i, line: LINE_IDS.find((x) => !g.canLines(i).includes(x)) }]) !== null);
  check('구니마다 1장', g.validate([{ kind: 'build', prov: 0, line: g.canLines(0)[0] }, { kind: 'recruit', prov: 0 }]) !== null);
  g.gold = 1; g.artisans = [L, L]; g.raids = [];
  g.plan([{ kind: 'build', prov: i, line: L }]);
  const ev = g.resolve();
  check('금 모자라면 개발 취소', ev.some((e) => e.type === 'cancel') && g.lv[i] === 0);
}
{
  const g = toPlan(new DomainGame({ seed: 4 }));
  g.events[g.season - 1] = 'merchant';
  g.line[0] = 'farm'; g.lv[0] = 2; g.line[1] = 'market'; g.lv[1] = 3;
  check('수입 = 연공 + 농 + 상', g.income() === D.BASE_INC + 2 + 2, String(g.income()));
  g.boons.harvest = 2; g.boons.guild = 1;
  check('풍년제·상인 조합: 농·상 구니마다 수입 +레벨', g.income() === D.BASE_INC + (2 + 2) + (2 + 1), String(g.income()));
  const t = 0, m = g.needTroops(t, 4);
  check('필요 병력 = 70% 넘는 가장 적은 수', m !== null && g.holdOdds(t, 4, m) >= 0.7 && (m === 0 || g.holdOdds(t, 4, m - 1) < 0.7), String(m));
}
{
  // 침공 패배: 한 층 무너짐 · 승병 대장이 있으면 안 무너짐
  for (const monk of [false, true]) {
    const g = toPlan(new DomainGame({ seed: 5 }));
    g.quotas = g.quotas.map(() => 0);
    const t = 0;
    g.line[t] = g.canLines(t)[0]; g.lv[t] = 2; g.troops[t] = 0;
    if (monk) g.retainers.push({ id: 'monk', lv: 1, prov: t });
    g.raids = [{ rival: 0, clan: g.rivals[0], cand: [t], target: t, S: 6 }];
    g.well = []; g._shuffle = (a) => a.slice();
    g.plan([]); const ev = g.resolve(); const r = ev.find((e) => e.type === 'raid');
    if (!monk) check('침공 패배 → 1층 무너짐', r && !r.hold && g.lv[t] === 1 && r.fell === g.line[t]);
    else check('📿승병 대장: 뚫려도 안 무너짐', r && !r.hold && g.lv[t] === 2 && r.saved);
  }
}
{
  // 막으면 철벽 가문 위세 · 역습 금
  const g = toPlan(new DomainGame({ seed: 6 }));
  g.quotas = g.quotas.map(() => 0);
  const t = 0; g.boons.ironwall = 2; g.boons.counter = 1;
  g.troops[t] = 5; g.raids = [{ rival: 0, clan: g.rivals[0], cand: [t], target: t, S: 1 }];
  g.well = []; g._shuffle = (a) => a.slice().sort((x, y) => (x === 'me' ? -1 : 1) - (y === 'me' ? -1 : 1));
  const g0 = g.gold; g.plan([]); g.resolve();
  check('철벽 가문: 막을 때마다 위세 +레벨', g.repels === 1 && g.score().repel === 2);
  check('역습: 막으면 금 +2×레벨(+전리품 1)', g.gold === g0 + 1 + 2 + g.log[0].find((e) => e.type === 'income').gold);
}
{
  // 닌자·척후가 침공 세기를 줄임, 척후는 대상을 미리 보여 줌
  const g = new DomainGame({ seed: 7 });
  g.retainers.push({ id: 'ninja', lv: 2, prov: 0 });
  check('닌자: 이 구니 침공 세기 −레벨(최소 1)', g.raidS({ S: 4 }, 0) === 2 && g.raidS({ S: 2 }, 0) === 1 && g.raidS({ S: 4 }, 1) === 4);
  let ok = true;
  for (let s = 1; s <= 20; s++) { const h = new DomainGame({ seed: s }); h.boons.scout = 2; h.season = 4; h._startSeason(); for (const r of h.raids) if (r.cand.length !== 1 || r.cand[0] !== r.target || (!r.wako && r.S !== D.DIFFS[2].base + 1 - 1)) ok = false; }
  check('척후 Lv2: 대상 공개 + 세기 −1', ok);
}
{
  // 위세식
  const g = new DomainGame({ seed: 8 });
  const O = g.mine();
  g.line[O[0]] = 'farm'; g.lv[O[0]] = 3; g.line[O[1]] = 'fort'; g.lv[O[1]] = 1; g.line[O[2]] = 'market'; g.lv[O[2]] = 2; g.craft = 2; g.repelPts = 1;
  const s = g.score(), dev = LV_PTS[3] + LV_PTS[1] + LV_PTS[2];
  check('위세식', s.dev === dev && s.variety === VARIETY[3] && s.allDev === ALL_DEV && s.craft === 2 && s.total === dev + VARIETY[3] + ALL_DEV + 2 + 1, JSON.stringify(s));
  g.boons.balance = 1; g.boons.master = 1; g.boons.roots = 1; g.retainers.push({ id: 'tea', lv: 2, prov: O[2] });
  const s2 = g.score();
  check('조화·명장·깊은 뿌리·다인', s2.variety === VARIETY[3] + 2 && s2.craft === 4 && s2.deep === 2 + 2 * 2, JSON.stringify(s2));
  const h = new DomainGame({ seed: 8 }); h.owned[h.provs.findIndex((_, i) => !h.owned[i])] = true;
  check('새 구니(0층)가 생기면 전 구니 보너스 사라짐', h.score().allDev === 0);
}
{
  // 공물 문턱: 못 넘기면 판 끝, 넘기면 보상 단계
  const g = new DomainGame({ seed: 9 });
  g.raids = []; g.plan([]); const ev = g.resolve();
  const q = ev.find((e) => e.type === 'quota');
  check('1계절 군령 없이 끝내면 문턱 실패 → 판 끝', q && !q.ok && g.phase === 'done' && !g.result.clear && g.result.passed === 0);
  const h = toReward(new DomainGame({ seed: 9 }));
  check('문턱 넘기면 보상 단계 + 보상 3개', h.phase === 'reward' && h.offers.length === 3 && h.season === 1);
  check('보상 3개는 카드·가신·땅 한 개씩(있으면)', h.offers.map((o) => o.type).join() === 'boon,ret,land');
  check('보상 단계에서 군령 거부', throws(() => h.plan([])));
  const k = h.offers.findIndex((o) => o.type === 'boon'), id = h.offers[k].id;
  h.pick(k);
  check('카드 고르면 Lv1 + 다음 계절', h.boons[id] === 1 && h.season === 2 && h.phase === 'plan');
  toReward(h); h.offers = [{ type: 'boon', id }]; h.pick(0);
  check('같은 카드 다시 고르면 레벨업', h.boons[id] === 2);
}
{
  const g = toReward(new DomainGame({ seed: 10 }));
  const k = g.offers.findIndex((o) => o.type === 'ret'), id = g.offers[k].id;
  check('새 가신은 둘 구니가 필요', throws(() => g.pick(k)));
  const p = g.mine()[1]; g.pick(k, p);
  check('가신 배치', g.retAt(p) && g.retAt(p).id === id && g.retAt(p).lv === 1);
  toReward(g); g.offers = [{ type: 'ret', id }]; g.pick(0);
  check('같은 가신 다시 → 레벨업(자리 그대로)', g.retAt(p).lv === 2 && g.retainers.length === 1);
  toReward(g); g.offers = [{ type: 'ret', id: id === 'ninja' ? 'castellan' : 'ninja' }]; g.pick(0, p);
  check('가신 자리에 새 가신 → 바뀜', g.retainers.length === 1 && g.retAt(p).id !== id);
}
{
  const g = toReward(new DomainGame({ seed: 11 }));
  const k = g.offers.findIndex((o) => o.type === 'land'), pr = g.offers[k].prov;
  check('땅 보상은 내 영지에 붙은 구니', !g.owned[pr] && g.nb[pr].some((j) => g.owned[j]));
  g.pick(k);
  check('새 구니를 얻음', g.owned[pr] && g.mine().length === START_OWNED + 1 && g.validate([{ kind: 'build', prov: pr, line: g.canLines(pr)[0] }]) === null);
}
{
  const g = toReward(new DomainGame({ seed: 12 }));
  g.gold = 3; g.reroll(); g.reroll();
  check('새로찾기 비용 1, 2 … 오름', g.gold === 0 && g.rerollCost === 3 && g.offers.length === 3);
  check('금 모자라면 새로찾기 거부', throws(() => g.reroll()));
  const g2 = g.gold; g.pass();
  check('넘기기 = 금 +2, 다음 계절', g.gold === g2 + 2 && g.phase === 'plan' && g.season === 2);
  toReward(g); check('새로찾기 비용은 계절마다 1로', g.rerollCost === 1);
}
{
  // 카드 종류 상한·풀(도감)
  const g = toReward(new DomainGame({ seed: 13 }));
  ['harvest', 'guild', 'stone', 'counter', 'drill', 'artisan'].forEach((id) => { g.boons[id] = 1; });
  let ok = true; for (let k = 0; k < 30; k++) { g.gold = 99; g.reroll(); if (g.offers.some((o) => o.type === 'boon' && !g.boons[o.id])) ok = false; }
  check(`카드는 ${D.MAX_BOONS}종류까지(그 뒤엔 가진 카드 레벨업만)`, ok);
  const p0 = D.poolFor(0), h = toReward(new DomainGame({ seed: 14, pool: p0 }));
  let inPool = true; for (let k = 0; k < 30; k++) { h.gold = 99; h.reroll(); if (h.offers.some((o) => (o.type === 'boon' && !p0.boons.includes(o.id)) || (o.type === 'ret' && !p0.rets.includes(o.id)))) inPool = false; }
  check('처음 도감 풀 밖의 보상은 안 나옴', inPool);
  const all = D.poolFor(D.UNLOCK_ORDER.length);
  check('도감 다 열면 모든 카드·가신', all.boons.length === Object.keys(D.BOONS).length && all.rets.length === Object.keys(D.RETAINERS).length);
  check('도감 해제 수: 오래 버틸수록·클리어 +1', D.unlockGain(0, false) === 1 && D.unlockGain(6, false) === 3 && D.unlockGain(9, true) === 5);
}
{
  check('9계절 = 3년', SEASONS === 9);
  let calm = true, noRaid = true;
  for (let s = 1; s <= 60; s++) for (const diff of [2, 3]) {
    const g = new DomainGame({ seed: s, diff });
    if (g.raids.length) noRaid = false;
    if (!['harvest', 'merchant', 'guild', 'famine'].includes(g.event.id)) calm = false;
  }
  check('1계절 침공 없음(보통·강)', noRaid);
  check('1계절 사건은 병력·침공과 무관', calm);
  const g = new DomainGame({ seed: 9 });
  check('1계절 징병 거부', g.validate([{ kind: 'recruit', prov: 0 }]) !== null && g.limit('recruit') === 0 && !g.unlocked('march'));
  g.boons.strategist = 2;
  check('군사의 책략 Lv2: 개발 +1 · 군령 +1', g.limit('build') === D.LIMIT.build + 1 && g.maxOrders() === D.MAX_ORDERS + 1);
}

// ---------- ② 불변식·재현 ----------
let bad = 0;
for (let s = 1; s <= 30; s++) {
  const opts = { seed: s, diff: 2 + (s % 2), pool: s % 3 ? undefined : D.poolFor(0) };
  const ai = { samples: 3, pick: s % 2 ? 'smart' : 'random' };
  const a = playGame(opts, ai), b = playGame(opts, ai);
  const ok = a.phase === 'done' && a.season <= SEASONS && a.lv.every((l) => l >= 0 && l <= 3) && a.troops.every((t) => t >= 0 && t <= 8) && a.gold >= 0 &&
    a.lv.every((l, i) => a.owned[i] || l === 0) && Object.values(a.boons).every((L) => L >= 1 && L <= 3) && Object.keys(a.boons).length <= D.MAX_BOONS &&
    a.retainers.every((r) => a.owned[r.prov] && r.lv <= 3) && new Set(a.retainers.map((r) => r.prov)).size === a.retainers.length &&
    (a.result.clear ? a.season === SEASONS : a.result.total < a.quotaAt(a.season));
  if (!ok) { bad++; console.log('  불변식 실패', s); }
  if (JSON.stringify(a.result) !== JSON.stringify(b.result) || a.lv.join() !== b.lv.join()) { bad++; console.log('  재현 불일치', s); }
}

// ---------- ③ 측정 ----------
const stat = (opts, ai, n = N) => {
  let clear = 0, passed = 0; const builds = new Set(), died = Array(SEASONS + 1).fill(0); let lands = 0, kit = 0, picks = { boon: 0, ret: 0, land: 0 };
  for (let s = 1; s <= n; s++) {
    const g = playGame({ seed: 5000 + s, ...opts }, { samples: 4, ...ai });
    if (g.result.clear) clear++; passed += g.result.passed; died[g.result.passed]++;
    lands += g.mine().length; kit += Object.keys(g.boons).length + g.retainers.length;
    g.picks.forEach((p) => { picks[p.type]++; });
    builds.add(Object.keys(g.boons).sort().join(',') + '|' + g.retainers.map((r) => r.id).sort().join(','));
  }
  const np = picks.boon + picks.ret + picks.land || 1;
  return { clear: clear / n, passed: passed / n, died, lands: lands / n, kit: kit / n, uniq: builds.size / n, picks: `카드 ${Math.round(picks.boon / np * 100)}% · 가신 ${Math.round(picks.ret / np * 100)}% · 땅 ${Math.round(picks.land / np * 100)}%` };
};
const pct = (x) => Math.round(x * 100) + '%';
const t0 = Date.now();
console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 30판 불변식·재현: ${bad ? bad + '건 실패' : 'PASS'}`);
console.log(`\n측정(판마다 ${N}판, 문턱 ${D.QUOTA.join('·')}, 군령 봇 = 몬테카를로 탐욕)`);
const smart = stat({ diff: 2 }, { pick: 'smart' }), rnd = stat({ diff: 2 }, { pick: 'random' });
const smart0 = stat({ diff: 2, pool: D.poolFor(0) }, { pick: 'smart' }), hard = stat({ diff: 3 }, { pick: 'smart' });
const row = (name, r) => console.log(`   ${name.padEnd(20)} 클리어 ${pct(r.clear).padStart(4)} · 평균 ${r.passed.toFixed(1)}계절 버팀 · 판 끝 영지 ${r.lands.toFixed(1)}곳 · 카드+가신 ${r.kit.toFixed(1)}개 · 빌드 서로 다름 ${pct(r.uniq)}`);
console.log('① 보상 고르는 실력이 결과를 가르나(보통, 도감 다 열림)');
row('시너지 맞춰 고름', smart); row('아무거나 고름', rnd);
console.log(`   → 차이 ${Math.round((smart.clear - rnd.clear) * 100)}%p (목표 ≥25%p)`);
console.log('② 도감·강도');
row('처음 도감(시너지 봇)', smart0); row('강(시너지 봇)', hard);
console.log(`③ 보상 고른 비율(시너지 봇): ${smart.picks}`);
console.log(`   버틴 계절 분포(시너지 봇, 0~9): ${smart.died.join(' ')}`);
const metric = smart.clear - rnd.clear >= 0.25 && smart.uniq >= 0.8 && hard.clear < smart.clear + 0.05;
console.log(`   측정 기준(실력 차 ≥25%p · 빌드 다양 ≥80% · 강 ≤ 보통): ${metric ? 'PASS' : 'FAIL'}  (${((Date.now() - t0) / 1000).toFixed(0)}초)`);
const ok = !fail && !bad;
console.log(`SHOGUN DOMAIN EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${bad} failures)`);
process.exit(ok ? 0 : 1);
