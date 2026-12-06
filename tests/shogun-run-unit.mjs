// #24 쇼군 원정 모드 로직(run.js) 검증. 사용: node tests/shogun-run-unit.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../shogun/js/engine.js');
const AI = require('../shogun/js/ai.js');
const T = require('../shogun/js/ai-tiers.js');
const R = require('../shogun/js/run.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const id = (n) => E.PROV.findIndex((p) => p.name === n);

// 1. 데이터
check('가보 20종·처음 열림 10·잠김 10(해제 조건 있음)', R.TREASURES.length === 20 && R.TREASURES.filter((t) => t.open).length === 10 && R.TREASURES.filter((t) => !t.open).every((t) => t.unlock && t.unlock.need > 0));
check('가보마다 레벨 3개·설명 3개·태그', R.TREASURES.every((t) => t.lv.length === 3 && t.text.length === 3 && R.TAGS[t.tag]));
check('태그마다 3종 이상(3종 묶음이 가능)', Object.keys(R.TAGS).every((g) => R.TREASURES.filter((t) => t.tag === g).length >= 3));
check('짝 6쌍은 서로 다른 실제 가보', R.PAIRS.length === 6 && R.PAIRS.every((p) => R.BY_ID[p.a] && R.BY_ID[p.b] && p.a !== p.b));
check('단계 5개: 3·4·4·5·6인, 문턱 2·2·1·1·1', R.STAGES.map((s) => s.n).join() === '3,4,4,5,6' && R.STAGES.map((s) => s.rank).join() === '2,2,1,1,1' && R.STAGES.every((s) => s.tiers.length === s.n - 1));

// 2. meta·가문·강화
const meta = R.newMeta();
check('처음 가문 셋(오다·우에스기·모리)', R.clansOpen(meta).join() === '0,1,2');
check('처음 도감 = 열린 10종', meta.codex.length === 10);
meta.merit = 20;
check('강화 사기: 공훈 차감·단계 오름', R.buyUpgrade(meta, 'clan') && meta.merit === 17 && R.clansOpen(meta).join() === '0,1,2,3');
check('강화: 공훈 모자라면 실패', (() => { const m = R.newMeta(); m.merit = 2; return !R.buyUpgrade(m, 'gold') && m.merit === 2; })());
check('강화: 마지막 단계 뒤엔 비용 없음', (() => { const m = R.newMeta(); m.merit = 99; R.buyUpgrade(m, 'gold'); return R.upgradeCost(m, 'gold') === null && !R.buyUpgrade(m, 'gold'); })());
check('열리지 않은 가문으로 원정 시작 불가', (() => { try { R.newRun(R.newMeta(), 5, 1); return false; } catch (e) { return true; } })());

// 3. 보정 합산: 레벨·묶음·짝
{
  const run = R.newRun(R.newMeta(), 0, 7);
  run.held = [{ id: 'spear', lv: 2 }, { id: 'drum', lv: 1 }];
  const m = R.modsFor(run);
  // 창끝 Lv2 atkFirst1·atkNeutral1 + 북 Lv1 march1·recruit1 + 武 2종 묶음 recruit1 + 돌격 진형 atkFirst1 → 계절 첫 공격은 상한 1
  check('보정: 레벨 + 묶음(2종) + 짝, 상한 적용', m.atkFirst === 1 && m.atkNeutral === 1 && m.march === 1 && m.recruit === 2 && !m.atk, JSON.stringify(m));
  run.held.push({ id: 'hawk', lv: 1 });
  const m3 = R.modsFor(run);
  check('보정: 武 3종 묶음이 켜져도 종류별 상한(첫 공격 1·중립 1·징병 2)', m3.atkFirst === R.CAPS.atkFirst && m3.atkNeutral === R.CAPS.atkNeutral && m3.recruit === 2 && R.activeSets(run).length === 2);
  run.held = [{ id: 'spear', lv: 1 }];
  check('1종이면 묶음 없음', R.activeSets(run).length === 0 && R.activePairs(run).length === 0);
}

// 4. 경험치
{
  const run = R.newRun(R.newMeta(), 0, 1);
  check('필요 경험치 8, 10, 12…', R.xpNeed(0) === 8 && R.xpNeed(1) === 10 && R.xpNeed(5) === 18);
  const ups = R.addXp(run, 19);
  check('경험치 19 → 레벨 2·남은 1·고를 것 2', ups === 2 && run.level === 2 && run.xp === 1 && run.picks === 2);
  const evs = [
    { type: 'battle', player: 0, win: true, defender: null }, { type: 'battle', player: 0, win: true, defender: 2 },
    { type: 'battle', player: 0, win: false, defender: 1 }, { type: 'battle', player: 1, win: true, defender: 0 },
    { type: 'uprising', player: 0, hold: true }, { type: 'score', gain: [5, 9, 1] },
  ];
  check('이벤트 경험치: 중립 3 + 가문 4 + 진압 1 + 결산 5', R.xpFromEvents(evs, 0) === 13);
}

// 5. 후보 뽑기·5종 제한·새로찾기
{
  const m = R.newMeta(), run = R.newRun(m, 0, 3);
  const off = R.drawOffer(run, m);
  check('후보 3장·서로 다름·도감 안', off.length === 3 && new Set(off).size === 3 && off.every((x) => m.codex.includes(x)));
  R.pick(run, off[0]);
  check('고르면 Lv1로 들어옴', R.heldLv(run, off[0]) === 1 && run.offer === null);
  run.held = ['spear', 'drum', 'hawk', 'bell', 'ledger'].map((x) => ({ id: x, lv: 1 }));
  run.held[0].lv = 3;
  const full = R.drawOffer(run, m);
  check('5종이 차면 가진 가보(3레벨 미만)만 후보', full.length === 3 && full.every((x) => ['drum', 'hawk', 'bell', 'ledger'].includes(x)));
  R.pick(run, full[0]);
  check('가진 가보를 고르면 레벨 업', R.heldLv(run, full[0]) === 2 && run.held.length === 5);
  run.held.forEach((h) => { h.lv = 3; });
  check('모두 3레벨이면 후보 없음 → 금 +3', R.drawOffer(run, m).length === 0 && R.skipPick(run) === 3);
  const r2 = R.newRun(m, 0, 4);
  R.drawOffer(r2, m);
  const c1 = R.reroll(r2, m), c2 = R.reroll(r2, m), c3 = R.reroll(r2, m);
  check('새로찾기 비용 1·2·3', c1 === 1 && c2 === 2 && c3 === 3 && r2.offer.length === 3);
  r2.held = [{ id: 'seal', lv: 2 }];
  check('상인 인장 Lv2: 새로찾기 −1', R.rerollCost(r2, m) === 3);
  const m2 = R.newMeta(); m2.up = { reroll: 1, offer: 1 }; const r3 = R.newRun(m2, 0, 5);
  check('강화: 첫 새로찾기 무료·후보 4장', R.rerollCost(r3, m2) === 0 && R.drawOffer(r3, m2).length === 4);
  const a = R.newRun(m, 0, 9), b = R.newRun(m, 0, 9);
  check('후보 뽑기 결정적(같은 시드)', JSON.stringify(R.drawOffer(a, m)) === JSON.stringify(R.drawOffer(b, m)));
}

// 6. 도감 해제
{
  const m = R.newMeta(), run = R.newRun(m, 0, 1), g = new E.DaimyoGame({ seed: 1, players: 3 });
  const evs = [
    { type: 'tax', player: 0, trade: true }, { type: 'tax', player: 0, trade: true }, { type: 'tax', player: 0, trade: true },
    { type: 'tax', player: 0, trade: true }, { type: 'tax', player: 0, trade: true }, { type: 'tax', player: 1, trade: true },
  ];
  const fresh = R.track(run, m, evs, g, 0);
  check('국경 교역 징세 5번 → 국경 시장 해제', fresh.includes('market') && m.codex.includes('market') && run.unlocked.includes('market'));
  check('해제는 한 번만', R.track(run, m, evs, g, 0).length === 0);
  const ise = id('이세'), owari = id('오와리');
  check('바다 길 판정(엔진 isSea 사용)', typeof E.isSea === 'function');
  g.gold[0] = 15; R.track(run, m, [], g, 0);
  check('금 15 → 곡창 해제', m.codex.includes('granary'));
  R.track(run, m, [{ type: 'battle', player: 0, win: true, defender: null, from: owari, to: ise }, { type: 'battle', player: 0, win: true, defender: 1, from: owari, to: ise }, { type: 'battle', player: 0, win: true, defender: 1, from: owari, to: ise }], g, 0);
  check('한 계절 전투 3승 → 그림자 첩자 해제', m.codex.includes('spy'));
}

// 7. 단계 설정
{
  const m = R.newMeta(); m.up = { clan: 3, gold: 1 };
  for (const clan of [0, 1, 2, 3, 4, 5]) {
    const run = R.newRun(m, clan, 11);
    for (let s = 1; s <= 5; s++) {
      run.stage = s; const st = R.stageSetup(run, m);
      let g; try { g = new E.DaimyoGame(st.opts); } catch (e) { check('단계 대국 생성 ' + clan + '/' + s, false, e.message); continue; }
      const ok = g.clans[0] === clan && g.n === R.STAGES[s - 1].n && g.famePts.every((v) => v === 0) && st.tiers[0] === null && st.mul >= 1 && st.mul <= 1.5 && st.startGold === 1;
      if (!ok) check('단계 설정 ' + clan + '/' + s, false, JSON.stringify(st));
    }
  }
  check('모든 가문·단계 대국 생성(명망 끔·플레이어 좌석 0)', true);
  const run = R.newRun(m, 0, 11); run.stage = 5;
  const st = R.stageSetup(run, m), g = new E.DaimyoGame(st.opts), f = E.HISTORIC[6].fame2;
  const home = E.HISTORIC[6].home[f.indexOf(Math.max(...f))].map(id);
  check('대장전: 오다라도 가장 불리한 자리에서 시작·배율 ×1.5', home.every((i) => g.owner[i] === 0) && st.mul === 1.5 && st.focus === 2);
}

// 8. 단계 결과·원정 끝·공훈
{
  const m = R.newMeta(), run = R.newRun(m, 0, 2);
  const fake = (scores) => ({ seats: scores.map((_, i) => i), scores });
  let st = R.stageSetup(run, m);
  check('1단계 2등 통과(동점은 유리)', R.finishStage(run, m, fake([10, 12, 10]), st).pass && run.stage === 2);
  st = R.stageSetup(run, m);
  check('2단계 3등 탈락 → 원정 끝', !R.finishStage(run, m, fake([5, 12, 10, 1]), st).pass && run.over && !run.cleared);
  const merit = R.endRun(run, m);
  check('공훈 = 통과 단계 × 2 × 배율(반올림)', merit === Math.round(2 * run.results[0].mul) && m.merit === merit && m.runs === 1);
  const r2 = R.newRun(m, 0, 3); r2.stage = 5;
  const s5 = R.stageSetup(r2, m), res = R.finishStage(r2, m, fake([30, 29, 1, 1, 1, 1]), s5);
  check('대장전 1등 → 클리어', res.pass && r2.cleared && r2.over);
  const before = m.merit; R.endRun(r2, m);
  check('클리어 공훈 +5', m.merit - before === Math.round(2 * 1.5) + 5 && m.clears === 1);
}

// 9. 끝까지 한 원정(플레이어 자리도 강도 4 AI, 후보는 첫 장) — 흐름·저장 직렬화
{
  const m = R.newMeta(), run = R.newRun(m, 1, 21);
  let guard = 0, games = 0, picks = 0;
  while (!run.over && guard++ < 6) {
    const st = R.stageSetup(run, m), g = new E.DaimyoGame(st.opts); g.gold[0] += st.startGold;
    const ch = T.makeChooser(g, { tiers: st.tiers.map((t) => (t === null ? 4 : Math.min(t, 4))), seed: 5 + run.stage, focus: st.focus });
    let k = 0;
    while (!g.isOver && k++ < 600) {
      const evs = g.play(ch(g));
      R.track(run, m, evs, g, 0);
      if (R.addXp(run, Math.round(R.xpFromEvents(evs, 0) * R.xpMul(run, st, m)))) {
        while (run.picks > 0) { const o = R.drawOffer(run, m); if (!o.length) { g.gold[0] += R.skipPick(run); continue; } R.pick(run, o[0]); picks++; }
        g.mods[0] = R.modsFor(run);
      }
    }
    games++; R.finishStage(run, m, g, st);
    const copy = JSON.parse(JSON.stringify(run));
    if (JSON.stringify(copy) !== JSON.stringify(run)) check('원정 상태 직렬화', false);
  }
  check('원정 한 번 완주(통과 또는 탈락)', run.over && games >= 1 && run.held.length <= 5 && run.held.every((h) => h.lv >= 1 && h.lv <= 3));
  console.log(`• 시험 원정: ${games}판, 가보 ${picks}번 고름, 결과 ${run.results.map((r) => r.rank + '등').join(' → ')}${run.cleared ? ' 클리어' : ''}`);
}

// 갈림길·전장
{
  const open = R.newMeta(); open.best = 4; open.clears = 1;
  check('전장 20종 + 정면 승부, 결전 3종', R.BATTLES.length === 20 && R.BATTLES.filter((b) => b.stages.includes(5)).length === 3 && R.BATTLE_BY.plain);
  check('전장마다 이름·설명·보상·위험도·단계', R.BATTLES.every((b) => b.name && b.text && b.reward && [0, 1, 2].includes(b.risk) && b.stages.length && b.stages.every((k) => k >= 1 && k <= 5)));
  check('전장 사건은 엔진에 있는 사건만', R.BATTLES.every((b) => !b.events || b.events.every((x) => E.EVENTS.some((e) => e.id === x))));
  const fresh = R.newMeta();
  check('처음엔 잠긴 전장이 있음(단계를 넘을수록 열림)', R.BATTLES.some((b) => !R.battleOpen(fresh, b)) && R.BATTLES.every((b) => R.battleOpen(open, b)));
  // 길은 원정마다 다르고, 같은 원정에서는 다시 불러도 같음
  const routes = new Set();
  for (let i = 0; i < 12; i++) { const run = R.newRun(open, 0, 500 + i * 31); routes.add(R.drawRoute(run, open).join()); }
  check('원정마다 갈림길이 달라짐(12번 중 5가지 이상)', routes.size >= 5, routes.size);
  const run = R.newRun(open, 0, 4242), a = R.drawRoute(run, open).join(), b = R.drawRoute(run, open).join();
  check('같은 단계 갈림길은 다시 불러도 같음·3장·위험 0~1 한 장 이상', a === b && run.route.ids.length === 3 && run.route.ids.some((x) => R.BATTLE_BY[x].risk <= 1));
  check('갈림길에는 그 단계 전장만', run.route.ids.every((x) => x === 'plain' || R.BATTLE_BY[x].stages.includes(1)));
  let threw = false; try { R.chooseBattle(run, 'castleboss'); } catch (e) { threw = true; }
  check('갈림길에 없는 전장은 못 고름', threw);
  const lock = R.newRun(fresh, 0, 99); let leak = false;
  for (let k = 1; k <= 5; k++) { lock.stage = k; lock.route = null; if (R.drawRoute(lock, fresh).some((x) => x !== 'plain' && !R.battleOpen(fresh, R.BATTLE_BY[x]))) leak = true; }
  check('잠긴 전장은 갈림길에 안 나옴', !leak);
  // 전장 적용
  const setFor = (stage, bid) => { const r = R.newRun(open, 0, 777); r.stage = stage; r.route = { stage, ids: [bid] }; r.battle = bid; return [r, R.stageSetup(r, open)]; };
  let [r1, s1] = setFor(1, 'rich');
  check('부유한 적: 적만 계절 금 +1', s1.opts.mods[1].seasonGold === 1 && s1.opts.mods[2].seasonGold === 1 && !s1.opts.mods[0].seasonGold && s1.name === '부유한 적');
  [r1, s1] = setFor(1, 'market');
  check('상인 도시: 모든 가문 징세 +1·시작 금 +2', s1.opts.mods[0].tax === 1 && s1.opts.mods[1].tax === 1 && s1.startGold === R.upLv(open, 'gold') + 2);
  r1.held.push({ id: 'spear', lv: 1 });
  check('플레이어 보정 = 가보 + 전장 규칙', R.playerMods(r1, s1).tax === 1 && R.playerMods(r1, s1).atkFirst === 1);
  [r1, s1] = setFor(1, 'ronin');
  { const g0 = new E.DaimyoGame(R.stageSetup(Object.assign(R.newRun(open, 0, 777), {}), open).opts), g1 = new E.DaimyoGame(s1.opts);
    check('낭인 소탕: 중립 구니 낭인 +1', E.PROV.every((_, i) => g1.owner[i] !== null || g1.troops[i] === g0.troops[i] + 1)); }
  [r1, s1] = setFor(2, 'rain');
  { let rain = 0, all = 0; for (let k = 0; k < 40; k++) { const g = new E.DaimyoGame({ ...s1.opts, seed: k }); rain += g.eventDeck.filter((x) => x === 'rain').length; all += g.eventDeck.length; }
    check('장마철: 장마가 평소(1/10)보다 자주', rain / all > 0.25, (rain / all).toFixed(2)); }
  [r1, s1] = setFor(2, 'blitz');
  check('속전속결: 1년(3계절)', new E.DaimyoGame(s1.opts).rounds === 3);
  [r1, s1] = setFor(1, 'rival');
  check('강적 출현: 적 하나 강도 +1', s1.tiers.slice(1).join() === '2,1' || s1.tiers.slice(1).join() === '1,2');
  [r1, s1] = setFor(5, 'castleboss');
  check('쇼군의 성: 5가문·한 가문만 방어+1', s1.n === 5 && s1.opts.mods[1].def === 1 && !(s1.opts.mods[2] && s1.opts.mods[2].def));
  [r1, s1] = setFor(5, 'plain');
  check('대장전: 6가문·불리한 자리', s1.n === 6 && !!s1.opts.slots);
  // 배치: 판마다 흩어진(역사 본거지 섞기)·맞붙은 배치
  { const lay = new Set(), homes = new Set(); for (let k = 0; k < 16; k++) { const r = R.newRun(open, 0, 3000 + k); r.stage = 2; const su = R.stageSetup(r, open); lay.add(su.layout); const g = new E.DaimyoGame(su.opts); homes.add(E.PROV.filter((_, i) => g.owner[i] === 0).map((p) => p.name).sort().join()); }
    check('원정 배치: 흩어진·맞붙은 둘 다 나오고 내 시작 땅이 판마다 다름', lay.has('border') && lay.has('hist') && homes.size >= 6, [...lay].join() + ' ' + homes.size); }
  [r1, s1] = setFor(2, 'border');
  { const g = new E.DaimyoGame(s1.opts); check('맞붙은 국경: 내 땅이 다른 가문과 맞닿음', s1.layout === 'border' && E.PROV.some((_, i) => g.owner[i] === 0 && E.NB[i].some((j) => g.owner[j] !== null && g.owner[j] !== 0))); }
  // 보상
  [r1, s1] = setFor(2, 'wall');
  const fake2 = (sc) => ({ seats: sc.map((_, k) => k), scores: sc });
  const p0 = r1.picks; R.finishStage(r1, open, fake2([20, 10, 5, 1]), s1);
  check('철벽 통과: 가보 선택 +1·공훈 +1·갈림길 초기화', r1.picks === p0 + 1 && r1.bonusMerit === 1 && r1.route === null && r1.battle === null && r1.stage === 3);
  r1.over = true; const before = open.merit; const got = R.endRun(r1, open);
  check('공훈 정산에 전장 보상 포함', got >= 1 + 2 && open.merit === before + got);
  [r1, s1] = setFor(2, 'rival');
  check('경험치 배율 보상', R.xpMul(r1, s1, open) > R.xpMul(r1, { ...s1, xpBonus: 1 }, open));
}

const ok = fail === 0;
console.log(`SHOGUN RUN: ${ok ? 'PASS' : 'FAIL'} (${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
