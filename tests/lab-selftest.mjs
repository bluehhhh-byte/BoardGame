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
  near(M.diversity(rec(10, 10, 10), ['a', 'b', 'c'], 3, th).entropy, 1, 1e-9, '균등');
  const skew = M.diversity(rec(28, 1, 1), ['a', 'b', 'c'], 3, th);
  assert.ok(skew.entropy < 0.5, `편중 entropy ${skew.entropy}`);
  near(skew.dominance, (28 / 30) * 3, 1e-9, 'dominance=max rel');
  near(skew.weakest, (1 / 30) * 3, 1e-9, 'weakest=min rel');
  assert.equal(skew.viableCount, 1);
});
await test('상성 행렬·cycles: 가위바위보 1개, 전이적 0개', () => {
  const P = ['a', 'b', 'c'];
  const pair = (x, y, n) => Array.from({ length: n }, () => ({ seatPersonas: [x, y, 'z'], winners: [0] })); // x가 y를 이김
  const rps = [...pair('a', 'b', 10), ...pair('b', 'c', 10), ...pair('c', 'a', 10)];
  const m = M.matchupMatrix(rps, P);
  assert.equal(m.a.b, 1); assert.equal(m.b.a, 0);
  assert.equal(M.countCycles(m, P, 0.55), 1);
  const tr = [...pair('a', 'b', 10), ...pair('b', 'c', 10), ...pair('a', 'c', 10)];
  assert.equal(M.countCycles(M.matchupMatrix(tr, P), P, 0.55), 0);
});
await test('comeback: 중반 최하위(midRank 최대) 좌석 승점 비율', () => {
  const recs = [
    { winners: [2], midRank: [1, 2, 3] }, { winners: [0], midRank: [1, 2, 3] },
    { winners: [0, 2], midRank: [1, 2, 3] }, { winners: [1], midRank: [3, 1, 2] },
  ];
  near(M.comebackRate(recs).rate, (1 + 0 + 0.5 + 0) / 4, 1e-12, 'comeback');
  assert.equal(M.comebackRate([{ winners: [0] }]), null);
});
await test('mulberry32/deriveSeed 결정적', () => {
  const a = mulberry32(42), b = mulberry32(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
  assert.equal(deriveSeed(1, 'x', 2), deriveSeed(1, 'x', 2));
  assert.notEqual(deriveSeed(1, 'x', 2), deriveSeed(1, 'x', 3));
});

console.log('스텁 어댑터 (러너 + 지표)');
const balanced = makeStub({ id: 'bal', seats: 3, strengths: { a: 1.2, b: 1.1, c: 1.0, d: 0.9 }, randomWeight: 0.02 });
await test('균형 스텁: A·B·C 전부 합격', async () => {
  const { a } = await lab(balanced);
  assert.ok(a.pass, `불합격: ${a.interpretation}`);
  assert.ok(crit(a, 'dominance').value < 1.4);
  assert.ok(crit(a, 'entropy').value > 0.95);
  assert.equal(a.diversity.viableCount, 4);
});
await test('지배 전략 스텁: dominance 불합격, 해석에 지배 성향 명시', async () => {
  const { a } = await lab(makeStub({ id: 'dom', seats: 3, strengths: { a: 6, b: 1, c: 1, d: 1 } }));
  assert.equal(crit(a, 'dominance').pass, false);
  assert.ok(crit(a, 'dominance').value > 1.6);
  assert.equal(a.diversity.dominant, 'a');
  assert.ok(a.interpretation.includes('a 지배'), a.interpretation);
  assert.equal(a.pass, false);
});
await test('random이 강한 스텁: randomRel 불합격, skillGap도 불합격', async () => {
  const { a } = await lab(makeStub({ id: 'luck', seats: 3, strengths: { a: 1.2, b: 1.1, c: 1.0, d: 0.9 }, randomWeight: 2 }));
  assert.equal(crit(a, 'randomRel').pass, false);
  assert.ok(crit(a, 'randomRel').value > 1.0, `randomRel ${crit(a, 'randomRel').value}`);
  assert.equal(crit(a, 'skillGap').pass, false);
});
await test('늦은 피벗이 회복되는 스텁: recovery≈1, 합격', async () => {
  const { a } = await lab(makeStub({ id: 'rec', seats: 3, strengths: { a: 3, b: 1, c: 1, d: 0.3 }, pivotMode: 'recover' }));
  for (const f of ['0.25', '0.5', '0.75']) for (const r of a.recovery) near(r.byF[f].recovery, 1, 0.25, `recovery(${f}) ${r.role}`);
  assert.ok(crit(a, 'recovery@0.5').pass && crit(a, 'recovery@0.75').pass);
});
await test('늦은 피벗이 회복 못 하는 스텁: recovery(0.5/0.75) 불합격', async () => {
  const { a } = await lab(makeStub({ id: 'lock', seats: 3, strengths: { a: 3, b: 1, c: 1, d: 0.3 }, pivotMode: 'locked' }));
  assert.equal(crit(a, 'recovery@0.5').pass, false);
  assert.equal(crit(a, 'recovery@0.75').pass, false);
  const w = a.recovery.find((r) => r.role === '최저→최고');
  assert.ok(w.byF['0.5'].recovery < 0.4, `recovery ${w.byF['0.5'].recovery}`);
  assert.ok(a.interpretation.includes('회복 부족'));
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
  assert.equal(crit(a, 'invariantFailures').pass, false);
  assert.equal(a.pass, false);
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
  assert.ok(crit(a, 'dominance').pass && crit(a, 'entropy').pass, a.interpretation);
  const b = a.baselines.ceil;
  assert.ok(b.ceilingRel > 1.5, `ceilingRel ${b.ceilingRel}`);
  assert.ok(b.vs.a > 0.8 && b.ceilingGap > 0.3, JSON.stringify(b));
  const md = renderMarkdown(a);
  assert.ok(md.includes('기준선 대 휴리스틱') && md.includes('ceilingRel'));
  assert.ok(md.includes(`실제 baseline ${raw.cells.baseline.length}판`));
  // 기준선 없이 같은 게임이면(ceil을 일반 성향으로) 지배로 불합격해야 한다
  const { a: a2 } = await lab(makeStub({ id: 'ceil2', seats: 2, strengths: { a: 1.2, b: 1.1, c: 1.0, ceil: 12 } }));
  assert.equal(crit(a2, 'dominance').pass, false);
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

console.log(`\n${passed} 통과, ${failed} 실패`);
process.exit(failed ? 1 : 0);
