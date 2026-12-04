// 군도 쟁탈 AI 검증: API 계약·전술 픽스처(즉시 섬+진주 완성/큰 깃발 과투자 회피/마지막 해협 양보 회피/등대 연쇄/안쪽 해협 선호/결정성)·불변성·대 랜덤 400판(좌석 교환) >= 90%·AI 대 AI
// 실행: node tests/isle-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../isle/js/engine.js');
const AI = require('../isle/js/ai.js');
const { IsleGame, EDGES, ISLAND_EDGES } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  e: g.edges, o: g.owner, b: g.bonus, h: g.hands, bg: g.bags,
  pe: g.pearls, c: g.current, t: g.turn, ov: g.isOver, w: g.winner, s: g._rngState,
});

const sameMove = (a, b) => a && b && a.edge === b.edge && a.v === b.v;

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

console.log('=== 군도 쟁탈 AI 검증 ===');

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
// 2a. 즉시 진주 섬 완성 및 역전 포착 + 불변성 확인
{
  const g = new IsleGame({ seed: 10 });
  g.bonus.fill('storm');
  g.bonus[0] = 'pearl';
  // 섬 0 해협: [0, 4, 20, 21] 중 3칸 채움: 상대 5, 나 2+1=3 → 내가 4 놓으면 7:5 승리 + 진주!
  g.edges[0] = { p: 1, v: 5 };
  g.edges[4] = { p: 0, v: 2 };
  g.edges[20] = { p: 0, v: 1 };
  g.current = 0;
  g.hands[0] = [1, 4];
  g.turn = 3;
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  check('즉시 진주 섬 역전 완성 포착', m && m.edge === 21 && m.v === 4, `선택: edge=${m.edge}, v=${m.v}`);
  check('픽스처에서 game 상태 불변', snap(g) === before);
}

// 2b. 이미 확보된 진주 섬 완성 시 큰 깃발 아끼기 (과투자 회피)
{
  const g = new IsleGame({ seed: 11 });
  g.bonus.fill('storm');
  g.bonus[0] = 'pearl';
  // 섬 0 바깥 해협(0)만 남김: 내가 5+4=9, 상대 1 → 1만 놓아도 10:1 압승 + 진주
  g.edges[4] = { p: 0, v: 5 };
  g.edges[20] = { p: 0, v: 4 };
  g.edges[21] = { p: 1, v: 1 };
  g.current = 0;
  g.hands[0] = [1, 6];
  g.turn = 3;
  const m = AI.choose(g, mulberry32(2));
  check('이미 확보된 진주 섬은 작은 타일로 완성 (큰 깃발 아끼기)', m && m.edge === 0 && m.v === 1,
    `선택: edge=${m.edge}, v=${m.v}`);
}

// 2c. 상대에게 진주 섬 마지막 해협 양보 회피
{
  const g = new IsleGame({ seed: 12 });
  g.bonus.fill('storm');
  g.bonus[0] = 'pearl';
  // 섬 0에 해협 2개만 찬 상태 (4, 20): 빈 해협은 0, 21. 여기에 놓으면 상대에게 진주 완성 기회를 넘김
  g.edges[4] = { p: 0, v: 3 };
  g.edges[20] = { p: 1, v: 3 };
  g.current = 0;
  g.hands[0] = [2, 3];
  g.turn = 2;
  const m = AI.choose(g, mulberry32(3));
  const touchedIsland0 = EDGES[m.edge].islands.includes(0);
  check('진주 섬을 1칸 남기고 상대에게 양보하지 않음', !touchedIsland0,
    `선택: edge=${m.edge}, v=${m.v}, islands=${JSON.stringify(EDGES[m.edge].islands)}`);
}

// 2d. 등대 연쇄: 등대 섬(1칸 남음)과 진주 섬(1칸 남음)이 동시에 있으면 등대 먼저 완성해 둘 다 챙김
{
  const g = new IsleGame({ seed: 13 });
  g.bonus.fill('storm');
  g.bonus[0] = 'light';  // 해협 [0, 4, 20, 21] → 0만 비움
  g.bonus[15] = 'pearl'; // 해협 [15, 19, 38, 39] → 19만 비움
  g.edges[4] = { p: 0, v: 4 }; g.edges[20] = { p: 0, v: 3 }; g.edges[21] = { p: 1, v: 2 };
  g.edges[15] = { p: 0, v: 4 }; g.edges[38] = { p: 0, v: 3 }; g.edges[39] = { p: 1, v: 2 };
  g.current = 0;
  g.hands[0] = [2, 3];
  g.turn = 6;
  const m = AI.choose(g, mulberry32(4));
  check('등대 연쇄: 등대 섬을 먼저 완성해 추가 차례로 진주 섬까지 확보', m && m.edge === 0,
    `선택: edge=${m.edge}, v=${m.v}`);
}

// 2e. 첫 수 큰 깃발은 안쪽 공유 해협 선호
{
  const g = new IsleGame({ seed: 14 });
  g.hands[0] = [5, 6];
  const m = AI.choose(g, mulberry32(5));
  check('큰 깃발은 양쪽 섬에 계산되는 안쪽 해협 선호', m && EDGES[m.edge].islands.length === 2,
    `선택: edge=${m.edge}, v=${m.v}, 인접섬=${EDGES[m.edge].islands.length}개`);
}

