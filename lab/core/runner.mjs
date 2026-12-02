// AI Lab 러너 (spec §6): 시드 파생, 좌석 회전 배정, 사전 L 측정, 피벗 실행, 판별 try/catch, 시간 예산.
import { personaStats } from './metrics.mjs';

/** mulberry32: 32비트 시드 → [0,1) 난수 함수 (결정적) */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** deriveSeed: 마스터 시드와 이름 조각들을 FNV-1a로 섞어 uint32 시드를 만든다 (같은 인자 → 같은 시드) */
export function deriveSeed(master, ...parts) {
  let h = 0x811c9dc5;
  for (const ch of [String(master), ...parts.map(String)].join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** sample: rng로 pool에서 k개 추출. pool이 k 이상이면 중복 없이, 아니면 중복 허용 */
export function sample(pool, k, rng) {
  if (pool.length >= k) {
    const a = [...pool];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, k);
  }
  return Array.from({ length: k }, () => pool[Math.floor(rng() * pool.length)]);
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};

function withTimeout(promise, ms) {
  let t;
  const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`timeout ${ms}ms`)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
}

function validate(res, N, maxDecisions) {
  if (!res || !Array.isArray(res.winners) || !res.winners.length) throw new Error('winners 없음');
  for (const w of res.winners) if (!Number.isInteger(w) || w < 0 || w >= N) throw new Error(`잘못된 winner ${w}`);
  if (!Number.isFinite(res.decisions) || res.decisions < 1) throw new Error(`잘못된 decisions ${res.decisions}`);
  if (res.decisions > maxDecisions) throw new Error(`결정 수 상한 초과 ${res.decisions} > ${maxDecisions}`);
  if (res.scores !== undefined && (!Array.isArray(res.scores) || res.scores.some((s) => !Number.isFinite(s)))) throw new Error('scores에 비유한 값');
}

/**
 * runExperiment(adapter, cfg, opts) → raw
 *  opts: { seed, games(=gamesPerCell), seats }
 * 셀 구성: pre(사전 L 측정) → baseline(성향 회전) → 쌍(worst→best, mid→best)별 {soloX, soloY, 피벗 f들} → random.
 */
