// AI Lab 지표 계산 (순수 함수, 게임 무관). 정의는 docs/spec/othello-ai-lab-spec.md §5.
//
// 기록(record): { seatPersonas:[p...], winners:[seat...], scores?:[...], idx?, subject?:seat, pivot?:{...}, midRank?:[rank...] }
//  - 공동 승자는 승점 1을 균등 분할한다: share(seat) = 1/|winners| (승자일 때), 아니면 0.
//  - midRank[seat] = 중반(50%) 순위, 값이 작을수록 상위, 최대값이 최하위, 동률은 같은 값.
//  - 판정은 3값: pass | fail | inconclusive (점추정치가 아니라 95% CI와 임계값의 위치로 정한다).
import { mulberry32, deriveSeed } from './rng.mjs';

/** shareOf(seat) = 좌석이 승자면 1/|winners|, 아니면 0 (공동 승자 균등 분할) */
export function shareOf(seat, winners) {
  return winners.includes(seat) ? 1 / winners.length : 0;
}

/** Wilson 95% 신뢰구간: center=(p+z²/2n)/(1+z²/n), half=z·sqrt(p(1-p)/n+z²/4n²)/(1+z²/n). 분할 승점은 소수 성공으로 근사한다. */
export function wilson(successes, n, z = 1.96) {
  if (!(n > 0)) return [0, 1];
  const p = successes / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

/** judge(op, point, ci, t): CI 전체가 좋은 쪽이면 pass, 전체가 나쁜 쪽이면 fail, 임계값을 걸치면 inconclusive. 값이 없으면 inconclusive. */
export function judge(op, point, ci, t) {
  if (point === null || point === undefined || Number.isNaN(point)) return 'inconclusive';
  const lo = ci ? ci[0] : point, hi = ci ? ci[1] : point;
  if (op === '>=') return lo >= t ? 'pass' : hi < t ? 'fail' : 'inconclusive';
  return hi <= t ? 'pass' : lo > t ? 'fail' : 'inconclusive';
}

const pct = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))] : null; };
const ci95 = (xs) => (xs.length ? [pct(xs, 0.025), pct(xs, 0.975)] : null);

/** personaStats: p별 {n:참가 좌석 수, points:승점 합, rate=fieldRate=points/n, rel=rate×N, ci:rel의 Wilson 구간} */
export function personaStats(records, personas, N) {
  const acc = Object.fromEntries(personas.map((p) => [p, { n: 0, points: 0 }]));
  for (const r of records) {
    r.seatPersonas.forEach((p, seat) => {
      if (!acc[p]) return;
      acc[p].n += 1;
      acc[p].points += shareOf(seat, r.winners);
    });
  }
  const out = {};
  for (const p of personas) {
    const { n, points } = acc[p];
    const rate = n ? points / n : null;
    const [lo, hi] = wilson(points, n);
    out[p] = { n, points, rate, rel: rate === null ? null : rate * N, ci: n ? [lo * N, hi * N] : null, rateCi: n ? [lo, hi] : null };
  }
  return out;
}

/** subjectStats: 기록의 subject 좌석만 본 fieldRate (피벗·랜덤 셀용). rel = rate×N */
export function subjectStats(records, N) {
  let points = 0;
  for (const r of records) points += shareOf(r.subject, r.winners);
  const n = records.length;
  const rate = n ? points / n : null;
  const [lo, hi] = wilson(points, n);
  return { n, points, rate, rel: rate === null ? null : rate * N, ci: n ? [lo, hi] : null };
}

/** h2hOutcome: 한 판에서 좌석 i가 j를 이겼으면 1, 졌으면 0, 승부가 안 갈렸으면 null.
 *  승자 집합이 한쪽만 포함하면 그쪽이 승. 둘 다/둘 다 아니면 scores(높을수록 좋음)로 비교, 같거나 점수가 없으면 제외. */
