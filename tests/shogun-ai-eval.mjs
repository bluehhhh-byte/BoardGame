// 안개의 다이묘 (Daimyo of Mist) AI v3 검증:
// API 계약 · 숨은 정보 규칙(bid 단계 bids/plans/kindOrder 미접근 Proxy + pick/plan 단계 plans/kindOrder 미접근 Proxy + 변조 불변 + kindOrder 숨은 꼬리 순열 불변) ·
// 결정성 · 불변성 · 전 단계 합법성(bid/pick/plan, 장마/태풍 포함) ·
// 전술/칙령/입찰 픽스처 ·
// [기본 AI 1(좌석 회전) + 랜덤 3] 400판(AI 승률 >= 92%) · [랜덤 1(좌석 회전) + 기본 AI 3] 400판(랜덤 승률 <= 10%) ·
// [기본 AI 4] 400판(좌석 0 오다 / 1 우에스기 / 2 모리 / 3 시마즈 지분 승률·평균 점수 · 평균 입찰 금 · 칙령별 선점/선택 비율 · 칙령 보유자 승률 · 속도 < 80ms/판) ·
// [순서판 공개 절제(Ablation): 무시 AI 1(좌석 회전) + 정상 AI 3] 400판
// 실행: node tests/shogun-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../shogun/js/engine.js');
const AI = require('../shogun/js/ai.js');
const { DaimyoGame, PROV, NB, CLANS, HOME, GRAY, EDICTS, isSea } = Engine;

const provId = (name) => {
  const i = PROV.findIndex((p) => p.name === name);
  if (i < 0) throw new Error('구니 없음: ' + name);
  return i;
};

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  o: g.owner, t: g.troops, c: g.castle, u: g.unrest, g: g.gold, r: g.reserve, w: g.well,
  rd: g.round, ph: g.phase, cu: g.current, pl: g.plans, s: g.scores, x: g.isOver, wn: g.winners,
  tb: g.tiebreak, tu: g.turn, ev: g.event, bd: g.bids, ed: g.edictOf, pq: g.pickQueue,
  ko: g.kindOrder, ok: g.openKinds, z: g._rngState,
});

const moveKey = (m) => JSON.stringify(m);

function isLegalMove(g, move) {
  if (!move || typeof move !== 'object') return false;
  const p = g.current;
  if (g.phase === 'home') {
    return move.type === 'home' && g.homeOptions(p).includes(move.prov);
  }
  if (g.phase === 'bid') {
    return move.type === 'bid' && Number.isInteger(move.gold) && move.gold >= 0 && move.gold <= g.gold[p];
  }
  if (g.phase === 'pick') {
    return move.type === 'edict' && g.freeEdicts().includes(move.edict);
  }
  if (g.phase === 'plan') {
    return move.type === 'plan' && g.planErrors(p, move.orders).length === 0;
  }
  return false;
}

function fallbackMove(g) {
  if (g.phase === 'home') return { type: 'home', prov: g.homeOptions(g.current)[0] };
  if (g.phase === 'bid') return { type: 'bid', gold: 0 };
  if (g.phase === 'pick') return { type: 'edict', edict: g.freeEdicts()[0] };
  return { type: 'plan', orders: [] };
}

function setPlanState(g, edictOf = [1, 2, 3, 0], event = null) {
  g.phase = 'plan';
  g.current = 0;
  g.event = event;
  g.edictOf = edictOf.slice();
  g.bids = [0, 0, 0, 0];
  g.pickQueue = [0, 1, 2, 3];
  g.plans = [null, null, null, null];
  return g;
}

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) {
    pass++;
    console.log(`  ✅ ${name}${extra ? ' — ' + extra : ''}`);
  } else {
    fail++;
    console.log(`  ❌ ${name}${extra ? ' — ' + extra : ''}`);
  }
};

console.log('=== 안개의 다이묘 AI v3 검증 ===');

// 1. API 계약 검증
{
  const hasFn = typeof AI.choose === 'function' && typeof AI.randomPlan === 'function';
  const hasW = AI.DEFAULT_WEIGHTS && typeof AI.DEFAULT_WEIGHTS === 'object';
  const hasF = Array.isArray(AI.FEATURES) && AI.FEATURES.length > 0;
  const fValid = hasF && AI.FEATURES.every((f) =>
    f && typeof f.key === 'string' && typeof f.label === 'string' &&
    typeof f.min === 'number' && typeof f.max === 'number' && f.max > f.min &&
    typeof AI.DEFAULT_WEIGHTS[f.key] === 'number' &&
    AI.DEFAULT_WEIGHTS[f.key] >= f.min && AI.DEFAULT_WEIGHTS[f.key] <= f.max
  );
  const keysMatch = hasW && hasF &&
    Object.keys(AI.DEFAULT_WEIGHTS).length === AI.FEATURES.length &&
    AI.FEATURES.every((f) => Object.prototype.hasOwnProperty.call(AI.DEFAULT_WEIGHTS, f.key));
  check('API 계약 (choose, DEFAULT_WEIGHTS, FEATURES, randomPlan)', hasFn && hasW && fValid && keysMatch,
    `${AI.FEATURES.length}개 특징`);
}

