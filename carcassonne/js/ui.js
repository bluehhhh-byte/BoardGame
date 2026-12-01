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
  let autoPan = true; // 놓을 칸·상대가 둔 타일이 화면 밖이면 보드를 자동으로 옮긴다 (튜토리얼 연습 중엔 끈다)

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

    document.getElementById('rotate-tile-btn')?.addEventListener('click', rotateTile);

    // 키보드: R = 타일 회전
    document.addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'r' || e.key === 'R') rotateTile();
    });

    // 좁은 화면: 다른 게임 링크 접기/펼치기
    document.getElementById('more-games-btn')?.addEventListener('click', () => {
      const nav = document.getElementById('suite-nav');
      const btn = document.getElementById('more-games-btn');
      if (!nav) return;
      const open = nav.classList.toggle('open');
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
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

  // ---------- 타일 그림: 엔진이 알려 주는 '같은 도로/같은 성곽' 그룹 그대로 그린다 ----------
  const MID = [[42, 0], [84, 42], [42, 84], [0, 42]]; // 위, 오른쪽, 아래, 왼쪽 변의 가운데

  function rotPt(x, y, k) {
    for (let i = 0; i < k; i++) { const nx = 84 - y; y = x; x = nx; }
    return [x, y];
  }

  function shapePath(segs, k) {
    return segs.map(sg => {
      if (sg[0] === 'Z') return 'Z';
      const pts = [];
      for (let i = 1; i < sg.length; i += 2) {
        const [x, y] = rotPt(sg[i], sg[i + 1], k);
        pts.push(`${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`);
      }
      return sg[0] + ' ' + pts.join(' ');
    }).join(' ');
  }

  // 기본 도형 (위쪽 기준)과 회전 횟수 k
  const SHAPE_CAP = [['M', 0, 0], ['L', 84, 0], ['Q', 42, 34, 0, 0], ['Z']];
  const SHAPE_CORNER = [['M', 0, 0], ['L', 84, 0], ['Q', 52, 52, 0, 84], ['Z']]; // 위+왼쪽
  const SHAPE_BAND = [['M', 0, 0], ['L', 84, 0], ['Q', 64, 42, 84, 84], ['L', 0, 84], ['Q', 20, 42, 0, 0], ['Z']]; // 위+아래
  const SHAPE_THREE = [['M', 0, 0], ['L', 84, 0], ['L', 84, 84], ['Q', 42, 50, 0, 84], ['Z']]; // 아래만 빠짐

  function cityPath(edges) {
    const n = edges.length;
    if (n === 4) return 'M 0,0 L 84,0 L 84,84 L 0,84 Z';
    if (n === 1) return shapePath(SHAPE_CAP, edges[0]);
    if (n === 2) {
      if (Math.abs(edges[1] - edges[0]) === 2) return shapePath(SHAPE_BAND, edges[0] === 0 ? 0 : 1);
      let first = edges[0];
      for (let f = 0; f < 4; f++) { if (edges.includes(f) && edges.includes((f + 1) % 4)) { first = f; break; } }
      return shapePath(SHAPE_CORNER, (first - 3 + 4) % 4);
    }
    let missing = 0;
    for (let e = 0; e < 4; e++) if (!edges.includes(e)) missing = e;
    return shapePath(SHAPE_THREE, (missing - 2 + 4) % 4);
  }

  function roadPath(edges) {
    if (edges.length === 1) {
      const [x, y] = MID[edges[0]];
      return `M ${x},${y} L 42,42`;
    }
    const [a, b] = edges;
    const [ax, ay] = MID[a];
    const [bx, by] = MID[b];
    return Math.abs(a - b) === 2 ? `M ${ax},${ay} L ${bx},${by}` : `M ${ax},${ay} Q 42,42 ${bx},${by}`;
  }

  // 아이콘/미플을 놓을 자리 (타일 좌표 0~84)
  function cityAnchor(edges, pull) {
    if (edges.length === 4) return [42, 42];
    let sx = 0;
    let sy = 0;
    edges.forEach(e => { sx += MID[e][0]; sy += MID[e][1]; });
    const ax = sx / edges.length;
    const ay = sy / edges.length;
    return [42 + (ax - 42) * pull, 42 + (ay - 42) * pull];
  }

  function roadAnchor(edges) {
    if (edges.length === 1) {
      const [x, y] = MID[edges[0]];
      return [(x + 42) / 2, (y + 42) / 2];
    }
    const [a, b] = edges;
    const [ax, ay] = MID[a];
    const [bx, by] = MID[b];
    if (Math.abs(a - b) === 2) return [42, 42];
    return [0.25 * ax + 21 + 0.25 * bx, 0.25 * ay + 21 + 0.25 * by];
  }

  function buildBaseTerrainSvg(tile) {
    const parts = [];
    const cityFill = '#b45309';
    const cityStroke = '#fde68a';

    // 들판
    parts.push('<rect x="0" y="0" width="84" height="84" fill="#278c47" />');
    parts.push('<circle cx="20" cy="64" r="3" fill="#1f7a3c" opacity="0.6" />');
    parts.push('<circle cx="66" cy="22" r="2.5" fill="#1f7a3c" opacity="0.6" />');

    // 도로 (성곽보다 먼저 깔아 성문 아래로 들어가게)
    for (const g of tile.roads) {
      const d = roadPath(g);
      parts.push(`<path d="${d}" fill="none" stroke="#44403c" stroke-width="15" stroke-linecap="butt" />`);
      parts.push(`<path d="${d}" fill="none" stroke="#f5f5f4" stroke-width="10" stroke-linecap="butt" />`);
    }
    // 삼거리·사거리: 마을(교차점)
    if (tile.roads.length >= 3) {
      parts.push('<rect x="33" y="33" width="18" height="18" rx="4" fill="#78350f" stroke="#fde68a" stroke-width="2" />');
    }

    // 성곽 (그룹마다 하나의 덩어리)
    for (const g of tile.cities) {
      parts.push(`<path d="${cityPath(g)}" fill="${cityFill}" stroke="${cityStroke}" stroke-width="2.5" stroke-linejoin="round" />`);
    }

    // 수도원 안뜰
    if (tile.monastery) {
      parts.push('<rect x="24" y="24" width="36" height="36" rx="7" fill="#a16207" stroke="#fef08a" stroke-width="2.5" />');
    }

    return `<svg class="tile-svg" viewBox="0 0 84 84" aria-hidden="true">${parts.join('')}</svg>`;
  }

  function meepleSpot(tile) {
    const m = tile.meeple;
    if (!m) return [42, 42];
    if (m.role === 'monk') return [42, 42];
    if (m.role === 'knight') {
      const g = tile.cities.find(gr => gr.includes(m.featureIndex));
      return g ? cityAnchor(g, 0.4) : [42, 42];
    }
    const g = tile.roads.find(gr => gr.includes(m.featureIndex));
    return g ? roadAnchor(g) : [42, 42];
  }

  function renderTileMarkup(tile, leftPx, topPx) {
    const svgArt = buildBaseTerrainSvg(tile);

    const monasteryBadge = tile.monastery
      ? '<span class="tile-overlay-badge" style="left:42px; top:42px; font-size:24px;">⛪</span>'
      : '';

    let pennantBadge = '';
    if (tile.pennant && tile.cities.length > 0) {
      const [px, py] = cityAnchor(tile.cities[0], 0.8);
      pennantBadge = `<span class="tile-overlay-badge" style="left:${Math.round(px)}px; top:${Math.round(py)}px; font-size:18px;">🛡️</span>`;
    }

    let meepleMarker = '';
    if (tile.meeple) {
      const pColor = engine.players[tile.meeple.playerId].color;
      const [mx, my] = meepleSpot(tile);
      const roleKo = tile.meeple.role === 'knight' ? '기사(성곽)' : (tile.meeple.role === 'thief' ? '도둑(도로)' : '수도사(수도원)');
      const icon = tile.meeple.role === 'knight' ? '🏰' : (tile.meeple.role === 'thief' ? '🛣️' : '⛪');
      meepleMarker = `
        <div class="meeple-marker" style="left:${Math.round(mx)}px; top:${Math.round(my)}px; background:${pColor};" title="${engine.players[tile.meeple.playerId].name} · ${roleKo}">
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

    const rotatedTile = createTileInstance(engine.currentTile, currentRotation);
    previewWrap.innerHTML = renderTileMarkup(rotatedTile, 0, 0);
    if (tileNameEl) {
      tileNameEl.textContent = `${rotatedTile.name} (${currentRotation}°)`;
    }
  }

  function setPlacementHint(text, tone) {
    const el = document.getElementById('placement-hint');
    if (!el) return;
    el.textContent = text;
    el.className = 'placement-hint' + (tone ? ' ' + tone : '');
  }

  function clearLegalHighlights() {
    document.querySelectorAll('#board-layer .legal-spot-cell').forEach(n => n.remove());
  }

  // 지금 방향으로 놓을 수 있는 칸만 다시 그린다. 이전에 그린 칸은 항상 먼저 지운다.
  function renderLegalPlacementHighlights() {
    clearLegalHighlights();
    const layer = document.getElementById('board-layer');
    if (!layer) return [];

    if (!engine.currentTile || engine.phase === 'game_over') { setPlacementHint(''); return []; }
    if (engine.currentPlayer !== 0) {
      setPlacementHint(`${engine.players[engine.currentPlayer].name}이(가) 두는 중…`);
      return [];
    }
    if (engine.phase !== 'place_tile') { setPlacementHint(''); return []; }

    const spots = engine.getLegalSpots(engine.currentTile, currentRotation);

    for (const sp of spots) {
      const cell = document.createElement('div');
      cell.className = 'legal-spot-cell';
      cell.style.left = `${sp.x * TILE_SIZE}px`;
      cell.style.top = `${-sp.y * TILE_SIZE}px`;
      cell.setAttribute('role', 'button');
      cell.setAttribute('tabindex', '0');
      cell.setAttribute('aria-label', `타일 놓기: 좌표 ${sp.x}, ${sp.y}`);
      cell.innerHTML = '<span>+</span>';
      cell.addEventListener('click', () => onHumanPlaceTile(sp.x, sp.y));
      cell.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onHumanPlaceTile(sp.x, sp.y); }
      });
      layer.appendChild(cell);
    }

    if (spots.length > 0) {
      setPlacementHint(`놓을 수 있는 칸 ${spots.length}곳 · 노란 + 칸을 눌러 놓으세요`, 'ok');
      if (autoPan) focusSpotsIfHidden(spots);
    } else {
      const total = engine.getLegalPlacements(engine.currentTile).length;
      setPlacementHint(`이 방향으론 놓을 칸이 없어요 · ↻ 회전해 보세요 (다른 방향 ${total}곳)`, 'warn');
    }
    return spots;
  }

  // ---------- 보드 시야: 놓을 칸이 화면 밖이면 자동으로 보이는 곳으로 옮긴다 ----------
  function visibleArea() {
    const el = document.getElementById('board-container');
    let w = el ? el.clientWidth : 0;
    let h = el ? el.clientHeight : 0;
    const dock = document.querySelector('.current-tile-dock');
    if (dock && window.innerWidth <= 640) h -= dock.offsetHeight + 14; // 좁은 화면에선 도크가 아래를 덮는다
    return { w, h };
  }

  function panToShow(cells, margin = 24) {
    if (!cells || cells.length === 0) return;
    const area = visibleArea();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    cells.forEach(c => {
      const px = c.x * TILE_SIZE;
      const py = -c.y * TILE_SIZE;
      minX = Math.min(minX, px); maxX = Math.max(maxX, px + TILE_SIZE);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py + TILE_SIZE);
    });
    let nx = panX;
    let ny = panY;
    const left = minX + panX;
    const right = maxX + panX;
    const top = minY + panY;
    const bottom = maxY + panY;
    if (right - left > area.w - 2 * margin) nx = Math.round(area.w / 2 - (minX + maxX) / 2);
    else if (left < margin) nx += margin - left;
    else if (right > area.w - margin) nx -= right - (area.w - margin);
    if (bottom - top > area.h - 2 * margin) ny = Math.round(area.h / 2 - (minY + maxY) / 2);
    else if (top < margin) ny += margin - top;
    else if (bottom > area.h - margin) ny -= bottom - (area.h - margin);
    if (nx !== panX || ny !== panY) {
      panX = nx;
      panY = ny;
      updateBoardTransform();
    }
  }

  function focusSpotsIfHidden(spots) {
    const area = visibleArea();
    const anyVisible = spots.some(sp => {
      const l = sp.x * TILE_SIZE + panX;
      const tp = -sp.y * TILE_SIZE + panY;
      return l >= 0 && tp >= 0 && l + TILE_SIZE <= area.w && tp + TILE_SIZE <= area.h;
    });
    if (!anyVisible) panToShow(spots.slice(0, 4));
  }

  function rotateTile() {
    if (engine.currentPlayer !== 0 || engine.phase !== 'place_tile' || !engine.currentTile) return;
    currentRotation = (currentRotation + 90) % 360;
    CarcassonneAudio.playTileRotate();
    renderCurrentTilePreview();
    renderLegalPlacementHighlights();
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

  const EDGE_KO = ['상단', '우측', '하단', '좌측'];

  function describeEdges(edges) {
    return edges.map(e => EDGE_KO[e]).join('·');
  }

  function promptHumanMeeplePlacement() {
    const dialog = document.getElementById('meeple-dialog');
    const { x, y } = engine.lastPlacedPos;
    if (!dialog) return;

    const optionsWrap = document.getElementById('meeple-options-wrap');
    let html = '';

    for (const o of engine.getMeepleOptions(x, y)) {
      if (o.role === 'monk') {
        html += `<button type="button" class="btn-meeple-opt" data-role="monk" data-idx="-1">⛪ 수도원에 수도사 (+9점 잠재)</button>`;
      } else if (o.role === 'knight') {
        html += `<button type="button" class="btn-meeple-opt" data-role="knight" data-idx="${o.featureIndex}">🏰 ${describeEdges(o.edges)} 성곽에 기사</button>`;
      } else {
        html += `<button type="button" class="btn-meeple-opt" data-role="thief" data-idx="${o.featureIndex}">🛣️ ${describeEdges(o.edges)} 도로에 도둑</button>`;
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
    if (autoPan && engine.lastPlacedPos) panToShow([engine.lastPlacedPos]);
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
    setAutoPan(flag) { autoPan = Boolean(flag); },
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
