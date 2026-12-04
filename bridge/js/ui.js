/* 구름다리 마을 화면: 나(좌석 0) vs AI 산지기 도담(좌석 1). 엔진 BridgeEngine, AI BridgeAI(없으면 대체 AI), 소리 BridgeAudio(있으면).
   손 카드 고르기 → 빛나는 빈 자리 탭 = 다리 놓기(카드 1장) / 붉은 상대 다리 탭 = 끊기(같은 카드 2장).
   시장 카드나 덱을 누르면 1장 가져오고 차례 끝. 손이 6장이면 버릴 카드를 탭. */
(function () {
  'use strict';
  const E = window.BridgeEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 200 : 600;
  const ME = 0, AI = 1;
  const POS = [[14, 14], [50, 9], [86, 14], [12, 52], [50, 47], [88, 52], [26, 88], [74, 88]];
  const P = E.PEAKS;

  let game = null, busy = false, token = 0, practice = false;
  let sel = null, lastLinks = [], flashPeaks = [];
  const sfx = (n) => { try { window.BridgeAudio && window.BridgeAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/bg.webp', () => $('app') && $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const ms = g.legalMoves();
    const acts = ms.filter((m) => m.type === 'build' || m.type === 'cut');
    if (acts.length && Math.random() < 0.6) return acts[Math.floor(Math.random() * acts.length)];
    return ms[Math.floor(Math.random() * ms.length)];
  }
  let aiOverride = null, aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.BridgeAI && window.BridgeAI.choose ? window.BridgeAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  const myTurn = () => !!game && !game.isOver && game.current === ME && !busy;
  const playing = () => myTurn() && game.phase === 'play';
  const legal = () => (myTurn() ? game.legalMoves() : []);
  const cardHTML = (c, attr, extra = '') => `<button type="button" class="card q${c}${extra}" ${attr} aria-label="${P[c]} 카드"><i class="cicon${c === 4 ? ' big' : ''}"></i><span class="cname">${P[c]}</span></button>`;

  function render() {
    if (!game) return;
    const ms = legal();
    const canB = new Set(), canC = new Set();
    if (sel !== null && game.phase === 'play') for (const m of ms) { if (m.card !== sel) continue; if (m.type === 'build') canB.add(m.link); if (m.type === 'cut') canC.add(m.link); }
    // 다리
    let svg = '';
    E.LINKS.forEach(([a, b], l) => {
      const [x1, y1] = POS[a], [x2, y2] = POS[b];
      const cls = ['link'];
      if (game.bridge[l] !== null) cls.push('b' + game.bridge[l]);
      if (canB.has(l)) cls.push('can');
      if (canC.has(l)) cls.push('cut');
      if (lastLinks.includes(l)) cls.push('last');
      svg += `<g class="${cls.join(' ')}" data-l="${l}"><line class="hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><line class="rope" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/></g>`;
    });
    // 마을
    let peaks = '';
    for (let q = 0; q < 8; q++) {
      const mine = E.LINKS.filter((l, i) => l.includes(q) && game.bridge[i] === ME).length;
      const cls = ['peak'];
      if (q === 4) cls.push('big');
      if (game.ctrl[q] !== null) cls.push('c' + game.ctrl[q]);
      if (sel === q) cls.push('hl');
      if (flashPeaks.includes(q)) cls.push('flash');
      const own = game.ctrl[q] === ME ? ', 내가 장악' : game.ctrl[q] === AI ? ', 도담이 장악' : '';
      peaks += `<div class="${cls.join(' ')}" data-q="${q}" style="left:${POS[q][0]}%;top:${POS[q][1]}%" aria-label="${P[q]} ${E.VALUE[q]}점${own}">` +
        `<img src="assets/${q === 4 ? 'peak-big' : 'peak'}.webp" alt=""><b class="pname">${P[q]}</b><i class="pval">${'★'.repeat(E.VALUE[q])}</i><span class="pcount">${mine}/${E.DEG[q]}</span></div>`;
    }
    $('board').innerHTML = `<svg id="links" viewBox="0 0 100 100" preserveAspectRatio="none">${svg}</svg>${peaks}`;
    $('board').querySelectorAll('.link').forEach((g) => g.addEventListener('click', () => onLink(Number(g.dataset.l))));
    // 시장·덱
    const canTake = playing();
    $('market').innerHTML = game.market.map((c, i) => cardHTML(c, `data-i="${i}"`, canTake ? ' take' : '')).join('') +
      `<button type="button" id="deck-btn" class="card deck${canTake && game.deck.length ? ' take' : ''}" aria-label="덱에서 가져오기"><b id="deck-n">${game.deck.length}</b></button>`;
    $('market').querySelectorAll('.card').forEach((b) => { b.disabled = !canTake; b.addEventListener('click', () => onTake(Number(b.dataset.i))); });
    $('deck-btn').disabled = !canTake || !game.deck.length;
    $('deck-btn').addEventListener('click', () => onTake('deck'));
    // 손
    const discarding = myTurn() && game.phase === 'discard';
    const usable = new Set(ms.filter((m) => m.type === 'build' || m.type === 'cut').map((m) => m.card));
    $('hand').innerHTML = game.hands[ME].map((c, i) => cardHTML(c, `data-c="${c}" data-n="${i}"`,
      (sel === c && game.hands[ME].indexOf(c) === i ? ' sel' : '') + (playing() && !usable.has(c) ? ' dim' : ''))).join('');
    $('hand').querySelectorAll('.card').forEach((b) => { b.disabled = !(playing() || discarding); b.addEventListener('click', () => onCard(Number(b.dataset.c))); });
    // 정보
    $('my-score').textContent = `${game.scores[ME]}점`; $('rival-score').textContent = `${game.scores[AI]}점`;
    $('my-ctrl').textContent = `장악 ${game.controlValue(ME)}`; $('rival-ctrl').textContent = `장악 ${game.controlValue(AI)}`;
    $('rival-hand').textContent = `손 ${game.hands[AI].length}장`;
    $('rival').classList.toggle('turn', !game.isOver && game.current === AI);
    $('my-side').classList.toggle('turn', !game.isOver && game.current === ME);
    $('round').textContent = game.isOver ? '점수 계산 3번 모두 끝' : `${game.scoring + 1}번째 점수(×${game.scoring + 1})까지 덱 ${game.deck.length}장`;
    $('cancel-btn').disabled = sel === null;
    if ($('cut-btn')) $('cut-btn').hidden = true;
    // 상태
    const s = $('status');
    if (game.isOver) s.innerHTML = game.winner === ME ? '<b>구름 위 마을들이 내 편 — 승리!</b>' : '<b>도담이 이겼어요</b>';
    else if (game.current === AI) s.innerHTML = '<b>도담</b>이 다리를 살피는 중…';
    else if (discarding) s.innerHTML = '손이 6장이에요 · <b>버릴 카드</b>를 누르세요';
    else if (sel !== null) s.innerHTML = canB.size || canC.size ? `<b>${P[sel]}</b>: 빛나는 자리에 다리${canC.size ? ' · 붉은 다리는 <b>2장</b>으로 끊기' : ''}` : `<b>${P[sel]}</b> 카드로는 지금 놓을 자리가 없어요`;
    else s.innerHTML = '<b>내 차례</b> · 카드를 골라 다리를 놓거나, 시장·덱에서 1장 가져가 차례 끝';
  }

  function onCard(c) {
    if (!myTurn()) return;
    if (game.phase === 'discard') { apply({ type: 'discard', card: c }); return; }
    sel = sel === c ? null : c;
    sfx('pick');
    render();
  }
  function onLink(l) {
    if (!playing() || sel === null) return;
    const m = game.legalMoves().find((x) => (x.type === 'build' || x.type === 'cut') && x.link === l && x.card === sel);
    if (m) apply(m);
  }
  function onTake(take) {
    if (!playing()) return;
    if (take === 'deck' && !game.deck.length) return;
    apply({ type: 'end', take });
  }
  $('cancel-btn').addEventListener('click', () => { sel = null; render(); });

  async function apply(move) {
    const keep = move.type === 'build' || move.type === 'cut';
    const ev = game.play(move);
    if (!(keep && game.hands[ME].includes(sel))) sel = null;
    await handleEvents(ev);
    await runAI();
  }

  async function handleEvents(ev) {
    const my = token;
    const msgs = [];
    busy = true;
    flashPeaks = [];
    const nm = (p) => (p === ME ? '내가' : '도담이');
    for (const e of ev) {
      if (e.type === 'build') { lastLinks = [e.link]; sfx('build'); }
      if (e.type === 'cut') { lastLinks = [e.link]; sfx('cut'); msgs.push(`✂ ${nm(e.player)} ${P[E.LINKS[e.link][0]]}–${P[E.LINKS[e.link][1]]} 다리를 끊었어요`); }
      if (e.type === 'claim') { flashPeaks.push(e.peak); sfx('claim'); msgs.push(`⚑ ${nm(e.player)} <b>${P[e.peak]}</b> 장악!${e.removed.length ? ` 상대 다리 ${e.removed.length}개가 끊겨요` : ''}`); }
      if (e.type === 'lose') { sfx('lose'); msgs.push(`${P[e.peak]} 장악이 풀렸어요`); }
      if (e.type === 'take') { sfx('take'); if (e.player === AI) msgs.push(e.from === 'deck' ? '도담: 덱에서 1장' : `도담: 시장의 <b>${P[e.card]}</b> 카드`); }
      if (e.type === 'score') { sfx('score'); msgs.push(`🔔 ${e.round}번째 점수(×${e.round}): 나 +${e.gain[0]}, 도담 +${e.gain[1]}`); }
      if (e.type === 'reshuffle' && e.n) msgs.push(`버린 카드를 섞어 새 덱 ${e.n}장`);
    }
    render();
    for (const m of msgs) { await toast(m, 1050); if (my !== token) return; }
    await sleep(reduced ? 60 : 140);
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
    $('end-title').textContent = w === ME ? '⚑ 구름 위의 마을 지기!' : '도담의 승리';
    $('end-score').innerHTML = `<p>나: <b>${game.scores[ME]}점</b> (마지막 장악 ${game.controlValue(ME)})</p><p>도담: <b>${game.scores[AI]}점</b> (마지막 장악 ${game.controlValue(AI)})</p>` +
      (game.scores[0] === game.scores[1] ? '<p class="small">점수가 같아 마지막 장악 값으로 가렸어요.</p>' : '');
    if (!practice) $('end-modal').hidden = false;
    sfx(w === ME ? 'win' : 'defeat');
  }

  function reset() { token++; busy = false; sel = null; lastLinks = []; flashPeaks = []; practice = false; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.BridgeGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    runAI();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'bridge', gameName: '구름다리 마을', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.BridgeAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.BridgeAudio) window.BridgeAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.BridgeAudio) window.BridgeAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.BridgeGame({ seed: 1 });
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
  window.BridgeUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice, getSel: () => sel,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
