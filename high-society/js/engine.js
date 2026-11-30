window.HS_MONEY_DENOMS = [1000, 2000, 3000, 4000, 6000, 8000, 10000, 12000, 15000, 20000, 25000];

window.HS_STATUS_DECK = [
    { id: 'lux-1', kind: 'luxury', value: 1, roman: 'I', title: 'PARFUM', krTitle: '향수 & 오트쿠튀르', art: '../assets/high-society/cards/lux-1.jpg', isTrigger: false, auctionType: 'NORMAL' },
    { id: 'lux-2', kind: 'luxury', value: 2, roman: 'II', title: 'CHAMPAGNE', krTitle: '그랑 샴페인', art: '../assets/high-society/cards/lux-2.jpg', isTrigger: false, auctionType: 'NORMAL' },
    { id: 'lux-3', kind: 'luxury', value: 3, roman: 'III', title: 'ORIENT EXPRESS', krTitle: '오리엔트 특급', art: '../assets/high-society/cards/lux-3.jpg', isTrigger: false, auctionType: 'NORMAL' },
    { id: 'lux-4', kind: 'luxury', value: 4, roman: 'IV', title: 'BEAUX-ARTS', krTitle: '살롱 명화', art: '../assets/high-society/cards/lux-4.jpg', isTrigger: false, auctionType: 'NORMAL' },
    { id: 'lux-5', kind: 'luxury', value: 5, roman: 'V', title: 'JOAILLERIE', krTitle: '왕실 보석', art: '../assets/high-society/cards/lux-5.jpg', isTrigger: false, auctionType: 'NORMAL' },
    { id: 'lux-6', kind: 'luxury', value: 6, roman: 'VI', title: 'AUTOMOBILE', krTitle: '클래식 투어러', art: '../assets/high-society/cards/lux-6.jpg', isTrigger: false, auctionType: 'NORMAL' },
    { id: 'lux-7', kind: 'luxury', value: 7, roman: 'VII', title: 'YACHT', krTitle: '리비에라 요트', art: '../assets/high-society/cards/lux-7.jpg', isTrigger: false, auctionType: 'NORMAL' },
    { id: 'lux-8', kind: 'luxury', value: 8, roman: 'VIII', title: 'DRESSAGE', krTitle: '순종 승마', art: '../assets/high-society/cards/lux-8.jpg', isTrigger: false, auctionType: 'NORMAL' },
    { id: 'lux-9', kind: 'luxury', value: 9, roman: 'IX', title: 'OPÉRA', krTitle: '그랑 오페라', art: '../assets/high-society/cards/lux-9.jpg', isTrigger: false, auctionType: 'NORMAL' },
    { id: 'lux-10', kind: 'luxury', value: 10, roman: 'X', title: 'DOMAINE ROYAL', krTitle: '대저택 샤토', art: '../assets/high-society/cards/lux-10.jpg', isTrigger: false, auctionType: 'NORMAL' },
    { id: 'prestige-1', kind: 'prestige', multiplier: 2, roman: '×2', title: 'BELLE ÉPOQUE', krTitle: '명예 ×2', art: '../assets/high-society/cards/prestige-x2.jpg', isTrigger: true, auctionType: 'NORMAL' },
    { id: 'prestige-2', kind: 'prestige', multiplier: 2, roman: '×2', title: 'BON VIVANT', krTitle: '명예 ×2', art: '../assets/high-society/cards/prestige-x2.jpg', isTrigger: true, auctionType: 'NORMAL' },
    { id: 'prestige-3', kind: 'prestige', multiplier: 2, roman: '×2', title: 'JOIE DE VIVRE', krTitle: '명예 ×2', art: '../assets/high-society/cards/prestige-x2.jpg', isTrigger: true, auctionType: 'NORMAL' },
    { id: 'disgrace-fauxpas', kind: 'disgrace', effect: 'FAUX_PAS', roman: '✕', title: 'FAUX PAS', krTitle: '실수 (명품 폐기)', art: '../assets/high-society/cards/disgrace-fauxpas.jpg', isTrigger: false, auctionType: 'AVOID' },
    { id: 'disgrace-passe', kind: 'disgrace', effect: 'PASSE', roman: '-5', title: 'PASSÉ', krTitle: '유행 지남 (-5점)', art: '../assets/high-society/cards/disgrace-passe.jpg', isTrigger: false, auctionType: 'AVOID' },
    { id: 'disgrace-scandale', kind: 'disgrace', effect: 'SCANDALE', roman: '÷2', title: 'SCANDALE', krTitle: '스캔들 (÷2)', art: '../assets/high-society/cards/disgrace-scandale.jpg', isTrigger: true, auctionType: 'AVOID' }
];

