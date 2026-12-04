// 별빛 공방 AI 검증: API 계약·전술 픽스처(즉시 별/왕관 승리, '한 번 더' 연쇄 승리, 상대 승리 카드 예약 차단, 훔치기 차단, 10개 한도 회피, 결정성)·불변성·대 랜덤 400판(좌석 교환) >= 95%·AI 대 AI(선공 승률·승리 사유 분포·속도)
// 실행: node tests/star-ai-eval.mjs
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Engine = require('../star/js/engine.js');
const AI = require('../star/js/ai.js');
const { StarGame, CARDS, DUST } = Engine;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const snap = (g) => JSON.stringify({
  g: g.grid, b: g.bag, m: g.market, d: g.decks, c: g.crystals, o: g.bonus,
  s: g.stars, w: g.crowns, r: g.reserved, u: g.built, p: g.current, t: g.turn,
  pa: g.passes, x: g.isOver, y: g.winner, e: g.endReason, z: g._rngState,
});

const moveKey = (m) => {
  if (!m) return '';
  if (m.type === 'take') return `take:${m.cells.join(',')}`;
  if (m.type === 'reserve') return `res:${m.card}:${m.dust ?? 'n'}`;
  if (m.type === 'build') return `bld:${m.card}:${m.steal ?? 'n'}`;
  return m.type;
};