export function h2hOutcome(r, i, j) {
  const wi = r.winners.includes(i), wj = r.winners.includes(j);
  if (wi !== wj) return wi ? 1 : 0;
  const sc = r.scores;
  if (Array.isArray(sc) && Number.isFinite(sc[i]) && Number.isFinite(sc[j])) {
    if (sc[i] > sc[j]) return 1;
    if (sc[i] < sc[j]) return 0;
  }
  return null;
}

/** matchupMatrix[a][b] = {rate, n, ci}: a·b가 같은 판에 앉고 승부가 갈린 (a좌석,b좌석) 쌍만 분모. 갈리지 않은 판은 제외. */
export function matchupMatrix(records, personas) {
  const acc = {};
  for (const a of personas) { acc[a] = {}; for (const b of personas) acc[a][b] = { s: 0, n: 0 }; }
  for (const r of records) {
    const sp = r.seatPersonas;
    for (let i = 0; i < sp.length; i++) for (let j = 0; j < sp.length; j++) {
      if (i === j || sp[i] === sp[j] || !acc[sp[i]] || !acc[sp[j]]) continue;
      const o = h2hOutcome(r, i, j);
      if (o === null) continue;
      acc[sp[i]][sp[j]].s += o; acc[sp[i]][sp[j]].n += 1;
    }
  }
  const m = {};
  for (const a of personas) { m[a] = {}; for (const b of personas) { const c = acc[a][b]; m[a][b] = a === b || !c.n ? null : { rate: c.s / c.n, n: c.n, ci: wilson(c.s, c.n) }; } }
  return m;
}

/** cycles: 변이 "0.5를 CI로 벗어난 승(Wilson 하한 > 0.5)"인 비순환 삼각(A>B>C>A) 목록. 각 변의 {rate, n}을 함께 보고. */
export function findCycles(m, personas) {
  const beats = (a, b) => m[a][b] && m[a][b].ci[0] > 0.5;
  const edge = (a, b) => ({ from: a, to: b, rate: m[a][b].rate, n: m[a][b].n });
  const out = [];
  for (let i = 0; i < personas.length; i++) for (let j = i + 1; j < personas.length; j++) for (let k = j + 1; k < personas.length; k++) {
    const [a, b, d] = [personas[i], personas[j], personas[k]];
    if (beats(a, b) && beats(b, d) && beats(d, a)) out.push([edge(a, b), edge(b, d), edge(d, a)]);
    else if (beats(a, d) && beats(d, b) && beats(b, a)) out.push([edge(a, d), edge(d, b), edge(b, a)]);
  }
  return out;
}

/** 부트스트랩: 판(record)을 복원추출해 휴리스틱 집합(core)의 rel max/min/viableCount를 다시 계산한다(max/min 선택 편향 반영). */
function bootstrapExtremes(records, core, all, N, th, B, rng) {
  const per = records.map((r) => r.seatPersonas.map((p, seat) => [p, shareOf(seat, r.winners)]));
  const allSet = new Set(all);
  const maxs = [], mins = [], viab = [];
  for (let b = 0; b < B; b++) {
    const n = {}, pts = {};
    for (let k = 0; k < per.length; k++) {
      for (const [p, s] of per[Math.floor(rng() * per.length)]) { if (!allSet.has(p)) continue; n[p] = (n[p] || 0) + 1; pts[p] = (pts[p] || 0) + s; }
    }
    const rels = core.filter((p) => n[p]).map((p) => (pts[p] / n[p]) * N);
    if (!rels.length) continue;
    maxs.push(Math.max(...rels)); mins.push(Math.min(...rels)); viab.push(rels.filter((v) => v >= th.viableRel).length);
  }
  return { dominance: ci95(maxs), weakest: ci95(mins), viableCount: ci95(viab) };
}

/** A. 다양성 (core = 앵커·기준선·random을 뺀 휴리스틱 집합):
 *  dominance=max rel, weakest=min rel, viableCount=#(rel≥viableRel), entropy=-Σq·ln q/ln|core| (q=rate/Σrate, 정보용). 앵커는 표본에는 앉지만 이 계산에서 빠진다. */
