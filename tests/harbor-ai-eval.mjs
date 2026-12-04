// 항구 상회 (Harbor Guilds) AI 검증:
// API 계약·숨은 정보 규칙(타인 hands/deck 미접근 Proxy + 변조 불변)·전술 픽스처·결정성·합법성·불변성·
// [기본 AI 1(좌석 회전) + 랜덤 2] 400판(AI 승률 >= 70%)·[랜덤 1(좌석 회전) + 기본 AI 2] 400판(랜덤 승률 <= 10%)·
// [기본 AI 3] 400판(좌석별 승률 보고 + 평균 속도 < 40ms/판)
// 실행: node tests/harbor-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../harbor/js/engine.js');
const AI = require('../harbor/js/ai.js');
const { HarborGame, CELLS, HAND, SHARES, SAFE, END_SIZE, NCO, TIER, LOOSE, price } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  b: g.board, s: g.size, h: g.hands, d: g.deck, m: g.money, sh: g.shares, bk: g.bank,
  c: g.current, ph: g.phase, t: g.turn, st: g.stuck, o: g.isOver, w: g.winners, z: g._rngState,
});

const moveKey = (m) => {
  if (!m) return '';
  if (m.type === 'place') return m.found === undefined ? `place:${m.tile}` : `place:${m.tile}:${m.found}`;
  if (m.type === 'buy') return `buy:${Array.isArray(m.counts) ? m.counts.join(',') : ''}`;
  return m.type;
};

const setup = (h0, h1 = [53, 52, 51, 50, 49], h2 = [48, 47, 46, 45, 44], deck = [40, 41, 42, 43]) => {
  const g = new HarborGame({ seed: 1 });
  g.board = Array(CELLS).fill(null);
  g.size = [0, 0, 0, 0, 0];
  g.hands = [h0.slice().sort((a, b) => a - b), h1.slice().sort((a, b) => a - b), h2.slice().sort((a, b) => a - b)];
  g.deck = deck.slice();
  g.money = [30, 30, 30];
  g.shares = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
  g.bank = [SHARES, SHARES, SHARES, SHARES, SHARES];
  g.current = 0;
  g.phase = 'place';
  g.turn = 0;
  g.stuck = 0;
  g.isOver = false;
  g.winners = [];
  return g;
};

