/* 아줄 화면: 사람(좌석 0) vs AI 1~3명. 엔진 AzulEngine, AI AzulAI(없으면 간단한 대체 AI), 소리 AzulAudio(있으면). */
(function () {
  'use strict';
  const E = window.AzulEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_DELAY = reduced ? 250 : 520, AI_FLASH = reduced ? 150 : 420;
  const NAMES = ['나', '로사', '마누엘', '이사벨'];
  const COLOR_KO = E.COLOR_NAMES;

  let game = null, players = 2, sel = null, busy = false, token = 0;
  const sfx = (n) => { try { window.AzulAudio && window.AzulAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  // ---- 이미지가 있으면 사용(없어도 색 타일로 동작) ----
  function probe(src, onok) { const im = new Image(); im.onload = onok; im.src = src; }
  probe('assets/tile-0.webp', () => $('app').classList.add('imgs'));
  probe('assets/board-bg.webp', () => document.body.classList.add('has-bg'));
  let factoryImg = false; probe('assets/factory.webp', () => { factoryImg = true; render(); });

  function tileEl(color, tag) {
    const el = document.createElement(tag || 'span');
    if (color === 'F') { el.className = 'tile marker'; el.textContent = '1'; el.setAttribute('aria-label', '시작 마커'); }
    else { el.className = 'tile c' + color; el.setAttribute('aria-label', COLOR_KO[color]); }
    if (tag === 'button') el.type = 'button';
    return el;
  }

  function fallbackChoose(g) {
    const ms = g.legalMoves();
    const notFloor = ms.filter((m) => m.line !== 'floor');
    const pool = notFloor.length ? notFloor : ms;
    return pool[Math.floor(Math.random() * pool.length)];
  }
  let aiOverride = null; // 튜토리얼용: (game) => move | null
  let aiWeights = null;   // 전략 연구소에서 학습한 가중치(없으면 기본 AI)
  const aiChoose = (g) => { const o = aiOverride && aiOverride(g); if (o) return o; return window.AzulAI && window.AzulAI.choose ? window.AzulAI.choose(g, Math.random, aiWeights) : fallbackChoose(g); };
  const V = () => (game && game.variants) || {};
  // 벽 칸의 색: 자유 벽이면 실제로 놓인 색, 아니면 고정 무늬
  const cellColor = (P, r, c) => (V().freeWall ? P.wallColor[r][c] : E.wallColor(r, c));

  // ---- 렌더 ----
  function render() {
    if (!game) return;
    const myTurn = !game.isOver && game.current === 0 && !busy;
    $('round-label').textContent = `라운드 ${game.round}`;

    // 상대
    const opps = $('opps'); opps.innerHTML = '';
    for (let i = 1; i < players; i++) {
      const P = game.players[i];
      const box = document.createElement('div');
      box.className = 'opp' + (game.current === i && !game.isOver ? ' turn' : '');
      const lines = document.createElement('div'); lines.className = 'mini lines-mini'; lines.setAttribute('aria-hidden', 'true');
      for (let r = 0; r < 5; r++) for (let k = 0; k < 5; k++) {
        const c = document.createElement('i'); const L = P.lines[r];
        if (k < 4 - r) c.style.background = 'transparent';
        else if (k >= 5 - L.count && L.color >= 0) c.style.background = `var(--c${L.color})`;
        else c.style.background = 'rgba(255,255,255,.13)';
        lines.appendChild(c);
      }
      const wall = document.createElement('div'); wall.className = 'mini'; wall.setAttribute('aria-hidden', 'true');
      for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
        const cell = document.createElement('i');
        if (P.wall[r][c]) cell.style.background = `var(--c${cellColor(P, r, c)})`;
        wall.appendChild(cell);
      }
      const info = document.createElement('div'); info.className = 'opp-info';
      info.innerHTML = `<span class="opp-name">${NAMES[i]}${P.hasMarker ? ' ①' : ''}</span><span class="opp-score">${P.score}</span>${P.reserve >= 0 ? `<i class="opp-res" style="background:var(--c${P.reserve})" title="예비 타일"></i>` : ''}${P.floor.length ? `<span class="opp-floor">바닥 ${P.floor.length}</span>` : ''}`;
      const minis = document.createElement('div'); minis.className = 'opp-minis'; minis.append(lines, wall);
      box.setAttribute('aria-label', `${NAMES[i]} ${P.score}점`);
      box.append(info, minis);
      opps.appendChild(box);
    }

    // 공장
    const fs = $('factories'); fs.innerHTML = '';
    game.factories.forEach((f, i) => {
      const d = document.createElement('div');
      d.className = 'factory' + (f.length ? '' : ' empty') + (factoryImg ? ' has-img' : '');
      d.dataset.source = i;
      f.slice().sort((a, b) => a - b).forEach((c) => {
        const t = tileEl(c, myTurn ? 'button' : 'span');
        if (sel && sel.source === i && sel.color === c) t.classList.add('sel');
        if (myTurn) t.addEventListener('click', () => pick(i, c));
        d.appendChild(t);
      });
      fs.appendChild(d);
    });

    // 가운데
    const cp = $('center'); cp.innerHTML = '';
    if (game.markerInCenter) cp.appendChild(tileEl('F'));
    game.center.slice().sort((a, b) => a - b).forEach((c) => {
      const t = tileEl(c, myTurn ? 'button' : 'span');
      if (sel && sel.source === 'center' && sel.color === c) t.classList.add('sel');
      if (myTurn) t.addEventListener('click', () => pick('center', c));
      cp.appendChild(t);
    });
    if (!game.center.length && !game.markerInCenter) { const s = document.createElement('span'); s.className = 'empty-text'; s.textContent = '가운데'; cp.appendChild(s); }

    // [공방 예보] 다음 라운드 첫 공장 + 주머니 잔량
    const fc = $('forecast');
    fc.hidden = !V().forecast;
    if (V().forecast) {
      const counts = game.bagCounts();
      fc.innerHTML = `<span class="fc-l">다음 라운드</span><span class="fc-t">${game.nextFactory.slice().sort((a, b) => a - b).map((c) => `<i class="tile c${c}"></i>`).join('') || '—'}</span>` +
        `<span class="fc-l">주머니</span><span class="fc-b">${counts.map((n, c) => `<i class="dot c${c}"></i>${n}`).join(' ')}</span>`;
    }

    // 내 판
    const me = game.players[0];
    $('my-score').textContent = me.score;
    document.querySelector('.me').classList.toggle('turn', myTurn);
    const legal = sel ? game.legalMoves().filter((m) => m.source === sel.source && m.color === sel.color && !!m.reserve === !!sel.reserve) : [];
    // [예비 칸]
    const rb = $('reserve');
    rb.hidden = !V().reserve;
    if (V().reserve) {
      rb.innerHTML = me.reserve >= 0 ? '' : '<span>예비</span>';
      if (me.reserve >= 0) rb.appendChild(tileEl(me.reserve));
      rb.classList.toggle('sel', !!sel && sel.source === 'reserve');
      rb.classList.toggle('pending', !!sel && !!sel.reserve);
      rb.disabled = !(myTurn && me.reserve >= 0 && game.legalMoves().some((m) => m.source === 'reserve'));
    }
    const lines = $('lines'); lines.innerHTML = '';
    for (let r = 0; r < 5; r++) {
      const L = me.lines[r];
      const b = document.createElement('button'); b.type = 'button'; b.className = 'line';
      const ok = legal.some((m) => m.line === r);
      if (sel) b.classList.add(ok ? 'ok' : 'no');
      if (sel && sel.awaitCol === r) b.classList.add('await');
      b.disabled = !(myTurn && ok);
      b.setAttribute('aria-label', `${r + 1}번 줄 ${L.count}/${r + 1}` + (L.color >= 0 ? ` ${COLOR_KO[L.color]}` : ''));
      for (let k = 0; k <= r; k++) {
        const filled = k >= r + 1 - L.count;
        if (filled) b.appendChild(tileEl(L.color)); else { const s = document.createElement('span'); s.className = 'slot'; b.appendChild(s); }
      }
      b.addEventListener('click', () => place(r));
      lines.appendChild(b);
    }
    const wall = $('wall'); wall.innerHTML = '';
    const free = !!V().freeWall;
    const colPick = sel && sel.awaitCol !== undefined ? legal.filter((m) => m.line === sel.awaitCol && m.col !== undefined) : [];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      let t;
      const pend = free && me.lines[r].count === r + 1 && me.lines[r].col === c; // 이번 라운드 끝에 놓일 칸
      if (me.wall[r][c]) t = tileEl(cellColor(me, r, c));
      else if (!free) { t = tileEl(E.wallColor(r, c)); t.classList.add('ghost'); }
      else if (pend) { t = tileEl(me.lines[r].color); t.classList.add('ghost', 'pend'); }
      else { t = document.createElement('span'); t.className = 'tile blank'; }
      const pick = colPick.find((m) => m.line === r && m.col === c);
      if (pick) {
        const b = tileEl(sel.color, 'button'); b.classList.add('ghost', 'pick');
        b.setAttribute('aria-label', `${r + 1}행 ${c + 1}열에 놓기`);
        b.addEventListener('click', () => doMove(pick));
        t = b;
      }
      if (justPlaced.has(r * 5 + c)) t.classList.add('new');
      wall.appendChild(t);
    }
    const floor = $('floor'); floor.innerHTML = '';
    floor.classList.toggle('ok', !!sel && myTurn);
    for (let k = 0; k < 7; k++) {
      const s = document.createElement('div'); s.className = 'fslot';
      if (me.floor[k] !== undefined) s.appendChild(tileEl(me.floor[k]));
      else s.textContent = E.FLOOR_PENALTY[k];
      floor.appendChild(s);
    }

    // 상태줄
    const st = { set innerHTML(h) { $('status').innerHTML = '<span>' + h + '</span>'; } };
    if (game.isOver) st.innerHTML = '<b>게임 끝</b>';
    else if (game.current !== 0) st.innerHTML = `<b>${NAMES[game.current]}</b> 차례…`;
    else if (!sel) st.innerHTML = '<b>내 차례</b> · 공장이나 가운데에서 타일을 누르세요';
    else if (sel.awaitCol !== undefined) st.innerHTML = `<b>${sel.awaitCol + 1}번째 줄 완성</b> · 벽에서 놓을 칸(빛나는 칸)을 고르세요`;
    else if (sel.source === 'reserve') st.innerHTML = `<b>예비 ${COLOR_KO[sel.color]}</b> · 놓을 줄을 누르세요 (차례 한 번을 써요)`;
    else {
      const n = sel.source === 'center' ? game.center.filter((c) => c === sel.color).length : game.factories[sel.source].filter((c) => c === sel.color).length;
      const canRes = V().reserve && me.reserve < 0;
      const chip = canRes ? ` <button type="button" class="chip${sel.reserve ? ' on' : ''}" data-act="res">${sel.reserve ? '✓ 1개 예비로' : '＋1개 예비로'}</button>` : '';
      st.innerHTML = `<b>${COLOR_KO[sel.color]} ${n}개</b>${chip} · 놓을 줄이나 바닥을 누르세요`;
    }
  }
  let justPlaced = new Set();

  // ---- 사람 조작 ----
  function pick(source, color) {
    if (busy || game.current !== 0) return;
    sel = sel && sel.source === source && sel.color === color ? null : { source, color };
    sfx('pick');
    render();
  }
  function candidates() {
    return game.legalMoves().filter((m) => m.source === sel.source && m.color === sel.color && !!m.reserve === !!sel.reserve);
  }
  function place(line) {
    if (!sel || busy || game.current !== 0) return;
    const ms = candidates().filter((m) => m.line === line);
    if (!ms.length) return;
    if (ms.length > 1) { sel.awaitCol = line; sfx('tick'); render(); return; } // 자유 벽: 열 고르기
    doMove(ms[0]);
  }
  $('floor').addEventListener('click', () => {
    if (!sel || busy || game.current !== 0) return;
    const m = candidates().find((x) => x.line === 'floor');
    if (m) doMove(m);
  });
  $('reserve').addEventListener('click', () => {
    const P = game.players[0];
    if (P.reserve >= 0) pick('reserve', P.reserve);
  });
  $('status').addEventListener('click', (e) => {
    if (!e.target.closest('[data-act="res"]') || !sel) return;
    sel.reserve = !sel.reserve; delete sel.awaitCol; sfx('tick'); render();
  });
  $('floor').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('floor').click(); } });

  function doMove(move) {
    sel = null;
    const ev = game.play(move);
    sfx(move.line === 'floor' ? 'floor' : 'place');
    afterEvents(ev).then(() => runAI());
  }

  async function afterEvents(ev) {
    justPlaced = new Set();
    const end = ev.find((e) => e.type === 'roundEnd');
    if (!end) { render(); return; }
    // 라운드 끝: 벽 타일링 결과 요약
    const gain = Array(players).fill(0), pen = Array(players).fill(0);
    for (const e of ev) {
      if (e.type === 'wall') { gain[e.player] += e.points; if (e.player === 0) justPlaced.add(e.row * 5 + e.col); }
      if (e.type === 'floor') pen[e.player] += e.points;
    }
    render();
    sfx('roundEnd');
    const parts = [];
    for (let i = 0; i < players; i++) parts.push(`${NAMES[i]} +${gain[i]}${pen[i] ? ' ' + pen[i] : ''}`);
    await toast(`<b>라운드 ${end.round} 벽 타일링</b><br>${parts.join(' · ')}`, 1700);
    justPlaced = new Set();
    if (game.isOver) return showEnd(ev);
    render();
  }

  function toast(html, ms) {
    const t = $('toast'); t.innerHTML = html; t.hidden = false;
    return sleep(reduced ? Math.min(ms, 900) : ms).then(() => { t.hidden = true; });
  }

  async function runAI() {
    const my = token;
    while (game && !game.isOver && game.current !== 0) {
      busy = true; render();
      await sleep(AI_DELAY); if (my !== token) return;
      const mv = aiChoose(game);
      const el = mv.source === 'center' ? $('center') : mv.source === 'reserve' ? null : document.querySelector(`.factory[data-source="${mv.source}"]`);
      if (el) el.classList.add('ai-pick');
      sfx('pick');
      await sleep(AI_FLASH); if (my !== token) return;
      const ev = game.play(mv);
      busy = false;
      await afterEvents(ev); if (my !== token) return;
    }
    busy = false;
    render();
  }

  function showEnd() {
    const rows = game.players.map((P, i) => ({ i, P })).sort((a, b) => b.P.score - a.P.score || b.P.bonus.rows - a.P.bonus.rows);
    const won = game.winners.includes(0);
    $('end-title').textContent = won ? (game.winners.length > 1 ? '공동 우승!' : '🏆 우승!') : `${NAMES[game.winners[0]]} 우승`;
    $('result-table').innerHTML = '<tr><th></th><th>점수</th><th>가로</th><th>세로</th><th>색</th></tr>' + rows.map(({ i, P }) =>
      `<tr class="${game.winners.includes(i) ? 'win' : ''}"><td>${NAMES[i]}</td><td>${P.score}</td><td>${P.bonus.rows}</td><td>${P.bonus.cols}</td><td>${P.bonus.colors}</td></tr>`).join('');
    $('end-modal').hidden = false;
    sfx(won ? 'win' : 'lose');
    render();
  }

  // ---- 시작/설정 ----
  function newGame(n, weights) {
    token++; busy = false; sel = null; justPlaced = new Set();
    players = n || players;
    aiWeights = weights || null;
    const variants = setup ? setup.getVariants() : {};
    game = new E.AzulGame({ players, seed: (Math.random() * 2 ** 32) >>> 0, startPlayer: 0, variants });
    $('ai-label').textContent = aiWeights ? '🧠' : '';
    $('end-modal').hidden = true; $('setup-modal').hidden = true;
    render();
    runAI();
  }
  document.querySelectorAll('#count-seg button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('#count-seg button').forEach((x) => x.classList.toggle('on', x === b));
    players = +b.dataset.n; sfx('tick');
  }));
  // 변형 규칙·상대 AI·전략 연구소 (공용 모듈)
  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'azul', gameName: '아줄', variantDefs: E.VARIANTS,
    onPlayWith: (w) => newGame(players, w),
  }) : null;
  $('start-btn').addEventListener('click', () => { if (setup) setup.getWeights().then((w) => newGame(players, w)); else newGame(players); });
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('setup-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('setup-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  // 소리 버튼
  function syncSound() {
    const A = window.AzulAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.AzulAudio) window.AzulAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.AzulAudio) window.AzulAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.AzulGame({ players: 2, seed: 1 });
  render();
  function startPractice(g) {
    token++; busy = false; sel = null; justPlaced = new Set(); aiWeights = null;
    game = g; players = g.numPlayers;
    $('end-modal').hidden = true; $('setup-modal').hidden = true; $('rules-modal').hidden = true;
    render();
    runAI();
  }
  window.AzulUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice, getSel: () => sel,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showSetup: () => { $('setup-modal').hidden = false; },
  };
}());
