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
                break;
        }

        // Cash reserve floor
        const myTotalLeft = 106000 - player.spentTotal;
        const minOtherCash = Math.min(...game.players.filter(p => p.id !== player.id).map(p => 106000 - p.spentTotal - game.getCommittedBid(p)));
        let reserveFloor = player.personality === "survivor" ? 26000 : (player.personality === "showoff" ? 12000 : 18000);
        if (game.triggersRevealed >= 2 && player.personality !== "showoff") {
            reserveFloor = Math.max(reserveFloor, Math.min(38000, minOtherCash));
        }
        const maxAffordableBid = Math.max(0, myTotalLeft - reserveFloor);
        const maxWillingTotalBid = Math.min(baseWillingness + (Math.random() * 2000 - 1000), maxAffordableBid);

        return (bestNewTotal <= maxWillingTotalBid) ? { type: "BID", cards: bestCards } : { type: "PASS" };
    }
};

window.hsAI = new HighSocietyAI();