const co = (g, k, cells) => {
  for (const i of cells) g.board[i] = k;
  g.size[k] = cells.length;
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

console.log('=== 항구 상회 AI 검증 ===');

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

// 2. 숨은 정보 규칙(HIDDEN INFO RULE): place·buy 두 단계 모두에서 타인 hands/deck 미접근 엄격 검증
{
  let cheatViolation = null;
  let invarianceOk = true;

  for (let seed = 10; seed < 16; seed++) {
    const g = new HarborGame({ seed });
    const r = mulberry32(seed * 13 + 5);
    // 중반 판면까지 진행해 place/buy 양쪽 모두 점검
    for (let step = 0; step < 18 && !g.isOver; step++) {
      const ms = g.legalMoves();
      g.play(ms[Math.floor(r() * ms.length)]);
    }
    for (let phaseTry = 0; phaseTry < 2 && !g.isOver; phaseTry++) {
      const me = g.current;
      const handsProxy = new Proxy(g.hands, {
        get(target, prop, receiver) {
          if (typeof prop === 'string' && /^\d+$/.test(prop) && Number(prop) !== me) {
            cheatViolation = `hands[${prop}] accessed by seat ${me} in ${g.phase}`;
            throw new Error(cheatViolation);
          }
          return Reflect.get(target, prop, receiver);
        },
      });
      const gameProxy = new Proxy(g, {
        get(target, prop, receiver) {
          if (prop === 'deck' || prop === '_rngState') {
            cheatViolation = `${String(prop)} accessed by seat ${me} in ${g.phase}`;
            throw new Error(cheatViolation);
          }
          if (prop === 'hands') return handsProxy;
          const val = Reflect.get(target, prop, receiver);
          return typeof val === 'function' ? val.bind(target) : val;
        },
      });

      let mProxy = null;
      try {
        mProxy = AI.choose(gameProxy, mulberry32(777 + seed + phaseTry));
      } catch (e) {
        cheatViolation = e.message;
      }

      // 상대 손패와 덱 순서를 완전히 뒤섞어도 같은 수 선택 확인
      const gAlt = g.clone();
      const oppPool = [];
      for (let p = 0; p < 3; p++) if (p !== me) oppPool.push(...gAlt.hands[p]);
      oppPool.push(...gAlt.deck);
      oppPool.reverse();
      let idx = 0;
      for (let p = 0; p < 3; p++) {
        if (p === me) continue;
        const len = gAlt.hands[p].length;
        gAlt.hands[p] = oppPool.slice(idx, idx + len).sort((a, b) => a - b);
        idx += len;
      }
      gAlt.deck = oppPool.slice(idx);

      const m1 = AI.choose(g, mulberry32(777 + seed + phaseTry));
      const m2 = AI.choose(gAlt, mulberry32(777 + seed + phaseTry));
      if (!mProxy || moveKey(m1) !== moveKey(m2) || moveKey(m1) !== moveKey(mProxy)) {
        invarianceOk = false;
      }

      const ms = g.legalMoves();
      g.play(ms[0]);
    }
  }
  check('숨은 정보 규칙 (place/buy 단계 타인 hands·deck 미접근 + 변조 불변)', cheatViolation === null && invarianceOk,
    cheatViolation || 'Proxy 차단 + 상대 손패/덱 섞기 불변 통과');
}

// 3. 전술 픽스처
// 3a. 유리한 흡수(사라지는 상회 1위 보너스 획득)를 놓치지 않고 선택
{
  const g = setup([3, 35, 38, 41, 44]);
  co(g, 0, [0, 1, 2, 9, 10]); // 크기 5 (생존)
  co(g, 2, [4, 5, 13, 14]);   // 크기 4, 등급 1 -> 값 5, 1위 보너스 50 (독점 시 75!)
  g.shares = [[0, 0, 4, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 0, 0]];
  g.bank[2] = 5;
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  check('place 픽스처: 내 1위 보너스(50)를 주는 흡수 타일(3) 선택', m && m.type === 'place' && m.tile === 3, moveKey(m));
  check('place 픽스처에서 game 상태 불변', snap(g) === before);
}

// 3b. 상대에게만 큰 보너스를 퍼주는 흡수는 회피
{
  const g = setup([3, 35, 38, 41, 44]);
  co(g, 0, [0, 1, 2, 9, 10]); // 크기 5 (생존)
  co(g, 4, [4, 5, 13, 14]);   // 크기 4, 등급 2 -> 값 6, 상대 1위 독점 보너스 90!
  g.shares = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 4], [0, 0, 0, 0, 0]];
  g.bank[4] = 6;
  const m = AI.choose(g, mulberry32(2));
  check('place 픽스처: 상대 독점 보너스(90)를 퍼주는 흡수 타일(3) 회피', m && m.type === 'place' && m.tile !== 3, moveKey(m));
}

// 3c. 자금이 넉넉할 때 새 상회 설립 시 고등급 상회(진주:4) 선택
{
  const g = setup([2, 35, 38, 41, 44]);
  g.board[1] = LOOSE;
  g.money = [40, 30, 30];
  const m = AI.choose(g, mulberry32(3));
  check('place 픽스처: 현금 충분 시 고등급 상회(tier 2, k=4) 설립 선택', m && m.type === 'place' && m.tile === 2 && m.found === 4, moveKey(m));
}

