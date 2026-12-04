/* 밀물 썰물 화면: 협동 — 나(좌석 0) + AI 동료(좌석 1). 엔진 TideEngine, AI TideAI(없으면 대체 AI), 소리 TideAudio(있으면). */
(function () {
  'use strict';
  const E = window.TideEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 200 : 520;
  const ME = 0, MATE = 1;
  const PILE_NAME = ['밀물 1', '밀물 2', '썰물 1', '썰물 2'];

  let game = null, busy = false, token = 0, practice = false;
  let sel = null, marking = false, markChoice; // markChoice: undefined = 그대로, 0..3, 'clear'
  let hit = -1;
  const sfx = (n) => { try { window.TideAudio && window.TideAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/bg.webp', () => $('app') && $('app').classList.add('imgs'));

  const gap = (g, c, i) => (i < 2 ? c - g.piles[i] : g.piles[i] - c);
  function fallbackChoose(g) {
    const ms = g.legalMoves();
    let best = null, bv = 1e9;
    for (const m of ms) if (m.type === 'play') {
      const d = gap(g, m.card, m.pile);
      const v = d < 0 ? -20 : d + (g.marks[ME] === m.pile ? 6 : 0);
      if (v < bv) { bv = v; best = m; }
    }
    const canEnd = ms.some((m) => m.type === 'end');
    if (canEnd && (!best || bv > 4)) return { type: 'end', mark: null };
    return best || ms[0];
  }
  let aiOverride = null, aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.TideAI && window.TideAI.choose ? window.TideAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  const myTurn = () => !!game && !game.isOver && game.current === ME && !busy;
  const canEnd = () => myTurn() && game.played >= game.need();
  const markText = (m) => (m === null || m === undefined ? '없음' : PILE_NAME[m] + ' 부탁');
  const shownMark = () => (markChoice === undefined ? game.marks[ME] : markChoice === 'clear' ? null : markChoice);

  function render() {
    if (!game) return;
    const mine = myTurn();
    // 줄
    $('piles').classList.toggle('marking', marking);
    $('piles').innerHTML = game.piles.map((top, i) => {
      const can = mine && sel !== null && game.canPlay(sel, i);
      const back = can && (i < 2 ? sel === top - 10 : sel === top + 10);
      const recent = game.hist[i].slice(-3, -1).join(' · ');
      return `<button type="button" class="pile${can ? ' can' : ''}${back ? ' back' : ''}${hit === i ? ' hit' : ''}" data-i="${i}" aria-label="${PILE_NAME[i]}, 끝 ${top}">` +
        `<span class="dir ${i < 2 ? 'rise' : 'ebb'}">${i < 2 ? '밀물 ↑' : '썰물 ↓'}</span><b class="top">${top}</b><span class="recent">${recent}</span>` +
        (shownMark() === i ? '<i class="flag me"></i>' : '') + (game.marks[MATE] === i ? '<i class="flag mate"></i>' : '') + '</button>';
    }).join('');
    $('piles').querySelectorAll('.pile').forEach((b) => { b.disabled = !mine || (!marking && sel === null); b.addEventListener('click', () => onPile(Number(b.dataset.i))); });
    // 손
    $('hand').innerHTML = game.hands[ME].map((c) => {
      const dead = ![0, 1, 2, 3].some((i) => game.canPlay(c, i));
      return `<button type="button" class="card${c === sel ? ' sel' : ''}${dead ? ' dead' : ''}" data-c="${c}"><b>${c}</b></button>`;
    }).join('');
    $('hand').querySelectorAll('.card').forEach((b) => { b.disabled = !mine; b.addEventListener('click', () => onCard(Number(b.dataset.c))); });
    // 정보
    $('mate-hand').textContent = String(game.hands[MATE].length);
    $('mate-mark').textContent = markText(game.marks[MATE]);
    $('mate').classList.toggle('turn', !game.isOver && game.current === MATE);
    $('my-side').classList.toggle('turn', mine);
    $('deck-left').textContent = String(game.deck.length);
    $('played-count').textContent = `${78 - game.left}/78`;
    $('my-played').textContent = `${game.played}/${game.need()}`;
    $('my-mark').textContent = markText(shownMark());
    $('end-btn').disabled = !canEnd();
    $('mark-btn').disabled = !mine;
    $('mark-btn').classList.toggle('on', marking);
    // 상태
    const s = $('status');
    if (game.isOver) s.innerHTML = game.won ? '<b>모든 파도를 잠재웠어요!</b>' : '<b>더 낼 카드가 없어요</b>';
    else if (game.current === MATE) s.innerHTML = '<b>동료 해리</b>가 파도를 고르는 중…';
    else if (marking) s.innerHTML = '🚩 <b>부탁할 줄</b>을 누르세요(같은 줄을 다시 누르면 치움)';
    else if (sel !== null) s.innerHTML = `<b>${sel}</b> · 빛나는 줄을 누르세요${[0, 1, 2, 3].some((i) => game.canPlay(sel, i) && (i < 2 ? sel === game.piles[i] - 10 : sel === game.piles[i] + 10)) ? ' (🌀 되감기 가능!)' : ''}`;
    else if (game.played < game.need()) s.innerHTML = `<b>내 차례</b> · 카드를 <b>${game.need() - game.played}장</b> 더 내야 해요`;
    else s.innerHTML = '더 내거나 <b>✔ 차례 끝</b>';
  }

  function onCard(c) {
    if (!myTurn()) return;
    marking = false;
    sel = sel === c ? null : c;
    sfx('pick');
    render();
  }

  function onPile(i) {
    if (!myTurn()) return;
    if (marking) {
      markChoice = shownMark() === i ? 'clear' : i;
      marking = false;
      sfx('mark');
      render();
      return;
    }
    if (sel === null || !game.canPlay(sel, i)) return;
    const card = sel;
    sel = null;
    apply({ type: 'play', card, pile: i });
  }

  $('mark-btn').addEventListener('click', () => { if (!myTurn()) return; marking = !marking; sel = null; render(); });
  $('end-btn').addEventListener('click', () => {
    if (!canEnd()) return;
    const mark = markChoice === undefined ? null : markChoice;
    markChoice = undefined; marking = false; sel = null;
    apply({ type: 'end', mark });
  });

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
      if (e.type === 'play') {
        hit = e.pile;
        sfx(e.back ? 'back' : 'play');
        if (e.back) msgs.push(`${e.player === ME ? '🌀 되감기!' : '🌀 해리의 되감기!'} ${PILE_NAME[e.pile]}이 <b>${e.card}</b>로 돌아갔어요`);
      }
      if (e.type === 'end' && e.player === MATE && e.mark !== null) msgs.push(`해리: <b>${PILE_NAME[e.mark]}</b>은 제가 이어 갈게요 🚩`);
      if (e.type === 'draw') sfx('draw');
    }
    render();
    for (const m of msgs) { await toast(m, 1000); if (my !== token) return; }
    await sleep(reduced ? 60 : 160);
    hit = -1;
    busy = false;
    render();
    const over = ev.find((e) => e.type === 'gameOver');
    if (over) { await sleep(reduced ? 200 : 600); showEnd(); }
  }

  function toast(html, ms) {
    const t = $('toast'); t.innerHTML = html; t.hidden = false;
    return sleep(reduced ? Math.min(ms, 700) : ms).then(() => { t.hidden = true; });
  }

  async function runAI() {
    const my = token;
    while (game && !game.isOver && game.current === MATE) {
      busy = true; render();
      await sleep(AI_THINK); if (my !== token) return;
      const ev = game.play(aiChoose(game));
      await handleEvents(ev); if (my !== token) return;
    }
    busy = false;
    render();
  }

  function showEnd() {
    const st = game.stars();
    $('end-title').textContent = game.won ? '🌊 완벽한 수호!' : st >= 3 ? '좋은 파수였어요' : '파도에 밀렸어요';
    $('end-stars').textContent = '★'.repeat(st) + '☆'.repeat(5 - st);
    $('end-reason').textContent = game.won ? '78장을 모두 내려놓았어요' : `남은 카드 ${game.left}장 (적을수록 좋아요)`;
    if (!practice) $('end-modal').hidden = false;
    sfx(game.won || st >= 3 ? 'win' : 'lose');
  }

  function reset() { token++; busy = false; sel = null; marking = false; markChoice = undefined; hit = -1; practice = false; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.TideGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    if (game.isOver) showEnd();
    runAI();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'tide', gameName: '밀물 썰물', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.TideAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.TideAudio) window.TideAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.TideAudio) window.TideAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.TideGame({ seed: 1 });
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
  window.TideUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice,
    getSel: () => sel, isMarking: () => marking, getMarkChoice: () => markChoice,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
