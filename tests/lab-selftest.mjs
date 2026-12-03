// AI Lab 지표 수식 검증: 알려진 강도의 스텁과 손으로 만든 기록으로 기대값을 단정한다.
// 실행: node tests/lab-selftest.mjs  (실패 시 종료 코드 1)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as M from '../lab/core/metrics.mjs';
import { runExperiment, mulberry32, deriveSeed } from '../lab/core/runner.mjs';
import { renderMarkdown, renderSummary, writeReport } from '../lab/core/report.mjs';
import { makeStub } from '../lab/stubs/stub-game.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'lab/config.json'), 'utf8'));
const GAMES = 300;
const near = (v, e, tol, msg) => assert.ok(Math.abs(v - e) <= tol, `${msg}: ${v} !≈ ${e} (±${tol})`);

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name}\n       ${e.message}`); }
}
const lab = async (adapter, extra = {}, c = cfg) => {
  const raw = await runExperiment(adapter, c, { games: GAMES, ...extra });
  return { raw, a: M.analyze(raw, c) };
};
const crit = (a, id) => a.criteria.find((c) => c.id === id);

console.log('metrics 수식');
await test('wilson 구간: 50/100 → [0.4038, 0.5962], n=0 → [0,1]', () => {
  const [lo, hi] = M.wilson(50, 100);
  near(lo, 0.4038, 5e-4, 'lo'); near(hi, 0.5962, 5e-4, 'hi');
  assert.deepEqual(M.wilson(0, 0), [0, 1]);
});
await test('공동 승자는 균등 분할', () => {
  assert.equal(M.shareOf(1, [0, 1]), 0.5);
  assert.equal(M.shareOf(2, [0, 1]), 0);
  const recs = [{ seatPersonas: ['a', 'b'], winners: [0, 1] }, { seatPersonas: ['a', 'b'], winners: [0] }];
  const s = M.personaStats(recs, ['a', 'b'], 2);
  assert.equal(s.a.rate, 0.75); assert.equal(s.b.rate, 0.25); assert.equal(s.a.rel, 1.5);
});
await test('entropy: 균등 1.0, 편중은 더 낮음', () => {
  const th = cfg.thresholds;
  // 모든 기록에서 좌석 0=a, 1=b, 2=c 고정, 승자 좌석만 가중
  const rec = (n0, n1, n2) => [[0, n0], [1, n1], [2, n2]].flatMap(([w, n]) => Array.from({ length: n }, () => ({ seatPersonas: ['a', 'b', 'c'], winners: [w] })));
  near(M.diversity(rec(10, 10, 10), ['a', 'b', 'c'], [], 3, th, mulberry32(1), 50).entropy, 1, 1e-9, '균등');
  const skew = M.diversity(rec(28, 1, 1), ['a', 'b', 'c'], [], 3, th, mulberry32(1), 50);
  assert.ok(skew.entropy < 0.5, `편중 entropy ${skew.entropy}`);
  near(skew.dominance, (28 / 30) * 3, 1e-9, 'dominance=max rel');
  near(skew.weakest, (1 / 30) * 3, 1e-9, 'weakest=min rel');
  assert.equal(skew.viableCount, 1);
});
await test('상성 행렬·cycles: 가위바위보 1개(변마다 n 보고), 전이적 0개', () => {
  const P = ['a', 'b', 'c'];
  const pair = (x, y, n) => Array.from({ length: n }, () => ({ seatPersonas: [x, y, 'z'], winners: [0] })); // x가 y를 이김
  const rps = [...pair('a', 'b', 10), ...pair('b', 'c', 10), ...pair('c', 'a', 10)];
  const m = M.matchupMatrix(rps, P);
  assert.equal(m.a.b.rate, 1); assert.equal(m.b.a.rate, 0); assert.equal(m.a.b.n, 10);
  const cyc = M.findCycles(m, P);
  assert.equal(cyc.length, 1);
  assert.ok(cyc[0].every((e) => e.n === 10 && e.rate === 1), '각 변의 표본 수·승률을 함께 보고');
  const tr = [...pair('a', 'b', 10), ...pair('b', 'c', 10), ...pair('a', 'c', 10)];
  assert.equal(M.findCycles(M.matchupMatrix(tr, P), P).length, 0);
});
await test('comeback: 중반 최하위(midRank 최대) 좌석 승점 비율', () => {
  const recs = [
    { winners: [2], midRank: [1, 2, 3] }, { winners: [0], midRank: [1, 2, 3] },
    { winners: [0, 2], midRank: [1, 2, 3] }, { winners: [1], midRank: [3, 1, 2] },
  ];
  near(M.comebackRate(recs).rate, (1 + 0 + 0.5 + 0) / 4, 1e-12, 'comeback');
  assert.equal(M.comebackRate([{ winners: [0] }]), null);
  const tie = M.comebackRate([{ winners: [0], midRank: [0, 1, 1] }, { winners: [2], midRank: [0, 1, 2] }]);
  assert.equal(tie.n, 1); assert.equal(tie.excludedTies, 1); assert.equal(tie.rate, 1);
});
await test('mulberry32/deriveSeed 결정적', () => {
  const a = mulberry32(42), b = mulberry32(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
  assert.equal(deriveSeed(1, 'x', 2), deriveSeed(1, 'x', 2));
  assert.notEqual(deriveSeed(1, 'x', 2), deriveSeed(1, 'x', 3));
});

console.log('스텁 어댑터 (러너 + 지표)');
const balanced = makeStub({ id: 'bal', seats: 3, strengths: { a: 1.2, b: 1.1, c: 1.0, d: 0.9 }, randomWeight: 0.02 });
// 성향 간 차이가 뚜렷하지만 지배는 없는 스텁 (A·B·C 모두 통과해야 함)
const spread = makeStub({ id: 'spread', seats: 3, strengths: { a: 1.5, b: 1.3, c: 1.0, d: 0.6 }, randomWeight: 0.02 });
await test('차이가 뚜렷하되 균형인 스텁: 모든 판정 합격(CI 포함)', async () => {
  const { a } = await lab(spread, { games: 600 });
  assert.equal(a.verdict, 'pass', a.interpretation);
  assert.ok(a.diversity.viableCount >= 3);
  assert.equal(a.diversity.indistinct, false);
});
await test('X≈Y(성향 강도가 같음): recovery는 n/a, 판정 보류, 해석에 차별화 부족', async () => {
  const { a } = await lab(makeStub({ id: 'eq', seats: 3, strengths: { a: 1, b: 1, c: 1, d: 1 } }), { games: 200 });
  for (const r of a.recovery) { assert.equal(r.usable, false); assert.ok(r.naReason.includes('X≈Y')); for (const v of Object.values(r.byF)) assert.equal(v.recovery, null); }
  assert.equal(crit(a, 'recovery@0.5').verdict, 'inconclusive');
  assert.equal(a.verdict, 'inconclusive');
  assert.ok(a.interpretation.includes('성향 차별화 부족'), a.interpretation);
  const md = renderMarkdown(a);
  assert.ok(md.includes('판정 보류') && md.includes('n/a'));
});
await test('지배 전략 스텁: dominance 불합격(CI 전체가 기준 위), 해석에 a 단독 지배', async () => {
  const { a } = await lab(makeStub({ id: 'dom', seats: 3, strengths: { a: 6, b: 1, c: 1, d: 1 } }));
  assert.equal(crit(a, 'dominance').verdict, 'fail');
  assert.ok(crit(a, 'dominance').ci[0] > 1.6, 'CI 전체가 기준 위');
  assert.equal(a.diversity.dominant, 'a');
  assert.ok(a.interpretation.includes('a 단독 지배'), a.interpretation);
  assert.equal(a.verdict, 'fail');
});
await test('random이 강한 스텁: randomRel 불합격(skillGap은 정보용이라 기준 아님)', async () => {
  const { a } = await lab(makeStub({ id: 'luck', seats: 3, strengths: { a: 1.2, b: 1.1, c: 1.0, d: 0.9 }, randomWeight: 2 }));
  assert.equal(crit(a, 'randomRel').verdict, 'fail');
  assert.ok(crit(a, 'randomRel').value > 1.0, `randomRel ${crit(a, 'randomRel').value}`);
  assert.equal(crit(a, 'skillGap'), undefined);
  assert.ok(a.info.some((i) => i.id === 'skillGap'));
});
await test('늦은 피벗이 회복되는 스텁: recovery≈1, 합격', async () => {
  const { a } = await lab(makeStub({ id: 'rec', seats: 3, strengths: { a: 3, b: 1, c: 1, d: 0.3 }, pivotMode: 'recover' }));
  const usable = a.recovery.filter((r) => r.usable);
  assert.ok(usable.length >= 1);
  for (const f of ['0.25', '0.5', '0.75']) for (const r of usable) near(r.byF[f].recovery, 1, 0.35, `recovery(${f}) ${r.role}`);
  assert.equal(crit(a, 'recovery@0.5').verdict, 'pass');
  assert.equal(crit(a, 'recovery@0.75').verdict, 'pass');
});
await test('늦은 피벗이 회복 못 하는 스텁: recovery(0.5/0.75) 불합격', async () => {
  const { a } = await lab(makeStub({ id: 'lock', seats: 3, strengths: { a: 3, b: 1, c: 1, d: 0.3 }, pivotMode: 'locked' }));
  assert.equal(crit(a, 'recovery@0.5').verdict, 'fail');
  assert.equal(crit(a, 'recovery@0.75').verdict, 'fail');
  const w = a.recovery.find((r) => r.role === '최저→최고');
  assert.ok(w.usable && w.byF['0.5'].recovery < 0.3, `recovery ${w.byF['0.5'].recovery}`);
  assert.ok(w.byF['0.5'].rawRatio > w.byF['0.5'].recovery, 'rawRatio(정보용)는 X/Y 비율만큼 높게 나온다');
  assert.ok(a.interpretation.includes('회복 경로 없음'), a.interpretation);
});
await test('피벗 인자: atDecision=round(f×L), 대상 좌석은 X로 시작해 Y로 전환', async () => {
  const { raw } = await lab(balanced, { games: 20 });
  assert.equal(raw.L, Math.round(raw.L));
  for (const [i, pr] of raw.pairs.entries()) for (const f of cfg.pivotFractions) for (const r of raw.cells.pairs[i].pivots[String(f)]) {
    assert.equal(r.pivot.atDecision, Math.max(1, Math.round(f * raw.L)));
    assert.equal(r.pivot.toPersona, pr.y);
    assert.equal(r.seatPersonas[r.pivot.seat], pr.x);
    assert.equal(r.subject, r.pivot.seat);
  }
});
await test('좌석 회전: 대상·성향이 모든 좌석을 고르게 돈다', async () => {
  const { raw } = await lab(balanced, { games: 120 });
  const seats = [0, 0, 0];
  for (const r of raw.cells.baseline) r.seatPersonas.forEach((p, s) => { if (p === 'a') seats[s]++; });
  assert.ok(Math.min(...seats) > 0.2 * Math.max(...seats), `a의 좌석 분포 ${seats}`);
});
await test('같은 시드 재현성: 분석·리포트 동일, 다른 시드는 다름', async () => {
  const r1 = await lab(balanced, { seed: 7 }), r2 = await lab(balanced, { seed: 7 }), r3 = await lab(balanced, { seed: 8 });
  assert.equal(JSON.stringify(r1.a), JSON.stringify(r2.a));
  assert.equal(renderMarkdown(r1.a), renderMarkdown(r2.a));
  assert.notEqual(JSON.stringify(r1.a.diversity.stats), JSON.stringify(r3.a.diversity.stats));
});
await test('invariantFailures: 예외·결정 수 상한 초과 판은 세고 지표에서 제외', async () => {
  const bad = makeStub({ id: 'bad', seats: 3, strengths: { a: 1.2, b: 1.1, c: 1.0, d: 0.9 }, throwWhen: (s) => s % 10 === 0, overrunWhen: (s) => s % 10 === 1 });
  const { raw, a } = await lab(bad, { games: 100 });
  assert.ok(raw.failures.total > 0);
  assert.equal(raw.cells.baseline.length + (raw.failures.byCell.baseline || 0), 100);
  assert.ok(Object.keys(raw.failures.reasons).some((m) => m.includes('상한')), JSON.stringify(raw.failures.reasons));
  assert.ok(Object.keys(raw.failures.reasons).some((m) => m.includes('불변식')));
  assert.equal(crit(a, 'invariantFailures').verdict, 'fail');
  assert.equal(a.verdict, 'fail');
});
await test('시간 예산: 초과 예상이면 판수를 줄이고 경고', async () => {
  const slow = makeStub({ id: 'slow', seats: 3, strengths: { a: 1, b: 1, c: 1, d: 1 }, delayMs: 2 });
  const c = { ...cfg, timeBudgetSec: 0.5, minGamesPerCell: 5, preplayGames: 10 };
  const raw = await runExperiment(slow, c, { games: 400 });
  assert.ok(raw.warnings.some((w) => w.startsWith('시간 예산')), `warnings ${raw.warnings}`);
  assert.ok(raw.cells.baseline.length < 400);
  assert.ok(raw.cells.baseline.length >= 5);
});

await test('기준선 성향: 기준선이 지배해도 A 합격, P에서 제외, 리포트에 따로 표시', async () => {
  const ad = makeStub({ id: 'ceil', seats: 2, strengths: { a: 1.2, b: 1.1, c: 1.0, ceil: 12 }, baselinePersonas: ['ceil'] });
  const { raw, a } = await lab(ad);
  assert.deepEqual(a.personas, ['a', 'b', 'c']);
  assert.ok(!raw.cells.baseline.some((r) => r.seatPersonas.includes('ceil')), '기준선은 A 셀에 앉지 않음');
  assert.ok(!raw.pairs.some((p) => [p.x, p.y].includes('ceil')), '기준선은 B 쌍에 없음');
  assert.ok(!Object.keys(a.diversity.matchupMatrix).includes('ceil'));
  assert.equal(crit(a, 'dominance').verdict, 'pass', a.interpretation);
  const b = a.baselines.ceil;
  assert.ok(b.ceilingRel > 1.5, `ceilingRel ${b.ceilingRel}`);
  assert.ok(b.vs.a.rate > 0.8 && b.ceilingGap > 0.3, JSON.stringify(b));
  const md = renderMarkdown(a);
  assert.ok(md.includes('기준선 대 휴리스틱') && md.includes('ceilingRel'));
  assert.ok(md.includes(`실제 baseline ${raw.cells.baseline.length}판`));
  // 기준선 없이 같은 게임이면(ceil을 일반 성향으로) 지배로 불합격해야 한다
  const { a: a2 } = await lab(makeStub({ id: 'ceil2', seats: 2, strengths: { a: 1.2, b: 1.1, c: 1.0, ceil: 12 } }));
  assert.equal(crit(a2, 'dominance').verdict, 'fail');
});

console.log('R1 리뷰 반영');
await test('judge 3값: CI가 임계값을 걸치면 inconclusive', () => {
  assert.equal(M.judge('<=', 1.61, [1.48, 1.72], 1.6), 'inconclusive');
  assert.equal(M.judge('<=', 1.9, [1.7, 2.0], 1.6), 'fail');
  assert.equal(M.judge('<=', 1.3, [1.1, 1.5], 1.6), 'pass');
  assert.equal(M.judge('>=', 0.57, [0.51, 0.63], 0.6), 'inconclusive');
  assert.equal(M.judge('>=', 0.8, [0.7, 0.9], 0.6), 'pass');
  assert.equal(M.judge('>=', 0.3, [0.2, 0.4], 0.6), 'fail');
  assert.equal(M.judge('>=', null, null, 0.6), 'inconclusive');
});
await test('표본이 작으면 전체 판정 보류가 나온다', async () => {
  const { a } = await lab(spread, { games: 40 });
  assert.ok(a.criteria.some((c) => c.verdict === 'inconclusive'), JSON.stringify(a.criteria.map((c) => c.verdict)));
  assert.notEqual(a.verdict, 'pass');
  assert.ok(renderMarkdown(a).includes('판정 보류'));
});
await test('정규화 recovery 수식: (p−x)/(y−x), rawRatio=p/y, X≈Y면 null', () => {
  const mk = (wins, n = 100) => Array.from({ length: n }, (_, i) => ({ idx: i, subject: 0, seatPersonas: ['x', 'o'], winners: i < wins ? [0] : [1] }));
  const r = M.recoveryForPair({ x: 'x', y: 'y', role: 't' }, mk(20), mk(80), { '0.5': mk(50) }, 2, mulberry32(1), 200);
  assert.equal(r.usable, true);
  near(r.byF['0.5'].recovery, 0.5, 1e-12, 'recovery'); near(r.byF['0.5'].rawRatio, 0.625, 1e-12, 'rawRatio');
  assert.ok(r.byF['0.5'].recoveryCi[0] < 0.5 && r.byF['0.5'].recoveryCi[1] > 0.5);
  const same = M.recoveryForPair({ x: 'x', y: 'y', role: 't' }, mk(50), mk(52), { '0.5': mk(90) }, 2, mulberry32(1), 200);
  assert.equal(same.usable, false); assert.equal(same.byF['0.5'].recovery, null);
  assert.ok(same.byF['0.5'].rawRatio > 1.05, '비율 방식은 X≈Y에서 ~1 이상을 만든다(정보용)');
});
await test('상대 풀 통일: 모든 셀에서 대상 성향은 상대에 없고 상대는 중복 없음', async () => {
  const { raw } = await lab(balanced, { games: 60 });
  const cells = [['baseline', raw.cells.baseline]];
  raw.pairs.forEach((p, i) => { const c = raw.cells.pairs[i]; cells.push(['soloX', c.soloX, p.x], ['soloY', c.soloY, p.y], ...Object.values(c.pivots).map((r) => ['pivot', r, p.x])); });
  for (const [name, recs, start] of cells) {
    assert.ok(recs.length > 0, name);
    for (const r of recs) {
      assert.equal(new Set(r.seatPersonas).size, r.seatPersonas.length, `${name}: 중복 ${r.seatPersonas}`);
      if (start) assert.equal(r.seatPersonas[r.subject], start, name);
    }
  }
  const c0 = raw.cells.pairs[0];
  for (const r of c0.pivots['0.5']) { const s = c0.soloX.find((q) => q.idx === r.idx); if (s) { assert.deepEqual(s.seatPersonas, r.seatPersonas); assert.equal(s.subject, r.subject); } }
  const { raw: r4 } = await lab(makeStub({ id: 'dup', seats: 4, strengths: { a: 1, b: 1, c: 1 } }), { games: 20 });
  assert.ok(r4.cells.baseline.some((r) => new Set(r.seatPersonas).size < 4), '풀이 모자랄 때만 중복 허용');
});
await test('좌석 균형(2인): 성향별 흑/백 좌석 수가 같다', async () => {
  const { raw } = await lab(makeStub({ id: 'two', seats: 2, strengths: { a: 1, b: 1, c: 1, d: 1 } }), { games: 240 });
  const cnt = {};
  for (const r of raw.cells.baseline) r.seatPersonas.forEach((p, s) => { (cnt[p] ||= [0, 0])[s]++; });
  for (const [p, [b, w]] of Object.entries(cnt)) assert.ok(Math.abs(b - w) <= 1, `${p}: 흑 ${b} / 백 ${w}`);
});
await test('앵커 성향: weakest·viable·dominance에서 제외되고 별도 표로 표시', async () => {
  const str = { a: 1.2, b: 1.1, c: 1.0, w: 0.1 };
  const { a: noAnchor } = await lab(makeStub({ id: 'na', seats: 3, strengths: str }), { games: 400 });
  const { a } = await lab(makeStub({ id: 'an', seats: 3, strengths: str, anchorPersonas: ['w'] }), { games: 400 });
  assert.equal(crit(noAnchor, 'weakest').verdict, 'fail');
  assert.equal(noAnchor.diversity.weakestPersona, 'w');
  assert.deepEqual(a.diversity.core, ['a', 'b', 'c']);
  assert.notEqual(crit(a, 'weakest').verdict, 'fail');
  assert.ok(a.diversity.stats.w.n > 0, '앵커도 판에는 앉는다');
  assert.ok(renderMarkdown(a).includes('앵커(별도, 판정 제외)'));
});
await test('해석문 분기: 단독 지배 / 상위 그룹 / 차별화 부족 / 통과', async () => {
  const solo = (await lab(makeStub({ id: 's1', seats: 3, strengths: { a: 6, b: 1, c: 1, d: 1 } }))).a;
  assert.ok(solo.interpretation.includes('a 단독 지배'));
  const grp = (await lab(makeStub({ id: 's2', seats: 3, strengths: { a: 6, b: 6, c: 1, d: 1 } }), { games: 600 })).a;
  assert.equal(crit(grp, 'dominance').verdict, 'fail', grp.interpretation);
  assert.ok(grp.interpretation.includes('단독 지배 아님, 상위 그룹(a, b)'), grp.interpretation);
  const eq = (await lab(makeStub({ id: 's3', seats: 3, strengths: { a: 1, b: 1, c: 1, d: 1 } }), { games: 200 })).a;
  assert.ok(eq.interpretation.includes('성향 차별화 부족(구분 불가)'));
  const ok = (await lab(spread, { games: 600 })).a;
  assert.ok(!ok.interpretation.includes('차별화 부족') && ok.interpretation.includes('통과'), ok.interpretation);
});
await test('상성 행렬 분모: 승부가 갈린 판만 (점수로 가름, 동점·점수 없음 제외)', () => {
  const P = ['a', 'b', 'c'];
  const recs = [
    { seatPersonas: ['a', 'b', 'c'], winners: [2], scores: [5, 3, 9] }, // a,b 모두 패배, 점수로 a>b
    { seatPersonas: ['a', 'b', 'c'], winners: [2], scores: [3, 3, 9] }, // 동점 → a-b 제외
    { seatPersonas: ['a', 'b', 'c'], winners: [2] },                     // 점수 없고 둘 다 패 → a-b 제외
    { seatPersonas: ['a', 'b', 'c'], winners: [1], scores: [9, 5, 1] }, // b만 승 → b>a
    { seatPersonas: ['a', 'b', 'c'], winners: [0, 1] },                  // 둘 다 승 → a-b 제외
  ];
  const m = M.matchupMatrix(recs, P);
  assert.equal(m.a.b.n, 2); assert.equal(m.a.b.rate, 0.5);
  assert.equal(m.b.a.n, 2); assert.equal(m.b.a.rate, 0.5);
  assert.equal(m.a.c.n, 5); near(m.a.c.rate, 2 / 5, 1e-12, 'a vs c'); // c승 3판=0, 4번째는 점수 a>c=1, 5번째 a만 승=1
});
await test('randomNote가 C절에 표시된다', async () => {
  const { a } = await lab(makeStub({ id: 'note', seats: 3, strengths: { a: 1.2, b: 1.1, c: 1.0, d: 0.9 }, randomNote: '선언 없음' }), { games: 40 });
  assert.ok(renderMarkdown(a).includes('참고: 선언 없음'));
});

console.log('리포트');
await test('JSON·마크다운 리포트 파일과 summary 생성', async () => {
  const { a } = await lab(balanced, { games: 60 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-selftest-'));
  const f = writeReport(a, dir, '20261202');
  assert.ok(fs.existsSync(f.json) && fs.existsSync(f.md));
  assert.equal(JSON.parse(fs.readFileSync(f.json, 'utf8')).game, 'bal');
  const md = fs.readFileSync(f.md, 'utf8');
  assert.ok(md.includes('판정') && md.includes('상성 행렬') && md.includes('recovery'));
  const sum = renderSummary([a], ['othello']);
  assert.ok(sum.includes('bal') && sum.includes('othello'));
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---- 회복력 판정: 존재 기준(2026-12-03) ----
const mkPair = (x, y, rec, ci) => ({ x, y, role: 't', usable: rec !== null, byF: { '0.5': { recovery: rec, recoveryCi: ci } } });
await test('회복력 존재 기준: 한 경로만 회복돼도 합격(최저 쌍은 note에 참고로 남음)', () => {
  const c = M.recoveryCriterion([mkPair('a', 'b', 0.9, [0.8, 0.95]), mkPair('a', 'c', 0.2, [0.1, 0.3])], '0.5', 0.5);
  assert.equal(c.verdict, 'pass'); near(c.value, 0.9, 1e-12, 'value');
  assert.ok(c.note.includes('a→b') && c.note.includes('최저 쌍 a→c 0.20'), c.note);
});
await test('회복력 존재 기준: 모든 경로가 약하면 불합격', () => {
  const c = M.recoveryCriterion([mkPair('a', 'b', 0.25, [0.2, 0.3]), mkPair('a', 'c', 0.1, [0.0, 0.2])], '0.5', 0.5);
  assert.equal(c.verdict, 'fail'); near(c.value, 0.25, 1e-12, 'value');
});
await test('회복력 존재 기준: 최고 쌍의 CI가 기준을 걸치면 판정 보류', () => {
  const c = M.recoveryCriterion([mkPair('a', 'b', 0.55, [0.35, 0.75]), mkPair('a', 'c', 0.1, [0.0, 0.2])], '0.5', 0.5);
  assert.equal(c.verdict, 'inconclusive');
});
await test('회복력 존재 기준: 1을 넘는 값은 1로 잘라 판정하고, 쌍이 하나뿐이면 최저 쌍 문구를 쓰지 않는다', () => {
  const c = M.recoveryCriterion([mkPair('a', 'b', 1.3, [1.1, 1.6])], '0.5', 0.5);
  assert.equal(c.value, 1); assert.deepEqual(c.ci, [1, 1]); assert.equal(c.verdict, 'pass'); assert.ok(!c.note.includes('최저 쌍'));
});
await test('회복력 존재 기준: 모든 쌍이 n/a면 값 없음·판정 보류', () => {
  const c = M.recoveryCriterion([mkPair('a', 'b', null, null), mkPair('a', 'c', null, null)], '0.5', 0.5);
  assert.equal(c.value, null); assert.equal(c.verdict, 'inconclusive'); assert.ok(c.note.includes('n/a'));
});

console.log(`\n${passed} 통과, ${failed} 실패`);
process.exit(failed ? 1 : 0);
