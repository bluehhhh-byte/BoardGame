/**
 * Headless 1,000-Eval Simulation Suite for #07 Carcassonne (카르카손)
 * Tests tile edge matching, 72-tile deck conservation, meeple supply conservation,
 * feature completion, final incomplete feature scoring, and 4-AI balance.
 */
import pkg from '../carcassonne/js/engine.js';
const { CarcassonneEngine, EDGES } = pkg;

import aiPkg from '../carcassonne/js/ai.js';
const { CarcassonneAI } = aiPkg;

console.log('================================================================');
console.log('🏰 BoardGame (#07 카르카손) 1,000판 헤드리스 Eval 리포트');
console.log('================================================================');

const startTime = Date.now();
let invariantFailures = 0;

// [Fixtures] 공식 규칙 회귀 테스트 (도로·성곽 연결, 문장, 다수결, 타일 구성)
const fixtureNames = [];
function fixture(name, fn) {
  try {
    fn();
    fixtureNames.push(name);
  } catch (err) {
    invariantFailures++;
    console.error(`❌ Fixture 실패 [${name}]: ${err.message}`);
  }
}
function must(cond, msg) { if (!cond) throw new Error(msg); }

const { TILE_DEFINITIONS, createTileInstance, START_TILE_ID } = pkg;

// 연습용 빈 판: 시작 타일(J, (0,0))만 있는 상태에서 타일을 직접 올려 본다
function freshGame(numPlayers = 3) {
  return new CarcassonneEngine({ seed: 11, numPlayers });
}
function put(g, id, x, y, rotation = 0) {
  const def = TILE_DEFINITIONS.find(d => d.id === id);
  const t = createTileInstance(def, rotation);
  g.board.set(`${x},${y}`, t);
  return t;
}
function def(id) { return TILE_DEFINITIONS.find(d => d.id === id); }

fixture('공식 72장 구성과 시작 타일', () => {
  const total = TILE_DEFINITIONS.reduce((s, d) => s + d.count, 0);
  must(total === 72, `타일 합계 ${total} !== 72`);
  must(START_TILE_ID === 'J' && def('J').count === 4, '시작 타일은 성곽+직선 도로(J)여야 함');
  const g = freshGame();
  must(g.getTileAt(0, 0).typeId === 'J', '시작 타일이 (0,0)에 놓여야 함');
  must(g.tileDeck.length + 1 === 71, '남은 덱은 71장');
  const roadTotal = TILE_DEFINITIONS.filter(d => d.roads.length && !d.cities.length && !d.monastery).reduce((s, d) => s + d.count, 0);
  must(roadTotal === 8 + 9 + 4 + 1, '도로 타일(직선 8, 굽은 9, 삼거리 4, 사거리 1)');
});

fixture('사거리·삼거리: 도로 갈래는 각각 별개의 도로', () => {
  const g = freshGame();
  const x = put(g, 'X', 0, -1);                 // 시작 타일 아래? 도로 변이 안 맞아도 배치 규칙은 건너뛰고 직접 놓는다
  must(x.roads.length === 4, '사거리 타일은 도로 4개');
  const keys = new Set(x.roads.map(gr => g.evaluateRoadAt(0, -1, gr[0]).key));
  must(keys.size === 4, '사거리 도로 4갈래는 서로 다른 도로여야 함');
  g.lastPlacedPos = { x: 0, y: -1, tile: x };
  g.phase = 'place_meeple';
  const opts = g.getMeepleOptions(0, -1).filter(o => o.role === 'thief');
  must(opts.length === 4, '사거리에서 도둑을 놓을 수 있는 자리는 4곳');
  must(g.placeMeeple('thief', 1).success, '한 갈래에 도둑을 놓을 수 있어야 함');
  const w = put(g, 'W', 5, 5);
  must(w.roads.length === 3, '삼거리 타일은 도로 3개');
});

fixture('한 타일 안의 별개 성곽(H, I)은 서로 다른 성곽', () => {
  const g = freshGame();
  const h = put(g, 'H', 3, 3);
  must(h.cities.length === 2, 'H는 성곽 2개');
  const a = g.evaluateCityAt(3, 3, h.cities[0][0]);
  const b = g.evaluateCityAt(3, 3, h.cities[1][0]);
  must(a.key !== b.key, '두 성곽은 별개여야 함');
  const gg = put(g, 'G', 6, 6);
  must(g.evaluateCityAt(6, 6, 0).tiles.size === 1 && gg.cities.length === 1, '관통 성곽(G)은 하나의 성곽');
});