export function diversity(records, personas, anchors, N, th, rng, B = 1000) {
  const core = personas.filter((p) => !anchors.includes(p));
  const stats = personaStats(records, personas, N);
  const rels = core.map((p) => stats[p].rel).filter((v) => v !== null);
  const rates = core.map((p) => stats[p].rate ?? 0);
  const sum = rates.reduce((a, b) => a + b, 0);
  let entropy = 0;
  if (sum > 0 && core.length > 1) entropy = -rates.map((x) => x / sum).filter((q) => q > 0).reduce((a, q) => a + q * Math.log(q), 0) / Math.log(core.length);
  else if (core.length === 1) entropy = 1;
  const ranking = [...core].sort((a, b) => (stats[b].rel ?? -1) - (stats[a].rel ?? -1));
  const m = matchupMatrix(records, personas);
  const boot = bootstrapExtremes(records, core, personas, N, th, B, rng);
  const viableLo = core.filter((p) => stats[p].ci && stats[p].ci[0] >= th.viableRel).length;
  const viableHi = core.filter((p) => stats[p].ci && stats[p].ci[1] >= th.viableRel).length;
  const top = ranking[0], bottom = ranking[ranking.length - 1];
  const cyc = findCycles(m, core);
  return {
    stats, core, anchors,
    dominance: rels.length ? Math.max(...rels) : null, dominanceCi: boot.dominance, dominant: top,
    weakest: rels.length ? Math.min(...rels) : null, weakestCi: boot.weakest, weakestPersona: bottom,
    viableCount: rels.filter((v) => v >= th.viableRel).length, viableCi: [viableLo, viableHi],
    entropy,
    // 상위·하위 성향의 rel CI가 겹치면 성향 간 차이를 구분할 수 없다
    indistinct: core.length > 1 && stats[top].ci && stats[bottom].ci ? stats[top].ci[0] <= stats[bottom].ci[1] : false,
    matchupMatrix: m, cycles: cyc.length, cycleList: cyc, ranking,
  };
}

/** B. 회복력: recovery(f) = (rate(X→Y@f) − rate(X)) / (rate(Y) − rate(X)), rawRatio(정보용) = rate(X→Y@f)/rate(Y).
 *  |rate(Y)−rate(X)| < (X의 Wilson 폭 + Y의 Wilson 폭)이면 recovery = null(n/a, 판정 제외).
 *  CI: 같은 판 인덱스끼리 짝지은 쌍체 부트스트랩(X 단독·Y 단독·피벗 셀은 같은 인덱스에서 같은 시드·상대 배정을 공유).
 *  lossVsY = rate(Y) − rate(X→Y@0.25), gainOverX = rate(X→Y@0.25) − rate(X). */
