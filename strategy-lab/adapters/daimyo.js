/* 전략 연구소 어댑터 — #25 안개의 다이묘 v3 (Daimyo of Mist, 4인 칙령 공매·동시 계획·무작위 행동 순서·안개 탑·계절 사건)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 *
 * [4인 게임 승률 해석 메모]
 * - play(policies, seed)는 2정책 구조에 맞춰 policies[0](후보)이 시드로 회전하는 1좌석(seed % 4),
 *   policies[1](상대)이 나머지 3좌석을 맡는다.
 * - 따라서 단일 대국(1 vs 3)에서 상대 3명과 실력이 같은 정책의 기준 승률은 50%가 아니라 25%(1/4)이다
 *   (공동 승리가 포함되면 약간 더 높을 수 있음).
 * - core.js의 pairedMatch는 같은 시드에서 aSeat=0(1 vs 3, 기준 ~25%)과 aSeat=1(3 vs 1, 기준 ~75%)을
 *   짝지어 평균하므로, 합산 holdout.winRate = (p_1v3 + p_3v1) / 2의 동등 기준선은 50%가 된다.
 *   (holdout.seatWinRate[0]이 후보 1좌석 기준 1v3 승률[기준 25%], seatWinRate[1]이 후보 3좌석 기준 3v1 승률[기준 75%].)
 * - 마찬가지로 firstSeatWinShare는 '선공 유리'가 아니라 policies[0](1좌석 측)이 이긴 비율(기준 ~25%)을 뜻한다.
 */
