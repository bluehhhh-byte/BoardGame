// Rose King(장미전쟁) 엔진 규칙 픽스처(8개) + 1,000판 불변식 검증
// 스펙: docs/spec/rose-king-rules.md, API 계약: docs/spec/azul-rose-dev-plan.md
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RoseEngine = require(path.join(ROOT, 'rose-king', 'js', 'engine.js'));
const { RoseGame, DIRS } = RoseEngine;

const EXPECTED_DIRS = [
  [-1, 0], [-1, 1], [0, 1], [1, 1],
  [1, 0], [1, -1], [0, -1], [-1, -1],
];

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

// 독립 점수 계산: 변(상하좌우) 연결 영역 크기² 합 + 최대 영역 크기 + 총 토큰 수
function calcScores(board) {
  const res = [
    { total: 0, largest: 0, stones: 0 },
    { total: 0, largest: 0, stones: 0 },
  ];
  const visited = Array.from({ length: 9 }, () => Array(9).fill(false));
  const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const owner = board[r][c];
      if (owner !== 0 && owner !== 1) continue;
      if (visited[r][c]) continue;
      let size = 0;
      const queue = [[r, c]];
      visited[r][c] = true;
      while (queue.length) {
        const [cr, cc] = queue.pop();
        size++;
        for (const [dr, dc] of ORTH) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && !visited[nr][nc] && board[nr][nc] === owner) {
            visited[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }
      res[owner].total += size * size;
      if (size > res[owner].largest) res[owner].largest = size;
      res[owner].stones += size;
    }
  }
  return res;
}

// 2단계 동점 처리: (1) total → (2) largest → (3) stones → 무승부(null)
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
  const all = [...g.hands[0], ...g.hands[1], ...g.deck, ...g.discard];
  if (all.length !== 24) return false;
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

// 기존 엔진이 생성한 24장의 실제 카드 객체를 (dir, n)으로 지정 분배하는 헬퍼
function setupGame(seed, { board = null, crown = { r: 4, c: 4 }, h0 = [], h1 = [], deckSpecs = null, heroes = [4, 4], current = 0 } = {}) {
  const g = new RoseGame({ seed });
  const pool = [...g.hands[0], ...g.hands[1], ...g.deck, ...g.discard];
  const take = (dir, n) => {
    const idx = pool.findIndex((c) => c.dir === dir && c.n === n);
    if (idx < 0) throw new Error(`Card (${dir},${n}) already taken or missing`);
    return pool.splice(idx, 1)[0];
  };
  g.board = board || emptyBoard();
  g.crown = { r: crown.r, c: crown.c };
  g.hands[0] = h0.map(([d, n]) => take(d, n));
  g.hands[1] = h1.map(([d, n]) => take(d, n));
  if (deckSpecs) {
    g.deck = deckSpecs.map(([d, n]) => take(d, n));
    g.discard = pool.slice();
  } else {
    g.deck = pool.slice();
    g.discard = [];
  }
  g.heroes = [heroes[0], heroes[1]];
  g.tokensLeft = 52 - countBoardTokens(g.board).count;
  g.current = current;
  g.isOver = false;
  g.winner = null;
  g.passes = 0;
  return g;
}

// (0,0)에서 5장 교착 종료를 한 번의 draw로 유발하는 헬퍼 (임의 판 상태에서 승자 판정 테스트용)
function finishByDeadlockAtOrigin(board, seed = 50) {
  // (0,0)에서 판 밖으로 나가는 방향: 0(N), 1(NE), 5(SW), 6(W), 7(NW) × n=1..3 (총 15장)
  const oob = [];
  for (const d of [0, 1, 5, 6, 7]) for (const n of [1, 2, 3]) oob.push([d, n]);
  const g = setupGame(seed, {
    board,
    crown: { r: 0, c: 0 },
    h0: oob.slice(0, 4),
    h1: oob.slice(4, 9),
    deckSpecs: oob.slice(9, 15), // 남은 6장도 전부 판 밖 카드
    heroes: [4, 4],
    current: 0,
  });
  g.play({ type: 'draw' });
  return g;
}

