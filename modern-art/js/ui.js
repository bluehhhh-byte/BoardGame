/**
 * Modern Art Tabletop UI Controller
 * BoardGame Suite #05
 */
(function() {
  'use strict';

  let game = null;
  let gameSpeed = 500;
  let currentBidInput = 1000;
  let aiTimer = null;

  const AI_PERSONALITIES = ['evaluator', 'pumper', 'dumper', 'sniper'];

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
    const names = ['나 (플레이어)', 'AI 알렉스', 'AI 베아트리스', 'AI 찰스', 'AI 데이비드'].slice(0, playerCount);
    game = new ModernArtEngine.ModernArtGame({
      playerCount,
      playerNames: names,
      seed: Date.now()
    });

    renderAll();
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
    ind.textContent = curA.id === 0 ? '내 경매 차례' : `${curA.name} 출품 중`;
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
            <strong>${a.name}</strong>
            <span class="track-sales">이번 출품: ${sales}점</span>
          </div>
          <div class="track-chips-row">
            ${history.map((val, r) => `
              <span class="track-chip ${val > 0 ? 'val-active' : ''}">R${r + 1}: $${val}k</span>
            `).join('')}
          </div>
          <div class="cum-val-badge">현재 시세: $${cumVal}k</div>
        </div>
      `;
    }).join('');
  }

  function renderAuctionStage() {
    const stageEl = document.getElementById('auction-active-stage');
    const auc = game.currentAuction;

    if (!auc) {
      stageEl.innerHTML = `
        <div class="empty-stage-box">
          <span class="gavel-icon">⚖️</span>
          <h3>경매에 출품할 작품을 선택하세요</h3>
          <p>아래 내 손패에서 작품을 클릭하면 경매가 시작됩니다.</p>
        </div>
      `;
      return;
    }

    const artistObj = ModernArtEngine.ARTISTS.find(a => a.id === auc.artist);
    const auctioneer = game.players[auc.auctioneerId];
    const isMyAuction = auc.auctioneerId === 0;

    stageEl.innerHTML = `
      <div class="active-auction-card">
        <div class="auction-card-art" style="border: 6px solid ${artistObj.color};">
          <span class="art-artist-badge" style="background:${artistObj.color};">${artistObj.name}</span>
          <span class="art-auction-type">경매 방식: ${auc.type.toUpperCase()}</span>
          <div class="art-paintings-count">${auc.cards.length}점 출품</div>
        </div>

        <div class="auction-bidding-col">
          <span class="auc-kicker">경매사: ${auctioneer.name}</span>
          <h3 id="current-high-bid">현재 최고 입찰: $${auc.highestBid.toLocaleString()} (${auc.highestBidderId !== null ? game.players[auc.highestBidderId].name : '입찰자 없음'})</h3>

          <div class="bid-control-box">
            <div class="stepper-row">
              <button type="button" id="btn-bid-step-down" class="step-btn">-$1,000</button>
              <span id="bid-input-display" class="bid-input-val">$${currentBidInput.toLocaleString()}</span>
              <button type="button" id="btn-bid-step-up" class="step-btn">+$1,000</button>
            </div>

            <div class="bid-actions-row">
              <button type="button" id="btn-submit-bid" class="btn-bid-cta">입찰하기 🔨</button>
              <button type="button" id="btn-pass-bid" class="btn-pass-cta">패스</button>
              ${isMyAuction ? `<button type="button" id="btn-hammer-drop" class="btn-hammer-cta">낙찰 선언 (봉!) ⚖️</button>` : ''}
            </div>
          </div>
        </div>
      </div>
    `;

    bindAuctionControls();
  }

  function bindAuctionControls() {
    const stepUp = document.getElementById('btn-bid-step-up');
    const stepDown = document.getElementById('btn-bid-step-down');
    const submitBtn = document.getElementById('btn-submit-bid');
    const passBtn = document.getElementById('btn-pass-bid');
    const hammerBtn = document.getElementById('btn-hammer-drop');

    if (stepUp) {
      stepUp.onclick = () => {
        currentBidInput += 1000;
        document.getElementById('bid-input-display').textContent = `$${currentBidInput.toLocaleString()}`;
      };
    }
    if (stepDown) {
      stepDown.onclick = () => {
        if (currentBidInput > (game.currentAuction ? game.currentAuction.highestBid + 1000 : 1000)) {
          currentBidInput -= 1000;
          document.getElementById('bid-input-display').textContent = `$${currentBidInput.toLocaleString()}`;
        }
      };
    }
    if (submitBtn) {
      submitBtn.onclick = () => {
        const auc = game.currentAuction;
        if (!auc) return;
        if (currentBidInput <= auc.highestBid) {
          alert('현재 최고 입찰액보다 높아야 합니다.');
          return;
        }
        if (currentBidInput > game.players[0].money) {
          alert('보유 현금이 부족합니다.');
          return;
        }

        ModernArtAudio.bidPing();
        auc.highestBid = currentBidInput;
        auc.highestBidderId = 0;
        currentBidInput += 1000;
        renderAuctionStage();
      };
    }
    if (passBtn) {
      passBtn.onclick = () => {
        alert('패스했습니다. 상대 AI들이 경합합니다.');
        // Run AI bids
        runAiBidding();
      };
    }
    if (hammerBtn) {
      hammerBtn.onclick = () => {
        const auc = game.currentAuction;
        if (!auc) return;
        const winnerId = auc.highestBidderId !== null ? auc.highestBidderId : auc.auctioneerId;
        const finalPrice = auc.highestBid;
        ModernArtAudio.gavelBang();
        game.resolveAuction(winnerId, finalPrice);
        checkTurn();
      };
    }
  }

  function runAiBidding() {
    const auc = game.currentAuction;
    if (!auc) return;

    for (let i = 1; i < game.playerCount; i++) {
      const persona = AI_PERSONALITIES[(i - 1) % AI_PERSONALITIES.length];
      const bid = ModernArtAI.getBidDecision(game, i, persona);
      if (bid > auc.highestBid && bid <= game.players[i].money) {
        auc.highestBid = bid;
        auc.highestBidderId = i;
        currentBidInput = auc.highestBid + 1000;
      }
    }
    renderAuctionStage();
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
      const isMyTurn = game.auctioneerIndex === 0 && !game.currentAuction;
      return `
        <div class="hand-card-item ${isMyTurn ? 'can-play' : ''}" data-id="${card.id}" style="border-top: 4px solid ${artist.color};" title="${isMyTurn ? '클릭하여 경매 출품' : ''}">
          <span class="card-artist-name">${artist.name}</span>
          <span class="card-type-chip">${card.type.toUpperCase()}</span>
          ${isMyTurn ? '<button type="button" class="btn-play-card">출품 ▶</button>' : ''}
        </div>
      `;
    }).join('');

    // Bind card click
    el.querySelectorAll('.hand-card-item.can-play').forEach(item => {
      item.onclick = () => {
        const cid = item.dataset.id;
        ModernArtAudio.gavelBang();
        game.startAuction(0, cid);
        currentBidInput = 1000;
        checkTurn();
      };
    });
  }

  function renderMyGallery() {
    const p = game.players[0];
    const el = document.getElementById('my-gallery-row');
    if (p.boughtPaintings.length === 0) {
      el.innerHTML = '<span class="empty-note">낙찰받은 소장품이 없습니다.</span>';
      return;
    }

    el.innerHTML = p.boughtPaintings.map(c => {
      const artist = ModernArtEngine.ARTISTS.find(a => a.id === c.artist);
      const cumVal = game.getArtistCumulativePrice(c.artist);
      return `
        <div class="gallery-thumb" style="border: 1.5px solid ${artist.color};">
          <span style="color:${artist.color};">${artist.name}</span>
          <small>$${cumVal}k 예상</small>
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
            <span>손패 ${p.hand.length}장 · 소장품 ${p.boughtPaintings.length}점</span>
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
    if (game.isGameOver) {
      showVictoryModal();
      return;
    }

    renderAll();

    if (!game.currentAuction && game.auctioneerIndex !== 0) {
      // AI auctioneer picks card
      clearTimeout(aiTimer);
      aiTimer = setTimeout(() => {
        const curA = game.auctioneerIndex;
        const persona = AI_PERSONALITIES[(curA - 1) % AI_PERSONALITIES.length];
        const card = ModernArtAI.pickCardToAuction(game, curA, persona);
        if (card) {
          ModernArtAudio.gavelBang();
          game.startAuction(curA, card.id);
          currentBidInput = 1000;
          renderAll();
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
    titleEl.textContent = isPlayerWin ? '🏆 갤러리 경매 승리!' : `게임 종료 — [${game.winner.name}] 우승!`;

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
    closeSetupModal();
    if (window.ModernArtTutorial) {
      window.ModernArtTutorial.start();
    } else {
      startNewGame(4);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