window.HS_PLAYER_PRESETS = [
    { name: '플레이어 (나)', color: '#eab308', personality: 'human' },
    { name: '마담 보몽', color: '#60a5fa', personality: 'showoff' },
    { name: '모로 백작', color: '#34d399', personality: 'survivor' },
    { name: '뒤발 남작', color: '#c084fc', personality: 'bluffer' },
    { name: '로랑 공작', color: '#fb7185', personality: 'calculator' }
];

class HighSocietyGame {
    constructor() {
        this.state = 'LOBBY';
        this.players = [];
        this.deck = [];
        this.currentCard = null;
        this.endCard = null;
        this.triggersRevealed = 0;
        this.roundNumber = 0;
        this.starterIndex = 0;
        this.activePlayerIndex = 0;
        this.inAuction = [];
        this.highestBid = 0;
        this.bidHistory = [];
        this.isGameOver = false;
        this.logs = [];
        this.aiTimer = null;
    }

    clearTimers() {
        if (this.aiTimer) {
            clearTimeout(this.aiTimer);
            this.aiTimer = null;
        }
    }

    log(text, type = 'info') {
        const entry = { text, type, time: new Date().toISOString() };
        this.logs.unshift(entry);
        if (typeof window.onHSLog === 'function') {
            window.onHSLog(entry);
        }
    }

    getRemainingCash(player) {
        return player.hand.reduce((sum, value) => sum + value, 0);
    }

    getCommittedBid(player) {
        return player.bidCards.reduce((sum, value) => sum + value, 0);
    }

    getActivePlayer() {
        return this.players[this.activePlayerIndex] || null;
    }

    getNextTriggerRisk() {
        const remainingTriggers = Math.max(0, 4 - this.triggersRevealed);
        const deckRemaining = this.deck.length;
        const immediateEndProb = (this.triggersRevealed === 3 && deckRemaining > 0) ? (remainingTriggers / deckRemaining) : 0;
        return { remainingTriggers, deckRemaining, immediateEndProb };
    }

    computePlayerScore(player) {
        const rawLuxury = player.luxuryCards.reduce((s, c) => s + c.value, 0);
        const hasPasse = player.disgraceCards.some(c => c.effect === 'PASSE');
        const hasScandale = player.disgraceCards.some(c => c.effect === 'SCANDALE');
        const prestigeCount = player.prestigeCards.length;
        const base = Math.max(0, rawLuxury - (hasPasse ? 5 : 0));
        const mult = base * Math.pow(2, prestigeCount);
        const finalScore = hasScandale ? Math.floor(mult / 2) : mult;
        return { rawLuxury, hasPasse, hasScandale, prestigeCount, finalScore };
    }

    startNewGame(config = null) {
        this.clearTimers();
        const seats = (config && Array.isArray(config.seats) && config.seats.length >= 3) ? config.seats : [{ name: '플레이어 (나)', isHuman: true }, { name: 'AI 1' }, { name: 'AI 2' }, { name: 'AI 3' }];
        this.players = seats.map((seat, idx) => {
            const preset = window.HS_PLAYER_PRESETS[idx % window.HS_PLAYER_PRESETS.length];
            return {
                id: idx,
                name: (seat && seat.name) ? seat.name : preset.name,
                isHuman: Boolean(seat.isHuman),
                color: preset.color,
                personality: seat.isHuman ? 'human' : ((seat && seat.personality) ? seat.personality : preset.personality),
                hand: [...window.HS_MONEY_DENOMS],
                bidCards: [],
                spentTotal: 0,
                luxuryCards: [],
                prestigeCards: [],
                disgraceCards: [],
                discardedLuxury: [],
                pendingFauxPas: false
            };
        });

        if (config && Array.isArray(config.customDeck)) {
            this.deck = config.customDeck.map(c => ({ ...c }));
        } else {
            this.deck = [...window.HS_STATUS_DECK];
            this.shuffleDeck();
        }

        this.triggersRevealed = 0;
        this.roundNumber = 0;
        this.starterIndex = 0;
        this.isGameOver = false;
        this.endCard = null;
        this.logs = [];
        this.revealNextCard();
    }

    shuffleDeck() {
        for (let i = this.deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
        }
    }

