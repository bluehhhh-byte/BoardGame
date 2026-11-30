// Las Vegas Tabletop UI Controller
// Interactive acrylic dice, hover tactical preview, animated round showdown, keyboard shortcuts

document.addEventListener('DOMContentLoaded', () => {
    const game = new window.LasVegasGame();
    window.game = game;
    window.gameSpeed = 'normal'; // 'normal' | 'fast'

    // DOM Elements
    const roundSteps = document.querySelectorAll('.round-step');
    const playersStripEl = document.getElementById('players-strip');
    const turnIndicatorEl = document.getElementById('turn-indicator');
    const casinosGridEl = document.getElementById('casinos-grid');
    const trayStatusEl = document.getElementById('tray-status');
    const rollBtn = document.getElementById('roll-btn');
    const rollBtnText = document.getElementById('roll-btn-text');
    const diceRolledContainer = document.getElementById('dice-rolled-container');

    // Modals & Drawers
    const setupModal = document.getElementById('setup-modal');
    const closeSetupBtn = document.getElementById('close-setup-btn');
    const playerCountPicker = document.getElementById('player-count-picker');
    const seatsConfigList = document.getElementById('seats-config-list');
    const neutralDiceToggle = document.getElementById('neutral-dice-toggle');
    const startGameBtn = document.getElementById('start-game-btn');

    const settlementModal = document.getElementById('settlement-modal');
    const settleKicker = document.getElementById('settle-kicker');
    const settlementContent = document.getElementById('settlement-content');
    const skipSettleBtn = document.getElementById('skip-settle-btn');
    const nextRoundBtn = document.getElementById('next-round-btn');

    const gameOverModal = document.getElementById('game-over-modal');
    const winnerSpotlight = document.getElementById('winner-spotlight');
    const podiumContainer = document.getElementById('podium-container');
    const restartBtn = document.getElementById('restart-btn');
    const gameoverSetupBtn = document.getElementById('gameover-setup-btn');

    const rulesModal = document.getElementById('rules-modal');
    const logDrawer = document.getElementById('log-drawer');
    const gameLogList = document.getElementById('game-log-list');

    // Topbar buttons
    const setupBtn = document.getElementById('setup-btn');
    const rulesBtn = document.getElementById('rules-btn');
    const closeRulesBtn = document.getElementById('close-rules-btn');
    const logToggleBtn = document.getElementById('log-toggle-btn');
    const closeLogBtn = document.getElementById('close-log-btn');
    const speedBtn = document.getElementById('speed-btn');
    const muteBtn = document.getElementById('mute-btn');

    // State for UI
    let hoveredNumber = null;
    let lastPlacedCasino = null;
    let lastConfig = null;
    let setupPlayerCount = 4;
    let setupSeats = [
        { name: '플레이어 (나)', isHuman: true },
        { name: 'AI 에이스', isHuman: false },
        { name: 'AI 잭팟', isHuman: false },
        { name: 'AI 럭키', isHuman: false },
        { name: 'AI 벨벳', isHuman: false }
    ];
    let settleRevealTimers = [];

    function formatCash(num) {
        return '$' + num.toLocaleString('en-US');
    }

    function getBillTier(val) {
        if (val >= 80000) return 'tier-jackpot';
        if (val >= 60000) return 'tier-high';
        if (val >= 40000) return 'tier-mid';
        return 'tier-low';
    }

    // 3D 느낌 아크릴 카지노 주사위 SVG 생성
    function createDieSvg(number, fillColor, size = 34, isNeutral = false, extraClass = '') {
        const pipsMap = {
            1: [[24, 24]],
            2: [[14, 14], [34, 34]],
            3: [[14, 14], [24, 24], [34, 34]],
            4: [[14, 14], [34, 14], [14, 34], [34, 34]],
            5: [[14, 14], [34, 14], [24, 24], [14, 34], [34, 34]],
            6: [[14, 12.5], [34, 12.5], [14, 24], [34, 24], [14, 35.5], [34, 35.5]]
        };
        const bg = isNeutral ? '#f8fafc' : fillColor;
        const pipColor = isNeutral ? '#0f172a' : '#ffffff';
        const strokeColor = isNeutral ? '#94a3b8' : 'rgba(255,255,255,0.45)';
        const pips = (pipsMap[number] || []).map(([cx, cy]) =>
            `<circle cx="${cx}" cy="${cy}" r="3.7" fill="${pipColor}" />`
        ).join('');

        return `
            <svg class="die-svg ${extraClass}" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true">
                <rect x="2" y="2" width="44" height="44" rx="9" fill="${bg}" stroke="${strokeColor}" stroke-width="1.8" />
                <rect x="4" y="4" width="40" height="17" rx="6" fill="rgba(255,255,255,0.18)" />
                ${pips}
            </svg>
        `;
    }

    // ---------- Setup Lobby Rendering ----------
    function renderSeatsConfig() {
        seatsConfigList.innerHTML = '';
        for (let i = 0; i < setupPlayerCount; i++) {
            const preset = window.PLAYER_PRESETS[i];
            const seat = setupSeats[i];
            const row = document.createElement('div');
            row.className = 'seat-row';
            row.style.setProperty('--seat-color', preset.color);

            row.innerHTML = `
                <span class="player-swatch" style="background:${preset.color};box-shadow:0 0 6px ${preset.color}"></span>
                <input type="text" class="seat-name-input" value="${seat.name}" maxlength="14" aria-label="플레이어 ${i + 1} 이름" />
                <button type="button" class="seat-type-btn ${seat.isHuman ? 'is-human' : ''}">
                    ${seat.isHuman ? '인간' : 'AI'}
                </button>
            `;

            const input = row.querySelector('.seat-name-input');
            const typeBtn = row.querySelector('.seat-type-btn');

            input.addEventListener('input', () => {
                seat.name = input.value.trim() || preset.name;
            });

            typeBtn.addEventListener('click', () => {
                if (window.sound) window.sound.playClick();
                seat.isHuman = !seat.isHuman;
                if (seat.isHuman && seat.name.startsWith('AI ')) {
                    seat.name = `플레이어 ${i + 1}`;
                } else if (!seat.isHuman && seat.name.startsWith('플레이어')) {
                    seat.name = `AI ${preset.name}`;
                }
                renderSeatsConfig();
            });

            seatsConfigList.appendChild(row);
        }
    }

    playerCountPicker.querySelectorAll('.seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (window.sound) window.sound.playClick();
            setupPlayerCount = Number(btn.dataset.count);
            playerCountPicker.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderSeatsConfig();
        });
    });

    function startFromSetup() {
        const seats = setupSeats.slice(0, setupPlayerCount).map((s, idx) => ({
            name: s.name || window.PLAYER_PRESETS[idx].name,
            isHuman: s.isHuman,
            personality: window.PLAYER_PRESETS[idx].personality
        }));

        // 최소 1명의 플레이어 보장 (모두 AI여도 관전 가능!)
        lastConfig = {
            seats,
            useNeutralDice: neutralDiceToggle.checked
        };

        setupModal.classList.remove('open');
        closeSetupBtn.style.display = 'inline-flex';
        gameLogList.innerHTML = '';
        if (window.sound) window.sound.playClick();
        game.startNewGame(lastConfig);
    }

    startGameBtn.addEventListener('click', startFromSetup);

    // ---------- Round Tracker ----------
    function renderRoundTracker() {
        roundSteps.forEach(el => {
            const r = Number(el.dataset.round);
            el.classList.toggle('active', r === game.currentRound && !game.isGameOver);
            el.classList.toggle('done', r < game.currentRound || game.isGameOver);
        });
    }

    // ---------- Player Strip ----------
    function renderPlayersStrip() {
        playersStripEl.innerHTML = '';
        const active = game.getActivePlayer();

        game.players.forEach((p, idx) => {
            const isActive = active && active.id === p.id && !game.isGameOver && game.state !== 'SETTLING';
            const card = document.createElement('div');
            card.className = `player-chip-card ${isActive ? 'active-turn' : ''}`;
            card.style.setProperty('--p-color', p.color);

            let pipsHtml = '';
            for (let i = 0; i < p.diceTotal; i++) {
                pipsHtml += `<span class="mini-die-pip ${i >= p.diceRemaining ? 'spent' : ''}"></span>`;
            }
            for (let i = 0; i < p.neutralTotal; i++) {
                pipsHtml += `<span class="mini-die-pip neutral ${i >= p.neutralRemaining ? 'spent' : ''}" title="중립 주사위"></span>`;
            }

            const dealerHtml = idx === game.startPlayerIndex ? `<span class="dealer-chip">DEALER</span>` : '';

            card.innerHTML = `
                <div class="player-chip-top">
                    <div class="player-identity">
                        <span class="player-swatch"></span>
                        <span class="player-name">${p.name}</span>
                        ${dealerHtml}
                    </div>
                    <span class="player-wallet">${formatCash(p.cash)}</span>
                </div>
                <div class="player-chip-bottom">
                    <div class="dice-pips-row" title="남은 주사위 ${game.getTotalDiceRemaining(p)}개">${pipsHtml}</div>
                    <span class="bills-count-tag">지폐 ${p.billsWon.length}장</span>
                </div>
            `;

            playersStripEl.appendChild(card);
        });
    }

    // ---------- 6 Casinos Board ----------
    function renderCasinos() {
        casinosGridEl.innerHTML = '';
        const activePlayer = game.getActivePlayer();
        const isHumanSelecting = activePlayer && activePlayer.isHuman && game.state === 'WAITING_SELECT';
        const groups = isHumanSelecting ? game.getRollGroups() : {};

        game.casinos.forEach(casino => {
            const evalData = game.evaluateCasino(casino);
            const canSelect = Boolean(groups[casino.number]);
            const isHovered = hoveredNumber === casino.number && canSelect;

            const mat = document.createElement('div');
            mat.className = [
                'casino-mat',
                canSelect ? 'selectable' : '',
                isHovered ? 'preview-highlight' : '',
                lastPlacedCasino === casino.number ? 'just-placed' : ''
            ].filter(Boolean).join(' ');
            mat.style.setProperty('--casino-accent', casino.accent);
            if (canSelect) {
                mat.setAttribute('role', 'button');
                mat.setAttribute('tabindex', '0');
                mat.setAttribute('aria-label', `카지노 ${casino.number} ${casino.krName}에 주사위 놓기`);
            }

            // 지폐 스택
            const billsHtml = casino.bills.map((bill, idx) => `
                <div class="banknote ${getBillTier(bill)}" title="${idx + 1}등 상금 ${formatCash(bill)}">
                    <span class="banknote-rank">${idx + 1}등</span>
                    <span>${formatCash(bill)}</span>
                </div>
            `).join('');

            // 주사위 배치 현황
            let betHtml = '';
            if (evalData.entries.length === 0) {
                betHtml = `<div class="betting-empty">베팅 대기 중</div>`;
            } else {
                const payoutById = {};
                evalData.payouts.forEach(p => { payoutById[p.id] = p; });
                const tiedSet = new Set(evalData.eliminated.map(e => e.id));

                betHtml = evalData.entries.map(entry => {
                    const isTied = tiedSet.has(entry.id);
                    const payout = payoutById[entry.id];
                    const rowColor = entry.isNeutral ? '#e2e8f0' : entry.player.color;

                    let diceSvgs = '';
                    for (let d = 0; d < entry.count; d++) {
                        diceSvgs += createDieSvg(casino.number, entry.player.color, 20, entry.isNeutral);
                    }

                    let badgeHtml = '';
                    if (isTied) {
                        badgeHtml = `<span class="bet-status-badge tied">동점 상쇄</span>`;
                    } else if (payout) {
                        badgeHtml = `<span class="bet-status-badge rank-${payout.rank <= 2 ? payout.rank : 2}">${payout.rank}위 · ${formatCash(payout.billWon)}</span>`;
                    }

                    return `
                        <div class="bet-row ${isTied ? 'is-tied' : ''} ${payout && payout.rank === 1 ? 'is-winning' : ''}" style="--row-color:${rowColor}">
                            <div class="bet-row-left">
                                <span class="bet-owner" style="color:${rowColor}">${entry.player.name}</span>
                                <div class="bet-dice-cluster">${diceSvgs}</div>
                            </div>
                            ${badgeHtml}
                        </div>
                    `;
                }).join('');
            }

            // 호버 시 실시간 전략 프리뷰 배너
            let previewHtml = '';
            if (isHovered) {
                const grp = groups[casino.number];
                const sim = game.simulatePlacement(activePlayer.id, casino.number, grp.ownCount, grp.neutralCount);
                if (sim.isMyTieAfter) {
                    previewHtml = `<div class="preview-banner preview-danger">배치 시 동점 상쇄 탈락 위험</div>`;
                } else if (sim.afterCash > 0) {
                    previewHtml = `<div class="preview-banner">배치 시 ${sim.myRankAfter}위 예상 (${formatCash(sim.afterCash)})</div>`;
                } else if (sim.newlyEliminatedOpponents.length > 0) {
                    previewHtml = `<div class="preview-banner">상대방 동점 탈락 유발</div>`;
                } else {
                    previewHtml = `<div class="preview-banner">클릭하여 주사위 ${grp.totalCount}개 배치</div>`;
                }
            }

            mat.innerHTML = `
                <div class="casino-head">
                    <div class="casino-sign">
                        <span class="casino-die-badge">${createDieSvg(casino.number, '#1e293b', 30, true)}</span>
                        <div class="casino-names">
                            <span class="casino-en">${casino.name}</span>
                            <span class="casino-kr">#${casino.number} ${casino.krName}</span>
                        </div>
                    </div>
                    <div class="casino-pot">
                        <span class="casino-pot-label">POT</span>
                        <span class="casino-pot-value">${formatCash(casino.totalCash)}</span>
                    </div>
                </div>
                <div class="bills-rack">${billsHtml}</div>
                <div class="betting-zone">
                    ${betHtml}
                    ${previewHtml}
                </div>
            `;

            if (canSelect) {
                mat.addEventListener('mouseenter', () => {
                    if (hoveredNumber !== casino.number) {
                        hoveredNumber = casino.number;
                        renderCasinos();
                    }
                });
                mat.addEventListener('mouseleave', () => {
                    if (hoveredNumber === casino.number) {
                        hoveredNumber = null;
                        renderCasinos();
                    }
                });
                mat.addEventListener('click', () => {
                    hoveredNumber = null;
                    game.selectDiceNumber(casino.number);
                });
                mat.addEventListener('keydown', event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        hoveredNumber = null;
                        game.selectDiceNumber(casino.number);
                    }
                });
            }

            casinosGridEl.appendChild(mat);
        });
    }

    // ---------- Bottom Interactive Dice Tray ----------
    function renderDiceTray(animateRoll = false) {
        const active = game.getActivePlayer();
        if (!active || game.state === 'LOBBY') return;

        if (game.state === 'WAITING_ROLL') {
            diceRolledContainer.innerHTML = '';
            const totalLeft = game.getTotalDiceRemaining(active);
            if (active.isHuman) {
                trayStatusEl.innerHTML = `<strong style="color:${active.color}">${active.name}</strong> 차례 · Space 키나 버튼으로 주사위 굴리기`;
                rollBtn.style.display = 'inline-flex';
                rollBtnText.textContent = `주사위 ${totalLeft}개 굴리기`;
                let poolSvgs = '';
                for (let i = 0; i < active.diceRemaining; i++) {
                    poolSvgs += createDieSvg((i % 6) + 1, active.color, 24, false);
                }
                for (let i = 0; i < active.neutralRemaining; i++) {
                    poolSvgs += createDieSvg(((i + 2) % 6) + 1, '#f8fafc', 24, true);
                }
                diceRolledContainer.innerHTML = `<div class="waiting-dice-pool" aria-label="남은 주사위 ${totalLeft}개">${poolSvgs}</div>`;
            } else {
                trayStatusEl.innerHTML = `<strong style="color:${active.color}">${active.name}</strong> 주사위 준비 중...`;
                rollBtn.style.display = 'none';
            }
        } else if (game.state === 'WAITING_SELECT') {
            rollBtn.style.display = 'none';
            const groups = game.getRollGroups();
            const nums = Object.keys(groups).map(Number);

            if (active.isHuman) {
                trayStatusEl.innerHTML = `<div><strong style="color:${active.color}">${active.name}</strong> 숫자 선택</div><span class="rule-inline">해당 눈 전부 배치 · 동점 시 전원 상쇄</span>`;
                diceRolledContainer.innerHTML = '';

                nums.forEach(num => {
                    const grp = groups[num];
                    const sim = game.simulatePlacement(active.id, num, grp.ownCount, grp.neutralCount);

                    let diceSvgs = '';
                    for (let i = 0; i < grp.ownCount; i++) {
                        diceSvgs += createDieSvg(num, active.color, 26, false, animateRoll ? 'tumble' : '');
                    }
                    for (let i = 0; i < grp.neutralCount; i++) {
                        diceSvgs += createDieSvg(num, '#f8fafc', 26, true, animateRoll ? 'tumble' : '');
                    }

                    let outcomeClass = 'neutral-move';
                    let outcomeText = '순위권 밖';
                    if (sim.isMyTieAfter) {
                        outcomeClass = 'warn';
                        outcomeText = '동점 탈락';
                    } else if (sim.afterCash > 0) {
                        outcomeClass = '';
                        outcomeText = `${sim.myRankAfter}위 · ${formatCash(sim.afterCash)}`;
                    } else if (sim.newlyEliminatedOpponents.length > 0) {
                        outcomeClass = '';
                        outcomeText = '상대 동점 견제';
                    } else {
                        outcomeText = '상금 없음';
                    }

                    const btn = document.createElement('button');
                    btn.className = 'pick-group-btn';
                    btn.setAttribute('aria-label', `숫자 ${num}, 카지노 ${num}에 주사위 ${grp.totalCount}개 놓기. 예상: ${outcomeText}`);
                    btn.innerHTML = `
                        <div class="pick-group-top">
                            <span class="pick-key">${num}</span>
                            <span>카지노 #${num} · ${grp.totalCount}개</span>
                        </div>
                        <div class="pick-dice-row">${diceSvgs}</div>
                        <span class="pick-outcome-pill ${outcomeClass}">${outcomeText}</span>
                    `;

                    btn.addEventListener('mouseenter', () => {
                        hoveredNumber = num;
                        renderCasinos();
                    });
                    btn.addEventListener('mouseleave', () => {
                        if (hoveredNumber === num) {
                            hoveredNumber = null;
                            renderCasinos();
                        }
                    });
                    btn.addEventListener('click', () => {
                        hoveredNumber = null;
                        game.selectDiceNumber(num);
                    });

                    diceRolledContainer.appendChild(btn);
                });
            } else {
                trayStatusEl.innerHTML = `<strong style="color:${active.color}">${active.name}</strong> 전략 계산 중...`;
                let diceSvgs = game.currentRoll.own.map(d =>
                    createDieSvg(d, active.color, 26, false, animateRoll ? 'tumble' : '')
                ).join('');
                diceSvgs += game.currentRoll.neutral.map(d =>
                    createDieSvg(d, '#f8fafc', 26, true, animateRoll ? 'tumble' : '')
                ).join('');

                diceRolledContainer.innerHTML = `
                    <div class="ai-tray-preview">
                        <div class="pick-dice-row">${diceSvgs}</div>
                    </div>
                `;
            }
        } else if (game.state === 'SETTLING') {
            rollBtn.style.display = 'none';
            trayStatusEl.textContent = `라운드 ${game.currentRound} 정산 중 · 동점 주사위 상쇄 후 최다 주사위 순으로 상금 배분`;
            diceRolledContainer.innerHTML = '';
        } else if (game.state === 'GAME_OVER') {
            rollBtn.style.display = 'none';
            trayStatusEl.textContent = '게임이 종료되었습니다.';
            diceRolledContainer.innerHTML = '';
        }
    }

    // ---------- Callbacks from Engine ----------
    window.onStateChange = function(g) {
        renderRoundTracker();
        renderPlayersStrip();
        renderCasinos();
        renderDiceTray(false);

        const active = g.getActivePlayer();
        if (g.state === 'SETTLING') {
            turnIndicatorEl.textContent = `라운드 ${g.currentRound} 정산`;
        } else if (g.state === 'GAME_OVER') {
            turnIndicatorEl.textContent = '최종 종료';
        } else if (active) {
            turnIndicatorEl.textContent = `현재 차례: ${active.name}`;
            turnIndicatorEl.style.borderColor = active.color;
        }
    };

    window.onDiceRolled = function(roll) {
        const count = roll.own.length + roll.neutral.length;
        if (window.sound) window.sound.playDiceRoll(count);
        renderDiceTray(true);
    };

    window.onDicePlaced = function(casinoNum) {
        lastPlacedCasino = casinoNum;
        setTimeout(() => {
            if (lastPlacedCasino === casinoNum) lastPlacedCasino = null;
        }, 600);
    };

    window.onGameLog = function(entry) {
        const div = document.createElement('div');
        div.className = `log-item ${entry.type}`;
        div.innerHTML = `<span class="log-time">${entry.time}</span>${entry.text}`;
        gameLogList.insertBefore(div, gameLogList.firstChild);
    };

    // ---------- Animated Step-by-Step Round Settlement ----------
    function clearSettleTimers() {
        settleRevealTimers.forEach(t => clearTimeout(t));
        settleRevealTimers = [];
    }

    window.onRoundSettled = function(results, onContinue) {
        clearSettleTimers();
        settleKicker.textContent = `ROUND ${game.currentRound} / ${game.totalRounds} SHOWDOWN`;
        settlementContent.innerHTML = '';
        nextRoundBtn.disabled = true;
        nextRoundBtn.textContent = '정산 진행 중...';
        skipSettleBtn.style.display = 'inline-flex';

        const cards = results.map(res => {
            const card = document.createElement('div');
            card.className = 'settle-card';

            let elimHtml = '';
            if (res.eliminated.length > 0) {
                const names = res.eliminated.map(e => `${e.player.name}(${e.count}개)`).join(', ');
                elimHtml = `<div class="settle-elim-line">⚡ 동점 상쇄 탈락: ${names}</div>`;
            }

            let winHtml = '';
            if (res.payouts.length > 0) {
                winHtml = res.payouts.map(p => `
                    <div class="settle-win-line ${p.isNeutral ? 'house-win' : ''}">
                        <span><strong style="color:${p.player.color}">${p.rank}등 ${p.player.name}</strong> (${p.count}개)</span>
                        <span class="settle-win-amount">${p.isNeutral ? '하우스 환수' : '+' + formatCash(p.billWon)}</span>
                    </div>
                `).join('');
            } else {
                winHtml = `<div class="settle-empty">수령자 없음 (상금 카지노 환수)</div>`;
            }

            card.innerHTML = `
                <div class="settle-card-head">
                    ${createDieSvg(res.casinoNumber, '#1e293b', 24, true)}
                    <strong>${res.casinoName}</strong>
                    <span class="settle-card-bills">${res.totalBills.map(b => formatCash(b)).join(' · ')}</span>
                </div>
                ${elimHtml}
                ${winHtml}
            `;

            settlementContent.appendChild(card);
            return { card, res };
        });

        settlementModal.classList.add('open');
        renderPlayersStrip(); // 정산 후 지갑 업데이트 반영

        const finishReveal = () => {
            clearSettleTimers();
            cards.forEach(({ card }) => card.classList.add('revealed'));
            skipSettleBtn.style.display = 'none';
            nextRoundBtn.disabled = false;
            nextRoundBtn.textContent = game.currentRound < game.totalRounds
                ? `라운드 ${game.currentRound + 1} 시작 ➡️`
                : '🏆 최종 순위 확인';
        };

        const stepMs = window.gameSpeed === 'fast' ? 220 : 480;
        cards.forEach(({ card, res }, idx) => {
            const t = setTimeout(() => {
                card.classList.add('revealed');
                if (res.eliminated.length > 0 && res.payouts.length === 0) {
                    if (window.sound) window.sound.playEliminate();
                } else if (res.payouts.some(p => !p.isNeutral)) {
                    if (window.sound) window.sound.playCashWin();
                } else if (res.eliminated.length > 0) {
                    if (window.sound) window.sound.playEliminate();
                }
                if (idx === cards.length - 1) {
                    finishReveal();
                }
            }, idx * stepMs + 120);
            settleRevealTimers.push(t);
        });

        skipSettleBtn.onclick = () => {
            if (window.sound) window.sound.playClick();
            finishReveal();
        };

        nextRoundBtn.onclick = () => {
            if (window.sound) window.sound.playClick();
            settlementModal.classList.remove('open');
            onContinue();
        };
    };

    // ---------- Game Over Podium ----------
    window.onGameOver = function(ranking) {
        if (window.sound) window.sound.playFanfare();
        const champ = ranking[0];

        winnerSpotlight.innerHTML = `
            <div class="winner-crown">👑</div>
            <div class="winner-title" style="color:${champ.color}">${champ.name} 우승!</div>
            <div class="winner-cash">${formatCash(champ.cash)}</div>
            <div class="podium-bills">획득 지폐 총 ${champ.billsWon.length}장</div>
        `;

        const medals = ['🥇 1위', '🥈 2위', '🥉 3위', '4위', '5위'];
        podiumContainer.innerHTML = ranking.map((p, idx) => `
            <div class="podium-row" style="--row-color:${p.color}">
                <span class="podium-rank">${medals[idx] || (idx + 1) + '위'}</span>
                <span class="podium-name">${p.name}</span>
                <span class="podium-money">${formatCash(p.cash)}</span>
                <span class="podium-bills">${p.billsWon.length}장</span>
            </div>
        `).join('');

        gameOverModal.classList.add('open');
    };

    // ---------- Event Listeners & Keyboard Shortcuts ----------
    rollBtn.addEventListener('click', () => {
        if (game.state === 'WAITING_ROLL' && game.getActivePlayer().isHuman) {
            game.rollActivePlayerDice();
        }
    });

    document.addEventListener('keydown', (e) => {
        // 모달이 열려있거나 입력창 포커스 중이면 단축키 무시
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        const anyModalOpen = document.querySelector('.modal-backdrop.open');
        if (anyModalOpen) return;

        const active = game.getActivePlayer();
        if (!active || !active.isHuman) return;

        if (e.code === 'Space' && game.state === 'WAITING_ROLL') {
            e.preventDefault();
            game.rollActivePlayerDice();
        } else if (game.state === 'WAITING_SELECT' && e.key >= '1' && e.key <= '6') {
            const num = Number(e.key);
            const groups = game.getRollGroups();
            if (groups[num]) {
                hoveredNumber = null;
                game.selectDiceNumber(num);
            }
        }
    });

    setupBtn.addEventListener('click', () => {
        if (window.sound) window.sound.playClick();
        renderSeatsConfig();
        setupModal.classList.add('open');
    });
    closeSetupBtn.addEventListener('click', () => {
        if (window.sound) window.sound.playClick();
        setupModal.classList.remove('open');
    });

    rulesBtn.addEventListener('click', () => {
        if (window.sound) window.sound.playClick();
        rulesModal.classList.add('open');
    });
    closeRulesBtn.addEventListener('click', () => {
        if (window.sound) window.sound.playClick();
        rulesModal.classList.remove('open');
    });
    rulesModal.addEventListener('click', (e) => {
        if (e.target === rulesModal) rulesModal.classList.remove('open');
    });

    logToggleBtn.addEventListener('click', () => {
        if (window.sound) window.sound.playClick();
        const isOpen = logDrawer.classList.toggle('open');
        logDrawer.setAttribute('aria-hidden', String(!isOpen));
        logToggleBtn.classList.toggle('active-state', isOpen);
    });
    closeLogBtn.addEventListener('click', () => {
        logDrawer.classList.remove('open');
        logDrawer.setAttribute('aria-hidden', 'true');
        logToggleBtn.classList.remove('active-state');
    });

    speedBtn.addEventListener('click', () => {
        if (window.sound) window.sound.playClick();
        window.gameSpeed = window.gameSpeed === 'normal' ? 'fast' : 'normal';
        speedBtn.textContent = window.gameSpeed === 'fast' ? '고속' : '보통';
        speedBtn.classList.toggle('active-state', window.gameSpeed === 'fast');
    });

    muteBtn.addEventListener('click', () => {
        const muted = window.sound.toggleMute();
        muteBtn.textContent = muted ? '음소거' : '사운드 ON';
        muteBtn.classList.toggle('muted', muted);
    });

    restartBtn.addEventListener('click', () => {
        if (window.sound) window.sound.playClick();
        gameOverModal.classList.remove('open');
        gameLogList.innerHTML = '';
        game.startNewGame(lastConfig);
    });

    gameoverSetupBtn.addEventListener('click', () => {
        if (window.sound) window.sound.playClick();
        gameOverModal.classList.remove('open');
        renderSeatsConfig();
        setupModal.classList.add('open');
    });

    // 초기 로비 모달 표시
    renderSeatsConfig();
    setupModal.classList.add('open');
});
