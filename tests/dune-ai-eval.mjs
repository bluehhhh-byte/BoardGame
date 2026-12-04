// 사막 대상 AI 검증: API 계약·비공개 정보 차단(Proxy + 셔플 불변)·전술 픽스처(사기/찜하기/짓기/교차/막기/종반/skip)·결정성·불변성·대 랜덤 400판(좌석 교환) >= 90%·AI 대 AI(좌석0 vs 좌석1 승률·속도)
// 실행: node tests/dune-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../dune/js/engine.js');
const AI = require('../dune/js/ai.js');
const { DuneGame, CARDS, OPP, ROUNDS, HAND_MAX, TABLE_MAX } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  d: g.deck, c: g.center, h: g.hands, t: g.table, g: g.goods, v: g.caravans,
  s: g.storm, r: g.round, st: g.start, cu: g.current, pl: g.placed,
  ph: g.phase, pe: g.pending, o: g.isOver, w: g.winner, q: g._queue, z: g._rngState,
});

const moveKey = (m) => {
  if (!m) return '';
  if (m.type === 'place') return `place:${m.a}`;
  if (m.type === 'skip') return 'skip';
  if (m.type === 'build') return `build:${m.card}`;
  if (m.type === 'claim') return `claim:${m.act}`;
  return JSON.stringify(m);
};

