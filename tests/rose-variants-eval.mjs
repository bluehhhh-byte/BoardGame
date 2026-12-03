// Rose King(장미전쟁) 변형(terrain·market) 픽스처 + 4개 조합 × 500판(총 2,000판) 불변식 검증
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RoseEngine = require(path.join(ROOT, 'rose-king', 'js', 'engine.js'));
const { RoseGame, DIRS } = RoseEngine;

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const emptyBoard = () => Array.from({ length: 9 }, () => Array(9).fill(null));

function throwsError(fn) {
  try {
    fn();
    return false;
  } catch (e) {
    return e instanceof Error;
  }
}

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 독립 점수 계산: 변(상하좌우) 연결 영역마다 유효 크기(size + 포함된 성채 수)의 제곱 합, 최대 유효 크기, 원시 돌 수
function calcScores(board, castles = []) {
  const res = [
    { total: 0, largest: 0, stones: 0 },
    { total: 0, largest: 0, stones: 0 },
  ];
  const castleSet = new Set(castles.map(([r, c]) => `${r},${c}`));
  const visited = Array.from({ length: 9 }, () => Array(9).fill(false));
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const owner = board[r][c];
      if (owner !== 0 && owner !== 1) continue;
      if (visited[r][c]) continue;
      let size = 0;
      let k = 0;
      const queue = [[r, c]];
      visited[r][c] = true;
      while (queue.length) {
        const [cr, cc] = queue.pop();
        size++;
        if (castleSet.has(`${cr},${cc}`)) k++;
        for (const [dr, dc] of ORTH) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && !visited[nr][nc] && board[nr][nc] === owner) {
            visited[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }
      const eff = size + k;
      res[owner].total += eff * eff;
      if (eff > res[owner].largest) res[owner].largest = eff;
      res[owner].stones += size;
    }
  }
  return res;
}

function expectedWinner(sc) {
  if (sc[0].total !== sc[1].total) return sc[0].total > sc[1].total ? 0 : 1;
  if (sc[0].largest !== sc[1].largest) return sc[0].largest > sc[1].largest ? 0 : 1;
  if (sc[0].stones !== sc[1].stones) return sc[0].stones > sc[1].stones ? 0 : 1;
  return null;
}

function countBoardTokens(board) {
  let count = 0;
  let invalid = 0;
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const v = board[r][c];
      if (v === 0 || v === 1) count++;
      else if (v !== null) invalid++;
    }
  }
  return { count, invalid };
}

function checkCards24(g) {
  const marketCards = (g.market || []).filter(Boolean);
  const all = [...g.hands[0], ...g.hands[1], ...g.deck, ...g.discard, ...marketCards];
  if (all.length !== 24 || g.cardCount() !== 24) return false;
  const seenKeys = new Set();
  const seenIds = new Set();
  for (const card of all) {
    if (!Number.isInteger(card.dir) || card.dir < 0 || card.dir > 7) return false;
    if (!Number.isInteger(card.n) || card.n < 1 || card.n > 3) return false;
    seenKeys.add(`${card.dir}:${card.n}`);
    seenIds.add(card.id);
  }
  return seenKeys.size === 24 && seenIds.size === 24;
}

// 지형 불변식: 성채 4칸 + 호수 2칸, 모두 서로 다름, (4,4) 제외, 점대칭 쌍((r,c)↔(8-r,8-c))
function checkTerrain(g) {
  if (!g.variants.terrain) {
    return g.castles.length === 0 && g.lakes.length === 0;
  }
  if (g.castles.length !== 4 || g.lakes.length !== 2) return false;
  const all = [...g.castles, ...g.lakes];
  const seen = new Set();
  for (const [r, c] of all) {
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r > 8 || c < 0 || c > 8) return false;
    if (r === 4 && c === 4) return false;
    const key = `${r},${c}`;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  const hasCoord = (list, r, c) => list.some(([y, x]) => y === r && x === c);
  for (const [r, c] of g.castles) {
    if (!hasCoord(g.castles, 8 - r, 8 - c)) return false;
  }
  for (const [r, c] of g.lakes) {
    if (!hasCoord(g.lakes, 8 - r, 8 - c)) return false;
  }
  return true;
}

function cardArrEq(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ca = a[i], cb = b[i];
    if (ca === null || cb === null) {
      if (ca !== cb) return false;
    } else if (ca.id !== cb.id || ca.dir !== cb.dir || ca.n !== cb.n) {
      return false;
    }
  }
  return true;
}