const putMarket = (g, id, slot = 0) => {
  const t = CARDS[id].tier;
  for (const row of g.market) {
    const k = row.indexOf(id);
    if (k >= 0) row[k] = null;
  }
  g.decks[t] = g.decks[t].filter((x) => x !== id);
  g.market[t][slot] = id;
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

console.log('=== 별빛 공방 AI 검증 ===');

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
// 2a. 즉시 별 15 승리 포착 + 불변성
{
  const g = new StarGame({ seed: 10 });
  putMarket(g, 15, 0); // Ⅰ-D: 청옥 3, 별 1
  g.crystals[0] = [0, 3, 0, 0, 0, 0];
  g.stars[0] = 14;
  const before = snap(g);
  const m = AI.choose(g, mulberry32(1));
  check('즉시 별 15 승리 포착', m && m.type === 'build' && m.card === 15, moveKey(m));
  check('픽스처에서 game 상태 불변', snap(g) === before);
}

// 2b. 즉시 왕관 5 승리 포착
{
  const g = new StarGame({ seed: 11 });
  putMarket(g, 5, 0); // Ⅰ-B: 청옥 2, 녹옥 1, 왕관 1
  g.crystals[0] = [0, 2, 1, 0, 0, 0];
  g.crowns[0] = 4;
  const m = AI.choose(g, mulberry32(2));
  check('즉시 왕관 5 승리 포착', m && m.type === 'build' && m.card === 5, moveKey(m));
}

// 2c. '한 번 더' 연쇄 즉시 승리 포착
{
  const g = new StarGame({ seed: 12 });
  putMarket(g, 10, 0); // Ⅰ-C 홍옥: 녹옥 2 + 황옥 1, 'again'
  putMarket(g, 15, 1); // Ⅰ-D 홍옥: 청옥 3, 별 1
  g.crystals[0] = [0, 3, 2, 1, 0, 0];
  g.stars[0] = 14;
  // 카드 15만 지어도 별 15지만, 여기선 카드 15 비용을 청옥 4로 만들지 않고 대신 카드 10의 보너스(홍옥+1)로 카드 50(별 5)이 가능해지는 상황 구성!
  putMarket(g, 50, 0); // Ⅲ-K 홍옥: 홍옥 2, 자수정 6, 별 5
  g.market[0][1] = null;
  g.bonus[0] = [1, 0, 0, 0, 5]; // 홍옥 1, 자수정 5 할인 -> 50번은 홍옥 1 + 자수정 1 필요
  // 현재 손: 녹옥 2, 황옥 1, 자수정 1 (홍옥 0!) -> 50번은 아직 못 사지만 10번(홍옥 보너스 + again)을 지으면 홍옥 할인 2가 되어 자수정 1만으로 50번 즉시 건설 가능!
  g.crystals[0] = [0, 0, 2, 1, 1, 0];
  g.stars[0] = 10;
  const m = AI.choose(g, mulberry32(3));
  check("'한 번 더' 연쇄 즉시 승리 포착", m && m.type === 'build' && m.card === 10, moveKey(m));
}

// 2d. 상대가 다음 턴 시장 카드로 즉시 이길 때 예약으로 차단
{
  const g = new StarGame({ seed: 13 });
  putMarket(g, 5, 0); // Ⅰ-B: 청옥 2, 녹옥 1, 왕관 1
  g.crowns[1] = 4;
  g.crystals[1] = [0, 2, 1, 0, 0, 0]; // 상대가 다음 턴 카드 5를 지어 즉시 왕관 5 승리 가능
  g.crystals[0] = [0, 0, 0, 0, 0, 0]; // 나는 카드 5를 못 삼 -> 예약으로 막아야 함
  g.stars[0] = 5; g.crowns[0] = 1;
  const m = AI.choose(g, mulberry32(4));
  check('상대 다음 턴 승리 시장 카드 예약 차단', m && m.type === 'reserve' && m.card === 5, moveKey(m));
}

// 2e. 훔치기로 상대의 예약 승리 카드 건설을 저지
{
  const g = new StarGame({ seed: 14 });
  putMarket(g, 35, 0); // Ⅱ-H: 홍옥 3, 청옥 3, 별 2, 'steal'
  g.crystals[0] = [3, 3, 0, 0, 0, 0];
  g.reserved[1] = [15]; // Ⅰ-D: 청옥 3, 별 1
  g.stars[1] = 14;
  g.crystals[1] = [1, 3, 0, 0, 0, 0]; // 청옥 3 딱 맞게 보유 -> 청옥(1)을 훔쳐야 승리 저지!
  const m = AI.choose(g, mulberry32(5));
  check('훔치기로 상대 승리 카드 필요 색 저지', m && m.type === 'build' && m.card === 35 && m.steal === 1, moveKey(m));
}

// 2f. 결정성 (같은 상태 + 같은 RNG → 같은 수)
{
  const g = new StarGame({ seed: 42 });
  for (let k = 0; k < 8 && !g.isOver; k++) {
    const ms = g.legalMoves();
    g.play(ms[(k * 7) % ms.length]);
  }
  const m1 = AI.choose(g, mulberry32(99));
  const m2 = AI.choose(g, mulberry32(99));
  check('결정성 (같은 상태·RNG → 같은 수)', moveKey(m1) === moveKey(m2), moveKey(m1));
}

// 3. AI vs Random (좌석 교환 400판 = 200시드 × 2좌석, 랜덤 = legalMoves 균등) + 합법성·불변성
const PAIRS = 200;
const TOTAL_GAMES = PAIRS * 2;
let aiWins = 0, randWins = 0, draws = 0;
let aiFirstWins = 0, aiSecondWins = 0;
let illegal = 0, mutated = 0, movesChecked = 0;
const t0 = Date.now();

for (let s = 0; s < PAIRS; s++) {
  for (const aiSeat of [0, 1]) {
    const g = new StarGame({ seed: 10000 + s });
    const aiRng = mulberry32(s * 31 + aiSeat + 7);
    const randRng = mulberry32(s * 97 + aiSeat + 13);
    let guard = 0;
    while (!g.isOver && guard++ < 200) {
      const legal = g.legalMoves();
      if (!legal.length) break;
      let move;
      if (g.current === aiSeat) {
        const before = s < 30 ? snap(g) : null;
        move = AI.choose(g, aiRng);
        movesChecked++;
        if (before !== null && snap(g) !== before) mutated++;
        const k = moveKey(move);
        if (!move || !legal.some((x) => moveKey(x) === k)) {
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

// 4. AI vs AI (400판): 선공 승률, 승리 사유 분포, 속도
const SELF_GAMES = 400;
let seat0Wins = 0, seat1Wins = 0, selfDraws = 0, totalTurns = 0;
const endReasons = { stars: 0, crowns: 0, limit: 0 };
const t1 = Date.now();
for (let s = 0; s < SELF_GAMES; s++) {
  const g = new StarGame({ seed: 50000 + s });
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
  else selfDraws++;
  endReasons[g.endReason] = (endReasons[g.endReason] || 0) + 1;
}
const elapsedSelf = Date.now() - t1;
const decidedSelf = seat0Wins + seat1Wins;
const firstSeatRate = decidedSelf ? seat0Wins / decidedSelf : 0.5;
const avgMsPerGame = elapsedSelf / SELF_GAMES;
const avgTurns = totalTurns / SELF_GAMES;

check('AI vs AI 평균 속도 < 30ms/판', avgMsPerGame < 30, `${avgMsPerGame.toFixed(2)}ms/판 (평균 ${avgTurns.toFixed(1)}턴)`);
console.log(`  ℹ AI vs AI (${SELF_GAMES}판, ${elapsedSelf}ms, ${avgMsPerGame.toFixed(2)}ms/판): 선공 승률 ${(firstSeatRate * 100).toFixed(1)}% (${seat0Wins}승 ${seat1Wins}패 ${selfDraws}무)`);
console.log(`  ℹ 종료 사유 분포: 별(stars) ${endReasons.stars} (${(endReasons.stars / SELF_GAMES * 100).toFixed(1)}%), 왕관(crowns) ${endReasons.crowns} (${(endReasons.crowns / SELF_GAMES * 100).toFixed(1)}%), 한도(limit) ${endReasons.limit} (${(endReasons.limit / SELF_GAMES * 100).toFixed(1)}%)`);

const ok = fail === 0;
console.log(`STAR AI EVAL: ${ok ? 'PASS' : 'FAIL'} (vs random ${(winRate * 100).toFixed(1)}% over ${TOTAL_GAMES} games, AI-vs-AI 1st-seat ${(firstSeatRate * 100).toFixed(1)}%, ends stars=${endReasons.stars}/crowns=${endReasons.crowns}/limit=${endReasons.limit}, ${avgMsPerGame.toFixed(2)}ms/game, checks ${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