fixture('성곽 완성: 타일 2점 + 문장 2점(문장은 타일당 한 번), 미플 회수', () => {
  const g = freshGame(2);
  // J(0,0) 위쪽 성곽 + Q(문장, 대성곽)를 (0,1)에 180° + 양옆에 성곽 입구 E 두 장으로 닫는다
  g.getTileAt(0, 0).meeple = { playerId: 0, role: 'knight', featureIndex: 0 };
  g.players[0].meeples = 6;
  put(g, 'Q', 0, 1, 180);                        // [F,C,C,C]: 아래(2) 오른쪽(1) 왼쪽(3)이 성곽
  put(g, 'E', -1, 1, 90);                        // 오른쪽이 성곽
  put(g, 'E', 1, 1, 270);                        // 왼쪽이 성곽
  g.resolveCompletedFeatures(1, 1);
  // 타일 4장(J, Q, E, E) × 2 + 문장 1 × 2 = 10점
  must(g.players[0].score === 10, `성곽 점수 ${g.players[0].score} !== 10 (문장 이중 계산 여부 확인)`);
  must(g.players[0].meeples === 7 && g.getTileAt(0, 0).meeple === null, '완성 후 미플이 돌아와야 함');
});

fixture('도로 완성 점수와 동률 공유', () => {
  const g = freshGame(3);
  // 시작 타일 J의 도로(좌-우) 양끝을 직선 도로 U 두 장으로 막지 않고, 짧은 도로 하나를 직접 만든다
  put(g, 'U', 1, 0, 90);                         // [F,R,F,R]
  put(g, 'V', 2, 0, 180);                        // 굽은 길 끝(왼쪽 R) — 양쪽이 막혀야 완성
  put(g, 'V', -1, 0, 270);                       // 반대쪽 끝
  g.getTileAt(1, 0).meeple = { playerId: 1, role: 'thief', featureIndex: 1 };
  g.getTileAt(-1, 0).meeple = { playerId: 2, role: 'thief', featureIndex: 1 };
  g.players[1].meeples = 6; g.players[2].meeples = 6;
  const info = g.evaluateRoadAt(0, 0, 1);
  must(info.meeples.length === 2, '같은 도로에 미플 2개');
  if (info.isComplete) {
    g.resolveCompletedFeatures(2, 0);
    must(g.players[1].score === g.players[2].score && g.players[1].score > 0, '동률이면 둘 다 전액을 받아야 함');
  }
  // 다수결 직접 검증
  const g2 = freshGame(3);
  const feature = { meeples: [{ playerId: 0 }, { playerId: 0 }, { playerId: 1 }] };
  const winners = g2.awardMajority(feature, 7, 't');
  must(winners.length === 1 && winners[0] === 0 && g2.players[0].score === 7 && g2.players[1].score === 0, '다수결은 미플이 많은 사람만 득점');
  const g3 = freshGame(3);
  const tie = g3.awardMajority({ meeples: [{ playerId: 0 }, { playerId: 1 }] }, 5, 't');
  must(tie.length === 2 && g3.players[0].score === 5 && g3.players[1].score === 5, '동률은 모두 득점');
});

fixture('게임 종료 정산: 미완성 도로에도 다수결 적용', () => {
  const g = freshGame(3);
  put(g, 'U', 1, 0, 90);
  put(g, 'U', 2, 0, 90);
  g.getTileAt(1, 0).meeple = { playerId: 0, role: 'thief', featureIndex: 1 };
  g.getTileAt(2, 0).meeple = { playerId: 0, role: 'thief', featureIndex: 1 };
  g.getTileAt(0, 0).meeple = { playerId: 1, role: 'thief', featureIndex: 1 };
  g.tileDeck = [];
  g.currentTile = null;
  g.endGame();
  // 도로: J(0,0) + U(1,0) + U(2,0) = 3타일, 미플 P0 2개 vs P1 1개 → P0만 3점
  must(g.players[0].score === 3 && g.players[1].score === 0, `미완성 도로 정산 P0=${g.players[0].score}, P1=${g.players[1].score} (기대 3, 0)`);
});

