/**
 * 전략 연구소 핵심 — 자기대국 + 교차 엔트로피 방법(CEM)으로 AI 평가 가중치를 진화시키고,
 * 학습에 쓰지 않은 시드(홀드아웃)로 기본 AI와 겨뤄 개선 여부를 판정한다.
 * Node(strategy-lab/train.mjs)와 브라우저 Web Worker(strategy-lab/worker.js)가 같은 코드를 쓴다.
 */
(function (root) {
  'use strict';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 가우스 난수(Box–Muller) */
function gauss(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** 승률의 윌슨 95% 신뢰구간 */
function wilson(p, n, z = 1.96) {
  if (!n) return [0, 1];
  const d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - h) / d, (c + h) / d];
}

/* ------------------------------------------------------------------ */
/* 게임 어댑터: bounds(가중치 범위), needs(변형이 있어야 의미 있는 가중치), play(대국 1판) */

/* 새 게임은 strategy-lab/adapters/<게임>.js 에서 registerGame(key, (deps) => adapter)로 붙는다.
   adapter = { name, variants, defaults, bounds, needs, play(policies, seed, variants), metricNames, templates? } */
const REGISTRY = {};
function registerGame(key, factory) { REGISTRY[key] = factory; }

/** deps: { AzulEngine, AzulAI, RoseEngine, RoseAI, LanternEngine, LanternAI, ... } — 엔진이 있는 게임만 만든다.
    예전 호출 makeGames(AzulEngine, AzulAI, RoseEngine, RoseAI)도 받는다. */
function makeGames(a, b, c, d) {
  const deps = a && a.AzulGame ? { AzulEngine: a, AzulAI: b, RoseEngine: c, RoseAI: d } : (a || {});
  const out = deps.AzulEngine && deps.RoseEngine ? builtin(deps.AzulEngine, deps.AzulAI, deps.RoseEngine, deps.RoseAI) : {};
  for (const k of Object.keys(REGISTRY)) { try { const g = REGISTRY[k](deps); if (g) out[k] = g; } catch (e) { /* 의존성이 없는 게임은 건너뜀 */ } }
  return out;
}

function builtin(AzulEngine, AzulAI, RoseEngine, RoseAI) { return {
  azul: {
    name: '아줄',
    variants: AzulEngine.VARIANTS.map((v) => v.key),
    defaults: AzulAI.DEFAULT_WEIGHTS,
    bounds: {
      floorW: [0, 3], adjW: [0, 3], completeBonus: [-2, 8], partialPlaced: [0, 2], partialRemain: [0, 1.5],
      markerCost: [-3, 5], rowBonusW: [-2, 6], colBonusW: [-2, 10], colorBonusW: [-2, 10],
      reserveValue: [-2, 4], forecastW: [-2, 6], denyW: [-2, 6],
    },
    needs: { reserveValue: 'reserve', forecastW: 'forecast' },
    /** policies: [w0, w1] (좌석 순서). 반환: { winner: 0|1|null, scores, metrics:[{...},{...}] } */
    play(policies, seed, variants) {
      const g = new AzulEngine.AzulGame({ players: 2, seed, variants });
      const rng = mulberry32(seed ^ 0x5bd1e995);
      const m = [0, 1].map(() => ({ floorPenalty: 0, markers: 0, reserveUses: 0, wallTiles: 0, rows: 0, cols: 0, colors: 0, finalScore: 0, bonusPoints: 0 }));
      let guard = 0;
      while (!g.isOver && guard++ < 1000) {
        const p = g.current;
        const mv = AzulAI.choose(g, rng, policies[p]);
        const ev = g.play(mv);
        for (const e of ev) {
          if (e.type === 'floor') m[e.player].floorPenalty += e.points;
          else if (e.type === 'marker') m[e.player].markers++;
          else if (e.type === 'toReserve') m[e.player].reserveUses++;
          else if (e.type === 'wall') m[e.player].wallTiles++;
          else if (e.type === 'bonus') { m[e.player].rows = e.rows; m[e.player].cols = e.cols; m[e.player].colors = e.colors; m[e.player].bonusPoints = e.total; }
        }
      }
      g.players.forEach((P, i) => { m[i].finalScore = P.score; });
      const winner = g.winners.length === 1 ? g.winners[0] : null;
      return { winner, scores: g.players.map((P) => P.score), metrics: m, rounds: g.round };
    },
    metricNames: {
      finalScore: ['최종 점수', '점'], floorPenalty: ['바닥 감점 합', '점'], markers: ['시작 마커 가져간 횟수', '번'],
      wallTiles: ['벽에 놓은 타일', '개'], rows: ['완성한 가로줄', '줄'], cols: ['완성한 세로줄', '줄'],
      colors: ['5개 모은 색', '색'], bonusPoints: ['끝 보너스', '점'], reserveUses: ['예비 칸 사용', '번'],
    },
  },
  rose: {
    name: '장미전쟁',
    variants: RoseEngine.VARIANTS.map((v) => v.key),
    defaults: RoseAI.DEFAULT_WEIGHTS,
    bounds: { heroCost: [0, 40], drawCost: [-2, 8], lookahead: [0, 1], largestW: [-1, 3], mobilityW: [-1, 3], oppMobilityW: [-1, 3] },
    needs: {},
    play(policies, seed, variants) {
      const g = new RoseEngine.RoseGame({ seed, variants });
      const rng = mulberry32(seed ^ 0x5bd1e995);
      const m = [0, 1].map(() => ({ heroes: 0, draws: 0, marketDraws: 0, passes: 0, finalScore: 0, largest: 0, regions: 0, stones: 0, castles: 0 }));
      let guard = 0;
      while (!g.isOver && guard++ < 1000) {
        const p = g.current;
        const mv = RoseAI.choose(g, rng, policies[p]);
        if (!mv) break;
        const ev = g.play(mv);
        for (const e of ev) {
          if (e.type === 'hero') m[e.player].heroes++;
          else if (e.type === 'draw') { m[e.player].draws++; if (e.market !== undefined) m[e.player].marketDraws++; }
          else if (e.type === 'pass') m[e.player].passes++;
        }
      }
      const s = g.scores();
      for (const i of [0, 1]) {
        m[i].finalScore = s[i].total; m[i].largest = s[i].largest; m[i].stones = s[i].stones;
        m[i].regions = RoseEngine.regions(g.board, i).length;
        m[i].castles = g.castles.filter(([r, c]) => g.board[r][c] === i).length;
      }
      return { winner: g.winner === undefined ? null : g.winner, scores: s.map((x) => x.total), metrics: m, turns: g.turn };
    },
    metricNames: {
      finalScore: ['최종 점수', '점'], largest: ['가장 큰 영토', '칸'], regions: ['영토 덩어리 수', '개'], stones: ['판 위 장미', '개'],
      heroes: ['영웅 사용', '번'], draws: ['카드 뽑기', '번'], marketDraws: ['시장에서 뽑기', '번'], passes: ['강제 패스', '번'],
      castles: ['차지한 성채', '칸'],
    },
  },
}; }

const variantKey = (v) => { const k = Object.keys(v).filter((x) => v[x]).sort(); return k.length ? k.join('+') : 'base'; };
const parseVariants = (s) => { const v = {}; if (s && s !== 'base') for (const k of String(s).split(/[+,]/)) if (k) v[k] = true; return v; };

/** a 정책과 b 정책을 같은 시드로 좌석을 바꿔 두 판씩 둔다. 반환: a 기준 승점 합(승 1, 무 0.5)과 기록 */
function pairedMatch(G, a, b, seeds, variants, collect) {
  let points = 0, games = 0, diff = 0;
  const seat = [[0, 0], [0, 0]]; // [a가 앉은 자리][0: 판 수, 1: a 승점]
  for (const s of seeds) {
    for (const aSeat of [0, 1]) {
      const pol = aSeat === 0 ? [a, b] : [b, a];
      const r = G.play(pol, s, variants);
      const pt = r.winner === null ? 0.5 : r.winner === aSeat ? 1 : 0;
      points += pt; games++; diff += r.scores[aSeat] - r.scores[1 - aSeat];
      seat[aSeat][0]++; seat[aSeat][1] += pt;
      if (collect) collect(r);
    }
  }
  return { points, games, rate: points / games, scoreDiff: diff / games, seat };
}

const TEMPLATES = {
  // 아줄
  floorW: ['바닥 감점을 훨씬 무겁게 보고 넘치는 타일을 피한다', '바닥 감점을 조금 감수하더라도 많이 가져온다'],
  adjW: ['벽에 이어 붙여 연쇄 점수를 내는 자리를 더 중시한다', '벽 인접 점수보다 다른 목표를 우선한다'],
  completeBonus: ['줄을 이번 라운드에 끝내는 수를 더 강하게 선호한다', '줄 완성을 서두르지 않는다'],
  partialPlaced: ['미완성 줄이라도 미리 채워 두는 것을 좋아한다', '미완성 줄에 조금씩 쌓는 수를 덜 둔다'],
  partialRemain: ['다 못 채울 긴 줄을 여는 것을 꺼린다', '긴 줄(4·5칸)을 일찍 여는 것을 두려워하지 않는다'],
  markerCost: ['가운데에서 먼저 가져가 시작 마커를 받는 것을 피한다', '시작 마커(다음 라운드 선)를 적극적으로 가져간다'],
  rowBonusW: ['가로줄을 채워 가로 보너스(+2)를 노린다', '가로줄 보너스는 신경 쓰지 않는다'],
  colBonusW: ['세로줄을 쌓아 세로 보너스(+7)를 노린다', '세로줄 보너스를 쫓지 않는다'],
  colorBonusW: ['같은 색을 모아 한 색 보너스(+10)를 노린다', '한 색 보너스를 쫓지 않는다'],
  reserveValue: ['예비 칸에 타일을 아껴 두는 것을 적극 활용한다', '예비 칸을 거의 쓰지 않는다'],
  forecastW: ['공개된 다음 라운드 공장을 보고 미리 줄을 준비한다', '예보된 공장에 기대지 않는다'],
  denyW: ['상대가 줄을 끝내는 데 필요한 색을 먼저 가로챈다', '상대 견제보다 내 판을 채우는 데 집중한다'],
  // 장미전쟁
  heroCost: ['영웅 카드를 아끼고 결정적인 순간에만 쓴다', '영웅 카드를 일찍, 자주 쓴다'],
  drawCost: ['카드 뽑기로 차례를 쓰는 것을 꺼린다', '손패를 채우는 뽑기를 아끼지 않는다'],
  lookahead: ['상대의 최선 응수를 끝까지 계산한다', '상대 응수보다 지금 당장의 이득을 본다'],
  largestW: ['가장 큰 영토 하나를 키우는 데 집중한다', '큰 영토 하나보다 여러 곳에 고르게 심는다'],
  mobilityW: ['다음에 둘 수 있는 카드가 많도록 손패를 관리한다', '손패의 유연성보다 지금 점수를 본다'],
  oppMobilityW: ['왕관을 상대가 둘 곳이 적은 자리로 보낸다', '상대의 선택지를 줄이는 데는 신경 쓰지 않는다'],
};

// 받침이 있으면 '이', 없으면 '가'
const iga = (w) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '이' : '가'; };
const pct = (x) => (x * 100).toFixed(1) + '%';

