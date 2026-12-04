/* 물빛 정원 (Koi Garden) AI — UMD: 전역 KoiAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES } */
(function (root) {
  'use strict';

  const SIZE = 7;
  const CELLS = 49;
  const WIN_SCORE = 100000;

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'myAdvance', label: '내 잉어 전진', min: 0, max: 8 },
    { key: 'oppAdvance', label: '상대 전진 억제', min: 0, max: 8 },
    { key: 'myGoalThreat', label: '내 끝줄 직통 위협', min: 0, max: 12 },
    { key: 'oppGoalThreat', label: '상대 직통 길 차단', min: 0, max: 15 },
    { key: 'handDanger', label: '상대에게 넘긴 색 경계', min: 0, max: 10 },
    { key: 'mobilityW', label: '내 잉어 기동력', min: -1, max: 6 },
    { key: 'oppMobilityW', label: '상대 기동력 억제', min: -1, max: 6 },
    { key: 'rippleSaveW', label: '물결 아끼기', min: 0, max: 12 },
    { key: 'trapW', label: '상대 잉어 가두기', min: -3, max: 8 },
    { key: 'centerW', label: '중앙 수로 장악', min: -2, max: 5 },
  ];

  /**
   * 기본 평가 가중치 (직관적 기준선 — 전략 연구소 자기대국으로 최적화).
   * 물결 규칙: 지정 외 잉어 앞 1칸 이동(끝줄 진입 불가), 선 1개·후 2개.
   */
  const DEFAULT_WEIGHTS = {
    myAdvance: 2.2,
    oppAdvance: 2.0,
    myGoalThreat: 3.5,
    oppGoalThreat: 4.0,
    handDanger: 3.0,
    mobilityW: 1.2,
    oppMobilityW: 1.0,
    rippleSaveW: 2.0,
    trapW: 1.5,
    centerW: 0.7,
  };

  // 열별 중앙 근접도: c=3 → 1.0, c=2/4 → 0.667, c=1/5 → 0.333, c=0/6 → 0.0
  const COL_CENTER = [0, 1 / 3, 2 / 3, 1, 2 / 3, 1 / 3, 0];

  // 호출마다 재사용하는 작업 버퍼 (단일 스레드 동기 실행, game 객체는 절대 변경하지 않음)
  const occ = new Int8Array(CELLS);
  const lotusMask = new Uint8Array(CELLS);
  const pr = new Int8Array(14);
  const pc = new Int8Array(14);
  const colorToIdx = new Int8Array(14);
  const flatColors = new Int8Array(CELLS);

  // 응수 생성용 재사용 버퍼 (최대 7마리 × 18칸 < 140)
  const replyPiece = new Int8Array(160);
  const replyR = new Int8Array(160);
  const replyC = new Int8Array(160);
  const replyRip = new Uint8Array(160);

  function loadState(game) {
    occ.fill(-1);
    lotusMask.fill(0);
    const colors = game.colors;
    for (let r = 0; r < SIZE; r++) {
      const row = colors[r];
      const off = r * SIZE;
      for (let c = 0; c < SIZE; c++) flatColors[off + c] = row[c];
    }
    const lotus = game.lotus;
    for (let i = 0; i < lotus.length; i++) {
      lotusMask[lotus[i][0] * SIZE + lotus[i][1]] = 1;
    }
    for (let p = 0; p < 2; p++) {
      const ps = game.pieces[p];
      const pOff = p * 7;
      for (let i = 0; i < 7; i++) {
        const k = ps[i];
        const idx = pOff + i;
        pr[idx] = k.r;
        pc[idx] = k.c;
        colorToIdx[pOff + k.color] = i;
        occ[k.r * SIZE + k.c] = idx;
      }
    }
  }

  /** 특정 잉어가 지금 즉시 상대 끝줄에 닿을 수 있는지 판정 */
  function canPieceReachGoal(p, i) {
    const base = p * 7 + i;
    const r0 = pr[base];
    const c0 = pc[base];
    const dr = p === 0 ? -1 : 1;
    const goalRow = p === 0 ? 0 : 6;
    const dist = p === 0 ? r0 : 6 - r0;
    if (dist <= 0) return false;

    for (let d = -1; d <= 1; d++) {
      const gc = c0 + d * dist;
      if (gc < 0 || gc >= SIZE) continue;
      if (lotusMask[goalRow * SIZE + gc]) continue;
      let clear = true;
      let nr = r0 + dr;
      let nc = c0 + d;
      for (let s = 1; s <= dist; s++) {
        if (occ[nr * SIZE + nc] !== -1) { clear = false; break; }
        nr += dr;
        nc += d;
      }
      if (clear) return true;
    }
    return false;
  }

  /** 플레이어 p가 현재 지정 색으로 즉시 승리할 수 있는지 (물결로는 끝줄 진입 불가) */
  function canImmediateWin(p, forcedColor) {
    if (forcedColor === null) {
      for (let i = 0; i < 7; i++) {
        if (canPieceReachGoal(p, i)) return true;
      }
      return false;
    }
    const fi = colorToIdx[p * 7 + forcedColor];
    return canPieceReachGoal(p, fi);
  }

  /** 특정 잉어가 한 칸이라도 합법 이동할 수 있는지 */
  function pieceHasAnyMove(p, i) {
    const base = p * 7 + i;
    const r0 = pr[base];
    const c0 = pc[base];
    const dr = p === 0 ? -1 : 1;
    for (let d = -1; d <= 1; d++) {
      let nr = r0 + dr;
      let nc = c0 + d;
      while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
        const cell = nr * SIZE + nc;
        if (occ[cell] !== -1) break;
        if (!lotusMask[cell]) return true;
        nr += dr;
        nc += d;
      }
    }
    return false;
  }

  /** 특정 잉어가 물결(앞 한 칸, 끝줄 제외)로 이동할 수 있는지 */
  function pieceHasAnyRippleMove(p, i) {
    const base = p * 7 + i;
    const dr = p === 0 ? -1 : 1;
    const goalRow = p === 0 ? 0 : 6;
    const nr = pr[base] + dr;
    if (nr < 0 || nr >= SIZE || nr === goalRow) return false;
    const c0 = pc[base];
    for (let d = -1; d <= 1; d++) {
      const nc = c0 + d;
      if (nc < 0 || nc >= SIZE) continue;
      const cell = nr * SIZE + nc;
      if (occ[cell] === -1 && !lotusMask[cell]) return true;
    }
    return false;
  }

  /** 플레이어 p가 지정 잉어도 막히고 물결(앞 한 칸·끝줄 제외)로도 움직일 수 없는지 (stay 강제 여부) */
  function isPlayerBlocked(p, forcedColor, ripP) {
    if (forcedColor === null) {
      for (let i = 0; i < 7; i++) {
        if (pieceHasAnyMove(p, i)) return false;
      }
      return true;
    }
    const fi = colorToIdx[p * 7 + forcedColor];
    if (pieceHasAnyMove(p, fi)) return false;
    if (ripP > 0) {
      for (let i = 0; i < 7; i++) {
        if (i !== fi && pieceHasAnyRippleMove(p, i)) return false;
      }
    }
    return true;
  }

  /** 상대에게 넘긴 지정 잉어의 위험도 계산 (전진도 + 기동력 + 끝줄 근접) */
  function computePieceDanger(p, i) {
    const base = p * 7 + i;
    const r0 = pr[base];
    const c0 = pc[base];
    const dr = p === 0 ? -1 : 1;
    const prog = (p === 0 ? 6 - r0 : r0) / 6;
    let mob = 0;
    let maxNextProg = prog;
    for (let d = -1; d <= 1; d++) {
      let nr = r0 + dr;
      let nc = c0 + d;
      while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
        const cell = nr * SIZE + nc;
        if (occ[cell] !== -1) break;
        if (!lotusMask[cell]) {
          mob++;
          const np = (p === 0 ? 6 - nr : nr) / 6;
          if (np > maxNextProg) maxNextProg = np;
        }
        nr += dr;
        nc += d;
      }
    }
    if (mob === 0) return 0;
    return prog * 0.7 + maxNextProg * 0.6 + (mob / 10) * 0.5 + COL_CENTER[c0] * 0.15;
  }

  /** 특정 잉어의 일반 이동 후보를 버퍼에 추가 (전진 거리가 긴 수 우선으로 기록) */
  function pushPieceMoves(p, i, count) {
    const base = p * 7 + i;
    const r0 = pr[base];
    const c0 = pc[base];
    const dr = p === 0 ? -1 : 1;
    // 직선·대각선을 먼 칸부터 검토하도록 먼저 끝을 찾고 역순으로 기록 → 알파베타 가지치기 효율 향상
    for (let d = -1; d <= 1; d++) {
      let nr = r0 + dr;
      let nc = c0 + d;
      const start = count;
      while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
        const cell = nr * SIZE + nc;
        if (occ[cell] !== -1) break;
        if (!lotusMask[cell]) {
          replyPiece[count] = i;
          replyR[count] = nr;
          replyC[count] = nc;
          replyRip[count] = 0;
          count++;
        }
        nr += dr;
        nc += d;
      }
      // 먼 칸이 앞으로 오게 뒤집기
      let lo = start, hi = count - 1;
      while (lo < hi) {
        const tr = replyR[lo]; replyR[lo] = replyR[hi]; replyR[hi] = tr;
        const tc = replyC[lo]; replyC[lo] = replyC[hi]; replyC[hi] = tc;
        lo++; hi--;
      }
    }
    return count;
  }

  /** 특정 잉어의 물결 이동 후보를 버퍼에 추가 (앞 직선·대각 한 칸만, 끝줄 진입 불가) */
  function pushRippleMoves(p, i, count) {
    const base = p * 7 + i;
    const dr = p === 0 ? -1 : 1;
    const goalRow = p === 0 ? 0 : 6;
    const nr = pr[base] + dr;
    if (nr < 0 || nr >= SIZE || nr === goalRow) return count;
    const c0 = pc[base];
    for (let d = -1; d <= 1; d++) {
      const nc = c0 + d;
      if (nc < 0 || nc >= SIZE) continue;
      const cell = nr * SIZE + nc;
      if (occ[cell] === -1 && !lotusMask[cell]) {
        replyPiece[count] = i;
        replyR[count] = nr;
        replyC[count] = nc;
        replyRip[count] = 1;
        count++;
      }
    }
    return count;
  }

  /** 플레이어 p의 합법 이동(stay 제외)을 재사용 버퍼에 생성 — KoiGame.legalMoves()와 정확히 일치 */
  function genMoves(p, forcedColor, ripP) {
    let count = 0;
    if (forcedColor === null) {
      for (let i = 0; i < 7; i++) {
        count = pushPieceMoves(p, i, count);
      }
      return count;
    }
    const fi = colorToIdx[p * 7 + forcedColor];
    count = pushPieceMoves(p, fi, count);
    if (ripP > 0) {
      for (let i = 0; i < 7; i++) {
        if (i !== fi) count = pushRippleMoves(p, i, count);
      }
    }
    return count;
  }

  /** 내부 평면 보드 이동 생성기(검증용: game.legalMoves()와 동일한 수 집합 반환) */
  function _genLegalMoves(game) {
    if (game.isOver) return [];
    loadState(game);
    const p = game.current;
    const count = genMoves(p, game.forced, game.ripples[p]);
    if (count === 0) return [{ type: 'stay' }];
    const out = new Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = {
        piece: replyPiece[i],
        r: replyR[i],
        c: replyC[i],
        ripple: replyRip[i] === 1,
      };
    }
    return out;
  }

  /** 정적 국면 평가 (me 관점) */
  function evaluateBoard(me, myRip, oppRip, W) {
    const opp = 1 - me;
    let myAdv = 0, oppAdv = 0;
    let myGoalThreats = 0, oppGoalThreats = 0;
    let myMob = 0, oppMob = 0;
    let myBlocked = 0, oppBlocked = 0;
    let centerDiff = 0;

    for (let p = 0; p < 2; p++) {
      const pOff = p * 7;
      const dr = p === 0 ? -1 : 1;
      const goalRow = p === 0 ? 0 : 6;
      const isMe = p === me;

      for (let i = 0; i < 7; i++) {
        const idx = pOff + i;
        const r0 = pr[idx];
        const c0 = pc[idx];
        const prog = (p === 0 ? 6 - r0 : r0) / 6;
        const advTerm = prog * (0.6 + 0.4 * prog);
        const centTerm = COL_CENTER[c0] * (0.3 + 0.7 * prog);

        let mob = 0;
        let reachesGoal = false;
        let latentGoal = 0;
        for (let d = -1; d <= 1; d++) {
          let nr = r0 + dr;
          let nc = c0 + d;
          while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
            const cell = nr * SIZE + nc;
            if (occ[cell] !== -1) {
              if (nr === goalRow) latentGoal++;
              break;
            }
            if (!lotusMask[cell]) {
              mob++;
              if (nr === goalRow) reachesGoal = true;
            }
            nr += dr;
            nc += d;
          }
        }

        const threatVal = (reachesGoal ? 1 : 0) + 0.3 * latentGoal;
        if (isMe) {
          myAdv += advTerm;
          myMob += mob;
          if (mob === 0) myBlocked++;
          myGoalThreats += threatVal;
          centerDiff += centTerm;
        } else {
          oppAdv += advTerm;
          oppMob += mob;
          if (mob === 0) oppBlocked++;
          oppGoalThreats += threatVal;
          centerDiff -= centTerm;
        }
      }
    }

    return (
      W.myAdvance * myAdv -
      W.oppAdvance * oppAdv +
      W.myGoalThreat * myGoalThreats -
      W.oppGoalThreat * oppGoalThreats +
      W.mobilityW * (myMob / 10) -
      W.oppMobilityW * (oppMob / 10) +
      W.rippleSaveW * (myRip - oppRip) +
      W.trapW * (oppBlocked - myBlocked) +
      W.centerW * centerDiff
    );
  }

  function choose(game, rng, weights) {
    const legalMoves = game.legalMoves();
    if (!legalMoves.length) return null;
    if (legalMoves.length === 1) return legalMoves[0];

    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;
    const me = game.current;
    const opp = 1 - me;
    const myGoalRow = me === 0 ? 0 : 6;

    // 1) 즉시 끝줄 도달 승리 수 확인 (물결은 끝줄 진입 불가이므로 지정 잉어 이동만 해당)
    for (let i = 0; i < legalMoves.length; i++) {
      const m = legalMoves[i];
      if (m.type !== 'stay' && m.r === myGoalRow) return m;
    }

    // 2) 평면 보드 로드 (game 불변 유지)
    loadState(game);
    const myRip0 = game.ripples[me];
    const oppRip0 = game.ripples[opp];

    // 3) 2-ply 알파베타 탐색 (내 수 → 상대 최선 응수 → 정적 평가)
    let bestMove = legalMoves[0];
    let bestScore = -Infinity;

    for (let mi = 0; mi < legalMoves.length; mi++) {
      const m = legalMoves[mi];
      const myIdx = me * 7 + m.piece;
      const oldR = pr[myIdx];
      const oldC = pc[myIdx];
      const myRipAfter = myRip0 - (m.ripple ? 1 : 0);

      // 내 수 적용
      occ[oldR * SIZE + oldC] = -1;
      occ[m.r * SIZE + m.c] = myIdx;
      pr[myIdx] = m.r;
      pc[myIdx] = m.c;

      const oppForcedColor = flatColors[m.r * SIZE + m.c];
      const oppForcedIdx = colorToIdx[opp * 7 + oppForcedColor];
      let moveScore;

      // 3a) 상대 즉시 승리 허용 여부 검사 (지정 잉어만 끝줄 도달 가능; 물결은 끝줄 불가)
      if (canImmediateWin(opp, oppForcedColor)) {
        moveScore = -WIN_SCORE + evaluateBoard(me, myRipAfter, oppRip0, W) * 0.001;
      } else if (isPlayerBlocked(opp, oppForcedColor, oppRip0)) {
        // 3b) 상대가 막혀 stay 강제 → blockStreak=1, lastMover=me
        const oppPieceIdx = opp * 7 + oppForcedIdx;
        const myNextForced = flatColors[pr[oppPieceIdx] * SIZE + pc[oppPieceIdx]];
        if (isPlayerBlocked(me, myNextForced, myRipAfter)) {
          // 나도 막힘 → 연속 2회 막힘 교착, lastMover=me 패배!
          moveScore = -(WIN_SCORE - 5000);
        } else if (canImmediateWin(me, myNextForced)) {
          // 상대 제자리 뒤 내 즉시 승리 확정!
          moveScore = (WIN_SCORE - 5000) - (m.ripple ? 10 : 0);
        } else {
          // 상대 제자리로 내 연속 차례 확보 → 내 최선의 후속 1수 평가
          const nMy2 = genMoves(me, myNextForced, myRipAfter);
          let bestFollow = -WIN_SCORE;
          for (let j = 0; j < nMy2; j++) {
            const p2 = replyPiece[j];
            const r2 = replyR[j];
            const c2 = replyC[j];
            const rip2 = replyRip[j];
            const idx2 = me * 7 + p2;
            const or2 = pr[idx2], oc2 = pc[idx2];
            const myRip2 = myRipAfter - rip2;

            occ[or2 * SIZE + oc2] = -1;
            occ[r2 * SIZE + c2] = idx2;
            pr[idx2] = r2;
            pc[idx2] = c2;

            let sc2;
            const oppF2 = flatColors[r2 * SIZE + c2];
            if (canImmediateWin(opp, oppF2)) {
              sc2 = -(WIN_SCORE - 12000);
            } else {
              const oppFI2 = colorToIdx[opp * 7 + oppF2];
              sc2 = evaluateBoard(me, myRip2, oppRip0, W) - W.handDanger * computePieceDanger(opp, oppFI2);
            }

            occ[r2 * SIZE + c2] = -1;
            occ[or2 * SIZE + oc2] = idx2;
            pr[idx2] = or2;
            pc[idx2] = oc2;

            if (sc2 > bestFollow) bestFollow = sc2;
          }
          moveScore = bestFollow;
        }
      } else {
        // 3c) 상대의 모든 합법 응수 중 나에게 최악인 결과를 구함 (2-ply minimax + 알파베타)
        const handedDanger = computePieceDanger(opp, oppForcedIdx);
        const dangerPen = W.handDanger * handedDanger;
        const nOpp = genMoves(opp, oppForcedColor, oppRip0);
        let worstForMe = Infinity;

        for (let oi = 0; oi < nOpp; oi++) {
          const op = replyPiece[oi];
          const orTarget = replyR[oi];
          const ocTarget = replyC[oi];
          const oRipUsed = replyRip[oi];
          const oppIdx = opp * 7 + op;
          const oOldR = pr[oppIdx];
          const oOldC = pc[oppIdx];
          const oppRipAfter = oppRip0 - oRipUsed;

          occ[oOldR * SIZE + oOldC] = -1;
          occ[orTarget * SIZE + ocTarget] = oppIdx;
          pr[oppIdx] = orTarget;
          pc[oppIdx] = ocTarget;

          const myNextForced = flatColors[orTarget * SIZE + ocTarget];
          let val;

          // 상대 응수 뒤 내 즉시 승리 여부 (지정 잉어만 끝줄 진입 가능)
          if (canImmediateWin(me, myNextForced)) {
            val = (WIN_SCORE - 15000) - (m.ripple ? 10 : 0);
          } else if (isPlayerBlocked(me, myNextForced, myRipAfter)) {
            // 내가 막혀 stay → lastMover=opp, blockStreak=1
            const myFIdx = colorToIdx[me * 7 + myNextForced];
            const myPIdx = me * 7 + myFIdx;
            const oppF3 = flatColors[pr[myPIdx] * SIZE + pc[myPIdx]];
            if (isPlayerBlocked(opp, oppF3, oppRipAfter)) {
              // 상대도 막힘 → 교착, lastMover=opp 패배 → 내 승리!
              val = (WIN_SCORE - 16000) - (m.ripple ? 10 : 0);
            } else if (canImmediateWin(opp, oppF3)) {
              // 내 제자리 뒤 상대 즉시 승리 → 내 필패!
              val = -(WIN_SCORE - 16000);
            } else {
              // 내가 한 턴 손해
              val = evaluateBoard(me, myRipAfter, oppRipAfter, W) - dangerPen - 2.5;
            }
          } else {
            val = evaluateBoard(me, myRipAfter, oppRipAfter, W) - dangerPen;
          }

          // 상대 응수 복원
          occ[orTarget * SIZE + ocTarget] = -1;
          occ[oOldR * SIZE + oOldC] = oppIdx;
          pr[oppIdx] = oOldR;
          pc[oppIdx] = oOldC;

          if (val < worstForMe) {
            worstForMe = val;
            if (worstForMe < bestScore) break; // 알파베타 가지치기
          }
        }
        moveScore = worstForMe;
      }

      // 내 수 복원
      occ[m.r * SIZE + m.c] = -1;
      occ[oldR * SIZE + oldC] = myIdx;
      pr[myIdx] = oldR;
      pc[myIdx] = oldC;

      if (moveScore > bestScore || (moveScore === bestScore && rand() > 0.5)) {
        bestScore = moveScore;
        bestMove = m;
      }
    }

    return bestMove;
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES, _genLegalMoves };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KoiAI = api;
}(typeof self !== 'undefined' ? self : this));
