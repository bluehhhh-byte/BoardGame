// 구름다리 마을 AI 검증: API 계약·전술 픽스처(구름봉 즉시 장악 / 마지막 점수 직전 상대 장악 끊기)·숨김 정보 미참조(상대 손패·덱 순서 교란 불변)·결정성·불변성·합법성(play/discard 양 단계)·대 랜덤 400판(좌석 교환) >= 90%·AI 대 AI(좌석0 vs 좌석1 승률·속도)
// 실행: node tests/bridge-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../bridge/js/engine.js');
const AI = require('../bridge/js/ai.js');
const { BridgeGame, PEAKS, VALUE, LINKS, DEG, HAND, MARKET } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  d: g.deck, h: g.hands, m: g.market, x: g.discard,
  b: g.bridge, c: g.ctrl, s: g.scores, k: g.scoring,
  cu: g.current, ph: g.phase, t: g.turn, o: g.isOver, w: g.winner, z: g._rngState,
});

const moveKey = (m) => {
  if (!m) return '';
  if (m.type === 'build') return `build:${m.link}:${m.card}`;
  if (m.type === 'cut') return `cut:${m.link}:${m.card}`;
  if (m.type === 'end') return `end:${m.take}`;
  if (m.type === 'discard') return `discard:${m.card}`;
  return JSON.stringify(m);
};

