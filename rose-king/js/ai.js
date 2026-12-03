(function(root) {
  'use strict';

  const RoseEngine = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.RoseEngine;

  /**
   * 평가 가중치. 기본값은 사람이 손으로 정한 원래 AI와 똑같이 둔다.
   * 전략 연구소(strategy-lab)가 자기대국으로 이 값을 조정한다.
   */
  const DEFAULT_WEIGHTS = {
    heroCost: 15,       // 영웅 카드 1장을 쓰는 비용(점수 단위)
    drawCost: 2,        // 카드를 뽑느라 장미를 못 심는 비용
    lookahead: 1,       // 0 = 내 수만 봄, 1 = 상대의 최선 응수까지 봄
    largestW: 0,        // 가장 큰 영토 크기 차이의 가치
    mobilityW: 0,       // 내가 다음에 둘 수 있는 수(손패 품질)의 가치
    oppMobilityW: 0,    // 상대가 다음에 둘 수 있는 수를 줄이는 가치
  };
  const FEATURES = Object.keys(DEFAULT_WEIGHTS);

  function choose(game, rng, weights) {
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;
    const legalMoves = game.legalMoves();
    if (legalMoves.length === 0) return null;

    const me = game.current;
    let bestMove = null;
    let bestValue = -Infinity;

    const placing = (g, p) => { let n = 0; for (const m of g.legalMoves(p)) if (m.type !== 'draw') n++; return n; };
    const diff = (g) => {
      const s = g.scores();
      let v = s[me].total - s[1 - me].total;
      if (W.largestW) v += W.largestW * (s[me].largest - s[1 - me].largest);
      return v;
    };
    const cost = (m) => (m.type === 'hero' ? W.heroCost : m.type === 'draw' ? W.drawCost : 0);

    for (const move of legalMoves) {
      const clone = game.clone();
      clone.play(move);
      const now = diff(clone);
      let value = now;
      // 상대가 바로 이어서 둔다면, 상대에게 가장 좋은 응수(상대 기준 탐욕)를 한 수 더 본다
      if (W.lookahead > 0 && !clone.isOver && clone.current !== me) {
        let worst = Infinity;
        for (const reply of clone.legalMoves()) {
          const c2 = clone.clone(); c2.play(reply);
          const v = diff(c2) + cost(reply);
          if (v < worst) worst = v;
        }
        if (worst !== Infinity) value = W.lookahead * worst + (1 - W.lookahead) * now;
      }
      if (!clone.isOver && (W.mobilityW || W.oppMobilityW)) {
        value += W.mobilityW * placing(clone, me) - W.oppMobilityW * placing(clone, 1 - me);
      }
      value -= cost(move);
      if (value > bestValue || (value === bestValue && rng() > 0.5)) {
        bestValue = value;
        bestMove = move;
      }
    }

    return bestMove;
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = { RoseAI: api };
  root.RoseAI = api;
}(typeof self !== 'undefined' ? self : this));
