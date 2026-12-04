// 물빛 정원 AI 검증: API 계약·내부 이동 생성기 일치(300국면)·전술 픽스처(즉시 승리/즉시 패배 회피/물결 1칸 탈출/교착 회피)·불변성·대 랜덤 400판(좌석 교환) >= 95%·AI 대 AI
// 실행: node tests/koi-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../koi/js/engine.js');
const AI = require('../koi/js/ai.js');
const { KoiGame } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  c: g.colors, l: g.lotus, p: g.pieces, r: g.ripples,
  cur: g.current, f: g.forced, b: g.blockStreak, lm: g.lastMover,
  o: g.isOver, w: g.winner, er: g.endReason, s: g._rngState,
});

const sameMove = (a, b) =>
  (a.type === 'stay' && b.type === 'stay') ||
  (a.type === undefined && b.type === undefined &&
    a.piece === b.piece && a.r === b.r && a.c === b.c && a.ripple === b.ripple);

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

console.log('=== 물빛 정원 AI 검증 ===');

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

// 1b. 내부 이동 생성기 vs game.legalMoves() 일치 검증 (무작위 300국면)
if (typeof AI._genLegalMoves === 'function') {
  const moveKey = (m) => (m.type === 'stay' ? 'stay' : `${m.piece}:${m.r}:${m.c}:${m.ripple ? 1 : 0}`);
  const rngGen = mulberry32(20261204);
  const TARGET_POS = 300;
  let tested = 0, mismatches = 0, ripplePosCount = 0, stayPosCount = 0, firstTurnCount = 0;
  let firstMismatch = '';
  let seed = 1;
  while (tested < TARGET_POS) {
    const g = new KoiGame({ seed: seed++ });
    // 첫 수(forced === null)도 일부 표본에 포함
    const sampleStep = seed <= 15 ? 0 : Math.floor(rngGen() * 25);
    for (let step = 0; step < sampleStep && !g.isOver; step++) {
      const ms = g.legalMoves();
      if (!ms.length) break;
      g.play(ms[Math.floor(rngGen() * ms.length)]);
    }
    if (g.isOver) continue;
    const eng = g.legalMoves();
    const internal = AI._genLegalMoves(g);
    const engKeys = eng.map(moveKey).sort();
    const intKeys = internal.map(moveKey).sort();
    if (g.forced === null) firstTurnCount++;
    if (eng.some((m) => m.ripple)) ripplePosCount++;
    if (eng.length === 1 && eng[0].type === 'stay') stayPosCount++;
    if (engKeys.length !== intKeys.length || engKeys.some((k, idx) => k !== intKeys[idx])) {
      mismatches++;
      if (!firstMismatch) {
        firstMismatch = `seed=${seed - 1}, p=${g.current}, forced=${g.forced}, rip=${g.ripples[g.current]} (eng=${engKeys.length}, int=${intKeys.length})`;
      }
    }
    tested++;
  }
  check(
    `내부 이동 생성기 === game.legalMoves() (${TARGET_POS}개 무작위 국면)`,
    mismatches === 0,
    mismatches === 0
      ? `불일치 0건 (첫수 ${firstTurnCount}, 물결포함 ${ripplePosCount}, 막힘 ${stayPosCount})`
      : `불일치 ${mismatches}건 — 예: ${firstMismatch}`
  );
}

// 2. 전술 픽스처
// 2a. 즉시 끝줄 승리 포착
{
  const g = new KoiGame({ seed: 10 });
  // 좌석 0의 0번 잉어를 (2, 0)에 두고 (0, 0) 길을 비움
  g.lotus = [[2, 5], [4, 1]];
  g.pieces[1][0].r = 1; g.pieces[1][0].c = 3; // (0,0) 비우기
  g.pieces[0][0].r = 2; g.pieces[0][0].c = 0;
  g.current = 0; g.forced = g.pieces[0][0].color; g.ripples = [0, 0];
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  check('즉시 끝줄 도달 승리 수 포착', m && m.type !== 'stay' && m.r === 0, `선택: piece=${m.piece}, (${m.r},${m.c})`);
  check('픽스처에서 game 상태 불변', snap(g) === before);
}

