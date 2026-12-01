/**
 * Splendor (스플렌더) Game Engine
 * BoardGame Suite #04
 * Official Space Cowboys rules implementation
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SplendorEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const GEMS = ['diamond', 'sapphire', 'emerald', 'ruby', 'onyx'];
  const GEM_NAMES = {
    diamond: '다이아(백)',
    sapphire: '사파이어(청)',
    emerald: '에메랄드(녹)',
    ruby: '루비(적)',
    onyx: '오닉스(흑)',
    gold: '황금(조커)'
  };

  // Full 10 Noble Tiles (3 VP each)
  const NOBLES_MASTER = [
    { id: 'n1', vp: 3, req: { diamond: 4, sapphire: 4 } },
    { id: 'n2', vp: 3, req: { sapphire: 4, emerald: 4 } },
    { id: 'n3', vp: 3, req: { emerald: 4, ruby: 4 } },
    { id: 'n4', vp: 3, req: { ruby: 4, onyx: 4 } },
    { id: 'n5', vp: 3, req: { onyx: 4, diamond: 4 } },
    { id: 'n6', vp: 3, req: { diamond: 3, sapphire: 3, emerald: 3 } },
    { id: 'n7', vp: 3, req: { sapphire: 3, emerald: 3, ruby: 3 } },
    { id: 'n8', vp: 3, req: { emerald: 3, ruby: 3, onyx: 3 } },
    { id: 'n9', vp: 3, req: { ruby: 3, onyx: 3, diamond: 3 } },
    { id: 'n10', vp: 3, req: { onyx: 3, diamond: 3, sapphire: 3 } }
  ];

  // Official Card Distribution (Level 1: 40 cards, Level 2: 30 cards, Level 3: 20 cards)
  const CARDS_TIER_1 = [
    // Diamond bonus (8)
    { id: 'c1_01', tier: 1, vp: 0, bonus: 'diamond', cost: { sapphire: 1, emerald: 1, ruby: 1, onyx: 1 } },
    { id: 'c1_02', tier: 1, vp: 0, bonus: 'diamond', cost: { sapphire: 1, emerald: 2, ruby: 1, onyx: 1 } },
    { id: 'c1_03', tier: 1, vp: 0, bonus: 'diamond', cost: { sapphire: 2, emerald: 2, onyx: 1 } },
    { id: 'c1_04', tier: 1, vp: 0, bonus: 'diamond', cost: { diamond: 3 } },
    { id: 'c1_05', tier: 1, vp: 0, bonus: 'diamond', cost: { sapphire: 1, ruby: 2, onyx: 2 } },
    { id: 'c1_06', tier: 1, vp: 0, bonus: 'diamond', cost: { emerald: 1, ruby: 3, onyx: 1 } },
    { id: 'c1_07', tier: 1, vp: 0, bonus: 'diamond', cost: { ruby: 2, onyx: 1 } },
    { id: 'c1_08', tier: 1, vp: 1, bonus: 'diamond', cost: { sapphire: 4 } },
    // Sapphire bonus (8)
    { id: 'c1_09', tier: 1, vp: 0, bonus: 'sapphire', cost: { diamond: 1, emerald: 1, ruby: 1, onyx: 1 } },
    { id: 'c1_10', tier: 1, vp: 0, bonus: 'sapphire', cost: { diamond: 1, emerald: 1, ruby: 2, onyx: 1 } },
    { id: 'c1_11', tier: 1, vp: 0, bonus: 'sapphire', cost: { emerald: 2, ruby: 2, onyx: 1 } },
    { id: 'c1_12', tier: 1, vp: 0, bonus: 'sapphire', cost: { sapphire: 3 } },
    { id: 'c1_13', tier: 1, vp: 0, bonus: 'sapphire', cost: { diamond: 1, emerald: 2, onyx: 2 } },
    { id: 'c1_14', tier: 1, vp: 0, bonus: 'sapphire', cost: { diamond: 1, emerald: 3, ruby: 1 } },
    { id: 'c1_15', tier: 1, vp: 0, bonus: 'sapphire', cost: { emerald: 2, onyx: 1 } },
    { id: 'c1_16', tier: 1, vp: 1, bonus: 'sapphire', cost: { ruby: 4 } },
    // Emerald bonus (8)
    { id: 'c1_17', tier: 1, vp: 0, bonus: 'emerald', cost: { diamond: 1, sapphire: 1, ruby: 1, onyx: 1 } },
    { id: 'c1_18', tier: 1, vp: 0, bonus: 'emerald', cost: { diamond: 1, sapphire: 1, ruby: 1, onyx: 2 } },
    { id: 'c1_19', tier: 1, vp: 0, bonus: 'emerald', cost: { diamond: 1, sapphire: 2, ruby: 2 } },
    { id: 'c1_20', tier: 1, vp: 0, bonus: 'emerald', cost: { emerald: 3 } },
    { id: 'c1_21', tier: 1, vp: 0, bonus: 'emerald', cost: { diamond: 2, ruby: 1, onyx: 2 } },
    { id: 'c1_22', tier: 1, vp: 0, bonus: 'emerald', cost: { diamond: 3, sapphire: 1, onyx: 1 } },
    { id: 'c1_23', tier: 1, vp: 0, bonus: 'emerald', cost: { diamond: 2, sapphire: 1 } },
    { id: 'c1_24', tier: 1, vp: 1, bonus: 'emerald', cost: { onyx: 4 } },
    // Ruby bonus (8)
    { id: 'c1_25', tier: 1, vp: 0, bonus: 'ruby', cost: { diamond: 1, sapphire: 1, emerald: 1, onyx: 1 } },
    { id: 'c1_26', tier: 1, vp: 0, bonus: 'ruby', cost: { diamond: 2, sapphire: 1, emerald: 1, onyx: 1 } },
    { id: 'c1_27', tier: 1, vp: 0, bonus: 'ruby', cost: { diamond: 2, emerald: 1, onyx: 2 } },
    { id: 'c1_28', tier: 1, vp: 0, bonus: 'ruby', cost: { ruby: 3 } },
    { id: 'c1_29', tier: 1, vp: 0, bonus: 'ruby', cost: { diamond: 2, sapphire: 2, onyx: 1 } },
    { id: 'c1_30', tier: 1, vp: 0, bonus: 'ruby', cost: { sapphire: 3, emerald: 1, onyx: 1 } },
    { id: 'c1_31', tier: 1, vp: 0, bonus: 'ruby', cost: { diamond: 1, sapphire: 2 } },
    { id: 'c1_32', tier: 1, vp: 1, bonus: 'ruby', cost: { diamond: 4 } },
    // Onyx bonus (8)
    { id: 'c1_33', tier: 1, vp: 0, bonus: 'onyx', cost: { diamond: 1, sapphire: 1, emerald: 1, ruby: 1 } },
    { id: 'c1_34', tier: 1, vp: 0, bonus: 'onyx', cost: { diamond: 1, sapphire: 2, emerald: 1, ruby: 1 } },
    { id: 'c1_35', tier: 1, vp: 0, bonus: 'onyx', cost: { diamond: 2, sapphire: 2, emerald: 1 } },
    { id: 'c1_36', tier: 1, vp: 0, bonus: 'onyx', cost: { onyx: 3 } },
    { id: 'c1_37', tier: 1, vp: 0, bonus: 'onyx', cost: { diamond: 2, emerald: 2, ruby: 1 } },
    { id: 'c1_38', tier: 1, vp: 0, bonus: 'onyx', cost: { diamond: 1, sapphire: 1, emerald: 3 } },
    { id: 'c1_39', tier: 1, vp: 0, bonus: 'onyx', cost: { emerald: 1, ruby: 2 } },
    { id: 'c1_40', tier: 1, vp: 1, bonus: 'onyx', cost: { emerald: 4 } }
  ];

  const CARDS_TIER_2 = [
    // Diamond bonus (6)
    { id: 'c2_01', tier: 2, vp: 1, bonus: 'diamond', cost: { diamond: 2, sapphire: 2, ruby: 3 } },
    { id: 'c2_02', tier: 2, vp: 1, bonus: 'diamond', cost: { emerald: 3, ruby: 2, onyx: 2 } },
    { id: 'c2_03', tier: 2, vp: 2, bonus: 'diamond', cost: { sapphire: 4, emerald: 2, ruby: 1 } },
    { id: 'c2_04', tier: 2, vp: 2, bonus: 'diamond', cost: { ruby: 5 } },
    { id: 'c2_05', tier: 2, vp: 2, bonus: 'diamond', cost: { diamond: 2, ruby: 4, onyx: 2 } },
    { id: 'c2_06', tier: 2, vp: 3, bonus: 'diamond', cost: { diamond: 6 } },
    // Sapphire bonus (6)
    { id: 'c2_07', tier: 2, vp: 1, bonus: 'sapphire', cost: { sapphire: 2, emerald: 2, onyx: 3 } },
    { id: 'c2_08', tier: 2, vp: 1, bonus: 'sapphire', cost: { diamond: 2, emerald: 3, ruby: 2 } },
    { id: 'c2_09', tier: 2, vp: 2, bonus: 'sapphire', cost: { diamond: 1, emerald: 4, ruby: 2 } },
    { id: 'c2_10', tier: 2, vp: 2, bonus: 'sapphire', cost: { sapphire: 5 } },
    { id: 'c2_11', tier: 2, vp: 2, bonus: 'sapphire', cost: { sapphire: 4, emerald: 2, onyx: 1 } },
    { id: 'c2_12', tier: 2, vp: 3, bonus: 'sapphire', cost: { sapphire: 6 } },
    // Emerald bonus (6)
    { id: 'c2_13', tier: 2, vp: 1, bonus: 'emerald', cost: { diamond: 3, emerald: 2, ruby: 2 } },
    { id: 'c2_14', tier: 2, vp: 1, bonus: 'emerald', cost: { diamond: 2, sapphire: 3, onyx: 2 } },
    { id: 'c2_15', tier: 2, vp: 2, bonus: 'emerald', cost: { diamond: 4, sapphire: 2, onyx: 1 } },
    { id: 'c2_16', tier: 2, vp: 2, bonus: 'emerald', cost: { emerald: 5 } },
    { id: 'c2_17', tier: 2, vp: 2, bonus: 'emerald', cost: { sapphire: 2, emerald: 4, ruby: 2 } },
    { id: 'c2_18', tier: 2, vp: 3, bonus: 'emerald', cost: { emerald: 6 } },
    // Ruby bonus (6)
    { id: 'c2_19', tier: 2, vp: 1, bonus: 'ruby', cost: { sapphire: 3, ruby: 2, onyx: 2 } },
    { id: 'c2_20', tier: 2, vp: 1, bonus: 'ruby', cost: { diamond: 2, sapphire: 2, emerald: 3 } },
    { id: 'c2_21', tier: 2, vp: 2, bonus: 'ruby', cost: { diamond: 1, sapphire: 4, onyx: 2 } },
    { id: 'c2_22', tier: 2, vp: 2, bonus: 'ruby', cost: { onyx: 5 } },
    { id: 'c2_23', tier: 2, vp: 2, bonus: 'ruby', cost: { diamond: 4, ruby: 2, onyx: 1 } },
    { id: 'c2_24', tier: 2, vp: 3, bonus: 'ruby', cost: { ruby: 6 } },
    // Onyx bonus (6)
    { id: 'c2_25', tier: 2, vp: 1, bonus: 'onyx', cost: { diamond: 2, sapphire: 2, onyx: 3 } },
    { id: 'c2_26', tier: 2, vp: 1, bonus: 'onyx', cost: { diamond: 3, ruby: 3, onyx: 1 } },
    { id: 'c2_27', tier: 2, vp: 2, bonus: 'onyx', cost: { diamond: 2, emerald: 1, ruby: 4 } },
    { id: 'c2_28', tier: 2, vp: 2, bonus: 'onyx', cost: { diamond: 5 } },
    { id: 'c2_29', tier: 2, vp: 2, bonus: 'onyx', cost: { emerald: 2, ruby: 4, onyx: 1 } },
    { id: 'c2_30', tier: 2, vp: 3, bonus: 'onyx', cost: { onyx: 6 } }
  ];

  const CARDS_TIER_3 = [
    // Diamond bonus (4)
    { id: 'c3_01', tier: 3, vp: 3, bonus: 'diamond', cost: { sapphire: 3, emerald: 3, ruby: 5, onyx: 3 } },
    { id: 'c3_02', tier: 3, vp: 4, bonus: 'diamond', cost: { onyx: 7 } },
    { id: 'c3_03', tier: 3, vp: 4, bonus: 'diamond', cost: { diamond: 3, ruby: 3, onyx: 6 } },
    { id: 'c3_04', tier: 3, vp: 5, bonus: 'diamond', cost: { diamond: 3, onyx: 7 } },
    // Sapphire bonus (4)
    { id: 'c3_05', tier: 3, vp: 3, bonus: 'sapphire', cost: { diamond: 3, emerald: 3, ruby: 3, onyx: 5 } },
    { id: 'c3_06', tier: 3, vp: 4, bonus: 'sapphire', cost: { diamond: 7 } },
    { id: 'c3_07', tier: 3, vp: 4, bonus: 'sapphire', cost: { diamond: 6, sapphire: 3, emerald: 3 } },
    { id: 'c3_08', tier: 3, vp: 5, bonus: 'sapphire', cost: { diamond: 7, sapphire: 3 } },
    // Emerald bonus (4)
    { id: 'c3_09', tier: 3, vp: 3, bonus: 'emerald', cost: { diamond: 5, sapphire: 3, ruby: 3, onyx: 3 } },
    { id: 'c3_10', tier: 3, vp: 4, bonus: 'emerald', cost: { sapphire: 7 } },
    { id: 'c3_11', tier: 3, vp: 4, bonus: 'emerald', cost: { sapphire: 6, emerald: 3, ruby: 3 } },
    { id: 'c3_12', tier: 3, vp: 5, bonus: 'emerald', cost: { sapphire: 7, emerald: 3 } },
    // Ruby bonus (4)
    { id: 'c3_13', tier: 3, vp: 3, bonus: 'ruby', cost: { diamond: 3, sapphire: 5, emerald: 3, onyx: 3 } },
    { id: 'c3_14', tier: 3, vp: 4, bonus: 'ruby', cost: { emerald: 7 } },
    { id: 'c3_15', tier: 3, vp: 4, bonus: 'ruby', cost: { emerald: 6, ruby: 3, onyx: 3 } },
    { id: 'c3_16', tier: 3, vp: 5, bonus: 'ruby', cost: { emerald: 7, ruby: 3 } },
    // Onyx bonus (4)
    { id: 'c3_17', tier: 3, vp: 3, bonus: 'onyx', cost: { diamond: 3, sapphire: 3, emerald: 5, ruby: 3 } },
    { id: 'c3_18', tier: 3, vp: 4, bonus: 'onyx', cost: { ruby: 7 } },
    { id: 'c3_19', tier: 3, vp: 4, bonus: 'onyx', cost: { diamond: 3, sapphire: 3, onyx: 6 } },
    { id: 'c3_20', tier: 3, vp: 5, bonus: 'onyx', cost: { ruby: 7, onyx: 3 } }
  ];

  // Mulberry32 PRNG
  function createRng(seed) {
    let s = (seed >>> 0) || 123456789;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t >>> 0) / 4294967296);
    };
  }

  function shuffle(array, rng) {
    const a = [...array];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  class SplendorGame {
    constructor(options = {}) {
      this.playerCount = options.playerCount || 4;
      if (this.playerCount < 2 || this.playerCount > 4) {
        throw new Error('Splendor supports 2 to 4 players.');
      }
      this.rng = createRng(options.seed || Date.now());
      this.playerNames = options.playerNames || ['플레이어', 'AI 알렉스', 'AI 베아트리스', 'AI 찰스'].slice(0, this.playerCount);

      this.initGame();
    }

    initGame() {
      // 1. Token Bank Count
      const tokensPerGem = this.playerCount === 2 ? 4 : this.playerCount === 3 ? 5 : 7;
      this.bank = {
        diamond: tokensPerGem,
        sapphire: tokensPerGem,
        emerald: tokensPerGem,
        ruby: tokensPerGem,
        onyx: tokensPerGem,
        gold: 5 // always 5 gold
      };

      // 2. Nobles (playerCount + 1)
      const nobleCount = this.playerCount + 1;
      const shuffledNobles = shuffle(NOBLES_MASTER, this.rng);
      this.nobles = shuffledNobles.slice(0, nobleCount).map(n => ({ ...n }));

      // 3. Decks & Market
      this.decks = {
        1: shuffle(CARDS_TIER_1, this.rng),
        2: shuffle(CARDS_TIER_2, this.rng),
        3: shuffle(CARDS_TIER_3, this.rng)
      };

      this.market = {
        1: [],
        2: [],
        3: []
      };

      // Deal 4 cards face up for each tier
      for (const tier of [1, 2, 3]) {
        for (let i = 0; i < 4; i++) {
          if (this.decks[tier].length > 0) {
            this.market[tier].push(this.decks[tier].pop());
          }
        }
      }

      // 4. Players setup
      this.players = [];
      for (let i = 0; i < this.playerCount; i++) {
        this.players.push({
          id: i,
          name: this.playerNames[i],
          tokens: { diamond: 0, sapphire: 0, emerald: 0, ruby: 0, onyx: 0, gold: 0 },
          bonuses: { diamond: 0, sapphire: 0, emerald: 0, ruby: 0, onyx: 0 },
          cards: [],
          reservedCards: [],
          nobles: [],
          vp: 0
        });
      }

      this.currentPlayerIndex = 0;
      this.round = 1;
      this.isFinalRound = false;
      this.isGameOver = false;
      this.winner = null;
      this.rankings = null;
      this.log = [];

      this.recordLog(`게임 시작! 참가 인원: ${this.playerCount}명, 보석 토큰 각 ${tokensPerGem}개, 귀족 ${nobleCount}명.`);
    }

    recordLog(msg) {
      this.log.push({ round: this.round, msg });
    }

    getCurrentPlayer() {
      return this.players[this.currentPlayerIndex];
    }

    getTotalTokens(player) {
      return Object.values(player.tokens).reduce((a, b) => a + b, 0);
    }

    // --- Action 1: Take 3 different color tokens ---
    canTake3Different(gems) {
      if (this.isGameOver) return false;
      if (!Array.isArray(gems) || gems.length === 0) return false;
      // No duplicate gems
      if ((new Set(gems)).size !== gems.length) return false;
      // Cannot take gold
      if (gems.includes('gold')) return false;

      // Available gems check in bank
      const availableColors = GEMS.filter(g => this.bank[g] > 0);
      if (availableColors.length >= 3) {
        if (gems.length !== 3) return false;
      } else {
        // Official FAQ: If fewer than 3 colors remain in bank, player can take as many different as remain
        if (gems.length !== availableColors.length) return false;
      }

      for (const g of gems) {
        if (!GEMS.includes(g) || this.bank[g] <= 0) return false;
      }
      return true;
    }

    take3Different(gems) {
      if (!this.canTake3Different(gems)) {
        throw new Error('유효하지 않은 3가지 토큰 가져오기 행동입니다.');
      }
      const player = this.getCurrentPlayer();
      for (const g of gems) {
        this.bank[g] -= 1;
        player.tokens[g] += 1;
      }
      this.recordLog(`${player.name}: 서로 다른 보석 토큰 [${gems.map(g => GEM_NAMES[g]).join(', ')}] 수집.`);
      this.finishTurn();
    }

    // --- Action 2: Take 2 same color tokens ---
    canTake2Same(gem) {
      if (this.isGameOver) return false;
      if (!GEMS.includes(gem)) return false;
      if (gem === 'gold') return false;
      return this.bank[gem] >= 4;
    }

    take2Same(gem) {
      if (!this.canTake2Same(gem)) {
        throw new Error(`[${GEM_NAMES[gem]}] 2개를 가져오려면 은행에 4개 이상 남아 있어야 합니다.`);
      }
      const player = this.getCurrentPlayer();
      this.bank[gem] -= 2;
      player.tokens[gem] += 2;
      this.recordLog(`${player.name}: 같은 색 보석 [${GEM_NAMES[gem]}] 2개 수집.`);
      this.finishTurn();
    }

    // --- Action 3: Reserve a Card ---
    canReserveCard(tier, cardIdOrTopDeck = null) {
      if (this.isGameOver) return false;
      const player = this.getCurrentPlayer();
      if (player.reservedCards.length >= 3) return false;

      if (cardIdOrTopDeck === 'top') {
        return this.decks[tier] && this.decks[tier].length > 0;
      } else {
        return this.market[tier] && this.market[tier].some(c => c.id === cardIdOrTopDeck);
      }
    }

    reserveCard(tier, cardIdOrTopDeck = null) {
      if (!this.canReserveCard(tier, cardIdOrTopDeck)) {
        throw new Error('카드를 예약할 수 없습니다. (최대 3장 초과 또는 카드 없음)');
      }
      const player = this.getCurrentPlayer();
      let card = null;

      if (cardIdOrTopDeck === 'top') {
        card = this.decks[tier].pop();
      } else {
        const idx = this.market[tier].findIndex(c => c.id === cardIdOrTopDeck);
        card = this.market[tier].splice(idx, 1)[0];
        // Refill from deck
        if (this.decks[tier].length > 0) {
          this.market[tier].push(this.decks[tier].pop());
        }
      }

      player.reservedCards.push(card);

      // Take 1 gold if available
      let gotGold = false;
      if (this.bank.gold > 0) {
        this.bank.gold -= 1;
        player.tokens.gold += 1;
        gotGold = true;
      }

      this.recordLog(`${player.name}: ${tier}단계 카드 예약${gotGold ? ' (황금 토큰 +1)' : ''}.`);
      this.finishTurn();
    }

    // --- Action 4: Buy a Card ---
    getCardPayment(player, card) {
      let neededGold = 0;
      const payment = { diamond: 0, sapphire: 0, emerald: 0, ruby: 0, onyx: 0, gold: 0 };

      for (const gem of GEMS) {
        const reqCost = card.cost[gem] || 0;
        const discount = player.bonuses[gem] || 0;
        const netCost = Math.max(0, reqCost - discount);

        const regularTokens = player.tokens[gem] || 0;
        const payRegular = Math.min(regularTokens, netCost);
        payment[gem] = payRegular;

        const deficit = netCost - payRegular;
        if (deficit > 0) {
          neededGold += deficit;
        }
      }

      if (neededGold > player.tokens.gold) {
        return null; // Cannot afford
      }
      payment.gold = neededGold;
      return payment;
    }

    canBuyCard(tier, cardId, fromReserved = false) {
      if (this.isGameOver) return false;
      const player = this.getCurrentPlayer();
      let card = null;

      if (fromReserved) {
        card = player.reservedCards.find(c => c.id === cardId);
      } else {
        card = this.market[tier] && this.market[tier].find(c => c.id === cardId);
      }
      if (!card) return false;

      return this.getCardPayment(player, card) !== null;
    }

    buyCard(tier, cardId, fromReserved = false) {
      const player = this.getCurrentPlayer();
      let card = null;

      if (fromReserved) {
        const idx = player.reservedCards.findIndex(c => c.id === cardId);
        if (idx !== -1) card = player.reservedCards[idx];
      } else {
        card = this.market[tier] && this.market[tier].find(c => c.id === cardId);
      }

      if (!card) throw new Error('카드를 찾을 수 없습니다.');

      const payment = this.getCardPayment(player, card);
      if (!payment) {
        throw new Error('보석 토큰이 부족하여 카드를 구매할 수 없습니다.');
      }

      // Execute payment
      for (const gem of [...GEMS, 'gold']) {
        const amt = payment[gem];
        player.tokens[gem] -= amt;
        this.bank[gem] += amt;
      }

      // Add to player tableau
      player.cards.push(card);
      player.bonuses[card.bonus] += 1;
      player.vp += card.vp;

      // Remove from source & refill market
      if (fromReserved) {
        const idx = player.reservedCards.findIndex(c => c.id === cardId);
        player.reservedCards.splice(idx, 1);
      } else {
        const idx = this.market[tier].findIndex(c => c.id === cardId);
        this.market[tier].splice(idx, 1);
        if (this.decks[tier].length > 0) {
          this.market[tier].push(this.decks[tier].pop());
        }
      }

      this.recordLog(`${player.name}: [${GEM_NAMES[card.bonus]}] 카드 구매 (+${card.vp}점, 현재 ${player.vp}점).`);
      this.finishTurn();
    }

    // --- End of Turn Handling ---
    finishTurn() {
      const player = this.getCurrentPlayer();
      this.consecutivePasses = 0; // 실제 행동이 있었으므로 연속 패스 기록을 지운다

      // 1. Check Noble Visit (Only 1 noble can visit per turn)
      for (let i = 0; i < this.nobles.length; i++) {
        const n = this.nobles[i];
        let satisfies = true;
        for (const [gem, req] of Object.entries(n.req)) {
          if ((player.bonuses[gem] || 0) < req) {
            satisfies = false;
            break;
          }
        }
        if (satisfies) {
          player.nobles.push(n);
          player.vp += n.vp;
          this.nobles.splice(i, 1);
          this.recordLog(`🎉 귀족이 ${player.name}에게 방문했습니다! (+${n.vp}점, 현재 ${player.vp}점).`);
          break; // At most one noble per turn
        }
      }

      // 2. Discard excess tokens if > 10 (auto-discard for AI, or caller handles)
      this.handleTokenLimit(player);

      // 3. Check 15 VP End Game Trigger
      if (player.vp >= 15 && !this.isFinalRound) {
        this.isFinalRound = true;
        this.recordLog(`🚨 ${player.name}이 15점에 도달했습니다! 이번 라운드 종료 후 게임이 마감됩니다.`);
      }

      // 4. Advance turn
      this.advanceTurn();
    }

    advanceTurn() {
      this.currentPlayerIndex += 1;
      if (this.currentPlayerIndex >= this.playerCount) {
        this.currentPlayerIndex = 0;
        this.round += 1;

        if (this.isFinalRound) {
          this.endGame();
          return;
        }
      }
    }

    // 보석도 없고 살 수도 예약할 수도 없어 할 수 있는 행동이 하나도 없을 때만 차례를 넘길 수 있다
    canPass() {
      return !this.isGameOver && this.getLegalActions().length === 0;
    }

    passTurn() {
      if (!this.canPass()) return false;
      const player = this.getCurrentPlayer();
      this.consecutivePasses = (this.consecutivePasses || 0) + 1;
      this.recordLog(`${player.name}: 할 수 있는 행동이 없어 차례를 넘깁니다.`);
      // 모든 플레이어가 연속으로 패스했다면 아무도 더 진행할 수 없으므로 게임을 마감한다
      if (this.consecutivePasses >= this.playerCount) {
        this.recordLog('모든 플레이어가 행동할 수 없어 게임을 마감합니다.');
        this.endGame();
        return true;
      }
      this.advanceTurn();
      return true;
    }

    handleTokenLimit(player) {
      let total = this.getTotalTokens(player);
      if (total <= 10) return;

      // Discard down to 10 automatically if needed (prioritizing non-gold)
      const toDiscard = total - 10;
      let discarded = 0;

      for (const gem of [...GEMS, 'gold']) {
        while (player.tokens[gem] > 0 && discarded < toDiscard) {
          player.tokens[gem] -= 1;
          this.bank[gem] += 1;
          discarded += 1;
        }
        if (discarded >= toDiscard) break;
      }
    }

    endGame() {
      this.isGameOver = true;

      // Rank players: Highest VP first. Tie breaker: FEWEST development cards purchased!
      const sorted = [...this.players].sort((a, b) => {
        if (b.vp !== a.vp) return b.vp - a.vp;
        return a.cards.length - b.cards.length; // fewer cards wins tie
      });

      this.rankings = sorted;
      this.winner = sorted[0];

      this.recordLog(`🏆 게임 종료! 최종 우승: [${this.winner.name}] (${this.winner.vp}점, 카드 ${this.winner.cards.length}장).`);
    }

    getLegalActions() {
      if (this.isGameOver) return [];
      const player = this.getCurrentPlayer();
      const actions = [];

      // 1. Buy cards from market
      for (const tier of [1, 2, 3]) {
        for (const card of this.market[tier]) {
          if (this.canBuyCard(tier, card.id, false)) {
            actions.push({ type: 'buy_market', tier, cardId: card.id, card });
          }
        }
      }

      // 2. Buy reserved cards
      for (const card of player.reservedCards) {
        if (this.canBuyCard(card.tier, card.id, true)) {
          actions.push({ type: 'buy_reserved', tier: card.tier, cardId: card.id, card });
        }
      }

      // 3. Take 2 same tokens
      for (const gem of GEMS) {
        if (this.canTake2Same(gem)) {
          actions.push({ type: 'take_same', gem });
        }
      }

      // 4. Take 3 different tokens
      const available = GEMS.filter(g => this.bank[g] > 0);
      if (available.length >= 3) {
        for (let i = 0; i < available.length - 2; i++) {
          for (let j = i + 1; j < available.length - 1; j++) {
            for (let k = j + 1; k < available.length; k++) {
              actions.push({ type: 'take_diff', gems: [available[i], available[j], available[k]] });
            }
          }
        }
      } else if (available.length > 0) {
        actions.push({ type: 'take_diff', gems: [...available] });
      }

      // 5. Reserve cards (if < 3 reserved)
      if (player.reservedCards.length < 3) {
        for (const tier of [1, 2, 3]) {
          for (const card of this.market[tier]) {
            actions.push({ type: 'reserve_market', tier, cardId: card.id, card });
          }
          if (this.decks[tier].length > 0) {
            actions.push({ type: 'reserve_deck', tier });
          }
        }
      }

      return actions;
    }

    getStateSnapshot() {
      return {
        round: this.round,
        currentPlayerIndex: this.currentPlayerIndex,
        bank: { ...this.bank },
        nobles: this.nobles.map(n => ({ ...n })),
        market: {
          1: this.market[1].map(c => ({ ...c })),
          2: this.market[2].map(c => ({ ...c })),
          3: this.market[3].map(c => ({ ...c }))
        },
        deckCounts: {
          1: this.decks[1].length,
          2: this.decks[2].length,
          3: this.decks[3].length
        },
        players: this.players.map(p => ({
          id: p.id,
          name: p.name,
          tokens: { ...p.tokens },
          bonuses: { ...p.bonuses },
          vp: p.vp,
          cardCount: p.cards.length,
          reservedCount: p.reservedCards.length,
          reservedCards: p.reservedCards.map(c => ({ ...c })),
          nobles: p.nobles.map(n => ({ ...n }))
        })),
        isGameOver: this.isGameOver,
        winner: this.winner ? { id: this.winner.id, name: this.winner.name, vp: this.winner.vp } : null
      };
    }
  }

  return {
    SplendorGame,
    GEMS,
    GEM_NAMES,
    NOBLES_MASTER
  };
});
