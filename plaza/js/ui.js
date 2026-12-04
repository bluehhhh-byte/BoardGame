/* 모자이크 광장 화면: 나(좌석 0) vs AI 장인(좌석 1). 엔진 PlazaEngine, AI PlazaAI(없으면 대체 AI), 소리 PlazaAudio(있으면). */
(function () {
  'use strict';
  const E = window.PlazaEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 200 : 560;
  const ME = 0, AI = 1;
  const COLOR_NAME = ['하늘', '산호', '올리브', '호박', '자수정'];
  const col = (d) => Math.floor(d / 6), num = (d) => (d % 6) + 1;
  const cardName = (c) => (c === E.WILD ? '바람' : c === E.CRACK ? '균열' : `${COLOR_NAME[col(c)]} ${num(c)}`);

  let game = null, busy = false, token = 0, practice = false;
  let sel = null, last = -1;
  const sfx = (n) => { try { window.PlazaAudio && window.PlazaAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/bg.webp', () => $('app') && $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const ms = g.legalMoves();
    let best = ms[0], bv = -1e9;
    for (const m of ms) {
      if (m.type !== 'place') continue;
      const c = g.clone(); c.play(m);
      const v = (c.score[g.current] - g.score[g.current]) * 100 + (m.card === E.WILD ? -3 : 0) + Math.random();
      if (v > bv) { bv = v; best = m; }
    }
    return best;
  }
  let aiOverride = null, aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.PlazaAI && window.PlazaAI.choose ? window.PlazaAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  const myTurn = () => !!game && !game.isOver && game.current === ME && !busy;
  const movesFor = (c) => (myTurn() ? game.legalMoves().filter((m) => m.card === c && m.type !== 'swap') : []);
  const canSwap = (c) => myTurn() && game.legalMoves().some((m) => m.type === 'swap' && m.card === c);
  const onlyPass = () => myTurn() && game.legalMoves().every((m) => m.type === 'pass');

  function render() {
    if (!game) return;
    const mine = myTurn();
    const ms = sel !== null ? movesFor(sel) : [];
    const can = new Set(ms.filter((m) => m.type === 'place').map((m) => m.cell));
    const tgt = new Set(ms.filter((m) => m.type === 'remove').map((m) => m.cell));
    const pat = new Set(game.patterns.flat(2));
    // 판
    let html = '';
    for (let i = 0; i < 64; i++) {
      const d = E.BOARD[i];
      const cls = ['cell', d < 0 ? 'fountain' : 'col' + col(d)];
      if (E.GEMS.includes(i)) cls.push('gem');
      if (can.has(i)) cls.push('can');
      if (tgt.has(i)) cls.push('target');
      if (i === last) cls.push('last');
      if (pat.has(i) && game.cells[i] !== null) cls.push('pat');
      const v = game.cells[i];
      const stone = v === null ? '' : `<i class="stone ${v === ME ? 'a' : 'b'}${game.isLocked(i) ? ' locked' : ''}"></i>`;
      const label = d < 0 ? '분수' : `${COLOR_NAME[col(d)]} ${num(d)}${v === null ? '' : v === ME ? ', 내 돌' : ', 상대 돌'}`;
      html += `<button type="button" class="${cls.join(' ')}" data-i="${i}" aria-label="${label}">${d < 0 ? '' : `<b>${num(d)}</b>`}${stone}</button>`;
    }
    $('board').innerHTML = html;
    $('board').querySelectorAll('.cell').forEach((b) => b.addEventListener('click', () => onCell(Number(b.dataset.i))));
    // 손
    $('hand').innerHTML = game.hands[ME].map((c, k) => {
      const kind = c === E.WILD ? 'wind' : c === E.CRACK ? 'crack' : 'col' + col(c);
      const dead = mine && movesFor(c).length === 0;
      const inner = c >= E.WILD ? '' : `<b>${num(c)}</b><span class="mini"></span>`; // 바람·균열은 CSS가 그림+이름
      return `<button type="button" class="card ${kind}${c === sel ? ' sel' : ''}${dead ? ' dead' : ''}" data-c="${c}" data-k="${k}" aria-label="${cardName(c)}">${inner}</button>`;
    }).join('');
    $('hand').querySelectorAll('.card').forEach((b) => { b.disabled = !mine; b.addEventListener('click', () => onCard(Number(b.dataset.c))); });
    // 정보
    $('rival-hand').textContent = String(game.hands[AI].length);
    $('rival-score').textContent = `${game.score[AI]}/${E.TARGET}점`;
    $('my-score').textContent = `${game.score[ME]}/${E.TARGET}점`;
    $('rival').classList.toggle('turn', !game.isOver && game.current === AI);
    $('my-side').classList.toggle('turn', mine);
    $('deck-left').textContent = String(game.deck.length);
    $('discard-count').textContent = String(game.discard.length);
    $('swap-btn').disabled = !(sel !== null && canSwap(sel));
    $('pass-btn').hidden = !onlyPass();
    // 상태
    const s = $('status');
    if (game.isOver) s.innerHTML = game.winner === ME ? '<b>광장을 완성했어요!</b>' : game.winner === AI ? '<b>마르코가 먼저 완성했어요</b>' : '<b>무승부</b>';
    else if (game.current === AI) s.innerHTML = '<b>마르코</b>가 타일을 고르는 중…';
    else if (onlyPass()) s.innerHTML = '낼 카드가 없어요 · <b>쉬기</b>를 누르세요';
    else if (sel === null) s.innerHTML = '<b>내 차례</b> · 카드를 고르세요';
    else if (sel === E.CRACK) s.innerHTML = tgt.size ? '<b>균열</b> · 없앨 상대 돌(빨간 테두리)을 누르세요' : '없앨 돌이 없어요 · <b>↻ 카드 바꾸기</b>';
    else if (sel === E.WILD) s.innerHTML = '<b>바람</b> · 아무 빈 칸에 놓을 수 있어요';
    else s.innerHTML = can.size ? `<b>${cardName(sel)}</b> · 빛나는 칸을 누르세요` : `<b>${cardName(sel)}</b> 두 칸이 다 찼어요 · <b>↻ 카드 바꾸기</b>`;
  }

  function onCard(c) {
    if (!myTurn()) return;
    sel = sel === c ? null : c;
    sfx('pick');
    render();
  }

  function onCell(i) {
    if (!myTurn() || sel === null) return;
    const m = movesFor(sel).find((x) => x.cell === i);
    if (!m) return;
    sel = null;
    apply(m);
  }

  $('swap-btn').addEventListener('click', () => {
    if (sel === null || !canSwap(sel)) return;
    const card = sel; sel = null;
    apply({ type: 'swap', card });
  });
  $('pass-btn').addEventListener('click', () => { if (onlyPass()) apply({ type: 'pass' }); });

  async function apply(move) {
    const ev = game.play(move);
    await handleEvents(ev);
    await runAI();
  }

  async function handleEvents(ev) {
    const my = token;
    const msgs = [];
    busy = true;
    for (const e of ev) {
      const who = e.player === ME ? '나' : '마르코';
      if (e.type === 'place') { last = e.cell; sfx(e.card === E.WILD ? 'wind' : 'place'); if (e.card === E.WILD && e.player === AI) msgs.push('마르코: <b>바람</b> 카드!'); }
      if (e.type === 'remove') { last = e.cell; sfx('crack'); msgs.push(`${who === '나' ? '💥 균열로' : '💥 마르코의 균열!'} ${who === '나' ? '상대 돌을 없앴어요' : '내 돌이 깨졌어요'}`); }
      if (e.type === 'swap') { sfx('swap'); if (e.player === AI) msgs.push('마르코가 쓸모없는 카드를 바꿨어요'); }
      if (e.type === 'pass') msgs.push(`${who}: 쉬어 갑니다`);
      if (e.type === 'pattern') { sfx(e.gem ? 'gem' : 'pattern'); msgs.push(`${e.player === ME ? '✨ 무늬 완성!' : '마르코의 무늬 완성'} <b>+${e.points}점</b>${e.gem ? ' 💎 보석 무늬' : ''}`); }
    }
    render();
    for (const m of msgs) { await toast(m, 1050); if (my !== token) return; }
    await sleep(reduced ? 60 : 160);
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
    const w = game.winner;
    $('end-title').textContent = w === ME ? '🎉 광장의 명장!' : w === AI ? '마르코의 승리' : '무승부';
    $('end-score').textContent = `나 ${game.score[ME]}점 · 마르코 ${game.score[AI]}점`;
    if (!practice) $('end-modal').hidden = false;
    sfx(w === ME ? 'win' : 'lose');
  }

  function reset() { token++; busy = false; sel = null; last = -1; practice = false; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.PlazaGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    runAI();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'plaza', gameName: '모자이크 광장', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.PlazaAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.PlazaAudio) window.PlazaAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.PlazaAudio) window.PlazaAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.PlazaGame({ seed: 1 });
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
  window.PlazaUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice, getSel: () => sel,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
