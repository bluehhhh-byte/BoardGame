/* 항구 상회 (Harbor Guilds) AI — UMD: 전역 HarborAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES }
 * HIDDEN INFO RULE: 다른 좌석의 game.hands 및 game.deck(순서·내용)을 절대 읽지 않는다.
 * 공개 정보(board, size, money, shares, bank, current, phase, stuck)와 자기 손패(hands[me])만 사용한다.
 */
(function (root) {
  'use strict';

  const HarborEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.HarborEngine;

  const { COLS, ROWS, CELLS, SHARES, SAFE, END_SIZE, NCO, TIER, LOOSE, price } = HarborEngine;

  // 사전 계산된 직교 이웃 테이블 (54칸)
  const NBS = Array.from({ length: CELLS }, (_, i) => {
    const r = Math.floor(i / COLS), c = i % COLS, out = [];
    if (r > 0) out.push(i - COLS);
    if (r < ROWS - 1) out.push(i + COLS);
    if (c > 0) out.push(i - 1);
    if (c < COLS - 1) out.push(i + 1);
    return out;
  });

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'equityW', label: '자산·지분 기대가치', min: 0.3, max: 2.5 },
    { key: 'majorityLockW', label: '1위 지분 격차·확정 확보', min: 0.0, max: 6.0 },
    { key: 'minoritySnipeW', label: '2위 지분 견제·선점', min: -1.0, max: 5.0 },
    { key: 'mergeTargetW', label: '흡수 임박 상회 집중 매수', min: 0.0, max: 5.0 },
    { key: 'cashReserveW', label: '현금 여유 확보', min: 0.0, max: 7.0 },
    { key: 'safeDeadPenW', label: '밀린 안전 상회 회피', min: 0.0, max: 7.0 },
    { key: 'mergeTriggerW', label: '유리한 흡수 즉시 일으키기', min: 0.2, max: 3.5 },
    { key: 'foundW', label: '새 상회 설립·공짜 지분 선호', min: 0.0, max: 14.0 },
    { key: 'foundTierW', label: '고등급 상회 설립 선호', min: -2.0, max: 8.0 },
    { key: 'growLeadW', label: '우세 상회 키우기·안전화', min: -1.0, max: 6.0 },
    { key: 'growOppPenW', label: '상대 우세 상회 키우기 회피', min: 0.0, max: 8.0 },
    { key: 'looseSetupW', label: '손패 연계 외톨이 포석', min: -1.0, max: 5.0 },
  ];

  /**
   * 기본 평가 가중치 (사람이 설계한 기준선; 전략 연구소가 자기대국으로 최적화).
   */
  const DEFAULT_WEIGHTS = {
    equityW: 1.0,
    majorityLockW: 2.2,
    minoritySnipeW: 1.5,
    mergeTargetW: 1.8,
    cashReserveW: 2.0,
    safeDeadPenW: 2.6,
    mergeTriggerW: 1.25,
    foundW: 4.5,
    foundTierW: 2.4,
    growLeadW: 2.0,
    growOppPenW: 2.8,
    looseSetupW: 1.5,
  };

  /** 3인 상대 우위: 선두 상대 대비(70%) + 평균 상대 대비(30%) */
  function relAdv(vals, me) {
    const o1 = (me + 1) % 3, o2 = (me + 2) % 3;
    const vMe = vals[me], v1 = vals[o1], v2 = vals[o2];
    const maxOpp = v1 > v2 ? v1 : v2;
    const avgOpp = (v1 + v2) * 0.5;
    return (vMe - maxOpp) * 0.70 + (vMe - avgOpp) * 0.30;
  }

  /** 상회 k의 정확한 주주 보너스 배분 계산 (engine._bonus와 동일 규칙) */
  function calcBonus(shares, k, pr, out) {
    const h0 = shares[0][k], h1 = shares[1][k], h2 = shares[2][k];
    out[0] = 0; out[1] = 0; out[2] = 0;
    const top = h0 >= h1 ? (h0 >= h2 ? h0 : h2) : (h1 >= h2 ? h1 : h2);
    if (top <= 0) return out;
    const maj = 10 * pr, min = 5 * pr;
    let firstCount = 0;
    if (h0 === top) firstCount++;
    if (h1 === top) firstCount++;
    if (h2 === top) firstCount++;
    if (firstCount >= 2) {
      const share = Math.floor((maj + min) / firstCount);
      if (h0 === top) out[0] = share;
      if (h1 === top) out[1] = share;
      if (h2 === top) out[2] = share;
      return out;
    }
    const f = h0 === top ? 0 : (h1 === top ? 1 : 2);
    out[f] = maj;
    const r1 = (f + 1) % 3, r2 = (f + 2) % 3;
    const s1 = shares[r1][k], s2 = shares[r2][k];
    const sec = s1 > s2 ? s1 : s2;
    if (sec <= 0) {
      out[f] += min;
    } else if (s1 === s2) {
      const half = Math.floor(min / 2);
      out[r1] = half;
      out[r2] = half;
    } else if (s1 > s2) {
      out[r1] = min;
    } else {
      out[r2] = min;
    }
    return out;
  }

  /** 순수 보드/크기 기반 칸 분석 (engine.analyze와 동일, 숨은 정보 미접근) */
  function analyzeBoard(board, size, t) {
    const nbs = NBS[t];
    let hasLoose = false;
    let c0 = -1, c1 = -1, c2 = -1, c3 = -1, cn = 0;
    for (let i = 0; i < nbs.length; i++) {
      const v = board[nbs[i]];
      if (v === LOOSE) {
        hasLoose = true;
      } else if (v !== null) {
        if (v !== c0 && v !== c1 && v !== c2 && v !== c3) {
          if (cn === 0) c0 = v;
          else if (cn === 1) c1 = v;
          else if (cn === 2) c2 = v;
          else c3 = v;
          cn++;
        }
      }
    }
    if (cn === 0) {
      if (!hasLoose) return { kind: 'loose', companies: [] };
      const hasEmpty = size[0] === 0 || size[1] === 0 || size[2] === 0 || size[3] === 0 || size[4] === 0;
      return { kind: hasEmpty ? 'found' : 'blocked', companies: [] };
    }
    if (cn === 1) return { kind: 'grow', companies: [c0] };
    const companies = cn === 2 ? [c0, c1] : (cn === 3 ? [c0, c1, c2] : [c0, c1, c2, c3]);
    companies.sort((a, b) => a - b);
    let safeCount = 0;
    let survivor = companies[0];
    for (let i = 0; i < companies.length; i++) {
      const k = companies[i];
      if (size[k] >= SAFE) safeCount++;
      if (size[k] > size[survivor] || (size[k] === size[survivor] && k > survivor)) survivor = k;
    }
    if (safeCount >= 2) return { kind: 'dead', companies };
    return { kind: 'merge', companies, survivor };
  }

  /** 공개 보드 상태가 buy 직후 즉시 종료 조건(25+ 또는 전원 안전 또는 stuck>=3)을 만족하는지 */
  function isPublicEndTriggered(size, stuck) {
    if (stuck >= 3) return true;
    let activeCount = 0;
    let allSafe = true;
    for (let k = 0; k < NCO; k++) {
      const s = size[k];
      if (s >= END_SIZE) return true;
      if (s > 0) {
        activeCount++;
        if (s < SAFE) allSafe = false;
      }
    }
    return activeCount > 0 && allSafe;
  }

  /**
   * 공개 보드와 내 손패만 스캔해 상회별 흡수 임박도·보드 진행도를 계산한다.
   * 반환: { placedCount, progress, defunctTriggers[5], myDefunctTriggers[5], survivorTriggers[5], activeCount }
   */
  function scanBoard(board, size, myHand) {
    let placedCount = 0;
    for (let i = 0; i < CELLS; i++) if (board[i] !== null) placedCount++;
    let activeCount = 0;
    for (let k = 0; k < NCO; k++) if (size[k] > 0) activeCount++;

    const inHand = new Uint8Array(CELLS);
    if (myHand) {
      for (let i = 0; i < myHand.length; i++) inHand[myHand[i]] = 1;
    }

    const defunctTriggers = [0, 0, 0, 0, 0];
    const myDefunctTriggers = [0, 0, 0, 0, 0];
    const survivorTriggers = [0, 0, 0, 0, 0];

    if (activeCount >= 2) {
      for (let i = 0; i < CELLS; i++) {
        if (board[i] !== null) continue;
        const a = analyzeBoard(board, size, i);
        if (a.kind !== 'merge') continue;
        survivorTriggers[a.survivor]++;
        const mine = inHand[i];
        for (let j = 0; j < a.companies.length; j++) {
          const k = a.companies[j];
          if (k === a.survivor) continue;
          defunctTriggers[k]++;
          if (mine) myDefunctTriggers[k]++;
        }
      }
    }

    // 진행도: 타일 수 및 최대 상회 크기 기반 (0..1)
    let maxSize = 0;
    for (let k = 0; k < NCO; k++) if (size[k] > maxSize) maxSize = size[k];
    const progress = Math.min(1, Math.max(placedCount / 38, maxSize / END_SIZE));

    return { placedCount, progress, defunctTriggers, myDefunctTriggers, survivorTriggers, activeCount };
  }

  /** 종료 직전 buy 단계에서 정확한 최종 현금 [m0, m1, m2] 계산 */
  function evalFinalBuyOption(size, money, shares, counts, me, outMoney) {
    outMoney[0] = money[0];
    outMoney[1] = money[1];
    outMoney[2] = money[2];
    const tmpShares = [
      shares[0].slice(),
      shares[1].slice(),
      shares[2].slice(),
    ];
    let cost = 0;
    for (let k = 0; k < NCO; k++) {
      const n = counts[k];
      if (n > 0) {
        cost += n * price(k, size[k]);
        tmpShares[me][k] += n;
      }
    }
    outMoney[me] -= cost;
    const bonusBuf = [0, 0, 0];
    for (let k = 0; k < NCO; k++) {
      if (size[k] <= 0) continue;
      const pr = price(k, size[k]);
      calcBonus(tmpShares, k, pr, bonusBuf);
      for (let q = 0; q < 3; q++) {
        outMoney[q] += bonusBuf[q] + tmpShares[q][k] * pr;
      }
    }
    return outMoney;
  }

  /** 종료 시 최종 현금 기준 점수 (단독 승리 최우선, 공동 승리 차선, 마진 극대화) */
  function scoreFinalMoney(finalM, me) {
    const o1 = (me + 1) % 3, o2 = (me + 2) % 3;
    const vMe = finalM[me], v1 = finalM[o1], v2 = finalM[o2];
    const maxOpp = v1 > v2 ? v1 : v2;
    const margin = vMe - maxOpp;
    let winBonus = 0;
    if (vMe > maxOpp) {
      winBonus = 10000;
    } else if (vMe === maxOpp) {
      const tied = 1 + (v1 === vMe ? 1 : 0) + (v2 === vMe ? 1 : 0);
      winBonus = 5000 / tied;
    }
    return winBonus + margin * 2.0 + (vMe - (v1 + v2) * 0.5) * 0.3;
  }

  /**
   * 공개 상태(money, shares, bank, size, scan)의 전략적 평가 점수.
   * buy 단계의 모든 후보 평가 및 place 단계의 1수 앞 평가에 공용으로 사용한다.
   */
  function evaluatePortfolio(size, money, shares, bank, scan, me, W, boughtCounts) {
    const o1 = (me + 1) % 3, o2 = (me + 2) % 3;
    const lateFactor = scan.progress * scan.progress;
    const equity = [money[0], money[1], money[2]];
    const bonusBuf = [0, 0, 0];

    let controlScore = 0;
    let mergeUrgencyScore = 0;
    let minorityBonus = 0;
    let deadSafePen = 0;

    for (let k = 0; k < NCO; k++) {
      const sz = size[k];
      if (sz <= 0) continue;

      const isSafe = sz >= SAFE;
      const defTrig = scan.defunctTriggers[k];
      const myTrig = scan.myDefunctTriggers[k];
      const curPr = price(k, sz);

      // 기대 정산 가격: 곧 흡수될 상회는 현재 크기 근처, 안전 상회는 후반 성장 반영
      let expPr;
      if (isSafe) {
        expPr = price(k, Math.min(END_SIZE, sz + 3));
      } else if (defTrig > 0) {
        expPr = price(k, sz + (myTrig > 0 ? 0 : 1));
      } else {
        expPr = price(k, Math.min(SAFE, sz + 2));
      }

      const myS = shares[me][k];
      const s1 = shares[o1][k], s2 = shares[o2][k];
      const maxOpp = s1 > s2 ? s1 : s2;
      const minOpp = s1 < s2 ? s1 : s2;
      const rem = bank[k];

      calcBonus(shares, k, expPr, bonusBuf);

      // 현재 주주 보너스의 안정성(contestability) 조정:
      // 은행에 지분이 많이 남아 있는데 1장 차이로 단독 1위·독점인 경우 과대평가 방지
      for (let q = 0; q < 3; q++) {
        const sq = shares[q][k];
        if (sq <= 0) continue;
        equity[q] += sq * expPr;

        let b = bonusBuf[q];
        if (b > 0) {
          const qa = (q + 1) % 3, qb = (q + 2) % 3;
          const oppTop = Math.max(shares[qa][k], shares[qb][k]);
          const oppLow = Math.min(shares[qa][k], shares[qb][k]);

          if (sq > oppTop) {
            // 단독 1위
            if (oppTop === 0 && rem > 0) {
              // 독점 상태(15*pr)라도 은행에 지분이 남으면 상대가 1장 견제할 가능성이 높음
              const soloKeep = (q === me && myTrig > 0) ? 0.85 : (rem <= 2 ? 0.55 : 0.25);
              b = (10 + 5 * soloKeep) * expPr;
            }
            const lead = sq - oppTop;
            const locked = sq > oppTop + rem;
            const sec = locked ? 1.0 : (0.58 + 0.42 * Math.min(1, lead / Math.max(1, Math.min(3, rem + 1))));
            b *= sec;
          } else if (sq === oppTop) {
            // 공동 1위
            b *= (rem === 0 ? 1.0 : 0.72);
          } else {
            // 2위 (단독 또는 공동)
            const lead3 = sq - oppLow;
            const locked2 = sq > oppLow + rem;
            const sec2 = locked2 ? 0.96 : (0.60 + 0.36 * Math.min(1, lead3 / Math.max(1, Math.min(2, rem + 1))));
            b *= sec2;
          }
          equity[q] += b;
        }
      }

      // 1위 지분 격차·확정 보너스 및 초과 매수 억제
      if (myS > 0) {
        if (myS > maxOpp) {
          const lead = myS - maxOpp;
          const lockThreshold = maxOpp + rem;
          if (myS > lockThreshold) {
            // 1위 완전 확정!
            controlScore += (1.35 + 0.08 * expPr) * W.majorityLockW;
            // 확정선 +1 이상 과매수한 지분은 자금 낭비로 감점
            const excess = myS - (lockThreshold + 1);
            if (excess > 0) {
              controlScore -= excess * (1.2 + curPr * 0.25) * W.majorityLockW;
            }
          } else {
            // 1위 격차 확대 보상 (1장→2장→3장 체감 보상)
            const leadVal = Math.min(lead, 3) * 0.42;
            controlScore += leadVal * (0.7 + 0.08 * expPr) * W.majorityLockW;
          }
        } else if (myS === maxOpp) {
          controlScore += 0.22 * (0.7 + 0.08 * expPr) * W.majorityLockW;
        } else if (myS > minOpp) {
          // 단독 2위 확보 (특히 상대 독점 깨기)
          const brokeSolo = (minOpp === 0 && maxOpp > 0) ? 1.0 : 0.45;
          const lead3 = Math.min(myS - minOpp, 2);
          minorityBonus += (brokeSolo + 0.28 * lead3) * (0.6 + 0.12 * expPr) * W.minoritySnipeW;
        } else if (myS === minOpp && maxOpp > myS) {
          // 공동 2위
          minorityBonus += 0.25 * (0.6 + 0.10 * expPr) * W.minoritySnipeW;
        }
      }

      // 흡수 임박 상회 집중 매수 가치 (곧 현금화 + 저렴할수록 고효율)
      if (!isSafe && defTrig > 0 && myS > 0) {
        const rankMult = myS > maxOpp ? 1.0 : (myS === maxOpp ? 0.65 : (myS >= minOpp ? 0.55 : 0.0));
        if (rankMult > 0) {
          const trigStrength = myTrig > 0 ? 1.45 : Math.min(1.15, 0.55 + 0.25 * defTrig);
          const cheapBonus = Math.max(0.5, (10 - curPr) * 0.22);
          mergeUrgencyScore += rankMult * trigStrength * (0.85 + cheapBonus) * (expPr * 0.45) * W.mergeTargetW;
        }
      }

      // 이미 안전하고 남에게 밀린 상회에 이번 턴 새로 돈 묶는 행동 회피
      if (isSafe && boughtCounts && boughtCounts[k] > 0) {
        const cantBeat1 = (myS + rem) < maxOpp;
        const cantBeat2 = (myS + rem) < minOpp;
        if (cantBeat2) {
          // 3위 확정(보너스 0) 안전 상회 매수 강력 회피
          deadSafePen += boughtCounts[k] * (2.2 + curPr * 0.35) * W.safeDeadPenW;
        } else if (cantBeat1 && myS > minOpp + 1) {
          // 이미 2위 충분한데 1위 불가 안전 상회 추가 매수 회피
          deadSafePen += boughtCounts[k] * (1.2 + curPr * 0.2) * W.safeDeadPenW;
        }
      }
    }

    // 현금 여유 (초·중반 오목 유틸리티: 0~10 구간 방어, 후반으로 갈수록 감소)
    const myCash = money[me];
    const cashUtil = (1 - lateFactor * 0.85) * Math.sqrt(Math.min(myCash, 28)) * W.cashReserveW;

    return relAdv(equity, me) * W.equityW
      + controlScore
      + mergeUrgencyScore
      + minorityBonus
      + cashUtil
      - deadSafePen;
  }

  /** buy 단계 선택 */
  function chooseBuy(game, rand, W) {
    const moves = game.legalMoves();
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];

    const me = game.current;
    const size = game.size;
    const money = game.money;
    const shares = game.shares;
    const bank = game.bank;

    // 1. 이번 매수 직후 게임이 확실히 끝나는 경우: 정확한 최종 승패·마진 계산!
    if (isPublicEndTriggered(size, game.stuck)) {
      const finalM = [0, 0, 0];
      let bestMove = moves[0];
      let bestScore = -Infinity;
      for (let i = 0; i < moves.length; i++) {
        const mv = moves[i];
        evalFinalBuyOption(size, money, shares, mv.counts, me, finalM);
        const sc = scoreFinalMoney(finalM, me);
        if (sc > bestScore || (sc === bestScore && rand() > 0.5)) {
          bestScore = sc;
          bestMove = mv;
        }
      }
      return bestMove;
    }

    // 2. 일반 매수 평가 (최대 ~56개 후보, 공개 정보 + 내 손패만 사용)
    const scan = scanBoard(game.board, size, game.hands[me]);
    const simMoney = money.slice();
    const simBank = bank.slice();
    const simShares = [shares[0].slice(), shares[1].slice(), shares[2].slice()];
    const baseMyMoney = money[me];
    const baseMyShares = shares[me];

    let bestMove = moves[0];
    let bestScore = -Infinity;

    for (let i = 0; i < moves.length; i++) {
      const mv = moves[i];
      const c = mv.counts;
      let cost = 0;
      for (let k = 0; k < NCO; k++) {
        const n = c[k];
        if (n > 0) {
          cost += n * price(k, size[k]);
          simShares[me][k] = baseMyShares[k] + n;
          simBank[k] = bank[k] - n;
        } else {
          simShares[me][k] = baseMyShares[k];
          simBank[k] = bank[k];
        }
      }
      simMoney[me] = baseMyMoney - cost;

      const sc = evaluatePortfolio(size, simMoney, simShares, simBank, scan, me, W, c);
      if (sc > bestScore || (sc === bestScore && rand() > 0.5)) {
        bestScore = sc;
        bestMove = mv;
      }
    }

    return bestMove;
  }

  /**
   * 공개 상태만으로 place 수 하나를 순수 시뮬레이션한다.
   * game을 변경하지 않으며, 타인 hands·deck을 전혀 읽지 않는다.
   */
  function simulatePlacePublic(game, mv, me) {
    const board = game.board.slice();
    const size = game.size.slice();
    const money = game.money.slice();
    const shares = [game.shares[0].slice(), game.shares[1].slice(), game.shares[2].slice()];
    const bank = game.bank.slice();

    const absorb = (t, k) => {
      const st = [t];
      board[t] = k;
      let n = 1;
      while (st.length) {
        const x = st.pop();
        const nb = NBS[x];
        for (let i = 0; i < nb.length; i++) {
          const y = nb[i];
          if (board[y] === LOOSE) {
            board[y] = k;
            n++;
            st.push(y);
          }
        }
      }
      size[k] += n;
    };

    const t = mv.tile;
    const a = analyzeBoard(board, size, t);
    let myMergeBonus = 0;
    let oppMergeBonusMax = 0;
    const mergeBonusTotal = [0, 0, 0];
    let grownK = -1;
    let oldGrownSize = 0;
    let foundedK = -1;

    if (a.kind === 'loose') {
      board[t] = LOOSE;
    } else if (a.kind === 'found') {
      const k = mv.found;
      foundedK = k;
      absorb(t, k);
      if (bank[k] > 0) {
        shares[me][k]++;
        bank[k]--;
      }
    } else if (a.kind === 'grow') {
      const k = a.companies[0];
      grownK = k;
      oldGrownSize = size[k];
      absorb(t, k);
    } else if (a.kind === 'merge') {
      const s = a.survivor;
      const defunct = a.companies.filter((k) => k !== s).sort((x, y) => size[y] - size[x] || y - x);
      const bBuf = [0, 0, 0];
      for (let di = 0; di < defunct.length; di++) {
        const d = defunct[di];
        const pr = price(d, size[d]);
        calcBonus(shares, d, pr, bBuf);
        for (let q = 0; q < 3; q++) {
          money[q] += bBuf[q];
          mergeBonusTotal[q] += bBuf[q];
          const sold = shares[q][d];
          if (sold > 0) {
            money[q] += sold * pr;
            bank[d] += sold;
            shares[q][d] = 0;
          }
        }
        for (let i = 0; i < CELLS; i++) if (board[i] === d) board[i] = s;
        size[s] += size[d];
        size[d] = 0;
      }
      absorb(t, s);
      myMergeBonus = mergeBonusTotal[me];
      oppMergeBonusMax = Math.max(mergeBonusTotal[(me + 1) % 3], mergeBonusTotal[(me + 2) % 3]);
    }

    return {
      kind: a.kind,
      board,
      size,
      money,
      shares,
      bank,
      foundedK,
      grownK,
      oldGrownSize,
      mergeBonusTotal,
      myMergeBonus,
      oppMergeBonusMax,
      survivor: a.survivor,
    };
  }

  /** 종료를 일으키는 place 수에 대해 가능한 모든 최종 buy 중 최고 최종 점수 계산 */
  function bestFinalScoreAfterPlace(st, me) {
    const size = st.size, bank = st.bank, money = st.money, shares = st.shares;
    const cash = money[me];
    const counts = [0, 0, 0, 0, 0];
    const finalM = [0, 0, 0];
    let best = -Infinity;

    const rec = (k, total, cost) => {
      if (k === NCO) {
        evalFinalBuyOption(size, money, shares, counts, me, finalM);
        const sc = scoreFinalMoney(finalM, me);
        if (sc > best) best = sc;
        return;
      }
      if (size[k] === 0) { rec(k + 1, total, cost); return; }
      const pr = price(k, size[k]);
      for (let n = 0; total + n <= 3 && n <= bank[k] && cost + n * pr <= cash; n++) {
        counts[k] = n;
        rec(k + 1, total + n, cost + n * pr);
      }
      counts[k] = 0;
    };
    rec(0, 0, 0);
    return best;
  }

  /** place 이후 이어질 buy 단계의 빠른 3장 탐욕 근사 평가 (최대 15회 평가) */
  function fastPostPlacePortfolioScore(st, scan, me, W) {
    const size = st.size;
    const simMoney = st.money.slice();
    const simBank = st.bank.slice();
    const simShares = [st.shares[0].slice(), st.shares[1].slice(), st.shares[2].slice()];
    const bought = [0, 0, 0, 0, 0];

    let curScore = evaluatePortfolio(size, simMoney, simShares, simBank, scan, me, W, bought);
    for (let step = 0; step < 3; step++) {
      let bestK = -1;
      let bestVal = curScore;
      for (let k = 0; k < NCO; k++) {
        if (size[k] <= 0 || simBank[k] <= 0) continue;
        const pr = price(k, size[k]);
        if (simMoney[me] < pr) continue;
        simMoney[me] -= pr;
        simShares[me][k]++;
        simBank[k]--;
        bought[k]++;
        const val = evaluatePortfolio(size, simMoney, simShares, simBank, scan, me, W, bought);
        if (val > bestVal) {
          bestVal = val;
          bestK = k;
        }
        bought[k]--;
        simBank[k]++;
        simShares[me][k]--;
        simMoney[me] += pr;
      }
      if (bestK < 0) break;
      const pr = price(bestK, size[bestK]);
      simMoney[me] -= pr;
      simShares[me][bestK]++;
      simBank[bestK]--;
      bought[bestK]++;
      curScore = bestVal;
    }
    return curScore;
  }

  /** place 단계 선택 */
  function choosePlace(game, rand, W) {
    const moves = game.legalMoves();
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];

    const me = game.current;
    const o1 = (me + 1) % 3, o2 = (me + 2) % 3;
    const myHand = game.hands[me];
    const hasInactiveCo = game.size.some((s) => s === 0);

    // 손패 내 타일 집합 (외톨이 인접 포석 판단용)
    const handSet = new Uint8Array(CELLS);
    for (let i = 0; i < myHand.length; i++) handSet[myHand[i]] = 1;

    let bestMove = moves[0];
    let bestScore = -Infinity;

    for (let i = 0; i < moves.length; i++) {
      const mv = moves[i];
      if (mv.type === 'skip') continue;

      const st = simulatePlacePublic(game, mv, me);

      // 1. 이 타일로 게임이 즉시 종료 조건에 도달하면 정확한 최종 승패 판정!
      if (isPublicEndTriggered(st.size, 0)) {
        const finalSc = bestFinalScoreAfterPlace(st, me);
        // 승리 확정이면 즉시 선택, 패배 확정이면 강하게 회피
        const endScore = finalSc >= 10000
          ? 2000 + (finalSc - 10000)
          : (finalSc >= 1600 ? 300 + finalSc * 0.05 : -2000 + finalSc);
        if (endScore > bestScore || (endScore === bestScore && rand() > 0.5)) {
          bestScore = endScore;
          bestMove = mv;
        }
        continue;
      }

      // 남은 손패(방금 놓은 타일 제외) 기준 보드 스캔
      const remHand = myHand.filter((x) => x !== mv.tile);
      const scan = scanBoard(st.board, st.size, remHand);

      // 놓기 + 곧바로 이어질 매수 단계를 반영한 기본 포트폴리오 점수
      let score = fastPostPlacePortfolioScore(st, scan, me, W);

      // 2. 행동 유형별 전략 보정
      if (st.kind === 'found') {
        const k = st.foundedK;
        const pr = price(k, st.size[k]);
        // 공짜 지분 + 설립 주도권 보너스
        score += W.foundW * (0.85 + 0.15 * st.size[k]);
        // 고등급 상회 선택: 내가 즉시 추가 지분을 살 현금이 넉넉할수록 고등급 유리,
        // 돈이 부족하면 저등급으로 싸게 지분 확보하는 쪽이 유리
        const canBuy = Math.min(3, Math.floor(game.money[me] / pr));
        const affordBias = (canBuy - 1.4) * 0.55; // 3장 가능:+0.88, 2장:+0.33, 1장:-0.22, 0장:-0.77
        score += TIER[k] * affordBias * W.foundTierW;
        // 큰 시작 크기(3+칸) 설립이면 고등급 수익성 추가 반영
        if (st.size[k] >= 3 && canBuy >= 2) {
          score += TIER[k] * 0.45 * W.foundTierW;
        }
      } else if (st.kind === 'grow') {
        const k = st.grownK;
        const oldSz = st.oldGrownSize;
        const newSz = st.size[k];
        const myS = game.shares[me][k];
        const maxOpp = Math.max(game.shares[o1][k], game.shares[o2][k]);
        const priceJump = price(k, newSz) - price(k, oldSz);
        const becameSafe = oldSz < SAFE && newSz >= SAFE;

        if (myS > maxOpp) {
          // 내가 1위인 상회 키우기
          let gVal = 0.6 + priceJump * 0.9 + (becameSafe ? 2.4 : 0);
          // 1위 격차가 크면 안전화 보너스 강화
          if (becameSafe && myS >= maxOpp + 2) gVal += 1.2;
          score += gVal * W.growLeadW;
        } else if (myS === maxOpp && myS > 0) {
          // 공동 1위: 내가 이번 턴에 지분을 사서 단독 1위로 치고 나갈 수 있으면 긍정적
          const canBreak = game.bank[k] > 0 && game.money[me] >= price(k, newSz);
          score += (canBreak ? 0.35 : -0.35) * W.growLeadW;
        } else if (maxOpp > myS) {
          // 상대가 1위인 상회 키우기 회피 (특히 상대 우세 상회를 안전화하는 건 치명적)
          const my2nd = myS > 0 && myS > Math.min(game.shares[o1][k], game.shares[o2][k]);
          const oppLeadFactor = my2nd ? 0.55 : 1.0;
          const pen = oppLeadFactor * (0.75 + priceJump * 1.15 + (becameSafe ? 3.2 : 0));
          score -= pen * W.growOppPenW;
        }
      } else if (st.kind === 'merge') {
        // 흡수 보너스 순스윙을 명시적으로 반영 (내 보너스 확정 현금화 선호, 상대 퍼주기 회피)
        const bonusSwing = relAdv(st.mergeBonusTotal, me);
        score += bonusSwing * 0.35 * W.mergeTriggerW;
        // 내가 직접 보너스를 챙기는 흡수는 리스크 제거 추가 보상
        if (st.myMergeBonus > 0 && st.myMergeBonus >= st.oppMergeBonusMax) {
          score += Math.min(st.myMergeBonus, 60) * 0.12 * W.mergeTriggerW;
        }
      } else if (st.kind === 'loose') {
        // 내 손의 다른 타일과 직교 인접한 외톨이 배치 → 다음 턴 설립 포석!
        const nb = NBS[mv.tile];
        let adjMyHand = 0;
        for (let j = 0; j < nb.length; j++) {
          if (handSet[nb[j]]) adjMyHand++;
        }
        if (hasInactiveCo) {
          if (adjMyHand > 0) score += adjMyHand * 1.25 * W.looseSetupW;
        } else if (adjMyHand > 0) {
          // 상회 5곳이 다 차 있으면 손패끼리 붙여두면 blocked 타일이 늘어날 수 있음
          score -= adjMyHand * 0.45 * W.looseSetupW;
        }
      }

      if (score > bestScore || (score === bestScore && rand() > 0.5)) {
        bestScore = score;
        bestMove = mv;
      }
    }

    return bestMove;
  }

  function choose(game, rng, weights) {
    if (!game || game.isOver) return null;
    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;

    if (game.phase === 'place') {
      return choosePlace(game, rand, W);
    }
    if (game.phase === 'buy') {
      return chooseBuy(game, rand, W);
    }
    return null;
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HarborAI = api;
}(typeof self !== 'undefined' ? self : this));
