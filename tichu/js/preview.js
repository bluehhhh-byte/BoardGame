/**
 * Tichu Interactive Arena Simulator & Preview
 * Designed by Gemini, Codex, Claude
 */
(function() {
  'use strict';

  const SUIT_ICONS = { jade: '옥(玉)', sword: '검(劍)', pagoda: '탑(塔)', star: '성(星)' };

  const state = {
    teamScore: 350,
    oppScore: 280,
    currentTrickCards: [
      { num: '龍', suit: 'special', isSpecial: true, label: '용 (Dragon)' }
    ],
    selectedCards: [],
    hand: [
      { id: 'c1', num: '2', suit: 'jade', val: 2 },
      { id: 'c2', num: '5', suit: 'sword', val: 5 },
      { id: 'c3', num: '5', suit: 'pagoda', val: 5 },
      { id: 'c4', num: '8', suit: 'star', val: 8 },
      { id: 'c5', num: '10', suit: 'sword', val: 10 },
      { id: 'c6', num: 'J', suit: 'pagoda', val: 11 },
      { id: 'c7', num: 'Q', suit: 'jade', val: 12 },
      { id: 'c8', num: 'K', suit: 'star', val: 13 },
      { id: 'c9', num: 'A', suit: 'sword', val: 14 },
      { id: 'c10', num: 'A', suit: 'jade', val: 14 },
      { id: 'c11', num: 'A', suit: 'pagoda', val: 14 },
      { id: 'c12', num: 'A', suit: 'star', val: 14 }, // A Bomb!
      { id: 'c13', num: '鳳', suit: 'special', val: 0.5, isSpecial: true, label: '봉황' },
      { id: 'c14', num: '雀', suit: 'special', val: 1, isSpecial: true, label: '참새(1)' }
    ]
  };

  function init() {
    renderTrickField();
    renderHand();
    bindEvents();
  }

  function renderTrickField() {
    const el = document.getElementById('trick-cards-display');
    el.innerHTML = state.currentTrickCards.map(c => `
      <div class="tichu-card ${c.isSpecial ? 'special' : `suit-${c.suit}`}" style="transform:none;cursor:default;">
        <span class="card-num">${c.num}</span>
        <span class="card-suit">${c.label || SUIT_ICONS[c.suit]}</span>
      </div>
    `).join('');
  }

  function renderHand() {
    const el = document.getElementById('my-hand');
    el.innerHTML = state.hand.map(c => {
      const isSel = state.selectedCards.includes(c.id);
      return `
        <div class="tichu-card ${c.isSpecial ? 'special' : `suit-${c.suit}`} ${isSel ? 'selected' : ''}" data-id="${c.id}">
          <span class="card-num">${c.num}</span>
          <span class="card-suit">${c.label || SUIT_ICONS[c.suit]}</span>
        </div>
      `;
    }).join('');
  }

  function evaluateSelectedCombo() {
    const sel = state.hand.filter(c => state.selectedCards.includes(c.id));
    const hintEl = document.getElementById('combo-hint');
    const playBtn = document.getElementById('btn-play-combo');

    if (sel.length === 0) {
      hintEl.textContent = '카드를 선택하여 조합을 만드세요';
      playBtn.disabled = true;
      return;
    }

    // Check Bomb (4 of a kind)
    if (sel.length === 4 && sel.every(c => c.val === sel[0].val)) {
      hintEl.innerHTML = `💥 <strong>[${sel[0].num} 포카드 폭탄(Bomb)!]</strong> 모든 패를 압도합니다!`;
      playBtn.disabled = false;
      return;
    }

    // Single
    if (sel.length === 1) {
      hintEl.textContent = `단일패: [${sel[0].num}]`;
      playBtn.disabled = false;
      return;
    }

    // Pair
    if (sel.length === 2 && (sel[0].val === sel[1].val || sel.some(c => c.num === '鳳'))) {
      hintEl.textContent = `페어(원페어): [${sel[0].num} ${sel[1].num}]`;
      playBtn.disabled = false;
      return;
    }

    // Triple
    if (sel.length === 3 && sel.filter(c => c.val === sel[0].val).length >= 2) {
      hintEl.textContent = `트리플: [${sel[0].num}] 3장`;
      playBtn.disabled = false;
      return;
    }

    hintEl.textContent = `선택 카드 ${sel.length}장 (조합 구성 중)`;
    playBtn.disabled = false;
  }

  function bindEvents() {
    document.getElementById('my-hand').addEventListener('click', (e) => {
      const cardEl = e.target.closest('.tichu-card');
      if (!cardEl) return;
      const cid = cardEl.dataset.id;
      if (state.selectedCards.includes(cid)) {
        state.selectedCards = state.selectedCards.filter(x => x !== cid);
      } else {
        state.selectedCards.push(cid);
      }
      renderHand();
      evaluateSelectedCombo();
    });

    document.getElementById('btn-play-combo').addEventListener('click', () => {
      const selCards = state.hand.filter(c => state.selectedCards.includes(c.id));
      state.currentTrickCards = [...selCards];
      state.hand = state.hand.filter(c => !state.selectedCards.includes(c.id));
      state.selectedCards = [];

      document.getElementById('current-trick-owner').textContent = '마지막 제출: 남쪽 (나)';
      renderTrickField();
      renderHand();
      evaluateSelectedCombo();

      if (selCards.length === 4 && selCards.every(c => c.val === selCards[0].val)) {
        alert('💥 콰아아앙! A 포카드 폭탄을 투하하여 트릭을 완전히 장악했습니다!');
      } else {
        alert(`🎴 카드를 제출했습니다. 상대 및 파트너가 대응합니다.`);
      }

      if (state.hand.length === 0) {
        alert('🏆 [1등 탈출 성공!] 손패를 모두 털어냈습니다! 원투 승리를 향해 파트너를 응원하세요!');
      }
    });

    document.getElementById('btn-pass-trick').addEventListener('click', () => {
      alert('이번 턴을 패스했습니다.');
    });

    document.getElementById('btn-call-tichu').addEventListener('click', () => {
      alert('🔥 "스몰 티츄!"를 선언했습니다! 1등으로 탈출 시 +100점, 실패 시 -100점의 패널티가 적용됩니다.');
      document.getElementById('btn-call-tichu').disabled = true;
      document.getElementById('btn-call-tichu').style.opacity = '0.5';
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();