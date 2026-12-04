// 안개의 다이묘 (Daimyo of Mist) AI 검증:
// API 계약 · 숨은 정보 규칙(game.plans 미접근 Proxy + 앞선 좌석 plans 변조 불변) · 결정성 · 불변성 · 합법성 ·
// 전술 픽스처(유리한 축성, 유리한 진군, 점수 라운드 직전 1병력 위협 구니 방어) ·
// [기본 AI 1(좌석 회전) + 랜덤 3] 400판(AI 승률 >= 70%) · [랜덤 1(좌석 회전) + 기본 AI 3] 400판(랜덤 승률 <= 10%) ·
// [기본 AI 4] 400판(좌석 0/1/2/3 승률·평균 점수 보고 + 평균 속도 < 60ms/판)
// 실행: node tests/daimyo-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../daimyo/js/engine.js');
const AI = require('../daimyo/js/ai.js');
const { DaimyoGame, PROV, NB, ROUNDS, SUPPLY, GRAY } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  o: g.owner, t: g.troops, c: g.castle, g: g.gold, r: g.reserve, w: g.well,
  rd: g.round, ph: g.phase, cu: g.current, pl: g.plans, s: g.scores, x: g.isOver, wn: g.winners, z: g._rngState,
});

const moveKey = (m) => JSON.stringify(m);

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

console.log('=== 안개의 다이묘 AI 검증 ===');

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

// 2. 숨은 정보 규칙(HIDDEN INFO RULE): game.plans 미접근 Proxy + 앞선 좌석 plans 변조 불변
{
  let cheatViolation = null;
  let invarianceOk = true;

  for (let seed = 10; seed < 18; seed++) {
    const g = new DaimyoGame({ seed });
    const r = mulberry32(seed * 29 + 7);
    // 1~2라운드 진행 후 좌석 1, 2, 3 차례에서 점검
    for (let step = 0; step < 4 + (seed % 3) && !g.isOver; step++) {
      g.play(AI.randomPlan(g, r));
    }
    const me = g.current;
    // 앞선 좌석(0..me-1)의 plans에 서로 다른 계획·쓰레기 값을 채워 비교
    const gAlt1 = g.clone();
    const gAlt2 = g.clone();
    for (let q = 0; q < me; q++) {
      gAlt1.plans[q] = [];
      gAlt2.plans[q] = [{ prov: 0, kind: 'GARBAGE_PLAN_TEST', to: 99, n: 999 }];
    }

    const gameProxy = new Proxy(g, {
      get(target, prop, receiver) {
        if (prop === 'plans' || prop === '_rngState') {
          cheatViolation = `${String(prop)} accessed by seat ${me} in round ${g.round}`;
          throw new Error(cheatViolation);
        }
        const val = Reflect.get(target, prop, receiver);
        return typeof val === 'function' ? val.bind(target) : val;
      },
    });

    let mProxy = null;
    try {
      mProxy = AI.choose(gameProxy, mulberry32(555 + seed));
    } catch (e) {
      cheatViolation = e.message;
    }

    const mBase = AI.choose(g, mulberry32(555 + seed));
    const mAlt1 = AI.choose(gAlt1, mulberry32(555 + seed));
    const mAlt2 = AI.choose(gAlt2, mulberry32(555 + seed));

    if (!mProxy || moveKey(mBase) !== moveKey(mProxy) || moveKey(mBase) !== moveKey(mAlt1) || moveKey(mBase) !== moveKey(mAlt2)) {
      invarianceOk = false;
    }
  }
  check('숨은 정보 규칙 (game.plans 미접근 Proxy + 앞선 좌석 plans 변조 불변)',
    cheatViolation === null && invarianceOk,
    cheatViolation || 'Proxy 차단 + 앞선 좌석 plans 변조/쓰레기 주입 불변 통과');
}

// 3. 결정성 및 불변성
{
  const g = new DaimyoGame({ seed: 42 });
  const r = mulberry32(42);
  for (let k = 0; k < 6; k++) g.play(AI.randomPlan(g, r));
  const before = snap(g);
  const m1 = AI.choose(g, mulberry32(12345));
  const m2 = AI.choose(g, mulberry32(12345));
  const after = snap(g);
  check('결정성 (같은 상태·RNG → 같은 계획)', moveKey(m1) === moveKey(m2), moveKey(m1));
  check('상태 불변 (choose 호출 전후 동일)', before === after);
}

