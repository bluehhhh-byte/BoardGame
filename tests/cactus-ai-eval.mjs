// 선인장 선반 AI 검증: API 계약·숨은 정보 규칙(pick 단계 타인 picks/hands/deck 미접근)·전술 픽스처·불변성·
// [랜덤 1 + 기본 AI 3] 400판(랜덤 승률 <= 10%)·[기본 AI 1 + 랜덤 3] 400판(AI 승률 >> 25%)·[기본 AI 4] 400판(좌석별 ~25%, 속도 < 20ms/판)
// 실행: node tests/cactus-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../cactus/js/engine.js');
const AI = require('../cactus/js/ai.js');
const { CactusGame, thorns, MAX_CARD, ROWS, ROW_MAX, HAND, ROUNDS, PLAYERS } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  r: g.rows, h: g.hands, d: g.deck, k: g.picks, p: g.piles, e: g.pearls,
  n: g.round, t: g.trick, f: g.phase, c: g.current, q: g.pending, x: g.isOver, w: g.winner, z: g._rngState,
});

const moveKey = (m) => {
  if (!m) return '';
  if (m.type === 'pick') return `pick:${m.card}`;
  if (m.type === 'row') return `row:${m.row}`;
  return m.type;
};

const setup = (hands, rows, seed = 1) => {
  const g = new CactusGame({ seed });
  g.hands = hands.map((h) => h.slice().sort((a, b) => a - b));
  g.rows = rows.map((r) => r.slice());
  const used = new Set([...hands.flat(), ...rows.flat()]);
  g.deck = Array.from({ length: MAX_CARD }, (_, i) => i + 1).filter((v) => !used.has(v));
  g.picks = [null, null, null, null];
  g.phase = 'pick';
  g.current = 0;
  g.pending = null;
  g._queue = [];
  return g;
};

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

console.log('=== 선인장 선반 AI 검증 ===');

// 1. API 계약 검증
{
  const hasFn = typeof AI.choose === 'function';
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
  check('API 계약 (choose, DEFAULT_WEIGHTS, FEATURES)', hasFn && hasW && fValid && keysMatch,
    `${AI.FEATURES.length}개 특징`);
}

