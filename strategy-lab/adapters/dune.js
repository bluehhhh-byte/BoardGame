/* 전략 연구소 어댑터 — #20 사막 대상 (Dune Caravan)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 */
(function (root) {
  'use strict';

  const files = ['dune/js/engine.js', 'dune/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('dune', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const DuneEngine = (deps && deps.DuneEngine) || (root && root.DuneEngine) || (isNode ? require('../../dune/js/engine.js') : null);
      const rawAI = (deps && deps.DuneAI) || (root && root.DuneAI) || (isNode ? require('../../dune/js/ai.js') : null);
      const DuneAI = rawAI && rawAI.DuneAI ? rawAI.DuneAI : rawAI;
      if (!DuneEngine || !DuneAI) return null;

      const { DuneGame, CARDS } = DuneEngine;
      const bounds = Object.fromEntries(DuneAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));
      const COL_OF = [1, 2, 3, 0, 0, 0, 3, 2, 1, 0, 0, 0];
      const ROW_OF = [0, 0, 0, 1, 2, 3, 0, 0, 0, 3, 2, 1];

      /** 배치 mv가 상대의 이미 놓인 직교 대상과의 교차(가운데 카드)를 직접 끊었는지 판정 */
      function isCrossingBlock(g, p, mv) {
        if (!mv || mv.type !== 'place') return false;
        const opp = 1 - p;
        if (g.placed[opp] >= 3) return false;
        const colA = COL_OF[mv.a];
        const rowA = ROW_OF[mv.a];
        if (colA > 0) {
          for (let a = 0; a < 12; a++) {
            if (g.caravans[a] === opp && ROW_OF[a] > 0) {
              const ci = (ROW_OF[a] - 1) * 3 + (colA - 1);
              if (g.center[ci] !== null) return true;
            }
          }
        } else if (rowA > 0) {
          for (let a = 0; a < 12; a++) {
            if (g.caravans[a] === opp && COL_OF[a] > 0) {
              const ci = (rowA - 1) * 3 + (COL_OF[a] - 1);
              if (g.center[ci] !== null) return true;
            }
          }
        }
        return false;
      }

      function countCrossings(acts) {
        const cols = new Set();
        const rows = new Set();
        for (let i = 0; i < acts.length; i++) {
          const a = acts[i];
          if (COL_OF[a]) cols.add(COL_OF[a]);
          if (ROW_OF[a]) rows.add(ROW_OF[a]);
        }
        return cols.size * rows.size;
      }

      return {
        name: '사막 대상',
        variants: [],
        defaults: DuneAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 20, pop: 18, seeds: 45, holdout: 800 },
        play(policies, seed) {
          const g = new DuneGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const m = [0, 1].map(() => ({
            finalScore: 0,
            tableCards: 0,
            sets: 0,
            bought: 0,
            held: 0,
            built: 0,
            crossings: 0,
            blocks: 0,
            draws: 0,
            goldLeft: 0,
          }));
          let roundActs = [[], []];

          let guard = 0;
          while (!g.isOver && guard++ < 500) {
            const p = g.current;
            const mv = DuneAI.choose(g, rng, policies[p]);
            if (!mv) break;
            if (isCrossingBlock(g, p, mv)) m[p].blocks++;
            const ev = g.play(mv);
            for (let i = 0; i < ev.length; i++) {
              const e = ev[i];
              if (e.type === 'place') {
                roundActs[e.player].push(e.a);
              } else if (e.type === 'buy') {
                m[e.player].bought++;
              } else if (e.type === 'hold') {
                m[e.player].held++;
              } else if (e.type === 'build' && e.card !== null) {
                m[e.player].built++;
              } else if (e.type === 'draw' && e.card !== null) {
                m[e.player].draws++;
              } else if (e.type === 'roundEnd') {
                m[0].crossings += countCrossings(roundActs[0]);
                m[1].crossings += countCrossings(roundActs[1]);
                roundActs = [[], []];
              }
            }
          }

          const sc = g.scores();
          for (const i of [0, 1]) {
            m[i].finalScore = sc[i];
            m[i].tableCards = g.table[i].length;
            const cnt = [0, 0, 0, 0, 0];
            for (let k = 0; k < g.table[i].length; k++) cnt[CARDS[g.table[i][k]].tribe]++;
            m[i].sets = Math.min(...cnt);
            m[i].goldLeft = g.goods[i][3];
          }

          return {
            winner: g.winner === undefined ? null : g.winner,
            scores: sc.slice(),
            metrics: m,
            rounds: g.round,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          tableCards: ['지은 카드', '장'],
          sets: ['세트', '개'],
          bought: ['산 카드', '장'],
          held: ['찜한 카드', '장'],
          built: ['손패 짓기', '장'],
          crossings: ['교차 수', '번'],
          blocks: ['막기', '번'],
          draws: ['덱 뽑기', '장'],
          goldLeft: ['남은 금', '개'],
        },
        templates: {
          cardPtsW: ['높은 점수가 적힌 고가 교역 카드를 적극적으로 사들이는 쪽에 무게를 둔다', '단일 카드 점수보다 세트 조합과 물품 효율이 좋은 저비용 카드를 선호한다'],
          setW: ['다섯 마을을 고루 모아 4점 세트를 완성하는 전략을 강하게 우선한다', '마을 세트에 얽매이지 않고 당장 점수가 높은 카드를 빠르게 쌓는다'],
          crossW: ['행·열을 맞춰 가운데 교역 카드 두 장을 한꺼번에 노리는 교차 배치를 중시한다', '교차 욕심을 줄이고 행동 칸 자체의 물품·짓기 효율을 우선한다'],
          blockW: ['상대 대상과 맞은편을 막아 상대의 유력 교차 카드를 적극적으로 견제한다', '상대 견제보다 내 대상의 물품 수급과 교차 완성을 우선한다'],
          goodsW: ['대추·소금·향료를 넉넉히 모아 두어 다음 라운드 선택지를 넓히는 편을 택한다', '물품을 비축하기보다 필요한 만큼만 챙겨 곧바로 카드로 전환한다'],
          needGoodsW: ['내가 노리는 가운데·손패 카드 비용에 꼭 맞는 물품 칸을 정밀하게 고른다', '특정 카드 맞춤보다 총량이 큰 물품 칸을 묵직하게 밟는 편을 선호한다'],
          goldW: ['만능 결제와 종반 점수를 겸하는 금을 아끼고 우선 확보한다', '금을 아끼기보다 필요한 카드 결제에 과감히 투입해 속도를 높인다'],
          holdW: ['당장 못 사는 알짜 카드를 손에 찜해 두고 추후 짓기로 회수하는 운영을 즐긴다', '찜하기보다 바로 살 수 있는 카드 중심으로 깔끔하게 운영하는 편을 택한다'],
          buildW: ['짓기 칸을 적극 활용해 손에 쥔 카드를 빠르게 내 앞에 세운다', '짓기 칸 의존을 줄이고 교차에서 바로 사기 중심으로 카드를 늘린다'],
          drawW: ['덱 뽑기 칸으로 손패 후보를 넓히는 선택을 적극적으로 활용한다', '덱 뽑기보다 확실한 물품·금 수급과 교차 선점을 우선한다'],
          endRaceW: ['앞설 때 10장 조기 종료로 승기를 굳히고 뒤질 때는 마감을 늦추는 종반 타이밍을 중시한다', '10장 마감 시점에 연연하지 않고 매 라운드 기대 점수를 최대화한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.dune = adapter;
}(typeof self !== 'undefined' ? self : this));
