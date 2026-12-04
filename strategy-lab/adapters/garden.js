/* 전략 연구소 어댑터 — #16 정원사의 시간 (Garden Time)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 */
(function (root) {
  'use strict';

  const files = ['garden/js/engine.js', 'garden/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('garden', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const GardenEngine = (deps && deps.GardenEngine) || (root && root.GardenEngine) || (isNode ? require('../../garden/js/engine.js') : null);
      const rawAI = (deps && deps.GardenAI) || (root && root.GardenAI) || (isNode ? require('../../garden/js/ai.js') : null);
      const GardenAI = rawAI && rawAI.GardenAI ? rawAI.GardenAI : rawAI;
      if (!GardenEngine || !GardenAI) return null;

      const { GardenGame } = GardenEngine;
      const bounds = Object.fromEntries(GardenAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      return {
        name: '정원사의 시간',
        variants: [],
        defaults: GardenAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 22, pop: 20, seeds: 45, holdout: 1000 },
        play(policies, seed) {
          const g = new GardenGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const m = [0, 1].map(() => ({
            finalScore: 0,
            emptyCells: 0,
            seeds: 0,
            blooms: 0,
            buys: 0,
            rests: 0,
            restSteps: 0,
            harvestSeeds: 0,
            patches: 0,
            bonus: 0,
            firstEnd: 0,
          }));

          let guard = 0;
          while (!g.isOver && guard++ < 250) {
            const p = g.current;
            const mv = GardenAI.choose(g, rng, policies[p]);
            if (!mv) break;
            const ev = g.play(mv);
            for (const e of ev) {
              if (e.type === 'buy') {
                m[e.player].buys++;
              } else if (e.type === 'rest') {
                m[e.player].rests++;
                m[e.player].restSteps += e.steps;
              } else if (e.type === 'harvest') {
                m[e.player].harvestSeeds += e.seeds;
              } else if (e.type === 'placePatch') {
                m[e.player].patches++;
              }
            }
          }

          const sc = g.scores();
          for (const i of [0, 1]) {
            m[i].finalScore = sc[i].total;
            m[i].emptyCells = sc[i].empty;
            m[i].seeds = sc[i].seeds;
            m[i].blooms = g.blooms[i];
            m[i].bonus = sc[i].bonus;
            m[i].firstEnd = g.firstEnd === i ? 1 : 0;
          }

          return {
            winner: g.winner === undefined ? null : g.winner,
            scores: sc.map((x) => x.total),
            metrics: m,
            turns: g.turn,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          emptyCells: ['남은 빈칸', '칸'],
          seeds: ['남은 씨앗', '개'],
          blooms: ['꽃 수', '송이'],
          buys: ['조각 구매', '번'],
          rests: ['쉬기 횟수', '번'],
          restSteps: ['쉬기 전진 칸', '칸'],
          harvestSeeds: ['수확 씨앗', '개'],
          patches: ['새싹 화분', '개'],
          bonus: ['꽃길 보너스', '점'],
          firstEnd: ['40칸 선도착', '회'],
        },
        templates: {
          cellW: ['넓은 화단 조각으로 빈칸 감점을 줄이는 데 더 집중한다', '칸 수만 큰 조각보다 씨앗 효율과 수확·시간 균형을 중시한다'],
          bloomW: ['초·중반 꽃이 많이 달린 조각을 적극적으로 사 수확 엔진을 키운다', '꽃 수확 투자보다 빈칸 채우기와 저렴한 조각 중심으로 운영한다'],
          timeCostW: ['시간 비용을 무겁게 보고 짧고 빠른 조각으로 턴을 아낀다', '시간이 오래 걸리더라도 가치 높은 대형 조각을 과감히 산다'],
          extraTurnW: ['상대보다 뒤처진 상태를 유지하며 연속 차례를 적극 노린다', '연속 차례에 연연하기보다 조각 자체의 순이득을 우선한다'],
          patchRaceW: ['새싹 화분 칸(12·18·24·30·36)을 먼저 밟아 선점하는 경쟁을 중시한다', '새싹 화분 선점보다 일반 화단 조각의 효율을 우선한다'],
          restBiasW: ['애매한 조각을 억지로 사기보다 쉬기로 씨앗을 모으며 기회를 본다', '쉬기를 최대한 줄이고 살 수 있는 조각을 꾸준히 정원에 채운다'],
          liquidityW: ['씨앗이 바닥나지 않도록 유동성과 보유 여유를 꼼꼼히 관리한다', '씨앗을 아끼기보다 당장 유리한 조각에 과감히 투자한다'],
          bonusRaceW: ['가로줄 3개를 먼저 완성해 꽃길 보너스(+5)를 적극 노린다', '꽃길 보너스 경쟁보다 전체 정원의 빈칸과 점수 효율을 우선한다'],
          fitCompactW: ['벽과 기존 화단에 빈틈없이 밀착해 정원을 깔끔하게 쌓는다', '밀착 배치보다 조각의 경제적 가치와 줄 완성을 우선한다'],
          holeAvoidW: ['1칸 고립 구멍과 좁은 틈이 생기지 않도록 배치를 엄격히 관리한다', '약간의 틈을 감수하더라도 점수가 높은 조각을 우선 선택한다'],
          denyW: ['링 다음 선택지를 계산해 상대에게 좋은 조각을 넘기지 않으려 견제한다', '상대 선택지 견제보다 내 정원의 성장과 효율에 집중한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.garden = adapter;
}(typeof self !== 'undefined' ? self : this));
