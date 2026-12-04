/* 안개의 다이묘 화면: 나(좌석 0) + AI 다케루·세이란·하야테(1~3). 엔진 DaimyoEngine, AI DaimyoAI(없으면 대체 AI), 소리 DaimyoAudio(있으면).
   계획: 내 구니 탭 → 명령 토큰 탭(같은 토큰 다시 = 지우기). 진군이면 이웃 구니 탭 → 병력 −/+ → 진군 명령.
   계획 확정 → AI 셋이 몰래 계획 → 공개 후 징세·징병·진군(진군 순서)·축성을 차례로 보여 준다. */
(function () {
  'use strict';
  const E = window.DaimyoEngine;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const T = (ms) => (reduced ? Math.min(ms, 250) : ms);
  const ME = 0;
  const NM = E.NAMES;
  const KIND = { tax: '징세', recruit: '징병', march: '진군', build: '축성' };
  const LIMIT = { tax: 1, recruit: 1, march: 2, build: 1 };
  const TOKENS = ['tax', 'recruit', 'march', 'march', 'build'];
  const SEASON = ['봄', '여름', '가을'];
  const PN = (i) => E.PROV[i].name;

  let game = null, busy = false, token = 0, practice = false;
  let draft = [], sel = null, march = null; // march = {from, to|null, n}
  let view = null, shown = null, lastProv = [], fightProv = null;
  const sfx = (n) => { try { window.DaimyoAudio && window.DaimyoAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };

  function probe(src, ok) { const im = new Image(); im.onload = ok; im.src = src; }
  probe('assets/bg.webp', () => $('app') && $('app').classList.add('imgs'));

  function fallbackChoose(g) {
    const p = g.current, mine = g.owner.map((o, i) => (o === p ? i : -1)).filter((i) => i >= 0);
    const orders = [];
    if (mine.length) orders.push({ prov: mine[0], kind: 'tax' });
    const big = mine.filter((i) => g.troops[i] >= 3);
    for (const i of big.slice(0, 2)) {
      const t = E.NB[i].find((j) => g.owner[j] !== p);
      if (t !== undefined && !orders.some((o) => o.prov === i)) orders.push({ prov: i, kind: 'march', to: t, n: g.troops[i] - 1 });
    }
    const rec = mine.find((i) => !orders.some((o) => o.prov === i));
    if (rec !== undefined) orders.push({ prov: rec, kind: 'recruit' });
    return { type: 'plan', orders: orders.slice(0, 4) };
  }
  let aiOverride = null, aiWeights = null;
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (o) return o;
    return window.DaimyoAI && window.DaimyoAI.choose ? window.DaimyoAI.choose(g, Math.random, aiWeights) : fallbackChoose(g);
  };

  const planning = () => !!game && !game.isOver && game.phase === 'plan' && game.current === ME && !busy;
  const orderAt = (i) => draft.find((o) => o.prov === i);
  const countKind = (k, except) => draft.filter((o) => o.kind === k && o.prov !== except).length;
  const S = () => view || game;

  function snapshot(g) {
    return { round: g.round, order: g.marchOrder(), owner: g.owner.slice(), troops: g.troops.slice(), castle: g.castle.slice(), gold: g.gold.slice(), reserve: g.reserve.slice(), well: g.well.slice(), scores: g.scores.slice() };
  }

  function roundLabel() {
    if (game.isOver && !view) return '2년 모두 끝 · 최종 결산';
    const r = view ? view.round : game.round;
    const y = r <= 3 ? 1 : 2, s = SEASON[(r - 1) % 3];
    const ord = (view ? view.order : game.marchOrder()).map((p) => NM[p]).join('›');
    return `${y}년 · ${s}${r % 3 === 0 ? ' (결산)' : ''}${view ? ' · 처리 중' : ''} · 진군 순서 ${ord}`;
  }

  function render() {
    if (!game) return;
    const s = S();
    const plans = shown || [draft, [], [], []];
    // 길 + 진군 화살표
    let svg = '';
    E.ROADS.forEach(([a, b]) => { svg += `<line class="road" x1="${E.PROV[a].x}" y1="${E.PROV[a].y}" x2="${E.PROV[b].x}" y2="${E.PROV[b].y}"/>`; });
    plans.forEach((pl, p) => (pl || []).forEach((o) => {
      if (o.kind !== 'march') return;
      const A = E.PROV[o.prov], B = E.PROV[o.to];
      const ex = A.x + (B.x - A.x) * 0.72, ey = A.y + (B.y - A.y) * 0.72;
      svg += `<line class="arrow c${p}" x1="${A.x}" y1="${A.y}" x2="${ex}" y2="${ey}"/><circle class="arrow-end c${p}" cx="${ex}" cy="${ey}" r="1.6"/>`;
    }));
    if (march && march.to !== null) {
      const A = E.PROV[march.from], B = E.PROV[march.to];
      svg += `<line class="arrow c0 pending" x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}"/>`;
    }
    // 구니
    const targets = march && march.to === null ? E.NB[march.from] : [];
    let provs = '';
    E.PROV.forEach((pv, i) => {
      const o = s.owner[i];
      const cls = ['prov', o === null ? 'neutral' : 'o' + o, 'r' + pv.region];
      if (sel === i || (march && march.from === i)) cls.push('sel');
      if (targets.includes(i)) cls.push('target');
      if (fightProv === i) cls.push('fight');
      if (lastProv.includes(i)) cls.push('last');
      let ord = null, op = null;
      plans.forEach((pl, p) => (pl || []).forEach((x) => { if (x.prov === i) { ord = x; op = p; } }));
      const who = o === null ? '중립(낭인)' : NM[o];
      provs += `<div class="${cls.join(' ')}" data-i="${i}" style="left:${pv.x}%;top:${pv.y}%" role="button" aria-label="${pv.name} ${E.REGIONS[pv.region]}지방, ${who}, 병력 ${s.troops[i]}${s.castle[i] ? ', 성' : ''}${ord ? ', 명령 ' + KIND[ord.kind] : ''}">` +
        `<span class="troops">${s.troops[i]}</span><b class="pname">${pv.name}</b>` +
        (s.castle[i] ? '<i class="castle"></i>' : '') +
        (ord ? `<span class="order ord-${ord.kind} c${op}"${ord.kind === 'march' ? ` data-n="${ord.n}"` : ''}></span>` : '') + '</div>';
    });
    $('map').innerHTML = `<svg id="roads" viewBox="0 0 100 100" preserveAspectRatio="none">${svg}</svg>${provs}`;
    $('map').querySelectorAll('.prov').forEach((d) => d.addEventListener('click', () => onProv(Number(d.dataset.i))));
    // 우물
    const wc = [0, 0, 0, 0, 0]; s.well.forEach((c) => { wc[c]++; });
    $('well').innerHTML = `<img src="assets/well.webp" alt=""><span class="well-label">안개 우물 ${s.well.length}</span><span class="well-tokens">` +
      wc.map((n, c) => (n ? `<i class="dot c${c}" title="${c === 4 ? '낭인' : NM[c]}">${n}</i>` : '')).join('') + '</span>';
    // 명령 토큰
    const canPlan = planning();
    let marchSeen = 0;
    $('orders').innerHTML = TOKENS.map((k, n) => {
      let used;
      if (k === 'march') { used = countKind('march') > marchSeen; marchSeen++; } else used = countKind(k) >= 1;
      const on = (march && k === 'march') || (sel !== null && orderAt(sel) && orderAt(sel).kind === k);
      return `<button type="button" class="tok${used ? ' used' : ''}${on ? ' sel' : ''}" data-k="${k}" data-n="${n}" aria-label="${KIND[k]} 명령"><img src="assets/ord-${k}.webp" alt=""><span>${KIND[k]}</span></button>`;
    }).join('');
    $('orders').querySelectorAll('.tok').forEach((b) => { b.disabled = !canPlan || sel === null; b.addEventListener('click', () => onTok(b.dataset.k)); });
    // 정보
    const pc = (p) => s.owner.filter((o) => o === p).length;
    for (let p = 1; p <= 3; p++) {
      $(`r${p}-score`).textContent = `${s.scores[p]}점`;
      $(`r${p}-prov`).textContent = `구니 ${pc(p)}`;
      $(`r${p}-gold`).textContent = `금 ${s.gold[p]}`;
      $(`rival-${p}`).classList.toggle('turn', !game.isOver && busy && !view && game.current === p);
    }
    $('my-score').textContent = `${s.scores[ME]}점`;
    $('my-prov').textContent = `구니 ${pc(ME)}`;
    $('my-gold').textContent = `금 ${s.gold[ME]}`;
    $('my-reserve').textContent = `남은 병력 ${s.reserve[ME]}`;
    $('my-side').classList.toggle('turn', canPlan);
    $('round').textContent = roundLabel();
    // 진군 패널
    const mp = $('march-panel');
    mp.hidden = !(march && march.to !== null);
    if (!mp.hidden) {
      $('march-n').textContent = march.n;
      $('march-minus').disabled = march.n <= 1;
      $('march-plus').disabled = march.n >= maxSend(march.from);
    }
    $('clear-btn').disabled = !canPlan || (!draft.length && sel === null && !march);
    $('confirm-btn').disabled = !canPlan || game.planErrors(ME, draft).length > 0 || !!march;
    // 상태
    const st = $('status');
    if (game.isOver) st.innerHTML = game.winners.includes(ME) ? '<b>아키쓰가 내 깃발 아래로 — 승리!</b>' : `<b>${game.winners.map((p) => NM[p]).join('·')}</b>의 승리`;
    else if (view) { /* 처리 중 문구는 handleEvents가 씀 */ }
    else if (busy) st.innerHTML = '다이묘들이 몰래 계획을 세우는 중…';
    else if (march && march.to === null) st.innerHTML = `<b>${PN(march.from)}</b>에서 진군 · 빛나는 <b>이웃 구니</b>를 누르세요`;
    else if (march) st.innerHTML = `<b>${PN(march.from)} → ${PN(march.to)}</b> · 보낼 병력을 정하고 <b>진군 명령</b>`;
    else if (sel !== null) {
      const o = orderAt(sel);
      st.innerHTML = `<b>${PN(sel)}</b>(병력 ${game.troops[sel]}) · 놓을 <b>명령 토큰</b>을 누르세요${o ? ` · 같은 토큰을 다시 누르면 <b>${KIND[o.kind]}</b> 취소` : ''}`;
    } else st.innerHTML = `<b>계획</b> · 내 구니를 눌러 명령을 놓아요 (${draft.length}/4)${draft.length ? ' · 다 놓았으면 <b>계획 확정</b>' : ''}`;
  }

  const maxSend = (from) => Math.max(1, game.troops[from] + 4);

  function onProv(i) {
    if (!planning()) return;
    if (march && march.to === null) {
      if (E.NB[march.from].includes(i)) {
        const prev = orderAt(march.from);
        march.to = i;
        march.n = prev && prev.kind === 'march' && prev.to === i ? prev.n : Math.max(1, game.troops[march.from] - 1);
        sfx('pick'); render(); return;
      }
      if (i === march.from) { march = null; sel = null; render(); return; }
    }
    if (march && march.to !== null) return;
    if (game.owner[i] !== ME) { $('status').innerHTML = `<b>${PN(i)}</b>은(는) 내 구니가 아니에요 · 명령은 내 구니에만`; return; }
    march = null;
    sel = sel === i ? null : i;
    sfx('pick');
    render();
  }

  function onTok(k) {
    if (!planning() || sel === null) return;
    const cur = orderAt(sel);
    if (cur && cur.kind === k) { draft = draft.filter((o) => o !== cur); sel = null; march = null; sfx('pick'); render(); return; }
    const others = draft.filter((o) => o.prov !== sel).length;
    if (others >= 4) { $('status').innerHTML = '명령은 <b>4개까지</b>예요 · 다른 명령을 먼저 지우세요'; return; }
    if (countKind(k, sel) >= LIMIT[k]) { $('status').innerHTML = `<b>${KIND[k]}</b> 토큰은 이미 다 썼어요`; return; }
    if (k === 'march') { march = { from: sel, to: null, n: 1 }; sfx('pick'); render(); return; }
    draft = draft.filter((o) => o.prov !== sel).concat([{ prov: sel, kind: k }]);
    if (k === 'build' && game.castle[sel]) $('status').innerHTML = '이미 성이 있어 축성은 무시돼요';
    sel = null; sfx('order'); render();
  }

  $('march-minus').addEventListener('click', () => { if (march && march.n > 1) { march.n--; render(); } });
  $('march-plus').addEventListener('click', () => { if (march && march.n < maxSend(march.from)) { march.n++; render(); } });
  $('march-ok').addEventListener('click', () => {
    if (!planning() || !march || march.to === null) return;
    draft = draft.filter((o) => o.prov !== march.from).concat([{ prov: march.from, kind: 'march', to: march.to, n: march.n }]);
    march = null; sel = null; sfx('order'); render();
  });
  $('march-cancel').addEventListener('click', () => { march = null; render(); });
  $('clear-btn').addEventListener('click', () => { if (!planning()) return; draft = []; sel = null; march = null; render(); });
  $('confirm-btn').addEventListener('click', () => { if (planning() && !march && !game.planErrors(ME, draft).length) submit(); });

  async function submit() {
    const my = token;
    sfx('confirm');
    sel = null; march = null; busy = true;
    game.play({ type: 'plan', orders: draft.map((o) => ({ ...o })) });
    let ev = [];
    while (game.current !== ME || game.plans.every((x) => x)) {
      if (game.isOver || game.phase !== 'plan') break;
      const pre = snapshot(game);
      render();
      await sleep(T(320)); if (my !== token) return;
      ev = game.play(aiChoose(game));
      if (game.current === 0 || game.isOver) { await resolveShow(ev, pre); return; }
    }
  }

  async function resolveShow(ev, pre) {
    const my = token;
    view = pre; busy = true;
    const st = $('status');
    const say = (h) => { st.innerHTML = h; };
    const reveal = ev.find((e) => e.type === 'reveal');
    shown = reveal ? reveal.plans : null;
    lastProv = []; render();
    sfx('reveal'); say('<b>공개!</b> 모두의 명령이 드러났어요'); await sleep(T(1100)); if (my !== token) return;
    let i = 0;
    while (i < ev.length) {
      const e = ev[i];
      if (e.type === 'tax' || e.type === 'recruit' || e.type === 'build') {
        const grp = [];
        while (i < ev.length && ev[i].type === e.type) grp.push(ev[i++]);
        for (const g of grp) {
          if (g.type === 'tax') view.gold[g.player] += g.gain;
          if (g.type === 'recruit') { view.troops[g.prov] += g.n; view.reserve[g.player] -= g.n; }
          if (g.type === 'build') { view.castle[g.prov] = true; view.gold[g.player] -= E.BUILD_COST; }
        }
        lastProv = grp.map((g) => g.prov);
        sfx(e.type);
        say(`<b>${KIND[e.type]}</b> · ` + grp.map((g) => `${NM[g.player]} ${PN(g.prov)}${g.type === 'tax' ? ` +금${g.gain}` : g.type === 'recruit' ? ` +${g.n}` : ' 성'}`).join(' · '));
        render(); await sleep(T(950)); if (my !== token) return;
        continue;
      }
      i++;
      if (e.type === 'cancel') {
        lastProv = [e.prov]; say(`${NM[e.player]}의 <b>${PN(e.prov)}</b> 진군 취소 (구니를 잃었거나 병력이 1)`);
        render(); await sleep(T(800));
      } else if (e.type === 'move') {
        view.troops[e.from] -= e.n; view.troops[e.to] += e.n; lastProv = [e.from, e.to];
        sfx('march'); say(`${NM[e.player]} 이동 · ${PN(e.from)} → <b>${PN(e.to)}</b> ${e.n}`);
        render(); await sleep(T(750));
      } else if (e.type === 'battle') {
        await showBattle(e); if (my !== token) return;
      } else if (e.type === 'score') {
        view.scores = e.scores.slice(); lastProv = [];
        sfx('score'); render();
        await toast(`🔔 ${e.round === 3 ? '1년' : '2년'} 결산 · ` + e.gain.map((g, p) => `${NM[p]} +${g}`).join(' · '), 2000);
      } else if (e.type === 'flush') {
        view.well = Array(5).fill(E.GRAY);
        say('안개 우물을 비웠어요 · 남은 병력은 주인에게 돌아가요'); render(); await sleep(T(800));
      }
      if (my !== token) return;
    }
    view = null; shown = null; lastProv = []; fightProv = null; draft = [];
    busy = false;
    render();
    if (ev.some((e) => e.type === 'gameOver')) { await sleep(T(600)); showEnd(); }
  }

  async function showBattle(e) {
    const my = token;
    const dc = e.defender === null ? 4 : e.defender;
    const dn = e.defender === null ? '낭인' : NM[e.defender];
    view.troops[e.from] -= e.n;
    fightProv = e.to; lastProv = [e.from, e.to];
    sfx('march');
    $('status').innerHTML = `<b>${NM[e.player]}</b> ${PN(e.from)} → <b>${PN(e.to)}</b> 공격 ${e.n} vs ${dn} ${e.m}${e.drawn.bonus ? ' (성 +2)' : ''}`;
    render();
    const b = $('battle');
    $('battle-title').innerHTML = `${PN(e.to)} 전투 · 우물에서 <b>${e.n + e.m}개</b>를 꺼내요`;
    $('battle-result').innerHTML = '';
    const toks = [];
    for (let k = 0; k < e.drawn.A; k++) toks.push(`c${e.player}`);
    for (let k = 0; k < e.drawn.Dtok; k++) toks.push(`c${dc}`);
    for (let k = toks.length; k < e.n + e.m; k++) toks.push('other');
    for (let k = toks.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [toks[k], toks[j]] = [toks[j], toks[k]]; }
    $('battle-tokens').innerHTML = '';
    b.hidden = false;
    sfx('battle');
    await sleep(T(300));
    for (const c of toks) {
      if (my !== token) return;
      const t = document.createElement('i'); t.className = `tk ${c} pop`;
      if (c === 'other') t.title = '다른 다이묘의 병력(주인에게 돌아감)';
      $('battle-tokens').appendChild(t);
      await sleep(T(110));
    }
    const D = e.drawn.Dtok + e.drawn.bonus;
    $('battle-result').innerHTML = `${NM[e.player]} <b>${e.drawn.A}</b> : <b>${D}</b> ${dn}${e.drawn.bonus ? '(성+2)' : ''} → ` +
      (e.win ? `<b>${NM[e.player]} 점령!</b> 남은 병력 ${e.survivors}` : `<b>${dn} 방어!</b> 남은 병력 ${e.survivors}`) +
      (e.n + e.m - e.drawn.A - e.drawn.Dtok > 0 ? '<br><small>회색 물음표: 다른 전투에서 남았던 병력 · 꺼내지 못한 병력은 우물에 남아요</small>' : '');
    const mine = e.player === ME || e.defender === ME;
    const good = (e.player === ME && e.win) || (e.defender === ME && !e.win);
    sfx(mine ? (good ? 'win-battle' : 'lose-battle') : (e.win ? 'win-battle' : 'lose-battle'));
    if (e.win) view.owner[e.to] = e.player;
    view.troops[e.to] = e.survivors;
    render();
    await sleep(T(1500));
    b.hidden = true; fightProv = null;
  }

  function toast(html, ms) {
    const t = $('toast'); t.innerHTML = html; t.hidden = false;
    return sleep(T(ms)).then(() => { t.hidden = true; });
  }

  function showEnd() {
    const w = game.winners;
    $('end-title').textContent = w.includes(ME) ? (w.length > 1 ? '⚑ 공동 패권!' : '⚑ 아키쓰의 패자!') : `${w.map((p) => NM[p]).join('·')}의 승리`;
    const rank = [0, 1, 2, 3].sort((a, b) => game.scores[b] - game.scores[a] || a - b);
    $('end-score').innerHTML = rank.map((p) => `<p${p === ME ? ' class="me"' : ''}>${w.includes(p) ? '⚑ ' : ''}${NM[p]}: <b>${game.scores[p]}점</b> · 구니 ${game.provCount(p)} · 성 ${game.castle.filter((c, i) => c && game.owner[i] === p).length}</p>`).join('');
    if (!practice) $('end-modal').hidden = false;
    sfx(w.includes(ME) ? 'win' : 'defeat');
  }

  function reset() { token++; busy = false; sel = null; march = null; draft = []; view = null; shown = null; lastProv = []; fightProv = null; practice = false; $('battle').hidden = true; $('toast').hidden = true; }

  function newGame(weights) {
    reset();
    aiWeights = weights || null;
    game = new E.DaimyoGame({ seed: (Math.random() * 2 ** 32) >>> 0 });
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    render();
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'daimyo', gameName: '안개의 다이묘', variantDefs: [],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = () => { if (setup) setup.getWeights().then((w) => newGame(w)); else newGame(); };
  $('start-btn').addEventListener('click', start);
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });

  function syncSound() {
    const A = window.DaimyoAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.DaimyoAudio) window.DaimyoAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.DaimyoAudio) window.DaimyoAudio.toggleMusic(); syncSound(); });
  syncSound();

  game = new E.DaimyoGame({ seed: 1 });
  render();

  function startPractice(g) {
    reset();
    practice = true;
    aiWeights = null;
    game = g;
    $('start-modal').hidden = true; $('end-modal').hidden = true; $('rules-modal').hidden = true;
    render();
  }
  window.DaimyoUI = {
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice,
    getDraft: () => draft.map((o) => ({ ...o })), getSel: () => sel, getMarch: () => (march ? { ...march } : null),
    setAIOverride: (fn) => { aiOverride = fn || null; },
    showStart: () => { $('start-modal').hidden = false; },
  };
}());
