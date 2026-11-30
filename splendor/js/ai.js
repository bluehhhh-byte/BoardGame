/**
 * Splendor AI Personalities
 * BoardGame Suite #04
 * Designed by Claude, Codex, Gemini
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SplendorAI = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function evaluateNobleAffinity(card, nobles, playerBonuses) {
    let score = 0;
    nobles.forEach(n => {
      const req = n.req[card.bonus] || 0;
      const current = playerBonuses[card.bonus] || 0;
      if (req > current) {
        score += (req - current) * 3.5;
      }
    });
    return score;
  }

  function pickAction(game, personality = 'noble_rusher') {
    const actions = game.getLegalActions();
    if (actions.length === 0) return null;

    const player = game.getCurrentPlayer();
    const nobles = game.nobles;

    let bestAction = actions[0];
    let bestScore = -Infinity;

    for (const act of actions) {
      let score = 0;

      if (act.type === 'buy_market' || act.type === 'buy_reserved') {
        const card = act.card;
        // Base value: VP is prioritized heavily
        score += card.vp * 28;

        // Discount value: early game permanent gems
        if (player.cards.length < 6) {
          score += 12;
        } else {
          // Late game: 0 VP cards have very little value
          if (card.vp === 0) score -= 8;
        }

        // Tier bonuses
        if (card.tier === 3) score += 18;
        if (card.tier === 2 && card.vp >= 2) score += 12;

        // Reserved cards clearing bonus
        if (act.type === 'buy_reserved') {
          score += 6;
        }

        // Personality weights
        if (personality === 'noble_rusher') {
          score += evaluateNobleAffinity(card, nobles, player.bonuses) * 2.5;
        } else if (personality === 'engine_builder') {
          if (player.cards.length < 5 && card.tier === 1) score += 14;
          if (card.tier === 3) score += 28;
        } else if (personality === 'speed_buyer') {
          score += 15; // Prefers buying anything immediately
          if (card.vp >= 1) score += 10;
        } else if (personality === 'card_reserver') {
          score += card.vp * 15;
          if (act.type === 'buy_reserved') score += 14;
        }
      } else if (act.type === 'reserve_market' || act.type === 'reserve_deck') {
        if (personality === 'card_reserver') {
          score += 16;
          if (act.card && act.card.vp >= 3) score += 20;
        } else if (personality === 'engine_builder') {
          if (act.card && act.card.tier === 3 && act.card.vp >= 4) score += 15;
        } else {
          score += -4;
          if (act.card && act.card.vp >= 4) score += 10;
        }
      } else if (act.type === 'take_same') {
        score += 6;
        if (personality === 'engine_builder') score += 4;
        if (personality === 'noble_rusher') {
          const needed = nobles.some(n => (n.req[act.gem] || 0) > (player.bonuses[act.gem] || 0));
          if (needed) score += 6;
        }
      } else if (act.type === 'take_diff') {
        score += 5;
        let neededCount = 0;
        act.gems.forEach(g => {
          if (nobles.some(n => (n.req[g] || 0) > (player.bonuses[g] || 0))) {
            neededCount += 1;
          }
        });
        score += neededCount * 2;
      }

      // Add small tie-breaking randomness
      score += Math.random() * 0.1;

      if (score > bestScore) {
        bestScore = score;
        bestAction = act;
      }
    }

    return bestAction;
  }

  function executeAction(game, action) {
    if (!action) return;

    if (action.type === 'buy_market') {
      game.buyCard(action.tier, action.cardId, false);
    } else if (action.type === 'buy_reserved') {
      game.buyCard(action.tier, action.cardId, true);
    } else if (action.type === 'take_same') {
      game.take2Same(action.gem);
    } else if (action.type === 'take_diff') {
      game.take3Different(action.gems);
    } else if (action.type === 'reserve_market') {
      game.reserveCard(action.tier, action.cardId);
    } else if (action.type === 'reserve_deck') {
      game.reserveCard(action.tier, 'top');
    }
  }

  return {
    pickAction,
    executeAction
  };
});
