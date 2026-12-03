document.addEventListener("DOMContentLoaded", () => {
  const game = new window.HighSocietyGame();
  window.game = game;
  window.gameSpeed = "normal";
  const $ = id => document.getElementById(id);
  const fmt = n => Number(n || 0).toLocaleString("en-US") + " F";
  const selected = new Set();
  let setupCount = 4;
  let setupSeats = window.HS_PLAYER_PRESETS.map(p => ({ name: p.name, isHuman: p.personality === "human" }));
  let lastConfig = null;
  let resultTimer = null;
  let inputLocked = false;
  let avoidArmed = false;
  let avoidTimer = null;
  let soundEnabled = true;
  let toastTimer = null;
  let sweeping = false;
  let suppressBanknoteClick = false;

  function openModal(id) { $(id).classList.add("open"); }
  function closeModal(id) { $(id).classList.remove("open"); }
  function showToast(message) {
    const el = $("toast-float"); el.textContent = message; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 1250);
  }
  function openSheet(title, html) {
    $("sheet-title").textContent = title; $("sheet-body").innerHTML = html;
    $("sheet-backdrop").classList.add("open"); $("sheet-backdrop").setAttribute("aria-hidden", "false");
  }
  function closeSheet() { $("sheet-backdrop").classList.remove("open"); $("sheet-backdrop").setAttribute("aria-hidden", "true"); }
  function renderSeatsConfig() {
    const list = $("seats-config-list"); list.innerHTML = "";
    for (let i = 0; i < setupCount; i++) {
      const row = document.createElement("div"); row.className = "seat-row";
      const swatch = document.createElement("span"); swatch.className = "player-swatch"; swatch.style.background = window.HS_PLAYER_PRESETS[i].color;
      const input = document.createElement("input"); input.className = "seat-name-input"; input.value = setupSeats[i].name;
      input.addEventListener("input", () => setupSeats[i].name = input.value);
      const type = document.createElement("button"); type.className = "seat-type-btn" + (setupSeats[i].isHuman ? " is-human" : ""); type.textContent = setupSeats[i].isHuman ? "인간" : "AI";
      type.addEventListener("click", () => { setupSeats[i].isHuman = !setupSeats[i].isHuman; renderSeatsConfig(); });
      row.append(swatch, input, type); list.appendChild(row);
    }
  }
  document.querySelectorAll("#player-count-picker .seg-btn").forEach(btn => btn.addEventListener("click", () => {
    setupCount = Number(btn.dataset.count);
    document.querySelectorAll("#player-count-picker .seg-btn").forEach(b => b.classList.toggle("active", b === btn)); renderSeatsConfig();
  }));
  $("start-game-btn").addEventListener("click", () => {
    const seats = setupSeats.slice(0, setupCount).map((s, i) => ({ name: s.name || window.HS_PLAYER_PRESETS[i].name, isHuman: s.isHuman, personality: window.HS_PLAYER_PRESETS[i].personality }));
    lastConfig = { seats }; closeModal("setup-modal"); $("close-setup-btn").style.display = "inline-flex";
    $("game-log-list").innerHTML = ""; selected.clear(); game.startNewGame(lastConfig);
  });

  // Keep the engine's turn flow, using the brief's shorter UI-selected AI timings.
  game.scheduleAIIfNeeded = function() {
    const active = this.getActivePlayer();
    if (!active || active.isHuman || !["NORMAL_AUCTION", "AVOID_AUCTION"].includes(this.state)) return;
    const delay = this.bidHistory.length && this.bidHistory[this.bidHistory.length - 1].type === "PASS" ? 180 : (window.gameSpeed === "fast" ? 160 : 340);
    this.aiTimer = setTimeout(() => {
      if (!["NORMAL_AUCTION", "AVOID_AUCTION"].includes(this.state) || this.getActivePlayer() !== active) return;
      const action = window.hsAI.chooseAction(this, active);
      if (action && action.type === "BID" && Array.isArray(action.cards) && action.cards.length) {
        if (!this.placeBid(active.id, action.cards)) this.passTurn(active.id);
      } else this.passTurn(active.id);
    }, delay);
  };

  function playerCards(p) {
    const cards = [...p.luxuryCards.map(c => ({ text: `${c.roman} +${c.value}`, type: "" })),
      ...p.prestigeCards.map(() => ({ text: "×2", type: "is-red" })),
      ...p.disgraceCards.map(c => ({ text: c.title, type: "is-disgrace" }))];
    return cards;
  }
  function renderOpponents(me, active) {
    const strip = $("opponents-strip"); strip.innerHTML = "";
    game.players.filter(p => p.id !== me.id).forEach(p => {
      const seat = document.createElement("button"); seat.type = "button";
      seat.className = "opp-seat" + (active && active.id === p.id ? " is-active" : "") + (!game.inAuction[p.id] ? " is-passed" : "");
      seat.style.setProperty("--seat-color", p.color);
      const total = game.getCommittedBid(p);
      const cards = playerCards(p).map(c => `<span class="mini-token ${c.type}">${c.text}</span>`).join("") || '<span class="mini-token-empty">카드 없음</span>';
      seat.innerHTML = `<div class="opp-top"><span class="opp-name"><span class="seat-dot"></span>${(p.name.trim().split(/\s+/).pop() || p.name)}</span><span class="card-count-badge" aria-label="남은 지폐 ${p.hand.length}장"><span class="mini-card-icon"></span>${p.hand.length}</span></div><div class="opp-bid-row"><span class="bid-pill ${!game.inAuction[p.id] ? "passed" : total ? "leading" : ""}">${!game.inAuction[p.id] ? "패스" : total ? fmt(total) : "대기"}</span></div><div class="opp-cards-row">${cards}</div>`;
      seat.addEventListener("click", () => {
        const body = playerCards(p).map(c => `<span class="inspect-pill">${c.text}</span>`).join("") || "아직 획득한 카드가 없습니다.";
        openSheet(`${p.name}의 공개 카드`, `<p>남은 지폐 <strong>${p.hand.length}장</strong> · 액면과 합계 비공개</p><div class="inspect-cards-list">${body}</div>`);
      }); strip.appendChild(seat);
    });
  }
  function renderDiscard() {
    const fan = $("discard-fan"); fan.innerHTML = "";
    const past = game.logs.filter(x => /낙찰|패스|공개/.test(x.text));
    past.slice(0, 3).forEach((_, i) => { const card = document.createElement("span"); card.className = "past-card"; card.style.transform = `translate(${i * 2}px,${i}px) rotate(${(i - 1) * 7}deg)`; fan.appendChild(card); });
    const red = Math.max(game.triggersRevealed, game.players.flatMap(p => p.prestigeCards).length + game.players.flatMap(p => p.disgraceCards).filter(c => c.effect === "SCANDALE").length) + (game.endCard ? 1 : 0);
    for (let i = 0; i < Math.min(red, 4); i++) { const card = document.createElement("span"); card.className = "past-card red-edge"; card.style.transform = `translate(${i * 2}px,${i}px) rotate(${(i - 1.5) * 6}deg)`; fan.appendChild(card); }
    $("deck-stack").classList.toggle("thin", game.deck.length < 6);
  }
  function renderNotes(me, myTurn, totalBid, selectedTotal) {
    const low = $("row-low"), high = $("row-high"); low.innerHTML = ""; high.innerHTML = "";
    window.HS_MONEY_DENOMS.forEach(v => {
      const btn = document.createElement("button"); btn.type = "button";
      const inBid = me.bidCards.includes(v), spent = !inBid && !me.hand.includes(v), chosen = selected.has(v);
      btn.className = "banknote " + (v <= 4000 ? "tier-low" : v <= 12000 ? "tier-mid" : "tier-high") + (inBid ? " committed" : "") + (spent ? " spent" : "") + (chosen ? " selected" : "");
      btn.disabled = inBid || spent || game.isGameOver || inputLocked;
      btn.setAttribute("aria-pressed", String(chosen)); btn.innerHTML = `<span class="banknote-num">${v / 1000}k</span><span class="banknote-unit">${v.toLocaleString()} F</span>`;
      btn.dataset.denom = String(v);
      btn.addEventListener("click", () => { if (suppressBanknoteClick) return; toggleNote(v); });
      (v <= 6000 ? low : high).appendChild(btn);
    });
    $("hand-count-label").textContent = `내 지폐 · ${me.hand.length}장 남음`;
    $("hand-hint").textContent = myTurn ? "탭 또는 위로 밀어 선택" : game.isGameOver ? "정산 완료" : "내 차례 전 미리 선택 가능";
    $("clear-btn").hidden = selected.size === 0;
    const canBid = myTurn && selectedTotal > 0 && totalBid > game.highestBid && !inputLocked;
    $("bid-btn").disabled = !canBid; $("bid-main").textContent = canBid ? `${fmt(totalBid)} 입찰` : `${fmt(game.highestBid)} 초과 입찰`;
    $("bid-sub").textContent = selectedTotal ? `선택 지폐 ${fmt(selectedTotal)}` : "지폐를 골라 합계를 확인하세요";
    const pass = $("pass-btn"); pass.disabled = !myTurn || inputLocked;
    pass.classList.toggle("avoid-warn", game.state === "AVOID_AUCTION" && !avoidArmed);
    pass.classList.toggle("avoid-armed", game.state === "AVOID_AUCTION" && avoidArmed);
    $("pass-main").textContent = game.state === "AVOID_AUCTION" ? (avoidArmed ? "정말 인수?" : "패스") : "패스";
    $("pass-sub").textContent = game.state === "AVOID_AUCTION" ? (avoidArmed ? "다시 탭해 확정" : "2회 탭으로 인수") : (me.bidCards.length ? `${fmt(game.getCommittedBid(me))} 회수` : "이번 경매 포기");
  }
  function toggleNote(v) { if (game.isGameOver || inputLocked) return; selected.has(v) ? selected.delete(v) : selected.add(v); if (navigator.vibrate && soundEnabled) navigator.vibrate(6); renderAll(); }  document.addEventListener("pointerdown", e => {
    const note = e.target.closest(".banknote:not(:disabled)");
    if (!note || game.isGameOver || inputLocked) return;
    sweeping = true;
    const value = Number(note.dataset.denom);
    selected.has(value) ? selected.delete(value) : selected.add(value);
  }, true);
  document.addEventListener("pointermove", e => {
    if (!sweeping) return;
    const note = document.elementFromPoint(e.clientX, e.clientY)?.closest(".banknote:not(:disabled)");
    if (note) selected.add(Number(note.dataset.denom));
  }, true);
  document.addEventListener("pointerup", () => {
    if (!sweeping) return;
    sweeping = false; suppressBanknoteClick = true; renderAll();
    setTimeout(() => suppressBanknoteClick = false, 0);
  }, true);
  function renderAll() {
    if (!game.players.length) return;
    const active = game.getActivePlayer(); const me = game.players.find(p => p.isHuman) || game.players[0];
    const myTurn = Boolean(active && active.id === me.id && ["NORMAL_AUCTION", "AVOID_AUCTION"].includes(game.state) && game.inAuction[me.id]);
    const chosen = [...selected].reduce((a,b) => a+b,0); const total = game.getCommittedBid(me) + chosen;
    $("salon-table").classList.toggle("avoid-mode", game.state === "AVOID_AUCTION");

    renderOpponents(me, active); renderDiscard();
    const c = game.currentCard;
    if (c) {
      const art = $("card-img"); art.src = c.art; art.alt = c.krTitle; art.onerror = () => { art.onerror = null; art.src = "../" + c.art.replace(/^\.\.\//, ""); };
      $("auction-card").className = "auction-card" + (c.isTrigger ? " is-trigger" : "") + (c.kind === "disgrace" ? " is-disgrace" : "");
      $("card-medal").textContent = c.roman; $("card-en").textContent = c.title;
      $("card-kr").textContent = `${c.krTitle}${c.kind === "luxury" ? ` · ${c.value}` : ""}`;
    }
    $("rule-ribbon").textContent = game.state === "AVOID_AUCTION" ? "역경매 · 먼저 패스 = 카드 인수" : game.isGameOver ? "사교계 정산 완료" : "일반 경매 · 최고가 낙찰";
    $("high-bid-val").textContent = fmt(game.highestBid);
    const lead = game.players.reduce((best, p) => game.getCommittedBid(p) > game.getCommittedBid(best) ? p : best, game.players[0]);
    $("high-bid-who").textContent = game.highestBid ? (lead ? lead.name : "최고 입찰") : "아직 입찰 없음";
    const chips = $("my-bid-chips"); chips.innerHTML = "";
    me.bidCards.forEach(v => { const e = document.createElement("span"); e.className = "table-note-chip"; e.textContent = `${v/1000}k`; chips.appendChild(e); });
    [...selected].forEach(v => { const e = document.createElement("span"); e.className = "table-note-chip preview"; e.textContent = `+${v/1000}k`; chips.appendChild(e); });
    $("my-bid-sum").textContent = total ? fmt(total) : "—";
    $("my-acquired-tokens").innerHTML = playerCards(me).map(c => `<span class="mini-token ${c.type}">${c.text}</span>`).join("") || "카드 없음";
    $("feed-line").textContent = inputLocked ? "낙찰 카드가 새 주인에게 이동합니다…" : (active ? `${active.name} 차례` : "경매 대기");
    renderNotes(me, myTurn, total, chosen);
    const overlay = $("result-overlay"); overlay.classList.toggle("show", inputLocked);
    if (inputLocked) { $("result-headline").textContent = "낙찰!"; $("result-sub").textContent = lastResult; }
    if (game.state === "AWAITING_FAUX_PAS_DISCARD") {
      openModal("fauxpas-modal"); const list = $("fauxpas-cards-list"); list.innerHTML = "";
      game.players[game.starterIndex].luxuryCards.forEach(card => { const b = document.createElement("button"); b.className = "primary-cta"; b.textContent = `${card.roman} · ${card.krTitle} (+${card.value}) 폐기`; b.addEventListener("click", () => { closeModal("fauxpas-modal"); game.discardLuxuryForFauxPas(game.starterIndex, card.id); }); list.appendChild(b); });
    }
  }
  let lastResult = "";
  window.onHSStateChange = renderAll;
  window.onHSCardRevealed = card => { selected.clear(); avoidArmed = false; if (window.hsSound) card.kind === "disgrace" ? window.hsSound.playDisgraceAlert() : window.hsSound.playCardFlip(); };
  window.onHSBidPlaced = (_p, added) => { if (window.hsSound) window.hsSound.playBillPlace(added.length); };
  window.onHSAuctionSettled = ({recipient, card, paidAmount}) => {
    selected.clear(); lastResult = `${recipient.name} · ${card.krTitle} · ${paidAmount ? fmt(paidAmount) + " 지불" : "무상 인수"}`;
    if (window.hsSound) window.hsSound.playGavel();
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) { inputLocked = true; renderAll(); clearTimeout(resultTimer); resultTimer = setTimeout(skipResult, 900); }
  };
  function skipResult() { clearTimeout(resultTimer); inputLocked = false; renderAll(); }
  window.onHSGameOver = (ranking, g) => {
    skipResult(); if (window.hsSound) window.hsSound.playFanfare();
    $("end-trigger-banner").textContent = g.endCard ? `4번째 종료 카드 ${g.endCard.krTitle} 공개로 즉시 종료` : "모든 경매 카드 공개";
    const winner = ranking.find(r => !r.castOut);
    $("winner-spotlight").innerHTML = winner ? `<strong style="color:${winner.player.color}">${winner.player.name} 우승 · ${winner.scoreData.finalScore}점</strong>` : "전원 탈락 · 무승부";
    const pod = $("podium-container"); pod.innerHTML = "";
    ranking.forEach(r => { const row = document.createElement("div"); row.className = "podium-row"; row.innerHTML = `<span>#${r.rank} ${r.player.name} · ${r.scoreData.finalScore}점${r.castOut ? " · 최저 잔액 탈락" : ""}</span><span>${fmt(r.remainingCash)}</span>`; pod.appendChild(row); });
    openModal("game-over-modal"); renderAll();
  };
  window.onHSLog = entry => { const item = document.createElement("div"); item.textContent = entry.text; $("game-log-list").prepend(item); };

  $("bid-btn").addEventListener("click", () => { if (inputLocked) return; const active = game.getActivePlayer(); if (!active || !selected.size) return; const cards = [...selected]; selected.clear(); if (game.placeBid(active.id, cards)) renderAll(); });
  $("pass-btn").addEventListener("click", () => {
    const active = game.getActivePlayer(); if (!active || inputLocked) return;
    if (game.state === "AVOID_AUCTION" && !avoidArmed) { avoidArmed = true; renderAll(); clearTimeout(avoidTimer); avoidTimer = setTimeout(() => { avoidArmed = false; renderAll(); }, 2500); return; }
    avoidArmed = false; selected.clear(); if (window.hsSound) window.hsSound.playPass(); game.passTurn(active.id); renderAll();
  });
  $("clear-btn").addEventListener("click", () => { selected.clear(); renderAll(); });
  $("result-overlay").addEventListener("click", skipResult);
  $("result-overlay").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") skipResult(); });
  $("my-acquired-btn").addEventListener("click", () => { const p = game.players.find(x=>x.isHuman) || game.players[0]; const body = playerCards(p).map(c=>`<span class="inspect-pill">${c.text}</span>`).join("") || "아직 획득한 카드가 없습니다."; openSheet("내 공개 카드", `<div class="inspect-cards-list">${body}</div>`); });
  $("auction-card").addEventListener("click", () => openSheet("현재 경매 카드", `<p>${game.currentCard ? game.currentCard.krTitle : "카드"}</p><p>${game.state === "AVOID_AUCTION" ? "먼저 패스한 사람이 카드를 받고, 입찰한 사람은 돈을 잃습니다." : "최고 입찰자가 카드를 받고 낸 돈을 지불합니다."}</p>`));
  $("auction-card").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") $("auction-card").click(); });
  $("menu-btn").addEventListener("click", () => openSheet("살롱 메뉴", `<div class="sheet-menu-grid"><a class="sheet-action" href="../">허브</a><button class="sheet-action" data-action="setup">새 게임</button><button class="sheet-action" data-action="speed">속도: ${window.gameSpeed === "fast" ? "고속" : "보통"}</button><button class="sheet-action" data-action="log">기록</button><button class="sheet-action" data-action="sound">사운드 ${soundEnabled ? "ON" : "OFF"}</button><button class="sheet-action" data-action="tutorial">튜토리얼</button><button class="sheet-action" data-action="rules">룰북</button></div>`));
  $("sheet-body").addEventListener("click", e => { const action=e.target.closest("[data-action]")?.dataset.action; if (!action) return; closeSheet(); if(action==="setup") openModal("setup-modal"); else if(action==="speed"){window.gameSpeed=window.gameSpeed==="fast"?"normal":"fast";showToast(`AI ${window.gameSpeed==="fast"?"160":"340"}ms`);} else if(action==="log") $("log-drawer").classList.add("open"); else if(action==="sound") $("sound-btn").click(); else if(action==="tutorial") $("tutorial-btn").click(); else if(action==="rules") openModal("rules-modal"); });
  $("sheet-close").addEventListener("click", closeSheet); $("sheet-backdrop").addEventListener("click",e=>{if(e.target.id==="sheet-backdrop")closeSheet();});
  $("sound-btn").addEventListener("click", () => { soundEnabled=!soundEnabled; const muted=window.hsSound?window.hsSound.toggleMute():!soundEnabled; $("sound-btn").setAttribute("aria-pressed",String(soundEnabled)); showToast(muted?"사운드 OFF":"사운드 ON"); });
  $("rules-btn").addEventListener("click", () => openModal("rules-modal")); $("close-rules-btn").addEventListener("click",()=>closeModal("rules-modal"));
  $("setup-btn")?.addEventListener("click",()=>openModal("setup-modal")); $("close-setup-btn").addEventListener("click",()=>closeModal("setup-modal"));
  $("log-toggle-btn")?.addEventListener("click",()=>$("log-drawer").classList.toggle("open")); $("close-log-btn").addEventListener("click",()=>$("log-drawer").classList.remove("open"));
  $("speed-btn")?.addEventListener("click",()=>{window.gameSpeed=window.gameSpeed==="fast"?"normal":"fast";});
  $("mute-btn")?.addEventListener("click",()=>$("sound-btn").click());
  $("restart-btn").addEventListener("click",()=>{closeModal("game-over-modal"); game.startNewGame(lastConfig);});
  $("gameover-setup-btn").addEventListener("click",()=>{closeModal("game-over-modal");openModal("setup-modal");});
  document.addEventListener("keydown",e=>{if(e.target.matches("input,textarea")||document.querySelector(".modal-backdrop.open"))return;if(e.key==="Enter"&&!$("bid-btn").disabled)$("bid-btn").click(); else if(e.key===" "&&!$("pass-btn").disabled){e.preventDefault();$("pass-btn").click();}});
  renderSeatsConfig();
});