    revealNextCard() {
        this.clearTimers();
        this.players.forEach(p => p.bidCards = []);
        if (this.deck.length === 0) {
            return this.finishGame();
        }
        const card = this.deck.shift();
        this.roundNumber++;
        if (card.isTrigger) {
            this.triggersRevealed++;
        }
        if (this.triggersRevealed >= 4) {
            this.currentCard = card;
            this.endCard = card;
            this.log('4번째 종료 카드(' + card.title + ') 공개! 경매 없이 즉시 게임 종료!', 'highlight');
            return this.finishGame();
        }
        this.currentCard = card;
        this.state = card.auctionType === 'AVOID' ? 'AVOID_AUCTION' : 'NORMAL_AUCTION';
        this.inAuction = this.players.map(() => true);
        this.activePlayerIndex = this.starterIndex % this.players.length;
        this.highestBid = 0;
        this.bidHistory = [];
        if (typeof window.onHSCardRevealed === 'function') {
            window.onHSCardRevealed(card, this);
        }
        if (typeof window.onHSStateChange === 'function') {
            window.onHSStateChange(this);
        }
        this.scheduleAIIfNeeded();
    }

    placeBid(playerId, addedCards) {
        if ((this.state !== 'NORMAL_AUCTION' && this.state !== 'AVOID_AUCTION') || this.activePlayerIndex !== playerId || !this.inAuction[playerId] || !Array.isArray(addedCards) || addedCards.length === 0) {
            return false;
        }
        const player = this.players[playerId];
        const valid = addedCards.every(value => player.hand.includes(value));
        if (!valid) {
            return false;
        }
        const newTotal = this.getCommittedBid(player) + addedCards.reduce((s, x) => s + x, 0);
        if (newTotal <= this.highestBid) {
            return false;
        }
        addedCards.forEach(value => {
            player.hand.splice(player.hand.indexOf(value), 1);
        });
        player.bidCards.push(...addedCards);
        player.bidCards.sort((a, b) => a - b);
        this.highestBid = newTotal;
        this.bidHistory.push({ type: 'BID', playerId, name: player.name, color: player.color, added: [...addedCards], totalBid: newTotal });
        if (typeof window.onHSBidPlaced === 'function') {
            window.onHSBidPlaced(player, addedCards, newTotal, this);
        }
        this.advanceTurn();
        return true;
    }

    passTurn(playerId) {
        if ((this.state !== 'NORMAL_AUCTION' && this.state !== 'AVOID_AUCTION') || this.activePlayerIndex !== playerId || !this.inAuction[playerId]) {
            return false;
        }
        const player = this.players[playerId];
        if (this.state === 'NORMAL_AUCTION') {
            player.hand.push(...player.bidCards);
            player.hand.sort((a, b) => a - b);
            player.bidCards = [];
            this.inAuction[playerId] = false;
            this.bidHistory.push({ type: 'PASS', playerId, name: player.name, color: player.color, totalBid: 0 });
            const remaining = this.players.reduce((acc, p, idx) => {
                if (this.inAuction[idx]) {
                    acc.push(idx);
                }
                return acc;
            }, []);
            if (remaining.length === 1) {
                const winner = this.players[remaining[0]];
                const paid = this.getCommittedBid(winner);
                winner.spentTotal += paid;
                winner.bidCards = [];
                this.awardCard(winner, this.currentCard, paid);
                return true;
            } else {
                this.advanceTurn();
                return true;
            }
        } else if (this.state === 'AVOID_AUCTION') {
            player.hand.push(...player.bidCards);
            player.hand.sort((a, b) => a - b);
            player.bidCards = [];
            this.players.forEach((other, idx) => {
                if (idx !== playerId) {
                    other.spentTotal += this.getCommittedBid(other);
                    other.bidCards = [];
                }
            });
            this.bidHistory.push({ type: 'PASS_TAKE', playerId, name: player.name, color: player.color, totalBid: 0 });
            this.awardCard(player, this.currentCard, 0);
            return true;
        }
    }

