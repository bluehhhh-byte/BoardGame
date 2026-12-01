/**
 * Tichu (티츄) Intelligent AI Decision Module
 * 4 Distinct Personalities & Partnership Cooperation Logic
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./engine.js'));
  } else {
    root.TichuAI = factory(root.TichuEngine);
  }
}(typeof self !== 'undefined' ? self : this, function (EnginePkg) {
  'use strict';

  const { evaluateCombo, canBeatCombo, COMBO_TYPES, SPECIALS } = EnginePkg;

  const AI_PROFILES = {
    tactician: {
      id: 'tactician',
      name: '전술가 (Tactician)',
      grandThreshold: 28, // High bar for Grand Tichu
      smallThreshold: 22,
      passDragonToPartner: true,
      supportPartnerTichu: 0.95
    },
    bomber: {
      id: 'bomber',
      name: '폭격기 (Bomber)',
      grandThreshold: 25,
      smallThreshold: 19,
      passDragonToPartner: false,
      supportPartnerTichu: 0.6
    },
    controller: {
      id: 'controller',
      name: '컨트롤러 (Controller)',
      grandThreshold: 27,
      smallThreshold: 21,
      passDragonToPartner: true,
      supportPartnerTichu: 0.85
    },
    balanced: {
      id: 'balanced',
      name: '밸런스 (Balanced)',
      grandThreshold: 26,
      smallThreshold: 20,
      passDragonToPartner: false,
      supportPartnerTichu: 0.75
    }
  };

  class TichuAI {
    constructor(profileId = 'tactician') {
      this.profile = AI_PROFILES[profileId] || AI_PROFILES.tactician;
    }

    /**
     * Rate hand strength (used for Grand/Small Tichu evaluation)
     */
    evaluateHandStrength(cards) {
      let score = 0;
      for (const c of cards) {
        if (c.special === SPECIALS.DRAGON) score += 9;
        else if (c.special === SPECIALS.PHOENIX) score += 7;
        else if (c.special === SPECIALS.MAHJONG) score += 3;
        else if (c.special === SPECIALS.DOG) score += 1;
        else if (c.rank === 14) score += 5; // Ace
        else if (c.rank === 13) score += 4; // King
        else if (c.rank === 12) score += 3; // Queen
        else if (c.rank === 11) score += 2; // Jack
        else if (c.rank <= 5) score -= 1;   // Low junk
      }

      // Check for 4-of-a-kind bombs in hand
      const rankCounts = {};
      for (const c of cards) {
        if (c.special === null) {
          rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1;
          if (rankCounts[c.rank] === 4) score += 10; // Bomb bonus!
        }
      }

      return score;
    }

    /**
     * Phase: Deal 8 - Decide Grand Tichu
     */
    decideGrandTichu(cards) {
      const strength = this.evaluateHandStrength(cards);
      // In first 8 cards, having Dragon + Phoenix or Dragon + 2 Aces is a strong signal
      return strength >= this.profile.grandThreshold;
    }

    /**
     * Phase: Deal 14 - Decide Small Tichu
     */
    decideSmallTichu(cards, partnerCalledTichu = false) {
      if (partnerCalledTichu) return false; // Avoid double tichu unless bomb powerhouse
      const strength = this.evaluateHandStrength(cards);
      return strength >= this.profile.smallThreshold;
    }

    /**
     * Phase: Card Passing
     * Selects 1 card for Left opponent, 1 for Partner, 1 for Right opponent
     */
    choosePassCards(cards, partnerCalledTichu = false) {
      const sorted = cards.slice().sort((a, b) => {
        const ra = a.special === SPECIALS.DOG ? 0 : (a.special === SPECIALS.MAHJONG ? 1 : (a.special === SPECIALS.PHOENIX ? 1.5 : (a.special === SPECIALS.DRAGON ? 25 : a.rank)));
        const rb = b.special === SPECIALS.DOG ? 0 : (b.special === SPECIALS.MAHJONG ? 1 : (b.special === SPECIALS.PHOENIX ? 1.5 : (b.special === SPECIALS.DRAGON ? 25 : b.rank)));
        return ra - rb;
      });

      // Avoid breaking bombs (4 of a kind)
      const rankCounts = {};
      for (const c of sorted) {
        if (c.special === null) rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1;
      }
      const safeCards = sorted.filter(c => c.special !== null || rankCounts[c.rank] < 4);

      // Best card to give to partner:
      // If partner called Tichu or profile is tactician/controller, give Dragon or highest Ace
      let partnerCard = null;
      if (partnerCalledTichu || this.profile.passDragonToPartner) {
        partnerCard = safeCards.find(c => c.special === SPECIALS.DRAGON) ||
                      safeCards.find(c => c.rank === 14) ||
                      safeCards.find(c => c.special === SPECIALS.PHOENIX);
      }
      if (!partnerCard) {
        // Highest card from top
        partnerCard = safeCards[safeCards.length - 1];
      }

      // Lowest cards to give to opponents (left and right)
      const remainingForOpponents = safeCards.filter(c => c.id !== partnerCard.id);
      // Lowest isolated cards (rank counts === 1)
      const singles = remainingForOpponents.filter(c => c.special === null && rankCounts[c.rank] === 1);
      const lowList = singles.length >= 2 ? singles : remainingForOpponents;

      const toLeft = lowList[0];
      const toRight = lowList[1] || remainingForOpponents[remainingForOpponents.length - 1];

      return {
        toLeft: toLeft.id,
        toPartner: partnerCard.id,
        toRight: toRight.id
      };
    }

    /**
     * Find all candidate legal plays for the current player's hand.
     */
    findCandidatePlays(hand, topCombo, activeWish, wishFulfilled) {
      const candidates = [];
      const hasWish = activeWish && !wishFulfilled && hand.some(c => c.rank === activeWish && c.special === null);

      // Helper to add if legal
      function testPlay(cards) {
        const combo = evaluateCombo(cards);
        if (!combo) return;
        if (!canBeatCombo(topCombo, combo)) return;

        // Wish constraint: if holding wish rank, candidate MUST contain wish rank if any legal play does
        if (hasWish) {
          const containsWish = cards.some(c => c.rank === activeWish && c.special === null);
          candidates.push({ combo, cards, containsWish });
        } else {
          candidates.push({ combo, cards, containsWish: false });
        }
      }

      // 1. Singles
      for (const c of hand) {
        // Dog can only lead
        if (c.special === SPECIALS.DOG && topCombo !== null) continue;
        testPlay([c]);
      }

      // 2. Pairs
      const nonSpecials = hand.filter(c => c.special === null);
      const phoenix = hand.find(c => c.special === SPECIALS.PHOENIX);

      for (let i = 0; i < hand.length; i++) {
        for (let j = i + 1; j < hand.length; j++) {
          testPlay([hand[i], hand[j]]);
        }
      }

      // 3. Triples
      for (let i = 0; i < hand.length; i++) {
        for (let j = i + 1; j < hand.length; j++) {
          for (let k = j + 1; k < hand.length; k++) {
            testPlay([hand[i], hand[j], hand[k]]);
          }
        }
      }

      // 4. Full Houses (5 cards)
      if (hand.length >= 5 && (!topCombo || topCombo.type === COMBO_TYPES.FULL_HOUSE)) {
        // Group by ranks
        const byRank = {};
        for (const c of nonSpecials) {
          byRank[c.rank] = byRank[c.rank] || [];
          byRank[c.rank].push(c);
        }
        const ranks = Object.keys(byRank).map(Number);
        for (const r3 of ranks) {
          for (const r2 of ranks) {
            if (r3 === r2) continue;
            if (byRank[r3].length >= 3 && byRank[r2].length >= 2) {
              testPlay([byRank[r3][0], byRank[r3][1], byRank[r3][2], byRank[r2][0], byRank[r2][1]]);
            } else if (phoenix) {
              if (byRank[r3].length >= 2 && byRank[r2].length >= 2) {
                testPlay([byRank[r3][0], byRank[r3][1], phoenix, byRank[r2][0], byRank[r2][1]]);
              } else if (byRank[r3].length >= 3 && byRank[r2].length >= 1) {
                testPlay([byRank[r3][0], byRank[r3][1], byRank[r3][2], byRank[r2][0], phoenix]);
              }
            }
          }
        }
      }

      // 5. Bombs (4-of-a-kind)
      const rankCounts = {};
      for (const c of nonSpecials) {
        rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1;
        if (rankCounts[c.rank] === 4) {
          const bombCards = nonSpecials.filter(card => card.rank === c.rank);
          testPlay(bombCards);
        }
      }

      // Filter wish compliance
      if (hasWish) {
        const wishCompliant = candidates.filter(c => c.containsWish);
        if (wishCompliant.length > 0) {
          return wishCompliant;
        }
      }

      return candidates;
    }

    /**
     * Choose play action for the current turn.
     */
    chooseAction(engine, playerId) {
      const hand = engine.hands[playerId];
      const topCombo = engine.topCombo;
      const isLead = (topCombo === null);
      const partnerId = (playerId + 2) % 4;
      const partnerCalledTichu = engine.grandTichuCalls[partnerId] || engine.smallTichuCalls[partnerId];

      // If partner is currently winning the trick with a strong combo and no opponents intervened, consider passing
      if (!isLead && engine.currentTrick.length > 0) {
        const currentWinnerId = engine.currentTrick[engine.currentTrick.length - 1].playerId;
        if (currentWinnerId === partnerId) {
          // Partner has the trick!
          // If partner called Tichu or topCombo is high (>= 11 or Dragon or bomb), pass to save our cards!
          if (partnerCalledTichu || topCombo.rank >= 11 || topCombo.isBomb || topCombo.cards[0].special === SPECIALS.DRAGON) {
            // Check if forced wish prevents passing
            if (!engine.playerHasWishRank(playerId) || engine.findLegalPlaysContainingRank(playerId, engine.activeWish).length === 0) {
              return { cardIds: [], wishRank: null };
            }
          }
        }
      }

      const candidates = this.findCandidatePlays(hand, topCombo, engine.activeWish, engine.wishFulfilled);

      // If no candidate play, must pass (if not lead)
      if (candidates.length === 0) {
        return { cardIds: [], wishRank: null };
      }

      // If lead and holding Dog, check if partner called Tichu or has more cards than us -> Lead Dog!
      // (Only if not constrained by an active Mah Jong wish)
      const isConstrainedByWish = (engine.activeWish && !engine.wishFulfilled && engine.playerHasWishRank(playerId));
      if (isLead && !isConstrainedByWish) {
        const dogCard = hand.find(c => c.special === SPECIALS.DOG);
        if (dogCard && (partnerCalledTichu || engine.hands[partnerId].length > hand.length)) {
          return { cardIds: [dogCard.id], wishRank: null };
        }
      }

      // Rank candidate plays by tactical score
      // Generally:
      // - Prefer lowest winning combo to conserve high cards
      // - Prefer combos over singles (empty hands faster)
      // - Hold bombs unless high stakes trick or opponent is about to empty hand
      let bestPlay = null;
      let bestScore = -999999;

      for (const cand of candidates) {
        let score = 0;
        const combo = cand.combo;

        if (combo.isBomb) {
          // Penalize using bomb unless critical (e.g. opponent has <= 3 cards or trick has Dragon/+20 points)
          const opponentClose = [1, 3].some(opp => engine.hands[opp].length <= 3);
          const trickPts = engine.currentTrick.reduce((sum, t) => sum + t.cards.reduce((s, c) => s + c.points, 0), 0);
          if (opponentClose || trickPts >= 20) {
            score += 500;
          } else {
            score -= 1000; // Save bomb!
          }
        } else {
          // Low rank preference (conserve high cards)
          score -= (combo.rank * 10);

          // Multi-card combo preference
          score += (combo.length * 25);

          // If leading, prefer playing low singles or pairs
          if (isLead) {
            if (combo.cards.some(c => c.special === SPECIALS.MAHJONG)) {
              score += 150; // Lead Mah Jong early to establish wish
            }
          }
        }

        if (score > bestScore) {
          bestScore = score;
          bestPlay = cand;
        }
      }

      if (!bestPlay) {
        return { cardIds: [], wishRank: null };
      }

      // Check wish if playing Mah Jong
      let wishRank = null;
      if (bestPlay.cards.some(c => c.special === SPECIALS.MAHJONG)) {
        // Choose wish rank: pick an Ace or rank we have pairs/triples of, or rank 8
        const rankCounts = {};
        for (const c of hand) {
          if (c.special === null) rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1;
        }
        // Choose rank with multiple copies or Ace
        wishRank = Object.keys(rankCounts).find(r => rankCounts[r] >= 2) || 14;
        wishRank = Number(wishRank);
      }

      return {
        cardIds: bestPlay.cards.map(c => c.id),
        wishRank
      };
    }
  }

  return {
    TichuAI,
    AI_PROFILES
  };
}));
