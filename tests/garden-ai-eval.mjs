// 정원사의 시간 AI 검증: API 계약·전술 픽스처(고립 빈칸 화분 배치, 꽃길 3줄 완성, 마지막 차례 최고점, 꽃 수확 판단, 결정성)·불변성·대 랜덤 400판(좌석 교환) >= 90%·AI 대 AI(선공 승률·평균 점수·빈칸·속도)
// 실행: node tests/garden-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../garden/js/engine.js');
const AI = require('../garden/js/ai.js');
const { GardenGame, PIECES, ROCK, PATCH, END } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  b: g.boards, k: g.rocks, r: g.ring, o: g.pos, s: g.seeds, t: g.time,
  f: g.blooms, n: g.pending, q: g.patchTaken, u: g.bonus, e: g.firstEnd,
  c: g.current, m: g.turn, x: g.isOver, w: g.winner, z: g._rngState,
});

const moveKey = (m) => {
  if (!m) return '';
  if (m.type === 'buy') return `buy:${m.k}:${m.o}:${m.r}:${m.c}`;
  if (m.type === 'patch') return `patch:${m.cell}`;
  return m.type;
};

const fresh = (seed = 1) => {
  const g = new GardenGame({ seed });
  g.rocks = [];
  g.boards = [Array(64).fill(null), Array(64).fill(null)];
  g.ring = Array.from({ length: 24 }, (_, i) => i);
  g.pos = 0;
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

console.log('=== 정원사의 시간 AI 검증 ===');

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

// 2. 전술 픽스처
// 2a. 화분 배치: 유일한 1x1 고립 빈칸을 정확히 채운다 + 상태 불변
{
  const g = fresh(10);
  // (0,0) 주변 (0,1)과 (1,0)을 채워 (0,0)을 4면 막힌 고립 빈칸으로 만든다
  g.boards[0][1] = 0;
  g.boards[0][8] = 0;
  g.pending[0] = 1;
  g.time = [12, 10];
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  check('화분 배치: 1x1 고립 빈칸 우선 메우기', m && m.type === 'patch' && m.cell === 0, moveKey(m));
  check('픽스처에서 game 상태 불변', snap(g) === before);
}

// 2b. 화분 배치: 꽃길 보너스(가로 3줄 완성) 즉시 확보
{
  const g = fresh(11);
  for (let i = 0; i < 23; i++) g.boards[0][i] = 0; // 0, 1줄 완성 + 2줄 7칸(23번만 빈칸)
  g.boards[0][33] = 0; g.boards[0][40] = 0; // 32번(4,0)은 3면 막힘이지만 23번이 꽃길 보너스!
  g.pending[0] = 1;
  g.time = [18, 15];
  const m = AI.choose(g, mulberry32(2));
  check('화분 배치: 꽃길 보너스(+5) 즉시 완성', m && m.type === 'patch' && m.cell === 23, moveKey(m));
}

// 2c. 조각 사기: 꽃길 보너스(+5) 즉시 완성 배치 선택
{
  const g = fresh(12);
  for (let i = 0; i < 22; i++) g.boards[0][i] = 0; // 0,1줄 완성 + 2줄 6칸(22,23번 빈칸)
  g.ring = [0, 1, 2]; // id 0 = ## (2칸, 씨앗2, 시간1)
  g.seeds[0] = 5;
  const m = AI.choose(g, mulberry32(3));
  const cells = m && m.type === 'buy' ? g.cellsOf(g.ring[m.k], m.o, m.r, m.c).sort((a, b) => a - b).join(',') : '';
  check('조각 사기: 꽃길 보너스(+5) 즉시 완성', m && m.type === 'buy' && m.k === 0 && cells === '22,23', `${moveKey(m)} cells=${cells}`);
}

// 2d. 마지막 차례(시간 39 vs 40): 쉬기(+1)보다 고가치 조각(+13) 선택
{
  const g = fresh(13);
  g.time = [39, 40];
  g.firstEnd = 1;
  g.current = 0;
  g.seeds[0] = 10;
  // id 22: 7칸, 씨앗 1, 시간 4, 꽃 0 -> 순이득 14 - 1 = +13
  // id 23: 7칸, 씨앗 10, 시간 5, 꽃 3 -> 순이득 14 + 3*1 - 10 = +7
  // id 0:  2칸, 씨앗 2, 시간 1, 꽃 0 -> 순이득 4 - 2 = +2
  g.ring = [0, 23, 22];
  const m = AI.choose(g, mulberry32(4));
  check('마지막 차례: 종반 꽃 과대평가 없이 최고 순이득 조각 선택', m && m.type === 'buy' && m.k === 2, moveKey(m));
}

// 2e. 초반(시간 0)에는 씨앗이 넉넉할 때 높은 꽃 조각(id 19: 6칸, 꽃 3) 선호
{
  const g = fresh(14);
  g.seeds[0] = 10;
  // id 19 (6칸, 씨앗 8, 시간 6, 꽃 3 -> 12+24-8 = 28) vs id 0 (2칸, 씨앗 2, 시간 1, 꽃 0) vs id 2 (3칸, 씨앗 1, 시간 3, 꽃 0)
  g.ring = [2, 19, 0];
  const m = AI.choose(g, mulberry32(5));
  check('초반 수확 8회 남음: 고꽃 조각(id 19) 가치 인식', m && m.type === 'buy' && m.k === 1, moveKey(m));
}

// 2f. 결정성 (같은 상태 + 같은 RNG → 같은 수)
{
  const g = new GardenGame({ seed: 42 });
  for (let k = 0; k < 6 && !g.isOver; k++) {
    const ms = g.legalMoves();
    g.play(ms[(k * 13) % ms.length]);
  }
  const m1 = AI.choose(g, mulberry32(99));
  const m2 = AI.choose(g, mulberry32(99));
  check('결정성 (같은 상태·RNG → 같은 수)', moveKey(m1) === moveKey(m2), moveKey(m1));
}

// 3. AI vs Random (좌석 교환 400판 = 200시드 × 2좌석, 랜덤 = legalMoves 균등) + 합법성·불변성
const PAIRS = 200;
const TOTAL_GAMES = PAIRS * 2;
let aiWins = 0, randWins = 0;
let aiFirstWins = 0, aiSecondWins = 0;
let illegal = 0, mutated = 0, movesChecked = 0;
const t0 = Date.now();

for (let s = 0; s < PAIRS; s++) {
  for (const aiSeat of [0, 1]) {
    const g = new GardenGame({ seed: 10000 + s });
    const aiRng = mulberry32(s * 31 + aiSeat + 7);
    const randRng = mulberry32(s * 97 + aiSeat + 13);
    let guard = 0;
    while (!g.isOver && guard++ < 200) {
      let move;
      if (g.current === aiSeat) {
        const before = s < 25 ? snap(g) : null;
        move = AI.choose(g, aiRng);
        movesChecked++;
        if (before !== null && snap(g) !== before) mutated++;
        const legal = g.legalMoves();
        const k = moveKey(move);
        if (!move || !legal.some((x) => moveKey(x) === k)) {
          illegal++;
          move = legal[0];
        }
      } else {
        const legal = g.legalMoves();
        if (!legal.length) break;
        move = legal[Math.floor(randRng() * legal.length)];
      }
      g.play(move);
    }
    if (g.winner === aiSeat) {
      aiWins++;
      if (aiSeat === 0) aiFirstWins++; else aiSecondWins++;
    } else randWins++;
  }
}
const elapsedVsRand = Date.now() - t0;
const winRate = aiWins / TOTAL_GAMES;

check('합법 수만 선택', illegal === 0, `${movesChecked}수 검사, 불법 ${illegal}건`);
check('game 상태 불변 (변이 없음)', mutated === 0, `변이 ${mutated}건`);
check(`대 랜덤 승률 >= 90% (${TOTAL_GAMES}판, 좌석 교환)`, winRate >= 0.90,
  `${(winRate * 100).toFixed(2)}% (${aiWins}승 ${randWins}패 | 선공 ${aiFirstWins}/${PAIRS}, 후공 ${aiSecondWins}/${PAIRS}, ${elapsedVsRand}ms)`);

// 4. AI vs AI (400판): 선공 승률, 평균 점수, 평균 빈칸, 속도
const SELF_GAMES = 400;
let seat0Wins = 0, seat1Wins = 0, totalTurns = 0;
let totalScoreSum = 0, totalEmptySum = 0, bonusCount = 0;
const t1 = Date.now();
for (let s = 0; s < SELF_GAMES; s++) {
  const g = new GardenGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  let guard = 0;
  while (!g.isOver && guard++ < 200) {
    const m = AI.choose(g, rng);
    if (!m) break;
    g.play(m);
  }
  totalTurns += g.turn;
  if (g.winner === 0) seat0Wins++;
  else if (g.winner === 1) seat1Wins++;
  const sc = g.scores();
  totalScoreSum += sc[0].total + sc[1].total;
  totalEmptySum += sc[0].empty + sc[1].empty;
  if (g.bonus !== null) bonusCount++;
}
const elapsedSelf = Date.now() - t1;
const firstSeatRate = seat0Wins / SELF_GAMES;
const avgMsPerGame = elapsedSelf / SELF_GAMES;
const avgTurns = totalTurns / SELF_GAMES;
const avgFinalScore = totalScoreSum / (SELF_GAMES * 2);
const avgEmptyCells = totalEmptySum / (SELF_GAMES * 2);

check('AI vs AI 평균 속도 < 50ms/판', avgMsPerGame < 50, `${avgMsPerGame.toFixed(2)}ms/판 (평균 ${avgTurns.toFixed(1)}행동)`);
console.log(`  ℹ AI vs AI (${SELF_GAMES}판, ${elapsedSelf}ms, ${avgMsPerGame.toFixed(2)}ms/판): 선공 승률 ${(firstSeatRate * 100).toFixed(1)}% (${seat0Wins}승 ${seat1Wins}패)`);
console.log(`  ℹ 평균 최종 점수: ${avgFinalScore.toFixed(2)}점, 평균 남은 빈칸: ${avgEmptyCells.toFixed(2)}칸, 꽃길 보너스 달성률: ${(bonusCount / SELF_GAMES * 100).toFixed(1)}%`);

const ok = fail === 0;
console.log(`GARDEN AI EVAL: ${ok ? 'PASS' : 'FAIL'} (vs random ${(winRate * 100).toFixed(1)}% over ${TOTAL_GAMES} games, AI-vs-AI 1st-seat ${(firstSeatRate * 100).toFixed(1)}%, avgScore=${avgFinalScore.toFixed(1)}, avgEmpty=${avgEmptyCells.toFixed(1)}, ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