const fixtures = [];
const fx = (name, fn) => fixtures.push([name, fn]);

// 1. 이동 거리 전부 사용, 판 밖이면 불가
fx('1. 이동 거리 전부 사용, 판 밖이면 불가', () => {
  if (!eq(DIRS, EXPECTED_DIRS)) return false;
  const board = emptyBoard();
  board[2][4] = 1; // 중간 칸(2,4)에 장애물 배치 → 점프 가능 확인
  const g = setupGame(1, {
    board,
    crown: { r: 1, c: 4 },
    h0: [[0, 1], [0, 2], [0, 3], [4, 3], [2, 2]], // N1(0,4 ok), N2(-1,4 X), N3(-2,4 X), S3(4,4 ok), E2(1,6 ok)
    h1: [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1]],
    current: 0,
  });

  const cN1 = g.hands[0][0], cN2 = g.hands[0][1], cN3 = g.hands[0][2], cS3 = g.hands[0][3], cE2 = g.hands[0][4];
  const moves = g.legalMoves(0);
  const hasPlay = (id) => moves.some((m) => m.type === 'play' && m.cardId === id);

  const legalCheck =
    hasPlay(cN1.id) &&
    !hasPlay(cN2.id) &&
    !hasPlay(cN3.id) &&
    hasPlay(cS3.id) &&
    hasPlay(cE2.id) &&
    throwsError(() => g.play({ type: 'play', cardId: cN2.id })) &&
    throwsError(() => g.play({ type: 'play', cardId: cN3.id }));

  const beforeTokens = g.tokensLeft;
  const events = g.play({ type: 'play', cardId: cS3.id });
  const movedFull =
    Array.isArray(events) &&
    g.crown.r === 4 &&
    g.crown.c === 4 &&
    g.board[4][4] === 0 &&
    g.board[3][4] === null && // 중간에서 멈추지 않음
    g.board[2][4] === 1 && // 점프한 중간 칸 유지
    g.tokensLeft === beforeTokens - 1;

  return legalCheck && movedFull;
});

// 2. 도착 칸이 차 있으면 일반 카드 불가, 상대 토큰이면 영웅 카드로만 가능, 내 토큰이면 어떤 방법으로도 불가
fx('2. 도착 칸 점유: 일반 불가 / 상대 토큰은 영웅으로만 / 내 토큰은 전부 불가', () => {
  const board = emptyBoard();
  board[4][5] = 1; // 동쪽 1칸: 상대 토큰
  board[4][3] = 0; // 서쪽 1칸: 내 토큰
  const g = setupGame(2, {
    board,
    crown: { r: 4, c: 4 },
    h0: [[2, 1], [6, 1], [0, 1], [4, 1], [1, 1]], // E1(상대), W1(내것), N1(빈칸)
    h1: [[2, 2], [3, 2], [4, 2], [5, 2], [6, 2]],
    heroes: [4, 4],
    current: 0,
  });
  const [cOpp, cOwn, cEmp] = g.hands[0];

  const mWithHero = g.legalMoves(0);
  const has = (moves, type, id) => moves.some((m) => m.type === type && m.cardId === id);
  const checkWithHero =
    !has(mWithHero, 'play', cOpp.id) &&
    has(mWithHero, 'hero', cOpp.id) &&
    !has(mWithHero, 'play', cOwn.id) &&
    !has(mWithHero, 'hero', cOwn.id) &&
    has(mWithHero, 'play', cEmp.id) &&
    !has(mWithHero, 'hero', cEmp.id);

  // 영웅 카드가 0장일 때는 상대 토큰 칸에도 불가
  g.heroes[0] = 0;
  const mNoHero = g.legalMoves(0);
  const checkNoHero = !has(mNoHero, 'hero', cOpp.id) && throwsError(() => g.play({ type: 'hero', cardId: cOpp.id }));

  // 영웅 복구 후 불법 play/hero 거부 확인 및 정상 hero 실행 확인
  g.heroes[0] = 4;
  const rejectIllegal =
    throwsError(() => g.play({ type: 'play', cardId: cOpp.id })) &&
    throwsError(() => g.play({ type: 'hero', cardId: cOwn.id })) &&
    throwsError(() => g.play({ type: 'hero', cardId: cEmp.id }));

  const tokensBefore = g.tokensLeft;
  g.play({ type: 'hero', cardId: cOpp.id });
  const afterHero =
    g.board[4][5] === 0 &&
    g.crown.r === 4 &&
    g.crown.c === 5 &&
    g.heroes[0] === 3 &&
    g.tokensLeft === tokensBefore && // 영웅 뒤집기는 토큰 소모 없음
    g.discard.some((c) => c.id === cOpp.id);

  return checkWithHero && checkNoHero && rejectIllegal && afterHero;
});