function sameGameState(a, b) {
  if (
    a.seed !== b.seed ||
    a._rngState !== b._rngState ||
    a.crown.r !== b.crown.r ||
    a.crown.c !== b.crown.c ||
    a.tokensLeft !== b.tokensLeft ||
    a.current !== b.current ||
    a.isOver !== b.isOver ||
    a.winner !== b.winner ||
    a.endReason !== b.endReason ||
    a.passes !== b.passes ||
    a.turn !== b.turn ||
    a.heroes[0] !== b.heroes[0] ||
    a.heroes[1] !== b.heroes[1] ||
    a.variants.terrain !== b.variants.terrain ||
    a.variants.market !== b.variants.market
  ) return false;

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (a.board[r][c] !== b.board[r][c]) return false;
    }
  }
  if (
    !cardArrEq(a.deck, b.deck) ||
    !cardArrEq(a.discard, b.discard) ||
    !cardArrEq(a.hands[0], b.hands[0]) ||
    !cardArrEq(a.hands[1], b.hands[1]) ||
    !cardArrEq(a.market, b.market)
  ) return false;
  if (!eq(a.castles, b.castles) || !eq(a.lakes, b.lakes)) return false;
  return true;
}

function snapshotState(g) {
  return {
    seed: g.seed,
    _rngState: g._rngState,
    board: g.board,
    crown: g.crown,
    deck: g.deck,
    discard: g.discard,
    hands: g.hands,
    variants: g.variants,
    castles: g.castles,
    lakes: g.lakes,
    market: g.market,
    heroes: g.heroes,
    tokensLeft: g.tokensLeft,
    current: g.current,
    isOver: g.isOver,
    winner: g.winner,
    endReason: g.endReason,
    passes: g.passes,
    turn: g.turn,
  };
}

function setupGame(
  seed,
  {
    variants = {},
    board = null,
    crown = { r: 4, c: 4 },
    h0 = [],
    h1 = [],
    marketSpecs = null,
    deckSpecs = null,
    heroes = [4, 4],
    current = 0,
    castles = null,
    lakes = null,
  } = {}
) {
  const g = new RoseGame({ seed, variants });
  const pool = [...g.hands[0], ...g.hands[1], ...g.deck, ...g.discard, ...g.market.filter(Boolean)];
  const take = (dir, n) => {
    const idx = pool.findIndex((c) => c.dir === dir && c.n === n);
    if (idx < 0) throw new Error(`Card (${dir},${n}) already taken or missing`);
    return pool.splice(idx, 1)[0];
  };
  g.board = board || emptyBoard();
  g.crown = { r: crown.r, c: crown.c };
  g.hands[0] = h0.map(([d, n]) => take(d, n));
  g.hands[1] = h1.map(([d, n]) => take(d, n));
  if (g.variants.market) {
    g.market = marketSpecs ? marketSpecs.map(([d, n]) => take(d, n)) : [pool.pop(), pool.pop()];
  } else {
    g.market = [];
  }
  if (deckSpecs !== null) {
    g.deck = deckSpecs.map(([d, n]) => take(d, n));
    g.discard = pool.slice();
  } else {
    g.deck = pool.slice();
    g.discard = [];
  }
  if (castles !== null) g.castles = castles;
  if (lakes !== null) g.lakes = lakes;
  g.heroes = [heroes[0], heroes[1]];
  g.tokensLeft = 52 - countBoardTokens(g.board).count;
  g.current = current;
  g.isOver = false;
  g.winner = undefined;
  g.endReason = null;
  g.passes = 0;
  g.turn = 0;
  return g;
}

const fixtures = [];
const fx = (name, fn) => fixtures.push([name, fn]);

// 1. terrain 지형 배치 불변식(성채 4 + 호수 2, 서로 다름, (4,4) 제외, 점대칭 쌍)
fx('1. [terrain] 성채 4칸·호수 2칸 배치(중복 없음, (4,4) 제외, 점대칭 쌍)', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const g = new RoseGame({ seed, variants: { terrain: true } });
    if (!checkTerrain(g)) return false;
  }
  return true;
});