// 2b. 상대 즉시 승리 허용 회피 (지정 색 위험 회피)
{
  const g = new KoiGame({ seed: 11 });
  g.lotus = [[2, 6], [4, 0]];
  g.ripples = [0, 0];
  // 좌석 1의 3번 잉어를 (4, 3)에 두고 (6, 3)을 비워 직통 승리 위협을 만든다
  g.pieces[0][3].r = 5; g.pieces[0][3].c = 2; // (6,3) 비움
  g.pieces[1][3].r = 4; g.pieces[1][3].c = 3;
  const dangerColor = g.pieces[1][3].color;
  // dangerColor 칸과 안전한 칸을 모두 밟을 수 있는 좌석 0 잉어를 지정
  let chosenPiece = -1;
  for (let i = 0; i < 7; i++) {
    g.current = 0; g.forced = g.pieces[0][i].color;
    const ms = g.legalMoves();
    const hasD = ms.some((x) => g.colors[x.r][x.c] === dangerColor);
    const hasS = ms.some((x) => g.colors[x.r][x.c] !== dangerColor);
    if (hasD && hasS) { chosenPiece = i; break; }
  }
  g.current = 0; g.forced = g.pieces[0][chosenPiece].color;
  const m = AI.choose(g, mulberry32(2));
  const sim = g.clone(); sim.play(m);
  const oppCanWin = sim.legalMoves().some((om) => om.type !== 'stay' && om.r === 6);
  check('상대 즉시 승리 색 회피', chosenPiece >= 0 && !oppCanWin && g.colors[m.r][m.c] !== dangerColor,
    `지정 잉어=${chosenPiece}, 선택 칸 색=${g.colors[m.r][m.c]}, 위험 색=${dangerColor}`);
}

// 2c. 새 물결 규칙(앞 1칸·끝줄 제외): 지정 잉어가 즉시 패배 색만 밟을 수 있을 때 물결 1칸으로 회피
{
  const g = new KoiGame({ seed: 12 });
  g.lotus = [[2, 5], [4, 1]];
  g.ripples = [1, 1]; // 나도 상대도 물결 1개 보유 (상대 물결은 끝줄 불가)
  // 좌석 1의 0번 잉어를 (4,0)에 두고 (5,0),(6,0)을 비워 dangerColor를 넘기면 상대가 즉시 승리하게 설정
  g.pieces[0][0].r = 3; g.pieces[0][0].c = 1; // (6,0) 비움
  g.pieces[1][0].r = 4; g.pieces[1][0].c = 0; // (5,0)→(6,0) 직통 승리 위협
  g.pieces[1][6].r = 2; g.pieces[1][6].c = 6; // (0,6)→(6,0) 대각 위협 제거
  const dangerColor = g.pieces[1][0].color;
  // 4행 또는 3행에서 c∈[2..4]이고 연꽃이 아닌 dangerColor 칸을 찾는다
  let rDanger = -1, cDanger = -1;
  for (const r of [4, 3]) {
    for (let c = 2; c <= 4; c++) {
      if (g.colors[r][c] === dangerColor && !g.lotus.some(([lr, lc]) => lr === r && lc === c)) {
        rDanger = r; cDanger = c; break;
      }
    }
    if (rDanger >= 0) break;
  }
  // 지정 잉어를 (rDanger+1, cDanger)에 두고 앞대각·앞앞칸을 막아 오직 (rDanger, cDanger)만 남긴다
  const fp = 2;
  g.pieces[0][fp].r = rDanger + 1; g.pieces[0][fp].c = cDanger;
  g.pieces[0][3].r = rDanger; g.pieces[0][3].c = cDanger - 1;
  g.pieces[0][4].r = rDanger; g.pieces[0][4].c = cDanger + 1;
  g.pieces[0][5].r = rDanger - 1; g.pieces[0][5].c = cDanger;
  g.current = 0; g.forced = g.pieces[0][fp].color;

  const nonRippleMoves = g.legalMoves().filter((x) => !x.ripple);
  const allNormalLose = rDanger >= 0 && nonRippleMoves.length > 0 &&
    nonRippleMoves.every((x) => g.colors[x.r][x.c] === dangerColor);
  const m = AI.choose(g, mulberry32(3));
  const origR = m && m.type !== 'stay' ? g.pieces[0][m.piece].r : -1;
  const sim = g.clone(); sim.play(m);
  const oppCanWin = sim.legalMoves().some((om) => om.type !== 'stay' && om.r === 6);
  check(
    '물결 1칸 이동으로 상대 즉시 승리 색 회피',
    allNormalLose && m && m.ripple === true && Math.abs(m.r - origR) === 1 && m.r !== 0 && !oppCanWin,
    `선택: piece=${m.piece}, (${m.r},${m.c}), ripple=${m.ripple}, 상대즉승차단=${!oppCanWin}`
  );
}