const setup = ({ h0 = [], h1 = [], market = [5, 6, 7], deck = [1, 2, 3, 4], discard = [], bridge = {}, ctrl = {}, scores = [0, 0], scoring = 0, current = 0, phase = 'play' } = {}) => {
  const g = new BridgeGame({ seed: 1 });
  g.hands = [h0.slice().sort((a, b) => a - b), h1.slice().sort((a, b) => a - b)];
  g.market = market.slice();
  g.deck = deck.slice();
  g.discard = discard.slice();
  g.bridge = Array(LINKS.length).fill(null);
  for (const [l, p] of Object.entries(bridge)) g.bridge[Number(l)] = p;
  g.ctrl = Array(PEAKS.length).fill(null);
  for (const [q, p] of Object.entries(ctrl)) g.ctrl[Number(q)] = p;
  g.scores = scores.slice();
  g.scoring = scoring;
  g.current = current;
  g.phase = phase;
  g.turn = 0;
  g.isOver = false;
  g.winner = null;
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

console.log('=== 구름다리 마을 AI 검증 ===');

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
// 2a. 구름봉(4) 즉시 장악 가능할 때 반드시 장악 (상대 다리도 함께 제거)
{
  // 링크 3(0-4), 4(1-4), 5(2-4) 내 다리(3개), 링크 10(4-6) 상대 다리, 링크 7(3-4) 빈 자리
  // 손에 [3, 6] → 링크 7에 카드 3으로 놓으면 구름봉 즉시 장악(+3점 가치 & 상대 링크 10 제거!)
  const g = setup({
    h0: [3, 6],
    h1: [0, 1, 2],
    market: [0, 1, 5],
    deck: [0, 2, 5, 7, 7, 4],
    discard: [1, 2, 3, 4, 4, 5, 6, 6, 7],
    bridge: { 3: 0, 4: 0, 5: 0, 10: 1 },
    ctrl: {},
    scores: [2, 2],
    scoring: 0,
    current: 0,
  });
  const before = snap(g);
  const m = AI.choose(g, mulberry32(101));
  const sim = g.clone();
  sim.play(m);
  check('구름봉(4) 즉시 장악 선택',
    m && m.type === 'build' && sim.ctrl[4] === 0 && sim.bridge[10] === null,
    `${moveKey(m)}, ctrl[4]=${sim.ctrl[4]}`);
  check('구름봉 픽스처 상태 불변', snap(g) === before);
}

// 2b. 마지막 점수 계산(scoring=2, deck.length=1) 직전 상대 장악 끊기
{
  // 현재 점수: 나 6 vs 상대 6. 상대가 마을 0(링크 0, 2) 장악 중 → 그대로 끝내면 상대 +3점(6 vs 9 패배)
  // 내 손에 [0, 0, 7] → 링크 0 또는 링크 2를 카드 0 두 장으로 끊으면 상대 장악 풀림(6 vs 6, 나 좌석1 승 또는 0도 끊어 동점/역전!)
  // 좌석 1(도담) 시점에서 테스트: 동점이면 도담 승리! (상대=좌석0 장악 시 9:6 패배, 끊으면 6:6 도담 승리!)
  const g = setup({
    h0: [1, 2, 5],
    h1: [0, 0, 7],
    market: [3, 5, 6],
    deck: [4],
    discard: [1, 2, 3, 4, 4, 5, 6, 6, 7, 7, 0, 1, 2, 3],
    bridge: { 0: 0, 2: 0 },
    ctrl: { 0: 0 },
    scores: [6, 6],
    scoring: 2,
    current: 1,
  });
  const before = snap(g);
  const m = AI.choose(g, mulberry32(202));
  const sim = g.clone();
  sim.play(m);
  check('마지막 점수 직전 상대 장악 끊기',
    m && m.type === 'cut' && (m.link === 0 || m.link === 2) && sim.ctrl[0] === null,
    `${moveKey(m)}, ctrl[0]=${sim.ctrl[0]}`);
  check('끊기 픽스처 상태 불변', snap(g) === before);
}

// 2c. 버리기 단계(discard) 합법성 및 최악 카드 버리기
{
  // 상대가 마을 0 장악 중 → 카드 0이 1장뿐이라 놓지도 끊지도 못함 vs 카드 4(구름봉)는 활용도 높음
  const g = setup({
    h0: [0, 3, 4, 4, 5, 7],
    h1: [1, 2, 6],
    market: [1, 2, 6],
    deck: [3, 5, 7, 6],
    discard: [0, 0, 1, 2, 3, 4, 5, 7],
    bridge: { 0: 1, 2: 1, 3: 1 },
    ctrl: { 0: 1 },
    scores: [0, 1],
    scoring: 0,
    current: 0,
    phase: 'discard',
  });
  const before = snap(g);
  const m = AI.choose(g, mulberry32(303));
  const legal = g.legalMoves();
  const isLegal = m && legal.some((x) => moveKey(x) === moveKey(m));
  check('버리기 단계 합법 수 및 죽은 카드(0) 우선 버리기',
    isLegal && m.type === 'discard' && m.card === 0 && snap(g) === before,
    moveKey(m));
}

// 2d. 결정성 (같은 상태 + 같은 RNG → 같은 수)
{
  const g = new BridgeGame({ seed: 42 });
  g.play(g.legalMoves()[0]);
  const m1 = AI.choose(g, mulberry32(77));
  const m2 = AI.choose(g, mulberry32(77));
  check('결정성 (같은 상태·RNG → 같은 수)', moveKey(m1) === moveKey(m2), moveKey(m1));
}

// 2e. 숨김 정보 미참조 검증: 상대 손패·덱 순서를 무작위로 섞고 교체해도 완전히 같은 수 선택
{
  let leaks = 0;
  let checkedStates = 0;
  const shufRng = mulberry32(9999);
  const shuffleInPlace = (arr) => {
    for (let j = arr.length - 1; j > 0; j--) {
      const k = Math.floor(shufRng() * (j + 1));
      [arr[j], arr[k]] = [arr[k], arr[j]];
    }
    return arr;
  };

  for (let s = 0; s < 25; s++) {
    const g = new BridgeGame({ seed: 3000 + s });
    const rPlay = mulberry32(3000 + s);
    let step = 0;
    while (!g.isOver && step < 40) {
      if (step % 4 === 0 || g.phase === 'discard') {
        const me = g.current;
        const opp = 1 - me;
        const mOrig = AI.choose(g, mulberry32(555 + step));

        // 상대 손패와 덱을 합쳐 무작위 재분배(길이만 유지) + 덱 순서 뒤집기
        const gScram = g.clone();
        const hiddenPool = [...gScram.hands[opp], ...gScram.deck];
        shuffleInPlace(hiddenPool);
        const oppLen = gScram.hands[opp].length;
        gScram.hands[opp] = hiddenPool.slice(0, oppLen).sort((a, b) => a - b);
        gScram.deck = hiddenPool.slice(oppLen);
        gScram._rngState = (gScram._rngState ^ 0x12345678) >>> 0;

        const mScram = AI.choose(gScram, mulberry32(555 + step));
        checkedStates++;
        if (moveKey(mOrig) !== moveKey(mScram)) {
          leaks++;
          if (leaks <= 3) {
            console.log(`    [leak] seed=${3000 + s} step=${step} phase=${g.phase}: orig=${moveKey(mOrig)} vs scram=${moveKey(mScram)}`);
          }
        }
      }
      const ms = g.legalMoves();
      const mv = AI.choose(g, rPlay);
      g.play(mv || ms[0]);
      step++;
    }
  }
  check('숨김 정보 미참조 (상대 손패·덱 순서 교란 시 동일 수)', leaks === 0,
    `${checkedStates}개 상태 검사, 불일치 ${leaks}건`);
}

// 3. AI vs Random (좌석 교환 400판 = 200시드 × 2좌석) + 양 단계 합법성·불변성 검사
const PAIRS = 200;
const TOTAL_GAMES = PAIRS * 2;
let aiWins = 0, randWins = 0;
let aiSeat0Wins = 0, aiSeat1Wins = 0;
let illegalPlay = 0, illegalDiscard = 0, mutated = 0;
let playMovesChecked = 0, discardMovesChecked = 0;
const t0 = Date.now();

for (let s = 0; s < PAIRS; s++) {
  for (const aiSeat of [0, 1]) {
    const g = new BridgeGame({ seed: 10000 + s });
    const aiRng = mulberry32(s * 31 + aiSeat + 7);
    const randRng = mulberry32(s * 97 + aiSeat + 13);
    let guard = 0;
    while (!g.isOver && guard++ < 1500) {
      let move;
      if (g.current === aiSeat) {
        const phase = g.phase;
        const checkSnap = s < 35;
        const before = checkSnap ? snap(g) : null;
        move = AI.choose(g, aiRng);
        if (phase === 'play') playMovesChecked++;
        else discardMovesChecked++;
        if (before !== null && snap(g) !== before) mutated++;
        const legal = g.legalMoves();
        const k = moveKey(move);
        if (!move || !legal.some((x) => moveKey(x) === k)) {
          if (phase === 'play') illegalPlay++;
          else illegalDiscard++;
          move = legal[0];
        }
      } else {
        const legal = g.legalMoves();
        if (!legal.length) break;
        // 순수 균등 랜덤
        move = legal[Math.floor(randRng() * legal.length)];
      }
      g.play(move);
    }
    if (g.winner === aiSeat) {
      aiWins++;
      if (aiSeat === 0) aiSeat0Wins++; else aiSeat1Wins++;
    } else {
      randWins++;
    }
  }
}
const elapsedVsRand = Date.now() - t0;
const winRate = aiWins / TOTAL_GAMES;

check('양 단계(play·discard) 합법 수만 선택', illegalPlay === 0 && illegalDiscard === 0,
  `play ${playMovesChecked}수(불법 ${illegalPlay}), discard ${discardMovesChecked}수(불법 ${illegalDiscard})`);
check('game 상태 불변 (변이 없음)', mutated === 0, `변이 ${mutated}건`);
check(`대 랜덤 승률 >= 90% (${TOTAL_GAMES}판, 좌석 교환)`, winRate >= 0.90,
  `${(winRate * 100).toFixed(2)}% (${aiWins}승 ${randWins}패 | 좌석0 ${aiSeat0Wins}/${PAIRS}, 좌석1 ${aiSeat1Wins}/${PAIRS}, ${elapsedVsRand}ms)`);

// 4. 기본 AI vs 기본 AI (400판): 좌석0 vs 좌석1 승률·속도·통계
const SELF_GAMES = 400;
let seat0Wins = 0, seat1Wins = 0;
let totalScore0 = 0, totalScore1 = 0;
let totalTurns = 0, totalBuilds = 0, totalCuts = 0, totalClaims = 0, centerClaims = 0;
const t1 = Date.now();
for (let s = 0; s < SELF_GAMES; s++) {
  const g = new BridgeGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  let guard = 0;
  while (!g.isOver && guard++ < 1500) {
    const m = AI.choose(g, rng);
    if (!m) break;
    const ev = g.play(m);
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i];
      if (e.type === 'build') totalBuilds++;
      else if (e.type === 'cut') totalCuts++;
      else if (e.type === 'claim') {
        totalClaims++;
        if (e.peak === 4) centerClaims++;
      }
    }
  }
  totalTurns += g.turn;
  totalScore0 += g.scores[0];
  totalScore1 += g.scores[1];
  if (g.winner === 0) seat0Wins++;
  else seat1Wins++;
}
const elapsedSelf = Date.now() - t1;
const seat0Rate = seat0Wins / SELF_GAMES;
const seat1Rate = seat1Wins / SELF_GAMES;
const avgMsPerGame = elapsedSelf / SELF_GAMES;

