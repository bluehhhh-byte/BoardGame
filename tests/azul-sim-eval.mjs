// Azul 엔진 규칙 픽스처(9개) + 1,000판(2·3·4인) 불변식 검증
// 스펙: docs/spec/azul-rules.md, API 계약: docs/spec/azul-rose-dev-plan.md
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AzulEngine = require(path.join(ROOT, 'azul', 'js', 'engine.js'));
const { AzulGame, wallColor, wallCol, FLOOR_PENALTY, FACTORY_COUNT } = AzulEngine;

// 계약상 AzulEngine 또는 인스턴스에 있을 수 있는 헬퍼 안전 해석
const scoreTilePlacement =
  AzulEngine.scoreTilePlacement ||
  AzulGame.scoreTilePlacement ||
  ((wall, row, col) => new AzulGame({ players: 2, seed: 1 }).scoreTilePlacement(wall, row, col));
const endBonus =
  AzulEngine.endBonus ||
  AzulGame.endBonus ||
  ((player) => new AzulGame({ players: 2, seed: 1 }).endBonus(player));

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (arr) => arr.slice().sort((a, b) => (a > b ? 1 : a < b ? -1 : 0));
const emptyWall = () => Array.from({ length: 5 }, () => Array(5).fill(false));
const emptyLines = () => Array.from({ length: 5 }, () => ({ color: -1, count: 0 }));

// 전체 타일 수(색별/총합) 독립 집계: 주머니 + 뚜껑 + 공장 + 가운데 + 패턴 + 벽 + 바닥('F' 제외)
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
  for (const p of g.players) {
    for (const line of p.lines) {
      for (let i = 0; i < line.count; i++) add(line.color);
    }
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (p.wall[r][c]) add(wallColor(r, c));
      }
    }
    for (const item of p.floor) {
      if (item !== 'F') add(item);
    }
  }
  const total = byColor.reduce((s, x) => s + x, 0);
  return { total, byColor, invalid };
}

// 픽스처용 깨끗한 상태 생성 (타일 총합 100 보존이 필요하면 fillBagTo100 호출)
function blankGame(players = 2, seed = 1) {
  const g = new AzulGame({ players, seed });
  g.bag = [];
  g.lid = [];
  g.factories = Array.from({ length: FACTORY_COUNT[players] }, () => []);
  g.center = [];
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
    p.floor = [];
    p.hasMarker = false;
  }
  return g;
}

function fillBagTo100(g) {
  const { byColor } = countTiles(g);
  for (let c = 0; c < 5; c++) {
    for (let k = byColor[c]; k < 20; k++) g.bag.push(c);
  }
}

