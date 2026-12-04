/* 전략 연구소 어댑터 — #22 항구 상회 (Harbor Guilds, 3인 타일 배치·지분 투자 게임)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 *
 * [3인 게임 승률 해석 메모]
 * - play(policies, seed)는 2정책 구조에 맞춰 policies[0](후보)이 시드로 회전하는 1좌석(seed % 3),
 *   policies[1](상대)이 나머지 2좌석을 맡는다.
 * - 따라서 단일 대국(1 vs 2)에서 상대와 동등한 정책의 기준 승률은 50%가 아니라 33.3%(1/3)이다.
 * - 다만 core.js의 pairedMatch는 같은 시드에서 aSeat=0(1 vs 2, 기준 33.3%)과 aSeat=1(2 vs 1, 기준 66.7%)을
 *   짝지어 평균하므로, 합산 holdout.winRate = (p_1v2 + p_2v1) / 2의 동등 기준선은 50%가 된다.
 *   (holdout.seatWinRate[0]이 후보 1좌석 기준 1v2 승률[기준 33.3%], seatWinRate[1]이 후보 2좌석 기준 2v1 승률[기준 66.7%].)
 * - 마찬가지로 firstSeatWinShare는 '선공 유리'가 아니라 policies[0](1좌석 측)이 이긴 비율(~33.3%)을 뜻한다.
 */
