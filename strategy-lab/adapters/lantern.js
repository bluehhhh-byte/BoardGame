/* 전략 연구소 어댑터 — #12 등롱 잇기 (Lantern Lines)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 */
(function (root) {
  'use strict';

  const files = ['lantern/js/engine.js', 'lantern/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('lantern', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const LanternEngine = (deps && deps.LanternEngine) || (root && root.LanternEngine) || (isNode ? require('../../lantern/js/engine.js') : null);
      const rawAI = (deps && deps.LanternAI) || (root && root.LanternAI) || (isNode ? require('../../lantern/js/ai.js') : null);
      const LanternAI = rawAI && rawAI.LanternAI ? rawAI.LanternAI : rawAI;
      if (!LanternEngine || !LanternAI) return null;

      const { LanternGame, cellIndex } = LanternEngine;
      const CENTER = cellIndex(0, 0);
      const bounds = Object.fromEntries(LanternAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      return {
        name: '등롱 잇기',
        variants: [],
        defaults: LanternAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 25, pop: 24, seeds: 120, holdout: 1000 },
        play(policies, seed) {
          const g = new LanternGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const m = [0, 1].map(() => ({
            finalScore: 0,
            longest: 0,
            cells: 0,
            covers: 0,
            oppCovers: 0,
            center: 0,
            avgBright: 0,
            highCards: 0,
          }));
          const sumPlayed = [0, 0];
          const countPlayed = [0, 0];

          let guard = 0;
          while (!g.isOver && guard++ < 200) {
            const p = g.current;
            const mv = LanternAI.choose(g, rng, policies[p]);
            if (!mv) break;
            const ev = g.play(mv);
            for (const e of ev) {
              if (e.type === 'place') {
                sumPlayed[e.player] += e.v;
                countPlayed[e.player]++;
                if (e.v >= 7) m[e.player].highCards++;
                if (e.covered) {
                  m[e.player].covers++;
                  if (e.covered.p !== e.player) m[e.player].oppCovers++;
                }
              }
            }
            const centerTop = g.board[CENTER];
            if (centerTop) m[centerTop.p].center++;
          }

          const s = g.scores();
          for (const i of [0, 1]) {
            m[i].longest = s[i].longest;
            m[i].cells = s[i].cells;
            m[i].avgBright = countPlayed[i] ? +(sumPlayed[i] / countPlayed[i]).toFixed(3) : 0;
            m[i].finalScore = s[i].longest * 10 + s[i].cells;
          }

          return {
            winner: g.winner === undefined ? null : g.winner,
            scores: [m[0].finalScore, m[1].finalScore],
            metrics: m,
            turns: g.turn,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          longest: ['가장 긴 줄', '칸'],
          cells: ['판 위 등롱', '개'],
          covers: ['덮기 횟수', '번'],
          oppCovers: ['상대 등롱 덮기', '번'],
          center: ['가운데 점유', '턴'],
          avgBright: ['평균 낸 밝기', '점'],
          highCards: ['큰 카드(7~9) 사용', '장'],
        },
        templates: {
          myLine3: ['내 3줄 위협을 만드는 공격적인 수를 더 강하게 선호한다', '성급한 3줄 공격보다 판 전체 균형을 우선한다'],
          myLine2: ['여러 방향으로 2줄을 넓게 전개하는 수를 중시한다', '2줄 전개보다 즉각적인 위협과 차단에 집중한다'],
          oppThreat: ['상대의 3줄 위협을 최우선으로 차단한다', '상대 3줄에 덜 위축되고 역공 기회를 노린다'],
          oppLine2: ['상대의 2줄이 커지기 전에 미리 견제한다', '상대 2줄 견제보다 내 줄을 키우는 데 집중한다'],
          forkW: ['두 곳 이상에서 동시에 4줄을 노리는 양면 위협을 적극 만든다', '양면 위협보다 한 줄을 빠르게 밀어붙인다'],
          coverOpp: ['상대 등롱을 덮어 주도권을 뺏는 플레이를 즐긴다', '덮기보다 빈칸으로 영역을 넓히는 수를 선호한다'],
          cardSaveW: ['큰 밝기 카드를 아껴 두고 결정적 순간에 쓴다', '큰 밝기 카드를 초반부터 과감하게 투입한다'],
          securityW: ['상대가 덮기 어려운 높은 밝기로 자리를 단단히 굳힌다', '덮일 위험을 감수하고서라도 빠른 전개를 택한다'],
          centerW: ['호수 가운데와 안쪽 칸을 장악하는 것을 중시한다', '가운데 집착보다 외곽 줄 잇기를 유연하게 노린다'],
          cellDiffW: ['판 위 내 등롱 수와 밝기 합 우위를 챙긴다', '칸 수보다 4줄 직선 완성에 더 집중한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.lantern = adapter;
}(typeof self !== 'undefined' ? self : this));
