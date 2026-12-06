/* 안개의 다이묘 (Daimyo of Mist) AI v3 — UMD: 전역 DaimyoAI
 * Node module.exports = { choose, DEFAULT_WEIGHTS, FEATURES, randomPlan }
 *
 * HIDDEN INFO RULE:
 *   - game.plans(다른 좌석의 제출된 계획), game._rngState, game.kindOrder(미공개 행동 순서) 를 절대 직접 읽지 않는다.
 *   - bid 단계에서는 game.bids 도 절대 읽지 않는다(모두 입찰할 때까지 비밀).
 *   - 공개 정보(owner, troops, castle, gold, reserve, well, round, phase, current, scores,
 *     tiebreak, turn, event, edictOf, pickQueue, openKinds, visibleKinds())와 엔진 헬퍼만 사용한다.
 *
 * v3 핵심 대응:
 *   - 실제 일본 38구니 / 7지방 / 78연결 (PROV, NB, REGIONS 를 엔진에서 동적 참조)
 *   - 3~5인 범용화(game.n / game.seats / GRAY=5), 거점 고르기(home) + 계절 3단계(bid → pick → plan) 전부 지원
 *   - 칙령 4~5장(선봉령/상인 보호령/모병령/축성 지원령/수비령) 및 계절 사건 10장(장마·태풍·풍년·흉년·목수·떠도는 무사 등) 반영
 *   - 안개 탑(k = n+m 뽑기, 성 +2, 수비령 방어 +1, 선봉령 공격 +1) 다변량 초기하분포 + 캐시 + 선행 좌석 탑 희석 추정
 */