// 2. 숨은 정보 규칙(HIDDEN INFO RULE):
//    - bid 단계: game.bids / game.plans / game.kindOrder / _rngState 미접근 Proxy + 앞선 좌석 bids 변조 불변
//    - pick 단계: game.plans / game.kindOrder / _rngState 미접근 Proxy
//    - plan 단계: game.plans / game.kindOrder / _rngState 미접근 Proxy + 앞선 좌석 plans 변조 불변
{
  let cheatViolation = null;
  let bidInvarianceOk = true;
  let planInvarianceOk = true;
  let checkedBid = 0, checkedPick = 0, checkedPlan = 0;

  for (let seed = 10; seed < 18; seed++) {
    const g = new DaimyoGame({ seed });
    const r = mulberry32(seed * 29 + 7);
    let steps = 0;
    while (!g.isOver && steps++ < 25) {
      const ph = g.phase;
      const me = g.current;

      const gameProxy = new Proxy(g, {
        get(target, prop, receiver) {
          if (prop === 'plans' || prop === '_rngState' || prop === 'kindOrder' || (ph === 'bid' && prop === 'bids')) {
            cheatViolation = `${String(prop)} accessed in phase=${ph} by seat ${me} round ${g.round}`;
            throw new Error(cheatViolation);
          }
          const val = Reflect.get(target, prop, receiver);
          return typeof val === 'function' ? val.bind(target) : val;
        },
      });

      let mProxy = null;
      try {
        mProxy = AI.choose(gameProxy, mulberry32(555 + seed * 31 + steps));
      } catch (e) {
        cheatViolation = e.message;
        break;
      }
      const mBase = AI.choose(g, mulberry32(555 + seed * 31 + steps));
      if (!mProxy || moveKey(mBase) !== moveKey(mProxy)) {
        if (ph === 'bid') bidInvarianceOk = false;
        else planInvarianceOk = false;
      }

      if (ph === 'bid' && me > 0) {
        checkedBid++;
        const gAlt1 = g.clone();
        const gAlt2 = g.clone();
        for (let q = 0; q < me; q++) {
          gAlt1.bids[q] = 0;
          gAlt2.bids[q] = 99;
        }
        const mA1 = AI.choose(gAlt1, mulberry32(555 + seed * 31 + steps));
        const mA2 = AI.choose(gAlt2, mulberry32(555 + seed * 31 + steps));
        if (moveKey(mBase) !== moveKey(mA1) || moveKey(mBase) !== moveKey(mA2)) bidInvarianceOk = false;
      } else if (ph === 'pick') {
        checkedPick++;
      } else if (ph === 'plan' && me > 0) {
        checkedPlan++;
        const gAlt1 = g.clone();
        const gAlt2 = g.clone();
        for (let q = 0; q < me; q++) {
          gAlt1.plans[q] = [];
          gAlt2.plans[q] = [{ prov: 0, kind: 'GARBAGE_PLAN_TEST', to: 99, n: 999 }];
        }
        const mA1 = AI.choose(gAlt1, mulberry32(555 + seed * 31 + steps));
        const mA2 = AI.choose(gAlt2, mulberry32(555 + seed * 31 + steps));
        if (moveKey(mBase) !== moveKey(mA1) || moveKey(mBase) !== moveKey(mA2)) planInvarianceOk = false;
      }

      g.play(AI.randomPlan(g, r));
    }
    if (cheatViolation) break;
  }

  check('숨은 정보 규칙 (bid: bids/plans/kindOrder 차단 + 앞선 입찰 변조 불변, pick/plan: plans/kindOrder 차단 + 앞선 계획 변조 불변)',
    cheatViolation === null && bidInvarianceOk && planInvarianceOk && checkedBid > 0 && checkedPick > 0 && checkedPlan > 0,
    cheatViolation || `bid ${checkedBid}회 · pick ${checkedPick}회 · plan ${checkedPlan}회 통과`);
}

// 2b. 숨은 정보 규칙 (순서판 꼬리 순열 불변): 여러 중반 상태(bid/pick/plan, 일반 openKinds=2 및 짙은 안개 openKinds=1 포함)에서
//     kindOrder[openKinds..] 를 임의로 치환해도 같은 RNG 시드에서 AI.choose 출력이 완전히 동일해야 한다.
{
  function allPerms(arr) {
    if (arr.length <= 1) return [arr.slice()];
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const rest = arr.slice(0, i).concat(arr.slice(i + 1));
      for (const p of allPerms(rest)) out.push([arr[i]].concat(p));
    }
    return out;
  }

  let tailInvariantOk = true;
  let statesChecked = 0;
  let permsChecked = 0;
  let mistStatesChecked = 0;
  const phasesChecked = new Set();

  for (let seed = 30; seed < 42; seed++) {
    const g = new DaimyoGame({ seed });
    const r = mulberry32(seed * 41 + 9);
    // 중반(2~5R)까지 랜덤/AI 혼합 진행하며 bid/pick/plan 상태 수집
    let steps = 0;
    while (!g.isOver && steps++ < 55) {
      if (g.round >= 2 && g.round <= 5 && Array.isArray(g.kindOrder) && g.openKinds < g.kindOrder.length) {
        const shouldCheck = (steps % 4 === 0) || (g.event === 'mist' && g.current === 0);
        if (shouldCheck) {
          statesChecked++;
          phasesChecked.add(g.phase);
          if (g.openKinds === 1) mistStatesChecked++;
          const prefix = g.kindOrder.slice(0, g.openKinds);
          const tail = g.kindOrder.slice(g.openKinds);
          const rngSeed = 7777 + seed * 97 + steps;
          const baseMove = AI.choose(g, mulberry32(rngSeed));
          const baseKey = moveKey(baseMove);
          const tailPerms = allPerms(tail);
          for (let ti = 0; ti < tailPerms.length; ti++) {
            const gAlt = g.clone();
            gAlt.kindOrder = prefix.concat(tailPerms[ti]);
            const altMove = AI.choose(gAlt, mulberry32(rngSeed));
            permsChecked++;
            if (moveKey(altMove) !== baseKey) {
              tailInvariantOk = false;
            }
          }
        }
      }
      g.play(steps % 2 === 0 ? AI.choose(g, r) : AI.randomPlan(g, r));
    }
  }

  // 짙은 안개(openKinds=1) 명시 상태도 추가 검증 (6개 꼬리 순열 전부)
  {
    const gMist = new DaimyoGame({ seed: 999, events: false });
    gMist.round = 3;
    gMist.event = 'mist';
    gMist.openKinds = 1;
    gMist.kindOrder = ['march', 'tax', 'recruit', 'build'];
    for (const ph of ['bid', 'pick', 'plan']) {
      const gCur = gMist.clone();
      if (ph === 'pick') {
        gCur.phase = 'pick'; gCur.pickQueue = [0, 1, 2, 3]; gCur.edictOf = [null, null, null, null]; gCur.current = 0;
      } else if (ph === 'plan') {
        setPlanState(gCur, [1, 2, 3, 0], 'mist');
        gCur.openKinds = 1;
        gCur.kindOrder = ['march', 'tax', 'recruit', 'build'];
      }
      statesChecked++;
      mistStatesChecked++;
      phasesChecked.add(ph);
      const baseKey = moveKey(AI.choose(gCur, mulberry32(4242 + ph.length)));
      for (const tp of allPerms(['tax', 'recruit', 'build'])) {
        const gAlt = gCur.clone();
        gAlt.kindOrder = ['march'].concat(tp);
        permsChecked++;
        if (moveKey(AI.choose(gAlt, mulberry32(4242 + ph.length))) !== baseKey) tailInvariantOk = false;
      }
    }
  }

  check('숨은 정보 규칙 (kindOrder[openKinds..] 꼬리 순열 불변 — bid/pick/plan, 일반+짙은 안개)',
    tailInvariantOk && statesChecked >= 20 && mistStatesChecked >= 3 && phasesChecked.size === 3,
    `상태 ${statesChecked}건(안개 ${mistStatesChecked}건) · 순열 ${permsChecked}회 · 단계 ${[...phasesChecked].join('/')}`);
}

