/* 등롱 잇기 (Lantern Lines) AI — UMD: 전역 LanternAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES } */
(function (root) {
  'use strict';

  const LanternEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.LanternEngine;

  const { CELLS, cellIndex, neighbors } = LanternEngine;
  const LINE_DIRS = [[1, 0], [0, 1], [1, -1]];
  const N_CELLS = CELLS.length;

  // 육각 판(37칸)의 모든 4칸 직선 창(48개)과 칸별 소속 창 사전 계산
  const WINDOWS = [];
  const CELL_WINDOWS = Array.from({ length: N_CELLS }, () => []);
  for (let i = 0; i < N_CELLS; i++) {
    const { q, r } = CELLS[i];
    for (const [dq, dr] of LINE_DIRS) {
      const c1 = cellIndex(q + dq, r + dr);
      const c2 = cellIndex(q + 2 * dq, r + 2 * dr);
      const c3 = cellIndex(q + 3 * dq, r + 3 * dr);
      if (c1 >= 0 && c2 >= 0 && c3 >= 0) {
        const wIdx = WINDOWS.length;
        WINDOWS.push([i, c1, c2, c3]);
        CELL_WINDOWS[i].push(wIdx);
        CELL_WINDOWS[c1].push(wIdx);
        CELL_WINDOWS[c2].push(wIdx);
        CELL_WINDOWS[c3].push(wIdx);
      }
    }
  }

  // 중심 근접도: (0,0) = 1.0, 고리1 = 0.667, 고리2 = 0.333, 외곽 = 0.0
  const CENTER_SCORE = CELLS.map(({ q, r }) => {
    const dist = (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
    return (3 - dist) / 3;
  });

  // 칸별 이웃 수 (내부 6, 변 4, 모서리 3)
  const NB_CACHE = CELLS.map((_, i) => neighbors(i));

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'myLine3', label: '내 3줄 위협', min: 0.5, max: 12 },
    { key: 'myLine2', label: '내 2줄 전개', min: 0, max: 5 },
    { key: 'oppThreat', label: '상대 3줄 차단', min: 4, max: 40 },
    { key: 'oppLine2', label: '상대 2줄 견제', min: 0, max: 5 },
    { key: 'forkW', label: '양면 위협', min: 0, max: 12 },
    { key: 'coverOpp', label: '상대 등롱 덮기', min: -2, max: 6 },
    { key: 'cardSaveW', label: '큰 카드 아끼기', min: -2, max: 6 },
    { key: 'securityW', label: '덮임 방어', min: -1, max: 5 },
    { key: 'centerW', label: '가운데 장악', min: -1, max: 4 },
    { key: 'cellDiffW', label: '칸 점유 우위', min: -1, max: 4 },
  ];

  /**
   * 기본 평가 가중치 (사람이 직관적으로 정한 기준선).
   * 전략 연구소가 자기대국으로 이 가중치를 최적화한다.
   */
  const DEFAULT_WEIGHTS = {
    myLine3: 3.5,
    myLine2: 1.0,
    oppThreat: 18.0,
    oppLine2: 1.1,
    forkW: 2.5,
    coverOpp: 0.8,
    cardSaveW: 1.0,
    securityW: 0.6,
    centerW: 0.7,
    cellDiffW: 0.5,
  };

  /** 공개된 played 목록에서 밝기별 남은 장수(1..9)와 총 남은 장수를 계산 */
  function remainingPool(played) {
    const rem = new Int8Array(10);
    for (let v = 1; v <= 9; v++) rem[v] = 2;
    for (let i = 0; i < played.length; i++) {
      const v = played[i];
      if (rem[v] > 0) rem[v]--;
    }
    let total = 0;
    for (let v = 1; v <= 9; v++) total += rem[v];
    return { rem, total };
  }

  /**
   * 남은 카드 풀에서 손패 크기(handSize: 1 또는 2) 안에 threshold보다 큰 카드가
   * 적어도 1장 들어 있을 확률 (초기하 분포, 공개 정보만 사용).
   */
  function coverProbTable(rem, total, handSize) {
    const prob = new Float64Array(10);
    if (total <= 0 || handSize <= 0) return prob;
    let above = 0;
    for (let v = 9; v >= 0; v--) {
      if (above <= 0) {
        prob[v] = 0;
      } else if (handSize === 1 || total <= 1) {
        prob[v] = Math.min(1, above / total);
      } else {
        const notAbove = total - above;
        prob[v] = notAbove <= 1 ? 1 : 1 - (notAbove * (notAbove - 1)) / (total * (total - 1));
      }
      if (v >= 1) above += rem[v];
    }
    return prob;
  }

  /** 이 수가 즉시 4줄 승리를 만드는지 빠른 사전 판정 */
  function completesLine(board, cell, me) {
    const ws = CELL_WINDOWS[cell];
    for (let k = 0; k < ws.length; k++) {
      const w = WINDOWS[ws[k]];
      let ok = true;
      for (let j = 0; j < 4; j++) {
        const idx = w[j];
        if (idx === cell) continue;
        const c = board[idx];
        if (!c || c.p !== me) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }

  function choose(game, rng, weights) {
    const legalMoves = game.legalMoves();
    if (!legalMoves.length) return null;
    if (legalMoves.length === 1) return legalMoves[0];

    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;
    const me = game.current;
    const opp = 1 - me;

    // 1) 즉시 승리 수 확인 (4줄 완성 또는 마지막 수 소진 승리) — game.clone()으로 검증
    const nearEnd = game.decks[me].length === 0 && game.hands[me].length <= 1;
    for (let i = 0; i < legalMoves.length; i++) {
      const m = legalMoves[i];
      if (nearEnd || completesLine(game.board, m.cell, me)) {
        const sim = game.clone();
        sim.play(m);
        if (sim.isOver && sim.winner === me) return m;
      }
    }

    // 공개 정보로 상대 남은 카드 분포 계산 (상대 손패·덱 비공개 유지)
    const oppPool = remainingPool(game.played[opp]);
    const oppHandSize = Math.min(2, oppPool.total);
    const oppCover = coverProbTable(oppPool.rem, oppPool.total, oppHandSize);

    // 내 남은 카드 풀 (손패 중 남는 1장 + 내 남은 덱)
    const myPool = remainingPool(game.played[me]);
    const myHand = game.hands[me];
    const progress = Math.min(1, game.turn / 32); // 0(초반) → 1(후반)

    // 로컬 보드 복사본(원본 game은 절대 변경하지 않음)
    const board = game.board.slice();

    // 각 수마다 내 다음 손패 기준 덮기 확률 테이블을 캐시(최대 밝기 2종)
    const myCoverByVal = Object.create(null);
    function getMyCover(spentV) {
      if (myCoverByVal[spentV]) return myCoverByVal[spentV];
      // 내가 spentV를 내고 난 뒤 남은 손패 1장(있다면) + 덱에서 1장 보충
      const remAfter = myPool.rem.slice();
      if (remAfter[spentV] > 0) remAfter[spentV]--;
      let remTotal = Math.max(0, myPool.total - 1);
      // 손패에 남은 다른 1장은 확정 보유
      let keptV = 0;
      if (myHand.length === 2) {
        keptV = myHand[0] === spentV ? myHand[1] : myHand[0];
        if (remAfter[keptV] > 0) { remAfter[keptV]--; remTotal = Math.max(0, remTotal - 1); }
      }
      const drawProb = coverProbTable(remAfter, remTotal, game.decks[me].length > 0 ? 1 : 0);
      const tbl = new Float64Array(10);
      for (let t = 0; t <= 9; t++) {
        if (keptV > t) tbl[t] = 1;
        else tbl[t] = drawProb[t];
      }
      myCoverByVal[spentV] = tbl;
      return tbl;
    }

    // 현재 판의 기준 통계(필요한 경우 비교용)
    let bestMove = legalMoves[0];
    let bestScore = -Infinity;

    // 양면 위협 판정용 재사용 배열
    const myWinCell = new Uint8Array(N_CELLS);

    for (let mi = 0; mi < legalMoves.length; mi++) {
      const m = legalMoves[mi];
      const cell = m.cell;
      const v = m.v;
      const prev = board[cell];
      const myCover = getMyCover(v);

      // 임시 착수
      board[cell] = { p: me, v };

      // 모든 4칸 창 평가
      let myLine3 = 0;
      let myLine2 = 0;
      let oppLine2 = 0;
      let oppThreatSum = 0;
      let myWinTargets = 0;
      let oppMinThresh = 10; // 상대가 다음 턴에 즉시 이기기 위해 넘어야 할 최소 밝기 (0 = 빈칸)

      myWinCell.fill(0);

      for (let wIdx = 0; wIdx < WINDOWS.length; wIdx++) {
        const w = WINDOWS[wIdx];
        let mc = 0, oc = 0;
        let lastNonMe = -1, lastNonOpp = -1;
        let oppMaxV = 0, meMaxV = 0;
        let meMinV = 10, oppMinV = 10;

        for (let j = 0; j < 4; j++) {
          const idx = w[j];
          const c = board[idx];
          if (!c) {
            lastNonMe = idx;
            lastNonOpp = idx;
          } else if (c.p === me) {
            mc++;
            lastNonOpp = idx;
            if (c.v > meMaxV) meMaxV = c.v;
            if (c.v < meMinV) meMinV = c.v;
          } else {
            oc++;
            lastNonMe = idx;
            if (c.v > oppMaxV) oppMaxV = c.v;
            if (c.v < oppMinV) oppMinV = c.v;
          }
        }

        // 내 3줄 위협
        if (mc === 3) {
          const target = board[lastNonMe];
          const pFill = target ? myCover[target.v] : (myPool.total > 1 ? 1 : 0);
          // 내 3줄의 가장 약한 돌이 상대에게 덮일 위험을 반영
          const stability = 0.55 + 0.45 * (1 - oppCover[meMinV]);
          myLine3 += pFill * stability;
          if (pFill >= 0.45 && !myWinCell[lastNonMe]) {
            myWinCell[lastNonMe] = 1;
            myWinTargets++;
          }
        } else if (mc === 2) {
          if (oc === 0) {
            myLine2 += 1.0;
          } else if (oc === 1) {
            // 상대 돌 1개가 끼어 있어도 내가 덮을 수 있으면 살아 있는 줄
            myLine2 += 0.4 * myCover[oppMaxV];
          }
        }

        // 상대 3줄 즉시 위협
        if (oc === 3) {
          const target = board[lastNonOpp];
          const thresh = target ? target.v : 0;
          const pOppWin = oppCover[thresh];
          if (pOppWin > 0) {
            oppThreatSum += pOppWin;
            if (thresh < oppMinThresh) oppMinThresh = thresh;
          }
        } else if (oc === 2) {
          if (mc === 0) {
            oppLine2 += 1.0;
          } else if (mc === 1) {
            oppLine2 += 0.4 * oppCover[meMaxV];
          }
        }
      }

      // 상대 즉시 승리 확률: 가장 막기 쉬운 위협 칸 기준 + 다중 위협 가중
      const oppImmediateProb = oppMinThresh < 10 ? oppCover[oppMinThresh] : 0;
      const oppThreatVal = oppImmediateProb + 0.3 * Math.max(0, oppThreatSum - oppImmediateProb);

      // 양면 위협(포크): 2곳 이상에서 다음 수 승리 가능
      const forkVal = myWinTargets >= 2 ? (myWinTargets - 1) : 0;

      // 판 점유, 중심 장악, 밝기 합, 내 돌 안전도
      let myCells = 0, oppCells = 0, mySum = 0, oppSum = 0;
      let centerDiff = 0;
      let securityDiff = 0;
      for (let i = 0; i < N_CELLS; i++) {
        const c = board[i];
        if (!c) continue;
        if (c.p === me) {
          myCells++;
          mySum += c.v;
          centerDiff += CENTER_SCORE[i];
          securityDiff += (1 - oppCover[c.v]) * (0.4 + 0.6 * CENTER_SCORE[i]);
        } else {
          oppCells++;
          oppSum += c.v;
          centerDiff -= CENTER_SCORE[i];
          securityDiff -= (1 - myCover[c.v]) * (0.4 + 0.6 * CENTER_SCORE[i]);
        }
      }

      // 덮기 가치 (상대 돌을 덮으면 +, 내 돌을 덮으면 카드 소모 감점)
      let coverVal = 0;
      if (prev) {
        if (prev.p === opp) {
          coverVal = 1.0 + (prev.v / 9) * 0.4;
        } else {
          // 내 돌을 덮는 것은 일반적으로 손해(단, 상대 3줄 방어 보강이면 oppThreat 감소가 이를 상쇄)
          coverVal = -1.2 - (prev.v / 9) * 0.4;
        }
      }

      // 큰 카드 아끼기: 초중반에 불필요하게 큰 카드를 쓰면 비용(후반에는 아낄 이유 감소)
      const excessV = prev ? (v - prev.v - 1) / 8 : (v - 1) / 8;
      const cardCost = excessV * (1 - 0.55 * progress);

      // 칸 점유 및 소진 대비 (후반일수록 칸 수·밝기 합이 중요)
      const endgameBoost = 1 + 0.8 * progress;
      const cellDiffVal = ((myCells - oppCells) + (mySum - oppSum) / 18) * endgameBoost;

      // 이웃 연결성 보너스(미세 동점 해소)
      let adjMine = 0;
      const nbs = NB_CACHE[cell];
      for (let k = 0; k < nbs.length; k++) {
        const nc = board[nbs[k]];
        if (nc && nc.p === me) adjMine++;
      }

      const score =
        W.myLine3 * myLine3 +
        W.myLine2 * myLine2 -
        W.oppThreat * oppThreatVal -
        W.oppLine2 * oppLine2 +
        W.forkW * forkVal +
        W.coverOpp * coverVal -
        W.cardSaveW * cardCost +
        W.securityW * securityDiff +
        W.centerW * centerDiff +
        W.cellDiffW * cellDiffVal +
        0.02 * adjMine;

      // 복원
      board[cell] = prev;

      if (score > bestScore || (score === bestScore && rand() > 0.5)) {
        bestScore = score;
        bestMove = m;
      }
    }

    return bestMove;
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LanternAI = api;
}(typeof self !== 'undefined' ? self : this));
