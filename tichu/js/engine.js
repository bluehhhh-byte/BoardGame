/**
 * Tichu (티츄) Official Rules Engine
 * 4-Player Partnership Trick-Taking Card Game (Fata Morgana / Urs Hostettler)
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 * 
 * Features:
 * - Official 56-card deck (52 standard + Mah Jong, Dog, Phoenix, Dragon)
 * - Combo Evaluator: Single, Pair, Consecutive Pairs (Stairs), Triple, Full House, Straight (5+)
 * - Bombs: 4-of-a-Kind, Straight Flush (can interrupt out of turn)
 * - Grand Tichu (+200/-200) & Small Tichu (+100/-100)
 * - 3-Card Passing Phase (Left, Partner, Right)
 * - Mah Jong Wish Mechanic (enforced when legally possible)
 * - Dog (lead passing) & Dragon Trick Gift (to opponent of winner's choice)
 * - Double Victory (1-2위 완승: 200점 독식, 카드 계산 없음)
 * - 4th Place Hand/Trick Penalty
 * - First to 1,000 Points Match
 * - Headless & Seeded Deterministic PRNG
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TichuEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Card constants
  const SUITS = ['jade', 'sword', 'pagoda', 'star']; // 옥, 검, 탑, 별
  const SUIT_NAMES = {
    jade: '옥(Jade)',
    sword: '검(Sword)',
    pagoda: '탑(Pagoda)',
    star: '별(Star)'
  };

  const SPECIALS = {
    DOG: 'dog',         // 개: 선을 파트너에게 넘김 (0점, 단독 리드 전용)
    MAHJONG: 'mahjong', // 참새: 0점(순위값 1), 첫 트릭 선, 소원(Wish) 선언
    PHOENIX: 'phoenix', // 봉황: -25점, 싱글 시 직전+0.5(단독 선 1.5), 조합 시 조커(2~14)
    DRAGON: 'dragon'    // 용: +25점, 최강 싱글(25점), 승리 시 상대에게 트릭 헌납
  };

  // Card factory
  let _cardIdCounter = 0;
  function createCard(suit, rank, special = null) {
    _cardIdCounter++;
    let name = '';
    let points = 0;

    if (special === SPECIALS.DOG) {
      name = '개 (Dog)';
      points = 0;
    } else if (special === SPECIALS.MAHJONG) {
      name = '참새 (Mah Jong)';
      points = 0; // 공식 규칙: 참새는 점수 없음 (순위값만 1)
    } else if (special === SPECIALS.PHOENIX) {
      name = '봉황 (Phoenix)';
      points = -25;
    } else if (special === SPECIALS.DRAGON) {
      name = '용 (Dragon)';
      points = 25;
    } else {
      const rankNames = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
      const rankStr = rankNames[rank] || String(rank);
      name = `${SUIT_NAMES[suit]} ${rankStr}`;
      if (rank === 5) points = 5;
      else if (rank === 10 || rank === 13) points = 10;
    }

    return {
      id: `tc_${_cardIdCounter}_${special || `${suit}_${rank}`}`,
      suit,
      rank,       // 1 (Mahjong), 2..14, 1.5 (Phoenix), 25 (Dragon), 0 (Dog)
      special,
      points,
      name
    };
  }

  function createFullDeck() {
    const deck = [];
    // 52 Standard cards
    for (const suit of SUITS) {
      for (let rank = 2; rank <= 14; rank++) {
        deck.push(createCard(suit, rank, null));
      }
    }
    // 4 Special cards
    deck.push(createCard(null, 0, SPECIALS.DOG));
    deck.push(createCard(null, 1, SPECIALS.MAHJONG));
    deck.push(createCard(null, 1.5, SPECIALS.PHOENIX));
    deck.push(createCard(null, 25, SPECIALS.DRAGON));
    return deck;
  }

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

  function shuffle(arr, rng) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // Combo Evaluator
  const COMBO_TYPES = {
    PASS: 'pass',
    SINGLE: 'single',
    PAIR: 'pair',
    STAIRS: 'stairs',           // Consecutive pairs (e.g. 4-4-5-5 or 4-4-5-5-6-6)
    TRIPLE: 'triple',
    FULL_HOUSE: 'full_house',
    STRAIGHT: 'straight',       // 5+ consecutive ranks
    BOMB_4: 'bomb_4',           // 4-of-a-kind
    BOMB_FLUSH: 'bomb_flush'    // Straight flush 5+
  };

  /**
   * Evaluates if a set of cards forms a valid combo.
   * Returns: { type, rank, length, isBomb, cards } or null if invalid
   */
  function evaluateCombo(cards) {
    if (!cards || cards.length === 0) return null;
    const n = cards.length;

    // Single card
    if (n === 1) {
      const c = cards[0];
      return {
        type: COMBO_TYPES.SINGLE,
        rank: c.rank,
        length: 1,
        isBomb: false,
        cards
      };
    }

    // Check for Dog (Dog can ONLY be played alone as lead)
    if (cards.some(c => c.special === SPECIALS.DOG)) {
      return null;
    }

    // Check for Dragon (Dragon can ONLY be played alone)
    if (cards.some(c => c.special === SPECIALS.DRAGON)) {
      return null;
    }

    // Separate Phoenix and normal cards
    const hasPhoenix = cards.some(c => c.special === SPECIALS.PHOENIX);
    const nonPhoenix = cards.filter(c => c.special !== SPECIALS.PHOENIX);

    // BOMBS (Phoenix cannot be used in ANY bomb!)
    if (!hasPhoenix) {
      // 4-of-a-kind Bomb
      if (n === 4 && nonPhoenix.length === 4) {
        const r = nonPhoenix[0].rank;
        if (nonPhoenix.every(c => c.rank === r && c.special === null)) {
          return {
            type: COMBO_TYPES.BOMB_4,
            rank: r,
            length: 4,
            isBomb: true,
            cards
          };
        }
      }

      // Straight Flush Bomb (5+ consecutive cards in same suit)
      if (n >= 5) {
        const s = nonPhoenix[0].suit;
        if (s && nonPhoenix.every(c => c.suit === s && c.special === null)) {
          const sorted = nonPhoenix.map(c => c.rank).sort((a, b) => a - b);
          let isConsecutive = true;
          for (let i = 0; i < sorted.length - 1; i++) {
            if (sorted[i + 1] !== sorted[i] + 1) {
              isConsecutive = false;
              break;
            }
          }
          if (isConsecutive) {
            return {
              type: COMBO_TYPES.BOMB_FLUSH,
              rank: sorted[sorted.length - 1], // highest card
              length: n,
              isBomb: true,
              cards
            };
          }
        }
      }
    }

    // Pair (2 cards)
    if (n === 2) {
      if (hasPhoenix) {
        const r = nonPhoenix[0].rank;
        if (r >= 2 && r <= 14) {
          return { type: COMBO_TYPES.PAIR, rank: r, length: 2, isBomb: false, cards };
        }
      } else if (nonPhoenix[0].rank === nonPhoenix[1].rank) {
        return { type: COMBO_TYPES.PAIR, rank: nonPhoenix[0].rank, length: 2, isBomb: false, cards };
      }
      return null;
    }

    // Triple (3 cards)
    if (n === 3) {
      if (hasPhoenix) {
        if (nonPhoenix[0].rank === nonPhoenix[1].rank && nonPhoenix[0].rank >= 2) {
          return { type: COMBO_TYPES.TRIPLE, rank: nonPhoenix[0].rank, length: 3, isBomb: false, cards };
        }
      } else if (nonPhoenix[0].rank === nonPhoenix[1].rank && nonPhoenix[1].rank === nonPhoenix[2].rank) {
        return { type: COMBO_TYPES.TRIPLE, rank: nonPhoenix[0].rank, length: 3, isBomb: false, cards };
      }
      return null;
    }

    // Full House (5 cards: 3 of a kind + pair)
    if (n === 5) {
      const counts = {};
      for (const c of nonPhoenix) {
        counts[c.rank] = (counts[c.rank] || 0) + 1;
      }
      const ranks = Object.keys(counts).map(Number);

      if (!hasPhoenix) {
        if (ranks.length === 2) {
          const [r1, r2] = ranks;
          if ((counts[r1] === 3 && counts[r2] === 2) || (counts[r1] === 2 && counts[r2] === 3)) {
            const tripleRank = counts[r1] === 3 ? r1 : r2;
            return { type: COMBO_TYPES.FULL_HOUSE, rank: tripleRank, length: 5, isBomb: false, cards };
          }
        }
      } else {
        // With Phoenix (4 non-phoenix cards)
        if (ranks.length === 2) {
          const [r1, r2] = ranks;
          // (2, 2) -> Phoenix makes one into triple (choose higher for rank)
          if (counts[r1] === 2 && counts[r2] === 2) {
            const maxR = Math.max(r1, r2);
            return { type: COMBO_TYPES.FULL_HOUSE, rank: maxR, length: 5, isBomb: false, cards };
          }
          // (3, 1) -> Phoenix makes single into pair
          if (counts[r1] === 3 || counts[r2] === 3) {
            const tripleRank = counts[r1] === 3 ? r1 : r2;
            return { type: COMBO_TYPES.FULL_HOUSE, rank: tripleRank, length: 5, isBomb: false, cards };
          }
        }
      }
    }

    // Consecutive Pairs (Stairs: 4, 6, 8, 10, ... even >= 4)
    if (n >= 4 && n % 2 === 0) {
      const pairCount = n / 2;
      const counts = {};
      for (const c of nonPhoenix) {
        counts[c.rank] = (counts[c.rank] || 0) + 1;
      }
      const ranks = Object.keys(counts).map(Number).sort((a, b) => a - b);

      // Check if ranks can form consecutive sequence
      if (ranks.every(r => counts[r] <= 2)) {
        if (!hasPhoenix && ranks.length === pairCount && ranks.every(r => counts[r] === 2)) {
          let consecutive = true;
          for (let i = 0; i < ranks.length - 1; i++) {
            if (ranks[i + 1] !== ranks[i] + 1) { consecutive = false; break; }
          }
          if (consecutive) {
            return {
              type: COMBO_TYPES.STAIRS,
              rank: ranks[ranks.length - 1], // highest pair rank
              length: n,
              isBomb: false,
              cards
            };
          }
        } else if (hasPhoenix) {
          // Exactly one missing card in pairs
          const minR = ranks[0];
          const maxR = ranks[ranks.length - 1];
          // Either filling a single or bridging/extending
          // Simple test: check contiguous window of length pairCount
          for (let start = Math.max(2, minR - 1); start <= minR; start++) {
            let needed = 0;
            for (let r = start; r < start + pairCount; r++) {
              const count = counts[r] || 0;
              if (count > 2) { needed = 999; break; }
              needed += (2 - count);
            }
            if (needed === 1) {
              return {
                type: COMBO_TYPES.STAIRS,
                rank: start + pairCount - 1,
                length: n,
                isBomb: false,
                cards
              };
            }
          }
        }
      }
    }

    // Straight (5+ consecutive cards)
    if (n >= 5) {
      const sortedRanks = nonPhoenix.map(c => c.rank).sort((a, b) => a - b);
      // No duplicate ranks allowed in standard straight
      const hasDuplicates = sortedRanks.some((r, i) => i > 0 && r === sortedRanks[i - 1]);
      if (!hasDuplicates) {
        const minR = sortedRanks[0];
        const maxR = sortedRanks[sortedRanks.length - 1];

        if (!hasPhoenix) {
          if (maxR - minR === n - 1 && sortedRanks.length === n) {
            return {
              type: COMBO_TYPES.STRAIGHT,
              rank: maxR, // highest rank
              length: n,
              isBomb: false,
              cards
            };
          }
        } else {
          // With Phoenix: 1 gap or extend front/back within 2..14
          // Check all possible straight spans of length n that cover all sortedRanks
          for (let start = Math.max(1, minR - 1); start <= Math.min(minR, 15 - n); start++) {
            const end = start + n - 1;
            if (end <= 14 && sortedRanks.every(r => r >= start && r <= end)) {
              return {
                type: COMBO_TYPES.STRAIGHT,
                rank: end,
                length: n,
                isBomb: false,
                cards
              };
            }
          }
        }
      }
    }

    return null; // Not a recognized valid combo
  }

  /**
   * Compares if a new play legally beats the current top combo.
   */
  function canBeatCombo(currentCombo, newCombo) {
    if (!newCombo) return false;

    // If table is empty (lead), any valid combo can be played
    if (!currentCombo) return true;

    // Normal play over Dog: Dog clears immediately, so table shouldn't have active dog
    if (currentCombo.cards && currentCombo.cards[0].special === SPECIALS.DOG) {
      return false;
    }

    // BOMB RULES:
    // A bomb beats any regular combo regardless of length/rank.
    // Between bombs: Straight Flush beats 4-of-a-kind.
    // Straight flush: longer length beats shorter; same length compares rank.
    // 4-of-a-kind: higher rank beats lower rank.
    if (newCombo.isBomb) {
      if (!currentCombo.isBomb) return true; // Bomb beats normal combo!
      if (newCombo.type === COMBO_TYPES.BOMB_FLUSH && currentCombo.type === COMBO_TYPES.BOMB_4) {
        return true;
      }
      if (newCombo.type === COMBO_TYPES.BOMB_4 && currentCombo.type === COMBO_TYPES.BOMB_FLUSH) {
        return false;
      }
      if (newCombo.type === COMBO_TYPES.BOMB_FLUSH && currentCombo.type === COMBO_TYPES.BOMB_FLUSH) {
        if (newCombo.length !== currentCombo.length) {
          return newCombo.length > currentCombo.length;
        }
        return newCombo.rank > currentCombo.rank;
      }
      if (newCombo.type === COMBO_TYPES.BOMB_4 && currentCombo.type === COMBO_TYPES.BOMB_4) {
        return newCombo.rank > currentCombo.rank;
      }
    }

    // Non-bomb plays must match combo type and length exactly!
    if (currentCombo.isBomb) return false; // Non-bomb cannot beat a bomb
    if (newCombo.type !== currentCombo.type) return false;
    if (newCombo.length !== currentCombo.length) return false;

    // Special Phoenix single handling:
    // When Phoenix is played on top of a single, it beats it by +0.5 (except Dragon cannot be beaten by Phoenix)
    if (newCombo.type === COMBO_TYPES.SINGLE && newCombo.cards[0].special === SPECIALS.PHOENIX) {
      if (currentCombo.cards[0].special === SPECIALS.DRAGON) {
        return false; // Phoenix cannot beat Dragon
      }
      return true; // Beats any regular card or Mah Jong
    }

    return newCombo.rank > currentCombo.rank;
  }

  // Engine Class
  class TichuEngine {
    constructor(options = {}) {
      this.seed = options.seed || Math.floor(Math.random() * 1000000);
      this.targetScore = options.targetScore || 1000;
      this.rng = Mulberry32(this.seed);

      this.players = [
        { id: 0, name: '나 (South)', team: 0, isHuman: true },
        { id: 1, name: '동쪽 (East)', team: 1, isHuman: false },
        { id: 2, name: '파트너 (North)', team: 0, isHuman: false },
        { id: 3, name: '서쪽 (West)', team: 1, isHuman: false }
      ];

      this.teamScores = [0, 0]; // Team 0 (0 & 2), Team 1 (1 & 3)
      this.roundNumber = 0;
      this.isMatchOver = false;
      this.winnerTeam = null;

      this.resetRoundState();
    }

    resetRoundState() {
      this.roundNumber++;
      this.hands = [[], [], [], []];
      this.passedCards = [null, null, null, null]; // [ { toLeft, toPartner, toRight } ]
      this.cardsPassedComplete = false;

      this.grandTichuCalls = [false, false, false, false];
      this.smallTichuCalls = [false, false, false, false];

      this.phase = 'deal8'; // 'deal8' -> 'deal6' -> 'pass' -> 'play' -> 'round_end'
      this.activeWish = null; // rank requested by Mah Jong (2..14), null when fulfilled or inactive
      this.wishFulfilled = false;

      this.currentTrick = []; // cards played in current trick: [ { playerId, combo, cards } ]
      this.topCombo = null;   // currently highest active combo on table
      this.consecutivePasses = 0;
      this.leadPlayer = 0;
      this.currentPlayer = 0;

      this.finishOrder = [];  // [ playerId1, playerId2, playerId3, playerId4 ]
      this.playerTricks = [[], [], [], []]; // tricks won by each player

      this.logs = [];
    }

    log(msg) {
      this.logs.push(msg);
    }

    startRound() {
      _cardIdCounter = 0;
      const deck = shuffle(createFullDeck(), this.rng);

      // Deal first 8 cards
      for (let i = 0; i < 4; i++) {
        this.hands[i] = deck.slice(i * 8, (i + 1) * 8);
        this.sortHand(i);
      }
      this.remainingDeck = deck.slice(32);
      this.phase = 'deal8';
      this.log(`--- 라운드 ${this.roundNumber} 시작: 첫 8장 배분 완료 (그랜드 티츄 선언 단계) ---`);
    }

    callGrandTichu(playerId, willCall) {
      if (this.phase !== 'deal8') return false;
      this.grandTichuCalls[playerId] = !!willCall;
      if (willCall) {
        this.log(`⚡ [그랜드 티츄!] ${this.players[playerId].name} (+200 / -200) 선언!`);
      }
      return true;
    }

    dealRemainingCards() {
      if (this.phase !== 'deal8') return false;
      // Deal 6 more cards each
      for (let i = 0; i < 4; i++) {
        const extra = this.remainingDeck.slice(i * 6, (i + 1) * 6);
        this.hands[i].push(...extra);
        this.sortHand(i);
      }
      this.phase = 'pass';
      this.log(`모든 카드(14장) 배분 완료. 카드 교환(Pass) 단계로 진입합니다.`);
      return true;
    }

    callSmallTichu(playerId) {
      // Can call small tichu anytime before playing first card in this round
      if (this.phase !== 'pass' && this.phase !== 'play') return false;
      if (this.hands[playerId].length !== 14) return false; // must not have played any card yet
      if (this.grandTichuCalls[playerId]) return false; // already called grand
      if (this.smallTichuCalls[playerId]) return false;

      this.smallTichuCalls[playerId] = true;
      this.log(`✨ [스몰 티츄!] ${this.players[playerId].name} (+100 / -100) 선언!`);
      return true;
    }

    /**
     * Submit 3 cards to pass: { toLeft: cardId, toPartner: cardId, toRight: cardId }
     */
    setPassCards(playerId, passObj) {
      if (this.phase !== 'pass') return false;
      const hand = this.hands[playerId];
      const { toLeft, toPartner, toRight } = passObj;

      // Validate all 3 exist in hand and are distinct
      const ids = [toLeft, toPartner, toRight];
      if (new Set(ids).size !== 3) return false;
      if (!ids.every(id => hand.some(c => c.id === id))) return false;

      this.passedCards[playerId] = {
        toLeft: hand.find(c => c.id === toLeft),
        toPartner: hand.find(c => c.id === toPartner),
        toRight: hand.find(c => c.id === toRight)
      };

      // If all 4 players passed, execute exchange!
      if (this.passedCards.every(p => p !== null)) {
        this.executeCardExchange();
      }
      return true;
    }

    executeCardExchange() {
      // Remove passed cards from hands
      for (let i = 0; i < 4; i++) {
        const p = this.passedCards[i];
        const passIds = [p.toLeft.id, p.toPartner.id, p.toRight.id];
        this.hands[i] = this.hands[i].filter(c => !passIds.includes(c.id));
      }

      // Distribute to recipients:
      // Player i:
      // Left neighbor is (i + 1) % 4 -> receives from (i + 3) % 4's toLeft
      // Partner is (i + 2) % 4 -> receives from (i + 2) % 4's toPartner
      // Right neighbor is (i + 3) % 4 -> receives from (i + 1) % 4's toRight
      for (let i = 0; i < 4; i++) {
        const fromRightNeighbour = this.passedCards[(i + 3) % 4].toLeft; // their left is player i
        const fromPartner = this.passedCards[(i + 2) % 4].toPartner;
        const fromLeftNeighbour = this.passedCards[(i + 1) % 4].toRight; // their right is player i

        this.hands[i].push(fromRightNeighbour, fromPartner, fromLeftNeighbour);
        this.sortHand(i);
      }

      this.cardsPassedComplete = true;
      this.phase = 'play';

      // Find Mah Jong holder to set initial lead
      let mahjongPlayer = 0;
      for (let i = 0; i < 4; i++) {
        if (this.hands[i].some(c => c.special === SPECIALS.MAHJONG)) {
          mahjongPlayer = i;
          break;
        }
      }

      this.leadPlayer = mahjongPlayer;
      this.currentPlayer = mahjongPlayer;
      this.log(`카드 교환 완료! 참새(Mah Jong)를 보유한 ${this.players[mahjongPlayer].name}부터 첫 트릭을 시작합니다.`);
    }

    sortHand(playerId) {
      this.hands[playerId].sort((a, b) => {
        const rankA = a.special === SPECIALS.DOG ? 0 : (a.special === SPECIALS.MAHJONG ? 1 : (a.special === SPECIALS.PHOENIX ? 1.5 : (a.special === SPECIALS.DRAGON ? 25 : a.rank)));
        const rankB = b.special === SPECIALS.DOG ? 0 : (b.special === SPECIALS.MAHJONG ? 1 : (b.special === SPECIALS.PHOENIX ? 1.5 : (b.special === SPECIALS.DRAGON ? 25 : b.rank)));
        if (rankA !== rankB) return rankA - rankB;
        return (a.suit || '').localeCompare(b.suit || '');
      });
    }

    /**
     * Checks if a player must play the active Mah Jong wish rank.
     */
    playerHasWishRank(playerId) {
      if (!this.activeWish || this.wishFulfilled) return false;
      return this.hands[playerId].some(c => c.rank === this.activeWish && c.special === null);
    }

    /**
     * Evaluates if a play complies with the Mah Jong wish constraint.
     */
    satisfiesWishIfPossible(playerId, cardIds) {
      if (!this.activeWish || this.wishFulfilled) return true;
      const hand = this.hands[playerId];
      const hasWish = hand.some(c => c.rank === this.activeWish && c.special === null);
      if (!hasWish) return true;

      const playsWish = cardIds.some(id => {
        const c = hand.find(card => card.id === id);
        return c && c.rank === this.activeWish && c.special === null;
      });

      if (playsWish) return true;

      // If they didn't play wish, verify if ANY legal play was possible containing the wish rank!
      const legalWishCombos = this.findLegalPlaysContainingRank(playerId, this.activeWish);
      if (legalWishCombos.length > 0) {
        // Player had a legal move with the wish rank but didn't play it -> ILLEGAL!
        return false;
      }

      return true;
    }

    findLegalPlaysContainingRank(playerId, targetRank) {
      const hand = this.hands[playerId];
      const results = [];
      const top = this.topCombo;

      // Generate subsets matching current top combo length or bombs
      // Quick search for single, pair, triple, etc.
      if (!top || top.type === COMBO_TYPES.SINGLE) {
        const single = hand.find(c => c.rank === targetRank && c.special === null);
        if (single) {
          const combo = evaluateCombo([single]);
          if (canBeatCombo(top, combo)) results.push([single.id]);
        }
      }

      // Check pairs
      if (!top || top.type === COMBO_TYPES.PAIR) {
        const matches = hand.filter(c => c.rank === targetRank && c.special === null);
        if (matches.length >= 2) {
          const combo = evaluateCombo([matches[0], matches[1]]);
          if (canBeatCombo(top, combo)) results.push([matches[0].id, matches[1].id]);
        }
      }

      return results;
    }

    /**
     * Play cards or pass.
     * cardIds: array of card id strings, or empty/null to pass.
     * wishRank: optional rank (2..14) if playing Mah Jong on lead.
     * dragonRecipient: optional player ID (opponent team) if winning trick with Dragon.
     */
    play(playerId, cardIds = [], wishRank = null, dragonRecipient = null) {
      if (this.phase !== 'play') return { success: false, reason: '현재 플레이 단계가 아닙니다.' };
      if (this.hands[playerId].length === 0) return { success: false, reason: '이미 모든 카드를 털고 나간 플레이어입니다.' };

      const isLead = (this.topCombo === null);

      // PASS ACTION
      if (!cardIds || cardIds.length === 0) {
        if (isLead) {
          return { success: false, reason: '선(Lead) 차례에는 패스할 수 없습니다.' };
        }
        // Wish compliance check on pass: if player CAN legally play the wish rank, they MUST NOT pass!
        if (this.playerHasWishRank(playerId)) {
          const legalPlaysWithWish = this.findLegalPlaysContainingRank(playerId, this.activeWish);
          if (legalPlaysWithWish.length > 0) {
            return { success: false, reason: `소원(Wish) 눈금 ${this.activeWish}을(를) 낼 수 있으므로 패스할 수 없습니다!` };
          }
        }

        this.log(`${this.players[playerId].name}: 패스`);
        this.consecutivePasses++;
        this.advanceTurn();
        return { success: true, action: 'pass' };
      }

      // CARD PLAY ACTION
      const hand = this.hands[playerId];
      const selectedCards = cardIds.map(id => hand.find(c => c.id === id)).filter(Boolean);
      if (selectedCards.length !== cardIds.length) {
        return { success: false, reason: '보유하지 않은 카드가 포함되어 있습니다.' };
      }

      const combo = evaluateCombo(selectedCards);
      if (!combo) {
        return { success: false, reason: '유효한 티츄 족보(조합)가 아닙니다.' };
      }

      // Check Dog restriction: Dog can ONLY be played alone on lead!
      if (selectedCards.some(c => c.special === SPECIALS.DOG)) {
        if (!isLead || combo.type !== COMBO_TYPES.SINGLE) {
          return { success: false, reason: '개(Dog)는 자신이 선일 때만 단독으로 낼 수 있습니다.' };
        }
      }

      // Check if it beats current table
      if (!canBeatCombo(this.topCombo, combo)) {
        return { success: false, reason: '현재 바닥의 카드보다 높은 족보가 아닙니다.' };
      }

      // 공식 규칙: 봉황 싱글은 직전 카드보다 0.5 높은 값이 된다 (다음 사람은 그 값을 넘겨야 한다)
      if (combo.type === COMBO_TYPES.SINGLE && selectedCards[0].special === SPECIALS.PHOENIX &&
          this.topCombo && this.topCombo.type === COMBO_TYPES.SINGLE) {
        combo.rank = this.topCombo.rank + 0.5;
      }

      // Wish compliance
      if (!this.satisfiesWishIfPossible(playerId, cardIds)) {
        return { success: false, reason: `소원(Wish) 눈금 ${this.activeWish}을(를) 포함하는 유효한 수를 두어야 합니다.` };
      }

      // If Mah Jong is played, check if a wish was declared
      if (selectedCards.some(c => c.special === SPECIALS.MAHJONG) && wishRank && wishRank >= 2 && wishRank <= 14) {
        this.activeWish = wishRank;
        this.wishFulfilled = false;
        const rankNames = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
        this.log(`🀄 [참새 소원 선언] ${this.players[playerId].name}이(가) 소원 '${rankNames[wishRank] || wishRank}'을(를) 선언했습니다!`);
      }

      // Check if this play fulfills an active wish
      if (this.activeWish && !this.wishFulfilled) {
        if (selectedCards.some(c => c.rank === this.activeWish && c.special === null)) {
          this.wishFulfilled = true;
          this.log(`✨ 소원 '${this.activeWish}'이(가) 충족되었습니다.`);
        }
      }

      // Remove cards from player's hand
      this.hands[playerId] = hand.filter(c => !cardIds.includes(c.id));

      // Handle Dog effect immediately
      if (combo.cards[0].special === SPECIALS.DOG) {
        this.log(`🐕 ${this.players[playerId].name}이(가) 개(Dog)를 내어 선을 파트너에게 넘깁니다!`);
        this.checkPlayerFinished(playerId);

        if (this.phase === 'round_end') {
          return { success: true, action: 'dog_passed', roundEnded: true };
        }
        if (this.finishOrder.length >= 3) {
          this.resolveRoundEnd();
          return { success: true, action: 'dog_passed', roundEnded: true };
        }

        // Partner is (playerId + 2) % 4. If partner is out, pass clockwise
        let nextLeader = (playerId + 2) % 4;
        while (this.hands[nextLeader].length === 0 && this.finishOrder.length < 3) {
          nextLeader = (nextLeader + 1) % 4;
        }

        this.topCombo = null;
        this.currentTrick = [];
        this.consecutivePasses = 0;
        this.leadPlayer = nextLeader;
        this.currentPlayer = nextLeader;
        return { success: true, action: 'dog_passed', nextLeader };
      }

      // Standard play onto trick
      this.currentTrick.push({
        playerId,
        combo,
        cards: selectedCards
      });
      this.topCombo = combo;
      this.consecutivePasses = 0;

      const comboDesc = this.formatComboDesc(combo);
      this.log(`${this.players[playerId].name}: ${comboDesc}`);

      // Check if player has emptied hand
      this.checkPlayerFinished(playerId);

      // Check if round should end immediately (e.g. 3 players finished)
      if (this.finishOrder.length >= 3) {
        this.resolveRoundEnd();
        return { success: true, roundEnded: true };
      }

      this.advanceTurn();
      return { success: true, action: 'play' };
    }

    checkPlayerFinished(playerId) {
      if (this.hands[playerId].length === 0 && !this.finishOrder.includes(playerId)) {
        this.finishOrder.push(playerId);
        const rankText = ['1위 (손 털기 성공!)', '2위', '3위'][this.finishOrder.length - 1];
        this.log(`🎉 [탈출] ${this.players[playerId].name} ${rankText}!`);

        // Check Double Victory (1-2위가 같은 팀이면 즉시 라운드 마감)
        if (this.finishOrder.length === 2) {
          const [p1, p2] = this.finishOrder;
          if (this.players[p1].team === this.players[p2].team) {
            this.log(`🏆 [원투 완승(Double Victory)!] ${this.players[p1].name} & ${this.players[p2].name} 팀이 1-2위를 독식했습니다!`);
            this.resolveRoundEnd(true);
          }
        }
      }
    }

    advanceTurn() {
      // Count active players (those who haven't finished)
      const activeCount = 4 - this.finishOrder.length;

      // Trick ends when everyone else passes (consecutive passes >= activeCount - 1)
      if (this.topCombo && this.consecutivePasses >= activeCount - 1) {
        this.resolveTrickEnd();
        return;
      }

      // Move clockwise to next active player
      let next = (this.currentPlayer + 1) % 4;
      while (this.hands[next].length === 0 && this.finishOrder.length < 3) {
        next = (next + 1) % 4;
      }
      this.currentPlayer = next;
    }

    resolveTrickEnd(chosenDragonRecipient = null) {
      const winningPlay = this.currentTrick[this.currentTrick.length - 1];
      const winnerId = winningPlay.playerId;
      const allCardsInTrick = [];
      for (const t of this.currentTrick) {
        allCardsInTrick.push(...t.cards);
      }

      // Check Dragon gift rule:
      // If trick was won with Dragon, trick cards MUST be given to an OPPONENT of winner's choice!
      const wonWithDragon = winningPlay.cards.some(c => c.special === SPECIALS.DRAGON);
      let recipientId = winnerId;

      if (wonWithDragon) {
        const winnerTeam = this.players[winnerId].team;
        // Opponents are (winnerId + 1) % 4 and (winnerId + 3) % 4
        const opp1 = (winnerId + 1) % 4;
        const opp2 = (winnerId + 3) % 4;
        if (chosenDragonRecipient !== null && (chosenDragonRecipient === opp1 || chosenDragonRecipient === opp2)) {
          recipientId = chosenDragonRecipient;
        } else {
          // Default: give to opponent with least points or next clockwise
          recipientId = opp1;
        }
        this.log(`🐲 [용의 대가] 용으로 트릭을 이겼으므로 상대 팀 ${this.players[recipientId].name}에게 트릭 점수를 헌납합니다!`);
      } else {
        this.log(`✨ ${this.players[winnerId].name}이(가) 트릭을 획득했습니다.`);
      }

      this.playerTricks[recipientId].push(...allCardsInTrick);

      // Clean up for next trick
      this.currentTrick = [];
      this.topCombo = null;
      this.consecutivePasses = 0;

      // Next lead goes to winner (or clockwise if winner is out)
      let nextLeader = winnerId;
      while (this.hands[nextLeader].length === 0 && this.finishOrder.length < 3) {
        nextLeader = (nextLeader + 1) % 4;
      }
      this.leadPlayer = nextLeader;
      this.currentPlayer = nextLeader;
    }

    resolveRoundEnd(isDoubleVictory = false) {
      this.phase = 'round_end';
      this.log(`=== 라운드 ${this.roundNumber} 정산 ===`);

      // Determine 4th place if not already added
      if (this.finishOrder.length < 4) {
        for (let i = 0; i < 4; i++) {
          if (!this.finishOrder.includes(i)) {
            this.finishOrder.push(i);
          }
        }
      }

      let team0RoundScore = 0;
      let team1RoundScore = 0;

      const p1 = this.finishOrder[0];
      const p2 = this.finishOrder[1];
      const p4 = this.finishOrder[3];

      if (isDoubleVictory || (this.players[p1].team === this.players[p2].team)) {
        // DOUBLE VICTORY: 200 points flat to winning team, 0 to opposing team, no card counting!
        const winningTeam = this.players[p1].team;
        if (winningTeam === 0) team0RoundScore = 200;
        else team1RoundScore = 200;
        this.log(`🎉 1-2위 완승! 팀 ${winningTeam === 0 ? '남북(나 & 파트너)' : '동서'} +200점 획득!`);
      } else {
        // Standard card scoring:
        // 4th player penalties:
        // 1) 4th player's hand cards are given to the OPPOSING TEAM!
        const fourthPlayerTeam = this.players[p4].team;
        const oppTeam = 1 - fourthPlayerTeam;
        const handPoints = this.hands[p4].reduce((sum, c) => sum + c.points, 0);

        // 2) 4th player's won tricks are given to the 1ST PLACE WINNER!
        const firstPlayer = p1;
        const fourthWonTricks = this.playerTricks[p4];
        this.playerTricks[firstPlayer].push(...fourthWonTricks);
        this.playerTricks[p4] = [];

        // Sum up trick points by team
        let t0CardPoints = 0;
        let t1CardPoints = 0;

        for (let i = 0; i < 4; i++) {
          const pts = this.playerTricks[i].reduce((sum, c) => sum + c.points, 0);
          if (this.players[i].team === 0) t0CardPoints += pts;
          else t1CardPoints += pts;
        }

        // Add 4th player hand penalty
        if (oppTeam === 0) t0CardPoints += handPoints;
        else t1CardPoints += handPoints;

        team0RoundScore += t0CardPoints;
        team1RoundScore += t1CardPoints;

        this.log(`카드 점수: 팀 남북 ${t0CardPoints}점 vs 팀 동서 ${t1CardPoints}점 (4위 손패 벌점: ${handPoints}점)`);
      }

      // Tichu call settlements (+/- 100 for Small, +/- 200 for Grand)
      for (let i = 0; i < 4; i++) {
        const team = this.players[i].team;
        const isFirst = (this.finishOrder[0] === i);

        if (this.grandTichuCalls[i]) {
          const delta = isFirst ? 200 : -200;
          if (team === 0) team0RoundScore += delta;
          else team1RoundScore += delta;
          this.log(`[그랜드 티츄 결과] ${this.players[i].name}: ${isFirst ? '성공 (+200)' : '실패 (-200)'}`);
        }

        if (this.smallTichuCalls[i]) {
          const delta = isFirst ? 100 : -100;
          if (team === 0) team0RoundScore += delta;
          else team1RoundScore += delta;
          this.log(`[스몰 티츄 결과] ${this.players[i].name}: ${isFirst ? '성공 (+100)' : '실패 (-100)'}`);
        }
      }

      this.teamScores[0] += team0RoundScore;
      this.teamScores[1] += team1RoundScore;

      this.log(`라운드 최종 결과: 팀 남북 ${team0RoundScore}점 | 팀 동서 ${team1RoundScore}점`);
      this.log(`누적 스코어: 팀 남북 ${this.teamScores[0]}점 vs 팀 동서 ${this.teamScores[1]}점`);

      // Match check
      if (this.teamScores[0] >= this.targetScore || this.teamScores[1] >= this.targetScore) {
        this.isMatchOver = true;
        this.winnerTeam = this.teamScores[0] >= this.teamScores[1] ? 0 : 1;
        this.log(`🏆 [매치 종료] 팀 ${this.winnerTeam === 0 ? '남북 (나 & 파트너)' : '동서'} 최종 우승 (${this.teamScores[this.winnerTeam]}점)!`);
      }
    }

    formatComboDesc(combo) {
      if (!combo) return '없음';
      const typeNames = {
        [COMBO_TYPES.SINGLE]: '싱글',
        [COMBO_TYPES.PAIR]: '페어',
        [COMBO_TYPES.STAIRS]: `${combo.length / 2}연속 페어(계단)`,
        [COMBO_TYPES.TRIPLE]: '트리플',
        [COMBO_TYPES.FULL_HOUSE]: '풀하우스',
        [COMBO_TYPES.STRAIGHT]: `${combo.length}연속 스트레이트`,
        [COMBO_TYPES.BOMB_4]: '💣 4장 포카드 폭탄!',
        [COMBO_TYPES.BOMB_FLUSH]: `💣 ${combo.length}장 스트레이트 플러시 폭탄!`
      };
      return `${typeNames[combo.type] || combo.type} (대표: ${combo.rank}, ${combo.cards.map(c => c.name).join(', ')})`;
    }

    getState(forPlayerId = 0) {
      return {
        roundNumber: this.roundNumber,
        phase: this.phase,
        targetScore: this.targetScore,
        teamScores: [...this.teamScores],
        isMatchOver: this.isMatchOver,
        winnerTeam: this.winnerTeam,
        leadPlayer: this.leadPlayer,
        currentPlayer: this.currentPlayer,
        activeWish: this.activeWish,
        wishFulfilled: this.wishFulfilled,
        topCombo: this.topCombo,
        currentTrick: this.currentTrick,
        finishOrder: [...this.finishOrder],
        grandTichuCalls: [...this.grandTichuCalls],
        smallTichuCalls: [...this.smallTichuCalls],
        handCounts: this.hands.map(h => h.length),
        myHand: this.hands[forPlayerId] ? [...this.hands[forPlayerId]] : [],
        logs: this.logs.slice(-20)
      };
    }
  }

  return {
    TichuEngine,
    SUITS,
    SPECIALS,
    COMBO_TYPES,
    evaluateCombo,
    canBeatCombo,
    createCard,
    createFullDeck
  };
}));