// 3. 결정성 및 불변성 (bid / pick / plan 전 단계)
{
  const g = new DaimyoGame({ seed: 42 });
  const r = mulberry32(42);
  let detOk = true, immutOk = true;
  const seen = new Set();
  for (let k = 0; k < 15 && !g.isOver; k++) {
    seen.add(g.phase);
    const before = snap(g);
    const m1 = AI.choose(g, mulberry32(12345 + k));
    const m2 = AI.choose(g, mulberry32(12345 + k));
    const after = snap(g);
    if (!isLegalMove(g, m1) || moveKey(m1) !== moveKey(m2)) detOk = false;
    if (before !== after) immutOk = false;
    g.play(AI.randomPlan(g, r));
  }
  check('결정성 (bid·pick·plan 전 단계 같은 상태·RNG → 같은 수)', detOk && seen.size === 3, [...seen].join('/'));
  check('상태 불변 (bid·pick·plan choose 호출 전후 동일)', immutOk);
}

// 4. 전술·사건·칙령·입찰 픽스처
// 4a. 3+ 병력 스택이 인접 1낭인 중립 구니 옆에 있을 때 중립 확장 진군 선택
{
  const g = setPlanState(new DaimyoGame({ seed: 101, events: false }), [1, 2, 3, 0], null);
  g.round = 2;
  g.current = 0;
  g.gold[0] = 0;
  const [owari, mino, mikawa] = HOME[0];
  const etchu = provId('엣추');
  g.troops[owari] = 3;
  g.troops[mino] = 4;
  g.troops[mikawa] = 3;
  g.troops[etchu] = 1;
  g.well = [0, 0, 1, 2, 3, GRAY, GRAY];
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  const errs = g.planErrors(0, m.orders);
  const expandsNeutral = m && m.type === 'plan' && m.orders.some((o) =>
    o.kind === 'march' && g.owner[o.to] === null && g.troops[o.to] === 1 && g.troops[o.prov] >= 3
  );
  check('전술 픽스처: 3+ 병력 스택 옆 인접 1낭인 중립 구니로 확장 진군',
    errs.length === 0 && expandsNeutral && snap(g) === before, moveKey(m));
}

// 4b. 결산 라운드(3R) 금 >= 3 보유 시 안전 축성 선택
{
  const g = setPlanState(new DaimyoGame({ seed: 102, events: false }), [1, 2, 3, 0], null);
  g.round = 3;
  g.current = 0;
  g.gold[0] = 4;
  g.troops = Array(PROV.length).fill(5);
  for (const p of HOME[0]) g.troops[p] = 4;
  g.castle = Array(PROV.length).fill(false);
  g.well = Array(7).fill(GRAY);
  const before = snap(g);
  const m = AI.choose(g, mulberry32(2));
  const errs = g.planErrors(0, m.orders);
  const hasBuild = m && m.type === 'plan' && m.orders.some((o) => o.kind === 'build');
  check('전술 픽스처: 결산 라운드에 금 >= 3 보유 시 안전 축성 선택',
    errs.length === 0 && hasBuild && snap(g) === before, moveKey(m));
}

// 4c. 결산 라운드(3R) 큰 적 스택 인접 1병력 위협 국경 구니 방어 (징병 또는 아군 보강)
{
  const g = setPlanState(new DaimyoGame({ seed: 103, events: false }), [1, 2, 3, 0], null);
  g.round = 3;
  g.current = 0;
  g.gold[0] = 0;
  const [owari, mino, mikawa] = HOME[0];
  const etchu = provId('엣추');
  const shinano = provId('시나노');
  g.troops[mino] = 1;
  g.troops[owari] = 4;
  g.troops[mikawa] = 4;
  g.owner[etchu] = 1; g.troops[etchu] = 6;
  g.owner[shinano] = 1; g.troops[shinano] = 5;
  g.well = [1, 1, 1, GRAY, GRAY, GRAY, GRAY];
  const before = snap(g);
  const m = AI.choose(g, mulberry32(3));
  const errs = g.planErrors(0, m.orders);
  const defendsMino = m && m.type === 'plan' && m.orders.some((o) =>
    (o.kind === 'recruit' && o.prov === mino) ||
    (o.kind === 'march' && o.to === mino && o.n >= 1)
  );
  check('전술 픽스처: 결산 라운드에 큰 적 스택(병력 6) 인접 1병력 국경 구니(미노) 방어(징병/보강)',
    errs.length === 0 && defendsMino && snap(g) === before, moveKey(m));
}

// 4d. 사건 규칙 대응: 장마(진군 1장) · 태풍(해협 진군 금지)
{
  const gRain = setPlanState(new DaimyoGame({ seed: 104, events: false }), [0, 1, 2, 3], 'rain');
  gRain.round = 2;
  gRain.current = 0;
  for (const p of HOME[0]) gRain.troops[p] = 5;
  const mRain = AI.choose(gRain, mulberry32(4));
  const rainMarches = mRain.orders.filter((o) => o.kind === 'march').length;
  const rainOk = gRain.planErrors(0, mRain.orders).length === 0 && rainMarches <= 1;

  const gTyp = setPlanState(new DaimyoGame({ seed: 105, events: false }), [1, 2, 0, 3], 'typhoon');
  gTyp.round = 2;
  gTyp.current = 2; // 모리 (나가토-지쿠젠 해협 인접)
  gTyp.troops[provId('나가토')] = 6;
  gTyp.troops[provId('지쿠젠')] = 1;
  gTyp.owner[provId('지쿠젠')] = null;
  const mTyp = AI.choose(gTyp, mulberry32(5));
  const noSea = mTyp.orders.every((o) => o.kind !== 'march' || !isSea(o.prov, o.to));
  const typOk = gTyp.planErrors(2, mTyp.orders).length === 0 && noSea;
  check('사건 대응 픽스처: 장마(진군<=1) · 태풍(해협 진군 금지)', rainOk && typOk,
    `장마 진군 ${rainMarches}장, 태풍 해협 없음=${noSea}`);
}

// 4e. 칙령 선택 픽스처: 금 2·축성 지원령이면 축성 가능·공격 불리 → 축성 지원령(3) / 최종 결산 금 4·공격 기회 → 선봉령(0)
{
  const gC = new DaimyoGame({ seed: 106, events: false });
  gC.round = 3;
  gC.phase = 'pick';
  gC.current = 0;
  gC.pickQueue = [0, 1, 2, 3];
  gC.edictOf = [null, null, null, null];
  gC.gold = [2, 2, 2, 2];
  gC.troops = Array(PROV.length).fill(6);
  for (const p of HOME[0]) gC.troops[p] = 2;
  gC.castle = Array(PROV.length).fill(false);
  const mC = AI.choose(gC, mulberry32(6));

  const gV = new DaimyoGame({ seed: 107, events: false });
  gV.round = 6;
  gV.phase = 'pick';
  gV.current = 0;
  gV.pickQueue = [0, 1, 2, 3];
  gV.edictOf = [null, null, null, null];
  gV.gold = [4, 4, 4, 4];
  gV.well = [0, 0, 1, 2, 3, GRAY, GRAY]; // 6R 중반의 일반적인 혼합 탑
  for (const p of HOME[0]) gV.troops[p] = 5;
  const mV = AI.choose(gV, mulberry32(7));
  check('칙령 선택 픽스처: 금 2·수비형(3R) → 경제 칙령(상인 보호령·축성 지원령) / 금 4·공격형(6R) → 선봉령(0)',
    mC && mC.type === 'edict' && (mC.edict === 1 || mC.edict === 3) && mV && mV.type === 'edict' && mV.edict === 0,
    `축성형=${mC && EDICTS[mC.edict].name}(${mC && mC.edict}), 공격형=${mV && EDICTS[mV.edict].name}(${mV && mV.edict})`);
}

