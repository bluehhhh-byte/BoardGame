// Las Vegas (Rüdiger Dorn / alea) Official Rules Game Engine
// Supports 2~5 players (Human/AI mix) + Official White Neutral Dice Variant

const CASINO_THEMES = [
    { number: 1, name: 'GOLDEN NUGGET', krName: '골든 너겟', accent: '#f59e0b' },
    { number: 2, name: 'CAESARS PALACE', krName: '시저스 팰리스', accent: '#e2e8f0' },
    { number: 3, name: 'BELLAGIO', krName: '벨라지오', accent: '#38bdf8' },
    { number: 4, name: 'FLAMINGO', krName: '플라밍고', accent: '#f472b6' },
    { number: 5, name: 'LUXOR', krName: '룩소르', accent: '#fb923c' },
    { number: 6, name: 'THE MIRAGE', krName: '미라지', accent: '#34d399' }
];

const PLAYER_PRESETS = [
    { name: '플레이어', color: '#ef4444', dark: '#991b1b', light: '#fca5a5', label: '레드', personality: 'human' },
    { name: '에이스', color: '#3b82f6', dark: '#1e40af', light: '#93c5fd', label: '블루', personality: 'aggressive' },
    { name: '잭팟', color: '#10b981', dark: '#065f46', light: '#6ee7b7', label: '그린', personality: 'greedy' },
    { name: '럭키', color: '#eab308', dark: '#854d0e', light: '#fde047', label: '골드', personality: 'tactical' },
    { name: '벨벳', color: '#a855f7', dark: '#581c87', light: '#d8b4fe', label: '퍼플', personality: 'balanced' }
];

const NEUTRAL_ID = 'neutral';

class LasVegasGame {
    constructor() {
        this.totalRounds = 4;
        this.currentRound = 1;
        this.startPlayerIndex = 0;
        this.activePlayerIndex = 0;
        this.moneyDeck = [];
        this.isGameOver = false;
        this.state = 'LOBBY'; // LOBBY, WAITING_ROLL, WAITING_SELECT, SETTLING, GAME_OVER
        this.useNeutralDice = true; // 공식 중립(흰색) 주사위 규칙
        this.players = [];
        this.casinos = [];
        this.currentRoll = { own: [], neutral: [] };
        this.logs = [];
        this.aiTimer = null;
        this.settleTimer = null;
    }

    clearTimers() {
        if (this.aiTimer) { clearTimeout(this.aiTimer); this.aiTimer = null; }
        if (this.settleTimer) { clearTimeout(this.settleTimer); this.settleTimer = null; }
    }