// 2. terrain 호수 착지 불가
fx('2. [terrain] 호수 칸 착지 불가(일반·영웅 합법 수 제외 및 실행 예외)', () => {
  const board = emptyBoard();
  board[5][4] = 1; // 남쪽 1칸(호수)에 상대 토큰이 있다고 가정해도 영웅 착지 불가 확인
  const g = setupGame(10, {
    variants: { terrain: true },
    board,
    crown: { r: 4, c: 4 },
    castles: [[2, 2], [6, 6], [0, 1], [8, 7]],
    lakes: [[3, 4], [5, 4]], // 북쪽 1칸 (3,4), 남쪽 1칸 (5,4)
    h0: [[0, 1], [4, 1], [2, 1], [6, 1], [1, 1]], // N1(호수), S1(호수+상대), E1(빈칸), W1(빈칸), NE1(빈칸)
    h1: [[0, 2], [4, 2], [2, 2], [6, 2], [1, 2]],
    heroes: [4, 4],
    current: 0,
  });

  const [cN1, cS1, cE1] = g.hands[0];
  const moves = g.legalMoves(0);
  const hasCard = (id) => moves.some((m) => (m.type === 'play' || m.type === 'hero') && m.cardId === id);

  // 모든 합법 카드 수가 호수에 착지하지 않아야 함
  for (const m of moves) {
    if (m.type === 'play' || m.type === 'hero') {
      const card = g.hands[0].find((c) => c.id === m.cardId);
      const t = g.target(card);
      if (!t || g.isLake(t.r, t.c)) return false;
    }
  }

  return (
    !hasCard(cN1.id) &&
    !hasCard(cS1.id) &&
    hasCard(cE1.id) &&
    throwsError(() => g.play({ type: 'play', cardId: cN1.id })) &&
    throwsError(() => g.play({ type: 'hero', cardId: cS1.id }))
  );
});

// 3. terrain scores() 성채 보너스(유효 크기 size+k의 제곱 합, stones는 원시 개수 유지)
fx('3. [terrain] scores() 성채 k개 포함 영역 유효 크기(size+k) 제곱 합, stones 원시 개수 유지', () => {
  const board = emptyBoard();
  // 0번(빨강):
  //   영역 A: (0,0),(0,1),(1,0) → raw size=3, 성채 2개((0,0),(0,1)) → eff=5 → 25점
  //   영역 B: (2,1) (대각선 비연결) → raw size=1, 성채 0개 → eff=1 → 1점
  //   합계: total=26, largest=5, stones=4 (원시 돌 수)
  board[0][0] = 0;
  board[0][1] = 0;
  board[1][0] = 0;
  board[2][1] = 0;

  // 1번(흰색):
  //   영역 A: (8,8),(7,8) → raw size=2, 성채 1개((8,8)) → eff=3 → 9점
  //   영역 B: (8,6) → raw size=1, 성채 0개 → eff=1 → 1점
  //   합계: total=10, largest=3, stones=3 (원시 돌 수)
  board[8][8] = 1;
  board[7][8] = 1;
  board[8][6] = 1;

  const castles = [[0, 0], [8, 8], [0, 1], [8, 7]];
  const lakes = [[2, 2], [6, 6]];
  const g = setupGame(11, {
    variants: { terrain: true },
    board,
    castles,
    lakes,
  });

  const sc = g.scores();
  const expected = [
    { total: 26, largest: 5, stones: 4 },
    { total: 10, largest: 3, stones: 3 },
  ];
  return eq(sc, expected) && eq(sc, calcScores(g.board, g.castles));
});