// 4f. 입찰 픽스처: 금 0이면 0 입찰 / 6R 여유 금 5 보유 시 >=1 입찰
{
  const g0 = new DaimyoGame({ seed: 108, events: false });
  g0.gold[0] = 0;
  const b0 = AI.choose(g0, mulberry32(8));

  const g6 = new DaimyoGame({ seed: 109, events: false });
  g6.round = 6;
  g6.gold = [5, 4, 4, 4];
  for (const p of HOME[0]) g6.troops[p] = 5;
  const b6 = AI.choose(g6, mulberry32(9));
  check('입찰 픽스처: 금 0 → 0 입찰 / 6R 여유 금 5 → >=1 입찰',
    b0 && b0.type === 'bid' && b0.gold === 0 && b6 && b6.type === 'bid' && b6.gold >= 1 && b6.gold <= 5,
    `금0→${b0 && b0.gold}, 6R금5→${b6 && b6.gold}`);
}

// 4g. 재징세 봉기 회피 픽스처: 불만 1 성 구니(세금 3, 봉기 위험)보다 불만 0 구니(세금 2, 안전)로 분산 징세
{
  const g = setPlanState(new DaimyoGame({ seed: 110, events: false }), [1, 2, 3, 0], null);
  g.round = 2;
  g.current = 0;
  g.gold[0] = 0;
  const [owari, mino, mikawa] = HOME[0];
  g.troops = Array(PROV.length).fill(5);
  g.troops[owari] = 2; g.castle[owari] = true; g.unrest[owari] = 1;
  g.troops[mino] = 2; g.castle[mino] = false; g.unrest[mino] = 1;
  g.troops[mikawa] = 2; g.castle[mikawa] = false; g.unrest[mikawa] = 0;
  g.well = Array(7).fill(GRAY);
  const before = snap(g);
  const m = AI.choose(g, mulberry32(10));
  const errs = g.planErrors(0, m.orders);
  const taxOrd = m && m.type === 'plan' ? m.orders.find((o) => o.kind === 'tax') : null;
  check('불만/봉기 픽스처: 불만 1 성 구니 대신 불만 0 구니로 분산 징세',
    errs.length === 0 && taxOrd && g.unrest[taxOrd.prov] === 0 && snap(g) === before, moveKey(m));
}

// 4h. 겨울 군량 대비 픽스처: 6R 불만 1·약병력 구니만 있을 때 겨울 군량 금을 축성/입찰로 날리지 않음
{
  const gP = setPlanState(new DaimyoGame({ seed: 111, events: false }), [1, 2, 3, 0], null);
  gP.round = 6;
  gP.current = 0;
  gP.gold[0] = 3; // 구니 4곳 → 군량 2. 축성(3금)하면 0금 → 겨울 봉기 2곳
  gP.troops = Array(PROV.length).fill(6);
  const my4 = HOME[0].concat([provId('이세')]);
  for (const p of my4) { gP.owner[p] = 0; gP.troops[p] = 2; gP.castle[p] = false; gP.unrest[p] = 1; }
  gP.well = Array(7).fill(GRAY);
  const mP = AI.choose(gP, mulberry32(11));
  const noSuicideBuild = mP && mP.type === 'plan' && gP.planErrors(0, mP.orders).length === 0
    && !mP.orders.some((o) => o.kind === 'build');

  const gB = new DaimyoGame({ seed: 112, events: false });
  gB.round = 6;
  gB.current = 0;
  gB.gold = [3, 4, 4, 4]; // 구니 6곳 → 군량 3. 불만 1 구니뿐이라 1금만 걸어도 겨울 부족
  gB.troops = Array(PROV.length).fill(6);
  const my6 = HOME[0].concat([provId('이세'), provId('오미'), provId('도토미')]);
  for (const p of my6) { gB.owner[p] = 0; gB.troops[p] = 2; gB.castle[p] = false; gB.unrest[p] = 1; }
  gB.well = Array(7).fill(GRAY);
  const mB = AI.choose(gB, mulberry32(12));
  const keepsUpkeepBid = mB && mB.type === 'bid' && mB.gold === 0;
  check('겨울 군량 픽스처: 6R 군량 부족 유발 축성 회피 및 군량 금 보존 입찰(0금)',
    noSuicideBuild && keepsUpkeepBid, `planBuild=${!noSuicideBuild}, bid=${mB && mB.gold}`);
}

// 5. [기본 AI 1(좌석 회전) + randomPlan 3] 400판 — AI 승률 >= 92% + 전 단계 합법성·불변성 + 봉기/군량 통계
const GAMES = 400;
let aiAnyWins1v3 = 0, aiSoloWins1v3 = 0, aiFracWins1v3 = 0;
let aiScore1v3 = 0, randScore1v3 = 0;
let aiTaxUpLost1v3 = 0, randTaxUpLost1v3 = 0;
let aiWinterShort1v3 = 0, randWinterShort1v3 = 0;
let aiWinterUpLost1v3 = 0, randWinterUpLost1v3 = 0;
let illegal = 0, mutated = 0, movesChecked = 0;
const t0 = Date.now();

for (let s = 0; s < GAMES; s++) {
  const aiSeat = s % 4;
  const g = new DaimyoGame({ seed: 10000 + s });
  const aiRng = mulberry32(s * 31 + 7);
  const randRng = mulberry32(s * 97 + 13);
  let guard = 0;
  while (!g.isOver && guard++ < 120) {
    const p = g.current;
    let move;
    if (p === aiSeat) {
      const before = s < 40 ? snap(g) : null;
      move = AI.choose(g, aiRng);
      movesChecked++;
      if (before !== null && snap(g) !== before) mutated++;
      if (!isLegalMove(g, move)) {
        illegal++;
        move = fallbackMove(g);
      }
    } else {
      move = AI.randomPlan(g, randRng);
      movesChecked++;
      if (!isLegalMove(g, move)) {
        illegal++;
        move = fallbackMove(g);
      }
    }
    const ev = g.play(move);
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i];
      if (e.type === 'uprising' && !e.hold) {
        if (e.cause === 'tax') {
          if (e.player === aiSeat) aiTaxUpLost1v3++;
          else randTaxUpLost1v3++;
        } else if (e.cause === 'winter') {
          if (e.player === aiSeat) aiWinterUpLost1v3++;
          else randWinterUpLost1v3++;
        }
      } else if (e.type === 'upkeep' && e.short > 0) {
        if (e.player === aiSeat) aiWinterShort1v3 += e.short;
        else randWinterShort1v3 += e.short;
      }
    }
  }
  if (g.winners.includes(aiSeat)) {
    aiAnyWins1v3++;
    aiFracWins1v3 += 1 / g.winners.length;
    if (g.winners.length === 1) aiSoloWins1v3++;
  }
  aiScore1v3 += g.scores[aiSeat];
  for (let p = 0; p < 4; p++) if (p !== aiSeat) randScore1v3 += g.scores[p] / 3;
}
const elapsed1AI = Date.now() - t0;
const aiWinRate1v3 = aiAnyWins1v3 / GAMES;
const aiFracRate1v3 = aiFracWins1v3 / GAMES;
const aiAvgTaxUpLost = aiTaxUpLost1v3 / GAMES;
const randAvgTaxUpLost = randTaxUpLost1v3 / (GAMES * 3);
const aiAvgWinterShort = aiWinterShort1v3 / GAMES;
const randAvgWinterShort = randWinterShort1v3 / (GAMES * 3);
const aiAvgWinterUpLost = aiWinterUpLost1v3 / GAMES;
const randAvgWinterUpLost = randWinterUpLost1v3 / (GAMES * 3);

