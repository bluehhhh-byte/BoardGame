// Azul 변형(forecast·reserve·freeWall) 픽스처 + 8개 조합 × 300판(총 2,400판, 2·3·4인) 불변식 검증
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AzulEngine = require(path.join(ROOT, 'azul', 'js', 'engine.js'));
const { AzulGame, wallColor, wallCol, endBonus, FACTORY_COUNT } = AzulEngine;

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (arr) => arr.slice().sort((a, b) => (a > b ? 1 : a < b ? -1 : 0));
const emptyWall = () => Array.from({ length: 5 }, () => Array(5).fill(false));
const emptyWallColor = () => Array.from({ length: 5 }, () => Array(5).fill(-1));
const emptyLines = () => Array.from({ length: 5 }, () => ({ color: -1, count: 0 }));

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

// 전체 타일 수(색별/총합) 독립 집계: 주머니 + 뚜껑 + 공장 + 가운데 + 다음공장(forecast) + 패턴 + 벽 + 바닥 + 예비칸(reserve)
function countTiles(g) {
  const byColor = [0, 0, 0, 0, 0];
  let invalid = 0;
  const add = (c) => {
    if (Number.isInteger(c) && c >= 0 && c <= 4) byColor[c]++;
    else invalid++;
  };
  for (const c of g.bag) add(c);
  for (const c of g.lid) add(c);
  for (const f of g.factories) for (const c of f) add(c);
  for (const c of g.center) if (c !== 'F') add(c);
  if (Array.isArray(g.nextFactory)) {
    for (const c of g.nextFactory) add(c);
  }
  for (const p of g.players) {
    for (const line of p.lines) {
      for (let i = 0; i < line.count; i++) add(line.color);
    }
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (p.wall[r][c]) {
          const colColor = g.variants.freeWall ? p.wallColor[r][c] : wallColor(r, c);
          add(colColor);
        }
      }
    }
    for (const item of p.floor) {
      if (item !== 'F') add(item);
    }
    if (p.reserve >= 0) add(p.reserve);
  }
  const total = byColor.reduce((s, x) => s + x, 0);
  return { total, byColor, invalid };
}

function bagCountsMatch(g) {
  const bc = g.bagCounts();
  if (!Array.isArray(bc) || bc.length !== 5) return false;
  const expected = [0, 0, 0, 0, 0];
  for (const c of g.bag) {
    if (c < 0 || c > 4) return false;
    expected[c]++;
  }
  const sum = bc.reduce((s, x) => s + x, 0);
  return sum === g.bag.length && eq(bc, expected);
}

// 벽의 어느 열에도 같은 색이 중복되지 않는지 검사
function hasDuplicateColumnColor(g) {
  for (const p of g.players) {
    for (let c = 0; c < 5; c++) {
      const seen = new Set();
      for (let r = 0; r < 5; r++) {
        if (!p.wall[r][c]) continue;
        const colColor = g.variants.freeWall ? p.wallColor[r][c] : wallColor(r, c);
        if (!Number.isInteger(colColor) || colColor < 0 || colColor > 4) return true;
        if (!g.variants.freeWall && p.wallColor[r][c] !== -1 && p.wallColor[r][c] !== colColor) return true;
        if (seen.has(colColor)) return true;
        seen.add(colColor);
      }
    }
  }
  return false;
}

function completedRowCount(wall) {
  let rows = 0;
  for (let r = 0; r < 5; r++) {
    if (wall[r].every(Boolean)) rows++;
  }
  return rows;
}

function expectedWinners(g) {
  let bestScore = -Infinity;
  for (const p of g.players) if (p.score > bestScore) bestScore = p.score;
  const topScore = g.players.map((p, i) => ({ p, i })).filter(({ p }) => p.score === bestScore);
  let bestRows = -1;
  for (const { p } of topScore) {
    const rc = completedRowCount(p.wall);
    if (rc > bestRows) bestRows = rc;
  }
  return topScore.filter(({ p }) => completedRowCount(p.wall) === bestRows).map(({ i }) => i);
}

