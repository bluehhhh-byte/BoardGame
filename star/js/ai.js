/* 별빛 공방 (Starforge) AI — UMD: 전역 StarforgeAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES } */
(function (root) {
  'use strict';

  const StarforgeEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.StarforgeEngine;

  const { CARDS, COLORS, DUST, MAX_HOLD, TURN_LIMIT } = StarforgeEngine;

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'starW', label: '별 점수 가치', min: 0.5, max: 10.0 },
    { key: 'crownW', label: '왕관 가치', min: 0.5, max: 16.0 },
    { key: 'bonusW', label: '영구 할인 가치', min: 0.0, max: 8.0 },
    { key: 'againW', label: '한 번 더 능력', min: 0.0, max: 10.0 },
    { key: 'stealW', label: '훔치기 능력', min: 0.0, max: 8.0 },
    { key: 'buildBiasW', label: '건설 우선도', min: 0.0, max: 10.0 },
    { key: 'takeEffW', label: '목표 채굴 효율', min: 0.5, max: 10.0 },
    { key: 'takeQtyW', label: '다량 채굴 선호', min: 0.0, max: 6.0 },
    { key: 'capAvoidW', label: '10개 한도 관리', min: 0.0, max: 8.0 },
    { key: 'dustW', label: '별가루 확보 가치', min: 0.0, max: 10.0 },
    { key: 'reserveW', label: '핵심 설계도 예약', min: 0.0, max: 8.0 },
    { key: 'blockW', label: '상대 견제·차단', min: 0.0, max: 12.0 },
  ];

  /**
   * 기본 평가 가중치 (사람이 설계한 기준선; 전략 연구소가 자기대국으로 최적화).
   */
  const DEFAULT_WEIGHTS = {
    starW: 3.2,
    crownW: 7.5,
    bonusW: 2.6,
    againW: 4.4,
    stealW: 2.2,
    buildBiasW: 3.8,
    takeEffW: 4.0,
    takeQtyW: 1.8,
    capAvoidW: 2.8,
    dustW: 3.2,
    reserveW: 2.2,
    blockW: 5.5,
  };

  /** 해당 카드 건설에 추가로 부족한 결정 수(별가루 포함, 0이면 즉시 건설 가능) */
  function cardShortfall(crys, bon, card) {
    let deficit = 0;
    const cost = card.cost;
    for (let c = 0; c < COLORS; c++) {
      const rem = cost[c] - bon[c];
      if (rem > crys[c]) deficit += rem - crys[c];
    }
    return deficit <= crys[DUST] ? 0 : deficit - crys[DUST];
  }

  /** 할인 적용 후 실효 총비용 */
  function effectiveCost(bon, card) {
    let total = 0;
    const cost = card.cost;
    for (let c = 0; c < COLORS; c++) {
      const rem = cost[c] - bon[c];
      if (rem > 0) total += rem;
    }
    return total;
  }

  /** 지불 내역 계산 (엔진 _pay와 동일, game 미변이) */
  function computePaid(crys, bon, card, outPaid) {
    let short = 0;
    const cost = card.cost;
    for (let c = 0; c < COLORS; c++) {
      const n = cost[c] > bon[c] ? cost[c] - bon[c] : 0;
      const payC = n < crys[c] ? n : crys[c];
      outPaid[c] = payC;
      short += n - payC;
    }
    outPaid[DUST] = short;
    return outPaid;
  }

  /** '한 번 더' 건설 뒤 공개된 카드들로 즉시 승리할 수 있는지 검사 (최대 depth 연쇄) */
  function canWinViaAgain(crys, bon, stars, crowns, usedMaskId1, usedMaskId2, visibleIds, depth) {
    for (let i = 0; i < visibleIds.length; i++) {
      const id = visibleIds[i];
      if (id === usedMaskId1 || id === usedMaskId2) continue;
      const card = CARDS[id];
      if (cardShortfall(crys, bon, card) !== 0) continue;
      const nStars = stars + card.stars;
      const nCrowns = crowns + card.crowns;
      if (nStars >= 15 || nCrowns >= 5) return true;
      if (card.ability === 'again' && depth > 0) {
        const nextC = crys.slice();
        const nextB = bon.slice();
        let short = 0;
        for (let c = 0; c < COLORS; c++) {
          const n = card.cost[c] > nextB[c] ? card.cost[c] - nextB[c] : 0;
          const payC = n < nextC[c] ? n : nextC[c];
          nextC[c] -= payC;
          short += n - payC;
        }
        nextC[DUST] -= short;
        nextB[card.color]++;
        if (canWinViaAgain(nextC, nextB, nStars, nCrowns, usedMaskId1, id, visibleIds, depth - 1)) {
          return true;
        }
      }
    }
    return false;
  }

  /** 한계 턴(120턴) 도달 시 내 승리/무승부/패배 여부 (+1 / 0 / -1) */
  function limitOutcome(myStars, oppStars, myCrowns, oppCrowns, myBuilt, oppBuilt) {
    if (myStars !== oppStars) return myStars > oppStars ? 1 : -1;
    if (myCrowns !== oppCrowns) return myCrowns > oppCrowns ? 1 : -1;
    if (myBuilt !== oppBuilt) return myBuilt > oppBuilt ? 1 : -1;
    return 0;
  }

  /** 카드의 본질 가치 평가 */
  function evalCardValue(card, pStars, pCrowns, colorUseful, isReserved, W) {
    const starUrg = 1 + 0.035 * pStars + (pStars + card.stars >= 12 ? 0.25 : 0);
    const starVal = card.stars * W.starW * starUrg;

    let crownMult = 1.0;
    if (pCrowns === 1) crownMult = 1.22;
    else if (pCrowns === 2) crownMult = 1.55;
    else if (pCrowns === 3) crownMult = 2.1;
    else if (pCrowns >= 4) crownMult = 2.8;
    const crownVal = card.crowns * W.crownW * crownMult;

    const bonusVal = W.bonusW * colorUseful[card.color];

    let abilVal = 0;
    if (card.ability === 'again') {
      abilVal = W.againW * (0.9 + 0.15 * Math.max(0, 1 - pStars / 15));
    } else if (card.ability === 'steal') {
      abilVal = W.stealW * 0.85;
    }

    const resBonus = isReserved ? 0.55 : 0;
    return starVal + crownVal + bonusVal + abilVal + resBonus;
  }

  function choose(game, rng, weights) {
    const legalMoves = game.legalMoves();
    if (!legalMoves.length) return null;
    if (legalMoves.length === 1) return legalMoves[0];

    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;

    const me = game.current;
    const opp = 1 - me;
    const myC = game.crystals[me];
    const oppC = game.crystals[opp];
    const myB = game.bonus[me];
    const oppB = game.bonus[opp];
    const myStars = game.stars[me];
    const oppStars = game.stars[opp];
    const myCrowns = game.crowns[me];
    const oppCrowns = game.crowns[opp];
    const myRes = game.reserved[me];
    const oppRes = game.reserved[opp];
    const myBuiltN = game.built[me].length;
    const oppBuiltN = game.built[opp].length;
    const isLastTurn = game.turn >= TURN_LIMIT - 1;

    let myHeld = 0;
    let oppHeld = 0;
    for (let k = 0; k < 6; k++) { myHeld += myC[k]; oppHeld += oppC[k]; }

    // 1. 시장 및 양쪽 가시 카드 목록 수집
    const marketIds = [];
    const inMarket = new Uint8Array(55);
    for (let t = 0; t < 3; t++) {
      const row = game.market[t];
      for (let i = 0; i < row.length; i++) {
        const id = row[i];
        if (id !== null) {
          marketIds.push(id);
          inMarket[id] = 1;
        }
      }
    }

    const myResFlag = new Uint8Array(55);
    const myVisible = marketIds.slice();
    for (let i = 0; i < myRes.length; i++) {
      myResFlag[myRes[i]] = 1;
      myVisible.push(myRes[i]);
    }
    const oppVisible = marketIds.slice();
    for (let i = 0; i < oppRes.length; i++) oppVisible.push(oppRes[i]);

    // 2. 내 색별 영구 할인 유용도 계산
    const enginePhase = Math.max(0.22, 1.0 - Math.max(myStars / 15, myCrowns / 5) * 0.68);
    const colorUseful = new Float64Array(COLORS);
    for (let c = 0; c < COLORS; c++) {
      colorUseful[c] = (0.48 / (1 + myB[c] * 0.45)) * enginePhase;
    }
    for (let i = 0; i < myVisible.length; i++) {
      const id = myVisible[i];
      const card = CARDS[id];
      const sh = cardShortfall(myC, myB, card);
      const mult = (myResFlag[id] ? 1.55 : 1.0) * (1 + 0.32 * card.stars + 0.45 * card.crowns) / (1 + 0.25 * sh);
      for (let c = 0; c < COLORS; c++) {
        if (card.cost[c] > myB[c]) {
          colorUseful[c] += 0.22 * mult * enginePhase;
        }
      }
    }

    // 3. 상대 위협(공개 정보) 분석: 다음 턴 즉시 승리 가능한 시장/예약 카드 및 필요 색
    const oppWinMarket = new Uint8Array(55);
    let oppWinMarketCount = 0;
    const oppNearThreat = new Float64Array(55);
    const oppNeededColor = new Float64Array(COLORS);
    const oppWinCardsAll = []; // 상대가 지금 당장 지으면 이기는 카드(시장+예약)

    const tmpPaid = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < oppVisible.length; i++) {
      const id = oppVisible[i];
      const card = CARDS[id];
      const sh = cardShortfall(oppC, oppB, card);
      const isDirectWin = (oppStars + card.stars >= 15) || (oppCrowns + card.crowns >= 5);
      let isAgainWin = false;

      if (sh === 0 && !isDirectWin && card.ability === 'again') {
        computePaid(oppC, oppB, card, tmpPaid);
        const oc2 = oppC.slice();
        const ob2 = oppB.slice();
        for (let k = 0; k < 6; k++) oc2[k] -= tmpPaid[k];
        ob2[card.color]++;
        isAgainWin = canWinViaAgain(oc2, ob2, oppStars + card.stars, oppCrowns + card.crowns, id, -1, oppVisible, 1);
      }

      const winsNow = sh === 0 && (isDirectWin || isAgainWin);
      if (winsNow) {
        oppWinCardsAll.push(id);
        if (inMarket[id]) {
          oppWinMarket[id] = 1;
          oppWinMarketCount++;
        }
      }

      if (inMarket[id]) {
        if (isDirectWin) {
          if (sh === 1) oppNearThreat[id] = 2.8;
          else if (sh === 2) oppNearThreat[id] = 1.4;
        } else if (sh <= 1) {
          const highCard = card.stars >= 3 || (card.crowns >= 1 && oppCrowns >= 2) || (card.stars >= 2 && oppStars >= 9);
          if (highCard) oppNearThreat[id] = sh === 0 ? 1.35 : 0.65;
        }
      }

      // 상대가 근접한 좋은 카드에 필요한 색 추적 (훔치기 및 채굴 견제용)
      if (sh <= 2) {
        const wUrg = isDirectWin ? 3.2 : (0.5 + 0.35 * card.stars + 0.6 * card.crowns * (oppCrowns >= 2 ? 1.6 : 1.0));
        const scale = wUrg / (sh + 1);
        for (let c = 0; c < COLORS; c++) {
          const rem = card.cost[c] - oppB[c];
          if (rem > oppC[c]) oppNeededColor[c] += scale;
        }
      }
    }

    // 훔치기 1개로 상대의 즉시 승리 카드를 무력화할 수 있는 색 체크
    const stealStopsWin = new Uint8Array(COLORS);
    if (oppWinCardsAll.length === 1) {
      const wCard = CARDS[oppWinCardsAll[0]];
      for (let c = 0; c < COLORS; c++) {
        if (oppC[c] <= 0) continue;
        // 임시로 상대 색 c를 1 줄였을 때 부족해지는지 계산 (game 미변이)
        let deficit = 0;
        for (let k = 0; k < COLORS; k++) {
          const avail = k === c ? oppC[k] - 1 : oppC[k];
          const rem = wCard.cost[k] - oppB[k];
          if (rem > avail) deficit += rem - avail;
        }
        if (deficit > oppC[DUST]) stealStopsWin[c] = 1;
      }
    }

    // 4. 내 가시 카드 평가 및 목표(Target) 선정
    const cardVals = new Float64Array(55);
    const cardShorts = new Int8Array(55);
    const cardEffCosts = new Int8Array(55);
    const targets = [];

    for (let i = 0; i < myVisible.length; i++) {
      const id = myVisible[i];
      const card = CARDS[id];
      const sh = cardShortfall(myC, myB, card);
      const ec = effectiveCost(myB, card);
      const isRes = myResFlag[id] === 1;
      const val = evalCardValue(card, myStars, myCrowns, colorUseful, isRes, W);
      cardVals[id] = val;
      cardShorts[id] = sh;
      cardEffCosts[id] = ec;

      if (sh > 0 && ec <= MAX_HOLD) {
        const winIfBuilt = (myStars + card.stars >= 15) || (myCrowns + card.crowns >= 5);
        const effVal = val + (winIfBuilt ? 16.0 : 0);
        // 현재 손패 여유 안에서 도달 불가능하면 우선도를 크게 낮춤
        const roomShort = myHeld + sh > MAX_HOLD ? 0.35 : 1.0;
        const prio = (effVal / (sh + 0.85)) * (isRes ? 1.28 : 1.0) * roomShort;
        const need = [0, 0, 0, 0, 0];
        let rawDeficit = 0;
        for (let c = 0; c < COLORS; c++) {
          const rem = card.cost[c] - myB[c];
          if (rem > myC[c]) {
            need[c] = rem - myC[c];
            rawDeficit += need[c];
          }
        }
        targets.push({ id, card, val: effVal, short: sh, rawDeficit, prio, need, winIfBuilt });
      }
    }
    targets.sort((a, b) => b.prio - a.prio);
    const topN = targets.length < 4 ? targets.length : 4;

    // 5. 각 합법 수 평가
    const rankWeights = [1.0, 0.52, 0.28, 0.14];
    const gColors = [0, 0, 0, 0, 0];
    let bestMove = legalMoves[0];
    let bestScore = -Infinity;

    for (let mi = 0; mi < legalMoves.length; mi++) {
      const m = legalMoves[mi];
      let score = 0;

      if (m.type === 'build') {
        const id = m.card;
        const card = CARDS[id];
        const nextStars = myStars + card.stars;
        const nextCrowns = myCrowns + card.crowns;

        // 5a-1. 즉시 승리 검사
        if (nextStars >= 15 || nextCrowns >= 5) {
          score = 10000 + nextStars * 10 + nextCrowns * 10;
        } else {
          computePaid(myC, myB, card, tmpPaid);
          let totalPaid = 0;
          for (let k = 0; k < 6; k++) totalPaid += tmpPaid[k];
          const dustPaid = tmpPaid[DUST];

          let againWin = false;
          let againFollowVal = 0;
          if (card.ability === 'again') {
            const nc = myC.slice();
            const nb = myB.slice();
            for (let k = 0; k < 6; k++) nc[k] -= tmpPaid[k];
            nb[card.color]++;
            againWin = canWinViaAgain(nc, nb, nextStars, nextCrowns, id, -1, myVisible, 1);
            if (!againWin) {
              // 추가 차례에 바로 지을 수 있는 카드 중 최고 가치 확인
              for (let i = 0; i < myVisible.length; i++) {
                const oid = myVisible[i];
                if (oid === id) continue;
                if (cardShortfall(nc, nb, CARDS[oid]) === 0) {
                  if (cardVals[oid] > againFollowVal) againFollowVal = cardVals[oid];
                }
              }
            }
          }

          if (againWin) {
            score = 9000 + nextStars * 10 + nextCrowns * 10;
          } else {
            const cardVal = cardVals[id];
            const dustPenalty = dustPaid * W.dustW * 0.42;
            const afterHeld = myHeld - totalPaid + (m.steal !== null ? 1 : 0);

            score = W.buildBiasW + cardVal - dustPenalty - totalPaid * 0.1;

            // 손패 한도 해소 이득
            if (myHeld >= 7) {
              score += W.capAvoidW * (myHeld - 6) * 0.38;
            }

            // 예약 카드 완성 시 슬롯 확보
            if (myResFlag[id]) {
              score += 0.55 + (myRes.length >= 3 ? 0.85 : 0);
            }

            // '한 번 더' 후속 이득
            if (card.ability === 'again') {
              if (againFollowVal > 0) score += 0.45 * againFollowVal;
              else if (afterHeld <= 7) score += 0.35 * W.againW;
            }

            // '훔치기' 대상 색 평가
            if (card.ability === 'steal') {
              if (m.steal !== null) {
                const sc = m.steal;
                let myGain = 0;
                for (let ti = 0; ti < topN; ti++) {
                  const t = targets[ti];
                  if (t.id === id) continue;
                  if (t.need[sc] > 0) myGain += rankWeights[ti] * (t.val / Math.max(1, t.short));
                }
                score += myGain * W.stealW * 0.25 + oppNeededColor[sc] * W.blockW * 0.35;
                if (stealStopsWin[sc]) score += 20 * W.blockW;
              } else {
                score -= 0.55 * W.stealW;
              }
            }

            // 상대가 노리는 시장 카드를 내가 지어 차단
            if (inMarket[id]) {
              if (oppWinMarket[id]) {
                score += (oppWinMarketCount === 1 ? 20 : 6) * W.blockW;
              } else if (oppNearThreat[id] > 0) {
                score += oppNearThreat[id] * W.blockW * 0.75;
              }
            }

            // 마지막 턴 타이브레이커 승리
            if (isLastTurn) {
              const out = limitOutcome(nextStars, oppStars, nextCrowns, oppCrowns, myBuiltN + 1, oppBuiltN);
              score += out * 2000;
            }
          }
        }
      } else if (m.type === 'take') {
        const cells = m.cells;
        const L = cells.length;
        const afterHeld = myHeld + L;
        gColors[0] = 0; gColors[1] = 0; gColors[2] = 0; gColors[3] = 0; gColors[4] = 0;
        for (let i = 0; i < L; i++) gColors[game.grid[cells[i]]]++;

        // 목표 카드들의 부족분 감소량 계산
        let targetGain = 0;
        let makesAfford = false;
        let bestAffordVal = 0;

        for (let ti = 0; ti < topN; ti++) {
          const t = targets[ti];
          let covered = 0;
          for (let c = 0; c < COLORS; c++) {
            const gc = gColors[c];
            if (gc > 0 && t.need[c] > 0) {
              covered += gc < t.need[c] ? gc : t.need[c];
            }
          }
          if (covered > 0) {
            const newRaw = t.rawDeficit - covered;
            const newShort = newRaw <= myC[DUST] ? 0 : newRaw - myC[DUST];
            const red = t.short - newShort;
            if (red > 0) {
              let gScore = (red / t.short) * t.val;
              if (newShort === 0) {
                makesAfford = true;
                if (t.val > bestAffordVal) bestAffordVal = t.val;
                gScore += 0.42 * t.val + (t.winIfBuilt ? 6.0 : 0);
              }
              targetGain += rankWeights[ti] * gScore;
            }
          }
        }

        // 유용한 결정 수 vs 잉여 결정 수
        let useful = 0;
        for (let c = 0; c < COLORS; c++) {
          const gc = gColors[c];
          if (gc === 0) continue;
          let maxNeed = 0;
          for (let ti = 0; ti < topN; ti++) {
            if (targets[ti].need[c] > maxNeed) maxNeed = targets[ti].need[c];
          }
          useful += gc < maxNeed ? gc : maxNeed;
        }
        const junk = L - useful;

        score = targetGain * W.takeEffW * 0.45
          + W.takeQtyW * (useful * 0.68 + junk * 0.12);

        // 10개 한도 압박 패널티
        if (afterHeld >= 8) {
          if (!makesAfford) {
            score -= W.capAvoidW * (afterHeld - 7) * (0.85 + junk * 0.45);
            if (afterHeld === MAX_HOLD) score -= W.capAvoidW * 3.0;
          } else if (afterHeld === MAX_HOLD && bestAffordVal < 4) {
            score -= W.capAvoidW * 1.1;
          }
        }
        score -= junk * W.capAvoidW * 0.16;

        // 상대 필요 색 소폭 견제
        let deny = 0;
        for (let c = 0; c < COLORS; c++) {
          if (gColors[c] > 0) deny += gColors[c] * oppNeededColor[c];
        }
        score += deny * W.blockW * 0.12;

        if (isLastTurn) {
          score += limitOutcome(myStars, oppStars, myCrowns, oppCrowns, myBuiltN, oppBuiltN) * 2000;
        }
      } else if (m.type === 'reserve') {
        const id = m.card;
        const sh = cardShorts[id];
        const ec = cardEffCosts[id];
        const val = cardVals[id];

        // 기본 템포 비용 (채굴 대신 예약)
        score = -1.2;

        // 별가루 획득 가치
        if (m.dust !== null) {
          score += W.dustW * (1.12 + (myC[DUST] === 0 ? 0.25 : 0));
          // 별가루 1개로 다음 턴에 바로 지을 수 있게 되는 목표 카드 확인
          let bestDustAfford = 0;
          for (let ti = 0; ti < topN; ti++) {
            if (targets[ti].short === 1 && targets[ti].val > bestDustAfford) {
              bestDustAfford = targets[ti].val;
            }
          }
          if (sh === 1 && val > bestDustAfford) bestDustAfford = val;
          if (bestDustAfford > 0) {
            score += W.takeEffW * bestDustAfford * 0.16;
          }
          if (myHeld >= MAX_HOLD - 1 && bestDustAfford === 0) {
            score -= W.capAvoidW * 1.35;
          }
          // 별가루 칸 선택 미세 타이브레이크: 중앙보다 외곽/인접 유리함 고려
          const r = m.dust >> 2;
          const col = m.dust & 3;
          if (r === 1 || r === 2) score += 0.02;
          if (col === 1 || col === 2) score += 0.02;
        } else {
          score -= 1.85;
        }

        // 핵심 설계도 확보 가치
        if (ec <= MAX_HOLD) {
          score += (val / (sh + 2.2)) * W.reserveW * 0.55;
        }
        // 이미 살 수 있는 카드는 예약보다 건설이 나음
        if (sh === 0) score -= 4.2;
        // 마지막 예약칸(3번째)은 차단 비상용으로 아끼는 경향
        if (myRes.length === 2) score -= 0.9;

        // 상대 위협 차단
        if (oppWinMarket[id]) {
          score += (oppWinMarketCount === 1 ? 20 : 6) * W.blockW;
        } else if (oppNearThreat[id] > 0) {
          score += oppNearThreat[id] * W.blockW * 1.05;
        }

        if (isLastTurn) {
          score += limitOutcome(myStars, oppStars, myCrowns, oppCrowns, myBuiltN, oppBuiltN) * 2000;
        }
      }

      if (score > bestScore || (score === bestScore && rand() > 0.5)) {
        bestScore = score;
        bestMove = m;
      }
    }

    return bestMove;
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.StarforgeAI = api;
}(typeof self !== 'undefined' ? self : this));
