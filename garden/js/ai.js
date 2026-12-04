/* 정원사의 시간 (Garden Time) AI — UMD: 전역 GardenAI, Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES } */
(function (root) {
  'use strict';

  const GardenEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.GardenEngine;

  const { PIECES, ORIENTS, SIZE, END, HARVEST, PATCHES, BONUS_ROWS, BONUS_PTS } = GardenEngine;

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'cellW', label: '칸 채우기 가치', min: 0.8, max: 4.5 },
    { key: 'bloomW', label: '꽃 수확 가치', min: 0.3, max: 2.5 },
    { key: 'timeCostW', label: '시간 비용 (템포)', min: 0.5, max: 5.0 },
    { key: 'extraTurnW', label: '연속 차례 가치', min: 0.0, max: 8.0 },
    { key: 'patchRaceW', label: '새싹 화분 선점', min: 0.0, max: 10.0 },
    { key: 'restBiasW', label: '쉬기·씨앗 비축', min: -4.0, max: 6.0 },
    { key: 'liquidityW', label: '씨앗 유동성 관리', min: 0.0, max: 3.0 },
    { key: 'bonusRaceW', label: '꽃길 보너스 추구', min: 0.0, max: 10.0 },
    { key: 'fitCompactW', label: '정원 밀착 배치', min: 0.0, max: 4.0 },
    { key: 'holeAvoidW', label: '고립 빈칸 회피', min: 0.0, max: 8.0 },
    { key: 'denyW', label: '링 견제·다음 수 계산', min: 0.0, max: 2.5 },
  ];

  /**
   * 기본 평가 가중치 (사람이 설계한 기준선; 전략 연구소가 자기대국으로 최적화).
   */
  const DEFAULT_WEIGHTS = {
    cellW: 2.05,
    bloomW: 1.4,
    timeCostW: 1.65,
    extraTurnW: 1.6,
    patchRaceW: 4.0,
    restBiasW: -0.3,
    liquidityW: 0.7,
    bonusRaceW: 3.2,
    fitCompactW: 1.15,
    holeAvoidW: 2.8,
    denyW: 0.55,
  };

  // ---- 64칸(2x32bit) 고속 비트마스크 상수 및 사전 계산 ----
  const COL0 = 0x01010101;
  const NOT_COL0 = ~COL0;
  const COL7 = 0x80808080 | 0;
  const NOT_COL7 = ~COL7;
  const ROW0 = 0x000000FF;
  const ROW7 = 0xFF000000 | 0;

  const POP8 = new Uint8Array(256);
  for (let i = 1; i < 256; i++) POP8[i] = POP8[i >> 1] + (i & 1);

  function pop32(x) {
    return POP8[x & 255] + POP8[(x >>> 8) & 255] + POP8[(x >>> 16) & 255] + POP8[(x >>> 24) & 255];
  }

  // 가로줄 채움 수(0..8)에 따른 꽃길(3줄 완성) 진행 가치
  const ROW_VAL = [0, 0, 0.05, 0.16, 0.36, 0.72, 1.35, 2.35, 4.4];

  // 씨앗 보유량에 따른 유동성 한계효용 곡선
  const LIQ_CURVE = [0, 0.58, 1.10, 1.54, 1.90, 2.18, 2.40, 2.56, 2.66, 2.72, 2.75];
  function liqVal(seeds) {
    if (seeds <= 0) return 0;
    if (seeds < LIQ_CURVE.length) return LIQ_CURVE[seeds];
    return 2.75;
  }

  // 조각별 모든 합법 (o, r, c) 배치의 비트마스크 사전 계산
  const PLACEMENTS = PIECES.map((P, id) => {
    const list = [];
    const orients = ORIENTS[id];
    for (let o = 0; o < orients.length; o++) {
      const sh = orients[o];
      let maxR = 0, maxC = 0;
      for (let i = 0; i < sh.length; i++) {
        if (sh[i][0] > maxR) maxR = sh[i][0];
        if (sh[i][1] > maxC) maxC = sh[i][1];
      }
      for (let r = 0; r <= SIZE - 1 - maxR; r++) {
        for (let c = 0; c <= SIZE - 1 - maxC; c++) {
          let lo = 0, hi = 0;
          for (let i = 0; i < sh.length; i++) {
            const idx = (r + sh[i][0]) * SIZE + (c + sh[i][1]);
            if (idx < 32) lo |= (1 << idx);
            else hi |= (1 << (idx - 32));
          }
          list.push({ o, r, c, lo, hi });
        }
      }
    }
    return list;
  });

  /** 64칸 보드를 (lo, hi) 2개 32비트 마스크와 빈칸 수로 변환 */
  function boardToMask(board) {
    let lo = 0, hi = 0, empty = 0;
    for (let i = 0; i < 32; i++) {
      if (board[i] !== null) lo |= (1 << i);
      else empty++;
    }
    for (let i = 32; i < 64; i++) {
      if (board[i] !== null) hi |= (1 << (i - 32));
      else empty++;
    }
    return { lo, hi, empty };
  }

  /** 주어진 비트마스크 보드의 1x1 고립 구멍 수와 3면 막힌 좁은 틈(dent) 수 계산 */
  function countHolesAndDents(lo, hi) {
    const bL_lo = COL0 | ((lo << 1) & NOT_COL0);
    const bR_lo = COL7 | ((lo >>> 1) & NOT_COL7);
    const bU_lo = ROW0 | (lo << 8);
    const bD_lo = (lo >>> 8) | ((hi & 0xFF) << 24);

    const bL_hi = COL0 | ((hi << 1) & NOT_COL0);
    const bR_hi = COL7 | ((hi >>> 1) & NOT_COL7);
    const bU_hi = (lo >>> 24) | (hi << 8);
    const bD_hi = ROW7 | (hi >>> 8);

    const empLo = ~lo;
    const empHi = ~hi;

    const holesLo = empLo & bL_lo & bR_lo & bU_lo & bD_lo;
    const holesHi = empHi & bL_hi & bR_hi & bU_hi & bD_hi;

    const ge3Lo = empLo & ((bL_lo & bR_lo & (bU_lo | bD_lo)) | (bU_lo & bD_lo & (bL_lo | bR_lo)));
    const ge3Hi = empHi & ((bL_hi & bR_hi & (bU_hi | bD_hi)) | (bU_hi & bD_hi & (bL_hi | bR_hi)));

    const dentsLo = ge3Lo & ~holesLo;
    const dentsHi = ge3Hi & ~holesHi;

    return {
      holes: pop32(holesLo) + pop32(holesHi),
      dents: pop32(dentsLo) + pop32(dentsHi),
    };
  }

  /** 8개 가로줄 중 가득 찬 줄 수와 상위 3줄 진행도 합 계산 */
  function rowStats(lo, hi) {
    let full = 0;
    let t1 = 0, t2 = 0, t3 = 0;
    for (let r = 0; r < 4; r++) {
      const cnt = POP8[(lo >>> (r * 8)) & 255];
      if (cnt === 8) full++;
      const v = ROW_VAL[cnt];
      if (v >= t1) { t3 = t2; t2 = t1; t1 = v; }
      else if (v >= t2) { t3 = t2; t2 = v; }
      else if (v > t3) { t3 = v; }
    }
    for (let r = 0; r < 4; r++) {
      const cnt = POP8[(hi >>> (r * 8)) & 255];
      if (cnt === 8) full++;
      const v = ROW_VAL[cnt];
      if (v >= t1) { t3 = t2; t2 = t1; t1 = v; }
      else if (v >= t2) { t3 = t2; t2 = v; }
      else if (v > t3) { t3 = v; }
    }
    return { full, top3: t1 + t2 + t3 };
  }

  /** (from, to] 구간에서 지나가는 수확 횟수와 미점유 화분 수 */
  function countCrossed(from, to, patchTaken) {
    let harvests = 0;
    for (let i = 0; i < HARVEST.length; i++) {
      const h = HARVEST[i];
      if (from < h && h <= to) harvests++;
    }
    let patches = 0;
    for (let j = 0; j < PATCHES.length; j++) {
      const x = PATCHES[j];
      if (from < x && x <= to && !patchTaken[j]) patches++;
    }
    return { harvests, patches };
  }

  /** 다음 차례 플레이어가 링 앞 3개 중 살 수 있는 최고 조각의 빠른 정적 가치 */
  function bestRingVal(ring, skipIdx, startPos, seeds, time, oppTime, timeCostBase) {
    const L = ring.length;
    const remLen = skipIdx >= 0 ? L - 1 : L;
    if (remLen <= 0 || time >= END) return 0;
    const remH = Math.ceil((END - time) / 5);
    const n = remLen < 3 ? remLen : 3;
    let best = 0;
    for (let k = 0; k < n; k++) {
      const id = skipIdx >= 0
        ? ring[(skipIdx + 1 + k) % L]
        : ring[(startPos + k) % L];
      const P = PIECES[id];
      if (seeds < P.seeds) continue;
      const to = time + P.time < END ? time + P.time : END;
      const effT = to - time;
      let val = P.cells.length * 2.0 + P.blooms * remH - P.seeds - effT * timeCostBase;
      if (to < END && oppTime < END && to <= oppTime) val += 1.2;
      if (val > best) best = val;
    }
    return best;
  }

  /** 새싹 화분(1x1) 배치 수 선택 */
  function choosePatch(game, rand, W) {
    const me = game.current;
    const opp = 1 - me;
    const board = game.boards[me];
    const { lo: bLo, hi: bHi, empty } = boardToMask(board);
    if (empty === 0) return null;

    const bL_lo = COL0 | ((bLo << 1) & NOT_COL0);
    const bR_lo = COL7 | ((bLo >>> 1) & NOT_COL7);
    const bU_lo = ROW0 | (bLo << 8);
    const bD_lo = (bLo >>> 8) | ((bHi & 0xFF) << 24);

    const bL_hi = COL0 | ((bHi << 1) & NOT_COL0);
    const bR_hi = COL7 | ((bHi >>> 1) & NOT_COL7);
    const bU_hi = (bLo >>> 24) | (bHi << 8);
    const bD_hi = ROW7 | (bHi >>> 8);

    const baseHD = countHolesAndDents(bLo, bHi);
    const bonusOpen = game.bonus === null;
    const baseRow = bonusOpen ? rowStats(bLo, bHi) : null;
    let oppRowUrg = 1.0;
    if (bonusOpen) {
      const om = boardToMask(game.boards[opp]);
      const oRow = rowStats(om.lo, om.hi);
      if (oRow.full >= 2) oppRowUrg = 1.65;
      else if (oRow.full === 1) oppRowUrg = 1.25;
    }

    const morePiecesPossible = game.time[me] < END;

    let bestCell = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < 64; i++) {
      if (board[i] !== null) continue;
      let nLo = bLo, nHi = bHi;
      let nb = 0;
      if (i < 32) {
        const bit = 1 << i;
        nLo = bLo | bit;
        if (bL_lo & bit) nb++;
        if (bR_lo & bit) nb++;
        if (bU_lo & bit) nb++;
        if (bD_lo & bit) nb++;
      } else {
        const bit = 1 << (i - 32);
        nHi = bHi | bit;
        if (bL_hi & bit) nb++;
        if (bR_hi & bit) nb++;
        if (bU_hi & bit) nb++;
        if (bD_hi & bit) nb++;
      }

      let score = 0;

      // 꽃길 보너스(가로 3줄 완성) 우선
      if (bonusOpen) {
        const rs = rowStats(nLo, nHi);
        if (rs.full >= BONUS_ROWS) {
          score += 50.0 + W.bonusRaceW * 4.0;
        } else {
          score += (rs.top3 - baseRow.top3) * W.bonusRaceW * 0.65 * oppRowUrg;
        }
      }

      // 고립 빈칸(4면 막힘) / 좁은 틈(3면 막힘) 메우기 최우선
      if (morePiecesPossible) {
        const hd = countHolesAndDents(nLo, nHi);
        const dHoles = hd.holes - baseHD.holes;
        const dDents = hd.dents - baseHD.dents;

        if (nb === 4) score += 4.5 + W.holeAvoidW * 1.6;
        else if (nb === 3) score += 2.2 + W.holeAvoidW * 0.65;
        else if (nb === 2) score += 0.65 + W.fitCompactW * 0.35;
        else if (nb === 1) score += 0.15 + W.fitCompactW * 0.12;
        else score -= 1.2;

        score -= dHoles * W.holeAvoidW * 0.9;
        score -= dDents * W.holeAvoidW * 0.25;
      } else {
        score += nb * 0.05;
      }

      if (score > bestScore || (score === bestScore && rand() > 0.5)) {
        bestScore = score;
        bestCell = i;
      }
    }

    return bestCell >= 0 ? { type: 'patch', cell: bestCell } : null;
  }

  function choose(game, rng, weights) {
    if (!game || game.isOver) return null;
    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;

    const me = game.current;
    const opp = 1 - me;

    // 1. 새싹 화분 배치 단계
    if (game.pending[me] > 0) {
      return choosePatch(game, rand, W);
    }

    const myTime = game.time[me];
    const oppTime = game.time[opp];
    const mySeeds = game.seeds[me];
    const oppSeeds = game.seeds[opp];
    const myBlooms = game.blooms[me];

    const remHarvests = Math.ceil((END - myTime) / 5);
    const timeCostEff = W.timeCostW * (0.65 + 0.70 * (remHarvests / 8));

    // 현재 내 보드 비트마스크 및 접촉 마스크 사전 계산
    const { lo: bLo, hi: bHi, empty: emptyCount } = boardToMask(game.boards[me]);
    const bL_lo = COL0 | ((bLo << 1) & NOT_COL0);
    const bR_lo = COL7 | ((bLo >>> 1) & NOT_COL7);
    const bU_lo = ROW0 | (bLo << 8);
    const bD_lo = (bLo >>> 8) | ((bHi & 0xFF) << 24);

    const bL_hi = COL0 | ((bHi << 1) & NOT_COL0);
    const bR_hi = COL7 | ((bHi >>> 1) & NOT_COL7);
    const bU_hi = (bLo >>> 24) | (bHi << 8);
    const bD_hi = ROW7 | (bHi >>> 8);

    const baseHD = countHolesAndDents(bLo, bHi);
    const bonusOpen = game.bonus === null;
    const baseRow = bonusOpen ? rowStats(bLo, bHi) : null;
    let rowUrgency = 0.55;
    if (bonusOpen) {
      const om = boardToMask(game.boards[opp]);
      const oRow = rowStats(om.lo, om.hi);
      if (oRow.full >= 2) rowUrgency = 0.95;
      else if (oRow.full === 1) rowUrgency = 0.72;
    }

    const baseLiq = liqVal(mySeeds);
    const oppNotDone = oppTime < END;
    const ring = game.ring;
    const pos = game.pos;

    // 2. '쉬기' 행동 평가
    const restTo = oppTime + 1 < END ? oppTime + 1 : END;
    const restSteps = restTo - myTime;
    const restRemAfter = END - restTo;
    const restRemFrac = restRemAfter / END;
    const restCross = countCrossed(myTime, restTo, game.patchTaken);
    const restAfterSeeds = mySeeds + restSteps + restCross.harvests * myBlooms;

    let bestMove = { type: 'rest' };
    let bestScore = restSteps - restSteps * timeCostEff;

    // 쉬기로 얻는 화분 가치
    if (restCross.patches > 0) {
      const usable = restCross.patches < emptyCount ? restCross.patches : emptyCount;
      bestScore += usable * 2.0 + restCross.patches * W.patchRaceW * (oppNotDone ? 0.65 : 0.25) * (0.4 + 0.6 * restRemFrac);
    }
    // 먼저 40 도달 동점 우위
    if (restTo === END && game.firstEnd === null) bestScore += 0.45;
    // 씨앗 유동성 + 쉬기 기본 선호
    bestScore += (liqVal(restAfterSeeds) - baseLiq) * W.liquidityW * restRemFrac;
    bestScore += W.restBiasW * restRemFrac;

    // 링 견제/다음 수 계산 (쉬기는 링 위치 불변)
    if (W.denyW > 0 && ring.length > 0) {
      if (oppNotDone) {
        const oppNextVal = bestRingVal(ring, -1, pos, oppSeeds, oppTime, restTo, timeCostEff);
        bestScore -= W.denyW * oppNextVal;
      } else if (restTo < END) {
        const myNextVal = bestRingVal(ring, -1, pos, restAfterSeeds, restTo, oppTime, timeCostEff);
        bestScore += W.denyW * myNextVal;
      }
    }

    // 3. '조각 사기' 선택지(최대 3개) 평가
    const choices = game.choices();
    for (let ci = 0; ci < choices.length; ci++) {
      const { k, id } = choices[ci];
      const P = PIECES[id];
      if (mySeeds < P.seeds) continue;

      const to = myTime + P.time < END ? myTime + P.time : END;
      const effTime = to - myTime;
      const remAfter = END - to;
      const remFrac = remAfter / END;
      const cross = countCrossed(myTime, to, game.patchTaken);

      // 이 조각에 대한 최고 보드 배치 탐색 (비트마스크 고속 스캔)
      const plist = PLACEMENTS[id];
      let bestPlace = null;
      let bestPlaceScore = -Infinity;
      let bestRowBonusNow = false;
      let bestDeltaHoles = 0;
      let bestDeltaDents = 0;
      let bestContacts = 0;
      let bestDeltaRow = 0;

      for (let pi = 0; pi < plist.length; pi++) {
        const pl = plist[pi];
        if ((bLo & pl.lo) !== 0 || (bHi & pl.hi) !== 0) continue;

        const nLo = bLo | pl.lo;
        const nHi = bHi | pl.hi;

        const contacts =
          pop32(pl.lo & bL_lo) + pop32(pl.lo & bR_lo) + pop32(pl.lo & bU_lo) + pop32(pl.lo & bD_lo) +
          pop32(pl.hi & bL_hi) + pop32(pl.hi & bR_hi) + pop32(pl.hi & bU_hi) + pop32(pl.hi & bD_hi);

        let rowBonusNow = false;
        let deltaRow = 0;
        if (bonusOpen) {
          const rs = rowStats(nLo, nHi);
          if (rs.full >= BONUS_ROWS) rowBonusNow = true;
          else deltaRow = rs.top3 - baseRow.top3;
        }

        let pScore;
        let dHoles = 0;
        let dDents = 0;
        if (remAfter === 0) {
          pScore = (rowBonusNow ? BONUS_PTS + W.bonusRaceW : 0)
            + (cross.patches > 0 && bonusOpen ? deltaRow * 0.8 : 0)
            + contacts * 0.001;
        } else {
          const hd = countHolesAndDents(nLo, nHi);
          dHoles = hd.holes - baseHD.holes;
          dDents = hd.dents - baseHD.dents;
          pScore = contacts * W.fitCompactW * 0.35
            - dHoles * W.holeAvoidW
            - dDents * W.holeAvoidW * 0.32
            + (rowBonusNow ? BONUS_PTS + W.bonusRaceW * 1.2 : deltaRow * W.bonusRaceW * rowUrgency);
        }

        if (pScore > bestPlaceScore || (pScore === bestPlaceScore && rand() > 0.5)) {
          bestPlaceScore = pScore;
          bestPlace = pl;
          bestRowBonusNow = rowBonusNow;
          bestDeltaHoles = dHoles;
          bestDeltaDents = dDents;
          bestContacts = contacts;
          bestDeltaRow = deltaRow;
        }
      }

      if (!bestPlace) continue;

      // 조각의 종합 가치 계산 (종반부에는 정확한 규칙 점수 계수로 부드럽게 수렴)
      const effCellW = 2.0 + (W.cellW - 2.0) * remFrac;
      const effBloomW = 1.0 + (W.bloomW - 1.0) * remFrac;
      const afterBlooms = myBlooms + P.blooms;
      const afterSeeds = mySeeds - P.seeds + cross.harvests * afterBlooms;

      let score = P.cells.length * effCellW + P.blooms * remHarvests * effBloomW - P.seeds - effTime * timeCostEff;

      // 꽃길 보너스 즉시 획득 또는 진행도
      if (bestRowBonusNow) {
        score += BONUS_PTS + W.bonusRaceW * 0.45 * remFrac;
      } else if (bonusOpen && remFrac > 0) {
        score += bestDeltaRow * W.bonusRaceW * rowUrgency * 0.65 * remFrac;
      }

      // 연속 차례 보너스 (상대보다 뒤이거나 같은 칸에 도달)
      const keepsTurn = to < END && oppNotDone && to <= oppTime;
      if (keepsTurn) {
        score += W.extraTurnW * (0.4 + 0.6 * remFrac);
      }

      // 새싹 화분 획득
      if (cross.patches > 0) {
        const remEmpty = emptyCount - P.cells.length;
        const usable = cross.patches < remEmpty ? cross.patches : remEmpty;
        score += usable * 2.0 + cross.patches * W.patchRaceW * (oppNotDone ? 0.65 : 0.25) * (0.4 + 0.6 * remFrac);
      }

      // 먼저 40 도달 동점 우위
      if (to === END && game.firstEnd === null) score += 0.45;

      // 씨앗 유동성 변화
      score += (liqVal(afterSeeds) - baseLiq) * W.liquidityW * remFrac;

      // 보드 적합도(밀착도·구멍 회피)를 조각 간 비교에도 반영
      if (remFrac > 0) {
        score += (bestContacts * W.fitCompactW * 0.22 - bestDeltaHoles * W.holeAvoidW * 0.85 - bestDeltaDents * W.holeAvoidW * 0.24) * remFrac;
      }

      // 링 다음 선택지 견제/선점 (배열 할당 없이 skipIdx 계산)
      if (W.denyW > 0 && ring.length > 1) {
        const idx = (pos + k) % ring.length;
        if (to < END && (!oppNotDone || to <= oppTime)) {
          const myNextVal = bestRingVal(ring, idx, 0, afterSeeds, to, oppTime, timeCostEff);
          score += W.denyW * myNextVal;
        } else if (oppNotDone) {
          const oppNextVal = bestRingVal(ring, idx, 0, oppSeeds, oppTime, to, timeCostEff);
          score -= W.denyW * oppNextVal;
        }
      }

      if (score > bestScore || (score === bestScore && rand() > 0.5)) {
        bestScore = score;
        bestMove = { type: 'buy', k, o: bestPlace.o, r: bestPlace.r, c: bestPlace.c };
      }
    }

    return bestMove;
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GardenAI = api;
}(typeof self !== 'undefined' ? self : this));
