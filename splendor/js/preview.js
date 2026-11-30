/**
 * Splendor Interactive Tabletop Simulator & Preview
 * Designed by Gemini, Codex, Claude
 */
(function() {
  'use strict';

  const GEMS = ['white', 'blue', 'green', 'red', 'black'];
  const GEM_NAMES = { white: '다이아', blue: '사파이어', green: '에메랄드', red: '루비', black: '오닉스' };

  const state = {
    bank: { white: 4, blue: 4, green: 4, red: 4, black: 4, gold: 5 },
    playerTokens: { white: 0, blue: 0, green: 0, red: 0, black: 0, gold: 0 },
    playerBonuses: { white: 0, blue: 0, green: 0, red: 0, black: 0 },
    score: 0,
    selectedBankGems: [],
    nobles: [
      { id: 'n1', vp: 3, req: { blue: 4, green: 4 }, visited: false },
      { id: 'n2', vp: 3, req: { red: 4, green: 4 }, visited: false },
      { id: 'n3', vp: 3, req: { white: 3, blue: 3, black: 3 }, visited: false }
    ],
    market: {
      3: [
        { id: 'c3_1', vp: 4, bonus: 'blue', cost: { white: 7 } },
        { id: 'c3_2', vp: 5, bonus: 'green', cost: { green: 7, blue: 3 } },
        { id: 'c3_3', vp: 4, bonus: 'red', cost: { green: 3, red: 6, black: 3 } }
      ],
      2: [
        { id: 'c2_1', vp: 2, bonus: 'white', cost: { red: 4, blue: 2, black: 1 } },
        { id: 'c2_2', vp: 1, bonus: 'blue', cost: { blue: 2, green: 3, black: 2 } },
        { id: 'c2_3', vp: 2, bonus: 'black', cost: { white: 4, blue: 2, green: 1 } }
      ],
      1: [
        { id: 'c1_1', vp: 0, bonus: 'green', cost: { blue: 1, red: 1, black: 1, white: 1 } },
        { id: 'c1_2', vp: 0, bonus: 'red', cost: { white: 2, blue: 1 } },
        { id: 'c1_3', vp: 0, bonus: 'white', cost: { blue: 2, green: 2 } },
        { id: 'c1_4', vp: 1, bonus: 'blue', cost: { red: 4 } }
      ]
    }
  };

  function init() {
    renderBank();
    renderNobles();
    renderMarket();
    renderPlayer();
    bindEvents();
  }

  function renderBank() {
    const el = document.getElementById('gem-bank');
    el.innerHTML = GEMS.map(g => {
      const isSelected = state.selectedBankGems.includes(g);
      const selCount = state.selectedBankGems.filter(x => x === g).length;
      return `
        <button type="button" class="gem-token-btn token-${g} ${isSelected ? 'selected' : ''}" data-gem="${g}">
          <span class="token-count">${state.bank[g]}</span>
          <span class="token-name">${GEM_NAMES[g]}</span>
          ${selCount > 0 ? `<span style="position:absolute;top:-4px;right:-4px;background:#facc15;color:#000;border-radius:50%;width:18px;height:18px;font-size:11px;display:grid;place-items:center;">+${selCount}</span>` : ''}
        </button>
      `;
    }).join('');
  }

  function renderNobles() {
    const el = document.getElementById('nobles-list');
    el.innerHTML = state.nobles.map(n => `
      <div class="noble-card ${n.visited ? 'visited' : ''}">
        <span class="noble-points">${n.vp}★</span>
        <div class="noble-reqs">
          ${Object.entries(n.req).map(([gem, count]) => `
            <span class="req-chip token-${gem}">${count} ${GEM_NAMES[gem]}</span>
          `).join('')}
        </div>
        ${n.visited ? '<span style="font-size:10px;color:#86efac;font-weight:700;">방문 완료!</span>' : ''}
      </div>
    `).join('');
  }

  function canAfford(card) {
    let neededGold = 0;
    for (const [gem, reqCost] of Object.entries(card.cost)) {
      const discountedCost = Math.max(0, reqCost - (state.playerBonuses[gem] || 0));
      const myTokens = state.playerTokens[gem] || 0;
      if (myTokens < discountedCost) {
        neededGold += (discountedCost - myTokens);
      }
    }
    return (state.playerTokens.gold || 0) >= neededGold;
  }

  function renderMarket() {
    [3, 2, 1].forEach(tier => {
      const el = document.getElementById(`market-tier-${tier}`);
      el.innerHTML = state.market[tier].map((c, idx) => {
        const affordable = canAfford(c);
        return `
          <div class="dev-card ${affordable ? 'affordable' : ''}" data-tier="${tier}" data-idx="${idx}" title="${affordable ? '클릭하여 구매 가능!' : '비용 부족'}">
            <div class="card-top-row">
              <span class="card-vp">${c.vp > 0 ? c.vp : ''}</span>
              <div class="card-bonus-icon token-${c.bonus}">◆</div>
            </div>
            <div class="card-costs">
              ${Object.entries(c.cost).map(([gem, cost]) => {
                const bonus = state.playerBonuses[gem] || 0;
                const net = Math.max(0, cost - bonus);
                return `
                  <span class="cost-dot token-${gem}">
                    ${net} ${bonus > 0 ? `<small style="font-size:8px;opacity:0.7">(-${bonus})</small>` : ''}
                  </span>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }).join('');
    });
  }

  function renderPlayer() {
    document.getElementById('player-score').textContent = state.score;

    const tEl = document.getElementById('player-tokens-row');
    tEl.innerHTML = Object.entries(state.playerTokens).map(([gem, count]) => `
      <span class="mini-chip token-${gem}">${GEM_NAMES[gem] || '황금'}: ${count}</span>
    `).join('');

    const bEl = document.getElementById('player-bonuses-row');
    bEl.innerHTML = Object.entries(state.playerBonuses).map(([gem, count]) => `
      <span class="mini-chip token-${gem}">${GEM_NAMES[gem]}: +${count}</span>
    `).join('');
  }

  function checkNobles() {
    state.nobles.forEach(n => {
      if (n.visited) return;
      let ok = true;
      for (const [gem, count] of Object.entries(n.req)) {
        if ((state.playerBonuses[gem] || 0) < count) {
          ok = false;
          break;
        }
      }
      if (ok) {
        n.visited = true;
        state.score += n.vp;
        alert(`🎉 귀족 후원 유치 성공! (+${n.vp}점)`);
      }
    });
    renderNobles();
  }

  function buyCard(tier, idx) {
    const card = state.market[tier][idx];
    if (!canAfford(card)) {
      alert('보석 토큰이 부족합니다!');
      return;
    }

    // Pay costs
    for (const [gem, reqCost] of Object.entries(card.cost)) {
      let needed = Math.max(0, reqCost - (state.playerBonuses[gem] || 0));
      const payRegular = Math.min(state.playerTokens[gem], needed);
      state.playerTokens[gem] -= payRegular;
      state.bank[gem] += payRegular;
      needed -= payRegular;

      if (needed > 0) {
        state.playerTokens.gold -= needed;
        state.bank.gold += needed;
      }
    }

    // Add bonus and score
    state.playerBonuses[card.bonus] += 1;
    state.score += card.vp;

    // Remove from market
    state.market[tier].splice(idx, 1);

    checkNobles();
    renderMarket();
    renderBank();
    renderPlayer();

    if (state.score >= 15) {
      alert(`🏆 축하합니다! 15점 달성으로 스플렌더 게임 승리 조건을 완성했습니다!`);
    }
  }

  function bindEvents() {
    document.getElementById('gem-bank').addEventListener('click', (e) => {
      const btn = e.target.closest('.gem-token-btn');
      if (!btn) return;
      const gem = btn.dataset.gem;
      if (state.bank[gem] <= 0) return;

      const sel = state.selectedBankGems;
      if (sel.length === 0) {
        sel.push(gem);
      } else if (sel.length === 1) {
        if (sel[0] === gem) {
          if (state.bank[gem] >= 4) {
            sel.push(gem);
          } else {
            alert('같은 색 토큰 2개를 가져오려면 은행에 4개 이상 남아 있어야 합니다.');
          }
        } else {
          sel.push(gem);
        }
      } else if (sel.length === 2) {
        if (sel[0] !== sel[1] && !sel.includes(gem)) {
          sel.push(gem);
        }
      }

      updateTokenSelectionUI();
    });

    document.getElementById('btn-clear-tokens').addEventListener('click', () => {
      state.selectedBankGems = [];
      updateTokenSelectionUI();
    });

    document.getElementById('btn-take-tokens').addEventListener('click', () => {
      const sel = state.selectedBankGems;
      sel.forEach(g => {
        state.bank[g] -= 1;
        state.playerTokens[g] += 1;
      });
      state.selectedBankGems = [];
      updateTokenSelectionUI();
      renderBank();
      renderPlayer();
      renderMarket();
    });

    document.querySelector('.market-levels').addEventListener('click', (e) => {
      const cardEl = e.target.closest('.dev-card');
      if (!cardEl) return;
      const tier = cardEl.dataset.tier;
      const idx = parseInt(cardEl.dataset.idx, 10);
      buyCard(tier, idx);
    });
  }

  function updateTokenSelectionUI() {
    const sel = state.selectedBankGems;
    const msgEl = document.getElementById('selected-tokens-msg');
    const takeBtn = document.getElementById('btn-take-tokens');

    renderBank();

    if (sel.length === 0) {
      msgEl.textContent = '토큰을 선택하세요 (서로 다른 3개 or 같은 색 2개)';
      takeBtn.disabled = true;
    } else if (sel.length === 2 && sel[0] === sel[1]) {
      msgEl.textContent = `선택: [${GEM_NAMES[sel[0]]}] 2개 (유효한 조합!)`;
      takeBtn.disabled = false;
    } else if (sel.length === 3 && (new Set(sel)).size === 3) {
      msgEl.textContent = `선택: [${sel.map(g => GEM_NAMES[g]).join(', ')}] 각 1개 (유효한 조합!)`;
      takeBtn.disabled = false;
    } else {
      msgEl.textContent = `선택 중: ${sel.map(g => GEM_NAMES[g]).join(', ')} (토큰을 더 고르세요)`;
      takeBtn.disabled = true;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();