// 3. 5장일 때 뽑기 불가, 더미가 비면 버림 더미 재사용
fx('3. 5장일 때 뽑기 불가, 더미가 비면 버림 더미 재사용', () => {
  const g0 = new RoseGame({ seed: 3 });
  const fiveNoDraw =
    g0.hands[0].length === 5 &&
    !g0.legalMoves(0).some((m) => m.type === 'draw') &&
    throwsError(() => g0.play({ type: 'draw' }));

  // 손패 4장, deck 비어 있고 discard에 15장 있는 상태 → draw 시 버림 더미 재사용
  const g = setupGame(4, {
    h0: [[0, 1], [1, 1], [2, 1], [3, 1]],
    h1: [[0, 2], [1, 2], [2, 2], [3, 2], [4, 2]],
    deckSpecs: [], // deck = [], discard = 나머지 15장
    current: 0,
  });
  const oldDiscardLen = g.discard.length;
  const canDraw = g.legalMoves(0).some((m) => m.type === 'draw');
  g.play({ type: 'draw' });
  const reshuffledOk =
    canDraw &&
    oldDiscardLen === 15 &&
    g.hands[0].length === 5 &&
    g.discard.length === 0 &&
    g.deck.length === oldDiscardLen - 1 &&
    checkCards24(g);

  return fiveNoDraw && reshuffledOk;
});

// 4. 아무것도 못 하면 패스, 상대가 연속으로 둠
fx('4. 아무것도 못 하면 패스, 상대가 연속으로 둠', () => {
  // 0번이 (0,1)에서 W1으로 (0,0) 이동 → 1번은 5장 전부 (0,0)에서 판 밖 → 자동 패스 → 다시 0번 차례!
  const g = setupGame(5, {
    crown: { r: 0, c: 1 },
    h0: [[6, 1], [4, 1], [2, 1], [3, 1], [4, 2]], // W1 → (0,0), 이후 S1/E1 등 합법 수 있음
    h1: [[0, 1], [0, 2], [0, 3], [6, 2], [7, 1]], // 5장 전부 (0,0)에서 판 밖
    current: 0,
  });
  const cW1 = g.hands[0][0];
  const events = g.play({ type: 'play', cardId: cW1.id });
  const cS1 = g.hands[0].find((c) => c.dir === 4 && c.n === 1);
  const autoPassed =
    !g.isOver &&
    g.crown.r === 0 &&
    g.crown.c === 0 &&
    g.current === 0 && // 1번 패스 후 0번이 연속으로 둠
    Array.isArray(events) &&
    events.some((ev) => JSON.stringify(ev).toLowerCase().includes('pass'));

  // 0번이 실제로 연속 착수 가능한지 확인
  g.play({ type: 'play', cardId: cS1.id });
  const secondMoveOk = g.crown.r === 1 && g.crown.c === 0 && g.board[1][0] === 0;

  return autoPassed && secondMoveOk;
});