check('전 단계(bid·pick·plan) 합법 수만 선택 (AI · randomPlan 전원)', illegal === 0, `${movesChecked}회 검사, 불법 ${illegal}건`);
check('game 상태 불변 (변이 없음)', mutated === 0, `변이 ${mutated}건`);
check(`[기본 AI 1 + 랜덤 3] 기본 AI 승률(공동승 포함) >= 92% (${GAMES}판, 좌석 회전)`, aiWinRate1v3 >= 0.92,
  `AI ${(aiWinRate1v3 * 100).toFixed(2)}% (단독 ${aiSoloWins1v3}, 공동포함 ${aiAnyWins1v3}, 지분 ${(aiFracRate1v3 * 100).toFixed(2)}% | 평균 점수 AI ${(aiScore1v3 / GAMES).toFixed(2)} vs 랜덤 ${(randScore1v3 / GAMES).toFixed(2)}, ${elapsed1AI}ms)`);
console.log(`  ℹ [봉기·군량 통계, 1AI vs 3랜덤 ${GAMES}판, 판당 1인 평균] 재징세 봉기 상실: AI ${aiAvgTaxUpLost.toFixed(3)}구니 vs 랜덤 ${randAvgTaxUpLost.toFixed(3)}구니 | 겨울 군량 부족: AI ${aiAvgWinterShort.toFixed(3)}금 vs 랜덤 ${randAvgWinterShort.toFixed(3)}금 (겨울 봉기 상실: AI ${aiAvgWinterUpLost.toFixed(3)} vs 랜덤 ${randAvgWinterUpLost.toFixed(3)}구니)`);
check(`[기본 AI 1 + 랜덤 3] 겨울 군량 부족(금/판) AI < 랜덤 (${GAMES}판)`,
  aiAvgWinterShort < randAvgWinterShort,
  `AI ${aiAvgWinterShort.toFixed(3)}금/판 vs 랜덤 ${randAvgWinterShort.toFixed(3)}금/판`);
check(`[기본 AI 1 + 랜덤 3] 재징세 봉기 상실(구니/판) AI < 랜덤 (${GAMES}판)`,
  aiAvgTaxUpLost < randAvgTaxUpLost,
  `AI ${aiAvgTaxUpLost.toFixed(3)}구니/판 vs 랜덤 ${randAvgTaxUpLost.toFixed(3)}구니/판`);

// 6. [randomPlan 1(좌석 회전) + 기본 AI 3] 400판 — 랜덤 승률 <= 10%
let randAnyWins1v3 = 0, randFracWins1v3 = 0;
let randScoreIn3AI = 0, aiScoreIn3AI = 0;
const t1 = Date.now();

for (let s = 0; s < GAMES; s++) {
  const randSeat = s % 4;
  const g = new DaimyoGame({ seed: 30000 + s });
  const aiRng = mulberry32(s * 43 + 11);
  const randRng = mulberry32(s * 71 + 19);
  let guard = 0;
  while (!g.isOver && guard++ < 120) {
    const p = g.current;
    const move = p === randSeat ? AI.randomPlan(g, randRng) : AI.choose(g, aiRng);
    g.play(move);
  }
  if (g.winners.includes(randSeat)) {
    randAnyWins1v3++;
    randFracWins1v3 += 1 / g.winners.length;
  }
  randScoreIn3AI += g.scores[randSeat];
  for (let p = 0; p < 4; p++) if (p !== randSeat) aiScoreIn3AI += g.scores[p] / 3;
}
const elapsed1R = Date.now() - t1;
const randWinRateIn3AI = randAnyWins1v3 / GAMES;
const randFracRateIn3AI = randFracWins1v3 / GAMES;

check(`[랜덤 1 + 기본 AI 3] 랜덤 승률(공동승 포함) <= 10% (${GAMES}판, 좌석 회전)`, randWinRateIn3AI <= 0.10,
  `랜덤 ${(randWinRateIn3AI * 100).toFixed(2)}% (공동포함 ${randAnyWins1v3}판, 지분 ${(randFracRateIn3AI * 100).toFixed(2)}% | 평균 점수 랜덤 ${(randScoreIn3AI / GAMES).toFixed(2)} vs AI ${(aiScoreIn3AI / GAMES).toFixed(2)}, ${elapsed1R}ms)`);

// 7. [기본 AI 4] 400판 — 좌석별 승률·평균 점수, 평균 입찰 금, 칙령 선택/1순위 비율, 칙령 보유자 승률, 평균 속도 < 80ms/판
const seatAnyWins = [0, 0, 0, 0];
const seatFracWins = [0, 0, 0, 0];
const seatScoreSum = [0, 0, 0, 0];
let ties4AI = 0;

let bidSum = 0, bidCount = 0;
const bidDist = [0, 0, 0, 0, 0]; // 0, 1, 2, 3, 4+
const edictFirstPick = [0, 0, 0, 0]; // 각 계절 1순위 선택자가 고른 칙령
const edictVolPick = [0, 0, 0, 0];   // 자발적 선택(앞 3명)으로 고른 횟수
const edictForced = [0, 0, 0, 0];    // 4순위 자동 배정 횟수
const edictHolderWinShare = [0, 0, 0, 0]; // 해당 칙령 보유 가문의 최종 지분 승률 합
const edictHolderGames = [0, 0, 0, 0];    // 표본 수 (= GAMES * 6)
let totalSeasons = 0;
let ai4TaxUpLost = 0, ai4WinterShort = 0, ai4WinterUpLost = 0;

const t2 = Date.now();

