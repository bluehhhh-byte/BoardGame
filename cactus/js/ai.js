/* 선인장 선반 (Cactus Shelf) AI — UMD: 전역 CactusAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES } */
(function (root) {
  'use strict';

  const CactusEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.CactusEngine;

  const { thorns, MAX_CARD, ROWS, ROW_MAX, HAND, ROUNDS, PLAYERS } = CactusEngine;

  // 카드 1..80 가시 수 사전 계산 테이블
  const THORNS = new Uint8Array(MAX_CARD + 1);
  for (let v = 1; v <= MAX_CARD; v++) THORNS[v] = thorns(v);
  const AVG_THORNS = 133 / 80; // 1.6625

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'overflowW', label: '넘침 위험 회피', min: 0.3, max: 3.5 },
    { key: 'needRowW', label: '낮은 카드 떠안기 비용', min: 0.3, max: 3.0 },
    { key: 'tailW', label: '꼬리 잇기 진주 추구', min: 0.0, max: 4.5 },
    { key: 'gapW', label: '줄 끝 간격 밀착', min: 0.0, max: 0.45 },
    { key: 'lenDangerW', label: '긴 줄(3·4장) 경계', min: 0.0, max: 5.0 },
    { key: 'lowDumpW', label: '싼 줄에 낮은 카드 버리기', min: -2.0, max: 4.5 },
    { key: 'highHoldW', label: '높은 카드 아끼기', min: -2.0, max: 4.0 },
    { key: 'trapOppW', label: '4번째 카드로 상대 함정', min: -1.5, max: 3.5 },
    { key: 'oppAttractW', label: '상대 밀집 예측 민감도', min: 0.5, max: 3.0 },
    { key: 'rowOppHurtW', label: '줄 고르기 시 상대 유도', min: 0.0, max: 2.5 },
    { key: 'rowBoardW', label: '줄 고르기 후 손패 안전', min: 0.0, max: 2.5 },
  ];

  /**
   * 기본 평가 가중치 (사람이 설계한 기준선; 전략 연구소가 자기대국으로 최적화).
   */
  const DEFAULT_WEIGHTS = {
    overflowW: 1.25,
    needRowW: 1.10,
    tailW: 1.50,
    gapW: 0.09,
    lenDangerW: 1.15,
    lowDumpW: 1.30,
    highHoldW: 0.75,
    trapOppW: 0.75,
    oppAttractW: 1.45,
    rowOppHurtW: 0.75,
    rowBoardW: 0.60,
  };

  /** 줄 가시 합 */
  function rowThornSum(row) {
    let s = 0;
    for (let i = 0; i < row.length; i++) s += THORNS[row[i]];
    return s;
  }

  /**
   * 미공개 카드 집합(현재 라운드에서 확실히 빠진 카드 제외)의 누적합 배열 구축.
   * HIDDEN INFO RULE: pick 단계에서는 game.picks, 타인의 hands, deck을 절대 읽지 않는다.
   */
  function buildUnseenPrefix(game, me, includePiles) {
    const seen = new Uint8Array(MAX_CARD + 1);
    const myHand = game.hands[me];
    for (let i = 0; i < myHand.length; i++) seen[myHand[i]] = 1;
    for (let r = 0; r < ROWS; r++) {
      const row = game.rows[r];
      for (let i = 0; i < row.length; i++) seen[row[i]] = 1;
    }
    // 라운드 0에서는 벌점 더미의 모든 카드가 이번 라운드에서 확실히 소진된 카드다.
    if (includePiles) {
      for (let p = 0; p < PLAYERS; p++) {
        const pile = game.piles[p];
        for (let i = 0; i < pile.length; i++) seen[pile[i]] = 1;
      }
    }
    const prefix = new Uint8Array(MAX_CARD + 1);
    let acc = 0;
    for (let v = 1; v <= MAX_CARD; v++) {
      if (!seen[v]) acc++;
      prefix[v] = acc;
    }
    return { seen, prefix, total: acc };
  }

  /** (lo, hi) 개구간 내 미공개 카드 수 */
  function countUnseenBetween(prefix, lo, hi) {
    if (hi - lo <= 1) return 0;
    return prefix[hi - 1] - prefix[lo];
  }

  /**
   * 3명의 상대가 해당 구간(미공개 카드 k장, 전체 미공개 U장)에 정확히 0, 1, 2, 3장 낼 확률 분포.
   * attract: 상대가 해당 구간 카드를 선택할 상대적 선호도 계수.
   */
  function hitProbs(k, U, attract) {
    if (k <= 0) return [1, 0, 0, 0];
    const p = Math.min(0.92, (k * attract) / Math.max(U, 3));
    const q = 1 - p;
    const p0 = q * q * q;
    const p1 = 3 * p * q * q;
    const p2 = k >= 2 ? 3 * p * p * q : 0;
    const p3 = k >= 3 ? p * p * p : 0;
    const sum = p0 + p1 + p2 + p3;
    return [p0 / sum, p1 / sum, p2 / sum, p3 / sum];
  }

  /** 주어진 줄 끝 배열에서 카드 c가 놓일 줄 인덱스(-1이면 모든 줄보다 작음) */
  function targetRowIndex(ends, c) {
    let r = -1;
    let best = -1;
    for (let i = 0; i < ROWS; i++) {
      if (ends[i] < c && ends[i] > best) {
        best = ends[i];
        r = i;
      }
    }
    return r;
  }

  /**
   * 'row' 단계 선택: 가장 적은 가시를 떠안되, 이번 트릭에 이미 공개된 나머지 카드들의 해결 결과
   * (상대방이 넘쳐서 가시를 먹는지, 진주를 얻는지)와 다음 트릭 내 손패 안전도를 함께 평가.
   * 참고: 'row' 단계는 4장 공개(reveal) 직후이므로 game.picks의 공개된 카드는 공개 정보이다.
   */
  function chooseRow(game, rand, W) {
    const me = game.current;
    const pending = game.pending;
    const myHand = game.hands[me];
    const trick = game.trick;
    const isLastTrick = trick >= HAND - 1;

    // 현재 선반에 이미 놓인 카드 집합 (합성 테스트 안전 처리)
    const onBoard = new Uint8Array(MAX_CARD + 1);
    for (let r = 0; r < ROWS; r++) {
      const row = game.rows[r];
      for (let i = 0; i < row.length; i++) onBoard[row[i]] = 1;
    }

    // 이번 트릭에서 내 뒤에 해결될 공개 카드들 (pending보다 큰 카드, 오름차순)
    const remCards = [];
    if (Array.isArray(game.picks)) {
      for (let p = 0; p < PLAYERS; p++) {
        if (p === me) continue;
        const c = game.picks[p];
        if (typeof c === 'number' && c > pending && !onBoard[c]) {
          remCards.push({ p, c });
        }
      }
      remCards.sort((a, b) => a.c - b.c);
    }

    // 상대별 위협도 가중치 (현재 선두권 상대에게 가시를 먹이는 게 더 가치 있음)
    const scores = game.scores();
    const myScore = scores[me];
    let bestOppScore = Infinity;
    for (let p = 0; p < PLAYERS; p++) {
      if (p !== me && scores[p] < bestOppScore) bestOppScore = scores[p];
    }
    const oppWeight = [1, 1, 1, 1];
    for (let p = 0; p < PLAYERS; p++) {
      if (p === me) continue;
      const gapToLead = scores[p] - bestOppScore;
      oppWeight[p] = gapToLead <= 3 ? 1.25 : gapToLead <= 8 ? 1.0 : 0.75;
    }

    let bestRow = 0;
    let bestVal = -Infinity;

    for (let r = 0; r < ROWS; r++) {
      const takenThorns = rowThornSum(game.rows[r]);
      const takenCards = game.rows[r].length;

      // 즉시 비용 (낮을수록 좋음 -> 음수로 점수화)
      let val = -takenThorns * 1.0 - takenCards * 0.04;

      // 이 줄을 떠안고 [pending]으로 교체한 뒤 남은 공개 카드 시뮬레이션
      const simRows = [
        game.rows[0].slice(),
        game.rows[1].slice(),
        game.rows[2].slice(),
      ];
      simRows[r] = [pending];

      let oppDelta = 0;
      for (let i = 0; i < remCards.length; i++) {
        const { p, c } = remCards[i];
        const ends = [
          simRows[0][simRows[0].length - 1],
          simRows[1][simRows[1].length - 1],
          simRows[2][simRows[2].length - 1],
        ];
        const tr = targetRowIndex(ends, c);
        if (tr < 0) {
          // 이론상 pending보다 크므로 여기 도달하지 않지만 방어 코드
          let cheap = 0, cheapT = Infinity;
          for (let j = 0; j < ROWS; j++) {
            const t = rowThornSum(simRows[j]);
            if (t < cheapT) { cheapT = t; cheap = j; }
          }
          oppDelta += cheapT * oppWeight[p];
          simRows[cheap] = [c];
        } else if (simRows[tr].length === ROW_MAX) {
          oppDelta += rowThornSum(simRows[tr]) * oppWeight[p];
          simRows[tr] = [c];
        } else {
          const prevEnd = ends[tr];
          simRows[tr].push(c);
          if (c === prevEnd + 1) {
            oppDelta -= 1.0 * oppWeight[p];
          }
        }
      }

      // 상대 3명 중 한 명이 먹은 가시는 전체 대비 ~1/3 가치지만 선두 견제 가중 포함
      val += oppDelta * W.rowOppHurtW * 0.35;

      // 다음 트릭이 남았으면 결과 보드에서의 내 손패 안전도 평가
      if (!isLastTrick && myHand.length > 0 && W.rowBoardW > 0) {
        const ends = [
          simRows[0][simRows[0].length - 1],
          simRows[1][simRows[1].length - 1],
          simRows[2][simRows[2].length - 1],
        ];
        let safeCards = 0;
        let tailChances = 0;
        for (let hi = 0; hi < myHand.length; hi++) {
          const hc = myHand[hi];
          const tr = targetRowIndex(ends, hc);
          if (tr >= 0) {
            const len = simRows[tr].length;
            const gap = hc - ends[tr];
            if (len < ROW_MAX) {
              if (gap === 1) tailChances++;
              if ((len === 1 && gap <= 14) || (len === 2 && gap <= 8) || (len === 3 && gap <= 3)) {
                safeCards++;
              }
            }
          }
        }
        const safeFrac = safeCards / myHand.length;
        val += (safeFrac * 1.6 + Math.min(tailChances, 2) * 0.55) * W.rowBoardW;
      }

      // 내가 크게 앞서고 있으면 리스크 줄이기 위해 가시 최소화 비중 살짝 강화
      if (myScore < bestOppScore - 4) {
        val -= takenThorns * 0.08;
      }

      if (val > bestVal || (val === bestVal && rand() > 0.5)) {
        bestVal = val;
        bestRow = r;
      }
    }

    return { type: 'row', row: bestRow };
  }

  /**
   * 'pick' 단계 선택: 손패에서 1장 고르기.
   * HIDDEN INFO RULE 엄수: game.picks, 다른 좌석의 game.hands, game.deck 절대 접근 금지.
   */
  function choosePick(game, rand, W) {
    const me = game.current;
    const hand = game.hands[me];
    if (!hand || hand.length === 0) return null;
    if (hand.length === 1) return { type: 'pick', card: hand[0] };

    const trick = game.trick;
    const round = game.round;
    const remTricks = HAND - trick; // 현재 손패 수와 동일 (10..1)
    const earlyFrac = (remTricks - 1) / (HAND - 1); // 1.0(트릭0) -> 0.0(트릭9)

    // 3줄 요약 정보 사전 계산
    const ends = [0, 0, 0];
    const lens = [0, 0, 0];
    const rThorns = [0, 0, 0];
    let minEnd = MAX_CARD + 1;
    let cheapRow = 0;
    let cheapThorns = Infinity;
    let cheapLen = ROW_MAX + 1;

    for (let r = 0; r < ROWS; r++) {
      const row = game.rows[r];
      lens[r] = row.length;
      ends[r] = row[row.length - 1];
      rThorns[r] = rowThornSum(row);
      if (ends[r] < minEnd) minEnd = ends[r];
      if (rThorns[r] < cheapThorns || (rThorns[r] === cheapThorns && lens[r] < cheapLen)) {
        cheapThorns = rThorns[r];
        cheapLen = lens[r];
        cheapRow = r;
      }
    }

    // 미공개 카드 누적합 (round === 0이면 벌점 더미까지 정확히 차감)
    const { seen, prefix, total: U } = buildUnseenPrefix(game, me, round === 0);

    // 누군가 minEnd보다 작은 카드를 내서 가장 싼 줄(cheapRow)을 리셋할 확률
    const unseenBelowMin = minEnd > 1 ? prefix[minEnd - 1] : 0;
    const belowAttract = cheapThorns <= 2 ? 1.15 : 0.65;
    const pAnyoneBelowMin = 1 - hitProbs(unseenBelowMin, U, belowAttract)[0];

    // 손패 내 연속 꼬리(+1) 보유 여부 (보존/연계 가치)
    const inHand = new Uint8Array(MAX_CARD + 1);
    for (let i = 0; i < hand.length; i++) inHand[hand[i]] = 1;

    // 점수 상황 (마지막 라운드일수록 선두 보수적 / 추격 시 약간의 진주 선호)
    const scores = game.scores();
    const myScore = scores[me];
    let bestOpp = Infinity;
    for (let p = 0; p < PLAYERS; p++) {
      if (p !== me && scores[p] < bestOpp) bestOpp = scores[p];
    }
    const leadDiff = bestOpp - myScore; // 양수면 내가 선두 (점수 낮을수록 유리)
    const riskMult = round === ROUNDS - 1
      ? (leadDiff >= 5 ? 1.12 : leadDiff <= -6 ? 0.90 : 1.0)
      : 1.0;

    let bestCard = hand[0];
    let bestScore = -Infinity;

    for (let hi = 0; hi < hand.length; hi++) {
      const c = hand[hi];
      const tr = targetRowIndex(ends, c);
      let score = 0;

      if (tr < 0) {
        // ---- CASE A: 모든 줄 끝보다 작은 카드 (needRow 후보) ----
        const kBelow = c > 1 ? prefix[c - 1] : 0;
        const probsBelow = hitProbs(kBelow, U, belowAttract);
        const pMeLowest = probsBelow[0];

        // 내가 최저 카드면 가장 싼 줄(cheapThorns)을 떠안음.
        // 다른 사람이 더 낮은 카드를 내면 그 사람이 cheapRow를 리셋하고 나는 그 뒤에 안전하게 붙음!
        const expTakeThorns = pMeLowest * (cheapThorns + cheapLen * 0.04);
        score -= expTakeThorns * W.needRowW * riskMult;

        // 누군가 바로 아래(c-1) 카드를 내서 리셋해 주면 우연히 꼬리 진주 가능성
        if (c > 1 && !seen[c - 1]) {
          const pJustBelow = Math.min(0.5, (3 * belowAttract) / Math.max(U, 3));
          score += pJustBelow * 0.35 * W.tailW;
        }

        // 싼 줄(가시 1~2)이 있을 때 아주 낮은 카드를 미리 버리는 전술 보너스
        if (cheapThorns <= 2) {
          const lowUrgency = 1.0 - (c / Math.max(minEnd, 1)) * 0.4;
          const cheapness = (3 - cheapThorns) * 0.55; // 가시 1 -> 1.1, 가시 2 -> 0.55
          score += cheapness * lowUrgency * (0.45 + 0.55 * earlyFrac) * W.lowDumpW;
        } else if (cheapThorns >= 5) {
          // 비싼 줄만 있는데 낮은 카드를 억지로 쓰는 건 크게 회피
          score -= (cheapThorns - 3) * 0.35 * W.needRowW;
        }

        // 다음 줄 시작 카드가 될 때(pMeLowest) 너무 높은 가시 카드를 깔면 나중에 내가 다시 먹을 수도 있음
        score += (1 - pMeLowest) * 0.35;
      } else {
        // ---- CASE B: 줄 tr에 놓이는 카드 ----
        const E = ends[tr];
        const L = lens[tr];
        const slotsLeft = ROW_MAX - L; // 0, 1, 2, 3
        const kGap = countUnseenBetween(prefix, E, c);

        // 상대 밀집도: 짧은 줄일수록 + 간격이 좁을수록 상대가 이 구간에 카드를 낼 확률이 높음
        let attract;
        if (L === ROW_MAX) {
          // 이미 4장인 줄에는 상대도 피하려 하므로 구원 확률이 낮음
          attract = 0.42;
        } else {
          const baseLenAttract = L === 1 ? 1.15 : L === 2 ? 1.0 : 0.72;
          const tightFactor = kGap <= 8 ? 1.18 : kGap <= 18 ? 1.0 : 0.85;
          attract = W.oppAttractW * baseLenAttract * tightFactor;
        }

        const probs = hitProbs(kGap, U, attract);
        // 정확히 slotsLeft명의 상대가 (E, c)에 들어올 때 내가 5번째 카드가 되어 넘침!
        const pOverflow = probs[slotsLeft];
        const expRowThornsOnOverflow = rThorns[tr] + slotsLeft * AVG_THORNS;

        score -= pOverflow * expRowThornsOnOverflow * W.overflowW * riskMult;

        // 전술 함정 체크: 내가 cheapRow를 노렸는데 누군가 < minEnd 카드로 cheapRow를 리셋하면
        // 내 카드 c가 두 번째로 가까운 줄(altRow)로 튕겨 나갈 수 있음!
        if (tr === cheapRow && pAnyoneBelowMin > 0.02) {
          let altRow = -1, altEnd = -1;
          for (let j = 0; j < ROWS; j++) {
            if (j !== cheapRow && ends[j] < c && ends[j] > altEnd) {
              altEnd = ends[j];
              altRow = j;
            }
          }
          if (altRow >= 0 && lens[altRow] >= 3) {
            const altSlots = ROW_MAX - lens[altRow];
            const altGap = countUnseenBetween(prefix, altEnd, c);
            const altAttract = lens[altRow] === ROW_MAX ? 0.45 : W.oppAttractW * 0.75;
            const altPOv = hitProbs(altGap, U, altAttract)[altSlots];
            const altCost = altPOv * (rThorns[altRow] + altSlots * AVG_THORNS);
            // 원래 위험보다 튕겨 나간 줄 위험이 크면 그 차이를 반영
            if (altCost > pOverflow * expRowThornsOnOverflow) {
              score -= pAnyoneBelowMin * (altCost - pOverflow * expRowThornsOnOverflow) * W.overflowW * 0.65 * riskMult;
            }
          }
        }

        // 꼬리 잇기(+1) 진주 보너스
        if (L < ROW_MAX) {
          if (c === E + 1) {
            // 직전 줄이 리셋되지 않는 한 확정 진주!
            const pKept = tr === cheapRow ? (1 - pAnyoneBelowMin * 0.7) : 1.0;
            score += pKept * W.tailW;
            // 손패에 c+1도 있으면 다음 트릭 연속 꼬리 기회 소폭 가산
            if (c < MAX_CARD && inHand[c + 1] && L <= 2 && remTricks > 1) {
              score += 0.25 * W.tailW;
            }
          } else if (c === E + 2 && !seen[E + 1] && L <= 2) {
            // E+1이 미공개면 상대가 E+1을 내고 내가 진주를 주울 소폭 기대치
            const pHit = Math.min(0.4, (3 * W.oppAttractW) / Math.max(U, 3));
            score += pHit * 0.45 * W.tailW;
          }
        }

        // 간격 밀착 선호 (미공개 간격이 작을수록 예측 가능하고 안전)
        if (L < ROW_MAX) {
          const lenScale = L === 3 ? 1.55 : L === 2 ? 1.0 : 0.55;
          score -= kGap * W.gapW * lenScale;
        }

        // 긴 줄(3장·4장) 경계 페널티
        if (L === ROW_MAX) {
          score -= (0.9 + rThorns[tr] * 0.16) * W.lenDangerW * riskMult;
        } else if (L === 3 && kGap > 0) {
          const riskFrac = Math.min(1.0, kGap / 10);
          score -= riskFrac * (0.45 + rThorns[tr] * 0.10) * W.lenDangerW * riskMult;
        }

        // 4번째 카드로 안전하게 줄을 마감해 상대에게 넘침 함정을 만드는 전술 보너스
        if (L === 3 && probs[0] > 0.35) {
          const closedThorns = rThorns[tr] + THORNS[c];
          // 내 손패에 이 카드 바로 위(c+1..c+8) 카드가 많으면 내가 함정에 걸릴 수 있으니 감점
          let myCardsAbove = 0;
          for (let j = hi + 1; j < hand.length; j++) {
            if (hand[j] - c <= 10) myCardsAbove++;
          }
          const trapNet = closedThorns * 0.14 - myCardsAbove * 0.35;
          score += probs[0] * trapNet * W.trapOppW * (remTricks > 1 ? 1.0 : 0.2);
        }

        // 높은 가시 카드(5, 7)를 안전하게 선반에 털어내는 소폭 이득 (내가 먹지 않을 확률이 높을 때)
        if (THORNS[c] >= 3 && pOverflow < 0.12 && L < ROW_MAX) {
          score += (THORNS[c] - 1) * 0.08 * (1 - pOverflow);
        }
      }

      // ---- 손패 관리: 초반 높은 카드 아끼기 / 막판 순서 최적화 ----
      if (remTricks > 1) {
        const relPos = c / MAX_CARD; // 0..1
        // 초반에는 높은 유연한 카드를 너무 큰 간격에 낭비하지 않고 아낌
        if (relPos > 0.55) {
          score -= (relPos - 0.55) * earlyFrac * W.highHoldW;
        }
        // 손패에 바로 아래 카드(c-1)가 있으면 c를 먼저 내서 꼬리 쌍을 깨는 것을 살짝 피함
        if (c > 1 && inHand[c - 1] && (tr < 0 || c !== ends[tr] + 1)) {
          score -= 0.18 * W.tailW;
        }
      }

      // 2장 남은 트릭(trick === 8): 줄 끝은 대체로 올라가므로 안전도가 비슷하면 작은 카드를 먼저 처리
      if (remTricks === 2) {
        score -= (c / MAX_CARD) * 0.45;
      }

      if (score > bestScore || (score === bestScore && rand() > 0.5)) {
        bestScore = score;
        bestCard = c;
      }
    }

    return { type: 'pick', card: bestCard };
  }

  function choose(game, rng, weights) {
    if (!game || game.isOver) return null;
    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;

    if (game.phase === 'row') {
      return chooseRow(game, rand, W);
    }
    if (game.phase === 'pick') {
      return choosePick(game, rand, W);
    }
    return null;
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CactusAI = api;
}(typeof self !== 'undefined' ? self : this));
