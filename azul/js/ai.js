(function(root) {
  'use strict';

  const AzulEngine = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.AzulEngine;

  const { FLOOR_PENALTY, scoreTilePlacement, wallCol } = AzulEngine;

  /**
   * 평가 가중치. 기본값은 사람이 손으로 정한 원래 AI와 똑같이 둔다.
   * 전략 연구소(strategy-lab)가 자기대국으로 이 값을 조정한다.
   */
  const DEFAULT_WEIGHTS = {
    floorW: 1,          // 바닥 감점 민감도
    adjW: 1,            // 벽에 붙일 때 즉시 점수 가중
    completeBonus: 2,   // 줄을 완성하는 수에 주는 추가 가치
    partialPlaced: 0.6, // 미완성 줄에 타일 1개당 가치
    partialRemain: 0.3, // 미완성 줄에 남는 빈칸 1개당 비용
    markerCost: 0.5,    // 시작 마커를 가져가는 비용(바닥 감점과 별도)
    rowBonusW: 0,       // 이미 많이 찬 가로줄을 채우는 가치(가로줄 보너스 +2 지향)
    colBonusW: 0,       // 이미 많이 찬 세로줄을 채우는 가치(세로줄 보너스 +7 지향)
    colorBonusW: 0,     // 이미 많이 놓인 색을 더 놓는 가치(한 색 5개 +10 지향)
    reserveValue: 0.5,  // [예비 칸] 타일 1개를 아껴 두는 가치
    forecastW: 0,       // [공방 예보] 미완성 줄 색이 예보 공장에 있으면 주는 가치
    denyW: 0,           // 다음 상대가 줄을 완성하는 데 필요한 색을 가로채는 가치(견제)
  };
  const FEATURES = Object.keys(DEFAULT_WEIGHTS);

  function choose(game, rng, weights) {
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;
    const legalMoves = game.legalMoves();
    if (legalMoves.length === 0) return null;

    const me = game.current, P = game.players[me];
    const free = !!(game.variants && game.variants.freeWall);
    const forecast = (game.variants && game.variants.forecast && game.nextFactory) || [];
    // 이 수를 두면 바닥에 떨어질 칸들의 감점 합(이미 놓인 바닥 뒤부터)
    const floorCost = (extra) => {
      let c = 0;
      for (let k = 0; k < extra; k++) { const pos = P.floor.length + k; if (pos < FLOOR_PENALTY.length) c += FLOOR_PENALTY[pos]; }
      return c * W.floorW;
    };
    const wallColorCount = (color) => {
      let n = 0;
      for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
        if (!P.wall[r][c]) continue;
        const wc = free ? P.wallColor[r][c] : (c - r + 5) % 5;
        if (wc === color) n++;
      }
      return n;
    };
    const evaluateMove = (move) => {
      let n, marker = 0;
      if (move.source === 'reserve') n = 1;
      else {
        const pool = move.source === 'center' ? game.center : game.factories[move.source];
        n = pool.filter((t) => t === move.color).length;
        marker = move.source === 'center' && game.markerInCenter ? 1 : 0;
      }
      let score = 0;
      if (move.reserve) { n -= 1; score += W.reserveValue; }
      if (move.line === 'floor') return score + floorCost(n + marker) - 20; // 다른 수가 없을 때만
      const r = move.line, L = P.lines[r];
      const room = r + 1 - L.count, placed = Math.min(room, n), over = n - placed;
      score += floorCost(over + marker);
      if (L.count + placed === r + 1) {
        // 줄 완성: 벽에 놓을 때 얻을 인접 점수 + 완성 보너스 + 보너스 지향
        const col = move.col !== undefined ? move.col : wallCol(r, move.color);
        const wallCopy = P.wall.map((row) => row.slice());
        wallCopy[r][col] = true;
        score += scoreTilePlacement(wallCopy, r, col) * W.adjW + W.completeBonus;
        let rowN = 0, colN = 0;
        for (let k = 0; k < 5; k++) { if (P.wall[r][k]) rowN++; if (P.wall[k][col]) colN++; }
        score += W.rowBonusW * rowN / 4 + W.colBonusW * colN / 4;
        if (W.colorBonusW) score += W.colorBonusW * wallColorCount(move.color) / 4;
      } else {
        // 미완성: 채운 비율만큼 소폭 가산, 남은 칸이 많을수록 감점
        const left = r + 1 - L.count - placed;
        score += placed * W.partialPlaced - left * W.partialRemain;
        if (forecast.length && W.forecastW) score += W.forecastW * Math.min(left, forecast.filter((t) => t === move.color).length) / 4;
      }
      if (marker) score -= W.markerCost; // 다음 라운드 선은 약간의 가치가 있지만 감점이 크다
      if (W.denyW && move.source !== 'reserve') {
        // 다음 차례 상대의 미완성 줄 중 이 색으로 채울 수 있는 칸 수(가져가면 상대가 못 쓴다)
        const O = game.players[(me + 1) % game.numPlayers];
        let need = 0;
        O.lines.forEach((L2, r2) => { if (L2.color === move.color && L2.count < r2 + 1) need += r2 + 1 - L2.count; });
        score += W.denyW * Math.min(need, n) / 4;
      }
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

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = { AzulAI: api };
  root.AzulAI = api;
}(typeof self !== 'undefined' ? self : this));