check('AI vs AI 평균 속도 < 30ms/판', avgMsPerGame < 30,
  `${avgMsPerGame.toFixed(2)}ms/판 (평균 ${(totalTurns / SELF_GAMES).toFixed(1)}차례)`);
console.log(`  ℹ AI vs AI (${SELF_GAMES}판, ${elapsedSelf}ms, ${avgMsPerGame.toFixed(2)}ms/판): 좌석0 승률 ${(seat0Rate * 100).toFixed(1)}% · 좌석1 승률 ${(seat1Rate * 100).toFixed(1)}% (${seat0Wins}승 ${seat1Wins}패)`);
console.log(`  ℹ 평균 점수: 좌석0 ${(totalScore0 / SELF_GAMES).toFixed(1)} · 좌석1 ${(totalScore1 / SELF_GAMES).toFixed(1)} | 판당 평균 놓기 ${(totalBuilds / SELF_GAMES).toFixed(1)} · 끊기 ${(totalCuts / SELF_GAMES).toFixed(1)} · 장악 ${(totalClaims / SELF_GAMES).toFixed(1)} (구름봉 ${(centerClaims / SELF_GAMES).toFixed(2)})`);
if (seat0Rate > 0.60 || seat1Rate > 0.60) {
  console.log(`  ⚠ 좌석 편향 경고 (>60%): 좌석0 ${(seat0Rate * 100).toFixed(1)}% vs 좌석1 ${(seat1Rate * 100).toFixed(1)}%`);
}

const ok = fail === 0;
console.log(`BRIDGE AI EVAL: ${ok ? 'PASS' : 'FAIL'} (vs random ${(winRate * 100).toFixed(1)}% over ${TOTAL_GAMES} games, AI-vs-AI seat0 ${(seat0Rate * 100).toFixed(1)}% vs seat1 ${(seat1Rate * 100).toFixed(1)}%, ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
