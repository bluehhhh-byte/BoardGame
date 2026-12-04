/* 전략 연구소 어댑터 — #19 모자이크 광장 (Mosaic Plaza)
 * Node(strategy-lab/train.mjs)와 브라우저 워커(strategy-lab/worker.js) 공용.
 */
(function (root) {
  'use strict';

  const files = ['plaza/js/engine.js', 'plaza/js/ai.js'];

  function register(Lab) {
    Lab.registerGame('plaza', (deps) => {
      const isNode = typeof module !== 'undefined' && module.exports && typeof require === 'function';
      const PlazaEngine = (deps && deps.PlazaEngine) || (root && root.PlazaEngine) || (isNode ? require('../../plaza/js/engine.js') : null);
      const rawAI = (deps && deps.PlazaAI) || (root && root.PlazaAI) || (isNode ? require('../../plaza/js/ai.js') : null);
      const PlazaAI = rawAI && rawAI.PlazaAI ? rawAI.PlazaAI : rawAI;
      if (!PlazaEngine || !PlazaAI) return null;

      const { PlazaGame, SIZE, WILD, CORNERS, GEMS } = PlazaEngine;
      const bounds = Object.fromEntries(PlazaAI.FEATURES.map((f) => [f.key, [f.min, f.max]]));

      // 막기 지표용 길이-5 창 사전 계산
      const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
      const IS_CORNER = new Uint8Array(64);
      for (let i = 0; i < CORNERS.length; i++) IS_CORNER[CORNERS[i]] = 1;
      const CELL_WINS = Array.from({ length: 64 }, () => []);
      for (let dir = 0; dir < DIRS.length; dir++) {
        const [dr, dc] = DIRS[dir];
        for (let r = 0; r < SIZE; r++) {
          for (let c = 0; c < SIZE; c++) {
            const er = r + 4 * dr, ec = c + 4 * dc;
            if (er < 0 || er >= SIZE || ec < 0 || ec >= SIZE) continue;
            const w = [];
            for (let k = 0; k < 5; k++) w.push((r + k * dr) * SIZE + (c + k * dc));
            for (let k = 0; k < 5; k++) CELL_WINS[w[k]].push(w);
          }
        }
      }

      /** cell에 놓기(place) 또는 제거(remove)가 상대의 유효한 4칸 위협을 끊었는지 판정 */
      function isThreatBlock(g, p, mv) {
        if (mv.type !== 'place' && mv.type !== 'remove') return false;
        const opp = 1 - p;
        const cell = mv.cell;
        const ws = CELL_WINS[cell];
        const oppPats = g.patterns[opp];
        for (let i = 0; i < ws.length; i++) {
          const w = ws[i];
          let oppCnt = 0;
          let blocked = false;
          for (let k = 0; k < 5; k++) {
            const c = w[k];
            if (IS_CORNER[c]) { oppCnt++; continue; }
            const v = g.cells[c];
            if (v === opp) oppCnt++;
            else if (v === p) { blocked = true; break; }
          }
          if (blocked || oppCnt !== 4) continue;
          // 기존 상대 무늬와 2칸 이상 겹치면 유효한 위협이 아님
          let overlapBad = false;
          for (let j = 0; j < oppPats.length; j++) {
            const pt = oppPats[j];
            let ov = 0;
            for (let k = 0; k < 5; k++) if (pt.includes(w[k])) ov++;
            if (ov >= 2) { overlapBad = true; break; }
          }
          if (!overlapBad) return true;
        }
        return false;
      }

      return {
        name: '모자이크 광장',
        variants: [],
        defaults: PlazaAI.DEFAULT_WEIGHTS,
        bounds,
        needs: {},
        preset: { gens: 24, pop: 22, seeds: 100, holdout: 1000 },
        play(policies, seed) {
          const g = new PlazaGame({ seed });
          const rng = Lab.mulberry32(seed ^ 0x5bd1e995);
          const m = [0, 1].map(() => ({
            finalScore: 0,
            patterns: 0,
            gemPatterns: 0,
            blocks: 0,
            cracks: 0,
            wilds: 0,
            swaps: 0,
            stones: 0,
            gemStones: 0,
            passes: 0,
          }));

          let guard = 0;
          while (!g.isOver && guard++ < 400) {
            const p = g.current;
            const mv = PlazaAI.choose(g, rng, policies[p]);
            if (!mv) break;
            if (isThreatBlock(g, p, mv)) m[p].blocks++;
            const ev = g.play(mv);
            for (let i = 0; i < ev.length; i++) {
              const e = ev[i];
              if (e.type === 'place') {
                if (e.card === WILD) m[e.player].wilds++;
              } else if (e.type === 'remove') {
                m[e.player].cracks++;
              } else if (e.type === 'swap') {
                m[e.player].swaps++;
              } else if (e.type === 'pass') {
                m[e.player].passes++;
              } else if (e.type === 'pattern') {
                m[e.player].patterns++;
                if (e.gem) m[e.player].gemPatterns++;
              }
            }
          }

          for (const i of [0, 1]) {
            m[i].finalScore = g.score[i];
            let s = 0, gs = 0;
            for (let c = 0; c < 64; c++) {
              if (g.cells[c] === i) {
                s++;
                if (GEMS.includes(c)) gs++;
              }
            }
            m[i].stones = s;
            m[i].gemStones = gs;
          }

          return {
            winner: g.winner === undefined ? null : g.winner,
            scores: g.score.slice(),
            metrics: m,
            turns: g.turn,
          };
        },
        metricNames: {
          finalScore: ['최종 점수', '점'],
          patterns: ['완성 무늬', '개'],
          gemPatterns: ['보석 무늬', '개'],
          blocks: ['막기', '번'],
          cracks: ['균열 사용', '번'],
          wilds: ['바람 사용', '번'],
          swaps: ['바꾸기', '번'],
          stones: ['판 위 돌', '개'],
          gemStones: ['보석 칸 점유', '개'],
          passes: ['쉼', '번'],
        },
        templates: {
          lineBuildW: ['내 다섯 줄 후보를 빠르게 키우는 공격적 전개에 더 무게를 둔다', '내 줄을 서둘러 늘리기보다 상대 견제와 좋은 자리 선점을 중시한다'],
          gemMultW: ['중앙 보석 4칸을 지나는 2점 무늬 줄을 강하게 우선한다', '중앙 보석 줄에 치우치지 않고 외곽·분수 줄까지 고르게 노린다'],
          patternNowW: ['기회가 오면 비-승리 무늬라도 바로 완성해 점수와 잠긴 돌을 확보한다', '당장 1점을 따기보다 더 큰 보석 줄이나 이중 위협을 준비하는 편을 택한다'],
          blockW: ['상대가 3~4칸을 잇는 위협 줄을 적극적으로 막아 실점을 차단한다', '방어에 손을 쓰기보다 내 다섯 줄을 먼저 완성하는 속도전을 선호한다'],
          forkW: ['두 방향 이상 동시에 위협하는 교차점·이중 위협 포석을 중시한다', '교차 포석보다 단일 유력 줄을 곧바로 밀어붙이는 편을 택한다'],
          handSynergyW: ['현재 손패로 이어 붙일 수 있는 줄에 돌을 집중해 연계 완성력을 높인다', '당장 손에 든 카드 연계보다 판 전체의 장기적 가능성을 우선한다'],
          wildSaveW: ['바람(만능) 카드를 평소에는 아껴 두었다가 결정적 완성·막기에만 쓴다', '바람 카드를 아끼지 않고 중반 보석·교차점 선점에 과감히 투입한다'],
          crackW: ['균열로 상대 유력 돌을 적극적으로 깨고 막힌 내 줄의 길을 연다', '균열의 파괴 효과보다 내 돌을 직접 놓는 전개 속도를 우선한다'],
          crackSaveW: ['균열 카드를 평소에는 아껴 두었다가 결정적 위협에만 쓴다', '균열 카드를 아끼지 않고 상대 핵심 돌이 보이면 일찍 깨 버린다'],
          twinUrgencyW: ['짝칸이 이미 찬 무늬 카드를 먼저 써서 손패가 죽지 않게 관리한다', '짝칸 소진 여부보다 지금 판에서 가장 강한 자리 선택을 우선한다'],
          centerW: ['중앙 보석과 분수 인접처럼 여러 줄이 지나는 요충지를 먼저 잡는다', '자리 자체의 중심성보다 현재 이어지는 구체적 줄과 위협을 우선한다'],
        },
      };
    });
  }

  const adapter = { files, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = adapter;
  root.StrategyLabAdapters = root.StrategyLabAdapters || {};
  root.StrategyLabAdapters.plaza = adapter;
}(typeof self !== 'undefined' ? self : this));