for (let s = 0; s < GAMES; s++) {
  const g = new DaimyoGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  const seasonHolders = []; // 게임 내 각 계절별 [edict -> player]
  let firstPickerThisSeason = true;
  let guard = 0;
  while (!g.isOver && guard++ < 120) {
    const ph = g.phase;
    const m = AI.choose(g, rng);
    if (!m) break;
    if (ph === 'bid') {
      bidSum += m.gold;
      bidCount++;
      bidDist[Math.min(4, m.gold)]++;
    }
    const ev = g.play(m);
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i];
      if (e.type === 'bids') {
        firstPickerThisSeason = true;
      } else if (e.type === 'edict') {
        if (e.forced) {
          edictForced[e.edict]++;
        } else {
          edictVolPick[e.edict]++;
          if (firstPickerThisSeason) {
            edictFirstPick[e.edict]++;
            firstPickerThisSeason = false;
          }
        }
      } else if (e.type === 'turn') {
        // 이 계절 4명 모두 칙령 확정
        const holder = [0, 0, 0, 0];
        for (let p = 0; p < 4; p++) holder[g.edictOf[p]] = p;
        seasonHolders.push(holder);
        totalSeasons++;
      } else if (e.type === 'uprising' && !e.hold) {
        if (e.cause === 'tax') ai4TaxUpLost++;
        else if (e.cause === 'winter') ai4WinterUpLost++;
      } else if (e.type === 'upkeep' && e.short > 0) {
        ai4WinterShort += e.short;
      }
    }
  }
  if (g.winners.length > 1) ties4AI++;
  const winShare = [0, 0, 0, 0];
  for (const w of g.winners) {
    seatAnyWins[w]++;
    seatFracWins[w] += 1 / g.winners.length;
    winShare[w] = 1 / g.winners.length;
  }
  for (let p = 0; p < 4; p++) seatScoreSum[p] += g.scores[p];
  for (let si = 0; si < seasonHolders.length; si++) {
    const h = seasonHolders[si];
    for (let k = 0; k < 4; k++) {
      edictHolderWinShare[k] += winShare[h[k]];
      edictHolderGames[k]++;
    }
  }
}

const elapsed4AI = Date.now() - t2;
const avgMsPerGame = elapsed4AI / GAMES;
const seatFracRates = seatFracWins.map((w) => w / GAMES);
const seatAnyRates = seatAnyWins.map((w) => w / GAMES);
const seatAvgScores = seatScoreSum.map((sc) => sc / GAMES);
const seatImbalance = seatFracRates.some((r) => r > 0.35 || r < 0.15);
const clanLabel = CLANS.map((c, i) => `${i} ${c}`).join(' / ');
const avgBid = bidCount > 0 ? bidSum / bidCount : 0;
const edictFirstRates = edictFirstPick.map((c) => c / Math.max(1, totalSeasons));
const edictVolRates = edictVolPick.map((c) => c / Math.max(1, totalSeasons * 3));
const edictWinRates = edictHolderWinShare.map((w, k) => w / Math.max(1, edictHolderGames[k]));

check('기본 AI 4명 평균 속도 < 80ms/판', avgMsPerGame < 80,
  `${avgMsPerGame.toFixed(2)}ms/판 (${elapsed4AI}ms / ${GAMES}판)`);

const EDICTS4 = EDICTS.slice(0, 4);
console.log(`  ℹ [기본 AI 4명, ${GAMES}판] 좌석별 지분 승률 (${clanLabel}): ${seatFracRates.map((r) => (r * 100).toFixed(1) + '%').join(' / ')}`);
console.log(`  ℹ [기본 AI 4명, ${GAMES}판] 좌석별 공동포함 승률 (${clanLabel}): ${seatAnyRates.map((r) => (r * 100).toFixed(1) + '%').join(' / ')} (공동승 ${ties4AI}판)`);
console.log(`  ℹ [기본 AI 4명, ${GAMES}판] 좌석별 평균 점수 (${clanLabel}): ${seatAvgScores.map((x) => x.toFixed(2)).join(' / ')}`);
console.log(`  ℹ [공매 입찰] 평균 입찰 금: ${avgBid.toFixed(2)}금 (분포 0:${(bidDist[0] / bidCount * 100).toFixed(1)}% / 1:${(bidDist[1] / bidCount * 100).toFixed(1)}% / 2:${(bidDist[2] / bidCount * 100).toFixed(1)}% / 3:${(bidDist[3] / bidCount * 100).toFixed(1)}% / 4+:${(bidDist[4] / bidCount * 100).toFixed(1)}%)`);
console.log(`  ℹ [칙령 1순위 선점률] ${EDICTS4.map((e, k) => `${e.name} ${(edictFirstRates[k] * 100).toFixed(1)}%`).join(' / ')}`);
console.log(`  ℹ [칙령 자발 선택(1~3순위) 비율] ${EDICTS4.map((e, k) => `${e.name} ${(edictVolRates[k] * 100).toFixed(1)}% (강제배정 ${(edictForced[k] / Math.max(1, totalSeasons) * 100).toFixed(1)}%)`).join(' / ')}`);
console.log(`  ℹ [칙령 보유자 지분 승률 (기준 25%)] ${EDICTS4.map((e, k) => `${e.name} ${(edictWinRates[k] * 100).toFixed(1)}%`).join(' / ')}`);
console.log(`  ℹ [기본 AI 4명, ${GAMES}판, 판당 1인 평균] 재징세 봉기 상실: ${(ai4TaxUpLost / (GAMES * 4)).toFixed(3)}구니 · 겨울 군량 부족: ${(ai4WinterShort / (GAMES * 4)).toFixed(3)}금 · 겨울 봉기 상실: ${(ai4WinterUpLost / (GAMES * 4)).toFixed(3)}구니`);

if (seatImbalance) {
  const outSeats = seatFracRates
    .map((r, i) => (r > 0.35 || r < 0.15 ? `${i} ${CLANS[i]}(${(r * 100).toFixed(1)}%)` : null))
    .filter(Boolean)
    .join(', ');
  console.log(`  ⚠ 좌석 편차 알림 (15%~35% 범위 이탈): ${outSeats} — 엔진은 미수정`);
}
const domEdicts = EDICTS4
  .map((e, k) => (edictFirstRates[k] > 0.45 || edictWinRates[k] > 0.30 || edictWinRates[k] < 0.20
    ? `${e.name}(1순위 ${(edictFirstRates[k] * 100).toFixed(1)}%, 승률 ${(edictWinRates[k] * 100).toFixed(1)}%)`
    : null))
  .filter(Boolean);
if (domEdicts.length > 0) {
  console.log(`  ⚠ 칙령 편차 알림 (1순위 >45% 또는 승률 20~30% 이탈): ${domEdicts.join(', ')} — 엔진은 미수정`);
}

const base4pPass = pass;
const base4pTotal = pass + fail;

