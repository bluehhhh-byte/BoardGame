/* 모자이크 광장 (Mosaic Plaza) AI — UMD: 전역 PlazaAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES }
 * 규칙: docs/spec/plaza-rules.md
 * 비공개 정보 규칙: 상대 손패(game.hands[1-me]) 내용과 덱(game.deck)의 순서·내용을 절대 읽지 않는다.
 * 공개 정보(판, 점수, 완성 무늬, 버림 더미, 카드 장수)와 내 손패(game.hands[me])만 사용한다.
 */
(function (root) {
  'use strict';

  const PlazaEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.PlazaEngine;

  const { SIZE, DESIGNS, WILD, CRACK, CORNERS, GEMS, BOARD, POS, TARGET } = PlazaEngine;

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'lineBuildW', label: '내 줄 전개 가치', min: 0.3, max: 3.5 },
    { key: 'gemMultW', label: '중앙 보석 줄 배수', min: 1.0, max: 4.5 },
    { key: 'patternNowW', label: '무늬 즉시 완성', min: 6.0, max: 60.0 },
    { key: 'blockW', label: '상대 줄 막기·견제', min: 0.3, max: 3.5 },
    { key: 'forkW', label: '이중 위협·교차점', min: 0.0, max: 7.0 },
    { key: 'handSynergyW', label: '손패 연계 가치', min: 0.0, max: 10.0 },
    { key: 'wildSaveW', label: '바람 카드 아끼기', min: 0.0, max: 24.0 },
    { key: 'crackW', label: '균열 파괴·길 열기', min: 0.2, max: 3.5 },
    { key: 'crackSaveW', label: '균열 카드 아끼기', min: 0.0, max: 20.0 },
    { key: 'twinUrgencyW', label: '짝칸 소진 우선', min: 0.0, max: 6.0 },
    { key: 'centerW', label: '중앙·분수 자리 가치', min: 0.0, max: 5.0 },
  ];

  /**
   * 기본 평가 가중치 (사람이 설계한 기준선; 전략 연구소가 자기대국으로 최적화).
   */
  const DEFAULT_WEIGHTS = {
    lineBuildW: 1.0,
    gemMultW: 2.0,
    patternNowW: 20.0,
    blockW: 1.2,
    forkW: 1.5,
    handSynergyW: 1.0,
    wildSaveW: 10.0,
    crackW: 1.0,
    crackSaveW: 8.0,
    twinUrgencyW: 1.5,
    centerW: 1.5,
  };

  // ---- 정적 보드·창(96개 길이-5 줄) 사전 계산 ----
  const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const IS_CORNER = new Uint8Array(64);
  for (let i = 0; i < CORNERS.length; i++) IS_CORNER[CORNERS[i]] = 1;

  const IS_GEM = new Uint8Array(64);
  for (let i = 0; i < GEMS.length; i++) IS_GEM[GEMS[i]] = 1;

  const TWIN = new Int8Array(64).fill(-1);
  for (let d = 0; d < DESIGNS; d++) {
    const a = POS[d][0], b = POS[d][1];
    TWIN[a] = b;
    TWIN[b] = a;
  }

  const POP8 = new Uint8Array(256);
  for (let i = 1; i < 256; i++) POP8[i] = POP8[i >> 1] + (i & 1);
  function pop32(x) {
    return POP8[x & 255] + POP8[(x >>> 8) & 255] + POP8[(x >>> 16) & 255] + POP8[(x >>> 24) & 255];
  }

  // 모든 길이-5 창 96개를 엔진 _patterns 검사 순서(방향 0..3, 시작칸 오름차순)와 일치하게 생성
  const WINDOWS = [];
  const CELL_WINDOWS = Array.from({ length: 64 }, () => []);

  for (let dir = 0; dir < DIRS.length; dir++) {
    const dr = DIRS[dir][0], dc = DIRS[dir][1];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const er = r + 4 * dr, ec = c + 4 * dc;
        if (er < 0 || er >= SIZE || ec < 0 || ec >= SIZE) continue;
        const cells = new Uint8Array(5);
        let lo = 0, hi = 0, gem = 0, corners = 0;
        for (let k = 0; k < 5; k++) {
          const idx = (r + k * dr) * SIZE + (c + k * dc);
          cells[k] = idx;
          if (idx < 32) lo |= (1 << idx);
          else hi |= (1 << (idx - 32));
          if (IS_GEM[idx]) gem = 1;
          if (IS_CORNER[idx]) corners++;
        }
        const id = WINDOWS.length;
        WINDOWS.push({ id, dir, cells, lo, hi, gem, pts: gem ? 2 : 1, corners });
        for (let k = 0; k < 5; k++) CELL_WINDOWS[cells[k]].push(id);
      }
    }
  }
  const NUM_WINDOWS = WINDOWS.length; // 96

  // 각 칸의 정적 구조 가치 (보석·분수 인접·다중 줄 교차도, 0..1 정규화)
  const CELL_POS_SCORE = new Float32Array(64);
  {
    let maxPos = 0;
    for (let i = 0; i < 64; i++) {
      if (IS_CORNER[i]) continue;
      const ws = CELL_WINDOWS[i];
      let s = IS_GEM[i] ? 2.4 : 0;
      for (let j = 0; j < ws.length; j++) {
        const w = WINDOWS[ws[j]];
        s += (w.gem ? 1.65 : 1.0) * (1.0 + 0.45 * w.corners);
      }
      CELL_POS_SCORE[i] = s;
      if (s > maxPos) maxPos = s;
    }
    for (let i = 0; i < 64; i++) CELL_POS_SCORE[i] /= maxPos;
  }

  // 창 안 내 돌(+분수) 수에 따른 누적 가치 곡선 (0..4)
  const MY_LINE_VAL = [0, 0.28, 1.25, 3.85, 11.2, 0];
  // 창 안 상대 돌(+분수) 수에 따른 위협 가치 곡선 (0..4)
  const OPP_LINE_VAL = [0, 0.20, 1.05, 3.60, 14.5, 0];

  // 작업용 재사용 버퍼 (choose 호출당 GC 할당 최소화)
  const seenCount = new Uint8Array(32);
  const handCount = new Uint8Array(32);
  const wMyValid = new Uint8Array(NUM_WINDOWS);
  const wOppValid = new Uint8Array(NUM_WINDOWS);
  const wMyStones = new Uint8Array(NUM_WINDOWS);
  const wOppStones = new Uint8Array(NUM_WINDOWS);
  const wMyTotal = new Uint8Array(NUM_WINDOWS);
  const wOppTotal = new Uint8Array(NUM_WINDOWS);
  const wDeadEmp = new Uint8Array(NUM_WINDOWS);
  const wOppThreatProb = new Float32Array(NUM_WINDOWS);
  const oppLocked = new Uint8Array(64);

  function patternsToMasks(pats) {
    const n = pats.length;
    const lo = new Int32Array(n);
    const hi = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const pt = pats[i];
      let a = 0, b = 0;
      for (let k = 0; k < pt.length; k++) {
        const c = pt[k];
        if (c < 32) a |= (1 << c);
        else b |= (1 << (c - 32));
      }
      lo[i] = a;
      hi[i] = b;
    }
    return { n, lo, hi };
  }

  function overlapsAny(wLo, wHi, masks) {
    for (let i = 0; i < masks.n; i++) {
      if (pop32(wLo & masks.lo[i]) + pop32(wHi & masks.hi[i]) >= 2) return true;
    }
    return false;
  }

  /**
   * 현재 상태에서 최적의 합법 수 하나를 선택한다.
   * game 상태를 절대 변경하지 않으며, 비공개 정보(상대 손패·덱 내용)를 읽지 않는다.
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
    const cells = game.cells;
    const myHand = game.hands[me];
    const discard = game.discard;
    const deckLen = game.deck.length;
    const myScore = game.score[me];
    const oppScore = game.score[opp];

    // 1. 공개 버림 더미 + 내 손패만으로 카드 카운팅 (상대 손패·덱 내용은 절대 미열람)
    seenCount.fill(0);
    handCount.fill(0);
    for (let i = 0; i < discard.length; i++) seenCount[discard[i]]++;
    for (let i = 0; i < myHand.length; i++) {
      const c = myHand[i];
      seenCount[c]++;
      handCount[c]++;
    }
    const myWilds = handCount[WILD];
    const myCracks = handCount[CRACK];
    const unseenWilds = 4 > seenCount[WILD] ? 4 - seenCount[WILD] : 0;

    // 2. 완성 무늬 마스크 및 상대 잠긴 돌 표시
    const myPats = patternsToMasks(game.patterns[me]);
    const oppPats = patternsToMasks(game.patterns[opp]);
    oppLocked.fill(0);
    const oppPatList = game.patterns[opp];
    for (let i = 0; i < oppPatList.length; i++) {
      const pt = oppPatList[i];
      for (let k = 0; k < pt.length; k++) {
        const c = pt[k];
        if (cells[c] === opp) oppLocked[c] = 1;
      }
    }

    // 점수 상황에 따른 보석 줄 가중치 조정
    // 1점일 때 보석 무늬(2점)는 즉시 승리! 2점일 때는 1점 무늬도 즉시 승리이므로 보석 배수 완화.
    const myGemScale = myScore >= 2 ? 1.08 : (myScore === 1 ? W.gemMultW * 1.25 : W.gemMultW);
    const oppGemScale = oppScore >= 2 ? 1.08 : (oppScore === 1 ? W.gemMultW * 1.25 : W.gemMultW);

    // 3. 96개 창(길이-5 줄) 일괄 분석
    for (let wi = 0; wi < NUM_WINDOWS; wi++) {
      const w = WINDOWS[wi];
      const mv = !overlapsAny(w.lo, w.hi, myPats) ? 1 : 0;
      const ov = !overlapsAny(w.lo, w.hi, oppPats) ? 1 : 0;
      wMyValid[wi] = mv;
      wOppValid[wi] = ov;

      let ms = 0, os = 0, dead = 0, emptyCell = -1;
      const wc = w.cells;
      for (let k = 0; k < 5; k++) {
        const c = wc[k];
        if (IS_CORNER[c]) continue;
        const v = cells[c];
        if (v === me) {
          ms++;
        } else if (v === opp) {
          os++;
        } else {
          emptyCell = c;
          const d = BOARD[c];
          if (handCount[d] === 0 && seenCount[d] >= 2) dead++;
        }
      }
      wMyStones[wi] = ms;
      wOppStones[wi] = os;
      wMyTotal[wi] = ms + w.corners;
      wOppTotal[wi] = os + w.corners;
      wDeadEmp[wi] = dead;

      // 상대 4개 위협(빈칸 1개 남음)의 달성 가능성 계산 (공개 카드 카운트 기반)
      if (ov && ms === 0 && os + w.corners === 4 && emptyCell >= 0) {
        const d = BOARD[emptyCell];
        const unseenD = 2 > seenCount[d] ? 2 - seenCount[d] : 0;
        wOppThreatProb[wi] = unseenD >= 2 ? 1.05 : (unseenD === 1 ? 0.95 : (unseenWilds > 0 ? 0.72 : 0.15));
      } else {
        wOppThreatProb[wi] = 0;
      }
    }

    // 4. 비-바꾸기 수(place, remove, pass) 먼저 평가하고, 바꾸기(swap)는 따로 보관
    let bestNonSwap = null;
    let bestNonSwapScore = -Infinity;
    let bestNonSwapTies = 0;
    let hasImmediateWin = false;

    const deadSwaps = [];
    let crackSwap = null;

    const wildPenaltyBase = W.wildSaveW
      * (myWilds >= 2 ? 0.62 : 1.0)
      * (deckLen <= 8 ? 0.55 : 1.0);
    const crackCostBase = W.crackSaveW
      * (myCracks >= 2 ? 0.62 : 1.0)
      * (deckLen <= 8 ? 0.58 : 1.0);

    for (let mi = 0; mi < moves.length; mi++) {
      const m = moves[mi];
      if (m.type === 'swap') {
        if (m.card === CRACK) crackSwap = m;
        else deadSwaps.push(m);
        continue;
      }

      let score = 0;

      if (m.type === 'place') {
        const cell = m.cell;
        const card = m.card;
        const isWild = card === WILD;
        const ws = CELL_WINDOWS[cell];

        // 4a. 이 수로 즉시 완성되는 무늬를 엔진과 동일한 겹침 규칙으로 정확히 계산
        let ptsGained = 0;
        let patCount = 0;
        let addLo0 = 0, addHi0 = 0, addLo1 = 0, addHi1 = 0;
        for (let j = 0; j < ws.length; j++) {
          const wi = ws[j];
          if (!wMyValid[wi] || wOppStones[wi] !== 0 || wMyTotal[wi] !== 4) continue;
          const w = WINDOWS[wi];
          if (patCount >= 1 && pop32(w.lo & addLo0) + pop32(w.hi & addHi0) >= 2) continue;
          if (patCount >= 2 && pop32(w.lo & addLo1) + pop32(w.hi & addHi1) >= 2) continue;
          if (patCount === 0) { addLo0 = w.lo; addHi0 = w.hi; }
          else if (patCount === 1) { addLo1 = w.lo; addHi1 = w.hi; }
          patCount++;
          ptsGained += w.pts;
        }

        if (myScore + ptsGained >= TARGET) {
          // 즉시 승리! (바람보다 일반 무늬 카드 승리를 미세하게 선호)
          hasImmediateWin = true;
          score = 10000 + ptsGained * 50 + (isWild ? 0 : 10);
        } else {
          // 이 수로 얻는 비-승리 무늬 완성 점수
          if (ptsGained > 0) {
            // 1점→2점보다 0점→2점(보석)이 훨씬 강력
            const patScale = ptsGained >= 2 ? 1.95 : 1.0;
            score += W.patternNowW * patScale;
          }

          const remWilds = myWilds - (isWild ? 1 : 0);
          let newMy4s = 0;
          let newMy3s = 0;
          let blockedOpp34 = 0;
          let blockedWinThreat = false;

          for (let j = 0; j < ws.length; j++) {
            const wi = ws[j];
            const w = WINDOWS[wi];

            // (i) 내 줄 전개 가치
            if (wMyValid[wi] && wOppStones[wi] === 0 && wMyTotal[wi] < 4) {
              const before = wMyTotal[wi];
              const after = before + 1;
              const gScale = w.gem ? myGemScale : 1.0;

              // 이 칸을 채운 뒤 남은 빈칸 중 죽은 칸(양쪽 카드 모두 버려짐)과 내 손패로 채울 수 있는 칸 수
              let remDead = wDeadEmp[wi];
              if (isWild && handCount[BOARD[cell]] === 0 && seenCount[BOARD[cell]] >= 2 && remDead > 0) {
                remDead--;
              }
              const deadFactor = remDead === 0 ? 1.0 : (remDead === 1 ? (remWilds > 0 ? 0.80 : 0.42) : 0.14);

              const delta = (MY_LINE_VAL[after] - MY_LINE_VAL[before]) * gScale * deadFactor;
              score += delta * W.lineBuildW;

              // 손패 연계: 이 창의 남은 빈칸을 현재 손패로 얼마나 채울 수 있는지
              let handMatch = 0;
              const wc = w.cells;
              for (let k = 0; k < 5; k++) {
                const c = wc[k];
                if (c === cell || IS_CORNER[c] || cells[c] !== null) continue;
                const d = BOARD[c];
                const avail = handCount[d] - (d === card ? 1 : 0);
                if (avail > 0) handMatch++;
              }

              if (after === 4) {
                newMy4s += (w.gem ? 1.25 : 1.0) * deadFactor;
                const canFinishNow = handMatch >= 1 || remWilds >= 1;
                if (canFinishNow) {
                  const finishMult = (myScore + w.pts >= TARGET) ? 2.25 : 1.15;
                  score += W.handSynergyW * gScale * finishMult;
                }
              } else if (after === 3) {
                newMy3s++;
                if (handMatch > 0) {
                  score += handMatch * W.handSynergyW * 0.48 * gScale * deadFactor;
                }
              } else if (after === 2 && handMatch > 0) {
                score += handMatch * W.handSynergyW * 0.22 * gScale * deadFactor;
              }
            }

            // (ii) 상대 줄 막기 가치
            if (wOppValid[wi] && wMyStones[wi] === 0 && wOppTotal[wi] > 0) {
              const oTot = wOppTotal[wi];
              const gScale = w.gem ? oppGemScale : 1.0;

              if (oTot === 4) {
                const prob = wOppThreatProb[wi];
                blockedOpp34++;
                if (oppScore + w.pts >= TARGET) {
                  // 상대 다음 차례 즉시 승리 막기!
                  score += 520 * prob;
                  blockedWinThreat = true;
                } else {
                  // 비-승리 4칸 위협 막기 (보석 2점 줄이면 특히 시급)
                  score += (OPP_LINE_VAL[4] * gScale * W.blockW + (w.gem ? 24.0 : 12.0)) * prob;
                }
              } else {
                if (oTot === 3) blockedOpp34++;
                score += OPP_LINE_VAL[oTot] * gScale * W.blockW;
              }
            }
          }

          // (iii) 이중 위협·교차점 보너스
          if (W.forkW > 0) {
            if (newMy4s >= 1.9) {
              score += W.forkW * 4.8 * (myScore >= 2 ? 1.5 : 1.0);
            } else if (newMy4s >= 0.9 && newMy3s >= 1) {
              score += W.forkW * 1.65;
            } else if (newMy3s >= 2) {
              score += W.forkW * (newMy3s - 1) * 0.85;
            }
            if (newMy4s >= 0.9 && blockedOpp34 >= 1) {
              score += W.forkW * 1.15;
            }
          }

          // (iv) 정적 자리 가치 (중앙 보석·분수 인접·다중 줄 교차)
          score += CELL_POS_SCORE[cell] * W.centerW;

          // (v) 짝칸 소진 우선 ("안 쓰면 죽는 카드" 먼저 쓰기)
          if (!isWild) {
            const twin = TWIN[cell];
            if (twin >= 0 && cells[twin] !== null) {
              score += W.twinUrgencyW;
            }
          } else {
            // 바람(만능) 카드 아끼기 비용 (즉시 승리·필수 막기·무늬 완성에는 자연스럽게 압도됨)
            const wildCost = (ptsGained > 0 || blockedWinThreat) ? wildPenaltyBase * 0.35 : wildPenaltyBase;
            score -= wildCost;
          }
        }
      } else if (m.type === 'remove') {
        // 균열(CRACK): 잠기지 않은 상대 돌 제거
        const cell = m.cell;
        const ws = CELL_WINDOWS[cell];
        const canReclaim = handCount[BOARD[cell]] > 0 || myWilds > 0;
        let urgentCrack = false;

        for (let j = 0; j < ws.length; j++) {
          const wi = ws[j];
          const w = WINDOWS[wi];

          // (i) 상대 줄 파괴 가치
          if (wOppValid[wi] && wMyStones[wi] === 0 && wOppTotal[wi] >= 1) {
            const before = wOppTotal[wi];
            const after = before - 1;
            const gScale = w.gem ? oppGemScale : 1.0;

            if (before === 4) {
              const prob = wOppThreatProb[wi];
              if (oppScore + w.pts >= TARGET) {
                // 상대 즉시 승리 위협 파괴 (직접 막기보다 약간 낮게 두어, 직접 막기가 가능하면 place 선호)
                score += 460 * prob;
                urgentCrack = true;
              } else {
                score += ((OPP_LINE_VAL[4] - OPP_LINE_VAL[3]) * gScale * W.blockW + (w.gem ? 20.0 : 10.0)) * prob * W.crackW;
              }
            } else {
              score += (OPP_LINE_VAL[before] - OPP_LINE_VAL[after]) * gScale * W.blockW * W.crackW;
            }
          }

          // (ii) 내 줄 막힘 해소(길 열기): 이 상대 돌 하나만 치우면 내 줄이 다시 살아남
          if (wMyValid[wi] && wOppStones[wi] === 1 && wMyTotal[wi] >= 2) {
            const myTot = wMyTotal[wi];
            const gScale = w.gem ? myGemScale : 1.0;
            const reclaimFactor = canReclaim ? 1.05 : (seenCount[BOARD[cell]] < 2 ? 0.55 : 0.25);
            score += MY_LINE_VAL[myTot] * gScale * W.lineBuildW * W.crackW * reclaimFactor * 0.72;
            if (myTot === 4 && canReclaim) {
              score += W.handSynergyW * gScale * (myScore + w.pts >= TARGET ? 1.8 : 0.9);
            }
          }
        }

        score += CELL_POS_SCORE[cell] * W.centerW * 0.35;
        score -= urgentCrack ? crackCostBase * 0.25 : crackCostBase;
      } else if (m.type === 'pass') {
        score = -1000;
      }

      if (score > bestNonSwapScore + 1e-9) {
        bestNonSwapScore = score;
        bestNonSwap = m;
        bestNonSwapTies = 1;
      } else if (Math.abs(score - bestNonSwapScore) <= 1e-9) {
        bestNonSwapTies++;
        if (rand() * bestNonSwapTies < 1) bestNonSwap = m;
      }
    }

    // 5. 즉시 승리가 있으면 바꾸기 없이 바로 승리 수 실행
    if (hasImmediateWin && bestNonSwap) return bestNonSwap;

    // 6. 죽은 무늬 카드 바꾸기 (공짜 행동: 이번 차례 유지 + 새 선택지 확보)
    if (deadSwaps.length > 0) {
      return deadSwaps.length === 1 ? deadSwaps[0] : deadSwaps[Math.floor(rand() * deadSwaps.length)];
    }

    // 7. 균열 바꾸기 (상대 잠기지 않은 돌이 하나도 없을 때만 합법):
    //    초·중반에는 균열을 아끼는 편이 유리하고, 종반 덱 고갈 직전이나 다른 수가 없을 때만 바꾼다.
    if (crackSwap && bestNonSwap === null) {
      return crackSwap;
    }

    return bestNonSwap || moves[0];
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PlazaAI = api;
}(typeof self !== 'undefined' ? self : this));
