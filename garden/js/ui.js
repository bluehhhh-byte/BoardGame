/* 정원사의 시간 화면: 사람(아침 정원, 좌석 0) vs AI(저녁 정원, 좌석 1). 엔진 GardenEngine, AI GardenAI(없으면 대체 AI), 소리 GardenAudio(있으면). */
(function () {
  'use strict';
  const E = window.GardenEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 250 : 650;
  const ME = 0, AI = 1;
  const FLOWER = ['튤립', '해바라기', '수레국화', '라벤더', '데이지', '작약'];
  const fcls = (id) => 'f' + (id % 6);

  let game = null, busy = false, token = 0, practice = false;
  let selK = null, rot = 0, flip = false, anchor = null; // anchor = [r, c] 놓을 자리(왼쪽 위)
  const sfx = (n) => { try { window.GardenAudio && window.GardenAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/bg.webp', () => $('app') && $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const ms = g.legalMoves();
    const buys = ms.filter((m) => m.type === 'buy');
    if (!buys.length) return ms[Math.floor(Math.random() * ms.length)];
    let best = buys[0], bv = -1e9;
    for (const m of buys) {
      const id = g.choices()[m.k].id, P = E.PIECES[id];
      const v = P.cells.length * 2 + P.blooms * 2 - P.seeds - P.time + Math.random() - (m.r + m.c) * 0.05;
      if (v > bv) { bv = v; best = m; }
    }
    return best;
  }
  let aiOverride = null, aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.GardenAI && window.GardenAI.choose ? window.GardenAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  // ── 판 요소(한 번 만든다) ──
  const cells = [], minis = [], tks = [];
  (function build() {
    const gd = $('garden');
    for (let i = 0; i < 64; i++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cell'; b.dataset.i = String(i);
      b.addEventListener('click', () => onCell(i));
      gd.appendChild(b); cells.push(b);
    }
    const mini = $('opp-mini');
    for (let i = 0; i < 64; i++) { const d = document.createElement('div'); d.className = 'mc'; mini.appendChild(d); minis.push(d); }
    const tr = $('track');
    for (let i = 0; i <= E.END; i++) { const s = document.createElement('span'); s.className = 'tk'; tr.appendChild(s); tks.push(s); }
  }());

  const myTurn = () => !!game && !game.isOver && game.current === ME && !busy;
  const patchMode = () => myTurn() && game.pending[ME] > 0;

  // 현재 회전·뒤집기 → ORIENTS 인덱스
  function norm(pts) {
    const mr = Math.min(...pts.map((p) => p[0])), mc = Math.min(...pts.map((p) => p[1]));
    return pts.map(([r, c]) => [r - mr, c - mc]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  function orientIndex(id) {
    let pts = E.PIECES[id].cells.map(([r, c]) => (flip ? [r, -c] : [r, c]));
    for (let k = 0; k < rot; k++) pts = pts.map(([r, c]) => [c, -r]);
    const key = JSON.stringify(norm(pts));
    return E.ORIENTS[id].findIndex((o) => JSON.stringify(o) === key);
  }
  const selId = () => (selK === null || !game ? null : (game.choices()[selK] || {}).id);
  function preview() {
    const id = selId();
    if (id === null || id === undefined || !anchor) return null;
    const o = orientIndex(id), shape = E.ORIENTS[id][o];
    const h = Math.max(...shape.map((p) => p[0])) + 1, w = Math.max(...shape.map((p) => p[1])) + 1;
    const r = Math.max(0, Math.min(anchor[0], 8 - h)), c = Math.max(0, Math.min(anchor[1], 8 - w));
    const cl = game.cellsOf(id, o, r, c);
    const move = { type: 'buy', k: selK, o, r, c };
    const ok = myTurn() && game.legalMoves().some((m) => m.type === 'buy' && m.k === selK && m.o === o && m.r === r && m.c === c);
    return { cells: cl, ok, move };
  }

  function bloomCells(board) {
    const byId = {};
    board.forEach((v, i) => { if (v !== null && v >= 0) (byId[v] = byId[v] || []).push(i); });
    const s = new Set();
    for (const id in byId) byId[id].slice(0, E.PIECES[id].blooms).forEach((i) => s.add(i));
    return s;
  }
  const fullRows = (b) => { const s = new Set(); for (let r = 0; r < 8; r++) if (b.slice(r * 8, r * 8 + 8).every((v) => v !== null)) s.add(r); return s; };

  function shapeHtml(id) {
    const cs = E.PIECES[id].cells;
    const h = Math.max(...cs.map((p) => p[0])) + 1, w = Math.max(...cs.map((p) => p[1])) + 1;
    let s = '';
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) s += cs.some((p) => p[0] === r && p[1] === c) ? `<i class="on ${fcls(id)}"></i>` : '<i></i>';
    return `<div class="shape" style="grid-template-columns:repeat(${w},1fr)">${s}</div>`;
  }

  function render() {
    if (!game) return;
    const mine = myTurn();
    // 트랙
    tks.forEach((s, i) => {
      const j = E.PATCHES.indexOf(i);
      s.className = 'tk' + (E.HARVEST.includes(i) ? ' h' : '') + (j >= 0 && !game.patchTaken[j] ? ' p' : '');
      s.innerHTML = (game.time[AI] === i ? '<i class="mk op"></i>' : '') + (game.time[ME] === i ? '<i class="mk me"></i>' : '');
    });
    // 링
    const ch = game.choices();
    $('ring').innerHTML = ch.map(({ k, id }) => {
      const P = E.PIECES[id];
      const can = game.seeds[ME] >= P.seeds;
      return `<button type="button" class="piece${can ? ' afford' : ' no'}${selK === k ? ' sel' : ''}" data-k="${k}" aria-label="${FLOWER[id % 6]} 화단 ${P.cells.length}칸, 씨앗 ${P.seeds}, 시간 ${P.time}, 꽃 ${P.blooms}">` +
        shapeHtml(id) + `<span class="price"><b class="seed">${P.seeds}</b><b class="hour">${P.time}</b><b class="bloom">${P.blooms}</b></span></button>`;
    }).join('');
    $('ring').querySelectorAll('.piece').forEach((b) => b.addEventListener('click', () => onPiece(Number(b.dataset.k))));
    $('ring-left').textContent = `남은 ${game.ring.length}`;
    // 내 정원
    const pv = mine && !patchMode() ? preview() : null;
    const pvSet = new Set(pv ? pv.cells : []);
    const bl = bloomCells(game.boards[ME]), fr = fullRows(game.boards[ME]);
    cells.forEach((b, i) => {
      const v = game.boards[ME][i];
      let cls = 'cell';
      if (v === E.ROCK) cls += ' rock';
      else if (v === E.PATCH) cls += ' patch';
      else if (v !== null) cls += ' fill ' + fcls(v) + (bl.has(i) ? ' bl' : '');
      if (fr.has(Math.floor(i / 8))) cls += ' row-full';
      if (pvSet.has(i)) cls += pv.ok ? ' ghost' : ' bad';
      b.className = cls;
      b.disabled = !mine || (patchMode() ? v !== null : selK === null);
      b.setAttribute('aria-label', v === null ? '빈칸' : v === E.ROCK ? '바위' : v === E.PATCH ? '새싹 화분' : FLOWER[v % 6] + ' 화단');
    });
    // 상대 미니 정원
    minis.forEach((d, i) => {
      const v = game.boards[AI][i];
      d.className = 'mc' + (v === E.ROCK ? ' rock' : v === E.PATCH ? ' patch' : v !== null ? ' fill ' + fcls(v) : '');
    });
    // 정보
    const sc = game.scores();
    $('my-seeds').textContent = String(game.seeds[ME]); $('opp-seeds').textContent = String(game.seeds[AI]);
    $('my-blooms').textContent = String(game.blooms[ME]); $('opp-blooms').textContent = String(game.blooms[AI]);
    $('my-empty').textContent = String(sc[ME].empty); $('opp-empty').textContent = String(sc[AI].empty);
    $('my-score').textContent = String(sc[ME].total);
    $('my-bonus').classList.toggle('got', game.bonus === ME); $('opp-bonus').classList.toggle('got', game.bonus === AI);
    $('opp-side').classList.toggle('turn', !game.isOver && game.current === AI);
    $('my-side').classList.toggle('turn', !game.isOver && game.current === ME);
    // 버튼
    const pieceOn = mine && !patchMode() && selK !== null;
    $('rot-btn').disabled = !pieceOn; $('flip-btn').disabled = !pieceOn;
    $('place-btn').disabled = !(pv && pv.ok);
    $('rest-btn').disabled = !(mine && !patchMode());
    // 상태
    const s = $('status');
    if (game.isOver) s.innerHTML = '<b>철이 끝났어요</b>';
    else if (game.current === AI) s.innerHTML = '<b>저녁 정원</b> 가꾸는 중…';
    else if (patchMode()) s.innerHTML = '🌱 <b>새싹 화분</b>을 놓을 빈칸을 누르세요';
    else if (selK !== null && !anchor) s.innerHTML = '정원 칸을 눌러 <b>놓을 자리</b>를 고르세요';
    else if (pv && !pv.ok) s.innerHTML = '거기엔 못 놓아요 · <b>회전</b>하거나 자리를 바꿔요';
    else if (pv) s.innerHTML = '좋아요! <b>🌱 심기</b>를 누르세요';
    else s.innerHTML = `<b>내 차례</b> · 조각을 고르거나 <b>⏳ 쉬기</b>(씨앗 +${Math.min(E.END, game.time[AI] + 1) - game.time[ME]})`;
  }

  function clearSel() { selK = null; rot = 0; flip = false; anchor = null; }

  function onPiece(k) {
    if (!myTurn() || patchMode()) return;
    if (selK === k) { clearSel(); render(); return; }
    selK = k; rot = 0; flip = false;
    sfx('pick');
    render();
  }

  function onCell(i) {
    if (!myTurn()) return;
    if (patchMode()) {
      if (game.boards[ME][i] !== null) return;
      apply({ type: 'patch', cell: i });
      return;
    }
    if (selK === null) return;
    anchor = [Math.floor(i / 8), i % 8];
    render();
  }

  $('rot-btn').addEventListener('click', () => { if (selK === null) return; rot = (rot + 1) % 4; sfx('rotate'); render(); });
  $('flip-btn').addEventListener('click', () => { if (selK === null) return; flip = !flip; sfx('rotate'); render(); });
  $('place-btn').addEventListener('click', () => { const pv = preview(); if (pv && pv.ok) apply(pv.move); });
  $('rest-btn').addEventListener('click', () => { if (myTurn() && !patchMode()) apply({ type: 'rest' }); });

  async function apply(move) {
    clearSel();
    const ev = game.play(move);
    await handleEvents(ev);
    await runAI();
  }

  async function handleEvents(ev) {
    const msgs = [];
    for (const e of ev) {
      const mine = e.player === ME;
      if (e.type === 'buy') sfx('place');
      if (e.type === 'rest') { sfx('rest'); if (!mine) msgs.push(`저녁 정원이 <b>쉬며</b> 씨앗 ${e.steps}개를 받았어요`); }
      if (e.type === 'placePatch') sfx('place');
      if (e.type === 'harvest' && e.seeds > 0) { sfx('harvest'); msgs.push(`${mine ? '🌼 수확!' : '저녁 정원 수확:'} 씨앗 <b>+${e.seeds}</b>`); }
      if (e.type === 'patch') { sfx('patch'); msgs.push(mine ? '🌱 <b>새싹 화분</b>을 받았어요! 빈칸에 놓으세요' : '저녁 정원이 <b>새싹 화분</b>을 받았어요'); }
      if (e.type === 'patchLost') msgs.push('빈칸이 없어 새싹 화분을 버렸어요');
      if (e.type === 'bonus') { sfx('bonus'); msgs.push(`${mine ? '🌸 내가' : '저녁 정원이'} <b>꽃길 보너스 +5</b>를 받았어요`); }
    }
    render();
    for (const m of msgs) await toast(m, 1100);
    const over = ev.find((e) => e.type === 'gameOver');
    if (over) { await sleep(reduced ? 200 : 600); showEnd(over); }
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
    const s = over.scores;
    $('end-title').textContent = over.winner === ME ? '🌸 승리!' : '저녁 정원 승리';
    $('end-reason').textContent = s[0].total === s[1].total ? '점수가 같아 먼저 철을 마친 정원이 이겼어요' : '씨앗 − 빈칸×2 + 꽃길 보너스';
    const row = (name, p) => `<tr class="${over.winner === p ? 'win' : ''}"><td>${name}</td><td>${s[p].seeds}</td><td>−${s[p].empty * 2}</td><td>${s[p].bonus ? '+5' : '–'}</td><td><b>${s[p].total}</b></td></tr>`;
    $('result-table').innerHTML = '<tr><th></th><th>씨앗</th><th>빈칸</th><th>꽃길</th><th>합계</th></tr>' + row('아침(나)', ME) + row('저녁(AI)', AI);
    if (!practice) $('end-modal').hidden = false;
    sfx(over.winner === ME ? 'win' : 'lose');
  }

  function reset() { token++; busy = false; clearSel(); practice = false; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.GardenGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('ai-label').textContent = aiWeights ? '🧠 학습 AI' : 'AI';
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    runAI();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'garden', gameName: '정원사의 시간', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.GardenAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.GardenAudio) window.GardenAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.GardenAudio) window.GardenAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.GardenGame({ seed: 1 });
  render();

  function startPractice(g) {
    reset();
    practice = true;
    aiWeights = null;
    game = g;
    $('ai-label').textContent = 'AI';
    $('start-modal').hidden = true; $('end-modal').hidden = true; $('rules-modal').hidden = true;
    render();
    runAI();
  }
  window.GardenUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice,
    getSelK: () => selK, getAnchor: () => (anchor ? anchor.slice() : null), getOrient: () => { const id = selId(); return id === null || id === undefined ? -1 : orientIndex(id); },
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
