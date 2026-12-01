/**
 * Carcassonne (카르카손) Engine
 * Klaus-Jürgen Wrede's tile placement & meeple scoring (base game rules)
 *
 * Features:
 * - Official 72-tile base game deck (starting tile = city cap + straight road, 71 drawn)
 * - Every tile lists which edges belong to the SAME city / SAME road (`cities`, `roads` groups),
 *   so crossroads split into separate roads and a tile can hold two separate cities
 * - 4-direction edge matching (Road, City, Field) & rotation (0°, 90°, 180°, 270°)
 * - Meeple placement (knight / thief / monk) only on a free feature of the just-placed tile
 * - Feature evaluator over (tile, group) nodes: completeness, tile count, pennants, meeples
 * - Immediate scoring when a feature completes (Road 1pt/tile, City 2pts/tile + 2pts/pennant, Monastery 9pts),
 *   majority wins and ties share the full score; meeples return to their owners
 * - Final scoring of incomplete features with the same majority rule
 * - Not implemented: farmers / field scoring
 * - 2~5 player support (default 4 players, 7 meeples each)
 * - Seeded deterministic PRNG & headless eval
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CarcassonneEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Edge types
  const EDGES = {
    ROAD: 'R',
    CITY: 'C',
    FIELD: 'F'
  };

  // 72 official base-game tiles. Edges: [Top, Right, Bottom, Left]
  // cities / roads: arrays of edge-index groups. Edges in one group belong to ONE connected feature on that tile.
  // (road groups with a single edge end inside the tile: village / cloister)
  const TILE_DEFINITIONS = [
    { id: 'A', name: '수도원과 길', edges: ['F', 'F', 'R', 'F'], cities: [], roads: [[2]], monastery: true, pennant: false, count: 2 },
    { id: 'B', name: '수도원', edges: ['F', 'F', 'F', 'F'], cities: [], roads: [], monastery: true, pennant: false, count: 4 },
    { id: 'C', name: '사방 성벽(문장)', edges: ['C', 'C', 'C', 'C'], cities: [[0, 1, 2, 3]], roads: [], monastery: false, pennant: true, count: 1 },
    { id: 'D', name: '성곽과 오른쪽 굽은 길', edges: ['C', 'R', 'R', 'F'], cities: [[0]], roads: [[1, 2]], monastery: false, pennant: false, count: 3 },
    { id: 'E', name: '성곽 입구', edges: ['C', 'F', 'F', 'F'], cities: [[0]], roads: [], monastery: false, pennant: false, count: 5 },
    { id: 'F', name: '관통 성곽(문장)', edges: ['F', 'C', 'F', 'C'], cities: [[1, 3]], roads: [], monastery: false, pennant: true, count: 2 },
    { id: 'G', name: '관통 성곽', edges: ['C', 'F', 'C', 'F'], cities: [[0, 2]], roads: [], monastery: false, pennant: false, count: 1 },
    { id: 'H', name: '마주 보는 성벽 2개', edges: ['C', 'F', 'C', 'F'], cities: [[0], [2]], roads: [], monastery: false, pennant: false, count: 3 },
    { id: 'I', name: '모퉁이 성벽 2개', edges: ['C', 'C', 'F', 'F'], cities: [[0], [1]], roads: [], monastery: false, pennant: false, count: 2 },
    // 시작 타일: 성곽 + 왼쪽-오른쪽 직선 도로
    { id: 'J', name: '성벽과 직선 도로', edges: ['C', 'R', 'F', 'R'], cities: [[0]], roads: [[1, 3]], monastery: false, pennant: false, count: 4 },
    { id: 'K', name: '성곽과 왼쪽 굽은 길', edges: ['C', 'F', 'R', 'R'], cities: [[0]], roads: [[2, 3]], monastery: false, pennant: false, count: 3 },
    { id: 'L', name: '성곽과 삼거리', edges: ['C', 'R', 'R', 'R'], cities: [[0]], roads: [[1], [2], [3]], monastery: false, pennant: false, count: 3 },
    { id: 'M', name: '성곽 코너(문장)', edges: ['C', 'F', 'F', 'C'], cities: [[0, 3]], roads: [], monastery: false, pennant: true, count: 2 },
    { id: 'N', name: '성곽 코너', edges: ['C', 'F', 'F', 'C'], cities: [[0, 3]], roads: [], monastery: false, pennant: false, count: 3 },
    { id: 'O', name: '대성곽과 도로(문장)', edges: ['C', 'C', 'R', 'C'], cities: [[0, 1, 3]], roads: [[2]], monastery: false, pennant: true, count: 2 },
    { id: 'P', name: '대성곽과 도로', edges: ['C', 'C', 'R', 'C'], cities: [[0, 1, 3]], roads: [[2]], monastery: false, pennant: false, count: 1 },
    { id: 'Q', name: '대성곽(문장)', edges: ['C', 'C', 'F', 'C'], cities: [[0, 1, 3]], roads: [], monastery: false, pennant: true, count: 1 },
    { id: 'R', name: '대성곽', edges: ['C', 'C', 'F', 'C'], cities: [[0, 1, 3]], roads: [], monastery: false, pennant: false, count: 3 },
    { id: 'S', name: '성벽 코너와 도로(문장)', edges: ['C', 'C', 'R', 'R'], cities: [[0, 1]], roads: [[2, 3]], monastery: false, pennant: true, count: 2 },
    { id: 'T', name: '성벽 코너와 도로', edges: ['C', 'C', 'R', 'R'], cities: [[0, 1]], roads: [[2, 3]], monastery: false, pennant: false, count: 3 },
    { id: 'U', name: '직선 도로', edges: ['R', 'F', 'R', 'F'], cities: [], roads: [[0, 2]], monastery: false, pennant: false, count: 8 },
    { id: 'V', name: '굽은 도로', edges: ['F', 'F', 'R', 'R'], cities: [], roads: [[2, 3]], monastery: false, pennant: false, count: 9 },
    { id: 'W', name: '삼거리 마을', edges: ['F', 'R', 'R', 'R'], cities: [], roads: [[1], [2], [3]], monastery: false, pennant: false, count: 4 },
    { id: 'X', name: '사거리 광장', edges: ['R', 'R', 'R', 'R'], cities: [], roads: [[0], [1], [2], [3]], monastery: false, pennant: false, count: 1 }
  ];

  const START_TILE_ID = 'J';
  const DEF_BY_ID = {};
  for (const d of TILE_DEFINITIONS) DEF_BY_ID[d.id] = d;

  // Seeded PRNG
  function Mulberry32(seed) {
    let s = (seed >>> 0) || 123456789;
    return function () {
      s |= 0; s = s + 0x6D2B79F5 | 0;
      let t = Math.imul(s ^ s >>> 15, 1 | s);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function rotateEdges(edges, rotation = 0) {
    // rotation: 0, 90, 180, 270 (clockwise)
    const steps = (rotation / 90) % 4;
    if (steps === 0) return edges.slice();
    // [Top, Right, Bottom, Left] rotated clockwise by 1 step -> [Left, Top, Right, Bottom]
    const res = edges.slice();
    for (let s = 0; s < steps; s++) {
      const last = res.pop();
      res.unshift(last);
    }
    return res;
  }

  // 변 인덱스 그룹을 시계 방향 회전에 맞게 옮긴다 (edge e -> e + steps)
  function rotateGroups(groups, rotation = 0) {
    const steps = ((rotation / 90) % 4 + 4) % 4;
    return groups.map(g => g.map(e => (e + steps) % 4).sort((a, b) => a - b));
  }

  let _tileInstanceCounter = 0;
  // def는 정의 객체이거나 { id, ... } 형태 (id 로 공식 정의를 찾아 쓴다)
  function createTileInstance(def, rotation = 0) {
    const base = DEF_BY_ID[def.id || def.typeId] || def;
    _tileInstanceCounter++;
    return {
      uid: `tile_${_tileInstanceCounter}_${base.id}`,
      typeId: base.id,
      name: base.name,
      baseEdges: base.edges.slice(),
      edges: rotateEdges(base.edges, rotation),
      cities: rotateGroups(base.cities || [], rotation),
      roads: rotateGroups(base.roads || [], rotation),
      rotation, // 0, 90, 180, 270
      monastery: Boolean(base.monastery),
      pennant: Boolean(base.pennant),
      meeple: null // { playerId, role, featureIndex }  featureIndex = 해당 그룹에 속한 변 번호, 수도원은 -1
    };
  }

  const OPP = [2, 3, 0, 1];
  const OFFSETS = [
    { dx: 0, dy: 1 },  // Top 0
    { dx: 1, dy: 0 },  // Right 1
    { dx: 0, dy: -1 }, // Bottom 2
    { dx: -1, dy: 0 }  // Left 3
  ];

  function groupIndexOf(tile, kind, edge) {
    const groups = kind === 'city' ? tile.cities : tile.roads;
    for (let i = 0; i < groups.length; i++) {
      if (groups[i].includes(edge)) return i;
    }
    return -1;
  }

  class CarcassonneEngine {
    constructor(options = {}) {
      this.seed = options.seed || Math.floor(Math.random() * 1000000);
      this.numPlayers = options.numPlayers || 4;
      this.rng = Mulberry32(this.seed);

      this.players = [];
      const colors = ['#dc2626', '#2563eb', '#16a34a', '#eab308', '#9333ea'];
      const names = ['나 (South)', '동쪽 (East)', '북쪽 (North)', '서쪽 (West)', '중앙 (Central)'];
      for (let i = 0; i < this.numPlayers; i++) {
        this.players.push({
          id: i,
          name: names[i] || `플레이어 ${i + 1}`,
          color: colors[i % colors.length],
          score: 0,
          meeples: 7 // 7 active meeples
        });
      }

      this.board = new Map(); // key: `${x},${y}`, value: tileInstance
      this.tileDeck = [];
      this.currentTile = null;
      this.currentTurn = 0;
      this.currentPlayer = 0;
      this.phase = 'place_tile'; // 'place_tile' -> 'place_meeple' -> 'game_over'
      this.lastPlacedPos = null;
      this.winner = null;
      this.logs = [];

      this.initGame();
    }

    log(msg) {
      this.logs.push(msg);
    }

    initGame() {
      _tileInstanceCounter = 0;
      this.board.clear();

      // 1. Place the official starting tile at (0, 0)
      const startDef = DEF_BY_ID[START_TILE_ID];
      const startTile = createTileInstance(startDef, 0);
      this.board.set('0,0', startTile);
      this.log(`시작 타일(${startDef.id}: ${startDef.name})이 중앙 (0, 0)에 배치되었습니다.`);

      // 2. Build full deck of 71 remaining tiles
      const fullList = [];
      for (const def of TILE_DEFINITIONS) {
        let count = def.count;
        if (def.id === START_TILE_ID) count -= 1; // 1 used as starting tile
        for (let i = 0; i < count; i++) {
          fullList.push(def);
        }
      }

      // Shuffle using PRNG
      for (let i = fullList.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [fullList[i], fullList[j]] = [fullList[j], fullList[i]];
      }

      this.tileDeck = fullList;
      this.drawNextTile();
    }

    drawNextTile() {
      if (this.tileDeck.length === 0) {
        this.currentTile = null;
        this.endGame();
        return;
      }

      const nextDef = this.tileDeck.pop();
      this.currentTile = createTileInstance(nextDef, 0);
      this.phase = 'place_tile';

      // Check if tile has at least one legal placement on board
      if (!this.hasAnyLegalPlacement(this.currentTile)) {
        this.log(`타일 [${this.currentTile.name}]을 배치할 수 있는 자리가 없어 버리고 새로 뽑습니다.`);
        this.drawNextTile();
      }
    }

    getTileAt(x, y) {
      return this.board.get(`${x},${y}`) || null;
    }

    /**
     * Checks if a tile can legally be placed at (x, y) with current rotation.
     */
    canPlaceTileAt(x, y, tileInstance) {
      if (this.getTileAt(x, y) !== null) return false;

      let hasAdjacent = false;
      for (let e = 0; e < 4; e++) {
        const adj = this.getTileAt(x + OFFSETS[e].dx, y + OFFSETS[e].dy);
        if (adj !== null) {
          hasAdjacent = true;
          // Edges must match!
          if (tileInstance.edges[e] !== adj.edges[OPP[e]]) return false;
        }
      }

      return hasAdjacent;
    }

    /**
     * 빈 칸 중 이 타일을 (rotation 으로) 놓을 수 있는 칸 목록. UI 하이라이트와 AI가 함께 쓴다.
     */
    getLegalSpots(tileInstance, rotation) {
      const probe = createTileInstance(tileInstance, rotation);
      const spots = [];
      const checked = new Set();
      for (const key of this.board.keys()) {
        const [bx, by] = key.split(',').map(Number);
        for (let e = 0; e < 4; e++) {
          const x = bx + OFFSETS[e].dx;
          const y = by + OFFSETS[e].dy;
          const spotKey = `${x},${y}`;
          if (this.board.has(spotKey) || checked.has(spotKey)) continue;
          checked.add(spotKey);
          if (this.canPlaceTileAt(x, y, probe)) spots.push({ x, y });
        }
      }
      return spots;
    }

    /**
     * Finds all legal placement spots {x, y, rotation} for the given tile.
     */
    getLegalPlacements(tileInstance) {
      const validPlacements = [];
      for (const rot of [0, 90, 180, 270]) {
        for (const s of this.getLegalSpots(tileInstance, rot)) {
          validPlacements.push({ x: s.x, y: s.y, rotation: rot });
        }
      }
      return validPlacements;
    }

    hasAnyLegalPlacement(tileInstance) {
      return this.getLegalPlacements(tileInstance).length > 0;
    }

    /**
     * Action 1: Place current drawn tile at (x, y) with rotation.
     */
    placeTile(x, y, rotation) {
      if (this.phase !== 'place_tile') {
        return { success: false, reason: '타일 배치 단계가 아닙니다.' };
      }

      const rotatedTile = createTileInstance(this.currentTile, rotation);

      if (!this.canPlaceTileAt(x, y, rotatedTile)) {
        return { success: false, reason: '지정한 위치나 회전 각도에 타일을 놓을 수 없습니다.' };
      }

      this.board.set(`${x},${y}`, rotatedTile);
      this.lastPlacedPos = { x, y, tile: rotatedTile };
      this.log(`${this.players[this.currentPlayer].name}: 타일 [${rotatedTile.name}]을 (${x}, ${y})에 배치했습니다.`);

      // Check if player has available meeples to transition to place_meeple phase
      if (this.players[this.currentPlayer].meeples > 0) {
        this.phase = 'place_meeple';
      } else {
        // No meeples available -> immediately resolve completed features & pass turn
        this.resolveCompletedFeatures(x, y);
        this.finishTurn();
      }

      return { success: true };
    }

    /**
     * 방금 놓은 타일에서 미플을 올릴 수 있는 자리 목록 (이미 점유된 도로·성곽은 제외).
     * [{ role, featureIndex, kind, edges }]  — 수도원은 featureIndex -1
     */
    getMeepleOptions(x, y) {
      const tile = this.getTileAt(x, y);
      if (!tile) return [];
      const out = [];
      if (tile.monastery) out.push({ role: 'monk', featureIndex: -1, kind: 'monastery', edges: [] });
      tile.cities.forEach(edges => {
        if (this.evaluateCityAt(x, y, edges[0]).meeples.length === 0) {
          out.push({ role: 'knight', featureIndex: edges[0], kind: 'city', edges: edges.slice() });
        }
      });
      tile.roads.forEach(edges => {
        if (this.evaluateRoadAt(x, y, edges[0]).meeples.length === 0) {
          out.push({ role: 'thief', featureIndex: edges[0], kind: 'road', edges: edges.slice() });
        }
      });
      return out;
    }

    /**
     * Action 2: Place meeple on just-placed tile feature or skip.
     * role: 'knight' (City), 'thief' (Road), 'monk' (Monastery), or null (skip)
     * featureIndex: 해당 도로·성곽 그룹에 속한 변 번호(0..3), 수도원은 -1
     */
    placeMeeple(role = null, featureIndex = 0) {
      if (this.phase !== 'place_meeple') {
        return { success: false, reason: '미플 배치 단계가 아닙니다.' };
      }

      const { x, y, tile } = this.lastPlacedPos;

      if (role !== null) {
        const player = this.players[this.currentPlayer];
        if (player.meeples <= 0) {
          return { success: false, reason: '보유한 미플이 없습니다.' };
        }

        // 규칙: 이어진 같은 도로/성곽에 이미 미플이 있으면 놓을 수 없다
        if (role === 'monk') {
          if (!tile.monastery) {
            return { success: false, reason: '수도원이 없는 타일에는 수도사를 놓을 수 없습니다.' };
          }
          tile.meeple = { playerId: this.currentPlayer, role: 'monk', featureIndex: -1 };
          player.meeples--;
          this.log(`${player.name}: (${x}, ${y}) 수도원에 수도사를 배치했습니다.`);
        } else if (role === 'thief') {
          if (groupIndexOf(tile, 'road', featureIndex) < 0) {
            return { success: false, reason: '선택한 위치가 도로가 아닙니다.' };
          }
          if (this.evaluateRoadAt(x, y, featureIndex).meeples.length > 0) {
            return { success: false, reason: '이미 다른 미플이 점유하고 있는 도로입니다.' };
          }
          tile.meeple = { playerId: this.currentPlayer, role: 'thief', featureIndex };
          player.meeples--;
          this.log(`${player.name}: (${x}, ${y}) 도로에 도둑을 배치했습니다.`);
        } else if (role === 'knight') {
          if (groupIndexOf(tile, 'city', featureIndex) < 0) {
            return { success: false, reason: '선택한 위치가 성곽이 아닙니다.' };
          }
          if (this.evaluateCityAt(x, y, featureIndex).meeples.length > 0) {
            return { success: false, reason: '이미 다른 미플이 점유하고 있는 성곽입니다.' };
          }
          tile.meeple = { playerId: this.currentPlayer, role: 'knight', featureIndex };
          player.meeples--;
          this.log(`${player.name}: (${x}, ${y}) 성곽에 기사를 배치했습니다.`);
        } else {
          return { success: false, reason: '알 수 없는 미플 역할입니다.' };
        }
      } else {
        this.log(`${this.players[this.currentPlayer].name}: 미플을 배치하지 않고 차례를 마칩니다.`);
      }

      // Resolve completed features around the placed tile
      this.resolveCompletedFeatures(x, y);
      this.finishTurn();

      return { success: true };
    }

    /**
     * Resolves completions for:
     * 1. Monasteries (placed tile + 8 adjacent tiles)
     * 2. Roads and cities that contain the placed tile (each group of the tile)
     */
    resolveCompletedFeatures(x, y) {
      // 1. Monasteries check (surrounding 3x3 window)
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const mx = x + dx;
          const my = y + dy;
          const mTile = this.getTileAt(mx, my);
          if (mTile && mTile.monastery && mTile.meeple && mTile.meeple.role === 'monk') {
            let isSurrounded = true;
            for (let sx = -1; sx <= 1 && isSurrounded; sx++) {
              for (let sy = -1; sy <= 1; sy++) {
                if (this.getTileAt(mx + sx, my + sy) === null) {
                  isSurrounded = false;
                  break;
                }
              }
            }

            if (isSurrounded) {
              const monkOwner = mTile.meeple.playerId;
              this.players[monkOwner].score += 9;
              this.players[monkOwner].meeples++;
              mTile.meeple = null;
              this.log(`⛪ [수도원 완성!] (${mx}, ${my}) 수도원이 완성되어 ${this.players[monkOwner].name}이(가) 9점을 획득하고 미플을 회수했습니다.`);
            }
          }
        }
      }

      const placed = this.getTileAt(x, y);
      if (!placed) return;

      // 2. Road completions (각 도로 그룹마다)
      const scoredKeys = new Set();
      for (const group of placed.roads) {
        const info = this.evaluateRoadAt(x, y, group[0]);
        if (info && info.isComplete && info.meeples.length > 0 && !scoredKeys.has(info.key)) {
          scoredKeys.add(info.key);
          this.scoreFeature(info, 1, '도로');
        }
      }

      // 3. City completions (각 성곽 그룹마다). 성곽은 타일 2점 + 문장 2점
      for (const group of placed.cities) {
        const info = this.evaluateCityAt(x, y, group[0]);
        if (info && info.isComplete && info.meeples.length > 0 && !scoredKeys.has(info.key)) {
          scoredKeys.add(info.key);
          this.scoreFeature(info, 2, '성곽', 2);
        }
      }
    }

    // 다수결: 미플이 가장 많은 사람이 전액, 동률이면 모두 전액을 받는다
    awardMajority(featureInfo, totalPoints, label) {
      const counts = {};
      for (const m of featureInfo.meeples) counts[m.playerId] = (counts[m.playerId] || 0) + 1;
      let maxCount = 0;
      for (const p in counts) if (counts[p] > maxCount) maxCount = counts[p];
      const winners = Object.keys(counts).filter(p => counts[p] === maxCount).map(Number);
      for (const w of winners) {
        this.players[w].score += totalPoints;
        this.log(`${label} ${totalPoints}점을 ${this.players[w].name}이(가) 획득했습니다!`);
      }
      return winners;
    }

    scoreFeature(featureInfo, ptsPerTile, featureName, ptsPerPennant = 0) {
      const tileCount = featureInfo.tiles.size;
      const pennantCount = featureInfo.pennants || 0;
      const totalPoints = (tileCount * ptsPerTile) + (pennantCount * ptsPerPennant);

      this.awardMajority(featureInfo, totalPoints, `🏰 [${featureName} 완성!] ${tileCount}개 타일(+${pennantCount}개 문장) =`);

      // Return meeples to owners
      for (const m of featureInfo.meeples) {
        this.players[m.playerId].meeples++;
        const t = this.getTileAt(m.x, m.y);
        if (t && t.meeple) t.meeple = null;
      }
    }

    findMeeplesOnConnectedRoad(startX, startY, edgeIndex) {
      const road = this.evaluateRoadAt(startX, startY, edgeIndex);
      return road ? road.meeples : [];
    }

    findMeeplesOnConnectedCity(startX, startY, edgeIndex) {
      const city = this.evaluateCityAt(startX, startY, edgeIndex);
      return city ? city.meeples : [];
    }

    evaluateRoadAt(startX, startY, edgeIndex) {
      return this.evaluateFeature(startX, startY, 'road', edgeIndex);
    }

    evaluateCityAt(startX, startY, edgeIndex) {
      return this.evaluateFeature(startX, startY, 'city', edgeIndex);
    }

    /**
     * (타일, 그룹) 노드를 따라 이어진 하나의 도로/성곽을 모은다.
     * 반환: { tiles:Set<'x,y'>, isComplete, pennants, meeples:[{x,y,playerId}], key }
     */
    evaluateFeature(startX, startY, kind, edgeIndex) {
      const startTile = this.getTileAt(startX, startY);
      if (!startTile) return null;
      const startGroup = groupIndexOf(startTile, kind, edgeIndex);
      if (startGroup < 0) return null;

      const role = kind === 'city' ? 'knight' : 'thief';
      const visited = new Set();
      const tiles = new Set();
      const meeples = [];
      const queue = [{ x: startX, y: startY, g: startGroup }];
      let isComplete = true;

      while (queue.length > 0) {
        const cur = queue.shift();
        const nodeKey = `${cur.x},${cur.y},${cur.g}`;
        if (visited.has(nodeKey)) continue;
        visited.add(nodeKey);

        const tile = this.getTileAt(cur.x, cur.y);
        const group = (kind === 'city' ? tile.cities : tile.roads)[cur.g];
        tiles.add(`${cur.x},${cur.y}`);

        if (tile.meeple && tile.meeple.role === role && group.includes(tile.meeple.featureIndex)) {
          meeples.push({ x: cur.x, y: cur.y, playerId: tile.meeple.playerId });
        }

        for (const e of group) {
          const nx = cur.x + OFFSETS[e].dx;
          const ny = cur.y + OFFSETS[e].dy;
          const next = this.getTileAt(nx, ny);
          if (!next) { isComplete = false; continue; } // 열린 끝
          const ng = groupIndexOf(next, kind, OPP[e]);
          if (ng < 0) { isComplete = false; continue; }
          if (!visited.has(`${nx},${ny},${ng}`)) queue.push({ x: nx, y: ny, g: ng });
        }
      }

      let pennants = 0;
      if (kind === 'city') {
        for (const k of tiles) {
          const [tx, ty] = k.split(',').map(Number);
          if (this.getTileAt(tx, ty).pennant) pennants++;
        }
      }

      return { tiles, isComplete, pennants, meeples, key: `${kind}:${Array.from(visited).sort().join(';')}` };
    }

    finishTurn() {
      this.currentTurn++;
      this.currentPlayer = (this.currentPlayer + 1) % this.numPlayers;
      this.drawNextTile();
    }

    endGame() {
      this.phase = 'game_over';
      this.log('모든 타일이 소진되었습니다! 최종 점수 계산을 시작합니다.');

      // Final scoring for incomplete features:
      // Monasteries: 1 pt for tile + 1 pt per adjacent placed tile
      for (const [key, tile] of this.board.entries()) {
        if (tile.monastery && tile.meeple && tile.meeple.role === 'monk') {
          const [mx, my] = key.split(',').map(Number);
          let count = 1;
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              if (dx === 0 && dy === 0) continue;
              if (this.getTileAt(mx + dx, my + dy) !== null) count++;
            }
          }
          this.players[tile.meeple.playerId].score += count;
          this.log(`미완성 수도원 정산: ${this.players[tile.meeple.playerId].name} +${count}점`);
        }
      }

      // Incomplete roads (1 pt per tile) and cities (1 pt per tile + 1 pt per pennant), majority rule
      const done = new Set();
      for (const [key, tile] of this.board.entries()) {
        if (!tile.meeple || (tile.meeple.role !== 'thief' && tile.meeple.role !== 'knight')) continue;
        const [x, y] = key.split(',').map(Number);
        const isRoad = tile.meeple.role === 'thief';
        const info = this.evaluateFeature(x, y, isRoad ? 'road' : 'city', tile.meeple.featureIndex);
        if (!info || done.has(info.key)) continue;
        done.add(info.key);
        const pts = isRoad ? info.tiles.size : info.tiles.size + (info.pennants || 0);
        this.awardMajority(info, pts, isRoad ? '미완성 도로 정산:' : '미완성 성곽 정산:');
      }

      // Determine winner
      const sorted = this.players.slice().sort((a, b) => b.score - a.score);
      this.winner = sorted[0];
      this.log(`🏆 [게임 종료] 1위: ${this.winner.name} (${this.winner.score}점)!`);
    }

    getState() {
      return {
        currentTurn: this.currentTurn,
        currentPlayer: this.currentPlayer,
        phase: this.phase,
        remainingTiles: this.tileDeck.length,
        currentTile: this.currentTile,
        players: this.players.map(p => ({ ...p })),
        boardSize: this.board.size,
        logs: this.logs.slice(-20)
      };
    }
  }

  return {
    CarcassonneEngine,
    EDGES,
    TILE_DEFINITIONS,
    START_TILE_ID,
    rotateEdges,
    rotateGroups,
    createTileInstance
  };
}));
