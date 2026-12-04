/* 가로등 골목 화면: 나(좌석 0) vs AI 건축가 앙리(좌석 1). 엔진 GaslightEngine, AI GaslightAI(없으면 대체 AI), 소리 GaslightAudio(있으면).
   조각 고르기 → (돌리기/뒤집기) → 칸 탭 = 미리보기 → 같은 미리보기 칸을 다시 탭 = 놓기. 가로등 버튼 → 빈 칸 탭. */
(function () {
  'use strict';
  const E = window.GaslightEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 200 : 560;
  const ME = 0, AI = 1;
  const keyOf = (cells) => cells.map((x) => x.join(',')).join('|');
  const norm = (cs) => {
    const mr = Math.min(...cs.map((x) => x[0])), mc = Math.min(...cs.map((x) => x[1]));
    return cs.map(([r, c]) => [r - mr + 0, c - mc + 0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };

  let game = null, busy = false, token = 0, practice = false;
  let sel = null, ori = 0, lampMode = false, preview = null, last = [];
  const sfx = (n) => { try { window.GaslightAudio && window.GaslightAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/bg.webp', () => $('app') && $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const ms = g.legalMoves().filter((m) => m.type === 'piece');
    if (!ms.length) return { type: 'pass' };
    let best = ms[0], bv = -1e9;
    for (const m of ms) { const c = g.clone(); c.play(m); const v = c.scores()[g.current] - c.scores()[1 - g.current] + Math.random() * 0.5; if (v > bv) { bv = v; best = m; } }
    return best;
  }
  let aiOverride = null, aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.GaslightAI && window.GaslightAI.choose ? window.GaslightAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  const myTurn = () => !!game && !game.isOver && game.current === ME && !busy;
  const shape = () => E.ORIS[sel][ori];
  /** 탭한 칸에 조각의 첫 칸이 오도록 놓을 때의 at(판 밖이면 null) */
  function atFor(i) {
    const [fr, fc] = shape()[0];
    const r0 = Math.floor(i / 6) - fr, c0 = (i % 6) - fc;
    if (r0 < 0 || c0 < 0 || r0 > 5 || c0 > 5) return null;
    return r0 * 6 + c0;
  }
  const cellsAt = (at) => { const r0 = Math.floor(at / 6), c0 = at % 6; return shape().map(([r, c]) => (r0 + r > 5 || c0 + c > 5 ? -1 : (r0 + r) * 6 + c0 + c)); };
  const legalPiece = (at) => at !== null && game.legalMoves().some((m) => m.type === 'piece' && m.piece === sel && m.ori === ori && m.at === at);

  function litSet() {
    const lit = new Set();
    for (let i = 0; i < 36; i++) {
      const o = game.own[i]; if (o !== 0 && o !== 1) continue;
      const r = Math.floor(i / 6), c = i % 6;
      const nb = [r > 0 ? i - 6 : -1, r < 5 ? i + 6 : -1, c > 0 ? i - 1 : -1, c < 5 ? i + 1 : -1];
      if (nb.some((j) => j >= 0 && game.own[j] === 'L')) lit.add(o + ':' + game.pid[i]);
    }
    return lit;
  }

  function render() {
    if (!game) return;
    const mine = myTurn();
    const lit = litSet();
    const pv = new Set(preview ? preview.cells.filter((x) => x >= 0) : []);
    const canSet = new Set();
    if (mine && sel !== null && !lampMode) for (let i = 0; i < 36; i++) if (legalPiece(atFor(i))) canSet.add(i);
    let html = '';
    for (let i = 0; i < 36; i++) {
      const o = game.own[i], cls = ['cell', 'c' + game.colors[i]];
      if (o === 0 || o === 1) {
        cls.push('b' + o);
        const same = (j) => j >= 0 && game.own[j] === o && game.pid[j] === game.pid[i];
        const r = Math.floor(i / 6), c = i % 6;
        if (!same(r > 0 ? i - 6 : -1)) cls.push('et');
        if (!same(r < 5 ? i + 6 : -1)) cls.push('eb');
        if (!same(c > 0 ? i - 1 : -1)) cls.push('el');
        if (!same(c < 5 ? i + 1 : -1)) cls.push('er');
        if (lit.has(o + ':' + game.pid[i])) cls.push('lit');
      } else if (o === 'L') cls.push('lamp');
      if (pv.has(i)) cls.push(preview.ok ? 'pv' : 'pvbad');
      if (canSet.has(i)) cls.push('can');
      if (last.includes(i)) cls.push('last');
      const who = o === 0 ? ', 내 건물' : o === 1 ? ', 앙리 건물' : o === 'L' ? ', 가로등' : '';
      html += `<button type="button" class="${cls.join(' ')}" data-i="${i}" aria-label="${['주황', '파랑', '회색'][game.colors[i]]} 포석${who}"></button>`;
    }
    $('board').innerHTML = html;
    $('board').querySelectorAll('.cell').forEach((b) => b.addEventListener('click', () => onCell(Number(b.dataset.i))));
    // 조각
    $('pieces').innerHTML = E.PIECES.map((_, k) => {
      const cs = E.ORIS[k][k === sel ? ori : 0];
      const on = new Set(cs.map(([r, c]) => r * 4 + c));
      let cells = ''; for (let j = 0; j < 16; j++) cells += `<i${on.has(j) ? ' class="on"' : ''}></i>`;
      return `<button type="button" class="pc${k === sel ? ' sel' : ''}${game.used[ME][k] ? ' used' : ''}" data-k="${k}" aria-label="${E.PIECES[k].length}칸 조각"><span class="mini">${cells}</span></button>`;
    }).join('');
    $('pieces').querySelectorAll('.pc').forEach((b) => { b.disabled = !mine || game.used[ME][Number(b.dataset.k)]; b.addEventListener('click', () => onPiece(Number(b.dataset.k))); });
    // 정보
    const d0 = game.detail(ME), d1 = game.detail(AI);
    $('my-score').textContent = `${d0.total}점`; $('my-detail').textContent = `덩어리 ${d0.group} · 불빛 ${d0.light}`;
    $('rival-score').textContent = `${d1.total}점`; $('rival-detail').textContent = `덩어리 ${d1.group} · 불빛 ${d1.light}`;
    $('my-lamps').textContent = '🏮'.repeat(game.lamps[ME]) || '없음';
    $('rival-lamps').textContent = '🏮'.repeat(game.lamps[AI]) || '없음';
    $('rival').classList.toggle('turn', !game.isOver && game.current === AI);
    $('my-side').classList.toggle('turn', mine);
    $('lamp-btn').disabled = !mine || game.lamps[ME] === 0;
    $('lamp-btn').classList.toggle('on', lampMode);
    $('rot-btn').disabled = !mine || sel === null || E.ORIS[sel].length === 1;
    $('flip-btn').disabled = !mine || sel === null || E.ORIS[sel].length < 2;
    $('pass-btn').disabled = !mine;
    // 상태
    const s = $('status');
    if (game.isOver) s.innerHTML = game.winner === ME ? '<b>골목이 환해졌어요 — 승리!</b>' : game.winner === AI ? '<b>앙리가 이겼어요</b>' : '<b>무승부</b>';
    else if (game.current === AI) s.innerHTML = '<b>앙리</b>가 설계 중…';
    else if (lampMode) s.innerHTML = '🏮 가로등을 세울 <b>빈 칸</b>을 누르세요';
    else if (preview) s.innerHTML = preview.ok ? '같은 자리를 <b>한 번 더</b> 누르면 지어요' : '<b>여기엔 못 지어요</b> (내 색·회색 빈 칸만)';
    else if (sel !== null) s.innerHTML = canSet.size ? '점 찍힌 칸을 누르면 미리 보여요 · <b>⟳ ⇋</b>로 방향' : '이 방향으론 놓을 곳이 없어요 · <b>⟳ ⇋</b>를 써 보세요';
    else if (game.passes === 1) s.innerHTML = '앙리가 쉬었어요 · 지금 <b>쉬면</b> 게임이 끝나요';
    else s.innerHTML = '<b>내 차례</b> · 조각이나 🏮 가로등을 고르세요';
  }

  function onPiece(k) {
    if (!myTurn() || game.used[ME][k]) return;
    lampMode = false; preview = null;
    if (sel === k) sel = null; else { sel = k; ori = 0; }
    sfx('pick');
    render();
  }
  function transform(fn) {
    if (!myTurn() || sel === null) return;
    const k = keyOf(norm(fn(shape())));
    const idx = E.ORIS[sel].findIndex((o) => keyOf(o) === k);
    if (idx >= 0) ori = idx;
    preview = null;
    sfx('rotate');
    render();
  }
  $('rot-btn').addEventListener('click', () => transform((cs) => cs.map(([r, c]) => [c, -r])));
  $('flip-btn').addEventListener('click', () => transform((cs) => cs.map(([r, c]) => [r, -c])));
  $('lamp-btn').addEventListener('click', () => { if (!myTurn() || game.lamps[ME] === 0) return; lampMode = !lampMode; sel = null; preview = null; sfx('pick'); render(); });
  $('pass-btn').addEventListener('click', () => { if (!myTurn()) return; apply({ type: 'pass' }); });

  function onCell(i) {
    if (!myTurn()) return;
    if (lampMode) { if (game.own[i] === null) apply({ type: 'lamp', cell: i }); return; }
    if (sel === null) return;
    if (preview && preview.ok && preview.cells.includes(i)) { apply({ type: 'piece', piece: sel, ori, at: preview.at }); return; }
    const at = atFor(i);
    if (at === null) { preview = { at: -1, ok: false, cells: [i] }; render(); return; }
    preview = { at, ok: legalPiece(at), cells: cellsAt(at) };
    render();
  }

  async function apply(move) {
    sel = null; ori = 0; lampMode = false; preview = null;
    const ev = game.play(move);
    await handleEvents(ev);
    await runAI();
  }

  async function handleEvents(ev) {
    const my = token;
    const msgs = [];
    busy = true;
    for (const e of ev) {
      if (e.type === 'piece') { last = e.cells; sfx('place'); }
      if (e.type === 'lamp') { last = [e.cell]; sfx('lamp'); if (e.player === AI) msgs.push('🏮 앙리가 가로등을 세웠어요'); }
      if (e.type === 'pass') { sfx('pass'); if (e.player === AI && !ev.some((x) => x.type === 'gameOver')) msgs.push('앙리: 이번엔 쉬겠소'); }
    }
    render();
    for (const m of msgs) { await toast(m, 950); if (my !== token) return; }
    await sleep(reduced ? 60 : 150);
    busy = false;
    render();
    if (ev.some((e) => e.type === 'gameOver')) { await sleep(reduced ? 200 : 600); showEnd(); }
  }

  function toast(html, ms) {
    const t = $('toast'); t.innerHTML = html; t.hidden = false;
    return sleep(reduced ? Math.min(ms, 700) : ms).then(() => { t.hidden = true; });
  }

  async function runAI() {
    const my = token;
    while (game && !game.isOver && game.current === AI) {
      busy = true; render();
      await sleep(AI_THINK); if (my !== token) return;
      const ev = game.play(aiChoose(game));
      await handleEvents(ev); if (my !== token) return;
    }
    busy = false;
    render();
  }

  function showEnd() {
    const w = game.winner, d0 = game.detail(ME), d1 = game.detail(AI);
    $('end-title').textContent = w === ME ? '🏮 골목의 명건축가!' : w === AI ? '앙리의 승리' : '무승부';
    $('end-score').innerHTML = `<p>나: 덩어리 ${d0.group} + 불빛 ${d0.light} = <b>${d0.total}점</b></p><p>앙리: 덩어리 ${d1.group} + 불빛 ${d1.light} = <b>${d1.total}점</b></p>`;
    if (!practice) $('end-modal').hidden = false;
    sfx(w === ME ? 'win' : 'lose');
  }

  function reset() { token++; busy = false; sel = null; ori = 0; lampMode = false; preview = null; last = []; practice = false; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.GaslightGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    runAI();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'gaslight', gameName: '가로등 골목', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.GaslightAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.GaslightAudio) window.GaslightAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.GaslightAudio) window.GaslightAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.GaslightGame({ seed: 1 });
  render();

  function startPractice(g) {
    reset();
    practice = true;
    aiWeights = null;
    game = g;
    $('start-modal').hidden = true; $('end-modal').hidden = true; $('rules-modal').hidden = true;
    render();
    runAI();
  }
  window.GaslightUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice,
    getSel: () => sel, getOri: () => ori, getPreview: () => preview, isLampMode: () => lampMode,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