// 7b. 순서판 공개 절제(Ablation): 공개 접두사 무시 AI(visibleKinds -> all null) 1명(좌석 회전) vs 정상 AI 3명, 400판
const ABLATION_GAMES = 400;
let ablSeatShare = 0, infSeatShare = 0;
let ablScoreSum = 0, infScoreSum = 0;
const blindView = (g) => new Proxy(g, {
  get(target, prop, receiver) {
    if (prop === 'visibleKinds') return () => [null, null, null, null];
    if (prop === 'openKinds') return 0;
    const val = Reflect.get(target, prop, receiver);
    return typeof val === 'function' ? val.bind(target) : val;
  },
});
const tAbl = Date.now();
for (let s = 0; s < ABLATION_GAMES; s++) {
  const ablSeat = s % 4;
  const g = new DaimyoGame({ seed: 200000 + s });
  const rng = mulberry32(s * 53 + 17);
  let guard = 0;
  while (!g.isOver && guard++ < 120) {
    const p = g.current;
    const move = p === ablSeat ? AI.choose(blindView(g), rng) : AI.choose(g, rng);
    g.play(move);
  }
  const share = 1 / g.winners.length;
  for (const w of g.winners) {
    if (w === ablSeat) ablSeatShare += share;
    else infSeatShare += share / 3;
  }
  ablScoreSum += g.scores[ablSeat];
  for (let p = 0; p < 4; p++) if (p !== ablSeat) infScoreSum += g.scores[p] / 3;
}
const elapsedAbl = Date.now() - tAbl;
const ablRate = ablSeatShare / ABLATION_GAMES;
const infRate = infSeatShare / ABLATION_GAMES;
const ablDiffPp = (infRate - ablRate) * 100;
console.log(`  ℹ [순서판 공개 절제(Ablation), ${ABLATION_GAMES}판] 정상 AI 좌석 지분 ${(infRate * 100).toFixed(2)}% vs 순서판 무시 AI ${(ablRate * 100).toFixed(2)}% (${ablDiffPp >= 0 ? '+' : ''}${ablDiffPp.toFixed(2)}pp | 평균 점수 정상 ${(infScoreSum / ABLATION_GAMES).toFixed(2)} vs 무시 ${(ablScoreSum / ABLATION_GAMES).toFixed(2)}, ${elapsedAbl}ms)`);
check(`순서판 공개 절제(Ablation): 정상 AI 지분 >= 무시 AI − 3pp (${ABLATION_GAMES}판, 좌석 회전)`,
  infRate >= ablRate - 0.03,
  `정상 ${(infRate * 100).toFixed(2)}% vs 무시 ${(ablRate * 100).toFixed(2)}% (${ablDiffPp >= 0 ? '+' : ''}${ablDiffPp.toFixed(2)}pp)`);

// 8. 다인원(3인·5인 역사 배치) 및 4인 거점 고르기(draft) 확장 검증
function evalVariantMode({ label, players, draft, games = 200, seedBase, years = 2 }) {
  const n = players;
  const nEdicts = Math.max(4, n);
  const edictsUsed = EDICTS.slice(0, nEdicts);
  let illegalCnt = 0, throwCnt = 0, unfinished = 0, movesCnt = 0;

  // 8a. 1 AI vs (n-1) randomPlan
  let aiAnyWins = 0, aiSoloWins = 0, aiFracWins = 0;
  let aiScoreSum = 0, randScoreSum = 0;
  const tv0 = Date.now();
  for (let s = 0; s < games; s++) {
    const aiSeat = s % n;
    const g = new DaimyoGame({ seed: seedBase + s, players: n, draft, years });
    const aiRng = mulberry32((seedBase + s) * 31 + 7);
    const randRng = mulberry32((seedBase + s) * 97 + 13);
    let guard = 0;
    try {
      while (!g.isOver && guard++ < 160 * years) {
        const p = g.current;
        const move = p === aiSeat ? AI.choose(g, aiRng) : AI.randomPlan(g, randRng);
        movesCnt++;
        if (!isLegalMove(g, move)) {
          illegalCnt++;
          g.play(fallbackMove(g));
        } else {
          g.play(move);
        }
      }
    } catch (e) {
      throwCnt++;
    }
    if (!g.isOver) unfinished++;
    if (g.winners.includes(aiSeat)) {
      aiAnyWins++;
      aiFracWins += 1 / g.winners.length;
      if (g.winners.length === 1) aiSoloWins++;
    }
    aiScoreSum += g.scores[aiSeat];
    for (let p = 0; p < n; p++) if (p !== aiSeat) randScoreSum += g.scores[p] / (n - 1);
  }
  const ms1vR = Date.now() - tv0;
  const winRate1vR = aiAnyWins / games;

  // 8b. n AI self-play (200판): 합법성, 좌석별 승률, 칙령 1순위 선점률(수비령 포함)
  const sAnyWins = Array(n).fill(0);
  const sFracWins = Array(n).fill(0);
  const sScoreSum = Array(n).fill(0);
  let ties = 0, bSum = 0, bCnt = 0, seasons = 0;
  const eFirst = Array(nEdicts).fill(0);
  const eVol = Array(nEdicts).fill(0);
  const eForc = Array(nEdicts).fill(0);
  const eHoldShare = Array(nEdicts).fill(0);
  const eHoldCnt = Array(nEdicts).fill(0);
  let clanNames = null;

  const tv1 = Date.now();
  for (let s = 0; s < games; s++) {
    const g = new DaimyoGame({ seed: seedBase + 10000 + s, players: n, draft, years });
    if (!clanNames) clanNames = g.seats.map((p) => `${p} ${g.clanName(p)}`);
    const rng = mulberry32((seedBase + s) * 17 + 3);
    const seasonHolders = [];
    let firstPicker = true;
    let guard = 0;
    try {
      while (!g.isOver && guard++ < 160 * years) {
        const ph = g.phase;
        const m = AI.choose(g, rng);
        movesCnt++;
        if (!isLegalMove(g, m)) {
          illegalCnt++;
          g.play(fallbackMove(g));
          continue;
        }
        if (ph === 'bid') { bSum += m.gold; bCnt++; }
        const ev = g.play(m);
        for (let i = 0; i < ev.length; i++) {
          const e = ev[i];
          if (e.type === 'bids') {
            firstPicker = true;
          } else if (e.type === 'edict') {
            if (e.forced) {
              eForc[e.edict]++;
            } else {
              eVol[e.edict]++;
              if (firstPicker) { eFirst[e.edict]++; firstPicker = false; }
            }
          } else if (e.type === 'turn') {
            const holder = Array(nEdicts).fill(-1);
            for (let p = 0; p < n; p++) holder[g.edictOf[p]] = p;
            seasonHolders.push(holder);
            seasons++;
          }
        }
      }
    } catch (e) {
      throwCnt++;
    }
    if (!g.isOver) unfinished++;
    if (g.winners.length > 1) ties++;
    const winShare = Array(n).fill(0);
    for (const w of g.winners) {
      sAnyWins[w]++;
      sFracWins[w] += 1 / g.winners.length;
      winShare[w] = 1 / g.winners.length;
    }
    for (let p = 0; p < n; p++) sScoreSum[p] += g.scores[p];
    for (let si = 0; si < seasonHolders.length; si++) {
      const h = seasonHolders[si];
      for (let k = 0; k < nEdicts; k++) {
        if (h[k] >= 0) {
          eHoldShare[k] += winShare[h[k]];
          eHoldCnt[k]++;
        }
      }
    }
  }
  const msAllAI = Date.now() - tv1;

  check(`[${label}] ${games}판×2 완주·합법 수·예외 없음`, illegalCnt === 0 && throwCnt === 0 && unfinished === 0,
    `${movesCnt}수 검사, 불법 ${illegalCnt}, 예외 ${throwCnt}, 미완료 ${unfinished} (${ms1vR + msAllAI}ms)`);
  check(`[${label}] 1 AI vs 랜덤 ${n - 1} 승률 > 70% (${games}판)`, winRate1vR > 0.70,
    `AI ${(winRate1vR * 100).toFixed(1)}% (단독 ${aiSoloWins}, 공동포함 ${aiAnyWins}, 지분 ${(aiFracWins / games * 100).toFixed(1)}% | 점수 ${(aiScoreSum / games).toFixed(1)} vs ${(randScoreSum / games).toFixed(1)})`);

  const fracRates = sFracWins.map((w) => w / games);
  const avgScores = sScoreSum.map((sc) => sc / games);
  const modeAvgBid = bCnt > 0 ? bSum / bCnt : 0;
  const firstRates = eFirst.map((c) => c / Math.max(1, seasons));
  const holdWinRates = eHoldShare.map((w, k) => (eHoldCnt[k] > 0 ? w / eHoldCnt[k] : 0));
  const fairSeat = 1 / n;

  console.log(`  ℹ [${label} AI ${n}명, ${games}판] 좌석 지분 승률 (${clanNames.join(' / ')}): ${fracRates.map((r) => (r * 100).toFixed(1) + '%').join(' / ')} (공동승 ${ties}판, 평균 입찰 ${modeAvgBid.toFixed(2)}금, ${(msAllAI / games).toFixed(1)}ms/판)`);
  console.log(`  ℹ [${label} AI ${n}명, ${games}판] 좌석 평균 점수: ${avgScores.map((x) => x.toFixed(2)).join(' / ')}`);
  console.log(`  ℹ [${label} 칙령 1순위 선점률] ${edictsUsed.map((e, k) => `${e.name} ${(firstRates[k] * 100).toFixed(1)}%`).join(' / ')}`);
  console.log(`  ℹ [${label} 칙령 보유자 지분 승률] ${edictsUsed.map((e, k) => `${e.name} ${(holdWinRates[k] * 100).toFixed(1)}%`).join(' / ')}`);

  const outSeats = fracRates
    .map((r, i) => (Math.abs(r - fairSeat) > 0.12 ? `${clanNames[i]}(${(r * 100).toFixed(1)}%)` : null))
    .filter(Boolean);
  if (outSeats.length > 0) {
    console.log(`  ⚠ [${label}] 좌석 편차 알림 (기준 ${(fairSeat * 100).toFixed(1)}% ±12% 이탈): ${outSeats.join(', ')}`);
  }
  const domModeEdicts = edictsUsed
    .map((e, k) => (firstRates[k] > 0.50 ? `${e.name}(1순위 ${(firstRates[k] * 100).toFixed(1)}%)` : null))
    .filter(Boolean);
  if (domModeEdicts.length > 0) {
    console.log(`  ⚠ [${label}] 칙령 선점 편차 알림 (>50%): ${domModeEdicts.join(', ')}`);
  }

  return { winRate1vR, fracRates, firstRates, modeAvgBid };
}

