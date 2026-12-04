// 모자이크 광장 AI 검증: API 계약·비공개 정보 차단·전술 픽스처(즉시 승리 무늬 완성, 상대 4칸 막기, 바람 아끼기, 균열 방어, 죽은 카드 바꾸기, 결정성)·불변성·대 랜덤 400판(좌석 교환) >= 90%·AI 대 AI(선공 승률·속도)
// 실행: node tests/plaza-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../plaza/js/engine.js');
const AI = require('../plaza/js/ai.js');
const { PlazaGame, DESIGNS, WILD, CRACK, BOARD, POS, TARGET } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  c: g.cells, h: g.hands, d: g.deck, x: g.discard, cu: g.current, t: g.turn,
  s: g.swapped, ps: g.passes, pt: g.patterns, sc: g.score, o: g.isOver, w: g.winner, z: g._rngState,
});

const moveKey = (m) => {
  if (!m) return '';
  if (m.type === 'place' || m.type === 'remove') return `${m.type}:${m.card}:${m.cell}`;
  if (m.type === 'swap') return `swap:${m.card}`;
  return m.type;
};

const asc = (a) => a.slice().sort((x, y) => x - y);

/** 빈 판 + 정해 둔 손·덱 픽스처 생성 */
const setup = (h0, h1, deck = [0, 1, 2, 3, 4]) => {
  const g = new PlazaGame({ seed: 1 });
  g.cells = Array(64).fill(null);
  g.hands = [asc(h0), asc(h1)];
  g.deck = deck.slice();
  g.discard = [];
  g.current = 0;
  g.turn = 0;
  g.swapped = false;
  g.passes = 0;
  g.patterns = [[], []];
  g.score = [0, 0];
  g.isOver = false;
  g.winner = null;
  return g;
};

const setCells = (g, cells, p) => { for (const i of cells) g.cells[i] = p; };

