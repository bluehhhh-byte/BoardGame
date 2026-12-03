/* 등롱 잇기 화면: 사람(주홍, 좌석 0) vs AI(청록, 좌석 1). 엔진 LanternEngine, AI LanternAI(없으면 대체 AI), 소리 LanternAudio(있으면). */
(function () {
  'use strict';
  const E = window.LanternEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const AI_THINK = reduced ? 250 : 550;
  const ME = 0, AI = 1;
  const NAME = ['주홍 등롱', '청록 등롱'];

  let game = null, selV = null, busy = false, token = 0, lastCell = -1;
  let stacked = new Set(); // 덮인 적이 있는 칸(겹침 표시)
  const sfx = (n) => { try { window.LanternAudio && window.LanternAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/lake-bg.webp', () => $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const ms = g.legalMoves();
    for (const m of ms) { const c = g.clone(); c.play(m); if (c.isOver && c.winner === g.current) return m; }
    return ms[Math.floor(Math.random() * ms.length)];
  }
  let aiOverride = null; // 튜토리얼용: (game) => move | null
  let aiWeights = null;   // 전략 연구소에서 학습한 가중치(없으면 기본 AI)
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.LanternAI && window.LanternAI.choose ? window.LanternAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  // ── 판 만들기 (한 번) ──
  const hexes = [];
  (function buildBoard() {
    const pts = E.CELLS.map(({ q, r }) => ({ x: Math.sqrt(3) * (q + r / 2), y: 1.5 * r }));
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const board = $('board');
    pts.forEach((p, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hex';
      b.dataset.i = String(i);
      b.style.left = (7 + 86 * (p.x - minX) / (maxX - minX)) + '%';
      b.style.top = (8 + 84 * (p.y - minY) / (maxY - minY)) + '%';
      b.addEventListener('click', () => onCell(i));
      board.appendChild(b);
      hexes.push(b);
    });
  }());

  function leftHtml(p) {
    let h = '';
    for (let v = 1; v <= 9; v++) {
      const n = 2 - game.played[p].filter((x) => x === v).length;
      h += `<span class="lv${n === 0 ? ' zero' : ''}"><b>${v}</b><i>${n}</i></span>`;
    }
    return h;
  }

  function render() {
    if (!game) return;
    const myTurn = !game.isOver && game.current === ME && !busy;
    const legal = myTurn && selV != null ? game.legalMoves().filter((m) => m.v === selV) : [];
    const legalCells = new Set(legal.map((m) => m.cell));
    const win = new Set(game.winLine || []);
    hexes.forEach((b, i) => {
      const t = game.board[i];
      let cls = 'hex';
      if (legalCells.has(i)) cls += t ? ' cover' : ' can';
      if (i === lastCell) cls += ' last';
      if (win.has(i)) cls += ' win';
      b.className = cls;
      b.innerHTML = t ? `<span class="lc p${t.p}">${t.v}${stacked.has(i) ? '<i class="stack"></i>' : ''}</span>` : '';
      b.setAttribute('aria-label', t ? `${NAME[t.p]} 밝기 ${t.v}` : '빈 칸');
      b.disabled = !legalCells.has(i);
    });

    const mh = $('my-hand');
    mh.innerHTML = '';
    game.hands[ME].forEach((v, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lcard p0' + (selV === v && game.hands[ME].indexOf(v) === k ? ' sel' : '');
      b.dataset.v = String(v);
      b.textContent = String(v);
      b.setAttribute('aria-label', `밝기 ${v} 카드`);
      b.disabled = !myTurn;
      b.addEventListener('click', () => select(v));
      mh.appendChild(b);
    });
    $('opp-hand').innerHTML = game.hands[AI].map(() => '<div class="lcard back p1"></div>').join('');
    $('my-left').innerHTML = leftHtml(ME);
    $('opp-left').innerHTML = leftHtml(AI);

    $('opp-side').classList.toggle('turn', !game.isOver && game.current === AI);
    $('my-side').classList.toggle('turn', !game.isOver && game.current === ME);

    const s = $('status');
    if (game.isOver) s.innerHTML = '<b>게임 끝</b>';
    else if (game.current === AI) s.innerHTML = '<b>청록 등롱</b> 생각 중…';
    else if (selV == null) s.innerHTML = '<b>내 차례</b> · 카드를 고르세요';
    else s.innerHTML = `<b>밝기 ${selV}</b> · 빛나는 칸에 놓으세요(점선 = 덮기)`;
  }

  function select(v) {
    if (busy || game.isOver || game.current !== ME) return;
    selV = selV === v ? null : v;
    sfx('pick');
    render();
  }

  function onCell(i) {
    if (busy || game.isOver || game.current !== ME || selV == null) return;
    const m = game.legalMoves().find((x) => x.cell === i && x.v === selV);
    if (m) apply(m);
  }

  async function apply(move) {
    selV = null;
    const ev = game.play(move);
    await handleEvents(ev);
    runAI();
  }

  async function handleEvents(ev) {
    for (const e of ev) {
      if (e.type === 'place') {
        lastCell = e.cell;
        if (e.covered) { stacked.add(e.cell); sfx('cover'); } else sfx('place');
      }
    }
    render();
    const passes = ev.filter((e) => e.type === 'pass');
    const over = ev.find((e) => e.type === 'gameOver');
    if (passes.length && !over) {
      sfx('pass');
      const who = passes[0].player;
      await toast(who === ME ? '둘 곳이 없어 <b>내 차례를 건너뜁니다</b>' : '청록 등롱은 둘 곳이 없어 <b>차례를 건너뜁니다</b>', 1300);
    }
    if (over) {
      if (over.reason === 'exhausted') await toast('두 사람 모두 둘 곳이 없어요', 1000);
      await sleep(reduced ? 200 : 700);
      showEnd(over);
    }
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
    $('end-title').textContent = over.winner === ME ? '🏮 승리!' : over.winner === AI ? '청록 등롱 승리' : '무승부';
    $('end-reason').textContent = over.reason === 'line' ? '4개를 한 줄로 이었어요' : '카드가 모두 떨어져 가장 긴 줄로 판정했어요';
    const row = (name, x, w) => `<tr class="${w ? 'win' : ''}"><td>${name}</td><td>${x.longest}</td><td>${x.cells}</td><td>${x.sum}</td></tr>`;
    $('result-table').innerHTML = '<tr><th></th><th>가장 긴 줄</th><th>칸 수</th><th>밝기 합</th></tr>' +
      row('주홍(나)', s[0], over.winner === ME) + row('청록(AI)', s[1], over.winner === AI);
    if (!practice) $('end-modal').hidden = false; // 튜토리얼 연습 판은 말풍선이 결과를 설명한다
    sfx(over.winner === ME ? 'win' : 'lose');
  }

  let practice = false;
  function reset() { token++; busy = false; selV = null; lastCell = -1; stacked = new Set(); practice = false; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.LanternGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('ai-label').textContent = aiWeights ? '🧠 학습 AI' : 'AI';
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
    runAI();
  }

  // 상대 AI·전략 연구소 (공용 모듈)
  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'lantern', gameName: '등롱 잇기', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.LanternAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.LanternAudio) window.LanternAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.LanternAudio) window.LanternAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.LanternGame({ seed: 1 });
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
  window.LanternUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice, getSel: () => selV,
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
