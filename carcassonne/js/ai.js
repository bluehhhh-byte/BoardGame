/**
 * Carcassonne (카르카손) AI Module
 * 4 Distinct Personalities & Strategic Tile/Meeple Evaluation
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine.js'));
  } else {
    root.CarcassonneAI = factory(root.CarcassonneEngine);
  }
}(typeof self !== 'undefined' ? self : this, function (EnginePkg) {
  'use strict';

  const { EDGES, createTileInstance } = EnginePkg;

  const AI_PROFILES = {
    builder: {
      id: 'builder',
      name: '성곽 공격형 (Builder)',
      cityWeight: 4.0,
      roadWeight: 0.9,
      monasteryWeight: 2.2,
      meepleConserveThreshold: 1,
      rolePriority: ['knight', 'monk', 'thief']
    },
    monk_rusher: {
      id: 'monk_rusher',
      name: '수도원 집중형 (Monk Rusher)',
      cityWeight: 1.8,
      roadWeight: 1.2,
      monasteryWeight: 4.8,
      meepleConserveThreshold: 2,
      rolePriority: ['monk', 'knight', 'thief']
    },
    road_master: {
      id: 'road_master',
      name: '도로 속공형 (Road Master)',
      cityWeight: 1.8,
      roadWeight: 3.2,
      monasteryWeight: 2.0,
      meepleConserveThreshold: 1,
      rolePriority: ['thief', 'knight', 'monk']
    },
    balanced: {
      id: 'balanced',
      name: '수비·균형형 (Balanced)',
      cityWeight: 2.8,
      roadWeight: 1.6,
      monasteryWeight: 2.8,
      meepleConserveThreshold: 2,
      rolePriority: ['monk', 'knight', 'thief']
    }
  };

  class CarcassonneAI {
    constructor(profileId = 'balanced') {
      this.profile = AI_PROFILES[profileId] || AI_PROFILES.balanced;
    }

    chooseTilePlacement(engine, playerId) {
      const tile = engine.currentTile;
      const legalPlacements = engine.getLegalPlacements(tile);
      if (legalPlacements.length === 0) return null;

      let bestSpot = legalPlacements[0];
      let bestScore = -99999;

      const dirs = [
        { dx: 0, dy: 1, opp: 2 },
        { dx: 1, dy: 0, opp: 3 },
        { dx: 0, dy: -1, opp: 0 },
        { dx: -1, dy: 0, opp: 1 }
      ];

      for (const spot of legalPlacements) {
        let score = 0;
        const rotatedTile = createTileInstance({
          id: tile.typeId,
          name: tile.name,
          edges: tile.baseEdges,
          monastery: tile.monastery,
          pennant: tile.pennant
        }, spot.rotation);

        // Monastery placement: prefer denser neighborhoods
        if (rotatedTile.monastery) {
          let adjCount = 0;
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              if (dx === 0 && dy === 0) continue;
              if (engine.getTileAt(spot.x + dx, spot.y + dy) !== null) adjCount++;
            }
          }
          score += adjCount * this.profile.monasteryWeight * 3.5;
        }

        // Surround own monastery, slightly avoid helping opponent monastery
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const adj = engine.getTileAt(spot.x + dx, spot.y + dy);
            if (adj && adj.monastery && adj.meeple) {
              if (adj.meeple.playerId === playerId) {
                score += 18 * this.profile.monasteryWeight;
              } else {
                score -= 6;
              }
            }
          }
        }

        // Check connected cities & roads on neighboring tiles
        for (let e = 0; e < 4; e++) {
          const edgeType = rotatedTile.edges[e];
          const d = dirs[e];
          const nx = spot.x + d.dx;
          const ny = spot.y + d.dy;
          const neighbor = engine.getTileAt(nx, ny);

          if (edgeType === EDGES.CITY) {
            score += 4 * this.profile.cityWeight;
            if (rotatedTile.pennant) score += 6 * this.profile.cityWeight;
            if (neighbor) {
              const meeples = engine.findMeeplesOnConnectedCity(nx, ny, d.opp);
              const myCount = meeples.filter(m => m.playerId === playerId).length;
              const oppCount = meeples.length - myCount;
              if (myCount > 0) score += 16 * this.profile.cityWeight;
              else if (oppCount > 0) score -= 8;
            }
          } else if (edgeType === EDGES.ROAD) {
            score += 2 * this.profile.roadWeight;
            if (neighbor) {
              const meeples = engine.findMeeplesOnConnectedRoad(nx, ny, d.opp);
              const myCount = meeples.filter(m => m.playerId === playerId).length;
              const oppCount = meeples.length - myCount;
              if (myCount > 0) score += 9 * this.profile.roadWeight;
              else if (oppCount > 0) score -= 4;
            }
          }
        }

        score -= (Math.abs(spot.x) + Math.abs(spot.y)) * 0.4;

        if (score > bestScore) {
          bestScore = score;
          bestSpot = spot;
        }
      }

      return bestSpot;
    }

    chooseMeeplePlacement(engine, playerId, placedX, placedY) {
      const player = engine.players[playerId];
      if (player.meeples <= 0) return null;

      const options = engine.getMeepleOptions(placedX, placedY);
      if (options.length === 0) return null;

      for (const role of this.profile.rolePriority) {
        const opt = options.find(o => o.role === role);
        if (!opt) continue;

        if (role === 'monk' && player.meeples >= this.profile.meepleConserveThreshold) {
          return { role: 'monk', featureIndex: -1 };
        }
        if (role === 'knight' && player.meeples >= this.profile.meepleConserveThreshold) {
          return { role: 'knight', featureIndex: opt.featureIndex };
        }
        if (role === 'thief' && player.meeples >= (this.profile.id === 'road_master' ? 1 : this.profile.meepleConserveThreshold + 1)) {
          return { role: 'thief', featureIndex: opt.featureIndex };
        }
      }

      return null;
    }
  }

  return {
    CarcassonneAI,
    AI_PROFILES
  };
}));
