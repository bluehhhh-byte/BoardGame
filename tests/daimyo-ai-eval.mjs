// 안개의 다이묘 (Daimyo of Mist) AI v2 검증:
// API 계약 · 숨은 정보 규칙(game.plans 미접근 Proxy + 앞선 좌석 plans 변조 불변) · 결정성 · 불변성 · 합법성 ·
// 전술 픽스처(3+ 스택 인접 1낭인 중립 확장, 결산 전 금>=3 축성, 결산 전 위협 국경 방어) ·
// [기본 AI 1(좌석 회전) + 랜덤 3] 400판(AI 승률 >= 70%) · [랜덤 1(좌석 회전) + 기본 AI 3] 400판(랜덤 승률 <= 10%) ·
// [기본 AI 4] 400판(좌석 0 오다 / 1 우에스기 / 2 모리 / 3 시마즈 지분 승률·평균 점수 보고 + 평균 속도 < 80ms/판)
// 실행: node tests/daimyo-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../daimyo/js/engine.js');
const AI = require('../daimyo/js/ai.js');
const { DaimyoGame, PROV, NB, CLANS, HOME, GRAY } = Engine;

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
  o: g.owner, t: g.troops, c: g.castle, g: g.gold, r: g.reserve, w: g.well,
  rd: g.round, ph: g.phase, cu: g.current, pl: g.plans, s: g.scores, x: g.isOver, wn: g.winners,
  tb: g.tiebreak, z: g._rngState,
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

console.log('=== 안개의 다이묘 AI v2 검증 ===');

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
    for (let step = 0; step < 4 + (seed % 3) && !g.isOver; step++) {
      g.play(AI.randomPlan(g, r));
    }
    const me = g.current;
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

// 4. 전술 픽스처 (v2 실제 일본 지도 기준)
// 4a. 3+ 병력 스택이 인접 1낭인 중립 구니 옆에 있을 때 중립 확장 진군 선택
{
  const g = new DaimyoGame({ seed: 101 });
  g.round = 2;
  g.current = 0;
  g.gold[0] = 0;
  // 오다 본거지(오와리·미노·미카와): 3~4병력, 인접 우에스기 엣추는 병력 1로 위협 없음
  const [owari, mino, mikawa] = HOME[0];
  const etchu = provId('엣추');
  g.troops[owari] = 3;
  g.troops[mino] = 4;
  g.troops[mikawa] = 3;
  g.troops[etchu] = 1;
  g.well = [0, 0, 1, 2, 3, GRAY, GRAY]; // 1라운드 이후 일반적인 혼합 탑
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  const errs = g.planErrors(0, m.orders);
  const expandsNeutral = m && m.type === 'plan' && m.orders.some((o) =>
    o.kind === 'march' && g.owner[o.to] === null && g.troops[o.to] === 1 && g.troops[o.prov] >= 3
  );
  check('전술 픽스처: 3+ 병력 스택 옆 인접 1낭인 중립 구니로 확장 진군',
    errs.length === 0 && expandsNeutral && snap(g) === before, moveKey(m));
}

// 4b. 결산 라운드(3R/6R) 직전·당일 금 >= 3 보유 시 안전 축성 선택
{
  const g = new DaimyoGame({ seed: 102 });
  g.round = 3;
  g.current = 0;
  g.gold[0] = 4;
  // 오다 3구니 모두 안전(병력 4), 인접 모든 구니가 강병(병력 5) → 금 4로 안전 축성이 명확한 최선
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
  const g = new DaimyoGame({ seed: 103 });
  g.round = 3;
  g.current = 0;
  g.gold[0] = 0;
  const [owari, mino, mikawa] = HOME[0];
  const etchu = provId('엣추');
  const shinano = provId('시나노');
  // 미노(오다, 도카이)는 엣추(우에스기)·시나노(우에스기)와 맞닿아 있고 병력 1!
  // 우에스기가 엣추에 병력 6, 시나노도 점령(병력 5)해 미노를 뺏기면 도카이 1위가 무너짐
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

// 7. [기본 AI 4] 400판 — 좌석 0 오다 / 1 우에스기 / 2 모리 / 3 시마즈 승률·평균 점수 보고 + 평균 속도 < 80ms/판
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
const clanLabel = CLANS.map((c, i) => `${i} ${c}`).join(' / ');

check('기본 AI 4명 평균 속도 < 80ms/판', avgMsPerGame < 80,
  `${avgMsPerGame.toFixed(2)}ms/판 (${elapsed4AI}ms / ${GAMES}판)`);

console.log(`  ℹ [기본 AI 4명, ${GAMES}판] 좌석별 지분 승률 (${clanLabel}): ${seatFracRates.map((r) => (r * 100).toFixed(1) + '%').join(' / ')}`);
console.log(`  ℹ [기본 AI 4명, ${GAMES}판] 좌석별 공동포함 승률 (${clanLabel}): ${seatAnyRates.map((r) => (r * 100).toFixed(1) + '%').join(' / ')} (공동승 ${ties4AI}판)`);
console.log(`  ℹ [기본 AI 4명, ${GAMES}판] 좌석별 평균 점수 (${clanLabel}): ${seatAvgScores.map((x) => x.toFixed(2)).join(' / ')}`);
if (seatImbalance) {
  const outSeats = seatFracRates
    .map((r, i) => (r > 0.35 || r < 0.15 ? `${i} ${CLANS[i]}(${(r * 100).toFixed(1)}%)` : null))
    .filter(Boolean)
    .join(', ');
  console.log(`  ⚠ 좌석 편차 알림 (15%~35% 범위 이탈): ${outSeats} — 엔진은 미수정`);
}

const ok = fail === 0;
console.log(`DAIMYO AI EVAL: ${ok ? 'PASS' : 'FAIL'} (1AI-vs-3rand ${(aiWinRate1v3 * 100).toFixed(1)}%, 1rand-vs-3AI ${(randWinRateIn3AI * 100).toFixed(1)}%, 4AI seats [${seatFracRates.map((r) => (r * 100).toFixed(1) + '%').join(',')}], ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
