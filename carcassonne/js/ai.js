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

  const { EDGES, rotateEdges, createTileInstance } = EnginePkg;

  const AI_PROFILES = {
    builder: {
      id: 'builder',
      name: '건설가 (Builder)',
      cityWeight: 3.5,
      roadWeight: 1.0,
      monasteryWeight: 2.5,
      meepleConserveThreshold: 1
    },
    monk_rusher: {
      id: 'monk_rusher',
      name: '수도사 (Monk Rusher)',
      cityWeight: 1.8,
      roadWeight: 1.2,
      monasteryWeight: 4.5,
      meepleConserveThreshold: 2
    },
    road_master: {
      id: 'road_master',
      name: '도로왕 (Road Master)',
      cityWeight: 2.0,
      roadWeight: 2.5,
      monasteryWeight: 2.0,
      meepleConserveThreshold: 1
    },
    balanced: {
      id: 'balanced',
      name: '밸런스 (Balanced)',
      cityWeight: 2.5,
      roadWeight: 1.5,
      monasteryWeight: 2.8,
      meepleConserveThreshold: 2
    }
  };

  class CarcassonneAI {
    constructor(profileId = 'balanced') {
      this.profile = AI_PROFILES[profileId] || AI_PROFILES.balanced;
    }

    /**
     * Choose best legal { x, y, rotation } for current tile.
     */
    chooseTilePlacement(engine, playerId) {
      const tile = engine.currentTile;
      const legalPlacements = engine.getLegalPlacements(tile);
      if (legalPlacements.length === 0) return null;

      let bestSpot = legalPlacements[0];
      let bestScore = -99999;

      for (const spot of legalPlacements) {
        let score = 0;
        const rotatedTile = createTileInstance({
          id: tile.typeId,
          name: tile.name,
          edges: tile.baseEdges,
          monastery: tile.monastery,
          pennant: tile.pennant
        }, spot.rotation);

        // Check monastery placement: adjacent to existing placed tiles
        if (rotatedTile.monastery) {
          let adjCount = 0;
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              if (dx === 0 && dy === 0) continue;
              if (engine.getTileAt(spot.x + dx, spot.y + dy) !== null) adjCount++;
            }
          }
          score += adjCount * this.profile.monasteryWeight * 3;
        }

        // Check if adjacent to own monastery to help finish it
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const adj = engine.getTileAt(spot.x + dx, spot.y + dy);
            if (adj && adj.monastery && adj.meeple && adj.meeple.playerId === playerId) {
              score += 15 * this.profile.monasteryWeight;
            }
          }
        }

        // Check city connections
        for (let e = 0; e < 4; e++) {
          if (rotatedTile.edges[e] === EDGES.CITY) {
            score += 4 * this.profile.cityWeight;
            if (rotatedTile.pennant) score += 6 * this.profile.cityWeight;
          } else if (rotatedTile.edges[e] === EDGES.ROAD) {
            score += 2 * this.profile.roadWeight;
          }
        }

        // Prefer compact clustering
        score -= (Math.abs(spot.x) + Math.abs(spot.y)) * 0.5;

        if (score > bestScore) {
          bestScore = score;
          bestSpot = spot;
        }
      }

      return bestSpot;
    }

    /**
     * Choose meeple role and feature index on the just placed tile.
     */
    chooseMeeplePlacement(engine, playerId, placedX, placedY) {
      const player = engine.players[playerId];
      if (player.meeples <= 0) return null;

      const tile = engine.getTileAt(placedX, placedY);
      if (!tile) return null;

      // 1. Monk on Monastery (High priority if available)
      if (tile.monastery && player.meeples >= this.profile.meepleConserveThreshold) {
        return { role: 'monk', featureIndex: -1 };
      }

      // 2. Knight on City
      for (let e = 0; e < 4; e++) {
        if (tile.edges[e] === EDGES.CITY) {
          const existingMeeples = engine.findMeeplesOnConnectedCity(placedX, placedY, e);
          if (existingMeeples.length === 0) {
            // Unoccupied city!
            return { role: 'knight', featureIndex: e };
          }
        }
      }

      // 3. Thief on Road (if meeples plentiful)
      if (player.meeples >= this.profile.meepleConserveThreshold + 1) {
        for (let e = 0; e < 4; e++) {
          if (tile.edges[e] === EDGES.ROAD) {
            const existingMeeples = engine.findMeeplesOnConnectedRoad(placedX, placedY, e);
            if (existingMeeples.length === 0) {
              return { role: 'thief', featureIndex: e };
            }
          }
        }
      }

      return null; // Skip placing meeple to conserve
    }
  }

  return {
    CarcassonneAI,
    AI_PROFILES
  };
}));
