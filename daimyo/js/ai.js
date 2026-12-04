/* 안개의 다이묘 (Daimyo of Mist) AI — UMD: 전역 DaimyoAI
 * Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES, randomPlan }
 *
 * HIDDEN INFO RULE:
 *   동시 계획 게임이므로 game.plans(다른 좌석의 제출된 계획)와 game._rngState 를 절대 읽지 않는다.
 *   공개 정보(owner, troops, castle, gold, reserve, well, round, phase, current, scores)만 사용한다.
 */
(function (root) {
  'use strict';

  const DaimyoEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.DaimyoEngine;

  const { PROV, NB, REGIONS, ROUNDS, GRAY, BUILD_COST } = DaimyoEngine;
  const NPROV = PROV.length; // 18
  const NREG = REGIONS.length; // 4

  // 지방별 구니 인덱스 사전 계산
  const REGION_PROVS = Array.from({ length: NREG }, (_, r) =>
    PROV.map((pv, i) => (pv.region === r ? i : -1)).filter((i) => i >= 0)
  );

  // 이항계수 테이블 C[n][k] (n <= 64) — 안개 우물 정확한 하이퍼지오메트릭 전투 계산용
  const MAX_BINOM = 64;
  const BINOM = new Array(MAX_BINOM + 1);
  for (let n = 0; n <= MAX_BINOM; n++) {
    const row = new Float64Array(n + 1);
    row[0] = 1;
    row[n] = 1;
    for (let k = 1; k < n; k++) row[k] = BINOM[n - 1][k - 1] + BINOM[n - 1][k];
    BINOM[n] = row;
  }

  function binom(n, k) {
    if (k < 0 || k > n) return 0;
    if (n <= MAX_BINOM) return BINOM[n][k];
    // 비상 폴백 (실제 게임에서는 우물 크기 <= 40)
    let r = 1;
    const kk = k > n - k ? n - k : k;
    for (let i = 1; i <= kk; i++) r = (r * (n - kk + i)) / i;
    return r;
  }

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'scoreW', label: '예상 점수 우위', min: 0.5, max: 4.5 },
    { key: 'regionW', label: '지방 1위 보너스 집착', min: 0.0, max: 4.5 },
    { key: 'castleW', label: '축성·성 보유 선호', min: 0.2, max: 5.5 },
    { key: 'frontierCastleW', label: '국경 요충지 축성', min: 0.0, max: 3.5 },
    { key: 'attackW', label: '공격·영토 확장 의지', min: 0.0, max: 4.5 },
    { key: 'wellBiasW', label: '우물 승률·유리도 엄격함', min: 0.2, max: 4.0 },
    { key: 'defenseW', label: '위협 구니 방어·병력 유지', min: 0.3, max: 5.5 },
    { key: 'recruitW', label: '징병·전선 병력 집결', min: 0.0, max: 4.0 },
    { key: 'goldW', label: '징세·축성 자금 확보', min: 0.0, max: 3.5 },
    { key: 'leaderTargetW', label: '선두 다이묘 견제', min: 0.0, max: 3.5 },
    { key: 'tempoW', label: '진군 순서·선제 타격 활용', min: 0.0, max: 3.0 },
  ];

  const DEFAULT_WEIGHTS = {
    scoreW: 2.2,
    regionW: 1.6,
    castleW: 2.4,
    frontierCastleW: 1.3,
    attackW: 1.7,
    wellBiasW: 1.6,
    defenseW: 2.6,
    recruitW: 1.6,
    goldW: 1.4,
    leaderTargetW: 1.5,
    tempoW: 1.0,
  };

  /**
   * 안개 우물 전투의 정확한 승률·기대 생존 병력·기대 추출 수 계산 (다변량 초기하분포)
   * Wa: 우물+투입 공격색 총수, Wd: 우물+투입 방어색 총수, Wother: 나머지 색 총수,
   * k: 뽑는 개수 (n + m), bonus: 성 방어 보너스 (0 또는 2)
   */
  function battleEval(Wa, Wd, Wother, k, bonus) {
    Wa = Math.max(0, Math.round(Wa));
    Wd = Math.max(0, Math.round(Wd));
    Wother = Math.max(0, Math.round(Wother));
    const N = Wa + Wd + Wother;
    if (N <= 0 || k <= 0) {
      return { winProb: 0, expAttSurv: 0, expDefSurv: 0, expDrawA: 0, expDrawD: 0 };
    }
    if (k > N) k = N;
    const denom = binom(N, k);
    if (denom <= 0) {
      return { winProb: 0, expAttSurv: 0, expDefSurv: 0, expDrawA: 0, expDrawD: 0 };
    }

    const aMin = Math.max(0, k - Wd - Wother);
    const aMax = Math.min(Wa, k);
    let winW = 0, attSurvW = 0, defSurvW = 0, drawAW = 0, drawDW = 0;

    for (let a = aMin; a <= aMax; a++) {
      const ca = binom(Wa, a);
      const dMin = Math.max(0, k - a - Wother);
      const dMax = Math.min(Wd, k - a);
      for (let d = dMin; d <= dMax; d++) {
        const o = k - a - d;
        const ways = ca * binom(Wd, d) * binom(Wother, o);
        drawAW += ways * a;
        drawDW += ways * d;
        const D = d + bonus;
        if (a > D) {
          winW += ways;
          attSurvW += ways * (a - D);
        } else {
          const ds = d < (D - a) ? d : (D - a);
          defSurvW += ways * ds;
        }
      }
    }

    const loseW = denom - winW;
    return {
      winProb: winW / denom,
      expAttSurv: winW > 0 ? attSurvW / winW : 0,
      expDefSurv: loseW > 0 ? defSurvW / loseW : 0,
      expDrawA: drawAW / denom,
      expDrawD: drawDW / denom,
    };
  }

  /** 균일 무작위 합법 계획 생성 (테스트·전략 연구소 기준선용, game 변이·game.plans 읽기 금지) */
  function randomPlan(game, rng) {
    if (!game || game.isOver || game.phase !== 'plan') return { type: 'plan', orders: [] };
    const rand = rng || Math.random;
    const me = game.current;
    const mine = [];
    for (let i = 0; i < NPROV; i++) if (game.owner[i] === me) mine.push(i);
    // Fisher-Yates 셔플
    for (let j = mine.length - 1; j > 0; j--) {
      const k = Math.floor(rand() * (j + 1));
      const tmp = mine[j]; mine[j] = mine[k]; mine[k] = tmp;
    }
    const kinds = ['tax', 'recruit', 'march', 'march', 'build'];
    const orders = [];
    for (let idx = 0; idx < mine.length; idx++) {
      if (orders.length >= 4 || kinds.length === 0) break;
      if (rand() < 0.18) continue;
      const p = mine[idx];
      const ki = Math.floor(rand() * kinds.length);
      const kind = kinds.splice(ki, 1)[0];
      if (kind === 'march') {
        const nbs = NB[p];
        const to = nbs[Math.floor(rand() * nbs.length)];
        const maxN = Math.max(1, game.troops[p] - 1);
        const n = 1 + Math.floor(rand() * maxN);
        orders.push({ prov: p, kind: 'march', to, n });
      } else {
        orders.push({ prov: p, kind });
      }
    }
    return { type: 'plan', orders };
  }

  /** 현재 보드(owner, castle) 기준 4명의 즉시 점수 계산 (engine._score 와 동일) */
  function boardScoreGain(owner, castle, out) {
    out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 0;
    for (let i = 0; i < NPROV; i++) {
      const o = owner[i];
      if (o !== null) out[o] += 1 + (castle[i] ? 1 : 0);
    }
    for (let r = 0; r < NREG; r++) {
      const rp = REGION_PROVS[r];
      let c0 = 0, c1 = 0, c2 = 0, c3 = 0;
      for (let j = 0; j < rp.length; j++) {
        const o = owner[rp[j]];
        if (o === 0) c0++;
        else if (o === 1) c1++;
        else if (o === 2) c2++;
        else if (o === 3) c3++;
      }
      const top = Math.max(c0, c1, c2, c3);
      if (top === 0) continue;
      const nTop = (c0 === top ? 1 : 0) + (c1 === top ? 1 : 0) + (c2 === top ? 1 : 0) + (c3 === top ? 1 : 0);
      const pts = nTop === 1 ? 3 : 1;
      if (c0 === top) out[0] += pts;
      if (c1 === top) out[1] += pts;
      if (c2 === top) out[2] += pts;
      if (c3 === top) out[3] += pts;
    }
    return out;
  }

  /** 4인 상대 우위: 선두 상대 대비(68%) + 평균 상대 대비(32%) */
  function relAdv4(vals, me, leaderWeight) {
    const vMe = vals[me];
    let maxOpp = -Infinity;
    let sumOpp = 0;
    for (let q = 0; q < 4; q++) {
      if (q === me) continue;
      const v = vals[q];
      if (v > maxOpp) maxOpp = v;
      sumOpp += v;
    }
    const avgOpp = sumOpp / 3;
    const lw = Math.min(0.88, Math.max(0.45, leaderWeight));
    return (vMe - maxOpp) * lw + (vMe - avgOpp) * (1 - lw);
  }

  /** 공개 상태만으로 진군 순서 계산 (scores 오름 -> 구니 수 오름 -> 좌석 오름) */
  function computeMarchOrder(scores, owner) {
    const cnt = [0, 0, 0, 0];
    for (let i = 0; i < NPROV; i++) if (owner[i] !== null) cnt[owner[i]]++;
    return [0, 1, 2, 3].sort((a, b) => scores[a] - scores[b] || cnt[a] - cnt[b] || a - b);
  }

  /** 구니 i의 지역 1위 경합 민감도 (i를 얻거나 잃었을 때의 내 상대 점수 변화 근사) */
  function provinceSwingValue(owner, castle, prov, newOwner, me, scoringMult, oppWeights) {
    const base = [0, 0, 0, 0];
    const after = [0, 0, 0, 0];
    boardScoreGain(owner, castle, base);
    const oldO = owner[prov];
    owner[prov] = newOwner;
    boardScoreGain(owner, castle, after);
    owner[prov] = oldO;

    const dMe = after[me] - base[me];
    let dOpp = 0;
    for (let q = 0; q < 4; q++) {
      if (q === me) continue;
      dOpp += (after[q] - base[q]) * oppWeights[q];
    }
    return (dMe - dOpp) * scoringMult;
  }

  /**
   * 공개 상태 컨텍스트 사전 계산 (choose 호출당 1회)
   */
  function buildContext(game, rand, W) {
    const me = game.current;
    const owner = game.owner;
    const troops = game.troops;
    const castle = game.castle;
    const gold = game.gold;
    const reserve = game.reserve;
    const round = game.round;
    const scores = game.scores;

    const wellCounts = [0, 0, 0, 0, 0];
    const well = game.well;
    for (let i = 0; i < well.length; i++) wellCounts[well[i]]++;
    const wellTotal = well.length;

    const mOrder = typeof game.marchOrder === 'function' ? game.marchOrder() : computeMarchOrder(scores, owner);
    const rankOf = [0, 0, 0, 0];
    for (let r = 0; r < 4; r++) rankOf[mOrder[r]] = r;

    const mine = [];
    for (let i = 0; i < NPROV; i++) if (owner[i] === me) mine.push(i);

    // 현재 보드 포함 예상 총점으로 선두 상대 가중치 계산 (동률이면 균등 배분 — 좌석 편향 제거)
    const curGain = [0, 0, 0, 0];
    boardScoreGain(owner, castle, curGain);
    const estTotal = [0, 1, 2, 3].map((q) => scores[q] + curGain[q] * (round <= 3 ? 1.5 : 1.0));
    let maxOppEst = -Infinity;
    for (let q = 0; q < 4; q++) if (q !== me && estTotal[q] > maxOppEst) maxOppEst = estTotal[q];
    let nLeaders = 0;
    const isLeader = [false, false, false, false];
    for (let q = 0; q < 4; q++) {
      if (q !== me && Math.abs(estTotal[q] - maxOppEst) < 1e-6) {
        isLeader[q] = true;
        nLeaders++;
      }
    }
    const leaderShare = nLeaders === 3 ? 0 : (0.60 / nLeaders);
    const baseShare = (1 - leaderShare * nLeaders) / 3;
    const oppWeights = [0, 0, 0, 0];
    for (let q = 0; q < 4; q++) {
      if (q === me) continue;
      oppWeights[q] = baseShare + (isLeader[q] ? leaderShare : 0);
    }
    // 단독 또는 2인 공동 선두일 때만 선두 견제 가산(3명 모두 동률이면 0)
    const leaderFactor = [0, 0, 0, 0];
    if (nLeaders < 3) {
      for (let q = 0; q < 4; q++) if (isLeader[q]) leaderFactor[q] = 1 / nLeaders;
    }

    // 동점 후보 편향 방지를 위한 결정적 미세 지터 (rand 기반)
    const provTie = new Float64Array(NPROV);
    for (let i = 0; i < NPROV; i++) provTie[i] = (rand() - 0.5) * 1e-4;

    const isScoring = (round === 3 || round === 6);
    const isFinal = (round === ROUNDS);
    const roundsToScore = round <= 3 ? (3 - round) : (6 - round);
    const scoringMult = round <= 3 ? 1.85 : 1.0; // 1~3라운드는 R3+R6 두 번 점수 반영

    // 각 내 구니의 인접 적/중립 정보 및 국경 중요도
    const adjEnemies = Array.from({ length: NPROV }, () => []);
    const adjNeutrals = Array.from({ length: NPROV }, () => []);
    const adjFriends = Array.from({ length: NPROV }, () => []);
    const isFrontier = new Uint8Array(NPROV);
    const hasEnemyAdj = new Uint8Array(NPROV);

    for (let i = 0; i < NPROV; i++) {
      const nbs = NB[i];
      for (let j = 0; j < nbs.length; j++) {
        const v = nbs[j];
        const ov = owner[v];
        if (ov === me) adjFriends[i].push(v);
        else if (ov === null) adjNeutrals[i].push(v);
        else adjEnemies[i].push(v);
      }
      if (adjEnemies[i].length > 0) { hasEnemyAdj[i] = 1; isFrontier[i] = 1; }
      else if (adjNeutrals[i].length > 0) { isFrontier[i] = 1; }
    }

    // 각 구니의 내 구니 중립/적 거리 (BFS 0=전선, 1=후방1칸, 2=깊은후방)
    const distToFront = new Int8Array(NPROV).fill(4);
    const q = [];
    for (let i = 0; i < NPROV; i++) {
      if (owner[i] !== me) { distToFront[i] = 0; q.push(i); }
    }
    let qi = 0;
    while (qi < q.length) {
      const u = q[qi++];
      const du = distToFront[u];
      const nbs = NB[u];
      for (let j = 0; j < nbs.length; j++) {
        const v = nbs[j];
        if (distToFront[v] > du + 1) {
          distToFront[v] = du + 1;
          q.push(v);
        }
      }
    }

    // 인접 적별 최대 잠재 공격력(직접 + 소폭 연계) 사전 계산
    const enemyDirectAtk = new Int16Array(NPROV);
    const enemyChainAtk = new Int16Array(NPROV);
    for (let e = 0; e < NPROV; e++) {
      const oe = owner[e];
      if (oe === null || oe === me) continue;
      const direct = Math.max(0, troops[e] - 1);
      enemyDirectAtk[e] = direct;
      let maxSup = 0;
      const nbs = NB[e];
      for (let j = 0; j < nbs.length; j++) {
        const f = nbs[j];
        if (owner[f] === oe && troops[f] >= 2) {
          const s = troops[f] - 1;
          if (s > maxSup) maxSup = s;
        }
      }
      enemyChainAtk[e] = direct + Math.floor(maxSup * 0.5);
    }

    // 각 내 구니에 대한 현재(계획 전) 기준 위협도
    const baseThreat = new Float64Array(NPROV);
    const preEmptThreat = new Float64Array(NPROV);
    for (let idx = 0; idx < mine.length; idx++) {
      const p = mine[idx];
      const th = computeProvinceThreat(p, troops[p], castle[p], wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring);
      baseThreat[p] = th.anyProb;
      preEmptThreat[p] = th.beforeMeProb;
    }

    return {
      me, owner, troops, castle, gold, reserve, round, scores,
      wellCounts, wellTotal, mOrder, rankOf, mine,
      curGain, estTotal, oppWeights, leaderFactor, provTie,
      isScoring, isFinal, roundsToScore, scoringMult,
      adjEnemies, adjNeutrals, adjFriends, isFrontier, hasEnemyAdj,
      distToFront, enemyDirectAtk, enemyChainAtk,
      baseThreat, preEmptThreat,
      W,
    };
  }

  /**
   * 내 구니 p(병력 defTroops, 성 hasCastle)에 대한 인접 적들의 점령 위협 확률 추정.
   * 반환: { anyProb, beforeMeProb, worstOpp }
   */
  function computeProvinceThreat(p, defTroops, hasCastle, wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralizedSet) {
    const nbs = NB[p];
    const bonus = hasCastle ? 2 : 0;
    const myWell = wellCounts[me];
    let staySafe = 1.0;
    let staySafeBefore = 1.0;
    let maxSingle = 0;
    let worstOpp = -1;

    for (let j = 0; j < nbs.length; j++) {
      const e = nbs[j];
      if (neutralizedSet && (neutralizedSet[0] === e || neutralizedSet[1] === e)) continue;
      const oe = owner[e];
      if (oe === null || oe === me) continue;
      const nDirect = enemyDirectAtk[e];
      const nChain = enemyChainAtk[e];
      if (nDirect <= 0 && nChain <= 1) continue;

      // 직접 공격이 가능하면 직접 병력 + 약간의 연계 가능성 반영
      const nAtk = nDirect > 0 ? Math.max(nDirect, Math.round(nDirect * 0.75 + nChain * 0.25)) : Math.max(1, nChain - 1);
      const oppWell = wellCounts[oe];
      const otherWell = Math.max(0, wellTotal - myWell - oppWell);
      const ev = battleEval(oppWell + nAtk, myWell + defTroops, otherWell, nAtk + defTroops, bonus);
      const wp = ev.winProb;
      if (wp <= 0.04) continue;

      // 적이 실제로 공격을 실행할 확률 추정 (승률이 높고 점수 라운드이며 직접 병력이 클수록 높음)
      const directFactor = nDirect > 0 ? 1.0 : 0.35;
      const scoreBoost = isScoring ? 1.18 : 0.92;
      const attackLikelihood = Math.min(0.95, directFactor * scoreBoost * (0.20 + 0.80 * wp));
      const pCap = wp * attackLikelihood;

      if (pCap > maxSingle) {
        maxSingle = pCap;
        worstOpp = oe;
      }
      staySafe *= (1 - pCap);
      if (rankOf[oe] < rankOf[me]) {
        staySafeBefore *= (1 - pCap);
      }
    }

    return {
      anyProb: 1 - staySafe,
      beforeMeProb: 1 - staySafeBefore,
      worstOpp,
    };
  }

  /**
   * 후보 진군 패키지(0, 1, 2개 진군) 생성
   */
  function generateMarchPackages(ctx) {
    const { me, owner, troops, castle, wellCounts, wellTotal, mine,
      isScoring, scoringMult, oppWeights, leaderFactor, provTie, baseThreat, preEmptThreat,
      distToFront, adjEnemies, adjNeutrals, rankOf, W } = ctx;

    const myWell = wellCounts[me];
    const singleAttacks = [];
    const singleMoves = [];
    const chains = [];

    // 1. 단일 공격 및 단일 아군 이동 후보 수집
    for (let idx = 0; idx < mine.length; idx++) {
      const u = mine[idx];
      const tu = troops[u];
      if (tu < 2) continue;
      const nbs = NB[u];
      const uThreat = baseThreat[u];
      const uPreempt = preEmptThreat[u];

      for (let j = 0; j < nbs.length; j++) {
        const v = nbs[j];
        const ov = owner[v];
        if (ov !== me) {
          // 적 또는 중립 공격
          const dc = ov === null ? GRAY : ov;
          const defWell = wellCounts[dc];
          const otherWell = Math.max(0, wellTotal - myWell - defWell);
          const m = troops[v];
          const bonus = castle[v] ? 2 : 0;

          // 시험할 파병 수 n 후보: 전원(tu-1), 그리고 본진 방어 여분 남기기
          const nList = [tu - 1];
          if (tu >= 4 && (uThreat > 0.08 || adjEnemies[u].length > 0)) nList.push(tu - 2);
          if (tu >= 5 && uThreat > 0.22) nList.push(tu - 3);
          if (tu >= 3 && m === 0 && !castle[v] && nList.indexOf(Math.min(2, tu - 1)) < 0) {
            nList.push(Math.min(2, tu - 1));
          }

          const swing = provinceSwingValue(owner, castle, v, me, me, scoringMult, oppWeights);
          const oppLeaderBonus = (ov !== null ? leaderFactor[ov] : 0) * 0.65 * W.leaderTargetW;
          const tempoBonus = (ov !== null && rankOf[me] < rankOf[ov] && troops[v] >= 3) ? 0.45 * W.tempoW : 0;

          for (let ni = 0; ni < nList.length; ni++) {
            const n = nList[ni];
            if (n < 1) continue;
            const ev = battleEval(myWell + n, defWell + m, otherWell, n + m, bonus);
            // 승률 0~10%인 무모한 자살 공격은 가지치기 (단, R6 막판 절박한 경우 약간 완화)
            const minWp = ctx.isFinal ? 0.10 : 0.16;
            if (ev.winProb < minWp) continue;

            const effWp = ev.winProb * (1 - 0.5 * uPreempt);
            const leavePen = (tu - n === 1 && adjEnemies[u].length > 0) ? (isScoring ? 1.4 : 0.8) : 0;
            const quick = effWp * (swing + oppLeaderBonus + tempoBonus + (castle[v] ? 0.9 : 0))
              - (1 - ev.winProb) * (0.45 + 0.12 * n)
              - leavePen + provTie[v] + provTie[u] * 0.5;
            singleAttacks.push({
              order: { prov: u, kind: 'march', to: v, n },
              quick,
              winProb: ev.winProb,
            });
          }
        } else {
          // 아군 구니로 병력 이동 (후방 -> 전선 집결 또는 위협 구니 보강)
          const vThreat = baseThreat[v];
          const moveForward = distToFront[v] < distToFront[u] || vThreat > uThreat + 0.08
            || (adjEnemies[v].length + adjNeutrals[v].length > adjEnemies[u].length + adjNeutrals[u].length);
          if (!moveForward && uThreat < 0.05 && vThreat < 0.12) continue;

          const nList = [tu - 1];
          if (tu >= 4 && adjEnemies[u].length > 0) nList.push(tu - 2);
          for (let ni = 0; ni < nList.length; ni++) {
            const n = nList[ni];
            if (n < 1) continue;
            const quick = (vThreat > 0.15 ? vThreat * 3.5 * (castle[v] ? 1.4 : 1.0) : 0)
              + (distToFront[u] - distToFront[v]) * 0.85
              + 0.22 * n
              - (tu - n === 1 && adjEnemies[u].length > 0 ? 1.2 : 0)
              + provTie[v];
            singleMoves.push({
              order: { prov: u, kind: 'march', to: v, n },
              quick,
            });
          }
        }
      }
    }

    // 2. 2연계 창끝(Spearhead) 진군: u -> v (아군 보강) 후 v -> w (합동 공격!)
    for (let idx = 0; idx < mine.length; idx++) {
      const u = mine[idx];
      const tu = troops[u];
      if (tu < 2) continue;
      const n1 = tu - 1;
      const nbsU = NB[u];
      for (let j = 0; j < nbsU.length; j++) {
        const v = nbsU[j];
        if (owner[v] !== me) continue;
        // v는 보강 후 troops[v] + n1 병력이 됨
        const combined = troops[v] + n1;
        if (combined < 3) continue;
        const nbsV = NB[v];
        for (let k = 0; k < nbsV.length; k++) {
          const w = nbsV[k];
          const ow = owner[w];
          if (ow === me) continue;
          const dc = ow === null ? GRAY : ow;
          const defWell = wellCounts[dc];
          const otherWell = Math.max(0, wellTotal - myWell - defWell);
          const m = troops[w];
          const bonus = castle[w] ? 2 : 0;

          const n2Opts = [combined - 1];
          if (combined >= 5 && adjEnemies[v].length > 0) n2Opts.push(combined - 2);

          const soloN = Math.max(0, troops[v] - 1);
          const soloWp = soloN >= 1
            ? battleEval(myWell + soloN, defWell + m, otherWell, soloN + m, bonus).winProb
            : 0;
          const swing = provinceSwingValue(owner, castle, w, me, me, scoringMult, oppWeights);

          for (let oi = 0; oi < n2Opts.length; oi++) {
            const n2 = n2Opts[oi];
            const ev = battleEval(myWell + n2, defWell + m, otherWell, n2 + m, bonus);
            if (ev.winProb < 0.25) continue;
            // 단독 v->w 보다 확실히 낫거나, v에 여분 방어병력을 남길 수 있는 경우 채택
            const leavesMoreDef = (combined - n2) > (troops[v] - soloN);
            if (ev.winProb < soloWp + 0.06 && troops[v] >= 2 && !leavesMoreDef) continue;

            const quick = ev.winProb * (1 - 0.5 * preEmptThreat[v]) * (swing + (castle[w] ? 0.9 : 0))
              - (1 - ev.winProb) * (0.5 + 0.1 * n2) + provTie[w];
            chains.push({
              orders: [
                { prov: u, kind: 'march', to: v, n: n1 },
                { prov: v, kind: 'march', to: w, n: n2 },
              ],
              quick,
            });
          }
        }
      }
    }

    singleAttacks.sort((a, b) => b.quick - a.quick);
    singleMoves.sort((a, b) => b.quick - a.quick);
    chains.sort((a, b) => b.quick - a.quick);

    const topAtk = singleAttacks.slice(0, 9);
    const topMov = singleMoves.slice(0, 5);
    const topChn = chains.slice(0, 6);

    const packages = [[]]; // 빈 진군 패키지
    const seenKey = new Set(['']);
    const pushPkg = (arr) => {
      const key = arr.map((o) => `${o.prov}>${o.to}:${o.n}`).join('|');
      if (seenKey.has(key)) return;
      seenKey.add(key);
      packages.push(arr);
    };

    for (let i = 0; i < topAtk.length; i++) pushPkg([topAtk[i].order]);
    for (let i = 0; i < topMov.length; i++) pushPkg([topMov[i].order]);
    for (let i = 0; i < topChn.length; i++) pushPkg(topChn[i].orders);

    // 2개 조합: 공격+공격, 공격+보강(또는 공격 후 빈집 채우기 backfill)
    const pairs = [];
    const atkCap = Math.min(6, topAtk.length);
    for (let i = 0; i < atkCap; i++) {
      const a1 = topAtk[i];
      for (let j = i + 1; j < atkCap; j++) {
        const a2 = topAtk[j];
        if (a1.order.prov === a2.order.prov) continue;
        // 같은 목표에 두 번 때리는 것도 허용(1차 실패/약화 시 2차 마무리), 단 서로 다른 출발지
        pairs.push({ orders: [a1.order, a2.order], quick: a1.quick + a2.quick });
      }
      for (let j = 0; j < Math.min(4, topMov.length); j++) {
        const m2 = topMov[j];
        if (a1.order.prov === m2.order.prov) continue;
        // a1이 떠난 뒤 m2가 a1.prov를 채우는 경우(backfill): a1 먼저, m2 나중!
        pairs.push({ orders: [a1.order, m2.order], quick: a1.quick + m2.quick + (m2.order.to === a1.order.prov ? 0.9 : 0) });
      }
    }
    pairs.sort((a, b) => b.quick - a.quick);
    for (let i = 0; i < Math.min(10, pairs.length); i++) pushPkg(pairs[i].orders);

    return packages;
  }

  /**
   * 후보 축성/징병/징세 구니 우선순위 정렬
   */
  function rankSupportProvs(ctx) {
    const { me, owner, troops, castle, reserve, round, mine, provTie,
      isScoring, isFinal, baseThreat, adjEnemies, adjNeutrals, distToFront, W } = ctx;

    const buildRank = [];
    const recruitRank = [];
    const taxRank = [];

    for (let idx = 0; idx < mine.length; idx++) {
      const p = mine[idx];
      const th = baseThreat[p];
      const hasE = adjEnemies[p].length > 0;
      const hasN = adjNeutrals[p].length > 0;

      // 축성 후보 점수
      if (!castle[p]) {
        const survive = 1 - th;
        const frontierVal = isFinal ? 0 : ((hasE ? 1.4 : (hasN ? 0.65 : 0.15)) + NB[p].length * 0.14) * W.frontierCastleW;
        const safeBonus = survive * (isScoring ? 3.0 : 2.2);
        const sc = safeBonus + frontierVal - th * 2.5 + provTie[p];
        buildRank.push({ prov: p, sc });
      }

      // 징병 후보 점수
      if (reserve[me] > 0) {
        const defNeed = th > 0.05
          ? th * (castle[p] ? 4.2 : 2.8) * (troops[p] <= 2 ? 1.45 : 1.0) * (isScoring ? 1.55 : 1.0)
          : 0;
        // 전선/중립 인접 발판 가치 (다음 라운드 공격 준비 — 막판 R6에는 공격용 징병 불필요)
        const stageVal = isFinal ? 0
          : ((hasE ? 1.15 : 0) + (hasN ? 0.95 : 0) + (distToFront[p] === 1 ? 0.5 : 0))
            * (troops[p] <= 4 ? 1.15 : 0.65);
        const sc = defNeed * W.defenseW + stageVal * W.recruitW + provTie[p];
        recruitRank.push({ prov: p, sc });
      }

      // 징세 후보 점수: 성 있으면 +3, 없으면 +2. 활동성 낮은 후방/병력 적은 구니 우선
      const taxGain = castle[p] ? 3 : 2;
      const busyPen = (troops[p] >= 3 && (hasE || hasN) ? 0.6 : 0) + th * 1.2;
      taxRank.push({ prov: p, gain: taxGain, sc: taxGain * 2.0 - busyPen + provTie[p] });
    }

    buildRank.sort((a, b) => b.sc - a.sc);
    recruitRank.sort((a, b) => b.sc - a.sc);
    taxRank.sort((a, b) => b.sc - a.sc);

    return { buildRank, recruitRank, taxRank };
  }

  /**
   * 단일 계획(orders)을 공개 정보 + 정확한 안개 우물 기대값으로 평가한다.
   */
  function evaluatePlan(ctx, orders, W) {
    const { me, owner, troops, castle, gold, reserve, round, scores,
      wellCounts, wellTotal, rankOf, mine, oppWeights, leaderFactor,
      isScoring, isFinal, roundsToScore, scoringMult,
      adjEnemies, adjNeutrals, distToFront,
      enemyDirectAtk, enemyChainAtk, preEmptThreat } = ctx;

    // 1. 경량 상태 복사
    const simTroops = troops.slice();
    const simWell = wellCounts.slice();
    let simWellTotal = wellTotal;
    let simGold = gold[me];
    let simReserve = reserve[me];

    let taxOrder = null, recruitOrder = null, buildOrder = null;
    const marches = [];
    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      if (o.kind === 'tax') taxOrder = o;
      else if (o.kind === 'recruit') recruitOrder = o;
      else if (o.kind === 'build') buildOrder = o;
      else if (o.kind === 'march') marches.push(o);
    }

    // Phase 1: 징세
    let taxGain = 0;
    if (taxOrder) {
      taxGain = castle[taxOrder.prov] ? 3 : 2;
      simGold += taxGain;
    }

    // Phase 2: 징병 (모든 진군 전에 처리되어 방어력 즉시 상승!)
    let recruited = 0;
    if (recruitOrder && simReserve > 0) {
      recruited = Math.min(2, simReserve);
      simReserve -= recruited;
      simTroops[recruitOrder.prov] += recruited;
    }

    // Phase 3: 진군 (최대 2개, 순서대로 평가)
    // battles: [{ from, to, defender, n, winProb, expAttSurv, expDefSurv, targetHasCastle }]
    const battles = [];
    let wellQualityDelta = 0;
    let marchCancelRisk = 0;
    let tempoBonus = 0;

    for (let mi = 0; mi < marches.length; mi++) {
      const m = marches[mi];
      const u = m.prov;
      const v = m.to;
      if (simTroops[u] < 2) continue; // 취소되는 무의미한 진군
      const n = Math.min(m.n, simTroops[u] - 1);
      if (n <= 0) continue;

      // 내 진군 순서보다 먼저 움직이는 적이 u를 선제 점령할 위험
      const preempt = preEmptThreat[u];
      if (preempt > 0.05) marchCancelRisk += preempt;

      if (owner[v] === me) {
        // 아군 이동
        simTroops[u] -= n;
        simTroops[v] += n;
      } else {
        // 전투! (같은 목표에 2연타인 경우 1차 실패 조건부로 근사)
        simTroops[u] -= n;
        const prevSame = battles.length === 1 && battles[0].to === v ? battles[0] : null;
        const dOwner = owner[v];
        const dc = dOwner === null ? GRAY : dOwner;
        const mDef = prevSame ? Math.max(0, Math.round(prevSame.expDefSurv)) : simTroops[v];
        const bonus = castle[v] ? 2 : 0;

        const Wa = simWell[me] + n;
        const Wd = simWell[dc] + mDef;
        const Wother = Math.max(0, simWellTotal - simWell[me] - simWell[dc]);
        const ev = battleEval(Wa, Wd, Wother, n + mDef, bonus);

        // 선제 취소 확률 반영
        const effWin = ev.winProb * (1 - 0.55 * preempt);

        // 비점수 라운드(우물이 안 비워짐)에서 우물에 남는 내 토큰 vs 적 토큰 변화 추적
        const expLeftA = Math.max(0, Wa - ev.expDrawA);
        const expLeftD = Math.max(0, Wd - ev.expDrawD);
        const expLeftOther = Math.max(0, Wother - Math.max(0, (n + mDef) - ev.expDrawA - ev.expDrawD));

        if (!isScoring) {
          // 내 색 토큰이 우물에 남으면 다음 전투에 유리, 회색/적 색이 빠지면 유리
          wellQualityDelta += (expLeftA - simWell[me]) * 0.22;
          if (dc === GRAY) {
            wellQualityDelta += (simWell[GRAY] - expLeftD) * 0.12;
          }
        }

        // 다음 2차 진군 계산용 기대 우물 상태 갱신
        const scaleOther = Wother > 0 ? expLeftOther / Wother : 0;
        for (let c = 0; c < 5; c++) {
          if (c === me) simWell[c] = expLeftA;
          else if (c === dc) simWell[c] = expLeftD;
          else simWell[c] *= scaleOther;
        }
        simWellTotal = expLeftA + expLeftD + expLeftOther;

        // 진군 순서가 적보다 앞서고 적 병력이 큰 구니를 선제 타격하면 적의 진군을 취소시키는 보너스
        if (dOwner !== null && rankOf[me] < rankOf[dOwner] && troops[v] >= 3) {
          tempoBonus += effWin * (0.45 + 0.15 * Math.min(4, troops[v] - 2));
        }

        if (prevSame) {
          // 같은 목표에 2연타: 합산 점령 확률 = p1 + (1 - p1) * p2
          const p1 = prevSame.winProb;
          const p2 = effWin;
          prevSame.winProb = p1 + (1 - p1) * p2;
          prevSame.expAttSurv = (p1 * prevSame.expAttSurv + (1 - p1) * p2 * ev.expAttSurv) / Math.max(1e-6, prevSame.winProb);
          prevSame.rawWinSum += ev.winProb;
        } else {
          battles.push({
            from: u,
            to: v,
            defender: dOwner,
            n,
            winProb: effWin,
            rawWinProb: ev.winProb,
            rawWinSum: ev.winProb,
            expAttSurv: ev.expAttSurv,
            expDefSurv: ev.expDefSurv,
            targetHasCastle: castle[v],
          });
        }
      }
    }

    // Phase 4: 축성 (진군 후 처리 — 구니 생존 시에만 성공)
    let buildProb = 0;
    let buildProv = -1;
    let goldSpentOnBuild = 0;
    if (buildOrder && !castle[buildOrder.prov] && simGold >= BUILD_COST) {
      buildProv = buildOrder.prov;
      const thB = computeProvinceThreat(
        buildProv, simTroops[buildProv], false,
        simWell, simWellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring
      );
      buildProb = Math.max(0.05, 1 - thB.anyProb);
      goldSpentOnBuild = BUILD_COST * buildProb;
      simGold -= goldSpentOnBuild;
    }

    // 2. 전투 결과 조합(최대 2^2 = 4개)에 대한 정확한 기대 점수 & 지방 1위 가치 계산
    const simOwner = owner.slice();
    const simCastle = castle.slice();
    if (buildProv >= 0 && buildProb >= 0.5) {
      // 기대값 근사: 아래에서 buildProb 비례로 별도 정밀 반영할 것이므로 simCastle은 그대로 두고 buildScore를 정확히 더함
    }
    const nb = battles.length;
    const nComb = 1 << nb;
    const expGain = [0, 0, 0, 0];
    const tmpGain = [0, 0, 0, 0];
    let expFinalWinValue = 0;
    let expRegionBonusDiff = 0;

    // 축성 시 구니의 성 보너스 기대값 (buildProb * 1 VP)
    const expBuildVp = buildProv >= 0 ? buildProb : 0;

    for (let mask = 0; mask < nComb; mask++) {
      let prob = 1.0;
      for (let b = 0; b < nb; b++) {
        const win = (mask & (1 << b)) !== 0;
        prob *= win ? battles[b].winProb : (1 - battles[b].winProb);
        simOwner[battles[b].to] = win ? me : battles[b].defender;
      }
      if (prob <= 1e-6) continue;

      boardScoreGain(simOwner, simCastle, tmpGain);
      tmpGain[me] += expBuildVp;

      for (let q = 0; q < 4; q++) expGain[q] += prob * tmpGain[q];

      // 지방 1위 보너스 별도 추출 (regionW 민감도)
      let myReg = 0, maxOppReg = 0;
      for (let r = 0; r < NREG; r++) {
        const rp = REGION_PROVS[r];
        let c0 = 0, c1 = 0, c2 = 0, c3 = 0;
        for (let j = 0; j < rp.length; j++) {
          const o = simOwner[rp[j]];
          if (o === 0) c0++; else if (o === 1) c1++; else if (o === 2) c2++; else if (o === 3) c3++;
        }
        const cs = [c0, c1, c2, c3];
        const top = Math.max(c0, c1, c2, c3);
        if (top === 0) continue;
        const nTop = (c0 === top ? 1 : 0) + (c1 === top ? 1 : 0) + (c2 === top ? 1 : 0) + (c3 === top ? 1 : 0);
        const pts = nTop === 1 ? 3 : 1;
        if (cs[me] === top) myReg += pts;
        let oppTopR = 0;
        for (let q = 0; q < 4; q++) if (q !== me && cs[q] === top && pts > oppTopR) oppTopR = pts;
        maxOppReg += oppTopR;
      }
      expRegionBonusDiff += prob * (myReg - maxOppReg);

      // 6라운드(최종 점수)인 경우 실제 승패·공동승·마진 직접 계산!
      if (isFinal) {
        const fin = [
          scores[0] + tmpGain[0],
          scores[1] + tmpGain[1],
          scores[2] + tmpGain[2],
          scores[3] + tmpGain[3],
        ];
        const myF = fin[me];
        let maxOppF = -Infinity;
        let tiedWithMax = 0;
        for (let q = 0; q < 4; q++) {
          if (q === me) continue;
          if (fin[q] > maxOppF) { maxOppF = fin[q]; tiedWithMax = 1; }
          else if (fin[q] === maxOppF) tiedWithMax++;
        }
        let wv = 0;
        if (myF > maxOppF) wv = 6.0 + Math.min(4.0, (myF - maxOppF) * 0.5);
        else if (myF === maxOppF) wv = 2.5 / (tiedWithMax + 1);
        else wv = Math.max(-4.0, (myF - maxOppF) * 0.6);
        expFinalWinValue += prob * wv;
      }
    }

    // simOwner 원복
    for (let b = 0; b < nb; b++) simOwner[battles[b].to] = battles[b].defender;

    // 3. 내 구니 방어 위험 평가 (계획 실행 후 남는 병력 기준!)
    // 점령 확률이 높은 공격 대상은 적 반격 원천에서 감쇠
    const neutralized = [-1, -1];
    for (let b = 0; b < nb; b++) {
      if (battles[b].winProb >= 0.65) neutralized[b] = battles[b].to;
    }

    let defenseLoss = 0;
    let lowGarrisonPen = 0;
    const defUrgency = isScoring ? 1.55 : (roundsToScore === 1 ? 1.15 : 0.90);

    for (let idx = 0; idx < mine.length; idx++) {
      const p = mine[idx];
      const tNow = simTroops[p];
      const th = computeProvinceThreat(
        p, tNow, castle[p],
        simWell, simWellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized
      );
      if (th.anyProb > 0.02) {
        const opp = th.worstOpp >= 0 ? th.worstOpp : (me + 1) % 4;
        const lossSwing = Math.max(1.5, -provinceSwingValue(owner, castle, p, opp, me, scoringMult, oppWeights));
        const leaderMult = 1 + 0.18 * leaderFactor[opp] * W.leaderTargetW;
        defenseLoss += th.anyProb * lossSwing * leaderMult * defUrgency;

        // 점수 라운드 직전/당일 큰 적 스택 옆에 병력 1로 비워두는 치명적 실수 추가 억제
        if (tNow <= 1 && !castle[p]) {
          let maxAdjE = 0;
          const es = adjEnemies[p];
          for (let j = 0; j < es.length; j++) {
            if (es[j] === neutralized[0] || es[j] === neutralized[1]) continue;
            if (troops[es[j]] > maxAdjE) maxAdjE = troops[es[j]];
          }
          if (maxAdjE >= 3) {
            lowGarrisonPen += (isScoring ? 2.4 : 1.1) * Math.min(2.0, (maxAdjE - 1) * 0.45);
          }
        }
      }
    }

    // 4. 공격 품질 및 우물 승률 보정
    let attackScore = 0;
    let riskPenalty = 0;
    for (let b = 0; b < nb; b++) {
      const bt = battles[b];
      const lFac = bt.defender !== null ? leaderFactor[bt.defender] : 0;
      const targetVal = 1.0 + (bt.targetHasCastle ? 1.1 : 0) + lFac * 0.55 * W.leaderTargetW;
      attackScore += bt.winProb * targetVal;
      // 승률이 낮은 도박성 전투에 감점 (wellBiasW), 승률이 높고 생존 병력이 많으면 가산
      if (bt.rawWinProb < 0.50) {
        riskPenalty += (0.50 - bt.rawWinProb) * (1.2 + 0.25 * bt.n);
      } else {
        attackScore += (bt.rawWinProb - 0.50) * 0.45 + Math.min(2.0, bt.expAttSurv) * 0.15 * bt.winProb;
      }
      // 점령 후 방어 불가능한 1병력짜리 고립 돌출부 약간 감안 (비점수 라운드만)
      if (!isScoring && bt.expAttSurv < 1.3 && adjEnemies[bt.to].length >= 2) {
        riskPenalty += 0.25 * bt.winProb;
      }
    }

    // 5. 축성 장기 가치 (방어 +2, 다음 징세 +3금, 남은 점수 라운드 반영)
    let castleScore = 0;
    if (buildProv >= 0) {
      const futureRounds = ROUNDS - round; // 0..5
      const futureDefVal = futureRounds > 0
        ? (adjEnemies[buildProv].length > 0 ? 1.35 : (adjNeutrals[buildProv].length > 0 ? 0.65 : 0.25))
          * Math.min(1.5, futureRounds * 0.35) * W.frontierCastleW
        : 0;
      // R1~R3에 지은 성은 R3+R6 2번 점수 + 징세 효율
      const vpLongTerm = (round <= 3 ? 2.0 : 1.0) + (futureRounds >= 2 ? 0.45 : 0);
      castleScore = buildProb * (vpLongTerm * W.castleW + futureDefVal);
    }

    // 6. 경제(금) 가치 — 6라운드 남은 금은 0점!
    let goldScore = 0;
    if (!isFinal) {
      const remBuildOps = ROUNDS - round; // 앞으로 축성 가능한 라운드 수
      let uncastled = 0;
      for (let idx = 0; idx < mine.length; idx++) {
        if (!castle[mine[idx]] && mine[idx] !== buildProv) uncastled++;
      }
      // 성 지을 구니가 있거나 앞으로 먹을 구니를 위해 금 3~6 확보가 핵심
      const needCastles = Math.min(remBuildOps, Math.max(1, uncastled + 1));
      const targetGold = Math.min(6, needCastles * BUILD_COST);
      // 0..3 구간은 매우 높은 한계가치, 3..6은 중간, 6 초과는 거의 0
      const gClamped = Math.min(simGold, targetGold);
      const gTier1 = Math.min(gClamped, 3);
      const gTier2 = Math.max(0, gClamped - 3);
      goldScore = (gTier1 * 0.62 + gTier2 * 0.28) * W.goldW;
      // R5에서 금 3을 채워두면 R6에 징세 없이 바로 축성+2진군 가능!
      if (round === 5 && simGold >= 3 && uncastled >= 1) goldScore += 0.45 * W.goldW;
    }

    // 7. 병력 배치·전선 집결 가치 (비최종 라운드: 다음 라운드 타격력)
    let troopPosScore = 0;
    if (!isFinal) {
      let frontTroops = 0;
      let strikeReady = 0;
      for (let idx = 0; idx < mine.length; idx++) {
        const p = mine[idx];
        const t = simTroops[p];
        const d = distToFront[p];
        if (d <= 1) {
          frontTroops += Math.min(t, 6);
          if (t >= 4) strikeReady += 0.45 + 0.15 * Math.min(t - 4, 3);
        } else if (d === 2) {
          frontTroops += Math.min(t, 4) * 0.45;
        }
      }
      troopPosScore = (recruited * 0.35 + frontTroops * 0.09 + strikeReady * 0.38) * W.recruitW;
    }

    // 8. 종합 점수 결합
    const totalProjected = [
      scores[0] + expGain[0] * scoringMult,
      scores[1] + expGain[1] * scoringMult,
      scores[2] + expGain[2] * scoringMult,
      scores[3] + expGain[3] * scoringMult,
    ];
    const leaderFocus = 0.55 + 0.10 * W.leaderTargetW;
    const scoreAdv = relAdv4(totalProjected, me, leaderFocus);

    const total =
      scoreAdv * W.scoreW
      + expFinalWinValue * (1.2 + 0.5 * W.scoreW)
      + expRegionBonusDiff * 0.35 * W.regionW * (isScoring ? 1.4 : 0.85)
      + castleScore
      + attackScore * W.attackW
      - riskPenalty * W.wellBiasW
      + wellQualityDelta * W.wellBiasW
      - (defenseLoss + lowGarrisonPen) * W.defenseW
      + goldScore
      + troopPosScore
      + (tempoBonus - marchCancelRisk * 0.9) * W.tempoW;

    return total;
  }

  /**
   * 주어진 진군 패키지 M에 대해 남은 구니·슬롯에 최적의 (축성, 징병, 징세) 조합을 붙여 평가
   */
  function searchBestPlan(ctx, rand, W) {
    const { mine, gold, castle, isFinal } = ctx;
    if (mine.length === 0) return [];

    const marchPkgs = generateMarchPackages(ctx);
    const { buildRank, recruitRank, taxRank } = rankSupportProvs(ctx);

    let bestOrders = [];
    let bestScore = -Infinity;

    const used = new Uint8Array(NPROV);

    for (let pi = 0; pi < marchPkgs.length; pi++) {
      const mPkg = marchPkgs[pi];
      const remSlots = 4 - mPkg.length;

      used.fill(0);
      for (let i = 0; i < mPkg.length; i++) used[mPkg[i].prov] = 1;

      // 사용 가능한 상위 축성·징병·징세 구니 추려내기
      const bOpts = [-1];
      for (let i = 0; i < buildRank.length && bOpts.length < 3; i++) {
        if (!used[buildRank[i].prov]) bOpts.push(buildRank[i].prov);
      }
      const rOpts = [-1];
      for (let i = 0; i < recruitRank.length && rOpts.length < 3; i++) {
        if (!used[recruitRank[i].prov]) rOpts.push(recruitRank[i].prov);
      }

      // 남은 슬롯이 0이면 바로 평가
      if (remSlots <= 0) {
        const sc = evaluatePlan(ctx, mPkg, W);
        if (sc > bestScore + 1e-9 || (Math.abs(sc - bestScore) <= 1e-9 && rand() > 0.5)) {
          bestScore = sc;
          bestOrders = mPkg;
        }
        continue;
      }

      for (let bi = 0; bi < bOpts.length; bi++) {
        const bp = bOpts[bi];
        for (let ri = 0; ri < rOpts.length; ri++) {
          const rp = rOpts[ri];
          if (bp >= 0 && bp === rp) continue;

          const baseCount = (bp >= 0 ? 1 : 0) + (rp >= 0 ? 1 : 0);
          if (baseCount > remSlots) continue;

          // 징세 가능 여부 및 최선의 남은 징세 구니 찾기
          let bestTaxProv = -1;
          let bestTaxGain = 0;
          if (baseCount < remSlots) {
            for (let ti = 0; ti < taxRank.length; ti++) {
              const tp = taxRank[ti].prov;
              if (!used[tp] && tp !== bp && tp !== rp) {
                bestTaxProv = tp;
                bestTaxGain = taxRank[ti].gain;
                break;
              }
            }
          }

          // 축성인데 금이 부족하면 징세가 필수(징세해도 금<3이면 축성 불가)
          const myGold = gold[ctx.me];
          const needTaxForBuild = bp >= 0 && myGold < BUILD_COST;
          if (needTaxForBuild && (bestTaxProv < 0 || myGold + bestTaxGain < BUILD_COST)) continue;

          // 시험할 tax 여부: [false] 또는 [true] 또는 둘 다
          const tryNoTax = !needTaxForBuild;
          const tryWithTax = bestTaxProv >= 0 && (!isFinal || needTaxForBuild);

          for (let tMode = 0; tMode < 2; tMode++) {
            const doTax = tMode === 1;
            if (!doTax && !tryNoTax) continue;
            if (doTax && !tryWithTax) continue;

            // 순서: 징세 -> 징병 -> 진군(패키지 순서 유지!) -> 축성
            const orders = [];
            if (doTax) orders.push({ prov: bestTaxProv, kind: 'tax' });
            if (rp >= 0) orders.push({ prov: rp, kind: 'recruit' });
            for (let i = 0; i < mPkg.length; i++) orders.push(mPkg[i]);
            if (bp >= 0) orders.push({ prov: bp, kind: 'build' });

            const sc = evaluatePlan(ctx, orders, W);
            if (sc > bestScore + 1e-9 || (Math.abs(sc - bestScore) <= 1e-9 && rand() > 0.5)) {
              bestScore = sc;
              bestOrders = orders;
            }
          }
        }
      }
    }

    return bestOrders;
  }

  function choose(game, rng, weights) {
    if (!game || game.isOver || game.phase !== 'plan') return null;
    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;
    const ctx = buildContext(game, rand, W);
    const orders = searchBestPlan(ctx, rand, W);
    // 반환 객체는 독립 복사본
    return {
      type: 'plan',
      orders: orders.map((o) => (o.kind === 'march'
        ? { prov: o.prov, kind: 'march', to: o.to, n: o.n }
        : { prov: o.prov, kind: o.kind })),
    };
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES, randomPlan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DaimyoAI = api;
}(typeof self !== 'undefined' ? self : this));
