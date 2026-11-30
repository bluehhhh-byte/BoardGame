/**
 * Modern Art Interactive Auction Simulator & Preview
 * Designed by Gemini, Codex, Claude
 */
(function() {
  'use strict';

  const ARTISTS = [
    { id: 'karl', name: 'Karl Gitter', sales: 4, values: [30, 20] },
    { id: 'yoko', name: 'Yoko', sales: 3, values: [20, 30] },
    { id: 'lite', name: 'Lite Metal', sales: 2, values: [10, 0] },
    { id: 'christin', name: 'Christin P', sales: 1, values: [0, 10] },
    { id: 'krypto', name: 'Krypto', sales: 0, values: [0, 0] }
  ];

  const state = {
    money: 100000,
    galleryItems: [
      { artist: 'Karl Gitter', price: 50 },
      { artist: 'Yoko', price: 50 },
      { artist: 'Karl Gitter', price: 50 }
    ],
    currentBid: 14000,
    currentLeader: 'AI 찰스',
    myBidInput: 15000,
    currentMode: 'open'
  };

  const MODE_NAMES = {
    open: '공개 경매 (Open)',
    once: '일주 경매 (Once-around)',
    sealed: '비공개 일괄 경매 (Sealed)',
    fixed: '고정가 경매 (Fixed Price)',
    double: '더블 경매 (Double)'
  };

  function init() {
    renderArtists();
    updateAuctionDisplay();
    updateGallerySummary();
    bindEvents();
  }

  function renderArtists() {
    const el = document.getElementById('artists-board');
    el.innerHTML = ARTISTS.map((a, idx) => `
      <div class="artist-col ${idx === 0 ? 'leader' : ''}">
        <span class="artist-col-name">${a.name}</span>
        <span class="artist-sales-badge">출품 ${a.sales}회</span>
        <div class="price-history-row">
          ${a.values.map(v => `<span class="price-chip">$${v}k</span>`).join('')}
        </div>
      </div>
    `).join('');
  }

  function updateAuctionDisplay() {
    document.getElementById('current-bid-display').textContent = 
      `현재 최고 입찰: $${state.currentBid.toLocaleString()} (${state.currentLeader})`;
    document.getElementById('my-bid-input').textContent = `$${state.myBidInput.toLocaleString()}`;
    document.getElementById('auction-mode-badge').textContent = MODE_NAMES[state.currentMode];
    document.getElementById('my-money').textContent = `$${state.money.toLocaleString()}`;
  }

  function updateGallerySummary() {
    const totalExpected = state.galleryItems.reduce((acc, cur) => acc + cur.price, 0);
    document.getElementById('my-gallery-count').textContent = 
      `${state.galleryItems.length}점 ($${totalExpected}k 예상)`;
  }

  function bindEvents() {
    document.getElementById('btn-bid-up').addEventListener('click', () => {
      state.myBidInput += 1000;
      updateAuctionDisplay();
    });

    document.getElementById('btn-bid-down').addEventListener('click', () => {
      if (state.myBidInput > state.currentBid + 1000) {
        state.myBidInput -= 1000;
        updateAuctionDisplay();
      }
    });

    document.getElementById('btn-submit-bid').addEventListener('click', () => {
      if (state.myBidInput <= state.currentBid) {
        alert('현재 최고 입찰액보다 높아야 합니다.');
        return;
      }
      if (state.myBidInput > state.money) {
        alert('보유 현금이 부족합니다.');
        return;
      }

      state.currentBid = state.myBidInput;
      state.currentLeader = '나 (플레이어)';
      state.myBidInput = state.currentBid + 1000;
      updateAuctionDisplay();
      alert(`🔨 $${state.currentBid.toLocaleString()} 입찰 완료! 현재 1위 입찰자입니다.`);
    });

    document.getElementById('btn-pass-bid').addEventListener('click', () => {
      alert('이번 호가에 패스했습니다. 상대 AI들이 경합합니다.');
      state.currentBid += 2000;
      state.currentLeader = 'AI 베아트리스';
      state.myBidInput = state.currentBid + 1000;
      updateAuctionDisplay();
    });

    document.getElementById('btn-hammer-drop').addEventListener('click', () => {
      alert(`봉! 봉! 봉! 최종 $${state.currentBid.toLocaleString()}에 [${state.currentLeader}]에게 낙찰되었습니다!`);
      if (state.currentLeader.includes('나')) {
        state.money -= state.currentBid;
        state.galleryItems.push({ artist: 'Karl Gitter', price: 60 });
        ARTISTS[0].sales += 1;
      }
      state.currentBid = 10000;
      state.currentLeader = '은행';
      state.myBidInput = 11000;
      renderArtists();
      updateAuctionDisplay();
      updateGallerySummary();
    });

    document.querySelectorAll('.mode-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.currentMode = btn.dataset.mode;
        updateAuctionDisplay();
      });
    });

    document.getElementById('btn-settle-round').addEventListener('click', () => {
      let revenue = 0;
      state.galleryItems.forEach(item => {
        revenue += item.price * 1000;
      });
      state.money += revenue;
      state.galleryItems = [];
      alert(`🏛️ 라운드 정산 완료! 미술관 매각 대금으로 +$${revenue.toLocaleString()}을 획득했습니다.`);
      updateAuctionDisplay();
      updateGallerySummary();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();