(function (root) {
  'use strict';

  const DaimyoEngine = (typeof module !== 'undefined' && module.exports)
    ? require('./engine.js')
    : root.DaimyoEngine;

  const { PROV, NB, REGIONS, ROUNDS, GRAY, KYOTO_PTS = 0, KYOTO_GOLD = 0, TRADE_GOLD = 0, BUILD_COST, EDICTS, CAPITAL, isSea, KINDS, REBELS, UPKEEP_PER, TEA_COST = 3, TEA_PTS = 1, GOAL_PTS = 3, INLAND = [] } = DaimyoEngine;
  const IS_INLAND = PROV.map((_, i) => INLAND.includes(i));
  const NPROV = PROV.length;
  const NREG = REGIONS.length;
  const MAX_ORDERS = 5;
  const NCOLORS = GRAY + 1;
  const REBEL_BASE = Number.isInteger(REBELS) ? REBELS : 1;
  const UPKEEP_DIV = Number.isInteger(UPKEEP_PER) ? UPKEEP_PER : 2;
  const upkeepForCount = (cnt) => Math.ceil(Math.max(0, cnt) / UPKEEP_DIV);

  // 행동 순서 4! = 24 순열 사전 생성 (공개된 순서판 visibleKinds() 와 일치하는 순열만 균등 가중 평가)
  const ALL_KINDS = Array.isArray(KINDS) && KINDS.length === 4 ? KINDS.slice() : ['tax', 'recruit', 'march', 'build'];
  const ALL_KIND_PERMS = [];
  (function genKindPerms(cur, rem) {
    if (rem.length === 0) {
      ALL_KIND_PERMS.push({
        order: cur,
        tax: cur.indexOf('tax'),
        recruit: cur.indexOf('recruit'),
        march: cur.indexOf('march'),
        build: cur.indexOf('build'),
      });
      return;
    }
    for (let i = 0; i < rem.length; i++) {
      const nextRem = rem.slice();
      const k = nextRem.splice(i, 1)[0];
      genKindPerms(cur.concat(k), nextRem);
    }
  }([], ALL_KINDS));

  /**
   * game.visibleKinds() 와 일치하는 행동 순서 순열 목록(보통 2개, 짙은 안개 6개, 미공개 시 24개) 반환.
   * HIDDEN INFO: game.kindOrder 는 절대 직접 읽지 않고 game.visibleKinds() 만 호출한다.
   */
  function getConsistentKindOrders(game) {
    const vis = (game && typeof game.visibleKinds === 'function') ? game.visibleKinds() : null;
    if (!Array.isArray(vis) || vis.length !== ALL_KINDS.length) return ALL_KIND_PERMS;
    let anyKnown = false;
    for (let i = 0; i < vis.length; i++) {
      if (vis[i] !== null && vis[i] !== undefined) { anyKnown = true; break; }
    }
    if (!anyKnown) return ALL_KIND_PERMS;
    const matched = [];
    for (let p = 0; p < ALL_KIND_PERMS.length; p++) {
      const perm = ALL_KIND_PERMS[p];
      let ok = true;
      for (let i = 0; i < vis.length; i++) {
        if (vis[i] !== null && vis[i] !== undefined && perm.order[i] !== vis[i]) {
          ok = false;
          break;
        }
      }
      if (ok) matched.push(perm);
    }
    return matched.length > 0 ? matched : ALL_KIND_PERMS;
  }

  /** 일치하는 행동 순서 순열 집합 위에서 균등 가중 조건부 순서 확률 계산 */
  function computeOrderProbs(kindPerms) {
    const nPerms = kindPerms.length;
    let cTaxBeforeMarch = 0;
    let cRecBeforeMarch = 0;
    let cBuildBeforeMarch = 0;
    let cTaxBeforeBuild = 0;
    let cTaxBuildMarch = 0;
    let cTaxMarchBuild = 0;
    let cMarchTaxBuild = 0;
    for (let i = 0; i < nPerms; i++) {
      const pr = kindPerms[i];
      if (pr.tax < pr.march) cTaxBeforeMarch++;
      if (pr.recruit < pr.march) cRecBeforeMarch++;
      if (pr.build < pr.march) cBuildBeforeMarch++;
      if (pr.tax < pr.build) {
        cTaxBeforeBuild++;
        if (pr.build < pr.march) cTaxBuildMarch++;
        else if (pr.tax < pr.march) cTaxMarchBuild++;
        else cMarchTaxBuild++;
      }
    }
    return {
      perms: kindPerms,
      nPerms,
      pTaxBeforeMarch: cTaxBeforeMarch / nPerms,
      pRecBeforeMarch: cRecBeforeMarch / nPerms,
      pBuildBeforeMarch: cBuildBeforeMarch / nPerms,
      pTaxBeforeBuild: cTaxBeforeBuild / nPerms,
      pTaxBuildMarch: cTaxBuildMarch / nPerms,
      pTaxMarchBuild: cTaxMarchBuild / nPerms,
      pMarchTaxBuild: cMarchTaxBuild / nPerms,
    };
  }

  // 지방별 구니 인덱스 사전 계산 (동적 크기)
  const REGION_PROVS = Array.from({ length: NREG }, (_, r) =>
    PROV.map((pv, i) => (pv.region === r ? i : -1)).filter((i) => i >= 0)
  );
  const REGION_SIZE = REGION_PROVS.map((rp) => rp.length);
  // 교토(야마시로)까지 길 거리
  const CAP_DIST = (() => { const d = Array(NPROV).fill(99); d[CAPITAL] = 0; const q = [CAPITAL]; while (q.length) { const u = q.shift(); for (const v of NB[u]) if (d[v] > d[u] + 1) { d[v] = d[u] + 1; q.push(v); } } return d; })();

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
   * k: 뽑는 개수 (n + m), bonus: 방어 보너스 (성 +2, 수비령 +1 → 0..3), atk: 선봉령 공격 보너스 (0 또는 1)
   */
  function battleEval(Wa, Wd, Wother, k, bonus, atk) {
    Wa = Math.max(0, Math.round(Wa));
    Wd = Math.max(0, Math.round(Wd));
    Wother = Math.max(0, Math.round(Wother));
    const bonusVal = Math.max(0, Math.round(bonus || 0));
    const atkB = atk > 0 ? 1 : 0;
    const N = Wa + Wd + Wother;
    if (N <= 0 || k <= 0) {
      return { winProb: 0, expAttSurv: 0, expDefSurv: 0, expDrawA: 0, expDrawD: 0 };
    }
    if (k > N) k = N;
    let key = -1;
    if (Wa < 64 && Wd < 64 && Wother < 64 && k < 64 && bonusVal < 4) {
      key = ((((Wa * 64 + Wd) * 64 + Wother) * 64 + k) * 8) + (bonusVal * 2 + atkB);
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
        const D = d + bonusVal;
        const AA = a + atkB;
        if (AA > D) {
          winW += ways;
          const as = a < (AA - D) ? a : (AA - D);
          attSurvW += ways * as;
        } else {
          const ds = d < (D - AA) ? d : (D - AA);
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
   * 농민/겨울 봉기(구니 병력 m vs 회색 봉기군 r, 성 +2, 수비령 미적용) 방어 성공 확률·기대 생존 병력.
   * 기존 battleEval(초기하분포+캐시)을 재사용한다.
   * 엔진 판정: hold = (Dtok + bonus >= R) && (min(Dtok, Dtok + bonus - R) >= 1)
   *                 = (Dtok + bonus >= R + 1) && (Dtok >= 1).
   * battleEval(Wa=wellGray+r, Wd=wellP+m, Wother, k=m+r, bonus, atk=1) 에서
   *   ev.winProb = P(R + 1 > Dtok + bonus) = P(R >= Dtok + bonus) 이므로
   *   P(Dtok + bonus >= R + 1) = 1 - ev.winProb.
   * 여기서 Dtok === 0 이면서 bonus - R >= 1 (성 있을 때 R=0 또는 R=1)인 경우만 빼면 정확한 holdProb.
   */
  function uprisingEval(wellP, wellGray, wellOther, m, r, hasCastle) {
    m = Math.max(0, Math.round(m));
    r = Math.max(0, Math.round(r));
    if (m <= 0) return { holdProb: 0, expSurv: 0, expTroopLoss: 0 };
    const Wa = Math.max(0, Math.round(wellGray)) + r;
    const Wd = Math.max(0, Math.round(wellP)) + m;
    const Wother = Math.max(0, Math.round(wellOther));
    const bonus = hasCastle ? 2 : 0;
    const N = Wa + Wd + Wother;
    const k = Math.min(N, m + r);
    const ev = battleEval(Wa, Wd, Wother, k, bonus, 1);
    let zeroDtokFail = 0;
    if (bonus === 2 && N > 0) {
      const denom = binom(N, k);
      if (denom > 0) {
        zeroDtokFail = (binom(Wa, 0) * binom(Wother, k) + binom(Wa, 1) * binom(Wother, k - 1)) / denom;
      }
    }
    const holdProb = Math.max(0, Math.min(1, 1 - ev.winProb - zeroDtokFail));
    const rawSurv = (1 - ev.winProb) > 1e-9
      ? (ev.expDefSurv * (1 - ev.winProb)) / Math.max(1e-9, holdProb)
      : 0;
    const expSurv = holdProb > 1e-6 ? Math.min(m, Math.max(1, rawSurv + 0.85)) : 0;
    const expTroopLoss = holdProb * Math.max(0, m - expSurv) + (1 - holdProb) * m;
    return { holdProb, expSurv, expTroopLoss };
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
    { key: 'bidW', label: '칙령 공매 입찰 적극성', min: 0.0, max: 3.5 },
    { key: 'vanguardW', label: '선봉령(선공·공격+1) 선호', min: 0.2, max: 3.5 },
    { key: 'edictEconW', label: '내정 칙령(상인·모병·축성) 선호', min: 0.2, max: 3.5 },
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
    bidW: 1.3,
    vanguardW: 1.4,
    edictEconW: 1.3,
  };

  /** 균일 무작위 합법 수 생성 — home / bid / pick / plan 모든 단계 지원 (game 변이·숨은 정보 읽기 금지) */
  function randomPlan(game, rng) {
    if (!game || game.isOver) return null;
    const rand = rng || Math.random;
    const me = game.current;
    if (game.phase === 'home') {
      const opts = typeof game.homeOptions === 'function' ? game.homeOptions(me) : [];
      if (!opts.length) return null;
      return { type: 'home', prov: opts[Math.floor(rand() * opts.length)] };
    }
    if (game.phase === 'bid') {
      const maxG = Math.max(0, Math.floor(game.gold[me] || 0));
      return { type: 'bid', gold: Math.floor(rand() * (maxG + 1)) };
    }
    if (game.phase === 'pick') {
      const nEdicts = game.nEdicts || Math.max(4, game.n || 4);
      const free = typeof game.freeEdicts === 'function'
        ? game.freeEdicts()
        : Array.from({ length: nEdicts }, (_, k) => k).filter((k) => !game.edictOf || !game.edictOf.includes(k));
      if (!free.length) return null;
      return { type: 'edict', edict: free[Math.floor(rand() * free.length)] };
    }
    if (game.phase !== 'plan') return { type: 'plan', orders: [] };

    const mine = [];
    for (let i = 0; i < NPROV; i++) if (game.owner[i] === me) mine.push(i);
    for (let j = mine.length - 1; j > 0; j--) {
      const k = Math.floor(rand() * (j + 1));
      const tmp = mine[j]; mine[j] = mine[k]; mine[k] = tmp;
    }
    const mLim = typeof game.marchLimit === 'function' ? game.marchLimit() : 2;
    const canM = typeof game.canMarch === 'function' ? (a, b) => game.canMarch(a, b) : (a, b) => NB[a].includes(b);
    const kinds = ['tax', 'recruit', 'build'];
    for (let i = 0; i < mLim; i++) kinds.push('march');
    const orders = [];
    for (let idx = 0; idx < mine.length; idx++) {
      if (orders.length >= MAX_ORDERS || kinds.length === 0) break;
      if (rand() < 0.16) continue;
      const p = mine[idx];
      const ki = Math.floor(rand() * kinds.length);
      const kind = kinds.splice(ki, 1)[0];
      if (kind === 'march') {
        const nbs = NB[p].filter((v) => canM(p, v));
        if (nbs.length === 0) continue;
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

  /** 지방 r의 n가문 구니 수 배열에서 각 가문의 지방 1위 보너스(3/1/0) 계산 */
  function regionBonus(counts, n, out) {
    let top = 0;
    for (let q = 0; q < n; q++) {
      if (counts[q] > top) top = counts[q];
    }
    if (top === 0) {
      for (let q = 0; q < n; q++) out[q] = 0;
      return;
    }
    let nTop = 0;
    for (let q = 0; q < n; q++) {
      if (counts[q] === top) nTop++;
    }
    const pts = nTop === 1 ? 3 : 1;
    for (let q = 0; q < n; q++) {
      out[q] = counts[q] === top ? pts : 0;
    }
  }

  /** n인 상대 우위: 선두 상대 대비 + 평균 상대 대비 */
  function relAdv(vals, n, me, leaderWeight) {
    const vMe = vals[me];
    let maxOpp = -Infinity;
    let sumOpp = 0;
    for (let q = 0; q < n; q++) {
      if (q === me) continue;
      const v = vals[q];
      if (v > maxOpp) maxOpp = v;
      sumOpp += v;
    }
    const avgOpp = sumOpp / Math.max(1, n - 1);
    const lw = Math.min(0.88, Math.max(0.45, leaderWeight));
    return (vMe - maxOpp) * lw + (vMe - avgOpp) * (1 - lw);
  }

  /** 공개 상태만으로 차례 순서 계산 (scores 오름 -> 구니 수 오름 -> tiebreak) */
  function computeMarchOrder(game) {
    if (typeof game.marchOrder === 'function') return game.marchOrder();
    const n = game.n || 4;
    const seats = Array.isArray(game.seats) ? game.seats.slice() : Array.from({ length: n }, (_, q) => q);
    const cnt = Array(n).fill(0);
    for (let i = 0; i < NPROV; i++) if (game.owner[i] !== null) cnt[game.owner[i]]++;
    const tb = Array.isArray(game.tiebreak) ? game.tiebreak : seats;
    return seats.sort((a, b) => game.scores[a] - game.scores[b] || cnt[a] - cnt[b] || tb.indexOf(a) - tb.indexOf(b));
  }

  /**
   * 구니 p의 주인이 oldO -> newO 로 바뀔 때 내 상대 점수 변화 (O(1) 증분 계산!)
   */
  function provinceSwingFast(ctx, prov, newOwner) {
    const { n, owner, castle, baseRegCnt, baseRegPts, me, scoringMult, oppWeights, _swingCnt, _swingPts } = ctx;
    const oldO = owner[prov];
    if (oldO === newOwner) return 0;

    const r = PROV[prov].region;
    const rc = baseRegCnt[r];
    for (let q = 0; q < n; q++) _swingCnt[q] = rc[q];
    if (oldO !== null && oldO >= 0 && oldO < n) _swingCnt[oldO]--;
    if (newOwner !== null && newOwner >= 0 && newOwner < n) _swingCnt[newOwner]++;

    regionBonus(_swingCnt, n, _swingPts);
    const oldPts = baseRegPts[r];
    const provPts = 1 + (castle[prov] ? 1 : 0);

    let dMe = _swingPts[me] - oldPts[me];
    if (newOwner === me) dMe += provPts;
    if (oldO === me) dMe -= provPts;

    let dOpp = 0;
    for (let q = 0; q < n; q++) {
      if (q === me) continue;
      let dq = _swingPts[q] - oldPts[q];
      if (newOwner === q) dq += provPts;
      if (oldO === q) dq -= provPts;
      dOpp += dq * oppWeights[q];
    }
    let out = (dMe - dOpp) * scoringMult;
    if (ctx.goal) out += goalSwing(ctx.goal, prov, oldO, newOwner, me, n);
    // 상경: 야마시로 주인은 계절 끝마다 승점·금. 남은 계절(최대 3)만큼 바로 들어오는 점수로 본다.
    if (prov === CAPITAL && ctx.kyotoVal) {
      const kv = ctx.kyotoVal;
      if (newOwner === me) out += kv; else if (oldO === me) out -= kv;
      if (oldO !== null && oldO !== me && oldO >= 0 && oldO < n) out += kv * oppWeights[oldO];
      if (newOwner !== null && newOwner !== me && newOwner >= 0 && newOwner < n) out -= kv * oppWeights[newOwner];
    }
    return out;
  }

  function myGoal(game, me, isScoring) {
    if (!game.goalsOn || !game.goals || !game.goals[me] || typeof game.goalProgress !== 'function') return null;
    const gp = game.goalProgress(me);
    return gp ? { id: game.goals[me].id, region: game.goals[me].region, have: gp.have, need: gp.need, val: GOAL_PTS * (isScoring ? 1 : 0.6) } : null;
  }
  // 비밀 목표: 구니 주인이 바뀔 때 내 목표 달성 기대 변화(승점 단위)
  function goalSwing(gl, prov, oldO, newO, me, n) {
    const { id, have, need, val } = gl;
    const gain = newO === me, lose = oldO === me;
    switch (id) {
      case 'kyoto': case 'coast': case 'inland': {
        if (id === 'kyoto' ? !(prov === CAPITAL || NB[CAPITAL].includes(prov)) : (id === 'inland') !== IS_INLAND[prov]) return 0;
        if (gain && have < need) return have + 1 >= need ? val : val * 0.35;
        if (lose && have >= need && have - 1 < need) return -val;
        return 0;
      }
      case 'region': {
        if (PROV[prov].region !== gl.region) return 0;
        return gain && have < need ? val * 0.5 : (lose && have >= need ? -val * 0.5 : 0);
      }
      case 'wins': return gain && have < need && oldO !== null && oldO >= 0 && oldO < n ? val : 0;
      case 'quiet': return lose && have >= need ? -val : 0;
    }
    return 0;
  }

  /**
   * 공개 상태 컨텍스트 사전 계산 (choose 호출당 1회, pick 시뮬레이션용 overrides 지원 — game 미변이)
   */
  // 칙령 수치는 엔진 표(EDICTS)에서 읽는다 — 엔진 밸런스를 바꿔도 AI가 따라감
  function edictField(k, key) { const T = EDICTS; return T && T[k] ? T[k][key] || 0 : 0; }
  // 칙령 + 원정 가보 보정(가보는 플레이어 자리에만 있다 — AI도 그 수치를 알고 계산한다)
  function modOf(game, q, key) { return typeof game.modVal === 'function' ? game.modVal(q, key) : 0; }
  function edictOfVal(game, q, key) { return (game.edictOf && game.edictOf[q] !== null && game.edictOf[q] !== undefined ? edictField(game.edictOf[q], key) : 0) + modOf(game, q, key); }
  function buildContext(game, rand, W, overrides) {
    const n = game.n || 4;
    const seats = Array.isArray(game.seats) ? game.seats : Array.from({ length: n }, (_, q) => q);
    const nEdicts = game.nEdicts || Math.max(4, n);
    const me = game.current;
    const owner = game.owner;
    const troops = game.troops;
    const castle = game.castle;
    const unrest = Array.isArray(game.unrest) ? game.unrest : new Int8Array(NPROV);
    const gold = overrides && overrides.myGold !== undefined
      ? seats.map((q) => (q === me ? overrides.myGold : game.gold[q]))
      : game.gold;
    const reserve = game.reserve;
    const round = game.round;
    const scores = game.scores;
    const event = game.event || null;
    const orderProbs = computeOrderProbs(getConsistentKindOrders(game));

    const hasOverrideEdict = overrides && overrides.edict !== undefined && overrides.edict !== null;
    const simEdict = hasOverrideEdict ? overrides.edict : null;

    const myAtkBonus = hasOverrideEdict
      ? edictField(simEdict, 'atk') + modOf(game, me, 'atk')
      : edictOfVal(game, me, 'atk');
    const oppAtkBonus = seats.map((q) => (q === me ? myAtkBonus : edictOfVal(game, q, 'atk')));
    const myDefBonus = hasOverrideEdict
      ? edictField(simEdict, 'def') + modOf(game, me, 'def')
      : edictOfVal(game, me, 'def');
    const oppDefBonus = seats.map((q) => (q === me ? myDefBonus : edictOfVal(game, q, 'def')));
    const myBuildCost = hasOverrideEdict
      ? Math.max(1, BUILD_COST - edictField(simEdict, 'build') - (event === 'carpenter' ? 1 : 0))
      : (typeof game.buildCost === 'function' ? game.buildCost(me) : BUILD_COST);
    const myRecruitSize = hasOverrideEdict
      ? (2 + (typeof game.mobilize === 'function' ? game.mobilize() : 0) + edictField(simEdict, 'recruit') + (event === 'ronin' ? 1 : 0))
      : (typeof game.recruitSize === 'function' ? game.recruitSize(me) : 2);
    const marchLim = typeof game.marchLimit === 'function' ? game.marchLimit() : 2;
    const canMarchFn = typeof game.canMarch === 'function'
      ? (a, b) => game.canMarch(a, b)
      : (a, b) => NB[a].includes(b);
    const marchNB = event === 'typhoon'
      ? NB.map((ns, i) => ns.filter((v) => canMarchFn(i, v)))
      : NB;
    const taxGainFn = hasOverrideEdict
      ? (p, prov) => Math.max(1, (castle[prov] ? 3 : 2) + edictField(simEdict, 'tax') + (event === 'harvest' ? 1 : 0) - (event === 'famine' ? 1 : 0))
      : (typeof game.taxGain === 'function'
        ? (p, prov) => game.taxGain(p, prov)
        : (p, prov) => (castle[prov] ? 3 : 2));

    const wellCounts = Array(NCOLORS).fill(0);
    const well = game.well;
    for (let i = 0; i < well.length; i++) wellCounts[well[i]]++;
    const wellTotal = well.length;

    let mOrder;
    const rankOf = Array(n).fill(0);
    if (hasOverrideEdict) {
      const simEdicts = Array.isArray(game.edictOf) ? game.edictOf.slice() : Array(n).fill(null);
      simEdicts[me] = simEdict;
      const usedRanks = new Set(simEdicts.filter((x) => x !== null));
      const remRanks = Array.from({ length: nEdicts }, (_, r) => r).filter((r) => !usedRanks.has(r));
      const queue = Array.isArray(game.pickQueue) && game.pickQueue.length === n ? game.pickQueue : seats;
      let ri = 0;
      for (let i = 0; i < n; i++) {
        const q = queue[i];
        if (simEdicts[q] === null && ri < remRanks.length) simEdicts[q] = remRanks[ri++];
      }
      mOrder = seats.slice().sort((a, b) => simEdicts[a] - simEdicts[b]);
      for (let r = 0; r < n; r++) rankOf[mOrder[r]] = r;
    } else {
      mOrder = computeMarchOrder(game);
      for (let r = 0; r < n; r++) rankOf[mOrder[r]] = r;
    }

    const mine = [];
    const provCount = Array(n).fill(0);
    const myTaxGain = new Int8Array(NPROV);
    for (let i = 0; i < NPROV; i++) {
      const o = owner[i];
      if (o !== null) provCount[o]++;
      if (o === me) {
        mine.push(i);
        myTaxGain[i] = taxGainFn(me, i);
      }
    }

    // 지방별 구니 수 & 보너스 & 현재 즉시 점수 사전 계산
    const baseRegCnt = new Array(NREG);
    const baseRegPts = new Array(NREG);
    const curGain = Array(n).fill(0);
    for (let i = 0; i < NPROV; i++) {
      const o = owner[i];
      if (o !== null) curGain[o] += 1 + (castle[i] ? 1 : 0);
    }
    for (let r = 0; r < NREG; r++) {
      const rp = REGION_PROVS[r];
      const rc = Array(n).fill(0);
      for (let j = 0; j < rp.length; j++) {
        const o = owner[rp[j]];
        if (o !== null) rc[o]++;
      }
      baseRegCnt[r] = rc;
      const pts = Array(n).fill(0);
      regionBonus(rc, n, pts);
      baseRegPts[r] = pts;
      for (let q = 0; q < n; q++) curGain[q] += pts[q];
    }

    // 현재 보드 포함 예상 총점으로 선두 상대 가중치 계산 (동률이면 균등 분배)
    const nOpp = Math.max(1, n - 1);
    const totalRounds = game.rounds || ROUNDS, early = totalRounds - round >= 3; // 결산이 2번 이상 남음
    const estTotal = seats.map((q) => scores[q] + curGain[q] * (early ? 1.5 : 1.0));
    let maxOppEst = -Infinity;
    for (let q = 0; q < n; q++) if (q !== me && estTotal[q] > maxOppEst) maxOppEst = estTotal[q];
    let nLeaders = 0;
    const isLeader = Array(n).fill(false);
    for (let q = 0; q < n; q++) {
      if (q !== me && Math.abs(estTotal[q] - maxOppEst) < 1e-6) {
        isLeader[q] = true;
        nLeaders++;
      }
    }
    const leaderShare = nLeaders === nOpp ? 0 : (0.58 / nLeaders);
    const baseShare = (1 - leaderShare * nLeaders) / nOpp;
    const oppWeights = Array(n).fill(0);
    for (let q = 0; q < n; q++) {
      if (q === me) continue;
      oppWeights[q] = baseShare + (isLeader[q] ? leaderShare : 0);
    }
    const leaderFactor = Array(n).fill(0);
    if (nLeaders < nOpp) {
      for (let q = 0; q < n; q++) if (isLeader[q]) leaderFactor[q] = 1 / nLeaders;
    }

    // 동점 후보 편향 방지를 위한 결정적 미세 지터
    const provTie = new Float64Array(NPROV);
    for (let i = 0; i < NPROV; i++) provTie[i] = (rand() - 0.5) * 1e-4;

    const isScoring = round % 3 === 0;
    const isFinal = (round === totalRounds);
    const roundsToScore = (3 - (round % 3)) % 3;
    const scoringMult = early ? 1.85 : 1.0;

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
          const nbs = marchNB[i];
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
    let effWellTotal = 0;
    for (let c = 0; c < NCOLORS; c++) effWellTotal += effWell[c];

    // 인접 적별 최대 잠재 공격력(직접 + 연계) 사전 계산
    const enemyDirectAtk = new Int16Array(NPROV);
    const enemyChainAtk = new Int16Array(NPROV);
    for (let e = 0; e < NPROV; e++) {
      const oe = owner[e];
      if (oe === null || oe === me) continue;
      const direct = Math.max(0, troops[e] - 1);
      enemyDirectAtk[e] = direct;
      let maxSup = 0;
      {
        const nbs = marchNB[e];
        for (let j = 0; j < nbs.length; j++) {
          const f = nbs[j];
          if (owner[f] === oe && troops[f] >= 2) {
            const s = troops[f] - 1;
            if (s > maxSup) maxSup = s;
          }
        }
      }
      // 2연계(카드 2장) 또는 연속 진군(카드 1장으로 e를 거쳐 옴) 중 큰 쪽
      enemyChainAtk[e] = Math.max(direct + Math.floor(maxSup * 0.5), maxSup);
    }

    const ctx = {
      n, seats, nEdicts, totalRounds, early,
      tradeGold: TRADE_GOLD,
      kyotoVal: (KYOTO_PTS + 0.45 * KYOTO_GOLD) * Math.min(3, totalRounds - round + 1),
      me, owner, troops, castle, unrest, gold, reserve, round, scores, event, orderProbs,
      myAtkBonus, oppAtkBonus, myDefBonus, oppDefBonus, myBuildCost, myRecruitSize, marchLim, marchNB, myTaxGain,
      wellCounts, wellTotal, effWell, effWellTotal,
      mOrder, rankOf, mine, provCount,
      curUpkeep: upkeepForCount(mine.length),
      cleanProvCount: 0,
      hasCleanCastleTax: false,
      baseRegCnt, baseRegPts, curGain, estTotal, oppWeights, leaderFactor, provTie,
      isScoring, isFinal, roundsToScore, scoringMult, teaOn: !!game.teaOn,
      goal: myGoal(game, me, isScoring),
      adjEnemies, adjNeutrals, adjFriends, isFrontier, hasEnemyAdj,
      distToFront, enemyDirectAtk, enemyChainAtk,
      baseThreat: new Float64Array(NPROV),
      preEmptThreat: new Float64Array(NPROV),
      lossSwingOf: new Float64Array(NPROV),
      uprisingLossSwingOf: new Float64Array(NPROV),
      taxUprising: new Array(NPROV),
      _swingCnt: Array(n).fill(0),
      _swingPts: Array(n).fill(0),
      W,
    };

    // 각 내 구니 기준 위협도 · 손실 스윙 · 재징세 봉기 확률 사전 계산
    const pTbm = orderProbs.pTaxBeforeMarch;
    const taxWMe = wellCounts[me] * pTbm + effWell[me] * (1 - pTbm);
    const taxWGray = wellCounts[GRAY] * pTbm + effWell[GRAY] * (1 - pTbm);
    const taxWTotal = wellTotal * pTbm + effWellTotal * (1 - pTbm);
    const taxWOther = Math.max(0, taxWTotal - taxWMe - taxWGray);

    for (let idx = 0; idx < mine.length; idx++) {
      const p = mine[idx];
      const th = computeProvinceThreat(
        p, troops[p], troops[p], castle[p],
        wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring,
        null, marchNB, oppAtkBonus, myDefBonus
      );
      ctx.baseThreat[p] = th.anyProb;
      ctx.preEmptThreat[p] = th.beforeMeProb;
      const worstOpp = th.worstOpp >= 0 ? th.worstOpp : (me + 1) % n;
      ctx.lossSwingOf[p] = Math.max(1.4, -provinceSwingFast(ctx, p, worstOpp));
      ctx.uprisingLossSwingOf[p] = Math.max(1.2, -provinceSwingFast(ctx, p, null));
      if (unrest[p] > 0) {
        ctx.taxUprising[p] = uprisingEval(taxWMe, taxWGray, taxWOther, troops[p], REBEL_BASE + unrest[p], castle[p]);
      } else {
        ctx.cleanProvCount++;
        if (castle[p]) ctx.hasCleanCastleTax = true;
        ctx.taxUprising[p] = { holdProb: 1.0, expSurv: troops[p], expTroopLoss: 0 };
      }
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
    wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralizedSet,
    marchNB, oppAtkBonus, myDefBonus
  ) {
    const nbs = marchNB ? marchNB[p] : NB[p];
    const bonus = (hasCastle ? 2 : 0) + (myDefBonus || 0);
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
      const eAtkB = oppAtkBonus ? oppAtkBonus[oe] : 0;
      const ev = battleEval(oppWell + nAtk, myWell + defT, otherWell, nAtk + defT, bonus, eAtkB);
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
    const { n, me, owner, troops, mine, isFinal, baseRegCnt, adjNeutrals, W } = ctx;
    const ov = owner[v];
    let bonus = 0;
    const r = PROV[v].region;
    const rc = baseRegCnt[r];
    let totalInReg = 0;
    for (let q = 0; q < n; q++) totalInReg += rc[q];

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
    if (!isFinal && v !== CAPITAL && ctx.kyotoVal) {
      // 상경로: 지금보다 교토에 가까워지는 구니는 발판
      let myCap = 99; for (let k = 0; k < mine.length; k++) if (CAP_DIST[mine[k]] < myCap) myCap = CAP_DIST[mine[k]];
      if (owner[CAPITAL] !== me && CAP_DIST[v] < myCap) bonus += (CAP_DIST[v] === 1 ? 0.35 : 0.2) * ctx.kyotoVal * W.attackW * 0.5;
      // 국경 교역: 다른 가문과 맞닿게 되면 징세 금 +1
      if (ctx.tradeGold) { let other = false; for (const j of NB[v]) if (owner[j] !== null && owner[j] !== me) { other = true; break; } if (other) bonus += 0.5 * ctx.tradeGold * W.goldW * 0.5; }
    }
    return bonus;
  }

  /**
   * 후보 진군 패키지(0, 1, 2개 진군) 생성
   */
  function generateMarchPackages(ctx, fastMode) {
    const { me, owner, troops, castle, effWell, effWellTotal, mine,
      myAtkBonus, oppDefBonus, marchLim, marchNB,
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
      const nbs = marchNB[u];
      const uThreat = baseThreat[u];
      const uPreempt = preEmptThreat[u];
      // 연속 진군: 내 구니 x를 거쳐 2칸(이웃이 아닌 곳만). vias[j] = 거쳐 갈 구니(바로 이웃이면 -1)
      const tg = nbs.slice(), vias = nbs.map(() => -1);
      for (let a = 0; a < nbs.length; a++) {
        const x = nbs[a];
        if (owner[x] !== me) continue;
        const nx = marchNB[x];
        for (let b = 0; b < nx.length; b++) {
          const w = nx[b];
          if (w === u || tg.indexOf(w) >= 0) continue;
          tg.push(w); vias.push(x);
        }
      }

      for (let j = 0; j < tg.length; j++) {
        const v = tg[j], via = vias[j];
        const vx = via >= 0 ? { via } : null;
        const ov = owner[v];
        if (ov !== me) {
          const dc = ov === null ? GRAY : ov;
          const defWell = effWell[dc];
          const otherWell = Math.max(0, effWellTotal - myWell - defWell);
          const m = troops[v];
          const bonus = (castle[v] ? 2 : 0) + (ov !== null ? oppDefBonus[ov] : 0);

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
            const ev = battleEval(myWell + n, defWell + m, otherWell, n + m, bonus, myAtkBonus);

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
              order: vx ? { prov: u, kind: 'march', to: v, n, ...vx } : { prov: u, kind: 'march', to: v, n },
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
              order: vx ? { prov: u, kind: 'march', to: v, n, ...vx } : { prov: u, kind: 'march', to: v, n },
              quick,
            });
          }
        }
      }
    }

    // 2. 2연계 창끝(Spearhead) 진군 (장마 등으로 진군 1장 제한이면 생략)
    if (marchLim >= 2) {
      for (let idx = 0; idx < mine.length; idx++) {
        const u = mine[idx];
        const tu = troops[u];
        if (tu < 2) continue;
        const n1 = tu - 1;
        const nbsU = marchNB[u];
        for (let j = 0; j < nbsU.length; j++) {
          const v = nbsU[j];
          if (owner[v] !== me) continue;
          const combined = troops[v] + n1;
          if (combined < 3) continue;
          const nbsV = marchNB[v];
          for (let k = 0; k < nbsV.length; k++) {
            const w = nbsV[k];
            const ow = owner[w];
            if (ow === me) continue;
            const dc = ow === null ? GRAY : ow;
            const defWell = effWell[dc];
            const otherWell = Math.max(0, effWellTotal - myWell - defWell);
            const m = troops[w];
            const bonus = (castle[w] ? 2 : 0) + (ow !== null ? oppDefBonus[ow] : 0);

            const n2Opts = [combined - 1];
            if (combined >= 5 && adjEnemies[v].length > 0) n2Opts.push(combined - 2);

            const soloN = Math.max(0, troops[v] - 1);
            const soloWp = soloN >= 1
              ? battleEval(myWell + soloN, defWell + m, otherWell, soloN + m, bonus, myAtkBonus).winProb
              : 0;
            const swing = provinceSwingFast(ctx, w, me);
            const stratBonus = targetStrategicBonus(ctx, w);

            for (let oi = 0; oi < n2Opts.length; oi++) {
              const n2 = n2Opts[oi];
              const ev = battleEval(myWell + n2, defWell + m, otherWell, n2 + m, bonus, myAtkBonus);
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
    }

    singleAttacks.sort((a, b) => b.quick - a.quick);
    singleMoves.sort((a, b) => b.quick - a.quick);
    chains.sort((a, b) => b.quick - a.quick);

    const topAtk = singleAttacks.slice(0, fastMode ? 4 : 8);
    const topMov = singleMoves.slice(0, fastMode ? 2 : 4);
    const topChn = chains.slice(0, fastMode ? 2 : 5);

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
    if (marchLim >= 2) {
      for (let i = 0; i < topChn.length; i++) pushPkg(topChn[i].orders);

      // 2개 진군 조합: 공격+공격, 공격+이동(보강/빈집 채우기), 이동+이동
      const pairs = [];
      const atkCap = Math.min(fastMode ? 4 : 6, topAtk.length);
      const movCap = Math.min(fastMode ? 2 : 3, topMov.length);
      for (let i = 0; i < atkCap; i++) {
        const a1 = topAtk[i];
        for (let j = i + 1; j < atkCap; j++) {
          const a2 = topAtk[j];
          if (a1.order.prov === a2.order.prov) continue;
          pairs.push({ orders: [a1.order, a2.order], quick: a1.quick + a2.quick });
        }
        for (let j = 0; j < movCap; j++) {
          const m2 = topMov[j];
          if (a1.order.prov === m2.order.prov) continue;
          pairs.push({
            orders: [a1.order, m2.order],
            quick: a1.quick + m2.quick + (m2.order.to === a1.order.prov ? 0.9 : 0),
          });
        }
      }
      for (let i = 0; i < movCap; i++) {
        for (let j = i + 1; j < movCap; j++) {
          if (topMov[i].order.prov === topMov[j].order.prov) continue;
          pairs.push({ orders: [topMov[i].order, topMov[j].order], quick: topMov[i].quick + topMov[j].quick });
        }
      }
      pairs.sort((a, b) => b.quick - a.quick);
      const pairCap = fastMode ? 4 : 9;
      for (let i = 0; i < Math.min(pairCap, pairs.length); i++) pushPkg(pairs[i].orders);
    }

    return packages;
  }

  /**
   * 후보 축성/징병/징세 구니 우선순위 정렬
   */
  function rankSupportProvs(ctx) {
    const { me, troops, castle, gold, reserve, mine, provTie, myBuildCost, orderProbs,
      isScoring, isFinal, baseThreat, adjEnemies, adjNeutrals, distToFront, W } = ctx;

    const buildRank = [];
    const recruitRank = [];
    const taxRank = [];

    const pBbm = gold[me] >= myBuildCost
      ? orderProbs.pBuildBeforeMarch
      : (orderProbs.pTaxBeforeBuild > 0 ? orderProbs.pTaxBuildMarch : 0);
    const pRbm = orderProbs.pRecBeforeMarch;
    const pTbm = orderProbs.pTaxBeforeMarch;

    for (let idx = 0; idx < mine.length; idx++) {
      const p = mine[idx];
      const th = baseThreat[p];
      const hasE = adjEnemies[p].length > 0;
      const hasN = adjNeutrals[p].length > 0;

      // 축성 후보 점수 (공개 순서판 기준 build < march 확률 pBbm 반영)
      if (!castle[p]) {
        const survive = pBbm + (1 - pBbm) * (1 - th);
        const frontierVal = isFinal ? 0 : ((hasE ? 1.35 : (hasN ? 0.55 : 0.15)) + NB[p].length * 0.12) * W.frontierCastleW;
        const safeBonus = survive * (isScoring ? 3.2 : 2.3);
        // build < march 이면 즉시 방어 +2 효과! 요충지 긴급 축성 가치 반영
        const emergencyCastle = (th > 0.10 && th < 0.85 && pBbm > 0)
          ? th * (troops[p] >= 2 ? 2.6 : 1.8) * pBbm * (isScoring ? 1.35 : 1.0)
          : 0;
        const riskPen = th * (1.1 + 2.4 * (1 - pBbm));
        const sc = safeBonus + frontierVal + emergencyCastle - riskPen + provTie[p];
        buildRank.push({ prov: p, sc });
      } else if (ctx.teaOn && gold[me] >= TEA_COST - 2) {
        // 다회 후보: 성 있는 구니에서 금 → 승점(교토면 +1). 위험한 구니는 먼저 잃을 수 있어 깎는다.
        const pts = TEA_PTS + (p === CAPITAL ? 1 : 0);
        buildRank.push({ prov: p, sc: pts * (isFinal ? 2.4 : 1.6) * (gold[me] >= TEA_COST ? 1 : 0.4) - th * 1.2 + provTie[p] });
      }

      // 징병 후보 점수 (공개 순서판 기준 recruit < march 확률 pRbm 반영 + 결산 겨울 부족 시 약한/불만 구니 보강)
      if (reserve[me] > 0) {
        const defNeed = (th > 0.05 && pRbm > 0)
          ? th * (castle[p] ? 4.0 : 3.0) * (troops[p] <= 2 ? 1.55 : 1.0) * (isScoring ? 1.65 : 1.0) * (2.0 * pRbm)
          : 0;
        const recSurv = pRbm + (1 - pRbm) * (1 - th);
        const stageVal = isFinal ? 0
          : ((hasE ? 1.10 : 0) + (hasN ? 1.15 : 0) + (distToFront[p] === 1 ? 0.55 : 0)
            + (ctx.kyotoVal && ctx.owner[CAPITAL] !== me && NB[p].includes(CAPITAL) && troops[p] <= ctx.troops[CAPITAL] + 2 ? 0.3 * ctx.kyotoVal : 0))
            * (troops[p] <= 4 ? 1.20 : 0.65) * recSurv;
        const winterNeed = (isScoring && gold[me] < ctx.curUpkeep)
          ? ((ctx.unrest[p] > 0 ? 1.8 : 0.7) * (troops[p] <= 2 ? 1.5 : 0.6))
          : 0;
        const sc = defNeed * W.defenseW + stageVal * W.recruitW + winterNeed + provTie[p];
        recruitRank.push({ prov: p, sc });
      }

      // 징세 후보 점수: 불만 0 구니 우선(분산 징세), 불만 >= 1 구니는 농민 봉기 기대 손실 강하게 반영
      const taxGain = ctx.myTaxGain[p];
      const u = ctx.unrest[p];
      const busyPen = (troops[p] >= 3 && (hasE || hasN) ? 0.65 : 0) + th * 3.2 * (1 - pTbm);
      let taxSc;
      if (u === 0) {
        // 결산 라운드(3R/6R)엔 결산 후 불만 0 초기화 → 불만 배치 페널티 불필요
        const spreadPen = !isScoring
          ? ((troops[p] <= 1 ? 0.35 : (troops[p] === 2 ? 0.12 : 0)) + (castle[p] ? 0.12 : 0))
          : 0;
        taxSc = taxGain * 2.1 - busyPen - spreadPen + provTie[p];
      } else {
        const up = ctx.taxUprising[p];
        const failProb = 1 - up.holdProb;
        const castleExtra = castle[p] ? (isFinal ? 1.5 : 3.2) : 0.6;
        const revoltCost = failProb * (ctx.uprisingLossSwingOf[p] * (isScoring ? 1.55 : 1.15) * W.scoreW + castleExtra)
          + up.expTroopLoss * (hasE ? 0.60 : 0.28);
        taxSc = up.holdProb * taxGain * 2.1 - revoltCost - busyPen - 0.85 * u + provTie[p];
      }
      taxRank.push({ prov: p, gain: taxGain, unrest: u, holdProb: u > 0 ? ctx.taxUprising[p].holdProb : 1.0, sc: taxSc });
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
    const { n, me, castle, scores, baseRegCnt, baseRegPts, curGain, isFinal } = ctx;
    const nb = battles.length;
    const nComb = 1 << nb;
    const expGain = Array(n).fill(0);
    let expFinalWinValue = 0;
    let expRegionBonusDiff = 0;

    // 기본 지방 보너스 합 (me vs maxOpp)
    let baseMyReg = 0, baseMaxOppReg = 0;
    for (let r = 0; r < NREG; r++) {
      const rp = baseRegPts[r];
      baseMyReg += rp[me];
      let oppMax = 0;
      for (let q = 0; q < n; q++) if (q !== me && rp[q] > oppMax) oppMax = rp[q];
      baseMaxOppReg += oppMax;
    }

    if (nb === 0) {
      for (let q = 0; q < n; q++) expGain[q] = curGain[q];
      expGain[me] += expBuildVp;
      expRegionBonusDiff = baseMyReg - baseMaxOppReg;
      if (isFinal) {
        const myF = scores[me] + expGain[me];
        let maxOppF = -Infinity, tied = 0;
        for (let q = 0; q < n; q++) {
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

    const tmpGain = Array(n).fill(0);
    const tmpPts = Array(n).fill(0);
    const tmpCnt = Array(n).fill(0);

    for (let mask = 0; mask < nComb; mask++) {
      let prob = 1.0;
      for (let b = 0; b < nb; b++) {
        const win = (mask & (1 << b)) !== 0;
        prob *= win ? battles[b].winProb : (1 - battles[b].winProb);
      }
      if (prob <= 1e-6) continue;

      for (let q = 0; q < n; q++) tmpGain[q] = curGain[q];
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
        for (let q = 0; q < n; q++) tmpCnt[q] = rc[q];
        const d0 = b0.defender, d1 = b1.defender;
        if (d0 !== null) tmpCnt[d0]--;
        if (d1 !== null) tmpCnt[d1]--;
        tmpCnt[me] += 2;
        regionBonus(tmpCnt, n, tmpPts);
        const op = baseRegPts[r0];
        for (let q = 0; q < n; q++) tmpGain[q] += tmpPts[q] - op[q];
        myReg += tmpPts[me] - op[me];
        let oldOM = 0, newOM = 0;
        for (let q = 0; q < n; q++) {
          if (q === me) continue;
          if (op[q] > oldOM) oldOM = op[q];
          if (tmpPts[q] > newOM) newOM = tmpPts[q];
        }
        maxOppReg += newOM - oldOM;
      } else {
        if (r0 >= 0) {
          const rc = baseRegCnt[r0];
          for (let q = 0; q < n; q++) tmpCnt[q] = rc[q];
          const d0 = b0.defender;
          if (d0 !== null) tmpCnt[d0]--;
          tmpCnt[me]++;
          regionBonus(tmpCnt, n, tmpPts);
          const op = baseRegPts[r0];
          for (let q = 0; q < n; q++) tmpGain[q] += tmpPts[q] - op[q];
          myReg += tmpPts[me] - op[me];
          let oldOM = 0, newOM = 0;
          for (let q = 0; q < n; q++) {
            if (q === me) continue;
            if (op[q] > oldOM) oldOM = op[q];
            if (tmpPts[q] > newOM) newOM = tmpPts[q];
          }
          maxOppReg += newOM - oldOM;
        }
        if (r1 >= 0) {
          const rc = baseRegCnt[r1];
          for (let q = 0; q < n; q++) tmpCnt[q] = rc[q];
          const d1 = b1.defender;
          if (d1 !== null) tmpCnt[d1]--;
          tmpCnt[me]++;
          regionBonus(tmpCnt, n, tmpPts);
          const op = baseRegPts[r1];
          for (let q = 0; q < n; q++) tmpGain[q] += tmpPts[q] - op[q];
          myReg += tmpPts[me] - op[me];
          let oldOM = 0, newOM = 0;
          for (let q = 0; q < n; q++) {
            if (q === me) continue;
            if (op[q] > oldOM) oldOM = op[q];
            if (tmpPts[q] > newOM) newOM = tmpPts[q];
          }
          maxOppReg += newOM - oldOM;
        }
      }

      for (let q = 0; q < n; q++) expGain[q] += prob * tmpGain[q];
      expRegionBonusDiff += prob * (myReg - maxOppReg);

      if (isFinal) {
        const myF = scores[me] + tmpGain[me];
        let maxOppF = -Infinity, tied = 0;
        for (let q = 0; q < n; q++) {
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
   * 단일 계획(orders)을 공개 순서판(visibleKinds)과 일치하는 행동 순서 순열들의 균등 가중 조건부 확률 + 안개 탑 초기하분포 기대값으로 평가한다.
   */
  function evaluatePlan(ctx, orders, W) {
    const { n, me, owner, troops, castle, unrest, gold, reserve, round, scores, orderProbs,
      myAtkBonus, oppAtkBonus, myDefBonus, oppDefBonus, myBuildCost, myRecruitSize, marchNB, myTaxGain,
      wellCounts, wellTotal, effWell, effWellTotal, rankOf, mine, leaderFactor,
      cleanProvCount, hasCleanCastleTax,
      isScoring, isFinal, roundsToScore, scoringMult,
      adjEnemies, adjNeutrals, distToFront,
      enemyDirectAtk, enemyChainAtk, preEmptThreat, baseThreat, lossSwingOf,
      uprisingLossSwingOf, taxUprising } = ctx;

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
        const bonus = (castle[v] ? 2 : 0) + (dOwner !== null ? oppDefBonus[dOwner] : 0);

        const Wa = simWell[me] + n;
        const Wd = simWell[dc] + mDef;
        const Wother = Math.max(0, simWellTotal - simWell[me] - simWell[dc]);
        const ev = battleEval(Wa, Wd, Wother, n + mDef, bonus, myAtkBonus);

        // 나보다 먼저 행동하는 적이 같은 중립 구니에 인접해 있으면 선점당할 위험 반영
        let contestPen = 0;
        if (dOwner === null) {
          const vnbs = marchNB[v];
          for (let k = 0; k < vnbs.length; k++) {
            const w = vnbs[k];
            const ow = owner[w];
            if (ow !== null && ow !== me && rankOf[ow] < rankOf[me] && troops[w] >= 3) {
              contestPen += 0.16;
            }
          }
          if (contestPen > 0.30) contestPen = 0.30;
        }
        const effWin = ev.winProb * (1 - 0.55 * preempt) * (1 - contestPen);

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
        for (let c = 0; c < NCOLORS; c++) {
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

    // 2. 공개 순서판과 일치하는 행동 순서 순열(보통 2개, 안개 6개) 조건부 확률 기반 징세·징병·축성 성공 확률 및 방어 효과 계산
    const neutralized = [-1, -1];
    for (let b = 0; b < battles.length; b++) {
      if (battles[b].winProb >= 0.65) neutralized[b] = battles[b].to;
    }

    // 징병 정보
    const recProv = (recruitOrder && reserve[me] > 0) ? recruitOrder.prov : -1;
    const recAmt = recProv >= 0 ? Math.min(myRecruitSize, reserve[me]) : 0;

    // 징세 정보: tax < march 이면 적 진군 영향 없음, march < tax 이면 tp 생존 시 실행.
    // 불만 >= 1 구니 재징세 시 농민 봉기(1+unrest 회색 큐브)를 먼저 막아야 금을 얻는다!
    let taxGain = 0;
    let taxSurvProb = 1.0;
    let taxAliveProb = 0;
    let taxHoldProb = 1.0;
    let taxSuccessProb = 0;
    let taxUprisingLoss = 0;
    let taxPostSurvTroops = 0;
    if (taxOrder) {
      const tp = taxOrder.prov;
      taxGain = myTaxGain[tp];
      if (orderProbs.pTaxBeforeMarch >= 1.0) {
        taxSurvProb = 1.0;
        taxAliveProb = 1.0;
      } else {
        const tpThreat = troopsAfterMyMarch[tp] !== troops[tp]
          ? computeProvinceThreat(
              tp, troopsBeforeMyMarch[tp], troopsAfterMyMarch[tp], castle[tp],
              wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized,
              marchNB, oppAtkBonus, myDefBonus
            ).anyProb
          : baseThreat[tp];
        taxSurvProb = Math.max(0.05, 1 - tpThreat);
        taxAliveProb = orderProbs.pTaxBeforeMarch + (1 - orderProbs.pTaxBeforeMarch) * taxSurvProb;
      }

      if (unrest[tp] > 0) {
        const rebels = REBEL_BASE + unrest[tp];
        let up = taxUprising[tp];
        if (troopsAfterMyMarch[tp] !== troops[tp] && orderProbs.pTaxBeforeMarch < 1.0) {
          const wOtherSim = Math.max(0, simWellTotal - simWell[me] - simWell[GRAY]);
          const upAfter = uprisingEval(simWell[me], simWell[GRAY], wOtherSim, troopsAfterMyMarch[tp], rebels, castle[tp]);
          const wB = orderProbs.pTaxBeforeMarch;
          up = {
            holdProb: wB * up.holdProb + (1 - wB) * upAfter.holdProb,
            expSurv: wB * up.expSurv + (1 - wB) * upAfter.expSurv,
            expTroopLoss: wB * up.expTroopLoss + (1 - wB) * upAfter.expTroopLoss,
          };
        }
        taxHoldProb = up.holdProb;
        taxPostSurvTroops = up.expSurv;
        const pLostTax = taxAliveProb * (1 - taxHoldProb);
        const vpLoss = uprisingLossSwingOf[tp] * W.scoreW + (isFinal ? uprisingLossSwingOf[tp] * 0.75 : 0);
        const futureLoss = isFinal ? 0
          : ((castle[tp] ? 2.2 * W.castleW * 0.45 : 0) + (mine.length <= 5 ? 0.90 : 0.45));
        const troopPen = taxAliveProb * up.expTroopLoss * (isFinal ? 0.12 : (adjEnemies[tp].length > 0 ? 0.55 : 0.30));
        taxUprisingLoss = pLostTax * (vpLoss + futureLoss) + troopPen;
      } else {
        taxPostSurvTroops = troopsAfterMyMarch[tp];
      }
      taxSuccessProb = taxAliveProb * taxHoldProb;
    }

    // 축성 정보: 일치하는 순열 집합 위에서 정확한 조건부 기대 성공률 계산 (축성 지원령·목수 조합의 myBuildCost 반영)
    const myGold = gold[me];
    let buildProv = -1;
    let buildProb = 0;
    let buildBeforeMarchProb = 0; // 이번 계절 진군 전에 성이 완성돼 +2 방어를 줄 확률
    let orderGamblingPen = 0;

    if (buildOrder && !castle[buildOrder.prov]) {
      const bp = buildOrder.prov;
      const canSafeBuild = myGold >= myBuildCost;
      const canTaxBuild = !canSafeBuild && taxOrder && myGold + taxGain >= myBuildCost && orderProbs.pTaxBeforeBuild > 0;
      if (canSafeBuild || canTaxBuild) {
        const needSurvB = canSafeBuild
          ? (orderProbs.pBuildBeforeMarch < 1.0)
          : (orderProbs.pTaxMarchBuild > 0 || orderProbs.pMarchTaxBuild > 0);
        let survB = 1.0;
        if (needSurvB) {
          const thBNoCastle = computeProvinceThreat(
            bp, troopsBeforeMyMarch[bp], troopsAfterMyMarch[bp], false,
            wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized,
            marchNB, oppAtkBonus, myDefBonus
          ).anyProb;
          survB = Math.max(0.05, 1 - thBNoCastle);
        }

        buildProv = bp;
        if (canSafeBuild) {
          // 금 >= myBuildCost: 안전 축성
          buildBeforeMarchProb = orderProbs.pBuildBeforeMarch;
          buildProb = orderProbs.pBuildBeforeMarch + (1 - orderProbs.pBuildBeforeMarch) * survB;
        } else {
          // 금 < myBuildCost + 징세 의존 축성 (tax < build 인 순열 + 징세 봉기 방어 시에만 성공)
          buildBeforeMarchProb = orderProbs.pTaxBuildMarch * taxHoldProb;
          buildProb = taxHoldProb * (
            orderProbs.pTaxBuildMarch
            + orderProbs.pTaxMarchBuild * survB
            + orderProbs.pMarchTaxBuild * (taxSurvProb * survB)
          );
          // build < tax 로 취소될 확률만큼 도박 기회비용 페널티 (tax < build 확정이면 0!)
          const orderFailProb = 1 - orderProbs.pTaxBeforeBuild;
          if (orderFailProb > 0) {
            orderGamblingPen += (orderFailProb / 0.5) * (isFinal ? 0.15 : 0.65) * W.orderRiskW;
          }
        }
      }
    }

    let expGoldEnd = myGold + taxGain * taxSuccessProb - myBuildCost * buildProb;
    // 다회: 성 있는 구니에 축성 카드 = 금 TEA_COST → 승점(교토 +1). 금이 모자라면 징세가 먼저 와야 함.
    let teaVp = 0, teaPr = 0;
    if (ctx.teaOn && buildOrder && castle[buildOrder.prov]) {
      const pts = TEA_PTS + (buildOrder.prov === CAPITAL ? 1 : 0);
      let pr = myGold >= TEA_COST ? 1 : (taxOrder && myGold + taxGain >= TEA_COST ? orderProbs.pTaxBeforeBuild * taxHoldProb : 0);
      pr *= Math.max(0.05, 1 - baseThreat[buildOrder.prov] * 0.5);
      teaVp = pts * pr; teaPr = pr; expGoldEnd -= TEA_COST * pr;
    }

    // 3. 전투 결과 조합 기대 점수 (O(1) 증분)
    const expBuildVp = buildProv >= 0 ? buildProb : 0;
    const { expGain, expFinalWinValue, expRegionBonusDiff } = evalBattleOutcomes(ctx, battles, expBuildVp);

    // 4. 내 구니 방어 위험 평가 (공개 순서판 조건부 징병·축성 반영!)
    let defenseLoss = 0;
    let lowGarrisonPen = 0;
    let expRecruited = 0;
    const defUrgency = isScoring ? 1.65 : (roundsToScore === 1 ? 1.20 : 0.85);
    const pRecBeforeMarch = orderProbs.pRecBeforeMarch;

    for (let idx = 0; idx < mine.length; idx++) {
      const p = mine[idx];
      const tBefore = troopsBeforeMyMarch[p];
      const tAfter = troopsAfterMyMarch[p];
      const hasC = castle[p];

      // 기본 위협 (징병/신규축성 미적용 상태)
      const thBase = computeProvinceThreat(
        p, tBefore, tAfter, hasC,
        wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized,
        marchNB, oppAtkBonus, myDefBonus
      );
      let effThreat = thBase.anyProb;

      // 징병 대상 구니: pRecBeforeMarch 확률로 +recAmt 병력 적용 후 방어!
      if (p === recProv) {
        if (pRecBeforeMarch > 0) {
          const thRec = computeProvinceThreat(
            p, tBefore + recAmt, tAfter + recAmt, hasC,
            wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized,
            marchNB, oppAtkBonus, myDefBonus
          );
          effThreat = pRecBeforeMarch * thRec.anyProb + (1 - pRecBeforeMarch) * thBase.anyProb;
        }
        // 징병 성공 기대량: recruit < march 면 100%, march < recruit 면 생존 시
        expRecruited = recAmt * (pRecBeforeMarch + (1 - pRecBeforeMarch) * (1 - thBase.anyProb));
      } else if (p === buildProv && buildBeforeMarchProb > 0) {
        // 축성 대상 구니: buildBeforeMarchProb 확률로 이번 계절 진군 때부터 성(+2) 적용!
        const thCast = computeProvinceThreat(
          p, tBefore, tAfter, true,
          wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized,
          marchNB, oppAtkBonus, myDefBonus
        );
        effThreat = buildBeforeMarchProb * thCast.anyProb + (1 - buildBeforeMarchProb) * thBase.anyProb;
      } else if (taxOrder && taxOrder.prov === p && unrest[p] > 0 && orderProbs.pTaxBeforeMarch > 0) {
        // 재징세가 진군보다 먼저 일어나면 봉기 후 줄어든 병력으로 적 진군을 방어해야 함
        const postT = Math.max(1, Math.round(taxPostSurvTroops));
        const thAfterTax = computeProvinceThreat(
          p, postT, Math.max(1, postT - (tBefore - tAfter)), hasC,
          wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring, neutralized,
          marchNB, oppAtkBonus, myDefBonus
        );
        effThreat = orderProbs.pTaxBeforeMarch * (taxHoldProb * thAfterTax.anyProb)
          + (1 - orderProbs.pTaxBeforeMarch) * thBase.anyProb;
      }

      if (effThreat > 0.02) {
        const opp = thBase.worstOpp >= 0 ? thBase.worstOpp : (me + 1) % n;
        const lossSwing = lossSwingOf[p];
        const leaderMult = 1 + 0.18 * leaderFactor[opp] * W.leaderTargetW;
        defenseLoss += effThreat * lossSwing * leaderMult * defUrgency;

        // 결산 라운드(또는 직전) 큰 적 스택 옆에 1병력으로 방치하는 치명적 실수 억제 (조건부 순서 확률 반영)
        const exposedProb = hasC ? 0
          : (tAfter <= 1
            ? (p === recProv ? (1 - pRecBeforeMarch) : (p === buildProv ? (1 - buildBeforeMarchProb) : 1.0))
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
      const targetVal = 1.0 + (bt.targetHasCastle ? 1.1 : 0) + lFac * 0.55 * W.leaderTargetW
        + (bt.to === CAPITAL ? 0.6 * ctx.kyotoVal : 0); // 상경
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
      const futureRounds = ctx.totalRounds - round;
      const futureDefVal = futureRounds > 0
        ? (adjEnemies[buildProv].length > 0 ? 1.35 : (adjNeutrals[buildProv].length > 0 ? 0.55 : 0.22))
          * Math.min(1.5, futureRounds * 0.35) * W.frontierCastleW
        : 0;
      const vpLongTerm = (ctx.early ? 2.0 : 1.0) + (futureRounds >= 2 ? 0.45 : 0);
      castleScore = buildProb * (vpLongTerm * W.castleW + futureDefVal);
    }

    // 7a. 겨울 군량(3R·6R 결산 직전) 부족 시 겨울 봉기 기대 손실 평가
    let winterShortageLoss = 0;
    let expUpkeepNow = ctx.curUpkeep;
    const expWins = battles.length === 0 ? 0
      : (battles.length === 1 ? battles[0].winProb : (battles[0].winProb + battles[1].winProb));

    if (isScoring) {
      let pD0 = 1.0, pD1 = 0, pD2 = 0;
      if (battles.length === 1) {
        pD1 = battles[0].winProb;
        pD0 = 1 - pD1;
      } else if (battles.length === 2) {
        const w0 = battles[0].winProb, w1 = battles[1].winProb;
        pD0 = (1 - w0) * (1 - w1);
        pD1 = w0 * (1 - w1) + (1 - w0) * w1;
        pD2 = w0 * w1;
      }
      const probDelta = [pD0, pD1, pD2];
      expUpkeepNow = pD0 * upkeepForCount(mine.length)
        + pD1 * upkeepForCount(mine.length + 1)
        + pD2 * upkeepForCount(mine.length + 2);

      // 계절 말 보유 금 이산 분포 (최대 4분기)
      const goldOutcomes = [];
      if (buildProv >= 0) {
        if (myGold >= myBuildCost) {
          if (taxOrder) {
            goldOutcomes.push({ g: myGold + taxGain - myBuildCost, p: taxSuccessProb * buildProb });
            goldOutcomes.push({ g: myGold - myBuildCost, p: (1 - taxSuccessProb) * buildProb });
            goldOutcomes.push({ g: myGold + taxGain, p: taxSuccessProb * (1 - buildProb) });
            goldOutcomes.push({ g: myGold, p: (1 - taxSuccessProb) * (1 - buildProb) });
          } else {
            goldOutcomes.push({ g: myGold - myBuildCost, p: buildProb });
            goldOutcomes.push({ g: myGold, p: 1 - buildProb });
          }
        } else {
          goldOutcomes.push({ g: myGold + taxGain - myBuildCost, p: buildProb });
          goldOutcomes.push({ g: myGold + taxGain, p: Math.max(0, taxSuccessProb - buildProb) });
          goldOutcomes.push({ g: myGold, p: Math.max(0, 1 - taxSuccessProb) });
        }
      } else if (taxOrder) {
        goldOutcomes.push({ g: myGold + taxGain, p: taxSuccessProb });
        goldOutcomes.push({ g: myGold, p: 1 - taxSuccessProb });
      } else {
        goldOutcomes.push({ g: myGold, p: 1.0 });
      }

      const maxUpkeep = upkeepForCount(mine.length + battles.length);
      let minG = Infinity;
      for (let i = 0; i < goldOutcomes.length; i++) {
        if (goldOutcomes[i].p > 1e-4 && goldOutcomes[i].g < minG) minG = goldOutcomes[i].g;
      }

      if (minG < maxUpkeep && mine.length > 0) {
        const maxShort = Math.min(mine.length, maxUpkeep - minG);
        const postUnrest = new Int8Array(NPROV);
        const postTroops = new Int16Array(NPROV);
        const postCastle = new Uint8Array(NPROV);
        for (let idx = 0; idx < mine.length; idx++) {
          const p = mine[idx];
          postUnrest[p] = unrest[p] + (taxOrder && taxOrder.prov === p && taxSuccessProb >= 0.4 ? 1 : 0);
          let pt = troopsAfterMyMarch[p];
          if (p === recProv) pt += Math.round(expRecruited);
          if (taxOrder && taxOrder.prov === p && unrest[p] > 0) pt = Math.max(1, Math.round(taxPostSurvTroops));
          postTroops[p] = Math.max(1, pt);
          postCastle[p] = (castle[p] || (p === buildProv && buildProb >= 0.5)) ? 1 : 0;
        }
        const cand = mine.slice().sort((a, b) =>
          postUnrest[b] - postUnrest[a] || postTroops[a] - postTroops[b] || a - b
        );
        const wOtherSim = Math.max(0, simWellTotal - simWell[me] - simWell[GRAY]);
        const cumCost = new Float64Array(maxShort + 1);
        for (let j = 0; j < maxShort; j++) {
          const p = cand[j];
          const rebels = REBEL_BASE + 1 + postUnrest[p];
          const up = uprisingEval(simWell[me], simWell[GRAY], wOtherSim, postTroops[p], rebels, postCastle[p] === 1);
          const loseProb = 1 - up.holdProb;
          const newCastleExtra = (p === buildProv && !castle[p] && postCastle[p] === 1) ? scoringMult : 0;
          const vpSwing = uprisingLossSwingOf[p] + newCastleExtra;
          const scorePen = loseProb * (vpSwing * W.scoreW + (isFinal ? vpSwing * 0.85 : 0));
          const futurePen = isFinal ? 0 : loseProb * ((postCastle[p] ? 2.0 * W.castleW * 0.45 : 0) + 0.85);
          const troopPen = up.expTroopLoss * (isFinal ? 0.06 : 0.35);
          const cushion = 0.55;
          cumCost[j + 1] = cumCost[j] + scorePen + futurePen + troopPen + cushion;
        }

        for (let i = 0; i < goldOutcomes.length; i++) {
          const go = goldOutcomes[i];
          if (go.p <= 1e-4) continue;
          for (let dp = 0; dp <= battles.length; dp++) {
            const pd = probDelta[dp];
            if (pd <= 1e-4) continue;
            const need = upkeepForCount(mine.length + dp);
            const sh = Math.max(0, need - go.g);
            if (sh > 0) {
              winterShortageLoss += go.p * pd * cumCost[Math.min(sh, maxShort)];
            }
          }
        }
      }
    }

    // 7b. 경제(금) 가치 — 겨울 군량 대비(2R/5R), 3R 겨울 후 이월 금, 다음 계절 안전 축성(금 3+) + 공매 자금
    let goldScore = 0;
    let winterPrepPen = 0;
    let unrestSpreadPen = 0;
    if (!isFinal) {
      const remBuildOps = ctx.totalRounds - round;
      let uncastled = 0;
      for (let idx = 0; idx < mine.length; idx++) {
        if (!castle[mine[idx]] && mine[idx] !== buildProv) uncastled++;
      }
      const needCastles = Math.min(remBuildOps, Math.max(1, uncastled + 1));
      // 3R은 겨울 군량을 지불한 뒤 남은 금만 4R로 이월된다!
      const carryGold = isScoring ? Math.max(0, expGoldEnd - expUpkeepNow) : Math.max(0, expGoldEnd);
      const estWinterProvs = mine.length + expWins + (roundsToScore === 1 ? 0.75 : 1.4);
      const estWinterUpkeep = isScoring ? 0 : upkeepForCount(Math.round(estWinterProvs));
      const targetGold = Math.min(8, Math.max(needCastles * BUILD_COST + 1, estWinterUpkeep + BUILD_COST));
      const gClamped = Math.min(carryGold, targetGold);
      const gTier1 = Math.min(gClamped, BUILD_COST);
      const gTier2 = Math.max(0, gClamped - BUILD_COST);
      const tier2Val = 0.25 + 0.08 * Math.min(2.0, W.bidW);
      goldScore = (gTier1 * 0.65 + gTier2 * tier2Val) * W.goldW;
      // 다음 계절에 행동 순서 걱정 없이 즉시 안전 축성(금 >= 3)할 수 있으면 큰 보너스!
      if (carryGold >= BUILD_COST && uncastled >= 1) {
        goldScore += (round % 3 === 2 ? 0.65 : 0.35) * W.goldW * (0.6 + 0.35 * W.orderRiskW);
      }

      // 비결산 라운드(1·2·4·5R): 다가오는 겨울 군량 대비 (특히 2R·5R은 다음 계절이 바로 겨울!)
      if (!isScoring) {
        const cleanAfter = cleanProvCount - (taxOrder && unrest[taxOrder.prov] === 0 ? 1 : 0) + Math.min(1, expWins * 0.8);
        if (roundsToScore === 1) {
          const safeNextTax = cleanAfter >= 0.8 ? (hasCleanCastleTax ? 1.8 : 1.4) : 0;
          const minWinterGold = Math.max(0, estWinterUpkeep - safeNextTax);
          if (carryGold < minWinterGold) {
            winterPrepPen += (minWinterGold - carryGold) * 2.00 * (0.65 + 0.35 * W.goldW);
          }
          if (carryGold >= estWinterUpkeep) {
            goldScore += 0.50 * W.goldW;
          }
        } else if (roundsToScore === 2) {
          const minTwoRound = Math.max(0, estWinterUpkeep - (cleanAfter >= 1.5 ? 3.4 : (cleanAfter >= 0.8 ? 1.8 : 0)));
          if (carryGold < minTwoRound) {
            winterPrepPen += (minTwoRound - carryGold) * 0.90 * (0.65 + 0.35 * W.goldW);
          }
        }
        // 3R·6R은 결산 뒤 불만 0 초기화되므로, 비결산 라운드에서만 불만 배치 여지 미세 반영
        if (taxOrder && unrest[taxOrder.prov] === 0) {
          const tp = taxOrder.prov;
          if (roundsToScore === 1 && troopsAfterMyMarch[tp] <= 1 && !castle[tp]) unrestSpreadPen += 0.22;
          if (cleanProvCount <= roundsToScore) unrestSpreadPen += 0.25;
        }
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

    // 8b. 비밀 목표(성곽·다도·곳간 — 구니 목표는 provinceSwingFast에서)
    let goalScore = 0;
    const gl = ctx.goal;
    if (gl && gl.have < gl.need) {
      if (gl.id === 'castle' && buildProv >= 0) goalScore = buildProb * gl.val * (gl.have + 1 >= gl.need ? 1 : 0.3);
      else if (gl.id === 'tea') goalScore = teaPr * gl.val;
      else if (gl.id === 'gold') {
        const g = expGoldEnd - (isScoring ? expUpkeepNow : 0);
        goalScore = isScoring ? gl.val * Math.max(0, Math.min(1, (g - gl.need + 1.5) / 1.5)) : 0.3 * gl.val * Math.min(1, Math.max(0, g) / gl.need);
      }
    }

    // 9. 종합 점수 결합
    const totalProjected = new Array(n);
    for (let q = 0; q < n; q++) totalProjected[q] = scores[q] + expGain[q] * scoringMult;
    totalProjected[me] += teaVp;
    const leaderFocus = 0.55 + 0.10 * W.leaderTargetW;
    const scoreAdv = relAdv(totalProjected, n, me, leaderFocus);

    return (
      scoreAdv * W.scoreW
      + expFinalWinValue * (1.2 + 0.5 * W.scoreW)
      + (isFinal ? teaVp * 1.5 : 0)
      + goalScore * W.scoreW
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
      - taxUprisingLoss
      - winterShortageLoss
      - winterPrepPen
      - unrestSpreadPen
    );
  }

  /**
   * 주어진 진군 패키지 M에 대해 남은 구니·슬롯(최대 5장)에 최적의 (축성, 징병, 징세) 조합을 붙여 평가
   */
  function searchBestPlanWithScore(ctx, rand, W, fastMode) {
    const { mine, gold, isFinal } = ctx;
    if (mine.length === 0) return { orders: [], score: evaluatePlan(ctx, [], W) };

    const marchPkgs = generateMarchPackages(ctx, fastMode);
    const { buildRank, recruitRank, taxRank } = rankSupportProvs(ctx);

    let bestOrders = [];
    let bestScore = -Infinity;

    const used = new Uint8Array(NPROV);
    const myGold = gold[ctx.me];
    const optCap = fastMode ? 2 : 3;

    for (let pi = 0; pi < marchPkgs.length; pi++) {
      const mPkg = marchPkgs[pi];
      const remSlots = MAX_ORDERS - mPkg.length;

      used.fill(0);
      for (let i = 0; i < mPkg.length; i++) used[mPkg[i].prov] = 1;

      const bOpts = [-1];
      for (let i = 0; i < buildRank.length && bOpts.length < optCap; i++) {
        if (!used[buildRank[i].prov]) bOpts.push(buildRank[i].prov);
      }
      const rOpts = [-1];
      for (let i = 0; i < recruitRank.length && rOpts.length < optCap; i++) {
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

          const needTaxForBuild = bp >= 0 && myGold < ctx.myBuildCost;
          if (needTaxForBuild) {
            if (ctx.orderProbs.pTaxBeforeBuild <= 0 || bestTaxProv < 0) continue;
            if (myGold + bestTaxGain < ctx.myBuildCost) {
              let foundTax = -1, foundGain = 0;
              for (let ti = 0; ti < taxRank.length; ti++) {
                const tp = taxRank[ti].prov;
                if (!used[tp] && tp !== bp && tp !== rp && myGold + taxRank[ti].gain >= ctx.myBuildCost) {
                  foundTax = tp;
                  foundGain = taxRank[ti].gain;
                  break;
                }
              }
              if (foundTax < 0) continue;
              bestTaxProv = foundTax;
              bestTaxGain = foundGain;
            }
          }

          const maxPossibleUpkeep = ctx.isScoring ? upkeepForCount(mine.length + mPkg.length) : 0;
          const mayNeedGoldFinal = isFinal && (myGold < maxPossibleUpkeep + (bp >= 0 ? ctx.myBuildCost : 0));
          const tryNoTax = !needTaxForBuild;
          const tryWithTax = bestTaxProv >= 0 && (!isFinal || needTaxForBuild || mayNeedGoldFinal);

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

    return { orders: bestOrders, score: bestScore };
  }

  function searchBestPlan(ctx, rand, W) {
    return searchBestPlanWithScore(ctx, rand, W).orders;
  }

  /**
   * 칙령 선택·공매 입찰 공용: 현재 보드의 공격(선봉령) 이득, 차례 선점 가치, 축성/징세/징병 여건 요약
   * (공개 정보만 사용, game.bids / game.plans 절대 미접근)
   */
  function analyzeEdictBoard(ctx) {
    const { nEdicts, me, owner, troops, castle, unrest, reserve, event, orderProbs, marchLim, marchNB,
      effWell, effWellTotal, mine, isScoring, isFinal, baseThreat, lossSwingOf, uprisingLossSwingOf, taxUprising,
      wellCounts, wellTotal, enemyDirectAtk, enemyChainAtk, rankOf, oppAtkBonus, oppDefBonus,
      distToFront, cleanProvCount, hasCleanCastleTax, W } = ctx;

    const myWell = effWell[me];
    const baseBuildCost = Math.max(1, BUILD_COST - (event === 'carpenter' ? 1 : 0));
    const baseRecSize = 2 + (event === 'ronin' ? 1 : 0);
    const eventTaxDelta = (event === 'harvest' ? 1 : 0) - (event === 'famine' ? 1 : 0);

    let uncastledMine = 0;
    let bestBuildProvSafe = 0;
    let bestTaxProv = -1;
    let bestTaxProvSafe = 1.0;
    let bestTaxScore = -Infinity;
    let bestTaxUnrest = 0;
    let bestTaxHoldProb = 1.0;
    let bestTaxUprisingPen = 0;
    let topThreatProv = -1;
    let topThreatLoss = 0;
    let thinFrontline = 0;
    let threatenedLaunchers = 0;

    for (let idx = 0; idx < mine.length; idx++) {
      const p = mine[idx];
      const th = baseThreat[p];
      if (!castle[p]) {
        uncastledMine++;
        const safe = 1 - th;
        if (safe > bestBuildProvSafe) bestBuildProvSafe = safe;
      }
      const baseT = Math.max(1, (castle[p] ? 3 : 2) + eventTaxDelta);
      const u = unrest[p];
      const up = u > 0 ? taxUprising[p] : null;
      const holdP = up ? up.holdProb : 1.0;
      let upPen = 0;
      if (up) {
        const failP = 1 - holdP;
        const vpLoss = uprisingLossSwingOf[p] * W.scoreW + (isFinal ? uprisingLossSwingOf[p] * 0.75 : 0);
        const futLoss = isFinal ? 0 : ((castle[p] ? 2.2 * W.castleW * 0.45 : 0) + 0.65);
        upPen = 0.50 * (failP * (vpLoss + futLoss) + up.expTroopLoss * 0.30);
      }
      const tSc = holdP * baseT * 2.0 - upPen * 2.0 - th * 3.0 * (1 - orderProbs.pTaxBeforeMarch) - 0.6 * u;
      if (tSc > bestTaxScore) {
        bestTaxScore = tSc;
        bestTaxProv = p;
        bestTaxProvSafe = 1 - th;
        bestTaxUnrest = u;
        bestTaxHoldProb = holdP;
        bestTaxUprisingPen = upPen;
      }
      const tLoss = th * lossSwingOf[p];
      if (tLoss > topThreatLoss) {
        topThreatLoss = tLoss;
        topThreatProv = p;
      }
      if (distToFront[p] <= 1 && troops[p] <= 2) thinFrontline++;
      if (troops[p] >= 2 && th >= 0.16) threatenedLaunchers++;
    }
    const bestBaseTax = bestTaxProv >= 0
      ? Math.max(1, (castle[bestTaxProv] ? 3 : 2) + eventTaxDelta)
      : 0;

    // 선봉령(+1 공격)의 정확한 기대 이득 + 선공 필요도 + 이번 계절 예상 신규 점령 수 계산
    const bestDeltaByProv = [];
    const bestWpByProv = [];
    const contestedNeutralSet = new Set();
    const preemptEnemySet = new Set();

    for (let idx = 0; idx < mine.length; idx++) {
      const u = mine[idx];
      const tu = troops[u];
      if (tu < 2) continue;
      const n = tu - 1;
      const nbs = marchNB[u];
      let bestUDelta = 0;
      let bestUWp = 0;

      for (let j = 0; j < nbs.length; j++) {
        const v = nbs[j];
        const ov = owner[v];
        if (ov === me) continue;
        const dc = ov === null ? GRAY : ov;
        const defWell = effWell[dc];
        const otherWell = Math.max(0, effWellTotal - myWell - defWell);
        const m = troops[v];
        const bonus = (castle[v] ? 2 : 0) + (ov !== null ? oppDefBonus[ov] : 0);

        const ev0 = battleEval(myWell + n, defWell + m, otherWell, n + m, bonus, 0);
        const ev1 = battleEval(myWell + n, defWell + m, otherWell, n + m, bonus, 1);

        const swing = provinceSwingFast(ctx, v, me);
        const strat = targetStrategicBonus(ctx, v);
        const valTarget = Math.max(0.9, swing + strat + (castle[v] ? 0.9 : 0));
        const failPen = ov === null ? (0.30 + 0.08 * n) : (0.45 + 0.11 * n);
        const g0 = Math.max(0, ev0.winProb * valTarget - (1 - ev0.winProb) * failPen);
        const g1 = Math.max(0, ev1.winProb * valTarget - (1 - ev1.winProb) * failPen);
        let delta = Math.max(0, g1 - g0);
        if (ev1.winProb >= 0.45 && ev0.winProb < 0.45) delta += 0.25;
        if (delta > bestUDelta) bestUDelta = delta;
        if (g0 > 0.15 && ev0.winProb > bestUWp) bestUWp = ev0.winProb;

        if (ov === null) {
          // 중립 구니가 적의 공격 가능 구니와도 맞닿아 있으면 선공 경합 대상
          const vnbs = marchNB[v];
          for (let k = 0; k < vnbs.length; k++) {
            const w = vnbs[k];
            if (owner[w] !== null && owner[w] !== me && troops[w] >= 2) {
              contestedNeutralSet.add(v);
              break;
            }
          }
        } else if (troops[v] >= 2 && ev1.winProb >= 0.35) {
          preemptEnemySet.add(v);
        }
      }
      if (bestUDelta > 0) bestDeltaByProv.push(bestUDelta);
      if (bestUWp > 0.20) bestWpByProv.push(bestUWp);
    }

    bestDeltaByProv.sort((a, b) => b - a);
    let sumVanguardDelta = 0;
    for (let i = 0; i < Math.min(marchLim, bestDeltaByProv.length); i++) {
      sumVanguardDelta += bestDeltaByProv[i];
    }
    bestWpByProv.sort((a, b) => b - a);
    let estExpectedWins = 0;
    for (let i = 0; i < Math.min(marchLim, bestWpByProv.length); i++) {
      estExpectedWins += bestWpByProv[i];
    }

    // 결산 라운드(3R·6R) 겨울 군량 부족 k당 누적 기대 손실 사전 계산 (scoreEdictDetailed 스케일 0.50 반영)
    const winterCumCost = new Float64Array(mine.length + 1);
    if (isScoring && mine.length > 0) {
      const cand = mine.slice().sort((a, b) =>
        unrest[b] - unrest[a] || troops[a] - troops[b] || a - b
      );
      const wOther = Math.max(0, effWellTotal - effWell[me] - effWell[GRAY]);
      for (let j = 0; j < cand.length; j++) {
        const p = cand[j];
        const rebels = REBEL_BASE + 1 + unrest[p];
        const up = uprisingEval(effWell[me], effWell[GRAY], wOther, troops[p], rebels, castle[p]);
        const loseProb = 1 - up.holdProb;
        const vpSwing = uprisingLossSwingOf[p];
        const scorePen = loseProb * (vpSwing * W.scoreW + (isFinal ? vpSwing * 0.85 : 0));
        const futPen = isFinal ? 0 : loseProb * ((castle[p] ? 2.0 * W.castleW * 0.45 : 0) + 0.85);
        const troopPen = up.expTroopLoss * (isFinal ? 0.06 : 0.35);
        winterCumCost[j + 1] = winterCumCost[j] + 0.65 * (scorePen + futPen + troopPen + 0.65);
      }
    }

    // 모병령(+2명)의 정확한 방어·전선 보강 가치 (공개 순서판 기준 recruit < march 확률 반영)
    const extraRec = Math.min(baseRecSize + edictField(2, 'recruit'), reserve[me]) - Math.min(baseRecSize, reserve[me]);
    let levyDefSave = 0;
    if (extraRec > 0 && topThreatProv >= 0 && topThreatLoss > 0.08 && orderProbs.pRecBeforeMarch > 0) {
      const p = topThreatProv;
      const t0 = troops[p];
      const thBaseRec = computeProvinceThreat(
        p, t0 + baseRecSize, t0 + baseRecSize, castle[p],
        wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring,
        null, marchNB, oppAtkBonus
      ).anyProb;
      const thLevyRec = computeProvinceThreat(
        p, t0 + baseRecSize + extraRec, t0 + baseRecSize + extraRec, castle[p],
        wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring,
        null, marchNB, oppAtkBonus
      ).anyProb;
      levyDefSave = Math.max(0, thBaseRec - thLevyRec) * orderProbs.pRecBeforeMarch * lossSwingOf[p]
        * (isScoring ? 1.65 : 1.05) * (0.45 + 0.28 * W.defenseW);
    }

    // 수비령(+1 방어, 5인 게임 5번째 칙령)의 기대 방어 이득
    let guardDefSave = 0;
    if (nEdicts > 4) {
      const defVal = edictField(4, 'def');
      if (defVal > 0) {
        for (let idx = 0; idx < mine.length; idx++) {
          const p = mine[idx];
          const th0 = baseThreat[p];
          if (th0 <= 0.04) continue;
          const th1 = computeProvinceThreat(
            p, troops[p], troops[p], castle[p],
            wellCounts, wellTotal, owner, enemyDirectAtk, enemyChainAtk, rankOf, me, isScoring,
            null, marchNB, oppAtkBonus, defVal
          ).anyProb;
          guardDefSave += Math.max(0, th0 - th1) * lossSwingOf[p]
            * (isScoring ? 1.55 : 1.0) * (0.42 + 0.25 * W.defenseW);
        }
      }
    }

    let tempoNeed = (isScoring ? 0.42 : 0.25)
      + Math.min(2, contestedNeutralSet.size) * 0.55
      + Math.min(2, preemptEnemySet.size) * 0.50
      + Math.min(2, threatenedLaunchers) * 0.38;
    if (event === 'rain') tempoNeed *= 0.80;

    return {
      baseBuildCost, baseRecSize, bestTaxProv, bestTaxProvSafe, bestBaseTax,
      bestTaxUnrest, bestTaxHoldProb, bestTaxUprisingPen, cleanProvCount, hasCleanCastleTax,
      uncastledMine, bestBuildProvSafe, topThreatProv, topThreatLoss,
      thinFrontline, sumVanguardDelta, estExpectedWins, winterCumCost,
      extraRec, levyDefSave, guardDefSave, tempoNeed,
    };
  }

  /**
   * 주어진 시작 금(availGold: 공매 지불 후, 즉시 금 적용 전)에서 칙령 k(0..nEdicts-1)의 기대 가치 계산
   * (재징세 봉기 위험 + 3R/6R 겨울 군량 부족 봉기 위험 + 2R/5R 겨울 대비 자금을 일관되게 반영)
   */
  function scoreEdictDetailed(ctx, board, k, availGold, W) {
    const { nEdicts, round, mine, event, orderProbs, isScoring, isFinal, roundsToScore } = ctx;
    const denomOrder = Math.max(1, nEdicts - 1);
    const orderVal = ((denomOrder - k) / denomOrder) * board.tempoNeed;

    const costK = Math.max(1, board.baseBuildCost - edictField(k, 'build'));
    const goldK = availGold + edictField(k, 'gold');
    const taxK = board.bestTaxProv >= 0 ? Math.max(1, board.bestBaseTax + edictField(k, 'tax')) : 0;

    // 공개 순서판 조건부 확률 기반 축성·징세 성공 확률 (재징세 봉기 방어 확률 포함)
    const survB = Math.max(0.05, board.bestBuildProvSafe);
    const survT = Math.max(0.05, board.bestTaxProvSafe);
    const taxAliveProb = orderProbs.pTaxBeforeMarch + (1 - orderProbs.pTaxBeforeMarch) * survT;
    const taxSuccProb = taxAliveProb * board.bestTaxHoldProb;
    const buildProbSafe = orderProbs.pBuildBeforeMarch + (1 - orderProbs.pBuildBeforeMarch) * survB;
    const buildProbDep = board.bestTaxHoldProb * (
      orderProbs.pTaxBuildMarch
      + orderProbs.pTaxMarchBuild * survB
      + orderProbs.pMarchTaxBuild * (survT * survB)
    );

    const castleUnitVal = (ctx.early ? 2.0 : 1.0) * W.castleW * 0.65 + (isScoring ? 0.9 : 0.45);
    const goldMult = 0.55 + 0.30 * W.goldW;
    const estProvEnd = mine.length + board.estExpectedWins;
    const cLo = Math.floor(estProvEnd);
    const cHi = Math.ceil(estProvEnd);
    const fHi = estProvEnd - cLo;
    const needLo = upkeepForCount(cLo);
    const needHi = upkeepForCount(cHi);
    const expUpkeepNow = (1 - fHi) * needLo + fHi * needHi;

    const winterShortCost = (g) => {
      if (!isScoring || mine.length === 0) return 0;
      const shLo = Math.max(0, needLo - g);
      const shHi = Math.max(0, needHi - g);
      return (1 - fHi) * board.winterCumCost[Math.min(shLo, mine.length)]
        + fHi * board.winterCumCost[Math.min(shHi, mine.length)];
    };

    const evalMode = (modeBuild, doTax) => {
      let bVal = 0;
      let bProb = 0;
      let slotPen = 0;
      if (modeBuild === 1) {
        bProb = buildProbSafe;
        bVal = castleUnitVal * bProb;
      } else if (modeBuild === 2) {
        bProb = buildProbDep;
        const orderFailProb = 1 - orderProbs.pTaxBeforeBuild;
        const gambleDiscount = Math.max(0.10, 1 - orderFailProb * (isFinal ? 0.45 : 0.90));
        const forcedTaxSlotPen = isFinal ? 0.15 : (mine.length <= 3 ? 0.70 : (mine.length === 4 ? 0.45 : 0.25));
        bVal = Math.max(0, castleUnitVal * bProb * gambleDiscount - forcedTaxSlotPen);
      }

      if (doTax) {
        slotPen += board.bestTaxUprisingPen;
        if (modeBuild !== 2) {
          slotPen += mine.length <= 3 ? 0.32 : (mine.length === 4 ? 0.14 : 0.04);
        }
      }

      let winterPen = 0;
      let expEndG = goldK;
      if (modeBuild === 1) {
        if (doTax) {
          expEndG = Math.max(0, goldK + taxSuccProb * taxK - bProb * costK);
          if (isScoring) {
            winterPen = taxSuccProb * bProb * winterShortCost(goldK + taxK - costK)
              + (1 - taxSuccProb) * bProb * winterShortCost(goldK - costK)
              + taxSuccProb * (1 - bProb) * winterShortCost(goldK + taxK)
              + (1 - taxSuccProb) * (1 - bProb) * winterShortCost(goldK);
          }
        } else {
          expEndG = Math.max(0, goldK - bProb * costK);
          if (isScoring) {
            winterPen = bProb * winterShortCost(goldK - costK) + (1 - bProb) * winterShortCost(goldK);
          }
        }
      } else if (modeBuild === 2) {
        expEndG = Math.max(0, goldK + taxSuccProb * taxK - bProb * costK);
        if (isScoring) {
          winterPen = bProb * winterShortCost(goldK + taxK - costK)
            + Math.max(0, taxSuccProb - bProb) * winterShortCost(goldK + taxK)
            + Math.max(0, 1 - taxSuccProb) * winterShortCost(goldK);
        }
      } else if (doTax) {
        expEndG = goldK + taxSuccProb * taxK;
        if (isScoring) {
          winterPen = taxSuccProb * winterShortCost(goldK + taxK) + (1 - taxSuccProb) * winterShortCost(goldK);
        }
      } else if (isScoring) {
        winterPen = winterShortCost(goldK);
      }

      let gVal = 0;
      if (!isFinal) {
        const carryG = isScoring ? Math.max(0, expEndG - expUpkeepNow) : Math.max(0, expEndG);
        const estWinterUpkeep = isScoring ? 0
          : upkeepForCount(Math.round(estProvEnd + (roundsToScore === 1 ? 0.75 : 1.4)));
        const maxCap = Math.min(8, Math.max(7, estWinterUpkeep + BUILD_COST));
        const gClamped = Math.min(maxCap, carryG);
        const t1 = Math.min(gClamped, BUILD_COST);
        const t2 = Math.max(0, gClamped - BUILD_COST);
        gVal = (t1 * 0.65 + t2 * 0.32) * goldMult;
        if (carryG >= BUILD_COST && board.uncastledMine > (modeBuild === 1 ? 1 : 0)) {
          gVal += (round % 3 === 2 ? 0.48 : 0.26) * goldMult;
        }
        if (!isScoring) {
          const cleanAfter = board.cleanProvCount - (doTax && board.bestTaxUnrest === 0 ? 1 : 0)
            + Math.min(1, board.estExpectedWins * 0.8);
          if (roundsToScore === 1) {
            const safeNextTax = cleanAfter >= 0.8 ? (board.hasCleanCastleTax ? 1.8 : 1.4) : 0;
            const minWinterG = Math.max(0, estWinterUpkeep - safeNextTax);
            if (carryG < minWinterG) {
              winterPen += (minWinterG - carryG) * 1.40 * goldMult;
            }
            if (carryG >= estWinterUpkeep) gVal += 0.40 * goldMult;
          } else if (roundsToScore === 2) {
            const minTwoG = Math.max(0, estWinterUpkeep - (cleanAfter >= 1.5 ? 3.4 : (cleanAfter >= 0.8 ? 1.8 : 0)));
            if (carryG < minTwoG) {
              winterPen += (minTwoG - carryG) * 0.65 * goldMult;
            }
          }
        }
      }

      return bVal + gVal - winterPen - slotPen;
    };

    let bestEcon = evalMode(0, false);
    let buildMode = 0;
    if (board.bestTaxProv >= 0) {
      const sc01 = evalMode(0, true);
      if (sc01 > bestEcon) { bestEcon = sc01; buildMode = 0; }
    }
    if (board.uncastledMine > 0) {
      if (goldK >= costK) {
        const sc10 = evalMode(1, false);
        if (sc10 > bestEcon) { bestEcon = sc10; buildMode = 1; }
        if (board.bestTaxProv >= 0) {
          const sc11 = evalMode(1, true);
          if (sc11 > bestEcon) { bestEcon = sc11; buildMode = 1; }
        }
      } else if (board.bestTaxProv >= 0 && goldK + taxK >= costK && orderProbs.pTaxBeforeBuild > 0) {
        const sc21 = evalMode(2, true);
        if (sc21 > bestEcon) { bestEcon = sc21; buildMode = 2; }
      }
    }

    // 칙령 고유 보너스
    let perk = 0;
    let orderMult = 1.0;
    if (k === 0) {
      // 선봉령: 1번 차례 + 공격 +1
      orderMult = 0.72 + 0.22 * W.vanguardW;
      perk = board.sumVanguardDelta * (0.48 + 0.20 * W.attackW) * (0.52 + 0.35 * W.vanguardW);
    } else if (k === 1) {
      // 상인 보호령: 2번 차례 + 징세 +1 · 즉시 금 +1 (econ에 핵심 금 이득 반영, 미세 선호 보정)
      perk = !isFinal && board.bestTaxProv >= 0 ? 0.18 * (W.edictEconW - 0.5) : 0;
    } else if (k === 2) {
      // 모병령: 3번 차례 + 징병 +2명
      if (board.extraRec > 0 && mine.length > 0) {
        const stageVal = isFinal ? 0.05 : (0.65 + (event === 'plague' ? 0.32 : 0) + Math.min(2, board.thinFrontline) * 0.22)
          * (0.50 + 0.30 * W.recruitW);
        perk = (board.levyDefSave + stageVal) * (0.55 + 0.35 * W.edictEconW);
      }
    } else if (k === 3) {
      // 축성 지원령: 4번 차례 + 축성 -1 (econ에 핵심 이득 반영 + 여유 카드 칸 이점)
      const freedSlot = !isFinal && buildMode === 1 && goldK - costK >= BUILD_COST ? 0.35 : 0.12;
      perk = (buildMode === 1 ? freedSlot : 0.05) * (0.55 + 0.35 * W.edictEconW);
    } else if (k === 4) {
      // 수비령: 5번 차례 + 방어 전투 +1
      perk = (board.guardDefSave || 0) * (0.55 + 0.35 * W.edictEconW);
    }

    const total = orderVal * orderMult + perk + bestEcon;
    return { total, orderVal: orderVal * orderMult, perk, econ: bestEcon };
  }

  /**
   * 칙령 선택 단계(phase === 'pick'):
   * 남은 칙령 각각에 대해 실제 plan 평가(searchBestPlanWithScore)를 직접 돌려 가장 높은 기대 점수를 주는 칙령 선택!
   * (행동 순서·안개 탑 전투·선봉령 +1·수비령 방어 +1·축성 비용/즉시 금 +1·징세/징병 효과를 plan 단계와 100% 일관되게 반영)
   */
  function chooseEdict(game, rand, W) {
    const nEdicts = game.nEdicts || Math.max(4, game.n || 4);
    const free = typeof game.freeEdicts === 'function'
      ? game.freeEdicts()
      : Array.from({ length: nEdicts }, (_, k) => k).filter((k) => !game.edictOf || !game.edictOf.includes(k));
    if (free.length === 0) return null;
    if (free.length === 1) return { type: 'edict', edict: free[0] };

    const me = game.current;
    const baseGold = game.gold[me];
    const baseSeed = Math.floor(rand() * 1e9);

    let bestK = free[0];
    let bestScore = -Infinity;
    for (let i = 0; i < free.length; i++) {
      const k = free[i];
      // 후보마다 같은 시드로 미세 지터 노이즈를 줄여 공정 비교
      let st = (baseSeed + 101) | 0;
      const subRand = () => {
        st = (st + 0x6D2B79F5) | 0;
        let t = Math.imul(st ^ (st >>> 15), 1 | st);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const ctx = buildContext(game, subRand, W, {
        edict: k,
        myGold: baseGold + edictField(k, 'gold'),
      });
      const planRes = searchBestPlanWithScore(ctx, subRand, W, true);
      let prefAdj = 0;
      if (k === 0) prefAdj = (W.vanguardW - 1.4) * 0.90;
      else prefAdj = (W.edictEconW - 1.3) * 0.65;
      const sc = planRes.score + prefAdj + (rand() - 0.5) * 1e-4;
      if (sc > bestScore) {
        bestScore = sc;
        bestK = k;
      }
    }
    return { type: 'edict', edict: bestK };
  }

  /**
   * 상대 가문 q의 예상 입찰 분포 추정 (공개 정보만 사용: gold, round, event, troops)
   */
  function estimateOppBidDist(game, q, baseBuildCost, orderProbs, provCount) {
    const gq = Math.max(0, Math.floor(game.gold[q] || 0));
    if (gq === 0) return [1.0];
    const isFinal = game.round === (game.rounds || ROUNDS);
    const isScoring = game.round % 3 === 0;
    const oppUpkeep = provCount ? upkeepForCount(provCount[q]) : 2;

    let mu;
    if (isFinal) {
      if (gq <= oppUpkeep - 1) {
        mu = Math.min(gq, 0.30);
      } else {
        const surplus = Math.max(0, gq - Math.max(oppUpkeep, baseBuildCost));
        mu = Math.min(gq, surplus + (gq >= oppUpkeep + 1 ? 0.65 : 0.25));
      }
    } else {
      if (gq >= baseBuildCost + 2) mu = 1.45;
      else if (gq >= baseBuildCost + 1) mu = 0.95;
      else if (gq >= baseBuildCost) mu = 0.55;
      else if (gq >= 2) mu = 0.45;
      else mu = 0.25;
      if (isScoring) {
        mu += gq >= oppUpkeep + 2 ? 0.15 : (gq <= oppUpkeep ? -0.35 : -0.10);
      } else if (game.round % 3 === 2) {
        if (gq <= oppUpkeep) mu -= 0.15;
      }
      if (game.event === 'carpenter' && gq >= 3) mu += 0.25;
      if (orderProbs) {
        if (orderProbs.pTaxBeforeBuild >= 1.0 && gq >= 2 && gq <= baseBuildCost) mu += 0.15;
        else if (orderProbs.pTaxBeforeBuild <= 0 && gq === baseBuildCost) mu -= 0.15;
      }
    }
    mu = Math.max(0, Math.min(gq, mu));

    const maxB = Math.min(gq, 6);
    const dist = new Float64Array(maxB + 1);
    let sum = 0;
    for (let b = 0; b <= maxB; b++) {
      const d = Math.abs(b - mu);
      const w = Math.exp(-d * 1.15);
      dist[b] = w;
      sum += w;
    }
    for (let b = 0; b <= maxB; b++) dist[b] /= sum;
    return dist;
  }

  /**
   * 칙령 공매 입찰 단계(phase === 'bid'):
   * 선공·원하는 칙령 확보 이득과 금 소모(축성 자금 유지 등)를 비교해 합법 입찰금(0..gold[me]) 선택.
   * HIDDEN INFO: game.bids / game.plans 절대 미접근!
   */
  function chooseBid(game, rand, W) {
    const n = game.n || 4;
    const seats = Array.isArray(game.seats) ? game.seats : Array.from({ length: n }, (_, q) => q);
    const nEdicts = game.nEdicts || Math.max(4, n);
    const me = game.current;
    const myGold = Math.max(0, Math.floor(game.gold[me] || 0));
    if (myGold === 0) return { type: 'bid', gold: 0 };

    const ctx = buildContext(game, rand, W);
    const board = analyzeEdictBoard(ctx);
    const turnArr = Array.isArray(game.turn) ? game.turn : (Array.isArray(game.tiebreak) ? game.tiebreak : seats);
    const myTurnPos = turnArr.indexOf(me);

    const opps = [];
    for (let q = 0; q < n; q++) {
      if (q === me) continue;
      opps.push({
        q,
        aheadOnTie: turnArr.indexOf(q) < myTurnPos,
        dist: estimateOppBidDist(game, q, board.baseBuildCost, ctx.orderProbs, ctx.provCount),
      });
    }

    // 합리적 탐색 상한: 일반 라운드는 최대 5, 마지막 라운드는 가진 금 전체
    const maxTry = ctx.isFinal ? myGold : Math.min(myGold, 5);
    const auctionScale = 0.35 + 0.50 * W.bidW;
    const bidFriction = 0.08 / Math.max(0.25, W.bidW);

    let bestBid = 0;
    let bestUtil = -Infinity;

    const pRank = new Float64Array(n);

    for (let b = 0; b <= maxTry; b++) {
      const avail = myGold - b;
      const sc = new Array(nEdicts);
      const ord = new Array(nEdicts);
      for (let k = 0; k < nEdicts; k++) {
        sc[k] = scoreEdictDetailed(ctx, board, k, avail, W).total;
        ord[k] = k;
      }

      // 내 선호 순위 정렬
      ord.sort((a, c) => sc[c] - sc[a]);
      const v0 = sc[ord[0]], v1 = sc[ord[1]], v2 = sc[ord[2]], v3 = sc[ord[3]];
      const topId = ord[0];
      // 선봉령(0)과 비최종 라운드의 축성 지원령(3)은 상대도 선호할 확률이 높음
      const topContested = topId === 0 ? 0.65 : (topId === 3 && !ctx.isFinal ? 0.48 : 0.28);

      const valAtRank = new Array(n);
      valAtRank[0] = v0;
      if (n >= 2) valAtRank[1] = (1 - topContested) * v0 + topContested * v1;
      if (n >= 3) valAtRank[2] = (1 - topContested) * 0.22 * v0 + 0.45 * v1 + (0.55 - (1 - topContested) * 0.22) * v2;
      if (n === 4) {
        valAtRank[3] = 0.15 * v2 + 0.85 * v3;
      } else if (n >= 5) {
        valAtRank[3] = 0.35 * v2 + 0.65 * v3;
        const v4 = sc[ord[4]];
        if (n === 5) valAtRank[4] = 0.15 * v3 + 0.85 * v4;
        else {
          // 6인: 여섯째 순위까지(병량령 포함)
          const v5 = sc[ord[5]];
          valAtRank[4] = 0.35 * v3 + 0.65 * v4;
          valAtRank[5] = 0.15 * v4 + 0.85 * v5;
        }
      }

      // 포아송-이항 DP: 나보다 먼저 고르는 상대 수 r(0..n-1)의 정확한 확률 분포 pRank[r]
      pRank.fill(0);
      pRank[0] = 1.0;
      for (let oi = 0; oi < opps.length; oi++) {
        const op = opps[oi];
        let p = 0;
        for (let ob = 0; ob < op.dist.length; ob++) {
          if (ob > b || (ob === b && op.aheadOnTie)) p += op.dist[ob];
        }
        const q = 1 - p;
        for (let r = oi + 1; r >= 1; r--) {
          pRank[r] = pRank[r] * q + pRank[r - 1] * p;
        }
        pRank[0] *= q;
      }

      let expTotal = 0;
      for (let r = 0; r < n; r++) expTotal += pRank[r] * valAtRank[r];
      const baseFloor = valAtRank[n - 1];
      const auctionGain = Math.max(0, expTotal - baseFloor);
      const util = baseFloor + auctionGain * auctionScale - b * bidFriction + (rand() - 0.5) * 1e-4;

      if (util > bestUtil) {
        bestUtil = util;
        bestBid = b;
      }
    }

    return { type: 'bid', gold: bestBid };
  }

  /**
   * 거점 고르기 단계(phase === 'home', draft: true):
   * 합법 후보(game.homeOptions(me)) 중 중립 확장성·지방 집중·타 가문 이격·방어 용이성을 종합해 결정적으로 선택한다.
   * HIDDEN INFO: game.plans / game.bids / _rngState 절대 미접근!
   */
  function chooseHome(game, rand, W) {
    const me = game.current;
    const opts = typeof game.homeOptions === 'function' ? game.homeOptions(me) : [];
    if (opts.length === 0) return null;
    if (opts.length === 1) return { type: 'home', prov: opts[0] };

    const owner = game.owner;
    const n = game.n || 4;
    const myProvs = [];
    const enemyProvs = [];
    const regMy = new Int8Array(NREG);
    const regEnemy = new Int8Array(NREG);
    const regFree = new Int8Array(NREG);

    for (let i = 0; i < NPROV; i++) {
      const o = owner[i];
      const r = PROV[i].region;
      if (o === me) {
        myProvs.push(i);
        regMy[r]++;
      } else if (o !== null) {
        enemyProvs.push(i);
        regEnemy[r]++;
      } else if (i !== CAPITAL) {
        regFree[r]++;
      }
    }

    // BFS: 가장 가까운 적 구니까지의 거리 (적이 아직 없으면 6)
    const distEnemy = new Int8Array(NPROV).fill(6);
    if (enemyProvs.length > 0) {
      const q = [];
      for (let i = 0; i < enemyProvs.length; i++) {
        distEnemy[enemyProvs[i]] = 0;
        q.push(enemyProvs[i]);
      }
      let qi = 0;
      while (qi < q.length) {
        const u = q[qi++];
        const du = distEnemy[u];
        const nbs = NB[u];
        for (let j = 0; j < nbs.length; j++) {
          const v = nbs[j];
          if (distEnemy[v] > du + 1) {
            distEnemy[v] = du + 1;
            q.push(v);
          }
        }
      }
    }

    const pickIdx = myProvs.length; // 0, 1, 2
    const myAdjFreeSet = new Set();
    for (let i = 0; i < myProvs.length; i++) {
      const nbs = NB[myProvs[i]];
      for (let j = 0; j < nbs.length; j++) {
        const v = nbs[j];
        if (owner[v] === null && v !== CAPITAL) myAdjFreeSet.add(v);
      }
    }

    let bestProv = opts[0];
    let bestScore = -Infinity;

    for (let idx = 0; idx < opts.length; idx++) {
      const p = opts[idx];
      const r = PROV[p].region;
      const nbs = NB[p];

      let freeNb = 0;
      let freeLandNb = 0;
      let freeSameRegNb = 0;
      let newClusterFreeNb = 0;
      let myNb = 0;
      let enemyNb = 0;
      let nearEnemyNb = 0;

      for (let j = 0; j < nbs.length; j++) {
        const v = nbs[j];
        const ov = owner[v];
        if (ov === me) {
          myNb++;
        } else if (ov !== null) {
          enemyNb++;
        } else if (v !== CAPITAL) {
          freeNb++;
          if (!isSea || !isSea(p, v)) freeLandNb++;
          if (PROV[v].region === r) freeSameRegNb++;
          if (!myAdjFreeSet.has(v)) newClusterFreeNb++;
          if (distEnemy[v] === 1) nearEnemyNb++;
        }
      }

      // 1. 중립 확장성 점수
      let expandVal = 0;
      if (pickIdx === 0) {
        expandVal = Math.min(5, freeNb) * 1.10 + Math.min(4, freeLandNb) * 0.45 + Math.min(3, freeSameRegNb) * 0.65;
        if (freeNb < 2) expandVal -= 2.8;
      } else {
        expandVal = Math.min(4, newClusterFreeNb) * 0.95 + Math.min(4, freeNb) * 0.45 + Math.min(3, freeLandNb) * 0.25;
        if (freeNb === 0) expandVal -= 1.2;
      }

      // 2. 지방 집중 & 지방 1위 보너스 확보 가치
      const regSize = REGION_SIZE[r];
      const myAfter = regMy[r] + 1;
      const oppInReg = regEnemy[r];
      let regionVal = 0;
      if (pickIdx === 0) {
        if (oppInReg === 0) {
          regionVal += (regSize <= 4 ? 2.6 : 1.5);
          if (regFree[r] >= 3) regionVal += 0.65;
        } else {
          regionVal -= oppInReg * 1.4;
        }
      } else {
        if (regMy[r] > 0) {
          const majority = Math.floor(regSize / 2) + 1;
          regionVal += 2.2;
          if (oppInReg === 0 && myAfter >= majority) regionVal += 1.6;
          else if (oppInReg === 0 && regSize <= 4) regionVal += 0.9;
          else if (oppInReg > 0 && myAfter > oppInReg) regionVal += 0.7;
          else if (oppInReg > 0 && myAfter <= oppInReg) regionVal -= 0.4;
        } else {
          if (oppInReg === 0) regionVal += (regSize <= 4 ? 0.55 : 0.25);
          else regionVal -= 0.9 * oppInReg;
        }
      }

      // 3. 타 가문 이격·방어 용이성
      const dE = distEnemy[p];
      let safetyVal = 0;
      if (enemyProvs.length > 0) safetyVal += Math.min(4, dE) * 0.95;
      if (enemyNb > 0) safetyVal -= enemyNb * 2.1;
      if (pickIdx === 0 && nearEnemyNb > 0) safetyVal -= Math.min(3, nearEnemyNb) * 0.45;
      if (pickIdx >= 1 && myNb >= 2) safetyVal += 0.85;
      if (nbs.length >= 6 && dE <= 2) safetyVal -= (nbs.length - 5) * 0.45;
      const crowdMult = n >= 5 ? 1.15 : 1.0;

      const score = expandVal * (0.55 + 0.22 * W.expandW)
        + regionVal * (0.55 + 0.25 * W.regionW)
        + safetyVal * (0.45 + 0.22 * W.defenseW) * crowdMult
        + (rand() - 0.5) * 1e-4;

      if (score > bestScore) {
        bestScore = score;
        bestProv = p;
      }
    }

    return { type: 'home', prov: bestProv };
  }

  function choose(game, rng, weights) {
    if (!game || game.isOver) return null;
    const rand = rng || Math.random;
    const W = weights ? { ...DEFAULT_WEIGHTS, ...weights } : DEFAULT_WEIGHTS;
    if (game.phase === 'home') return chooseHome(game, rand, W);
    if (game.phase === 'bid') return chooseBid(game, rand, W);
    if (game.phase === 'pick') return chooseEdict(game, rand, W);
    if (game.phase !== 'plan') return null;
    const ctx = buildContext(game, rand, W);
    const orders = searchBestPlan(ctx, rand, W);
    return {
      type: 'plan',
      orders: orders.map((o) => (o.kind === 'march'
        ? (o.via !== undefined ? { prov: o.prov, kind: 'march', to: o.to, n: o.n, via: o.via } : { prov: o.prov, kind: 'march', to: o.to, n: o.n })
        : { prov: o.prov, kind: o.kind })),
    };
  }

  const api = { choose, DEFAULT_WEIGHTS, FEATURES, randomPlan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DaimyoAI = api;
}(typeof self !== 'undefined' ? self : this));
