// #24 쇼군 영지 모드(시험판) 검증 + 측정. 사용: node tests/shogun-domain-eval.mjs [판 수=60]
//  ① 규칙 픽스처 ② 무작위 대국 불변식·재현 ③ 측정: 좁게 깊게 vs 넓게 얕게 · 압박 강도별 클리어율 · 판 크기 5/6/7 · 단조로움 지표
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../shogun/js/domain.js');
const { DomainGame, LV_PTS, VARIETY, ALL_DEV, COST, NO_ARTISAN, TARGET, LINE_IDS, SEASONS, TROOP_SEASON, playGame } = D;
const N = +process.argv[2] || 60;

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
// 병력 군령까지 열린 계절로(규칙 픽스처용)
const toPlan = (g) => { g.season = TROOP_SEASON; return g; };

// ---------- ① 규칙 ----------
{
  const g = new DomainGame({ seed: 1 });
  check('기본 6곳', g.n === 6 && g.terrain.length === 6 && g.lv.every((l) => l === 0));
  check('지형 네 가지가 다 나옴', new Set(g.terrain).size === 4);
  check('국경 = 서·동 끝 열', g.sides[0].length >= 1 && g.sides[1].length >= 1 && !g.sides[0].some((i) => g.sides[1].includes(i)));
  check('1계절 시작 상태(입찰 없이 바로 군령)', g.season === 1 && g.phase === 'plan' && g.artisans.length === D.ARTISANS && g.bid === undefined && g.offer === undefined);
  check('약 강도 없음', throws(() => new DomainGame({ diff: 1 })));
  check('펼치는 순서 고정: 개발→징병→이동→침공', D.KINDS.join() === 'build,recruit,march,raid' && g.kindOrder === undefined);
  check('징세 군령 없음', g.validate([{ kind: 'tax', prov: 0 }]) !== null);
  for (const sz of [5, 7]) { const h = new DomainGame({ seed: 2, size: sz }); check(`${sz}곳 판`, h.n === sz && h.nb.every((l) => l.length >= 1)); }
  check('6곳 밖 크기 거부', throws(() => new DomainGame({ size: 8 })));
  check('이웃은 서로 대칭', g.nb.every((l, i) => l.every((j) => g.nb[j].includes(i))));
  // 원정과 같은 지도 위의 영지: 실제 구니 번호, 이름 일치, 길로 이어짐, 적 진지는 영지 밖 이웃
  check('영지 = 실제 지도 구니', g.provs.length === g.n && new Set(g.provs).size === g.n && g.provs.every((m, i) => D.MAP.TERR[m].name === g.names[i]));
  const seen = new Set([0]), st = [0]; while (st.length) { const i = st.pop(); for (const j of g.nb[i]) if (!seen.has(j)) { seen.add(j); st.push(j); } }
  check('영지가 길로 이어짐', seen.size === g.n);
  check('이웃 = 지도 길', g.nb.every((l, i) => l.every((j) => D.MAP.ROADS.some((r) => r.includes(g.provs[i]) && r.includes(g.provs[j])))));
  check('적 진지는 영지 밖, 국경에 닿음', g.camp.every((m, r) => !g.provs.includes(m) && g.sides[r].some((i) => D.MAP.ROADS.some((q) => q.includes(m) && q.includes(g.provs[i])))));
  check('판마다 다른 영지', new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => new DomainGame({ seed: s }).provs.slice().sort().join())).size >= 5);
}
{
  // 개발 비용·장인 패·단계 상한
  const g = toPlan(new DomainGame({ seed: 3 }));
  const i = 0, L = g.canLines(i)[0];
  g.artisans = [L, L];
  check('장인 있으면 기본 비용', g.buildCost(i, L) === COST[0]);
  g.artisans = [];
  check('장인 없으면 +' + NO_ARTISAN, g.buildCost(i, L) === COST[0] + NO_ARTISAN);
  check('지형에 없는 줄기 거부', g.validate([{ kind: 'build', prov: i, line: LINE_IDS.find((x) => !g.canLines(i).includes(x)) }]) !== null);
  check('구니마다 1장', g.validate([{ kind: 'build', prov: 0, line: g.canLines(0)[0] }, { kind: 'recruit', prov: 0 }]) !== null);
  check('군령 4장까지', g.validate([0, 1, 2, 3, 4].map((p) => ({ kind: p < 3 ? 'build' : 'recruit', prov: p, line: g.canLines(p)[0] }))) !== null);
  check('이동은 이웃으로만', g.validate([{ kind: 'march', prov: 0, to: g.n - 1 }]) !== null || g.nb[0].includes(g.n - 1));
  // 개발 실행: 금이 모자라면 취소
  g.gold = 1; g.artisans = [L, L]; g.raids = [];
  g.plan([{ kind: 'build', prov: i, line: L }]);
  const ev = g.resolve();
  check('금 모자라면 개발 취소', ev.some((e) => e.type === 'cancel') && g.lv[i] === 0);
}
{
  // 자동 수입: 연공 + 농(+1×단계) + 상(1/1/2), 계절 끝에 들어옴
  const g = toPlan(new DomainGame({ seed: 4 }));
  g.events[g.season - 1] = 'merchant';
  g.line = g.line.map(() => null); g.lv = g.lv.map(() => 0);
  g.line[0] = 'farm'; g.lv[0] = 2; g.line[1] = 'market'; g.lv[1] = 3;
  check('수입 = 연공 + 농 + 상', g.income() === D.BASE_INC + 2 + 2, String(g.income()));
  g.raids = []; g.gold = 0; g.plan([]);
  const ev = g.resolve();
  check('계절 끝 수입이 들어옴', ev.some((e) => e.type === 'income' && e.gold === D.BASE_INC + 4));
  const h = toPlan(new DomainGame({ seed: 4 }));
  const t = h.border[0], m = h.needTroops(t, 4);
  check('필요 병력 = 70% 넘는 가장 적은 수', m !== null && h.holdOdds(t, 4, m) >= 0.7 && (m === 0 || h.holdOdds(t, 4, m - 1) < 0.7), String(m));
}
{
  // 침공: 지면 개발 한 단계가 무너지고 구니는 그대로
  const g = toPlan(new DomainGame({ seed: 5 }));
  const t = g.border[0];
  g.line[t] = g.canLines(t)[0]; g.lv[t] = 2; g.troops[t] = 0;
  g.raids = [{ rival: 0, clan: g.rivals[0], cand: [t], target: t, S: 6 }];
  g.well = [];
  g._shuffle = (a) => a.slice(); // 탑 뽑기 고정: 적 큐브만 나옴
  g.plan([]);
  const ev = g.resolve();
  const r = ev.find((e) => e.type === 'raid');
  check('침공 패배 → 1단계 무너짐', r && !r.hold && g.lv[t] === 1 && r.fell === g.line[t]);
  check('구니는 여전히 내 영지(줄기 유지)', g.line[t] !== null);
}
{
  // 침공: 막으면 격퇴 점수
  const g = toPlan(new DomainGame({ seed: 6 }));
  const t = g.border[0];
  g.troops[t] = 5; g.raids = [{ rival: 0, clan: g.rivals[0], cand: [t], target: t, S: 1 }];
  g.well = [];
  g._shuffle = (a) => a.slice().sort((x, y) => (x === 'me' ? -1 : 1) - (y === 'me' ? -1 : 1));
  g.plan([]);
  g.resolve();
  check('격퇴 +점수', g.repels === 1 && g.score().repel >= 1);
}
{
  // 0단계 구니는 금을 약탈당함
  const g = toPlan(new DomainGame({ seed: 7 }));
  const t = g.border[0];
  g.troops[t] = 0; g.gold = 5; g.raids = [{ rival: 0, clan: g.rivals[0], cand: [t], target: t, S: 4 }];
  g.well = [];
  g._shuffle = (a) => a.slice();
  g.plan([]); g.resolve();
  check('0단계면 금 2 약탈', g.gold === 3 + g.income() && g.plundered === 2);
}
{
  // 점수식
  const g = new DomainGame({ seed: 8 });
  g.line = ['farm', 'fort', 'market', 'barracks', 'farm', 'market']; g.lv = [3, 1, 1, 1, 2, 1]; g.gold = 7; g.repelPts = 2; g.lost = 2;
  const s = g.score();
  const dev = LV_PTS[3] + LV_PTS[1] * 4 + LV_PTS[2];
  check('점수식', s.dev === dev && s.variety === VARIETY[4] && s.allDev === ALL_DEV && s.repel === 2 && s.gold === 2 && s.total === dev + VARIETY[4] + ALL_DEV + 4, JSON.stringify(s));
}
{
  // 단계적 공개: 1계절은 개발·징세만, 침공 없음, 조용한 사건. 판은 3년 9계절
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
  check('1계절 개발 허용', g.validate([{ kind: 'build', prov: 1, line: g.canLines(1)[0] }]) === null);
  g.plan([]); g.resolve();
  check(TROOP_SEASON + '계절부터 징병·이동', g.season === TROOP_SEASON && g.validate([{ kind: 'recruit', prov: 0 }]) === null && g.unlocked('march'));
  const h = new DomainGame({ seed: 10 }); h.plan([]); h.resolve();
  check('군령 단계 밖 군령 거부', throws(() => h.resolve()));
}

