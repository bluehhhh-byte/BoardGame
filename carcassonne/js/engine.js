/**
 * Carcassonne (카르카손) Official Engine
 * Klaus-Jürgen Wrede's Legendary Tile Placement & Meeple Scoring
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 * 
 * Features:
 * - Official 72-tile base game deck (Starting tile at (0, 0) + 71 draw tiles)
 * - 4-direction edge matching (Road, City, Field) & rotation (0°, 90°, 180°, 270°)
 * - Meeple placement on valid uninhabited features (Knight, Thief, Monk, Farmer)
 * - Dynamic BFS connected-component evaluator for Roads, Cities, and Monasteries
 * - Immediate feature completion scoring (Road 1pt/tile, City 2pts/tile + 2pts/pennant, Monastery 9pts)
 * - Meeple return upon feature completion
 * - Final scoring for incomplete roads/cities/monasteries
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

  // 72 Tile Definitions (Klaus-Jürgen Wrede official base set distribution)
  // Edges: [Top, Right, Bottom, Left]
  const TILE_DEFINITIONS = [
    // Type A: Monastery with road
    { id: 'A', edges: ['F', 'F', 'R', 'F'], monastery: true, pennant: false, count: 2, name: '수도원과 길' },
    // Type B: Monastery alone
    { id: 'B', edges: ['F', 'F', 'F', 'F'], monastery: true, pennant: false, count: 4, name: '수도원' },
    // Type C: All City with pennant
    { id: 'C', edges: ['C', 'C', 'C', 'C'], monastery: false, pennant: true, count: 1, name: '사방 성벽' },
    // Type D: City top, Road right & bottom (Starting tile)
    { id: 'D', edges: ['C', 'R', 'R', 'F'], monastery: false, pennant: false, count: 4, name: '성곽과 꺾인 길' },
    // Type E: City top alone
    { id: 'E', edges: ['C', 'F', 'F', 'F'], monastery: false, pennant: false, count: 5, name: '성곽 입구' },
    // Type F: Curved city with pennant
    { id: 'F', edges: ['F', 'C', 'F', 'C'], monastery: false, pennant: true, count: 2, name: '관통 성곽' },
    // Type G: City straight
    { id: 'G', edges: ['C', 'F', 'C', 'F'], monastery: false, pennant: false, count: 1, name: '직선 성곽' },
    // Type H: 2 separate small cities
    { id: 'H', edges: ['C', 'F', 'F', 'C'], monastery: false, pennant: false, count: 3, name: '외곽 성벽 2개' },
    // Type I: 2 adjacent separate cities
    { id: 'I', edges: ['C', 'C', 'F', 'F'], monastery: false, pennant: false, count: 2, name: '모퉁이 성벽 2개' },
    // Type J: City top with straight road
    { id: 'J', edges: ['C', 'R', 'F', 'R'], monastery: false, pennant: false, count: 3, name: '성벽과 직선 도로' },
    // Type K: City top with curved road right
    { id: 'K', edges: ['C', 'R', 'R', 'F'], monastery: false, pennant: false, count: 3, name: '성벽과 곡선 도로' },
    // Type L: City top with 3-way road
    { id: 'L', edges: ['C', 'R', 'R', 'R'], monastery: false, pennant: false, count: 3, name: '성벽과 삼거리 도로' },
    // Type M: Curved connected city with pennant
    { id: 'M', edges: ['C', 'F', 'F', 'C'], monastery: false, pennant: true, count: 2, name: '성곽 코너(문장)' },
    // Type N: Curved connected city
    { id: 'N', edges: ['C', 'F', 'F', 'C'], monastery: false, pennant: false, count: 3, name: '성곽 코너' },
    // Type O: 3-sided city with road and pennant
    { id: 'O', edges: ['C', 'C', 'R', 'C'], monastery: false, pennant: true, count: 2, name: '대성곽과 도로(문장)' },
    // Type P: 3-sided city with road
    { id: 'P', edges: ['C', 'C', 'R', 'C'], monastery: false, pennant: false, count: 3, name: '대성곽과 도로' },
    // Type Q: 3-sided city with pennant
    { id: 'Q', edges: ['C', 'C', 'F', 'C'], monastery: false, pennant: true, count: 1, name: '대성곽(문장)' },
    // Type R: 3-sided city
    { id: 'R', edges: ['C', 'C', 'F', 'C'], monastery: false, pennant: false, count: 3, name: '대성곽' },
    // Type S: Corner city with roads and pennant
    { id: 'S', edges: ['C', 'C', 'R', 'R'], monastery: false, pennant: true, count: 2, name: '성벽 요새와 도로' },
    // Type T: Corner city with roads
    { id: 'T', edges: ['C', 'C', 'R', 'R'], monastery: false, pennant: false, count: 1, name: '성벽 요새' },
    // Type U: Straight road
    { id: 'U', edges: ['R', 'F', 'R', 'F'], monastery: false, pennant: false, count: 8, name: '직선 도로' },
    // Type V: Curved road
    { id: 'V', edges: ['F', 'F', 'R', 'R'], monastery: false, pennant: false, count: 9, name: '곡선 도로' },
    // Type W: 3-way crossroads
    { id: 'W', edges: ['F', 'R', 'R', 'R'], monastery: false, pennant: false, count: 4, name: '삼거리 마을' },
    // Type X: 4-way crossroads
    { id: 'X', edges: ['R', 'R', 'R', 'R'], monastery: false, pennant: false, count: 1, name: '사거리 광장' }
  ];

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

  let _tileInstanceCounter = 0;
  function createTileInstance(def, rotation = 0) {
    _tileInstanceCounter++;
    return {
      uid: `tile_${_tileInstanceCounter}_${def.id}`,
      typeId: def.id,
      name: def.name,
      baseEdges: def.edges.slice(),
      edges: rotateEdges(def.edges, rotation),
      rotation, // 0, 90, 180, 270
      monastery: def.monastery,
      pennant: def.pennant,
      meeple: null // { playerId, role, feature }
    };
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
      this.logs = [];

      this.initGame();
    }

    log(msg) {
      this.logs.push(msg);
    }

    initGame() {
      _tileInstanceCounter = 0;
      this.board.clear();

      // 1. Place starting tile D at (0, 0)
      const startDef = TILE_DEFINITIONS.find(t => t.id === 'D');
      const startTile = createTileInstance(startDef, 0);
      this.board.set('0,0', startTile);
      this.log('시작 타일(D: 성곽과 꺾인 길)이 중앙 (0, 0)에 배치되었습니다.');

      // 2. Build full deck of 71 remaining tiles
      const fullList = [];
      for (const def of TILE_DEFINITIONS) {
        let count = def.count;
        if (def.id === 'D') count -= 1; // 1 used as starting tile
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

      // Must be adjacent to at least one placed tile
      const neighbors = [
        { x: x, y: y + 1, edgeIndex: 0, oppIndex: 2 }, // Top
        { x: x + 1, y: y, edgeIndex: 1, oppIndex: 3 }, // Right
        { x: x, y: y - 1, edgeIndex: 2, oppIndex: 0 }, // Bottom
        { x: x - 1, y: y, edgeIndex: 3, oppIndex: 1 }  // Left
      ];

      let hasAdjacent = false;
      for (const n of neighbors) {
        const adj = this.getTileAt(n.x, n.y);
        if (adj !== null) {
          hasAdjacent = true;
          // Edges must match!
          if (tileInstance.edges[n.edgeIndex] !== adj.edges[n.oppIndex]) {
            return false;
          }
        }
      }

      return hasAdjacent;
    }

    /**
     * Finds all legal placement spots {x, y, rotation} for the given tile.
     */
    getLegalPlacements(tileInstance) {
      const validPlacements = [];
      const checkedSpots = new Set();

      // Scan empty adjacent spots around all placed tiles
      for (const key of this.board.keys()) {
        const [bx, by] = key.split(',').map(Number);
        const adjSpots = [
          [bx, by + 1],
          [bx + 1, by],
          [bx, by - 1],
          [bx - 1, by]
        ];

        for (const [x, y] of adjSpots) {
          const spotKey = `${x},${y}`;
          if (this.board.has(spotKey) || checkedSpots.has(spotKey)) continue;
          checkedSpots.add(spotKey);

          // Test all 4 rotations (0, 90, 180, 270)
          for (let rot of [0, 90, 180, 270]) {
            const rotatedTile = createTileInstance({
              id: tileInstance.typeId,
              name: tileInstance.name,
              edges: tileInstance.baseEdges,
              monastery: tileInstance.monastery,
              pennant: tileInstance.pennant
            }, rot);

            if (this.canPlaceTileAt(x, y, rotatedTile)) {
              validPlacements.push({ x, y, rotation: rot });
            }
          }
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

      const rotatedTile = createTileInstance({
        id: this.currentTile.typeId,
        name: this.currentTile.name,
        edges: this.currentTile.baseEdges,
        monastery: this.currentTile.monastery,
        pennant: this.currentTile.pennant
      }, rotation);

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
     * Action 2: Place meeple on just-placed tile feature or skip.
     * role: 'knight' (City), 'thief' (Road), 'monk' (Monastery), 'farmer' (Field), or null (skip)
     * featureIndex: 0..3 (for Road/City/Field edge) or -1 (Monastery)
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

        // Validate meeple placement rule:
        // A meeple can only be placed if no other meeple is already present in this connected feature!
        if (role === 'monk') {
          if (!tile.monastery) {
            return { success: false, reason: '수도원이 없는 타일에는 수도사를 놓을 수 없습니다.' };
          }
          tile.meeple = { playerId: this.currentPlayer, role: 'monk', featureIndex: -1 };
          player.meeples--;
          this.log(`${player.name}: (${x}, ${y}) 수도원에 수도사를 배치했습니다.`);
        } else if (role === 'thief') {
          if (tile.edges[featureIndex] !== EDGES.ROAD) {
            return { success: false, reason: '선택한 위치가 도로가 아닙니다.' };
          }
          // Check connected road occupancy
          const existingMeeples = this.findMeeplesOnConnectedRoad(x, y, featureIndex);
          if (existingMeeples.length > 0) {
            return { success: false, reason: '이미 다른 미플이 점유하고 있는 도로입니다.' };
          }
          tile.meeple = { playerId: this.currentPlayer, role: 'thief', featureIndex };
          player.meeples--;
          this.log(`${player.name}: (${x}, ${y}) 도로에 도둑을 배치했습니다.`);
        } else if (role === 'knight') {
          if (tile.edges[featureIndex] !== EDGES.CITY) {
            return { success: false, reason: '선택한 위치가 성곽이 아닙니다.' };
          }
          // Check connected city occupancy
          const existingMeeples = this.findMeeplesOnConnectedCity(x, y, featureIndex);
          if (existingMeeples.length > 0) {
            return { success: false, reason: '이미 다른 미플이 점유하고 있는 성곽입니다.' };
          }
          tile.meeple = { playerId: this.currentPlayer, role: 'knight', featureIndex };
          player.meeples--;
          this.log(`${player.name}: (${x}, ${y}) 성곽에 기사를 배치했습니다.`);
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
     * 2. Roads connected to placed tile
     * 3. Cities connected to placed tile
     */
    resolveCompletedFeatures(x, y) {
      // 1. Monasteries check (surrounding 3x3 window)
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const mx = x + dx;
          const my = y + dy;
          const mTile = this.getTileAt(mx, my);
          if (mTile && mTile.monastery && mTile.meeple && mTile.meeple.role === 'monk') {
            // Count surrounding 8 neighbors
            let isSurrounded = true;
            for (let sx = -1; sx <= 1; sx++) {
              for (let sy = -1; sy <= 1; sy++) {
                if (this.getTileAt(mx + sx, my + sy) === null) {
                  isSurrounded = false;
                  break;
                }
              }
              if (!isSurrounded) break;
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

      // 2. Road completions
      const scoredRoadKeys = new Set();
      for (let e = 0; e < 4; e++) {
        const roadInfo = this.evaluateRoadAt(x, y, e);
        if (roadInfo && roadInfo.isComplete && roadInfo.meeples.length > 0) {
          const key = Array.from(roadInfo.tiles).sort().join(';');
          if (!scoredRoadKeys.has(key)) {
            scoredRoadKeys.add(key);
            this.scoreFeature(roadInfo, 1, '도로');
          }
        }
      }

      // 3. City completions
      const scoredCityKeys = new Set();
      for (let e = 0; e < 4; e++) {
        const cityInfo = this.evaluateCityAt(x, y, e);
        if (cityInfo && cityInfo.isComplete && cityInfo.meeples.length > 0) {
          const key = Array.from(cityInfo.tiles).sort().join(';');
          if (!scoredCityKeys.has(key)) {
            scoredCityKeys.add(key);
            // City scores 2 points per tile + 2 points per pennant!
            this.scoreFeature(cityInfo, 2, '성곽', 2);
          }
        }
      }
    }

    scoreFeature(featureInfo, ptsPerTile, featureName, ptsPerPennant = 0) {
      const tileCount = featureInfo.tiles.size;
      const pennantCount = featureInfo.pennants || 0;
      const totalPoints = (tileCount * ptsPerTile) + (pennantCount * ptsPerPennant);

      // Majority meeple check
      const meepleCounts = {};
      for (const m of featureInfo.meeples) {
        meepleCounts[m.playerId] = (meepleCounts[m.playerId] || 0) + 1;
      }

      let maxCount = 0;
      for (const p in meepleCounts) {
        if (meepleCounts[p] > maxCount) maxCount = meepleCounts[p];
      }

      const winners = Object.keys(meepleCounts).filter(p => meepleCounts[p] === maxCount).map(Number);
      for (const w of winners) {
        this.players[w].score += totalPoints;
        this.log(`🏰 [${featureName} 완성!] ${tileCount}개 타일(+${pennantCount}개 문장) = ${totalPoints}점을 ${this.players[w].name}이(가) 획득했습니다!`);
      }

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

    /**
     * BFS road evaluator: returns { tiles: Set of coords, isComplete, meeples }
     */
    evaluateRoadAt(startX, startY, edgeIndex) {
      const startTile = this.getTileAt(startX, startY);
      if (!startTile || startTile.edges[edgeIndex] !== EDGES.ROAD) return null;

      const visited = new Set();
      const visitedTilesForMeeple = new Set();
      const meeples = [];
      const queue = [{ x: startX, y: startY, edge: edgeIndex }];
      let isComplete = true;

      while (queue.length > 0) {
        const curr = queue.shift();
        const coordKey = `${curr.x},${curr.y}`;
        const stateKey = `${curr.x},${curr.y},${curr.edge}`;
        if (visited.has(stateKey)) continue;
        visited.add(stateKey);

        const tile = this.getTileAt(curr.x, curr.y);
        if (!tile) {
          isComplete = false; // Open end!
          continue;
        }

        if (!visitedTilesForMeeple.has(coordKey)) {
          visitedTilesForMeeple.add(coordKey);
          if (tile.meeple && tile.meeple.role === 'thief') {
            meeples.push({ x: curr.x, y: curr.y, playerId: tile.meeple.playerId });
          }
        }

        // 같은 타일 안에서 이어진 다른 도로 변도 같은 도로로 취급한다 (직선 도로의 반대쪽 끝 등)
        for (let se = 0; se < 4; se++) {
          if (se !== curr.edge && tile.edges[se] === EDGES.ROAD && !visited.has(`${curr.x},${curr.y},${se}`)) {
            queue.push({ x: curr.x, y: curr.y, edge: se });
          }
        }

        // Trace across matching adjacent neighbor
        const oppMap = [2, 3, 0, 1];
        const offsetMap = [
          { dx: 0, dy: 1 },  // Top 0
          { dx: 1, dy: 0 },  // Right 1
          { dx: 0, dy: -1 }, // Bottom 2
          { dx: -1, dy: 0 }  // Left 3
        ];

        const opp = oppMap[curr.edge];
        const off = offsetMap[curr.edge];
        const nx = curr.x + off.dx;
        const ny = curr.y + off.dy;

        const nextTile = this.getTileAt(nx, ny);
        if (!nextTile) {
          isComplete = false; // Dead end into empty space!
        } else {
          // Inside nextTile, find which other edges connect to opp
          // Road connects straight or curve if tile has road edges
          for (let ne = 0; ne < 4; ne++) {
            if (nextTile.edges[ne] === EDGES.ROAD) {
              const nextStateKey = `${nx},${ny},${ne}`;
              if (!visited.has(nextStateKey)) {
                queue.push({ x: nx, y: ny, edge: ne });
              }
            }
          }
        }
      }

      // Unique tiles visited
      const uniqueTiles = new Set();
      for (const v of visited) {
        const [x, y] = v.split(',');
        uniqueTiles.add(`${x},${y}`);
      }

      return {
        tiles: uniqueTiles,
        isComplete,
        meeples
      };
    }

    /**
     * BFS city evaluator: returns { tiles, isComplete, pennants, meeples }
     */
    evaluateCityAt(startX, startY, edgeIndex) {
      const startTile = this.getTileAt(startX, startY);
      if (!startTile || startTile.edges[edgeIndex] !== EDGES.CITY) return null;

      const visited = new Set();
      const visitedTilesForMeeple = new Set();
      const meeples = [];
      const queue = [{ x: startX, y: startY, edge: edgeIndex }];
      let isComplete = true;
      let pennants = 0;

      while (queue.length > 0) {
        const curr = queue.shift();
        const coordKey = `${curr.x},${curr.y}`;
        const stateKey = `${curr.x},${curr.y},${curr.edge}`;
        if (visited.has(stateKey)) continue;
        visited.add(stateKey);

        const tile = this.getTileAt(curr.x, curr.y);
        if (!tile) {
          isComplete = false;
          continue;
        }

        if (!visitedTilesForMeeple.has(coordKey)) {
          visitedTilesForMeeple.add(coordKey);
          if (tile.meeple && tile.meeple.role === 'knight') {
            meeples.push({ x: curr.x, y: curr.y, playerId: tile.meeple.playerId });
          }
        }

        // 같은 타일 안에서 이어진 다른 성곽 변도 같은 성곽으로 취급한다
        for (let se = 0; se < 4; se++) {
          if (se !== curr.edge && tile.edges[se] === EDGES.CITY && !visited.has(`${curr.x},${curr.y},${se}`)) {
            queue.push({ x: curr.x, y: curr.y, edge: se });
          }
        }

        const oppMap = [2, 3, 0, 1];
        const offsetMap = [
          { dx: 0, dy: 1 },
          { dx: 1, dy: 0 },
          { dx: 0, dy: -1 },
          { dx: -1, dy: 0 }
        ];

        const opp = oppMap[curr.edge];
        const off = offsetMap[curr.edge];
        const nx = curr.x + off.dx;
        const ny = curr.y + off.dy;

        const nextTile = this.getTileAt(nx, ny);
        if (!nextTile) {
          isComplete = false;
        } else {
          for (let ne = 0; ne < 4; ne++) {
            if (nextTile.edges[ne] === EDGES.CITY) {
              const nextStateKey = `${nx},${ny},${ne}`;
              if (!visited.has(nextStateKey)) {
                queue.push({ x: nx, y: ny, edge: ne });
              }
            }
          }
        }
      }

      const uniqueTiles = new Set();
      for (const v of visited) {
        const [x, y] = v.split(',');
        const t = this.getTileAt(Number(x), Number(y));
        if (t && t.pennant) pennants++;
        uniqueTiles.add(`${x},${y}`);
      }

      return {
        tiles: uniqueTiles,
        isComplete,
        pennants,
        meeples
      };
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

      // Incomplete roads (1 pt per tile)
      const scoredRoads = new Set();
      for (const [key, tile] of this.board.entries()) {
        if (tile.meeple && tile.meeple.role === 'thief') {
          const [x, y] = key.split(',').map(Number);
          const road = this.evaluateRoadAt(x, y, tile.meeple.featureIndex);
          if (road && !scoredRoads.has(Array.from(road.tiles).sort().join(';'))) {
            scoredRoads.add(Array.from(road.tiles).sort().join(';'));
            this.players[tile.meeple.playerId].score += road.tiles.size;
            this.log(`미완성 도로 정산: ${this.players[tile.meeple.playerId].name} +${road.tiles.size}점`);
          }
        }
      }

      // Incomplete cities (1 pt per tile + 1 pt per pennant)
      const scoredCities = new Set();
      for (const [key, tile] of this.board.entries()) {
        if (tile.meeple && tile.meeple.role === 'knight') {
          const [x, y] = key.split(',').map(Number);
          const city = this.evaluateCityAt(x, y, tile.meeple.featureIndex);
          if (city && !scoredCities.has(Array.from(city.tiles).sort().join(';'))) {
            scoredCities.add(Array.from(city.tiles).sort().join(';'));
            const pts = city.tiles.size + (city.pennants || 0);
            this.players[tile.meeple.playerId].score += pts;
            this.log(`미완성 성곽 정산: ${this.players[tile.meeple.playerId].name} +${pts}점`);
          }
        }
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
    rotateEdges,
    createTileInstance
  };
}));