function buildInsights(G, r) {
  const T = { ...TEMPLATES, ...(G.templates || {}) };
  const out = [];
  const h = r.holdout;
  const verdictText = {
    improved: `학습된 AI가 기본 AI를 확실히 이긴다: 승률 ${pct(h.winRate)} (95% 신뢰구간 ${pct(h.ci95[0])}–${pct(h.ci95[1])}, ${h.games}판).`,
    'slightly-better': `학습된 AI가 기본 AI보다 조금 낫다: 승률 ${pct(h.winRate)} (95% 신뢰구간 ${pct(h.ci95[0])}–${pct(h.ci95[1])}, ${h.games}판).`,
    inconclusive: `판정 보류: 승률 ${pct(h.winRate)}인데 신뢰구간(${pct(h.ci95[0])}–${pct(h.ci95[1])})이 50%를 포함해 기본 AI와 차이를 말할 수 없다.`,
    worse: `학습이 실패했다: 기본 AI가 더 강하다(승률 ${pct(h.winRate)}). 세대 수나 대국 수를 늘려야 한다.`,
  };
  out.push(verdictText[h.verdict]);

  // 1) 학습이 고른 방향(가중치 변화) — 범위 대비 8% 이상 움직인 것 중 큰 순서 3개
  if (h.verdict === 'improved' || h.verdict === 'slightly-better') {
    const moves = r.params.trained.map((k) => {
      const [lo, hi] = G.bounds[k];
      return { k, rel: (r.learned[k] - r.baseline[k]) / (hi - lo) };
    }).filter((x) => Math.abs(x.rel) >= 0.08 && T[x.k]).sort((a, b) => Math.abs(b.rel) - Math.abs(a.rel)).slice(0, 3);
    for (const m of moves) out.push(`이기는 쪽으로 진화한 AI는 ${T[m.k][m.rel > 0 ? 0 : 1]}. (${m.k}: ${r.baseline[m.k]} → ${r.learned[m.k]})`);
  }

  // 2) 이긴 쪽 vs 진 쪽 지표 차이 — 상대 차이가 큰 순서 3개(최종 점수 제외)
  const M = r.metrics;
  if (M.decidedGames >= 50) {
    const diffs = Object.keys(G.metricNames).filter((k) => k !== 'finalScore').map((k) => {
      const w = M.winner[k], l = M.loser[k];
      return { k, w, l, rel: (w - l) / Math.max(Math.abs(l), Math.abs(w), 0.5) };
    }).filter((x) => Math.abs(x.rel) >= 0.1 && Math.abs(x.w - x.l) >= 0.05).sort((a, b) => Math.abs(b.rel) - Math.abs(a.rel)).slice(0, 3);
    for (const d of diffs) {
      const [label, unit] = G.metricNames[d.k];
      const more = d.k === 'floorPenalty' ? d.w < d.l : d.w > d.l; // 바닥 감점은 음수: 작을수록 많이 잃음
      const amount = Math.abs(d.w - d.l).toFixed(1);
      const tail = `(승패가 갈린 ${M.decidedGames}판 기준, 상관관계)`;
      if (d.k === 'floorPenalty') out.push(`이긴 쪽은 진 쪽보다 바닥 감점으로 평균 ${amount}점 ${more ? '더 많이' : '덜'} 잃었다 ${tail}.`);
      else out.push(`이긴 쪽은 진 쪽보다 ${label}${iga(label)} 평균 ${amount}${unit} ${more ? '많았다' : '적었다'} ${tail}.`);
    }
  }

  // 3) 선후공 공정성
  const fs = h.firstSeatWinShare;
  if (typeof G.seatSentence === 'function') { const s = G.seatSentence(h); if (s) out.push(s); } // 4인 게임 등 좌석 의미가 다른 게임
  else if (Math.abs(fs - 0.5) >= 0.05) out.push(`선 플레이어가 이긴 비율이 ${pct(fs)}로 ${fs > 0.5 ? '선공이 유리' : '후공이 유리'}하다.`);
  return out;
}

