// 밀물 썰물 AI 검증: API 계약·숨은 정보 규칙(타인 손패/덱 내용 미접근)·전술 픽스처·불변성·
// [기본 AI 2명] 400판 vs [무작위 2명(균등 legalMoves)] 400판 비교(평균 남은 카드·완벽 승률·속도)
// 실행: node tests/tide-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../tide/js/engine.js');
const AI = require('../tide/js/ai.js');
const { TideGame, LOW, HIGH, HAND, PILES } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  p: g.piles, h: g.hist, d: g.deck, k: g.hands, c: g.current,
  n: g.played, m: g.marks, t: g.turn, x: g.isOver, w: g.won, l: g.left, z: g._rngState,
});

const moveKey = (m) => {
  if (!m) return '';
  if (m.type === 'play') return `play:${m.card}@${m.pile}`;
  if (m.type === 'end') return `end:${m.mark}`;
  return m.type;
};

const setup = (h0, h1, deck, piles = [1, 1, 80, 80], opts = {}) => {
  const g = new TideGame({ seed: 1 });
  g.hands = [h0.slice().sort((a, b) => a - b), h1.slice().sort((a, b) => a - b)];
  g.deck = deck.slice();
  g.piles = piles.slice();
  g.hist = opts.hist ? opts.hist.map((a) => a.slice()) : [[], [], [], []];
  g.marks = opts.marks ? opts.marks.slice() : [null, null];
  g.current = opts.current ?? 0;
  g.played = opts.played ?? 0;
  g.turn = opts.turn ?? 0;
  g.left = g.hands[0].length + g.hands[1].length + g.deck.length;
  g.isOver = false;
  g.won = false;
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

console.log('=== 밀물 썰물 AI 검증 ===');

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

// 2. 숨은 정보 규칙(HIDDEN INFO RULE): 타인 손패 내용 및 deck 내용물 미접근 엄격 검증
{
  let cheatViolation = null;
  let invarianceOk = true;

  for (let seat = 0; seat < 2; seat++) {
    const g = new TideGame({ seed: 55 + seat });
    if (seat === 1) {
      // 좌석 0이 한 차례 진행해 좌석 1 차례로 만든다
      g.play(AI.choose(g, mulberry32(10)));
      g.play(AI.choose(g, mulberry32(11)));
      g.play({ type: 'end', mark: 0 });
    }
    const me = g.current;
    const other = 1 - me;

    // 타인 손패는 length 외 어떤 접근도 차단, deck도 length 외 모든 내용물 접근 차단
    const makeLengthOnlyProxy = (arr, label) => new Proxy(arr, {
      get(target, prop, receiver) {
        if (prop === 'length') return target.length;
        cheatViolation = `${label}.${String(prop)} accessed by seat ${me}`;
        throw new Error(cheatViolation);
      },
    });
    const handsProxy = new Proxy(g.hands, {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && /^\d+$/.test(prop) && Number(prop) === other) {
          return makeLengthOnlyProxy(target[other], `hands[${other}]`);
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const deckProxy = makeLengthOnlyProxy(g.deck, 'deck');
    const gameProxy = new Proxy(g, {
      get(target, prop, receiver) {
        if (prop === 'hands') return handsProxy;
        if (prop === 'deck') return deckProxy;
        const val = Reflect.get(target, prop, receiver);
        return typeof val === 'function' ? val.bind(target) : val;
      },
    });

    let mProxy = null;
    try {
      mProxy = AI.choose(gameProxy, mulberry32(300 + seat));
    } catch (e) {
      cheatViolation = e.message;
    }

    // 타인 손패와 deck 내용물을 뒤섞어도(길이는 동일) 완전히 같은 수를 고르는지 교차 검증
    const gAlt = g.clone();
    const pool = [...gAlt.hands[other], ...gAlt.deck].reverse();
    gAlt.hands[other] = pool.slice(0, gAlt.hands[other].length).sort((a, b) => a - b);
    gAlt.deck = pool.slice(gAlt.hands[other].length);
    const m1 = AI.choose(g, mulberry32(300 + seat));
    const m2 = AI.choose(gAlt, mulberry32(300 + seat));
    if (!mProxy || moveKey(m1) !== moveKey(m2) || moveKey(m1) !== moveKey(mProxy)) {
      invarianceOk = false;
    }
  }
  check('숨은 정보 규칙 (타인 손패 내용·deck 내용 접근 금지)', cheatViolation === null && invarianceOk,
    cheatViolation || 'Proxy 차단 + 내용 변조 불변 통과');
}

// 3. 전술 픽스처
// 3a. 딱 10 되감기 최우선 (밀물 -10, 썰물 +10) + 상태 불변
{
  const g = setup([25, 37, 45, 52, 60, 70], [2, 3, 4, 5, 6, 7], [10, 11, 12, 13], [35, 10, 75, 78], { played: 1 });
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  check('밀물 딱 -10 되감기(35 → 25) 우선 선택', m && m.type === 'play' && m.card === 25 && m.pile === 0, moveKey(m));
  check('픽스처 호출 후 game 상태 불변', snap(g) === before);
}
{
  const g = setup([12, 22, 35, 42, 58, 60], [2, 3, 4, 5, 6, 7], [10, 11, 12, 13], [30, 10, 50, 78], { played: 1 });
  const m = AI.choose(g, mulberry32(2));
  check('썰물 딱 +10 되감기(50 → 60) 우선 선택', m && m.type === 'play' && m.card === 60 && m.pile === 2, moveKey(m));
}

// 3b. 2장 되감기 콤보 발견 (25 → 32 → 22 = 순 -3)
{
  const g = setup([22, 32, 46, 54, 62, 68], [2, 3, 4, 5, 6, 7], [10, 11, 12, 13], [25, 10, 79, 78], { played: 0 });
  const m = AI.choose(g, mulberry32(3));
  check('2장 되감기 콤보(25 → 32 → 22) 첫 수 32 선택', m && m.type === 'play' && m.card === 32 && m.pile === 0, moveKey(m));
}

// 3c. 1장 내고 2번째 카드가 막혀 즉시 패배하는 수 회피
{
  // 줄 [60, 78, 15, 15]. 손패 [30, 31, 32, 33, 61, 65]. (30..33은 어느 줄에도 불가)
  // 65를 줄0에 먼저 내면 61이 막혀 즉시 패배! 반드시 61을 줄0에 먼저 내야 65를 줄0에 이어 낼 수 있다.
  const g = setup([30, 31, 32, 33, 61, 65], [2, 3, 4, 5, 6, 7], [10, 11, 12, 13], [60, 78, 15, 15], { played: 0 });
  const m = AI.choose(g, mulberry32(4));
  check('1장 내고 막힘 패배 회피 (65 대신 61을 먼저 0번 줄에 냄)', m && m.type === 'play' && m.card === 61 && m.pile === 0, moveKey(m));
}

// 3d. 동료 부탁 표시 존중 (표시된 줄에 큰 점프 회피)
{
  // 좌석 1 차례: 밀물 0번(끝 20, 동료 좌석0 표시) vs 밀물 1번(끝 19, 표시 없음). 32를 낼 때 표시 없는 1번 줄 선택
  const g = setup([2, 3, 4, 5, 6, 7], [32, 45, 50, 55, 60, 65], [10, 11, 12, 13], [20, 19, 30, 28], {
    current: 1, played: 1, marks: [0, null],
  });
  const m = AI.choose(g, mulberry32(5));
  check('동료 부탁 표시(줄 0) 존중해 표시 없는 줄 1 선택', m && m.type === 'play' && m.pile === 1, moveKey(m));
}

// 3e. 추가 카드 규율: 최소 장수 달성 후 간격 1이면 계속 내고, 큰 간격만 남으면 차례 끝
{
  const gNear = setup([21, 50, 55, 60], [2, 3, 4, 5, 6, 7], [10, 11, 12, 13], [20, 10, 70, 75], { played: 2 });
  const mNear = AI.choose(gNear, mulberry32(6));
  check('최소 달성 후 간격 1(20 → 21) 추가 내기', mNear && mNear.type === 'play' && mNear.card === 21 && mNear.pile === 0, moveKey(mNear));

  const gFar = setup([35, 42, 48, 52], [2, 3, 4, 5, 6, 7], [10, 11, 12, 13], [20, 10, 70, 75], { played: 2 });
  const mFar = AI.choose(gFar, mulberry32(7));
  check('최소 달성 후 큰 간격(>=15)만 남으면 차례 끝', mFar && mFar.type === 'end', moveKey(mFar));
}

// 3f. 차례 끝 부탁 표시: 가장 가까운 다음 카드가 있는 줄에 표시 / 무관해진 표시는 clear
{
  // 썰물 3번(끝 70)에 65(간격 5: 추가 내기는 안 하지만 다음 차례를 위해 부탁 표시할 만한 거리) 보유 → 차례 끝에 mark: 3
  const gMark = setup([40, 45, 50, 65], [2, 3, 4, 5, 6, 7], [10, 11, 12, 13], [15, 10, 79, 70], { played: 2, marks: [null, null] });
  const mMark = AI.choose(gMark, mulberry32(8));
  check('차례 끝 시 가장 가까운 줄(줄 3, 70→65)에 부탁 표시', mMark && mMark.type === 'end' && mMark.mark === 3, moveKey(mMark));

  // 기존에 줄 0을 표시해 뒀는데 이제 모든 카드가 멀어짐 → mark: 'clear'
  const gClear = setup([40, 42, 45, 48], [2, 3, 4, 5, 6, 7], [10, 11, 12, 13], [15, 10, 75, 78], { played: 2, marks: [0, null] });
  const mClear = AI.choose(gClear, mulberry32(9));
  check('더 이상 가까운 줄이 없으면 기존 표시 clear', mClear && mClear.type === 'end' && mClear.mark === 'clear', moveKey(mClear));
}

// 3g. 결정성 (같은 상태 + 같은 RNG → 같은 수)
{
  const g = new TideGame({ seed: 42 });
  for (let k = 0; k < 5 && !g.isOver; k++) {
    const ms = g.legalMoves();
    g.play(ms[(k * 5) % ms.length]);
  }
  const m1 = AI.choose(g, mulberry32(99));
  const m2 = AI.choose(g, mulberry32(99));
  check('결정성 (같은 상태·RNG → 같은 수)', moveKey(m1) === moveKey(m2), moveKey(m1));
}

// 4. 400판 대국 비교: (a) 기본 AI 2명 vs (b) 무작위 2명(균등 legalMoves)
const GAMES = 400;

function runTeam(mode) {
  let wins = 0, leftSum = 0, starsSum = 0, rewinds = 0, marksSet = 0;
  let illegal = 0, mutated = 0, movesChecked = 0;
  const t0 = Date.now();

  for (let s = 0; s < GAMES; s++) {
    const g = new TideGame({ seed: 20000 + s });
    const rng = mulberry32(s * 67 + (mode === 'ai' ? 11 : 29));
    let guard = 0;
    while (!g.isOver && guard++ < 600) {
      let mv;
      if (mode === 'ai') {
        const before = s < 25 ? snap(g) : null;
        mv = AI.choose(g, rng);
        movesChecked++;
        if (before !== null && snap(g) !== before) mutated++;
        const legal = g.legalMoves();
        const k = moveKey(mv);
        if (!mv || !legal.some((x) => moveKey(x) === k)) {
          illegal++;
          mv = legal[0];
        }
      } else {
        const legal = g.legalMoves();
        mv = legal[Math.floor(rng() * legal.length)];
      }
      if (mv.type === 'end' && typeof mv.mark === 'number') marksSet++;
      const ev = g.play(mv);
      for (const e of ev) {
        if (e.type === 'play' && e.back) rewinds++;
      }
    }
    if (g.won) wins++;
    leftSum += g.left;
    starsSum += g.stars();
  }

  const elapsedMs = Date.now() - t0;
  return {
    wins,
    winRate: wins / GAMES,
    avgLeft: leftSum / GAMES,
    avgStars: starsSum / GAMES,
    avgRewinds: rewinds / GAMES,
    avgMarks: marksSet / GAMES,
    illegal,
    mutated,
    movesChecked,
    elapsedMs,
    msPerGame: elapsedMs / GAMES,
  };
}

const aiRes = runTeam('ai');
const randRes = runTeam('random');

check('합법 수만 선택', aiRes.illegal === 0, `${aiRes.movesChecked}수 검사, 불법 ${aiRes.illegal}건`);
check('game 상태 불변 (변이 없음)', aiRes.mutated === 0, `변이 ${aiRes.mutated}건`);
check('기본 AI 속도 < 20ms/판', aiRes.msPerGame < 20, `${aiRes.msPerGame.toFixed(2)}ms/판 (${aiRes.elapsedMs}ms / ${GAMES}판)`);
check(`기본 AI 평균 남은 카드가 무작위보다 확실히 적음 (${GAMES}판)`,
  aiRes.avgLeft < randRes.avgLeft * 0.45 && aiRes.avgLeft < 20,
  `AI ${aiRes.avgLeft.toFixed(2)}장 vs 무작위 ${randRes.avgLeft.toFixed(2)}장`);
check(`기본 AI 완벽 승률이 무작위보다 높음 (${GAMES}판)`,
  aiRes.winRate > randRes.winRate && aiRes.wins >= 10,
  `AI ${(aiRes.winRate * 100).toFixed(1)}% (${aiRes.wins}/${GAMES}) vs 무작위 ${(randRes.winRate * 100).toFixed(1)}% (${randRes.wins}/${GAMES})`);

console.log(`  ℹ 기본 AI 2명 (${GAMES}판): 평균 남은 카드 ${aiRes.avgLeft.toFixed(2)}장, 완벽 승리 ${aiRes.wins}판 (${(aiRes.winRate * 100).toFixed(1)}%), 평균 별점 ${aiRes.avgStars.toFixed(2)}★, 평균 되감기 ${aiRes.avgRewinds.toFixed(2)}회, 부탁 표시 ${aiRes.avgMarks.toFixed(2)}회`);
console.log(`  ℹ 무작위 2명 (${GAMES}판): 평균 남은 카드 ${randRes.avgLeft.toFixed(2)}장, 완벽 승리 ${randRes.wins}판 (${(randRes.winRate * 100).toFixed(1)}%), 평균 별점 ${randRes.avgStars.toFixed(2)}★`);

const ok = fail === 0;
console.log(`TIDE AI EVAL: ${ok ? 'PASS' : 'FAIL'} (AI avgLeft ${aiRes.avgLeft.toFixed(2)} win ${(aiRes.winRate * 100).toFixed(1)}% vs rand avgLeft ${randRes.avgLeft.toFixed(2)} win ${(randRes.winRate * 100).toFixed(1)}%, ${aiRes.msPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