// 2. 숨은 정보 규칙(HIDDEN INFO RULE): pick 단계에서 타인 picks/hands/deck 미접근 엄격 검증
{
  let cheatViolation = null;
  let invarianceOk = true;

  for (let seat = 1; seat < PLAYERS; seat++) {
    const g = new CactusGame({ seed: 70 + seat });
    // 앞 좌석들이 이미 pick을 끝낸 상황 구성
    for (let p = 0; p < seat; p++) {
      g.play({ type: 'pick', card: g.hands[p][0] });
    }
    const me = g.current;
    // Proxy로 picks / deck / _queue / 타인 hands 접근 시 즉시 예외 발생
    const handsProxy = new Proxy(g.hands, {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && /^\d+$/.test(prop) && Number(prop) !== me) {
          cheatViolation = `hands[${prop}] accessed by seat ${me}`;
          throw new Error(cheatViolation);
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const gameProxy = new Proxy(g, {
      get(target, prop, receiver) {
        if (prop === 'picks' || prop === 'deck' || prop === '_queue') {
          cheatViolation = `${String(prop)} accessed in pick phase by seat ${me}`;
          throw new Error(cheatViolation);
        }
        if (prop === 'hands') return handsProxy;
        const val = Reflect.get(target, prop, receiver);
        return typeof val === 'function' ? val.bind(target) : val;
      },
    });

    let mProxy = null;
    try {
      mProxy = AI.choose(gameProxy, mulberry32(123 + seat));
    } catch (e) {
      cheatViolation = e.message;
    }

    // 타인 picks/hands/deck 값을 크게 바꿔도 완전히 같은 수를 선택하는지 교차 검증
    const gAlt = g.clone();
    for (let p = 0; p < seat; p++) {
      const swapCard = gAlt.deck[p];
      gAlt.picks[p] = swapCard;
    }
    for (let p = 0; p < PLAYERS; p++) {
      if (p !== me) gAlt.hands[p] = gAlt.hands[p].slice().reverse();
    }
    const m1 = AI.choose(g, mulberry32(123 + seat));
    const m2 = AI.choose(gAlt, mulberry32(123 + seat));
    if (!mProxy || moveKey(m1) !== moveKey(m2) || moveKey(m1) !== moveKey(mProxy)) {
      invarianceOk = false;
    }
  }
  check('숨은 정보 규칙 (pick 단계 타인 picks/hands/deck 접근 금지)', cheatViolation === null && invarianceOk,
    cheatViolation || 'Proxy 차단 + 변조 불변 통과');
}

// 3. 전술 픽스처
// 3a. row 단계: 가시가 가장 적은 줄 선택 + 상태 불변
{
  const g = setup(
    [[3, 15, 25, 35, 45, 55, 65, 70, 75, 80], [40, 12, 13, 14, 16, 17, 18, 19, 21, 23], [41, 24, 26, 27, 28, 29, 31, 32, 34, 36], [71, 37, 38, 39, 42, 43, 46, 47, 48, 49]],
    [[10, 11, 22], [20, 33, 55], [50]]
  );
  // 4명 모두 pick하여 좌석 0(카드 3)이 row 단계에 진입하게 함
  g.play({ type: 'pick', card: 3 });
  g.play({ type: 'pick', card: 40 });
  g.play({ type: 'pick', card: 41 });
  g.play({ type: 'pick', card: 71 });
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  check('row 단계: 가시 최소 줄(row 2, 가시 3 vs 13 vs 15) 선택', m && m.type === 'row' && m.row === 2, moveKey(m));
  check('row 픽스처에서 game 상태 불변', snap(g) === before);
}

// 3b. row 단계: 가시가 같을 때 상대에게 넘침을 유도하는 줄 선택
{
  // row 0: [10] (가시 3), row 1: [20] (가시 3), row 2: [51, 52, 53, 54] (4장, 가시 4)
  // 공개된 상대 카드: 56, 57, 58 -> row 0/1 중 하나를 취하면 상대가 row 2를 먹음; row 2를 취하면 안됨
  const g = setup(
    [[2, 11, 12, 13, 14, 15, 16, 17, 18, 19], [56, 21, 22, 23, 24, 25, 26, 27, 28, 29], [57, 31, 32, 33, 34, 35, 36, 37, 38, 39], [58, 41, 42, 43, 44, 45, 46, 47, 48, 49]],
    [[10], [20], [51, 52, 53, 54]]
  );
  g.play({ type: 'pick', card: 2 });
  g.play({ type: 'pick', card: 56 });
  g.play({ type: 'pick', card: 57 });
  g.play({ type: 'pick', card: 58 });
  const m = AI.choose(g, mulberry32(2));
  check('row 단계: 4장 줄을 남겨 상대 넘침 유도', m && m.type === 'row' && (m.row === 0 || m.row === 1), moveKey(m));
}

// 3c. pick 단계: 4장 꽉 찬 고가시 줄(55 포함) 바로 뒤 카드를 피하고 안전한 줄 선택
{
  const g = setup(
    [[56, 72], [1, 2], [3, 4], [5, 6]],
    [[11, 22, 33, 55], [70], [78]]
  );
  g.trick = 8;
  const before = snap(g);
  const m = AI.choose(g, mulberry32(3));
  check('pick 단계: 4장 줄 바로 뒤(56) 회피하고 안전한 72 선택', m && m.type === 'pick' && m.card === 72, moveKey(m));
  check('pick 픽스처에서 game 상태 불변', snap(g) === before);
}

// 3d. pick 단계: 안전한 +1 꼬리 잇기 진주 확보
{
  const g = setup(
    [[21, 28, 65], [1, 2, 3], [4, 5, 6], [7, 8, 9]],
    [[20], [40], [60]]
  );
  g.trick = 7;
  const m = AI.choose(g, mulberry32(4));
  check('pick 단계: 확정 +1 꼬리 잇기(21 → 20 뒤) 진주 선택', m && m.type === 'pick' && m.card === 21, moveKey(m));
}

// 3e. pick 단계: 싼 1가시 줄이 있을 때 4장 15가시 줄 대신 낮은 카드 버리기 선택
{
  const g = setup(
    [[2, 56], [1, 3], [4, 5], [6, 7]],
    [[11, 22, 33, 55], [71], [78]]
  );
  g.trick = 8;
  const m = AI.choose(g, mulberry32(5));
  check('pick 단계: 4장 22가시 줄(56) 대신 1가시 줄에 낮은 카드(2) 버리기', m && m.type === 'pick' && m.card === 2, moveKey(m));
}

// 3f. 결정성 (같은 상태 + 같은 RNG → 같은 수)
{
  const g = new CactusGame({ seed: 42 });
  for (let k = 0; k < 12 && !g.isOver; k++) {
    const ms = g.legalMoves();
    g.play(ms[(k * 7) % ms.length]);
  }
  const m1 = AI.choose(g, mulberry32(99));
  const m2 = AI.choose(g, mulberry32(99));
  check('결정성 (같은 상태·RNG → 같은 수)', moveKey(m1) === moveKey(m2), moveKey(m1));
}

// 4. [랜덤 1명(좌석 회전) + 기본 AI 3명] 400판 — 랜덤 승률 <= 10% + 합법성·불변성
const GAMES_1R = 400;
let randWinsIn3AI = 0, aiWinsIn3AI = 0, draws1R = 0;
let illegal = 0, mutated = 0, movesChecked = 0;
let randThornsSum = 0, aiThornsSum = 0;
const t0 = Date.now();

for (let s = 0; s < GAMES_1R; s++) {
  const randSeat = s % PLAYERS;
  const g = new CactusGame({ seed: 10000 + s });
  const aiRng = mulberry32(s * 31 + 7);
  const randRng = mulberry32(s * 97 + 13);
  let guard = 0;
  while (!g.isOver && guard++ < 400) {
    const p = g.current;
    let move;
    if (p === randSeat) {
      const legal = g.legalMoves();
      move = legal[Math.floor(randRng() * legal.length)];
    } else {
      const before = s < 20 ? snap(g) : null;
      move = AI.choose(g, aiRng);
      movesChecked++;
      if (before !== null && snap(g) !== before) mutated++;
      const legal = g.legalMoves();
      const k = moveKey(move);
      if (!move || !legal.some((x) => moveKey(x) === k)) {
        illegal++;
        move = legal[0];
      }
    }
    g.play(move);
  }
  if (g.winner === null) draws1R++;
  else if (g.winner === randSeat) randWinsIn3AI++;
  else aiWinsIn3AI++;

  const sc = g.scores();
  randThornsSum += sc[randSeat];
  for (let p = 0; p < PLAYERS; p++) {
    if (p !== randSeat) aiThornsSum += sc[p] / 3;
  }
}
const elapsed1R = Date.now() - t0;
const randRateIn3AI = randWinsIn3AI / GAMES_1R;

check('합법 수만 선택', illegal === 0, `${movesChecked}수 검사, 불법 ${illegal}건`);
check('game 상태 불변 (변이 없음)', mutated === 0, `변이 ${mutated}건`);
check(`[랜덤 1 + 기본 AI 3] 랜덤 승률 <= 10% (${GAMES_1R}판, 좌석 회전)`, randRateIn3AI <= 0.10,
  `랜덤 ${(randRateIn3AI * 100).toFixed(2)}% (${randWinsIn3AI}승, AI ${aiWinsIn3AI}승, 무 ${draws1R} | 평균 점수 랜덤 ${(randThornsSum / GAMES_1R).toFixed(1)} vs AI ${(aiThornsSum / GAMES_1R).toFixed(1)}, ${elapsed1R}ms)`);

// 5. [기본 AI 1명(좌석 회전) + 랜덤 3명] 400판 — AI 승률 >> 25%
const GAMES_1AI = 400;
let aiWinsIn3R = 0, randWinsIn3R = 0, draws1AI = 0;
let ai1ScoreSum = 0, rand3ScoreSum = 0;
const t1 = Date.now();

for (let s = 0; s < GAMES_1AI; s++) {
  const aiSeat = s % PLAYERS;
  const g = new CactusGame({ seed: 30000 + s });
  const aiRng = mulberry32(s * 43 + 11);
  const randRng = mulberry32(s * 71 + 19);
  let guard = 0;
  while (!g.isOver && guard++ < 400) {
    const p = g.current;
    let move;
    if (p === aiSeat) {
      move = AI.choose(g, aiRng);
    } else {
      const legal = g.legalMoves();
      move = legal[Math.floor(randRng() * legal.length)];
    }
    g.play(move);
  }
  if (g.winner === null) draws1AI++;
  else if (g.winner === aiSeat) aiWinsIn3R++;
  else randWinsIn3R++;

  const sc = g.scores();
  ai1ScoreSum += sc[aiSeat];
  for (let p = 0; p < PLAYERS; p++) {
    if (p !== aiSeat) rand3ScoreSum += sc[p] / 3;
  }
}
const elapsed1AI = Date.now() - t1;
const aiRateIn3R = aiWinsIn3R / GAMES_1AI;

check(`[기본 AI 1 + 랜덤 3] 기본 AI 승률 >= 55% (${GAMES_1AI}판, 좌석 회전)`, aiRateIn3R >= 0.55,
  `AI ${(aiRateIn3R * 100).toFixed(2)}% (${aiWinsIn3R}승, 랜덤 ${randWinsIn3R}승, 무 ${draws1AI} | 평균 점수 AI ${(ai1ScoreSum / GAMES_1AI).toFixed(1)} vs 랜덤 ${(rand3ScoreSum / GAMES_1AI).toFixed(1)}, ${elapsed1AI}ms)`);

// 6. [기본 AI 4명] 400판 — 좌석별 공정성(각 ~25%) + 평균 속도 < 20ms/판
const GAMES_4AI = 400;
const seatWins = [0, 0, 0, 0];
let draws4AI = 0;
let totalScoreSum = 0, totalPearlsSum = 0;
const t2 = Date.now();

for (let s = 0; s < GAMES_4AI; s++) {
  const g = new CactusGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  let guard = 0;
  while (!g.isOver && guard++ < 400) {
    const m = AI.choose(g, rng);
    if (!m) break;
    g.play(m);
  }
  if (g.winner === null) draws4AI++;
  else seatWins[g.winner]++;
  const sc = g.scores();
  for (let p = 0; p < PLAYERS; p++) {
    totalScoreSum += sc[p];
    totalPearlsSum += g.pearls[p];
  }
}
const elapsed4AI = Date.now() - t2;
const avgMsPerGame = elapsed4AI / GAMES_4AI;
const seatRates = seatWins.map((w) => w / GAMES_4AI);
const seatBalanced = seatRates.every((r) => r >= 0.17 && r <= 0.33);
const avgScore4AI = totalScoreSum / (GAMES_4AI * PLAYERS);
const avgPearls4AI = totalPearlsSum / (GAMES_4AI * PLAYERS);

check('기본 AI 4명 평균 속도 < 20ms/판', avgMsPerGame < 20, `${avgMsPerGame.toFixed(2)}ms/판 (${elapsed4AI}ms / ${GAMES_4AI}판)`);
check('기본 AI 4명 좌석별 승률 균형 (각 17~33%, 기준 25%)', seatBalanced,
  `좌석 0..3: ${seatRates.map((r) => (r * 100).toFixed(1) + '%').join(' / ')} (무승부 ${draws4AI})`);
console.log(`  ℹ AI 4명 평균 최종 점수: ${avgScore4AI.toFixed(2)}점, 평균 진주: ${avgPearls4AI.toFixed(2)}개`);

const ok = fail === 0;
console.log(`CACTUS AI EVAL: ${ok ? 'PASS' : 'FAIL'} (rand-vs-3AI ${(randRateIn3AI * 100).toFixed(1)}%, 1AI-vs-3rand ${(aiRateIn3R * 100).toFixed(1)}%, 4AI seats [${seatRates.map((r) => (r * 100).toFixed(1) + '%').join(',')}], ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
