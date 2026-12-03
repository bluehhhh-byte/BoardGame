/**
 * Triad 적응형 상대(화면용). 상대의 직전 배분이 반복된다고 예측하고, 게임 복제로 2수 앞까지 보며
 * 평가 = 체력 차 + 0.8 × 남은 라운드 × 소득 차 + 0.2 × 이월 차 가 가장 큰 배분을 고른다.
 * 실험 스크립트 lab/experiments/triad-adaptive.mjs 와 같은 로직이다(TriadAI 계약·테스트에는 포함되지 않는 화면 전용 성향).
 * 전역 TriadAdaptive.choose(game, me, rng, { info: 'full' | 'coarse' }) → {a, d, i}
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TriadAdaptive = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const W = 0.8;

  const comps = (E) => { const out = []; for (let a = 0; a <= E; a++) for (let d = 0; d <= E - a; d++) out.push({ a, d, i: E - a - d }); return out; };
  const scale = (al, E) => {
    const t = al.a + al.d + al.i || 1;
    const a = Math.round(al.a / t * E), d = Math.min(E - a, Math.round(al.d / t * E));
    return { a, d, i: E - a - d };
  };
  function value(g, me) {
    if (g.isOver) return g.winner === me ? 1000 : g.winner === null ? 0 : -1000;
    const o = 1 - me, rem = g.opts.rounds - g.round + 1;
    return (g.players[me].hp - g.players[o].hp) + W * rem * (g.players[me].income - g.players[o].income) + 0.2 * (g.players[me].carry - g.players[o].carry);
  }
  // info: 'full'이면 상대의 직전 배분 숫자를, 'coarse'면 가장 큰 칸(들)만 본다(동률이면 동률 칸에 균등)
  function predict(g, o, info) {
    const h = g.history[g.history.length - 1];
    if (!h) return scale({ a: 1, d: 1, i: 1 }, g.effectiveIncome(o));
    let al = h.allocs[o];
    if (info === 'coarse') { const m = Math.max(al.a, al.d, al.i); al = { a: al.a === m ? 1 : 0, d: al.d === m ? 1 : 0, i: al.i === m ? 1 : 0 }; }
    return scale(al, g.effectiveIncome(o));
  }
  function choose(game, me, rng, opts) {
    const info = opts && opts.info === 'coarse' ? 'coarse' : 'full';
    const o = 1 - me, E = game.effectiveIncome(me), pred = predict(game, o, info);
    const order = (mine, theirs) => (me === 0 ? [mine, theirs] : [theirs, mine]);
    let best = -Infinity, pick = [];
    for (const c of comps(E)) {
      const g1 = game.clone(); g1.playRound(order(c, pred));
      let v;
      if (g1.isOver) v = value(g1, me);
      else {
        const pred2 = scale(pred, g1.effectiveIncome(o));
        v = -Infinity;
        for (const c2 of comps(g1.effectiveIncome(me))) { const g2 = g1.clone(); g2.playRound(order(c2, pred2)); v = Math.max(v, value(g2, me)); }
      }
      if (v > best + 1e-9) { best = v; pick = [c]; } else if (Math.abs(v - best) <= 1e-9) pick.push(c);
    }
    const r = typeof rng === 'function' ? rng() : Math.random();
    return pick[Math.floor(r * pick.length) % pick.length];
  }
  return { choose };
}));
