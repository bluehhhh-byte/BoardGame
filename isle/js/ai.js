/* 군도 쟁탈 (Isle Claim) AI — UMD: 전역 IsleAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES } */
(function (root) {
  'use strict';

  const IsleEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.IsleEngine;

  const { EDGES, ISLAND_EDGES } = IsleEngine;

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'claimW', label: '섬 차지 가치', min: 1.0, max: 12.0 },
    { key: 'pearlW', label: '진주 보너스', min: 0.5, max: 12.0 },
    { key: 'lightW', label: '등대 추가 차례', min: 0.0, max: 12.0 },
    { key: 'chainW', label: '등대 연쇄 이득', min: 0.0, max: 10.0 },
    { key: 'giveawayW', label: '마지막 해협 경계', min: 0.0, max: 12.0 },
    { key: 'leadW', label: '미결 섬 세력 우위', min: 0.0, max: 6.0 },
    { key: 'sharedW', label: '안쪽 해협 활용', min: -1.0, max: 5.0 },
    { key: 'saveBigW', label: '큰 깃발 아끼기', min: -1.0, max: 6.0 },
    { key: 'tieAvoidW', label: '무주도 회피', min: -3.0, max: 6.0 },
    { key: 'bonusFocusW', label: '보너스 섬 집중', min: -1.0, max: 5.0 },
  ];

  /**
   * 기본 평가 가중치 (사람이 직관적으로 정한 기준선).
   * 전략 연구소가 자기대국으로 이 가중치를 최적화한다.
   */
  const DEFAULT_WEIGHTS = {
    claimW: 5.0,
    pearlW: 4.8,
    lightW: 3.6,
    chainW: 2.6,
    giveawayW: 4.2,
    leadW: 1.8,
    sharedW: 1.2,
    saveBigW: 1.5,
    tieAvoidW: 0.8,
    bonusFocusW: 1.1,
  };

  /**
   * 공개된 상대 미배치 풀(손패+주머니 합산 빈도, 손패 개별 내용은 비공개 유지)에서
   * 상대 손패(handSize: 0|1|2)에 k 이상 값이 최소 1개 들어 있을 확률 테이블(k=1..7)을 계산한다.
   */
  function buildOppProbGe(oppRem, oppTotal, oppHandSize) {
    const ge = new Float64Array(8); // ge[7] = 0
    if (oppTotal <= 0 || oppHandSize <= 0) return ge;
    let good = 0;
    for (let k = 6; k >= 1; k--) {
      good += oppRem[k];
      if (good <= 0) {
        ge[k] = 0;
      } else if (oppHandSize === 1 || oppTotal <= 1) {
        ge[k] = Math.min(1, good / oppTotal);
      } else {
        const bad = oppTotal - good;
        ge[k] = bad < 2 ? 1 : 1 - (bad * (bad - 1)) / (oppTotal * (oppTotal - 1));
      }
    }
    return ge;
  }

  /**
   * 다음 차례가 상대일 때, 빈 해협이 1개 남은 섬(empty=1)의 기대 가치(내 점수 - 상대 점수 관점).
   */
  function evalOneEmptyOppTurn(diff, bon, oppProbGe, W) {
    let pOppWin, pOppTie;
    if (diff < 0) {
      pOppWin = 1;
      pOppTie = 0;
    } else if (diff >= 6) {
      pOppWin = 0;
      pOppTie = diff === 6 ? oppProbGe[6] : 0;
    } else {
      pOppWin = oppProbGe[diff + 1];
      pOppTie = oppProbGe[diff] - pOppWin;
    }
    const pMeWin = Math.max(0, 1 - pOppWin - pOppTie);

    const expOwn = (pMeWin - pOppWin) * W.claimW - pOppTie * 0.5 * W.tieAvoidW;
    const bonLoss = bon === 'pearl' ? W.pearlW : bon === 'light' ? W.lightW * 0.85 : 0;

    let oppGift;
    if (bon === 'pearl') oppGift = 0.65 + 0.35 * pOppWin + 0.15 * pOppTie;
    else if (bon === 'light') oppGift = 0.6 + 0.35 * pOppWin + 0.15 * pOppTie;
    else oppGift = pOppWin + 0.28 * pOppTie;

    return expOwn - bonLoss - W.giveawayW * oppGift;
  }

  /**
   * 다음 차례가 나일 때(등대 추가 차례 또는 상대 타일 소진), 빈 해협이 1개 남은 섬의 기대 가치.
   */
  function evalOneEmptyMyTurn(diff, bon, myNextV, W) {
    const newDiff = diff + myNextV;
    const own = newDiff > 0 ? W.claimW : newDiff < 0 ? -W.claimW : -0.5 * W.tieAvoidW;
    const bonGain = bon === 'pearl' ? W.pearlW : bon === 'light' ? W.lightW * 0.7 : 0;
    return 0.85 * (own + bonGain);
  }

  /**
   * 섬 상태 평가 (empty: 0..4, diff: 내 합 - 상대 합, bon: 'pearl'|'light'|'storm')
   */
  function evalIslandState(empty, diff, bon, nextIsMe, oppProbGe, oppTotal, myRemAfter, oppAvg, myNextV, W) {
    if (empty === 0) {
      // 내가 방금 완성한 섬 (등대 보너스는 수 단위에서 1회 합산)
      let v = diff > 0 ? (W.claimW + 0.04) : diff < 0 ? (-W.claimW - 0.04) : (-0.5 * W.tieAvoidW);
      if (bon === 'pearl') v += W.pearlW;
      return v;
    }

    // 내 마지막 타일을 방금 냈다면 남은 빈 해협은 모두 상대가 채운다
    if (myRemAfter === 0 && oppTotal > 0) {
      const bonLoss = bon === 'pearl' ? W.pearlW : 0;
      if (empty === 1) {
        return evalOneEmptyOppTurn(diff, bon, oppProbGe, W);
      }
      const projDiff = diff - empty * oppAvg;
      const own = Math.tanh(projDiff / 3.5) * W.claimW;
      return own - bonLoss;
    }

    if (empty === 1) {
      if (nextIsMe || oppTotal === 0) {
        return evalOneEmptyMyTurn(diff, bon, myNextV, W);
      }
      return evalOneEmptyOppTurn(diff, bon, oppProbGe, W);
    }

    if (empty === 4) return 0;

    // empty === 2 또는 3: 미결 섬의 세력 우위 평가
    const bonMult = bon === 'storm' ? 1.0 : (1.0 + 0.18 * W.bonusFocusW);
    if (empty === 2) {
      const t = Math.tanh(diff / 4.3);
      return (W.claimW * 0.42 + W.leadW * 0.85) * t * bonMult;
    }
    // empty === 3
    const t = Math.tanh(diff / 5.5);
    return (W.claimW * 0.18 + W.leadW * 0.42) * t * bonMult;
  }

  function choose(game, rng, weights) {
    const legalMoves = game.legalMoves();
    if (!legalMoves.length) return null;
    if (legalMoves.length === 1) return legalMoves[0];

    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;
    const me = game.current;
    const opp = 1 - me;

    // 1. 공개 정보로 상대 남은 타일 분포 계산 (상대 손패·주머니를 합산한 빈도만 사용, 손패 개별 내용 비공개)
    const oppRem = new Int8Array(7);
    let oppTotal = 0;
    let oppSumRem = 0;
    const oppHand = game.hands[opp];
    const oppBag = game.bags[opp];
    for (let i = 0; i < oppHand.length; i++) {
      const v = oppHand[i];
      oppRem[v]++; oppTotal++; oppSumRem += v;
    }
    for (let i = 0; i < oppBag.length; i++) {
      const v = oppBag[i];
      oppRem[v]++; oppTotal++; oppSumRem += v;
    }
    const oppHandSize = oppHand.length;
    const oppProbGe = buildOppProbGe(oppRem, oppTotal, oppHandSize);
    const oppAvg = oppTotal > 0 ? oppSumRem / oppTotal : 3.15;

    // 2. 내 남은 타일 정보 (내 손패 + 내 주머니 빈도 평균, 뽑기 순서는 보지 않음)
    const myHand = game.hands[me];
    const myBag = game.bags[me];
    let myBagSum = 0;
    for (let i = 0; i < myBag.length; i++) myBagSum += myBag[i];
    const myBagAvg = myBag.length > 0 ? myBagSum / myBag.length : 0;
    const myRemAfter = myHand.length + myBag.length - 1;
    const progress = game.turn / 40;

    // 각 후보 값 v를 낸 뒤 다음 차례에 내가 쓸 수 있는 대표 타일 크기(남은 손패 vs 주머니 평균)
    const nextValBySpent = new Float64Array(7);
    for (let v = 1; v <= 6; v++) {
      let kept = 0;
      if (myHand.length >= 2) {
        kept = myHand[0] === v ? myHand[1] : myHand[0];
      }
      if (kept > 0 && myBag.length > 0) {
        nextValBySpent[v] = Math.max(kept, myBagAvg);
      } else {
        nextValBySpent[v] = kept || myBagAvg || 3;
      }
    }

    // 3. 16개 섬의 현재 상태 사전 계산
    const islEmpty = new Int8Array(16);
    const islDiff = new Int8Array(16);
    const islLastEdge = new Int8Array(16); // empty === 1일 때 남은 마지막 해협 번호
    const baseVal = new Float64Array(16);
    const edges = game.edges;
    const bonus = game.bonus;

    // 현재 empty === 1인 섬들의 마지막 해협 목록 (등대 연쇄 탐색용)
    const oneEmptyEdges = [];
    const oneEmptySeen = new Uint8Array(40);

    for (let i = 0; i < 16; i++) {
      const ie = ISLAND_EDGES[i];
      let emp = 0;
      let diff = 0;
      let lastE = -1;
      for (let k = 0; k < 4; k++) {
        const eIdx = ie[k];
        const t = edges[eIdx];
        if (!t) {
          emp++;
          lastE = eIdx;
        } else if (t.p === me) {
          diff += t.v;
        } else {
          diff -= t.v;
        }
      }
      islEmpty[i] = emp;
      islDiff[i] = diff;
      islLastEdge[i] = lastE;

      // 기준 상태 가치(다음 차례가 상대일 때 기준; 모든 수에 공통 기준선)
      if (emp === 0) {
        baseVal[i] = 0; // 이미 결판난 섬은 더 이상 변하지 않음
      } else {
        baseVal[i] = evalIslandState(emp, diff, bonus[i], oppTotal === 0, oppProbGe, oppTotal, myRemAfter + 1, oppAvg, 3.15, W);
        if (emp === 1 && lastE >= 0 && !oneEmptySeen[lastE]) {
          oneEmptySeen[lastE] = 1;
          oneEmptyEdges.push(lastE);
        }
      }
    }

    // 4. 합법 수 평가
    let bestMove = legalMoves[0];
    let bestScore = -Infinity;

    for (let mi = 0; mi < legalMoves.length; mi++) {
      const m = legalMoves[mi];
      const eIdx = m.edge;
      const v = m.v;
      const adj = EDGES[eIdx].islands;
      const nAdj = adj.length;

      // 이 수로 등대 추가 차례가 발생하는지 확인
      let triggersLight = false;
      let activeAdj = 0;
      let completedCount = 0;
      for (let k = 0; k < nAdj; k++) {
        const isl = adj[k];
        const emp = islEmpty[isl];
        if (emp > 0) activeAdj++;
        if (emp === 1) {
          completedCount++;
          if (bonus[isl] === 'light') triggersLight = true;
        }
      }
      const getsExtra = triggersLight && myRemAfter > 0;
      const nextIsMe = getsExtra || oppTotal === 0;
      const myNextV = nextValBySpent[v];

      // 4a. 인접 섬 상태 변화량(delta)
      let score = 0;
      let overkill = 0;
      for (let k = 0; k < nAdj; k++) {
        const isl = adj[k];
        const emp = islEmpty[isl];
        if (emp === 0) continue;
        const newEmp = emp - 1;
        const newDiff = islDiff[isl] + v;
        const afterV = evalIslandState(newEmp, newDiff, bonus[isl], nextIsMe, oppProbGe, oppTotal, myRemAfter, oppAvg, myNextV, W);
        score += afterV - baseVal[isl];

        // 완성 시 과투자(오버킬) 측정
        if (newEmp === 0) {
          if (newDiff > 0) {
            const needed = Math.max(0, -islDiff[isl] + 1);
            if (v > needed) overkill += (v - needed) / 5;
          } else if (newDiff < 0) {
            // 어차피 지는 섬에 1보다 큰 타일을 씀
            overkill += (v - 1) / 5;
          }
        }
      }

      // 4b. 등대 추가 차례 및 연쇄 이득 평가
      if (getsExtra) {
        score += W.lightW;

        // 추가 차례에 바로 완성할 수 있는 최고 해협 탐색 (기존 empty=1 해협 + 방금 1칸 남게 된 옆 섬)
        let bestChainGain = 0;
        const followVal = myNextV;

        // 기존 empty=1 해협 중 m.edge가 아닌 것
        for (let ci = 0; ci < oneEmptyEdges.length; ci++) {
          const ce = oneEmptyEdges[ci];
          if (ce === eIdx) continue;
          const cAdj = EDGES[ce].islands;
          let cGain = 0;
          let cLight = false;
          for (let j = 0; j < cAdj.length; j++) {
            const cIsl = cAdj[j];
            if (islEmpty[cIsl] !== 1) continue;
            const dAfter = islDiff[cIsl] + followVal;
            const ownAfter = dAfter > 0 ? W.claimW : dAfter < 0 ? -W.claimW : -0.5 * W.tieAvoidW;
            const bonAfter = bonus[cIsl] === 'pearl' ? W.pearlW : 0;
            if (bonus[cIsl] === 'light') cLight = true;
            // 상대에게 넘겼을 때(baseVal[cIsl]) 대비 내가 직접 완성할 때의 스윙
            const swing = (ownAfter + bonAfter) - baseVal[cIsl];
            if (swing > 0) cGain += swing;
          }
          if (cLight && myRemAfter > 1) cGain += W.lightW * 0.55;
          if (cGain > bestChainGain) bestChainGain = cGain;
        }

        // 방금 m.edge가 인접한 또 다른 섬을 empty === 1로 만들었다면, 그 섬의 마지막 해협도 즉시 완성 가능
        if (nAdj === 2) {
          for (let k = 0; k < 2; k++) {
            const otherIsl = adj[k];
            if (islEmpty[otherIsl] === 2) {
              const dAfter = islDiff[otherIsl] + v + followVal;
              const ownAfter = dAfter > 0 ? W.claimW : dAfter < 0 ? -W.claimW : -0.5 * W.tieAvoidW;
              const bonAfter = bonus[otherIsl] === 'pearl' ? W.pearlW : (bonus[otherIsl] === 'light' && myRemAfter > 1 ? W.lightW * 0.55 : 0);
              const oppIfNoExtra = evalOneEmptyOppTurn(islDiff[otherIsl] + v, bonus[otherIsl], oppProbGe, W);
              const swing = (ownAfter + bonAfter) - oppIfNoExtra;
              if (swing > bestChainGain) bestChainGain = swing;
            }
          }
        }

        // 연쇄 이득을 chainW로 정규화해 반영 (claimW 기준 스케일)
        if (bestChainGain > 0) {
          score += W.chainW * (bestChainGain / Math.max(1, W.claimW));
        }
      }

      // 4c. 안쪽 공유 해협 가치 (양쪽 섬이 모두 살아 있을 때 큰 타일일수록 효율 2배)
      if (activeAdj === 2) {
        const sharedBase = completedCount === 2 ? 1.15 : (0.35 + 0.65 * (v / 6));
        score += W.sharedW * sharedBase;
      }

      // 4d. 큰 깃발 아끼기 + 과투자 감점
      // 안쪽 공유 해협(activeAdj === 2)에 큰 타일을 쓰는 것은 효율적이므로 비용을 낮춤
      const tileSpend = ((v - 1) / 5) * (1 - 0.55 * progress) * (activeAdj === 2 ? 0.35 : 1.0);
      const overkillCost = activeAdj === 2 ? overkill * 0.35 : overkill;
      score -= W.saveBigW * (tileSpend + overkillCost * 0.9);

      if (score > bestScore || (score === bestScore && rand() > 0.5)) {
        bestScore = score;
        bestMove = m;
      }
    }

    return bestMove;
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.IsleAI = api;
}(typeof self !== 'undefined' ? self : this));