    awardCard(recipient, card, paidAmount) {
        this.starterIndex = recipient.id;
        if (card.kind === 'luxury') {
            if (recipient.pendingFauxPas) {
                recipient.pendingFauxPas = false;
                recipient.discardedLuxury.push(card);
                this.log(recipient.name + ' — 예약된 Faux Pas로 ' + card.krTitle + ' 즉시 폐기!', 'warn');
            } else {
                recipient.luxuryCards.push(card);
            }
        } else if (card.kind === 'prestige') {
            recipient.prestigeCards.push(card);
        } else if (card.kind === 'disgrace') {
            recipient.disgraceCards.push(card);
            if (card.effect === 'FAUX_PAS') {
                if (recipient.luxuryCards.length === 0) {
                    recipient.pendingFauxPas = true;
                } else if (recipient.luxuryCards.length === 1 || !recipient.isHuman) {
                    recipient.luxuryCards.sort((a, b) => a.value - b.value);
                    const removed = recipient.luxuryCards.shift();
                    recipient.discardedLuxury.push(removed);
                } else {
                    this.state = 'AWAITING_FAUX_PAS_DISCARD';
                    if (typeof window.onHSAuctionSettled === 'function') {
                        window.onHSAuctionSettled({ recipient, card, paidAmount }, this);
                    }
                    if (typeof window.onHSStateChange === 'function') {
                        window.onHSStateChange(this);
                    }
                    return;
                }
            }
        }
        if (typeof window.onHSAuctionSettled === 'function') {
            window.onHSAuctionSettled({ recipient, card, paidAmount }, this);
        }
        this.revealNextCard();
    }

    discardLuxuryForFauxPas(playerId, cardId) {
        if (this.state !== 'AWAITING_FAUX_PAS_DISCARD' || this.starterIndex !== playerId) {
            return false;
        }
        const p = this.players[playerId];
        const idx = p.luxuryCards.findIndex(c => c.id === cardId);
        if (idx === -1) {
            return false;
        }
        const [removed] = p.luxuryCards.splice(idx, 1);
        p.discardedLuxury.push(removed);
        this.revealNextCard();
        return true;
    }

    advanceTurn() {
        let idx = (this.activePlayerIndex + 1) % this.players.length;
        while (!this.inAuction[idx]) {
            idx = (idx + 1) % this.players.length;
        }
        this.activePlayerIndex = idx;
        if (typeof window.onHSStateChange === 'function') {
            window.onHSStateChange(this);
        }
        this.scheduleAIIfNeeded();
    }

    scheduleAIIfNeeded() {
        const active = this.getActivePlayer();
        if (!active || active.isHuman) {
            return;
        }
        if (this.state !== 'NORMAL_AUCTION' && this.state !== 'AVOID_AUCTION') {
            return;
        }
        const delay = window.gameSpeed === 'fast' ? 240 : 620;
        this.aiTimer = setTimeout(() => {
            if ((this.state !== 'NORMAL_AUCTION' && this.state !== 'AVOID_AUCTION') || this.getActivePlayer() !== active) {
                return;
            }
            const action = window.hsAI.chooseAction(this, active);
            if (action && action.type === 'BID' && Array.isArray(action.cards) && action.cards.length > 0) {
                const ok = this.placeBid(active.id, action.cards);
                if (!ok) {
                    this.passTurn(active.id);
                }
            } else {
                this.passTurn(active.id);
            }
        }, delay);
    }

    finishGame() {
        this.clearTimers();
        this.players.forEach(p => {
            if (p.bidCards.length > 0) {
                p.hand.push(...p.bidCards);
                p.hand.sort((a, b) => a - b);
                p.bidCards = [];
            }
        });
        this.state = 'GAME_OVER';
        this.isGameOver = true;
        const ranking = this.getFinalRanking();
        if (typeof window.onHSStateChange === 'function') {
            window.onHSStateChange(this);
        }
        if (typeof window.onHSGameOver === 'function') {
            window.onHSGameOver(ranking, this);
        }
        return ranking;
    }

    getFinalRanking() {
        const minCash = Math.min(...this.players.map(p => this.getRemainingCash(p)));
        const items = this.players.map(p => {
            const scoreData = this.computePlayerScore(p);
            const remainingCash = this.getRemainingCash(p);
            const castOut = remainingCash === minCash;
            const maxLuxuryValue = p.luxuryCards.reduce((m, c) => Math.max(m, c.value), 0);
            return { player: p, scoreData, remainingCash, castOut, maxLuxuryValue };
        });
        items.sort((a, b) => {
            if (a.castOut !== b.castOut) {
                return a.castOut ? 1 : -1;
            }
            if (b.scoreData.finalScore !== a.scoreData.finalScore) {
                return b.scoreData.finalScore - a.scoreData.finalScore;
            }
            if (b.remainingCash !== a.remainingCash) {
                return b.remainingCash - a.remainingCash;
            }
            return b.maxLuxuryValue - a.maxLuxuryValue;
        });
        items.forEach((item, idx) => item.rank = idx + 1);
        return items;
    }
}

window.HighSocietyGame = HighSocietyGame;
