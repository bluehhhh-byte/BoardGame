/* 전략 연구소 어댑터 — #14 군도 쟁탈 (Isle Claim)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 */
(function (root) {
  'use strict';

  const files = ['isle/js/engine.js', 'isle/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('isle', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const IsleEngine = (deps && deps.IsleEngine) || (root && root.IsleEngine) || (isNode ? require('../../isle/js/engine.js') : null);
      const rawAI = (deps && deps.IsleAI) || (root && root.IsleAI) || (isNode ? require('../../isle/js/ai.js') : null);
      const IsleAI = rawAI && rawAI.IsleAI ? rawAI.IsleAI : rawAI;
      if (!IsleEngine || !IsleAI) return null;

      const { IsleGame, EDGES } = IsleEngine;
      const bounds = Object.fromEntries(IsleAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      return {
        name: '군도 쟁탈',
        variants: [],
        defaults: IsleAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 25, pop: 24, seeds: 120, holdout: 1000 },
        play(policies, seed) {
          const g = new IsleGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const m = [0, 1].map(() => ({
            finalScore: 0,
            islands: 0,
            completed: 0,
            pearls: 0,
            extraTurns: 0,
            ties: 0,
            doubleClaims: 0,
            innerMoves: 0,
            avgInnerTile: 0,
          }));
          const innerSum = [0, 0];

          let guard = 0;
          while (!g.isOver && guard++ < 100) {
            const p = g.current;
            const mv = IsleAI.choose(g, rng, policies[p]);
            if (!mv) break;
            const ev = g.play(mv);
            let claimsInMove = 0;
            for (const e of ev) {
              if (e.type === 'place') {
                if (EDGES[e.edge].islands.length === 2) {
                  m[e.player].innerMoves++;
                  innerSum[e.player] += e.v;
                }
              } else if (e.type === 'claim') {
                claimsInMove++;
                m[e.completer].completed++;
                if (e.owner === 2) m[e.completer].ties++;
              } else if (e.type === 'extra') {
                m[e.player].extraTurns++;
              }
            }
            if (claimsInMove >= 2) m[p].doubleClaims++;
          }

          const sc = g.scores();
          for (const i of [0, 1]) {
            m[i].islands = sc[i].islands;
            m[i].pearls = sc[i].pearls;
            m[i].finalScore = sc[i].total;
            m[i].avgInnerTile = m[i].innerMoves ? +(innerSum[i] / m[i].innerMoves).toFixed(3) : 0;
          }

          return {
            winner: g.winner === undefined ? null : g.winner,
            scores: [sc[0].total, sc[1].total],
            metrics: m,
            turns: g.turn,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          islands: ['차지한 섬', '개'],
          completed: ['완성한 섬', '개'],
          pearls: ['진주', '개'],
          extraTurns: ['등대 추가 차례', '번'],
          ties: ['무주도', '개'],
          doubleClaims: ['동시 결판', '번'],
          innerMoves: ['안쪽 해협 착수', '번'],
          avgInnerTile: ['안쪽 해협 평균 깃발', '점'],
        },
        templates: {
          claimW: ['섬 자체의 점유 승부를 더 무겁게 평가한다', '섬 점유보다 보너스와 흐름 선점에 비중을 둔다'],
          pearlW: ['진주 보너스(+1점) 섬을 최우선으로 노린다', '진주 보너스보다 섬 지배력과 위치 싸움에 집중한다'],
          lightW: ['등대 추가 차례를 적극적으로 챙겨 템포를 잡는다', '등대 추가 차례보다 즉각적인 섬 점유와 진주를 우선한다'],
          chainW: ['등대 추가 차례로 바로 이어지는 연쇄 완성을 강하게 노린다', '연쇄 콤보보다 단일 수의 안정적인 이득을 택한다'],
          giveawayW: ['섬의 마지막 해협을 남겨 상대에게 완성 기회를 주는 수를 엄격히 피한다', '마지막 해협 양보 위험을 일부 감수하고서라도 유리한 자리를 선점한다'],
          leadW: ['아직 결판나지 않은 섬에서 미리 숫자 합 우위를 쌓는 수를 선호한다', '미결 섬의 사전 우위보다 완성 타이밍과 보너스 싸움에 집중한다'],
          sharedW: ['두 섬에 동시에 계산되는 안쪽 공유 해협을 적극 활용한다', '안쪽 해협에 집착하기보다 필요한 바깥 해협도 유연하게 채운다'],
          saveBigW: ['큰 깃발 타일을 아껴 두고 과투자를 줄이며 결정적 순간에 쓴다', '큰 깃발 타일을 초반부터 과감하게 투입해 주도권을 잡는다'],
          tieAvoidW: ['동점 무주도를 피하고 확실한 섬 점유를 우선한다', '상대가 가져갈 섬을 동점 무주도로 막아 견제하는 수를 적극 쓴다'],
          bonusFocusW: ['진주와 등대가 놓인 보너스 섬 주변 세력 다툼에 집중한다', '보너스 유무와 무관하게 판 전체의 섬을 고르게 공략한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.isle = adapter;
}(typeof self !== 'undefined' ? self : this));
