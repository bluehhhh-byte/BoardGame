(function(root) {
  'use strict';

  const AzulEngine = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.AzulEngine;

  const { FLOOR_PENALTY, scoreTilePlacement } = AzulEngine;

  function choose(game, rng) {
    const legalMoves = game.legalMoves();
    if (legalMoves.length === 0) return null;

    const me = game.current, P = game.players[me];
    // 이 수를 두면 바닥에 떨어질 칸들의 감점 합(이미 놓인 바닥 뒤부터)
    const floorCost = (extra) => {
      let c = 0;
      for (let k = 0; k < extra; k++) { const pos = P.floor.length + k; if (pos < FLOOR_PENALTY.length) c += FLOOR_PENALTY[pos]; }
      return c;
    };
    const evaluateMove = (move) => {
      const pool = move.source === 'center' ? game.center : game.factories[move.source];
      const n = pool.filter((t) => t === move.color).length;
      const marker = move.source === 'center' && game.markerInCenter ? 1 : 0;
      let score = 0;
      if (move.line === 'floor') return floorCost(n + marker) - 20; // 다른 수가 없을 때만
      const r = move.line, L = P.lines[r];
      const room = r + 1 - L.count, placed = Math.min(room, n), over = n - placed;
      score += floorCost(over + marker);
      if (L.count + placed === r + 1) {
        // 줄 완성: 벽에 놓을 때 얻을 인접 점수 + 완성 보너스
        const col = AzulEngine.wallCol(r, move.color);
        const wallCopy = P.wall.map((row) => row.slice());
        wallCopy[r][col] = true;
        score += scoreTilePlacement(wallCopy, r, col) + 2;
      } else {
        // 미완성: 채운 비율만큼 소폭 가산, 남은 칸이 많을수록 감점
        score += placed * 0.6 - (r + 1 - L.count - placed) * 0.3;
      }
      if (marker) score -= 0.5; // 다음 라운드 선은 약간의 가치가 있지만 감점이 크다
      return score;
    };

    let bestMove = null;
    let bestScore = -Infinity;

    for (const move of legalMoves) {
      const score = evaluateMove(move);
      if (score > bestScore || (score === bestScore && rng() > 0.5)) {
        bestScore = score;
        bestMove = move;
      }
    }

    return bestMove;
  }

  const api = { choose };
  if (typeof module !== 'undefined' && module.exports) module.exports = { AzulAI: api };
  root.AzulAI = api;
}(typeof self !== 'undefined' ? self : this));
