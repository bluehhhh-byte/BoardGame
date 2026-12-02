/**
 * Modern Art Tabletop UI Controller
 * BoardGame Suite #05
 */
(function() {
  'use strict';

  let game = null;
  let gameSpeed = 500;
  let currentBidInput = 5000;
  let auctionFeedback = '';
  let aiTimer = null;

  const AI_PERSONALITIES = ['evaluator', 'pumper', 'dumper', 'sniper'];

  const ARTIST_KO = {
    lite: '라이트 메탈',
    yoko: '요코',
    christin: '크리스틴 P',
    karl: '칼 지터',
    krypto: '크립토'
  };

  const AUCTION_LABELS = {
    open: '🔊 공개 경매',
    once: '🔄 일주 경매',
    sealed: '✉️ 비공개 입찰',
    fixed: '🏷️ 고정가 판매',
    double: '🖼️ 더블 경매'
  };

  const AUCTION_HINTS = {
    open: '자유 호가 경매입니다. 입찰하거나 패스하여 최고가 입찰자에게 낙찰됩니다.',
    once: '시계 방향으로 딱 1번씩만 입찰 기회가 주어집니다 (경매사가 마지막 결정).',
    sealed: '희망 입찰가를 선택해 동시에 공개합니다 ($0 입찰도 가능).',
    fixed: '경매사가 정한 고정 가격으로 시계 방향 순서대로 즉시 구매 여부를 결정합니다.',
    double: '같은 화가의 작품 최대 2점을 묶어 함께 경매합니다.'
  };

  const FRAME_CLASS = { lite: 'frame-silver', yoko: 'frame-cream', christin: 'frame-gold', karl: 'frame-dark', krypto: 'frame-teal' };
  function paintingUrl(artistId, cardId) {
    const number = Number(String(cardId || '').replace(/\D/g, '')) || 1;
    return `../assets/modern-art/paintings/${artistId}-${((number - 1) % 3) + 1}.jpg`;
  }

  function roundToThousand(val) {
    return Math.max(0, Math.round(val / 1000) * 1000);
  }

  function getPersona(playerId) {
    return AI_PERSONALITIES[(playerId - 1) % AI_PERSONALITIES.length];
  }

  function init() {
    bindTopbarEvents();
    bindSetupEvents();

    const params = new URLSearchParams(window.location.search);
    if (params.get('tutorial') === '1') {
      startTutorial();
    } else {
      openSetupModal();
    }
  }

  function openSetupModal() {
    const modal = document.getElementById('setup-modal');
    if (modal) modal.classList.add('open');
  }

  function closeSetupModal() {
    const modal = document.getElementById('setup-modal');
    if (modal) modal.classList.remove('open');
  }

  function startNewGame(playerCount = 4) {
    closeSetupModal();
    clearTimeout(aiTimer);
    auctionFeedback = '';
    const names = ['나 (플레이어)', 'AI 알렉스', 'AI 베아트리스', 'AI 찰스', 'AI 데이비드'].slice(0, playerCount);
    game = new ModernArtEngine.ModernArtGame({
      playerCount,
      playerNames: names,
      seed: Date.now()
    });
    game.manualSeats.add(0); // 더블 경매에 카드를 더할지는 사람이 직접 고른다

    renderAll();
    checkTurn();
  }

  function prepareAuctionAfterStart() {
    const auc = game.currentAuction;
    if (!auc) return;
    auctionFeedback = '';

    if (auc.type === 'fixed') {
      if (auc.auctioneerId === 0) {
        currentBidInput = Math.min(game.players[0].money, 10000);
      } else {
        // AI auctioneer sets fixed price
        const raw = ModernArtAI.getBidDecision(game, auc.auctioneerId, getPersona(auc.auctioneerId));
        const maxCash = game.players[auc.auctioneerId].money;
        const price = Math.min(maxCash, Math.max(2000, roundToThousand(raw)));
        auc.fixedPrice = price;

        // Check clockwise AIs before Human (Player 0)
        for (let step = 1; step < game.playerCount; step++) {
          const pid = (auc.auctioneerId + step) % game.playerCount;
          if (pid === 0) break; // Human's turn to decide!
          const want = ModernArtAI.getBidDecision(game, pid, getPersona(pid));
          if (want >= price && game.players[pid].money >= price) {
            ModernArtAudio.gavelBang();
            game.resolveAuction(pid, price);
            checkTurn();
            return;
          }
        }
        currentBidInput = price;
        auctionFeedback = `${game.players[auc.auctioneerId].name}이(가) 고정가 $${price.toLocaleString()}을 제시했습니다!`;
      }
    } else if (auc.type === 'sealed') {
      currentBidInput = Math.min(game.players[0].money, 8000);
    } else if (auc.type === 'once') {
      // AIs sitting clockwise between auctioneer and Human bid once first
      for (let step = 1; step <= game.playerCount; step++) {
        const pid = (auc.auctioneerId + step) % game.playerCount;
        if (pid === 0) break;
        const bid = roundToThousand(ModernArtAI.getBidDecision(game, pid, getPersona(pid)));
        if (bid > auc.highestBid && bid <= game.players[pid].money) {
          auc.highestBid = bid;
          auc.highestBidderId = pid;
        }
      }
      currentBidInput = Math.min(game.players[0].money, auc.highestBid + 2000);
    } else {
      // Open auction: if AI is auctioneer or other AIs open bidding
      if (auc.auctioneerId !== 0) {
        for (let pid = 1; pid < game.playerCount; pid++) {
          if (pid === auc.auctioneerId) continue;
          const opening = roundToThousand(ModernArtAI.getBidDecision(game, pid, getPersona(pid)) * 0.6);
          if (opening > auc.highestBid && opening <= game.players[pid].money) {
            auc.highestBid = opening;
            auc.highestBidderId = pid;
          }
        }
      }
      currentBidInput = Math.min(game.players[0].money, Math.max(1000, auc.highestBid + 2000));
    }
  }

  function finalizeRemainingAiBidsAndResolve() {
    const auc = game.currentAuction;
    if (!auc) return;

    if (auc.type === 'once') {
      // Remaining players after Human up to auctioneer (inclusive) get 1 turn
      // 사람이 경매사면 AI는 이미 사람보다 먼저 1번씩 입찰했고 사람이 마지막이므로 추가 입찰 없음
      let afterHuman = false;
      for (let step = 1; step <= game.playerCount && auc.auctioneerId !== 0; step++) {
        const pid = (auc.auctioneerId + step) % game.playerCount;
        if (pid === 0) {
          afterHuman = true;
          continue;
        }
        if (!afterHuman) continue;
        const bid = roundToThousand(ModernArtAI.getBidDecision(game, pid, getPersona(pid)));
        if (bid > auc.highestBid && bid <= game.players[pid].money) {
          auc.highestBid = bid;
          auc.highestBidderId = pid;
        }
      }
    } else {
      // Open auction full AI competition
      let changed = true;
      let guard = 0;
      while (changed && guard < 20) {
        changed = false;
        guard++;
        for (let pid = 1; pid < game.playerCount; pid++) {
          if (auc.highestBidderId === pid) continue;
          const maxWilling = roundToThousand(ModernArtAI.getBidDecision(game, pid, getPersona(pid)));
          const nextBid = auc.highestBid + 1000;
          if (maxWilling >= nextBid && game.players[pid].money >= nextBid) {
            auc.highestBid = Math.min(maxWilling, nextBid + 1000);
            auc.highestBidderId = pid;
            changed = true;
          }
        }
      }
    }

    const winnerId = auc.highestBidderId !== null ? auc.highestBidderId : auc.auctioneerId;
    const finalPrice = auc.highestBidderId !== null ? auc.highestBid : 0;
    ModernArtAudio.gavelBang();
    game.resolveAuction(winnerId, finalPrice);
    auctionFeedback = '';
    checkTurn();
  }

  function renderAll() {
    if (!game) return;
    renderTopBar();
    renderPriceBoard();
    renderAuctionStage();
    renderMyHand();
    renderMyGallery();
    renderOpponents();
    renderLog();
  }

  function renderTopBar() {
    document.getElementById('round-pill').textContent = `라운드 ${game.round} / 4`;
    const curA = game.players[game.auctioneerIndex];
    const ind = document.getElementById('turn-indicator');
    ind.textContent = curA.id === 0 ? '내 경매 차례' : `${curA.name} 경매 진행`;
    if (curA.id === 0) ind.classList.add('my-turn');
    else ind.classList.remove('my-turn');
  }

  function renderPriceBoard() {
    const el = document.getElementById('price-board-grid');
    el.innerHTML = ModernArtEngine.ARTISTS.map(a => {
      const sales = game.roundPlayed[a.id] || 0;
      const history = game.roundValues[a.id];
      const cumVal = game.getArtistCumulativePrice(a.id);
      return `
        <div class="artist-track-col" style="border-top: 4px solid ${a.color};">
          <div class="artist-track-head">
            <strong>${ARTIST_KO[a.id] || a.name}</strong>
            <span class="track-sales">이번 라운드 출품: ${sales} / 5점</span>
          </div>
          <div class="track-chips-row">
            ${history.map((val, r) => `
              <span class="track-chip ${val > 0 ? 'val-active' : ''}">R${r + 1} $${val}k</span>
            `).join('')}
          </div>
          <div class="cum-val-badge">누적 시세: $${cumVal}k</div>
        </div>
      `;
    }).join('');
  }

  // 더블 경매: 다른 사람이 낸 더블 카드에 내 같은 화가 카드를 더해 경매사가 될지 묻는다.
  function renderDoubleOffer(stageEl) {
    const pd = game.pendingDouble;
    const origin = game.players[pd.originId];
    const artistKo = ARTIST_KO[pd.card.artist] || pd.card.artist;
    const comps = game.getDoubleCompanions(0);
    stageEl.innerHTML = `
      <div class="empty-stage-box double-offer-box">
        <span class="gavel-icon">🖼️</span>
        <h3>${origin.name}이(가) ${artistKo}의 더블 카드를 냈습니다</h3>
        <p>같은 화가의 작품을 더해 두 점을 함께 경매하면 내가 경매사가 되어 낙찰 대금을 받습니다. 경매 방식은 내가 더한 카드의 방식을 따릅니다. 아무도 더하지 않으면 ${origin.name}이(가) 무료로 가져갑니다.</p>
        <div class="double-offer-actions">
          ${comps.map(c => `<button type="button" class="btn-bid-cta" data-double-add="${c.id}">${AUCTION_LABELS[c.type] || c.type} 카드 더하기</button>`).join('')}
          <button type="button" class="btn-pass-cta" data-double-pass="1">더하지 않기</button>
        </div>
      </div>
    `;
    stageEl.querySelectorAll('[data-double-add]').forEach(btn => {
      btn.onclick = () => {
        ModernArtAudio.gavelBang();
        game.offerDouble(0, btn.dataset.doubleAdd);
        prepareAuctionAfterStart();
        checkTurn();
      };
    });
    stageEl.querySelector('[data-double-pass]').onclick = () => {
      game.declineDouble(0);
      if (game.currentAuction) prepareAuctionAfterStart();
      checkTurn();
    };
  }

  function renderAuctionStage() {
    const stageEl = document.getElementById('auction-active-stage');
    const auc = game.currentAuction;

    if (!auc && game.pendingDouble && game.pendingDouble.askIdx === 0) {
      renderDoubleOffer(stageEl);
      return;
    }

    if (!auc) {
      const isMyTurn = game.auctioneerIndex === 0;
      stageEl.innerHTML = `
        <div class="empty-stage-box">
          <span class="gavel-icon">⚖️</span>
          <h3>${isMyTurn ? '내 경매 차례입니다 — 아래 손패에서 출품할 작품을 선택하세요' : `${game.players[game.auctioneerIndex].name}이(가) 출품할 작품을 고르고 있습니다...`}</h3>
          <p>동일 화가의 5번째 작품이 출품되는 순간 라운드가 즉시 종료되고 시세가 정산됩니다.</p>
        </div>
      `;
      return;
    }

    const artistObj = ModernArtEngine.ARTISTS.find(a => a.id === auc.artist);
    const artistKo = ARTIST_KO[auc.artist] || artistObj.name;
    const auctioneer = game.players[auc.auctioneerId];
    const isMyAuction = auc.auctioneerId === 0;
    const typeLabel = AUCTION_LABELS[auc.type] || auc.type.toUpperCase();
    const ruleHint = AUCTION_HINTS[auc.type] || '';

    let controlsHtml = '';
    if (auc.type === 'fixed' && !isMyAuction) {
      const canAfford = game.players[0].money >= auc.fixedPrice;
      controlsHtml = `
        <h3 id="current-high-bid">제시된 고정 가격: <span style="color:#facc15;">$${auc.fixedPrice.toLocaleString()}</span></h3>
        <div class="bid-actions-row">
          <button type="button" id="btn-buy-fixed" class="btn-bid-cta" ${!canAfford ? 'disabled' : ''}>💰 $${auc.fixedPrice.toLocaleString()}에 즉시 구매</button>
          <button type="button" id="btn-pass-fixed" class="btn-pass-cta">패스 (거절)</button>
        </div>
      `;
    } else if (auc.type === 'fixed' && isMyAuction) {
      controlsHtml = `
        <h3 id="current-high-bid">내가 제시할 고정 판매가를 설정하세요 (상대 전원 거절 시 내가 은행에 지불)</h3>
        <div class="bid-control-box">
          <div class="stepper-row">
            <button type="button" id="btn-bid-step-down5" class="step-btn">-$5k</button>
            <button type="button" id="btn-bid-step-down" class="step-btn">-$1k</button>
            <span id="bid-input-display" class="bid-input-val">$${currentBidInput.toLocaleString()}</span>
            <button type="button" id="btn-bid-step-up" class="step-btn">+$1k</button>
            <button type="button" id="btn-bid-step-up5" class="step-btn">+$5k</button>
          </div>
          <div class="bid-actions-row">
            <button type="button" id="btn-set-fixed" class="btn-hammer-cta">🏷️ 고정가 제시하기</button>
          </div>
        </div>
      `;
    } else if (auc.type === 'sealed') {
      controlsHtml = `
        <h3 id="current-high-bid">비공개 입찰액을 설정하세요 (내 현금: $${game.players[0].money.toLocaleString()})</h3>
        <div class="bid-control-box">
          <div class="stepper-row">
            <button type="button" id="btn-bid-step-down5" class="step-btn">-$5k</button>
            <button type="button" id="btn-bid-step-down" class="step-btn">-$1k</button>
            <span id="bid-input-display" class="bid-input-val">$${currentBidInput.toLocaleString()}</span>
            <button type="button" id="btn-bid-step-up" class="step-btn">+$1k</button>
            <button type="button" id="btn-bid-step-up5" class="step-btn">+$5k</button>
          </div>
          <div class="bid-actions-row">
            <button type="button" id="btn-submit-sealed" class="btn-bid-cta">✉️ 비공개 입찰 동시 공개</button>
          </div>
        </div>
      `;
    } else {
      // Open or Once-Around
      const highBidderName = auc.highestBidderId !== null ? game.players[auc.highestBidderId].name : '입찰자 없음';
      controlsHtml = `
        <h3 id="current-high-bid">현재 최고 입찰: <span style="color:#facc15;">$${auc.highestBid.toLocaleString()}</span> (${highBidderName})</h3>
        <div class="bid-control-box">
          <div class="stepper-row">
            <button type="button" id="btn-bid-step-down5" class="step-btn">-$5k</button>
            <button type="button" id="btn-bid-step-down" class="step-btn">-$1k</button>
            <span id="bid-input-display" class="bid-input-val">$${currentBidInput.toLocaleString()}</span>
            <button type="button" id="btn-bid-step-up" class="step-btn">+$1k</button>
            <button type="button" id="btn-bid-step-up5" class="step-btn">+$5k</button>
          </div>
          <div class="bid-actions-row">
            <button type="button" id="btn-submit-bid" class="btn-bid-cta">입찰하기 🔨</button>
            <button type="button" id="btn-pass-bid" class="btn-pass-cta">${auc.highestBidderId === 0 ? '더 안 올리고 낙찰 확정 🏆' : '패스 (경매 마감)'}</button>
            ${isMyAuction ? `<button type="button" id="btn-hammer-drop" class="btn-hammer-cta">즉시 낙찰 선언 ⚖️</button>` : ''}
          </div>
        </div>
      `;
    }

    stageEl.innerHTML = `
      <div class="active-auction-card">
        <div class="auction-card-art ${FRAME_CLASS[auc.artist] || 'frame-gold'} ${auc.cards.length > 1 ? 'has-double-art' : ''}">
          <div class="auction-paintings">${auc.cards.map(card => `<div class="auction-painting ${FRAME_CLASS[card.artist] || 'frame-gold'}"><img src="${paintingUrl(card.artist, card.id)}" alt="${ARTIST_KO[card.artist] || artistObj.name} 그림"></div>`).join('')}</div>
          <span class="art-artist-badge" style="background:${artistObj.color};">${artistKo} (${artistObj.name})</span>
          <span class="art-auction-type">${typeLabel}</span>
          <div class="art-paintings-count">🎨 ${auc.cards.length}점 출품</div>
        </div>

        <div class="auction-bidding-col">
          <span class="auc-kicker">경매사: ${auctioneer.name} · ${typeLabel}</span>
          <div class="auc-rule-hint">${ruleHint}</div>
          ${auctionFeedback ? `<div class="auc-feedback-msg">${auctionFeedback}</div>` : ''}
          ${controlsHtml}
        </div>
      </div>
    `;

    bindAuctionControls();
  }

  function bindAuctionControls() {
    const auc = game.currentAuction;
    if (!auc) return;
    const myMoney = game.players[0].money;
    const minAllowed = (auc.type === 'sealed') ? 0 : (auc.type === 'fixed' ? 1000 : auc.highestBid + 1000);

    function adjustBid(delta) {
      currentBidInput = Math.min(myMoney, Math.max(Math.min(myMoney, minAllowed), currentBidInput + delta));
      const disp = document.getElementById('bid-input-display');
      if (disp) disp.textContent = `$${currentBidInput.toLocaleString()}`;
    }

    const up1 = document.getElementById('btn-bid-step-up');
    const up5 = document.getElementById('btn-bid-step-up5');
    const dn1 = document.getElementById('btn-bid-step-down');
    const dn5 = document.getElementById('btn-bid-step-down5');
    if (up1) up1.onclick = () => adjustBid(1000);
    if (up5) up5.onclick = () => adjustBid(5000);
    if (dn1) dn1.onclick = () => adjustBid(-1000);
    if (dn5) dn5.onclick = () => adjustBid(-5000);

    // Fixed Price (AI auctioneer)
    const buyFixedBtn = document.getElementById('btn-buy-fixed');
    const passFixedBtn = document.getElementById('btn-pass-fixed');
    if (buyFixedBtn) {
      buyFixedBtn.onclick = () => {
        if (myMoney < auc.fixedPrice) return;
        ModernArtAudio.gavelBang();
        game.resolveAuction(0, auc.fixedPrice);
        checkTurn();
      };
    }
    if (passFixedBtn) {
      passFixedBtn.onclick = () => {
        // Check remaining clockwise AIs after Human
        let boughtBy = null;
        let afterHuman = false;
        for (let step = 1; step < game.playerCount; step++) {
          const pid = (auc.auctioneerId + step) % game.playerCount;
          if (pid === 0) {
            afterHuman = true;
            continue;
          }
          if (!afterHuman) continue;
          const want = ModernArtAI.getBidDecision(game, pid, getPersona(pid));
          if (want >= auc.fixedPrice && game.players[pid].money >= auc.fixedPrice) {
            boughtBy = pid;
            break;
          }
        }
        const winnerId = boughtBy !== null ? boughtBy : auc.auctioneerId;
        const price = Math.min(game.players[winnerId].money, auc.fixedPrice);
        ModernArtAudio.gavelBang();
        game.resolveAuction(winnerId, price);
        checkTurn();
      };
    }

    // Fixed Price (Human auctioneer)
    const setFixedBtn = document.getElementById('btn-set-fixed');
    if (setFixedBtn) {
      setFixedBtn.onclick = () => {
        if (currentBidInput <= 0 || currentBidInput > myMoney) {
          auctionFeedback = '⚠️ 보유 현금 범위 내에서 고정가를 설정해 주세요.';
          renderAuctionStage();
          return;
        }
        let buyerId = 0; // fallback: Human buys from bank
        for (let pid = 1; pid < game.playerCount; pid++) {
          const want = ModernArtAI.getBidDecision(game, pid, getPersona(pid));
          if (want >= currentBidInput && game.players[pid].money >= currentBidInput) {
            buyerId = pid;
            break;
          }
        }
        ModernArtAudio.gavelBang();
        game.resolveAuction(buyerId, currentBidInput);
        checkTurn();
      };
    }

    // Sealed Bid
    const sealedBtn = document.getElementById('btn-submit-sealed');
    if (sealedBtn) {
      sealedBtn.onclick = () => {
        const bids = { 0: Math.min(myMoney, Math.max(0, currentBidInput)) };
        for (let pid = 1; pid < game.playerCount; pid++) {
          bids[pid] = roundToThousand(ModernArtAI.getBidDecision(game, pid, getPersona(pid)));
        }
        // Winner: highest bid; ties broken clockwise starting from auctioneer
        let bestId = auc.auctioneerId;
        let bestBid = bids[auc.auctioneerId] || 0;
        for (let step = 1; step < game.playerCount; step++) {
          const pid = (auc.auctioneerId + step) % game.playerCount;
          if (bids[pid] > bestBid) {
            bestBid = bids[pid];
            bestId = pid;
          }
        }
        ModernArtAudio.gavelBang();
        game.resolveAuction(bestId, bestBid);
        checkTurn();
      };
    }

    // Open / Once-Around Bid
    const submitBtn = document.getElementById('btn-submit-bid');
    const passBtn = document.getElementById('btn-pass-bid');
    const hammerBtn = document.getElementById('btn-hammer-drop');

    if (submitBtn) {
      submitBtn.onclick = () => {
        if (currentBidInput <= auc.highestBid) {
          auctionFeedback = `⚠️ 현재 최고가($${auc.highestBid.toLocaleString()})보다 높게 입찰해야 합니다.`;
          renderAuctionStage();
          return;
        }
        if (currentBidInput > myMoney) {
          auctionFeedback = '⚠️ 보유 현금이 부족합니다.';
          renderAuctionStage();
          return;
        }

        ModernArtAudio.bidPing();
        auc.highestBid = currentBidInput;
        auc.highestBidderId = 0;

        if (auc.type === 'once') {
          // Once-around: after Human's single bid, remaining AIs decide and resolve!
          finalizeRemainingAiBidsAndResolve();
          return;
        }

        // Open auction: check if any AI counter-bids higher than Human
        let counterBidder = null;
        let counterAmount = auc.highestBid;
        for (let pid = 1; pid < game.playerCount; pid++) {
          const maxWilling = roundToThousand(ModernArtAI.getBidDecision(game, pid, getPersona(pid)));
          if (maxWilling >= counterAmount + 1000 && game.players[pid].money >= counterAmount + 1000) {
            counterAmount = counterAmount + 1000;
            counterBidder = pid;
            break;
          }
        }

        if (counterBidder !== null) {
          auc.highestBid = counterAmount;
          auc.highestBidderId = counterBidder;
          currentBidInput = Math.min(myMoney, auc.highestBid + 1000);
          auctionFeedback = `🔥 ${game.players[counterBidder].name}이(가) $${counterAmount.toLocaleString()}으로 맞입찰했습니다!`;
          renderAuctionStage();
        } else {
          // No AI outbids Human -> Human wins immediately!
          ModernArtAudio.gavelBang();
          game.resolveAuction(0, auc.highestBid);
          checkTurn();
        }
      };
    }

    if (passBtn) {
      passBtn.onclick = () => {
        if (auc.highestBidderId === 0) {
          ModernArtAudio.gavelBang();
          game.resolveAuction(0, auc.highestBid);
          checkTurn();
        } else {
          finalizeRemainingAiBidsAndResolve();
        }
      };
    }

    if (hammerBtn) {
      hammerBtn.onclick = () => {
        const winnerId = auc.highestBidderId !== null ? auc.highestBidderId : auc.auctioneerId;
        const finalPrice = auc.highestBidderId !== null ? auc.highestBid : 0;
        ModernArtAudio.gavelBang();
        game.resolveAuction(winnerId, finalPrice);
        checkTurn();
      };
    }
  }

  function renderMyHand() {
    const p = game.players[0];
    const el = document.getElementById('my-hand-row');
    document.getElementById('my-money-val').textContent = `$${p.money.toLocaleString()}`;

    if (p.hand.length === 0) {
      el.innerHTML = '<span class="empty-note">손패가 없습니다. 다음 라운드에 새 카드를 받습니다.</span>';
      return;
    }

    el.innerHTML = p.hand.map(card => {
      const artist = ModernArtEngine.ARTISTS.find(a => a.id === card.artist);
      const artistKo = ARTIST_KO[card.artist] || artist.name;
      const isMyTurn = game.auctioneerIndex === 0 && !game.currentAuction;
      const pairable = card.type === 'double' && p.hand.some(other => other.id !== card.id && other.artist === card.artist && other.type !== 'double');
      return `
        <div class="hand-card-item ${FRAME_CLASS[card.artist] || 'frame-gold'} ${isMyTurn ? 'can-play' : ''}" data-id="${card.id}" style="--artist-color:${artist.color};" title="${isMyTurn ? '클릭하여 경매 출품' : ''}">
          <div class="hand-painting"><img src="${paintingUrl(card.artist, card.id)}" alt="${artistKo} 그림" loading="lazy"></div>
          <span class="card-artist-name">${artistKo}</span>
          <span class="card-type-chip">${AUCTION_LABELS[card.type] || card.type}</span>
          ${isMyTurn ? `<button type="button" class="btn-play-card">${pairable ? '2장 출품 ▶' : '출품 ▶'}</button>` : ''}
        </div>
      `;
    }).join('');

    el.querySelectorAll('.hand-card-item.can-play').forEach(item => {
      item.onclick = () => {
        const cid = item.dataset.id;
        const card = p.hand.find(c => c.id === cid);
        let secondId = null;
        if (card && card.type === 'double') {
          const companion = p.hand.find(other => other.id !== card.id && other.artist === card.artist && other.type !== 'double');
          if (companion) secondId = companion.id;
        }
        ModernArtAudio.gavelBang();
        game.startAuction(0, cid, secondId);
        prepareAuctionAfterStart();
        checkTurn();
      };
    });
  }

  function renderMyGallery() {
    const p = game.players[0];
    const el = document.getElementById('my-gallery-row');
    if (p.boughtPaintings.length === 0) {
      el.innerHTML = '<span class="empty-note">이번 라운드 낙찰 소장품이 없습니다.</span>';
      return;
    }

    el.innerHTML = p.boughtPaintings.map(c => {
      const artist = ModernArtEngine.ARTISTS.find(a => a.id === c.artist);
      const artistKo = ARTIST_KO[c.artist] || artist.name;
      const cumVal = game.getArtistCumulativePrice(c.artist);
      return `
        <div class="gallery-thumb" style="border-color: ${artist.color};">
          <span style="color:${artist.color};">${artistKo}</span>
          <small>누적 $${cumVal}k + 이번 시세</small>
        </div>
      `;
    }).join('');
  }

  function renderOpponents() {
    const el = document.getElementById('opponents-strip');
    const opponents = game.players.slice(1);

    el.innerHTML = opponents.map(p => {
      const isTurn = game.auctioneerIndex === p.id;
      return `
        <div class="opp-panel ${isTurn ? 'active-turn' : ''}">
          <div class="opp-head">
            <span class="opp-name">${p.name}</span>
            <span class="opp-cash">$${p.money.toLocaleString()}</span>
          </div>
          <div class="opp-stats">
            <span>손패 ${p.hand.length}장 · 이번 라운드 소장품 ${p.boughtPaintings.length}점</span>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderLog() {
    const listEl = document.getElementById('game-log-list');
    if (!listEl) return;
    listEl.innerHTML = game.log.slice().reverse().map(item => `
      <div class="log-entry">
        <span class="log-r">R${item.round}</span>
        <span class="log-msg">${item.msg}</span>
      </div>
    `).join('');
  }

  function checkTurn() {
    if (!game) return;
    if (game.isGameOver) {
      renderAll();
      showVictoryModal();
      return;
    }

    renderAll();

    if (!game.currentAuction && !game.pendingDouble && game.auctioneerIndex !== 0) {
      clearTimeout(aiTimer);
      aiTimer = setTimeout(() => {
        if (!game || game.isGameOver || game.currentAuction || game.pendingDouble) return;
        const curA = game.auctioneerIndex;
        const persona = getPersona(curA);
        const card = ModernArtAI.pickCardToAuction(game, curA, persona);
        if (card) {
          let secondId = null;
          if (card.type === 'double') {
            const comp = game.players[curA].hand.find(o => o.id !== card.id && o.artist === card.artist && o.type !== 'double');
            if (comp) secondId = comp.id;
          }
          ModernArtAudio.gavelBang();
          game.startAuction(curA, card.id, secondId);
          if (game.currentAuction) {
            prepareAuctionAfterStart();
          }
          checkTurn();
        } else {
          game.advanceAuctioneer();
          checkTurn();
        }
      }, gameSpeed);
    }
  }

  function showVictoryModal() {
    ModernArtAudio.victory();
    const modal = document.getElementById('victory-modal');
    const titleEl = document.getElementById('victory-title');
    const tableEl = document.getElementById('victory-table');

    if (!modal) return;

    const isPlayerWin = game.winner && game.winner.id === 0;
    titleEl.textContent = isPlayerWin ? '🏆 갤러리 경매 최종 우승!' : `게임 종료 — [${game.winner.name}] 우승!`;

    tableEl.innerHTML = `
      <table class="results-table">
        <thead>
          <tr>
            <th>순위</th>
            <th>플레이어</th>
            <th>최종 자산</th>
          </tr>
        </thead>
        <tbody>
          ${game.rankings.map((p, idx) => `
            <tr class="${p.id === 0 ? 'my-row' : ''}">
              <td>${idx + 1}위</td>
              <td><strong>${p.name}</strong></td>
              <td>$${p.money.toLocaleString()}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

    modal.classList.add('open');
  }

  function bindTopbarEvents() {
    document.getElementById('setup-btn').addEventListener('click', openSetupModal);
    document.getElementById('close-setup-btn').addEventListener('click', closeSetupModal);

    document.getElementById('log-toggle-btn').addEventListener('click', () => {
      document.getElementById('log-drawer').classList.toggle('open');
    });
    document.getElementById('close-log-btn').addEventListener('click', () => {
      document.getElementById('log-drawer').classList.remove('open');
    });

    document.getElementById('mute-btn').addEventListener('click', (e) => {
      const unmuted = ModernArtAudio.toggleMute();
      e.target.textContent = unmuted ? '사운드 ON' : '사운드 OFF';
    });

    document.getElementById('speed-btn').addEventListener('click', (e) => {
      if (gameSpeed === 500) {
        gameSpeed = 150;
        e.target.textContent = '빠름';
      } else if (gameSpeed === 150) {
        gameSpeed = 10;
        e.target.textContent = '즉시';
      } else {
        gameSpeed = 500;
        e.target.textContent = '보통';
      }
    });

    document.getElementById('rules-btn').addEventListener('click', () => {
      document.getElementById('rules-modal').classList.add('open');
    });
    document.getElementById('close-rules-btn').addEventListener('click', () => {
      document.getElementById('rules-modal').classList.remove('open');
    });

    document.getElementById('btn-play-again').addEventListener('click', () => {
      document.getElementById('victory-modal').classList.remove('open');
      openSetupModal();
    });
  }

  function bindSetupEvents() {
    document.querySelectorAll('#player-count-picker .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#player-count-picker .seg-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.getElementById('start-game-btn').addEventListener('click', () => {
      const activeBtn = document.querySelector('#player-count-picker .seg-btn.active');
      const count = activeBtn ? parseInt(activeBtn.dataset.count, 10) : 4;
      startNewGame(count);
    });
  }

  function startTutorial() {
    startNewGame(4);
    if (window.ModernArtTutorial) {
      window.ModernArtTutorial.start();
    }
  }

  // 튜토리얼(tutorial-ma.js)이 연습 판을 실제 화면에 올릴 때 쓰는 최소한의 연결 고리
  window.ModernArtUI = {
    getGame: () => game,
    setGame(g) {
      clearTimeout(aiTimer);
      game = g;
      auctionFeedback = '';
      currentBidInput = 5000;
    },
    newGame: startNewGame,
    renderAll,
    clearTimers() { clearTimeout(aiTimer); },
    getSpeed: () => gameSpeed,
    setSpeed(v) { gameSpeed = v; },
    getBidInput: () => currentBidInput,
    setBidInput(v) {
      currentBidInput = v;
      const d = document.getElementById('bid-input-display');
      if (d) d.textContent = `$${currentBidInput.toLocaleString()}`;
    },
    openSetup: openSetupModal,
    closeSetup: closeSetupModal
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