// 2d. 자충 교착 패배 회피 (내가 움직인 뒤 상대 막힘 → 나도 막힘 → lastMover=나 패배)
{
  const g = new KoiGame({ seed: 15 });
  g.lotus = [[2, 6], [4, 0]];
  g.ripples = [0, 0];
  // 좌석 1의 0번 잉어를 (0,0)에서 완전히 막아 둔다 ((1,0), (1,1) 점유)
  // 단, (0,0) 칸의 색은 좌석 1의 0번 잉어 색과 같다 → 상대가 stay하면 좌석 0도 그 색 잉어가 지정됨
  const trappedColor = g.pieces[1][0].color; // = g.colors[0][0]
  const mySameIdx = g.pieces[0].findIndex((k) => k.color === trappedColor);
  // 좌석 0의 trappedColor 잉어도 완전히 막아 둔다 (예: (2,6)에 두고 앞 (1,5),(1,6) 점유)
  // 겹치지 않게 말 정리: 6행과 0행에서 몇 개 이동
  g.pieces[0][0].r = 1; g.pieces[0][0].c = 0;
  g.pieces[0][1].r = 1; g.pieces[0][1].c = 1;
  if (mySameIdx !== 0 && mySameIdx !== 1) {
    g.pieces[0][mySameIdx].r = 1; g.pieces[0][mySameIdx].c = 5;
    g.pieces[1][4].r = 0; g.pieces[1][4].c = 4;
    g.pieces[1][5].r = 0; g.pieces[1][5].c = 5;
    g.pieces[1][6].r = 0; g.pieces[1][6].c = 6;
  }
  // 좌석 0의 자유 잉어 중 trappedColor 칸(교착 자멸)과 다른 안전한 칸을 모두 갈 수 있는 말 찾기
  let testPiece = -1;
  for (let i = 2; i < 7; i++) {
    if (i === mySameIdx) continue;
    g.current = 0; g.forced = g.pieces[0][i].color;
    const ms = g.legalMoves();
    const deadMv = ms.find((mv) => {
      const s = g.clone(); s.play(mv);
      if (s.isOver) return false;
      const om = s.legalMoves();
      if (om.length !== 1 || om[0].type !== 'stay') return false;
      s.play(om[0]);
      if (s.isOver) return false;
      const mm2 = s.legalMoves();
      if (mm2.length !== 1 || mm2[0].type !== 'stay') return false;
      s.play(mm2[0]);
      return s.isOver && s.endReason === 'deadlock' && s.winner === 1;
    });
    const safeMv = ms.find((mv) => {
      const s = g.clone(); s.play(mv);
      return !s.isOver && !s.legalMoves().some((om) => om.type !== 'stay' && om.r === 6) &&
        !(s.legalMoves().length === 1 && s.legalMoves()[0].type === 'stay');
    });
    if (deadMv && safeMv) { testPiece = i; break; }
  }
  if (testPiece >= 0) {
    g.current = 0; g.forced = g.pieces[0][testPiece].color;
    const m = AI.choose(g, mulberry32(5));
    const s = g.clone(); s.play(m);
    let deadlocked = false;
    if (!s.isOver && s.legalMoves().length === 1 && s.legalMoves()[0].type === 'stay') {
      s.play(s.legalMoves()[0]);
      if (!s.isOver && s.legalMoves().length === 1 && s.legalMoves()[0].type === 'stay') {
        s.play(s.legalMoves()[0]);
        deadlocked = s.isOver && s.winner === 1;
      }
    }
    check('연속 막힘 자충 교착 패배 회피', !deadlocked, `선택: (${m.r},${m.c})`);
  } else {
    check('연속 막힘 자충 교착 패배 회피', false, '픽스처 구성 실패');
  }
}

