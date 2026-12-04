/* 전략 연구소 어댑터 — #13 물빛 정원 (Koi Garden)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 */
(function (root) {
  'use strict';

  const files = ['koi/js/engine.js', 'koi/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('koi', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const KoiEngine = (deps && deps.KoiEngine) || (root && root.KoiEngine) || (isNode ? require('../../koi/js/engine.js') : null);
      const rawAI = (deps && deps.KoiAI) || (root && root.KoiAI) || (isNode ? require('../../koi/js/ai.js') : null);
      const KoiAI = rawAI && rawAI.KoiAI ? rawAI.KoiAI : rawAI;
      if (!KoiEngine || !KoiAI) return null;

      const { KoiGame } = KoiEngine;
      const bounds = Object.fromEntries(KoiAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      return {
        name: '물빛 정원',
        variants: [],
        defaults: KoiAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 25, pop: 24, seeds: 120, holdout: 1000 },
        play(policies, seed) {
          const g = new KoiGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const m = [0, 1].map(() => ({
            finalScore: 0,
            rippleUsed: 0,
            blocked: 0,
            avgAdvance: 0,
            maxAdvance: 0,
            moves: 0,
            avgStep: 0,
            diagMoves: 0,
            centerMoves: 0,
          }));
          const stepSum = [0, 0];

          let guard = 0;
          let turns = 0;
          while (!g.isOver && guard++ < 400) {
            const p = g.current;
            const mv = KoiAI.choose(g, rng, policies[p]);
            if (!mv) break;
            const ev = g.play(mv);
            turns++;
            for (const e of ev) {
              if (e.type === 'move') {
                m[e.player].moves++;
                stepSum[e.player] += Math.abs(e.from.r - e.to.r);
                if (e.ripple) m[e.player].rippleUsed++;
                if (e.from.c !== e.to.c) m[e.player].diagMoves++;
                if (e.to.c >= 2 && e.to.c <= 4) m[e.player].centerMoves++;
              } else if (e.type === 'blocked') {
                m[e.player].blocked++;
              }
            }
          }

          for (const i of [0, 1]) {
            let sumAdv = 0;
            let maxAdv = 0;
            for (const k of g.pieces[i]) {
              const adv = i === 0 ? 6 - k.r : k.r;
              sumAdv += adv;
              if (adv > maxAdv) maxAdv = adv;
            }
            m[i].avgAdvance = +(sumAdv / 7).toFixed(3);
            m[i].maxAdvance = maxAdv;
            m[i].avgStep = m[i].moves ? +(stepSum[i] / m[i].moves).toFixed(3) : 0;
            m[i].finalScore = (g.winner === i ? 50 : 0) + maxAdv * 5 + sumAdv;
          }

          return {
            winner: g.winner === undefined ? null : g.winner,
            scores: [m[0].finalScore, m[1].finalScore],
            metrics: m,
            turns,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          rippleUsed: ['물결 사용', '번'],
          blocked: ['막힘 횟수', '번'],
          avgAdvance: ['평균 전진', '칸'],
          maxAdvance: ['선두 잉어 전진', '칸'],
          moves: ['이동 횟수', '번'],
          avgStep: ['평균 이동 거리', '칸'],
          diagMoves: ['대각선 이동', '번'],
          centerMoves: ['중앙 수로 이동', '번'],
        },
        templates: {
          myAdvance: ['내 잉어를 끝줄 가까이 전진시키는 공격적인 수를 더 선호한다', '성급한 전진보다 안정적인 수로 장악을 우선한다'],
          oppAdvance: ['상대 잉어가 전진하지 못하도록 앞길을 막는 수비를 중시한다', '상대 전진 견제보다 내 잉어 돌파에 집중한다'],
          myGoalThreat: ['끝줄까지 한 번에 뚫리는 직통 위협을 적극적으로 만든다', '직통 위협보다 전체적인 포진 균형을 우선한다'],
          oppGoalThreat: ['상대 잉어의 끝줄 직통 길을 최우선으로 차단한다', '상대 직통 길 차단보다 맞공격으로 승부를 본다'],
          handDanger: ['상대에게 위험한 색을 넘기지 않도록 도착 칸 색을 신중히 고른다', '넘기는 색의 위험을 감수하고서라도 유리한 자리로 이동한다'],
          mobilityW: ['내 잉어들이 갈 수 있는 칸을 넓혀 기동력을 확보한다', '기동력보다 핵심 잉어 하나의 돌파에 집중한다'],
          oppMobilityW: ['상대 잉어의 이동 경로를 좁혀 선택지를 줄인다', '상대 이동을 좁히기보다 내 전개를 빠르게 가져간다'],
          rippleSaveW: ['물결(앞 1칸)을 아껴 두고 색 전환이나 위기 탈출에 쓴다', '물결(앞 1칸)을 초반부터 과감하게 써서 색 흐름과 포진을 바꾼다'],
          trapW: ['상대 잉어를 막아 제자리로 묶는 압박을 즐긴다', '상대를 가두기보다 교착을 피하며 안전하게 전진한다'],
          centerW: ['대각선 선택지가 넓은 중앙 수로를 장악한다', '중앙보다 가장자리 우회 돌파를 유연하게 노린다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.koi = adapter;
}(typeof self !== 'undefined' ? self : this));
