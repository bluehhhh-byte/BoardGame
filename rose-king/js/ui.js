/* 장미전쟁 화면: 사람(빨강, 좌석 0) vs AI(흰색, 좌석 1). 엔진 RoseEngine, AI RoseAI(없으면 대체 AI), 소리 RoseAudio(있으면). */
(function () {
  'use strict';
  const E = window.RoseEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 250 : 550, AI_SHOW = reduced ? 150 : 450;
  const ROMAN = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ'];
  const ME = 0, AI = 1;

  let game = null, selId = null, busy = false, token = 0, lastCell = null, lastFlip = false;
  const sfx = (n) => { try { window.RoseAudio && window.RoseAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/rose-red.webp', () => { $('app').classList.add('imgs'); });
  probe('assets/board-bg.webp', () => $('board').classList.add('has-img'));

  function fallbackChoose(g) {
    const me = g.current; let best = null, bestV = -1e9;
    for (const m of g.legalMoves()) {
      const c = g.clone(); c.play(m);
      const s = c.scores();
      let v = s[me].total - s[1 - me].total;
      if (m.type === 'hero') v -= 15;
      if (m.type === 'draw') { const s0 = g.scores(); v = s0[me].total - s0[1 - me].total - 2; }
      v += Math.random() * 0.5;
      if (v > bestV) { bestV = v; best = m; }
    }
    return best;
  }
  let aiOverride = null; // 튜토리얼용: (game) => move | null
  let aiWeights = null;   // 전략 연구소에서 학습한 가중치(없으면 기본 AI)
  const aiChoose = (g) => { const o = aiOverride && aiOverride(g); if (o) return o; return window.RoseAI && window.RoseAI.choose ? window.RoseAI.choose(g, Math.random, aiWeights) : fallbackChoose(g); };

  /** 내 카드 한 장의 상태: ok(놓기) | hero(영웅 필요·가능) | dead */
  function cardState(card, p) {
    const t = game.target(card);
    if (!t) return { kind: 'dead', t: null, why: '판 밖' };
    if (game.isLake && game.isLake(t.r, t.c)) return { kind: 'dead', t, why: '호수' };
    const cell = game.board[t.r][t.c];
    if (cell === null) return game.tokensLeft > 0 ? { kind: 'ok', t } : { kind: 'dead', t, why: '장미 소진' };
    if (cell === 1 - p) return game.heroes[p] > 0 ? { kind: 'hero', t } : { kind: 'dead', t, why: '영웅 없음' };
    return { kind: 'dead', t, why: '내 장미' };
  }

  function cardEl(card, p, small) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pcard';
    const st = cardState(card, p);
    if (st.kind === 'dead') b.classList.add('dead');
    if (st.kind === 'hero') b.classList.add('herocard');
    b.innerHTML = `<span class="arrow" style="transform:rotate(${card.dir * 45}deg)">↑</span><span class="num">${ROMAN[card.n]}</span>`;
    b.setAttribute('aria-label', `${E.DIR_NAMES[card.dir]} ${card.n}칸` + (st.kind === 'dead' ? ' (낼 수 없음)' : st.kind === 'hero' ? ' (영웅 필요)' : ''));
    b.dataset.id = card.id;
    if (small) b.tabIndex = -1;
    return b;
  }

  function heroesHtml(n) {
    let h = '';
    for (let i = 0; i < E.HEROES; i++) h += `<span class="h${i < n ? '' : ' used'}">⚔</span>`;
    return `영웅 ${h}`;
  }

  function render() {
    if (!game) return;
    const myTurn = !game.isOver && game.current === ME && !busy;
    // 상대 손
    const oh = $('opp-hand'); oh.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const c = game.hands[AI][i];
      if (c) oh.appendChild(cardEl(c, AI, true)); else { const e = document.createElement('div'); e.className = 'pcard empty'; oh.appendChild(e); }
    }
    $('opp-heroes').innerHTML = heroesHtml(game.heroes[AI]);
    $('my-heroes').innerHTML = heroesHtml(game.heroes[ME]);
    $('opp-side').classList.toggle('turn', !game.isOver && game.current === AI);
    $('my-side').classList.toggle('turn', myTurn);

    // 내 손
    const mh = $('my-hand'); mh.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const c = game.hands[ME][i];
      if (!c) { const e = document.createElement('div'); e.className = 'pcard empty'; mh.appendChild(e); continue; }
      const b = cardEl(c, ME, false);
      if (c.id === selId) b.classList.add('sel');
      b.disabled = !myTurn;
      b.addEventListener('click', () => select(c.id));
      mh.appendChild(b);
    }

    // 선택한 카드의 도착 칸
    const selCard = selId != null ? game.hands[ME].find((c) => c.id === selId) : null;
    const st = selCard ? cardState(selCard, ME) : null;
    const path = new Set();
    if (selCard) {
      const [dr, dc] = E.DIRS[selCard.dir];
      for (let k = 1; k < selCard.n; k++) path.add((game.crown.r + dr * k) * 9 + (game.crown.c + dc * k));
    }

    // 판
    const bd = $('board'); bd.innerHTML = '';
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
      const cell = document.createElement('button'); cell.type = 'button'; cell.className = 'cell'; cell.tabIndex = -1;
      if (r === 4 && c === 4 && game.board[r][c] === null) cell.classList.add('center');
      if (game.castles && game.isCastle(r, c)) cell.classList.add('castle');
      if (game.lakes && game.isLake(r, c)) cell.classList.add('lake');
      const v = game.board[r][c];
      if (v !== null) {
        const s = document.createElement('span'); s.className = 'stone ' + (v === 0 ? 'r' : 'w');
        if (lastCell && lastCell.r === r && lastCell.c === c) s.classList.add(lastFlip ? 'flip' : 'new');
        cell.appendChild(s);
      }
      if (game.crown.r === r && game.crown.c === c) { const k = document.createElement('span'); k.className = 'crown'; k.textContent = '👑'; cell.appendChild(k); }
      if (path.has(r * 9 + c)) cell.classList.add('path');
      if (st && st.t && st.t.r === r && st.t.c === c) {
        cell.classList.add('target'); if (st.kind === 'hero') cell.classList.add('hero'); if (st.kind === 'dead') cell.classList.add('bad');
        if (myTurn && st.kind !== 'dead') cell.addEventListener('click', confirmPlay);
      }
      cell.setAttribute('aria-label', `${r + 1}행 ${c + 1}열` + (game.isCastle && game.isCastle(r, c) ? ' 성채' : '') + (game.isLake && game.isLake(r, c) ? ' 호수' : '') + (v === 0 ? ' 빨간 장미' : v === 1 ? ' 흰 장미' : ''));
      bd.appendChild(cell);
    }

    // 버튼
    const legal = game.legalMoves(ME);
    const canDraw = myTurn && legal.some((m) => m.type === 'draw' && m.market === undefined);
    const pool = $('pool');
    pool.innerHTML = `<span>남은 장미 <b>${game.tokensLeft}</b> · 뽑을 카드 <b>${game.deck.length}</b></span>`;
    if (game.market && game.market.length) {
      // [전령 시장] 공개 카드 2장 — 누르면 그 카드를 뽑는다
      const mk = document.createElement('span'); mk.className = 'market'; mk.innerHTML = '<span class="mk-l">시장</span>';
      game.market.forEach((c, i) => {
        if (!c) return;
        const b = cardEl(c, ME, true); b.classList.remove('dead', 'herocard'); b.classList.add('mcard'); b.tabIndex = 0;
        const ok = myTurn && legal.some((m) => m.type === 'draw' && m.market === i);
        b.disabled = !ok;
        b.setAttribute('aria-label', `시장 카드 ${E.DIR_NAMES[c.dir]} ${c.n}칸 뽑기`);
        b.addEventListener('click', () => { if (ok) apply({ type: 'draw', market: i }); });
        mk.appendChild(b);
      });
      pool.appendChild(mk);
    }
    $('draw-btn').disabled = !canDraw;
    const pb = $('play-btn');
    pb.classList.remove('hero');
    if (!selCard) { pb.disabled = true; pb.textContent = myTurn ? '카드를 고르세요' : '상대 차례'; }
    else if (st.kind === 'ok') { pb.disabled = !myTurn; pb.textContent = '여기에 장미 심기'; }
    else if (st.kind === 'hero') { pb.disabled = !myTurn; pb.textContent = '⚔ 영웅으로 뒤집기'; pb.classList.add('hero'); }
    else { pb.disabled = true; pb.textContent = `낼 수 없음 (${st.why})`; }

    const s = $('status');
    if (game.isOver) s.innerHTML = '<b>게임 끝</b>';
    else if (game.current === AI) s.innerHTML = '<b>흰 장미</b> 생각 중…';
    else if (!legal.length) s.innerHTML = '둘 수 없어요';
    else s.innerHTML = selCard ? '도착 칸을 확인하고 <b>버튼</b>이나 <b>빛나는 칸</b>을 누르세요' : '<b>내 차례</b> · 카드를 고르거나 뽑으세요';
  }

  function select(id) {
    if (busy || game.current !== ME) return;
    selId = selId === id ? null : id;
    sfx('tick');
    render();
  }

  function confirmPlay() {
    if (selId == null || busy || game.current !== ME) return;
    const card = game.hands[ME].find((c) => c.id === selId);
    const st = cardState(card, ME);
    if (st.kind === 'dead') return;
    apply({ type: st.kind === 'hero' ? 'hero' : 'play', cardId: selId });
  }
  $('play-btn').addEventListener('click', confirmPlay);
  $('draw-btn').addEventListener('click', () => { if (!busy && game.current === ME) apply({ type: 'draw' }); });

  async function apply(move) {
    selId = null;
    const ev = game.play(move);
    await handleEvents(ev);
    runAI();
  }

  async function handleEvents(ev) {
    lastCell = null; lastFlip = false;
    for (const e of ev) {
      if (e.type === 'place') { lastCell = { r: e.r, c: e.c }; sfx('place'); }
      if (e.type === 'hero') { lastCell = { r: e.r, c: e.c }; lastFlip = true; sfx('hero'); }
      if (e.type === 'draw') sfx('draw');
    }
    render();
    const pass = ev.filter((e) => e.type === 'pass');
    if (pass.length) {
      sfx('pass');
      await toast(pass[0].player === ME ? '둘 수 있는 수가 없어 <b>내 차례를 건너뜁니다</b>' : '흰 장미는 둘 수 없어 <b>차례를 건너뜁니다</b>', 1300);
    }
    const over = ev.find((e) => e.type === 'gameOver');
    if (over) showEnd(over);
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
      if (mv.cardId != null) {
        const el = document.querySelector(`#opp-hand .pcard[data-id="${mv.cardId}"]`);
        if (el) el.classList.add('ai-pick');
        sfx('card');
        await sleep(AI_SHOW); if (my !== token) return;
      }
      const ev = game.play(mv);
      busy = false;
      await handleEvents(ev); if (my !== token) return;
    }
    busy = false;
    render();
  }

  function showEnd(over) {
    const s = over.scores;
    const reason = over.reason === 'tokens' ? '장미 52개가 모두 놓였어요.' : '두 사람 모두 더 낼 카드가 없어요.';
    $('end-title').textContent = over.winner === ME ? '🌹 승리!' : over.winner === AI ? '흰 장미 승리' : '무승부';
    $('end-reason').textContent = reason;
    const row = (name, x, win) => `<tr class="${win ? 'win' : ''}"><td>${name}</td><td>${x.total}</td><td>${x.largest}</td><td>${x.stones}</td></tr>`;
    $('result-table').innerHTML = '<tr><th></th><th>점수</th><th>최대 영토</th><th>장미</th></tr>' + row('빨강(나)', s[0], over.winner === ME) + row('흰색(AI)', s[1], over.winner === AI);
    $('end-modal').hidden = false;
    sfx(over.winner === ME ? 'win' : 'lose');
  }

  function newGame(weights) {
    token++; busy = false; selId = null; lastCell = null;
    aiWeights = weights || null;
    game = new E.RoseGame({ seed: (Math.random() * 2 ** 32) >>> 0, variants: setup ? setup.getVariants() : {} });
    $('ai-label').textContent = aiWeights ? '🧠 학습 AI' : 'AI';
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    runAI();
  }
  // 변형 규칙·상대 AI·전략 연구소 (공용 모듈)
  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'rose', gameName: '장미전쟁', variantDefs: E.VARIANTS,
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.RoseAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.RoseAudio) window.RoseAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.RoseAudio) window.RoseAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.RoseGame({ seed: 1 });
  render();
  function startPractice(g) {
    token++; busy = false; selId = null; lastCell = null; aiWeights = null;
    game = g;
    $('start-modal').hidden = true; $('end-modal').hidden = true; $('rules-modal').hidden = true;
    render();
    runAI();
  }
  window.RoseUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice, getSel: () => selId,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
