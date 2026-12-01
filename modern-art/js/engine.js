/**
 * Modern Art (모던아트) Game Engine
 * BoardGame Suite #05
 * Official Reiner Knizia rules implementation
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ModernArtEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ARTISTS = [
    { id: 'lite', name: 'Lite Metal', totalCards: 12, color: '#f59e0b' },
    { id: 'yoko', name: 'Yoko', totalCards: 13, color: '#ec4899' },
    { id: 'christin', name: 'Christin P', totalCards: 14, color: '#06b6d4' },
    { id: 'karl', name: 'Karl Gitter', totalCards: 15, color: '#f97316' },
    { id: 'krypto', name: 'Krypto', totalCards: 16, color: '#10b981' }
  ];

  const AUCTION_TYPES = ['open', 'once', 'sealed', 'fixed', 'double'];

  // 70 Cards Master Deck
  function generateDeck() {
    const deck = [];
    let idCounter = 1;

    // Lite Metal (12)
    const liteTypes = ['open', 'open', 'open', 'once', 'once', 'once', 'sealed', 'sealed', 'fixed', 'fixed', 'double', 'double'];
    liteTypes.forEach(t => deck.push({ id: `c_${idCounter++}`, artist: 'lite', type: t, title: `Lite #${deck.length + 1}` }));

    // Yoko (13)
    const yokoTypes = ['open', 'open', 'open', 'once', 'once', 'once', 'sealed', 'sealed', 'sealed', 'fixed', 'fixed', 'double', 'double'];
    yokoTypes.forEach(t => deck.push({ id: `c_${idCounter++}`, artist: 'yoko', type: t, title: `Yoko #${deck.length + 1}` }));

    // Christin P (14)
    const christinTypes = ['open', 'open', 'open', 'once', 'once', 'once', 'sealed', 'sealed', 'sealed', 'fixed', 'fixed', 'fixed', 'double', 'double'];
    christinTypes.forEach(t => deck.push({ id: `c_${idCounter++}`, artist: 'christin', type: t, title: `Christin #${deck.length + 1}` }));

    // Karl Gitter (15)
    const karlTypes = ['open', 'open', 'open', 'once', 'once', 'once', 'once', 'sealed', 'sealed', 'sealed', 'fixed', 'fixed', 'fixed', 'double', 'double'];
    karlTypes.forEach(t => deck.push({ id: `c_${idCounter++}`, artist: 'karl', type: t, title: `Karl #${deck.length + 1}` }));

    // Krypto (16)
    const kryptoTypes = ['open', 'open', 'open', 'once', 'once', 'once', 'once', 'sealed', 'sealed', 'sealed', 'sealed', 'fixed', 'fixed', 'fixed', 'double', 'double'];
    kryptoTypes.forEach(t => deck.push({ id: `c_${idCounter++}`, artist: 'krypto', type: t, title: `Krypto #${deck.length + 1}` }));

    return deck;
  }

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

  class ModernArtGame {
    constructor(options = {}) {
      this.playerCount = options.playerCount || 4;
      if (this.playerCount < 3 || this.playerCount > 5) {
        throw new Error('Modern Art supports 3 to 5 players.');
      }
      this.rng = createRng(options.seed || Date.now());
      this.playerNames = options.playerNames || ['플레이어', 'AI 알렉스', 'AI 베아트리스', 'AI 찰스', 'AI 데이비드'].slice(0, this.playerCount);

      this.initGame();
    }

    initGame() {
      this.deck = shuffle(generateDeck(), this.rng);
      this.round = 1;
      this.auctioneerIndex = 0;
      this.isGameOver = false;
      this.log = [];

      // Value matrix: roundValues[artistId] = [r1Val, r2Val, r3Val, r4Val]
      this.roundValues = {
        lite: [0, 0, 0, 0],
        yoko: [0, 0, 0, 0],
        christin: [0, 0, 0, 0],
        karl: [0, 0, 0, 0],
        krypto: [0, 0, 0, 0]
      };

      // Played card counts in current round: roundPlayed[artistId] = count
      this.roundPlayed = { lite: 0, yoko: 0, christin: 0, karl: 0, krypto: 0 };

      // Players setup
      this.players = [];
      for (let i = 0; i < this.playerCount; i++) {
        this.players.push({
          id: i,
          name: this.playerNames[i],
          money: 100000, // $100k
          hand: [],
          boughtPaintings: [] // paintings bought this round to sell to museum
        });
      }

      // Deal cards for Round 1
      this.dealRoundCards();

      // Current Auction state
      this.currentAuction = null;
    }

    recordLog(msg) {
      this.log.push({ round: this.round, msg });
    }

    dealRoundCards() {
      // Deal counts based on player count and round
      // 3p: 10 (R1), 6 (R2), 6 (R3), 0 (R4)
      // 4p: 9 (R1), 4 (R2), 4 (R3), 0 (R4)
      // 5p: 8 (R1), 3 (R2), 3 (R3), 0 (R4)
      let dealCount = 0;
      if (this.round === 1) {
        dealCount = this.playerCount === 3 ? 10 : this.playerCount === 4 ? 9 : 8;
      } else if (this.round === 2 || this.round === 3) {
        dealCount = this.playerCount === 3 ? 6 : this.playerCount === 4 ? 4 : 3;
      } else {
        dealCount = 0;
      }

      if (dealCount > 0) {
        for (const p of this.players) {
          for (let i = 0; i < dealCount; i++) {
            if (this.deck.length > 0) {
              p.hand.push(this.deck.pop());
            }
          }
        }
      }
    }

    getArtistCumulativePrice(artistId) {
      return this.roundValues[artistId].reduce((a, b) => a + b, 0);
    }

    startAuction(playerIdx, cardId, secondCardId = null) {
      if (this.isGameOver) return;
      if (playerIdx !== this.auctioneerIndex) {
        throw new Error('현재 경매 차례가 아닙니다.');
      }
      const player = this.players[playerIdx];
      const cardIdx = player.hand.findIndex(c => c.id === cardId);
      if (cardIdx === -1) throw new Error('손패에 카드가 없습니다.');

      const card = player.hand.splice(cardIdx, 1)[0];
      const cardsInAuction = [card];

      // Handle Double Auction
      if (card.type === 'double' && secondCardId) {
        const secondIdx = player.hand.findIndex(c => c.id === secondCardId && c.artist === card.artist);
        if (secondIdx !== -1) {
          const secondCard = player.hand.splice(secondIdx, 1)[0];
          cardsInAuction.push(secondCard);
        }
      }

      // Increment played count for the artist
      for (const c of cardsInAuction) {
        this.roundPlayed[c.artist] += 1;
        // Check if 5th card played -> round ends immediately!
        if (this.roundPlayed[c.artist] >= 5) {
          this.recordLog(`🚨 ${ARTISTS.find(a => a.id === c.artist).name}의 5번째 작품이 출품되어 라운드가 즉시 종료됩니다!`);
          this.endRound();
          return;
        }
      }

      // Determine active auction type
      // If double with 2 cards, 2nd card's type governs; otherwise card.type (if solo double, it's open auction by default)
      let effectiveType = cardsInAuction.length === 2 ? cardsInAuction[1].type : card.type;
      if (effectiveType === 'double') effectiveType = 'open';

      this.currentAuction = {
        auctioneerId: playerIdx,
        cards: cardsInAuction,
        artist: card.artist,
        type: effectiveType,
        highestBid: 0,
        highestBidderId: null,
        bids: {}, // for sealed bid
        onceTurn: (playerIdx + 1) % this.playerCount,
        oncePassedCount: 0,
        fixedPrice: 0
      };

      this.recordLog(`${player.name}: [${ARTISTS.find(a => a.id === card.artist).name}] 작품 ${cardsInAuction.length}점 출품 (${effectiveType} 경매).`);
    }

    // Resolve an auction with winner and final price
    resolveAuction(winnerId, price) {
      if (!this.currentAuction) return;

      const auctioneer = this.players[this.currentAuction.auctioneerId];
      const winner = this.players[winnerId];

      if (winner.money < price) {
        throw new Error('낙찰 대금이 보유 현금보다 많습니다.');
      }

      winner.money -= price;

      if (winnerId === auctioneer.id) {
        // Auctioneer buys -> money goes to bank
      } else {
        // Another player buys -> money goes to auctioneer!
        auctioneer.money += price;
      }

      // Add paintings to winner's gallery
      winner.boughtPaintings.push(...this.currentAuction.cards);

      this.recordLog(`🔨 낙찰! [${winner.name}]이(가) $${price.toLocaleString()}에 작품 ${this.currentAuction.cards.length}점을 낙찰받았습니다.`);

      this.currentAuction = null;
      this.advanceAuctioneer();
    }

    advanceAuctioneer() {
      // Find next player with cards in hand
      let found = false;
      for (let step = 1; step <= this.playerCount; step++) {
        const nextIdx = (this.auctioneerIndex + step) % this.playerCount;
        if (this.players[nextIdx].hand.length > 0) {
          this.auctioneerIndex = nextIdx;
          found = true;
          break;
        }
      }

      // If no player has cards left, end round
      if (!found) {
        this.endRound();
      }
    }

    endRound() {
      // 1. Rank artists by cards played this round
      const sortedArtists = [...ARTISTS].sort((a, b) => {
        const diff = (this.roundPlayed[b.id] || 0) - (this.roundPlayed[a.id] || 0);
        if (diff !== 0) return diff;
        // Tie-break: printed order on board (krypto > karl > christin > yoko > lite)
        return ARTISTS.indexOf(b) - ARTISTS.indexOf(a);
      });

      const rIdx = this.round - 1;

      // Top 3 get $30k, $20k, $10k
      if (this.roundPlayed[sortedArtists[0].id] > 0) this.roundValues[sortedArtists[0].id][rIdx] = 30;
      if (this.roundPlayed[sortedArtists[1].id] > 0) this.roundValues[sortedArtists[1].id][rIdx] = 20;
      if (this.roundPlayed[sortedArtists[2].id] > 0) this.roundValues[sortedArtists[2].id][rIdx] = 10;

      const top3Ids = [sortedArtists[0].id, sortedArtists[1].id, sortedArtists[2].id];

      // 2. Sell paintings to museum
      for (const p of this.players) {
        let roundPayout = 0;
        for (const painting of p.boughtPaintings) {
          // Only sells if artist is in top 3 in THIS round!
          if (top3Ids.includes(painting.artist) && this.roundValues[painting.artist][rIdx] > 0) {
            const unitPrice = this.getArtistCumulativePrice(painting.artist) * 1000;
            roundPayout += unitPrice;
          }
        }
        p.money += roundPayout;
        p.boughtPaintings = []; // discarded
      }

      this.recordLog(`🏛️ 라운드 ${this.round} 정산 완료! (1위: ${sortedArtists[0].name} $30k, 2위: ${sortedArtists[1].name} $20k, 3위: ${sortedArtists[2].name} $10k).`);

      // 3. Check Game Over or Next Round
      if (this.round >= 4) {
        this.endGame();
      } else {
        this.round += 1;
        this.roundPlayed = { lite: 0, yoko: 0, christin: 0, karl: 0, krypto: 0 };
        this.dealRoundCards();
      }
    }

    endGame() {
      this.isGameOver = true;
      const sorted = [...this.players].sort((a, b) => b.money - a.money);
      this.winner = sorted[0];
      this.rankings = sorted;
      this.recordLog(`🏆 게임 종료! 최종 우승: [${this.winner.name}] (최종 자산: $${this.winner.money.toLocaleString()}).`);
    }

    getStateSnapshot() {
      return {
        round: this.round,
        auctioneerIndex: this.auctioneerIndex,
        isGameOver: this.isGameOver,
        winner: this.winner ? { id: this.winner.id, name: this.winner.name, money: this.winner.money } : null,
        roundPlayed: { ...this.roundPlayed },
        roundValues: JSON.parse(JSON.stringify(this.roundValues)),
        players: this.players.map(p => ({
          id: p.id,
          name: p.name,
          money: p.money,
          handCount: p.hand.length,
          galleryCount: p.boughtPaintings.length
        })),
        currentAuction: this.currentAuction ? {
          ...this.currentAuction,
          cards: [...this.currentAuction.cards]
        } : null
      };
    }
  }

  return {
    ModernArtGame,
    ARTISTS,
    AUCTION_TYPES
  };
});
