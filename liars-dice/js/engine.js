// #03 라이어스 다이스 — 규칙 엔진 (Perudo/Dudo 계열 표준 규칙)
//  · 2~5인, 각자 주사위 5개, 컵 속 주사위는 본인만 확인
//  · 1(에이스)은 만능: 2~6 입찰에서 그 눈으로 셈. 1을 입찰하면 1만 셈
//  · 입찰: 수량을 올리거나, 같은 수량에서 더 높은 눈. 1 입찰은 직전 수량의 절반(올림), 1에서 다른 눈은 2배+1
//  · 첫 입찰은 1로 시작할 수 없음 (주사위가 1개만 남았을 때는 가능)
//  · 도전(거짓말!): 입찰이 맞으면 도전자가, 틀리면 입찰자가 주사위 1개를 잃음. 진 사람이 다음 라운드를 시작
//  · 옵션 정확히(Calza): 정확히 맞으면 주사위 1개 회복(최대 5개), 틀리면 1개 잃음. 전체 주사위가 처음의 절반 초과일 때만 가능
//  · 마지막까지 주사위가 남은 1명이 우승

window.LD_START_DICE = 5;
window.LD_FACE_NAMES = { 1: '에이스(1)', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6' };

window.LD_PLAYER_PRESETS = [
    { name: '플레이어 (나)', color: '#f2a93b', personality: 'human' },
    { name: '선원 보어', color: '#60a5fa', personality: 'calculator' },
    { name: '밀수꾼 리타', color: '#f472b6', personality: 'bluffer' },
    { name: '노선장 오웬', color: '#34d399', personality: 'cautious' },
    { name: '추적자 카일', color: '#c084fc', personality: 'hunter' }
];

window.LD_PERSONALITY_LABELS = {
    human: '사람',
    calculator: '계산형',
    bluffer: '허세형',
    cautious: '소심형',
    hunter: '추적형'
};

class LiarsDiceGame {
    constructor() {
        this.state = 'LOBBY'; // LOBBY | BIDDING | REVEAL | GAME_OVER
        this.players = [];
        this.useCalza = false;
        this.round = 0;
        this.activePlayerIndex = 0;
        this.currentBid = null; // { playerId, quantity, face }
        this.bidHistory = [];
        this.lastReveal = null;
        this.initialDiceTotal = 0;
        this.eliminationOrder = [];
        this.isGameOver = false;
        this.logs = [];
        this.aiTimer = null;
        this.continueTimer = null;
    }

    // ---------- 순수 규칙 함수 (UI / AI / 테스트 공용) ----------

    // 이 입찰이 직전 입찰(prev) 뒤에 둘 수 있는 합법적인 입찰인가
    static isValidBid(prev, quantity, face, totalDice, bidderDiceCount) {
        if (!Number.isInteger(quantity) || !Number.isInteger(face)) return false;
        if (face < 1 || face > 6 || quantity < 1 || quantity > totalDice) return false;
        if (!prev) {
            return !(face === 1 && bidderDiceCount > 1);
        }
        const pq = prev.quantity;
        const pf = prev.face;
        if (pf !== 1 && face !== 1) return quantity > pq || (quantity === pq && face > pf);
        if (pf !== 1 && face === 1) return quantity >= Math.ceil(pq / 2);
        if (pf === 1 && face === 1) return quantity > pq;
        return quantity >= pq * 2 + 1;
    }

    // 모든 주사위(2차원 배열 아님, 1차원 눈 배열)에서 입찰 눈의 개수. 1은 만능(1 입찰 때만 1만 셈)
    static countFace(diceList, face) {
        let ones = 0;
        let exact = 0;
        for (const d of diceList) {
            if (d === 1) ones++;
            if (d === face) exact++;
        }
        return face === 1 ? ones : exact + ones;
    }

    // X ~ Binomial(n, p) 일 때 P(X >= k)
    static probAtLeast(n, p, k) {
        if (k <= 0) return 1;
        if (k > n) return 0;
        let total = 0;
        for (let i = k; i <= n; i++) total += LiarsDiceGame.binomPmf(n, p, i);
        return Math.min(1, Math.max(0, total));
    }

    static binomPmf(n, p, k) {
        if (k < 0 || k > n) return 0;
        let c = 1;
        for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
        return c * Math.pow(p, k) * Math.pow(1 - p, n - k);
    }

    // 내 주사위만 아는 상태에서 "이 입찰이 참일 확률"
    static bidTruthProbability(myDice, totalDice, quantity, face) {
        const unknown = Math.max(0, totalDice - myDice.length);
        const p = face === 1 ? 1 / 6 : 1 / 3;
        const need = quantity - LiarsDiceGame.countFace(myDice, face);
        return LiarsDiceGame.probAtLeast(unknown, p, need);
    }

    // 내 주사위만 아는 상태에서 "정확히 맞을 확률"
    static bidExactProbability(myDice, totalDice, quantity, face) {
        const unknown = Math.max(0, totalDice - myDice.length);
        const p = face === 1 ? 1 / 6 : 1 / 3;
        const need = quantity - LiarsDiceGame.countFace(myDice, face);
        return LiarsDiceGame.binomPmf(unknown, p, need);
    }

    // ---------- 상태 조회 ----------

    log(text, type = 'info') {
        const entry = { text, type, time: new Date().toISOString() };
        this.logs.unshift(entry);
        if (this.logs.length > 150) this.logs.pop();
        if (typeof window.onLDLog === 'function') window.onLDLog(entry);
    }

    clearTimers() {
        if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
        if (this.continueTimer) { clearTimeout(this.continueTimer); this.continueTimer = null; }
    }

    getActivePlayer() {
        return this.players[this.activePlayerIndex] || null;
    }

    getAlivePlayers() {
        return this.players.filter(p => p.diceCount > 0);
    }

    getTotalDice() {
        return this.players.reduce((s, p) => s + p.diceCount, 0);
    }

    allDice() {
        const out = [];
        this.players.forEach(p => { if (p.diceCount > 0) out.push(...p.dice); });
        return out;
    }

    isValidBidFor(playerId, quantity, face) {
        const p = this.players[playerId];
        if (!p) return false;
        return LiarsDiceGame.isValidBid(this.currentBid, quantity, face, this.getTotalDice(), p.diceCount);
    }

    // 해당 눈으로 둘 수 있는 가장 작은 수량 (없으면 null)
    minQuantityForFace(playerId, face) {
        const total = this.getTotalDice();
        for (let q = 1; q <= total; q++) {
            if (this.isValidBidFor(playerId, q, face)) return q;
        }
        return null;
    }

    // 둘 수 있는 모든 합법 입찰 (수량 오름차순, 눈 오름차순)
    listValidBids(playerId) {
        const total = this.getTotalDice();
        const out = [];
        for (let q = 1; q <= total; q++) {
            for (let f = 1; f <= 6; f++) {
                if (this.isValidBidFor(playerId, q, f)) out.push({ quantity: q, face: f });
            }
        }
        return out;
    }

    canCalza(playerId) {
        if (!this.useCalza || this.state !== 'BIDDING' || !this.currentBid) return false;
        if (this.activePlayerIndex !== playerId || this.currentBid.playerId === playerId) return false;
        return this.getTotalDice() * 2 > this.initialDiceTotal;
    }

    canChallenge(playerId) {
        return this.state === 'BIDDING' && Boolean(this.currentBid) && this.activePlayerIndex === playerId && this.currentBid.playerId !== playerId;
    }

    nextAliveIndexAfter(index) {
        const n = this.players.length;
        for (let step = 1; step <= n; step++) {
            const idx = (index + step) % n;
            if (this.players[idx].diceCount > 0) return idx;
        }
        return index;
    }

    // ---------- 진행 ----------

    startNewGame(config = null) {
        this.clearTimers();
        const defaults = [
            { name: '플레이어 (나)', isHuman: true },
            { name: window.LD_PLAYER_PRESETS[1].name, isHuman: false },
            { name: window.LD_PLAYER_PRESETS[2].name, isHuman: false },
            { name: window.LD_PLAYER_PRESETS[3].name, isHuman: false }
        ];
        const seats = (config && Array.isArray(config.seats) && config.seats.length >= 2) ? config.seats : defaults;
        this.useCalza = Boolean(config && config.useCalza);
        this.players = seats.map((seat, idx) => {
            const preset = window.LD_PLAYER_PRESETS[idx % window.LD_PLAYER_PRESETS.length];
            const isHuman = Boolean(seat.isHuman);
            return {
                id: idx,
                name: (seat && seat.name) ? seat.name : preset.name,
                isHuman,
                color: preset.color,
                personality: isHuman ? 'human' : ((seat && seat.personality) ? seat.personality : preset.personality),
                diceCount: window.LD_START_DICE,
                dice: []
            };
        });
        this.initialDiceTotal = this.players.length * window.LD_START_DICE;
        this.round = 0;
        this.eliminationOrder = [];
        this.isGameOver = false;
        this.lastReveal = null;
        this.logs = [];
        this.log('🎲 라이어스 다이스 시작 (' + this.players.length + '인' + (this.useCalza ? ' · 정확히 규칙 ON' : '') + ')', 'highlight');
        this.startRound(0);
    }

    startRound(starterIndex) {
        this.clearTimers();
        this.round++;
        this.currentBid = null;
        this.bidHistory = [];
        this.lastReveal = null;
        this.players.forEach(p => {
            p.dice = [];
            for (let i = 0; i < p.diceCount; i++) p.dice.push(Math.floor(Math.random() * 6) + 1);
            p.dice.sort((a, b) => a - b);
        });
        this.activePlayerIndex = this.players[starterIndex].diceCount > 0 ? starterIndex : this.nextAliveIndexAfter(starterIndex);
        this.state = 'BIDDING';
        this.log('━━ 라운드 ' + this.round + ' (주사위 ' + this.getTotalDice() + '개) · 선: ' + this.getActivePlayer().name + ' ━━', 'round');
        if (typeof window.onLDRoundStart === 'function') window.onLDRoundStart(this);
        if (typeof window.onLDStateChange === 'function') window.onLDStateChange(this);
        this.scheduleAIIfNeeded();
    }

    placeBid(playerId, quantity, face) {
        if (this.state !== 'BIDDING' || this.activePlayerIndex !== playerId) return false;
        if (!this.isValidBidFor(playerId, quantity, face)) return false;
        const player = this.players[playerId];
        this.currentBid = { playerId, quantity, face };
        this.bidHistory.push({ type: 'BID', playerId, name: player.name, color: player.color, quantity, face });
        this.log(player.name + ': ' + quantity + ' × ' + face + ' 입찰');
        if (typeof window.onLDBidPlaced === 'function') window.onLDBidPlaced(player, quantity, face, this);
        this.activePlayerIndex = this.nextAliveIndexAfter(this.activePlayerIndex);
        if (typeof window.onLDStateChange === 'function') window.onLDStateChange(this);
        this.scheduleAIIfNeeded();
        return true;
    }

    challenge(playerId) {
        if (!this.canChallenge(playerId)) return false;
        const bid = this.currentBid;
        const caller = this.players[playerId];
        const bidder = this.players[bid.playerId];
        const count = LiarsDiceGame.countFace(this.allDice(), bid.face);
        const bidTrue = count >= bid.quantity;
        const loser = bidTrue ? caller : bidder;
        this.bidHistory.push({ type: 'CHALLENGE', playerId, name: caller.name, color: caller.color });
        this.resolveReveal({ type: 'CHALLENGE', caller, bidder, bid, count, success: !bidTrue, loser, gainer: null, starter: loser });
        return true;
    }

    callCalza(playerId) {
        if (!this.canCalza(playerId)) return false;
        const bid = this.currentBid;
        const caller = this.players[playerId];
        const bidder = this.players[bid.playerId];
        const count = LiarsDiceGame.countFace(this.allDice(), bid.face);
        const exact = count === bid.quantity;
        this.bidHistory.push({ type: 'CALZA', playerId, name: caller.name, color: caller.color });
        this.resolveReveal({
            type: 'CALZA', caller, bidder, bid, count, success: exact,
            loser: exact ? null : caller,
            gainer: (exact && caller.diceCount < window.LD_START_DICE) ? caller : null,
            starter: caller
        });
        return true;
    }

    resolveReveal(r) {
        const snapshot = this.players.map(p => ({
            id: p.id, name: p.name, color: p.color, diceCount: p.diceCount, dice: [...p.dice]
        }));
        let eliminated = null;
        if (r.loser) {
            r.loser.diceCount -= 1;
            if (r.loser.diceCount === 0) {
                eliminated = r.loser;
                this.eliminationOrder.push(r.loser.id);
            }
        }
        if (r.gainer) r.gainer.diceCount += 1;

        let starterId = r.starter.id;
        if (this.players[starterId].diceCount === 0) {
            starterId = this.nextAliveIndexAfter(starterId);
        }
        this.lastReveal = {
            type: r.type,
            callerId: r.caller.id,
            bidderId: r.bidder.id,
            bid: { ...r.bid },
            count: r.count,
            success: r.success,
            loserId: r.loser ? r.loser.id : null,
            gainerId: r.gainer ? r.gainer.id : null,
            eliminatedId: eliminated ? eliminated.id : null,
            starterId,
            snapshot
        };
        this.state = 'REVEAL';

        const bidText = r.bid.quantity + ' × ' + r.bid.face;
        if (r.type === 'CHALLENGE') {
            this.log(r.caller.name + ' → ' + r.bidder.name + '에게 "거짓말!" (실제 ' + r.count + '개 / 주장 ' + bidText + ')', 'warn');
        } else {
            this.log(r.caller.name + ' → "정확히!" (실제 ' + r.count + '개 / 주장 ' + bidText + ')', 'warn');
        }
        if (r.loser) this.log(r.loser.name + ' 주사위 1개 잃음 (남은 ' + r.loser.diceCount + '개)' + (eliminated ? ' — 탈락!' : ''), 'warn');
        if (r.gainer) this.log(r.gainer.name + ' 정확히 적중! 주사위 1개 회복 (' + r.gainer.diceCount + '개)', 'highlight');

        if (typeof window.onLDReveal === 'function') window.onLDReveal(this.lastReveal, this);
        if (typeof window.onLDStateChange === 'function') window.onLDStateChange(this);

        // 살아있는 사람이 없으면(전원 AI 또는 관전) 자동으로 다음 라운드로 넘어간다
        const humanAlive = this.players.some(p => p.isHuman && p.diceCount > 0);
        if (!humanAlive) {
            const delay = window.gameSpeed === 'fast' ? 500 : 1700;
            this.continueTimer = setTimeout(() => this.continueRound(), delay);
        }
    }

    continueRound() {
        if (this.state !== 'REVEAL') return false;
        if (this.continueTimer) { clearTimeout(this.continueTimer); this.continueTimer = null; }
        if (this.getAlivePlayers().length <= 1) {
            this.finishGame();
            return true;
        }
        this.startRound(this.lastReveal.starterId);
        return true;
    }

    finishGame() {
        this.clearTimers();
        this.state = 'GAME_OVER';
        this.isGameOver = true;
        const winner = this.getAlivePlayers()[0] || null;
        if (winner) this.log('🏆 ' + winner.name + ' 우승! (남은 주사위 ' + winner.diceCount + '개)', 'highlight');
        if (typeof window.onLDStateChange === 'function') window.onLDStateChange(this);
        if (typeof window.onLDGameOver === 'function') window.onLDGameOver(this.getFinalRanking(), this);
    }

    // 1위 = 우승자, 이후는 늦게 탈락한 순서
    getFinalRanking() {
        const winner = this.getAlivePlayers();
        const order = [...winner.map(p => p.id), ...[...this.eliminationOrder].reverse()];
        const seen = new Set();
        const ranked = [];
        order.forEach(id => {
            if (!seen.has(id)) { seen.add(id); ranked.push(this.players[id]); }
        });
        this.players.forEach(p => { if (!seen.has(p.id)) ranked.push(p); });
        return ranked.map((p, i) => ({ rank: i + 1, player: p, diceLeft: p.diceCount }));
    }

    scheduleAIIfNeeded() {
        const active = this.getActivePlayer();
        if (!active || active.isHuman || this.state !== 'BIDDING') return;
        const delay = window.gameSpeed === 'fast' ? 220 : 900;
        this.aiTimer = setTimeout(() => {
            this.aiTimer = null;
            if (this.state !== 'BIDDING' || this.getActivePlayer() !== active) return;
            this.runAI(active);
        }, delay);
    }

    runAI(player) {
        const action = window.ldAI ? window.ldAI.chooseAction(this, player) : null;
        let done = false;
        if (action && action.type === 'BID') done = this.placeBid(player.id, action.quantity, action.face);
        else if (action && action.type === 'CALZA') done = this.callCalza(player.id);
        else if (action && action.type === 'CHALLENGE') done = this.challenge(player.id);
        if (done) return;
        // AI가 불법 행동을 내놓으면 안전하게 대체: 도전할 수 있으면 도전, 아니면 가장 작은 합법 입찰
        if (this.challenge(player.id)) return;
        const bids = this.listValidBids(player.id);
        if (bids.length > 0) this.placeBid(player.id, bids[0].quantity, bids[0].face);
    }
}

window.LiarsDiceGame = LiarsDiceGame;
