/* 물빛 정원 화면: 사람(금빛 잉어, 좌석 0, 아래) vs AI(먹빛 잉어, 좌석 1, 위). 엔진 KoiEngine, AI KoiAI(없으면 대체 AI), 소리 KoiAudio(있으면). */
(function () {
  'use strict';
  const E = window.KoiEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 250 : 600;
  const ME = 0, AI = 1;
  const COLOR_NAMES = ['홍', '주황', '노랑', '초록', '하늘', '남', '보라'];

  let game = null, selPiece = null, rippleOn = false, busy = false, token = 0, practice = false;
  let lastTo = null, lastFrom = null;
  const sfx = (n) => { try { window.KoiAudio && window.KoiAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/pond-bg.webp', () => $('app') && $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const ms = g.legalMoves();
    for (const m of ms) { const c = g.clone(); c.play(m); if (c.isOver && c.winner === g.current) return m; }
    return ms[Math.floor(Math.random() * ms.length)];
  }
  let aiOverride = null; // 튜토리얼용: (game) => move | null
  let aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.KoiAI && window.KoiAI.choose ? window.KoiAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  // ── 판 (한 번 만든다) ──
  const cells = [];
  (function buildBoard() {
    const board = $('board');
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cell';
      b.dataset.r = String(r); b.dataset.c = String(c);
      b.addEventListener('click', () => onCell(r, c));
      board.appendChild(b);
      cells.push(b);
    }
  }());

  const pieceAt = (r, c) => {
    for (const p of [0, 1]) { const i = game.pieces[p].findIndex((k) => k.r === r && k.c === c); if (i >= 0) return { p, i }; }
    return null;
  };
  const forcedIndex = () => (game.forced === null || game.isOver ? -1 : game.pieces[game.current].findIndex((k) => k.color === game.forced));
  const myTurn = () => !!game && !game.isOver && game.current === ME && !busy;
  // 지금 모드(물결 켬/끔)에서 고를 수 있는 수
  function modeMoves() {
    const ms = game.legalMoves().filter((m) => m.type !== 'stay');
    const want = game.forced !== null && rippleOn;
    return ms.filter((m) => m.ripple === want);
  }

  function render() {
    if (!game) return;
    const mine = myTurn();
    const mm = mine ? modeMoves() : [];
    const canCells = new Set(selPiece == null ? [] : mm.filter((m) => m.piece === selPiece).map((m) => m.r * 7 + m.c));
    const movable = new Set(mm.map((m) => m.piece));
    const fi = forcedIndex();
    const goalRow = game.winner === 0 ? 0 : 6;
    cells.forEach((b, idx) => {
      const r = Math.floor(idx / 7), c = idx % 7;
      const lotus = game.lotus.some(([a, d]) => a === r && d === c);
      let cls = 'cell c' + game.colors[r][c];
      if (lotus) cls += ' lotus';
      if (canCells.has(idx)) cls += ' can';
      if (lastTo && lastTo.r === r && lastTo.c === c) cls += ' last';
      if (lastFrom && lastFrom.r === r && lastFrom.c === c) cls += ' from';
      b.className = cls;
      const at = pieceAt(r, c);
      if (at) {
        const k = game.pieces[at.p][at.i];
        let kc = `koi p${at.p} k${k.color}`;
        if (at.p === ME && at.i === selPiece) kc += ' sel';
        if (at.p === game.current && at.i === fi) kc += ' forced';
        if (game.isOver && game.endReason === 'goal' && at.p === game.winner && k.r === goalRow) kc += ' win';
        b.innerHTML = `<span class="${kc}"></span>`;
        b.setAttribute('aria-label', `${at.p === ME ? '금빛' : '먹빛'} ${COLOR_NAMES[k.color]} 잉어`);
      } else {
        b.innerHTML = '';
        b.setAttribute('aria-label', `${COLOR_NAMES[game.colors[r][c]]} 칸${lotus ? ' (연꽃)' : ''}`);
      }
      b.disabled = !(canCells.has(idx) || (at && at.p === ME && mine && movable.has(at.i)));
    });

    const rip = (n) => (n > 0 ? '💧'.repeat(n) : '없음');
    $('my-ripple').textContent = rip(game.ripples[ME]);
    $('opp-ripple').textContent = rip(game.ripples[AI]);
    const rb = $('ripple-btn');
    rb.disabled = !(mine && game.ripples[ME] > 0 && game.forced !== null && game.legalMoves().some((m) => m.ripple));
    rb.classList.toggle('on', rippleOn);
    rb.setAttribute('aria-pressed', String(rippleOn));

    const chip = $('forced-chip');
    if (game.forced === null || game.isOver) chip.hidden = true;
    else { chip.hidden = false; chip.className = 'c' + game.forced; chip.textContent = ''; chip.setAttribute('aria-label', '지정 색 ' + COLOR_NAMES[game.forced]); }

    $('opp-side').classList.toggle('turn', !game.isOver && game.current === AI);
    $('my-side').classList.toggle('turn', !game.isOver && game.current === ME);

    const s = $('status');
    if (game.isOver) s.innerHTML = '<b>게임 끝</b>';
    else if (game.current === AI) s.innerHTML = '<b>먹빛 잉어</b> 생각 중…';
    else if (game.forced === null) s.innerHTML = '<b>내 차례</b> · 아무 잉어나 앞으로';
    else if (rippleOn) s.innerHTML = '<b>물결</b> · 아무 잉어나 고르세요';
    else s.innerHTML = `<b>${COLOR_NAMES[game.forced]}</b> 잉어를 움직이세요`;
  }

  function onCell(r, c) {
    if (!myTurn()) return;
    const mm = modeMoves();
    if (selPiece != null) {
      const m = mm.find((x) => x.piece === selPiece && x.r === r && x.c === c);
      if (m) { apply(m); return; }
    }
    const at = pieceAt(r, c);
    if (at && at.p === ME && mm.some((x) => x.piece === at.i)) {
      selPiece = selPiece === at.i ? null : at.i;
      sfx('pick');
      render();
    }
  }

  $('ripple-btn').addEventListener('click', () => {
    if (!myTurn() || game.ripples[ME] <= 0 || game.forced === null) return;
    rippleOn = !rippleOn;
    selPiece = null;
    sfx('pick');
    render();
  });

  async function apply(move) {
    selPiece = null; rippleOn = false;
    const ev = game.play(move);
    await handleEvents(ev);
    await afterTurn();
  }

  // 내 차례인데 지정 잉어가 막혀 둘 수 있는 게 제자리뿐이면 자동 진행
  async function afterTurn() {
    const my = token;
    await runAI(); if (my !== token) return;
    if (game && !game.isOver && game.current === ME) {
      const ms = game.legalMoves();
      if (ms.length === 1 && ms[0].type === 'stay') {
        busy = true; render();
        await sleep(reduced ? 300 : 700); if (my !== token) return;
        busy = false;
        const ev = game.play(ms[0]);
        await handleEvents(ev); if (my !== token) return;
        await afterTurn();
      }
    }
  }

  async function handleEvents(ev) {
    for (const e of ev) {
      if (e.type === 'move') { lastTo = e.to; lastFrom = e.from; sfx(e.ripple ? 'ripple' : 'swim'); }
    }
    render();
    const bl = ev.find((e) => e.type === 'blocked');
    const over = ev.find((e) => e.type === 'gameOver');
    if (bl) {
      sfx('blocked');
      await toast(`${bl.player === ME ? '금빛' : '먹빛'} 잉어가 막혀 <b>제자리</b>에 머뭅니다`, 1300);
    }
    if (over) {
      await sleep(reduced ? 200 : 700);
      showEnd(over);
    }
  }

  function toast(html, ms) {
    const t = $('toast'); t.innerHTML = html; t.hidden = false;
    return sleep(reduced ? Math.min(ms, 800) : ms).then(() => { t.hidden = true; });
  }

  async function runAI() {
    const my = token;
    while (game && !game.isOver && game.current === AI) {
      busy = true; render();
      await sleep(AI_THINK); if (my !== token) return;
      const mv = aiChoose(game);
      const ev = game.play(mv);
      busy = false;
      await handleEvents(ev); if (my !== token) return;
    }
    busy = false;
    render();
  }

  function showEnd(over) {
    $('end-title').textContent = over.winner === ME ? '🐟 승리!' : '먹빛 잉어 승리';
    $('end-reason').textContent = over.reason === 'goal' ? '잉어가 건너편 끝줄에 닿았어요' : '두 번 연달아 막혀 마지막으로 움직인 쪽이 졌어요';
    render();
    if (!practice) $('end-modal').hidden = false;
    sfx(over.winner === ME ? 'win' : 'lose');
  }

  function reset() { token++; busy = false; selPiece = null; rippleOn = false; lastTo = null; lastFrom = null; practice = false; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.KoiGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('ai-label').textContent = aiWeights ? '🧠 학습 AI' : 'AI';
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    afterTurn();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'koi', gameName: '물빛 정원', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.KoiAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.KoiAudio) window.KoiAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.KoiAudio) window.KoiAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.KoiGame({ seed: 1 });
  render();

  function startPractice(g) {
    reset();
    practice = true;
    aiWeights = null;
    game = g;
    $('ai-label').textContent = 'AI';
    $('start-modal').hidden = true; $('end-modal').hidden = true; $('rules-modal').hidden = true;
    render();
    afterTurn();
  }
  window.KoiUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice, getSel: () => selPiece,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
    isRipple: () => rippleOn,
  };
}());