export async function runExperiment(adapter, cfg, opts = {}) {
  const seed = opts.seed ?? cfg.seed;
  const gamesPerCell = opts.games ?? cfg.gamesPerCell;
  const N = opts.seats ?? adapter.defaultSeats;
  const baselines = (adapter.baselinePersonas ?? []).filter((b) => adapter.personas.includes(b));
  // P = 휴리스틱 성향 집합(기준선·random 제외). A·B 지표는 P 안에서만 계산한다.
  const P = adapter.personas.filter((p) => !baselines.includes(p) && p !== (adapter.randomPersona ?? 'random'));
  const warnings = [];
  const failures = { total: 0, byCell: {}, reasons: {}, samples: [] };
  const clock = { start: Date.now(), playedMs: 0, played: 0 };
  const budgetMs = cfg.timeBudgetSec * 1000;
  let cellsLeft = 12;

  const fail = (cell, e) => {
    const msg = String(e && e.message ? e.message : e).slice(0, 160);
    failures.total++;
    failures.byCell[cell] = (failures.byCell[cell] || 0) + 1;
    failures.reasons[msg] = (failures.reasons[msg] || 0) + 1;
    if (failures.samples.length < 5) failures.samples.push(`${cell}: ${msg}`);
  };

  async function play(cell, args, extra) {
    const t0 = Date.now();
    try {
      const res = await withTimeout(Promise.resolve().then(() => adapter.runGame({ ...args, maxDecisions: cfg.maxDecisions })), cfg.perGameTimeoutSec * 1000);
      validate(res, N, cfg.maxDecisions);
      return { seatPersonas: args.seatPersonas, winners: [...new Set(res.winners)].sort((a, b) => a - b), decisions: res.decisions, midRank: Array.isArray(res.midRank) ? res.midRank : undefined, ...extra };
    } catch (e) {
      fail(cell, e);
      return null;
    } finally {
      clock.playedMs += Date.now() - t0; clock.played++;
    }
  }

  // 시간 예산: 평균 판 시간으로 남은 셀에 판수를 나눈다. 모자라면 minGamesPerCell까지 줄이고 경고.
  function planGames(requested, cellName) {
    cellsLeft = Math.max(1, cellsLeft);
    let n = requested;
    if (clock.played > 0) {
      const avg = Math.max(clock.playedMs / clock.played, 0.001);
      const remain = Math.max(0, budgetMs - (Date.now() - clock.start));
      const fit = Math.floor(remain / avg / cellsLeft);
      if (fit < n) {
        n = Math.max(cfg.minGamesPerCell, fit);
        const w = `시간 예산 ${cfg.timeBudgetSec}s 초과 예상 — 판수를 ${requested}→${n}로 줄임 (신뢰구간이 넓어짐)`;
        if (!warnings.some((x) => x.startsWith('시간 예산'))) warnings.push(w);
      }
    }
    cellsLeft--;
    return n;
  }

  // 판 배정. 부분집합은 rng 추출, 좌석은 i%N만큼 회전.
  const baselineSeats = (i, rng) => {
    const set = sample(P, N, rng);
    const k = i % N;
    return { seatPersonas: set.slice(k).concat(set.slice(0, k)) };
  };
  // 대상 좌석(i%N)이 persona를 맡고, 나머지는 pool에서 추출
  const subjectSeats = (i, rng, subjectPersona, pool) => {
    const subject = i % N;
    const others = sample(pool, N - 1, rng);
    const seatPersonas = [];
    for (let s = 0, o = 0; s < N; s++) seatPersonas.push(s === subject ? subjectPersona : others[o++]);
    return { seatPersonas, subject };
  };

  async function runCell(cell, n, build, tagSeed) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const rng = mulberry32(deriveSeed(seed, 'assign', tagSeed ?? cell, i));
      const { seatPersonas, subject, pivot } = build(i, rng);
      const rec = await play(cell, { seed: deriveSeed(seed, 'game', tagSeed ?? cell, i), seatPersonas, ...(pivot ? { pivot } : {}) }, { ...(subject !== undefined ? { subject } : {}), ...(pivot ? { pivot } : {}) });
      if (rec) out.push(rec);
    }
    return out;
  }

  // 1) 사전 측정: 결정 수 중앙값 L
  const pre = await runCell('pre', cfg.preplayGames, baselineSeats);
  const L = Math.max(1, Math.round(median(pre.map((r) => r.decisions))));
  if (!pre.length) warnings.push('사전 측정 판이 모두 실패 — L=1로 대체');

  // 2) baseline
  const baseline = await runCell('baseline', planGames(gamesPerCell, 'baseline'), baselineSeats);
  const stats = personaStats(baseline, P, N);
  const ranked = [...P].sort((a, b) => (stats[b].rate ?? -1) - (stats[a].rate ?? -1));
  const y = ranked[0], worst = ranked[ranked.length - 1], mid = ranked[Math.floor(ranked.length / 2)];
  const pairs = [];
  if (P.length >= 2) {
    pairs.push({ role: '최저→최고', x: worst, y });
    if (P.length >= 3 && mid !== worst && mid !== y) pairs.push({ role: '중간→최고', x: mid, y });
  }
  cellsLeft = pairs.length * (2 + cfg.pivotFractions.length) + 1 + baselines.length;

  // 3) 쌍별 대조(solo)와 피벗. 같은 인덱스는 같은 시드·상대 배정을 공유(공통 난수)해 분산을 줄인다.
  const pairCells = [];
  for (let pi = 0; pi < pairs.length; pi++) {
    const { x, y: yy } = pairs[pi];
    const pool = P.filter((p) => p !== x && p !== yy);
    const opp = pool.length ? pool : P;
    const tag = `pair${pi}`;
    const soloX = await runCell(`${tag}:soloX`, planGames(gamesPerCell, tag), (i, rng) => subjectSeats(i, rng, x, opp), tag);
    const soloY = await runCell(`${tag}:soloY`, planGames(gamesPerCell, tag), (i, rng) => subjectSeats(i, rng, yy, opp), tag);
    const pivots = {};
    for (const f of cfg.pivotFractions) {
      const atDecision = Math.max(1, Math.round(f * L));
      pivots[String(f)] = await runCell(`${tag}:pivot@${f}`, planGames(gamesPerCell, tag), (i, rng) => {
        const b = subjectSeats(i, rng, x, opp);
        return { ...b, pivot: { seat: b.subject, atDecision, toPersona: yy } };
      }, tag);
    }
    pairCells.push({ soloX, soloY, pivots });
  }

  // 4) random 기준선: random 1명 + 상위 N−1 성향
  const top = ranked.slice(0, Math.max(1, N - 1));
  const random = await runCell('random', planGames(gamesPerCell, 'random'), (i, rng) => subjectSeats(i, rng, adapter.randomPersona ?? 'random', top));

  // 5) 기준선(천장) 셀: 기준선 1명 + 휴리스틱 전체 풀에서 뽑은 상대
  const ceilings = {};
  for (const b of baselines) ceilings[b] = await runCell(`ceiling:${b}`, planGames(gamesPerCell, 'ceiling'), (i, rng) => subjectSeats(i, rng, b, P));

  const cellSizes = { pre: pre.length, baseline: baseline.length, random: random.length, pairs: pairCells.map((c) => ({ soloX: c.soloX.length, soloY: c.soloY.length, pivots: Object.fromEntries(Object.entries(c.pivots).map(([f, r]) => [f, r.length])) })), ceilings: Object.fromEntries(Object.entries(ceilings).map(([b, r]) => [b, r.length])) };
  const totalGames = clock.played - 0;
  return {
    gameId: adapter.id, name: adapter.name, seats: N, personas: P, randomPersona: adapter.randomPersona ?? 'random',
    seed, gamesPerCell, L, pairs, baselinePersonas: baselines, cellSizes, totalGames, topPersonas: top,
    cells: { pre, baseline, pairs: pairCells, random, ceilings },
    failures, warnings,
  };
}