// 4. 전술 픽스처
// 4a. 명확히 유리한 축성: 6라운드, 금 4, 성 없는 안전한 구니 보유 → 반드시 축성 포함
{
  const g = new DaimyoGame({ seed: 101 });
  g.round = 6;
  g.current = 0;
  g.gold[0] = 4;
  // 좌석 0: 서산(9), 장원(10), 학야(12) 모두 병력 4로 안전, 인접 적/중립은 강해서 공격보다 축성이 확실한 +1점
  g.troops = Array(PROV.length).fill(5);
  g.troops[9] = 4; g.troops[10] = 4; g.troops[12] = 4;
  g.castle = Array(PROV.length).fill(false);
  g.well = Array(5).fill(GRAY);
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  const hasBuild = m && m.type === 'plan' && m.orders.some((o) => o.kind === 'build');
  const errs = g.planErrors(0, m.orders);
  check('전술 픽스처: 명확히 유리한 축성 상황(6R, 금 4)에서 축성 선택',
    errs.length === 0 && hasBuild && snap(g) === before, moveKey(m));
}

// 4b. 명확히 유리한 진군: 6라운드, 빈(병력 0) 성 있는 적/중립 구니가 내 큰 스택 옆에 있음 → 반드시 진군 공격
{
  const g = new DaimyoGame({ seed: 102 });
  g.round = 6;
  g.current = 0;
  g.gold[0] = 0; // 축성 불가
  g.owner[11] = 1; // 월계(서 지방): 다케루 소유, 성 있음, 병력 0!
  g.troops[11] = 0;
  g.castle[11] = true;
  g.troops[10] = 6; // 장원(나 소유, 월계와 이웃)에 병력 6!
  g.troops[9] = 4; g.troops[12] = 4;
  g.well = [0, 0, 0, GRAY, GRAY]; // 우물도 내 색 유리
  const m = AI.choose(g, mulberry32(2));
  const attacks11 = m && m.orders.some((o) => o.kind === 'march' && o.to === 11);
  const errs = g.planErrors(0, m.orders);
  check('전술 픽스처: 명확히 유리한 진군(병력 0·성 있는 인접 구니) 공격 선택',
    errs.length === 0 && attacks11, moveKey(m));
}

// 4c. 점수 라운드(3라운드) 직전 큰 적 스택 옆에 1병력짜리 내 구니 방어 (징병 또는 아군 보강)
{
  const g = new DaimyoGame({ seed: 103 });
  g.round = 3; // 점수 라운드!
  g.current = 0;
  g.gold[0] = 0;
  // 좌석 0: 9(서산, 병력 1, 성 없음), 10(장원, 병력 4), 12(학야, 병력 4).
  // 적 좌석 1: 0(설봉, 9의 이웃!)에 병력 6의 큰 스택!
  // 9를 빼앗기면 서 지방 1위가 흔들리고 점수를 잃음.
  g.troops[9] = 1;
  g.troops[10] = 4;
  g.troops[12] = 4;
  g.troops[0] = 6; // 다케루 큰 스택
  g.owner[11] = 1; g.troops[11] = 5; // 11도 다케루 강병(서 지방 11 점유 -> 9 뺏기면 서 지방 2:2 동률 위험!)
  g.well = [1, 1, GRAY, GRAY, GRAY];
  const m = AI.choose(g, mulberry32(3));
  const defends9 = m && m.orders.some((o) =>
    (o.kind === 'recruit' && o.prov === 9) ||
    (o.kind === 'march' && o.to === 9 && o.n >= 1)
  );
  const errs = g.planErrors(0, m.orders);
  check('전술 픽스처: 점수 라운드에 큰 적 스택(병력 6) 인접 1병력 구니(9) 방어(징병/보강)',
    errs.length === 0 && defends9, moveKey(m));
}

// 5. [기본 AI 1(좌석 회전) + randomPlan 3] 400판 — AI 승률 >= 70% + 합법성·불변성
const GAMES = 400;
let aiAnyWins1v3 = 0, aiSoloWins1v3 = 0, aiFracWins1v3 = 0;
let aiScore1v3 = 0, randScore1v3 = 0;
let illegal = 0, mutated = 0, plansChecked = 0;
const t0 = Date.now();