/** 비공개 정보(상대 손패 내용·덱 내용/순서) 접근 시 예외를 던지는 Proxy 래퍼 */
function wrapHiddenInfo(g) {
  const me = g.current;
  const opp = 1 - me;
  const guardedArray = (arr, label) => new Proxy(arr, {
    get(target, prop, receiver) {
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
    get(target, prop, receiver) {
      if (prop === 'hands') return guardedHands;
      if (prop === 'deck') return guardedArray(target.deck, 'deck');
      const v = Reflect.get(target, prop, target);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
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

console.log('=== 모자이크 광장 AI 검증 ===');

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
// 2a. 즉시 승리 무늬 완성 (1점 상태에서 중앙 보석 5줄 → +2점 = 3점 즉시 승리)
{
  const targetCell = 28; // 중앙 보석 칸
  const targetCard = BOARD[targetCell];
  const otherCards = [0, 1, 2, 3, 4].filter((d) => d !== targetCard).slice(0, 4);
  const g = setup([targetCard, ...otherCards, WILD], [5, 6, 7], [8, 9, 10]);
  g.score = [1, 1];
  setCells(g, [24, 25, 26, 27], 0); // 28 놓으면 [24,25,26,27,28] 보석 무늬 (+2 → 3점 승리)
  const before = snap(g);
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(1));
  check('즉시 승리 무늬 완성 (일반 카드로 보석 3점 승리)', m && m.type === 'place' && m.cell === 28 && m.card === targetCard, moveKey(m));
  check('픽스처에서 game 상태 불변', snap(g) === before);
}

// 2b. 즉시 승리 무늬 완성 (2점 상태에서 바람으로 1점 줄 완성 → 3점 승리, 죽은 카드가 있어도 바꾸기보다 즉시 승리 우선)
{
  const deadDesign = BOARD[50];
  const g = setup([deadDesign, WILD, 0, 1], [2, 3], [4, 5, 6]);
  g.score = [2, 2];
  setCells(g, POS[deadDesign], 1); // deadDesign은 죽은 카드
  setCells(g, [9, 10, 11, 12], 0); // 13에 바람을 두면 [9..13] 완성 → 3점 승리
  // 단 8, 13 둘 다 비어있어 8 또는 13이면 승리
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(2));
  check('즉시 승리 무늬 완성 (바람으로 3점 승리, 바꾸기보다 우선)', m && m.type === 'place' && m.card === WILD && (m.cell === 8 || m.cell === 13), moveKey(m));
}

// 2c. 상대 열린 4칸 위협 막기 (일반 무늬 카드로 막기)
{
  const blockCell = 28; // 상대가 [24,25,26,27] 보유 중, 28이 비어 있음 (보석 2점 위협!)
  const blockCard = BOARD[blockCell];
  const filler = [0, 1, 2, 3, 4].filter((d) => d !== blockCard).slice(0, 4);
  const g = setup([blockCard, ...filler], [5, 6, 7], [8, 9, 10]);
  g.score = [0, 1]; // 상대 1점 + 보석 2점 = 즉시 패배 위협
  setCells(g, [24, 25, 26, 27], 1);
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(3));
  check('상대 4칸 위협 막기 (무늬 카드로 즉시 차단)', m && m.type === 'place' && m.cell === blockCell && m.card === blockCard, moveKey(m));
}

// 2d. 상대 4칸 위협 막기 (일반 카드가 없을 때 바람 카드로 막기)
{
  const blockCell = 13; // 상대가 [9,10,11,12] 보유, 8은 내 돌로 막혀 있고 13만 비어 있음
  const blockCard = BOARD[blockCell];
  const filler = [0, 1, 2, 3, 4].filter((d) => d !== blockCard).slice(0, 4);
  const g = setup([WILD, ...filler], [5, 6, 7], [8, 9, 10]);
  g.score = [0, 2]; // 상대 2점 → 다음 차례 1점 줄이면 즉시 패배
  setCells(g, [8], 0);
  setCells(g, [9, 10, 11, 12], 1);
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(4));
  check('상대 4칸 위협 막기 (바람 카드로 차단)', m && m.type === 'place' && m.card === WILD && m.cell === blockCell, moveKey(m));
}

// 2e. 상대 4칸 위협 차단 (놓을 카드가 없을 때 균열로 상대 4칸 돌 깨기)
{
  const blockCell = 13;
  const blockCard = BOARD[blockCell];
  const filler = [0, 1, 2, 3, 4].filter((d) => d !== blockCard && !POS[d].some((c) => c === 13)).slice(0, 4);
  const g = setup([CRACK, ...filler], [5, 6, 7], [8, 9, 10]);
  g.score = [0, 2];
  setCells(g, [8], 0);
  setCells(g, [9, 10, 11, 12], 1);
  setCells(g, [55], 1); // 무관한 상대 돌 하나 추가
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(5));
  const hitThreat = m && m.type === 'remove' && [9, 10, 11, 12].includes(m.cell);
  check('상대 4칸 위협 차단 (균열로 위협 줄 돌 제거)', hitThreat, moveKey(m));
}

// 2f. 죽은 무늬 카드 바꾸기
{
  const deadDesign = BOARD[40];
  const filler = [0, 1, 2, 3].filter((d) => d !== deadDesign).slice(0, 3);
  const g = setup([deadDesign, ...filler], [5, 6, 7], [8, 9, 10]);
  setCells(g, POS[deadDesign], 1);
  const m = AI.choose(wrapHiddenInfo(g), mulberry32(6));
  check('죽은 무늬 카드 공짜 바꾸기 활용', m && m.type === 'swap' && m.card === deadDesign, moveKey(m));
}

// 2g. 결정성 (같은 상태 + 같은 RNG → 같은 수) + 비공개 정보 접근 차단
{
  const g = new PlazaGame({ seed: 42 });
  for (let k = 0; k < 10 && !g.isOver; k++) {
    const ms = g.legalMoves();
    g.play(ms[(k * 7) % ms.length]);
  }
  const m1 = AI.choose(wrapHiddenInfo(g), mulberry32(99));
  const m2 = AI.choose(wrapHiddenInfo(g), mulberry32(99));
  check('결정성 (같은 상태·RNG → 같은 수) & 비공개 정보 미열람', moveKey(m1) === moveKey(m2), moveKey(m1));
}

// 3. AI vs Random (좌석 교환 400판 = 200시드 × 2좌석) + 합법성·불변성·비공개 정보 검사
const PAIRS = 200;
const TOTAL_GAMES = PAIRS * 2;
let aiWins = 0, randWins = 0, vsRandDraws = 0;
let aiFirstWins = 0, aiSecondWins = 0;
let illegal = 0, mutated = 0, hiddenViolations = 0, movesChecked = 0;
const t0 = Date.now();

