/* 밀물 썰물 (Tide Keepers) AI — UMD: 전역 TideAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES } */
(function (root) {
  'use strict';

  const TideEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.TideEngine;

  const { LOW, HIGH, HAND, PILES } = TideEngine;

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   * 모든 가중치는 기본 유효 간격(1칸 = 비용 1.0) 대비 상대 크기로 해석된다.
   */
  const FEATURES = [
    { key: 'bigJumpW', label: '큰 점프 집중 회피', min: 0.0, max: 3.0 },
    { key: 'countW', label: '이미 낸 카드 세기 반영', min: 0.0, max: 1.0 },
    { key: 'rewindBonus', label: '딱 10 되감기 우선도', min: 2.0, max: 20.0 },
    { key: 'extraThresh', label: '추가 카드 내기 허용 폭', min: 0.0, max: 7.0 },
    { key: 'endgameExtraW', label: '덱 소진 후 추가 내기 성향', min: -4.0, max: 4.0 },
    { key: 'mateMarkW', label: '동료 부탁 표시 존중도', min: 0.0, max: 14.0 },
    { key: 'markMaxGap', label: '내 부탁 표시 기준 간격', min: 1.0, max: 14.0 },
    { key: 'pairHoldW', label: '손패 되감기 짝(10 차이) 보존', min: 0.0, max: 8.0 },
    { key: 'extremeW', label: '막히기 쉬운 끝수 먼저 정리', min: -2.0, max: 6.0 },
    { key: 'spreadW', label: '한 줄 아끼기(줄 간격 벌리기)', min: -3.0, max: 4.0 },
    { key: 'handSafetyW', label: '남은 손패 안전도 중시', min: 0.0, max: 6.0 },
  ];

  /**
   * 기본 평가 가중치 (사람이 설계한 기준선; 전략 연구소가 자기대국으로 최적화).
   */
  const DEFAULT_WEIGHTS = {
    bigJumpW: 0.90,
    countW: 0.65,
    rewindBonus: 10.0,
    extraThresh: 2.40,
    endgameExtraW: -0.80,
    mateMarkW: 6.00,
    markMaxGap: 6.00,
    pairHoldW: 3.00,
    extremeW: 1.80,
    spreadW: 0.80,
    handSafetyW: 2.00,
  };

  /**
   * 이미 판에 놓인 카드(hist)로부터 미사용 카드 누적합 배열을 구축한다.
   * HIDDEN INFO RULE: 타인의 hands[1-me]와 deck 내용물은 절대 읽지 않는다.
   */
  function buildUnplayedPrefix(hist) {
    const played = new Uint8Array(HIGH + 3);
    for (let i = 0; i < PILES; i++) {
      const arr = hist[i];
      for (let j = 0; j < arr.length; j++) {
        played[arr[j]] = 1;
      }
    }
    const prefix = new Uint8Array(HIGH + 3);
    let acc = 0;
    for (let v = 0; v <= HIGH + 1; v++) {
      if (v >= LOW && v <= HIGH && !played[v]) acc++;
      prefix[v] = acc;
    }
    return prefix;
  }

  /** (lo, hi) 개구간 내 아직 판에 놓이지 않은 카드 수 (선택적으로 이번 차례에 먼저 낸 extraPlayed 제외) */
  function unplayedBetween(prefix, lo, hi, extraPlayed) {
    if (hi - lo <= 1) return 0;
    const a = lo < LOW - 1 ? LOW - 1 : lo;
    const b = hi - 1 > HIGH ? HIGH : hi - 1;
    if (b <= a) return 0;
    let cnt = prefix[b] - prefix[a];
    if (extraPlayed > lo && extraPlayed < hi && extraPlayed >= LOW && extraPlayed <= HIGH) {
      if (cnt > 0) cnt--;
    }
    return cnt;
  }

  /** 카드 c를 줄 i(끝 top)에 놓을 때의 방향 차이 (양수 = 전진 간격, -10 = 되감기) */
  function rawGapOf(c, top, i) {
    return i < 2 ? (c - top) : (top - c);
  }

  /** 카드 c를 줄 i에 놓을 수 있는지 판정 */
  function canPlace(c, top, i) {
    const d = rawGapOf(c, top, i);
    return d > 0 || d === -10;
  }

  /**
   * 단일 카드 내기 점수 (높을수록 유리, 1칸 전진 ≈ -1.0 기준)
   */
  function scoreStep(piles, card, pile, W, prefix, mateMark, otherHandLen, extraPlayed) {
    const top = piles[pile];
    const rawGap = rawGapOf(card, top, pile);

    // 1. 딱 10 되감기: 판 공간을 10칸 되찾는 최고의 수
    if (rawGap === -10) {
      const lo = card < top ? card : top;
      const hi = card < top ? top : card;
      const reopened = unplayedBetween(prefix, lo, hi, extraPlayed);
      return 10.0 + W.rewindBonus + reopened * 0.35 * W.countW;
    }

    // 2. 전진 내기: 유효 간격 손실 + 큰 점프 볼록 페널티
    const lo = top < card ? top : card;
    const hi = top < card ? card : top;
    const skipped = unplayedBetween(prefix, lo, hi, extraPlayed);
    const effGap = rawGap * (1 - W.countW) + (skipped + 1) * W.countW;

    let score = -effGap;
    if (effGap > 3) {
      const over = effGap - 3;
      score -= W.bigJumpW * (over * over) / 18;
    }

    // 3. 동료의 부탁 표시 존중: 동료가 표시한 줄에 큰 점프 회피
    if (otherHandLen > 0 && mateMark === pile) {
      const mult = rawGap <= 2
        ? 0.30 * rawGap
        : 0.60 + Math.min(rawGap - 2, 14) * 0.22;
      score -= W.mateMarkW * mult;
    }

    // 4. 막히기 쉬운 끝수(낮은 수/높은 수 또는 뒤처진 줄 근처 카드) 정리 보너스
    const isAsc = pile < 2;
    const edgeProx = isAsc
      ? Math.max(0, (18 - card) / 16)
      : Math.max(0, (card - 62) / 16);
    const trail = isAsc
      ? (piles[0] < piles[1] ? piles[0] : piles[1])
      : (piles[2] > piles[3] ? piles[2] : piles[3]);
    const margin = isAsc ? (card - trail) : (trail - card);
    const tightProx = (margin > 0 && margin <= 10) ? (11 - margin) / 10 : 0;
    score += W.extremeW * (edgeProx * 0.65 + tightProx * 0.45);

    // 5. 한 줄 아끼기(같은 방향 두 줄의 진행도 차이 관리)
    if (W.spreadW !== 0) {
      const sib = pile ^ 1;
      const prog = isAsc ? (top - 1) : (80 - top);
      const sibProg = isAsc ? (piles[sib] - 1) : (80 - piles[sib]);
      const diff = prog - sibProg;
      if (diff > 0) {
        score += W.spreadW * Math.min(1.0, diff / 20);
      } else if (diff < 0) {
        score -= W.spreadW * Math.min(1.0, -diff / 20) * 0.7;
      }
    }

    return score;
  }

  /**
   * 남은 손패 상태 평가 (카드 수, 되감기 짝 보존, 다음 수 안전도, 막힘 방지)
   * creditRewind: 이번 차례 안에 이어서 바로 쓸 수 있는 되감기가 있으면 가산(차례 진행 중에만 true)
   */
  function evalResidual(piles, hand, W, deckLen, otherHandLen, creditRewind) {
    const n = hand.length;
    if (n === 0) {
      if (deckLen === 0 && otherHandLen === 0) return 10000;
      return 1.2;
    }

    let playable = 0;
    let dead = 0;
    let hardCards = 0;
    let rewindReady = 0;
    let pairs = 0;

    // 손패가 오름차순 정렬되어 있으므로 10 차이 짝을 빠르게 센다
    for (let i = 0; i < n; i++) {
      const c = hand[i];
      for (let j = i + 1; j < n; j++) {
        const diff = hand[j] - c;
        if (diff === 10) { pairs++; break; }
        if (diff > 10) break;
      }

      let cardPlayable = false;
      let cardRewind = false;
      let cardBest = 999;
      for (let p = 0; p < PILES; p++) {
        const d = rawGapOf(c, piles[p], p);
        if (d === -10) {
          cardPlayable = true;
          cardRewind = true;
          cardBest = -10;
        } else if (d > 0) {
          cardPlayable = true;
          if (d < cardBest) cardBest = d;
        }
      }
      if (cardPlayable) {
        playable++;
        if (cardBest > 18) hardCards++;
      } else {
        dead++;
      }
      if (cardRewind) rewindReady++;
    }

    let score = 0;
    // 손패에 되감기 짝(10 차이)을 보존하는 가치
    score += pairs * W.pairHoldW * 0.55;

    // 이번 차례 안에 이어서 바로 터뜨릴 수 있는 되감기 가산
    if (creditRewind && rewindReady > 0) {
      score += Math.min(rewindReady, 2) * (10.0 + W.rewindBonus) * 0.55;
    }

    // 남은 손패의 안전도(막힌 카드·큰 간격만 남은 카드 최소화)
    // 참고: 최단 1장(bestGap)에 보너스를 주면 간격 1짜리 추가 내기를 오히려 주저하게 되므로
    // 막힌 카드(dead)와 18칸 초과 고립 카드(hardCards) 감점 중심으로 평가한다.
    if (W.handSafetyW > 0) {
      const safety = -dead * 1.15 - hardCards * 0.25;
      score += safety * W.handSafetyW;
    }

    // 덱이 비었는데 남은 손패에 낼 수 있는 카드가 하나도 없으면 다음 차례 막힘 위험
    if (deckLen === 0 && playable === 0) {
      score -= 18.0;
    }

    return score;
  }

  /** 주어진 손패와 줄 상태에서 합법적인 내기 목록 생성 (완전 대칭 줄은 중복 제거 옵션) */
  function listPlays(piles, hand, mateMark, dedupSym) {
    const skip1 = dedupSym && piles[0] === piles[1] && mateMark !== 0 && mateMark !== 1;
    const skip3 = dedupSym && piles[2] === piles[3] && mateMark !== 2 && mateMark !== 3;
    const out = [];
    for (let i = 0; i < PILES; i++) {
      if ((i === 1 && skip1) || (i === 3 && skip3)) continue;
      const top = piles[i];
      for (let h = 0; h < hand.length; h++) {
        const c = hand[h];
        if (canPlace(c, top, i)) {
          out.push({ card: c, pile: i, rawGap: rawGapOf(c, top, i) });
        }
      }
    }
    return out;
  }

  /** 손패에서 특정 인덱스 하나를 뺀 배열 */
  function withoutCard(hand, card) {
    const out = [];
    for (let i = 0; i < hand.length; i++) {
      if (hand[i] !== card) out.push(hand[i]);
    }
    return out;
  }

  /**
   * 차례를 마칠 때 부탁 표시(mark) 선택:
   * 남은 손패에서 가장 가까운 다음 카드가 있는 줄(또는 되감기/콤보가 있는 줄)에 표시하고,
   * 더 이상 적절한 줄이 없으면 기존 표시를 'clear'로 치운다.
   */
  function chooseEndMark(piles, hand, myMark, mateMark, otherHandLen, W, prefix) {
    if (otherHandLen <= 0 || hand.length === 0) {
      return myMark !== null ? 'clear' : null;
    }

    // 손패 카드 집합 (되감기 콤보 확인용)
    const inHand = new Uint8Array(HIGH + 3);
    for (let i = 0; i < hand.length; i++) inHand[hand[i]] = 1;

    let bestPile = -1;
    let bestUrgency = Infinity;
    let bestRaw = Infinity;

    for (let p = 0; p < PILES; p++) {
      const top = piles[p];
      const isAsc = p < 2;
      let pileUrgency = Infinity;
      let pileRaw = Infinity;

      for (let i = 0; i < hand.length; i++) {
        const c = hand[i];
        const rawGap = rawGapOf(c, top, p);
        if (rawGap === -10) {
          // 되감기 보유: 최우선 보호 대상
          pileUrgency = 0;
          pileRaw = -10;
          break;
        }
        if (rawGap <= 0) continue;

        const lo = top < c ? top : c;
        const hi = top < c ? c : top;
        const skipped = unplayedBetween(prefix, lo, hi, -1);
        let effGap = rawGap * (1 - W.countW) + (skipped + 1) * W.countW;

        // c를 낸 뒤 곧바로 되감기(c-10 또는 c+10)를 이을 수 있으면 매우 가치 있는 줄
        const backCard = isAsc ? c - 10 : c + 10;
        if (backCard >= LOW && backCard <= HIGH && inHand[backCard] && rawGap <= 11) {
          const comboNet = rawGap - 10; // <= 1
          effGap = Math.min(effGap, Math.max(0.5, comboNet + 2.0));
        }

        if (effGap < pileUrgency || (effGap === pileUrgency && rawGap < pileRaw)) {
          pileUrgency = effGap;
          pileRaw = rawGap;
        }
      }

      if (pileUrgency < Infinity) {
        // 동료가 이미 같은 줄을 표시하고 있으면 동률 시 다른 줄 선호
        const tieBias = (p === mateMark) ? 0.15 : 0;
        const adj = pileUrgency + tieBias;
        const bestAdj = bestUrgency + (bestPile === mateMark ? 0.15 : 0);
        if (adj < bestAdj || (adj === bestAdj && pileRaw < bestRaw)) {
          bestPile = p;
          bestUrgency = pileUrgency;
          bestRaw = pileRaw;
        }
      }
    }

    if (bestPile >= 0 && bestUrgency <= W.markMaxGap) {
      return bestPile;
    }
    return myMark !== null ? 'clear' : null;
  }

  /**
   * 메인 의사결정 함수: game.legalMoves() 중 하나를 반환하며 game을 절대 변이하지 않는다.
   * HIDDEN INFO RULE: game.hands[1 - me] 및 game.deck[k] 접근 금지.
   */
  function choose(game, rng, weights) {
    if (!game || game.isOver) return null;
    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;

    const me = game.current;
    const hand = game.hands[me];
    const piles = game.piles;
    const deckLen = game.deck.length;
    const need = game.need();
    const played = game.played;
    const remNeed = Math.max(0, need - played);
    const otherHandLen = Math.max(0, game.left - deckLen - hand.length);
    const myMark = game.marks[me];
    const mateMark = otherHandLen > 0 ? game.marks[1 - me] : null;
    const prefix = buildUnplayedPrefix(game.hist);

    const plays = listPlays(piles, hand, mateMark, true);

    // 0. 낼 수 있는 카드가 전혀 없으면 (played >= need인 상태) 즉시 차례 끝
    if (plays.length === 0) {
      if (played >= need) {
        return { type: 'end', mark: chooseEndMark(piles, hand, myMark, mateMark, otherHandLen, W, prefix) };
      }
      return null;
    }

    // 1. 마지막 1장을 내려놓으면 즉시 완벽 승리!
    if (game.left === 1) {
      return { type: 'play', card: plays[0].card, pile: plays[0].pile };
    }

    const extraLimit = W.extraThresh + (deckLen === 0 && otherHandLen > 0 ? W.endgameExtraW : 0);

    // 2. CASE A: 최소 2장 이상 더 내야 함 (2수 탐색으로 콤보 발견 + 1장 내고 막힘 방지)
    if (remNeed >= 2) {
      let bestMove = plays[0];
      let bestScore = -Infinity;
      let bestTie = -Infinity;

      for (let i = 0; i < plays.length; i++) {
        const m1 = plays[i];
        const s1 = scoreStep(piles, m1.card, m1.pile, W, prefix, mateMark, otherHandLen, -1);
        const piles1 = [piles[0], piles[1], piles[2], piles[3]];
        piles1[m1.pile] = m1.card;
        const hand1 = withoutCard(hand, m1.card);
        const plays2 = listPlays(piles1, hand1, mateMark, true);

        let m1Best = -Infinity;
        if (plays2.length === 0) {
          // 1장 내고 곧바로 막혀 패배하는 치명적 수 회피
          m1Best = -100000 + s1;
        } else {
          for (let j = 0; j < plays2.length; j++) {
            const m2 = plays2[j];
            const s2 = scoreStep(piles1, m2.card, m2.pile, W, prefix, mateMark, otherHandLen, m1.card);
            const piles2 = [piles1[0], piles1[1], piles1[2], piles1[3]];
            piles2[m2.pile] = m2.card;
            const hand2 = withoutCard(hand1, m2.card);
            const res = evalResidual(piles2, hand2, W, deckLen, otherHandLen, true);
            const total = s1 + s2 + res;
            if (total > m1Best) m1Best = total;
          }
        }

        // 동률 시 되감기 우선 → 간격 작은 수 우선 → 미세 난수
        const tie = (m1.rawGap === -10 ? 1000 : -m1.rawGap) + rand() * 1e-4;
        if (m1Best > bestScore + 1e-9 || (Math.abs(m1Best - bestScore) <= 1e-9 && tie > bestTie)) {
          bestScore = m1Best;
          bestTie = tie;
          bestMove = m1;
        }
      }

      return { type: 'play', card: bestMove.card, pile: bestMove.pile };
    }

    // 3. CASE B: 정확히 1장 더 내야 함 (또는 덱 소진 + 동료 손패 0장으로 혼자 마무리)
    if (remNeed === 1 || (deckLen === 0 && otherHandLen === 0)) {
      let bestMove = plays[0];
      let bestScore = -Infinity;
      let bestTie = -Infinity;

      for (let i = 0; i < plays.length; i++) {
        const m1 = plays[i];
        const s1 = scoreStep(piles, m1.card, m1.pile, W, prefix, mateMark, otherHandLen, -1);
        const piles1 = [piles[0], piles[1], piles[2], piles[3]];
        piles1[m1.pile] = m1.card;
        const hand1 = withoutCard(hand, m1.card);

        // m1만 내고 멈추는 경우의 평가
        let m1Best = s1 + evalResidual(piles1, hand1, W, deckLen, otherHandLen, false);

        // m1 뒤에 곧바로 되감기나 초저비용 추가 카드를 이어 치는 콤보(예: +7 → -10 = 순 -3) 평가
        if (hand1.length > 0) {
          const plays2 = listPlays(piles1, hand1, mateMark, true);
          for (let j = 0; j < plays2.length; j++) {
            const m2 = plays2[j];
            if (m2.rawGap !== -10 && m2.rawGap > 3) continue;
            const s2 = scoreStep(piles1, m2.card, m2.pile, W, prefix, mateMark, otherHandLen, m1.card);
            const piles2 = [piles1[0], piles1[1], piles1[2], piles1[3]];
            piles2[m2.pile] = m2.card;
            const hand2 = withoutCard(hand1, m2.card);
            const bonus2 = (deckLen === 0 && otherHandLen === 0) ? 2.5 : extraLimit;
            const total = s1 + s2 + bonus2 + evalResidual(piles2, hand2, W, deckLen, otherHandLen, false);
            if (total > m1Best) m1Best = total;
          }
        }

        const tie = (m1.rawGap === -10 ? 1000 : -m1.rawGap) + rand() * 1e-4;
        if (m1Best > bestScore + 1e-9 || (Math.abs(m1Best - bestScore) <= 1e-9 && tie > bestTie)) {
          bestScore = m1Best;
          bestTie = tie;
          bestMove = m1;
        }
      }

      return { type: 'play', card: bestMove.card, pile: bestMove.pile };
    }

    // 4. CASE C: 최소 장수 달성(remNeed === 0) — 되감기/근거리 추가 내기 vs 차례 끝 비교
    const stopScore = evalResidual(piles, hand, W, deckLen, otherHandLen, false);
    let bestMove = null;
    let bestScore = stopScore;
    let bestTie = -Infinity;

    for (let i = 0; i < plays.length; i++) {
      const m1 = plays[i];
      const s1 = scoreStep(piles, m1.card, m1.pile, W, prefix, mateMark, otherHandLen, -1);
      const piles1 = [piles[0], piles[1], piles[2], piles[3]];
      piles1[m1.pile] = m1.card;
      const hand1 = withoutCard(hand, m1.card);

      // 1장 추가 내기 평가
      let candScore = s1 + extraLimit + evalResidual(piles1, hand1, W, deckLen, otherHandLen, false);

      // 2장 되감기 콤보 추가 내기 평가 (m1 → m1.pile에 딱 10 되감기 m2)
      const backTarget = m1.pile < 2 ? (m1.card - 10) : (m1.card + 10);
      if (backTarget >= LOW && backTarget <= HIGH && hand1.includes(backTarget)) {
        const s2 = scoreStep(piles1, backTarget, m1.pile, W, prefix, mateMark, otherHandLen, m1.card);
        const piles2 = [piles1[0], piles1[1], piles1[2], piles1[3]];
        piles2[m1.pile] = backTarget;
        const hand2 = withoutCard(hand1, backTarget);
        const comboScore = s1 + s2 + 2 * extraLimit + evalResidual(piles2, hand2, W, deckLen, otherHandLen, false);
        if (comboScore > candScore) candScore = comboScore;
      }

      const tie = (m1.rawGap === -10 ? 1000 : -m1.rawGap) + rand() * 1e-4;
      if (candScore > bestScore + 1e-9 || (bestMove !== null && Math.abs(candScore - bestScore) <= 1e-9 && tie > bestTie)) {
        bestScore = candScore;
        bestTie = tie;
        bestMove = m1;
      }
    }

    if (bestMove) {
      return { type: 'play', card: bestMove.card, pile: bestMove.pile };
    }

    return { type: 'end', mark: chooseEndMark(piles, hand, myMark, mateMark, otherHandLen, W, prefix) };
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TideAI = api;
}(typeof self !== 'undefined' ? self : this));
