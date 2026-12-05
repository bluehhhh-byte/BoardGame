/* #24 쇼군 원정 모드 — AI 강도 1~4(무작위 수 섞기·가중치 흔들기)와 가문 성향(반 반영). 전역 ShogunTiers. */
(function (root) {
  'use strict';
  const AI = (typeof module !== 'undefined' && module.exports) ? require('./ai.js') : root.DaimyoAI;

  const TIERS = [
    // rand: 결정마다 이 확률로 무작위 합법 수(가중치 흔들기만으로는 실력이 거의 안 줄어서 — 1↔4도 51%, 2026-12-05 측정)
    // 이웃 단계 윗단계 우승 몫(4인 900판): 1→2 69%, 2→3 66%, 3→4 62%
    { tier: 1, name: '우직한 영주', noise: 0.4, rand: 0.6 },
    { tier: 2, name: '노련한 영주', noise: 0.25, rand: 0.35 },
    { tier: 3, name: '영리한 영주', noise: 0.1, rand: 0.15 },
    { tier: 4, name: '명장', noise: 0, rand: 0 }
  ];

  const CLAN_TRAITS = {
    '오다': { line: '천하포무 — 교토로 밀고 올라온다', mul: { expandW: 1.4, attackW: 1.3, regionW: 1.3 } },
    '다케다': { line: '바람처럼 친다 — 선봉령을 노린다', mul: { attackW: 1.5, vanguardW: 1.6, defenseW: 0.8 } },
    '우에스기': { line: '의를 지킨다 — 앞서가는 자를 친다', mul: { leaderTargetW: 1.8, defenseW: 1.2, expandW: 0.9 } },
    '모리': { line: '세 화살 — 금과 성을 쌓는다', mul: { goldW: 1.5, edictEconW: 1.5, castleW: 1.3 } },
    '시마즈': { line: '물러서지 않는다 — 들어오면 되친다', mul: { defenseW: 1.4, towerW: 1.3, frontierCastleW: 1.4 } },
    '도쿠가와': { line: '기다린다 — 막판에 뒤집는다', mul: { orderRiskW: 1.5, castleW: 1.3, scoreW: 1.2 } }
  };

  const TRAIT_SHARE = 0.5;

  const mulberry = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  const traitWeights = (clanName, rng, jitter = 0.1) => {
    const w = { ...AI.DEFAULT_WEIGHTS };
    if (CLAN_TRAITS[clanName]) {
      const mul = CLAN_TRAITS[clanName].mul;
      for (const k in mul) {
        w[k] *= 1 + (mul[k] - 1) * TRAIT_SHARE;
      }
    }
    if (jitter > 0) {
      for (const k of Object.keys(AI.DEFAULT_WEIGHTS)) {
        w[k] *= 1 + jitter * (2 * rng() - 1);
      }
    }
    return w;
  };

  const tierWeights = (base, tier, rng) => {
    const w = { ...base };
    const noise = TIERS[tier - 1].noise;
    if (noise > 0) {
      for (const k of Object.keys(AI.DEFAULT_WEIGHTS)) {
        w[k] *= 1 + noise * (2 * rng() - 1);
      }
    }
    if (tier === 1) {
      w.leaderTargetW = 0;
    }
    return w;
  };

  const chooseTiered = (game, rng, tier, weights) => {
    const q = TIERS[tier - 1].rand;
    if (q > 0 && rng() < q) {
      const m = AI.randomPlan(game, rng);
      if (m && m.type === 'plan') { let mc = 0; m.orders = m.orders.filter((o) => o.kind !== 'march' || (game.canMarch(o.prov, o.to) && ++mc <= game.marchLimit())); }
      if (m && (m.type !== 'plan' || !game.planErrors(game.current, m.orders).length)) return m;
    }
    return AI.choose(game, rng, weights);
  };

  const makeChooser = (game, opts) => {
    const rng = mulberry(opts.seed);
    const W = new Array(game.n).fill(null);
    for (let p = 0; p < game.n; p++) {
      if (opts.tiers[p] == null) continue;
      const base = opts.traits !== false ? traitWeights(game.clanName(p), rng) : { ...AI.DEFAULT_WEIGHTS };
      W[p] = tierWeights(base, opts.tiers[p], rng);
    }
    const chooser = (g) => chooseTiered(g, rng, opts.tiers[g.current], W[g.current]);
    chooser.weights = W;
    return chooser;
  };

  const api = { TIERS, CLAN_TRAITS, TRAIT_SHARE, mulberry, traitWeights, tierWeights, chooseTiered, makeChooser };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ShogunTiers = api;
}(typeof self !== 'undefined' ? self : this));