export function recoveryForPair(pair, soloX, soloY, pivotByF, N, rng, B = 1000) {
  const sx = subjectStats(soloX, N), sy = subjectStats(soloY, N);
  const diff = sy.rate !== null && sx.rate !== null ? sy.rate - sx.rate : null;
  const widthSum = sx.ci && sy.ci ? sx.ci[1] - sx.ci[0] + (sy.ci[1] - sy.ci[0]) : null;
  const usable = diff !== null && widthSum !== null && Math.abs(diff) >= widthSum;
  const naReason = usable ? null : `|rate(Y)−rate(X)| = ${diff === null ? 'n/a' : Math.abs(diff).toFixed(3)} < CI 폭 합 ${widthSum === null ? 'n/a' : widthSum.toFixed(3)} (X≈Y, 회복 판정 불가)`;
  const shareMap = (recs) => new Map(recs.map((r) => [r.idx, shareOf(r.subject, r.winners)]));
  const mx = shareMap(soloX), my = shareMap(soloY);
  const byF = {};
  for (const [f, recs] of Object.entries(pivotByF)) {
    const s = subjectStats(recs, N);
    const rawRatio = sy.rate > 0 && s.rate !== null ? s.rate / sy.rate : null;
    let recovery = null, recoveryCi = null;
    if (usable && s.rate !== null) {
      recovery = (s.rate - sx.rate) / diff;
      const mp = shareMap(recs);
      const idxs = [...mp.keys()].filter((i) => mx.has(i) && my.has(i));
      if (idxs.length >= 5) {
        const draws = [];
        for (let b = 0; b < B; b++) {
          let p = 0, x = 0, y = 0;
          for (let k = 0; k < idxs.length; k++) { const i = idxs[Math.floor(rng() * idxs.length)]; p += mp.get(i); x += mx.get(i); y += my.get(i); }
          const d = y - x;
          if (Math.abs(d) > 1e-12) draws.push((p - x) / d);
        }
        recoveryCi = ci95(draws);
      }
    }
    byF[f] = { n: s.n, rate: s.rate, ci: s.ci, recovery, recoveryCi, rawRatio };
  }
  const early = byF['0.25'];
  return {
    x: pair.x, y: pair.y, role: pair.role, usable, naReason,
    rateXSolo: sx.rate, rateXCi: sx.ci, rateYSolo: sy.rate, rateYCi: sy.ci, byF,
    lossVsY: early && early.rate !== null && sy.rate !== null ? sy.rate - early.rate : null,
    gainOverX: early && early.rate !== null && sx.rate !== null ? early.rate - sx.rate : null,
  };
}

/** C. randomRel = (random 1명 + 상위 N−1 성향) 판에서 random의 rel (합격 기준: ≤ randomRelMax).
 *  skillGap(정보용) = 휴리스틱 평균 rel − randomRel. */
/** B. 회복력 판정(존재 기준): "전략을 중간에 바꿔도 회복할 수 있는 경로가 있는가"를 묻는다.
 *  사용 가능한 쌍 중 recovery가 가장 큰 쌍으로 판정한다(모든 경로가 회복돼야 한다는 최솟값 기준은 쓰지 않는다).
 *  1을 넘는 값(처음부터 Y를 한 것보다 낫다)은 1로 잘라 쓴다. 최대 쌍을 고르는 선택 편향 때문에 CI는 다소 낙관적이므로 note에 적는다.
 *  가장 낮은 쌍은 note에 참고로 남긴다. */
export function recoveryCriterion(recovery, f, t) {
  const usable = recovery.filter((r) => r.byF[f]?.recovery !== null && r.byF[f]?.recovery !== undefined);
  const sorted = usable.slice().sort((a, b) => b.byF[f].recovery - a.byF[f].recovery);
  const best = sorted[0], worst = sorted[sorted.length - 1];
  const cap = (x) => (x === null || x === undefined ? null : Math.min(x, 1));
  const c = {
    id: `recovery@${f}`, label: `B recovery(${f})`, op: '>=', threshold: t,
    value: best ? cap(best.byF[f].recovery) : null,
    ci: best && best.byF[f].recoveryCi ? best.byF[f].recoveryCi.map(cap) : null,
  };
  c.verdict = judge(c.op, c.value, c.ci, c.threshold);
  const fmt = (r) => (r.byF[f].recovery === null ? 'n/a' : r.byF[f].recovery.toFixed(2));
  c.note = best
    ? `최고 쌍 ${best.x}→${best.y} (사용 가능 ${usable.length}/${recovery.length}쌍 중 최댓값, 선택 편향으로 CI는 낙관적)` + (usable.length > 1 ? ` · 최저 쌍 ${worst.x}→${worst.y} ${fmt(worst)}` : '')
    : '모든 쌍이 X≈Y라 n/a — 판정 보류';
  return c;
}

export function randomMetrics(records, N, meanRel) {
  const s = subjectStats(records, N);
  return { n: s.n, randomRel: s.rel, ci: s.ci ? [s.ci[0] * N, s.ci[1] * N] : null, skillGap: s.rel === null || meanRel === null ? null : meanRel - s.rel };
}

