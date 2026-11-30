// #03 라이어스 다이스 — 성향별 AI
// AI는 "자기 주사위 + 공개된 입찰 기록 + 남은 주사위 수"만 사용한다. 상대 컵 속 주사위는 절대 보지 않는다.
window.LiarsDiceAI = class {
    constructor() {
        // challengeBelow: 직전 입찰이 참일 확률이 이 값보다 낮으면 도전
        // raiseTarget: 올릴 때 최소로 원하는 참 확률
        // bluffRate: 허세 입찰 빈도
        // calzaAt: 정확히(Calza)를 외치는 최소 정확도 확률
        this.profiles = {
            calculator: { challengeBelow: 0.40, raiseTarget: 0.50, openTarget: 0.62, bluffRate: 0.04, calzaAt: 0.42, track: false },
            bluffer:    { challengeBelow: 0.28, raiseTarget: 0.30, openTarget: 0.38, bluffRate: 0.30, calzaAt: 0.50, track: false },
            cautious:   { challengeBelow: 0.55, raiseTarget: 0.62, openTarget: 0.72, bluffRate: 0.00, calzaAt: 0.55, track: false },
            hunter:     { challengeBelow: 0.40, raiseTarget: 0.50, openTarget: 0.58, bluffRate: 0.08, calzaAt: 0.40, track: true }
        };
    }

    profileOf(player) {
        return this.profiles[player.personality] || this.profiles.calculator;
    }

    // 추적형: 이번 라운드에 다른 사람이 그 눈을 불렀다면 그 사람 컵에 그 눈이 있을 가능성이 높다고 본다
    inferredBonus(game, player, face, profile) {
        if (!profile.track) return 0;
        const bidders = new Set();
        game.bidHistory.forEach(h => {
            if (h.type === 'BID' && h.playerId !== player.id && h.face === face) bidders.add(h.playerId);
        });
        return bidders.size * 0.7;
    }

    truthProb(game, player, quantity, face, profile) {
        const LD = window.LiarsDiceGame;
        const total = game.getTotalDice();
        const base = LD.bidTruthProbability(player.dice, total, quantity, face);
        const bonus = this.inferredBonus(game, player, face, profile);
        if (bonus <= 0) return base;
        // 보너스만큼 기대 개수가 늘었다고 보고 필요 개수를 낮춰 다시 계산
        const unknown = Math.max(0, total - player.dice.length);
        const p = face === 1 ? 1 / 6 : 1 / 3;
        const need = quantity - LD.countFace(player.dice, face) - Math.round(bonus);
        return Math.max(base, LD.probAtLeast(unknown, p, need));
    }

    chooseAction(game, player) {
        const LD = window.LiarsDiceGame;
        const profile = this.profileOf(player);
        const noise = (Math.random() - 0.5) * 0.1;
        const prev = game.currentBid;
        const total = game.getTotalDice();

        if (!prev) {
            return this.chooseOpening(game, player, profile);
        }

        const pTrue = this.truthProb(game, player, prev.quantity, prev.face, profile);

        // 정확히(Calza): 직전 입찰이 정확히 맞을 확률이 충분히 높을 때
        if (game.canCalza(player.id)) {
            const pExact = LD.bidExactProbability(player.dice, total, prev.quantity, prev.face);
            if (pExact >= profile.calzaAt + noise * 0.5) return { type: 'CALZA' };
        }

        const raises = game.listValidBids(player.id).map(b => ({
            ...b,
            p: this.truthProb(game, player, b.quantity, b.face, profile)
        }));

        // 올릴 곳이 없으면 도전할 수밖에 없다
        if (raises.length === 0) return { type: 'CHALLENGE' };

        if (pTrue < profile.challengeBelow + noise) {
            return { type: 'CHALLENGE' };
        }

        // 허세: 내가 가진 눈 쪽으로 크게 올려 본다
        if (profile.bluffRate > 0 && Math.random() < profile.bluffRate) {
            const held = raises.filter(b => LD.countFace(player.dice, b.face) > 0 && b.p >= 0.15);
            if (held.length > 0) {
                const bold = held[Math.min(held.length - 1, Math.floor(held.length * 0.6))];
                return { type: 'BID', quantity: bold.quantity, face: bold.face };
            }
        }

        // 원하는 확률을 넘는 입찰 중 가장 작은 폭으로 올린다 (같은 수량이면 확률이 높은 쪽)
        const target = profile.raiseTarget + noise * 0.5;
        const ok = raises.filter(b => b.p >= target);
        if (ok.length > 0) {
            ok.sort((a, b) => a.quantity - b.quantity || b.p - a.p);
            const minQ = ok[0].quantity;
            const sameQ = ok.filter(b => b.quantity === minQ).sort((a, b) => b.p - a.p);
            return { type: 'BID', quantity: sameQ[0].quantity, face: sameQ[0].face };
        }

        // 마땅한 입찰이 없다: 직전 입찰이 어느 정도 그럴듯하면 가장 안전한 입찰을 하고, 아니면 도전
        const safest = raises.slice().sort((a, b) => b.p - a.p)[0];
        if (safest.p >= pTrue * 0.8 && safest.p >= 0.2) {
            return { type: 'BID', quantity: safest.quantity, face: safest.face };
        }
        return { type: 'CHALLENGE' };
    }

    chooseOpening(game, player, profile) {
        const LD = window.LiarsDiceGame;
        const total = game.getTotalDice();
        const faces = player.dice.length === 1 ? [1, 2, 3, 4, 5, 6] : [2, 3, 4, 5, 6];
        let best = null;
        faces.forEach(face => {
            let bestQ = 1;
            for (let q = 1; q <= total; q++) {
                if (!game.isValidBidFor(player.id, q, face)) continue;
                if (this.truthProb(game, player, q, face, profile) >= profile.openTarget) bestQ = q;
            }
            const held = LD.countFace(player.dice, face);
            const score = bestQ + held * 0.01 + face * 0.001;
            if (!best || score > best.score) best = { quantity: bestQ, face, score };
        });
        if (!best || !game.isValidBidFor(player.id, best.quantity, best.face)) {
            const first = game.listValidBids(player.id)[0];
            return { type: 'BID', quantity: first.quantity, face: first.face };
        }
        return { type: 'BID', quantity: best.quantity, face: best.face };
    }
};

window.ldAI = new window.LiarsDiceAI();
