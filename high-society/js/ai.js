const HS_TUNING = window.HS_AI_TUNING = {
    showoff:    { reserve: 12000, guardFactor: 1.0, guardCap: 65000, guardFrom: 0 },
    survivor:   { reserve: 26000, guardFactor: 1.0, guardCap: 38000, guardFrom: 2 },
    bluffer:    { reserve: 18000, guardFactor: 1.0, guardCap: 38000, guardFrom: 2 },
    calculator: { reserve: 18000, guardFactor: 1.0, guardCap: 38000, guardFrom: 2, hiMult: 0.9, midMult: 0.6, loMult: 0.3 }
};

window.HighSocietyAI = class {
    constructor() {
        // Initialization code if needed
    }

    chooseAction(game, player) {
        const currentCommitted = game.getCommittedBid(player);
        const strictMinTotal = game.highestBid;
        let bestNewTotal = Infinity;
        let bestCards = [];

        // Bitmask loop to find the best bid
        for (let mask = 1; mask < (1 << player.hand.length); mask++) {
            let addedSum = 0;
            let cards = [];
            for (let i = 0; i < player.hand.length; i++) {
                if (mask & (1 << i)) {
                    const denom = player.hand[i];
                    addedSum += denom;
                    cards.push(denom);
                }
            }
            if (currentCommitted + addedSum > strictMinTotal) {
                if (currentCommitted + addedSum < bestNewTotal || 
                    (currentCommitted + addedSum === bestNewTotal && cards.length < bestCards.length)) {
                    bestNewTotal = currentCommitted + addedSum;
                    bestCards = cards;
                }
            }
        }

        if (bestNewTotal === Infinity) {
            return { type: "PASS" };
        }

        // Base willingness calculation
        let baseWillingness = 0;
        const card = game.currentCard;
        switch (card.kind) {
            case "luxury":
                baseWillingness = card.value * 2600 * (player.prestigeCards.length > 0 ? 1.3 : 1);
                break;
            case "prestige":
                baseWillingness = 17000 + player.luxuryCards.reduce((s, c) => s + c.value, 0) * 1400;
                break;
            case "disgrace":
                if (card.effect === "SCANDALE") {
                    baseWillingness = 13000 + game.computePlayerScore(player).finalScore * 500;
                } else if (card.effect === "PASSE") {
                    baseWillingness = 8000;
                } else if (card.effect === "FAUX_PAS") {
                    baseWillingness = player.luxuryCards.length === 0 ? 3000 : 6000 + Math.max(...player.luxuryCards.map(c => c.value)) * 1100;
                }
                break;
        }

        // Personality adjustment
        switch (player.personality) {
            case "showoff":
                if (card.kind === "prestige" || (card.kind === "luxury" && card.value >= 7)) {
                    baseWillingness *= 1.28;
                }
                break;
            case "survivor":
                baseWillingness *= 0.8;
                break;
            case "bluffer":
                if (game.highestBid < baseWillingness * 0.45) {
                    baseWillingness = Math.min(baseWillingness, game.highestBid + 4000);
                } else {
                    baseWillingness *= 0.9;
                }
                break;
            case "calculator":
                baseWillingness *= (1 - game.getNextTriggerRisk().immediateEndProb * 0.25);
                // 점수 효율: 큰 명품·명예 카드에 집중하고, 싼 명품은 헐값일 때만 가진다
                if (card.kind === "luxury") {
                    const t = window.HS_AI_TUNING.calculator;
                    baseWillingness *= card.value >= 7 ? t.hiMult : (card.value <= 3 ? t.loMult : t.midMult);
                }
                break;
        }

        // Cash reserve floor
        const myTotalLeft = 106000 - player.spentTotal;
        const minOtherCash = Math.min(...game.players.filter(p => p.id !== player.id).map(p => 106000 - p.spentTotal - game.getCommittedBid(p)));
        const tune = HS_TUNING[player.personality] || HS_TUNING.calculator;
        let reserveFloor = tune.reserve;
        if (game.triggersRevealed >= tune.guardFrom) {
            reserveFloor = Math.max(reserveFloor, Math.min(tune.guardCap, minOtherCash * tune.guardFactor));
        }
        const maxAffordableBid = Math.max(0, myTotalLeft - reserveFloor);
        const maxWillingTotalBid = Math.min(baseWillingness + (Math.random() * 2000 - 1000), maxAffordableBid);

        return (bestNewTotal <= maxWillingTotalBid) ? { type: "BID", cards: bestCards } : { type: "PASS" };
    }
};

window.hsAI = new HighSocietyAI();