// 5. 두 사람 다 5장 + 둘 다 낼 수 없음 → 종료
fx('5. 두 사람 다 5장 + 둘 다 낼 수 없음 → 종료', () => {
  const board = emptyBoard();
  board[8][8] = 0;
  board[8][7] = 0; // 빨강 2칸 = 4점
  board[7][0] = 1; // 흰색 1칸 = 1점
  const g = finishByDeadlockAtOrigin(board, 6);
  return (
    g.isOver === true &&
    g.hands[0].length === 5 &&
    g.hands[1].length === 5 &&
    g.legalMoves(0).length === 0 &&
    g.legalMoves(1).length === 0 &&
    g.winner === 0
  );
});

// 6. 토큰 52개 소진 → 즉시 종료
fx('6. 토큰 52개 소진 → 즉시 종료', () => {
  const board = emptyBoard();
  let placed = 0;
  for (let r = 0; r < 9 && placed < 51; r++) {
    for (let c = 0; c < 9 && placed < 51; c++) {
      if ((r === 4 && c === 4) || (r === 3 && c === 4)) continue;
      board[r][c] = placed % 2;
      placed++;
    }
  }
  const g = setupGame(7, {
    board,
    crown: { r: 4, c: 4 },
    h0: [[0, 1], [2, 1], [4, 1], [6, 1], [1, 1]],
    h1: [[0, 2], [2, 2], [4, 2], [6, 2], [1, 2]],
    current: 0,
  });
  const cN1 = g.hands[0][0];
  const beforeOk = g.tokensLeft === 1 && !g.isOver;
  g.play({ type: 'play', cardId: cN1.id });
  const sc = calcScores(g.board);
  const exhaustOk =
    g.tokensLeft === 0 &&
    g.isOver === true &&
    g.board[3][4] === 0 &&
    g.winner === expectedWinner(sc);

  // 대조: tokensLeft === 1이어도 영웅 카드로 뒤집으면 토큰 소진 아님 → 종료되지 않음
  const board2 = emptyBoard();
  let p2 = 0;
  for (let r = 0; r < 9 && p2 < 51; r++) {
    for (let c = 0; c < 9 && p2 < 51; c++) {
      if ((r === 4 && c === 4) || (r === 2 && c === 4)) continue;
      board2[r][c] = r === 3 && c === 4 ? 1 : p2 % 2;
      p2++;
    }
  }
  const g2 = setupGame(8, {
    board: board2,
    crown: { r: 4, c: 4 },
    h0: [[0, 1], [0, 2], [2, 1], [4, 1], [6, 1]],
    h1: [[0, 3], [2, 2], [4, 2], [6, 2], [1, 2]],
    current: 0,
  });
  g2.play({ type: 'hero', cardId: g2.hands[0][0].id });
  const heroNoExhaust = g2.tokensLeft === 1 && !g2.isOver;

  return beforeOk && exhaustOk && heroNoExhaust;
});