/** 비공개 정보(상대 손패 내용·덱 내용/순서) 접근 시 예외를 던지는 Proxy 래퍼 (.length는 허용) */
function wrapHiddenInfo(g) {
  const me = g.current;
  const opp = 1 - me;
  const guardedArray = (arr, label) => new Proxy(arr, {
    get(target, prop) {
      if (prop === 'length') return target.length;
      throw new Error(`Hidden info accessed: ${label}.${String(prop)}`);
    },
  });
  const guardedHands = new Proxy(g.hands, {
    get(target, prop, receiver) {
      if (prop === String(opp)) return guardedArray(target[opp], `hands[${opp}]`);
      return Reflect.get(target, prop, receiver);
    },
  });
  return new Proxy(g, {
    get(target, prop) {
      if (prop === 'hands') return guardedHands;
      if (prop === 'deck') return guardedArray(target.deck, 'deck');
      const v = Reflect.get(target, prop, target);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

/** 상대 손패 id 교체·셔플 및 덱 순서 셔플한 복제본 반환 (길이는 유지) */
function shuffleHidden(g, seed) {
  const c = g.clone();
  const opp = 1 - c.current;
  const r = mulberry32(seed);
  // 덱과 상대 손패 카드 풀을 합쳐서 다시 섞어 배분 (길이는 그대로, 공개 상태는 동일)
  const pool = c.deck.concat(c.hands[opp]);
  for (let j = pool.length - 1; j > 0; j--) {
    const k = Math.floor(r() * (j + 1));
    [pool[j], pool[k]] = [pool[k], pool[j]];
  }
  const oppLen = c.hands[opp].length;
  c.hands[opp] = pool.slice(0, oppLen);
  c.deck = pool.slice(oppLen);
  return c;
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

console.log('=== 사막 대상 AI 검증 ===');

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
// 2a. claim: 살 수 있는 고가치(4점 + 세트 완성) 카드를 반드시 사기(buy)
{
  const g = new DuneGame({ seed: 10 });
  g.table = [[0, 8, 16, 24], []]; // 마을 0,1,2,3 각 1장 보유 → 마을 4(id 39, 4점) 사면 4점 + 세트 4점 = +8점!
  g.hands = [[], [1, 2]];
  g.goods = [[2, 2, 2, 1], [1, 1, 1, 1]];
  g.center = [39, 1, 9, 17, 25, 33, 2, 10, 18];
  g.caravans = [0, 1, null, 0, 1, null, null, null, null, null, null, null]; // 나: A0(열1), A3(행1) → ci=0 (id=39)
  g.placed = [3, 3];
  g.phase = 'claim';
  g.current = 0;
  g.pending = { p: 0, kind: 'claim', ci: 0 };
  const before = snap(g);
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(1));
  check('claim: 살 수 있는 고가치 카드(4점+세트 완성) 사기(buy)', m && m.type === 'claim' && m.act === 'buy', moveKey(m));
  check('픽스처에서 game 상태 불변', snap(g) === before);
}

// 2b. claim 다중 교차: 첫 교차(약한 중복 1점)를 넘기거나 찜하고 둘째 교차(4점+세트 완성)를 살 물품 보존
{
  const g = new DuneGame({ seed: 11 });
  g.table = [[0, 8, 16, 24], []]; // 마을 4만 있으면 세트 완성!
  g.hands = [[], [2, 3]];
  // id 1 (마을0 k1, 1점, cost=[0,1,1]), id 39 (마을4 k7, 4점, cost=[2,1,2])
  // 물품 [2,1,2,0] → id 1을 사면 [2,0,1,0]이 되어 id 39를 못 산다!
  g.goods = [[2, 1, 2, 0], [1, 1, 1, 1]];
  g.center = [1, 39, 9, 17, 25, 33, 2, 10, 18];
  // 나: A0(열1), A1(열2), A3(행1) → 교차 ci=0(id 1), ci=1(id 39)
  g.caravans = [0, 0, null, 0, null, null, null, null, null, null, null, null];
  g.placed = [3, 3];
  g.phase = 'claim';
  g.current = 0;
  g.pending = { p: 0, kind: 'claim', ci: 0 };
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(2));
  check('claim 2교차 계획: 앞 약한 카드 안 사고 뒤 4점+세트 카드 물품 보존', m && m.type === 'claim' && m.act !== 'buy', moveKey(m));
}

// 2c. build: 손에 세트 완성 고가치 카드가 있고 살 수 있으면 짓기
{
  const g = new DuneGame({ seed: 12 });
  g.table = [[0, 8, 16, 24], []];
  g.hands = [[39, 1], [10, 11]]; // 39 = 마을4 4점(세트 완성), 1 = 마을0 1점
  g.goods = [[2, 2, 2, 0], [1, 1, 1, 1]];
  g.caravans = [null, null, null, null, null, 0, null, null, null, 0, 0, null]; // 행만 → 교차 없음
  g.placed = [3, 3];
  g.phase = 'build';
  g.current = 0;
  g.pending = { p: 0, kind: 'build', a: 5 };
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(3));
  check('build: 손패에서 고가치 세트 완성 카드(39) 짓기', m && m.type === 'build' && m.card === 39, moveKey(m));
}

// 2d. place: 놓을 곳이 없으면 {type:'skip'} 반환
{
  const g = new DuneGame({ seed: 13 });
  g.storm = 0;
  g.caravans = [null, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  g.placed = [0, 3];
  g.phase = 'place';
  g.current = 0;
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(4));
  check('place: 합법 칸 없을 때 skip 반환', m && m.type === 'skip', moveKey(m));
}

// 2e. place: 3번째 대상에서 4점+세트 완성 카드로 교차하는 칸 선택
{
  const g = new DuneGame({ seed: 14 });
  g.round = 11; g.storm = 11; g.start = 1; g.current = 0;
  g.table = [[0, 8, 16, 24], [1, 9]];
  g.hands = [[], [2, 3]];
  g.goods = [[2, 2, 2, 0], [0, 0, 0, 0]];
  // 가운데: ci=0(행1,열1)에 id=39(마을4 4점, 세트 완성!), 나머지는 1점 중복 마을0/1
  g.center = [39, 1, 8, 0, 9, 1, 0, 8, 9];
  // 나 이미 A3(행1), A10(행2) 배치 완료. 3번째로 열1(A0 또는 A8)에 두면 ci=0(id 39) 교차!
  g.caravans = [null, null, 1, 0, null, 1, null, null, null, null, 0, null];
  g.placed = [2, 2];
  g.phase = 'place';
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(5));
  check('place: 3번째 대상으로 고가치 세트 완성 카드(ci=0) 교차 선택', m && m.type === 'place' && (m.a === 0 || m.a === 8), moveKey(m));
}

// 2f. 결정성 + 비공개 정보 셔플 불변성 (place, build, claim 모든 단계!)
{
  let hiddenShuffleOk = true;
  let detOk = true;
  let testedPhases = new Set();

  // place 상태
  {
    const g = new DuneGame({ seed: 42 });
    g.hands = [[5], [12, 23, 34]];
    g.play({ type: 'place', a: 1 });
    g.play({ type: 'place', a: 3 });
    const m1 = AI.choose(wrapHiddenInfo(g), mulberry32(77));
    const m2 = AI.choose(wrapHiddenInfo(g), mulberry32(77));
    const gShuf = shuffleHidden(g, 999);
    const m3 = AI.choose(wrapHiddenInfo(gShuf), mulberry32(77));
    if (moveKey(m1) !== moveKey(m2)) detOk = false;
    if (moveKey(m1) !== moveKey(m3)) hiddenShuffleOk = false;
    testedPhases.add('place');
  }

  // build 상태
  {
    const g = new DuneGame({ seed: 43 });
    g.hands = [[0, 15], [7, 28, 35]];
    g.goods = [[2, 2, 2, 1], [1, 1, 1, 1]];
    g.caravans = [0, null, 1, 1, null, 0, null, 1, 0, null, null, null];
    g.placed = [3, 3];
    g.phase = 'build';
    g.current = 0;
    g.pending = { p: 0, kind: 'build', a: 5 };
    const m1 = AI.choose(wrapHiddenInfo(g), mulberry32(88));
    const m2 = AI.choose(wrapHiddenInfo(g), mulberry32(88));
    const gShuf = shuffleHidden(g, 1001);
    const m3 = AI.choose(wrapHiddenInfo(gShuf), mulberry32(88));
    if (moveKey(m1) !== moveKey(m2)) detOk = false;
    if (moveKey(m1) !== moveKey(m3)) hiddenShuffleOk = false;
    testedPhases.add('build');
  }

  // claim 상태
  {
    const g = new DuneGame({ seed: 44 });
    g.hands = [[4], [14, 29]];
    g.goods = [[2, 2, 2, 1], [1, 1, 1, 1]];
    g.caravans = [0, 0, null, 0, 1, null, 1, null, null, 1, null, null];
    g.placed = [3, 3];
    g.phase = 'claim';
    g.current = 0;
    g.pending = { p: 0, kind: 'claim', ci: 0 };
    const m1 = AI.choose(wrapHiddenInfo(g), mulberry32(99));
    const m2 = AI.choose(wrapHiddenInfo(g), mulberry32(99));
    const gShuf = shuffleHidden(g, 1002);
    const m3 = AI.choose(wrapHiddenInfo(gShuf), mulberry32(99));
    if (moveKey(m1) !== moveKey(m2)) detOk = false;
    if (moveKey(m1) !== moveKey(m3)) hiddenShuffleOk = false;
    testedPhases.add('claim');
  }

  check('결정성 (place/build/claim 같은 상태·RNG → 같은 수)', detOk, [...testedPhases].join(','));
  check('비공개 정보 불변 (상대 손패 id·덱 순서 셔플 → 동일 수)', hiddenShuffleOk, [...testedPhases].join(','));
}

// 3. AI vs Random (좌석 교환 400판 = 200시드 × 2좌석) + 전 단계 합법성·불변성·비공개 정보 검사
const PAIRS = 200;
const TOTAL_GAMES = PAIRS * 2;
let aiWins = 0, randWins = 0, vsRandDraws = 0;
let aiSeat0Wins = 0, aiSeat1Wins = 0;
let illegal = 0, mutated = 0, hiddenViolations = 0, shuffleViolations = 0, movesChecked = 0;
const phasesSeen = new Set();
const t0 = Date.now();

for (let s = 0; s < PAIRS; s++) {
  for (const aiSeat of [0, 1]) {
    const g = new DuneGame({ seed: 10000 + s });
    const aiRng = mulberry32(s * 31 + aiSeat + 7);
    const randRng = mulberry32(s * 97 + aiSeat + 13);
    let guard = 0;
    while (!g.isOver && guard++ < 500) {
      let move;
      if (g.current === aiSeat) {
        phasesSeen.add(g.phase);
        const checkStrict = s < 25;
        const before = checkStrict ? snap(g) : null;
        try {
          move = AI.choose(checkStrict ? wrapHiddenInfo(g) : g, aiRng);
        } catch (e) {
          hiddenViolations++;
          move = g.legalMoves()[0];
        }
        movesChecked++;
        if (before !== null && snap(g) !== before) mutated++;
        // 일부 수에서 셔플 불변성 추가 검증
        if (s < 5 && guard % 5 === 0) {
          const gShuf = shuffleHidden(g, s * 1000 + guard);
          const mA = AI.choose(g, mulberry32(555 + guard));
          const mB = AI.choose(gShuf, mulberry32(555 + guard));
          if (moveKey(mA) !== moveKey(mB)) shuffleViolations++;
        }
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

check('합법 수만 선택 (전 단계: place/build/claim)', illegal === 0 && phasesSeen.has('place') && phasesSeen.has('claim'),
  `${movesChecked}수 검사, 단계 [${[...phasesSeen].join(',')}], 불법 ${illegal}건`);
check('game 상태 불변 (변이 없음)', mutated === 0, `변이 ${mutated}건`);
check('비공개 정보 미열람 (Proxy 차단 + 대국 중 셔플 불변)', hiddenViolations === 0 && shuffleViolations === 0,
  `Proxy 위반 ${hiddenViolations}건, 셔플 불일치 ${shuffleViolations}건`);
check(`대 랜덤 승률 >= 90% (${TOTAL_GAMES}판, 좌석 교환)`, winRate >= 0.90,
  `${(winRate * 100).toFixed(2)}% (${aiWins}승 ${randWins}패 ${vsRandDraws}무 | 좌석0 ${aiSeat0Wins}/${PAIRS}, 좌석1 ${aiSeat1Wins}/${PAIRS}, ${elapsedVsRand}ms)`);

// 4. AI vs AI (400판): 좌석0 vs 좌석1 승률, 평균 점수, 평균 세트, 평균 속도
const SELF_GAMES = 400;
let seat0Wins = 0, seat1Wins = 0, selfDraws = 0;
let totalScore0 = 0, totalScore1 = 0, totalSets = 0, totalTable = 0, totalRounds = 0;
const t1 = Date.now();
for (let s = 0; s < SELF_GAMES; s++) {
  const g = new DuneGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  let guard = 0;
  while (!g.isOver && guard++ < 500) {
    const m = AI.choose(g, rng);
    if (!m) break;
    g.play(m);
  }
  totalRounds += g.round;
  const sc = g.scores();
  totalScore0 += sc[0];
  totalScore1 += sc[1];
  for (const p of [0, 1]) {
    totalTable += g.table[p].length;
    const cnt = [0, 0, 0, 0, 0];
    for (const id of g.table[p]) cnt[CARDS[id].tribe]++;
    totalSets += Math.min(...cnt);
  }
  if (g.winner === 0) seat0Wins++;
  else if (g.winner === 1) seat1Wins++;
  else selfDraws++;
}
const elapsedSelf = Date.now() - t1;
const seat0Rate = seat0Wins / SELF_GAMES;
const seat1Rate = seat1Wins / SELF_GAMES;
const avgMsPerGame = elapsedSelf / SELF_GAMES;

check('AI vs AI 평균 속도 < 30ms/판', avgMsPerGame < 30, `${avgMsPerGame.toFixed(2)}ms/판 (평균 ${(totalRounds / SELF_GAMES).toFixed(1)}라운드)`);
console.log(`  ℹ AI vs AI (${SELF_GAMES}판, ${elapsedSelf}ms, ${avgMsPerGame.toFixed(2)}ms/판): 좌석0 승률 ${(seat0Rate * 100).toFixed(1)}% · 좌석1 ${(seat1Rate * 100).toFixed(1)}% · 무승부 ${(selfDraws / SELF_GAMES * 100).toFixed(1)}% (${seat0Wins}승 ${seat1Wins}패 ${selfDraws}무)`);
console.log(`  ℹ 평균 점수: 좌석0 ${(totalScore0 / SELF_GAMES).toFixed(1)} · 좌석1 ${(totalScore1 / SELF_GAMES).toFixed(1)}, 평균 지은 카드 ${(totalTable / SELF_GAMES / 2).toFixed(1)}장, 평균 세트 ${(totalSets / SELF_GAMES / 2).toFixed(2)}개`);

const ok = fail === 0;
console.log(`DUNE AI EVAL: ${ok ? 'PASS' : 'FAIL'} (vs random ${(winRate * 100).toFixed(1)}% over ${TOTAL_GAMES} games, AI-vs-AI seat0 ${(seat0Rate * 100).toFixed(1)}% vs seat1 ${(seat1Rate * 100).toFixed(1)}%, ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
