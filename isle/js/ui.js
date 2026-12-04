/* 군도 쟁탈 화면: 사람(산호 함대, 좌석 0) vs AI(청람 함대, 좌석 1). 엔진 IsleEngine, AI IsleAI(없으면 대체 AI), 소리 IsleAudio(있으면). */
(function () {
  'use strict';
  const E = window.IsleEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 250 : 550;
  const ME = 0, AI = 1;
  const BONUS_NAME = { pearl: '진주', light: '등대', storm: '폭풍' };

  let game = null, selV = null, busy = false, token = 0, practice = false, lastEdge = -1;
  const sfx = (n) => { try { window.IsleAudio && window.IsleAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/sea-bg.webp', () => $('app') && $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const me = g.current; let best = null, bestV = -1e9;
    for (const m of g.legalMoves()) {
      const c = g.clone(); c.play(m);
      const s = c.scores();
      let v = s[me].total - s[1 - me].total;
      for (const i of E.EDGES[m.edge].islands) { const x = c.islandSums(i); v += (x[me] - x[1 - me]) * 0.05; }
      v += Math.random() * 0.1;
      if (v > bestV) { bestV = v; best = m; }
    }
    return best;
  }
  let aiOverride = null; // 튜토리얼용: (game) => move | null
  let aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.IsleAI && window.IsleAI.choose ? window.IsleAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  // ── 판 (한 번 만든다) ──
  const isles = [], straits = [];
  (function buildBoard() {
    const board = $('board');
    E.EDGES.forEach((e, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'strait ' + e.kind;
      b.dataset.e = String(k);
      if (e.kind === 'h') { b.style.gridRow = String(2 * e.r + 1); b.style.gridColumn = String(2 * e.c + 2); }
      else { b.style.gridRow = String(2 * e.r + 2); b.style.gridColumn = String(2 * e.c + 1); }
      b.addEventListener('click', () => onStrait(k));
      board.appendChild(b);
      straits.push(b);
    });
    for (let i = 0; i < 16; i++) {
      const r = Math.floor(i / 4), c = i % 4;
      const d = document.createElement('div');
      d.dataset.i = String(i);
      d.style.gridRow = String(2 * r + 2); d.style.gridColumn = String(2 * c + 2);
      board.appendChild(d);
      isles.push(d);
    }
  }());

  function bagHtml(p) {
    let h = '';
    for (let v = 1; v <= 6; v++) {
      const n = game.bags[p].filter((x) => x === v).length + (p === AI ? game.hands[p].filter((x) => x === v).length : 0);
      h += `<span class="lv${n === 0 ? ' zero' : ''}"><b>${v}</b><i>${n}</i></span>`;
    }
    return h;
  }

  function render() {
    if (!game) return;
    const mine = !game.isOver && game.current === ME && !busy;
    const sc = game.scores();
    straits.forEach((b, k) => {
      const t = game.edges[k];
      let cls = 'strait ' + E.EDGES[k].kind;
      const can = mine && selV != null && !t;
      if (can) cls += ' can';
      if (k === lastEdge) cls += ' last';
      b.className = cls;
      b.innerHTML = t ? `<span class="tile p${t.p}">${t.v}</span>` : '';
      b.disabled = !can;
      b.setAttribute('aria-label', t ? `${t.p === ME ? '산호' : '청람'} 깃발 ${t.v}` : '빈 해협');
    });
    isles.forEach((d, i) => {
      const o = game.owner[i];
      let cls = `isle t${(i * 7 + 3) % 3} b-${game.bonus[i]}`;
      if (o !== null) cls += ' own' + o;
      d.className = cls;
      const s = game.islandSums(i);
      d.innerHTML = (s[0] || s[1]) ? `<span class="sum"><b class="s0">${s[0]}</b><b class="s1">${s[1]}</b></span>` : '';
      d.setAttribute('aria-label', `섬 ${i + 1}, 보너스 ${BONUS_NAME[game.bonus[i]]}, ${o === null ? `산호 ${s[0]} 대 청람 ${s[1]}` : o === 2 ? '무주도' : (o === ME ? '산호 함대 차지' : '청람 함대 차지')}`);
    });

    const mh = $('my-hand');
    mh.innerHTML = '';
    let selShown = false;
    game.hands[ME].forEach((v) => {
      const b = document.createElement('button');
      b.type = 'button';
      const isSel = selV === v && !selShown;
      if (isSel) selShown = true;
      b.className = 'tile p0' + (isSel ? ' sel' : '');
      b.dataset.v = String(v);
      b.textContent = String(v);
      b.setAttribute('aria-label', `깃발 ${v}`);
      b.disabled = !mine;
      b.addEventListener('click', () => select(v));
      mh.appendChild(b);
    });
    $('opp-hand').innerHTML = game.hands[AI].map(() => '<div class="tile back p1"></div>').join('');
    $('my-bag').innerHTML = bagHtml(ME);
    $('opp-bag').innerHTML = bagHtml(AI);
    $('my-score').textContent = String(sc[ME].total);
    $('opp-score').textContent = String(sc[AI].total);
    $('my-pearl').textContent = String(game.pearls[ME]);
    $('opp-pearl').textContent = String(game.pearls[AI]);
    $('opp-side').classList.toggle('turn', !game.isOver && game.current === AI);
    $('my-side').classList.toggle('turn', !game.isOver && game.current === ME);

    const s = $('status');
    if (game.isOver) s.innerHTML = '<b>게임 끝</b>';
    else if (game.current === AI) s.innerHTML = '<b>청람 함대</b> 생각 중…';
    else if (selV == null) s.innerHTML = '<b>내 차례</b> · 깃발 타일을 고르세요';
    else s.innerHTML = `<b>깃발 ${selV}</b> · 빛나는 해협에 꽂으세요`;
  }

  function select(v) {
    if (busy || game.isOver || game.current !== ME) return;
    selV = selV === v ? null : v;
    sfx('pick');
    render();
  }

  function onStrait(k) {
    if (busy || game.isOver || game.current !== ME || selV == null || game.edges[k]) return;
    apply({ edge: k, v: selV });
  }

  async function apply(move) {
    selV = null;
    const ev = game.play(move);
    await handleEvents(ev);
    runAI();
  }

  async function handleEvents(ev) {
    for (const e of ev) if (e.type === 'place') { lastEdge = e.edge; sfx('place'); }
    render();
    for (const e of ev.filter((x) => x.type === 'claim')) {
      const who = e.owner === ME ? '산호 함대' : e.owner === AI ? '청람 함대' : null;
      const bon = e.bonus === 'pearl' ? ` · 진주 +1 → ${e.completer === ME ? '나' : '상대'}` : e.bonus === 'light' ? ` · 등대: ${e.completer === ME ? '내가' : '상대가'} 한 번 더` : '';
      sfx(e.owner === 2 ? 'storm' : e.owner === ME ? 'claim' : 'lose-isle');
      if (e.bonus === 'pearl') sfx('pearl');
      await toast(`${who ? `<b>${who}</b>가 섬을 차지했어요` : '<b>동점</b> — 아무도 못 가진 섬'} (${e.sums[0]} : ${e.sums[1]})${bon}`, 1300);
    }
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
    const s = game.scores();
    $('end-title').textContent = over.winner === ME ? '⚓ 승리!' : over.winner === AI ? '청람 함대 승리' : '무승부';
    $('end-reason').textContent = '모든 해협이 깃발로 찼어요. 점수 = 차지한 섬 + 진주';
    const row = (name, x, w) => `<tr class="${w ? 'win' : ''}"><td>${name}</td><td>${x.islands}</td><td>${x.pearls}</td><td><b>${x.total}</b></td></tr>`;
    $('result-table').innerHTML = '<tr><th></th><th>섬</th><th>진주</th><th>점수</th></tr>' +
      row('산호(나)', s[0], over.winner === ME) + row('청람(AI)', s[1], over.winner === AI);
    if (!practice) $('end-modal').hidden = false;
    sfx(over.winner === ME ? 'win' : 'lose');
  }

  function reset() { token++; busy = false; selV = null; lastEdge = -1; practice = false; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.IsleGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('ai-label').textContent = aiWeights ? '🧠 학습 AI' : 'AI';
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    runAI();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'isle', gameName: '군도 쟁탈', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.IsleAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.IsleAudio) window.IsleAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.IsleAudio) window.IsleAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.IsleGame({ seed: 1 });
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
  window.IsleUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice, getSel: () => selV,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