// 4. market 변형 검증
fx('4. [market] 앞면 2장 공개, 손패 < 5일 때만 시장 뽑기, 덱·버림더미 보충 및 cardCount 24 유지', () => {
  // 4-A. 초기 상태: 시장 2장 공개, 손패 5장일 때는 시장 뽑기 불가
  const g0 = new RoseGame({ seed: 20, variants: { market: true } });
  const initOk =
    g0.market.length === 2 &&
    g0.market[0] != null &&
    g0.market[1] != null &&
    g0.hands[0].length === 5 &&
    !g0.legalMoves(0).some((m) => m.type === 'draw') &&
    throwsError(() => g0.play({ type: 'draw', market: 0 })) &&
    checkCards24(g0);
  if (!initOk) return false;

  // 4-B. 손패 4장, 덱에 카드 존재 → 시장 카드 i 가져오고 덱 맨 위 카드로 보충
  const g1 = setupGame(21, {
    variants: { market: true },
    h0: [[0, 1], [1, 1], [2, 1], [3, 1]],
    h1: [[0, 2], [1, 2], [2, 2], [3, 2], [4, 2]],
    marketSpecs: [[5, 1], [6, 1]],
    current: 0,
  });
  const m1 = g1.legalMoves(0);
  const hasDeckDraw = m1.some((m) => m.type === 'draw' && m.market === undefined);
  const hasM0 = m1.some((m) => m.type === 'draw' && m.market === 0);
  const hasM1 = m1.some((m) => m.type === 'draw' && m.market === 1);
  if (!hasDeckDraw || !hasM0 || !hasM1) return false;

  const keptMarket0 = g1.market[0];
  const pickedMarket1 = g1.market[1];
  const topDeck = g1.deck[g1.deck.length - 1];
  const prevDeckLen = g1.deck.length;

  g1.play({ type: 'draw', market: 1 });
  const drawFromDeckOk =
    g1.hands[0].length === 5 &&
    g1.hands[0][4].id === pickedMarket1.id &&
    g1.market[0].id === keptMarket0.id &&
    g1.market[1].id === topDeck.id &&
    g1.deck.length === prevDeckLen - 1 &&
    checkCards24(g1);
  if (!drawFromDeckOk) return false;

  // 4-C. 덱이 비고 버림더미만 남은 상태에서 시장 카드 선택 → 버림더미 재섞기 후 보충
  const g2 = setupGame(22, {
    variants: { market: true },
    h0: [[0, 1], [1, 1], [2, 1], [3, 1]],
    h1: [[0, 2], [1, 2], [2, 2], [3, 2], [4, 2]],
    marketSpecs: [[5, 1], [6, 1]],
    deckSpecs: [], // deck=[], discard=나머지 13장
    current: 0,
  });
  const discardIds = new Set(g2.discard.map((c) => c.id));
  const picked0 = g2.market[0];
  const oldDiscardLen = g2.discard.length;
  const ev = g2.play({ type: 'draw', market: 0 });
  const reshuffleRefillOk =
    oldDiscardLen === 13 &&
    ev.some((e) => e.type === 'reshuffle') &&
    g2.hands[0].length === 5 &&
    g2.hands[0][4].id === picked0.id &&
    g2.market[0] != null &&
    discardIds.has(g2.market[0].id) &&
    g2.discard.length === 0 &&
    g2.deck.length === oldDiscardLen - 1 &&
    checkCards24(g2);

  return reshuffleRefillOk;
});

// 5. 기본 규칙(변형 없음) 바이트 수준 동등성 검증
fx('5. [default] variants 미지정 vs variants:{} vs 모두 false — 동일 시드·수순 완전 일치', () => {
  for (const seed of [1, 7, 42]) {
    const gNone = new RoseGame({ seed });
    const gEmpty = new RoseGame({ seed, variants: {} });
    const gFalse = new RoseGame({ seed, variants: { terrain: false, market: false } });

    if (
      !eq(snapshotState(gNone), snapshotState(gEmpty)) ||
      !eq(snapshotState(gNone), snapshotState(gFalse))
    ) return false;

    const rng = mulberry32(5000 + seed);
    let turns = 0;
    while (!gNone.isOver && turns < 2000) {
      const mNone = gNone.legalMoves();
      const mEmpty = gEmpty.legalMoves();
      const mFalse = gFalse.legalMoves();
      if (!eq(mNone, mEmpty) || !eq(mNone, mFalse) || mNone.length === 0) return false;

      const idx = Math.floor(rng() * mNone.length);
      const evNone = gNone.play(mNone[idx]);
      const evEmpty = gEmpty.play(mEmpty[idx]);
      const evFalse = gFalse.play(mFalse[idx]);
      if (!eq(evNone, evEmpty) || !eq(evNone, evFalse)) return false;
      if (
        !eq(snapshotState(gNone), snapshotState(gEmpty)) ||
        !eq(snapshotState(gNone), snapshotState(gFalse))
      ) return false;
      turns++;
    }

    if (!gNone.isOver || !gEmpty.isOver || !gFalse.isOver) return false;
    if (!eq(gNone.scores(), gEmpty.scores()) || !eq(gNone.scores(), gFalse.scores())) return false;
    if (gNone.winner !== gEmpty.winner || gNone.winner !== gFalse.winner) return false;
  }
  return true;
});

// ---- 4개 변형 조합 × 500판(총 2,000판) 무작위 합법 수 불변식 검증 ----
const COMBOS = [
  { terrain: false, market: false },
  { terrain: true, market: false },
  { terrain: false, market: true },
  { terrain: true, market: true },
];