// 3d. buy 픽스처: 종료 직전(25+ 도달) 정확한 승리를 만드는 매수 선택
{
  const g = setup([35, 38, 41, 44]);
  // 상회 0이 이미 25칸(종료 조건), 값 = 8, 1위 보너스 80, 2위 보너스 40
  co(g, 0, Array.from({ length: 25 }, (_, i) => i));
  g.phase = 'buy';
  g.money = [30, 30, 30];
  g.shares = [[2, 0, 0, 0, 0], [3, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
  g.bank[0] = 5;
  // 2장 사면 4 vs 3으로 1위 역전(보너스 80 + 지분 32 - 비용 16 = 126 vs 상대 30+40+24=94 -> 승리!)
  const before = snap(g);
  const m = AI.choose(g, mulberry32(4));
  check('buy 픽스처: 게임 끝 직전 1위 역전(2장+ 매수) 선택', m && m.type === 'buy' && m.counts[0] >= 2, moveKey(m));
  check('buy 픽스처에서 game 상태 불변', snap(g) === before);
}

// 3e. buy 픽스처: 이미 안전하고 1·2위가 확정된 상회에 돈 낭비하지 않음
{
  const g = setup([35, 38, 41, 44]);
  co(g, 0, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); // 안전 (11칸, 값 7)
  co(g, 1, [20, 21]);                           // 소형 (2칸, 값 2)
  g.phase = 'buy';
  g.money = [20, 20, 20];
  // 상회 0은 상대 1이 5장, 상대 2가 4장, 은행 1장 -> 내가 사도 3위(보너스 0)
  g.shares = [[0, 0, 0, 0, 0], [5, 0, 0, 0, 0], [4, 0, 0, 0, 0]];
  g.bank = [1, 10, 10, 10, 10];
  const m = AI.choose(g, mulberry32(5));
  check('buy 픽스처: 3위 확정 안전 상회(k=0) 회피 및 유망 상회(k=1) 매수',
    m && m.type === 'buy' && m.counts[0] === 0 && m.counts[1] >= 1, moveKey(m));
}

// 3f. 결정성 (같은 상태 + 같은 RNG → 같은 수)
{
  const g = new HarborGame({ seed: 42 });
  const r = mulberry32(42);
  for (let k = 0; k < 14 && !g.isOver; k++) {
    const ms = g.legalMoves();
    g.play(ms[Math.floor(r() * ms.length)]);
  }
  const m1 = AI.choose(g, mulberry32(99));
  const m2 = AI.choose(g, mulberry32(99));
  check('결정성 (같은 상태·RNG → 같은 수)', moveKey(m1) === moveKey(m2), moveKey(m1));
}

// 4. [기본 AI 1(좌석 회전) + 랜덤 2] 400판 — AI 승률 >= 70% + 합법성·불변성
const GAMES_1AI = 400;
let aiWinsIn2R = 0, aiSoloWinsIn2R = 0, tiesIn2R = 0;
let illegal = 0, mutated = 0, movesChecked = 0;
let aiMoney1v2 = 0, randMoney1v2 = 0;
const t0 = Date.now();

for (let s = 0; s < GAMES_1AI; s++) {
  const aiSeat = s % 3;
  const g = new HarborGame({ seed: 10000 + s });
  const aiRng = mulberry32(s * 31 + 7);
  const randRng = mulberry32(s * 97 + 13);
  let guard = 0;
  while (!g.isOver && guard++ < 500) {
    const p = g.current;
    let move;
    if (p === aiSeat) {
      const before = s < 30 ? snap(g) : null;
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
      move = legal[Math.floor(randRng() * legal.length)];
    }
    g.play(move);
  }
  if (g.winners.includes(aiSeat)) {
    aiWinsIn2R += 1 / g.winners.length;
    if (g.winners.length === 1) aiSoloWinsIn2R++;
    else tiesIn2R++;
  }
  aiMoney1v2 += g.money[aiSeat];
  for (let p = 0; p < 3; p++) if (p !== aiSeat) randMoney1v2 += g.money[p] / 2;
}
const elapsed1AI = Date.now() - t0;
const aiRateIn2R = aiWinsIn2R / GAMES_1AI;

check('합법 수만 선택 (place·buy 전 단계)', illegal === 0, `${movesChecked}수 검사, 불법 ${illegal}건`);
check('game 상태 불변 (변이 없음)', mutated === 0, `변이 ${mutated}건`);
check(`[기본 AI 1 + 랜덤 2] 기본 AI 승률 >= 70% (${GAMES_1AI}판, 좌석 회전)`, aiRateIn2R >= 0.70,
  `AI ${(aiRateIn2R * 100).toFixed(2)}% (단독 ${aiSoloWinsIn2R}, 공동 ${tiesIn2R} | 평균 돈 AI ${(aiMoney1v2 / GAMES_1AI).toFixed(1)} vs 랜덤 ${(randMoney1v2 / GAMES_1AI).toFixed(1)}, ${elapsed1AI}ms)`);

// 5. [랜덤 1(좌석 회전) + 기본 AI 2] 400판 — 랜덤 승률 <= 10%
const GAMES_1R = 400;
let randWinsIn2AI = 0, randAnyWinsIn2AI = 0;
let randMoneyIn2AI = 0, aiMoneyIn2AI = 0;
const t1 = Date.now();

for (let s = 0; s < GAMES_1R; s++) {
  const randSeat = s % 3;
  const g = new HarborGame({ seed: 30000 + s });
  const aiRng = mulberry32(s * 43 + 11);
  const randRng = mulberry32(s * 71 + 19);
  let guard = 0;
  while (!g.isOver && guard++ < 500) {
    const p = g.current;
    let move;
    if (p === randSeat) {
      const legal = g.legalMoves();
      move = legal[Math.floor(randRng() * legal.length)];
    } else {
      move = AI.choose(g, aiRng);
    }
    g.play(move);
  }
  if (g.winners.includes(randSeat)) {
    randWinsIn2AI += 1 / g.winners.length;
    randAnyWinsIn2AI++;
  }
  randMoneyIn2AI += g.money[randSeat];
  for (let p = 0; p < 3; p++) if (p !== randSeat) aiMoneyIn2AI += g.money[p] / 2;
}
const elapsed1R = Date.now() - t1;
const randRateIn2AI = randWinsIn2AI / GAMES_1R;

check(`[랜덤 1 + 기본 AI 2] 랜덤 승률 <= 10% (${GAMES_1R}판, 좌석 회전)`, randRateIn2AI <= 0.10,
  `랜덤 ${(randRateIn2AI * 100).toFixed(2)}% (공동포함 ${randAnyWinsIn2AI}판 | 평균 돈 랜덤 ${(randMoneyIn2AI / GAMES_1R).toFixed(1)} vs AI ${(aiMoneyIn2AI / GAMES_1R).toFixed(1)}, ${elapsed1R}ms)`);

// 6. [기본 AI 3] 400판 — 좌석별 승률 보고 + 평균 속도 < 40ms/판
const GAMES_3AI = 400;
const seatWins = [0, 0, 0];
let ties3AI = 0, totalMoney3AI = 0, totalTurns3AI = 0;
const t2 = Date.now();

for (let s = 0; s < GAMES_3AI; s++) {
  const g = new HarborGame({ seed: 50000 + s });
  const rng = mulberry32(s * 17 + 3);
  let guard = 0;
  while (!g.isOver && guard++ < 500) {
    const m = AI.choose(g, rng);
    if (!m) break;
    g.play(m);
  }
  if (g.winners.length > 1) ties3AI++;
  for (const w of g.winners) seatWins[w] += 1 / g.winners.length;
  for (let p = 0; p < 3; p++) totalMoney3AI += g.money[p];
  totalTurns3AI += g.turn;
}
const elapsed3AI = Date.now() - t2;
const avgMsPerGame = elapsed3AI / GAMES_3AI;
const seatRates = seatWins.map((w) => w / GAMES_3AI);
const maxSeatRate = Math.max(...seatRates);

check('기본 AI 3명 평균 속도 < 40ms/판', avgMsPerGame < 40,
  `${avgMsPerGame.toFixed(2)}ms/판 (${elapsed3AI}ms / ${GAMES_3AI}판)`);
check('기본 AI 3명 좌석별 승률 편중 점검 (최대 좌석 <= 45%, 기준 33.3%)', maxSeatRate <= 0.45,
  `좌석 0/1/2: ${seatRates.map((r) => (r * 100).toFixed(1) + '%').join(' / ')} (공동승 ${ties3AI}판, 평균 ${(totalTurns3AI / GAMES_3AI).toFixed(1)}차례, 평균 돈 ${(totalMoney3AI / (GAMES_3AI * 3)).toFixed(1)})`);

const ok = fail === 0;
console.log(`HARBOR AI EVAL: ${ok ? 'PASS' : 'FAIL'} (1AI-vs-2rand ${(aiRateIn2R * 100).toFixed(1)}%, 1rand-vs-2AI ${(randRateIn2AI * 100).toFixed(1)}%, 3AI seats [${seatRates.map((r) => (r * 100).toFixed(1) + '%').join(',')}], ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
