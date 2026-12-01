/**
 * Carcassonne (카르카손) Interactive Tabletop UI Controller
 * Dynamic 2D Pan Board, SVG Connected Terrain Tiles, Tile Rotation & Meeple Placement
 * Designed by Codex, Claude & Gemini; Coded by Hermes
 */
(function () {
  'use strict';

  const EnginePkg = window.CarcassonneEngine;
  const AIPkg = window.CarcassonneAI;
  const EngineClass = EnginePkg.CarcassonneEngine || EnginePkg;
  const createTileInstance = EnginePkg.createTileInstance;
  const AIClass = AIPkg.CarcassonneAI || AIPkg;

  let engine = null;
  let ais = [];
  let playSpeedMs = 600;
  let isAiThinking = false;
  let currentRotation = 0;
  let gameGen = 0; // 게임이 바뀌면 이전 게임의 AI 타이머를 무효화한다 (튜토리얼 연습 판 전환용)

  // Board pan state
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  const TILE_SIZE = 84;

  function init() {
    setupEngine();
    bindEvents();
    centerBoard();
    renderAll();
    checkTurn();
  }

  function setupEngine() {
    gameGen++;
    isAiThinking = false;
    engine = new EngineClass({ numPlayers: 4 });
    ais = [
      null, // Human (Player 0)
      new AIClass('builder'),
      new AIClass('monk_rusher'),
      new AIClass('road_master')
    ];
    currentRotation = 0;
  }

  function centerBoard() {
    const boardEl = document.getElementById('board-container');
    if (boardEl) {
      panX = Math.round(boardEl.clientWidth / 2 - TILE_SIZE / 2);
      panY = Math.round(boardEl.clientHeight / 2 - TILE_SIZE / 2);
    }
  }

  function bindEvents() {
    const boardEl = document.getElementById('board-container');
    if (boardEl) {
      boardEl.addEventListener('mousedown', (e) => {
        if (e.target.closest('.legal-spot-cell')) return;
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

      boardEl.addEventListener('touchstart', (e) => {
        if (e.target.closest('.legal-spot-cell')) return;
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
      document.getElementById('meeple-dialog')?.classList.remove('open');
      setupEngine();
      centerBoard();
      renderAll();
      checkTurn();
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
    if (remainingEl) remainingEl.textContent = `남은 타일: ${engine.tileDeck.length + (engine.currentTile ? 1 : 0)} / 72장`;

    const playersStrip = document.getElementById('players-strip');
    if (!playersStrip) return;

    let html = '';
    for (const p of engine.players) {
      const isCur = (p.id === engine.currentPlayer);
      html += `
        <div class="player-badge-card ${isCur ? 'active-turn' : ''}" style="border-left: 5px solid ${p.color};">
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
      s += `<span class="mini-meeple-dot" style="background-color: ${color};" title="보유 미플"></span>`;
    }
    return `<span class="meeple-count-label">미플 ${count}</span> ${s}`;
  }

  function renderBoard() {
    const layer = document.getElementById('board-layer');
    if (!layer) return;

    let html = '';
    for (const [key, tile] of engine.board.entries()) {
      const [x, y] = key.split(',').map(Number);
      const px = x * TILE_SIZE;
      const py = -y * TILE_SIZE;
      html += renderTileMarkup(tile, px, py);
    }

    layer.innerHTML = html;
  }

  function buildBaseTerrainSvg(tile) {
    const id = tile.typeId;
    const base = tile.baseEdges || tile.edges; // [Top, Right, Bottom, Left]
    const rot = tile.rotation || 0;
    const parts = [];

    // Meadow base with subtle texture
    parts.push('<rect x="0" y="0" width="84" height="84" fill="#278c47" />');
    parts.push('<circle cx="20" cy="64" r="3" fill="#1f7a3c" opacity="0.6" />');
    parts.push('<circle cx="66" cy="22" r="2.5" fill="#1f7a3c" opacity="0.6" />');

    // Helper for single-edge bastion path
    const bastionPaths = {
      0: 'M 0,0 L 84,0 Q 42,34 0,0 Z',
      1: 'M 84,0 L 84,84 Q 50,42 84,0 Z',
      2: 'M 0,84 L 84,84 Q 42,50 0,84 Z',
      3: 'M 0,0 L 0,84 Q 34,42 0,0 Z'
    };

    const cityFill = '#b45309';
    const cityStroke = '#fde68a';

    // 1. Roads (drawn beneath overhanging city gates where needed)
    const roadIndices = [];
    for (let i = 0; i < 4; i++) {
      if (base[i] === 'R') roadIndices.push(i);
    }

    const midPts = [
      [42, 0],
      [84, 42],
      [42, 84],
      [0, 42]
    ];

    function pushRoadPath(d) {
      parts.push(`<path d="${d}" fill="none" stroke="#44403c" stroke-width="15" stroke-linecap="butt" />`);
      parts.push(`<path d="${d}" fill="none" stroke="#f5f5f4" stroke-width="10" stroke-linecap="butt" />`);
    }

    if (roadIndices.length === 2) {
      const [a, b] = roadIndices;
      const [ax, ay] = midPts[a];
      const [bx, by] = midPts[b];
      if (Math.abs(a - b) === 2) {
        pushRoadPath(`M ${ax},${ay} L ${bx},${by}`);
      } else {
        pushRoadPath(`M ${ax},${ay} Q 42,42 ${bx},${by}`);
      }
    } else if (roadIndices.length === 1) {
      const [ax, ay] = midPts[roadIndices[0]];
      pushRoadPath(`M ${ax},${ay} L 42,42`);
    } else if (roadIndices.length >= 3) {
      for (const rIdx of roadIndices) {
        const [ax, ay] = midPts[rIdx];
        pushRoadPath(`M ${ax},${ay} L 42,42`);
      }
      // Crossroads village hub
      parts.push('<rect x="33" y="33" width="18" height="18" rx="4" fill="#78350f" stroke="#fde68a" stroke-width="2" />');
    }

    // 2. Cities (exact Carcassonne topology per tile type)
    if (id === 'C') {
      parts.push(`<rect x="0" y="0" width="84" height="84" fill="${cityFill}" />`);
    } else if (id === 'O' || id === 'P' || id === 'Q' || id === 'R') {
      // Top + Right + Left connected grand citadel
      parts.push(`<path d="M 0,0 L 84,0 L 84,84 Q 42,50 0,84 Z" fill="${cityFill}" stroke="${cityStroke}" stroke-width="2.5" />`);
    } else if (id === 'M' || id === 'N') {
      // Top + Left connected corner city
      parts.push(`<path d="M 0,0 L 84,0 Q 52,52 0,84 Z" fill="${cityFill}" stroke="${cityStroke}" stroke-width="2.5" />`);
    } else if (id === 'S' || id === 'T') {
      // Top + Right connected corner city
      parts.push(`<path d="M 0,0 L 84,0 L 84,84 Q 32,52 0,0 Z" fill="${cityFill}" stroke="${cityStroke}" stroke-width="2.5" />`);
    } else if (id === 'F') {
      // Right + Left connected bridge city
      parts.push(`<path d="M 0,0 Q 42,20 84,0 L 84,84 Q 42,64 0,84 Z" fill="${cityFill}" stroke="${cityStroke}" stroke-width="2.5" />`);
    } else if (id === 'G') {
      // Top + Bottom connected bridge city
      parts.push(`<path d="M 0,0 L 84,0 Q 64,42 84,84 L 0,84 Q 20,42 0,0 Z" fill="${cityFill}" stroke="${cityStroke}" stroke-width="2.5" />`);
    } else {
      // Separate bastions (D, E, H, I, J, K, L)
      for (let i = 0; i < 4; i++) {
        if (base[i] === 'C') {
          parts.push(`<path d="${bastionPaths[i]}" fill="${cityFill}" stroke="${cityStroke}" stroke-width="2.5" />`);
        }
      }
    }

    // 3. Monastery courtyard in center
    if (tile.monastery) {
      parts.push('<rect x="24" y="24" width="36" height="36" rx="7" fill="#a16207" stroke="#fef08a" stroke-width="2.5" />');
    }

    return `<svg class="tile-svg" viewBox="0 0 84 84" aria-hidden="true"><g transform="rotate(${rot} 42 42)">${parts.join('')}</g></svg>`;
  }

  function renderTileMarkup(tile, leftPx, topPx) {
    const svgArt = buildBaseTerrainSvg(tile);

    let monasteryBadge = tile.monastery
      ? '<span class="tile-overlay-badge" style="left:42px; top:42px; font-size:24px;">⛪</span>'
      : '';

    let pennantBadge = '';
    if (tile.pennant) {
      // Place shield slightly toward top-left of city mass so it doesn't collide with center meeple
      pennantBadge = '<span class="tile-overlay-badge" style="left:26px; top:24px; font-size:18px;">🛡️</span>';
    }

    let meepleMarker = '';
    if (tile.meeple) {
      const pColor = engine.players[tile.meeple.playerId].color;
      const posMap = {
        '-1': [42, 42],
        '0': [42, 16],
        '1': [68, 42],
        '2': [42, 68],
        '3': [16, 42]
      };
      const [mx, my] = posMap[String(tile.meeple.featureIndex)] || [42, 42];
      const roleKo = tile.meeple.role === 'knight' ? '기사(성곽)' : (tile.meeple.role === 'thief' ? '도둑(도로)' : '수도사(수도원)');
      const icon = tile.meeple.role === 'knight' ? '🏰' : (tile.meeple.role === 'thief' ? '🛣️' : '⛪');
      meepleMarker = `
        <div class="meeple-marker" style="left:${mx}px; top:${my}px; background:${pColor};" title="${engine.players[tile.meeple.playerId].name} · ${roleKo}">
          ${icon}
        </div>
      `;
    }

    return `
      <div class="board-tile type-${tile.typeId}" style="left:${leftPx}px; top:${topPx}px;" data-uid="${tile.uid}">
        ${svgArt}
        ${monasteryBadge}
        ${pennantBadge}
        ${meepleMarker}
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

    const rotatedTile = createTileInstance({
      id: engine.currentTile.typeId,
      name: engine.currentTile.name,
      edges: engine.currentTile.baseEdges,
      monastery: engine.currentTile.monastery,
      pennant: engine.currentTile.pennant
    }, currentRotation);

    previewWrap.innerHTML = renderTileMarkup(rotatedTile, 0, 0);
    if (tileNameEl) {
      tileNameEl.textContent = `${rotatedTile.name} (${currentRotation}°)`;
    }
  }

  function renderLegalPlacementHighlights() {
    const layer = document.getElementById('board-layer');
    if (!layer || engine.currentPlayer !== 0 || engine.phase !== 'place_tile' || !engine.currentTile) return;

    const rotatedTile = createTileInstance({
      id: engine.currentTile.typeId,
      name: engine.currentTile.name,
      edges: engine.currentTile.baseEdges,
      monastery: engine.currentTile.monastery,
      pennant: engine.currentTile.pennant
    }, currentRotation);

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

    for (const s of spots) {
      const px = s.x * TILE_SIZE;
      const py = -s.y * TILE_SIZE;
      const cell = document.createElement('div');
      cell.className = 'legal-spot-cell';
      cell.style.left = `${px}px`;
      cell.style.top = `${py}px`;
      cell.innerHTML = '<span>+</span>';
      cell.addEventListener('click', () => onHumanPlaceTile(s.x, s.y));
      layer.appendChild(cell);
    }
  }

  function onHumanPlaceTile(x, y) {
    if (engine.currentPlayer !== 0 || engine.phase !== 'place_tile') return;

    const res = engine.placeTile(x, y, currentRotation);
    if (!res.success) return;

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
    const edgeNames = ['상단(북)', '우측(동)', '하단(남)', '좌측(서)'];
    let html = '';

    if (tile.monastery) {
      html += `<button type="button" class="btn-meeple-opt" data-role="monk" data-idx="-1">⛪ 수도원에 수도사 (+9점 잠재)</button>`;
    }

    // Offer unoccupied city features
    const separateCityTypes = new Set(['H', 'I']);
    let offeredConnectedCity = false;
    for (let e = 0; e < 4; e++) {
      if (tile.edges[e] === 'C') {
        if (offeredConnectedCity && !separateCityTypes.has(tile.typeId)) continue;
        const existing = engine.findMeeplesOnConnectedCity(x, y, e);
        if (existing.length === 0) {
          html += `<button type="button" class="btn-meeple-opt" data-role="knight" data-idx="${e}">🏰 ${edgeNames[e]} 성곽에 기사</button>`;
          offeredConnectedCity = true;
        }
      }
    }

    // Offer unoccupied road features
    const multiRoadTypes = new Set(['L', 'W', 'X']);
    let offeredConnectedRoad = false;
    for (let e = 0; e < 4; e++) {
      if (tile.edges[e] === 'R') {
        if (offeredConnectedRoad && !multiRoadTypes.has(tile.typeId)) continue;
        const existing = engine.findMeeplesOnConnectedRoad(x, y, e);
        if (existing.length === 0) {
          html += `<button type="button" class="btn-meeple-opt" data-role="thief" data-idx="${e}">🛣️ ${edgeNames[e]} 도로에 도둑</button>`;
          offeredConnectedRoad = true;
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
      const gen = gameGen;
      setTimeout(() => {
        if (gen !== gameGen) return;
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

  function closeGameDialogs() {
    document.getElementById('meeple-dialog')?.classList.remove('open');
    document.getElementById('game-over-modal')?.classList.remove('open');
  }

  // 튜토리얼(tutorial-cr.js)이 연습 판을 올리고 내리기 위한 얇은 연결부
  window.CarcassonneUI = {
    tileSize: TILE_SIZE,
    getEngine: () => engine,
    getRotation: () => currentRotation,
    // 준비된 엔진과 AI 목록으로 판을 통째로 교체한다
    loadGame(eng, aiList) {
      gameGen++;
      isAiThinking = false;
      engine = eng;
      ais = aiList;
      currentRotation = 0;
      closeGameDialogs();
      centerBoard();
      renderAll();
      checkTurn();
    },
    // 보드 좌표 (tx, ty) 가 화면 가운데 오도록 이동 (오른쪽 +x, 위쪽 +y)
    centerOn(tx, ty, dxPx = 0, dyPx = 0) {
      centerBoard();
      panX += dxPx - Math.round(tx * TILE_SIZE);
      panY += dyPx + Math.round(ty * TILE_SIZE);
      updateBoardTransform();
    },
    // 새 일반 게임 시작
    newGame() {
      closeGameDialogs();
      setupEngine();
      centerBoard();
      renderAll();
      checkTurn();
    }
  };

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
