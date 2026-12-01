/**
 * Tichu (티츄) Interactive Tabletop UI Controller
 * 4-Player Tabletop Layout, Multi-Select Hand, Passing Phase, Trick Arena
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 */
(function () {
  'use strict';

  const EnginePkg = window.TichuEngine;
  const AIPkg = window.TichuAI;
  const EngineClass = EnginePkg.TichuEngine || EnginePkg;
  const SPECIALS = EnginePkg.SPECIALS || { DOG: 'dog', MAHJONG: 'mahjong', PHOENIX: 'phoenix', DRAGON: 'dragon' };
  const evaluateCombo = EnginePkg.evaluateCombo;
  const canBeatCombo = EnginePkg.canBeatCombo;
  const AIClass = AIPkg.TichuAI || AIPkg;

  let engine = null;
  let ais = [];
  let selectedCards = new Set(); // set of card IDs
  let passSelection = { toLeft: null, toPartner: null, toRight: null };
  let playSpeedMs = 600;
  let isAiThinking = false;
  let statusNotice = '';
  let aiTimer = null;     // 예약된 AI 차례 타이머 (튜토리얼이 취소할 수 있게 보관)
  let aiPaused = false;   // true면 AI가 멈춘다 (튜토리얼 안내용)
  let wishChoice = 14;    // 참새 소원 숫자 (기본 A)

  const SUIT_ICONS = {
    jade: '🟢',
    sword: '⚔️',
    pagoda: '🏯',
    star: '⭐'
  };

  const SUIT_KO = {
    jade: '옥',
    sword: '검',
    pagoda: '탑',
    star: '별'
  };

  const SPECIAL_ICONS = {
    dog: '🐕',
    mahjong: '🀄',
    phoenix: '🪶',
    dragon: '🐲'
  };

  const SPECIAL_KO = {
    dog: '개',
    mahjong: '1·참새',
    phoenix: '봉황',
    dragon: '용'
  };

  function init() {
    setupEngine();
    bindEvents();
    renderAll();
    checkTurn();
  }

  function setupEngine() {
    engine = new EngineClass({ targetScore: 1000 });
    ais = [
      null, // Human South (Player 0)
      new AIClass('bomber'),     // East (Player 1)
      new AIClass('tactician'),  // Partner North (Player 2)
      new AIClass('controller')  // West (Player 3)
    ];
    statusNotice = '';
    engine.startRound();
  }

  function ensureStatusBanner() {
    let el = document.getElementById('south-status-banner');
    if (!el) {
      const strip = document.querySelector('.south-control-strip');
      if (strip && strip.parentNode) {
        el = document.createElement('div');
        el.id = 'south-status-banner';
        el.className = 'south-status-banner';
        strip.parentNode.insertBefore(el, strip);
      }
    }
    return el;
  }

  function bindEvents() {
    document.getElementById('play-btn')?.addEventListener('click', onHumanPlay);
    document.getElementById('pass-btn')?.addEventListener('click', onHumanPass);
    document.getElementById('grand-tichu-btn')?.addEventListener('click', onHumanGrandTichu);
    document.getElementById('small-tichu-btn')?.addEventListener('click', onHumanSmallTichu);
    document.getElementById('deal-all-btn')?.addEventListener('click', onHumanDealAll);
    document.getElementById('confirm-pass-btn')?.addEventListener('click', onHumanConfirmPass);

    document.getElementById('speed-btn')?.addEventListener('click', () => {
      const btn = document.getElementById('speed-btn');
      if (playSpeedMs === 600) {
        playSpeedMs = 250;
        btn.textContent = '빠름';
      } else if (playSpeedMs === 250) {
        playSpeedMs = 50;
        btn.textContent = '즉시';
      } else {
        playSpeedMs = 600;
        btn.textContent = '보통';
      }
    });

    document.getElementById('mute-btn')?.addEventListener('click', () => {
      const muted = TichuAudio.toggleMute();
      document.getElementById('mute-btn').textContent = muted ? '사운드 OFF' : '사운드 ON';
    });

    document.getElementById('rules-btn')?.addEventListener('click', () => {
      document.getElementById('rules-modal')?.classList.add('open');
    });
    document.getElementById('close-rules-btn')?.addEventListener('click', () => {
      document.getElementById('rules-modal')?.classList.remove('open');
    });

    document.getElementById('next-round-btn')?.addEventListener('click', () => {
      document.getElementById('round-modal')?.classList.remove('open');
      if (engine.isMatchOver) {
        setupEngine();
      } else {
        engine.resetRoundState();
        engine.startRound();
      }
      passSelection = { toLeft: null, toPartner: null, toRight: null };
      selectedCards.clear();
      statusNotice = '';
      renderAll();
      checkTurn();
    });

    document.getElementById('setup-btn')?.addEventListener('click', () => {
      setupEngine();
      passSelection = { toLeft: null, toPartner: null, toRight: null };
      selectedCards.clear();
      renderAll();
      checkTurn();
    });
  }

  function renderAll() {
    renderScoreboard();
    renderOpponents();
    renderTrickArena();
    renderMyHand();
    renderActionBar();
    renderPassDialog();
    renderWishStatus();
  }

  function renderScoreboard() {
    const roundPill = document.getElementById('round-pill');
    if (roundPill) roundPill.textContent = `라운드 ${engine.roundNumber} (목표: 1,000점)`;

    const scoreT0 = document.getElementById('team0-score-val');
    const scoreT1 = document.getElementById('team1-score-val');
    if (scoreT0) scoreT0.textContent = `${engine.teamScores[0]}점`;
    if (scoreT1) scoreT1.textContent = `${engine.teamScores[1]}점`;

    const turnIndicator = document.getElementById('turn-indicator');
    if (turnIndicator) {
      if (engine.phase === 'deal8') {
        turnIndicator.textContent = '첫 8장 확인 · 그랜드 티츄 선언';
      } else if (engine.phase === 'pass') {
        turnIndicator.textContent = '3장 카드 비밀 교환';
      } else {
        const cur = engine.currentPlayer;
        turnIndicator.textContent = cur === 0 ? '내 차례!' : `${engine.players[cur].name} 차례`;
      }
    }
  }

  function renderOpponents() {
    const positions = { north: 2, east: 1, west: 3 };
    for (const [pos, pId] of Object.entries(positions)) {
      const cardEl = document.getElementById(`opp-${pos}-cards`);
      const badgeEl = document.getElementById(`opp-${pos}-badge`);
      const countEl = document.getElementById(`opp-${pos}-count`);
      const nameEl = document.getElementById(`opp-${pos}-name`);

      if (nameEl) nameEl.textContent = engine.players[pId].name;
      if (countEl) countEl.textContent = `${engine.hands[pId].length}장`;

      if (badgeEl) {
        if (engine.grandTichuCalls[pId]) {
          badgeEl.innerHTML = '<span class="tichu-badge-grand">⚡ 그랜드 티츄</span>';
        } else if (engine.smallTichuCalls[pId]) {
          badgeEl.innerHTML = '<span class="tichu-badge-small">✨ 스몰 티츄</span>';
        } else if (engine.finishOrder.includes(pId)) {
          const rank = engine.finishOrder.indexOf(pId) + 1;
          badgeEl.innerHTML = `<span class="tichu-badge-finish">${rank}위 완주</span>`;
        } else {
          badgeEl.innerHTML = '';
        }
      }

      if (cardEl) {
        const count = engine.hands[pId].length;
        let html = '';
        for (let i = 0; i < Math.min(count, 14); i++) {
          html += `<span class="mini-card-back" style="transform: rotate(${(i - count / 2) * 2}deg);"></span>`;
        }
        cardEl.innerHTML = html;
      }
    }
  }

  function renderTrickArena() {
    const trickArea = document.getElementById('trick-cards-wrap');
    const comboDesc = document.getElementById('current-combo-desc');
    if (!trickArea) return;

    if (!engine.topCombo || engine.currentTrick.length === 0) {
      trickArea.innerHTML = '<div class="empty-trick-hint">바닥이 비어 있습니다 — 선 플레이어가 원하는 족보를 냅니다</div>';
      if (comboDesc) comboDesc.textContent = '현재 바닥: 비어 있음 (자유 선공)';
      return;
    }

    if (comboDesc) {
      comboDesc.textContent = `현재 바닥: ${engine.formatComboDesc(engine.topCombo)}`;
    }

    const latestPlay = engine.currentTrick[engine.currentTrick.length - 1];
    let html = `<div class="played-combo-cluster"><div class="cluster-player-tag">${engine.players[latestPlay.playerId].name}</div><div class="cards-fan-cluster">`;

    for (const c of latestPlay.cards) {
      html += renderCardMarkup(c, false, false);
    }
    html += '</div></div>';
    trickArea.innerHTML = html;
  }

  function renderMyHand() {
    const handWrap = document.getElementById('my-cards-row');
    if (!handWrap) return;

    const hand = engine.hands[0];
    let html = '';

    for (const c of hand) {
      const isSelected = selectedCards.has(c.id);
      html += renderCardMarkup(c, true, isSelected);
    }

    handWrap.innerHTML = html;

    handWrap.querySelectorAll('.tc-card').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.id;
        if (selectedCards.has(id)) {
          selectedCards.delete(id);
        } else {
          selectedCards.add(id);
        }
        statusNotice = '';
        renderMyHand();
        renderActionBar();
      });
    });
  }

  function renderCardMarkup(c, isInteractive = false, isSelected = false) {
    const rankNames = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
    let rankDisplay = c.special ? (SPECIAL_KO[c.special] || c.name) : (rankNames[c.rank] || String(c.rank));
    let subLabel = c.special ? (SPECIAL_KO[c.special] || '') : `${SUIT_KO[c.suit] || ''}${rankDisplay}`;
    let icon = c.suit ? (SUIT_ICONS[c.suit] || '') : (SPECIAL_ICONS[c.special] || '');
    let suitClass = c.suit || c.special || 'neutral';

    let pointBadge = '';
    if (c.points !== 0) {
      pointBadge = `<span class="card-point-tag ${c.points > 0 ? 'pos' : 'neg'}">${c.points > 0 ? '+' : ''}${c.points}</span>`;
    }

    const interactiveCls = isInteractive ? 'interactive' : '';
    const selectedCls = isSelected ? 'selected' : '';

    return `
      <div class="tc-card tc-card-${suitClass} ${interactiveCls} ${selectedCls}" data-id="${c.id}" title="${c.name}">
        <div class="tc-card-top">
          <span class="tc-card-rank">${rankDisplay}</span>
          <span class="tc-card-icon">${icon}</span>
        </div>
        <div class="tc-card-center">
          <span class="tc-card-center-icon">${icon}</span>
        </div>
        <div class="tc-card-bottom">
          ${pointBadge}
          <span class="tc-card-rank-sub">${subLabel}</span>
        </div>
      </div>
    `;
  }

  function renderActionBar() {
    const playBtn = document.getElementById('play-btn');
    const passBtn = document.getElementById('pass-btn');
    const grandBtn = document.getElementById('grand-tichu-btn');
    const smallBtn = document.getElementById('small-tichu-btn');
    const dealAllBtn = document.getElementById('deal-all-btn');
    const statusEl = ensureStatusBanner();

    if (engine.phase === 'deal8') {
      if (statusEl) statusEl.textContent = '첫 8장 손패를 확인하세요! 강력하다면 그랜드 티츄(+200점)를 선언하거나 나머지 6장을 받으세요.';
      if (grandBtn) grandBtn.style.display = 'inline-flex';
      if (dealAllBtn) dealAllBtn.style.display = 'inline-flex';
      if (smallBtn) smallBtn.style.display = 'none';
      if (playBtn) playBtn.style.display = 'none';
      if (passBtn) passBtn.style.display = 'none';
      return;
    }

    if (dealAllBtn) dealAllBtn.style.display = 'none';
    if (grandBtn) grandBtn.style.display = 'none';

    if (engine.phase === 'pass') {
      if (statusEl) statusEl.textContent = '카드 3장을 교환할 대상을 선택 중입니다.';
      if (smallBtn) smallBtn.style.display = 'inline-flex';
      if (playBtn) playBtn.style.display = 'none';
      if (passBtn) passBtn.style.display = 'none';
      return;
    }

    if (smallBtn) {
      smallBtn.style.display = (engine.hands[0].length === 14 && !engine.smallTichuCalls[0] && !engine.grandTichuCalls[0]) ? 'inline-flex' : 'none';
    }

    const isMyTurn = (engine.currentPlayer === 0);
    const chosenCards = Array.from(selectedCards).map(id => engine.hands[0].find(c => c.id === id)).filter(Boolean);
    const combo = chosenCards.length > 0 && evaluateCombo ? evaluateCombo(chosenCards, engine.topCombo) : null;
    const isBomb = combo && (combo.type === 'bomb_4' || combo.type === 'bomb_flush');
    const legalNow = combo && (!engine.topCombo || canBeatCombo(engine.topCombo, combo));

    if (statusEl) {
      if (statusNotice) {
        statusEl.textContent = statusNotice;
      } else if (chosenCards.length > 0) {
        if (!combo) {
          statusEl.textContent = `⚠️ 선택한 ${chosenCards.length}장은 유효한 티츄 족보가 아닙니다.`;
        } else if (!legalNow) {
          statusEl.textContent = `⚠️ [${engine.formatComboDesc(combo)}] — 현재 바닥의 족보보다 낮거나 개수가 다릅니다.`;
        } else {
          statusEl.textContent = `✅ 출전 가능: ${engine.formatComboDesc(combo)}`;
        }
      } else {
        statusEl.textContent = isMyTurn ? '내 차례입니다 — 낼 카드를 클릭해 선택하세요.' : `${engine.players[engine.currentPlayer].name}의 플레이를 기다리는 중...`;
      }
    }

    if (playBtn) {
      playBtn.style.display = 'inline-flex';
      playBtn.disabled = !(chosenCards.length > 0 && legalNow && (isMyTurn || isBomb));
    }

    if (passBtn) {
      passBtn.style.display = 'inline-flex';
      passBtn.disabled = !isMyTurn || (engine.topCombo === null);
    }
  }

  function renderPassDialog() {
    const modal = document.getElementById('pass-modal');
    if (!modal) return;

    if (engine.phase === 'pass' && !engine.cardsPassedComplete) {
      modal.classList.add('open');
      const hand = engine.hands[0];

      ['left', 'partner', 'right'].forEach(target => {
        const select = document.getElementById(`pass-select-${target}`);
        if (!select) return;
        const curVal = passSelection[`to${capitalize(target)}`];
        select.innerHTML = '<option value="">카드를 선택하세요</option>' + hand.map(c => `
          <option value="${c.id}" ${curVal === c.id ? 'selected' : ''}>${c.name}${c.points !== 0 ? ` (${c.points > 0 ? `+${c.points}점` : `${c.points}점`})` : ''}</option>
        `).join('');

        select.onchange = () => {
          passSelection[`to${capitalize(target)}`] = select.value;
        };
      });
    } else {
      modal.classList.remove('open');
    }
  }

  function capitalize(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function renderWishStatus() {
    const wishEl = document.getElementById('active-wish-chip');
    if (!wishEl) return;
    if (engine.activeWish && !engine.wishFulfilled) {
      const rankNames = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
      const r = rankNames[engine.activeWish] || engine.activeWish;
      wishEl.innerHTML = `🀄 활성 소원: <strong>숫자 ${r}</strong> (보유 시 의무 출전!)`;
      wishEl.style.display = 'inline-flex';
    } else {
      wishEl.style.display = 'none';
    }
  }

  function onHumanGrandTichu() {
    engine.callGrandTichu(0, true);
    TichuAudio.playTichuCall();
    onHumanDealAll();
  }

  function onHumanDealAll() {
    for (let i = 1; i < 4; i++) {
      const call = ais[i].decideGrandTichu(engine.hands[i]);
      engine.callGrandTichu(i, call);
    }
    engine.dealRemainingCards();
    // Auto-select smart default pass cards so the player can confirm quickly or customize
    const h = engine.hands[0].slice().sort((a, b) => a.rank - b.rank);
    if (h.length >= 3) {
      passSelection = {
        toLeft: h[0].id,
        toRight: h[1].id,
        toPartner: h[h.length - 1].id
      };
    }
    renderAll();
  }

  function onHumanSmallTichu() {
    engine.callSmallTichu(0);
    TichuAudio.playTichuCall();
    renderAll();
  }

  function onHumanConfirmPass() {
    const { toLeft, toPartner, toRight } = passSelection;
    const guideEl = document.querySelector('.pass-modal-guide');
    if (!toLeft || !toPartner || !toRight) {
      if (guideEl) guideEl.innerHTML = '<strong style="color:#fca5a5;">⚠️ 왼쪽 상대, 파트너, 오른쪽 상대에게 보낼 3장의 카드를 모두 선택해 주세요.</strong>';
      return;
    }
    if (new Set([toLeft, toPartner, toRight]).size !== 3) {
      if (guideEl) guideEl.innerHTML = '<strong style="color:#fca5a5;">⚠️ 서로 다른 3장의 카드를 선택해야 합니다! (중복 선택 불가)</strong>';
      return;
    }

    for (let i = 1; i < 4; i++) {
      const partnerCalled = engine.grandTichuCalls[(i + 2) % 4];
      const pObj = ais[i].choosePassCards(engine.hands[i], partnerCalled);
      engine.setPassCards(i, pObj);
    }

    engine.setPassCards(0, { toLeft, toPartner, toRight });
    TichuAudio.playPass();

    renderAll();
    checkTurn();
  }

  function onHumanPlay() {
    const cardIds = Array.from(selectedCards);
    const hand = engine.hands[0];
    const cards = cardIds.map(id => hand.find(c => c.id === id)).filter(Boolean);

    let wishRank = null;
    if (cards.some(c => c.special === SPECIALS.MAHJONG)) {
      // Pick strategic default wish (14 = Ace) without blocking webview if prompt unavailable
      wishRank = wishChoice;
    }

    const res = engine.play(0, cardIds, wishRank);
    if (!res.success) {
      statusNotice = `⚠️ 낼 수 없습니다: ${res.reason}`;
      renderActionBar();
      return;
    }

    selectedCards.clear();
    statusNotice = wishRank ? `🀄 참새 소원 [${{ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[wishRank] || wishRank}]이(가) 선언되었습니다!` : '';
    TichuAudio.playCardSnap();

    renderAll();
    if (res.roundEnded) {
      showRoundEndModal();
    } else {
      checkTurn();
    }
  }

  function onHumanPass() {
    const res = engine.play(0, []);
    if (!res.success) {
      statusNotice = `⚠️ 패스 불가: ${res.reason}`;
      renderActionBar();
      return;
    }

    selectedCards.clear();
    statusNotice = '';
    TichuAudio.playPass();

    renderAll();
    checkTurn();
  }

  function checkTurn() {
    if (engine.phase !== 'play' || isAiThinking || aiPaused) return;

    if (engine.finishOrder.length >= 3 || engine.phase === 'round_end') {
      showRoundEndModal();
      return;
    }

    const cur = engine.currentPlayer;
    if (cur !== 0) {
      isAiThinking = true;
      aiTimer = setTimeout(() => {
        aiTimer = null;
        aiStep(cur);
      }, playSpeedMs);
    }
  }

  function aiStep(playerId) {
    if (engine.phase !== 'play') {
      isAiThinking = false;
      return;
    }

    const ai = ais[playerId];
    const action = ai.chooseAction(engine, playerId);
    const res = engine.play(playerId, action.cardIds, action.wishRank);

    if (res.success) {
      if (action.cardIds.length > 0) {
        TichuAudio.playCardSnap();
      } else {
        TichuAudio.playPass();
      }
    } else {
      if (engine.topCombo !== null) {
        engine.play(playerId, []);
        TichuAudio.playPass();
      } else {
        const wishCard = engine.hands[playerId].find(c => c.rank === engine.activeWish && c.special === null);
        const playCard = wishCard || engine.hands[playerId].find(c => c.special !== SPECIALS.DOG) || engine.hands[playerId][0];
        engine.play(playerId, [playCard.id]);
        TichuAudio.playCardSnap();
      }
    }

    renderAll();
    isAiThinking = false;

    if (engine.phase === 'round_end' || engine.finishOrder.length >= 3) {
      showRoundEndModal();
    } else {
      checkTurn();
    }
  }

  function showRoundEndModal() {
    const modal = document.getElementById('round-modal');
    const title = document.getElementById('round-modal-title');
    const body = document.getElementById('round-modal-body');
    const nextBtn = document.getElementById('next-round-btn');
    if (!modal) return;

    if (engine.isMatchOver) {
      title.textContent = `🏆 매치 최종 승리: 팀 ${engine.winnerTeam === 0 ? '남북 (나 & 파트너)' : '동서'}!`;
      nextBtn.textContent = '새 매치 시작';
      TichuAudio.playMatchWin();
    } else {
      title.textContent = `🎉 라운드 ${engine.roundNumber} 종료`;
      nextBtn.textContent = '다음 라운드 시작';
      TichuAudio.playTrickCollect();
    }

    body.innerHTML = `
      <div class="round-summary-grid">
        <div class="score-summary-box team0">
          <h4>팀 남북 (나 &amp; 파트너)</h4>
          <div class="big-score">${engine.teamScores[0]}점</div>
        </div>
        <div class="score-summary-box team1">
          <h4>팀 동서 (상대 팀)</h4>
          <div class="big-score">${engine.teamScores[1]}점</div>
        </div>
      </div>
      <div class="recent-logs-list">
        <h5>최근 경기 기록</h5>
        <ul>
          ${engine.logs.slice(-8).map(l => `<li>${l}</li>`).join('')}
        </ul>
      </div>
    `;

    modal.classList.add('open');
  }

  // 튜토리얼(tutorial-tc.js)이 같은 화면 위에서 연습 판을 돌릴 수 있도록 여는 최소한의 통로
  function resetTransient() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    isAiThinking = false;
    selectedCards.clear();
    statusNotice = '';
    passSelection = { toLeft: null, toPartner: null, toRight: null };
    ['round-modal', 'pass-modal'].forEach(id => document.getElementById(id)?.classList.remove('open'));
  }

  window.TichuUI = {
    getEngine: () => engine,
    // 엔진과 AI 목록을 통째로 바꿔 끼우고 화면을 다시 그린다 (예약된 AI 차례는 취소)
    swap(newEngine, newAis) {
      resetTransient();
      engine = newEngine;
      ais = newAis;
      renderAll();
      checkTurn();
    },
    // 새 매치로 되돌린다 (튜토리얼 종료 시)
    reset() {
      resetTransient();
      aiPaused = false;
      wishChoice = 14;
      setupEngine();
      renderAll();
      checkTurn();
    },
    clearSelection() { selectedCards.clear(); renderMyHand(); renderActionBar(); },
    setNotice(msg) { statusNotice = msg || ''; renderActionBar(); },
    setPassSelection(sel) { passSelection = Object.assign({ toLeft: null, toPartner: null, toRight: null }, sel); renderPassDialog(); },
    setSpeed(ms) { playSpeedMs = ms; },
    getSpeed: () => playSpeedMs,
    setWish(rank) { wishChoice = rank; },
    setAiPaused(flag) { aiPaused = !!flag; if (!aiPaused) checkTurn(); },
    inProgress: () => engine.phase !== 'round_end' && (engine.phase !== 'deal8' || engine.roundNumber > 1 || engine.teamScores[0] + engine.teamScores[1] > 0)
  };

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