// ---------- ② 불변식·재현 ----------
let bad = 0;
for (let s = 1; s <= 40; s++) {
  const opts = { seed: s, diff: 2 + (s % 2), size: 5 + (s % 3) };
  const a = playGame(opts, { samples: 4 }), b = playGame(opts, { samples: 4 });
  const ok = a.phase === 'done' && a.season === SEASONS && a.lv.every((l) => l >= 0 && l <= 3) && a.troops.every((t) => t >= 0 && t <= 8) && a.gold >= 0;
  if (!ok) { bad++; console.log('  불변식 실패', s); }
  if (JSON.stringify(a.result) !== JSON.stringify(b.result) || a.lv.join() !== b.lv.join()) { bad++; console.log('  재현 불일치', s); }
}

// ---------- ③ 측정 ----------
const ent0 = (o) => { const t = Object.values(o).reduce((a, b) => a + b, 0); return t ? -Object.values(o).reduce((a, c) => a + (c / t) * Math.log2(c / t), 0) : 0; };
// 유효 선택지 수: 계절마다 개발 후보(구니·줄기) 하나만 놓았을 때의 기대 가치가 최선과 1점 안인 후보 수
const choiceCount = (games) => {
  const per = Array.from({ length: SEASONS }, () => []);
  for (let s = 1; s <= games; s++) {
    const g = new DomainGame({ seed: 9000 + s, diff: 2 });
    while (g.phase !== 'done') {
      const acts = [];
      for (let i = 0; i < g.n; i++) if (g.lv[i] < 3) for (const L of g.canLines(i)) acts.push({ kind: 'build', prov: i, line: L });
      const vals = acts.map((a) => D.evalPlan(g, [a], 6, 777));
      const best = Math.max(...vals);
      per[g.season - 1].push(vals.filter((v) => v >= best - 1).length);
      g.plan(D.choosePlan(g, { samples: 6 })); g.resolve();
    }
  }
  return per.map((a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length));
};
const stat = (opts, ai, n = N) => {
  const sc = []; let lost = 0, raids = 0, clear = 0;
  const lineBySeason = Array.from({ length: SEASONS }, () => ({})), sigs = new Set(), kindPat = []; let artMatch = 0, builds = 0, firstBuild = {};
  let reactS = 0, raidS = 0, tense = 0, raidN = 0, lv3 = 0, craftP = 0;
  for (let s = 1; s <= n; s++) {
    const g = playGame({ seed: 5000 + s, ...opts }, { ...ai });
    sc.push(g.result.total); if (g.result.clear) clear++;
    lost += g.lost; raids += g.lost + g.repels;
    g.history.forEach((h, si) => {
      for (const o of h) if (o.kind === 'build') { lineBySeason[si][o.line] = (lineBySeason[si][o.line] || 0) + 1; builds++; }
      kindPat.push(h.map((o) => o.kind).sort().join(','));
    });
    const fb = g.history.flat().find((o) => o.kind === 'build'); if (fb) firstBuild[fb.line] = (firstBuild[fb.line] || 0) + 1;
    sigs.add(g.line.map((L, i) => (L ? L[0] + g.lv[i] : '-')).sort().join(''));
    // 재미 지표(제미나이 제안 짝): 대비 반응률 · 긴장 승률 구간 · 3단계 구니 · 명품 구니
    g.raidHistory.forEach((rs, si) => {
      const cand = new Set(rs.flat()); if (!cand.size) return;
      raidS++;
      if (g.history[si].some((o) => (o.kind === 'recruit' && cand.has(o.prov)) || (o.kind === 'march' && cand.has(o.to)) || (o.kind === 'build' && o.line === 'fort' && cand.has(o.prov)))) reactS++;
    });
    g.log.forEach((ev) => ev.forEach((e) => { if (e.type === 'raid') { raidN++; if (e.odds >= 0.55 && e.odds <= 0.85) tense++; } }));
    lv3 += g.lv.filter((l) => l === 3).length; craftP += g.crafted.filter((c) => c > 0).length;
    g.log.forEach((ev) => ev.forEach((e) => { if (e.type === 'build' && e.craft) artMatch++; }));
  }
  const avg = sc.reduce((a, b) => a + b, 0) / n;
  const fun = { react: reactS / Math.max(1, raidS), tense: tense / Math.max(1, raidN), lv3: lv3 / n, craftP: craftP / n };
  return { avg, clear: clear / n, raids: raids / n, lost: lost / n, seasonEnt: lineBySeason.map(ent0), sigs: sigs.size / n, kindPats: new Set(kindPat).size, firstBuild, artShare: artMatch / Math.max(1, builds), ...fun };

};
const pct = (x) => Math.round(x * 100) + '%';
const t0 = Date.now();
console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 40판 불변식·재현: ${bad ? bad + '건 실패' : 'PASS'}`);
console.log(`\n측정(판마다 ${N}판, 목표 ${TARGET}점, 봇 = 몬테카를로 탐욕)`);
console.log('① 전략 비교(보통 강도, 6곳)');
const styles = {};
for (const st of ['best', 'deep', 'wide']) { styles[st] = stat({ diff: 2 }, { style: st }); console.log(`   ${{ best: '자유(섞기)', deep: '좁게 깊게(4곳까지)', wide: '넓게 얕게(3단계 없이)' }[st].padEnd(14)} 평균 ${styles[st].avg.toFixed(1)}점 · 클리어 ${pct(styles[st].clear)}`); }
console.log(`   → 좁게 깊게 − 넓게 얕게 클리어율 차이 ${Math.round((styles.deep.clear - styles.wide.clear) * 100)}%p, 평균 ${(styles.deep.avg - styles.wide.avg).toFixed(1)}점`);
console.log('② 압박 강도별(자유 봇, 6곳)');
const diffs = {};
for (const d of [2, 3]) { diffs[d] = d === 2 ? styles.best : stat({ diff: d }, {}); console.log(`   ${D.DIFFS[d].name.padEnd(3)} 클리어 ${pct(diffs[d].clear)} · 평균 ${diffs[d].avg.toFixed(1)}점 · 침공 ${diffs[d].raids.toFixed(1)}회 중 뚫림 ${diffs[d].lost.toFixed(1)}회`); }
console.log('   판 크기(보통)');
for (const sz of [5, 6, 7]) { const r = sz === 6 ? styles.best : stat({ diff: 2, size: sz }, {}); console.log(`   ${sz}곳 클리어 ${pct(r.clear)} · 평균 ${r.avg.toFixed(1)}점`); }
const b = styles.best;
console.log('③ 단조로움 지표(자유 봇, 보통)');
console.log(`   계절별 개발 줄기 엔트로피(최대 2.0): ${b.seasonEnt.map((x) => x.toFixed(2)).join(' / ')}`);
console.log(`   판 끝 영지 모양이 서로 다른 비율: ${pct(b.sigs)} · 계절 군령 조합 가짓수: ${b.kindPats}`);
console.log(`   첫 개발 줄기 분포: ${Object.entries(b.firstBuild).map(([k, v]) => D.LINES[k].name + ' ' + pct(v / N)).join(' · ')}`);
console.log(`   장인 패에 맞춘 개발 비율: ${pct(b.artShare)}`);
console.log('④ 재미 지표(제미나이 제안과 짝, 자유 봇·보통)');
console.log(`   계절별 유효 개발 선택지 수(최선과 1점 안): ${choiceCount(Math.max(8, Math.round(N / 5))).map((x) => x.toFixed(1)).join(' / ')}  (목표 1계절 ≥2.5, 2~9계절 ≥3.5)`);
console.log(`   대비 반응률: ${pct(b.react)} (목표 55~80%) · 긴장 승률(막을 확률 55~85%) 침공 비율: ${pct(b.tense)} (목표 ≥45%)`);
console.log(`   판 끝 3단계 구니: ${b.lv3.toFixed(1)}곳 (목표 1.2~2.4) · 명품 낙관 구니: ${b.craftP.toFixed(1)}곳 (목표 ≥2.5)`);
console.log(`   강도 역전 방지(강 평균 < 보통 평균): ${diffs[3].avg < diffs[2].avg ? 'PASS' : 'FAIL'}  (${((Date.now() - t0) / 1000).toFixed(0)}초)`);
const ok = !fail && !bad;
console.log(`SHOGUN DOMAIN EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${bad} failures)`);
process.exit(ok ? 0 : 1);