// 2f. 결정성 (같은 상태 + 같은 RNG → 같은 수)
{
  const g = new IsleGame({ seed: 42 });
  for (let k = 0; k < 6 && !g.isOver; k++) g.play(g.legalMoves()[(k * 7) % g.legalMoves().length]);
  const m1 = AI.choose(g, mulberry32(99));
  const m2 = AI.choose(g, mulberry32(99));
  check('결정성 (같은 상태·RNG → 같은 수)', sameMove(m1, m2), `edge=${m1.edge}, v=${m1.v}`);
}

// 3. AI vs Random (좌석 교환 400판 = 200시드 × 2좌석) + 합법성·불변성 검사
const PAIRS = 200;
const TOTAL_GAMES = PAIRS * 2;
let aiWins = 0, randWins = 0, draws = 0;
let aiFirstWins = 0, aiSecondWins = 0;
let illegal = 0, mutated = 0, movesChecked = 0;
const t0 = Date.now();

for (let s = 0; s < PAIRS; s++) {
  for (const aiSeat of [0, 1]) {
    const g = new IsleGame({ seed: 10000 + s });
    const aiRng = mulberry32(s * 31 + aiSeat + 7);
    const randRng = mulberry32(s * 97 + aiSeat + 13);
    let guard = 0;
    while (!g.isOver && guard++ < 100) {
      const legal = g.legalMoves();
      if (!legal.length) break;
      let move;
      if (g.current === aiSeat) {
        const before = s < 40 ? snap(g) : null;
        move = AI.choose(g, aiRng);
        movesChecked++;
        if (before !== null && snap(g) !== before) mutated++;
        if (!move || !legal.some((x) => sameMove(x, move))) {
          illegal++;
          move = legal[0];
        }
      } else {
        move = legal[Math.floor(randRng() * legal.length)];
      }
      g.play(move);
    }
    if (g.winner === null) draws++;
    else if (g.winner === aiSeat) {
      aiWins++;
      if (aiSeat === 0) aiFirstWins++; else aiSecondWins++;
    } else randWins++;
  }
}
const elapsedVsRand = Date.now() - t0;
const winPoints = aiWins + draws * 0.5;
const winRate = winPoints / TOTAL_GAMES;

check('합법 수만 선택', illegal === 0, `${movesChecked}수 검사, 불법 ${illegal}건`);
check('game 상태 불변 (변이 없음)', mutated === 0, `변이 ${mutated}건`);
check(`대 랜덤 승률 >= 90% (${TOTAL_GAMES}판, 좌석 교환)`, winRate >= 0.90,
  `${(winRate * 100).toFixed(2)}% (${aiWins}승 ${randWins}패 ${draws}무 | 선공 ${aiFirstWins}/${PAIRS}, 후공 ${aiSecondWins}/${PAIRS}, ${elapsedVsRand}ms)`);

// 4. AI vs AI (400판) 선공 승률 및 속도 측정
const SELF_GAMES = 400;
let seat0Wins = 0, seat1Wins = 0, selfDraws = 0, totalExtras = 0, totalTies = 0;
const t1 = Date.now();
for (let s = 0; s < SELF_GAMES; s++) {
  const g = new IsleGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  let guard = 0;
  while (!g.isOver && guard++ < 100) {
    const m = AI.choose(g, rng);
    if (!m) break;
    const ev = g.play(m);
    for (const e of ev) if (e.type === 'extra') totalExtras++;
  }
  if (g.winner === 0) seat0Wins++;
  else if (g.winner === 1) seat1Wins++;
  else selfDraws++;
  for (let i = 0; i < 16; i++) if (g.owner[i] === 2) totalTies++;
}
const elapsedSelf = Date.now() - t1;
const decidedSelf = seat0Wins + seat1Wins;
const firstSeatRate = decidedSelf ? seat0Wins / decidedSelf : 0.5;
const avgMsPerGame = elapsedSelf / SELF_GAMES;
check('AI vs AI 평균 속도 < 20ms/판', avgMsPerGame < 20, `${avgMsPerGame.toFixed(2)}ms/판`);
console.log(`  ℹ AI vs AI (${SELF_GAMES}판, ${elapsedSelf}ms, ${avgMsPerGame.toFixed(2)}ms/판): 선공 승률 ${(firstSeatRate * 100).toFixed(1)}% (${seat0Wins}승 ${seat1Wins}패 ${selfDraws}무, 등대 추가 ${(totalExtras / SELF_GAMES).toFixed(2)}회/판, 무주도 ${(totalTies / SELF_GAMES).toFixed(2)}개/판)`);

const ok = fail === 0;
console.log(`ISLE AI EVAL: ${ok ? 'PASS' : 'FAIL'} (vs random ${(winRate * 100).toFixed(1)}% over ${TOTAL_GAMES} games, AI-vs-AI 1st-seat ${(firstSeatRate * 100).toFixed(1)}%, ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
