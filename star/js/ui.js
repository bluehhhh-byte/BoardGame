/* 별빛 공방 화면: 사람(새벽 공방, 좌석 0) vs AI(황혼 공방, 좌석 1). 엔진 StarforgeEngine, AI StarforgeAI(없으면 대체 AI), 소리 StarforgeAudio(있으면). */
(function () {
  'use strict';
  const E = window.StarforgeEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 250 : 650;
  const ME = 0, AI = 1;
  const GEM = ['홍옥', '청옥', '녹옥', '황옥', '자수정', '별가루'];
  const TIER = ['Ⅰ', 'Ⅱ', 'Ⅲ'];

  let game = null, busy = false, token = 0, practice = false;
  let selCells = [], selCard = null;
  const sfx = (n) => { try { window.StarforgeAudio && window.StarforgeAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/bg.webp', () => $('app') && $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const ms = g.legalMoves(), me = g.current;
    let best = ms[0], bv = -1e9;
    for (const m of ms) {
      let v = Math.random();
      if (m.type === 'build') { const c = E.CARDS[m.card]; v += 10 + c.stars * 3 + c.crowns * 2; }
      if (m.type === 'take') v += m.cells.length;
      const t = g.clone(); t.play(m); if (t.isOver && t.winner === me) v += 1000;
      if (v > bv) { bv = v; best = m; }
    }
    return best;
  }
  let aiOverride = null, aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.StarforgeAI && window.StarforgeAI.choose ? window.StarforgeAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  // ── 광맥 (한 번 만든다) ──
  const cells = [];
  (function buildGrid() {
    const grid = $('grid');
    for (let i = 0; i < 16; i++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cell'; b.dataset.i = String(i);
      b.addEventListener('click', () => onCell(i));
      grid.appendChild(b);
      cells.push(b);
    }
  }());

  const myTurn = () => !!game && !game.isOver && game.current === ME && !busy;
  const legal = () => (myTurn() ? game.legalMoves() : []);
  const takeMoves = () => legal().filter((m) => m.type === 'take');
  const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  const isSubset = (a, b) => a.every((x) => b.includes(x));

  function cardHtml(id, extraCls) {
    if (id === null || id === undefined) return '<div class="card empty"></div>';
    const c = E.CARDS[id];
    const cost = c.cost.map((n, k) => (n ? `<span class="gem g${k}"><i>${n}</i></span>` : '')).join('');
    return `<button type="button" class="card c${c.color}${extraCls || ''}" data-id="${id}" aria-label="단계 ${TIER[c.tier]} ${GEM[c.color]} 설계도, 별 ${c.stars}${c.crowns ? ', 왕관 ' + c.crowns : ''}${c.ability === 'again' ? ', 한 번 더' : c.ability === 'steal' ? ', 훔치기' : ''}">` +
      (c.stars ? `<b class="st">${c.stars}</b>` : '') + (c.crowns ? '<i class="cr"></i>' : '') + (c.ability ? `<i class="ab ${c.ability}"></i>` : '') +
      `<span class="cost">${cost}</span></button>`;
  }
  const gemsHtml = (p) => game.crystals[p].map((n, k) => `<span class="gem g${k}${n ? '' : ' zero'}"><i>${n}</i></span>`).join('');
  const bonusHtml = (p) => game.bonus[p].map((n, k) => `<span class="bon c${k}${n ? '' : ' zero'}">${n}</span>`).join('');

  function render() {
    if (!game) return;
    const mine = myTurn();
    const ms = mine ? game.legalMoves() : [];
    const takes = ms.filter((m) => m.type === 'take');
    // 광맥
    cells.forEach((b, i) => {
      const v = game.grid[i];
      const sel = selCells.includes(i);
      const can = mine && !sel && takes.some((m) => m.cells.includes(i) && isSubset(selCells, m.cells));
      b.className = 'cell' + (sel ? ' sel' : '') + (can ? ' can' : '');
      b.innerHTML = v === null ? '' : `<span class="gem g${v}"></span>`;
      b.disabled = !(sel || can);
      b.setAttribute('aria-label', v === null ? '빈칸' : GEM[v]);
    });
    // 시장
    const mk = $('market');
    mk.innerHTML = [2, 1, 0].map((t) => `<div class="mrow t${t}">` + game.market[t].map((id) => cardHtml(id,
      (id !== null && mine && game.canAfford(ME, id) ? ' afford' : '') + (id !== null && id === selCard ? ' sel' : ''))).join('') + '</div>').join('');
    mk.querySelectorAll('button.card').forEach((b) => b.addEventListener('click', () => onCard(Number(b.dataset.id))));
    // 내 예약
    const rs = $('my-res');
    rs.innerHTML = game.reserved[ME].map((id) => cardHtml(id, (mine && game.canAfford(ME, id) ? ' afford' : '') + (id === selCard ? ' sel' : ''))).join('');
    rs.querySelectorAll('button.card').forEach((b) => b.addEventListener('click', () => onCard(Number(b.dataset.id))));
    // 정보
    $('my-crystals').innerHTML = gemsHtml(ME); $('opp-crystals').innerHTML = gemsHtml(AI);
    $('my-bonus').innerHTML = bonusHtml(ME); $('opp-bonus').innerHTML = bonusHtml(AI);
    $('my-stars').textContent = String(game.stars[ME]); $('opp-stars').textContent = String(game.stars[AI]);
    $('my-crowns').textContent = String(game.crowns[ME]); $('opp-crowns').textContent = String(game.crowns[AI]);
    $('opp-res').textContent = String(game.reserved[AI].length);
    $('opp-side').classList.toggle('turn', !game.isOver && game.current === AI);
    $('my-side').classList.toggle('turn', !game.isOver && game.current === ME);
    // 버튼
    $('take-btn').disabled = !(selCells.length && takes.some((m) => sameSet(m.cells, selCells)));
    $('build-btn').disabled = !(selCard !== null && ms.some((m) => m.type === 'build' && m.card === selCard));
    $('reserve-btn').disabled = !(selCard !== null && ms.some((m) => m.type === 'reserve' && m.card === selCard));
    $('cancel-btn').disabled = !(selCells.length || selCard !== null);
    // 상태
    const s = $('status');
    if (game.isOver) s.innerHTML = '<b>게임 끝</b>';
    else if (game.current === AI) s.innerHTML = '<b>황혼 공방</b> 작업 중…';
    else if (selCells.length) s.innerHTML = `<b>${selCells.length}칸</b> 골랐어요 · 한 줄로 최대 3칸, <b>⛏ 채굴</b>`;
    else if (selCard !== null) s.innerHTML = `<b>${GEM[E.CARDS[selCard].color]} 설계도</b> · <b>🔨 건설</b> 또는 <b>📜 예약</b>`;
    else s.innerHTML = '<b>내 차례</b> · 광맥 칸이나 설계도를 고르세요';
  }

  function onCell(i) {
    if (!myTurn()) return;
    selCard = null;
    if (selCells.includes(i)) selCells = selCells.filter((x) => x !== i);
    else {
      const next = selCells.concat(i).sort((a, b) => a - b);
      selCells = takeMoves().some((m) => isSubset(next, m.cells)) ? next : [i];
    }
    sfx('pick');
    render();
  }

  function onCard(id) {
    if (!myTurn()) return;
    selCells = [];
    selCard = selCard === id ? null : id;
    sfx('pick');
    render();
  }

  $('take-btn').addEventListener('click', () => {
    const m = takeMoves().find((x) => sameSet(x.cells, selCells));
    if (m) apply(m);
  });
  $('build-btn').addEventListener('click', () => {
    const opts = legal().filter((m) => m.type === 'build' && m.card === selCard);
    if (!opts.length) return;
    // 훔치기: 상대가 가장 많이 가진 색(같으면 앞 색)
    const pick = opts.reduce((a, b) => (b.steal !== null && (a.steal === null || game.crystals[AI][b.steal] > game.crystals[AI][a.steal]) ? b : a));
    apply(pick);
  });
  $('reserve-btn').addEventListener('click', () => {
    const m = legal().find((x) => x.type === 'reserve' && x.card === selCard);
    if (m) apply(m);
  });
  $('cancel-btn').addEventListener('click', () => { selCells = []; selCard = null; render(); });

  async function apply(move) {
    selCells = []; selCard = null;
    const ev = game.play(move);
    await handleEvents(ev);
    await afterTurn();
  }

  // 내 차례에 할 수 있는 게 쉬기뿐이면 자동으로 넘긴다
  async function afterTurn() {
    const my = token;
    await runAI(); if (my !== token) return;
    if (game && !game.isOver && game.current === ME) {
      const ms = game.legalMoves();
      if (ms.length === 1 && ms[0].type === 'pass') {
        await toast('할 수 있는 일이 없어 <b>쉬어 갑니다</b>', 1200); if (my !== token) return;
        const ev = game.play(ms[0]);
        await handleEvents(ev); if (my !== token) return;
        await afterTurn();
      }
    }
  }

  async function handleEvents(ev) {
    let msg = null;
    for (const e of ev) {
      const who = e.player === ME ? '나' : '황혼 공방';
      if (e.type === 'take') sfx('take');
      if (e.type === 'reserve') { sfx(e.dust !== null ? 'dust' : 'reserve'); if (e.player === AI) msg = `황혼 공방이 <b>${GEM[E.CARDS[e.card].color]} 설계도</b>를 예약했어요`; }
      if (e.type === 'build') { sfx('build'); if (e.player === AI) msg = `황혼 공방이 <b>${GEM[E.CARDS[e.card].color]} 설계도</b>를 지었어요`; }
      if (e.type === 'steal') { sfx('steal'); msg = `${who}가 <b>${GEM[e.color]}</b> 1개를 훔쳤어요`; }
      if (e.type === 'again') { sfx('again'); msg = `${who}의 설계도 능력: <b>한 번 더!</b>`; }
      if (e.type === 'pass' && e.player === AI) msg = '황혼 공방은 <b>쉬어 갑니다</b>';
    }
    render();
    if (msg) await toast(msg, 1100);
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
    const why = { stars: '별 15개를 모았어요', crowns: '왕관 5개를 모았어요', limit: '정해진 차례가 끝나 별·왕관으로 판정했어요' };
    $('end-title').textContent = over.winner === ME ? '✨ 승리!' : over.winner === AI ? '황혼 공방 승리' : '무승부';
    $('end-reason').textContent = why[over.reason] || '';
    const row = (name, p, w) => `<tr class="${w ? 'win' : ''}"><td>${name}</td><td>${game.stars[p]}</td><td>${game.crowns[p]}</td><td>${game.built[p].length}</td></tr>`;
    $('result-table').innerHTML = '<tr><th></th><th>별</th><th>왕관</th><th>설계도</th></tr>' + row('새벽(나)', ME, over.winner === ME) + row('황혼(AI)', AI, over.winner === AI);
    if (!practice) $('end-modal').hidden = false;
    sfx(over.winner === ME ? 'win' : 'lose');
  }

  function reset() { token++; busy = false; selCells = []; selCard = null; practice = false; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.StarGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('ai-label').textContent = aiWeights ? '🧠 학습 AI' : 'AI';
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    afterTurn();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'star', gameName: '별빛 공방', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.StarforgeAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.StarforgeAudio) window.StarforgeAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.StarforgeAudio) window.StarforgeAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.StarGame({ seed: 1 });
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
  window.StarforgeUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice,
    getSelCells: () => selCells.slice(), getSelCard: () => selCard,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
