/* 전략 연구소 어댑터 — #18 밀물 썰물 (Tide Keepers, 2인 협동 카드 게임)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 *
 * [2인 협동 게임 매핑]
 * - play(policies, seed)는 같은 시드로 두 판을 따로 둔다:
 *   1) 두 좌석 모두 policies[0]를 쓰는 팀, 2) 두 좌석 모두 policies[1]를 쓰는 팀.
 * - 남은 카드가 더 적은 팀이 승자(0 또는 1), 같으면 무승부(null).
 * - scores는 core.js의 점수차 보너스 방향(클수록 유리)에 맞춰 [-left0, -left1]로 반환한다.
 */
(function (root) {
  'use strict';

  const files = ['tide/js/engine.js', 'tide/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('tide', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const TideEngine = (deps && deps.TideEngine) || (root && root.TideEngine) || (isNode ? require('../../tide/js/engine.js') : null);
      const rawAI = (deps && deps.TideAI) || (root && root.TideAI) || (isNode ? require('../../tide/js/ai.js') : null);
      const TideAI = rawAI && rawAI.TideAI ? rawAI.TideAI : rawAI;
      if (!TideEngine || !TideAI) return null;

      const { TideGame } = TideEngine;
      const featureKeys = TideAI.FEATURES.map((f) => f.key);
      const bounds = Object.fromEntries(TideAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      // 같은 (정책, 시드) 조합은 완전히 결정적이므로 pairedMatch·세대 내 기준/챔피언 재평가를 캐시한다.
      const runCache = new Map();
      const CACHE_LIMIT = 12000;

      function policySig(pol) {
        let s = '';
        for (let i = 0; i < featureKeys.length; i++) {
          const k = featureKeys[i];
          const v = pol && pol[k] !== undefined ? pol[k] : TideAI.DEFAULT_WEIGHTS[k];
          s += (i ? ',' : '') + Number(v).toFixed(5);
        }
        return s;
      }

      function runTeam(policy, seed) {
        const key = `${seed}|${policySig(policy)}`;
        const hit = runCache.get(key);
        if (hit) {
          return {
            left: hit.left,
            turns: hit.turns,
            metrics: { ...hit.metrics },
          };
        }

        const g = new TideGame({ seed });
        const rng = Lab.mulberry32(seed ^ 0x5bd1e995);

        let rewinds = 0;
        let extraPlays = 0;
        let marksSet = 0;
        let forwardPlays = 0;
        let forwardJumpSum = 0;

        let guard = 0;
        while (!g.isOver && guard++ < 600) {
          const mv = TideAI.choose(g, rng, policy);
          if (!mv) break;

          if (mv.type === 'play') {
            if (g.played >= g.need()) extraPlays++;
            const top = g.piles[mv.pile];
            const rawGap = mv.pile < 2 ? (mv.card - top) : (top - mv.card);
            if (rawGap > 0) {
              forwardPlays++;
              forwardJumpSum += rawGap;
            }
          } else if (mv.type === 'end') {
            if (typeof mv.mark === 'number') marksSet++;
          }

          const ev = g.play(mv);
          for (let i = 0; i < ev.length; i++) {
            if (ev[i].type === 'play' && ev[i].back) rewinds++;
          }
        }

        const res = {
          left: g.left,
          turns: g.turn,
          metrics: {
            finalScore: g.left,
            rewinds,
            extraPlays,
            marksSet,
            fullWin: g.won ? 1 : 0,
            stars: g.stars(),
            avgJump: forwardPlays > 0 ? +(forwardJumpSum / forwardPlays).toFixed(3) : 0,
            turns: g.turn,
          },
        };

        if (runCache.size >= CACHE_LIMIT) runCache.clear();
        runCache.set(key, res);

        return {
          left: res.left,
          turns: res.turns,
          metrics: { ...res.metrics },
        };
      }

      return {
        name: '밀물 썰물',
        variants: [],
        defaults: TideAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 25, pop: 24, seeds: 150, holdout: 800 },
        play(policies, seed) {
          const r0 = runTeam(policies[0], seed);
          const r1 = runTeam(policies[1], seed);
          const winner = r0.left < r1.left ? 0 : r1.left < r0.left ? 1 : null;
          return {
            winner,
            scores: [-r0.left, -r1.left],
            metrics: [r0.metrics, r1.metrics],
            turns: Math.round((r0.turns + r1.turns) / 2),
          };
        },
        metricNames: {
          finalScore: ['남은 카드', '장'],
          rewinds: ['되감기 횟수', '번'],
          extraPlays: ['추가로 낸 카드', '장'],
          marksSet: ['부탁 표시 횟수', '번'],
          fullWin: ['완벽 승리', '판'],
          stars: ['별점', '개'],
          avgJump: ['평균 전진 간격', '칸'],
          turns: ['진행 차례', '차례'],
        },
        templates: {
          bigJumpW: ['한 번에 크게 건너뛰는 수를 더 강하게 피하고 간격을 고르게 나눈다', '필요하다면 한 줄에 큰 점프를 감수해 다른 줄을 아낀다'],
          countW: ['이미 판에 놓인 카드를 꼼꼼히 세어 빈 구간 점프를 더 적극적으로 허용한다', '카드 세기보다 숫자 간격 자체를 보수적으로 관리한다'],
          rewindBonus: ['딱 10 되감기와 2장 되감기 콤보를 최우선으로 노린다', '되감기에 지나치게 집착하지 않고 전체 간격 균형을 우선한다'],
          extraThresh: ['최소 장수를 채운 뒤에도 가까운 카드를 더 적극적으로 추가해 낸다', '최소 장수만 채우고 빠르게 차례를 마쳐 판 공간을 아낀다'],
          endgameExtraW: ['덱이 빈 후반에도 손패를 적극적으로 털어내며 마무리한다', '덱이 빈 후반에는 1장씩 아껴 내며 동료에게 기회를 넘긴다'],
          mateMarkW: ['동료가 부탁 표시를 둔 줄에 점프하는 것을 훨씬 강하게 피한다', '동료 부탁 표시보다 당장 내 손패에서 가장 싼 수를 우선한다'],
          markMaxGap: ['조금 거리가 있는 카드라도 넓게 부탁 표시를 남겨 동료에게 신호한다', '아주 가까운 다음 카드가 있을 때만 엄격하게 부탁 표시를 남긴다'],
          pairHoldW: ['손패에 모인 10 차이 되감기 짝을 깨지 않고 끝까지 아껴 콤보로 쓴다', '되감기 짝을 아끼기보다 지금 간격이 작은 카드를 바로 내려놓는다'],
          extremeW: ['막히기 쉬운 낮은·높은 끝수 카드를 초반부터 서둘러 정리한다', '끝수 정리보다 당장 간격이 가장 좁은 안전한 수를 우선한다'],
          spreadW: ['같은 방향의 한 줄을 뒤로 아껴 안전망으로 남기는 운영을 선호한다', '같은 방향 두 줄의 진행 속도를 고르게 맞추며 운영한다'],
          handSafetyW: ['남은 손패가 막히거나 고립되지 않도록 다음 차례 안전도를 더 중시한다', '남은 손패 안전도보다 이번 차례 간격 손실을 줄이는 데 집중한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.tide = adapter;
}(typeof self !== 'undefined' ? self : this));