function arrEq(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// clone() 전후 상태 완전 동등 비교 (log 제외)
function sameGameState(a, b) {
  if (
    a.numPlayers !== b.numPlayers ||
    a.seed !== b.seed ||
    a._rngState !== b._rngState ||
    a.markerInCenter !== b.markerInCenter ||
    a.startPlayer !== b.startPlayer ||
    a.current !== b.current ||
    a.round !== b.round ||
    a.isOver !== b.isOver ||
    a.variants.forecast !== b.variants.forecast ||
    a.variants.reserve !== b.variants.reserve ||
    a.variants.freeWall !== b.variants.freeWall
  ) return false;

  if (
    !arrEq(a.bag, b.bag) ||
    !arrEq(a.lid, b.lid) ||
    !arrEq(a.center, b.center) ||
    !arrEq(a.nextFactory, b.nextFactory) ||
    !arrEq(a.winners, b.winners)
  ) return false;

  if (a.factories.length !== b.factories.length) return false;
  for (let i = 0; i < a.factories.length; i++) {
    if (!arrEq(a.factories[i], b.factories[i])) return false;
  }

  for (let i = 0; i < a.numPlayers; i++) {
    const pa = a.players[i], pb = b.players[i];
    if (
      pa.score !== pb.score ||
      pa.hasMarker !== pb.hasMarker ||
      pa.reserve !== pb.reserve ||
      !arrEq(pa.floor, pb.floor)
    ) return false;
    for (let r = 0; r < 5; r++) {
      const la = pa.lines[r], lb = pb.lines[r];
      if (la.color !== lb.color || la.count !== lb.count || la.col !== lb.col) return false;
      if (!arrEq(pa.wall[r], pb.wall[r]) || !arrEq(pa.wallColor[r], pb.wallColor[r])) return false;
    }
    if (Boolean(pa.bonus) !== Boolean(pb.bonus)) return false;
    if (pa.bonus && (
      pa.bonus.rows !== pb.bonus.rows ||
      pa.bonus.cols !== pb.bonus.cols ||
      pa.bonus.colors !== pb.bonus.colors ||
      pa.bonus.total !== pb.bonus.total
    )) return false;
  }
  return true;
}

function snapshotState(g) {
  return {
    numPlayers: g.numPlayers,
    variants: g.variants,
    seed: g.seed,
    _rngState: g._rngState,
    bag: g.bag,
    lid: g.lid,
    factories: g.factories,
    center: g.center,
    nextFactory: g.nextFactory,
    markerInCenter: g.markerInCenter,
    startPlayer: g.startPlayer,
    current: g.current,
    round: g.round,
    isOver: g.isOver,
    winners: g.winners,
    players: g.players,
  };
}

function blankGame(players = 2, seed = 1, variants = {}) {
  const g = new AzulGame({ players, seed, variants });
  g.bag = [];
  g.lid = [];
  g.factories = Array.from({ length: FACTORY_COUNT[players] }, () => []);
  g.center = [];
  g.nextFactory = [];
  g.markerInCenter = true;
  g.current = 0;
  g.startPlayer = 0;
  g.round = 1;
  g.isOver = false;
  g.winners = [];
  for (const p of g.players) {
    p.score = 0;
    p.lines = emptyLines();
    p.wall = emptyWall();
    p.wallColor = emptyWallColor();
    p.floor = [];
    p.hasMarker = false;
    p.reserve = -1;
    delete p.bonus;
  }
  return g;
}

function fillBagTo100(g) {
  const { byColor } = countTiles(g);
  for (let c = 0; c < 5; c++) {
    for (let k = byColor[c]; k < 20; k++) g.bag.push(c);
  }
}

const fixtures = [];
const fx = (name, fn) => fixtures.push([name, fn]);

// 1. forecast 변형 검증
fx('1. [forecast] nextFactory 4개 예고 → 2라운드 공장 0 정확 일치, bagCounts 합계 및 tileCount 100 유지', () => {
  const g = new AzulGame({ players: 2, seed: 42, variants: { forecast: true } });
  if (g.round !== 1 || g.nextFactory.length !== 4) return false;
  if (!bagCountsMatch(g)) return false;
  const tc1 = countTiles(g);
  if (g.tileCount() !== 100 || tc1.invalid !== 0 || tc1.total !== 100 || !eq(tc1.byColor, [20, 20, 20, 20, 20])) {
    return false;
  }

  const savedNext = g.nextFactory.slice();
  let steps = 0;
  while (g.round === 1 && !g.isOver && steps < 100) {
    const moves = g.legalMoves();
    if (!moves.length) return false;
    g.play(moves[(steps * 3) % moves.length]);
    steps++;
    if (g.tileCount() !== 100 || !bagCountsMatch(g)) return false;
  }

  const tc2 = countTiles(g);
  return (
    g.round === 2 &&
    !g.isOver &&
    eq(g.factories[0], savedNext) &&
    g.nextFactory.length === 4 &&
    bagCountsMatch(g) &&
    g.tileCount() === 100 &&
    tc2.invalid === 0 &&
    tc2.total === 100 &&
    eq(tc2.byColor, [20, 20, 20, 20, 20])
  );
});

// 2. reserve 변형 검증
fx('2. [reserve] 1개 보관·나머지 배치, 찬 상태 reserve:true 금지, 사용 시 차례 소모·라운드 미종료, 라운드 경계 유지', () => {
  // 2-A. reserve:true 로 가져오면 1개는 예비칸, 나머지는 패턴 줄에 배치
  const g = blankGame(2, 10, { reserve: true });
  g.factories[0] = [0, 0, 0, 1];
  g.factories[1] = [2, 2, 3, 4];
  fillBagTo100(g);

  const initMoves = g.legalMoves();
  const hasReserveTake = initMoves.some(
    (m) => m.source === 0 && m.color === 0 && m.reserve === true && m.line === 1
  );
  if (!hasReserveTake) return false;

  g.play({ source: 0, color: 0, reserve: true, line: 1 });
  const afterReserveTake =
    g.players[0].reserve === 0 &&
    g.players[0].lines[1].color === 0 &&
    g.players[0].lines[1].count === 2 &&
    g.players[0].floor.length === 0 &&
    g.current === 1 &&
    g.tileCount() === 100;
  if (!afterReserveTake) return false;

  // 1번이 공장 1에서 가져가고 다시 0번 차례
  g.play({ source: 1, color: 2, line: 1 });
  if (g.current !== 0) return false;

  // 2-B. 예비칸이 찬 상태에서는 어떤 합법 수에도 reserve:true 없음 + 강제 실행 시 예외
  const movesWhileFull = g.legalMoves();
  const noReserveWhileFull =
    !movesWhileFull.some((m) => m.reserve === true) &&
    throwsError(() => g.clone().play({ source: 'center', color: 1, line: 0, reserve: true })) &&
    movesWhileFull.some((m) => m.source === 'reserve' && m.color === 0 && m.line === 0);
  if (!noReserveWhileFull) return false;

  // 2-C. 예비칸을 쓰지 않고 라운드를 끝내도 예비 타일은 다음 라운드까지 유지
  // 현재 center = [1, 3, 4]
  g.play({ source: 'center', color: 1, line: 0 });
  g.play({ source: 'center', color: 3, line: 0 });
  g.play({ source: 'center', color: 4, line: 'floor' }); // 라운드 1 종료
  const persistedAcrossRound =
    g.round === 2 &&
    !g.isOver &&
    g.players[0].reserve === 0 &&
    g.tileCount() === 100;
  if (!persistedAcrossRound) return false;

  // 2-D. {source:'reserve', color, line} 은 타일을 배치하고 차례를 넘기며 라운드를 끝내지 않음
  const g2 = blankGame(2, 11, { reserve: true });
  g2.factories[0] = [1, 1, 2, 2];
  g2.players[0].reserve = 3;
  fillBagTo100(g2);

  g2.play({ source: 'reserve', color: 3, line: 2 });
  const midUseOk =
    g2.players[0].reserve === -1 &&
    g2.players[0].lines[2].color === 3 &&
    g2.players[0].lines[2].count === 1 &&
    g2.current === 1 &&
    g2.round === 1 &&
    g2.tileCount() === 100;

  // 공장·가운데가 모두 빈 상태에서도 reserve 사용은 라운드를 절대 끝내지 않고 차례만 넘김
  const g3 = blankGame(2, 12, { reserve: true });
  g3.players[0].reserve = 4;
  fillBagTo100(g3);
  g3.play({ source: 'reserve', color: 4, line: 0 });
  const neverEndsRoundOk =
    g3.round === 1 &&
    !g3.isOver &&
    g3.current === 1 &&
    g3.players[0].reserve === -1 &&
    g3.players[0].lines[0].color === 4 &&
    g3.players[0].lines[0].count === 1 &&
    g3.tileCount() === 100;

  return midUseOk && neverEndsRoundOk;
});

// 3. freeWall 변형 검증
fx('3. [freeWall] 줄 완성 시 col 필수, 벽·예약 열 충돌 제외, 라운드 종료 후 wall/wallColor 반영, endBonus(player, true)', () => {
  // 3-A. 열 선택 제약 검증
  const g = blankGame(2, 20, { freeWall: true });
  // (0,1)에 색 2 이미 존재 → 1열 제외
  g.players[0].wall[0][1] = true;
  g.players[0].wallColor[0][1] = 2;
  // (2,3)에 색 4 이미 존재 → 2행 3열 점유로 제외
  g.players[0].wall[2][3] = true;
  g.players[0].wallColor[2][3] = 4;
  // 0행 패턴 줄이 이번 라운드에 색 2로 완성되어 4열 예약 → 4열 제외
  g.players[0].lines[0] = { color: 2, count: 1, col: 4 };
  // 2행 패턴 줄에 색 2가 2개 있음 → 1개 추가 시 완성
  g.players[0].lines[2] = { color: 2, count: 2 };
  g.center = [2];
  g.markerInCenter = false;
  g.players[1].hasMarker = true;
  fillBagTo100(g);

  const moves = g.legalMoves();
  const line2Moves = moves.filter((m) => m.source === 'center' && m.color === 2 && m.line === 2);
  const legalCols = sorted(line2Moves.map((m) => m.col));
  const colsCheck =
    line2Moves.every((m) => Number.isInteger(m.col)) &&
    eq(legalCols, [0, 2]);

  // col 누락 또는 금지 열(1, 3, 4)은 모두 예외 발생
  const rejectBadCols =
    throwsError(() => g.clone().play({ source: 'center', color: 2, line: 2 })) &&
    throwsError(() => g.clone().play({ source: 'center', color: 2, line: 2, col: 1 })) &&
    throwsError(() => g.clone().play({ source: 'center', color: 2, line: 2, col: 3 })) &&
    throwsError(() => g.clone().play({ source: 'center', color: 2, line: 2, col: 4 }));

  // 3-B. 합법 열(col: 2)로 완성 → 라운드 종료 후 wall/wallColor 지정 열에 반영
  g.play({ source: 'center', color: 2, line: 2, col: 2 });
  const afterRoundEnd =
    g.round === 2 &&
    g.players[0].wall[0][4] === true &&
    g.players[0].wallColor[0][4] === 2 &&
    g.players[0].wall[2][2] === true &&
    g.players[0].wallColor[2][2] === 2 &&
    g.players[0].lines[0].count === 0 &&
    g.players[0].lines[0].col === undefined &&
    g.players[0].lines[2].count === 0 &&
    g.players[0].lines[2].col === undefined &&
    g.tileCount() === 100;

  // 3-C. endBonus(player, true) 가 wallColor 기반으로 같은 색 5개(+10)를 계산
  const wall = emptyWall();
  const wc = emptyWallColor();
  // 색 0을 역대각선 (0,4),(1,3),(2,2),(3,1),(4,0)에 배치 (기본 wallCol과 다른 위치)
  for (let r = 0; r < 5; r++) {
    const c = 4 - r;
    wall[r][c] = true;
    wc[r][c] = 0;
  }
  // 0행 완성(색 4,3,2,1,0) + 0열 완성(색 4,1,2,3,0) → 가로 1줄(+2), 세로 1줄(+7), 색0 완성(+10) = 19점
  const row0Colors = [4, 3, 2, 1, 0];
  for (let c = 0; c < 5; c++) {
    wall[0][c] = true;
    wc[0][c] = row0Colors[c];
  }
  const col0Colors = [4, 1, 2, 3, 0];
  for (let r = 0; r < 5; r++) {
    wall[r][0] = true;
    wc[r][0] = col0Colors[r];
  }
  const bFree = endBonus({ wall, wallColor: wc }, true);
  const bStd = endBonus({ wall, wallColor: wc }, false);
  const bonusOk =
    bFree.rows === 1 &&
    bFree.cols === 1 &&
    bFree.colors === 1 &&
    bFree.total === 19 &&
    bStd.colors === 0;

  return colsCheck && rejectBadCols && afterRoundEnd && bonusOk;
});

// 4. 기본 규칙(변형 없음) 바이트 수준 동등성 검증
fx('4. [default] variants 미지정 vs variants:{} vs 모두 false — 동일 시드·수순 완전 일치', () => {
  for (const players of [2, 3, 4]) {
    const seed = 700 + players;
    const gNone = new AzulGame({ players, seed });
    const gEmpty = new AzulGame({ players, seed, variants: {} });
    const gFalse = new AzulGame({ players, seed, variants: { forecast: false, reserve: false, freeWall: false } });

    if (
      !eq(snapshotState(gNone), snapshotState(gEmpty)) ||
      !eq(snapshotState(gNone), snapshotState(gFalse))
    ) return false;

    const rng = mulberry32(9000 + players);
    let turns = 0;
    while (!gNone.isOver && turns < 1000) {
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
    const scoresNone = gNone.players.map((p) => p.score);
    const scoresEmpty = gEmpty.players.map((p) => p.score);
    const scoresFalse = gFalse.players.map((p) => p.score);
    if (!eq(scoresNone, scoresEmpty) || !eq(scoresNone, scoresFalse)) return false;
  }
  return true;
});

// ---- 8개 변형 조합 × 300판(총 2,400판, 2·3·4인) 무작위 합법 수 불변식 검증 ----
const COMBOS = [];
for (const forecast of [false, true]) {
  for (const reserve of [false, true]) {
    for (const freeWall of [false, true]) {
      COMBOS.push({ forecast, reserve, freeWall });
    }
  }
}

const GAMES_PER_COMBO = 300;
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
    [
      variants.forecast ? 'forecast' : null,
      variants.reserve ? 'reserve' : null,
      variants.freeWall ? 'freeWall' : null,
    ]
      .filter(Boolean)
      .join('+') || 'default';
  const failBefore = invariantFailures;

  for (let n = 0; n < GAMES_PER_COMBO; n++) {
    totalGames++;
    const players = [2, 3, 4][n % 3];
    const rng = mulberry32(10000 + ci * 1000 + n);
    const g = new AzulGame({ players, seed: ci * 1000 + n + 1, variants });

    if (g.tileCount() !== 100) {
      bad(`[${label}] 판 ${n}(${players}인): 초기 tileCount=${g.tileCount()}`);
      continue;
    }

    let turns = 0;
    while (!g.isOver && turns < 2000) {
      const moves = g.legalMoves();
      if (!Array.isArray(moves) || moves.length === 0) {
        bad(`[${label}] 판 ${n}(${players}인): 종료 전 합법 수 없음 (턴 ${turns})`);
        break;
      }
      const move = moves[Math.floor(rng() * moves.length)];
      const cloned = g.clone();
      try {
        g.play(move);
        cloned.play(move);
      } catch (e) {
        bad(`[${label}] 판 ${n}(${players}인) 턴 ${turns}: 합법 수 실행 예외 ${e.message}`);
        break;
      }
      turns++;

      // 불변식 1: clone() 후 같은 수 실행 시 상태 완전 일치
      if (!sameGameState(g, cloned)) {
        bad(`[${label}] 판 ${n}(${players}인) 턴 ${turns}: clone() 후 동일 수 실행 상태 불일치`);
        break;
      }

      // 불변식 2: tileCount() === 100 및 색별 20개 보존
      const tc = countTiles(g);
      if (tc.invalid !== 0 || tc.total !== 100 || !eq(tc.byColor, [20, 20, 20, 20, 20]) || g.tileCount() !== 100) {
        bad(
          `[${label}] 판 ${n}(${players}인) 턴 ${turns}: 타일 100 보존 위반 tileCount=${g.tileCount()} total=${tc.total} colors=${tc.byColor}`
        );
        break;
      }

      // 불변식 3: 어떤 열에도 중복 색 없음
      if (hasDuplicateColumnColor(g)) {
        bad(`[${label}] 판 ${n}(${players}인) 턴 ${turns}: 벽 세로 열 중복 색 발생`);
        break;
      }

      // 불변식 4: bagCounts() 합계, 점수·바닥·예비칸·nextFactory 정합성
      if (!bagCountsMatch(g)) {
        bad(`[${label}] 판 ${n}(${players}인) 턴 ${turns}: bagCounts() 불일치`);
        break;
      }
      if (!variants.forecast && g.nextFactory.length !== 0) {
        bad(`[${label}] 판 ${n}(${players}인) 턴 ${turns}: forecast 꺼짐 상태에서 nextFactory 비어있지 않음`);
        break;
      }
      let pBad = false;
      for (let pi = 0; pi < players; pi++) {
        const p = g.players[pi];
        if (!Number.isInteger(p.score) || p.score < 0 || p.floor.length > 7) {
          bad(`[${label}] 판 ${n}(${players}인) 턴 ${turns}: P${pi} 점수(${p.score})/바닥(${p.floor.length}) 오류`);
          pBad = true;
          break;
        }
        if (!variants.reserve && p.reserve !== -1) {
          bad(`[${label}] 판 ${n}(${players}인) 턴 ${turns}: reserve 꺼짐 상태에서 P${pi}.reserve=${p.reserve}`);
          pBad = true;
          break;
        }
        if (p.reserve < -1 || p.reserve > 4) {
          bad(`[${label}] 판 ${n}(${players}인) 턴 ${turns}: P${pi}.reserve 범위 오류 (${p.reserve})`);
          pBad = true;
          break;
        }
      }
      if (pBad) break;
    }

    // 불변식 5: 게임 종료 보장 + 가로줄 완성자 존재 + 승자 일치
    if (!g.isOver) {
      bad(`[${label}] 판 ${n}(${players}인): ${turns}턴 내 종료되지 않음`);
    } else {
      const anyFullRow = g.players.some((p) => completedRowCount(p.wall) >= 1);
      if (!anyFullRow) {
        bad(`[${label}] 판 ${n}(${players}인): 가로줄 완성자 없이 종료됨`);
      }
      const expW = expectedWinners(g);
      if (!eq(sorted(g.winners), sorted(expW))) {
        bad(`[${label}] 판 ${n}(${players}인): 승자 불일치 ${JSON.stringify(g.winners)} vs ${JSON.stringify(expW)}`);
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

console.log('\n• 변형 조합별 불변식 (각 300판, 2·3·4인):');
for (const { label, failures } of comboSummary) {
  console.log(`  - ${label.padEnd(26)} : ${failures === 0 ? '✅ PASS' : `❌ FAIL (${failures}건)`}`);
}

const allOk = passed === fixtures.length && invariantFailures === 0;
console.log(`\n• 변형 픽스처     : ${passed}/${fixtures.length} ${passed === fixtures.length ? 'PASS' : 'FAIL'}`);
console.log(`• 불변식 실패 건수: ${invariantFailures}건 (총 ${totalGames}판) → ${invariantFailures === 0 ? '✅ PASS' : '❌ FAIL'}`);
if (reasons.length) console.log('  사유:', reasons);
console.log(
  `AZUL VARIANTS EVAL: ${allOk ? 'PASS' : 'FAIL'} (fixtures ${passed}/${fixtures.length}, invariants ${invariantFailures} failures, ${totalGames} games)`
);
process.exit(allOk ? 0 : 1);
