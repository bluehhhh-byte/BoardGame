// AI Lab 지표 계산 (순수 함수, 게임 무관). 정의는 docs/spec/othello-ai-lab-spec.md §5.
//
// 기록(record) 형식: { seatPersonas:[p...], winners:[seat...], subject?:seat, pivot?:{...}, midRank?:[rank...] }
//  - 공동 승자는 승점 1을 균등 분할한다: share(seat) = 1/|winners| (승자일 때), 아니면 0.
//  - midRank 규약: midRank[seat] = 중반(50%) 순위, 값이 작을수록 상위, 최대값이 최하위 (0기반/1기반 모두 허용).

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
    out[p] = { n, points, rate, rel: rate === null ? null : rate * N, ci: n ? [lo * N, hi * N] : null };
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

/** matchupMatrix[a][b] = a와 b가 같은 판에 앉은 모든 (a좌석,b좌석) 쌍에서 a가 b를 이긴 비율. a만 승자 1, b만 승자 0, 둘 다/둘 다 아님 0.5 */
export function matchupMatrix(records, personas) {
  const acc = {};
  for (const a of personas) { acc[a] = {}; for (const b of personas) acc[a][b] = { s: 0, n: 0 }; }
  for (const r of records) {
    const sp = r.seatPersonas;
    for (let i = 0; i < sp.length; i++) for (let j = 0; j < sp.length; j++) {
      if (i === j || sp[i] === sp[j] || !acc[sp[i]] || !acc[sp[j]]) continue;
      const wi = r.winners.includes(i), wj = r.winners.includes(j);
      const cell = acc[sp[i]][sp[j]];
      cell.s += wi === wj ? 0.5 : wi ? 1 : 0;
      cell.n += 1;
    }
  }
  const m = {};
  for (const a of personas) { m[a] = {}; for (const b of personas) m[a][b] = a === b || !acc[a][b].n ? null : acc[a][b].s / acc[a][b].n; }
  return m;
}

/** cycles = 모든 변이 edge(기본 0.55)를 넘는 비순환 삼각(A>B>C>A)의 수. 세 성향 묶음마다 두 방향을 검사해 한 번만 센다 */
export function countCycles(m, personas, edge = 0.55) {
  const beats = (a, b) => m[a][b] !== null && m[a][b] > edge;
  let c = 0;
  for (let i = 0; i < personas.length; i++) for (let j = i + 1; j < personas.length; j++) for (let k = j + 1; k < personas.length; k++) {
    const [a, b, d] = [personas[i], personas[j], personas[k]];
    if ((beats(a, b) && beats(b, d) && beats(d, a)) || (beats(a, d) && beats(d, b) && beats(b, a))) c++;
  }
  return c;
}

/** A. 다양성: dominance=max rel, weakest=min rel, viableCount=#(rel≥viableRel), entropy=-Σq·ln q/ln|P| (q=rate/Σrate) */
export function diversity(records, personas, N, th) {
  const stats = personaStats(records, personas, N);
  const rels = personas.map((p) => stats[p].rel).filter((v) => v !== null);
  const rates = personas.map((p) => stats[p].rate ?? 0);
  const sum = rates.reduce((a, b) => a + b, 0);
  let entropy = 0;
  if (sum > 0 && personas.length > 1) {
    entropy = -rates.map((x) => x / sum).filter((q) => q > 0).reduce((a, q) => a + q * Math.log(q), 0) / Math.log(personas.length);
  } else if (personas.length === 1) entropy = 1;
  const sorted = [...personas].sort((a, b) => (stats[b].rel ?? -1) - (stats[a].rel ?? -1));
  const m = matchupMatrix(records, personas);
  return {
    stats,
    dominance: rels.length ? Math.max(...rels) : null,
    dominant: sorted[0],
    weakest: rels.length ? Math.min(...rels) : null,
    weakestPersona: sorted[sorted.length - 1],
    viableCount: rels.filter((v) => v >= th.viableRel).length,
    entropy,
    matchupMatrix: m,
    cycles: countCycles(m, personas, th.cycleEdge),
    ranking: sorted,
  };
}

/** B. 회복력: recovery(f) = fieldRate(X→Y@f) / fieldRate(Y 단독, 같은 상대 분포).
 *  lossVsY = rate(Y 단독) − rate(X→Y@0.25), gainOverX = rate(X→Y@0.25) − rate(X 단독) (§5 lossFromBadStart 두 해석을 모두 보고) */
export function recoveryForPair(pair, soloX, soloY, pivotByF, N) {
  const sx = subjectStats(soloX, N), sy = subjectStats(soloY, N);
  const byF = {};
  for (const [f, recs] of Object.entries(pivotByF)) {
    const s = subjectStats(recs, N);
    const ok = sy.rate > 0 && s.rate !== null;
    byF[f] = { n: s.n, rate: s.rate, ci: s.ci, recovery: ok ? s.rate / sy.rate : null, recoveryCi: ok ? [s.ci[0] / sy.rate, s.ci[1] / sy.rate] : null };
  }
  const early = byF['0.25'];
  return {
    x: pair.x, y: pair.y, role: pair.role,
    rateXSolo: sx.rate, rateYSolo: sy.rate, byF,
    lossVsY: early && early.rate !== null && sy.rate !== null ? sy.rate - early.rate : null,
    gainOverX: early && early.rate !== null && sx.rate !== null ? early.rate - sx.rate : null,
  };
}

