/** Splendor AI personalities (#04). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SplendorAI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const GEMS = ['diamond', 'sapphire', 'emerald', 'ruby', 'onyx'];
  const STYLES = {
    noble_rusher: { noble: 1.9, engine: 0.72, vp: 1.05, reserve: 0.65 },
    engine_builder: { noble: 0.95, engine: 1.65, vp: 0.72, reserve: 0.9 },
    speed_buyer: { noble: 0.8, engine: 0.75, vp: 1.55, reserve: 0.5 },
    card_reserver: { noble: 0.8, engine: 1.05, vp: 0.95, reserve: 1.5 }
  };

  function nobleProgress(card, nobles, bonuses) {
    let value = 0;
    for (const noble of nobles) {
      const req = noble.req[card.bonus] || 0;
      const have = bonuses[card.bonus] || 0;
      if (have < req) value += 1 / (req - have);
    }
    return value;
  }

  function cardCostValue(card, player) {
    let missing = 0;
    for (const gem of GEMS) {
      missing += Math.max(0, (card.cost[gem] || 0) - (player.bonuses[gem] || 0) - (player.tokens[gem] || 0));
    }
    return missing;
  }

  function scoreCard(card, player, game, style, reserved) {
    const early = Math.max(0, 1 - player.cards.length / 10);
    const engineValue = (card.tier === 1 ? 1.35 : card.tier === 2 ? 0.95 : 0.45) * early;
    let score = card.vp * 12 * style.vp;
    score += engineValue * style.engine * 8;
    score += nobleProgress(card, game.nobles, player.bonuses) * style.noble * 5;
    if (card.tier === 3) score += card.vp >= 4 ? 2 : -1;
    if (reserved) score += 1.5;
    return score;
  }

  function pickAction(game, personality = 'noble_rusher') {
    const actions = game.getLegalActions();
    if (!actions.length) return null;
    const player = game.getCurrentPlayer();
    const style = STYLES[personality] || STYLES.noble_rusher;
    const visibleCards = [1, 2, 3].flatMap(tier => game.market[tier]);
    const targetCards = visibleCards.map(card => ({ card, gap: cardCostValue(card, player) }))
      .filter(x => x.gap > 0).sort((a, b) => a.gap - b.gap).slice(0, 5);
    let best = actions[0], bestScore = -Infinity;
    for (const action of actions) {
      let score = -100;
      if (action.type === 'buy_market' || action.type === 'buy_reserved') {
        score = 18 + scoreCard(action.card, player, game, style, action.type === 'buy_reserved');
        const payment = game.getCardPayment(player, action.card);
        score -= payment ? payment.gold * 1.8 : 0;
      } else if (action.type === 'take_diff' || action.type === 'take_same') {
        const gems = action.type === 'take_diff' ? action.gems : [action.gem, action.gem];
        score = 2;
        for (const gem of gems) {
          const need = targetCards.reduce((bestNeed, item) => {
            const deficit = Math.max(0, (item.card.cost[gem] || 0) - (player.bonuses[gem] || 0) - (player.tokens[gem] || 0));
            return Math.max(bestNeed, deficit);
          }, 0);
          score += need > 0 ? 2.8 + Math.min(need, 3) * 0.6 : 0.15;
          if (game.nobles.some(n => (n.req[gem] || 0) > (player.bonuses[gem] || 0))) score += style.noble * 0.35;
        }
      } else if (action.type === 'reserve_market' || action.type === 'reserve_deck') {
        const card = action.card;
        score = -4 + (player.tokens.gold < 1 ? 2.5 : 0);
        if (card) {
          const gap = cardCostValue(card, player);
          score += scoreCard(card, player, game, style, true) * 0.2;
          if (gap <= 2 && targetCards.some(x => x.card.id === card.id)) score += style.reserve * 2.5;
          if (card.vp >= 3) score += style.reserve * 1;
        } else score -= 3;
      }
      // Prefer ending the game now when ahead; avoid slow engine buys when close behind.
      const leader = Math.max(...game.players.map(p => p.vp));
      if (game.players.some(p => p.vp >= 15) && action.type.startsWith('buy')) score += player.vp >= leader ? 8 : 1;
      if (score > bestScore) { bestScore = score; best = action; }
    }
    return best;
  }

  function executeAction(game, action) {
    if (!action) return;
    if (action.type === 'buy_market') game.buyCard(action.tier, action.cardId, false);
    else if (action.type === 'buy_reserved') game.buyCard(action.tier, action.cardId, true);
    else if (action.type === 'take_same') game.take2Same(action.gem);
    else if (action.type === 'take_diff') game.take3Different(action.gems);
    else if (action.type === 'reserve_market') game.reserveCard(action.tier, action.cardId);
    else if (action.type === 'reserve_deck') game.reserveCard(action.tier, 'top');
  }
  return { pickAction, executeAction };
});