for (let s = 0; s < GAMES; s++) {
  const aiSeat = s % 4;
  const g = new DaimyoGame({ seed: 10000 + s });
  const aiRng = mulberry32(s * 31 + 7);
  const randRng = mulberry32(s * 97 + 13);
  while (!g.isOver) {
    const p = g.current;
    let move;
    if (p === aiSeat) {
      const before = s < 40 ? snap(g) : null;
      move = AI.choose(g, aiRng);
      plansChecked++;
      if (before !== null && snap(g) !== before) mutated++;
      if (!move || move.type !== 'plan' || g.planErrors(p, move.orders).length > 0) {
        illegal++;
        move = { type: 'plan', orders: [] };
      }
    } else {
      move = AI.randomPlan(g, randRng);
      if (!move || move.type !== 'plan' || g.planErrors(p, move.orders).length > 0) {
        illegal++;
        move = { type: 'plan', orders: [] };
      }
    }
    g.play(move);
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

check('합법 계획만 선택 (AI · randomPlan 전원)', illegal === 0, `${plansChecked}회 검사, 불법 ${illegal}건`);
check('game 상태 불변 (변이 없음)', mutated === 0, `변이 ${mutated}건`);
check(`[기본 AI 1 + 랜덤 3] 기본 AI 승률(공동승 포함) >= 70% (${GAMES}판, 좌석 회전)`, aiWinRate1v3 >= 0.70,
  `AI ${(aiWinRate1v3 * 100).toFixed(2)}% (단독 ${aiSoloWins1v3}, 공동포함 ${aiAnyWins1v3}, 지분 ${(aiFracRate1v3 * 100).toFixed(2)}% | 평균 점수 AI ${(aiScore1v3 / GAMES).toFixed(2)} vs 랜덤 ${(randScore1v3 / GAMES).toFixed(2)}, ${elapsed1AI}ms)`);

// 6. [randomPlan 1(좌석 회전) + 기본 AI 3] 400판 — 랜덤 승률 <= 10%
let randAnyWins1v3 = 0, randFracWins1v3 = 0;
let randScoreIn3AI = 0, aiScoreIn3AI = 0;
const t1 = Date.now();

for (let s = 0; s < GAMES; s++) {
  const randSeat = s % 4;
  const g = new DaimyoGame({ seed: 30000 + s });
  const aiRng = mulberry32(s * 43 + 11);
  const randRng = mulberry32(s * 71 + 19);
  while (!g.isOver) {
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

// 7. [기본 AI 4] 400판 — 좌석 0/1/2/3 승률·평균 점수 보고 + 평균 속도 < 60ms/판
const seatAnyWins = [0, 0, 0, 0];
const seatFracWins = [0, 0, 0, 0];
const seatScoreSum = [0, 0, 0, 0];
let ties4AI = 0;
const t2 = Date.now();

for (let s = 0; s < GAMES; s++) {
  const g = new DaimyoGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  while (!g.isOver) {
    const m = AI.choose(g, rng);
    if (!m) break;
    g.play(m);
  }
  if (g.winners.length > 1) ties4AI++;
  for (const w of g.winners) {
    seatAnyWins[w]++;
    seatFracWins[w] += 1 / g.winners.length;
  }
  for (let p = 0; p < 4; p++) seatScoreSum[p] += g.scores[p];
}
const elapsed4AI = Date.now() - t2;
const avgMsPerGame = elapsed4AI / GAMES;
const seatFracRates = seatFracWins.map((w) => w / GAMES);
const seatAnyRates = seatAnyWins.map((w) => w / GAMES);
const seatAvgScores = seatScoreSum.map((sc) => sc / GAMES);
const seatImbalance = seatFracRates.some((r) => r > 0.35 || r < 0.15);

check('기본 AI 4명 평균 속도 < 60ms/판', avgMsPerGame < 60,
  `${avgMsPerGame.toFixed(2)}ms/판 (${elapsed4AI}ms / ${GAMES}판)`);

console.log(`  ℹ [기본 AI 4명, ${GAMES}판] 좌석별 지분 승률 (0서/1북/2동/3남): ${seatFracRates.map((r) => (r * 100).toFixed(1) + '%').join(' / ')}`);
console.log(`  ℹ [기본 AI 4명, ${GAMES}판] 좌석별 공동포함 승률              : ${seatAnyRates.map((r) => (r * 100).toFixed(1) + '%').join(' / ')} (공동승 ${ties4AI}판)`);
console.log(`  ℹ [기본 AI 4명, ${GAMES}판] 좌석별 평균 점수 (0서/1북/2동/3남): ${seatAvgScores.map((x) => x.toFixed(2)).join(' / ')}`);
if (seatImbalance) {
  console.log('  ⚠ 좌석 편차 알림: 일부 좌석 지분 승률이 15%~35% 범위를 벗어남 (시작 지방 크기 4/5/5/4 차이 영향 — 엔진은 미수정)');
}

const ok = fail === 0;
console.log(`DAIMYO AI EVAL: ${ok ? 'PASS' : 'FAIL'} (1AI-vs-3rand ${(aiWinRate1v3 * 100).toFixed(1)}%, 1rand-vs-3AI ${(randWinRateIn3AI * 100).toFixed(1)}%, 4AI seats [${seatFracRates.map((r) => (r * 100).toFixed(1) + '%').join(',')}], ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
