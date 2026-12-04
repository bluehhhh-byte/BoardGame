// 가로등 골목 AI 검증: API 계약·전술 픽스처(즉시 고득점 수/상대 쉼 직후 뒤질 때 쉬지 않기/앞설 때 즉시 쉬어 승리)·결정성·불변성·합법성·대 랜덤 400판(좌석 교환) >= 90%·AI 대 AI(좌석0 vs 좌석1 승률·속도)
// 실행: node tests/gaslight-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../gaslight/js/engine.js');
const AI = require('../gaslight/js/ai.js');
const { GaslightGame, SIZE, PIECES, ORIS, LAMPS } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  c: g.colors, o: g.own, i: g.pid, u: g.used, l: g.lamps,
  cu: g.current, t: g.turn, ps: g.passes, x: g.isOver, w: g.winner, z: g._rngState,
});

const moveKey = (m) => {
  if (!m) return '';
  if (m.type === 'piece') return `piece:${m.piece}:${m.ori}:${m.at}`;
  if (m.type === 'lamp') return `lamp:${m.cell}`;
  if (m.type === 'pass') return 'pass';
  return JSON.stringify(m);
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

console.log('=== 가로등 골목 AI 검증 ===');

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
// 2a. 즉시 큰 점수를 얻는 가로등 수 (+8점: 미점등 4칸 조각 2개 동시 점등)
{
  const g = new GaslightGame({ seed: 10 });
  g.colors = Array(36).fill(2);
  // 나(0): 조각 8(네모4: 0,1,6,7) + 조각 4(일자4 세로: 3,9,15,21) → 칸 2·8에 가로등 세우면 둘 다 닿아 +8점!
  g.play({ type: 'piece', piece: 8, ori: 0, at: 0 });  // 0,1,6,7
  g.play({ type: 'piece', piece: 8, ori: 0, at: 28 }); // AI: 28,29,34,35
  g.play({ type: 'piece', piece: 4, ori: 1, at: 3 });  // 3,9,15,21
  g.play({ type: 'piece', piece: 4, ori: 0, at: 24 }); // AI: 24,25,26,27
  // 두 덩어리 사이(2,8,14,20)를 상대 색(1)으로 막아 조각으로는 합칠 수 없게 하고, 남은 조각은 1칸(0)만 남김
  // → 칸 2 또는 8에 가로등을 놓으면 즉시 +8점(어느 조각을 놓아도 최대 +1점)
  g.colors[2] = 1; g.colors[8] = 1; g.colors[14] = 1; g.colors[20] = 1;
  for (let k = 1; k < 9; k++) g.used[0][k] = true;
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  const sim = g.clone();
  const s0 = sim.detail(0).total;
  sim.play(m);
  const gain = sim.detail(0).total - s0;
  check('즉시 고득점 수 선택 (두 4칸 조각 동시 점등 가로등 +8점)',
    m && m.type === 'lamp' && (m.cell === 2 || m.cell === 8) && gain === 8,
    `${moveKey(m)}, +${gain}점`);
  check('픽스처에서 game 상태 불변', snap(g) === before);
}

// 2b. 즉시 큰 점수를 얻는 건물 다리+불빛 수 (두 4칸 덩어리 합류 + 기존 가로등 점등)
{
  const g = new GaslightGame({ seed: 11 });
  g.colors = Array(36).fill(2);
  // 나(0): (0,1,6,7)=조각8, (4,5,10,11)=조각5 변형 대신 조각4(12,13,14,15) 등
  // 더 단순하게: 나(0)가 (0,1,6,7) 4칸과 (18,19,24,25) 4칸을 가지고, 가로등이 칸 13에 있음.
  // 칸 12에 세로2(조각1: 12,18? 안됨 18차있음) → 칸 12에 1칸(조각0: 12)을 놓으면 두 4칸 덩어리가 합쳐져 덩어리 4→9 (+5) + 불빛 +1 = +6점!
  g.play({ type: 'piece', piece: 8, ori: 0, at: 0 });  // 나: 0,1,6,7
  g.play({ type: 'lamp', cell: 13 });                   // AI: 가로등 13
  g.play({ type: 'piece', piece: 4, ori: 0, at: 18 }); // 나: 18,19,20,21 (미점등)
  g.play({ type: 'piece', piece: 8, ori: 0, at: 28 }); // AI: 28,29,34,35
  // 나 남은 조각을 0(한 칸)만 남겨, 칸 12에 놓으면 6과 18을 이어 덩어리 4→9(+5) + 가로등 13 인접 불빛(+1) = +6점!
  for (let k = 1; k < 9; k++) g.used[0][k] = true;
  g.lamps[0] = 0;
  const m = AI.choose(g, mulberry32(2));
  const sim = g.clone();
  const s0 = sim.detail(0).total;
  sim.play(m);
  const gain = sim.detail(0).total - s0;
  check('즉시 고득점 수 선택 (덩어리 합류 + 불빛 +6점)',
    m && m.type === 'piece' && m.piece === 0 && m.at === 12 && gain === 6,
    `${moveKey(m)}, +${gain}점`);
}

// 2c. 상대가 방금 쉰 직후(passes === 1) 내가 뒤지고 있을 때 절대 쉬지 않음
{
  const g = new GaslightGame({ seed: 12 });
  g.colors = Array(36).fill(2);
  g.play({ type: 'piece', piece: 0, ori: 0, at: 0 });  // 나: 1점
  g.play({ type: 'piece', piece: 8, ori: 0, at: 28 }); // AI: 4점
  g.play({ type: 'pass' });                            // 나 쉼 → passes=1, 이제 AI(1) 차례 (앞서 있음)
  const mAhead = AI.choose(g, mulberry32(3));
  check('상대 쉼 직후 앞서 있으면 즉시 쉬어 승리 확정',
    mAhead && mAhead.type === 'pass', moveKey(mAhead));

  // 이번엔 AI(1)가 쉬어서 passes=1, 나(0)가 뒤진(1 vs 4) 상황!
  const g2 = new GaslightGame({ seed: 13 });
  g2.colors = Array(36).fill(2);
  g2.play({ type: 'piece', piece: 0, ori: 0, at: 0 });  // 나: 1점
  g2.play({ type: 'piece', piece: 8, ori: 0, at: 28 }); // AI: 4점
  g2.play({ type: 'piece', piece: 1, ori: 0, at: 3 });  // 나: 2점 (뒤짐 2 vs 4)
  g2.play({ type: 'pass' });                            // AI 쉼 → passes=1, 나(0) 차례 (2 vs 4 뒤짐!)
  const before = snap(g2);
  const mBehind = AI.choose(g2, mulberry32(4));
  check('상대 쉼 직후 뒤지고 있을 때 쉬지 않음',
    mBehind && mBehind.type !== 'pass' && snap(g2) === before,
    moveKey(mBehind));
}

// 2d. 결정성 (같은 상태 + 같은 RNG → 같은 수)
{
  const g = new GaslightGame({ seed: 42 });
  g.play(g.legalMoves()[10]);
  g.play(g.legalMoves()[5]);
  const m1 = AI.choose(g, mulberry32(77));
  const m2 = AI.choose(g, mulberry32(77));
  check('결정성 (같은 상태·RNG → 같은 수)', moveKey(m1) === moveKey(m2), moveKey(m1));
}

// 3. AI vs Random (좌석 교환 400판 = 200시드 × 2좌석) + 합법성·불변성 검사
const PAIRS = 200;
const TOTAL_GAMES = PAIRS * 2;
let aiWins = 0, randWins = 0, vsRandDraws = 0;
let aiSeat0Wins = 0, aiSeat1Wins = 0;
let illegal = 0, mutated = 0, movesChecked = 0;
const t0 = Date.now();

for (let s = 0; s < PAIRS; s++) {
  for (const aiSeat of [0, 1]) {
    const g = new GaslightGame({ seed: 10000 + s });
    const aiRng = mulberry32(s * 31 + aiSeat + 7);
    const randRng = mulberry32(s * 97 + aiSeat + 13);
    let guard = 0;
    while (!g.isOver && guard++ < 200) {
      let move;
      if (g.current === aiSeat) {
        const checkSnap = s < 30;
        const before = checkSnap ? snap(g) : null;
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
        // 순수 균등 랜덤(쉼 포함)
        move = legal[Math.floor(randRng() * legal.length)];
      }
      g.play(move);
    }
    if (g.winner === aiSeat) {
      aiWins++;
      if (aiSeat === 0) aiSeat0Wins++; else aiSeat1Wins++;
    } else if (g.winner === 1 - aiSeat) {
      randWins++;
    } else {
      vsRandDraws++;
    }
  }
}
const elapsedVsRand = Date.now() - t0;
const winRate = aiWins / TOTAL_GAMES;

check('합법 수만 선택', illegal === 0, `${movesChecked}수 검사, 불법 ${illegal}건`);
check('game 상태 불변 (변이 없음)', mutated === 0, `변이 ${mutated}건`);
check(`대 랜덤 승률 >= 90% (${TOTAL_GAMES}판, 좌석 교환)`, winRate >= 0.90,
  `${(winRate * 100).toFixed(2)}% (${aiWins}승 ${randWins}패 ${vsRandDraws}무 | 좌석0 ${aiSeat0Wins}/${PAIRS}, 좌석1 ${aiSeat1Wins}/${PAIRS}, ${elapsedVsRand}ms)`);

// 4. 기본 AI vs 기본 AI (400판): 선공(좌석0) vs 후공(좌석1) 승률·속도·통계
const SELF_GAMES = 400;
let seat0Wins = 0, seat1Wins = 0, selfDraws = 0;
let totalScore0 = 0, totalScore1 = 0;
let totalGroup0 = 0, totalGroup1 = 0, totalLight0 = 0, totalLight1 = 0;
let totalTurns = 0, totalLampsUsed = 0;
const t1 = Date.now();
for (let s = 0; s < SELF_GAMES; s++) {
  const g = new GaslightGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  let guard = 0;
  while (!g.isOver && guard++ < 200) {
    const m = AI.choose(g, rng);
    if (!m) break;
    g.play(m);
  }
  totalTurns += g.turn;
  totalLampsUsed += (LAMPS - g.lamps[0]) + (LAMPS - g.lamps[1]);
  const d0 = g.detail(0), d1 = g.detail(1);
  totalScore0 += d0.total; totalScore1 += d1.total;
  totalGroup0 += d0.group; totalGroup1 += d1.group;
  totalLight0 += d0.light; totalLight1 += d1.light;
  if (g.winner === 0) seat0Wins++;
  else if (g.winner === 1) seat1Wins++;
  else selfDraws++;
}
const elapsedSelf = Date.now() - t1;
const seat0Rate = seat0Wins / SELF_GAMES;
const seat1Rate = seat1Wins / SELF_GAMES;
const drawRate = selfDraws / SELF_GAMES;
const seat0ScoreRate = (seat0Wins + 0.5 * selfDraws) / SELF_GAMES;
const decisive = seat0Wins + seat1Wins;
const seat0DecisiveRate = decisive ? seat0Wins / decisive : 0.5;
const avgMsPerGame = elapsedSelf / SELF_GAMES;

check('AI vs AI 평균 속도 < 60ms/판', avgMsPerGame < 60, `${avgMsPerGame.toFixed(2)}ms/판 (평균 ${(totalTurns / SELF_GAMES).toFixed(1)}수)`);
console.log(`  ℹ AI vs AI (${SELF_GAMES}판, ${elapsedSelf}ms, ${avgMsPerGame.toFixed(2)}ms/판): 좌석0 승률 ${(seat0Rate * 100).toFixed(1)}% · 좌석1 ${(seat1Rate * 100).toFixed(1)}% · 무승부 ${(drawRate * 100).toFixed(1)}% (${seat0Wins}승 ${seat1Wins}패 ${selfDraws}무) | 점수율(무=0.5) 좌석0 ${(seat0ScoreRate * 100).toFixed(1)}% · 승부판 좌석0 ${(seat0DecisiveRate * 100).toFixed(1)}%`);
console.log(`  ℹ 평균 점수: 좌석0 ${(totalScore0 / SELF_GAMES).toFixed(1)} (덩어리 ${(totalGroup0 / SELF_GAMES).toFixed(1)} + 불빛 ${(totalLight0 / SELF_GAMES).toFixed(1)}) · 좌석1 ${(totalScore1 / SELF_GAMES).toFixed(1)} (덩어리 ${(totalGroup1 / SELF_GAMES).toFixed(1)} + 불빛 ${(totalLight1 / SELF_GAMES).toFixed(1)}) | 평균 가로등 사용 ${(totalLampsUsed / SELF_GAMES / 2).toFixed(2)}개/인`);
if (seat0Rate > 0.60 || seat0ScoreRate > 0.60) {
  console.log(`  ⚠ 선공 우위 경고: 좌석0 단순 승률 ${(seat0Rate * 100).toFixed(1)}%, 점수율(무=0.5) ${(seat0ScoreRate * 100).toFixed(1)}%, 승부판 승률 ${(seat0DecisiveRate * 100).toFixed(1)}%`);
}

const ok = fail === 0;
console.log(`GASLIGHT AI EVAL: ${ok ? 'PASS' : 'FAIL'} (vs random ${(winRate * 100).toFixed(1)}% over ${TOTAL_GAMES} games, AI-vs-AI seat0 ${(seat0Rate * 100).toFixed(1)}% vs seat1 ${(seat1Rate * 100).toFixed(1)}% [score ${(seat0ScoreRate * 100).toFixed(1)}%], ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
