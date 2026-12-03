(function(root) {
  'use strict';

  const RoseEngine = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.RoseEngine;

  const { RoseGame, SIZE, HEROES } = RoseEngine;

  const HERO_VALUE = 15;
  const DRAW_PENALTY = 2;

  function choose(game, rng) {
    const legalMoves = game.legalMoves();
    if (legalMoves.length === 0) return null;

    const me = game.current;
    let bestMove = null;
    let bestValue = -Infinity;

    const diff = (g) => { const s = g.scores(); return s[me].total - s[1 - me].total; };
    const cost = (m) => (m.type === 'hero' ? HERO_VALUE : m.type === 'draw' ? DRAW_PENALTY : 0);

    for (const move of legalMoves) {
      const clone = game.clone();
      clone.play(move);
      let value = diff(clone) - cost(move);
      // 상대가 바로 이어서 둔다면, 상대에게 가장 좋은 응수(상대 기준 탐욕)를 한 수 더 본다
      if (!clone.isOver && clone.current !== me) {
        let worst = Infinity;
        for (const reply of clone.legalMoves()) {
          const c2 = clone.clone(); c2.play(reply);
          const v = diff(c2) + cost(reply);
          if (v < worst) worst = v;
        }
        if (worst !== Infinity) value = worst - cost(move);
      }
      if (value > bestValue || (value === bestValue && rng() > 0.5)) {
        bestValue = value;
        bestMove = move;
      }
    }

    return bestMove;
  }

  const api = { choose };
  if (typeof module !== 'undefined' && module.exports) module.exports = { RoseAI: api };
  root.RoseAI = api;
}(typeof self !== 'undefined' ? self : this));
