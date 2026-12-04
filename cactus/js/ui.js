/* 선인장 선반 화면: 사람(좌석 0) vs AI 상인 3명(좌석 1~3). 엔진 CactusEngine, AI CactusAI(없으면 대체 AI), 소리 CactusAudio(있으면). */
(function () {
  'use strict';
  const E = window.CactusEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 150 : 380;
  const ME = 0;
  const NAMES = ['나', '선인장 할머니', '고슴도치', '모래 여우'];

  let game = null, busy = false, token = 0, practice = false;
  let sel = null; // 고른 손패 카드
  const sfx = (n) => { try { window.CactusAudio && window.CactusAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/bg.webp', () => $('app') && $('app').classList.add('imgs'));

  // 대체 AI: 줄 끝과 가장 가깝고 안전한 카드, 줄은 가시가 가장 적은 줄
  function fallbackChoose(g) {
    const ms = g.legalMoves();
    if (g.phase === 'row') {
      let best = ms[0], bv = 1e9;
      for (const m of ms) { const v = g.rows[m.row].reduce((a, c) => a + E.thorns(c), 0); if (v < bv) { bv = v; best = m; } }
      return best;
    }
    let best = ms[0], bv = 1e9;
    for (const m of ms) {
      const c = m.card;
      let gap = 99, full = false;
      for (const r of g.rows) { const end = r[r.length - 1]; if (end < c && c - end < gap) { gap = c - end; full = r.length === E.ROW_MAX; } }
      const v = (gap === 99 ? 30 : gap) + (full ? 50 : 0) + E.thorns(c) + Math.random();
      if (v < bv) { bv = v; best = m; }
    }
    return best;
  }
  let aiOverride = null, aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.CactusAI && window.CactusAI.choose ? window.CactusAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  const cardHtml = (c, tag, extra) => {
    const t = E.thorns(c);
    return tag === 'button'
      ? `<button type="button" class="card t${t}${extra || ''}" data-c="${c}" aria-label="${c}번 화분, 가시 ${t}"><b>${c}</b><i class="th">${t}</i></button>`
      : `<span class="card t${t}${extra || ''}"><b>${c}</b><i class="th">${t}</i></span>`;
  };

  const myPick = () => !!game && !game.isOver && !busy && game.phase === 'pick' && game.current === ME;
  const myRow = () => !!game && !game.isOver && !busy && game.phase === 'row' && game.current === ME;

  let hits = new Set();
  function render() {
    if (!game) return;
    // 상인
    $('opps').innerHTML = [1, 2, 3].map((p) => {
      const picked = game.phase !== 'over' && game.picks[p] !== null;
      return `<div class="opp${!game.isOver && game.current === p && !(game.phase === 'pick' && picked) ? ' turn' : ''}" data-p="${p}">` +
        `<span class="face ai-${p}"></span><span class="name">${NAMES[p]}</span><b class="pts">${game.score(p)}</b><i class="pearl">${game.pearls[p]}</i>` +
        `<span class="pick${picked ? ' on' : ''}"></span></div>`;
    }).join('');
    // 선반
    $('rows').innerHTML = game.rows.map((r, i) =>
      `<button type="button" class="shelf${r.length === E.ROW_MAX ? ' full' : ''}${myRow() ? ' pickable' : ''}${hits.has(i) ? ' hit' : ''}" data-r="${i}" aria-label="선반 ${i + 1}: ${r.join(', ')}">` +
      r.map((c) => cardHtml(c)).join('') + '<span class="slot"></span>'.repeat(Math.max(0, E.ROW_MAX - r.length)) + '</button>').join('');
    $('rows').querySelectorAll('.shelf').forEach((b) => { b.disabled = !myRow(); b.addEventListener('click', () => onRow(Number(b.dataset.r))); });
    // 손패
    const hand = game.hands[ME];
    $('hand').innerHTML = hand.map((c) => cardHtml(c, 'button', c === sel ? ' sel' : '')).join('');
    $('hand').querySelectorAll('.card').forEach((b) => { b.disabled = !myPick(); b.addEventListener('click', () => onCard(Number(b.dataset.c))); });
    $('play-btn').disabled = !(myPick() && sel !== null && hand.includes(sel));
    // 정보
    $('my-pts').textContent = String(game.score(ME));
    $('my-pearls').textContent = String(game.pearls[ME]);
    $('round-label').textContent = game.isOver ? '끝' : `${Math.min(game.round + 1, E.ROUNDS)}/${E.ROUNDS} 라운드 · ${game.trick + 1}/${E.HAND}`;
    $('my-side').classList.toggle('turn', myPick() || myRow());
    // 상태
    const s = $('status');
    if (game.isOver) s.innerHTML = '<b>시장 마감</b>';
    else if (game.phase === 'row' && game.current === ME) s.innerHTML = `<b>${game.pending}</b>은 어느 줄보다 작아요 · <b>떠안을 선반</b>을 고르세요`;
    else if (myPick()) s.innerHTML = sel === null ? '<b>내 차례</b> · 낼 화분을 고르세요' : `<b>${sel}</b> 화분 · <b>🪴 내기</b>를 누르세요`;
    else if (game.phase === 'row') s.innerHTML = `<b>${NAMES[game.current]}</b>이(가) 떠안을 선반을 고르는 중…`;
    else s.innerHTML = '상인들이 화분을 고르는 중…';
  }

  function onCard(c) {
    if (!myPick()) return;
    sel = sel === c ? null : c;
    sfx('pick');
    render();
  }
  $('play-btn').addEventListener('click', () => { if (myPick() && sel !== null) apply({ type: 'pick', card: sel }); });
  function onRow(r) { if (myRow()) apply({ type: 'row', row: r }); }

  async function apply(move) {
    sel = null;
    const ev = game.play(move);
    await handleEvents(ev);
    await runAI();
  }

  async function showReveal(picks) {
    const rv = $('reveal');
    rv.innerHTML = picks.map((c, p) => `<div class="rv"><span class="who">${NAMES[p]}</span>${cardHtml(c)}</div>`).join('');
    rv.hidden = false;
    sfx('reveal');
    await sleep(reduced ? 500 : 1300);
    rv.hidden = true;
  }

  async function handleEvents(ev) {
    const my = token;
    const msgs = [];
    hits = new Set();
    busy = true;
    for (const e of ev) {
      if (e.type === 'pick' && e.player !== ME) sfx('pick');
      if (e.type === 'reveal') { render(); await showReveal(e.picks); if (my !== token) return; }
      if (e.type === 'place') sfx('place');
      if (e.type === 'tail') { sfx('tail'); msgs.push(`${e.player === ME ? '🫧 꼬리 잇기!' : NAMES[e.player] + ' 꼬리 잇기:'} <b>진주 +1</b>`); }
      if (e.type === 'take') { hits.add(e.row); sfx('take'); msgs.push(`${e.player === ME ? '😣 내가' : NAMES[e.player] + '이(가)'} 선반 ${e.row + 1}을 떠안음 · 가시 <b>+${e.thorns}</b>`); }
      if (e.type === 'needRow' && e.player === ME) msgs.push(`<b>${e.card}</b>은 어느 줄보다 작아요! 떠안을 선반을 고르세요`);
      if (e.type === 'roundEnd' && !ev.some((x) => x.type === 'gameOver')) msgs.push(`<b>${e.round + 1}라운드 끝</b> · 다시 섞어 나눠요`);
    }
    render();
    for (const m of msgs) { await toast(m, 1000); if (my !== token) return; }
    hits = new Set();
    busy = false;
    render();
    const over = ev.find((e) => e.type === 'gameOver');
    if (over) { await sleep(reduced ? 200 : 500); showEnd(over); }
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

  function showEnd(over) {
    const s = over.scores;
    $('end-title').textContent = over.winner === ME ? '🌵 승리!' : over.winner === null ? '무승부' : `${NAMES[over.winner]} 승리`;
    $('end-reason').textContent = '점수 = 떠안은 가시 − 진주 (낮을수록 좋아요)';
    const order = [0, 1, 2, 3].sort((a, b) => s[a] - s[b] || game.piles[a].length - game.piles[b].length);
    $('result-table').innerHTML = '<tr><th></th><th>가시</th><th>진주</th><th>점수</th></tr>' + order.map((p) =>
      `<tr class="${over.winner === p ? 'win' : ''}"><td>${NAMES[p]}</td><td>${s[p] + game.pearls[p]}</td><td>${game.pearls[p]}</td><td><b>${s[p]}</b></td></tr>`).join('');
    if (!practice) $('end-modal').hidden = false;
    sfx(over.winner === ME ? 'win' : 'lose');
  }

  function reset() { token++; busy = false; sel = null; practice = false; hits = new Set(); $('reveal').hidden = true; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.CactusGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    runAI();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'cactus', gameName: '선인장 선반', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.CactusAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.CactusAudio) window.CactusAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.CactusAudio) window.CactusAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.CactusGame({ seed: 1 });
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
  window.CactusUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice,
    getSel: () => sel,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
