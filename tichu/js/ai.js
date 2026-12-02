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
      name: '전술형 (Tactician)',
      grandThreshold: 31,
      smallThreshold: 25,
      passDragonToPartner: true,
      supportPartnerTichu: 0.95,
      comboWeight: 42,
      rankPenalty: 12,
      bombHoldPenalty: 1200,
      bombTriggerPts: 20,
      bombTriggerOppCards: 3,
      yieldPartnerRank: 11,
      leadMahjongBonus: 180
    },
    bomber: {
      id: 'bomber',
      name: '공격형 (Bomber)',
      grandThreshold: 27,
      smallThreshold: 21,
      passDragonToPartner: false,
      supportPartnerTichu: 0.6,
      comboWeight: 26,
      rankPenalty: 5,
      bombHoldPenalty: 250,
      bombTriggerPts: 10,
      bombTriggerOppCards: 5,
      yieldPartnerRank: 13,
      leadMahjongBonus: 110
    },
    controller: {
      id: 'controller',
      name: '수비·서포트형 (Controller)',
      grandThreshold: 30,
      smallThreshold: 24,
      passDragonToPartner: true,
      supportPartnerTichu: 0.9,
      comboWeight: 32,
      rankPenalty: 14,
      bombHoldPenalty: 1500,
      bombTriggerPts: 25,
      bombTriggerOppCards: 2,
      yieldPartnerRank: 8,
      leadMahjongBonus: 140
    },
    balanced: {
      id: 'balanced',
      name: '균형형 (Balanced)',
      grandThreshold: 29,
      smallThreshold: 23,
      passDragonToPartner: false,
      supportPartnerTichu: 0.75,
      comboWeight: 32,
      rankPenalty: 10,
      bombHoldPenalty: 900,
      bombTriggerPts: 15,
      bombTriggerOppCards: 3,
      yieldPartnerRank: 11,
      leadMahjongBonus: 140
    }
  };

  class TichuAI {
    constructor(profileId = 'tactician') {
      this.profile = AI_PROFILES[profileId] || AI_PROFILES.tactician;
    }

    evaluateHandStrength(cards) {
      let score = 0;
      for (const c of cards) {
        if (c.special === SPECIALS.DRAGON) score += 9;
        else if (c.special === SPECIALS.PHOENIX) score += 7;
        else if (c.special === SPECIALS.MAHJONG) score += 3;
        else if (c.special === SPECIALS.DOG) score += 1;
        else if (c.rank === 14) score += 5;
        else if (c.rank === 13) score += 4;
        else if (c.rank === 12) score += 3;
        else if (c.rank === 11) score += 2;
        else if (c.rank <= 5) score -= 1;
      }

      const rankCounts = {};
      for (const c of cards) {
        if (c.special === null) {
          rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1;
          if (rankCounts[c.rank] === 4) score += 10;
        }
      }

      return score;
    }

    decideGrandTichu(cards) {
      return this.evaluateHandStrength(cards) >= this.profile.grandThreshold;
    }

    decideSmallTichu(cards, partnerCalledTichu = false) {
      if (partnerCalledTichu && this.profile.supportPartnerTichu > 0.7) return false;
      return this.evaluateHandStrength(cards) >= this.profile.smallThreshold;
    }

    choosePassCards(cards, partnerCalledTichu = false) {
      const sorted = cards.slice().sort((a, b) => {
        const ra = a.special === SPECIALS.DOG ? 0 : (a.special === SPECIALS.MAHJONG ? 1 : (a.special === SPECIALS.PHOENIX ? 1.5 : (a.special === SPECIALS.DRAGON ? 25 : a.rank)));
        const rb = b.special === SPECIALS.DOG ? 0 : (b.special === SPECIALS.MAHJONG ? 1 : (b.special === SPECIALS.PHOENIX ? 1.5 : (b.special === SPECIALS.DRAGON ? 25 : b.rank)));
        return ra - rb;
      });

      const rankCounts = {};
      for (const c of sorted) {
        if (c.special === null) rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1;
      }
      const safeCards = sorted.filter(c => c.special !== null || rankCounts[c.rank] < 4);

      let partnerCard = null;
      if (partnerCalledTichu || this.profile.passDragonToPartner) {
        partnerCard = safeCards.find(c => c.special === SPECIALS.DRAGON) ||
                      safeCards.find(c => c.rank === 14) ||
                      safeCards.find(c => c.special === SPECIALS.PHOENIX);
      }
      if (!partnerCard) {
        partnerCard = safeCards[safeCards.length - 1] || sorted[sorted.length - 1];
      }

      const remainingForOpponents = safeCards.filter(c => c.id !== partnerCard.id);
      const singles = remainingForOpponents.filter(c => c.special === null && rankCounts[c.rank] === 1);
      const lowList = singles.length >= 2 ? singles : remainingForOpponents;

      const toLeft = lowList[0] || sorted.find(c => c.id !== partnerCard.id);
      const toRight = lowList[1] || remainingForOpponents.find(c => c.id !== toLeft.id) || sorted.find(c => c.id !== partnerCard.id && c.id !== toLeft.id);

      return {
        toLeft: toLeft.id,
        toPartner: partnerCard.id,
        toRight: toRight.id
      };
    }

    findCandidatePlays(hand, topCombo, activeWish, wishFulfilled) {
      const candidates = [];
      const seenKeys = new Set();
      const hasWish = activeWish && !wishFulfilled && hand.some(c => c.rank === activeWish && c.special === null);

      function testPlay(cards) {
        const key = cards.map(c => c.id).sort().join(',');
        if (seenKeys.has(key)) return;
        seenKeys.add(key);

        const combo = evaluateCombo(cards);
        if (!combo) return;
        if (!canBeatCombo(topCombo, combo)) return;

        if (hasWish) {
          const containsWish = cards.some(c => c.rank === activeWish && c.special === null);
          candidates.push({ combo, cards, containsWish });
        } else {
          candidates.push({ combo, cards, containsWish: false });
        }
      }

      // 1. Singles
      for (const c of hand) {
        if (c.special === SPECIALS.DOG && topCombo !== null) continue;
        testPlay([c]);
      }

      const nonSpecials = hand.filter(c => c.special === null);
      const phoenix = hand.find(c => c.special === SPECIALS.PHOENIX);
      const mahjong = hand.find(c => c.special === SPECIALS.MAHJONG);

      const byRank = {};
      for (const c of nonSpecials) {
        byRank[c.rank] = byRank[c.rank] || [];
        byRank[c.rank].push(c);
      }
      const ranks = Object.keys(byRank).map(Number).sort((a, b) => a - b);

      // 2. Pairs
      if (!topCombo || topCombo.type === COMBO_TYPES.PAIR) {
        for (const r of ranks) {
          if (byRank[r].length >= 2) testPlay([byRank[r][0], byRank[r][1]]);
          if (phoenix && byRank[r].length >= 1) testPlay([byRank[r][0], phoenix]);
        }
      }

      // 3. Triples
      if (!topCombo || topCombo.type === COMBO_TYPES.TRIPLE) {
        for (const r of ranks) {
          if (byRank[r].length >= 3) testPlay([byRank[r][0], byRank[r][1], byRank[r][2]]);
          if (phoenix && byRank[r].length >= 2) testPlay([byRank[r][0], byRank[r][1], phoenix]);
        }
      }

      // 4. Full Houses (5 cards)
      if (hand.length >= 5 && (!topCombo || topCombo.type === COMBO_TYPES.FULL_HOUSE)) {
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

      // 5. Consecutive Pairs / Stairs (2+ consecutive pairs)
      if (hand.length >= 4 && (!topCombo || topCombo.type === COMBO_TYPES.STAIRS)) {
        const targetPairLen = topCombo ? topCombo.length / 2 : null;
        for (let start = 2; start <= 13; start++) {
          const run = [];
          for (let r = start; r <= 14; r++) {
            if (!byRank[r] || byRank[r].length < 2) break;
            run.push(byRank[r][0], byRank[r][1]);
            const pairsCount = r - start + 1;
            if (pairsCount >= 2 && (!targetPairLen || pairsCount === targetPairLen)) {
              testPlay(run.slice());
            }
          }
        }
      }

      // 6. Straights (5+ consecutive ranks, including Mahjong as 1)
      if (hand.length >= 5 && (!topCombo || topCombo.type === COMBO_TYPES.STRAIGHT || topCombo.type === COMBO_TYPES.BOMB_FLUSH)) {
        const targetLen = topCombo ? topCombo.length : null;
        const repByRank = {};
        if (mahjong) repByRank[1] = mahjong;
        for (const r of ranks) repByRank[r] = byRank[r][0];

        for (let start = 1; start <= 10; start++) {
          const seq = [];
          for (let r = start; r <= 14; r++) {
            if (!repByRank[r]) break;
            seq.push(repByRank[r]);
            if (seq.length >= 5 && (!targetLen || seq.length === targetLen)) {
              testPlay(seq.slice());
            }
          }
        }
      }

      // 7. Bombs (4-of-a-kind)
      for (const r of ranks) {
        if (byRank[r].length === 4) {
          testPlay(byRank[r].slice());
        }
      }

      if (hasWish) {
        const wishCompliant = candidates.filter(c => c.containsWish);
        if (wishCompliant.length > 0) {
          return wishCompliant;
        }
      }

      return candidates;
    }

    chooseAction(engine, playerId) {
      const hand = engine.hands[playerId];
      const topCombo = engine.topCombo;
      const isLead = (topCombo === null);
      const partnerId = (playerId + 2) % 4;
      const oppIds = [(playerId + 1) % 4, (playerId + 3) % 4];
      const partnerCalledTichu = engine.grandTichuCalls[partnerId] || engine.smallTichuCalls[partnerId];

      // Yield trick to partner if partner is currently winning
      if (!isLead && engine.currentTrick.length > 0) {
        const currentWinnerId = engine.currentTrick[engine.currentTrick.length - 1].playerId;
        if (currentWinnerId === partnerId) {
          if (partnerCalledTichu || topCombo.rank >= this.profile.yieldPartnerRank || topCombo.isBomb || topCombo.cards[0].special === SPECIALS.DRAGON) {
            if (!engine.playerHasWishRank(playerId) || engine.findLegalPlaysContainingRank(playerId, engine.activeWish).length === 0) {
              return { cardIds: [], wishRank: null };
            }
          }
        }
      }

      const candidates = this.findCandidatePlays(hand, topCombo, engine.activeWish, engine.wishFulfilled);
      if (candidates.length === 0) {
        return { cardIds: [], wishRank: null };
      }

      const isConstrainedByWish = (engine.activeWish && !engine.wishFulfilled && engine.playerHasWishRank(playerId));
      if (isLead && !isConstrainedByWish) {
        const dogCard = hand.find(c => c.special === SPECIALS.DOG);
        const shouldPassLead = partnerCalledTichu || (this.profile.id === 'controller' ? engine.hands[partnerId].length >= 1 : engine.hands[partnerId].length > hand.length);
        if (dogCard && shouldPassLead) {
          return { cardIds: [dogCard.id], wishRank: null };
        }
      }

      const opponentClose = oppIds.some(opp => engine.hands[opp].length > 0 && engine.hands[opp].length <= this.profile.bombTriggerOppCards);
      const trickPts = engine.currentTrick.reduce((sum, t) => sum + t.cards.reduce((s, c) => s + c.points, 0), 0);

      let bestPlay = null;
      let bestScore = -999999;

      for (const cand of candidates) {
        let score = 0;
        const combo = cand.combo;

        if (combo.isBomb) {
          if (opponentClose || trickPts >= this.profile.bombTriggerPts) {
            score += 500;
          } else {
            score -= this.profile.bombHoldPenalty;
          }
        } else {
          score -= (combo.rank * this.profile.rankPenalty);
          score += (combo.length * this.profile.comboWeight);

          if (isLead && combo.cards.some(c => c.special === SPECIALS.MAHJONG)) {
            score += this.profile.leadMahjongBonus;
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

      let wishRank = null;
      if (bestPlay.cards.some(c => c.special === SPECIALS.MAHJONG)) {
        const rankCounts = {};
        for (const c of hand) {
          if (c.special === null) rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1;
        }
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