(function (root) {
  'use strict';

  const files = ['harbor/js/engine.js', 'harbor/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('harbor', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const HarborEngine = (deps && deps.HarborEngine) || (root && root.HarborEngine) || (isNode ? require('../../harbor/js/engine.js') : null);
      const rawAI = (deps && deps.HarborAI) || (root && root.HarborAI) || (isNode ? require('../../harbor/js/ai.js') : null);
      const HarborAI = rawAI && rawAI.HarborAI ? rawAI.HarborAI : rawAI;
      if (!HarborEngine || !HarborAI) return null;

      const { HarborGame } = HarborEngine;
      const bounds = Object.fromEntries(HarborAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      return {
        name: '항구 상회',
        variants: [],
        defaults: HarborAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 20, pop: 24, seeds: 75, holdout: 900 },
        play(policies, seed) {
          const g = new HarborGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const solo = (seed >>> 0) % 3;
          const seatPol = [0, 1, 2].map((p) => (p === solo ? policies[0] : policies[1]));

          const seatM = [0, 1, 2].map(() => ({
            finalMoney: 0,
            bonusEarned: 0,
            founded: 0,
            mergesTriggered: 0,
            sharesBought: 0,
            cashSpent: 0,
            cashLeft: 0,
          }));

          let preEndCash = g.money.slice();
          let guard = 0;
          while (!g.isOver && guard++ < 500) {
            const p = g.current;
            const mv = HarborAI.choose(g, rng, seatPol[p]);
            if (!mv) break;
            const cashBefore = g.money.slice();
            const ev = g.play(mv);
            let mergedThisTurn = false;
            for (let i = 0; i < ev.length; i++) {
              const e = ev[i];
              if (e.type === 'found') {
                seatM[e.player].founded++;
              } else if (e.type === 'merge') {
                mergedThisTurn = true;
              } else if (e.type === 'bonus') {
                for (let q = 0; q < 3; q++) seatM[q].bonusEarned += e.pay[q];
              } else if (e.type === 'buy') {
                let cnt = 0;
                for (let k = 0; k < e.counts.length; k++) cnt += e.counts[k];
                seatM[e.player].sharesBought += cnt;
                seatM[e.player].cashSpent += e.cost;
                cashBefore[e.player] -= e.cost;
                preEndCash = cashBefore;
              }
            }
            if (mergedThisTurn) seatM[p].mergesTriggered++;
          }

          for (let p = 0; p < 3; p++) {
            seatM[p].finalMoney = g.money[p];
            seatM[p].cashLeft = preEndCash[p];
          }

          const others = [0, 1, 2].filter((p) => p !== solo);
          const m0 = seatM[solo];
          const m1 = {};
          for (const k of Object.keys(m0)) {
            m1[k] = (seatM[others[0]][k] + seatM[others[1]][k]) / 2;
          }

          const otherAvgMoney = (g.money[others[0]] + g.money[others[1]]) / 2;
          const winner = !g.winners || g.winners.length === 0 ? null : (g.winners.includes(solo) ? 0 : 1);

          return {
            winner,
            scores: [g.money[solo], otherAvgMoney],
            metrics: [m0, m1],
            turns: g.turn,
          };
        },
        metricNames: {
          finalMoney: ['최종 돈', '금'],
          bonusEarned: ['받은 보너스', '금'],
          founded: ['세운 상회', '곳'],
          mergesTriggered: ['일으킨 흡수', '번'],
          sharesBought: ['산 지분', '장'],
          cashSpent: ['지분 매입비', '금'],
          cashLeft: ['남긴 현금', '금'],
        },
        templates: {
          equityW: ['보유 현금과 지분·보너스의 종합 기대가치 차이를 더 엄격하게 따진다', '종합 기대가치보다 특정 전술 신호(흡수·설립·견제)에 더 과감히 반응한다'],
          majorityLockW: ['1위 지분 격차를 넉넉히 벌려 단독 1위를 일찍 확정 짓는 데 집중한다', '1위 확정 굳히기보다 여러 상회에 분산 투자해 보너스 기회를 넓힌다'],
          minoritySnipeW: ['상대 독점을 깨고 적은 돈으로 2위 보너스를 챙기는 견제 매수를 적극 노린다', '2위 견제보다 주도할 수 있는 상회의 1위 지분 확보에 집중한다'],
          mergeTargetW: ['곧 흡수될 소형 상회의 지분을 집중 매수해 단기 현금 보너스를 노린다', '흡수 임박 상회에 몰리기보다 장기 보유할 안정 상회 비중을 높인다'],
          cashReserveW: ['초·중반에 일정 현금 여유를 남겨 설립·흡수전 대응력을 유지한다', '현금을 아끼기보다 매 차례 지분을 최대한 사들여 지분 우위를 선점한다'],
          safeDeadPenW: ['이미 안전해지고 남에게 밀린 상회에는 돈을 묶지 않고 철저히 피한다', '밀린 안전 상회라도 남은 지분 정리와 후반 정산 가치를 어느 정도 감안한다'],
          mergeTriggerW: ['내게 유리한 보너스가 걸린 흡수는 망설이지 않고 즉시 일으켜 현금화한다', '흡수 타이밍을 서두르기보다 상회를 더 키우거나 지분을 더 모은 뒤 노린다'],
          foundW: ['새 상회를 적극 설립해 공짜 지분과 초기 주도권을 챙기는 쪽을 선호한다', '무작정 설립하기보다 기존 상회 성장이나 흡수 타이밍 조절을 우선한다'],
          foundTierW: ['현금이 넉넉할 때 고등급 상회를 세워 높은 주가와 큰 보너스를 노린다', '저등급 상회를 세워 싸게 지분을 싹쓸이하는 회전율 전략을 선호한다'],
          growLeadW: ['내가 앞서는 상회를 적극적으로 키워 주가 상승과 안전화(11칸)를 노린다', '우세 상회 키우기보다 설립·흡수 등 판면 주도권 수에 더 무게를 둔다'],
          growOppPenW: ['상대가 1위인 상회를 키워 주거나 안전하게 만들어 주는 수를 강하게 피한다', '상대 상회가 조금 커지더라도 내 다음 매수·흡수에 유리하면 감수한다'],
          looseSetupW: ['내 손패 타일과 맞닿는 외톨이를 미리 깔아 다음 차례 설립을 설계한다', '외톨이 연계 포석보다 당장 상회 판세에 영향 주는 배치를 우선한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.harbor = adapter;
}(typeof self !== 'undefined' ? self : this));
