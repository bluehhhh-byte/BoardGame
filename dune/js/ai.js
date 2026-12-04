/* 사막 대상 (Dune Caravan) AI — UMD: 전역 DuneAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES }
 * 규칙: docs/spec/dune-rules.md
 * 비공개 정보 규칙: 상대 손패(game.hands[1-me]) 내용과 덱(game.deck)의 순서·내용을 절대 읽지 않는다.
 * 공개 정보(판, 가운데 9장, 행동 칸, 대상 배치, 모래폭풍, 라운드, 물품, 양쪽 지은 카드, 상대 손 장수, 덱 장수)와
 * 내 손패(game.hands[me])만 사용한다.
 */
(function (root) {
  'use strict';

  const DuneEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.DuneEngine;

  const { CARDS, OPP, ACTIONS, ROUNDS, HAND_MAX, TABLE_MAX } = DuneEngine;

  // 행동 칸 → 열(1..3) 또는 행(1..3), 없으면 0
  const COL_OF = [1, 2, 3, 0, 0, 0, 3, 2, 1, 0, 0, 0];
  const ROW_OF = [0, 0, 0, 1, 2, 3, 0, 0, 0, 3, 2, 1];
  // 열(1..3) / 행(1..3)별 행동 칸 쌍
  const COL_CELLS = [null, [0, 8], [1, 7], [2, 6]];
  const ROW_CELLS = [null, [3, 11], [4, 10], [5, 9]];

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'cardPtsW', label: '카드 점수 가치', min: 0.5, max: 2.5 },
    { key: 'setW', label: '마을 세트 완성', min: 0.3, max: 2.8 },
    { key: 'crossW', label: '교차 계획·선점', min: 0.3, max: 2.5 },
    { key: 'blockW', label: '상대 교차 막기', min: 0.0, max: 2.5 },
    { key: 'goodsW', label: '물품 수급 가치', min: 0.2, max: 1.8 },
    { key: 'needGoodsW', label: '맞춤 물품 시너지', min: 0.0, max: 2.0 },
    { key: 'goldW', label: '금 아끼기·선호', min: 0.2, max: 2.2 },
    { key: 'holdW', label: '카드 찜하기', min: 0.0, max: 1.8 },
    { key: 'buildW', label: '손패 짓기 활용', min: 0.2, max: 2.2 },
    { key: 'drawW', label: '덱 뽑기 활용', min: 0.0, max: 1.5 },
    { key: 'endRaceW', label: '종반·10장 마감', min: 0.0, max: 2.5 },
  ];

  /**
   * 기본 평가 가중치 (사람이 설계한 기준선; 전략 연구소가 자기대국으로 최적화).
   */
  const DEFAULT_WEIGHTS = {
    cardPtsW: 1.0,
    setW: 1.25,
    crossW: 1.15,
    blockW: 0.85,
    goodsW: 0.65,
    needGoodsW: 0.80,
    goldW: 0.95,
    holdW: 0.55,
    buildW: 1.0,
    drawW: 0.45,
    endRaceW: 1.0,
  };

  // ---- 순수 유틸리티 (game 미변이, 비공개 정보 미열람) ----

  function countTribes(tableArr) {
    const cnt = [0, 0, 0, 0, 0];
    for (let i = 0; i < tableArr.length; i++) cnt[CARDS[tableArr[i]].tribe]++;
    return cnt;
  }

  function tableScoreNoGold(tableArr, cnt) {
    let pts = 0;
    for (let i = 0; i < tableArr.length; i++) pts += CARDS[tableArr[i]].pts;
    let mn = cnt[0];
    for (let t = 1; t < 5; t++) if (cnt[t] < mn) mn = cnt[t];
    return pts + 4 * mn;
  }

  function canAffordGoods(g, cardId) {
    const c = CARDS[cardId].cost;
    let need = 0;
    if (c[0] > g[0]) need += c[0] - g[0];
    if (c[1] > g[1]) need += c[1] - g[1];
    if (c[2] > g[2]) need += c[2] - g[2];
    return need <= g[3];
  }

  function deficitGoods(g, cardId) {
    const c = CARDS[cardId].cost;
    let need = 0;
    if (c[0] > g[0]) need += c[0] - g[0];
    if (c[1] > g[1]) need += c[1] - g[1];
    if (c[2] > g[2]) need += c[2] - g[2];
    return Math.max(0, need - g[3]);
  }

  function payGoods(g, cardId) {
    const c = CARDS[cardId].cost;
    const out = [g[0], g[1], g[2], g[3]];
    for (let k = 0; k < 3; k++) {
      const use = out[k] < c[k] ? out[k] : c[k];
      out[k] -= use;
      out[3] -= c[k] - use;
    }
    return out;
  }

  /**
   * 남은 물품 배열의 잔존 가치 (라운드 종료 시점 기준).
   * 마지막 라운드(roundsLeft <= 1)에는 일반 물품은 0점, 금은 정확히 floor(gold/2)점!
   */
  function residualGoodsValue(g, roundsLeft, W, handArr, tableLen) {
    const goldVp = Math.floor(g[3] / 2);
    if (roundsLeft <= 1 || tableLen >= TABLE_MAX) {
      return goldVp;
    }
    // 앞으로 남은 라운드 비율 (후반일수록 일반 물품 잔존 가치 감소)
    const decay = roundsLeft >= 4 ? 1.0 : (roundsLeft === 3 ? 0.78 : 0.48);
    const totalReg = g[0] + g[1] + g[2];
    // 같은 물품 과잉 축적에 완만한 체감 적용
    let regVal = 0;
    for (let k = 0; k < 3; k++) {
      const n = g[k];
      regVal += n <= 3 ? n : 3 + (n - 3) * 0.55;
    }
    // 손패 카드가 있으면 그 카드가 요구하는 물품 보유 보너스
    let handMatch = 0;
    if (handArr && handArr.length > 0 && tableLen < TABLE_MAX) {
      for (let i = 0; i < handArr.length; i++) {
        if (handArr[i] < 0) continue;
        const c = CARDS[handArr[i]].cost;
        let matched = 0;
        for (let k = 0; k < 3; k++) matched += g[k] < c[k] ? g[k] : c[k];
        handMatch += matched * 0.12;
      }
      if (handMatch > 1.2) handMatch = 1.2;
    }
    const baseReg = regVal * 0.42 * W.goodsW * decay + handMatch * W.needGoodsW * decay;
    // 금은 최종 점수(0.5/개) + 만능 유연성(초중반 추가 가치)
    const goldFlex = g[3] * (0.50 + 0.28 * decay * W.goldW) + (g[3] % 2 === 0 ? 0.10 : 0);
    // 일반 물품이 전혀 없으면 0, 너무 많으면 소폭 포화
    const satPenalty = totalReg > 7 ? (totalReg - 7) * 0.12 * W.goodsW : 0;
    return baseReg + goldFlex - satPenalty;
  }

  /**
   * 플레이어의 현재 테이블(cnt, tableLen)에 카드 cardId를 추가할 때의 가치 (물품 비용 제외).
   */
  function cardTableValue(cardId, cnt, tableLen, roundsLeft, scoreDiff, W) {
    if (tableLen >= TABLE_MAX) return -100;
    const card = CARDS[cardId];
    const t = card.tribe;
    const ct = cnt[t];
    const slotsLeft = TABLE_MAX - tableLen; // 이 카드 포함 남은 건축 가능 칸
    const afterSlots = slotsLeft - 1;

    // 1. 카드 기본 점수
    let val = card.pts * W.cardPtsW;

    // 2. 마을 세트(5종) 완성·진행 가치
    let mn = cnt[0], numAtMin = 0;
    for (let k = 1; k < 5; k++) if (cnt[k] < mn) mn = cnt[k];
    for (let k = 0; k < 5; k++) if (cnt[k] === mn) numAtMin++;

    const maxNewCards = Math.min(slotsLeft, roundsLeft * 2 + 1);
    const needNextSet = numAtMin; // 현재 min -> min+1에 필요한 총 카드 수

    if (ct === mn) {
      if (numAtMin === 1) {
        // 이 카드로 5마을 세트 즉시 완성 (+4점 확정)!
        val += 4.0 * (0.75 + 0.25 * W.setW);
      } else if (roundsLeft > 1 || maxNewCards >= needNextSet) {
        // 마지막 라운드(roundsLeft === 1)에 아직 2장 이상 남았으면 세트 완성 가능성 축소
        const feasible = needNextSet <= maxNewCards && (mn === 0 || slotsLeft >= needNextSet);
        if (feasible) {
          // 남은 부족 마을이 적을수록(2개 남음 → 1개 남음) 가치 급상승
          const progTable = [0, 4.0, 2.25, 1.45, 0.98, 0.68];
          let prog = progTable[numAtMin] || 0.68;
          if (roundsLeft === 1) prog *= 0.25; // 마지막 라운드엔 이번 라운드 안에 못 끝내면 무효
          else if (roundsLeft === 2 && numAtMin >= 4) prog *= 0.45;
          else if (roundsLeft === 3 && numAtMin >= 5) prog *= 0.65;
          val += prog * W.setW;
        }
      }
    } else if (ct === mn + 1 && ct < 2) {
      // 2세트(10장 = 각 2장)가 아직 실현 가능할 때만 소폭 가점
      let need2 = 0;
      for (let k = 0; k < 5; k++) if (cnt[k] < 2) need2 += 2 - cnt[k];
      if (need2 <= slotsLeft && roundsLeft >= 3) {
        val += 0.42 * W.setW;
      }
    } else if (ct >= 2) {
      // 10장 상한 때문에 3장째 이상은 절대 세트에 기여 불가
      // 특히 이 카드로 인해 1세트 또는 2세트 실현 가능성이 깨지면 감점
      let need1 = 0, need2 = 0;
      for (let k = 0; k < 5; k++) {
        if (cnt[k] < 1) need1 += 1 - cnt[k];
        if (cnt[k] < 2) need2 += 2 - cnt[k];
      }
      if (need1 > afterSlots && need1 <= slotsLeft) {
        val -= 2.6 * W.setW;
      } else if (need2 > afterSlots && need2 <= slotsLeft && roundsLeft >= 3) {
        val -= 0.9 * W.setW;
      } else {
        val -= 0.20 * W.setW;
      }
    } else if (ct > mn && ct === 1) {
      // 1세트를 아직 못 끝냈는데 중복 마을을 집어 1세트 실현 가능성을 깨는지 확인
      let need1 = 0;
      for (let k = 0; k < 5; k++) if (cnt[k] < 1) need1 += 1 - cnt[k];
      if (need1 > afterSlots && need1 <= slotsLeft) {
        val -= 2.6 * W.setW;
      }
    }

    // 3. 타이브레이커(지은 카드 수) 및 10장 조기 종료 타이밍
    val += 0.14;
    if (afterSlots === 0) {
      // 10번째 카드 → 라운드 끝에 게임 종료!
      const projectedLead = scoreDiff + card.pts + (ct === mn && numAtMin === 1 ? 4 : 0);
      if (projectedLead >= 1) val += 1.35 * W.endRaceW;
      else if (projectedLead <= -2) val -= 1.45 * W.endRaceW;
    }

    return val;
  }

  /**
   * 손패에 카드를 찜(hold)할 때의 가치 (미래 라운드에 짓기 위해 확보 + 상대 견제).
   */
  function holdCardValue(cardId, myCnt, myTableLen, myHandLen, myGoods, oppCnt, oppTableLen, roundsLeft, scoreDiff, W) {
    if (myHandLen >= HAND_MAX) return -100;
    // 마지막 라운드에는 찜해도 지을 다음 라운드가 없다 (가치 0)
    if (roundsLeft <= 1 || myTableLen >= TABLE_MAX) return 0.01;
    const base = cardTableValue(cardId, myCnt, myTableLen, roundsLeft - 1, scoreDiff, W);
    const costSum = CARDS[cardId].cost[0] + CARDS[cardId].cost[1] + CARDS[cardId].cost[2];
    const efficiency = base / Math.max(1.8, costSum);
    // 손패가 비어있을수록 찜할 여유가 크고, 2장이면 3번째 칸은 까다롭게 사용
    const slotFactor = myHandLen === 0 ? 1.0 : (myHandLen === 1 ? 0.78 : 0.52);
    // 남은 라운드가 적으면 지을 기회가 줄어듦
    const timeFactor = roundsLeft >= 4 ? 1.0 : (roundsLeft === 3 ? 0.78 : 0.52);
    // 이미 거의 살 수 있는 카드라면 짓기 효율 상승
    const def = deficitGoods(myGoods, cardId);
    const nearFactor = def === 0 ? 1.12 : (def === 1 ? 1.0 : 0.85);
    // 상대가 간절히 필요로 하는 세트 카드라면 판에서 치워 주는 견제 보너스
    let denyBonus = 0;
    if (oppCnt && oppTableLen < TABLE_MAX) {
      const oCard = CARDS[cardId];
      let oMin = oppCnt[0], oAtMin = 0;
      for (let k = 1; k < 5; k++) if (oppCnt[k] < oMin) oMin = oppCnt[k];
      for (let k = 0; k < 5; k++) if (oppCnt[k] === oMin) oAtMin++;
      if (oppCnt[oCard.tribe] === oMin && oAtMin <= 2) {
        denyBonus = (oAtMin === 1 ? 1.2 : 0.45) * W.blockW;
      }
    }
    const raw = (base * 0.46 + efficiency * 0.55 - 0.55) * slotFactor * timeFactor * nearFactor * W.holdW + denyBonus;
    return raw;
  }

  /**
   * 주어진 goods, table, hand, 남은 claim 목록(ciList)에서
   * 모든 합법 (buy/hold/skip) 조합을 정확 탐색해 최고 가치와 첫 결정(firstAct)을 반환.
   * ciList 길이는 최대 2이므로 조합은 최대 9개!
   */
  function solveClaims(ciList, idx, goods, cnt, tableLen, handLen, center, oppCnt, oppTableLen, roundsLeft, scoreDiff, W, handArr) {
    // 빈 칸은 건너뛴다
    while (idx < ciList.length && center[ciList[idx]] === null) idx++;
    if (idx >= ciList.length) {
      return {
        val: residualGoodsValue(goods, roundsLeft, W, handArr, tableLen),
        firstAct: null,
      };
    }

    const ci = ciList[idx];
    const id = center[ci];
    let bestVal = -Infinity;
    let bestAct = 'skip';

    // 1. buy
    if (tableLen < TABLE_MAX && canAffordGoods(goods, id)) {
      const nextGoods = payGoods(goods, id);
      const gainVal = cardTableValue(id, cnt, tableLen, roundsLeft, scoreDiff, W);
      const t = CARDS[id].tribe;
      cnt[t]++;
      const sub = solveClaims(ciList, idx + 1, nextGoods, cnt, tableLen + 1, handLen, center, oppCnt, oppTableLen, roundsLeft, scoreDiff + CARDS[id].pts, W, handArr);
      cnt[t]--;
      const total = gainVal + sub.val;
      if (total > bestVal) { bestVal = total; bestAct = 'buy'; }
    }

    // 2. hold
    if (handLen < HAND_MAX) {
      const hVal = holdCardValue(id, cnt, tableLen, handLen, goods, oppCnt, oppTableLen, roundsLeft, scoreDiff, W);
      const nextHand = handArr ? handArr.concat(id) : null;
      const sub = solveClaims(ciList, idx + 1, goods, cnt, tableLen, handLen + 1, center, oppCnt, oppTableLen, roundsLeft, scoreDiff, W, nextHand);
      const total = hVal + sub.val;
      if (total > bestVal) { bestVal = total; bestAct = 'hold'; }
    }

    // 3. skip
    {
      const sub = solveClaims(ciList, idx + 1, goods, cnt, tableLen, handLen, center, oppCnt, oppTableLen, roundsLeft, scoreDiff, W, handArr);
      if (sub.val > bestVal) { bestVal = sub.val; bestAct = 'skip'; }
    }

    return { val: bestVal, firstAct: bestAct };
  }

  /**
   * 특정 행동 칸 집합(actList, 오름차순)을 순서대로 해결하고 교차(claims)까지 마쳤을 때의
   * 정확한 순수 기대 가치 계산 (비공개 정보 미열람, game 미변이).
   * startIdx 이후 행동만 처리하므로 build/place 시뮬레이션 양쪽에서 재사용한다.
   */
  function simulateResolution(actList, claimsList, initGoods, initCnt, initTableLen, initHand, deckLen, center, oppCnt, oppTableLen, roundsLeft, scoreDiff, W) {
    // 재귀로 build 분기까지 정확히 탐색 (build 칸은 최대 2개: A5, A11)
    function step(ai, goods, cnt, tableLen, hand, dLen, accVal, curScoreDiff) {
      if (ai >= actList.length) {
        const res = solveClaims(claimsList, 0, goods, cnt, tableLen, hand.length, center, oppCnt, oppTableLen, roundsLeft, curScoreDiff, W, hand);
        return accVal + res.val;
      }
      const a = actList[ai];
      const act = ACTIONS[a];
      if (act.gain) {
        const ng = [goods[0] + act.gain[0], goods[1] + act.gain[1], goods[2] + act.gain[2], goods[3] + act.gain[3]];
        return step(ai + 1, ng, cnt, tableLen, hand, dLen, accVal, curScoreDiff);
      }
      if (act.draw) {
        if (dLen > 0 && hand.length < HAND_MAX) {
          // 덱 내용은 절대 읽지 않는다 — 뽑기 기대 가치만 가산 (손패 슬롯 1개 점유 반영)
          const canBuildLater = actList.some((x, k) => k > ai && ACTIONS[x].build);
          const useful = roundsLeft > 1 || canBuildLater;
          const drawBonus = useful ? (0.85 * W.drawW * (hand.length === 0 ? 1.15 : (hand.length === 1 ? 0.9 : 0.65))) : 0;
          // 더미 슬롯으로 손 장수만 +1 (카드 id -1은 build 후보에서 제외)
          return step(ai + 1, goods, cnt, tableLen, hand.concat(-1), dLen - 1, accVal + drawBonus, curScoreDiff);
        }
        return step(ai + 1, goods, cnt, tableLen, hand, dLen, accVal, curScoreDiff);
      }
      // build 액션
      if (tableLen >= TABLE_MAX) {
        return step(ai + 1, goods, cnt, tableLen, hand, dLen, accVal, curScoreDiff);
      }
      // 1) 짓지 않는 선택
      let best = step(ai + 1, goods, cnt, tableLen, hand, dLen, accVal, curScoreDiff);
      // 2) 손에 있는 각 지을 수 있는 카드 시도
      for (let i = 0; i < hand.length; i++) {
        const id = hand[i];
        if (id < 0 || !canAffordGoods(goods, id)) continue;
        const ng = payGoods(goods, id);
        const bVal = cardTableValue(id, cnt, tableLen, roundsLeft, curScoreDiff, W) * (0.65 + 0.35 * W.buildW);
        const t = CARDS[id].tribe;
        cnt[t]++;
        const nextHand = hand.slice(0, i).concat(hand.slice(i + 1));
        const cand = step(ai + 1, ng, cnt, tableLen + 1, nextHand, dLen, accVal + bVal, curScoreDiff + CARDS[id].pts);
        cnt[t]--;
        if (cand > best) best = cand;
      }
      return best;
    }

    const cntCopy = initCnt.slice();
    return step(0, initGoods.slice(), cntCopy, initTableLen, initHand.slice(), deckLen, 0, scoreDiff);
  }

  /** 행동 칸 목록(길이 1..3)으로 교차하는 가운데 칸 ci 목록 계산 */
  function claimsFromActs(acts) {
    const cols = [];
    const rows = [];
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      const c = COL_OF[a];
      const r = ROW_OF[a];
      if (c && !cols.includes(c)) cols.push(c);
      if (r && !rows.includes(r)) rows.push(r);
    }
    if (!cols.length || !rows.length) return [];
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      for (let j = 0; j < cols.length; j++) {
        out.push((r - 1) * 3 + (cols[j] - 1));
      }
    }
    out.sort((x, y) => x - y);
    return out;
  }

  /**
   * 내가 행동 칸 a를 차지했을 때 상대에게 주는 방해(막기) 가치 계산.
   * 상대의 공개 정보(caravans, goods[opp], table[opp], hands[opp].length)만 사용!
   */
  function blockingValue(a, game, me, opp, oppCnt, oppTableLen, oppHandLen, roundsLeft, scoreDiff, W) {
    if (W.blockW <= 0) return 0;
    const oppPlaced = game.placed[opp];
    // 상대가 이미 3개를 다 놓았으면 더 이상 막을 배치가 없다!
    if (oppPlaced >= 3) return 0;

    const caravans = game.caravans;
    const center = game.center;
    const oppGoods = game.goods[opp];
    const oppRem = 3 - oppPlaced; // 상대가 앞으로 놓을 대상 수 (1..3)

    // 상대가 이미 놓아 둔 열·행 수집
    const oppCols = [];
    const oppRows = [];
    for (let i = 0; i < 12; i++) {
      if (caravans[i] === opp) {
        if (COL_OF[i] && !oppCols.includes(COL_OF[i])) oppCols.push(COL_OF[i]);
        if (ROW_OF[i] && !oppRows.includes(ROW_OF[i])) oppRows.push(ROW_OF[i]);
      }
    }

    let deny = 0;
    const colA = COL_OF[a];
    const rowA = ROW_OF[a];
    const oppCell = OPP[a];
    const oppCellOpen = caravans[oppCell] === null && oppCell !== game.storm;

    // 1. 상대가 이미 놓은 수직/수평 대상과의 직접 교차 차단!
    if (colA > 0 && oppRows.length > 0) {
      for (let i = 0; i < oppRows.length; i++) {
        const ci = (oppRows[i] - 1) * 3 + (colA - 1);
        const id = center[ci];
        if (id === null) continue;
        const v = cardTableValue(id, oppCnt, oppTableLen, roundsLeft, -scoreDiff, W);
        const def = deficitGoods(oppGoods, id);
        // 상대가 지금 살 수 있거나 1~2물품만 더 얻으면 살 수 있는 카드일수록 막기 가치 큼
        const affFactor = def === 0 ? 1.0 : (def === 1 ? 0.78 : (def === 2 ? 0.52 : 0.25));
        // 상대가 아직 찜할 여유가 있으면 못 사도 찜 방해 가치 존재
        const holdThreat = oppHandLen < HAND_MAX && roundsLeft > 1 ? 0.22 : 0;
        deny += Math.max(0, v) * Math.max(affFactor, holdThreat) * 0.62;
      }
    } else if (rowA > 0 && oppCols.length > 0) {
      for (let i = 0; i < oppCols.length; i++) {
        const ci = (rowA - 1) * 3 + (oppCols[i] - 1);
        const id = center[ci];
        if (id === null) continue;
        const v = cardTableValue(id, oppCnt, oppTableLen, roundsLeft, -scoreDiff, W);
        const def = deficitGoods(oppGoods, id);
        const affFactor = def === 0 ? 1.0 : (def === 1 ? 0.78 : (def === 2 ? 0.52 : 0.25));
        const holdThreat = oppHandLen < HAND_MAX && roundsLeft > 1 ? 0.22 : 0;
        deny += Math.max(0, v) * Math.max(affFactor, holdThreat) * 0.62;
      }
    }

    // 2. 선제 축 선점 (상대가 아직 반대 축에 놓지 않았지만, 이 줄에 상대에게 아주 좋은 카드가 있는 경우)
    if (oppRem >= 2) {
      let bestLineCard = 0;
      if (colA > 0) {
        for (let r = 1; r <= 3; r++) {
          // 상대가 r행에 놓을 수 있는지 확인
          const pair = ROW_CELLS[r];
          const canTakeRow = (caravans[pair[0]] === null && pair[0] !== game.storm && caravans[pair[1]] !== me)
            || (caravans[pair[1]] === null && pair[1] !== game.storm && caravans[pair[0]] !== me);
          if (!canTakeRow) continue;
          const id = center[(r - 1) * 3 + (colA - 1)];
          if (id === null) continue;
          const v = cardTableValue(id, oppCnt, oppTableLen, roundsLeft, -scoreDiff, W);
          const def = deficitGoods(oppGoods, id);
          const aff = def <= 1 ? 0.85 : (def === 2 ? 0.55 : 0.25);
          if (v * aff > bestLineCard) bestLineCard = v * aff;
        }
      } else if (rowA > 0) {
        for (let c = 1; c <= 3; c++) {
          const pair = COL_CELLS[c];
          const canTakeCol = (caravans[pair[0]] === null && pair[0] !== game.storm && caravans[pair[1]] !== me)
            || (caravans[pair[1]] === null && pair[1] !== game.storm && caravans[pair[0]] !== me);
          if (!canTakeCol) continue;
          const id = center[(rowA - 1) * 3 + (c - 1)];
          if (id === null) continue;
          const v = cardTableValue(id, oppCnt, oppTableLen, roundsLeft, -scoreDiff, W);
          const def = deficitGoods(oppGoods, id);
          const aff = def <= 1 ? 0.85 : (def === 2 ? 0.55 : 0.25);
          if (v * aff > bestLineCard) bestLineCard = v * aff;
        }
      }
      deny += bestLineCard * 0.16;
    }

    // 3. 상대가 쓸 수 있던 고효율 행동 칸(a 및 맞은편 oppCell) 봉쇄 가치
    const cellsDenied = oppCellOpen ? [a, oppCell] : [a];
    for (let i = 0; i < cellsDenied.length; i++) {
      const ca = cellsDenied[i];
      const act = ACTIONS[ca];
      if (act.build && oppHandLen > 0 && oppTableLen < TABLE_MAX) {
        const oppRes = oppGoods[0] + oppGoods[1] + oppGoods[2] + oppGoods[3];
        if (oppRes >= 2) deny += 0.45 * Math.min(2, oppHandLen);
      } else if (act.gain) {
        const gSum = act.gain[0] + act.gain[1] + act.gain[2] + act.gain[3] * 1.4;
        if (gSum >= 1.9) deny += 0.18;
      }
    }

    return deny * W.blockW;
  }

  /**
   * 1번째 배치 시 단일 행동 칸의 즉각적·기초적 가치 (가운데 카드와 맞물리는 물품 시너지 포함)
   */
  function singleActionHeuristic(a, myGoods, myHand, myTableLen, deckLen, center, myCnt, roundsLeft, scoreDiff, W) {
    const act = ACTIONS[a];
    if (act.gain) {
      const ng = [myGoods[0] + act.gain[0], myGoods[1] + act.gain[1], myGoods[2] + act.gain[2], myGoods[3] + act.gain[3]];
      const base = residualGoodsValue(ng, roundsLeft, W, myHand, myTableLen)
        - residualGoodsValue(myGoods, roundsLeft, W, myHand, myTableLen);
      // 이 행동이 속한 줄(행/열)의 가운데 카드 비용을 채워 주는 시너지
      let syn = 0;
      const colA = COL_OF[a], rowA = ROW_OF[a];
      for (let idx = 0; idx < 3; idx++) {
        const ci = colA > 0 ? idx * 3 + (colA - 1) : (rowA - 1) * 3 + idx;
        const id = center[ci];
        if (id === null) continue;
        const dBefore = deficitGoods(myGoods, id);
        const dAfter = deficitGoods(ng, id);
        if (dAfter < dBefore) {
          syn += (dBefore - dAfter) * (dAfter === 0 ? 0.55 : 0.28);
        }
      }
      return base + syn * W.needGoodsW;
    }
    if (act.draw) {
      if (deckLen > 0 && myHand.length < HAND_MAX && roundsLeft > 1) {
        return 0.75 * W.drawW * (myHand.length === 0 ? 1.15 : (myHand.length === 1 ? 0.9 : 0.6));
      }
      return -0.15;
    }
    // build
    if (myTableLen >= TABLE_MAX || myHand.length === 0) return -0.20;
    let bestBuild = -0.1;
    for (let i = 0; i < myHand.length; i++) {
      const id = myHand[i];
      const def = deficitGoods(myGoods, id);
      if (def <= (a === 11 ? 2 : 1)) {
        const v = cardTableValue(id, myCnt, myTableLen, roundsLeft, scoreDiff, W);
        const cand = (v - 0.8) * (def === 0 ? 0.85 : 0.50) * W.buildW;
        if (cand > bestBuild) bestBuild = cand;
      }
    }
    return bestBuild;
  }

  /**
   * 현재 상태에서 최적의 합법 수 하나를 선택한다.
   * game 상태를 절대 변경하지 않으며, 비공개 정보(상대 손패 내용·덱 순서/내용)를 절대 읽지 않는다.
   */
  function choose(game, rng, weights) {
    if (!game || game.isOver) return null;
    const moves = game.legalMoves();
    if (moves.length === 0) return null;
    if (moves.length === 1) return moves[0];

    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;

    const me = game.current;
    const opp = 1 - me;
    const roundsLeft = ROUNDS - game.round; // 12..1
    const myGoods = game.goods[me];
    const myHand = game.hands[me];
    const oppHandLen = game.hands[opp].length; // 길이만 읽음 (내용 미열람)
    const deckLen = game.deck.length;          // 길이만 읽음 (내용 미열람)
    const myTable = game.table[me];
    const oppTable = game.table[opp];
    const myCnt = countTribes(myTable);
    const oppCnt = countTribes(oppTable);
    const myScoreNow = tableScoreNoGold(myTable, myCnt) + Math.floor(myGoods[3] / 2);
    const oppScoreNow = tableScoreNoGold(oppTable, oppCnt) + Math.floor(game.goods[opp][3] / 2);
    const scoreDiff = myScoreNow - oppScoreNow;

    // =========================================================================
    // PHASE 1: 'claim' — 가운데 교차 카드 사기 / 찜하기 / 넘기기
    // =========================================================================
    if (game.phase === 'claim') {
      const curCi = game.pending.ci;
      const allClaims = game.claims(me);
      const remClaims = [];
      for (let i = 0; i < allClaims.length; i++) {
        if (allClaims[i] >= curCi && game.center[allClaims[i]] !== null) {
          remClaims.push(allClaims[i]);
        }
      }
      const res = solveClaims(
        remClaims, 0, myGoods, myCnt.slice(), myTable.length, myHand.length,
        game.center, oppCnt, oppTable.length, roundsLeft, scoreDiff, W, myHand
      );
      const chosen = moves.find((m) => m.act === res.firstAct);
      return chosen || moves[0];
    }

    // =========================================================================
    // PHASE 2: 'build' — 손패에서 지을 카드 선택 (또는 안 짓기)
    // =========================================================================
    if (game.phase === 'build') {
      const curA = game.pending.a;
      const remActs = [];
      for (let a = curA + 1; a < 12; a++) {
        if (game.caravans[a] === me) remActs.push(a);
      }
      const myClaims = game.claims(me);

      let bestMove = moves[0];
      let bestScore = -Infinity;
      let ties = 0;

      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        let sc;
        if (m.card === null) {
          sc = simulateResolution(
            remActs, myClaims, myGoods, myCnt, myTable.length, myHand,
            deckLen, game.center, oppCnt, oppTable.length, roundsLeft, scoreDiff, W
          );
        } else {
          const id = m.card;
          const ng = payGoods(myGoods, id);
          const bVal = cardTableValue(id, myCnt, myTable.length, roundsLeft, scoreDiff, W) * (0.65 + 0.35 * W.buildW);
          const nextCnt = myCnt.slice();
          nextCnt[CARDS[id].tribe]++;
          const idx = myHand.indexOf(id);
          const nextHand = idx >= 0 ? myHand.slice(0, idx).concat(myHand.slice(idx + 1)) : myHand.slice();
          const rest = simulateResolution(
            remActs, myClaims, ng, nextCnt, myTable.length + 1, nextHand,
            deckLen, game.center, oppCnt, oppTable.length, roundsLeft, scoreDiff + CARDS[id].pts, W
          );
          sc = bVal + rest;
        }

        if (sc > bestScore + 1e-9) {
          bestScore = sc;
          bestMove = m;
          ties = 1;
        } else if (Math.abs(sc - bestScore) <= 1e-9) {
          ties++;
          if (rand() * ties < 1) bestMove = m;
        }
      }
      return bestMove;
    }

    // =========================================================================
    // PHASE 3: 'place' — 12개 가장자리 행동 칸에 대상 배치 (또는 skip)
    // =========================================================================
    const myPlacedActs = [];
    for (let a = 0; a < 12; a++) if (game.caravans[a] === me) myPlacedActs.push(a);

    // 현재 합법 배치 가능 칸 배열
    const legalCells = [];
    for (let i = 0; i < moves.length; i++) {
      if (moves[i].type === 'place') legalCells.push(moves[i].a);
    }
    if (legalCells.length === 0) return moves[0];

    const oppHasMorePlacements = game.placed[opp] < 3;
    const myPlacedCount = myPlacedActs.length; // 0, 1, or 2

    // 기준점: 아무것도 추가로 안 얻었을 때의 잔존 가치
    const baseResVal = residualGoodsValue(myGoods, roundsLeft, W, myHand, myTable.length);

    let bestMove = moves[0];
    let bestScore = -Infinity;
    let ties = 0;

    for (let mi = 0; mi < moves.length; mi++) {
      const m = moves[mi];
      if (m.type !== 'place') continue;
      const a = m.a;
      let score = 0;

      if (myPlacedCount === 2) {
        // ---- 3번째(마지막) 대상: 이번 라운드 내 해결 결과를 정확히 계산! ----
        const acts = myPlacedActs.concat(a).sort((x, y) => x - y);
        const cls = claimsFromActs(acts);
        const simVal = simulateResolution(
          acts, cls, myGoods, myCnt, myTable.length, myHand,
          deckLen, game.center, oppCnt, oppTable.length, roundsLeft, scoreDiff, W
        );
        // 교차로 얻는 이득에 crossW, 전체 해결 순증가분 반영
        const netGain = simVal - baseResVal;
        score = netGain * (cls.length > 0 ? (0.75 + 0.25 * W.crossW) : 1.0);
        // 상대에게 아직 1개의 대상이 남았다면 막기 가치 반영
        score += blockingValue(a, game, me, opp, oppCnt, oppTable.length, oppHandLen, roundsLeft, scoreDiff, W);
      } else if (myPlacedCount === 1) {
        // ---- 2번째 대상: 3번째 후보 칸들(b)까지 1수 더 내다보기 ----
        const c0 = myPlacedActs[0];
        const twoActs = c0 < a ? [c0, a] : [a, c0];
        const twoClaims = claimsFromActs(twoActs);

        // 현재 두 칸만으로 이미 확정된 해결 가치
        const nowSim = simulateResolution(
          twoActs, twoClaims, myGoods, myCnt, myTable.length, myHand,
          deckLen, game.center, oppCnt, oppTable.length, roundsLeft, scoreDiff, W
        ) - baseResVal;

        // 3번째 칸 b 후보 평가 (상대가 1개 방해할 수 있으므로 top-1과 top-2 가중 평균)
        let best3 = -Infinity;
        let second3 = -Infinity;
        let oppCanBlockBest = false;

        for (let bi = 0; bi < legalCells.length; bi++) {
          const b = legalCells[bi];
          if (b === a) continue;
          const acts3 = twoActs.concat(b).sort((x, y) => x - y);
          const cls3 = claimsFromActs(acts3);
          const v3 = simulateResolution(
            acts3, cls3, myGoods, myCnt, myTable.length, myHand,
            deckLen, game.center, oppCnt, oppTable.length, roundsLeft, scoreDiff, W
          ) - baseResVal;
          // 2교차 보너스(crossW)
          const adjusted = v3 + cls3.length * 0.12 * W.crossW;
          if (adjusted > best3) {
            second3 = best3;
            best3 = adjusted;
            // b가 이미 내 축(맞은편에 내 대상 존재)이면 상대가 막을 수 없다!
            const bSafe = (game.caravans[OPP[b]] === me) || (OPP[b] === a) || !oppHasMorePlacements;
            oppCanBlockBest = !bSafe;
          } else if (adjusted > second3) {
            second3 = adjusted;
          }
        }

        if (best3 === -Infinity) {
          score = nowSim;
        } else if (second3 === -Infinity) {
          score = best3;
        } else {
          // 상대가 최선 3번째 칸을 막을 수 있다면 2번째 최선 칸의 무게를 키워 유연성 확보
          const futurePlan = oppCanBlockBest ? (0.58 * best3 + 0.42 * second3) : (0.85 * best3 + 0.15 * second3);
          score = futurePlan * (0.72 + 0.28 * W.crossW) + nowSim * 0.22;
        }

        // 이미 1교차를 확정지었다면 즉시 교차 안정성 가산
        if (twoClaims.length > 0) {
          score += 0.25 * W.crossW;
        }
        // 막기 가치
        score += blockingValue(a, game, me, opp, oppCnt, oppTable.length, oppHandLen, roundsLeft, scoreDiff, W);
      } else {
        // ---- 1번째 대상: 행동 자체 가치 + 수직/수평 파트너 칸들과의 교차 잠재력 + 선점/막기 ----
        const actSelf = singleActionHeuristic(a, myGoods, myHand, myTable.length, deckLen, game.center, myCnt, roundsLeft, scoreDiff, W);

        // a와 교차할 수 있는 현재 합법 반대축 칸 b들을 평가해 상위 2개(2교차 가능!) 결합
        const aIsCol = COL_OF[a] > 0;
        let top1 = -Infinity, top2 = -Infinity;
        for (let bi = 0; bi < legalCells.length; bi++) {
          const b = legalCells[bi];
          if (b === a) continue;
          const bIsCol = COL_OF[b] > 0;
          if (aIsCol === bIsCol) continue; // 반대축만 교차
          const pairActs = a < b ? [a, b] : [b, a];
          const cls = claimsFromActs(pairActs);
          const v2 = simulateResolution(
            pairActs, cls, myGoods, myCnt, myTable.length, myHand,
            deckLen, game.center, oppCnt, oppTable.length, roundsLeft, scoreDiff, W
          ) - baseResVal;
          if (v2 > top1) { top2 = top1; top1 = v2; }
          else if (v2 > top2) { top2 = v2; }
        }

        let crossPotential = 0;
        if (top1 > -Infinity && top2 > -Infinity) {
          // 1번째 칸은 두 교차(행×열 2장)의 축이 될 수 있으므로 상위 2개 파트너를 모두 반영
          crossPotential = 0.62 * top1 + 0.38 * top2;
        } else if (top1 > -Infinity) {
          crossPotential = top1 * 0.78;
        }

        // 이 줄에 있는 고가치 카드를 내가 선점할 수 있는 기회
        score = actSelf * 0.55 + crossPotential * (0.65 + 0.35 * W.crossW);
        score += blockingValue(a, game, me, opp, oppCnt, oppTable.length, oppHandLen, roundsLeft, scoreDiff, W);
      }

      if (score > bestScore + 1e-9) {
        bestScore = score;
        bestMove = m;
        ties = 1;
      } else if (Math.abs(score - bestScore) <= 1e-9) {
        ties++;
        if (rand() * ties < 1) bestMove = m;
      }
    }

    return bestMove;
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DuneAI = api;
}(typeof self !== 'undefined' ? self : this));