(function (root) {
  'use strict';

  const files = ['daimyo/js/map-data.js', 'daimyo/js/engine.js', 'daimyo/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('daimyo', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const DaimyoEngine = (deps && deps.DaimyoEngine) || (root && root.DaimyoEngine) || (isNode ? require('../../daimyo/js/engine.js') : null);
      const rawAI = (deps && deps.DaimyoAI) || (root && root.DaimyoAI) || (isNode ? require('../../daimyo/js/ai.js') : null);
      const DaimyoAI = rawAI && rawAI.DaimyoAI ? rawAI.DaimyoAI : rawAI;
      if (!DaimyoEngine || !DaimyoAI) return null;

      const { DaimyoGame, PROV, REGIONS } = DaimyoEngine;
      const bounds = Object.fromEntries(DaimyoAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));
      const REGION_PROVS = Array.from({ length: REGIONS.length }, (_, r) =>
        PROV.map((pv, i) => (pv.region === r ? i : -1)).filter((i) => i >= 0)
      );

      function countSoleMajorities(owner, acc) {
        for (let r = 0; r < REGION_PROVS.length; r++) {
          const rp = REGION_PROVS[r];
          const c = [0, 0, 0, 0];
          for (let j = 0; j < rp.length; j++) {
            const o = owner[rp[j]];
            if (o !== null) c[o]++;
          }
          const top = Math.max(c[0], c[1], c[2], c[3]);
          if (top <= 0) continue;
          let nTop = 0, who = -1;
          for (let q = 0; q < 4; q++) if (c[q] === top) { nTop++; who = q; }
          if (nTop === 1) acc[who].regionMajorities++;
        }
      }

      return {
        name: '안개의 다이묘',
        variants: [],
        defaults: DaimyoAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 12, pop: 16, seeds: 36, holdout: 500 },
        play(policies, seed) {
          const g = new DaimyoGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const solo = (seed >>> 0) % 4;
          const seatPol = [0, 1, 2, 3].map((p) => (p === solo ? policies[0] : policies[1]));

          const seatM = [0, 1, 2, 3].map(() => ({
            finalScore: 0,
            provs: 0,
            castles: 0,
            regionMajorities: 0,
            battleWinRate: 0,
            towerStuck: 0,
            taxGold: 0,
            neutralCaptures: 0,
            avgBid: 0,
            edictVanguardRate: 0,
            edictCommerceRate: 0,
            edictLevyRate: 0,
            edictCastleRate: 0,
          }));
          const battles = [0, 0, 0, 0];
          const battlesWon = [0, 0, 0, 0];
          const bidSum = [0, 0, 0, 0];
          const bidCnt = [0, 0, 0, 0];
          const edictCnt = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
          let seasons = 0;

          let guard = 0;
          while (!g.isOver && guard++ < 128) {
            const p = g.current;
            const ph = g.phase;
            const mv = DaimyoAI.choose(g, rng, seatPol[p]);
            if (!mv) break;
            if (ph === 'bid') {
              bidSum[p] += mv.gold;
              bidCnt[p]++;
            }
            const ev = g.play(mv);
            for (let i = 0; i < ev.length; i++) {
              const e = ev[i];
              if (e.type === 'turn') {
                seasons++;
                for (let q = 0; q < 4; q++) {
                  const ek = g.edictOf[q];
                  if (ek !== null && ek >= 0 && ek < 4) edictCnt[q][ek]++;
                }
              } else if (e.type === 'tax') {
                seatM[e.player].taxGold += e.gain;
              } else if (e.type === 'battle') {
                battles[e.player]++;
                if (e.win) {
                  battlesWon[e.player]++;
                  if (e.defender === null) seatM[e.player].neutralCaptures++;
                }
                // 전투에 투입했으나 쏟아져 나오지 못하고 안개 탑에 걸려 남은 병력 누적
                if (e.n > e.drawn.A) seatM[e.player].towerStuck += (e.n - e.drawn.A);
                if (e.defender !== null && e.m > e.drawn.Dtok) {
                  seatM[e.defender].towerStuck += (e.m - e.drawn.Dtok);
                }
              } else if (e.type === 'score') {
                countSoleMajorities(g.owner, seatM);
              }
            }
          }

          const sDen = Math.max(1, seasons);
          for (let p = 0; p < 4; p++) {
            seatM[p].finalScore = g.scores[p];
            let pr = 0, cs = 0;
            for (let i = 0; i < PROV.length; i++) {
              if (g.owner[i] === p) {
                pr++;
                if (g.castle[i]) cs++;
              }
            }
            seatM[p].provs = pr;
            seatM[p].castles = cs;
            seatM[p].battleWinRate = battles[p] > 0 ? (battlesWon[p] / battles[p]) * 100 : 0;
            seatM[p].avgBid = bidCnt[p] > 0 ? bidSum[p] / bidCnt[p] : 0;
            seatM[p].edictVanguardRate = (edictCnt[p][0] / sDen) * 100;
            seatM[p].edictCommerceRate = (edictCnt[p][1] / sDen) * 100;
            seatM[p].edictLevyRate = (edictCnt[p][2] / sDen) * 100;
            seatM[p].edictCastleRate = (edictCnt[p][3] / sDen) * 100;
          }

          const others = [0, 1, 2, 3].filter((p) => p !== solo);
          const m0 = seatM[solo];
          const m1 = {};
          for (const k of Object.keys(m0)) {
            m1[k] = (seatM[others[0]][k] + seatM[others[1]][k] + seatM[others[2]][k]) / 3;
          }

          const otherAvgScore = (g.scores[others[0]] + g.scores[others[1]] + g.scores[others[2]]) / 3;
          const winner = !g.winners || g.winners.length === 0 ? null : (g.winners.includes(solo) ? 0 : 1);

          return {
            winner,
            scores: [g.scores[solo], otherAvgScore],
            metrics: [m0, m1],
            rounds: g.round,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          provs: ['구니 수', '곳'],
          castles: ['성', '개'],
          regionMajorities: ['지방 1위', '회'],
          battleWinRate: ['전투 승률', '%'],
          towerStuck: ['탑에 걸린 병력', '개'],
          taxGold: ['징세 금', '금'],
          neutralCaptures: ['중립 점령', '곳'],
          avgBid: ['평균 입찰 금', '금'],
          edictVanguardRate: ['선봉령 선택 비율', '%'],
          edictCommerceRate: ['상인 보호령 선택 비율', '%'],
          edictLevyRate: ['모병령 선택 비율', '%'],
          edictCastleRate: ['축성 지원령 선택 비율', '%'],
        },
        // 4인: '선공 유리' 문장 대신 1좌석(학습 AI 1 + 기본 AI 3) 승률을 기준 25%와 비교
        seatSentence: (h) => `학습 AI가 한 자리만 맡고 나머지 세 자리는 기본 AI인 판에서 이긴 비율이 ${(h.seatWinRate[0] * 100).toFixed(1)}%였다(동등하면 25%, 좌석 유불리와는 무관한 수치).`,
        templates: {
          scoreW: ['결산 라운드(3·6라운드) 예상 점수 격차와 최종 승패 마진을 더 엄격하게 계산한다', '즉시 점수 격차보다 축성·병력 집결 같은 중장기 포석 비중을 높인다'],
          regionW: ['지방 1위 보너스(+3점)를 확보하거나 상대 1위를 깨는 영토 싸움에 더 집착한다', '지방 보너스 경합보다 전체 구니 수와 성 개수를 고르게 불리는 쪽을 택한다'],
          expandW: ['중립 구니를 빠르게 선점해 행동 카드 칸(최대 5장)과 빈 지방 거점을 넓히는 데 집중한다', '무리한 중립 확장보다 기존 영토 내실과 병력 축적을 우선한다'],
          castleW: ['성을 빠르게 올려 방어(+2)와 3·6라운드 누적 점수를 확실히 챙기는 전략을 선호한다', '축성보다 기동성 있는 진군과 영토 확장에 카드 칸을 더 과감히 투자한다'],
          frontierCastleW: ['적·중립과 맞닿은 국경 요충지에 성을 쌓아 전선을 굳히는 쪽을 중시한다', '국경 여부보다 당장 빼앗길 위험이 낮은 안전한 구니에 성을 세워 점수를 지킨다'],
          attackW: ['유리한 빈틈이 보이면 적극적으로 진군해 영토와 성을 쟁탈하는 공격적 운영을 택한다', '섣부른 공세보다 병력을 모으고 확실한 기회만 노리는 신중한 운영을 택한다'],
          towerW: ['안개 탑 큐브 구성과 승률을 엄격히 따져 불리한 전투와 낭인 증식을 피한다', '탑 변수가 있더라도 영토·점수 스윙이 크면 과감히 진군해 승부를 건다'],
          defenseW: ['큰 적 병력 옆의 취약 국경 구니를 징병·보강으로 철저히 지켜 실점을 최소화한다', '완벽한 수비보다 상대 빈틈을 먼저 찌르는 공격 교환을 더 선호한다'],
          recruitW: ['징병과 아군 집결로 전선에 두꺼운 타격 부대를 미리 쌓아 두는 데 힘쓴다', '병력 비축보다 징세·축성이나 즉각적인 진군으로 템포를 앞당긴다'],
          goldW: ['징세를 꾸준히 챙겨 무작위 행동 순서에서도 안전한 축성 자금(금 3+)을 미리 유지한다', '여유 금을 미리 쌓기보다 꼭 필요한 순간에만 징세하고 나머지 칸을 전투·징병에 쓴다'],
          leaderTargetW: ['점수 선두 가문의 영토와 성을 집중 견제해 1위 독주를 막는 데 힘을 싣는다', '특정 선두 견제보다 가장 따내기 쉬운 중립·취약 구니를 공략해 내 점수를 극대화한다'],
          orderRiskW: ['무작위 행동 순서로 취소될 수 있는 도박성 계획(금<3 축성 등)을 피하고 확실한 수를 택한다', '행동 순서 변수를 감수하더라도 성공 시 기대값이 큰 공격적 계획을 자주 시도한다'],
          bidW: ['칙령 공매에서 금을 과감히 투자해 원하는 칙령과 앞선 차례를 선점하려 한다', '공매 입찰 금을 아끼고 축성·내정 자금을 지키는 절약형 입찰을 선호한다'],
          vanguardW: ['1번 차례와 공격 +1을 주는 선봉령을 최우선으로 확보해 전투 우위를 노린다', '선봉령 집착을 줄이고 상황에 따라 축성·모병·상인 보호령을 유연하게 고른다'],
          edictEconW: ['축성 지원령·모병령·상인 보호령 같은 내정 칙령으로 자원과 성을 불리는 쪽을 중시한다', '내정 칙령보다 선봉령과 빠른 행동 차례를 확보하는 쪽을 더 선호한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.daimyo = adapter;
}(typeof self !== 'undefined' ? self : this));