// 4인 거점 고르기(home) 결정성·불변성·숨은 정보 차단 검사
{
  let homeDetOk = true, homeImmutOk = true, homeHiddenOk = true, homeChecked = 0;
  for (let seed = 800; seed < 804; seed++) {
    const g = new DaimyoGame({ seed, players: 4, draft: true });
    while (g.phase === 'home' && !g.isOver) {
      const before = snap(g);
      const proxy = new Proxy(g, {
        get(target, prop, receiver) {
          if (prop === 'plans' || prop === 'bids' || prop === '_rngState' || prop === 'kindOrder') {
            homeHiddenOk = false;
            throw new Error(`home hidden access: ${String(prop)}`);
          }
          const val = Reflect.get(target, prop, receiver);
          return typeof val === 'function' ? val.bind(target) : val;
        },
      });
      const m1 = AI.choose(proxy, mulberry32(seed * 101 + homeChecked));
      const m2 = AI.choose(g, mulberry32(seed * 101 + homeChecked));
      if (!isLegalMove(g, m1) || moveKey(m1) !== moveKey(m2)) homeDetOk = false;
      if (snap(g) !== before) homeImmutOk = false;
      g.play(m1);
      homeChecked++;
    }
  }
  check('거점 고르기(home) 결정성·불변성·숨은 정보 차단', homeDetOk && homeImmutOk && homeHiddenOk && homeChecked === 48,
    `${homeChecked}회 검사`);
}

evalVariantMode({ label: '3인 역사', players: 3, draft: false, games: 200, seedBase: 70000 });
evalVariantMode({ label: '5인 역사', players: 5, draft: false, games: 200, seedBase: 90000 });
evalVariantMode({ label: '4인 거점 고르기', players: 4, draft: true, games: 200, seedBase: 110000 });
evalVariantMode({ label: '6인 역사', players: 6, draft: false, games: 200, seedBase: 130000 });
evalVariantMode({ label: '4인 10년 관전', players: 4, draft: false, games: 60, seedBase: 150000, years: 10 });

const ok = fail === 0;
console.log(`DAIMYO AI EVAL (4p historic): ${base4pPass === base4pTotal ? 'PASS' : 'FAIL'} (1AI-vs-3rand ${(aiWinRate1v3 * 100).toFixed(1)}%, 1rand-vs-3AI ${(randWinRateIn3AI * 100).toFixed(1)}%, 4AI seats [${seatFracRates.map((r) => (r * 100).toFixed(1) + '%').join(',')}], avgBid ${avgBid.toFixed(2)}, ${avgMsPerGame.toFixed(2)}ms/game, checks ${base4pPass}/${base4pTotal})`);
console.log(`DAIMYO AI EVAL: ${ok ? 'PASS' : 'FAIL'} (1AI-vs-3rand ${(aiWinRate1v3 * 100).toFixed(1)}%, 1rand-vs-3AI ${(randWinRateIn3AI * 100).toFixed(1)}%, 4AI seats [${seatFracRates.map((r) => (r * 100).toFixed(1) + '%').join(',')}], avgBid ${avgBid.toFixed(2)}, ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
