/* 항구 상회 화면: 나(좌석 0) + AI 상인 로웰(1)·세라(2). 엔진 HarborEngine, AI HarborAI(없으면 대체 AI), 소리 HarborAudio(있으면).
   손 타일(또는 판의 그 칸)을 탭 = 고르기 → 한 번 더 탭 또는 [놓기] = 놓기(설립이면 상회 고르기 창). 그다음 상회 표의 −/+로 지분 사기. */
(function () {
  'use strict';
  const E = window.HarborEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 200 : 520;
  const ME = 0;
  const NAMES = ['나', '로웰', '세라'];
  const CO = ['등대', '돛', '닻', '고래', '진주'];
  const who = (p) => (p === ME ? '내가' : `${NAMES[p]}가`);

  let game = null, busy = false, token = 0, practice = false;
  let sel = null, counts = [0, 0, 0, 0, 0], last = [], flash = [];
  const sfx = (n) => { try { window.HarborAudio && window.HarborAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/bg.webp', () => $('app') && $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const ms = g.legalMoves();
    if (g.phase === 'buy') return ms[Math.floor(Math.random() * ms.length)];
    return ms[Math.floor(Math.random() * ms.length)];
  }
  let aiOverride = null, aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.HarborAI && window.HarborAI.choose ? window.HarborAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  const myTurn = () => !!game && !game.isOver && game.current === ME && !busy;
  const placeMoves = () => (myTurn() && game.phase === 'place' ? game.legalMoves() : []);
  const canTile = (t) => placeMoves().some((m) => m.type === 'place' && m.tile === t);
  const buyCost = () => counts.reduce((s, n, k) => s + (n ? n * E.price(k, game.size[k]) : 0), 0);
  const buyLegal = (c) => game.legalMoves().some((m) => m.counts.join() === c.join());
  const chips = (p) => game.shares[p].map((n, k) => (n ? `<i class="sh k${k}">${n}</i>` : '')).join('') || '<i class="sh none">—</i>';

  function render() {
    if (!game) return;
    const mine = myTurn();
    const placing = mine && game.phase === 'place', buying = mine && game.phase === 'buy';
    const hand = new Set(game.hands[ME]);
    let html = '';
    for (let i = 0; i < E.CELLS; i++) {
      const v = game.board[i], cls = ['cell'];
      if (v === E.LOOSE) cls.push('loose');
      else if (v !== null) { cls.push('k' + v); if (game.size[v] >= E.SAFE) cls.push('safe'); }
      if (hand.has(i)) { cls.push('mine'); if (placing && canTile(i)) cls.push('can'); }
      if (sel === i) cls.push('sel');
      if (last.includes(i)) cls.push('last');
      if (flash.includes(i)) cls.push('flash');
      const desc = v === null ? (hand.has(i) ? ', 내 타일' : '') : v === E.LOOSE ? ', 외톨이' : `, ${CO[v]} 상회`;
      html += `<button type="button" class="${cls.join(' ')}" data-i="${i}" aria-label="${E.cellName(i)}${desc}">${E.cellName(i)}</button>`;
    }
    $('board').innerHTML = html;
    $('board').querySelectorAll('.cell').forEach((b) => b.addEventListener('click', () => onTile(Number(b.dataset.i))));
    // 손
    $('hand').innerHTML = game.hands[ME].map((t) => `<button type="button" class="tile${sel === t ? ' sel' : ''}${placing && !canTile(t) ? ' bad' : ''}" data-t="${t}">${E.cellName(t)}</button>`).join('');
    $('hand').querySelectorAll('.tile').forEach((b) => { b.disabled = !placing; b.addEventListener('click', () => onTile(Number(b.dataset.t))); });
    $('my-money').textContent = `${game.money[ME]}냥`;
    // AI 줄
    for (const p of [1, 2]) {
      $(`r${p}-money`).textContent = `${game.money[p]}냥`;
      $(`r${p}-shares`).innerHTML = chips(p);
      $(`r${p}-hand`).textContent = `타일 ${game.hands[p].length}`;
      $(`rival-${p}`).classList.toggle('turn', !game.isOver && game.current === p);
    }
    $('my-side').classList.toggle('turn', !game.isOver && game.current === ME);
    // 상회 표
    $('companies').classList.toggle('buying', buying);
    $('companies').querySelectorAll('.co').forEach((row) => {
      const k = Number(row.dataset.k), sz = game.size[k];
      row.classList.toggle('gone', sz === 0);
      row.classList.toggle('safe', sz >= E.SAFE);
      row.querySelector('.co-size').textContent = sz ? `${sz}칸` : '—';
      row.querySelector('.co-price').textContent = sz ? `${E.price(k, sz)}냥` : `${E.price(k, 2)}~`;
      row.querySelector('.co-mine').textContent = game.shares[ME][k] || '';
      row.querySelector('.co-bank').textContent = game.bank[k];
      row.querySelector('.n').textContent = counts[k] || '';
      const up = counts.slice(); up[k]++;
      row.querySelector('.plus').disabled = !buying || !buyLegal(up);
      row.querySelector('.minus').disabled = !buying || !counts[k];
    });
    // 버튼
    const n = counts.reduce((a, b) => a + b, 0);
    const onlySkip = placing && game.legalMoves().every((m) => m.type === 'skip');
    $('place-btn').hidden = buying; $('skip-btn').hidden = buying || !onlySkip;
    $('place-btn').disabled = !placing || sel === null;
    $('skip-btn').disabled = !onlySkip;
    $('buy-total').hidden = !buying; $('buy-btn').hidden = !buying; $('nobuy-btn').hidden = !buying;
    $('buy-total').textContent = `합계 ${buyCost()}냥 · ${n}장`;
    $('buy-btn').disabled = !buying || n === 0;
    $('nobuy-btn').disabled = !buying;
    // 상태
    const s = $('status');
    if (game.isOver) s.innerHTML = game.winners.includes(ME) ? '<b>항구의 큰손 — 승리!</b>' : `<b>${game.winners.map((p) => NAMES[p]).join('·')}</b>의 승리`;
    else if (game.current !== ME) s.innerHTML = `<b>${NAMES[game.current]}</b>가 장부를 보는 중…`;
    else if (game.phase === 'buy') s.innerHTML = '<b>지분 사기</b> · 상회 표의 <b>+</b>로 3장까지 (안 사도 돼요)';
    else if (onlySkip) s.innerHTML = '놓을 수 있는 타일이 없어요 · <b>건너뛰기</b>';
    else if (sel !== null) {
      const a = game.analyze(sel);
      const tip = { loose: '외톨이로 놓여요', found: '<b>새 상회</b>를 세워요(공짜 지분 1장)', grow: `<b>${CO[a.companies[0]]}</b> 상회가 커져요`, merge: `<b>${CO[a.survivor]}</b>가 ${a.companies.filter((k) => k !== a.survivor).map((k) => CO[k]).join('·')}를 <b>흡수</b>해요` }[a.kind] || '';
      s.innerHTML = `${E.cellName(sel)}: ${tip} · 한 번 더 누르거나 <b>놓기</b>`;
    } else s.innerHTML = '<b>내 차례</b> · 놓을 타일을 고르세요';
  }

  function onTile(t) {
    if (!myTurn() || game.phase !== 'place' || !game.hands[ME].includes(t)) return;
    if (!canTile(t)) { toast(game.analyze(t).kind === 'blocked' ? '상회 5곳이 모두 있어서 새 상회를 못 세워요' : '안전한 상회 둘을 잇는 타일은 못 놓아요', 1200); return; }
    if (sel === t) { place(); return; }
    sel = t; sfx('pick'); render();
  }

  function place() {
    if (!myTurn() || sel === null) return;
    const ms = placeMoves().filter((m) => m.tile === sel);
    if (!ms.length) return;
    if (ms[0].found === undefined) { apply(ms[0]); return; }
    $('found-opts').innerHTML = ms.map((m) => `<button type="button" class="found-opt k${m.found}" data-k="${m.found}"><span class="emb"></span>${CO[m.found]}</button>`).join('');
    $('found-opts').querySelectorAll('.found-opt').forEach((b) => b.addEventListener('click', () => {
      $('found-modal').hidden = true;
      apply({ type: 'place', tile: sel, found: Number(b.dataset.k) });
    }));
    $('found-modal').hidden = false;
  }
  $('place-btn').addEventListener('click', place);
  $('skip-btn').addEventListener('click', () => { if (myTurn() && game.phase === 'place') apply({ type: 'skip' }); });
  $('companies').querySelectorAll('.co').forEach((row) => {
    const k = Number(row.dataset.k);
    row.querySelector('.plus').addEventListener('click', () => { if (!myTurn() || game.phase !== 'buy') return; const up = counts.slice(); up[k]++; if (buyLegal(up)) { counts = up; sfx('pick'); render(); } });
    row.querySelector('.minus').addEventListener('click', () => { if (!myTurn() || game.phase !== 'buy' || !counts[k]) return; counts[k]--; render(); });
  });
  $('buy-btn').addEventListener('click', () => { if (myTurn() && game.phase === 'buy') apply({ type: 'buy', counts: counts.slice() }); });
  $('nobuy-btn').addEventListener('click', () => { if (myTurn() && game.phase === 'buy') apply({ type: 'buy', counts: [0, 0, 0, 0, 0] }); });

  async function apply(move) {
    sel = null; counts = [0, 0, 0, 0, 0];
    const ev = game.play(move);
    await handleEvents(ev);
    await runAI();
  }

  async function handleEvents(ev) {
    const my = token;
    const msgs = [];
    busy = true;
    for (const e of ev) {
      if (e.type === 'place') { last = [e.tile]; flash = []; sfx('place'); }
      if (e.type === 'found') { sfx('found'); msgs.push(`⚑ ${who(e.player)} <b>${CO[e.k]}</b> 상회를 세웠어요`); }
      if (e.type === 'grow') sfx('grow');
      if (e.type === 'bonus' && !ev.some((x) => x.type === 'gameOver')) {
        const got = e.pay.map((v, q) => (v ? `${NAMES[q]} +${v}` : '')).filter(Boolean).join(', ');
        msgs.push(`💰 <b>${CO[e.k]}</b> 주주 보너스: ${got || '받는 사람 없음'}`);
      }
      if (e.type === 'merge') {
        sfx('merge');
        flash = game.board.map((v, i) => (v === e.survivor ? i : -1)).filter((i) => i >= 0);
        const sold = e.sold.map((v, q) => (v ? `${NAMES[q]} ${v}장` : '')).filter(Boolean).join(', ');
        msgs.push(`⚓ <b>${CO[e.survivor]}</b>가 <b>${CO[e.defunct]}</b>를 흡수! 지분 ${e.price}냥에 매각${sold ? ` (${sold})` : ''}`);
      }
      if (e.type === 'buy') {
        if (e.cost) sfx('buy');
        if (e.player !== ME && e.cost) msgs.push(`${NAMES[e.player]}: ${e.counts.map((n, k) => (n ? `${CO[k]} ${n}장` : '')).filter(Boolean).join(', ')} 샀어요`);
      }
      if (e.type === 'skip') { sfx('skip'); if (e.player !== ME) msgs.push(`${NAMES[e.player]}: 놓을 타일이 없어 건너뜀`); }
      if (e.type === 'dead' && e.player === ME) msgs.push(`못 쓰는 타일 ${e.tiles.map(E.cellName).join(', ')}을 버리고 새로 뽑았어요`);
    }
    render();
    for (const m of msgs) { await toast(m, 1150); if (my !== token) return; }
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
    while (game && !game.isOver && game.current !== ME) {
      busy = true; render();
      await sleep(AI_THINK); if (my !== token) return;
      const ev = game.play(aiChoose(game));
      await handleEvents(ev); if (my !== token) return;
    }
    busy = false;
    render();
  }

  function showEnd() {
    const order = [0, 1, 2].sort((a, b) => game.money[b] - game.money[a]);
    const win = game.winners.includes(ME);
    $('end-title').textContent = win ? (game.winners.length > 1 ? '⚓ 공동 1위!' : '⚓ 항구의 큰손!') : `${game.winners.map((p) => NAMES[p]).join('·')}의 승리`;
    $('end-score').innerHTML = order.map((p, r) => `<p>${r + 1}위 ${NAMES[p]}: <b>${game.money[p]}냥</b></p>`).join('') +
      '<p class="small">끝에 모든 상회의 주주 보너스를 주고 지분을 팔았어요.</p>';
    if (!practice) $('end-modal').hidden = false;
    sfx(win ? 'win' : 'lose');
  }

  function reset() { token++; busy = false; sel = null; counts = [0, 0, 0, 0, 0]; last = []; flash = []; practice = false; $('found-modal').hidden = true; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.HarborGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    runAI();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'harbor', gameName: '항구 상회', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.HarborAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.HarborAudio) window.HarborAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.HarborAudio) window.HarborAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.HarborGame({ seed: 1 });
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
  window.HarborUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice,
    getSel: () => sel, getCounts: () => counts.slice(),
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