function train(opts, GAMES, onProgress) {
  const G = GAMES[opts.game];
  if (!G) throw new Error('unknown game ' + opts.game);
  const variants = opts.variants || {};
  const key = variantKey(variants);
  const gens = opts.gens ?? 20, pop = opts.pop ?? 16, nSeeds = opts.seeds ?? 40, holdoutPairs = opts.holdout ?? 500;
  const rng = mulberry32((opts.seed ?? 1) * 7919 + 17);
  const log = opts.quiet ? () => {} : (...a) => console.log(...a);
  const t0 = Date.now();

  // 이 변형에서 의미 있는 가중치만 학습한다(나머지는 기본값 고정)
  const names = Object.keys(G.defaults).filter((k) => !G.needs[k] || variants[G.needs[k]]);
  const clamp = (k, x) => Math.min(G.bounds[k][1], Math.max(G.bounds[k][0], x));
  let mean = Object.fromEntries(names.map((k) => [k, G.defaults[k]]));
  let std = Object.fromEntries(names.map((k) => [k, (G.bounds[k][1] - G.bounds[k][0]) / 6]));
  const minStd = Object.fromEntries(names.map((k) => [k, (G.bounds[k][1] - G.bounds[k][0]) / 60]));
  const full = (w) => ({ ...G.defaults, ...w });

  const baseline = { ...G.defaults };
  let champion = baseline;
  const history = [];
  let seedCursor = 1000; // 학습 시드: 1000부터, 홀드아웃: 10,000,000부터

  for (let gen = 1; gen <= gens; gen++) {
    const seeds = Array.from({ length: nSeeds }, () => seedCursor++);
    const cands = [{ ...mean }];
    while (cands.length < pop) cands.push(Object.fromEntries(names.map((k) => [k, clamp(k, mean[k] + std[k] * gauss(rng))])));
    // 같은 시드로 모든 후보를 평가(공통 난수) — 상대: 기본 AI + 직전 세대 챔피언
    const scored = cands.map((w) => {
      const a = pairedMatch(G, full(w), baseline, seeds, variants);
      const b = champion === baseline ? a : pairedMatch(G, full(w), champion, seeds, variants);
      return { w, fit: (a.rate + b.rate) / 2 + 0.002 * (a.scoreDiff + b.scoreDiff) / 2, vsBase: a.rate };
    }).sort((x, y) => y.fit - x.fit);
    const elite = scored.slice(0, Math.max(2, Math.round(pop / 4)));
    const alpha = 0.7;
    for (const k of names) {
      const m = elite.reduce((s, e) => s + e.w[k], 0) / elite.length;
      const v = elite.reduce((s, e) => s + (e.w[k] - m) ** 2, 0) / elite.length;
      mean[k] = alpha * m + (1 - alpha) * mean[k];
      std[k] = Math.max(minStd[k], alpha * Math.sqrt(v) + (1 - alpha) * std[k]);
    }
    champion = full(mean);
    const meanFit = scored.reduce((s, e) => s + e.fit, 0) / scored.length;
    history.push({ gen, best: +scored[0].fit.toFixed(4), meanFit: +meanFit.toFixed(4), bestVsBase: +scored[0].vsBase.toFixed(4), weights: roundW(mean) });
    if (onProgress) onProgress({ gen, gens, best: scored[0].fit, meanFit, weights: roundW(mean), elapsedSec: (Date.now() - t0) / 1000 });
    log(`[${opts.game}/${key}] 세대 ${gen}/${gens}  최고 ${(scored[0].fit * 100).toFixed(1)}%  평균 ${(meanFit * 100).toFixed(1)}%  (${((Date.now() - t0) / 1000).toFixed(0)}초)`);
  }

  // 홀드아웃 검증: 학습된 평균 가중치 vs 기본 AI, 좌석 교환 짝대국
  const learned = full(mean);
  const holdSeeds = Array.from({ length: holdoutPairs }, (_, i) => 10_000_000 + i);
  const rec = [];
  const h = pairedMatch(G, learned, baseline, holdSeeds, variants, (r) => rec.push(r));
  const [lo, hi] = wilson(h.rate, h.games);
  const verdict = h.rate >= 0.55 && lo > 0.5 ? 'improved' : hi < 0.5 ? 'worse' : lo > 0.5 ? 'slightly-better' : 'inconclusive';

  // 이긴 쪽 vs 진 쪽 지표(무승부 제외)
  const mkeys = Object.keys(G.metricNames);
  const acc = { win: Object.fromEntries(mkeys.map((k) => [k, 0])), lose: Object.fromEntries(mkeys.map((k) => [k, 0])), n: 0 };
  let firstSeatWins = 0, decided = 0;
  for (const r of rec) {
    if (r.winner === null) continue;
    acc.n++; decided++; if (r.winner === 0) firstSeatWins++;
    for (const k of mkeys) { acc.win[k] += r.metrics[r.winner][k]; acc.lose[k] += r.metrics[1 - r.winner][k]; }
  }
  for (const k of mkeys) { acc.win[k] = +(acc.win[k] / (acc.n || 1)).toFixed(3); acc.lose[k] = +(acc.lose[k] / (acc.n || 1)).toFixed(3); }

  const result = {
    game: opts.game, gameName: G.name, variants, variantKey: key, algorithm: 'CEM self-play',
    params: { gens, pop, seedsPerGen: nSeeds, holdoutPairs, seed: opts.seed ?? 1, trained: names },
    baseline: roundW(baseline), learned: roundW(learned), history,
    holdout: {
      games: h.games, winRate: +h.rate.toFixed(4), ci95: [+lo.toFixed(4), +hi.toFixed(4)], scoreDiff: +h.scoreDiff.toFixed(2),
      seatWinRate: h.seat.map(([n, p]) => +(p / (n || 1)).toFixed(4)), firstSeatWinShare: +(firstSeatWins / (decided || 1)).toFixed(4), verdict,
    },
    metrics: { winner: acc.win, loser: acc.lose, decidedGames: acc.n },
    elapsedSec: Math.round((Date.now() - t0) / 1000),
    createdAt: new Date().toISOString(),
  };
  result.insights = buildInsights(G, result);
  return result;
}

function roundW(w) { return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, +(+v).toFixed(3)])); }


  const api = { makeGames, registerGame, train, buildInsights, variantKey, parseVariants, pairedMatch, wilson, mulberry32, gauss };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.StrategyLab = api;
}(typeof self !== 'undefined' ? self : this));