    log(text, type = 'info') {
        const entry = {
            text,
            type,
            time: new Date().toLocaleTimeString('ko-KR', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
        };
        this.logs.unshift(entry);
        if (this.logs.length > 120) this.logs.pop();
        if (window.onGameLog) window.onGameLog(entry);
    }

    // 공식 라스베가스 54장 지폐 덱 ($10K x6, $20K x8, $30K x8, $40K x6, $50K x6, $60K~$90K x5)
    createMoneyDeck() {
        const deck = [];
        const distribution = [
            { val: 10000, count: 6 },
            { val: 20000, count: 8 },
            { val: 30000, count: 8 },
            { val: 40000, count: 6 },
            { val: 50000, count: 6 },
            { val: 60000, count: 5 },
            { val: 70000, count: 5 },
            { val: 80000, count: 5 },
            { val: 90000, count: 5 }
        ];
        distribution.forEach(item => {
            for (let i = 0; i < item.count; i++) deck.push(item.val);
        });
        // Fisher-Yates 셔플
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        return deck;
    }

    // 인원수에 따른 공식 중립 주사위 배분 (2인: 각 4개, 3~4인: 각 2개, 5인: 0개)
    getNeutralDicePerPlayer(playerCount) {
        if (!this.useNeutralDice) return 0;
        if (playerCount === 2) return 4;
        if (playerCount === 3 || playerCount === 4) return 2;
        return 0;
    }

    // 새 게임 구성 및 시작
    startNewGame(config = null) {
        this.clearTimers();

        const defaultSeats = [
            { name: '플레이어 (나)', isHuman: true, personality: 'human' },
            { name: 'AI 에이스', isHuman: false, personality: 'aggressive' },
            { name: 'AI 잭팟', isHuman: false, personality: 'greedy' },
            { name: 'AI 럭키', isHuman: false, personality: 'tactical' }
        ];

        const seats = (config && config.seats && config.seats.length >= 2) ? config.seats : defaultSeats;
        this.useNeutralDice = config ? Boolean(config.useNeutralDice) : true;

        const neutralPerPlayer = this.getNeutralDicePerPlayer(seats.length);

        this.players = seats.map((seat, idx) => {
            const preset = PLAYER_PRESETS[idx % PLAYER_PRESETS.length];
            return {
                id: idx,
                name: seat.name || preset.name,
                isHuman: seat.isHuman,
                color: preset.color,
                dark: preset.dark,
                light: preset.light,
                colorLabel: preset.label,
                personality: seat.isHuman ? 'human' : (seat.personality || preset.personality),
                diceTotal: 8,
                diceRemaining: 8,
                neutralTotal: neutralPerPlayer,
                neutralRemaining: neutralPerPlayer,
                cash: 0,
                billsWon: []
            };
        });

        this.casinos = CASINO_THEMES.map(theme => ({
            ...theme,
            bills: [],
            totalCash: 0,
            dice: {} // { [playerId]: count, neutral: count }
        }));

        this.currentRound = 1;
        this.startPlayerIndex = 0;
        this.isGameOver = false;
        this.moneyDeck = this.createMoneyDeck();
        this.logs = [];
        this.currentRoll = { own: [], neutral: [] };

        const neutralText = neutralPerPlayer > 0 ? ` · 중립 주사위 각 ${neutralPerPlayer}개` : '';
        this.log(`🎰 라스베가스 새 게임 시작 (${this.players.length}인${neutralText})`, 'highlight');
        this.startRound(1);
    }

    startRound(roundNum) {
        this.clearTimers();
        this.currentRound = roundNum;
        this.startPlayerIndex = (roundNum - 1) % this.players.length;
        this.activePlayerIndex = this.startPlayerIndex;
        this.currentRoll = { own: [], neutral: [] };

        // 플레이어 주사위 리셋
        this.players.forEach(p => {
            p.diceRemaining = p.diceTotal;
            p.neutralRemaining = p.neutralTotal;
        });

        // 6개 카지노에 최소 $50,000 이상이 되도록 지폐 딜링
        this.casinos.forEach(casino => {
            casino.bills = [];
            casino.totalCash = 0;
            casino.dice = {};
            this.players.forEach(p => { casino.dice[p.id] = 0; });
            if (this.useNeutralDice) casino.dice[NEUTRAL_ID] = 0;

            while (casino.totalCash < 50000) {
                if (this.moneyDeck.length === 0) {
                    this.moneyDeck = this.createMoneyDeck();
                }
                const bill = this.moneyDeck.pop();
                casino.bills.push(bill);
                casino.totalCash += bill;
            }
            casino.bills.sort((a, b) => b - a);
        });

        this.state = 'WAITING_ROLL';
        this.log(`━━━ 라운드 ${roundNum} / ${this.totalRounds} 시작 (선: ${this.getActivePlayer().name}) ━━━`, 'round');

        if (window.onStateChange) window.onStateChange(this);

        if (!this.getActivePlayer().isHuman) {
            const delay = window.gameSpeed === 'fast' ? 350 : 750;
            this.aiTimer = setTimeout(() => this.processAITurn(), delay);
        }
    }

    getActivePlayer() {
        return this.players[this.activePlayerIndex];
    }

    getTotalDiceRemaining(player) {
        return player.diceRemaining + player.neutralRemaining;
    }

    // 현재 턴 플레이어 주사위 굴리기
    rollActivePlayerDice() {
        if (this.state !== 'WAITING_ROLL') return null;
        const player = this.getActivePlayer();
        const total = this.getTotalDiceRemaining(player);
        if (total <= 0) return null;

        const own = [];
        const neutral = [];
        for (let i = 0; i < player.diceRemaining; i++) {
            own.push(Math.floor(Math.random() * 6) + 1);
        }
        for (let i = 0; i < player.neutralRemaining; i++) {
            neutral.push(Math.floor(Math.random() * 6) + 1);
        }
        own.sort((a, b) => a - b);
        neutral.sort((a, b) => a - b);

        this.currentRoll = { own, neutral };
        this.state = 'WAITING_SELECT';

        const neutralDesc = neutral.length > 0 ? ` + 중립[${neutral.join(',')}]` : '';
        this.log(`[${player.name}] 굴림: [${own.join(',')}]${neutralDesc}`);

        if (window.onDiceRolled) window.onDiceRolled(this.currentRoll, player);
        if (window.onStateChange) window.onStateChange(this);

        return this.currentRoll;
    }

    // 현재 굴린 결과에서 선택 가능한 숫자 그룹 요약 반환
    getRollGroups(roll = this.currentRoll) {
        const groups = {};
        for (let n = 1; n <= 6; n++) {
            const ownCount = roll.own.filter(d => d === n).length;
            const neutralCount = roll.neutral.filter(d => d === n).length;
            if (ownCount + neutralCount > 0) {
                groups[n] = { number: n, ownCount, neutralCount, totalCount: ownCount + neutralCount };
            }
        }
        return groups;
    }

    // 특정 카지노의 현재 순위/동점 상쇄 상태 계산
    evaluateCasino(casino, extraDice = null) {
        const entries = [];
        this.players.forEach(p => {
            let count = casino.dice[p.id] || 0;
            if (extraDice && extraDice.playerId === p.id) count += extraDice.ownCount;
            if (count > 0) {
                entries.push({ id: p.id, isNeutral: false, player: p, count });
            }
        });

        let neutralCount = casino.dice[NEUTRAL_ID] || 0;
        if (extraDice && extraDice.neutralCount) neutralCount += extraDice.neutralCount;
        if (neutralCount > 0) {
            entries.push({
                id: NEUTRAL_ID,
                isNeutral: true,
                player: { id: NEUTRAL_ID, name: '하우스 (중립)', color: '#f8fafc', dark: '#64748b' },
                count: neutralCount
            });
        }

        // 개수 빈도 계산 -> 2명 이상 같은 개수면 동점 상쇄!
        const freq = {};
        entries.forEach(e => { freq[e.count] = (freq[e.count] || 0) + 1; });

        const eliminated = [];
        const survivors = [];
        entries.forEach(e => {
            if (freq[e.count] > 1) {
                eliminated.push({ ...e, isTied: true });
            } else {
                survivors.push({ ...e, isTied: false });
            }
        });

        survivors.sort((a, b) => b.count - a.count);
        eliminated.sort((a, b) => b.count - a.count);

        const payouts = [];
        const billsCopy = [...casino.bills];
        survivors.forEach((s, idx) => {
            if (billsCopy.length > 0) {
                const bill = billsCopy.shift();
                payouts.push({
                    ...s,
                    rank: idx + 1,
                    billWon: bill
                });
            }
        });

        return {
            casinoNumber: casino.number,
            casinoName: casino.krName,
            totalBills: [...casino.bills],
            entries: entries.sort((a, b) => b.count - a.count),
            survivors,
            eliminated,
            payouts,
            unclaimedBills: billsCopy
        };
    }

    // 배치 시뮬레이션 (UI 호버 프리뷰 및 AI 의사결정 공용)
    simulatePlacement(playerId, number, ownCount, neutralCount) {
        const casino = this.casinos[number - 1];
        const before = this.evaluateCasino(casino);
        const after = this.evaluateCasino(casino, { playerId, ownCount, neutralCount });

        const myBeforePayout = before.payouts.find(p => p.id === playerId);
        const myAfterPayout = after.payouts.find(p => p.id === playerId);
        const myAfterElim = after.eliminated.find(e => e.id === playerId);

        const beforeCash = myBeforePayout ? myBeforePayout.billWon : 0;
        const afterCash = myAfterPayout ? myAfterPayout.billWon : 0;

        // 이번 배치로 인해 탈락하게 된 상대방들
        const beforeElimIds = new Set(before.eliminated.map(e => e.id));
        const newlyEliminatedOpponents = after.eliminated.filter(
            e => !e.isNeutral && e.id !== playerId && !beforeElimIds.has(e.id)
        );

        return {
            casinoNumber: number,
            before,
            after,
            beforeCash,
            afterCash,
            cashDelta: afterCash - beforeCash,
            myRankAfter: myAfterPayout ? myAfterPayout.rank : null,
            isMyTieAfter: Boolean(myAfterElim),
            newlyEliminatedOpponents
        };
    }

    // 주사위 번호 선택 및 카지노 배치
    selectDiceNumber(number) {
        if (this.state !== 'WAITING_SELECT') return false;
        const player = this.getActivePlayer();

        const ownCount = this.currentRoll.own.filter(d => d === number).length;
        const neutralCount = this.currentRoll.neutral.filter(d => d === number).length;
        if (ownCount + neutralCount === 0) return false;

        const casino = this.casinos[number - 1];
        if (ownCount > 0) {
            casino.dice[player.id] = (casino.dice[player.id] || 0) + ownCount;
            player.diceRemaining -= ownCount;
        }
        if (neutralCount > 0) {
            casino.dice[NEUTRAL_ID] = (casino.dice[NEUTRAL_ID] || 0) + neutralCount;
            player.neutralRemaining -= neutralCount;
        }

        const parts = [];
        if (ownCount > 0) parts.push(`내 주사위 ${ownCount}개`);
        if (neutralCount > 0) parts.push(`중립 ${neutralCount}개`);
        this.log(`[${player.name}] #${number} ${casino.krName}에 ${parts.join(' + ')} 배치`);

        this.currentRoll = { own: [], neutral: [] };
        this.state = 'WAITING_ROLL';

        if (window.sound) window.sound.playDicePlace(ownCount + neutralCount);
        if (window.onDicePlaced) window.onDicePlaced(number, player, ownCount, neutralCount);

        this.nextTurn();
        return true;
    }

    nextTurn() {
        const totalLeft = this.players.reduce((sum, p) => sum + this.getTotalDiceRemaining(p), 0);
        if (totalLeft === 0) {
            this.state = 'SETTLING';
            if (window.onStateChange) window.onStateChange(this);
            const delay = window.gameSpeed === 'fast' ? 350 : 750;
            this.settleTimer = setTimeout(() => this.settleRound(), delay);
            return;
        }

        let nextIdx = (this.activePlayerIndex + 1) % this.players.length;
        while (this.getTotalDiceRemaining(this.players[nextIdx]) === 0) {
            nextIdx = (nextIdx + 1) % this.players.length;
        }
        this.activePlayerIndex = nextIdx;

        if (window.onStateChange) window.onStateChange(this);

        if (!this.getActivePlayer().isHuman) {
            const delay = window.gameSpeed === 'fast' ? 320 : 680;
            this.aiTimer = setTimeout(() => this.processAITurn(), delay);
        }
    }

    processAITurn() {
        const player = this.getActivePlayer();
        if (!player || player.isHuman || this.getTotalDiceRemaining(player) === 0 || this.state !== 'WAITING_ROLL') return;

        const roll = this.rollActivePlayerDice();
        if (!roll) return;

        const thinkDelay = window.gameSpeed === 'fast' ? 350 : 880;
        this.aiTimer = setTimeout(() => {
            if (this.state !== 'WAITING_SELECT') return;
            const chosen = window.aiEngine.chooseBestNumber(this, player, roll);
            this.selectDiceNumber(chosen);
        }, thinkDelay);
    }

    settleRound() {
        this.log(`💰 라운드 ${this.currentRound} 주사위 배치 종료! 카지노 정산 시작`, 'highlight');
        const roundResults = [];

        for (let i = 0; i < 6; i++) {
            const evaluation = this.evaluateCasino(this.casinos[i]);
            // 실제 플레이어 지갑에 상금 지급 (중립 하우스가 1등이면 카지노 환수)
            evaluation.payouts.forEach(p => {
                if (!p.isNeutral) {
                    const targetPlayer = this.players[p.id];
                    targetPlayer.cash += p.billWon;
                    targetPlayer.billsWon.push(p.billWon);
                }
            });
            roundResults.push(evaluation);
        }

        if (window.onRoundSettled) {
            window.onRoundSettled(roundResults, () => this.finishRoundSettlement());
        } else {
            this.finishRoundSettlement();
        }
    }

    finishRoundSettlement() {
        if (this.currentRound >= this.totalRounds) {
            this.state = 'GAME_OVER';
            this.isGameOver = true;
            this.log(`🏆 최종 4라운드 종료! 우승자를 확인하세요.`, 'highlight');
            if (window.onGameOver) window.onGameOver(this.getFinalRanking());
        } else {
            this.startRound(this.currentRound + 1);
            return;
        }
        if (window.onStateChange) window.onStateChange(this);
    }

    getFinalRanking() {
        return [...this.players].sort((a, b) => {
            if (b.cash !== a.cash) return b.cash - a.cash;
            return b.billsWon.length - a.billsWon.length;
        });
    }
}

window.CASINO_THEMES = CASINO_THEMES;
window.PLAYER_PRESETS = PLAYER_PRESETS;
window.NEUTRAL_ID = NEUTRAL_ID;
window.LasVegasGame = LasVegasGame;