function throwsError(fn) {
  try {
    fn();
    return false;
  } catch (e) {
    return e instanceof Error;
  }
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

const fixtures = [];
const fx = (name, fn) => fixtures.push([name, fn]);

// 1. 공장 선택 시 나머지 타일이 가운데로 이동
fx('1. 공장 선택 시 나머지 타일이 가운데로 이동', () => {
  const g = blankGame(2, 1);
  g.factories[0] = [0, 0, 1, 2];
  g.factories[1] = [3, 3, 4, 4];
  fillBagTo100(g);

  const events = g.play({ source: 0, color: 0, line: 1 });
  return (
    Array.isArray(events) &&
    g.factories[0].length === 0 &&
    eq(sorted(g.center), [1, 2]) &&
    g.players[0].lines[1].color === 0 &&
    g.players[0].lines[1].count === 2 &&
    g.markerInCenter === true &&
    g.current === 1
  );
});

// 2. 가운데 첫 선택자만 시작 마커를 받고 바닥 왼쪽 빈칸에 놓임
fx('2. 가운데 첫 선택자만 시작 마커를 받고 바닥 왼쪽 빈칸에 놓임', () => {
  const g = blankGame(2, 2);
  g.factories[0] = [4, 4, 4, 4];
  g.center = [1, 2];
  g.players[0].floor = [3]; // 이미 1칸 차 있어 가장 왼쪽 빈칸은 인덱스 1
  fillBagTo100(g);

  g.play({ source: 'center', color: 1, line: 0 });
  const afterFirst =
    g.markerInCenter === false &&
    g.players[0].hasMarker === true &&
    eq(g.players[0].floor, [3, 'F']);

  g.play({ source: 'center', color: 2, line: 0 });
  const afterSecond =
    g.players[1].hasMarker === false &&
    !g.players[1].floor.includes('F') &&
    g.players[0].hasMarker === true;

  // 바닥 7칸이 다 찬 상태에서 첫 가운데 선택: 마커는 가져가되 바닥은 7칸 초과 금지
  const g2 = blankGame(2, 3);
  g2.factories[0] = [4, 4, 4, 4];
  g2.center = [1];
  g2.players[0].floor = [0, 0, 0, 2, 2, 2, 3];
  fillBagTo100(g2);
  g2.play({ source: 'center', color: 1, line: 0 });
  const fullFloorOk =
    g2.markerInCenter === false &&
    g2.players[0].hasMarker === true &&
    g2.players[0].floor.length === 7;

  return afterFirst && afterSecond && fullFloorOk;
});

// 3. 벽에 이미 있는 색은 해당 패턴 라인 금지
fx('3. 벽에 이미 있는 색은 해당 패턴 라인 금지', () => {
  const g = blankGame(2, 4);
  g.factories[0] = [0, 1, 2, 3];
  // 1행 벽에 이미 색 0 존재
  g.players[0].wall[1][wallCol(1, 0)] = true;
  // 2행 패턴 라인에는 이미 색 1이 놓여 있음
  g.players[0].lines[2] = { color: 1, count: 1 };
  fillBagTo100(g);

  const moves = g.legalMoves();
  const has = (source, color, line) =>
    moves.some((m) => m.source === source && m.color === color && m.line === line);

  return (
    !has(0, 0, 1) && // 벽 중복 금지
    !has(0, 0, 2) && // 다른 색이 있는 줄 금지
    has(0, 0, 0) &&
    has(0, 0, 'floor') &&
    has(0, 1, 2) &&
    throwsError(() => g.play({ source: 0, color: 0, line: 1 })) &&
    throwsError(() => g.play({ source: 0, color: 0, line: 2 }))
  );
});

// 4. 넘친 타일이 바닥 → 바닥 7칸 초과분은 뚜껑(감점 없음)
fx('4. 넘친 타일이 바닥 → 바닥 7칸 초과분은 뚜껑(감점 없음)', () => {
  const g = blankGame(2, 5);
  g.factories[0] = [0, 0, 0, 0];
  g.factories[1] = [1, 1, 1, 1];
  g.players[0].score = 20;
  g.players[0].floor = [2, 2, 2, 2, 2]; // 5칸 점유
  fillBagTo100(g);

  // 색 0 네 개를 0행(1칸)에 놓으면 1개 안착 + 3개 넘침 → 2개 바닥(총 7칸) + 1개 뚜껑
  g.play({ source: 0, color: 0, line: 0 });
  const midOk =
    g.players[0].lines[0].count === 1 &&
    g.players[0].floor.length === 7 &&
    eq(g.lid, [0]);

  // 마지막 공장 비워 라운드 종료 → 바닥 감점은 정확히 7칸(-14)만, 0행 벽 배치 +1점 → 20+1-14=7
  g.play({ source: 1, color: 1, line: 'floor' });
  const penaltySum = FLOOR_PENALTY.reduce((s, x) => s + x, 0); // -14
  const endOk = penaltySum === -14 && g.players[0].score === 20 + 1 - 14 && g.players[0].floor.length === 0;

  return midOk && endOk;
});

// 5. 인접 점수(단독 1, 가로만, 세로만, 가로+세로)
fx('5. 인접 점수(단독 1, 가로만, 세로만, 가로+세로)', () => {
  // 단독 1
  const w1 = emptyWall();
  w1[2][2] = true;
  const sSingle = scoreTilePlacement(w1, 2, 2);

  // 비연속 타일은 무시
  const wGap = emptyWall();
  wGap[2][0] = true;
  wGap[2][2] = true;
  wGap[2][4] = true;
  const sGap = scoreTilePlacement(wGap, 2, 2);

  // 가로만 (길이 3)
  const wH = emptyWall();
  wH[2][0] = true; wH[2][1] = true; wH[2][2] = true;
  const sHoriz = scoreTilePlacement(wH, 2, 2);

  // 세로만 (길이 4)
  const wV = emptyWall();
  wV[0][2] = true; wV[1][2] = true; wV[2][2] = true; wV[3][2] = true;
  const sVert = scoreTilePlacement(wV, 2, 2);

  // 가로(4) + 세로(3) = 7 (룰북 예시)
  const wHV = emptyWall();
  wHV[2][0] = true; wHV[2][1] = true; wHV[2][2] = true; wHV[2][3] = true;
  wHV[1][2] = true; wHV[3][2] = true;
  const sBoth = scoreTilePlacement(wHV, 2, 2);

  // 실제 라운드 종료 play()를 통한 벽 점수 반영도 검증
  const g = blankGame(2, 6);
  const c22 = wallColor(2, 2);
  g.players[0].wall[2][0] = true; g.players[0].wall[2][1] = true; g.players[0].wall[2][3] = true;
  g.players[0].wall[1][2] = true; g.players[0].wall[3][2] = true;
  g.players[0].lines[2] = { color: c22, count: 2 };
  g.center = [c22];
  g.markerInCenter = false;
  g.players[1].hasMarker = true;
  fillBagTo100(g);
  g.play({ source: 'center', color: c22, line: 2 });

  return (
    sSingle === 1 &&
    sGap === 1 &&
    sHoriz === 3 &&
    sVert === 4 &&
    sBoth === 7 &&
    g.players[0].wall[2][2] === true &&
    g.players[0].score === 7
  );
});

// 6. 점수 0 하한
fx('6. 점수 0 하한', () => {
  const g = blankGame(2, 7);
  g.center = [0];
  g.players[0].score = 2;
  g.players[0].floor = [1, 1, 1, 1]; // -6 + (마커+타일 추가 감점)
  fillBagTo100(g);

  g.play({ source: 'center', color: 0, line: 'floor' });
  return g.players[0].score === 0;
});

// 7. 주머니 비면 뚜껑에서 재충전, 그래도 부족하면 부분 채움
fx('7. 주머니 비면 뚜껑에서 재충전, 그래도 부족하면 부분 채움', () => {
  // Case A: 주머니 3 + 뚜껑 20 → 공장 5개(20칸) 모두 채우고 주머니 3, 뚜껑 0
  const gA = blankGame(2, 8);
  gA.center = [2];
  gA.markerInCenter = false;
  gA.players[0].hasMarker = true;
  gA.bag = [0, 1, 2];
  gA.lid = [3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1];
  // 미완성 4행에 넣어 뚜껑에 추가 타일이 안 가도록 함
  gA.play({ source: 'center', color: 2, line: 4 });
  const sumFactoriesA = gA.factories.reduce((s, f) => s + f.length, 0);
  const okA =
    !gA.isOver &&
    sumFactoriesA === 20 &&
    gA.factories.every((f) => f.length === 4) &&
    gA.bag.length === 3 &&
    gA.lid.length === 0;

  // Case B: 주머니 2 + 뚜껑 5 = 총 7개(20칸보다 부족) → 부분 채움 후 라운드 진행 가능
  const gB = blankGame(2, 9);
  gB.center = [2];
  gB.markerInCenter = false;
  gB.players[0].hasMarker = true;
  gB.bag = [0, 1];
  gB.lid = [2, 3, 4, 0, 1];
  gB.play({ source: 'center', color: 2, line: 4 });
  const sumFactoriesB = gB.factories.reduce((s, f) => s + f.length, 0);
  const okB =
    !gB.isOver &&
    sumFactoriesB === 7 &&
    gB.factories.every((f) => f.length <= 4) &&
    gB.bag.length === 0 &&
    gB.lid.length === 0 &&
    gB.legalMoves().length > 0;

  return okA && okB;
});

// 8. 가로줄 완성 라운드 종료 + 보너스(2/7/10) + 동점 규칙
fx('8. 가로줄 완성 라운드 종료 + 보너스(2/7/10) + 동점 규칙', () => {
  // 8-A. endBonus(player): 가로 2줄(+4) + 세로 1줄(+7) + 색 0 완성(+10) = 21
  const wall = emptyWall();
  for (let c = 0; c < 5; c++) { wall[0][c] = true; wall[1][c] = true; } // 가로 2줄
  for (let r = 0; r < 5; r++) wall[r][0] = true; // 세로 1줄 (0열)
  for (let r = 0; r < 5; r++) wall[r][wallCol(r, 0)] = true; // 색 0 5칸 완성
  const bonus = endBonus({ wall });
  // 계약상 {rows, cols, colors, total}가 개수 또는 점수 어느 쪽이든 정확히 검증
  const bonusOk =
    bonus.total === 21 &&
    ((bonus.rows === 4 && bonus.cols === 7 && bonus.colors === 10) ||
      (bonus.rows === 2 && bonus.cols === 1 && bonus.colors === 1));

  // 8-B. 동점 시 완성 가로줄 많은 플레이어 승
  const g1 = blankGame(2, 10);
  // 0번: 0행 0..3열 이미 완성, 0행 패턴 라인에 색4(=0행 4열) 완성 → 벽 +5점 + 가로줄 보너스 +2점 = +7점
  for (let c = 0; c < 4; c++) g1.players[0].wall[0][c] = true;
  g1.players[0].lines[0] = { color: wallColor(0, 4), count: 1 };
  g1.players[0].score = 10; // 최종 17점, 가로줄 1개
  g1.players[1].score = 17; // 최종 17점, 가로줄 0개
  g1.center = [0];
  g1.markerInCenter = false;
  g1.players[0].hasMarker = true;
  g1.current = 1;
  fillBagTo100(g1);
  g1.play({ source: 'center', color: 0, line: 4 }); // 1번 미완성 줄에 놓으며 라운드 종료
  const tieRowWinOk =
    g1.isOver === true &&
    g1.players[0].score === 17 &&
    g1.players[1].score === 17 &&
    eq(g1.winners, [0]);

  // 8-C. 점수도 완성 가로줄 수도 같으면 공동 승리
  const g2 = blankGame(2, 11);
  for (let c = 0; c < 4; c++) {
    g2.players[0].wall[0][c] = true;
    g2.players[1].wall[0][c] = true;
  }
  g2.players[0].lines[0] = { color: wallColor(0, 4), count: 1 };
  g2.players[1].lines[0] = { color: wallColor(0, 4), count: 1 };
  g2.players[0].score = 10;
  g2.players[1].score = 10;
  g2.center = [0];
  g2.markerInCenter = false;
  g2.players[0].hasMarker = true;
  g2.current = 1;
  fillBagTo100(g2);
  g2.play({ source: 'center', color: 0, line: 4 });
  const sharedWinOk =
    g2.isOver === true &&
    g2.players[0].score === 17 &&
    g2.players[1].score === 17 &&
    eq(sorted(g2.winners), [0, 1]);

  return bonusOk && tieRowWinOk && sharedWinOk;
});

// 9. 불변식: 전체 타일 수 100개 보존(주머니+공장+가운데+패턴+벽+바닥+뚜껑)
fx('9. 불변식: 전체 타일 수 100개 보존(색별 20개 + tileCount() 일치)', () => {
  for (const players of [2, 3, 4]) {
    const g = new AzulGame({ players, seed: 100 + players });
    let turns = 0;
    while (!g.isOver && turns < 600) {
      const c = countTiles(g);
      if (c.invalid !== 0 || c.total !== 100 || !eq(c.byColor, [20, 20, 20, 20, 20]) || g.tileCount() !== 100) {
        return false;
      }
      const moves = g.legalMoves();
      if (moves.length === 0) return false;
      g.play(moves[(turns * 7) % moves.length]);
      turns++;
    }
    const cEnd = countTiles(g);
    if (!g.isOver || cEnd.total !== 100 || !eq(cEnd.byColor, [20, 20, 20, 20, 20]) || g.tileCount() !== 100) {
      return false;
    }
  }
  return true;
});

// ---- 1,000판 무작위 합법 수 불변식 검증 (2·3·4인 혼합) ----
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

// 벽 색/열 역함수 계약 검증
for (let r = 0; r < 5; r++) {
  for (let c = 0; c < 5; c++) {
    const colColor = wallColor(r, c);
    if (colColor !== (c - r + 5) % 5 || wallCol(r, colColor) !== c) {
      bad(`벽 색 매핑 오류 (${r},${c})`);
    }
  }
}

for (let n = 0; n < 1000; n++) {
  const players = [2, 3, 4][n % 3];
  const rng = mulberry32(1000 + n);
  const g = new AzulGame({ players, seed: n + 1 });

  if (g.factories.length !== FACTORY_COUNT[players]) {
    bad(`판 ${n}(${players}인): 공장 수 불일치 ${g.factories.length}`);
  }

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

    // 불변식 1: 타일 100개(색별 20개) 보존 + tileCount() === 100
    const tc = countTiles(g);
    if (tc.invalid !== 0 || tc.total !== 100 || !eq(tc.byColor, [20, 20, 20, 20, 20]) || g.tileCount() !== 100) {
      bad(`판 ${n} 턴 ${turns}: 타일 보존 위반 total=${tc.total} tileCount=${g.tileCount()} colors=${tc.byColor}`);
      break;
    }

    // 불변식 2~3: 점수 ≥ 0, 바닥 ≤ 7, 벽 색/패턴 라인 정합성
    let pBad = false;
    for (let pi = 0; pi < players; pi++) {
      const p = g.players[pi];
      if (!Number.isInteger(p.score) || p.score < 0) {
        bad(`판 ${n} 턴 ${turns}: P${pi} 점수 음수/비정수 (${p.score})`);
        pBad = true;
        break;
      }
      if (p.floor.length > 7) {
        bad(`판 ${n} 턴 ${turns}: P${pi} 바닥 7칸 초과 (${p.floor.length})`);
        pBad = true;
        break;
      }
      if (p.wall.length !== 5 || p.wall.some((row) => row.length !== 5)) {
        bad(`판 ${n} 턴 ${turns}: P${pi} 벽 크기 오류`);
        pBad = true;
        break;
      }
      for (let r = 0; r < 5; r++) {
        const line = p.lines[r];
        if (line.count < 0 || line.count > r + 1) {
          bad(`판 ${n} 턴 ${turns}: P${pi} ${r}행 타일 수 범위 초과 (${line.count})`);
          pBad = true;
          break;
        }
        if (line.count > 0) {
          if (line.color < 0 || line.color > 4) {
            bad(`판 ${n} 턴 ${turns}: P${pi} ${r}행 색 오류 (${line.color})`);
            pBad = true;
            break;
          }
          const wc = wallCol(r, line.color);
          if (p.wall[r][wc]) {
            bad(`판 ${n} 턴 ${turns}: P${pi} ${r}행 벽에 이미 있는 색(${line.color})이 패턴 라인에 존재`);
            pBad = true;
            break;
          }
        }
      }
      if (pBad) break;
    }
    if (pBad) break;
  }

  // 불변식 4: 게임 종료 보장 + 종료 조건(최소 1명 가로줄 완성) + 승자 일치
  if (!g.isOver) {
    bad(`판 ${n}(${players}인): ${turns}턴 내 종료되지 않음`);
  } else {
    const anyFullRow = g.players.some((p) => completedRowCount(p.wall) >= 1);
    if (!anyFullRow) {
      bad(`판 ${n}(${players}인): 가로줄 완성자 없이 종료됨`);
    }
    const expW = expectedWinners(g);
    if (!eq(sorted(g.winners), sorted(expW))) {
      bad(`판 ${n}(${players}인): 승자 불일치 ${JSON.stringify(g.winners)} vs ${JSON.stringify(expW)}`);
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
console.log(`AZUL EVAL: ${allOk ? 'PASS' : 'FAIL'} (fixtures ${passed}/${fixtures.length}, invariants ${invariantFailures} failures, 1000 games)`);
process.exit(allOk ? 0 : 1);