const GAMES_PER_COMBO = 500;
let invariantFailures = 0;
let totalGames = 0;
const reasons = [];
const bad = (m) => {
  invariantFailures++;
  if (reasons.length < 15) reasons.push(m);
};

const comboSummary = [];

for (let ci = 0; ci < COMBOS.length; ci++) {
  const variants = COMBOS[ci];
  const label =
    [variants.terrain ? 'terrain' : null, variants.market ? 'market' : null].filter(Boolean).join('+') || 'default';
  const failBefore = invariantFailures;

  for (let n = 0; n < GAMES_PER_COMBO; n++) {
    totalGames++;
    const rng = mulberry32(20000 + ci * 1000 + n);
    const g = new RoseGame({ seed: ci * 1000 + n + 1, variants });

    if (g.current !== 0 || g.crown.r !== 4 || g.crown.c !== 4 || g.board[4][4] !== null) {
      bad(`[${label}] 판 ${n}: 초기 상태 오류`);
      continue;
    }
    if (!checkTerrain(g)) {
      bad(`[${label}] 판 ${n}: 초기 지형 불변식 위반`);
      continue;
    }
    if (variants.market ? (g.market.length !== 2 || g.market.some((c) => !c)) : g.market.length !== 0) {
      bad(`[${label}] 판 ${n}: 초기 시장 상태 오류`);
      continue;
    }
    if (!checkCards24(g)) {
      bad(`[${label}] 판 ${n}: 초기 카드 24장 보존 위반`);
      continue;
    }

    let prevHeroes = [4, 4];
    let turns = 0;
    while (!g.isOver && turns < 2000) {
      const moves = g.legalMoves();
      if (!Array.isArray(moves) || moves.length === 0) {
        bad(`[${label}] 판 ${n}: 종료 전 합법 수 없음 (턴 ${turns})`);
        break;
      }

      // 합법 수 검증: 호수 착지 금지 + 시장 뽑기는 손패 < 5일 때만 허용
      const pCur = g.current;
      let moveBad = false;
      const marketDraws = moves.filter((m) => m.type === 'draw' && m.market !== undefined);
      if (variants.market) {
        if (g.hands[pCur].length === 5 && marketDraws.length > 0) {
          bad(`[${label}] 판 ${n} 턴 ${turns}: 손패 5장인데 시장 뽑기 합법 수 포함`);
          moveBad = true;
        } else if (g.hands[pCur].length < 5 && marketDraws.length !== 2) {
          bad(`[${label}] 판 ${n} 턴 ${turns}: 손패 < 5인데 시장 뽑기 수=${marketDraws.length}`);
          moveBad = true;
        }
      } else if (marketDraws.length > 0) {
        bad(`[${label}] 판 ${n} 턴 ${turns}: market 꺼짐 상태에서 시장 뽑기 존재`);
        moveBad = true;
      }

      if (!moveBad && variants.terrain) {
        for (const m of moves) {
          if (m.type === 'play' || m.type === 'hero') {
            const card = g.hands[pCur].find((c) => c.id === m.cardId);
            const [dr, dc] = DIRS[card.dir];
            const nr = g.crown.r + dr * card.n;
            const nc = g.crown.c + dc * card.n;
            if (g.isLake(nr, nc)) {
              bad(`[${label}] 판 ${n} 턴 ${turns}: 호수(${nr},${nc}) 착지 합법 수 발생`);
              moveBad = true;
              break;
            }
          }
        }
      }
      if (moveBad) break;

      const move = moves[Math.floor(rng() * moves.length)];
      const cloned = g.clone();
      try {
        g.play(move);
        cloned.play(move);
      } catch (e) {
        bad(`[${label}] 판 ${n} 턴 ${turns}: 합법 수 실행 예외 ${e.message}`);
        break;
      }
      turns++;

      // 1. clone() 후 동일 수 실행 상태 일치
      if (!sameGameState(g, cloned)) {
        bad(`[${label}] 판 ${n} 턴 ${turns}: clone() 후 동일 수 실행 상태 불일치`);
        break;
      }

      // 2. 토큰 52 보존
      const bt = countBoardTokens(g.board);
      if (bt.invalid !== 0 || bt.count + g.tokensLeft !== 52 || g.tokensLeft < 0) {
        bad(`[${label}] 판 ${n} 턴 ${turns}: 토큰 52 보존 위반 board=${bt.count} left=${g.tokensLeft}`);
        break;
      }

      // 3. 카드 24장 보존 + 손패 ≤ 5 + 시장 2장 유지
      if (!checkCards24(g) || g.hands[0].length > 5 || g.hands[1].length > 5) {
        bad(`[${label}] 판 ${n} 턴 ${turns}: 카드 24장 보존 또는 손패 제한 위반`);
        break;
      }
      if (variants.market && (g.market.length !== 2 || g.market.some((c) => !c))) {
        bad(`[${label}] 판 ${n} 턴 ${turns}: 시장 카드 2장 유지 실패`);
        break;
      }

      // 4. 영웅 0~4 단조 감소
      if (
        g.heroes[0] < 0 || g.heroes[0] > 4 || g.heroes[0] > prevHeroes[0] ||
        g.heroes[1] < 0 || g.heroes[1] > 4 || g.heroes[1] > prevHeroes[1]
      ) {
        bad(`[${label}] 판 ${n} 턴 ${turns}: 영웅 수 오류 ${JSON.stringify(g.heroes)}`);
        break;
      }
      prevHeroes = [g.heroes[0], g.heroes[1]];

      // 5. 왕관 범위 및 호수 무침범
      if (g.crown.r < 0 || g.crown.r > 8 || g.crown.c < 0 || g.crown.c > 8) {
        bad(`[${label}] 판 ${n} 턴 ${turns}: 왕관 좌표 범위 초과 (${g.crown.r},${g.crown.c})`);
        break;
      }
      if (variants.terrain) {
        if (g.isLake(g.crown.r, g.crown.c) || g.lakes.some(([lr, lc]) => g.board[lr][lc] !== null)) {
          bad(`[${label}] 판 ${n} 턴 ${turns}: 호수 칸에 왕관 또는 토큰 존재`);
          break;
        }
      }

      // 6. 점수 독립 재계산(성채 보너스 포함) 일치
      const expectedSc = calcScores(g.board, g.castles);
      if (!eq(g.scores(), expectedSc)) {
        bad(`[${label}] 판 ${n} 턴 ${turns}: 점수 불일치 ${JSON.stringify(g.scores())} vs ${JSON.stringify(expectedSc)}`);
        break;
      }
    }

    // 7. 종료 보장 + 종료 조건 + 승자 일치
    if (!g.isOver) {
      bad(`[${label}] 판 ${n}: ${turns}턴 내 종료되지 않음`);
    } else {
      const validEnd =
        g.tokensLeft === 0 ||
        (g.hands[0].length === 5 &&
          g.hands[1].length === 5 &&
          g.legalMoves(0).length === 0 &&
          g.legalMoves(1).length === 0);
      if (!validEnd) {
        bad(`[${label}] 판 ${n}: 종료 조건 미충족 상태로 종료됨 (tokensLeft=${g.tokensLeft})`);
      }
      const sc = calcScores(g.board, g.castles);
      const expW = expectedWinner(sc);
      if (g.winner !== expW) {
        bad(`[${label}] 판 ${n}: 승자 불일치 ${g.winner} vs ${expW}`);
      }
    }
  }

  comboSummary.push({ label, failures: invariantFailures - failBefore });
}