for (let s = 0; s < PAIRS; s++) {
  for (const aiSeat of [0, 1]) {
    const g = new PlazaGame({ seed: 10000 + s });
    const aiRng = mulberry32(s * 31 + aiSeat + 7);
    const randRng = mulberry32(s * 97 + aiSeat + 13);
    let guard = 0;
    while (!g.isOver && guard++ < 400) {
      let move;
      if (g.current === aiSeat) {
        const checkStrict = s < 20;
        const before = checkStrict ? snap(g) : null;
        try {
          move = AI.choose(checkStrict ? wrapHiddenInfo(g) : g, aiRng);
        } catch (e) {
          hiddenViolations++;
          move = g.legalMoves()[0];
        }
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
check('비공개 정보 미열람 (상대 손패·덱 내용)', hiddenViolations === 0, `위반 ${hiddenViolations}건`);
check(`대 랜덤 승률 >= 90% (${TOTAL_GAMES}판, 좌석 교환)`, winRate >= 0.90,
  `${(winRate * 100).toFixed(2)}% (${aiWins}승 ${randWins}패 ${vsRandDraws}무 | 선공 ${aiFirstWins}/${PAIRS}, 후공 ${aiSecondWins}/${PAIRS}, ${elapsedVsRand}ms)`);

// 4. AI vs AI (400판): 선공 승률, 평균 턴, 평균 점수, 보석 무늬 비율, 속도
const SELF_GAMES = 400;
let seat0Wins = 0, seat1Wins = 0, selfDraws = 0, totalTurns = 0;
let totalPatterns = 0, totalGemPatterns = 0;
const t1 = Date.now();
for (let s = 0; s < SELF_GAMES; s++) {
  const g = new PlazaGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  let guard = 0;
  while (!g.isOver && guard++ < 400) {
    const m = AI.choose(g, rng);
    if (!m) break;
    const ev = g.play(m);
    for (let i = 0; i < ev.length; i++) {
      if (ev[i].type === 'pattern') {
        totalPatterns++;
        if (ev[i].gem) totalGemPatterns++;
      }
    }
  }
  totalTurns += g.turn;
  if (g.winner === 0) seat0Wins++;
  else if (g.winner === 1) seat1Wins++;
  else selfDraws++;
}
const elapsedSelf = Date.now() - t1;
const firstSeatRate = seat0Wins / SELF_GAMES;
const secondSeatRate = seat1Wins / SELF_GAMES;
const avgMsPerGame = elapsedSelf / SELF_GAMES;
const avgTurns = totalTurns / SELF_GAMES;
const gemRatio = totalPatterns > 0 ? (totalGemPatterns / totalPatterns) * 100 : 0;

check('AI vs AI 평균 속도 < 20ms/판', avgMsPerGame < 20, `${avgMsPerGame.toFixed(2)}ms/판 (평균 ${avgTurns.toFixed(1)}차례)`);
console.log(`  ℹ AI vs AI (${SELF_GAMES}판, ${elapsedSelf}ms, ${avgMsPerGame.toFixed(2)}ms/판): 선공 승률 ${(firstSeatRate * 100).toFixed(1)}% · 후공 ${(secondSeatRate * 100).toFixed(1)}% · 무승부 ${(selfDraws / SELF_GAMES * 100).toFixed(1)}% (${seat0Wins}승 ${seat1Wins}패 ${selfDraws}무)`);
console.log(`  ℹ 평균 완성 무늬: ${(totalPatterns / SELF_GAMES).toFixed(2)}개/판 (보석 무늬 비중 ${gemRatio.toFixed(1)}%)`);

const ok = fail === 0;
console.log(`PLAZA AI EVAL: ${ok ? 'PASS' : 'FAIL'} (vs random ${(winRate * 100).toFixed(1)}% over ${TOTAL_GAMES} games, AI-vs-AI 1st-seat ${(firstSeatRate * 100).toFixed(1)}% vs 2nd-seat ${(secondSeatRate * 100).toFixed(1)}%, ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