// 2e. 막힘 시 stay 반환 + 결정성 검증
{
  const g = new KoiGame({ seed: 5 });
  g.ripples = [0, 0];
  const target = g.pieces[1][2];
  g.current = 1; g.forced = target.color;
  const blockers = [[1, target.c], [1, target.c - 1], [1, target.c + 1]].filter(([, c]) => c >= 0 && c < 7);
  blockers.forEach(([r, c], i) => { g.pieces[0][i].r = r; g.pieces[0][i].c = c; });
  const m = AI.choose(g, mulberry32(4));
  check('완전 막힘 시 stay 반환', m && m.type === 'stay');
}

{
  const g = new KoiGame({ seed: 42 });
  for (let k = 0; k < 4 && !g.isOver; k++) g.play(g.legalMoves()[k % g.legalMoves().length]);
  const m1 = AI.choose(g, mulberry32(99));
  const m2 = AI.choose(g, mulberry32(99));
  check('결정성 (같은 상태·RNG → 같은 수)', sameMove(m1, m2));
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
    const g = new KoiGame({ seed: 10000 + s });
    const aiRng = mulberry32(s * 31 + aiSeat + 7);
    const randRng = mulberry32(s * 97 + aiSeat + 13);
    let guard = 0;
    while (!g.isOver && guard++ < 400) {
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
check(`대 랜덤 승률 >= 95% (${TOTAL_GAMES}판, 좌석 교환)`, winRate >= 0.95,
  `${(winRate * 100).toFixed(2)}% (${aiWins}승 ${randWins}패 ${draws}무 | 선공 ${aiFirstWins}/${PAIRS}, 후공 ${aiSecondWins}/${PAIRS}, ${elapsedVsRand}ms)`);

// 4. AI vs AI (200판) 선공 승률 및 속도 측정
const SELF_GAMES = 200;
let seat0Wins = 0, seat1Wins = 0, selfDraws = 0, selfDeadlocks = 0, totalPlies = 0;
const t1 = Date.now();
for (let s = 0; s < SELF_GAMES; s++) {
  const g = new KoiGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  let guard = 0;
  while (!g.isOver && guard++ < 400) {
    const m = AI.choose(g, rng);
    if (!m) break;
    g.play(m);
    totalPlies++;
  }
  if (g.winner === 0) seat0Wins++;
  else if (g.winner === 1) seat1Wins++;
  else selfDraws++;
  if (g.endReason === 'deadlock') selfDeadlocks++;
}
const elapsedSelf = Date.now() - t1;
const decidedSelf = seat0Wins + seat1Wins;
const firstSeatRate = decidedSelf ? seat0Wins / decidedSelf : 0.5;
const avgMsPerGame = elapsedSelf / SELF_GAMES;
check('AI vs AI 평균 속도 < 20ms/판', avgMsPerGame < 20, `${avgMsPerGame.toFixed(2)}ms/판`);
console.log(`  ℹ AI vs AI (${SELF_GAMES}판, ${elapsedSelf}ms, ${avgMsPerGame.toFixed(2)}ms/판, 평균 ${(totalPlies / SELF_GAMES).toFixed(1)}수): 선공 승률 ${(firstSeatRate * 100).toFixed(1)}% (${seat0Wins}승 ${seat1Wins}패 ${selfDraws}무, 교착 ${selfDeadlocks}판)`);

const ok = fail === 0;
console.log(`KOI AI EVAL: ${ok ? 'PASS' : 'FAIL'} (vs random ${(winRate * 100).toFixed(1)}% over ${TOTAL_GAMES} games, AI-vs-AI 1st-seat ${(firstSeatRate * 100).toFixed(1)}%, ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