let passed = 0;
for (const [name, fn] of fixtures) {
  let ok = false;
  try {
    ok = fn() === true;
  } catch (e) {
    console.error('  예외:', name, String(e).slice(0, 160));
  }
  console.log(`${ok ? '✅' : '❌'} ${name}`);
  if (ok) passed++;
}

console.log('\n• 변형 조합별 불변식 (각 500판):');
for (const { label, failures } of comboSummary) {
  console.log(`  - ${label.padEnd(18)} : ${failures === 0 ? '✅ PASS' : `❌ FAIL (${failures}건)`}`);
}

const allOk = passed === fixtures.length && invariantFailures === 0;
console.log(`\n• 변형 픽스처     : ${passed}/${fixtures.length} ${passed === fixtures.length ? 'PASS' : 'FAIL'}`);
console.log(`• 불변식 실패 건수: ${invariantFailures}건 (총 ${totalGames}판) → ${invariantFailures === 0 ? '✅ PASS' : '❌ FAIL'}`);
if (reasons.length) console.log('  사유:', reasons);
console.log(
  `ROSE VARIANTS EVAL: ${allOk ? 'PASS' : 'FAIL'} (fixtures ${passed}/${fixtures.length}, invariants ${invariantFailures} failures, ${totalGames} games)`
);
process.exit(allOk ? 0 : 1);
