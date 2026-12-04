/* 전략 연구소 어댑터 — #15 별빛 공방 (Starforge)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 */
(function (root) {
  'use strict';

  const files = ['star/js/engine.js', 'star/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('star', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const StarforgeEngine = (deps && deps.StarforgeEngine) || (root && root.StarforgeEngine) || (isNode ? require('../../star/js/engine.js') : null);
      const rawAI = (deps && deps.StarforgeAI) || (root && root.StarforgeAI) || (isNode ? require('../../star/js/ai.js') : null);
      const StarforgeAI = rawAI && rawAI.StarforgeAI ? rawAI.StarforgeAI : rawAI;
      if (!StarforgeEngine || !StarforgeAI) return null;

      const { StarGame, CARDS, DUST } = StarforgeEngine;
      const bounds = Object.fromEntries(StarforgeAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      return {
        name: '별빛 공방',
        variants: [],
        defaults: StarforgeAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 25, pop: 24, seeds: 60, holdout: 1000 },
        play(policies, seed) {
          const g = new StarGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const m = [0, 1].map(() => ({
            finalScore: 0,
            stars: 0,
            crowns: 0,
            built: 0,
            tier2Built: 0,
            reserved: 0,
            dustTaken: 0,
            dustUsed: 0,
            steals: 0,
            agains: 0,
            takes: 0,
            avgTakeSize: 0,
          }));
          const takeCells = [0, 0];

          let guard = 0;
          while (!g.isOver && guard++ < 200) {
            const p = g.current;
            const mv = StarforgeAI.choose(g, rng, policies[p]);
            if (!mv) break;
            const ev = g.play(mv);
            for (const e of ev) {
              if (e.type === 'take') {
                m[e.player].takes++;
                takeCells[e.player] += e.cells.length;
              } else if (e.type === 'reserve') {
                m[e.player].reserved++;
                if (e.dust !== null && e.dust !== undefined) m[e.player].dustTaken++;
              } else if (e.type === 'build') {
                m[e.player].built++;
                if (CARDS[e.card].tier === 2) m[e.player].tier2Built++;
                if (e.paid && e.paid[DUST]) m[e.player].dustUsed += e.paid[DUST];
              } else if (e.type === 'steal') {
                m[e.player].steals++;
              } else if (e.type === 'again') {
                m[e.player].agains++;
              }
            }
          }

          const scores = [0, 1].map((i) => Math.max(g.stars[i], g.crowns[i] * 3));
          for (const i of [0, 1]) {
            m[i].finalScore = scores[i];
            m[i].stars = g.stars[i];
            m[i].crowns = g.crowns[i];
            m[i].avgTakeSize = m[i].takes ? +(takeCells[i] / m[i].takes).toFixed(3) : 0;
          }

          return {
            winner: g.winner === undefined ? null : g.winner,
            scores,
            metrics: m,
            turns: g.turn,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          stars: ['모은 별', '개'],
          crowns: ['모은 왕관', '개'],
          built: ['지은 설계도', '장'],
          tier2Built: ['3단계 설계도 건설', '장'],
          reserved: ['예약 수', '번'],
          dustTaken: ['별가루 확보', '개'],
          dustUsed: ['별가루 사용', '개'],
          steals: ['훔치기', '번'],
          agains: ['한 번 더 발동', '번'],
          takes: ['채굴 횟수', '번'],
          avgTakeSize: ['평균 채굴 칸 수', '칸'],
        },
        templates: {
          starW: ['별 점수가 높은 설계도를 더 무겁게 평가한다', '별 점수보다 왕관·할인·능력 중심으로 운영한다'],
          crownW: ['왕관 5개 조기 승리를 적극적으로 노린다', '왕관 경쟁보다 별 15개 달성에 집중한다'],
          bonusW: ['초반 영구 할인 엔진을 탄탄히 쌓는 수를 선호한다', '할인 누적보다 점수가 높은 설계도로 빠르게 직행한다'],
          againW: ["'한 번 더' 연속 차례 설계도를 적극적으로 챙긴다", "'한 번 더' 능력보다 기본 점수와 할인이 높은 설계도를 택한다"],
          stealW: ["'훔치기' 설계도로 상대 결정을 뺏으며 템포를 흔든다", "'훔치기'보다 효율 좋은 일반 설계도 건설에 집중한다"],
          buildBiasW: ['지을 수 있는 설계도가 나오면 빠르게 건설해 회전시킨다', '성급한 소형 건설보다 결정을 모아 상위 설계도를 노린다'],
          takeEffW: ['목표 설계도에 꼭 필요한 색 위주로 정밀하게 채굴한다', '특정 색에 집착하기보다 전반적인 자원 확보에 비중을 둔다'],
          takeQtyW: ['한 번에 2~3칸씩 많이 캐는 채굴 템포를 중시한다', '많이 캐기보다 필요한 결정만 소량으로 알뜰히 가져온다'],
          capAvoidW: ['손 10개 한도에 막히지 않도록 여유를 엄격히 관리한다', '손 한도 가까이까지 결정을 꽉 채워 적극적으로 운영한다'],
          dustW: ['만능 별가루를 확보하고 아껴 쓰는 운영을 중시한다', '별가루 확보보다 광맥 직접 채굴과 빠른 소비를 선호한다'],
          reserveW: ['핵심 고가 설계도를 미리 예약해 안전하게 선점한다', '예약으로 차례를 쓰기보다 채굴과 즉각 건설에 집중한다'],
          blockW: ['상대가 노리는 승리·핵심 설계도와 결정을 적극 차단한다', '상대 견제보다 내 공방의 속도와 성장에 집중한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.star = adapter;
}(typeof self !== 'undefined' ? self : this));
