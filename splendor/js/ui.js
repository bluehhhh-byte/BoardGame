/**
 * Splendor Tabletop UI Controller
 * BoardGame Suite #04
 */
(function() {
  'use strict';

  let game = null;
  let gameSpeed = 600; // ms per AI turn
  let selectedGems = [];
  let aiTimer = null;

  const GEM_COLORS = {
    diamond: '#ffffff',
    sapphire: '#0284c7',
    emerald: '#16a34a',
    ruby: '#dc2626',
    onyx: '#334155',
    gold: '#eab308'
  };

  const GEM_SHORT = {
    diamond: '백',
    sapphire: '청',
    emerald: '록',
    ruby: '적',
    onyx: '흑',
    gold: '금'
  };

  const AI_PERSONALITIES = ['speed_buyer', 'card_reserver', 'engine_builder', 'noble_rusher'];

  function init() {
    bindTopbarEvents();
    bindSetupEvents();

    // Check for auto-start or tutorial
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
    const names = ['나 (플레이어)', 'AI 알렉스', 'AI 베아트리스', 'AI 찰스'].slice(0, playerCount);
    game = new SplendorEngine.SplendorGame({
      playerCount,
      playerNames: names,
      seed: Date.now()
    });

    selectedGems = [];
    renderAll();
    checkTurn();
  }

  function renderAll() {
    if (!game) return;
    renderTopBar();
    renderBank();
    renderNobles();
    renderMarket();
    renderPlayerBoard();
    renderOpponents();
    renderLog();
  }

  function renderTopBar() {
    document.getElementById('round-pill').textContent = `라운드 ${game.round}`;
    const curP = game.getCurrentPlayer();
    const ind = document.getElementById('turn-indicator');
    ind.textContent = curP.id === 0 ? '내 차례' : `${curP.name} 턴`;
    if (curP.id === 0) {
      ind.classList.add('my-turn');
    } else {
      ind.classList.remove('my-turn');
    }
  }

  function renderBank() {
    const el = document.getElementById('bank-tokens');
    el.innerHTML = SplendorEngine.GEMS.map(g => {
      const isSelected = selectedGems.includes(g);
      const selCount = selectedGems.filter(x => x === g).length;
      return `
        <button type="button" class="gem-token-btn token-${g} ${isSelected ? 'selected' : ''}" data-gem="${g}" ${game.currentPlayerIndex !== 0 ? 'disabled' : ''}>
          <span class="token-count">${game.bank[g]}</span>
          <span class="token-name">${SplendorEngine.GEM_NAMES[g].split('(')[0]}</span>
          ${selCount > 0 ? `<span class="sel-count-badge">+${selCount}</span>` : ''}
        </button>
      `;
    }).join('') + `
      <div class="gem-token-btn token-gold" title="예약 시 획득하는 황금 조커">
        <span class="token-count">${game.bank.gold}</span>
        <span class="token-name">황금</span>
      </div>
    `;

    updateTokenActionButtons();
  }

  function updateTokenActionButtons() {
    const takeBtn = document.getElementById('btn-take-tokens');
    const clearBtn = document.getElementById('btn-clear-tokens');
    const msgEl = document.getElementById('token-pick-msg');

    if (!takeBtn || !clearBtn || !msgEl) return;

    // 할 수 있는 행동이 하나도 없는 내 차례에는 '차례 넘기기' 버튼을 보여 준다
    let passBtn = document.getElementById('btn-pass-turn');
    if (!passBtn) {
      passBtn = document.createElement('button');
      passBtn.type = 'button';
      passBtn.id = 'btn-pass-turn';
      passBtn.className = 'btn-take';
      passBtn.textContent = '차례 넘기기 (할 수 있는 행동이 없어요)';
      passBtn.addEventListener('click', () => {
        if (game.currentPlayerIndex === 0 && game.canPass()) {
          game.passTurn();
          selectedGems = [];
          checkTurn();
        }
      });
      takeBtn.parentNode.appendChild(passBtn);
    }
    passBtn.style.display = (game.currentPlayerIndex === 0 && game.canPass()) ? '' : 'none';

    if (game.currentPlayerIndex !== 0) {
      msgEl.textContent = '상대 AI의 차례입니다.';
      takeBtn.disabled = true;
      clearBtn.disabled = true;
      return;
    }

    clearBtn.disabled = selectedGems.length === 0;

    if (selectedGems.length === 0) {
      msgEl.textContent = '토큰을 클릭하여 선택하세요 (서로 다른 3색 또는 4개 이상 남은 2색)';
      takeBtn.disabled = true;
    } else if (selectedGems.length === 2 && selectedGems[0] === selectedGems[1]) {
      msgEl.textContent = `[${SplendorEngine.GEM_NAMES[selectedGems[0]]}] 2개 선택됨`;
      takeBtn.disabled = !game.canTake2Same(selectedGems[0]);
    } else if ((new Set(selectedGems)).size === selectedGems.length && game.canTake3Different(selectedGems)) {
      // 서로 다른 색 선택. 은행에 3색 미만이 남았다면 남은 색만큼만 가져갈 수 있다(공식 FAQ, 엔진과 동일 조건)
      msgEl.textContent = `[${selectedGems.map(g => SplendorEngine.GEM_NAMES[g].split('(')[0]).join(', ')}] ${selectedGems.length}개 선택됨`;
      takeBtn.disabled = false;
    } else {
      msgEl.textContent = `선택 중: ${selectedGems.map(g => SplendorEngine.GEM_NAMES[g].split('(')[0]).join(', ')}`;
      takeBtn.disabled = true;
    }
  }

  function renderNobles() {
    const el = document.getElementById('nobles-row');
    el.innerHTML = game.nobles.map(n => `
      <div class="noble-tile">
        <div class="noble-vp">${n.vp}★</div>
        <div class="noble-costs">
          ${Object.entries(n.req).map(([gem, count]) => `
            <span class="noble-chip token-${gem}">${GEM_SHORT[gem]} ${count}</span>
          `).join('')}
        </div>
      </div>
    `).join('');
  }

  function renderMarket() {
    const player = game.players[0];

    [3, 2, 1].forEach(tier => {
      const deckCountEl = document.getElementById(`deck-count-${tier}`);
      if (deckCountEl) deckCountEl.textContent = `${game.decks[tier].length}장`;

      const gridEl = document.getElementById(`market-tier-${tier}`);
      gridEl.innerHTML = game.market[tier].map((card) => {
        const canBuy = game.canBuyCard(tier, card.id, false);
        const canReserve = game.canReserveCard(tier, card.id);
        const isMyTurn = game.currentPlayerIndex === 0;

        return `
          <div class="dev-card ${canBuy && isMyTurn ? 'affordable' : ''}" data-tier="${tier}" data-id="${card.id}">
            <div class="card-head">
              <span class="card-vp">${card.vp > 0 ? card.vp + '★' : ''}</span>
              <div class="card-bonus token-${card.bonus}">◆ ${GEM_SHORT[card.bonus]}</div>
            </div>
            <div class="card-cost-list">
              ${Object.entries(card.cost).map(([gem, cost]) => {
                const discount = player.bonuses[gem] || 0;
                const net = Math.max(0, cost - discount);
                return `
                  <div class="cost-pill token-${gem}">
                    <span>${GEM_SHORT[gem]} ${net}</span>
                    ${discount > 0 ? `<small>(-${discount})</small>` : ''}
                  </div>
                `;
              }).join('')}
            </div>
            <div class="card-actions-bar">
              <button type="button" class="btn-card-buy" data-tier="${tier}" data-id="${card.id}" ${(!isMyTurn || !canBuy) ? 'disabled' : ''}>구매</button>
              <button type="button" class="btn-card-res" data-tier="${tier}" data-id="${card.id}" ${(!isMyTurn || !canReserve) ? 'disabled' : ''}>예약</button>
            </div>
          </div>
        `;
      }).join('');
    });
  }

  function renderPlayerBoard() {
    const p = game.players[0];
    document.getElementById('player-vp').textContent = `${p.vp} / 15★`;
    document.getElementById('player-cards-count').textContent = `카드 ${p.cards.length}장`;

    // Tokens
    const tEl = document.getElementById('my-tokens-wrap');
    tEl.innerHTML = Object.entries(p.tokens).map(([gem, count]) => `
      <div class="my-token-badge token-${gem}">
        <span class="m-val">${count}</span>
        <span class="m-lbl">${gem === 'gold' ? '황금' : SplendorEngine.GEM_NAMES[gem].split('(')[0]}</span>
      </div>
    `).join('');

    // Bonuses
    const bEl = document.getElementById('my-bonuses-wrap');
    bEl.innerHTML = Object.entries(p.bonuses).map(([gem, count]) => `
      <div class="my-bonus-badge token-${gem}">
        <span class="m-val">${GEM_SHORT[gem]} +${count}</span>
      </div>
    `).join('');

    // Reserved Cards
    const rEl = document.getElementById('my-reserved-wrap');
    if (p.reservedCards.length === 0) {
      rEl.innerHTML = '<span class="empty-note">예약된 카드 없음 (최대 3장)</span>';
    } else {
      rEl.innerHTML = p.reservedCards.map(card => {
        const canBuy = game.canBuyCard(card.tier, card.id, true);
        const isMyTurn = game.currentPlayerIndex === 0;
        return `
          <div class="reserved-card-thumb ${canBuy && isMyTurn ? 'affordable' : ''}">
            <div class="r-top">
              <span>${card.vp > 0 ? card.vp + '★' : '0★'}</span>
              <span class="cost-pill token-${card.bonus}">◆ ${GEM_SHORT[card.bonus]}</span>
            </div>
            <div class="r-costs">
              ${Object.entries(card.cost).map(([gem, cost]) => {
                const net = Math.max(0, cost - (p.bonuses[gem] || 0));
                return `<span class="cost-pill token-${gem}">${GEM_SHORT[gem]} ${net}</span>`;
              }).join('')}
            </div>
            <button type="button" class="btn-buy-reserved" data-id="${card.id}" ${(!isMyTurn || !canBuy) ? 'disabled' : ''}>구매</button>
          </div>
        `;
      }).join('');
    }
  }

  function renderOpponents() {
    const listEl = document.getElementById('opponents-strip');
    const opponents = game.players.slice(1);

    listEl.innerHTML = opponents.map(p => {
      const isTurn = game.currentPlayerIndex === p.id;
      const totalTokens = game.getTotalTokens(p);
      return `
        <div class="opp-panel ${isTurn ? 'active-turn' : ''}">
          <div class="opp-head">
            <span class="opp-name">${p.name}</span>
            <span class="opp-vp">${p.vp}★</span>
          </div>
          <div class="opp-stats">
            <span>토큰 ${totalTokens}개 (황금 ${p.tokens.gold})</span>
            <span>카드 ${p.cards.length}장 · 예약 ${p.reservedCards.length}</span>
          </div>
          <div class="opp-bonuses-row">
            ${Object.entries(p.bonuses).map(([gem, count]) => count > 0 ? `
              <span class="opp-b-chip token-${gem}">${GEM_SHORT[gem]} +${count}</span>
            ` : '').join('')}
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

    if (game.currentPlayerIndex !== 0) {
      // AI turn
      clearTimeout(aiTimer);
      aiTimer = setTimeout(runAiTurn, gameSpeed);
    }
  }

  function runAiTurn() {
    if (game.isGameOver || game.currentPlayerIndex === 0) return;

    const curP = game.getCurrentPlayer();
    const persona = AI_PERSONALITIES[(curP.id - 1) % AI_PERSONALITIES.length];
    const action = SplendorAI.pickAction(game, persona);

    if (action) {
      SplendorAudio.cardBuy();
      SplendorAI.executeAction(game, action);
    } else {
      // 할 수 있는 행동이 없으면 차례를 넘긴다 (넘기지 않으면 같은 AI에게 영원히 차례가 돌아온다)
      game.passTurn();
    }

    checkTurn();
  }

  function showVictoryModal() {
    SplendorAudio.victory();
    const modal = document.getElementById('victory-modal');
    const titleEl = document.getElementById('victory-title');
    const tableEl = document.getElementById('victory-table');

    if (!modal) return;

    const isPlayerWin = game.winner && game.winner.id === 0;
    titleEl.textContent = isPlayerWin ? '🏆 승리를 축하합니다!' : `게임 종료 — [${game.winner.name}] 우승!`;

    tableEl.innerHTML = `
      <table class="results-table">
        <thead>
          <tr>
            <th>순위</th>
            <th>플레이어</th>
            <th>위신 점수</th>
            <th>구매 카드 수 (동점 기준)</th>
            <th>귀족 방문</th>
          </tr>
        </thead>
        <tbody>
          ${game.rankings.map((p, idx) => `
            <tr class="${p.id === 0 ? 'my-row' : ''}">
              <td>${idx + 1}위</td>
              <td><strong>${p.name}</strong></td>
              <td>${p.vp}★</td>
              <td>${p.cards.length}장</td>
              <td>${p.nobles.length}명</td>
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
      const drawer = document.getElementById('log-drawer');
      drawer.classList.toggle('open');
    });
    document.getElementById('close-log-btn').addEventListener('click', () => {
      document.getElementById('log-drawer').classList.remove('open');
    });

    document.getElementById('mute-btn').addEventListener('click', (e) => {
      const unmuted = SplendorAudio.toggleMute();
      e.target.textContent = unmuted ? '사운드 ON' : '사운드 OFF';
    });

    document.getElementById('speed-btn').addEventListener('click', (e) => {
      if (gameSpeed === 600) {
        gameSpeed = 200;
        e.target.textContent = '빠름';
      } else if (gameSpeed === 200) {
        gameSpeed = 10;
        e.target.textContent = '즉시';
      } else {
        gameSpeed = 600;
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

    // Token Bank Clicking
    document.getElementById('bank-tokens').addEventListener('click', (e) => {
      const btn = e.target.closest('.gem-token-btn');
      if (!btn || game.currentPlayerIndex !== 0) return;
      const gem = btn.dataset.gem;
      if (!gem || game.bank[gem] <= 0) return;

      SplendorAudio.tokenClink();

      if (selectedGems.length === 0) {
        selectedGems.push(gem);
      } else if (selectedGems.length === 1) {
        if (selectedGems[0] === gem) {
          if (game.bank[gem] >= 4) {
            selectedGems.push(gem);
          } else {
            const msgEl = document.getElementById('token-pick-msg');
            if (msgEl) msgEl.textContent = '⚠️ 같은 색 2개는 은행에 4개 이상 남아 있을 때만 선택할 수 있습니다.';
            return;
          }
        } else {
          selectedGems.push(gem);
        }
      } else if (selectedGems.length === 2) {
        if (selectedGems[0] !== selectedGems[1] && !selectedGems.includes(gem)) {
          selectedGems.push(gem);
        }
      }

      renderBank();
    });

    document.getElementById('btn-clear-tokens').addEventListener('click', () => {
      selectedGems = [];
      renderBank();
    });

    document.getElementById('btn-take-tokens').addEventListener('click', () => {
      if (game.currentPlayerIndex !== 0) return;
      SplendorAudio.tokenClink();

      if (selectedGems.length === 2 && selectedGems[0] === selectedGems[1]) {
        game.take2Same(selectedGems[0]);
      } else if (selectedGems.length >= 1) {
        game.take3Different(selectedGems);
      }
      selectedGems = [];
      checkTurn();
    });

    // Market Buying & Reserving
    document.getElementById('market-levels').addEventListener('click', (e) => {
      if (game.currentPlayerIndex !== 0) return;

      const buyBtn = e.target.closest('.btn-card-buy');
      if (buyBtn) {
        const tier = parseInt(buyBtn.dataset.tier, 10);
        const cardId = buyBtn.dataset.id;
        SplendorAudio.cardBuy();
        game.buyCard(tier, cardId, false);
        checkTurn();
        return;
      }

      const resBtn = e.target.closest('.btn-card-res');
      if (resBtn) {
        const tier = parseInt(resBtn.dataset.tier, 10);
        const cardId = resBtn.dataset.id;
        SplendorAudio.reserveCard();
        game.reserveCard(tier, cardId);
        checkTurn();
        return;
      }
    });

    // Reserved Cards Buying
    document.getElementById('my-reserved-wrap').addEventListener('click', (e) => {
      if (game.currentPlayerIndex !== 0) return;
      const buyBtn = e.target.closest('.btn-buy-reserved');
      if (!buyBtn) return;
      const cardId = buyBtn.dataset.id;
      const card = game.players[0].reservedCards.find(c => c.id === cardId);
      if (card) {
        SplendorAudio.cardBuy();
        game.buyCard(card.tier, card.id, true);
        checkTurn();
      }
    });
  }

  function startTutorial() {
    startNewGame(4);
    if (window.SplendorTutorial) {
      window.SplendorTutorial.start();
    }
  }

  // 튜토리얼(tutorial-sp.js)이 실제 화면·엔진 위에서 연습 판을 돌릴 수 있도록 여는 최소 훅
  window.SplendorUI = {
    getGame: () => game,
    adopt(g) {
      clearTimeout(aiTimer);
      game = g;
      selectedGems = [];
      closeSetupModal();
      const vm = document.getElementById('victory-modal');
      if (vm) vm.classList.remove('open');
      renderAll();
      checkTurn();
    },
    newGame: startNewGame,
    stopAi() { clearTimeout(aiTimer); },
    getSpeed: () => gameSpeed,
    setSpeed(ms) { gameSpeed = ms; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