/** C. randomRel = (random 1명 + 상위 N−1 성향) 판에서 random의 rel; skillGap = max rel − randomRel (max rel은 휴리스틱 성향 P 중 최고) */
export function randomMetrics(records, N, maxRel) {
  const s = subjectStats(records, N);
  return { n: s.n, randomRel: s.rel, ci: s.ci ? [s.ci[0] * N, s.ci[1] * N] : null, skillGap: s.rel === null || maxRel === null ? null : maxRel - s.rel };
}

/** comeback = 중반 최하위(midRank 최대) 좌석이 이긴 승점 비율 (midRank 없는 기록은 제외) */
export function comebackRate(records) {
  let n = 0, pts = 0;
  for (const r of records) {
    if (!Array.isArray(r.midRank) || !r.midRank.length) continue;
    const last = r.midRank.indexOf(Math.max(...r.midRank));
    n++; pts += shareOf(last, r.winners);
  }
  return n ? { n, rate: pts / n } : null;
}

const passes = (op, v, t) => (v === null || v === undefined || Number.isNaN(v) ? false : op === '>=' ? v >= t : v <= t);

/** 원시 실험 결과(raw, runner 산출) → 지표·기준·합격 여부·해석 한 줄 */
export function analyze(raw, cfg) {
  const th = cfg.thresholds, N = raw.seats, P = raw.personas;
  const div = diversity(raw.cells.baseline, P, N, th);
  const recovery = raw.pairs.map((pr, i) => {
    const c = raw.cells.pairs[i];
    return recoveryForPair(pr, c.soloX, c.soloY, c.pivots, N);
  });
  const rnd = raw.cells.random ? randomMetrics(raw.cells.random, N, div.dominance) : null;
  const cb = comebackRate(raw.cells.baseline);
  // 기준선(천장): ceilingRel = 기준선이 휴리스틱 전체 풀과 앉았을 때 rel, ceilingGap = ceilingRel − dominance, vs[h] = h를 이긴 비율(h2h)
  const baselines = {};
  for (const [b, recs] of Object.entries(raw.cells.ceilings || {})) {
    const s = subjectStats(recs, N);
    const m = matchupMatrix(recs, [b, ...P]);
    baselines[b] = { n: s.n, ceilingRel: s.rel, ci: s.ci ? [s.ci[0] * N, s.ci[1] * N] : null, ceilingGap: s.rel === null || div.dominance === null ? null : s.rel - div.dominance, vs: Object.fromEntries(P.map((h) => [h, m[b][h]])) };
  }
  const criteria = [];
  const add = (id, label, value, op, threshold) => criteria.push({ id, label, value, op, threshold, pass: passes(op, value, threshold) });
  add('dominance', 'A dominance', div.dominance, '<=', th.dominanceMax);
  add('weakest', 'A weakest', div.weakest, '>=', th.weakestMin);
  add('viableCount', 'A viableCount', div.viableCount, '>=', Math.min(N === 2 ? th.viableMin2p : th.viableMin, P.length));
  add('entropy', 'A entropy', div.entropy, '>=', th.entropyMin);
  for (const [f, t] of Object.entries(th.recoveryMin)) {
    const vals = recovery.map((r) => r.byF[f]?.recovery ?? null);
    add(`recovery@${f}`, `B recovery(${f})`, vals.length && !vals.includes(null) ? Math.min(...vals) : null, '>=', t);
  }
  add('randomRel', 'C randomRel', rnd ? rnd.randomRel : null, '<=', th.randomRelMax);
  add('skillGap', 'C skillGap', rnd ? rnd.skillGap : null, '>=', th.skillGapMin);
  if (cb) add('comeback', 'B comeback', cb.rate, '>=', th.comebackMinFactor / N);
  add('invariantFailures', '불변식 실패 수', raw.failures.total, '<=', 0);

  const bad = criteria.filter((c) => !c.pass);
  const f2 = (v) => (v === null || v === undefined ? 'n/a' : Number(v).toFixed(2));
  const notes = [];
  for (const c of bad) {
    if (c.id === 'dominance') notes.push(`${div.dominant} 지배 — dominance ${f2(c.value)}`);
    else if (c.id === 'weakest') notes.push(`${div.weakestPersona} 열세 — weakest ${f2(c.value)}`);
    else if (c.id === 'viableCount') notes.push(`쓸 만한 성향 ${c.value}개뿐`);
    else if (c.id === 'entropy') notes.push(`승점 분포 편중 — entropy ${f2(c.value)}`);
    else if (c.id.startsWith('recovery')) notes.push(`전략 전환 회복 부족 — ${c.label} ${f2(c.value)}`);
    else if (c.id === 'randomRel') notes.push(`운 비중 큼 — randomRel ${f2(c.value)}`);
    else if (c.id === 'skillGap') notes.push(`실력 격차 부족 — skillGap ${f2(c.value)}`);
    else if (c.id === 'comeback') notes.push(`역전 부족 — comeback ${f2(c.value)}`);
    else if (c.id === 'invariantFailures') notes.push(`불변식 실패 ${c.value}판`);
  }
  return {
    game: raw.gameId, name: raw.name, seats: N, personas: P, randomPersona: raw.randomPersona, seed: raw.seed,
    gamesPerCell: raw.gamesPerCell, cellSizes: raw.cellSizes, totalGames: raw.totalGames, preplayL: raw.L, baselinePersonas: raw.baselinePersonas, baselines,
    diversity: div, recovery, random: rnd, comeback: cb, criteria,
    pass: bad.length === 0,
    interpretation: bad.length ? notes.join('; ') : '다양한 성향이 통하고 전환 후 회복하며 운보다 실력이 결과를 가른다',
    invariantFailures: raw.failures, warnings: raw.warnings,
  };
}
