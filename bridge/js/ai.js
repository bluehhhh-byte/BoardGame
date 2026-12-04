/* 구름다리 마을 (Cloud Bridges) AI — UMD: 전역 BridgeAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES }
 * 규칙: docs/spec/bridge-rules.md
 * 숨김 정보 규칙: 상대 손패(game.hands[1 - me])와 덱 순서(game.deck[i])를 절대 읽지 않는다.
 * 내 손패, 시장, 판(bridge/ctrl), 버린 카드, 점수, 덱 길이(deck.length), 점수 계산 횟수(scoring)만 사용한다.
 */
(function (root) {
  'use strict';

  const BridgeEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.BridgeEngine;

  const { PEAKS, VALUE, LINKS, DEG, HAND, MARKET } = BridgeEngine;
  const NUM_PEAKS = PEAKS.length; // 8
  const NUM_LINKS = LINKS.length; // 14
  const COPIES = 3;

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'controlW', label: '마을 장악 가치', min: 0.4, max: 3.0 },
    { key: 'centerW', label: '구름봉 집중', min: 0.4, max: 2.6 },
    { key: 'progressW', label: '장악 포석·연계', min: 0.1, max: 2.5 },
    { key: 'fortifyW', label: '장악 굳히기·방어', min: 0.0, max: 2.5 },
    { key: 'exposePenW', label: '취약 다리 노출 회피', min: 0.0, max: 2.5 },
    { key: 'oppThreatW', label: '상대 장악 견제·끊기', min: 0.2, max: 2.8 },
    { key: 'handCardW', label: '손패 유지·타이밍', min: 0.0, max: 2.5 },
    { key: 'pairW', label: '끊기용 쌍 카드 보유', min: 0.0, max: 2.5 },
    { key: 'marketDenyW', label: '시장 카드 견제', min: 0.0, max: 2.5 },
    { key: 'scoringPaceW', label: '점수 계산 직전 집중', min: 0.2, max: 2.5 },
  ];

  /**
   * 기본 평가 가중치 (사람이 설계한 기준선; 전략 연구소가 자기대국으로 최적화)
   */
  const DEFAULT_WEIGHTS = {
    controlW: 1.30,
    centerW: 1.20,
    progressW: 1.05,
    fortifyW: 0.90,
    exposePenW: 1.15,
    oppThreatW: 1.15,
    handCardW: 0.95,
    pairW: 1.05,
    marketDenyW: 0.85,
    scoringPaceW: 1.25,
  };

  // ---- 모듈 로드 시 1회 사전 계산 ----
  const LINK_A = Int8Array.from(LINKS.map((l) => l[0]));
  const LINK_B = Int8Array.from(LINKS.map((l) => l[1]));
  const THRESHOLD = Int8Array.from(DEG.map((d) => (d >> 1) + 1)); // [2,2,2,2,4,2,2,2]
  const PEAK_LINKS = new Array(NUM_PEAKS);
  for (let q = 0; q < NUM_PEAKS; q++) {
    const ls = [];
    for (let i = 0; i < NUM_LINKS; i++) {
      if (LINK_A[i] === q || LINK_B[i] === q) ls.push(i);
    }
    PEAK_LINKS[q] = Int8Array.from(ls);
  }

  const POW3 = new Int32Array(NUM_LINKS);
  POW3[0] = 1;
  for (let i = 1; i < NUM_LINKS; i++) POW3[i] = POW3[i - 1] * 3;

  // 진행도 테이블: (deg=3 → need=2), (deg=7 → need=4)
  const PROG_OUTER = [0.0, 0.46];
  const PROG_CENTER = [0.0, 0.16, 0.42, 0.82];
  const THREAT_OUTER = [0.0, 0.52];
  const THREAT_CENTER = [0.0, 0.16, 0.44, 0.88];

  // ---- 내부 고속 시뮬레이션 유틸 (숨김 정보 무접촉) ----
  function simUpdate(bridge, ctrl) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let q = 0; q < NUM_PEAKS; q++) {
        let c0 = 0, c1 = 0;
        const ls = PEAK_LINKS[q];
        for (let k = 0; k < ls.length; k++) {
          const b = bridge[ls[k]];
          if (b === 0) c0++;
          else if (b === 1) c1++;
        }
        const th = THRESHOLD[q];
        const o = c0 >= th ? 0 : (c1 >= th ? 1 : -1);
        if (o === ctrl[q]) continue;
        ctrl[q] = o;
        changed = true;
        if (o !== -1) {
          const enemy = 1 - o;
          for (let k = 0; k < ls.length; k++) {
            const li = ls[k];
            if (bridge[li] === enemy) bridge[li] = -1;
          }
        }
      }
    }
  }

  function stateKey(bridge, hand) {
    let bh = 0;
    for (let i = 0; i < NUM_LINKS; i++) {
      bh += (bridge[i] + 1) * POW3[i];
    }
    let hh = 0;
    for (let q = 0; q < NUM_PEAKS; q++) {
      hh = (hh << 2) | (hand[q] & 3);
    }
    return bh * 65536 + hh;
  }

  function controlValueArr(ctrl, p) {
    let s = 0;
    for (let q = 0; q < NUM_PEAKS; q++) {
      if (ctrl[q] === p) s += VALUE[q];
    }
    return s;
  }

  // 재사용 스크래치 버퍼 (단일 evaluate 호출 내부용)
  const _myC = new Int8Array(NUM_PEAKS);
  const _oppC = new Int8Array(NUM_PEAKS);
  const _buildable = new Int8Array(NUM_PEAKS);
  const _claimHelp = new Float64Array(NUM_PEAKS);
  const _oppBridgeAt = new Float64Array(NUM_PEAKS);
  const _oppUrgentNeed = new Float64Array(NUM_PEAKS);

  /**
   * 턴 종료(카드 획득·버리기 및 필요 시 점수 계산 반영 후)의 정적 상태 평가.
   * 단위: 기대 최종 점수 차이에 근사.
   */
  function evalPostEndState(bridge, ctrl, hand, handTotal, discardLen, marketAfterLen, scores, scoring, deckLenBeforeTake, me, W) {
    const opp = 1 - me;
    let sMe = scores[me];
    let sOpp = scores[opp];
    let curScoring = scoring;
    let remDeck = deckLenBeforeTake - 1; // take로 덱 1장 소비(시장 보충 포함)

    const myCV = controlValueArr(ctrl, me);
    const oppCV = controlValueArr(ctrl, opp);

    // 1. 이번 턴 끝에서 덱이 0장이 되어 즉시 점수 계산이 발생하는 경우
    if (remDeck <= 0) {
      curScoring++;
      sMe += myCV * curScoring;
      sOpp += oppCV * curScoring;
      if (curScoring === 3) {
        const iWin = (sMe > sOpp) || (sMe === sOpp && (myCV > oppCV || (myCV === oppCV && me === 1)));
        return (iWin ? 10000 : -10000) + (sMe - sOpp) * 50 + (myCV - oppCV) * 5;
      }
      // 리셔플 후 다음 덱 길이 계산 (공개 정보인 discardLen만 사용)
      const needMarket = MARKET - marketAfterLen;
      remDeck = discardLen - (needMarket > 0 ? needMarket : 0);
      if (remDeck <= 0) {
        // 버린 카드가 부족해 연속 점수 계산 발생
        while (curScoring < 3) {
          curScoring++;
          sMe += myCV * curScoring;
          sOpp += oppCV * curScoring;
        }
        const iWin = (sMe > sOpp) || (sMe === sOpp && (myCV > oppCV || (myCV === oppCV && me === 1)));
        return (iWin ? 10000 : -10000) + (sMe - sOpp) * 50 + (myCV - oppCV) * 5;
      }
    }

    // 2. 아직 게임이 계속되는 상태 평가 (remDeck >= 1, curScoring in 0..2)
    const nextMult = curScoring + 1;
    const remMultSum = curScoring === 0 ? 6 : (curScoring === 1 ? 5 : 3);
    const nearFactor = Math.exp(-0.24 * (remDeck - 1)); // remDeck=1 → 1.0, 2 → 0.79, 3 → 0.62, 6 → 0.30
    const paceBoost = 0.42 + 0.58 * nearFactor * W.scoringPaceW;
    const ctrlScale = (nextMult * paceBoost + (remMultSum - nextMult) * 0.24) * W.controlW;

    // 마을별 내/상대 다리 수 집계
    for (let q = 0; q < NUM_PEAKS; q++) {
      let mc = 0, oc = 0;
      const ls = PEAK_LINKS[q];
      for (let k = 0; k < ls.length; k++) {
        const b = bridge[ls[k]];
        if (b === me) mc++;
        else if (b === opp) oc++;
      }
      _myC[q] = mc;
      _oppC[q] = oc;
      _buildable[q] = 0;
      _claimHelp[q] = 0;
      _oppBridgeAt[q] = 0;
    }

    // 링크별 건설 가능성·장악 도움·끊기 가치 집계
    for (let i = 0; i < NUM_LINKS; i++) {
      const a = LINK_A[i], b = LINK_B[i];
      const o = bridge[i];
      if (o === -1) {
        if (ctrl[a] !== opp && ctrl[b] !== opp) {
          _buildable[a]++;
          _buildable[b]++;
          // 이 링크를 놓았을 때 각 끝점에 주는 장악/진전 도움
          let hA = 0, hB = 0;
          if (ctrl[a] === -1) {
            const gapA = THRESHOLD[a] - _myC[a];
            if (gapA === 1) hA += VALUE[a] * (a === 4 ? W.centerW : 1) * 0.55;
            else if (a === 4) hA += 0.20 * W.centerW;
          } else if (ctrl[a] === me && _myC[a] === THRESHOLD[a]) {
            hA += VALUE[a] * 0.14 * W.fortifyW;
          }
          if (ctrl[b] === -1) {
            const gapB = THRESHOLD[b] - _myC[b];
            if (gapB === 1) hB += VALUE[b] * (b === 4 ? W.centerW : 1) * 0.55;
            else if (b === 4) hB += 0.20 * W.centerW;
          } else if (ctrl[b] === me && _myC[b] === THRESHOLD[b]) {
            hB += VALUE[b] * 0.14 * W.fortifyW;
          }
          const hTot = hA + hB;
          if (hTot > _claimHelp[a]) _claimHelp[a] = hTot;
          if (hTot > _claimHelp[b]) _claimHelp[b] = hTot;
        }
      } else if (o === opp) {
        // 이 상대 다리를 끊었을 때의 최대 전술 가치
        let cutVal = 0.24;
        if (ctrl[a] === opp && _oppC[a] === THRESHOLD[a]) {
          cutVal += VALUE[a] * (a === 4 ? W.centerW : 1) * (0.85 + 0.70 * nearFactor * W.scoringPaceW);
        } else if (ctrl[a] === -1 && THRESHOLD[a] - _oppC[a] === 1) {
          cutVal += VALUE[a] * (a === 4 ? W.centerW : 1) * 0.42;
        }
        if (ctrl[b] === opp && _oppC[b] === THRESHOLD[b]) {
          cutVal += VALUE[b] * (b === 4 ? W.centerW : 1) * (0.85 + 0.70 * nearFactor * W.scoringPaceW);
        } else if (ctrl[b] === -1 && THRESHOLD[b] - _oppC[b] === 1) {
          cutVal += VALUE[b] * (b === 4 ? W.centerW : 1) * 0.42;
        }
        if (cutVal > _oppBridgeAt[a]) _oppBridgeAt[a] = cutVal;
        if (cutVal > _oppBridgeAt[b]) _oppBridgeAt[b] = cutVal;
      }
    }

    // 2a. 확정 점수 차이
    let score = (sMe - sOpp) * 1.15;

    // 2b. 판면 마을별 평가
    const progScale = (0.55 + 0.45 * (remMultSum / 6)) * W.progressW;
    const threatScale = (0.55 + 0.55 * nearFactor * W.scoringPaceW) * W.oppThreatW;

    for (let q = 0; q < NUM_PEAKS; q++) {
      const mc = _myC[q], oc = _oppC[q];
      const th = THRESHOLD[q];
      const peakMult = VALUE[q] * (q === 4 ? W.centerW : 1.0);

      if (ctrl[q] === me) {
        score += peakMult * ctrlScale;
        const extra = mc - th;
        if (extra > 0) {
          const cap = extra > 2 ? 2 : extra;
          score += cap * peakMult * (0.24 + 0.36 * nearFactor) * W.fortifyW;
        }
      } else if (ctrl[q] === opp) {
        score -= peakMult * ctrlScale;
        const extra = oc - th;
        if (extra > 0) {
          const cap = extra > 2 ? 2 : extra;
          score -= cap * peakMult * 0.16 * W.fortifyW;
        }
      } else {
        // 중립 마을
        const myGap = th - mc;
        const oppGap = th - oc;
        if (mc > 0) {
          const pFrac = q === 4 ? PROG_CENTER[mc] : PROG_OUTER[mc];
          score += pFrac * peakMult * progScale;
          // 내가 1개 차이로 장악 직전인데 상대 다리가 있다면, 장악 시 상대 다리도 치우는 보너스
          if (myGap === 1 && oc > 0) {
            score += oc * 0.22 * W.progressW;
          }
        }
        if (oc > 0) {
          const tFrac = q === 4 ? THREAT_CENTER[oc] : THREAT_OUTER[oc];
          score -= tFrac * peakMult * threatScale;
        }
        // 취약 다리 노출 감점: 상대가 1개만 더 놓으면 이 마을을 장악해 내 다리를 싹 지우는 상황!
        if (oppGap === 1 && mc > 0) {
          score -= mc * (0.46 + 0.16 * peakMult) * W.exposePenW;
        }
      }
    }

    // 2c. 손패 가치 (마지막 점수 계산 직전 상대가 끝내는 차례라면 내 남은 손패는 쓸 기회가 없음 → 0)
    const handScale = (curScoring === 2 && remDeck <= 1) ? 0.0 : (curScoring === 2 && remDeck === 2 ? 0.72 : 1.0);
    if (handScale > 0 && handTotal > 0) {
      let handScore = 0;
      for (let q = 0; q < NUM_PEAKS; q++) {
        const cnt = hand[q];
        if (cnt === 0) continue;
        const bld = _buildable[q];
        const baseCard = bld > 0
          ? (0.34 + 0.06 * (bld > 4 ? 4 : bld) + (q === 4 ? 0.18 * W.centerW : 0))
          : 0.07;
        const help = _claimHelp[q];

        // 1장 기본 가치
        handScore += (baseCard + help * 0.65) * W.handCardW;

        if (cnt >= 2) {
          // 2장(쌍): 끊기 무기 + 한 턴 장악 버스트 가치
          const cutV = _oppBridgeAt[q];
          let pairBonus = cutV > 0 ? cutV : 0.16;
          // 내가 아직 장악 못 했고 비어 있는 외곽 마을을 2장으로 한 턴에 장악 가능
          if (ctrl[q] === -1 && bld >= 2 && THRESHOLD[q] - _myC[q] <= 2) {
            pairBonus += VALUE[q] * (q === 4 ? 0.25 * W.centerW : 0.34);
          }
          handScore += (baseCard * 0.55) * W.handCardW + pairBonus * W.pairW;
          if (cnt >= 3) {
            handScore += (baseCard * 0.45 + 0.12) * W.handCardW + (cutV > 0 ? 0.15 * W.pairW : 0);
          }
        }
      }
      score += handScore * handScale;
    }

    return score;
  }

  /**
   * 시장 카드 q를 상대에게 넘겨주었을 때의 위험도(시장 견제 보너스) 계산.
   */
  function computeOppMarketDanger(bridge, ctrl, scoring, deckLenBeforeTake, me, W) {
    const opp = 1 - me;
    const remDeck = deckLenBeforeTake - 1;
    // 내가 끝내자마자 게임이 끝나면 시장 견제는 의미 없음
    if (remDeck <= 0 && scoring === 2) {
      _oppUrgentNeed.fill(0);
      return;
    }
    const nearFactor = remDeck <= 0 ? 0.4 : Math.exp(-0.24 * (remDeck - 1));
    const oppGetsFinalTurn = (scoring === 2 && remDeck === 1);
    const mult = (oppGetsFinalTurn ? 2.1 : (0.55 + 0.75 * nearFactor)) * W.marketDenyW;

    for (let q = 0; q < NUM_PEAKS; q++) {
      let mc = 0, oc = 0;
      const ls = PEAK_LINKS[q];
      for (let k = 0; k < ls.length; k++) {
        const b = bridge[ls[k]];
        if (b === me) mc++;
        else if (b === opp) oc++;
      }
      _myC[q] = mc;
      _oppC[q] = oc;
      _oppUrgentNeed[q] = 0;
    }

    for (let q = 0; q < NUM_PEAKS; q++) {
      let danger = (q === 4 ? 0.28 * W.centerW : 0.04);
      const ls = PEAK_LINKS[q];
      for (let k = 0; k < ls.length; k++) {
        const li = ls[k];
        const a = LINK_A[li], b = LINK_B[li];
        const o = bridge[li];
        if (o === -1 && ctrl[a] !== me && ctrl[b] !== me) {
          // 상대가 이 카드로 당장 장악 가능
          if (ctrl[a] === -1 && THRESHOLD[a] - _oppC[a] === 1) {
            danger += VALUE[a] * (a === 4 ? W.centerW : 1) * 0.50;
          }
          if (ctrl[b] === -1 && THRESHOLD[b] - _oppC[b] === 1) {
            danger += VALUE[b] * (b === 4 ? W.centerW : 1) * 0.50;
          }
        } else if (o === me) {
          // 상대가 이 카드로 쌍을 모아 내 장악을 끊을 위험
          if (ctrl[a] === me && _myC[a] === THRESHOLD[a]) {
            danger += VALUE[a] * (a === 4 ? W.centerW : 1) * 0.24;
          }
          if (ctrl[b] === me && _myC[b] === THRESHOLD[b]) {
            danger += VALUE[b] * (b === 4 ? W.centerW : 1) * 0.24;
          }
        }
      }
      _oppUrgentNeed[q] = danger * mult;
    }
  }

  /**
   * 특정 카드 c를 가져온 뒤(6장이면 최선의 1장 버리기 포함)의 상태 점수.
   */
  function evalTakeSpecificCard(c, bridge, ctrl, hand, handTotal, discardLen, marketAfterLen, scores, scoring, deckLen, me, W) {
    hand[c]++;
    const newTotal = handTotal + 1;
    let val;
    if (newTotal > HAND) {
      val = -Infinity;
      for (let d = 0; d < NUM_PEAKS; d++) {
        if (hand[d] === 0) continue;
        hand[d]--;
        const sc = evalPostEndState(bridge, ctrl, hand, HAND, discardLen + 1, marketAfterLen, scores, scoring, deckLen, me, W);
        hand[d]++;
        if (sc > val) val = sc;
      }
    } else {
      val = evalPostEndState(bridge, ctrl, hand, newTotal, discardLen, marketAfterLen, scores, scoring, deckLen, me, W);
    }
    hand[c]--;
    return val;
  }

  /**
   * 주어진 보드·손패 상태에서 턴을 끝낼 때(시장 카드 또는 덱 맨 위 선택) 얻을 수 있는 최고 점수와 최선의 end 수를 계산.
   */
  function evalBestEnd(bridge, ctrl, hand, handTotal, discardLen, market, unseen, totalUnseen, scores, scoring, deckLen, me, W, wantMove) {
    computeOppMarketDanger(bridge, ctrl, scoring, deckLen, me, W);

    let bestScore = -Infinity;
    let bestTake = null;
    const marketAfterTakeIdx = deckLen > 0 ? market.length : Math.max(0, market.length - 1);

    // 시장 카드 후보 평가 (중복 카드는 캐시해 재계산 방지)
    const seenMarketCard = new Float64Array(NUM_PEAKS);
    seenMarketCard.fill(-1e18);

    for (let i = 0; i < market.length; i++) {
      const c = market[i];
      let sc = seenMarketCard[c];
      if (sc < -1e17) {
        sc = evalTakeSpecificCard(c, bridge, ctrl, hand, handTotal, discardLen, marketAfterTakeIdx, scores, scoring, deckLen, me, W);
        sc += _oppUrgentNeed[c];
        seenMarketCard[c] = sc;
      }
      if (sc > bestScore) {
        bestScore = sc;
        bestTake = i;
      }
    }

    // 덱 맨 위 뽑기 기대값 평가 (미공개 카드 분포 기반 — 덱 순서 미참조)
    if (deckLen > 0) {
      let deckExp = 0;
      if (totalUnseen > 0) {
        for (let q = 0; q < NUM_PEAKS; q++) {
          const u = unseen[q];
          if (u <= 0) continue;
          const sc = evalTakeSpecificCard(q, bridge, ctrl, hand, handTotal, discardLen, market.length, scores, scoring, deckLen, me, W);
          deckExp += (u / totalUnseen) * sc;
        }
      } else {
        deckExp = evalPostEndState(bridge, ctrl, hand, handTotal, discardLen, market.length, scores, scoring, deckLen, me, W);
      }
      if (deckExp > bestScore) {
        bestScore = deckExp;
        bestTake = 'deck';
      }
    }

    return wantMove ? { score: bestScore, take: bestTake } : bestScore;
  }

  /**
   * 빔 탐색 중 중간 노드의 빠른 근사 점수 (시장 최고 카드 + 보드 평가)
   */
  function evalNodeFast(bridge, ctrl, hand, handTotal, discardLen, market, scores, scoring, deckLen, me, W) {
    // 대표적으로 시장에서 가장 좋아 보이는 카드 1장만 또는 현재 상태 기준 근사
    if (handTotal < HAND) {
      let best = -Infinity;
      let mask = 0;
      for (let i = 0; i < market.length; i++) {
        const c = market[i];
        if (mask & (1 << c)) continue;
        mask |= (1 << c);
        hand[c]++;
        const sc = evalPostEndState(bridge, ctrl, hand, handTotal + 1, discardLen, market.length, scores, scoring, deckLen, me, W);
        hand[c]--;
        if (sc > best) best = sc;
      }
      if (best > -1e17) return best;
    }
    return evalPostEndState(bridge, ctrl, hand, handTotal, discardLen, market.length, scores, scoring, deckLen, me, W);
  }

  /**
   * 현재 상태에서 최적의 합법 수 하나를 선택한다.
   * game 상태를 절대 변경하지 않으며, 숨김 정보(상대 손패·덱 순서)를 읽지 않는다.
   */
  function choose(game, rng, weights) {
    if (!game || game.isOver) return null;
    const moves = game.legalMoves();
    if (moves.length === 0) return null;
    if (moves.length === 1) return moves[0];

    const rand = rng || Math.random;
    const W = weights ? Object.assign({}, DEFAULT_WEIGHTS, weights) : DEFAULT_WEIGHTS;

    const me = game.current;
    const opp = 1 - me;
    const myHand = game.hands[me]; // 내 손패만 읽음! 상대 손패(hands[opp]) 접근 금지!
    const market = game.market;
    const discard = game.discard;
    const deckLen = game.deck.length; // 길이만 읽음! 덱 내용 접근 금지!
    const scores = game.scores;
    const scoring = game.scoring;

    // 내부 배열 초기화
    const bridge0 = new Int8Array(NUM_LINKS);
    for (let i = 0; i < NUM_LINKS; i++) bridge0[i] = game.bridge[i] === null ? -1 : game.bridge[i];
    const ctrl0 = new Int8Array(NUM_PEAKS);
    for (let q = 0; q < NUM_PEAKS; q++) ctrl0[q] = game.ctrl[q] === null ? -1 : game.ctrl[q];
    const hand0 = new Int8Array(NUM_PEAKS);
    for (let i = 0; i < myHand.length; i++) hand0[myHand[i]]++;
    const handTotal0 = myHand.length;
    const discardLen0 = discard.length;

    // 1. 버리기 단계 (phase === 'discard')
    if (game.phase === 'discard') {
      let bestMove = moves[0];
      let bestScore = -Infinity;
      let ties = 0;
      // discard 단계에서는 이미 end에서 deck 1장을 소비했으므로 deckLenBeforeTake = deckLen + 1을 넘겨 remDeck = deckLen이 되게 함
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        const c = m.card;
        hand0[c]--;
        const sc = evalPostEndState(bridge0, ctrl0, hand0, handTotal0 - 1, discardLen0 + 1, market.length, scores, scoring, deckLen + 1, me, W);
        hand0[c]++;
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

    // 2. 행동 단계 (phase === 'play')
    // 공개 카드로부터 미공개 카드 분포 계산 (덱 순서·상대 손패 무접촉)
    const unseen = new Int8Array(NUM_PEAKS);
    unseen.fill(COPIES);
    for (let q = 0; q < NUM_PEAKS; q++) unseen[q] -= hand0[q];
    for (let i = 0; i < market.length; i++) unseen[market[i]]--;
    for (let i = 0; i < discard.length; i++) unseen[discard[i]]--;
    let totalUnseen = 0;
    for (let q = 0; q < NUM_PEAKS; q++) {
      if (unseen[q] < 0) unseen[q] = 0;
      totalUnseen += unseen[q];
    }

    // 2a. 지금 바로 차례를 끝낼 때의 각 end 수 평가
    computeOppMarketDanger(bridge0, ctrl0, scoring, deckLen, me, W);
    const marketAfterTakeIdx = deckLen > 0 ? market.length : Math.max(0, market.length - 1);

    let bestMove = null;
    let bestScore = -Infinity;
    let ties = 0;

    const considerMove = (m, sc) => {
      if (sc > bestScore + 1e-9) {
        bestScore = sc;
        bestMove = m;
        ties = 1;
      } else if (Math.abs(sc - bestScore) <= 1e-9) {
        ties++;
        if (rand() * ties < 1) bestMove = m;
      }
    };

    // 시장/덱 선택 평가 (같은 카드라도 첫 슬롯 등 타이브레이크 처리)
    const endMoves = [];
    const actionMoves = [];
    for (let i = 0; i < moves.length; i++) {
      if (moves[i].type === 'end') endMoves.push(moves[i]);
      else actionMoves.push(moves[i]);
    }

    const marketEvalCache = new Float64Array(NUM_PEAKS);
    marketEvalCache.fill(-1e18);
    for (let i = 0; i < endMoves.length; i++) {
      const m = endMoves[i];
      let sc;
      if (m.take === 'deck') {
        if (totalUnseen > 0) {
          sc = 0;
          for (let q = 0; q < NUM_PEAKS; q++) {
            const u = unseen[q];
            if (u <= 0) continue;
            sc += (u / totalUnseen) * evalTakeSpecificCard(q, bridge0, ctrl0, hand0, handTotal0, discardLen0, market.length, scores, scoring, deckLen, me, W);
          }
        } else {
          sc = evalPostEndState(bridge0, ctrl0, hand0, handTotal0, discardLen0, market.length, scores, scoring, deckLen, me, W);
        }
      } else {
        const c = market[m.take];
        sc = marketEvalCache[c];
        if (sc < -1e17) {
          sc = evalTakeSpecificCard(c, bridge0, ctrl0, hand0, handTotal0, discardLen0, marketAfterTakeIdx, scores, scoring, deckLen, me, W);
          sc += _oppUrgentNeed[c];
          marketEvalCache[c] = sc;
        }
      }
      considerMove(m, sc);
    }

    if (actionMoves.length === 0) return bestMove || moves[0];

    // 2b. 동일 턴 다중 행동 빔 탐색 (build / cut 연쇄 콤보 탐색)
    // 각 루트 행동 m으로부터 시작해 0~3회 추가 행동 후 턴을 끝냈을 때의 최고 기대 점수를 계산
    const rootBest = new Float64Array(actionMoves.length);
    rootBest.fill(-Infinity);

    const visited = new Set();
    visited.add(stateKey(bridge0, hand0));

    let frontier = [];

    for (let i = 0; i < actionMoves.length; i++) {
      const m = actionMoves[i];
      const b1 = bridge0.slice();
      const c1 = ctrl0.slice();
      const h1 = hand0.slice();
      let ht1, dl1;
      if (m.type === 'build') {
        h1[m.card]--;
        ht1 = handTotal0 - 1;
        dl1 = discardLen0 + 1;
        b1[m.link] = me;
      } else {
        h1[m.card] -= 2;
        ht1 = handTotal0 - 2;
        dl1 = discardLen0 + 2;
        b1[m.link] = -1;
      }
      simUpdate(b1, c1);
      visited.add(stateKey(b1, h1));

      // 이 1수 직후 바로 턴을 끝냈을 때의 정확한 점수
      const endSc = evalBestEnd(b1, c1, h1, ht1, dl1, market, unseen, totalUnseen, scores, scoring, deckLen, me, W, false);
      if (endSc > rootBest[i]) rootBest[i] = endSc;

      if (ht1 > 0) {
        frontier.push({
          rootIdx: i,
          bridge: b1,
          ctrl: c1,
          hand: h1,
          handTotal: ht1,
          discardLen: dl1,
          approx: endSc,
        });
      }
    }

    // 깊이 2~4 빔 탐색 (한 턴 내 2~4장 콤보: 장악, 끊고 놓기, 구름봉 급습)
    const BEAM_WIDTHS = [6, 4, 2];
    for (let depth = 0; depth < BEAM_WIDTHS.length && frontier.length > 0; depth++) {
      frontier.sort((a, b) => b.approx - a.approx);
      const limit = BEAM_WIDTHS[depth];
      const parents = frontier.length > limit ? frontier.slice(0, limit) : frontier;
      const nextFrontier = [];

      for (let pi = 0; pi < parents.length; pi++) {
        const node = parents[pi];
        const nb = node.bridge, nc = node.ctrl, nh = node.hand;
        const nht = node.handTotal, ndl = node.discardLen;

        // 다음 합법 build/cut 생성
        for (let l = 0; l < NUM_LINKS; l++) {
          const a = LINK_A[l], b = LINK_B[l];
          const bo = nb[l];
          if (bo === -1) {
            if (nc[a] === opp || nc[b] === opp) continue;
            for (let side = 0; side < 2; side++) {
              const card = side === 0 ? a : b;
              if (nh[card] < 1) continue;
              const b2 = nb.slice();
              const c2 = nc.slice();
              const h2 = nh.slice();
              h2[card]--;
              b2[l] = me;
              simUpdate(b2, c2);
              const key = stateKey(b2, h2);
              if (visited.has(key)) continue;
              visited.add(key);

              const ht2 = nht - 1;
              const dl2 = ndl + 1;
              const approx = evalNodeFast(b2, c2, h2, ht2, dl2, market, scores, scoring, deckLen, me, W);
              nextFrontier.push({ rootIdx: node.rootIdx, bridge: b2, ctrl: c2, hand: h2, handTotal: ht2, discardLen: dl2, approx });
            }
          } else if (bo === opp && nht >= 2) {
            for (let side = 0; side < 2; side++) {
              const card = side === 0 ? a : b;
              if (nh[card] < 2) continue;
              const b2 = nb.slice();
              const c2 = nc.slice();
              const h2 = nh.slice();
              h2[card] -= 2;
              b2[l] = -1;
              simUpdate(b2, c2);
              const key = stateKey(b2, h2);
              if (visited.has(key)) continue;
              visited.add(key);

              const ht2 = nht - 2;
              const dl2 = ndl + 2;
              const approx = evalNodeFast(b2, c2, h2, ht2, dl2, market, scores, scoring, deckLen, me, W);
              nextFrontier.push({ rootIdx: node.rootIdx, bridge: b2, ctrl: c2, hand: h2, handTotal: ht2, discardLen: dl2, approx });
            }
          }
        }
      }

      if (nextFrontier.length === 0) break;
      nextFrontier.sort((a, b) => b.approx - a.approx);

      // 상위 후보들에 대해 정확한 턴 종료 점수를 계산해 각 루트 행동 점수 갱신
      const exactCount = nextFrontier.length > 8 ? 8 : nextFrontier.length;
      for (let ni = 0; ni < exactCount; ni++) {
        const nd = nextFrontier[ni];
        const endSc = evalBestEnd(nd.bridge, nd.ctrl, nd.hand, nd.handTotal, nd.discardLen, market, unseen, totalUnseen, scores, scoring, deckLen, me, W, false);
        nd.approx = endSc;
        if (endSc > rootBest[nd.rootIdx]) rootBest[nd.rootIdx] = endSc;
      }

      frontier = nextFrontier.filter((nd) => nd.handTotal > 0);
    }

    // 2c. 루트 행동들과 즉시 종료 점수 비교
    for (let i = 0; i < actionMoves.length; i++) {
      considerMove(actionMoves[i], rootBest[i]);
    }

    return bestMove || moves[0];
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BridgeAI = api;
}(typeof self !== 'undefined' ? self : this));
