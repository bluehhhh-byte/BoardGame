/* 안개의 다이묘 (Daimyo of Mist) AI v2 — UMD: 전역 DaimyoAI
 * Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES, randomPlan }
 *
 * HIDDEN INFO RULE:
 *   동시 계획 게임이므로 game.plans(다른 좌석의 제출된 계획)와 game._rngState 를 절대 읽지 않는다.
 *   공개 정보(owner, troops, castle, gold, reserve, well, round, phase, current, scores, tiebreak)만 사용한다.
 *
 * v2 핵심 대응:
 *   - 실제 일본 38구니 / 7지방 / 78연결 (PROV, NB, REGIONS 를 엔진에서 동적 참조, 개수 하드코딩 금지)
 *   - 계절당 최대 5장(징세 1, 징병 1, 진군 2, 축성 1, 내 구니당 최대 1장)
 *   - 행동 종류 4가지의 실행 순서가 매 계절 무작위로 섞임(4! = 24 순열의 정확한 결합 확률로 평가)
 *   - 안개 탑(시작 낭인 7개, k = n+m 뽑기, 성 +2) 다변량 초기하분포 + 캐시 + 선행 좌석 탑 희석 추정
 */
(function (root) {
  'use strict';

  const DaimyoEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.DaimyoEngine;

  const { PROV, NB, REGIONS, ROUNDS, GRAY, BUILD_COST } = DaimyoEngine;
  const NPROV = PROV.length;
  const NREG = REGIONS.length;
  const MAX_ORDERS = 5;

  // 지방별 구니 인덱스 사전 계산 (동적 크기)
  const REGION_PROVS = Array.from({ length: NREG }, (_, r) =>
    PROV.map((pv, i) => (pv.region === r ? i : -1)).filter((i) => i >= 0)
  );
  const REGION_SIZE = REGION_PROVS.map((rp) => rp.length);

  // 이항계수 테이블 C[n][k] (n <= 80) — 안개 탑 초기하분포 전투 계산용
  const MAX_BINOM = 80;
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
    let r = 1;
    const kk = k > n - k ? n - k : k;
    for (let i = 1; i <= kk; i++) r = (r * (n - kk + i)) / i;
    return r;
  }

  // 전투 평가 메모이제이션 캐시 (상태 독립 순수 함수이므로 전역 캐시 안전, 결정성 100% 유지)
  const BATTLE_CACHE = new Map();
  const BATTLE_CACHE_MAX = 16384;

  /**
   * 안개 탑 전투의 정확한 승률·기대 생존 병력·기대 추출 수 계산 (다변량 초기하분포)
   * Wa: 탑+투입 공격색 총수, Wd: 탑+투입 방어색 총수, Wother: 나머지 색 총수,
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
    const bFlag = bonus > 0 ? 1 : 0;
    let key = -1;
    if (Wa < 64 && Wd < 64 && Wother < 64 && k < 64) {
      key = ((((Wa * 64 + Wd) * 64 + Wother) * 64 + k) * 2) + bFlag;
      const hit = BATTLE_CACHE.get(key);
      if (hit !== undefined) return hit;
    }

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
    const res = {
      winProb: winW / denom,
      expAttSurv: winW > 0 ? attSurvW / winW : 0,
      expDefSurv: loseW > 0 ? defSurvW / loseW : 0,
      expDrawA: drawAW / denom,
      expDrawD: drawDW / denom,
    };
    if (key >= 0) {
      if (BATTLE_CACHE.size >= BATTLE_CACHE_MAX) BATTLE_CACHE.clear();
      BATTLE_CACHE.set(key, res);
    }
    return res;
  }

  /**
   * 특징 정의 및 탐색 범위 (전략 연구소 strategy-lab 학습용)
   */
  const FEATURES = [
    { key: 'scoreW', label: '예상 점수 우위', min: 0.5, max: 4.5 },
    { key: 'regionW', label: '지방 1위 보너스 집착', min: 0.0, max: 4.5 },
    { key: 'expandW', label: '중립 영토 확장·행동 칸 확보', min: 0.2, max: 4.5 },
    { key: 'castleW', label: '축성·성 보유 선호', min: 0.2, max: 5.0 },
    { key: 'frontierCastleW', label: '국경 요충지 축성', min: 0.0, max: 3.5 },
    { key: 'attackW', label: '공격·영토 쟁탈 의지', min: 0.2, max: 4.5 },
    { key: 'towerW', label: '안개 탑 승률·큐브 관리', min: 0.2, max: 4.0 },
    { key: 'defenseW', label: '위협 국경 방어·병력 유지', min: 0.3, max: 5.5 },
    { key: 'recruitW', label: '징병·전선 병력 집결', min: 0.0, max: 4.0 },
    { key: 'goldW', label: '징세·안전 축성 자금(금 3+) 확보', min: 0.0, max: 3.5 },
    { key: 'leaderTargetW', label: '선두 다이묘 견제', min: 0.0, max: 3.5 },
    { key: 'orderRiskW', label: '무작위 행동 순서 리스크 보수성', min: 0.0, max: 3.5 },
  ];

  const DEFAULT_WEIGHTS = {
    scoreW: 2.3,
    regionW: 1.9,
    expandW: 2.2,
    castleW: 2.3,
    frontierCastleW: 1.2,
    attackW: 1.9,
    towerW: 1.5,
    defenseW: 2.7,
    recruitW: 1.6,
    goldW: 1.5,
    leaderTargetW: 1.4,
    orderRiskW: 1.4,
  };

  /** 균일 무작위 합법 계획 생성 (테스트·전략 연구소 기준선용, game 변이·game.plans 읽기 금지) */
  function randomPlan(game, rng) {
    if (!game || game.isOver || game.phase !== 'plan') return { type: 'plan', orders: [] };
    const rand = rng || Math.random;
    const me = game.current;
    const mine = [];
    for (let i = 0; i < NPROV; i++) if (game.owner[i] === me) mine.push(i);
    for (let j = mine.length - 1; j > 0; j--) {
      const k = Math.floor(rand() * (j + 1));
      const tmp = mine[j]; mine[j] = mine[k]; mine[k] = tmp;
    }
    const kinds = ['tax', 'recruit', 'march', 'march', 'build'];
    const orders = [];
    for (let idx = 0; idx < mine.length; idx++) {
      if (orders.length >= MAX_ORDERS || kinds.length === 0) break;
      if (rand() < 0.16) continue;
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

  /** 지방 r의 4가문 구니 수 배열에서 각 가문의 지방 1위 보너스(3/1/0) 계산 */
  function regionBonus4(c0, c1, c2, c3, out) {
    const top = Math.max(c0, c1, c2, c3);
    if (top === 0) {
      out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 0;
      return;
    }
    const nTop = (c0 === top ? 1 : 0) + (c1 === top ? 1 : 0) + (c2 === top ? 1 : 0) + (c3 === top ? 1 : 0);
    const pts = nTop === 1 ? 3 : 1;
    out[0] = c0 === top ? pts : 0;
    out[1] = c1 === top ? pts : 0;
    out[2] = c2 === top ? pts : 0;
    out[3] = c3 === top ? pts : 0;
  }

  /** 4인 상대 우위: 선두 상대 대비 + 평균 상대 대비 */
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

  /** 공개 상태만으로 차례 순서 계산 (scores 오름 -> 구니 수 오름 -> tiebreak) */
  function computeMarchOrder(game) {
    if (typeof game.marchOrder === 'function') return game.marchOrder();
    const cnt = [0, 0, 0, 0];
    for (let i = 0; i < NPROV; i++) if (game.owner[i] !== null) cnt[game.owner[i]]++;
    const tb = Array.isArray(game.tiebreak) ? game.tiebreak : [0, 1, 2, 3];
    return [0, 1, 2, 3].sort((a, b) => game.scores[a] - game.scores[b] || cnt[a] - cnt[b] || tb.indexOf(a) - tb.indexOf(b));
  }

  /**
   * 구니 p의 주인이 oldO -> newO 로 바뀔 때 내 상대 점수 변화 (O(1) 증분 계산!)
   */
  function provinceSwingFast(ctx, prov, newOwner) {
    const { owner, castle, baseRegCnt, baseRegPts, me, scoringMult, oppWeights } = ctx;
    const oldO = owner[prov];
    if (oldO === newOwner) return 0;

    const r = PROV[prov].region;
    const rc = baseRegCnt[r];
    let c0 = rc[0], c1 = rc[1], c2 = rc[2], c3 = rc[3];
    if (oldO === 0) c0--; else if (oldO === 1) c1--; else if (oldO === 2) c2--; else if (oldO === 3) c3--;
    if (newOwner === 0) c0++; else if (newOwner === 1) c1++; else if (newOwner === 2) c2++; else if (newOwner === 3) c3++;

    const newPts = [0, 0, 0, 0];
    regionBonus4(c0, c1, c2, c3, newPts);
    const oldPts = baseRegPts[r];
    const provPts = 1 + (castle[prov] ? 1 : 0);

    let dMe = newPts[me] - oldPts[me];
    if (newOwner === me) dMe += provPts;
    if (oldO === me) dMe -= provPts;

    let dOpp = 0;
    for (let q = 0; q < 4; q++) {
      if (q === me) continue;
      let dq = newPts[q] - oldPts[q];
      if (newOwner === q) dq += provPts;
      if (oldO === q) dq -= provPts;
      dOpp += dq * oppWeights[q];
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

    const mOrder = computeMarchOrder(game);
    const rankOf = [0, 0, 0, 0];
    for (let r = 0; r < 4; r++) rankOf[mOrder[r]] = r;

    const mine = [];
    const provCount = [0, 0, 0, 0];
    for (let i = 0; i < NPROV; i++) {
      const o = owner[i];
      if (o !== null) provCount[o]++;
      if (o === me) mine.push(i);
    }

    // 지방별 구니 수 & 보너스 & 현재 즉시 점수 사전 계산
    const baseRegCnt = new Array(NREG);
    const baseRegPts = new Array(NREG);
    const curGain = [0, 0, 0, 0];
    for (let i = 0; i < NPROV; i++) {
      const o = owner[i];
      if (o !== null) curGain[o] += 1 + (castle[i] ? 1 : 0);
    }
    for (let r = 0; r < NREG; r++) {
      const rp = REGION_PROVS[r];
      let c0 = 0, c1 = 0, c2 = 0, c3 = 0;
      for (let j = 0; j < rp.length; j++) {
        const o = owner[rp[j]];
        if (o === 0) c0++; else if (o === 1) c1++; else if (o === 2) c2++; else if (o === 3) c3++;
      }
      baseRegCnt[r] = [c0, c1, c2, c3];
      const pts = [0, 0, 0, 0];
      regionBonus4(c0, c1, c2, c3, pts);
      baseRegPts[r] = pts;
      curGain[0] += pts[0]; curGain[1] += pts[1]; curGain[2] += pts[2]; curGain[3] += pts[3];
    }

    // 현재 보드 포함 예상 총점으로 선두 상대 가중치 계산 (동률이면 균등 분배)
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
    const leaderShare = nLeaders === 3 ? 0 : (0.58 / nLeaders);
    const baseShare = (1 - leaderShare * nLeaders) / 3;
    const oppWeights = [0, 0, 0, 0];
    for (let q = 0; q < 4; q++) {
      if (q === me) continue;
      oppWeights[q] = baseShare + (isLeader[q] ? leaderShare : 0);
    }
    const leaderFactor = [0, 0, 0, 0];
    if (nLeaders < 3) {
      for (let q = 0; q < 4; q++) if (isLeader[q]) leaderFactor[q] = 1 / nLeaders;
    }

    // 동점 후보 편향 방지를 위한 결정적 미세 지터
    const provTie = new Float64Array(NPROV);
    for (let i = 0; i < NPROV; i++) provTie[i] = (rand() - 0.5) * 1e-4;

    const isScoring = (round === 3 || round === 6);
    const isFinal = (round === ROUNDS);
    const roundsToScore = round <= 3 ? (3 - round) : (6 - round);
    const scoringMult = round <= 3 ? 1.85 : 1.0;

    // 인접 정보 및 국경 분류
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

    // BFS: 내 구니에서 비아군(적/중립)까지 거리 (0=비아군, 1=전선, 2=후방1칸, 3+=깊은후방)
    const distToFront = new Int8Array(NPROV).fill(5);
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

    // 내 진군 차례 전 선행 상대들이 탑의 낭인(회색)을 희석할 기대량 추정 (공개 상태만 사용)
    // (초반 탑에 회색 7개일 때 2~4번째 순번은 앞선 다이묘들의 중립 전투로 회색이 이미 빠진 상태)
    const effWell = wellCounts.slice();
    let earlierActive = 0;
    for (let r = 0; r < rankOf[me]; r++) {
      const op = mOrder[r];
      let hasStrike = false;
      for (let i = 0; i < NPROV; i++) {
        if (owner[i] === op && troops[i] >= 3) {
          const nbs = NB[i];
          for (let j = 0; j < nbs.length; j++) {
            if (owner[nbs[j]] === null && troops[nbs[j]] <= 2) { hasStrike = true; break; }
          }
          if (hasStrike) break;
        }
      }
      if (hasStrike) earlierActive++;
    }
    if (earlierActive > 0 && effWell[GRAY] >= 3) {
      let gray = effWell[GRAY];
      const total = Math.max(1, wellTotal);
      let drainedTotal = 0;
      for (let k = 0; k < earlierActive; k++) {
        // 선행 좌석당 평균 ~1.1회 중립 교전 가정, 회색 비율에 비례해 희석
        const drain = Math.min(gray - 1.5, 1.35 * (gray / total));
        if (drain > 0) {
          gray -= drain;
          drainedTotal += drain;
        }
      }
      if (drainedTotal > 0) {
        effWell[GRAY] = Math.max(1, Math.round(wellCounts[GRAY] - drainedTotal));
        // 빠진 회색만큼 선행 상대 색 큐브로 대체
        const addEach = drainedTotal / earlierActive;
        let added = 0;
        for (let r = 0; r < rankOf[me]; r++) {
          const op = mOrder[r];
          const inc = Math.round(addEach);
          effWell[op] += inc;
          added += inc;
        }
        // 합계 보정
        const diff = (wellCounts[GRAY] - effWell[GRAY]) - added;
        if (diff !== 0 && rankOf[me] > 0) {
          effWell[mOrder[0]] = Math.max(0, effWell[mOrder[0]] + diff);
        }
      }
    }
    const effWellTotal = effWell[0] + effWell[1] + effWell[2] + effWell[3] + effWell[4];

    // 인접 적별 최대 잠재 공격력(직접 + 연계) 사전 계산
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

    const ctx = {
      me, owner, troops, castle, gold, reserve, round, scores,
      wellCounts, wellTotal, effWell, effWellTotal,
      mOrder, rankOf, mine, provCount,
      baseRegCnt, baseRegPts, curGain, estTotal, oppWeights, leaderFactor, provTie,
      isScoring, isFinal, roundsToScore, scoringMult,
      adjEnemies, adjNeutrals, adjFriends, isFrontier, hasEnemyAdj,
      distToFront, enemyDirectAtk, enemyChainAtk,
      baseThreat: new Float64Array(NPROV),
      preEmptThreat: new Float64Array(NPROV),
      lossSwingOf: new Float64Array(NPROV),
      W,
    };

    // 각 내 구니 기준 위협도 및 잃었을 때 손실 스윙 사전 계산
    for (let idx = 0; idx < mine.length; idx++) {
      const p = mine[idx];
      const th = computeProvinceThreat(
        p, troops[p], troops[p], castle[p],
        wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring
      );
      ctx.baseThreat[p] = th.anyProb;
      ctx.preEmptThreat[p] = th.beforeMeProb;
      const worstOpp = th.worstOpp >= 0 ? th.worstOpp : (me + 1) % 4;
      ctx.lossSwingOf[p] = Math.max(1.4, -provinceSwingFast(ctx, p, worstOpp));
    }

    return ctx;
  }

  /**
   * 내 구니 p에 대한 인접 적들의 점령 위협 확률 추정.
   * defTroopsBefore: 나보다 먼저 행동하는 적(rankOf[oe] < rankOf[me])을 막을 병력
   * defTroopsAfter : 나보다 나중에 행동하는 적(rankOf[oe] > rankOf[me])을 막을 병력
   * (예: 내가 아군 이동 u->p 를 하면 내 순번 이후 적에게는 증가된 병력으로 방어!)
   */
  function computeProvinceThreat(
    p, defTroopsBefore, defTroopsAfter, hasCastle,
    wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralizedSet
  ) {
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

      const isBefore = rankOf[oe] < rankOf[me];
      const defT = isBefore ? defTroopsBefore : defTroopsAfter;
      const nAtk = nDirect > 0 ? Math.max(nDirect, Math.round(nDirect * 0.75 + nChain * 0.25)) : Math.max(1, nChain - 1);
      const oppWell = wellCounts[oe];
      const otherWell = Math.max(0, wellTotal - myWell - oppWell);
      const ev = battleEval(oppWell + nAtk, myWell + defT, otherWell, nAtk + defT, bonus);
      const wp = ev.winProb;
      if (wp <= 0.04) continue;

      const directFactor = nDirect > 0 ? 1.0 : 0.35;
      const scoreBoost = isScoring ? 1.22 : 0.90;
      const attackLikelihood = Math.min(0.95, directFactor * scoreBoost * (0.22 + 0.78 * wp));
      const pCap = wp * attackLikelihood;

      if (pCap > maxSingle) {
        maxSingle = pCap;
        worstOpp = oe;
      }
      staySafe *= (1 - pCap);
      if (isBefore) staySafeBefore *= (1 - pCap);
    }

    return {
      anyProb: 1 - staySafe,
      beforeMeProb: 1 - staySafeBefore,
      worstOpp,
    };
  }

  /**
   * 비아군 구니 v의 추가 전략 가치 (중립 확장, 빈/소형 지방 선점, 행동 칸 확보, 후속 중립 접근성)
   */
  function targetStrategicBonus(ctx, v) {
    const { me, owner, troops, mine, isFinal, baseRegCnt, adjNeutrals, W } = ctx;
    const ov = owner[v];
    let bonus = 0;
    const r = PROV[v].region;
    const rc = baseRegCnt[r];
    const totalInReg = rc[0] + rc[1] + rc[2] + rc[3];

    if (ov === null) {
      // 중립 구니 확장 보너스
      const slotBoost = (!isFinal && mine.length < MAX_ORDERS) ? (MAX_ORDERS - mine.length) * 0.55 : 0;
      const easyBoost = troops[v] <= 1 ? 0.55 : 0;
      // 아직 아무도 진입하지 않은 지방(시코쿠·간토·기나이 등) 선점 가산
      const emptyRegBoost = totalInReg === 0 ? (0.85 + (REGION_SIZE[r] <= 4 ? 0.45 : 0)) : 0;
      // 다음 라운드 추가 중립 확장 발판 및 인접 타 지방 교두보 가치 (비최종 라운드)
      let reachBoost = 0;
      if (!isFinal) {
        reachBoost = Math.min(3, adjNeutrals[v].length) * 0.18;
        const vnbs = adjNeutrals[v];
        let bridgesOtherReg = false;
        for (let j = 0; j < vnbs.length; j++) {
          const r2 = PROV[vnbs[j]].region;
          if (r2 !== r && baseRegCnt[r2][me] === 0) { bridgesOtherReg = true; break; }
        }
        if (bridgesOtherReg) reachBoost += 0.35;
      }
      bonus += (slotBoost + easyBoost + emptyRegBoost + reachBoost) * W.expandW * 0.55;
    }
    return bonus;
  }

  /**
   * 후보 진군 패키지(0, 1, 2개 진군) 생성
   */
  function generateMarchPackages(ctx) {
    const { me, owner, troops, castle, effWell, effWellTotal, mine,
      isScoring, isFinal, leaderFactor, provTie, baseThreat, preEmptThreat,
      distToFront, adjEnemies, adjNeutrals, rankOf, W } = ctx;

    const myWell = effWell[me];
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
          const dc = ov === null ? GRAY : ov;
          const defWell = effWell[dc];
          const otherWell = Math.max(0, effWellTotal - myWell - defWell);
          const m = troops[v];
          const bonus = castle[v] ? 2 : 0;

          // 파병 수 n 후보: 전원(tu-1), 그리고 본진 방어 여분 남기기
          const nList = [tu - 1];
          if (tu >= 4 && (uThreat > 0.08 || adjEnemies[u].length > 0)) nList.push(tu - 2);
          if (tu >= 5 && uThreat > 0.20) nList.push(tu - 3);
          if (tu >= 3 && m === 0 && !castle[v] && nList.indexOf(Math.min(2, tu - 1)) < 0) {
            nList.push(Math.min(2, tu - 1));
          }
          // 홀짝 패리티 보정 (낭인 1 vs 회색 많을 때 n=4가 n=3보다 유리한 경우, 반대로 n=2가 n=3보다 유리한 경우)
          if (ov === null && m === 1 && tu === 4 && otherWell <= 2 && nList.indexOf(2) < 0) {
            nList.push(2);
          }

          const swing = provinceSwingFast(ctx, v, me);
          const stratBonus = targetStrategicBonus(ctx, v);
          const oppLeaderBonus = (ov !== null ? leaderFactor[ov] : 0) * 0.65 * W.leaderTargetW;
          const tempoBonus = (ov !== null && rankOf[me] < rankOf[ov] && troops[v] >= 3) ? 0.45 : 0;

          for (let ni = 0; ni < nList.length; ni++) {
            const n = nList[ni];
            if (n < 1) continue;
            const ev = battleEval(myWell + n, defWell + m, otherWell, n + m, bonus);

            // v2 초반(회색 7개) 중립 1낭인 공략은 탑 시딩/회색 소진 가치 때문에 낮은 승률도 허용!
            const isNeutralSeed = ov === null && m <= 1 && !isFinal && n >= 2;
            const minWp = isNeutralSeed ? 0.04 : (isFinal ? 0.10 : 0.14);
            if (ev.winProb < minWp) continue;

            const effWp = ev.winProb * (1 - 0.5 * uPreempt);
            const leavePen = (tu - n === 1 && adjEnemies[u].length > 0) ? (isScoring ? 1.5 : 0.85) : 0;
            const seedVal = (!isScoring && ov === null)
              ? ((myWell + n - ev.expDrawA) - myWell) * 0.35 + ((defWell + m - ev.expDrawD) < defWell ? 0.25 : 0)
              : 0;
            const quick = effWp * (swing + stratBonus + oppLeaderBonus + tempoBonus + (castle[v] ? 0.9 : 0))
              + seedVal
              - (1 - ev.winProb) * (ov === null ? (0.28 + 0.08 * n) : (0.45 + 0.12 * n))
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
          const moveForward = distToFront[v] < distToFront[u] || vThreat > uThreat + 0.06
            || (adjEnemies[v].length + adjNeutrals[v].length > adjEnemies[u].length + adjNeutrals[u].length);
          if (!moveForward && uThreat < 0.05 && vThreat < 0.10) continue;

          const nList = [tu - 1];
          if (tu >= 4 && adjEnemies[u].length > 0) nList.push(tu - 2);
          for (let ni = 0; ni < nList.length; ni++) {
            const n = nList[ni];
            if (n < 1) continue;
            const quick = (vThreat > 0.12 ? vThreat * 4.0 * (castle[v] ? 1.35 : 1.0) : 0)
              + (distToFront[u] - distToFront[v]) * 1.05
              + 0.25 * n
              - (tu - n === 1 && adjEnemies[u].length > 0 ? 1.3 : 0)
              + provTie[v];
            singleMoves.push({
              order: { prov: u, kind: 'march', to: v, n },
              quick,
            });
          }
        }
      }
    }

    // 2. 2연계 창끝(Spearhead) 진군: u -> v (아군 보강) 후 v -> w (합동 공격 — 같은 계절 내 순서 100% 보장!)
    for (let idx = 0; idx < mine.length; idx++) {
      const u = mine[idx];
      const tu = troops[u];
      if (tu < 2) continue;
      const n1 = tu - 1;
      const nbsU = NB[u];
      for (let j = 0; j < nbsU.length; j++) {
        const v = nbsU[j];
        if (owner[v] !== me) continue;
        const combined = troops[v] + n1;
        if (combined < 3) continue;
        const nbsV = NB[v];
        for (let k = 0; k < nbsV.length; k++) {
          const w = nbsV[k];
          const ow = owner[w];
          if (ow === me) continue;
          const dc = ow === null ? GRAY : ow;
          const defWell = effWell[dc];
          const otherWell = Math.max(0, effWellTotal - myWell - defWell);
          const m = troops[w];
          const bonus = castle[w] ? 2 : 0;

          const n2Opts = [combined - 1];
          if (combined >= 5 && adjEnemies[v].length > 0) n2Opts.push(combined - 2);

          const soloN = Math.max(0, troops[v] - 1);
          const soloWp = soloN >= 1
            ? battleEval(myWell + soloN, defWell + m, otherWell, soloN + m, bonus).winProb
            : 0;
          const swing = provinceSwingFast(ctx, w, me);
          const stratBonus = targetStrategicBonus(ctx, w);

          for (let oi = 0; oi < n2Opts.length; oi++) {
            const n2 = n2Opts[oi];
            const ev = battleEval(myWell + n2, defWell + m, otherWell, n2 + m, bonus);
            const minChnWp = (ow === null && m <= 1 && !isFinal) ? 0.12 : 0.22;
            if (ev.winProb < minChnWp) continue;
            const leavesMoreDef = (combined - n2) > (troops[v] - soloN);
            if (ev.winProb < soloWp + 0.05 && troops[v] >= 2 && !leavesMoreDef) continue;

            const quick = ev.winProb * (1 - 0.5 * preEmptThreat[v]) * (swing + stratBonus + (castle[w] ? 0.9 : 0))
              - (1 - ev.winProb) * (0.42 + 0.09 * n2) + provTie[w];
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

    const topAtk = singleAttacks.slice(0, 8);
    const topMov = singleMoves.slice(0, 4);
    const topChn = chains.slice(0, 5);

    const packages = [[]];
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

    // 2개 진군 조합: 공격+공격, 공격+이동(보강/빈집 채우기), 이동+이동
    const pairs = [];
    const atkCap = Math.min(6, topAtk.length);
    for (let i = 0; i < atkCap; i++) {
      const a1 = topAtk[i];
      for (let j = i + 1; j < atkCap; j++) {
        const a2 = topAtk[j];
        if (a1.order.prov === a2.order.prov) continue;
        pairs.push({ orders: [a1.order, a2.order], quick: a1.quick + a2.quick });
      }
      for (let j = 0; j < Math.min(3, topMov.length); j++) {
        const m2 = topMov[j];
        if (a1.order.prov === m2.order.prov) continue;
        pairs.push({
          orders: [a1.order, m2.order],
          quick: a1.quick + m2.quick + (m2.order.to === a1.order.prov ? 0.9 : 0),
        });
      }
    }
    for (let i = 0; i < Math.min(3, topMov.length); i++) {
      for (let j = i + 1; j < Math.min(3, topMov.length); j++) {
        if (topMov[i].order.prov === topMov[j].order.prov) continue;
        pairs.push({ orders: [topMov[i].order, topMov[j].order], quick: topMov[i].quick + topMov[j].quick });
      }
    }
    pairs.sort((a, b) => b.quick - a.quick);
    for (let i = 0; i < Math.min(9, pairs.length); i++) pushPkg(pairs[i].orders);

    return packages;
  }

  /**
   * 후보 축성/징병/징세 구니 우선순위 정렬
   */
  function rankSupportProvs(ctx) {
    const { me, troops, castle, reserve, mine, provTie,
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
        const frontierVal = isFinal ? 0 : ((hasE ? 1.35 : (hasN ? 0.55 : 0.15)) + NB[p].length * 0.12) * W.frontierCastleW;
        const safeBonus = survive * (isScoring ? 3.2 : 2.3);
        // v2: build < march (50%) 면 즉시 방어 +2 효과! 적당히 위협받는 요충지도 성 가치가 있음
        const emergencyCastle = (th > 0.10 && th < 0.72 && troops[p] >= 2) ? th * 1.1 : 0;
        const sc = safeBonus + frontierVal + emergencyCastle - th * 2.3 + provTie[p];
        buildRank.push({ prov: p, sc });
      }

      // 징병 후보 점수
      if (reserve[me] > 0) {
        const defNeed = th > 0.05
          ? th * (castle[p] ? 4.0 : 3.0) * (troops[p] <= 2 ? 1.55 : 1.0) * (isScoring ? 1.65 : 1.0)
          : 0;
        const stageVal = isFinal ? 0
          : ((hasE ? 1.10 : 0) + (hasN ? 1.15 : 0) + (distToFront[p] === 1 ? 0.55 : 0))
            * (troops[p] <= 4 ? 1.20 : 0.65);
        const sc = defNeed * W.defenseW + stageVal * W.recruitW + provTie[p];
        recruitRank.push({ prov: p, sc });
      }

      // 징세 후보 점수: 성 있으면 +3, 없으면 +2. 후방 안전 구니 우선 (march < tax 취소 방지!)
      const taxGain = castle[p] ? 3 : 2;
      const busyPen = (troops[p] >= 3 && (hasE || hasN) ? 0.65 : 0) + th * 1.6;
      taxRank.push({ prov: p, gain: taxGain, sc: taxGain * 2.0 - busyPen + provTie[p] });
    }

    buildRank.sort((a, b) => b.sc - a.sc);
    recruitRank.sort((a, b) => b.sc - a.sc);
    taxRank.sort((a, b) => b.sc - a.sc);

    return { buildRank, recruitRank, taxRank };
  }

  /**
   * 전투 결과(최대 2개 전투)로 변경되는 보드 점수와 지방 보너스 차이를 O(1) 증분으로 계산
   */
  function evalBattleOutcomes(ctx, battles, expBuildVp) {
    const { me, castle, scores, baseRegCnt, baseRegPts, curGain, isFinal } = ctx;
    const nb = battles.length;
    const nComb = 1 << nb;
    const expGain = [0, 0, 0, 0];
    let expFinalWinValue = 0;
    let expRegionBonusDiff = 0;

    // 기본 지방 보너스 합 (me vs maxOpp)
    let baseMyReg = 0, baseMaxOppReg = 0;
    for (let r = 0; r < NREG; r++) {
      const rp = baseRegPts[r];
      baseMyReg += rp[me];
      let oppMax = 0;
      for (let q = 0; q < 4; q++) if (q !== me && rp[q] > oppMax) oppMax = rp[q];
      baseMaxOppReg += oppMax;
    }

    if (nb === 0) {
      expGain[0] = curGain[0]; expGain[1] = curGain[1]; expGain[2] = curGain[2]; expGain[3] = curGain[3];
      expGain[me] += expBuildVp;
      expRegionBonusDiff = baseMyReg - baseMaxOppReg;
      if (isFinal) {
        const myF = scores[me] + expGain[me];
        let maxOppF = -Infinity, tied = 0;
        for (let q = 0; q < 4; q++) {
          if (q === me) continue;
          const fq = scores[q] + expGain[q];
          if (fq > maxOppF) { maxOppF = fq; tied = 1; }
          else if (fq === maxOppF) tied++;
        }
        if (myF > maxOppF) expFinalWinValue = 6.0 + Math.min(4.0, (myF - maxOppF) * 0.5);
        else if (myF === maxOppF) expFinalWinValue = 2.5 / (tied + 1);
        else expFinalWinValue = Math.max(-4.0, (myF - maxOppF) * 0.6);
      }
      return { expGain, expFinalWinValue, expRegionBonusDiff };
    }

    const tmpGain = [0, 0, 0, 0];
    const tmpPts = [0, 0, 0, 0];

    for (let mask = 0; mask < nComb; mask++) {
      let prob = 1.0;
      for (let b = 0; b < nb; b++) {
        const win = (mask & (1 << b)) !== 0;
        prob *= win ? battles[b].winProb : (1 - battles[b].winProb);
      }
      if (prob <= 1e-6) continue;

      tmpGain[0] = curGain[0]; tmpGain[1] = curGain[1]; tmpGain[2] = curGain[2]; tmpGain[3] = curGain[3];
      tmpGain[me] += expBuildVp;
      let myReg = baseMyReg;
      let maxOppReg = baseMaxOppReg;

      // 승리한 전투(0, 1, 또는 2개)의 구니 및 지방 증분 반영
      const w0 = (mask & 1) !== 0;
      const w1 = nb === 2 && (mask & 2) !== 0;
      const b0 = battles[0];
      const b1 = nb === 2 ? battles[1] : null;
      const r0 = w0 ? PROV[b0.to].region : -1;
      const r1 = w1 ? PROV[b1.to].region : -1;

      if (w0) {
        const pts = 1 + (castle[b0.to] ? 1 : 0);
        tmpGain[me] += pts;
        if (b0.defender !== null) tmpGain[b0.defender] -= pts;
      }
      if (w1) {
        const pts = 1 + (castle[b1.to] ? 1 : 0);
        tmpGain[me] += pts;
        if (b1.defender !== null) tmpGain[b1.defender] -= pts;
      }

      if (r0 >= 0 && r0 === r1) {
        // 같은 지방에서 두 구니 모두 점령
        const rc = baseRegCnt[r0];
        let c0 = rc[0], c1 = rc[1], c2 = rc[2], c3 = rc[3];
        const d0 = b0.defender, d1 = b1.defender;
        if (d0 === 0) c0--; else if (d0 === 1) c1--; else if (d0 === 2) c2--; else if (d0 === 3) c3--;
        if (d1 === 0) c0--; else if (d1 === 1) c1--; else if (d1 === 2) c2--; else if (d1 === 3) c3--;
        if (me === 0) c0 += 2; else if (me === 1) c1 += 2; else if (me === 2) c2 += 2; else c3 += 2;
        regionBonus4(c0, c1, c2, c3, tmpPts);
        const op = baseRegPts[r0];
        for (let q = 0; q < 4; q++) tmpGain[q] += tmpPts[q] - op[q];
        myReg += tmpPts[me] - op[me];
        let oldOM = 0, newOM = 0;
        for (let q = 0; q < 4; q++) {
          if (q === me) continue;
          if (op[q] > oldOM) oldOM = op[q];
          if (tmpPts[q] > newOM) newOM = tmpPts[q];
        }
        maxOppReg += newOM - oldOM;
      } else {
        if (r0 >= 0) {
          const rc = baseRegCnt[r0];
          let c0 = rc[0], c1 = rc[1], c2 = rc[2], c3 = rc[3];
          const d0 = b0.defender;
          if (d0 === 0) c0--; else if (d0 === 1) c1--; else if (d0 === 2) c2--; else if (d0 === 3) c3--;
          if (me === 0) c0++; else if (me === 1) c1++; else if (me === 2) c2++; else c3++;
          regionBonus4(c0, c1, c2, c3, tmpPts);
          const op = baseRegPts[r0];
          for (let q = 0; q < 4; q++) tmpGain[q] += tmpPts[q] - op[q];
          myReg += tmpPts[me] - op[me];
          let oldOM = 0, newOM = 0;
          for (let q = 0; q < 4; q++) {
            if (q === me) continue;
            if (op[q] > oldOM) oldOM = op[q];
            if (tmpPts[q] > newOM) newOM = tmpPts[q];
          }
          maxOppReg += newOM - oldOM;
        }
        if (r1 >= 0) {
          const rc = baseRegCnt[r1];
          let c0 = rc[0], c1 = rc[1], c2 = rc[2], c3 = rc[3];
          const d1 = b1.defender;
          if (d1 === 0) c0--; else if (d1 === 1) c1--; else if (d1 === 2) c2--; else if (d1 === 3) c3--;
          if (me === 0) c0++; else if (me === 1) c1++; else if (me === 2) c2++; else c3++;
          regionBonus4(c0, c1, c2, c3, tmpPts);
          const op = baseRegPts[r1];
          for (let q = 0; q < 4; q++) tmpGain[q] += tmpPts[q] - op[q];
          myReg += tmpPts[me] - op[me];
          let oldOM = 0, newOM = 0;
          for (let q = 0; q < 4; q++) {
            if (q === me) continue;
            if (op[q] > oldOM) oldOM = op[q];
            if (tmpPts[q] > newOM) newOM = tmpPts[q];
          }
          maxOppReg += newOM - oldOM;
        }
      }

      for (let q = 0; q < 4; q++) expGain[q] += prob * tmpGain[q];
      expRegionBonusDiff += prob * (myReg - maxOppReg);

      if (isFinal) {
        const myF = scores[me] + tmpGain[me];
        let maxOppF = -Infinity, tied = 0;
        for (let q = 0; q < 4; q++) {
          if (q === me) continue;
          const fq = scores[q] + tmpGain[q];
          if (fq > maxOppF) { maxOppF = fq; tied = 1; }
          else if (fq === maxOppF) tied++;
        }
        let wv = 0;
        if (myF > maxOppF) wv = 6.0 + Math.min(4.0, (myF - maxOppF) * 0.5);
        else if (myF === maxOppF) wv = 2.5 / (tied + 1);
        else wv = Math.max(-4.0, (myF - maxOppF) * 0.6);
        expFinalWinValue += prob * wv;
      }
    }

    return { expGain, expFinalWinValue, expRegionBonusDiff };
  }

  /**
   * 단일 계획(orders)을 24가지 무작위 행동 순서의 정확한 결합 확률 + 안개 탑 초기하분포 기대값으로 평가한다.
   */
  function evaluatePlan(ctx, orders, W) {
    const { me, owner, troops, castle, gold, reserve, round, scores,
      wellCounts, wellTotal, effWell, effWellTotal, rankOf, mine, leaderFactor,
      isScoring, isFinal, roundsToScore, scoringMult,
      adjEnemies, adjNeutrals, distToFront,
      enemyDirectAtk, enemyChainAtk, preEmptThreat, baseThreat, lossSwingOf } = ctx;

    let taxOrder = null, recruitOrder = null, buildOrder = null;
    const marches = [];
    for (let i = 0; i < orders.length; i++) {
      const o = orders[i];
      if (o.kind === 'tax') taxOrder = o;
      else if (o.kind === 'recruit') recruitOrder = o;
      else if (o.kind === 'build') buildOrder = o;
      else if (o.kind === 'march') marches.push(o);
    }

    // 1. 내 진군 시뮬레이션 (내 진군 2장 사이의 순서는 항상 결정적! 또한 구니당 1카드이므로 징병과 출발지가 겹치지 않음)
    const troopsBeforeMyMarch = troops.slice();
    const troopsAfterMyMarch = troops.slice();
    const simWell = effWell.slice();
    let simWellTotal = effWellTotal;

    const battles = [];
    let wellQualityDelta = 0;
    let marchCancelRisk = 0;
    let tempoBonus = 0;
    let expandScore = 0;
    let roninInflatePen = 0;

    for (let mi = 0; mi < marches.length; mi++) {
      const m = marches[mi];
      const u = m.prov;
      const v = m.to;
      if (troopsAfterMyMarch[u] < 2) continue;
      const n = Math.min(m.n, troopsAfterMyMarch[u] - 1);
      if (n <= 0) continue;

      const preempt = preEmptThreat[u];
      if (preempt > 0.05) marchCancelRisk += preempt;

      if (owner[v] === me) {
        // 아군 이동: 내 차례 이전 적에게는 이동 전 병력, 이후 적에게는 이동 후 병력으로 방어!
        troopsAfterMyMarch[u] -= n;
        troopsAfterMyMarch[v] += n;
        // 출발지 u는 내 차례에 병력이 줄어드므로 이후 적에게 취약
      } else {
        troopsAfterMyMarch[u] -= n;
        const prevSame = battles.length === 1 && battles[0].to === v ? battles[0] : null;
        const dOwner = owner[v];
        const dc = dOwner === null ? GRAY : dOwner;
        const mDef = prevSame ? Math.max(0, Math.round(prevSame.expDefSurv)) : troops[v];
        const bonus = castle[v] ? 2 : 0;

        const Wa = simWell[me] + n;
        const Wd = simWell[dc] + mDef;
        const Wother = Math.max(0, simWellTotal - simWell[me] - simWell[dc]);
        const ev = battleEval(Wa, Wd, Wother, n + mDef, bonus);

        const effWin = ev.winProb * (1 - 0.55 * preempt);

        const expLeftA = Math.max(0, Wa - ev.expDrawA);
        const expLeftD = Math.max(0, Wd - ev.expDrawD);
        const expLeftOther = Math.max(0, Wother - Math.max(0, (n + mDef) - ev.expDrawA - ev.expDrawD));

        if (!isScoring) {
          // 비결산 라운드: 탑에 내 큐브를 심고 회색을 빼는 장기 가치
          wellQualityDelta += (expLeftA - simWell[me]) * 0.30;
          if (dc === GRAY) {
            wellQualityDelta += Math.max(0, simWell[GRAY] - expLeftD) * 0.24;
          }
        }
        // 중립 1낭인 공격 실패 시 낭인이 2~3명으로 불어나는 부작용 소폭 반영
        if (dOwner === null && mDef === 1 && ev.expDefSurv > 1.4) {
          roninInflatePen += (1 - ev.winProb) * (ev.expDefSurv - 1.0) * 0.22;
        }

        // 다음 2차 진군 계산용 기대 탑 상태 갱신
        const scaleOther = Wother > 0 ? expLeftOther / Wother : 0;
        for (let c = 0; c < 5; c++) {
          if (c === me) simWell[c] = expLeftA;
          else if (c === dc) simWell[c] = expLeftD;
          else simWell[c] *= scaleOther;
        }
        simWellTotal = expLeftA + expLeftD + expLeftOther;

        if (dOwner !== null && rankOf[me] < rankOf[dOwner] && troops[v] >= 3) {
          tempoBonus += effWin * (0.45 + 0.14 * Math.min(4, troops[v] - 2));
        }
        if (dOwner === null) {
          expandScore += effWin * targetStrategicBonus(ctx, v);
        }

        if (prevSame) {
          const p1 = prevSame.winProb;
          const p2 = effWin;
          prevSame.winProb = p1 + (1 - p1) * p2;
          prevSame.expAttSurv = (p1 * prevSame.expAttSurv + (1 - p1) * p2 * ev.expAttSurv) / Math.max(1e-6, prevSame.winProb);
          prevSame.rawWinProb = Math.max(prevSame.rawWinProb, ev.winProb);
        } else {
          battles.push({
            from: u,
            to: v,
            defender: dOwner,
            n,
            winProb: effWin,
            rawWinProb: ev.winProb,
            expAttSurv: ev.expAttSurv,
            expDefSurv: ev.expDefSurv,
            targetHasCastle: castle[v],
          });
        }
      }
    }

    // 2. 무작위 행동 순서(24 순열) 기반 징세·징병·축성 성공 확률 및 방어 효과 계산
    const neutralized = [-1, -1];
    for (let b = 0; b < battles.length; b++) {
      if (battles[b].winProb >= 0.65) neutralized[b] = battles[b].to;
    }

    // 징병 정보
    const recProv = (recruitOrder && reserve[me] > 0) ? recruitOrder.prov : -1;
    const recAmt = recProv >= 0 ? Math.min(2, reserve[me]) : 0;

    // 징세 정보: tax < march (50%) 면 무조건 성공, march < tax (50%) 면 tp 생존 시 성공
    let taxGain = 0;
    let taxSurvProb = 1.0;
    let taxSuccessProb = 0;
    if (taxOrder) {
      const tp = taxOrder.prov;
      taxGain = castle[tp] ? 3 : 2;
      taxSurvProb = Math.max(0.05, 1 - baseThreat[tp]);
      taxSuccessProb = 0.5 + 0.5 * taxSurvProb;
    }

    // 축성 정보: 24 순열 정확 분해!
    const myGold = gold[me];
    let buildProv = -1;
    let buildProb = 0;
    let buildBeforeMarchProb = 0; // 이번 계절 진군 전에 성이 완성돼 +2 방어를 줄 확률
    let orderGamblingPen = 0;

    if (buildOrder && !castle[buildOrder.prov]) {
      const bp = buildOrder.prov;
      const thBNoCastle = computeProvinceThreat(
        bp, troopsBeforeMyMarch[bp], troopsAfterMyMarch[bp], false,
        wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized
      ).anyProb;
      const survB = Math.max(0.05, 1 - thBNoCastle);

      if (myGold >= BUILD_COST) {
        // 금 >= 3: 안전 축성!
        // P(build < march) = 1/2 -> 무조건 성공 & 진군 시 성 +2 적용
        // P(march < build) = 1/2 -> bp 생존 시 성공
        buildProv = bp;
        buildBeforeMarchProb = 0.5;
        buildProb = 0.5 + 0.5 * survB;
      } else if (taxOrder && myGold + taxGain >= BUILD_COST) {
        // 금 < 3 + 징세 의존 도박 축성!
        // (tax, build, march) 6순열 중:
        //   tax < build < march (1/6): 성공 1.0, 진군 시 성 +2 적용
        //   tax < march < build (1/6): bp 생존 시 성공 (survB)
        //   march < tax < build (1/6): tp·bp 생존 시 성공 (taxSurvProb * survB)
        //   build < tax (3/6 = 1/2): 금 부족으로 무조건 취소!
        buildProv = bp;
        buildBeforeMarchProb = 1 / 6;
        buildProb = (1 + survB + taxSurvProb * survB) / 6;
        // 비최종 라운드에서 50%+ 실패 도박에 슬롯을 쓰는 기회비용 페널티
        orderGamblingPen += (isFinal ? 0.15 : 0.65) * W.orderRiskW;
      }
    }

    const expGoldEnd = myGold + taxGain * taxSuccessProb - BUILD_COST * buildProb;

    // 3. 전투 결과 조합 기대 점수 (O(1) 증분)
    const expBuildVp = buildProv >= 0 ? buildProb : 0;
    const { expGain, expFinalWinValue, expRegionBonusDiff } = evalBattleOutcomes(ctx, battles, expBuildVp);

    // 4. 내 구니 방어 위험 평가 (무작위 행동 순서의 징병·축성 반영!)
    let defenseLoss = 0;
    let lowGarrisonPen = 0;
    let expRecruited = 0;
    const defUrgency = isScoring ? 1.65 : (roundsToScore === 1 ? 1.20 : 0.85);

    for (let idx = 0; idx < mine.length; idx++) {
      const p = mine[idx];
      const tBefore = troopsBeforeMyMarch[p];
      const tAfter = troopsAfterMyMarch[p];
      const hasC = castle[p];

      // 기본 위협 (징병/신규축성 미적용 상태)
      const thBase = computeProvinceThreat(
        p, tBefore, tAfter, hasC,
        wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized
      );
      let effThreat = thBase.anyProb;

      // 징병 대상 구니: 50% 확률(recruit < march)로 +recAmt 병력 적용 후 방어!
      if (p === recProv) {
        const thRec = computeProvinceThreat(
          p, tBefore + recAmt, tAfter + recAmt, hasC,
          wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized
        );
        effThreat = 0.5 * thRec.anyProb + 0.5 * thBase.anyProb;
        // 징병 성공 기대량: recruit < march (50%) 면 100%, march < recruit (50%) 면 생존 시
        expRecruited = recAmt * (0.5 + 0.5 * (1 - thBase.anyProb));
      } else if (p === buildProv && buildBeforeMarchProb > 0) {
        // 축성 대상 구니: buildBeforeMarchProb 확률로 이번 계절 진군 때부터 성(+2) 적용!
        const thCast = computeProvinceThreat(
          p, tBefore, tAfter, true,
          wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized
        );
        effThreat = buildBeforeMarchProb * thCast.anyProb + (1 - buildBeforeMarchProb) * thBase.anyProb;
      }

      if (effThreat > 0.02) {
        const opp = thBase.worstOpp >= 0 ? thBase.worstOpp : (me + 1) % 4;
        const lossSwing = lossSwingOf[p];
        const leaderMult = 1 + 0.18 * leaderFactor[opp] * W.leaderTargetW;
        defenseLoss += effThreat * lossSwing * leaderMult * defUrgency;

        // 결산 라운드(또는 직전) 큰 적 스택 옆에 1병력으로 방치하는 치명적 실수 억제 (행동 순서 50/50 반영)
        const exposedProb = hasC ? 0
          : (tAfter <= 1
            ? (p === recProv ? 0.5 : (p === buildProv ? (1 - buildBeforeMarchProb) : 1.0))
            : 0);
        if (exposedProb > 0) {
          let maxAdjE = 0;
          const es = adjEnemies[p];
          for (let j = 0; j < es.length; j++) {
            if (es[j] === neutralized[0] || es[j] === neutralized[1]) continue;
            if (troops[es[j]] > maxAdjE) maxAdjE = troops[es[j]];
          }
          if (maxAdjE >= 3) {
            lowGarrisonPen += exposedProb * (isScoring ? 2.6 : 1.15) * Math.min(2.2, (maxAdjE - 1) * 0.45);
          }
        }
      }
    }

    // 5. 공격 품질 및 안개 탑 승률 보정
    let attackScore = 0;
    let riskPenalty = 0;
    for (let b = 0; b < battles.length; b++) {
      const bt = battles[b];
      const lFac = bt.defender !== null ? leaderFactor[bt.defender] : 0;
      const targetVal = 1.0 + (bt.targetHasCastle ? 1.1 : 0) + lFac * 0.55 * W.leaderTargetW;
      attackScore += bt.winProb * targetVal;
      const neutralFloor = bt.defender === null ? 0.34 : 0.48;
      if (bt.rawWinProb < neutralFloor) {
        riskPenalty += (neutralFloor - bt.rawWinProb) * (bt.defender === null ? (0.75 + 0.14 * bt.n) : (1.25 + 0.24 * bt.n));
      } else {
        attackScore += (bt.rawWinProb - neutralFloor) * 0.45 + Math.min(2.0, bt.expAttSurv) * 0.16 * bt.winProb;
      }
      if (!isScoring && bt.expAttSurv < 1.3 && adjEnemies[bt.to].length >= 2) {
        riskPenalty += 0.24 * bt.winProb;
      }
    }

    // 6. 축성 장기 가치 (방어 +2, 다음 징세 +3금, 남은 결산 라운드 반영)
    let castleScore = 0;
    if (buildProv >= 0) {
      const futureRounds = ROUNDS - round;
      const futureDefVal = futureRounds > 0
        ? (adjEnemies[buildProv].length > 0 ? 1.35 : (adjNeutrals[buildProv].length > 0 ? 0.55 : 0.22))
          * Math.min(1.5, futureRounds * 0.35) * W.frontierCastleW
        : 0;
      const vpLongTerm = (round <= 3 ? 2.0 : 1.0) + (futureRounds >= 2 ? 0.45 : 0);
      castleScore = buildProb * (vpLongTerm * W.castleW + futureDefVal);
    }

    // 7. 경제(금) 가치 — v2에서는 축성 전 이미 금 >= 3 을 확보해 두는 것이 행동 순서 무관 안전 축성의 핵심!
    let goldScore = 0;
    if (!isFinal) {
      const remBuildOps = ROUNDS - round;
      let uncastled = 0;
      for (let idx = 0; idx < mine.length; idx++) {
        if (!castle[mine[idx]] && mine[idx] !== buildProv) uncastled++;
      }
      const needCastles = Math.min(remBuildOps, Math.max(1, uncastled + 1));
      const targetGold = Math.min(6, needCastles * BUILD_COST);
      const gClamped = Math.min(Math.max(0, expGoldEnd), targetGold);
      const gTier1 = Math.min(gClamped, BUILD_COST);
      const gTier2 = Math.max(0, gClamped - BUILD_COST);
      goldScore = (gTier1 * 0.65 + gTier2 * 0.25) * W.goldW;
      // 다음 계절에 행동 순서 걱정 없이 즉시 안전 축성(금 >= 3)할 수 있으면 큰 보너스!
      if (expGoldEnd >= BUILD_COST && uncastled >= 1) {
        goldScore += (round === 2 || round === 5 ? 0.65 : 0.35) * W.goldW * (0.6 + 0.35 * W.orderRiskW);
      }
    }

    // 8. 병력 배치·전선 집결 가치 (비최종 라운드: 다음 라운드 타격력)
    let troopPosScore = 0;
    if (!isFinal) {
      let frontTroops = 0;
      let strikeReady = 0;
      for (let idx = 0; idx < mine.length; idx++) {
        const p = mine[idx];
        const t = troopsAfterMyMarch[p] + (p === recProv ? expRecruited : 0);
        const d = distToFront[p];
        if (d <= 1) {
          frontTroops += Math.min(t, 6);
          if (t >= 3) strikeReady += 0.30 + 0.16 * Math.min(t - 3, 4);
        } else if (d === 2) {
          frontTroops += Math.min(t, 4) * 0.42;
        }
      }
      troopPosScore = (expRecruited * 0.36 + frontTroops * 0.09 + strikeReady * 0.38) * W.recruitW;
    }

    // 9. 종합 점수 결합
    const totalProjected = [
      scores[0] + expGain[0] * scoringMult,
      scores[1] + expGain[1] * scoringMult,
      scores[2] + expGain[2] * scoringMult,
      scores[3] + expGain[3] * scoringMult,
    ];
    const leaderFocus = 0.55 + 0.10 * W.leaderTargetW;
    const scoreAdv = relAdv4(totalProjected, me, leaderFocus);

    return (
      scoreAdv * W.scoreW
      + expFinalWinValue * (1.2 + 0.5 * W.scoreW)
      + expRegionBonusDiff * 0.35 * W.regionW * (isScoring ? 1.45 : 0.90)
      + expandScore
      + castleScore
      + attackScore * W.attackW
      - (riskPenalty + roninInflatePen) * W.towerW
      + wellQualityDelta * W.towerW
      - (defenseLoss + lowGarrisonPen) * W.defenseW
      + goldScore
      + troopPosScore
      + tempoBonus * 0.85
      - marchCancelRisk * (0.65 + 0.30 * W.orderRiskW)
      - orderGamblingPen
    );
  }

  /**
   * 주어진 진군 패키지 M에 대해 남은 구니·슬롯(최대 5장)에 최적의 (축성, 징병, 징세) 조합을 붙여 평가
   */
  function searchBestPlan(ctx, rand, W) {
    const { mine, gold, isFinal } = ctx;
    if (mine.length === 0) return [];

    const marchPkgs = generateMarchPackages(ctx);
    const { buildRank, recruitRank, taxRank } = rankSupportProvs(ctx);

    let bestOrders = [];
    let bestScore = -Infinity;

    const used = new Uint8Array(NPROV);
    const myGold = gold[ctx.me];

    for (let pi = 0; pi < marchPkgs.length; pi++) {
      const mPkg = marchPkgs[pi];
      const remSlots = MAX_ORDERS - mPkg.length;

      used.fill(0);
      for (let i = 0; i < mPkg.length; i++) used[mPkg[i].prov] = 1;

      const bOpts = [-1];
      for (let i = 0; i < buildRank.length && bOpts.length < 3; i++) {
        if (!used[buildRank[i].prov]) bOpts.push(buildRank[i].prov);
      }
      const rOpts = [-1];
      for (let i = 0; i < recruitRank.length && rOpts.length < 3; i++) {
        if (!used[recruitRank[i].prov]) rOpts.push(recruitRank[i].prov);
      }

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

          const needTaxForBuild = bp >= 0 && myGold < BUILD_COST;
          if (needTaxForBuild && (bestTaxProv < 0 || myGold + bestTaxGain < BUILD_COST)) continue;

          const tryNoTax = !needTaxForBuild;
          const tryWithTax = bestTaxProv >= 0 && (!isFinal || needTaxForBuild);

          for (let tMode = 0; tMode < 2; tMode++) {
            const doTax = tMode === 1;
            if (!doTax && !tryNoTax) continue;
            if (doTax && !tryWithTax) continue;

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