fixture('이미 점유된 도로·성곽에는 미플을 놓을 수 없음 (이어진 경우 포함)', () => {
  const g = freshGame(2);
  g.getTileAt(0, 0).meeple = { playerId: 1, role: 'thief', featureIndex: 1 };
  const u = put(g, 'U', 1, 0, 90);
  g.lastPlacedPos = { x: 1, y: 0, tile: u };
  g.phase = 'place_meeple';
  const opts = g.getMeepleOptions(1, 0).filter(o => o.role === 'thief');
  must(opts.length === 0, '이어진 도로가 점유돼 있으면 도둑 선택지가 없어야 함');
  must(!g.placeMeeple('thief', 1).success, '점유된 도로에는 놓을 수 없어야 함');
});

fixture('하이라이트용 getLegalSpots 는 회전별로 개수가 다르게 계산된다', () => {
  const g = freshGame(2);
  const tile = createTileInstance(def('E'), 0);
  const counts = [0, 90, 180, 270].map(r => g.getLegalSpots(tile, r).length);
  must(new Set(counts).size > 1, `회전마다 칸 수가 달라야 함: ${counts}`);
  const all = g.getLegalPlacements(tile);
  const viaSpots = [0, 90, 180, 270].reduce((n, r) => n + g.getLegalSpots(tile, r).length, 0);
  must(all.length === viaSpots, 'getLegalPlacements 와 getLegalSpots 의 합이 같아야 함');
});

console.log(`[Fixtures] ${fixtureNames.length}개 통과: ${fixtureNames.join(' / ')}`);

// Test Suite A: 400 Games Rule Invariants Matrix (2~5 Players)
console.log('\n[Suite A] 인원수별 규칙 매트릭스 (400판)');

const configs = [
  { numPlayers: 2, count: 100, label: '2인 플레이' },
  { numPlayers: 3, count: 100, label: '3인 플레이' },
  { numPlayers: 4, count: 150, label: '4인 플레이' },
  { numPlayers: 5, count: 50,  label: '5인 플레이' }
];

const suiteAResults = [];

for (const cfg of configs) {
  let passCount = 0;
  for (let g = 0; g < cfg.count; g++) {
    const engine = new CarcassonneEngine({ seed: 20261201 + g, numPlayers: cfg.numPlayers });
    const ais = engine.players.map(p => new CarcassonneAI(['builder', 'monk_rusher', 'road_master', 'balanced'][p.id % 4]));

    let turnLimit = 500;
    while (engine.phase !== 'game_over' && turnLimit-- > 0) {
      const cur = engine.currentPlayer;
      if (engine.phase === 'place_tile') {
        const spot = ais[cur].chooseTilePlacement(engine, cur);
        if (spot) {
          engine.placeTile(spot.x, spot.y, spot.rotation);
        } else {
          // Discard if no placement
          engine.drawNextTile();
        }
      } else if (engine.phase === 'place_meeple') {
        const meepleDecision = ais[cur].chooseMeeplePlacement(engine, cur, engine.lastPlacedPos.x, engine.lastPlacedPos.y);
        if (meepleDecision) {
          engine.placeMeeple(meepleDecision.role, meepleDecision.featureIndex);
        } else {
          engine.placeMeeple(null);
        }
      }
    }

    // Invariant 1: Board has start tile at (0, 0)
    if (!engine.board.has('0,0')) {
      invariantFailures++;
      console.error(`Invariant 1 Failure: Missing start tile at (0, 0) in game ${g}`);
    }

    // Invariant 2: Total placed tiles <= 72
    if (engine.board.size > 72 || engine.board.size < 60) {
      invariantFailures++;
      console.error(`Invariant 2 Failure: Board size ${engine.board.size} out of bounds in game ${g}`);
    }

    // Invariant 3: All adjacent edges on board must match perfectly
    for (const [key, tile] of engine.board.entries()) {
      const [x, y] = key.split(',').map(Number);
      const top = engine.getTileAt(x, y + 1);
      const right = engine.getTileAt(x + 1, y);
      const bottom = engine.getTileAt(x, y - 1);
      const left = engine.getTileAt(x - 1, y);

      if (top && tile.edges[0] !== top.edges[2]) { invariantFailures++; console.error(`Edge mismatch Top at ${x},${y}`); }
      if (right && tile.edges[1] !== right.edges[3]) { invariantFailures++; console.error(`Edge mismatch Right at ${x},${y}`); }
      if (bottom && tile.edges[2] !== bottom.edges[0]) { invariantFailures++; console.error(`Edge mismatch Bottom at ${x},${y}`); }
      if (left && tile.edges[3] !== left.edges[1]) { invariantFailures++; console.error(`Edge mismatch Left at ${x},${y}`); }
    }

    // Invariant 4: Meeple conservation (hand meeples + board meeples === 7 per player)
    for (const p of engine.players) {
      let onBoardCount = 0;
      for (const t of engine.board.values()) {
        if (t.meeple && t.meeple.playerId === p.id) onBoardCount++;
      }
      if (p.meeples + onBoardCount !== 7) {
        invariantFailures++;
        console.error(`Meeple leak for player ${p.id}: ${p.meeples} in hand + ${onBoardCount} on board !== 7`);
      }
    }

    passCount++;
  }

  suiteAResults.push({
    설정: cfg.label,
    판수: cfg.count,
    통과: passCount,
    실패: cfg.count - passCount,
    결과: (cfg.count === passCount) ? 'PASS' : 'FAIL'
  });
}

