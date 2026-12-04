/* 전략 연구소 어댑터 — #23 구름다리 마을 (Cloud Bridges)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 */
(function (root) {
  'use strict';

  const files = ['bridge/js/engine.js', 'bridge/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('bridge', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const BridgeEngine = (deps && deps.BridgeEngine) || (root && root.BridgeEngine) || (isNode ? require('../../bridge/js/engine.js') : null);
      const rawAI = (deps && deps.BridgeAI) || (root && root.BridgeAI) || (isNode ? require('../../bridge/js/ai.js') : null);
      const BridgeAI = rawAI && rawAI.BridgeAI ? rawAI.BridgeAI : rawAI;
      if (!BridgeEngine || !BridgeAI) return null;

      const { BridgeGame } = BridgeEngine;
      const bounds = Object.fromEntries(BridgeAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      return {
        name: '구름다리 마을',
        variants: [],
        defaults: BridgeAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 20, pop: 20, seeds: 50, holdout: 800 },
        play(policies, seed) {
          const g = new BridgeGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const m = [0, 1].map(() => ({
            finalScore: 0,
            claims: 0,
            builds: 0,
            cuts: 0,
            lostControls: 0,
            centerClaims: 0,
            removedBridges: 0,
            marketTakes: 0,
          }));

          const ctrlTrack = g.ctrl.slice();
          let guard = 0;
          while (!g.isOver && guard++ < 1500) {
            const p = g.current;
            const mv = BridgeAI.choose(g, rng, policies[p]);
            if (!mv) break;
            const ev = g.play(mv);
            for (let i = 0; i < ev.length; i++) {
              const e = ev[i];
              if (e.type === 'build') {
                m[e.player].builds++;
              } else if (e.type === 'cut') {
                m[e.player].cuts++;
              } else if (e.type === 'claim') {
                m[e.player].claims++;
                if (e.peak === 4) m[e.player].centerClaims++;
                if (e.removed && e.removed.length) m[e.player].removedBridges += e.removed.length;
                ctrlTrack[e.peak] = e.player;
              } else if (e.type === 'lose') {
                const prevOwner = ctrlTrack[e.peak];
                if (prevOwner === 0 || prevOwner === 1) m[prevOwner].lostControls++;
                ctrlTrack[e.peak] = null;
              } else if (e.type === 'take') {
                if (e.from !== 'deck') m[e.player].marketTakes++;
              }
            }
          }

          m[0].finalScore = g.scores[0];
          m[1].finalScore = g.scores[1];

          return {
            winner: g.winner === undefined ? null : g.winner,
            scores: [g.scores[0], g.scores[1]],
            metrics: m,
            turns: g.turn,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          claims: ['장악 횟수', '번'],
          builds: ['놓은 다리', '개'],
          cuts: ['끊은 다리', '개'],
          lostControls: ['잃은 장악', '번'],
          centerClaims: ['구름봉 장악', '번'],
          removedBridges: ['치운 상대 다리', '개'],
          marketTakes: ['시장 카드 획득', '장'],
        },
        templates: {
          controlW: ['마을 장악 자체의 즉시·누적 가치에 높은 비중을 두고 판을 넓힌다', '당장의 장악 수보다 포석·손패 타이밍과 상대 견제의 균형을 중시한다'],
          centerW: ['가치 3점짜리 구름봉(중앙) 선점과 방어에 화력을 집중한다', '구름봉에 매달리기보다 외곽 마을들을 빠르게 여러 곳 장악하는 운영을 택한다'],
          progressW: ['장악 직전까지 다리를 깔아 두는 선제 포석과 연계를 중시한다', '미완성 다리를 미리 깔기보다 한 번에 장악할 카드가 모일 때까지 아낀다'],
          fortifyW: ['이미 장악한 마을에 여분 다리를 보태 끊기 한 번에 무너지지 않게 굳힌다', '장악한 마을 굳히기보다 새 마을 장악이나 상대 견제에 카드를 돌린다'],
          exposePenW: ['상대가 한 수로 장악해 지워 버릴 취약한 자리에 다리를 노출하지 않는다', '약간의 지워짐 위험을 감수하더라도 적극적으로 다리를 먼저 뻗는다'],
          oppThreatW: ['상대 장악 임박 마을과 핵심 연결을 끊기·견제로 철저히 차단한다', '상대 견제보다 내 마을 장악 속도를 끌어올리는 데 집중한다'],
          handCardW: ['카드를 손에 쥐고 콤보·리셔플 타이밍을 재는 축적형 운영을 선호한다', '카드를 아끼기보다 손에 잡히는 대로 판에 펼쳐 주도권을 잡는다'],
          pairW: ['같은 마을 카드 쌍을 모아 두어 결정적 순간에 상대 다리를 끊는 무기를 챙긴다', '쌍을 유지하기보다 단장 건설로 빠르게 판을 채우는 쪽을 택한다'],
          marketDenyW: ['상대가 장악이나 끊기에 쓰기 좋은 시장 카드를 먼저 가져와 적극 견제한다', '시장 견제보다 내 손패·덱 기대값에 맞는 카드를 고르는 데 집중한다'],
          scoringPaceW: ['덱이 바닥나기 직전 점수 계산 타이밍에 장악·끊기 화력을 몰아넣는다', '점수 계산 직전 스퍼트보다 라운드 내내 꾸준한 판면 우위를 유지한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.bridge = adapter;
 }(typeof self !== 'undefined' ? self : this));