// 7. 점수: 변 연결만 인정, 제곱 합, 동점 처리 2단계
fx('7. 점수: 변 연결만 인정, 제곱 합, 동점 처리 2단계', () => {
  // 7-A. 변 연결 & 대각선 비연결 & 제곱 합
  const bA = emptyBoard();
  bA[0][0] = 0; bA[0][1] = 0; bA[1][0] = 0; // 3칸(9)
  bA[2][1] = 0; // (1,0)과 대각선 → 별도 1칸(1)
  bA[5][5] = 0; bA[5][6] = 0; // 2칸(4) → 합 14, largest 3, stones 6
  bA[8][8] = 1; bA[8][7] = 1; bA[7][8] = 1; bA[7][7] = 1; // 4칸(16), largest 4, stones 4
  const gA = setupGame(9, { board: bA });
  const scA = gA.scores();
  const scoreOk =
    eq(scA, [
      { total: 14, largest: 3, stones: 6 },
      { total: 16, largest: 4, stones: 4 },
    ]);

  // 7-B. 동점 1단계: 총점 25 동률 → 최대 영역 5 vs 4 → 0번 승
  const bB = emptyBoard();
  for (let c = 0; c < 5; c++) bB[0][c] = 0; // 5² = 25, largest 5, stones 5
  for (let c = 0; c < 4; c++) bB[8][c] = 1; // 4² = 16
  for (let c = 6; c < 9; c++) bB[8][c] = 1; // 3² = 9 → 합 25, largest 4, stones 7
  const gB = finishByDeadlockAtOrigin(bB, 10);
  const tie1Ok = gB.isOver && gB.scores()[0].total === 25 && gB.scores()[1].total === 25 && gB.winner === 0;

  // 7-C. 동점 2단계: 총점 8 & 최대 영역 2 동률 → 돌 수 6 vs 4 → 0번 승
  const bC = emptyBoard();
  bC[0][0] = 0; bC[0][1] = 0; // 4
  bC[2][0] = 0; bC[2][2] = 0; bC[2][4] = 0; bC[2][6] = 0; // +1+1+1+1 = 8, largest 2, stones 6
  bC[8][0] = 1; bC[8][1] = 1; // 4
  bC[8][5] = 1; bC[8][6] = 1; // +4 = 8, largest 2, stones 4
  const gC = finishByDeadlockAtOrigin(bC, 11);
  const tie2Ok = gC.isOver && gC.winner === 0;

  // 7-D. 완전 동률(총점·최대영역·돌수 모두 동일) → 무승부(null)
  const bD = emptyBoard();
  bD[0][0] = 0; bD[0][1] = 0;
  bD[8][8] = 1; bD[8][7] = 1;
  const gD = finishByDeadlockAtOrigin(bD, 12);
  const drawOk = gD.isOver && gD.winner === null;

  return scoreOk && tie1Ok && tie2Ok && drawOk;
});

// 8. 불변식: 판 위 토큰 + 남은 토큰 = 52, 카드 24장 보존(두 손 + 뽑기 + 버림), 영웅 카드 수 0~4
fx('8. 불변식: 토큰 52 보존, 카드 24장 보존, 영웅 0~4, 점수 독립 재계산 일치', () => {
  const g = new RoseGame({ seed: 42 });
  if (g.current !== 0 || g.crown.r !== 4 || g.crown.c !== 4 || g.board[4][4] !== null) return false;
  let prevHeroes = [4, 4];
  let turns = 0;
  while (!g.isOver && turns < 1000) {
    const bt = countBoardTokens(g.board);
    if (bt.invalid !== 0 || bt.count + g.tokensLeft !== 52 || g.tokensLeft < 0) return false;
    if (!checkCards24(g) || g.hands[0].length > 5 || g.hands[1].length > 5) return false;
    for (const p of [0, 1]) {
      if (g.heroes[p] < 0 || g.heroes[p] > 4 || g.heroes[p] > prevHeroes[p]) return false;
      prevHeroes[p] = g.heroes[p];
    }
    if (!eq(g.scores(), calcScores(g.board))) return false;
    const moves = g.legalMoves();
    if (moves.length === 0) return false;
    g.play(moves[(turns * 5) % moves.length]);
    turns++;
  }
  const btEnd = countBoardTokens(g.board);
  return (
    g.isOver &&
    btEnd.count + g.tokensLeft === 52 &&
    checkCards24(g) &&
    eq(g.scores(), calcScores(g.board)) &&
    g.winner === expectedWinner(calcScores(g.board))
  );
});

// ---- 1,000판 무작위 합법 수 불변식 검증 ----
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let invariantFailures = 0;
const reasons = [];
const bad = (m) => {
  invariantFailures++;
  if (reasons.length < 10) reasons.push(m);
};