/** comeback(정보용) = 중반 최하위 좌석이 이긴 승점 비율. 최하위가 동률인 판(팀전 포함)은 제외하고 개수를 보고한다. */
export function comebackRate(records) {
  let n = 0, pts = 0, ties = 0;
  for (const r of records) {
    if (!Array.isArray(r.midRank) || !r.midRank.length) continue;
    const mx = Math.max(...r.midRank);
    const lasts = r.midRank.map((v, i) => (v === mx ? i : -1)).filter((i) => i >= 0);
    if (lasts.length !== 1) { ties++; continue; }
    n++; pts += shareOf(lasts[0], r.winners);
  }
  return n || ties ? { n, rate: n ? pts / n : null, excludedTies: ties } : null;
}

/** 원시 실험 결과(raw, runner 산출) → 지표·3값 판정·해석 */
export function analyze(raw, cfg) {
  const th = cfg.thresholds, N = raw.seats, P = raw.personas, anchors = raw.anchorPersonas || [];
  const rng = mulberry32(deriveSeed(raw.seed, 'bootstrap'));
  const B = cfg.bootstrapResamples ?? 1000;
  const div = diversity(raw.cells.baseline, P, anchors, N, th, rng, B);
  const recovery = raw.pairs.map((pr, i) => {
    const c = raw.cells.pairs[i];
    return recoveryForPair(pr, c.soloX, c.soloY, c.pivots, N, rng, B);
  });
  const meanRel = div.core.length ? div.core.reduce((a, p) => a + (div.stats[p].rel ?? 0), 0) / div.core.length : null;
  const rnd = raw.cells.random ? randomMetrics(raw.cells.random, N, meanRel) : null;
  const cb = comebackRate(raw.cells.baseline);
  const baselines = {};
  for (const [b, recs] of Object.entries(raw.cells.ceilings || {})) {
    const s = subjectStats(recs, N);
    const m = matchupMatrix(recs, [b, ...P]);
    baselines[b] = { n: s.n, ceilingRel: s.rel, ci: s.ci ? [s.ci[0] * N, s.ci[1] * N] : null, ceilingGap: s.rel === null || div.dominance === null ? null : s.rel - div.dominance, vs: Object.fromEntries(P.map((h) => [h, m[b][h]])) };
  }

  const criteria = [];
  const add = (id, label, value, ci, op, threshold) => criteria.push({ id, label, value, ci, op, threshold, verdict: judge(op, value, ci, threshold) });
  add('dominance', 'A dominance', div.dominance, div.dominanceCi, '<=', th.dominanceMax);
  add('weakest', 'A weakest', div.weakest, div.weakestCi, '>=', th.weakestMin);
  add('viableCount', 'A viableCount', div.viableCount, div.viableCi, '>=', Math.min(N === 2 ? th.viableMin2p : th.viableMin, div.core.length));
  for (const [f, t] of Object.entries(th.recoveryMin)) criteria.push(recoveryCriterion(recovery, f, t));
  add('randomRel', 'C randomRel', rnd ? rnd.randomRel : null, rnd ? rnd.ci : null, '<=', th.randomRelMax);
  add('invariantFailures', '불변식 실패 수', raw.failures.total, null, '<=', 0);
  for (const c of criteria) c.pass = c.verdict === 'pass';

  const info = [
    { id: 'entropy', label: 'A entropy (정보용)', value: div.entropy, note: '합격 기준에서 제외: 5개 휴리스틱이 2개 성향으로 쏠려도 0.9를 넘는 등 변별력이 없다(전 게임 0.94~1.00).' },
    { id: 'skillGap', label: 'C skillGap (정보용)', value: rnd ? rnd.skillGap : null, note: '휴리스틱 평균 rel − randomRel. 균형이 좋을수록 1.0에 가까워지는 구조라 합격 기준에서 제외. C의 기준은 randomRel ≤ 0.5뿐.' },
    { id: 'comeback', label: 'B comeback (정보용)', value: cb ? cb.rate : null, note: cb ? `중반 최하위 좌석 승점 비율(표본 ${cb.n}판, 최하위 동률로 제외 ${cb.excludedTies}판). 게임별 중반 점수(돌 수·현금 등)가 형세를 뜻하지 않을 수 있어 판정에서 제외. 팀전(티츄)은 같은 팀 좌석이 같은 순위라 동률 판이 제외된다.` : 'midRank 없음' },
    { id: 'cycles', label: 'A cycles (정보용)', value: div.cycles, note: '0.5를 CI로 벗어난 변만으로 센 상성 순환' },
  ];

  const f2 = (v) => (v === null || v === undefined ? 'n/a' : Number(v).toFixed(2));
  const top = div.dominant;
  const group = top ? [top, ...div.core.filter((q) => q !== top && (() => { const c = div.matchupMatrix[top][q]; return !c || (c.ci[0] <= 0.5 && c.ci[1] >= 0.5); })())] : [];
  const notes = [];
  for (const c of criteria.filter((x) => x.verdict !== 'pass')) {
    const range = c.ci ? ` CI [${f2(c.ci[0])}, ${f2(c.ci[1])}]` : '';
    if (c.verdict === 'inconclusive') { notes.push(`판정 보류 — ${c.label} ${f2(c.value)}${range}이 기준 ${c.op} ${f2(c.threshold)}를 걸침`); continue; }
    if (c.id === 'dominance') notes.push(group.length > 1 ? `단독 지배 아님, 상위 그룹(${group.join(', ')}) — dominance ${f2(c.value)}${range} > ${f2(c.threshold)}` : `${top} 단독 지배 — dominance ${f2(c.value)}${range}`);
    else if (c.id === 'weakest') notes.push(`${div.weakestPersona} 열세 — weakest ${f2(c.value)}${range}${anchors.length ? ` (앵커 ${anchors.join(', ')} 제외)` : ''}`);
    else if (c.id === 'viableCount') notes.push(`쓸 만한 성향 ${c.value}개뿐${range}`);
    else if (c.id.startsWith('recovery')) notes.push(`전략 전환 회복 경로 없음 — ${c.label} 최고 쌍 ${f2(c.value)}${range} (어느 쌍도 기준에 못 미침)`);
    else if (c.id === 'randomRel') notes.push(`운 비중 큼 — randomRel ${f2(c.value)}${range}`);
    else if (c.id === 'invariantFailures') notes.push(`불변식 실패 ${c.value}판`);
  }
  if (div.indistinct) notes.push('성향 차별화 부족(구분 불가) — 성향 간 rel 차이가 95% CI 안');
  const verdict = criteria.some((c) => c.verdict === 'fail') ? 'fail' : criteria.some((c) => c.verdict === 'inconclusive') ? 'inconclusive' : 'pass';
  const warnings = [...raw.warnings];
  for (const r of recovery) for (const [f, v] of Object.entries(r.byF)) {
    if ((v.recovery !== null && v.recovery > 1.05) || (v.rawRatio !== null && v.rawRatio > 1.05)) warnings.push(`recovery 경고: ${r.x}→${r.y}@${f} recovery ${f2(v.recovery)}, rawRatio ${f2(v.rawRatio)} > 1.05 — 상대 풀·표본 차이나 잡음 가능성을 확인할 것`);
  }
  return {
    game: raw.gameId, name: raw.name, seats: N, personas: P, randomPersona: raw.randomPersona, randomNote: raw.randomNote ?? null, seed: raw.seed,
    gamesPerCell: raw.gamesPerCell, cellSizes: raw.cellSizes, totalGames: raw.totalGames, preplayL: raw.L, baselinePersonas: raw.baselinePersonas, anchorPersonas: anchors, baselines,
    diversity: div, recovery, random: rnd, comeback: cb, criteria, info,
    verdict, pass: verdict === 'pass',
    interpretation: notes.length ? notes.join('; ') : '모든 판정 기준 통과',
    invariantFailures: raw.failures, warnings,
  };
}
