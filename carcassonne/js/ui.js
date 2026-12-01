/**
 * Carcassonne (카르카손) Interactive Tabletop UI Controller
 * Dynamic 2D Pan/Zoom Board, Tile Rotation, Meeple Placement, Visual Tile Rendering
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 */
(function () {
  'use strict';

  let engine = null;
  let ais = [];
  let playSpeedMs = 600;
  let isAiThinking = false;
  let currentRotation = 0;

  // Board pan/zoom state
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  const TILE_SIZE = 72;

  function init() {
    setupEngine();
    bindEvents();
    centerBoard();
    renderAll();
    checkTurn();
  }

  function setupEngine() {
    engine = new CarcassonneEngine({ numPlayers: 4 });
    ais = [
      null, // Human (Player 0)
      new CarcassonneAI('builder'),
      new CarcassonneAI('monk_rusher'),
      new CarcassonneAI('road_master')
    ];
    currentRotation = 0;
  }

  function centerBoard() {
    const boardEl = document.getElementById('board-container');
    if (boardEl) {
      panX = boardEl.clientWidth / 2 - TILE_SIZE / 2;
      panY = boardEl.clientHeight / 2 - TILE_SIZE / 2;
    }
  }

  function bindEvents() {
    const boardEl = document.getElementById('board-container');
    if (boardEl) {
      boardEl.addEventListener('mousedown', (e) => {
        if (e.target.closest('.board-tile') || e.target.closest('.legal-spot-cell')) return;
        isDragging = true;
        dragStartX = e.clientX - panX;
        dragStartY = e.clientY - panY;
      });
      window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        panX = e.clientX - dragStartX;
        panY = e.clientY - dragStartY;
        updateBoardTransform();
      });
      window.addEventListener('mouseup', () => { isDragging = false; });

      // Touch drag
      boardEl.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
          isDragging = true;
          dragStartX = e.touches[0].clientX - panX;
          dragStartY = e.touches[0].clientY - panY;
        }
      }, { passive: true });
      window.addEventListener('touchmove', (e) => {
        if (!isDragging || e.touches.length !== 1) return;
        panX = e.touches[0].clientX - dragStartX;
        panY = e.touches[0].clientY - dragStartY;
        updateBoardTransform();
      }, { passive: true });
      window.addEventListener('touchend', () => { isDragging = false; });
    }

    document.getElementById('rotate-tile-btn')?.addEventListener('click', () => {
      currentRotation = (currentRotation + 90) % 360;
      CarcassonneAudio.playTileRotate();
      renderCurrentTilePreview();
      renderLegalPlacementHighlights();
    });

    document.getElementById('recenter-btn')?.addEventListener('click', () => {
      centerBoard();
      updateBoardTransform();
    });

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
      const muted = CarcassonneAudio.toggleMute();
      document.getElementById('mute-btn').textContent = muted ? '사운드 OFF' : '사운드 ON';
    });

    document.getElementById('rules-btn')?.addEventListener('click', () => {
      document.getElementById('rules-modal')?.classList.add('open');
    });
    document.getElementById('close-rules-btn')?.addEventListener('click', () => {
      document.getElementById('rules-modal')?.classList.remove('open');
    });

    document.getElementById('setup-btn')?.addEventListener('click', () => {
      if (confirm('새 게임을 시작하시겠습니까?')) {
        setupEngine();
        centerBoard();
        renderAll();
        checkTurn();
      }
    });

    document.getElementById('new-game-modal-btn')?.addEventListener('click', () => {
      document.getElementById('game-over-modal')?.classList.remove('open');
      setupEngine();
      centerBoard();
      renderAll();
      checkTurn();
    });
  }

  function updateBoardTransform() {
    const layer = document.getElementById('board-layer');
    if (layer) {
      layer.style.transform = `translate(${panX}px, ${panY}px)`;
    }
  }

  function renderAll() {
    updateBoardTransform();
    renderScoreboard();
    renderBoard();
    renderCurrentTilePreview();
    renderLegalPlacementHighlights();
  }

  function renderScoreboard() {
    const remainingEl = document.getElementById('remaining-tiles-count');
    if (remainingEl) remainingEl.textContent = `${engine.tileDeck.length + (engine.currentTile ? 1 : 0)} / 72장`;

    const playersStrip = document.getElementById('players-strip');
    if (!playersStrip) return;

    let html = '';
    for (const p of engine.players) {
      const isCur = (p.id === engine.currentPlayer);
      html += `
        <div class="player-badge-card ${isCur ? 'active-turn' : ''}" style="border-left: 4px solid ${p.color};">
          <div class="player-name-row">
            <span class="p-name">${p.name}</span>
            <span class="p-score">${p.score}점</span>
          </div>
          <div class="p-meeples-row">
            ${renderMeeplesDisplay(p.meeples, p.color)}
          </div>
        </div>
      `;
    }
    playersStrip.innerHTML = html;
  }

  function renderMeeplesDisplay(count, color) {
    let s = '';
    for (let i = 0; i < count; i++) {
      s += `<span class="mini-meeple-dot" style="background-color: ${color};" title="미플 1개"></span>`;
    }
    return `<span class="meeple-count-label">미플 ${count}개:</span> ${s}`;
  }

  function renderBoard() {
    const layer = document.getElementById('board-layer');
    if (!layer) return;

    // Render placed tiles
    let html = '';
    for (const [key, tile] of engine.board.entries()) {
      const [x, y] = key.split(',').map(Number);
      const px = x * TILE_SIZE;
      const py = -y * TILE_SIZE; // invert Y for standard Cartesian coordinates
      html += renderTileMarkup(tile, px, py, false);
    }

    layer.innerHTML = html;
  }

  function renderTileMarkup(tile, leftPx, topPx, isPreview = false) {
    // Generate mini SVG tile depiction
    const edges = tile.edges; // [Top, Right, Bottom, Left]
    let meepleMarker = '';
    if (tile.meeple) {
      const pColor = engine.players[tile.meeple.playerId].color;
      meepleMarker = `
        <div class="meeple-marker" style="background:${pColor};" title="${tile.meeple.role}">
          ${tile.meeple.role === 'knight' ? '🏰' : (tile.meeple.role === 'thief' ? '🛣️' : '⛪')}
        </div>
      `;
    }

    let pennantIcon = tile.pennant ? '<span class="tile-pennant-badge">🛡️</span>' : '';
    let monasteryIcon = tile.monastery ? '<span class="tile-monastery-icon">⛪</span>' : '';

    return `
      <div class="board-tile type-${tile.typeId}" style="left:${leftPx}px; top:${topPx}px;" data-uid="${tile.uid}">
        <div class="tile-edge edge-top edge-${edges[0]}"></div>
        <div class="tile-edge edge-right edge-${edges[1]}"></div>
        <div class="tile-edge edge-bottom edge-${edges[2]}"></div>
        <div class="tile-edge edge-left edge-${edges[3]}"></div>
        <div class="tile-inner-art">
          ${monasteryIcon}
          ${pennantIcon}
          ${meepleMarker}
        </div>
      </div>
    `;
  }

  function renderCurrentTilePreview() {
    const previewWrap = document.getElementById('drawn-tile-preview');
    const tileNameEl = document.getElementById('drawn-tile-name');
    if (!previewWrap) return;

    if (!engine.currentTile) {
      previewWrap.innerHTML = '<div class="no-tile-hint">타일 소진</div>';
      if (tileNameEl) tileNameEl.textContent = '게임 종료';
      return;
    }

    const rotatedTile = CarcassonneEngine.createTileInstance({
      id: engine.currentTile.typeId,
      name: engine.currentTile.name,
      edges: engine.currentTile.baseEdges,
      monastery: engine.currentTile.monastery,
      pennant: engine.currentTile.pennant
    }, currentRotation);

    previewWrap.innerHTML = renderTileMarkup(rotatedTile, 0, 0, true);
    if (tileNameEl) {
      tileNameEl.textContent = `${rotatedTile.name} (${currentRotation}°)`;
    }
  }

  function renderLegalPlacementHighlights() {
    const layer = document.getElementById('board-layer');
    if (!layer || engine.currentPlayer !== 0 || engine.phase !== 'place_tile' || !engine.currentTile) return;

    const rotatedTile = CarcassonneEngine.createTileInstance({
      id: engine.currentTile.typeId,
      name: engine.currentTile.name,
      edges: engine.currentTile.baseEdges,
      monastery: engine.currentTile.monastery,
      pennant: engine.currentTile.pennant
    }, currentRotation);

    // Get all legal spots with current rotation
    const spots = [];
    const checked = new Set();
    for (const key of engine.board.keys()) {
      const [bx, by] = key.split(',').map(Number);
      const adj = [[bx, by + 1], [bx + 1, by], [bx, by - 1], [bx - 1, by]];
      for (const [x, y] of adj) {
        const spotKey = `${x},${y}`;
        if (engine.board.has(spotKey) || checked.has(spotKey)) continue;
        checked.add(spotKey);
        if (engine.canPlaceTileAt(x, y, rotatedTile)) {
          spots.push({ x, y });
        }
      }
    }

    // Append highlight cells
    for (const s of spots) {
      const px = s.x * TILE_SIZE;
      const py = -s.y * TILE_SIZE;
      const cell = document.createElement('div');
      cell.className = 'legal-spot-cell';
      cell.style.left = `${px}px`;
      cell.style.top = `${py}px`;
      cell.innerHTML = `<span>+</span>`;
      cell.addEventListener('click', () => onHumanPlaceTile(s.x, s.y));
      layer.appendChild(cell);
    }
  }

  function onHumanPlaceTile(x, y) {
    if (engine.currentPlayer !== 0 || engine.phase !== 'place_tile') return;

    const res = engine.placeTile(x, y, currentRotation);
    if (!res.success) {
      alert(res.reason);
      return;
    }

    CarcassonneAudio.playTilePlace();
    currentRotation = 0;
    renderAll();

    if (engine.phase === 'place_meeple') {
      promptHumanMeeplePlacement();
    } else {
      checkTurn();
    }
  }

  function promptHumanMeeplePlacement() {
    const dialog = document.getElementById('meeple-dialog');
    const { x, y, tile } = engine.lastPlacedPos;
    if (!dialog) return;

    const optionsWrap = document.getElementById('meeple-options-wrap');
    let html = '';

    // Check Monk option
    if (tile.monastery) {
      html += `<button type="button" class="btn-meeple-opt" data-role="monk" data-idx="-1">⛪ 수도사 배치 (+9점 잠재)</button>`;
    }

    // Check City option
    for (let e = 0; e < 4; e++) {
      if (tile.edges[e] === 'C') {
        const existing = engine.findMeeplesOnConnectedCity(x, y, e);
        if (existing.length === 0) {
          const edgeNames = ['상단', '우측', '하단', '좌측'];
          html += `<button type="button" class="btn-meeple-opt" data-role="knight" data-idx="${e}">🏰 ${edgeNames[e]} 성곽에 기사 배치</button>`;
          break; // offer once per connected component
        }
      }
    }

    // Check Road option
    for (let e = 0; e < 4; e++) {
      if (tile.edges[e] === 'R') {
        const existing = engine.findMeeplesOnConnectedRoad(x, y, e);
        if (existing.length === 0) {
          const edgeNames = ['상단', '우측', '하단', '좌측'];
          html += `<button type="button" class="btn-meeple-opt" data-role="thief" data-idx="${e}">🛣️ ${edgeNames[e]} 도로에 도둑 배치</button>`;
          break;
        }
      }
    }

    html += `<button type="button" class="btn-meeple-opt btn-skip" data-role="skip">미플 아끼기 (배치 안 함)</button>`;
    optionsWrap.innerHTML = html;

    optionsWrap.querySelectorAll('.btn-meeple-opt').forEach(btn => {
      btn.addEventListener('click', () => {
        const role = btn.dataset.role;
        const idx = parseInt(btn.dataset.idx, 10);
        dialog.classList.remove('open');

        if (role === 'skip') {
          engine.placeMeeple(null);
        } else {
          engine.placeMeeple(role, idx);
          CarcassonneAudio.playMeeplePlace();
        }

        renderAll();
        checkTurn();
      });
    });

    dialog.classList.add('open');
  }

  function checkTurn() {
    if (engine.phase === 'game_over') {
      showGameOverModal();
      return;
    }

    if (engine.currentPlayer !== 0 && !isAiThinking) {
      isAiThinking = true;
      setTimeout(() => {
        aiStep(engine.currentPlayer);
      }, playSpeedMs);
    }
  }

  function aiStep(playerId) {
    if (engine.phase === 'game_over') {
      isAiThinking = false;
      showGameOverModal();
      return;
    }

    const ai = ais[playerId];
    const spot = ai.chooseTilePlacement(engine, playerId);

    if (spot) {
      engine.placeTile(spot.x, spot.y, spot.rotation);
      CarcassonneAudio.playTilePlace();

      if (engine.phase === 'place_meeple') {
        const meepleDecision = ai.chooseMeeplePlacement(engine, playerId, spot.x, spot.y);
        if (meepleDecision) {
          engine.placeMeeple(meepleDecision.role, meepleDecision.featureIndex);
          CarcassonneAudio.playMeeplePlace();
        } else {
          engine.placeMeeple(null);
        }
      }
    } else {
      engine.drawNextTile();
    }

    renderAll();
    isAiThinking = false;

    if (engine.phase === 'game_over') {
      showGameOverModal();
    } else {
      checkTurn();
    }
  }

  function showGameOverModal() {
    const modal = document.getElementById('game-over-modal');
    const title = document.getElementById('game-over-title');
    const body = document.getElementById('game-over-body');
    if (!modal) return;

    CarcassonneAudio.playVictory();
    title.textContent = `🏆 카르카손 게임 종료! 1위: ${engine.winner.name}`;

    const sorted = engine.players.slice().sort((a, b) => b.score - a.score);
    body.innerHTML = `
      <div class="ranking-table-wrap">
        <table class="ranking-table">
          <thead>
            <tr>
              <th>순위</th>
              <th>플레이어</th>
              <th>최종 점수</th>
            </tr>
          </thead>
          <tbody>
            ${sorted.map((p, idx) => `
              <tr class="${idx === 0 ? 'winner-row' : ''}">
                <td>${idx + 1}위 ${idx === 0 ? '👑' : ''}</td>
                <td><span class="color-dot" style="background:${p.color};"></span> ${p.name}</td>
                <td><strong>${p.score}점</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="game-over-logs">
        <h5>최종 경기 기록</h5>
        <ul>
          ${engine.logs.slice(-6).map(l => `<li>${l}</li>`).join('')}
        </ul>
      </div>
    `;

    modal.classList.add('open');
  }

  window.addEventListener('DOMContentLoaded', init);
})();
