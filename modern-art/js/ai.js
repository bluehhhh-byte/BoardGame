/**
 * Modern Art AI Personalities
 * BoardGame Suite #05
 * Designed by Claude, Codex, Gemini
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ModernArtAI = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function estimateCardValue(game, artistId) {
    const cumulative = game.getArtistCumulativePrice(artistId) * 1000;
    const currentSales = game.roundPlayed[artistId] || 0;
    // Higher sales = higher chance of getting top 3 ($30k, $20k, $10k)
    let expectedNewVal = 0;
    if (currentSales >= 3) expectedNewVal = 25000;
    else if (currentSales >= 2) expectedNewVal = 18000;
    else if (currentSales >= 1) expectedNewVal = 10000;
    else expectedNewVal = 5000;

    return cumulative + expectedNewVal;
  }

  function pickCardToAuction(game, playerIdx, personality = 'evaluator') {
    const player = game.players[playerIdx];
    if (player.hand.length === 0) return null;

    if (personality === 'pumper') {
      // Find artist with most cards in hand
      const artistCounts = {};
      player.hand.forEach(c => {
        artistCounts[c.artist] = (artistCounts[c.artist] || 0) + 1;
      });
      let maxA = player.hand[0].artist;
      let maxC = 0;
      for (const [a, c] of Object.entries(artistCounts)) {
        if (c > maxC) {
          maxC = c;
          maxA = a;
        }
      }
      return player.hand.find(c => c.artist === maxA);
    } else if (personality === 'dumper') {
      // Find card of artist with lowest sales or fewest in hand
      return player.hand[player.hand.length - 1];
    } else {
      // Default / Evaluator: card of highest value artist
      let bestCard = player.hand[0];
      let bestVal = -1;
      player.hand.forEach(c => {
        const val = estimateCardValue(game, c.artist);
        if (val > bestVal) {
          bestVal = val;
          bestCard = c;
        }
      });
      return bestCard;
    }
  }

  function getBidDecision(game, playerIdx, personality = 'evaluator') {
    const auction = game.currentAuction;
    if (!auction) return 0;

    const player = game.players[playerIdx];
    const estValPerCard = estimateCardValue(game, auction.artist);
    const totalEstVal = estValPerCard * auction.cards.length;

    let targetBid = 0;
    if (personality === 'evaluator') {
      targetBid = Math.floor(totalEstVal * 0.7); // 30% margin
    } else if (personality === 'pumper') {
      targetBid = Math.floor(totalEstVal * 0.9); // Willing to pay high
    } else if (personality === 'dumper') {
      targetBid = Math.floor(totalEstVal * 0.5); // Bargain hunter
    } else if (personality === 'sniper') {
      targetBid = Math.floor(totalEstVal * 0.75);
    }

    // Cap at player cash
    targetBid = Math.min(targetBid, player.money);
    return Math.max(0, targetBid);
  }

  return {
    pickCardToAuction,
    getBidDecision
  };
});