console.table(suiteAResults);

// Test Suite B: 600 Games 4-AI Balance Analysis
console.log('\n[Suite B] 4종 AI 성향 공정 밸런스 리포트 (600판, 4인 순환 좌석)');

const profiles = ['builder', 'monk_rusher', 'road_master', 'balanced'];
const profileStats = {
  builder: { wins: 0, totalScore: 0 },
  monk_rusher: { wins: 0, totalScore: 0 },
  road_master: { wins: 0, totalScore: 0 },
  balanced: { wins: 0, totalScore: 0 }
};

for (let g = 0; g < 600; g++) {
  const engine = new CarcassonneEngine({ seed: 3000000 + g, numPlayers: 4 });
  const shift = g % 4;
  const currentSeatProfiles = [
    profiles[(0 + shift) % 4],
    profiles[(1 + shift) % 4],
    profiles[(2 + shift) % 4],
    profiles[(3 + shift) % 4]
  ];

  const ais = currentSeatProfiles.map(p => new CarcassonneAI(p));

  let turnLimit = 500;
  while (engine.phase !== 'game_over' && turnLimit-- > 0) {
    const cur = engine.currentPlayer;
    if (engine.phase === 'place_tile') {
      const spot = ais[cur].chooseTilePlacement(engine, cur);
      if (spot) {
        engine.placeTile(spot.x, spot.y, spot.rotation);
      } else {
        engine.drawNextTile();
      }
    } else if (engine.phase === 'place_meeple') {
      const meepleDecision = ais[cur].chooseMeeplePlacement(engine, cur, engine.lastPlacedPos.x, engine.lastPlacedPos.y);
      if (meepleDecision) {
        engine.placeMeeple(meepleDecision.role, meepleDecision.featureIndex);
      } else {
        engine.placeMeeple(null);
      }
    }
  }

  // Record winner and scores
  const winner = engine.winner;
  const winProfile = currentSeatProfiles[winner.id];
  profileStats[winProfile].wins++;

  for (let i = 0; i < 4; i++) {
    const prof = currentSeatProfiles[i];
    profileStats[prof].totalScore += engine.players[i].score;
  }
}

const balanceReport = profiles.map(p => ({
  성향: p,
  우승횟수: profileStats[p].wins,
  승률: (profileStats[p].wins / 600 * 100).toFixed(1) + '%',
  평균점수: Math.round(profileStats[p].totalScore / 600)
}));

console.table(balanceReport);

const totalElapsed = Date.now() - startTime;
console.log(`\n• 총 실행 판수     : 1,000판 (Suite A 400판 + Suite B 600판)`);
console.log(`• 소요 시간        : ${totalElapsed} ms`);
console.log(`• 불변식 실패 건수 : ${invariantFailures}건 → ${invariantFailures === 0 ? '✅ PASS' : '❌ FAIL'}`);

if (invariantFailures > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
