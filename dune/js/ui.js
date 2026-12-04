/* 사막 대상 화면: 나(좌석 0) vs AI 대상 사미라(좌석 1). 엔진 DuneEngine, AI DuneAI(없으면 대체 AI), 소리 DuneAudio(있으면). */
(function () {
  'use strict';
  const E = window.DuneEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 200 : 520;
  const ME = 0, AI = 1;
  const GK = ['d', 's', 'p', 'g'], GN = ['대추', '소금', '향료', '금'];
  const TRIBE = ['야자', '소금광', '향신', '별빛', '샘'];
  const ACT_TEXT = ['대추 2', '소금 1', '향료 1', '금 1', '대추·소금', '짓기', '향료·대추', '소금·향료', '뽑기', '향료 2', '금 1', '짓기'];

  let game = null, busy = false, token = 0, practice = false;
  let sel = null; // 짓기 때 고른 손 카드 id
  const sfx = (n) => { try { window.DuneAudio && window.DuneAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/bg.webp', () => $('app') && $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const ms = g.legalMoves();
    if (g.phase === 'claim') return ms.find((m) => m.act === 'buy') || ms.find((m) => m.act === 'hold') || ms[ms.length - 1];
    if (g.phase === 'build') return ms[0];
    return ms[Math.floor(Math.random() * ms.length)];
  }
  let aiOverride = null, aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.DuneAI && window.DuneAI.choose ? window.DuneAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  const myTurn = () => !!game && !game.isOver && game.current === ME && !busy;
  const has = (m) => game.legalMoves().some((x) => x.type === m.type && x.a === m.a && x.card === m.card && x.act === m.act);
  const gd = (k, n) => `<span class="gd ${GK[k]}"><i></i><b>${n}</b></span>`;
  const goodsHtml = (v) => v.map((n, k) => gd(k, n)).join('');
  const costHtml = (c) => c.map((n, k) => (n ? gd(k, n) : '')).join('');
  const cardInner = (id) => { const c = E.CARDS[id]; return `<i class="crest"></i><b class="pts">${c.pts}</b><span class="cost">${costHtml(c.cost)}</span>`; };
  const cardLabel = (id) => { const c = E.CARDS[id]; return `${TRIBE[c.tribe]} 마을 ${c.pts}점, 값 ${c.cost.map((n, k) => (n ? GN[k] + ' ' + n : '')).filter(Boolean).join(' ')}`; };

  function actInner(a) {
    const A = E.ACTIONS[a];
    const ico = A.gain ? A.gain.map((n, k) => (n ? `<span class="ico gd ${GK[k]}"><i></i>${n > 1 ? `<b>${n}</b>` : ''}</span>` : '')).join('') : `<span class="ico ${A.build ? 'build' : 'draw'}"></span>`;
    return `${ico}<small>${ACT_TEXT[a]}</small>`;
  }

  function render() {
    if (!game) return;
    const mine = myTurn();
    const placing = game.phase === 'place';
    const legalA = new Set(mine && placing ? game.legalMoves().filter((m) => m.type === 'place').map((m) => m.a) : []);
    const myCl = new Set(game.claims(ME)), aiCl = new Set(game.claims(AI));
    const focus = game.phase === 'claim' && game.pending ? game.pending.ci : -1;
    // 판
    let html = '';
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      if ((r === 0 || r === 4) && (c === 0 || c === 4)) { html += '<div class="corner"></div>'; continue; }
      const a = E.CELL.findIndex(([y, x]) => y === r && x === c);
      if (a >= 0) {
        const v = game.caravans[a];
        const cls = ['act'];
        if (game.phase !== 'over' && a === game.storm) cls.push('storm');
        if (legalA.has(a)) cls.push('can');
        else if (mine && placing && v === null && a !== game.storm && game.caravans[E.OPP[a]] === AI) cls.push('no');
        if (game.phase === 'build' && game.pending && game.pending.a === a) cls.push('can');
        html += `<button type="button" class="${cls.join(' ')}" data-a="${a}" aria-label="${ACT_TEXT[a]}${a === game.storm ? ', 모래폭풍' : ''}${v === null ? '' : v === ME ? ', 내 대상' : ', 상대 대상'}">${actInner(a)}${v === null ? '' : `<i class="camel ${v === ME ? 'a' : 'b'}"></i>`}</button>`;
      } else {
        const ci = (r - 1) * 3 + (c - 1), id = game.center[ci];
        if (id === null) { html += `<button type="button" class="mk empty" data-ci="${ci}" aria-label="빈 칸" disabled></button>`; continue; }
        const cls = ['mk', 'tribe' + E.CARDS[id].tribe];
        if (myCl.has(ci)) cls.push('mine');
        if (aiCl.has(ci)) cls.push('theirs');
        if (ci === focus) cls.push('focus');
        if (game.canAfford(ME, id)) cls.push('afford');
        html += `<button type="button" class="${cls.join(' ')}" data-ci="${ci}" aria-label="${cardLabel(id)}">${cardInner(id)}</button>`;
      }
    }
    $('board').innerHTML = html;
    $('board').querySelectorAll('.act').forEach((b) => b.addEventListener('click', () => onAct(Number(b.dataset.a))));
    // 손
    const building = mine && game.phase === 'build';
    let hh = game.hands[ME].map((id) => {
      const ok = game.canAfford(ME, id);
      return `<button type="button" class="hc tribe${E.CARDS[id].tribe}${id === sel ? ' sel' : ''}${ok ? ' afford' : ''}" data-id="${id}" aria-label="${cardLabel(id)}">${cardInner(id)}</button>`;
    }).join('');
    for (let k = game.hands[ME].length; k < E.HAND_MAX; k++) hh += '<div class="hc slot"></div>';
    $('hand').innerHTML = hh;
    $('hand').querySelectorAll('button.hc').forEach((b) => { b.disabled = !building; b.addEventListener('click', () => onHand(Number(b.dataset.id))); });
    // 지은 카드
    const cnt = [0, 0, 0, 0, 0]; game.table[ME].forEach((id) => cnt[E.CARDS[id].tribe]++);
    $('table').innerHTML = game.table[ME].map((id) => `<i class="chip tribe${E.CARDS[id].tribe}" title="${TRIBE[E.CARDS[id].tribe]}"></i>`).join('') +
      `<span id="sets">세트 ${Math.min(...cnt)} · 마을 ${cnt.filter((n) => n > 0).length}/5</span>`;
    // 정보
    const sc = game.scores();
    $('rival-goods').innerHTML = goodsHtml(game.goods[AI]);
    $('my-goods').innerHTML = goodsHtml(game.goods[ME]);
    $('rival-table').textContent = String(game.table[AI].length);
    $('rival-hand').textContent = String(game.hands[AI].length);
    $('rival-score').textContent = `${sc[AI]}점`;
    $('my-score').textContent = `${sc[ME]}점`;
    $('round-no').textContent = String(Math.min(game.round + 1, E.ROUNDS));
    $('deck-left').textContent = String(game.deck.length);
    $('rival').classList.toggle('turn', !game.isOver && game.current === AI);
    $('my-side').classList.toggle('turn', mine);
    // 결정 버튼
    const claiming = mine && game.phase === 'claim';
    $('choice').hidden = !(claiming || building);
    $('buy-btn').hidden = !claiming; $('hold-btn').hidden = !claiming; $('build-btn').hidden = !building;
    if (claiming) {
      $('buy-btn').disabled = !has({ type: 'claim', act: 'buy' });
      $('hold-btn').disabled = !has({ type: 'claim', act: 'hold' });
    }
    if (building) $('build-btn').disabled = !(sel !== null && has({ type: 'build', card: sel }));
    $('skip-btn').textContent = building ? '안 짓기' : '넘기기';
    // 상태
    const s = $('status');
    const left = mine && placing ? 3 - game.placed[ME] : 0;
    if (game.isOver) s.innerHTML = game.winner === ME ? '<b>사막의 큰 상인이 되었어요!</b>' : game.winner === AI ? '<b>사미라가 이겼어요</b>' : '<b>무승부</b>';
    else if (game.current === AI) s.innerHTML = '<b>사미라</b>가 길을 고르는 중…';
    else if (placing) s.innerHTML = legalA.size ? `<b>대상 ${left}명</b>을 행동 칸에 보내세요` : '놓을 칸이 없어요';
    else if (claiming) s.innerHTML = `교차한 카드! <b>사기</b>·<b>찜하기</b>·<b>넘기기</b> 중 고르세요`;
    else if (building) s.innerHTML = sel === null ? '<b>짓기</b>: 손에서 지을 카드를 고르세요' : '<b>⛺ 짓기</b>를 누르세요';
    else s.innerHTML = '…';
  }

  function onAct(a) {
    if (!myTurn() || game.phase !== 'place' || !has({ type: 'place', a })) return;
    apply({ type: 'place', a });
  }
  function onHand(id) {
    if (!myTurn() || game.phase !== 'build') return;
    sel = sel === id ? null : id;
    sfx('pick');
    render();
  }
  $('buy-btn').addEventListener('click', () => { if (myTurn() && has({ type: 'claim', act: 'buy' })) apply({ type: 'claim', act: 'buy' }); });
  $('hold-btn').addEventListener('click', () => { if (myTurn() && has({ type: 'claim', act: 'hold' })) apply({ type: 'claim', act: 'hold' }); });
  $('skip-btn').addEventListener('click', () => {
    if (!myTurn()) return;
    if (game.phase === 'claim') apply({ type: 'claim', act: 'skip' });
    else if (game.phase === 'build') apply({ type: 'build', card: null });
  });
  $('build-btn').addEventListener('click', () => { if (myTurn() && sel !== null && has({ type: 'build', card: sel })) apply({ type: 'build', card: sel }); });
  if (!game) { /* 초기화는 아래 */ }

  async function apply(move) {
    sel = null;
    const ev = game.play(move);
    await handleEvents(ev);
    await runAI();
  }

  async function handleEvents(ev) {
    const my = token;
    const msgs = [];
    busy = true;
    for (const e of ev) {
      const ai = e.player === AI;
      if (e.type === 'place') sfx('place');
      if (e.type === 'gain') sfx('gain');
      if (e.type === 'draw' && e.card !== null) { sfx('draw'); if (!ai) msgs.push('📜 카드 1장을 손에 넣었어요'); }
      if (e.type === 'buy') { sfx('buy'); msgs.push(`${ai ? '사미라가' : '🪙'} <b>${TRIBE[E.CARDS[e.card].tribe]}</b> 카드를 샀어요 (+${E.CARDS[e.card].pts})`); }
      if (e.type === 'hold') { sfx('hold'); msgs.push(`${ai ? '사미라가' : '📜'} <b>${TRIBE[E.CARDS[e.card].tribe]}</b> 카드를 찜했어요`); }
      if (e.type === 'build') { if (e.card !== null) { sfx('build'); msgs.push(`${ai ? '사미라가' : '⛺'} <b>${TRIBE[E.CARDS[e.card].tribe]}</b> 카드를 지었어요`); } }
      if (e.type === 'roundEnd' && e.round < E.ROUNDS - 1 && !ev.some((x) => x.type === 'gameOver')) { sfx('storm'); msgs.push(`🌪 라운드 ${e.round + 1} 끝 · 모래폭풍이 옮겨 가요`); }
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
      await sleep(game.phase === 'place' ? AI_THINK : AI_THINK * 0.7); if (my !== token) return;
      const ev = game.play(aiChoose(game));
      await handleEvents(ev); if (my !== token) return;
    }
    busy = false;
    render();
  }

  function breakdown(p) {
    const cnt = [0, 0, 0, 0, 0]; let pts = 0;
    game.table[p].forEach((id) => { cnt[E.CARDS[id].tribe]++; pts += E.CARDS[id].pts; });
    const sets = Math.min(...cnt), gold = Math.floor(game.goods[p][3] / 2);
    return `카드 ${pts} + 세트 ${sets}×4 + 금 ${gold} = <b>${pts + sets * 4 + gold}점</b>`;
  }
  function showEnd() {
    const w = game.winner;
    $('end-title').textContent = w === ME ? '🐪 사막의 큰 상인!' : w === AI ? '사미라의 승리' : '무승부';
    $('end-score').innerHTML = `<p>나: ${breakdown(ME)}</p><p>사미라: ${breakdown(AI)}</p>`;
    if (!practice) $('end-modal').hidden = false;
    sfx(w === ME ? 'win' : 'lose');
  }

  function reset() { token++; busy = false; sel = null; practice = false; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.DuneGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    runAI();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'dune', gameName: '사막 대상', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.DuneAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.DuneAudio) window.DuneAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.DuneAudio) window.DuneAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.DuneGame({ seed: 1 });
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
  window.DuneUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice, getSel: () => sel,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
