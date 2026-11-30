/**
 * Carcassonne Interactive Tile Map Simulator & Preview
 * Designed by Gemini, Codex, Claude
 */
(function() {
  'use strict';

  const TILE_TYPES = [
    { id: 't_city_road', city: 'top', road: 'cross', field: 'base', label: '성곽+길' },
    { id: 't_monastery', monastery: true, road: 'bottom', field: 'base', label: '수도원' },
    { id: 't_city_full', city: 'full', shield: true, label: '요새 대성곽' },
    { id: 't_road_curve', road: 'curve', field: 'base', label: '굽은 길' },
    { id: 't_city_straight', city: 'top', road: 'straight', label: '성문 대로' }
  ];

  const state = {
    rotation: 0,
    currentTileIndex: 0,
    currentRole: 'knight',
    score: 14,
    grid: Array(25).fill(null)
  };

  // Pre-seed center tile at index 12 (row 3, col 3)
  state.grid[12] = {
    city: 'top',
    road: 'cross',
    field: 'base',
    rotation: 0,
    meeple: 'knight'
  };

  function init() {
    renderMap();
    updateDockTile();
    bindEvents();
  }

  function getValidNeighbors() {
    const valid = [];
    state.grid.forEach((cell, idx) => {
      if (cell !== null) return;
      const r = Math.floor(idx / 5);
      const c = idx % 5;
      const hasNeighbor = 
        (r > 0 && state.grid[idx - 5] !== null) ||
        (r < 4 && state.grid[idx + 5] !== null) ||
        (c > 0 && state.grid[idx - 1] !== null) ||
        (c < 4 && state.grid[idx + 1] !== null);
      if (hasNeighbor) valid.push(idx);
    });
    return valid;
  }

  function renderMap() {
    const el = document.getElementById('tile-map-grid');
    const validTargets = getValidNeighbors();

    el.innerHTML = state.grid.map((cell, idx) => {
      if (cell !== null) {
        return `
          <div class="grid-cell" style="border:none;">
            <div class="world-tile" style="transform: rotate(${cell.rotation}deg);">
              <div class="tile-art-zone city-top">${cell.city ? '성곽' : ''}</div>
              <div class="tile-art-zone road-cross">${cell.road ? '길' : ''}</div>
              <div class="tile-art-zone field-base">${cell.monastery ? '⛪' : '들판'}</div>
              ${cell.meeple ? `<span style="position:absolute;top:20px;left:24px;font-size:16px;z-index:5;" title="${cell.meeple}">👤</span>` : ''}
            </div>
          </div>
        `;
      } else {
        const isValid = validTargets.includes(idx);
        return `
          <div class="grid-cell ${isValid ? 'valid-target' : ''}" data-idx="${idx}" title="${isValid ? '타일 배치 가능' : ''}">
            ${isValid ? '<span style="font-size:16px;color:#facc15;">+</span>' : ''}
          </div>
        `;
      }
    }).join('');
  }

  function updateDockTile() {
    const tile = TILE_TYPES[state.currentTileIndex];
    const el = document.getElementById('dock-tile');
    el.style.transform = `scale(1.15) rotate(${state.rotation}deg)`;
  }

  function bindEvents() {
    document.getElementById('btn-rotate-tile').addEventListener('click', () => {
      state.rotation = (state.rotation + 90) % 360;
      updateDockTile();
    });

    document.getElementById('btn-draw-tile').addEventListener('click', () => {
      state.currentTileIndex = (state.currentTileIndex + 1) % TILE_TYPES.length;
      state.rotation = 0;
      updateDockTile();
    });

    document.querySelectorAll('.meeple-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.meeple-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.currentRole = btn.dataset.role;
      });
    });

    document.getElementById('tile-map-grid').addEventListener('click', (e) => {
      const cellEl = e.target.closest('.grid-cell.valid-target');
      if (!cellEl) return;
      const idx = parseInt(cellEl.dataset.idx, 10);

      const tile = TILE_TYPES[state.currentTileIndex];
      state.grid[idx] = {
        ...tile,
        rotation: state.rotation,
        meeple: state.currentRole
      };

      state.score += 4;
      document.getElementById('carcassonne-score').textContent = `${state.score}점`;

      alert(`🏰 타일을 배치하고 [${state.currentRole}] 미플을 올렸습니다! (+4점 획득)`);

      state.currentTileIndex = (state.currentTileIndex + 1) % TILE_TYPES.length;
      state.rotation = 0;
      updateDockTile();
      renderMap();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();