/* 전략 연구소 어댑터 — #17 선인장 선반 (Cactus Shelf, 4인 동시 선택 게임)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 *
 * [4인 게임 승률 해석 메모]
 * - play(policies, seed)는 2정책 구조에 맞춰 policies[0](후보)이 시드로 회전하는 1좌석(seed % 4),
 *   policies[1](상대)이 나머지 3좌석을 맡는다.
 * - 따라서 단일 대국(1 vs 3)에서 상대와 동등한 정책의 기준 승률은 50%가 아니라 25%이다.
 * - 다만 core.js의 pairedMatch는 같은 시드에서 aSeat=0(1 vs 3, 기준 25%)과 aSeat=1(3 vs 1, 기준 75%)을
 *   짝지어 평균하므로, 합산 holdout.winRate = (p_1v3 + p_3v1) / 2의 동등 기준선은 50%가 된다.
 *   (holdout.seatWinRate[0]이 후보 1좌석 기준 1v3 승률[기준 25%], seatWinRate[1]이 후보 3좌석 기준 3v1 승률[기준 75%].)
 * - 마찬가지로 firstSeatWinShare는 '선공 유리'가 아니라 policies[0](1좌석 측)이 이긴 비율(~25%)을 뜻한다.
 */
(function (root) {
  'use strict';

  const files = ['cactus/js/engine.js', 'cactus/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('cactus', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const CactusEngine = (deps && deps.CactusEngine) || (root && root.CactusEngine) || (isNode ? require('../../cactus/js/engine.js') : null);
      const rawAI = (deps && deps.CactusAI) || (root && root.CactusAI) || (isNode ? require('../../cactus/js/ai.js') : null);
      const CactusAI = rawAI && rawAI.CactusAI ? rawAI.CactusAI : rawAI;
      if (!CactusEngine || !CactusAI) return null;

      const { CactusGame, PLAYERS } = CactusEngine;
      const bounds = Object.fromEntries(CactusAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      return {
        name: '선인장 선반',
        variants: [],
        defaults: CactusAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 25, pop: 24, seeds: 100, holdout: 1000 },
        play(policies, seed) {
          const g = new CactusGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const solo = (seed >>> 0) % PLAYERS;
          const seatPol = [0, 1, 2, 3].map((p) => (p === solo ? policies[0] : policies[1]));

          const seatM = [0, 1, 2, 3].map(() => ({
            finalScore: 0,
            takenThorns: 0,
            takes: 0,
            pearls: 0,
            rowChoices: 0,
            lowDumps: 0,
            overflows: 0,
            pileCards: 0,
          }));

          let guard = 0;
          while (!g.isOver && guard++ < 400) {
            const p = g.current;
            const mv = CactusAI.choose(g, rng, seatPol[p]);
            if (!mv) break;
            const isRowMove = mv.type === 'row';
            const ev = g.play(mv);
            let handledChosenTake = false;
            for (const e of ev) {
              if (e.type === 'take') {
                seatM[e.player].takes++;
                seatM[e.player].takenThorns += e.thorns;
                if (isRowMove && !handledChosenTake && e.player === p) {
                  handledChosenTake = true;
                  seatM[e.player].rowChoices++;
                  if (e.thorns <= 2) seatM[e.player].lowDumps++;
                } else {
                  seatM[e.player].overflows++;
                }
              }
            }
          }

          const sc = g.scores();
          for (let p = 0; p < PLAYERS; p++) {
            seatM[p].finalScore = sc[p];
            seatM[p].pearls = g.pearls[p];
            seatM[p].pileCards = g.piles[p].length;
          }

          const others = [0, 1, 2, 3].filter((p) => p !== solo);
          const m0 = seatM[solo];
          const m1 = {};
          for (const k of Object.keys(m0)) {
            m1[k] = (seatM[others[0]][k] + seatM[others[1]][k] + seatM[others[2]][k]) / 3;
          }

          const otherAvgScore = (sc[others[0]] + sc[others[1]] + sc[others[2]]) / 3;
          const winner = g.winner === null ? null : (g.winner === solo ? 0 : 1);

          return {
            winner,
            // core.js의 fit 보너스는 scores가 클수록 유리하다고 가정하므로 낮은 점수 우위를 부호 반전해 반영
            scores: [-sc[solo], -otherAvgScore],
            metrics: [m0, m1],
            rounds: g.round,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          takenThorns: ['떠안은 가시', '개'],
          takes: ['떠안은 횟수', '번'],
          pearls: ['진주', '개'],
          rowChoices: ['줄 고르기 횟수', '번'],
          lowDumps: ['낮은 카드 버리기', '번'],
          overflows: ['5번째 넘침', '번'],
          pileCards: ['떠안은 화분', '장'],
        },
        templates: {
          overflowW: ['5번째 넘침 위험이 큰 줄을 훨씬 강하게 피한다', '넘침 위험을 어느 정도 감수하더라도 간격·손패 운용을 우선한다'],
          needRowW: ['모든 줄보다 작은 카드로 줄을 떠안는 비용을 크게 경계한다', '싼 줄을 떠안더라도 손패 정리와 판면 초기화를 과감히 택한다'],
          tailW: ['딱 +1 꼬리 잇기로 진주(-1점)를 챙기는 수를 적극 노린다', '진주 보너스보다 안전한 줄 배치와 넘침 회피를 우선한다'],
          gapW: ['줄 끝과 미공개 간격이 좁고 예측 가능한 카드에 더 밀착한다', '간격이 다소 넓더라도 줄 길이와 가시 균형을 우선한다'],
          lenDangerW: ['이미 3~4장이 쌓인 긴 줄을 강하게 경계해 피한다', '긴 줄이라도 확률상 안전하면 과감히 붙인다'],
          lowDumpW: ['가시 1~2개짜리 싼 줄이 열렸을 때 낮은 카드를 적극적으로 털어낸다', '싼 줄이 보여도 당장 떠안지 않고 낮은 카드를 아껴 둔다'],
          highHoldW: ['초·중반에는 높은 카드를 아껴 두고 후반 유연성을 유지한다', '초반부터 높은 카드를 자유롭게 써서 당장 안전한 자리를 잡는다'],
          trapOppW: ['4번째 카드로 줄을 마감해 상대에게 넘침 함정을 적극적으로 판다', '상대 함정 유도보다 내 손패의 안전과 간격 관리에 집중한다'],
          oppAttractW: ['상대들이 짧은 줄 가까운 구간에 몰릴 가능성을 높게 추정해 보수적으로 둔다', '상대 카드 분포를 고르게 가정하고 좁은 틈도 과감히 노린다'],
          rowOppHurtW: ['줄을 고를 때 남은 공개 카드로 상대가 넘치도록 유도하는 선택을 중시한다', '줄을 고를 때 상대 견제보다 당장 내 가시를 최소화하는 데 집중한다'],
          rowBoardW: ['줄을 고른 뒤 다음 트릭 내 손패가 안전할지까지 꼼꼼히 계산한다', '다음 트릭 판면보다 지금 떠안는 가시 수에 집중한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.cactus = adapter;
}(typeof self !== 'undefined' ? self : this));
