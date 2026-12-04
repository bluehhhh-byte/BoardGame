/* 전략 연구소 어댑터 — #21 가로등 골목 (Gaslight Lane)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 */
(function (root) {
  'use strict';

  const files = ['gaslight/js/engine.js', 'gaslight/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('gaslight', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const GaslightEngine = (deps && deps.GaslightEngine) || (root && root.GaslightEngine) || (isNode ? require('../../gaslight/js/engine.js') : null);
      const rawAI = (deps && deps.GaslightAI) || (root && root.GaslightAI) || (isNode ? require('../../gaslight/js/ai.js') : null);
      const GaslightAI = rawAI && rawAI.GaslightAI ? rawAI.GaslightAI : rawAI;
      if (!GaslightEngine || !GaslightAI) return null;

      const { GaslightGame, PIECES, LAMPS } = GaslightEngine;
      const bounds = Object.fromEntries(GaslightAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      return {
        name: '가로등 골목',
        variants: [],
        defaults: GaslightAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 15, pop: 16, seeds: 35, holdout: 600 },
        play(policies, seed) {
          const g = new GaslightGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const m = [0, 1].map(() => ({
            finalScore: 0,
            group: 0,
            light: 0,
            placedCells: 0,
            piecesUsed: 0,
            lampsUsed: 0,
            grayCells: 0,
            oppColorLamps: 0,
            passes: 0,
          }));

          let guard = 0;
          while (!g.isOver && guard++ < 200) {
            const p = g.current;
            const mv = GaslightAI.choose(g, rng, policies[p]);
            if (!mv) break;
            if (mv.type === 'lamp') {
              if (g.colors[mv.cell] === 2) m[p].grayCells++;
              else if (g.colors[mv.cell] === 1 - p) m[p].oppColorLamps++;
            }
            const ev = g.play(mv);
            for (let i = 0; i < ev.length; i++) {
              const e = ev[i];
              if (e.type === 'piece') {
                m[e.player].piecesUsed++;
                for (let k = 0; k < e.cells.length; k++) {
                  if (g.colors[e.cells[k]] === 2) m[e.player].grayCells++;
                }
              } else if (e.type === 'pass') {
                m[e.player].passes++;
              }
            }
          }

          const d0 = g.detail(0);
          const d1 = g.detail(1);
          const ds = [d0, d1];
          for (const i of [0, 1]) {
            m[i].finalScore = ds[i].total;
            m[i].group = ds[i].group;
            m[i].light = ds[i].light;
            m[i].lampsUsed = LAMPS - g.lamps[i];
            let cells = 0;
            for (let k = 0; k < PIECES.length; k++) {
              if (g.used[i][k]) cells += PIECES[k].length;
            }
            m[i].placedCells = cells;
          }

          return {
            winner: g.winner === undefined ? null : g.winner,
            scores: [d0.total, d1.total],
            metrics: m,
            turns: g.turn,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          group: ['덩어리', '칸'],
          light: ['불빛', '점'],
          placedCells: ['쓴 조각 칸', '칸'],
          piecesUsed: ['쓴 조각', '개'],
          lampsUsed: ['가로등 사용', '개'],
          grayCells: ['회색 칸 차지', '칸'],
          oppColorLamps: ['상대 칸 가로등', '개'],
          passes: ['쉼', '번'],
        },
        templates: {
          groupW: ['가장 큰 건물 덩어리를 크게 이어 붙이는 확장에 무게를 둔다', '단일 덩어리 크기보다 불빛 점수와 자리 선점을 유연하게 챙긴다'],
          lightW: ['가로등과 맞닿는 불빛 점수를 적극적으로 끌어올리는 운영을 선호한다', '불빛에 집착하기보다 튼튼한 건물 덩어리 확장을 우선한다'],
          oppLightDenyW: ['상대 건물에 불빛을 주거나 상대가 가로등 옆에 쉽게 짓지 못하도록 철저히 막는다', '상대에게 약간의 불빛을 허용하더라도 내 점수가 크게 오르는 가로등을 과감히 세운다'],
          grayW: ['양쪽 모두 쓸 수 있는 회색 포석 칸을 먼저 차지하는 자리 싸움을 중시한다', '회색 공용 칸 경쟁보다 내 색 골목에 안정적으로 덩어리를 키우는 편을 택한다'],
          blockW: ['상대 덩어리 옆 회색 칸과 상대 색 가로등 자리로 상대 확장을 적극 견제한다', '상대 견제보다 내 건물 연결과 불빛 극대화에 집중한다'],
          connectW: ['넓게 트인 내 영역 안에서 주 덩어리와 가까이 이어질 수 있도록 포석을 짠다', '장기 연결 잠재력보다 당장 점수가 많이 오르는 실리적인 배치를 선호한다'],
          lampTimingW: ['가로등을 초중반에 아껴 두었다가 여러 조각을 한꺼번에 밝히는 타이밍을 노린다', '가로등을 일찍 세워 불빛 자리를 먼저 확보하고 건물들을 그 곁에 붙인다'],
          lampSetupW: ['미점등 건물들을 미래 가로등 후보 칸 주위로 모아 두는 사전 포석을 중시한다', '미래 가로등 자리를 미리 설계하기보다 현재 판에서 가장 확실한 수에 집중한다'],
          bigFirstW: ['배치하기 까다로운 4칸 큰 조각을 먼저 놓고 1~2칸 작은 조각은 틈새용으로 아낀다', '조각 크기에 얽매이지 않고 상황에 맞는 작은 조각도 이른 시점에 유연하게 쓴다'],
          packW: ['죽은 1칸 구멍을 남기지 않고 촘촘히 채워 쓴 조각 칸 수까지 꼼꼼히 관리한다', '빈틈 관리나 타이브레이커보다 큰 덩어리와 불빛 한 방에 집중한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.gaslight = adapter;
}(typeof self !== 'undefined' ? self : this));