for (let n = 0; n < 1000; n++) {
  const rng = mulberry32(2000 + n);
  const g = new RoseGame({ seed: n + 1 });

  if (g.current !== 0 || g.crown.r !== 4 || g.crown.c !== 4 || g.board[4][4] !== null) {
    bad(`판 ${n}: 초기 상태 오류`);
  }

  let prevHeroes = [4, 4];
  let turns = 0;
  while (!g.isOver && turns < 2000) {
    const moves = g.legalMoves();
    if (!Array.isArray(moves) || moves.length === 0) {
      bad(`판 ${n}: 종료 전 합법 수 없음 (턴 ${turns})`);
      break;
    }
    const move = moves[Math.floor(rng() * moves.length)];
    try {
      g.play(move);
    } catch (e) {
      bad(`판 ${n}: 합법 수 실행 예외 ${e.message}`);
      break;
    }
    turns++;

    // 1. 토큰 52 보존
    const bt = countBoardTokens(g.board);
    if (bt.invalid !== 0 || bt.count + g.tokensLeft !== 52 || g.tokensLeft < 0) {
      bad(`판 ${n} 턴 ${turns}: 토큰 52 보존 위반 board=${bt.count} left=${g.tokensLeft}`);
      break;
    }

    // 2. 카드 24장 보존 + 손패 ≤ 5
    if (!checkCards24(g) || g.hands[0].length > 5 || g.hands[1].length > 5) {
      bad(`판 ${n} 턴 ${turns}: 카드 24장 보존 위반`);
      break;
    }

    // 3. 영웅 카드 0~4 + 단조 감소
    if (
      g.heroes[0] < 0 || g.heroes[0] > 4 || g.heroes[0] > prevHeroes[0] ||
      g.heroes[1] < 0 || g.heroes[1] > 4 || g.heroes[1] > prevHeroes[1]
    ) {
      bad(`판 ${n} 턴 ${turns}: 영웅 수 오류 ${JSON.stringify(g.heroes)}`);
      break;
    }
    prevHeroes = [g.heroes[0], g.heroes[1]];

    // 4. 왕관 범위
    if (g.crown.r < 0 || g.crown.r > 8 || g.crown.c < 0 || g.crown.c > 8) {
      bad(`판 ${n} 턴 ${turns}: 왕관 좌표 범위 초과 (${g.crown.r},${g.crown.c})`);
      break;
    }

    // 5. 점수 독립 재계산 일치
    const expectedSc = calcScores(g.board);
    if (!eq(g.scores(), expectedSc)) {
      bad(`판 ${n} 턴 ${turns}: 점수 불일치 ${JSON.stringify(g.scores())} vs ${JSON.stringify(expectedSc)}`);
      break;
    }
  }

  // 6. 종료 보장 + 종료 사유 + 승자 일치
  if (!g.isOver) {
    bad(`판 ${n}: ${turns}턴 내 종료되지 않음`);
  } else {
    const validEnd =
      g.tokensLeft === 0 ||
      (g.hands[0].length === 5 &&
        g.hands[1].length === 5 &&
        g.legalMoves(0).length === 0 &&
        g.legalMoves(1).length === 0);
    if (!validEnd) {
      bad(`판 ${n}: 종료 조건 미충족 상태로 종료됨 (tokensLeft=${g.tokensLeft})`);
    }
    const sc = calcScores(g.board);
    const expW = expectedWinner(sc);
    if (g.winner !== expW) {
      bad(`판 ${n}: 승자 불일치 ${g.winner} vs ${expW}`);
    }
  }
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
const allOk = passed === fixtures.length && invariantFailures === 0;
console.log(`\n• 규칙 픽스처     : ${passed}/${fixtures.length} ${passed === fixtures.length ? 'PASS' : 'FAIL'}`);
console.log(`• 불변식 실패 건수: ${invariantFailures}건 → ${invariantFailures === 0 ? '✅ PASS' : '❌ FAIL'}`);
if (reasons.length) console.log('  사유:', reasons);
console.log(`ROSE KING EVAL: ${allOk ? 'PASS' : 'FAIL'} (fixtures ${passed}/${fixtures.length}, invariants ${invariantFailures} failures, 1000 games)`);
process.exit(allOk ? 0 : 1);
