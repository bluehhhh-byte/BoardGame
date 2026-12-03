// 등롱 잇기 AI 검증: 합법수·불변성·전술 픽스처·대 랜덤 400판(좌석 교환) 승률 >= 90%·AI 대 AI 선공 승률
// 실행: node tests/lantern-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../lantern/js/engine.js');
const AI = require('../lantern/js/ai.js');
const { LanternGame, cellIndex } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  b: g.board, h: g.hands, d: g.decks, p: g.played,
  c: g.current, t: g.turn, ps: g.passes, o: g.isOver, w: g.winner, s: g._rngState,
});

const C = (q, r) => cellIndex(q, r);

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

console.log('=== 등롱 잇기 AI 검증 ===');

// 1. 내보내기 계약 검증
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

// 2. 전술 픽스처: 즉시 승리 & 상대 3줄 차단
{
  // 즉시 승리: 4줄 완성 수를 반드시 선택
  const g = new LanternGame({ seed: 10 });
  g.board[C(-1, 0)] = { p: 0, v: 2 };
  g.board[C(0, 0)] = { p: 0, v: 4 };
  g.board[C(1, 0)] = { p: 0, v: 3 };
  g.board[C(0, 1)] = { p: 1, v: 5 };
  g.current = 0; g.turn = 4; g.hands[0] = [1, 7];
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  check('즉시 4줄 승리 수 포착', m && (m.cell === C(2, 0) || m.cell === C(-2, 0)));
  check('픽스처에서 game 상태 불변', snap(g) === before);
}

{
  // 상대 3줄 차단: 상대가 빈칸 (2,0)에 두면 즉시 지는 상황 → (2,0)을 막거나 상대 3줄 중 하나를 덮어 끊음
  const g = new LanternGame({ seed: 11 });
  g.board[C(-1, 0)] = { p: 1, v: 2 };
  g.board[C(0, 0)] = { p: 1, v: 3 };
  g.board[C(1, 0)] = { p: 1, v: 4 };
  g.board[C(0, 1)] = { p: 0, v: 2 };
  g.current = 0; g.turn = 4; g.hands[0] = [5, 9];
  const m = AI.choose(g, mulberry32(2));
  const sim = g.clone(); sim.play(m);
  // 차단 검증: 상대가 바로 (2,0)이나 (-2,0)에 아무 카드나 놓고 이길 수 없어야 함
  const stoppedLine = sim.longestLine(1) < 3;
  const blockedEndWith9 = (m.cell === C(2, 0) || m.cell === C(-2, 0)) && m.v === 9;
  check('상대 양쪽 열린 3줄을 덮어서 끊음', stoppedLine || blockedEndWith9, `선택: cell=${m.cell}, v=${m.v}`);
}

{
  // 결정성: 같은 상태·같은 rng → 같은 수
  const g = new LanternGame({ seed: 42 });
  for (let k = 0; k < 5; k++) g.play(g.legalMoves()[k % g.legalMoves().length]);
  const m1 = AI.choose(g, mulberry32(99));
  const m2 = AI.choose(g, mulberry32(99));
  check('결정성 (같은 상태·RNG → 같은 수)', m1.cell === m2.cell && m1.v === m2.v);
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
    const g = new LanternGame({ seed: 10000 + s });
    const aiRng = mulberry32(s * 31 + aiSeat + 7);
    const randRng = mulberry32(s * 97 + aiSeat + 13);
    let guard = 0;
    while (!g.isOver && guard++ < 200) {
      const legal = g.legalMoves();
      if (!legal.length) break;
      let move;
      if (g.current === aiSeat) {
        const before = s < 40 ? snap(g) : null;
        move = AI.choose(g, aiRng);
        movesChecked++;
        if (before !== null && snap(g) !== before) mutated++;
        if (!move || !legal.some((x) => x.cell === move.cell && x.v === move.v)) {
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

// 4. AI vs AI (200판) 선공 승률 측정
const SELF_GAMES = 200;
let seat0Wins = 0, seat1Wins = 0, selfDraws = 0, selfLineWins = 0;
const t1 = Date.now();
for (let s = 0; s < SELF_GAMES; s++) {
  const g = new LanternGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  let guard = 0;
  while (!g.isOver && guard++ < 200) {
    const m = AI.choose(g, rng);
    if (!m) break;
    g.play(m);
  }
  if (g.winner === 0) seat0Wins++;
  else if (g.winner === 1) seat1Wins++;
  else selfDraws++;
  if (g.endReason === 'line') selfLineWins++;
}
const elapsedSelf = Date.now() - t1;
const decidedSelf = seat0Wins + seat1Wins;
const firstSeatRate = decidedSelf ? seat0Wins / decidedSelf : 0.5;
const avgMsPerGame = elapsedSelf / SELF_GAMES;
console.log(`  ℹ AI vs AI (${SELF_GAMES}판, ${elapsedSelf}ms, ${avgMsPerGame.toFixed(2)}ms/판): 선공 승률 ${(firstSeatRate * 100).toFixed(1)}% (${seat0Wins}승 ${seat1Wins}패 ${selfDraws}무, 4줄 승리 ${selfLineWins}판)`);

const ok = fail === 0;
console.log(`LANTERN AI EVAL: ${ok ? 'PASS' : 'FAIL'} (vs random ${(winRate * 100).toFixed(1)}% over ${TOTAL_GAMES} games, AI-vs-AI 1st-seat ${(firstSeatRate * 100).toFixed(1)}%, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
