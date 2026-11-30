// high-society/js/ui.js

document.addEventListener("DOMContentLoaded", () => {
    const game = new window.HighSocietyGame(); 
    window.game = game; 
    window.gameSpeed = "normal";

    function formatFranc(n) { 
        return Number(n || 0).toLocaleString("en-US") + " F"; 
    }

    let selectedDenoms = new Set();
    let openTrackerMode = true;
    let setupPlayerCount = 4;
    let setupSeats = window.HS_PLAYER_PRESETS.map(p => ({ name: p.name, isHuman: p.personality === "human" }));
    let lastConfig = null;
    let lastSettledText = "";

    // Modals and Log Drawer
    function openModal(modalId) {
        document.getElementById(modalId).classList.add("open");
    }

    function closeModal(modalId) {
        document.getElementById(modalId).classList.remove("open");
    }

    function toggleLogDrawer() {
        document.getElementById("log-drawer").classList.toggle("open");
    }

    // Render Seats Configuration
    function renderSeatsConfig() {
        const seatsConfigList = document.getElementById("seats-config-list");
        seatsConfigList.innerHTML = "";
        for (let i = 0; i < setupPlayerCount; i++) {
            const seatRow = document.createElement("div");
            seatRow.className = "seat-row";
            seatRow.style.setProperty("--seat-color", window.HS_PLAYER_PRESETS[i].color);

            const playerSwatch = document.createElement("span");
            playerSwatch.className = "player-swatch";
            playerSwatch.style.backgroundColor = window.HS_PLAYER_PRESETS[i].color;

            const seatNameInput = document.createElement("input");
            seatNameInput.className = "seat-name-input";
            seatNameInput.value = setupSeats[i].name;
            seatNameInput.addEventListener("input", () => {
                setupSeats[i].name = seatNameInput.value;
            });

            const seatTypeBtn = document.createElement("button");
            seatTypeBtn.className = "seat-type-btn" + (setupSeats[i].isHuman ? " is-human" : "");
            seatTypeBtn.textContent = setupSeats[i].isHuman ? "인간" : "AI";
            seatTypeBtn.addEventListener("click", () => {
                setupSeats[i].isHuman = !setupSeats[i].isHuman;
                renderSeatsConfig();
            });

            seatRow.appendChild(playerSwatch);
            seatRow.appendChild(seatNameInput);
            seatRow.appendChild(seatTypeBtn);
            seatsConfigList.appendChild(seatRow);
        }
    }

    // Player Count Picker
    document.querySelectorAll("#player-count-picker .seg-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            setupPlayerCount = Number(btn.dataset.count);
            document.querySelectorAll("#player-count-picker .seg-btn").forEach(b => {
                b.classList.toggle("active", b === btn);
            });
            renderSeatsConfig();
        });
    });

    // Start Game Button
    document.getElementById("start-game-btn").addEventListener("click", () => {
        const seats = setupSeats.slice(0, setupPlayerCount).map((s, idx) => ({
            name: s.name || window.HS_PLAYER_PRESETS[idx].name,
            isHuman: Boolean(s.isHuman),
            personality: window.HS_PLAYER_PRESETS[idx].personality
        }));
        lastConfig = { seats };
        closeModal("setup-modal");
        document.getElementById("close-setup-btn").style.display = "inline-flex";
        document.getElementById("game-log-list").innerHTML = "";
        lastSettledText = "";
        selectedDenoms.clear();
        game.startNewGame(lastConfig);
    });

    // Render All
    function renderAll() {
        const g = game;
        if (!g.players || g.players.length === 0) return;
        document.getElementById("salon-surface").classList.toggle("disgrace-mode", g.state === "AVOID_AUCTION");
        document.getElementById("round-pill").textContent = "카드 " + g.roundNumber + " / 16";
        const active = g.getActivePlayer();
        document.getElementById("turn-indicator").textContent = g.isGameOver ? "최종 종료" : ("차례: " + (active ? active.name : ""));
        const defaultMe = g.players.find(p => p.isHuman) || g.players[0];
        const humanFocus = (active && active.isHuman) ? active : defaultMe;
        const isMyTurn = Boolean(active && active.isHuman && (g.state === "NORMAL_AUCTION" || g.state === "AVOID_AUCTION") && g.inAuction[active.id]);
        const addedSum = Array.from(selectedDenoms).reduce((s, x) => s + x, 0);
        const projectedMyBid = g.getCommittedBid(humanFocus) + addedSum;

        // Render Opponents Strip
        const opponentsStrip = document.getElementById("opponents-strip");
        opponentsStrip.innerHTML = "";
        for (const p of g.players.filter(p => p.id !== humanFocus.id)) {
            const oppCard = document.createElement("div");
            oppCard.className = "opp-card" + (g.activePlayerIndex === p.id && !g.isGameOver ? " active-turn" : "");
            oppCard.style.setProperty("--opp-color", p.color);

            const oppRow1 = document.createElement("div");
            oppRow1.className = "opp-row";
            oppRow1.innerHTML = `<strong>${p.name}</strong> <span class="opp-bid-pill">${!g.inAuction[p.id] ? "패스" : (g.getCommittedBid(p) > 0 ? "입찰 " + formatFranc(g.getCommittedBid(p)) : "대기")}</span>`;

            const oppRow2 = document.createElement("div");
            oppRow2.className = "opp-row";
            oppRow2.innerHTML = `지폐 ${p.hand.length}장 ${openTrackerMode ? formatFranc(g.getRemainingCash(p)) : "잔액 비공개"}`;

            const oppChips = document.createElement("div");
            oppChips.className = "opp-chips";
            for (const c of p.luxuryCards) {
                const chip = document.createElement("span");
                chip.className = "mini-card-chip";
                chip.textContent = `${c.roman} +${c.value}`;
                oppChips.appendChild(chip);
            }
            for (const c of p.prestigeCards) {
                const chip = document.createElement("span");
                chip.className = "mini-card-chip pres";
                chip.textContent = "×2";
                oppChips.appendChild(chip);
            }
            for (const c of p.disgraceCards) {
                const chip = document.createElement("span");
                chip.className = "mini-card-chip dis";
                chip.textContent = c.title;
                oppChips.appendChild(chip);
            }

            oppCard.appendChild(oppRow1);
            oppCard.appendChild(oppRow2);
            oppCard.appendChild(oppChips);
            opponentsStrip.appendChild(oppCard);
        }

        // Render Viz 1
        const triggerSealsEl = document.getElementById("trigger-seals");
        triggerSealsEl.innerHTML = "";
        ["×2", "×2", "×2", "÷2"].forEach((lbl, i) => {
            const seal = document.createElement("span");
            seal.className = "wax-seal" + (i < g.triggersRevealed ? " revealed" : "");
            seal.textContent = lbl;
            triggerSealsEl.appendChild(seal);
        });

        const risk = g.getNextTriggerRisk();
        const pct = Math.round(risk.immediateEndProb * 100);
        document.getElementById("end-risk-badge").textContent = g.triggersRevealed < 3 ? ("봉인 " + g.triggersRevealed + "/4") : ("종료 위험 " + pct + "%");
        document.getElementById("end-risk-bar").style.width = (g.triggersRevealed < 3 ? (g.triggersRevealed * 22) : Math.max(15, pct)) + "%";
        document.getElementById("end-risk-text").textContent = "남은 덱 " + risk.deckRemaining + "장 · 미공개 트리거 " + risk.remainingTriggers + "장";

        // Render Viz 3
        const sc = g.computePlayerScore(humanFocus);
        document.getElementById("my-formula-math").textContent = `(${sc.rawLuxury}${sc.hasPasse ? " - 5" : ""})${sc.prestigeCount > 0 ? " × " + Math.pow(2, sc.prestigeCount) : ""}${sc.hasScandale ? " ÷ 2" : ""} = ${sc.finalScore}점`;
        const myCollectionList = document.getElementById("my-collection-list");
        myCollectionList.innerHTML = "";
        for (const c of humanFocus.luxuryCards) {
            const chip = document.createElement("span");
            chip.className = "mini-card-chip";
            chip.textContent = `${c.roman} +${c.value}`;
            myCollectionList.appendChild(chip);
        }
        for (const c of humanFocus.prestigeCards) {
            const chip = document.createElement("span");
            chip.className = "mini-card-chip pres";
            chip.textContent = "×2";
            myCollectionList.appendChild(chip);
        }
        for (const c of humanFocus.disgraceCards) {
            const chip = document.createElement("span");
            chip.className = "mini-card-chip dis";
            chip.textContent = c.title;
            myCollectionList.appendChild(chip);
        }
        if (humanFocus.pendingFauxPas) {
            const chip = document.createElement("span");
            chip.className = "mini-card-chip dis";
            chip.textContent = "다음 명품 폐기 예약";
            myCollectionList.appendChild(chip);
        }
        if (myCollectionList.children.length === 0) {
            const emptySpan = document.createElement("span");
            emptySpan.className = "viz-subtext";
            emptySpan.textContent = "아직 획득한 카드가 없습니다.";
            myCollectionList.appendChild(emptySpan);
        }

        // Render Center Easel
        if (g.currentCard) {
            const easelCard = document.getElementById("easel-card");
            easelCard.className = "art-card kind-" + g.currentCard.kind;
            document.getElementById("easel-img").src = g.currentCard.art;
            document.getElementById("easel-medal").textContent = g.currentCard.roman;
            document.getElementById("easel-title").textContent = g.currentCard.title;
            document.getElementById("easel-subtitle").textContent = g.currentCard.krTitle;
        }
        document.getElementById("auction-mode-banner").textContent = g.state === "AVOID_AUCTION" ? "불명예 역경매: 가장 먼저 패스하는 사람이 공짜로 카드를 떠안고, 나머지는 입찰한 지폐를 잃습니다!" : "일반 상승 경매: 최고가보다 높게 지폐를 추가하거나 패스(지폐 회수)하세요.";
        document.getElementById("highest-bid-value").textContent = formatFranc(g.highestBid);
        const bidStepChart = document.getElementById("bid-step-chart");
        bidStepChart.innerHTML = "";
        const maxScale = Math.max(25000, g.highestBid, projectedMyBid);
        for (const p of g.players) {
            const stepCol = document.createElement("div");
            stepCol.className = "step-col";
            const stepBar = document.createElement("div");
            stepBar.className = "step-bar";
            const val = (p.id === humanFocus.id && selectedDenoms.size > 0) ? projectedMyBid : g.getCommittedBid(p);
            stepBar.style.height = Math.max(6, Math.round((val / maxScale) * 100)) + "%";
            stepBar.style.backgroundColor = !g.inAuction[p.id] ? "#64748b" : p.color;
            const stepLbl = document.createElement("span");
            stepLbl.className = "step-lbl";
            stepLbl.textContent = p.name.slice(0, 4) + " " + Math.round(val / 1000) + "k";
            stepCol.appendChild(stepBar);
            stepCol.appendChild(stepLbl);
            bidStepChart.appendChild(stepCol);
        }
        document.getElementById("last-auction-toast").textContent = lastSettledText;

        // Render Viz 2
        const castoutBars = document.getElementById("castout-bars");
        castoutBars.innerHTML = "";
        let opponentCashes = [];
        for (const p of g.players) {
            const cashVal = (p.id === humanFocus.id) ? (g.getRemainingCash(humanFocus) - addedSum) : (openTrackerMode ? g.getRemainingCash(p) : (106000 - p.spentTotal));
            if (p.id !== humanFocus.id) opponentCashes.push(cashVal);
            const cashRow = document.createElement("div");
            cashRow.className = "cash-row";
            const cashRowTop = document.createElement("div");
            cashRowTop.className = "cash-row-top";
            cashRowTop.innerHTML = `<span>${p.name}</span><span>${!openTrackerMode && p.id !== humanFocus.id ? "추정 " : ""}${formatFranc(cashVal)}</span>`;
            const cashTrack = document.createElement("div");
            cashTrack.className = "cash-track";
            const cashFill = document.createElement("div");
            cashFill.className = "cash-fill";
            cashFill.style.width = Math.max(4, Math.round((cashVal / 106000) * 100)) + "%";
            cashFill.style.backgroundColor = p.color;
            cashTrack.appendChild(cashFill);
            cashRow.appendChild(cashRowTop);
            cashRow.appendChild(cashTrack);
            castoutBars.appendChild(cashRow);
        }
        const myProj = g.getRemainingCash(humanFocus) - addedSum;
        const minOpp = Math.min(...opponentCashes);
        const castoutAlert = document.getElementById("castout-alert");
        if (myProj <= minOpp) {
            castoutAlert.className = "castout-alert danger";
            castoutAlert.textContent = "최빈자 탈락 위기! 예상 잔액(" + formatFranc(myProj) + ")이 최저선(" + formatFranc(minOpp) + ") 이하입니다.";
        } else {
            castoutAlert.className = "castout-alert";
            castoutAlert.textContent = "안전권: 최저 경쟁자 대비 +" + formatFranc(myProj - minOpp) + " 여유";
        }

        // Render Bottom Hand
        document.getElementById("hand-status").textContent = humanFocus.name + " 보유 현금 " + formatFranc(g.getRemainingCash(humanFocus)) + (g.getCommittedBid(humanFocus) > 0 ? " · 입찰 중 " + formatFranc(g.getCommittedBid(humanFocus)) : "") + (addedSum > 0 ? " · 선택 +" + formatFranc(addedSum) : "");
        const francFan = document.getElementById("franc-fan");
        francFan.innerHTML = "";
        for (const denom of window.HS_MONEY_DENOMS) {
            const btn = document.createElement("button");
            btn.className = "franc-note";
            btn.type = "button";
            btn.classList.add(denom <= 4000 ? "tier-1" : denom <= 12000 ? "tier-2" : "tier-3");
            if (humanFocus.bidCards.includes(denom)) {
                btn.classList.add("committed");
                btn.disabled = true;
                btn.innerHTML = (denom / 1000) + ",000F<span class=\"franc-sub\">입찰 중</span>";
            } else if (!humanFocus.hand.includes(denom)) {
                btn.classList.add("spent");
                btn.disabled = true;
                btn.innerHTML = (denom / 1000) + ",000F<span class=\"franc-sub\">사용됨</span>";
            } else {
                if (selectedDenoms.has(denom)) btn.classList.add("selected");
                btn.innerHTML = (denom / 1000) + ",000F<span class=\"franc-sub\">" + (selectedDenoms.has(denom) ? "선택됨" : "보유") + "</span>";
                btn.addEventListener("click", () => {
                    if (selectedDenoms.has(denom)) selectedDenoms.delete(denom);
                    else selectedDenoms.add(denom);
                    if (window.hsSound) window.hsSound.playClick();
                    renderAll();
                });
            }
            francFan.appendChild(btn);
        }
        const bidBtn = document.getElementById("bid-btn");
        const passBtn = document.getElementById("pass-btn");
        const clearSelBtn = document.getElementById("clear-sel-btn");
        const canBid = isMyTurn && addedSum > 0 && projectedMyBid > g.highestBid;
        bidBtn.disabled = !canBid;
        bidBtn.textContent = canBid ? (formatFranc(projectedMyBid) + " 입찰 확정") : ("최고가(" + formatFranc(g.highestBid) + ") 초과 필요");
        passBtn.disabled = !isMyTurn;
        passBtn.textContent = g.state === "AVOID_AUCTION" ? "패스 (불명예 공짜 인수)" : "패스 (지폐 회수)";
        clearSelBtn.disabled = selectedDenoms.size === 0;

        if (g.state === "AWAITING_FAUX_PAS_DISCARD") {
            openModal("fauxpas-modal");
            const list = document.getElementById("fauxpas-cards-list");
            list.innerHTML = "";
            for (const c of g.players[g.starterIndex].luxuryCards) {
                const b = document.createElement("button");
                b.type = "button";
                b.className = "primary-cta";
                b.textContent = c.roman + " · " + c.krTitle + " (+" + c.value + "점) 폐기";
                b.addEventListener("click", () => {
                    closeModal("fauxpas-modal");
                    g.discardLuxuryForFauxPas(g.starterIndex, c.id);
                    renderAll();
                });
                list.appendChild(b);
            }
        }
    }

    // Callbacks & Listeners
    window.onHSStateChange = () => renderAll();
    window.onHSCardRevealed = (card) => {
        selectedDenoms.clear();
        if (window.hsSound) {
            if (card.kind === "disgrace") window.hsSound.playDisgraceAlert();
            else window.hsSound.playCardFlip();
        }
    };
    window.onHSBidPlaced = (_p, added) => {
        if (window.hsSound) window.hsSound.playBillPlace(added.length);
    };
    window.onHSAuctionSettled = ({ recipient, card, paidAmount }) => {
        selectedDenoms.clear();
        if (window.hsSound) window.hsSound.playGavel();
        lastSettledText = "직전 경매: " + recipient.name + " → [" + card.krTitle + "] (" + (paidAmount > 0 ? formatFranc(paidAmount) : "무상 인수") + ")";
    };
    window.onHSGameOver = (ranking, g) => {
        if (window.hsSound) window.hsSound.playFanfare();
        document.getElementById("end-trigger-banner").textContent = g.endCard ? ("4번째 종료 카드 [" + g.endCard.title + " · " + g.endCard.krTitle + "] 공개로 즉시 종료!") : "모든 카드 경매 종료!";
        const winner = ranking.find(r => !r.castOut);
        document.getElementById("winner-spotlight").innerHTML = winner ? (
            `<div style="font-size:20px;font-weight:800;color:${winner.player.color}">${winner.player.name} 최종 우승!</div><div style="font-size:24px;font-weight:800;margin-top:4px">${winner.scoreData.finalScore}점 · 잔액 ${formatFranc(winner.remainingCash)}</div>`
        ) : "<div>전원 최저 잔액 동률 무승부</div>";
        const pod = document.getElementById("podium-container");
        pod.innerHTML = "";
        ranking.forEach(r => {
            const row = document.createElement("div");
            row.className = "podium-row";
            row.style.setProperty("--row-color", r.player.color);
            row.innerHTML = `<span><strong>#${r.rank} ${r.player.name}</strong> · ${r.scoreData.finalScore}점</span><span>${formatFranc(r.remainingCash)}${r.castOut ? " <span class=\"castout-badge\">최저 잔액 탈락</span>" : ""}</span>`;
            pod.appendChild(row);
        });
        openModal("game-over-modal");
    };
    window.onHSLog = (entry) => {
        const list = document.getElementById("game-log-list");
        const item = document.createElement("div");
        item.textContent = "[" + (entry.time ? entry.time.slice(11, 19) : "") + "] " + entry.text;
        list.insertBefore(item, list.firstChild);
    };

    document.getElementById("bid-btn").addEventListener("click", () => {
        const act = game.getActivePlayer();
        if (act) {
            const arr = Array.from(selectedDenoms);
            selectedDenoms.clear();
            game.placeBid(act.id, arr);
            renderAll();
        }
    });

    document.getElementById("pass-btn").addEventListener("click", () => {
        const act = game.getActivePlayer();
        if (act) {
            if (window.hsSound) window.hsSound.playPass();
            selectedDenoms.clear();
            game.passTurn(act.id);
            renderAll();
        }
    });

    document.getElementById("clear-sel-btn").addEventListener("click", () => {
        selectedDenoms.clear();
        renderAll();
    });

    document.getElementById("tracker-mode-btn").addEventListener("click", () => {
        openTrackerMode = !openTrackerMode;
        document.getElementById("tracker-mode-btn").textContent = openTrackerMode ? "오픈 분석" : "살롱 암기";
        renderAll();
    });

    document.getElementById("setup-btn").addEventListener("click", () => openModal("setup-modal"));
    document.getElementById("close-setup-btn").addEventListener("click", () => closeModal("setup-modal"));
    document.getElementById("rules-btn").addEventListener("click", () => openModal("rules-modal"));
    document.getElementById("close-rules-btn").addEventListener("click", () => closeModal("rules-modal"));
    document.getElementById("log-toggle-btn").addEventListener("click", () => toggleLogDrawer());
    document.getElementById("close-log-btn").addEventListener("click", () => toggleLogDrawer());
    document.getElementById("speed-btn").addEventListener("click", () => {
        window.gameSpeed = window.gameSpeed === "normal" ? "fast" : "normal";
        document.getElementById("speed-btn").textContent = window.gameSpeed === "fast" ? "고속" : "보통";
    });
    document.getElementById("mute-btn").addEventListener("click", () => {
        const m = window.hsSound ? window.hsSound.toggleMute() : false;
        document.getElementById("mute-btn").textContent = m ? "음소거" : "사운드 ON";
    });
    document.getElementById("restart-btn").addEventListener("click", () => {
        closeModal("game-over-modal");
        game.startNewGame(lastConfig);
    });
    document.getElementById("gameover-setup-btn").addEventListener("click", () => {
        closeModal("game-over-modal");
        openModal("setup-modal");
    });

    document.addEventListener("keydown", (e) => {
        const isInput = e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA";
        const isModalOpen = document.querySelector(".modal-backdrop.open");
        if (!isInput && !isModalOpen) {
            if (e.key === "Enter") {
                const bidBtn = document.getElementById("bid-btn");
                if (!bidBtn.disabled) bidBtn.click();
            } else if (e.key === " ") {
                const passBtn = document.getElementById("pass-btn");
                if (!passBtn.disabled) passBtn.click();
            }
        }
    });

    renderSeatsConfig();
});
