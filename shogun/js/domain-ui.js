/* 쇼군 영지 모드 화면 v4 — 지도 중심.
   · 행동은 지도 위 내 구니를 눌러서만(개발·징병·이동). 징세는 없고 계절마다 자동 수입.
   · 현황판 한 줄(누르면 위협·장인·사건·점수 구성·다음 한 수).
   · 「계절 마치기」 → 펼치는 순서(개발 → 징병 → 이동 → 침공)대로 지도 위에서 재생: 성이 솟고, 적 부대가 행군해 오고, 뚫리면 무너진다.
   엔진: js/domain.js(전역 DomainEngine), 지도: js/map-data.js(전역 DaimyoMap), 도우미: js/domain-util.js */
(function () {
  'use strict';
  const D = window.DomainEngine, M = window.DaimyoMap, U = window.DomainUtil;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const LN = D.LINES;
  const IMG = '../assets/shogun/domain/';
  const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let g = null, draft = [], sel = null, opts = { diff: 2, size: 6 }, started = false, tut = 0;
  let grew = new Set(), fell = new Set(), castleImg = false, vb = null, play = null, playing = false, skip = false;
  let posProv = [], posCamp = [], playLabel = '';

  const probe = new Image(); probe.onload = () => { castleImg = true; if (g) drawMarks(); }; probe.src = IMG + 'castle-1.png';
  const sleep = (ms) => new Promise((r) => setTimeout(r, skip || REDUCED ? 0 : ms));
  const st = () => play || g; // 재생 중엔 재생 상태, 아니면 엔진 상태

  // ---------- 시트 ----------
  function openSheet(html, { lock = false } = {}) {
    $('sheet-body').innerHTML = html;
    $('sheet-x').hidden = lock;
    $('sheet').classList.add('open');
    $('sheet').dataset.lock = lock ? '1' : '';
  }
  function shut() { $('sheet').dataset.lock = ''; $('sheet').classList.remove('open'); }
  function closeSheet() { if ($('sheet').dataset.lock) return; shut(); sel = null; render(); }
  $('sheet-x').addEventListener('click', closeSheet);
  $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) closeSheet(); });

  // ---------- 시작 ----------
  const THREE = () => `<ol class="three"><li>내 영지 <b>${opts.size}곳</b>을 <b>3년(9계절)</b> 동안 키워요. 땅을 넓히는 게 아니라 <b>성을 높이 쌓는</b> 게임이에요.</li>` +
    `<li><b>지도에서 구니를 눌러</b> 성을 올리거나(개발) 병력을 두세요. 금은 계절마다 저절로 들어와요.</li>` +
    `<li>양옆 가문이 <b>부대를 보내 와요</b>. 막지 못하면 그 성이 한 층 무너져요. 9계절 뒤 <b>목표 점수</b>를 넘기면 클리어.</li></ol>`;
  function intro() {
    openSheet(`<div class="intro-card"><h2 id="sheet-title">영지 모드 — 키우는 게임</h2>${THREE()}` +
      `<div class="opt-row"><span class="dim">압박</span><div class="seg" id="seg-diff"><button type="button" data-v="2" class="${opts.diff === 2 ? 'on' : ''}">보통</button><button type="button" data-v="3" class="${opts.diff === 3 ? 'on' : ''}">강</button></div></div>` +
      `<div class="opt-row"><span class="dim">영지</span><div class="seg" id="seg-size">${[5, 6, 7].map((n) => `<button type="button" data-v="${n}" class="${opts.size === n ? 'on' : ''}">${n}곳</button>`).join('')}</div></div>` +
      `<button type="button" class="wide hot" id="tut-btn">🏯 따라 하며 시작 (처음이면 추천)</button>` +
      `<button type="button" class="wide" id="start-btn">바로 시작</button>` +
      `<a class="wide" href="./">쇼군으로 돌아가기</a></div>`, { lock: true });
    const seg = (id, key) => $(id).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; opts[key] = +b.dataset.v; $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); if (key === 'size') { g = newGame(); drawBoard(); } });
    seg('seg-diff', 'diff'); seg('seg-size', 'size');
    $('start-btn').onclick = () => start(false); $('tut-btn').onclick = () => start(true);
  }
  const newGame = () => new D.DomainGame({ seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0, diff: opts.diff, size: opts.size });
  function start(withTut) {
    g = newGame(); draft = []; sel = null; grew = new Set(); fell = new Set(); started = true; tut = withTut ? 1 : 0; play = null;
    ['status', 'menu'].forEach((id) => { $(id).hidden = false; });
    shut(); drawBoard(); render();
  }
  function rules() {
    const s = g.score();
    openSheet(`<h2 id="sheet-title">규칙·점수</h2>${THREE()}<ul class="rules-list">` +
      `<li><b>한 계절</b>: 지도에서 구니를 눌러 군령을 놓아요(구니마다 1장, 계절마다 4장: 개발 2 · 징병 1 · 이동 1). 「계절 마치기」를 누르면 <b>개발 → 징병 → 이동 → 침공</b> 순서로 펼쳐져요.</li>` +
      `<li><b>금</b>: 계절 끝마다 연공 ${D.BASE_INC} + 🌾농 줄기(+층수) + 💰상 줄기(1/1/2). 해 끝(가을)엔 병력 군량을 내요.</li>` +
      `<li><b>개발</b>: 구니마다 줄기 하나를 3층까지(금 2/3/4). 🌾농 = 금 · 🪖병 = 징병 +층수 · 💰상 = 금 · 🏯성 = 방어 +층수.</li>` +
      `<li><b>장인 패</b>: 계절마다 3장. 그 줄기로 지으면 금이 ${D.NO_ARTISAN} 싸고 <b>명품 +${D.CRAFT_PTS}점</b>(무너져도 남음).</li>` +
      `<li><b>처음 1계절</b>은 개발만. <b>${D.TROOP_SEASON}계절부터</b> 징병·이동이 열리고 침공이 와요.</li>` +
      `<li><b>침공</b>: 예고된 후보 구니 중 한 곳으로 와요. 병력 + 방어로 탑 전투. 뚫리면 성 한 층 무너짐 · 금 −2. 막으면 전리품 금 +1.</li></ul>` +
      `<h3>점수 — 지금 ${s.total} / 목표 ${g.target}</h3><table class="sc-tab">` +
      `<tr><td>성 층수 (1층 1 · 2층 4 · 3층 8점)</td><td>${s.dev}</td></tr><tr><td>줄기 가짓수 (2/3/4가지 → 2/4/7점)</td><td>${s.variety}</td></tr>` +
      `<tr><td>모든 구니 1층 이상 (+${D.ALL_DEV})</td><td>${s.allDev}</td></tr><tr><td>명품 (장인 패로 지은 수)</td><td>${s.craft}</td></tr>` +
      `<tr><td>철벽 (뚫림 0번 +3 · 1번 +1)</td><td>${s.repel}</td></tr><tr><td>남은 금 3마다 1점</td><td>${s.gold}</td></tr></table>`);
  }
  $('btn-rules').onclick = () => { if (g && started && !playing) rules(); };

  // ---------- 지도 ----------
  function drawBoard() {
    const pts = g.provs.map((m) => M.TERR[m]).concat(g.camp.map((m) => M.TERR[m]));
    const box = $('dm-map').getBoundingClientRect();
    vb = U.fitView(pts.map((p) => [p.x, p.y + 8]), box.width / Math.max(1, box.height), 40);
    const svg = $('dm-board');
    svg.setAttribute('viewBox', vb.join(' '));
    const mine = new Map(g.provs.map((m, i) => [m, i]));
    let s = `<path class="dm-backdrop" d="${M.BACKDROP}"/>`;
    s += M.TERR.map((t, m) => {
      const r = g.camp.indexOf(m);
      return `<path class="dprov${mine.has(m) ? ' mine' : ''}${r >= 0 ? ' camp' : ''}" data-i="${mine.has(m) ? mine.get(m) : ''}" d="${t.d}"${r >= 0 ? ` style="fill:${g.clanColor(g.rivals[r])}"` : ''}/>`;
    }).join('');
    s += M.SEA.filter(([a, b]) => mine.has(a) && mine.has(b)).map(([a, b]) => `<line class="dm-link-sea" x1="${M.TERR[a].x}" y1="${M.TERR[a].y}" x2="${M.TERR[b].x}" y2="${M.TERR[b].y}"/>`).join('');
    s += '<g id="dm-arrows"></g>';
    svg.innerHTML = s;
    drawMarks();
  }
  const toPx = (x, y) => {
    const box = $('dm-map').getBoundingClientRect(), sc = Math.min(box.width / vb[2], box.height / vb[3]);
    const ox = (box.width - vb[2] * sc) / 2, oy = (box.height - vb[3] * sc) / 2;
    return [(x - vb[0]) * sc + ox, (y - vb[1]) * sc + oy];
  };
  function castleHTML(i) {
    const S = st(), lv = S.lv[i], o = draft.find((d) => d.prov === i && d.kind === 'build');
    const ghost = o && !playing && lv < 3 && castleImg ? `<img class="ghost" src="${IMG}castle-${lv + 1}.png" alt="">` : '';
    if (castleImg) return `<span class="castle">${ghost}<img class="${grew.has(i) ? 'rise' : ''}" src="${IMG}castle-${lv}.png" alt="">${fell.has(i) ? `<img class="ruin" src="${IMG}castle-ruin.png" alt=""><i class="dust"></i>` : ''}</span>`;
    let t = '<i class="stone"></i>';
    for (let k = 1; k <= lv; k++) t += `<i class="tier t${k}${grew.has(i) && k === lv ? '' : ' old'}"></i>`;
    if (fell.has(i)) t += '<i class="rubble"></i><i class="dust"></i>';
    return `<span class="castle">${t}</span>`;
  }
  function spread(pts) {
    const box = $('dm-map').getBoundingClientRect();
    return U.spreadBoxes(pts.map(([x, y]) => [x, y + 11]), 66, 94, box.width, box.height).map(([x, y]) => [x, y - 11]);
  }
  // 이 구니를 노리는 침공(이번 계절)
  const threatsOn = (i) => g.raids.filter((r) => r.cand.includes(i));
  const threatS = (i) => Math.max(0, ...threatsOn(i).map((r) => r.S));
  const oddsCls = (p) => (p >= 0.85 ? 'safe' : p >= 0.55 ? 'mid' : 'risk');
  const used = (kind, except) => draft.filter((o) => o.kind === kind && o.prov !== except).length;
  const canPut = (kind, i) => (draft.length < D.MAX_ORDERS || draft.some((o) => o.prov === i)) && used(kind, i) < g.limit(kind);
  // 아직 군령을 놓을 수 있는 구니인가(완료/미완료 표시용)
  function canAct(i) {
    if (draft.length >= D.MAX_ORDERS) return false;
    if (g.lv[i] < 3 && used('build') < g.limit('build') && g.canLines(i).some((L) => g.buildCost(i, L) <= g.gold)) return true;
    if (g.unlocked('recruit') && used('recruit') < g.limit('recruit')) return true;
    return false;
  }
  function drawMarks() {
    if (!vb || !g) return;
    const S = st(), tgt = {};
    if (!playing && g.phase !== 'done') g.raids.forEach((r) => r.cand.forEach((c) => { tgt[c] = r; }));
    let h = '';
    const P = spread(g.provs.concat(g.camp).map((m) => toPx(M.TERR[m].x, M.TERR[m].y)));
    posProv = P.slice(0, g.n); posCamp = P.slice(g.n);
    g.provs.forEach((m, i) => {
      const [x, y] = P[i], L = S.line[i], o = draft.find((d) => d.prov === i);
      const pips = [1, 2, 3].map((k) => `<i class="${k <= S.lv[i] ? 'on' : ''}"></i>`).join('');
      const ln = L ? `${LN[L].icon}${LN[L].name}<span class="pips">${pips}</span>` : '<span class="empty">빈 터</span>';
      let badge = '';
      if (!playing && g.phase === 'plan' && started) {
        if (o) badge = `<span class="done-b" title="군령 놓음">✓${o.kind === 'build' ? LN[o.line || L].icon : o.kind === 'march' ? '➡' : '🪖'}</span>`;
        else if (canAct(i)) badge = '<span class="todo-b" title="아직 군령 안 놓음"></span>';
      }
      let warn = '';
      if (tgt[i] && started) {
        const p = g.holdOdds(i, threatS(i));
        warn = `<span class="warn-b ${oddsCls(p)}" style="--clan:${g.clanColor(tgt[i].clan)}">⚔${Math.round(p * 100)}%</span>`;
      }
      h += `<button type="button" class="base${sel === i ? ' sel' : ''}${g.crafted[i] ? ' craft' : ''}${o ? ' acted' : ''}" data-i="${i}" style="left:${x}px;top:${y}px" aria-label="${esc(g.names[i])} 성 ${S.lv[i]}층${o ? ', 군령 놓음' : ''}">` +
        castleHTML(i) +
        `<span class="tag"><b>${esc(g.names[i])}</b><span class="ln">${ln}</span><span class="tr">🪖${S.troops[i]} 🛡${g.defBonus(i)}</span></span>` +
        badge + warn + '</button>';
    });
    g.rivals.forEach((c, r) => {
      if (g.camp[r] === undefined) return;
      const [x, y0] = P[g.n + r], y = y0 - 40;
      const rd = g.phase === 'done' || playing ? null : g.raids.find((q) => q.rival === r);
      h += `<div class="camp-mk${rd && !playing ? ' marching' : ''}" style="left:${x}px;top:${y}px;--clan:${g.clanColor(c)}"><img src="assets/mon-${g.clanFace(c)}.webp" alt="">` +
        `<span class="cn">${g.clanName(c)}</span><span class="cs">${playing ? '…' : rd ? `⚔ ${rd.S}명` : '조용'}</span></div>`;
    });
    $('dm-marks').innerHTML = h;
    const arr = $('dm-arrows');
    if (arr) arr.innerHTML = playing || g.phase === 'done' || !started ? '' : g.raids.filter((r) => !r.wako).flatMap((r) => r.cand.map((c) => {
      const a = M.TERR[g.camp[r.rival]], b = M.TERR[g.provs[c]];
      return `<line class="dm-raid-arrow" style="stroke:${g.clanColor(r.clan)}" x1="${a.x}" y1="${a.y}" x2="${(a.x + b.x * 3) / 4}" y2="${(a.y + b.y * 3) / 4}"/>`;
    })).join('');
    document.querySelectorAll('.dprov.mine').forEach((p) => {
      const i = +p.dataset.i;
      p.setAttribute('class', `dprov mine lv${S.lv[i]}${sel === i ? ' sel' : ''}${tgt[i] ? ' threat' : ''}`);
    });
  }
  window.addEventListener('resize', () => { if (g) drawBoard(); });
  $('dm-map').addEventListener('click', (e) => {
    if (!started || playing) return;
    if (e.target.closest('.dm-coach') || e.target.closest('.fx-skip')) return;
    const b = e.target.closest('.base') || e.target.closest('.dprov.mine'); if (!b) return;
    provSheet(+b.dataset.i);
  });

  // ---------- 상단·현황판 ----------
  // 다음 한 수: 지금 금으로 지을 수 있는 개발 중 점수가 가장 많이 오르는 것
  function nextMove() {
    const spent = draft.filter((o) => o.kind === 'build').reduce((a, o) => a + (g.buildCost(o.prov, o.line) || 0), 0);
    if (used('build') >= g.limit('build') || draft.length >= D.MAX_ORDERS) return null;
    const now = g.score(), base = now.total - now.gold;
    let best = null;
    for (let i = 0; i < g.n; i++) {
      if (g.lv[i] >= 3 || draft.some((o) => o.prov === i)) continue;
      for (const L of g.canLines(i)) {
        const c = g.buildCost(i, L); if (c === null || c > g.gold - spent) continue;
        const h = g.clone(); h.line[i] = L; h.lv[i]++; if (g.artisans.includes(L)) h.craft += D.CRAFT_PTS;
        const s2 = h.score(), gain = s2.total - s2.gold - base;
        if (!best || gain > best.gain || (gain === best.gain && c < best.cost)) best = { i, L, gain, cost: c, art: g.artisans.includes(L) };
      }
    }
    return best;
  }
  function render() {
    if (!g) return;
    const v = g.view(), S = st();
    if (!playing) {
      $('hud-season').textContent = g.phase === 'done' ? '결산' : `${v.year}년 ${v.seasonName}`;
      $('hud-round').textContent = `계절 ${v.season}/${D.SEASONS}`;
    }
    if (!playing) $('hud-score').textContent = v.score.total;
    $('hud-goal').textContent = g.target;
    $('hud-gold').textContent = S.gold;
    $('hud-inc').textContent = `+${g.income()}`;
    $('hud-dots').innerHTML = Array.from({ length: D.MAX_ORDERS }, (_, k) => `<i class="${k < draft.length ? 'on' : ''}"></i>`).join('');
    $('btn-end-sub').textContent = playing ? '펼치는 중…' : `군령 ${draft.length}/${D.MAX_ORDERS}`;
    $('btn-end').disabled = g.phase !== 'plan' || playing;
    const ev = v.event, art = v.artisans.map((L) => LN[L].icon + LN[L].name).join('·') || '없음';
    const thr = v.raids.length ? v.raids.map((r) => `<span class="thr" style="--clan:${g.clanColor(r.clan)}">⚔${r.wako ? '왜구' : g.clanName(r.clan)} ${r.S}</span>`).join('') : `<span class="calm">${g.unlocked('recruit') ? '🕊 침공 없음' : '🌱 첫 계절: 개발만'}</span>`;
    $('st-line').innerHTML = playing ? `<span class="calm">▶ ${playLabel} 펼치는 중 — 개발 → 징병 → 이동 → 침공</span>` : g.phase === 'done' && !playing ? '판이 끝났어요 — 결산을 보세요' :
      `${thr}<span class="art">🔨${art}</span>${ev ? `<span class="evt">📜${esc(ev.name)}</span>` : ''}<span class="more">${$('st-more').hidden ? '점수▾' : '접기▴'}</span>`;
    if (!$('st-more').hidden && g.phase !== 'done') $('st-more').innerHTML = statusMore();
    drawMarks();
    coach();
  }
  function statusMore() {
    const v = g.view(), s = g.score(), nm = nextMove();
    const thr = v.raids.length ? v.raids.map((r) => {
      const worst = r.cand.reduce((a, c) => (g.holdOdds(c, r.S) < g.holdOdds(a, r.S) ? c : a), r.cand[0]);
      const need = g.needTroops(worst, r.S);
      return `<li class="thr-li" style="--clan:${g.clanColor(r.clan)}"><b>⚔ ${r.wako ? '왜구' : g.clanName(r.clan)} ${r.S}명</b> → ${r.cand.map((c) => `${esc(g.names[c])} <span class="${oddsCls(g.holdOdds(c, r.S))}">${Math.round(g.holdOdds(c, r.S) * 100)}%</span>`).join(' 또는 ')}` +
        `<small>${need === null ? '병력만으론 70%를 못 넘겨요 — 🏯성 줄기로 방어를 올리세요' : need <= g.troops[worst] ? '지금 병력으로 70% 이상' : `${esc(g.names[worst])}에 병력 ${need}명이면 70% 이상(지금 ${g.troops[worst]}명)`}</small></li>`;
    }).join('') : `<li>${g.unlocked('recruit') ? '이번 계절 침공 없음 — 키울 때예요' : `${D.TROOP_SEASON}계절부터 침공이 와요. 이번 계절은 개발만`}</li>`;
    const ev = v.event;
    return `<ul class="st-list">${thr}<li>🔨 <b>장인 패</b> ${v.artisans.map((L) => LN[L].icon + LN[L].name).join(' · ') || '없음'} — 이 줄기로 지으면 금 −${D.NO_ARTISAN} · 명품 +${D.CRAFT_PTS}점</li>` +
      (ev ? `<li>📜 <b>${esc(ev.name)}</b> ${esc(ev.text)}</li>` : '') + '</ul>' +
      `<div class="st-score"><span>성 ${s.dev}</span><span>줄기 ${s.variety}</span><span>전 구니 ${s.allDev}</span><span>명품 ${s.craft}</span><span>철벽 ${s.repel}</span><span>금 ${s.gold}</span><b>= ${s.total} / ${g.target}</b></div>` +
      `<p class="st-next">${nm ? `👉 다음 한 수: <b>${esc(g.names[nm.i])} ${LN[nm.L].icon}${LN[nm.L].steps[g.lv[nm.i]]}</b> → 점수 <b>+${nm.gain}</b> (금 ${nm.cost}${nm.art ? ' · 장인' : ''})` : '👉 이번 계절 개발은 다 놓았거나 금이 모자라요 — 병력을 두거나 「계절 마치기」'}</p>`;
  }
  $('st-line').onclick = () => { if (playing || !g) return; const m = $('st-more'); m.hidden = !m.hidden; $('st-line').setAttribute('aria-expanded', String(!m.hidden)); render(); };

  // ---------- 따라 하기 ----------
  const TUT = {
    1: { at: '#dm-map', next: true, t: () => `이게 내 영지 <b>${g.n}곳</b>이에요. 성 그림이 <b>층수</b>(0~3층). 9계절 동안 성을 키워 <b>${g.target}점</b>을 넘기면 클리어. 깜빡이는 점 = 아직 군령을 안 놓은 구니.` },
    2: { at: '#status', next: true, t: () => `위 <b>현황판</b>: 침공·🔨장인 패·📜사건. 누르면 <b>점수 구성과 다음 한 수</b>가 나와요. 장인 패 줄기로 지으면 금이 싸고 명품 +${D.CRAFT_PTS}점.` },
    3: { at: '.base', t: () => `<b>지도에서 구니를 눌러</b> 성을 한 층 올려 보세요. 테두리가 빛나는 칸이 장인 패 줄기예요.` },
    4: { at: '#btn-end', t: () => `구니에 ✓가 붙었죠? 이번 계절은 개발 2장까지. 다 놓았으면 <b>「계절 마치기」</b> — 지도에서 결과가 펼쳐져요.` },
    5: { at: '.camp-mk', done: true, t: () => `<b>이제 침공</b>이 와요. 색 깃발이 적 가문, 점선이 노리는 구니예요. 그 구니를 눌러 <b>징병·이동</b>으로 병력을 두면 막을 확률(⚔%)이 올라가요. 현황판을 누르면 몇 명이 필요한지 나와요.` },
  };
  function coach() {
    document.querySelectorAll('.tut-glow').forEach((e) => e.classList.remove('tut-glow'));
    let box = $('coach');
    if (tut === 3 && draft.some((o) => o.kind === 'build')) tut = 4;
    const stp = TUT[tut];
    if (!stp || !g || g.phase === 'done' || playing || $('sheet').classList.contains('open') || (tut === 5 && g.season < D.TROOP_SEASON)) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.id = 'coach'; box.className = 'dm-coach'; box.setAttribute('role', 'status'); $('dm-map').appendChild(box); }
    box.innerHTML = `<p>${stp.t()}</p><div class="coach-row"><button type="button" class="coach-skip">건너뛰기</button>` +
      (stp.next ? '<button type="button" class="coach-next hot">다음</button>' : stp.done ? '<button type="button" class="coach-next hot">알겠어요</button>' : `<span class="coach-step">${tut}/4</span>`) + '</div>';
    box.querySelector('.coach-skip').onclick = () => { tut = 0; coach(); };
    const nx = box.querySelector('.coach-next'); if (nx) nx.onclick = () => { tut = stp.done ? 0 : tut + 1; coach(); };
    const tg = document.querySelector(stp.at); if (tg) tg.classList.add('tut-glow');
  }

  // ---------- 구니 시트(유일한 행동 입구) ----------
  function put(o) { draft = draft.filter((d) => d.prov !== o.prov); draft.push(o); shut(); sel = null; render(); }
  function orderText(o) {
    const n = esc(g.names[o.prov]);
    if (o.kind === 'recruit') return `${n} 🪖징병 (병력 +${g.recruitN(o.prov)})`;
    if (o.kind === 'march') return `${n} ➡ ${esc(g.names[o.to])} 이동 (${g.troops[o.prov]}명)`;
    const L = o.line || g.line[o.prov];
    return `${n} ${LN[L].icon}${LN[L].steps[g.lv[o.prov]]} 짓기 (금 ${g.buildCost(o.prov, L)})`;
  }
  function oddsAfter(i, change) {
    const S = threatS(i); if (!S) return '';
    const now = g.holdOdds(i, S), c = g.clone(); change(c);
    const aft = c.holdOdds(i, S);
    return ` · 막을 확률 ${Math.round(now * 100)}% → <b class="${oddsCls(aft)}">${Math.round(aft * 100)}%</b>`;
  }
  // 이 구니에서 가장 좋은 행동(몬테카를로 봇) — 보조 표시만
  function bestHere(i, acts) {
    const base = draft.filter((o) => o.prov !== i), seed = (g._rng ^ 0x5bd1e995) >>> 0;
    const none = D.evalPlan(g, base, 6, seed);
    let best = null, bv = none + 0.3;
    for (const a of acts) { if (g.validate(base.concat([a]))) continue; const v = D.evalPlan(g, base.concat([a]), 6, seed); if (v > bv) { bv = v; best = a; } }
    return best;
  }
  const same = (a, b) => a && b && a.kind === b.kind && a.prov === b.prov && a.line === b.line && a.to === b.to;
  function provSheet(i) {
    if (g.phase !== 'plan') return;
    sel = i; drawMarks();
    const t = D.TERRAIN[g.terrain[i]], cur = draft.find((o) => o.prov === i), sN = threatS(i);
    const side = g.sides[0].includes(i) ? '서쪽 국경' : g.sides[1].includes(i) ? '동쪽 국경' : '안쪽';
    const acts = [];
    if (g.lv[i] < 3) for (const L of g.canLines(i)) acts.push({ kind: 'build', prov: i, line: L });
    if (g.unlocked('recruit')) acts.push({ kind: 'recruit', prov: i });
    if (g.unlocked('march') && g.troops[i] > 0) for (const j of g.nb[i]) acts.push({ kind: 'march', prov: i, to: j });
    const rec = bestHere(i, acts), tag = (a) => (same(a, rec) ? '<span class="rec">🧠 추천</span>' : '');
    let h = `<div class="dev-panel"><h2 id="sheet-title">${esc(g.names[i])} <small class="dim">${t.icon}${t.name} · ${side}</small></h2>` +
      `<p class="dim">${g.line[i] ? `${LN[g.line[i]].icon}${LN[g.line[i]].name} ${g.lv[i]}층` : '아직 빈 터'}${g.crafted[i] ? ` · ★명품 ${g.crafted[i]}` : ''} · 병력 ${g.troops[i]} · 방어 +${g.defBonus(i)}${g.provIncome(i) ? ` · 수입 +${g.provIncome(i)}` : ''}</p>`;
    if (sN) {
      const p = g.holdOdds(i, sN), need = g.needTroops(i, sN);
      h += `<p class="threat-line ${oddsCls(p)}">⚔ <b>${sN}명</b>이 노려요 · 지금 막을 확률 <b>${Math.round(p * 100)}%</b>${need === null ? ' · 병력만으론 70%를 못 넘겨요' : need > g.troops[i] ? ` · 70% 넘기려면 병력 <b>${need}명</b>(지금 ${g.troops[i]})` : ' · 지금 병력으로 충분'}</p>`;
    }
    if (cur) h += `<p>놓은 군령: <b>${orderText(cur)}</b></p>`;
    h += '<p><b>이번 계절 이 구니에서 — 하나만</b></p>';
    if (g.lv[i] >= 3) h += '<p class="dim">3층까지 다 키웠어요.</p>';
    else for (const L of g.canLines(i)) {
      const c = g.buildCost(i, L), art = g.artisans.includes(L), a = { kind: 'build', prov: i, line: L };
      const gain = D.LV_PTS[g.lv[i] + 1] - D.LV_PTS[g.lv[i]] + (art ? D.CRAFT_PTS : 0);
      const ok = canPut('build', i) && c <= g.gold;
      h += `<button type="button" class="dev-option${art ? ' art' : ''}" data-act='${JSON.stringify(a)}'${ok ? '' : ' disabled'}>` +
        `<b>${LN[L].icon} ${LN[L].steps[g.lv[i]]} 짓기 <small>(${LN[L].name} ${g.lv[i] + 1}층)</small>${tag(a)}</b>` +
        `<span><span class="cost">금 ${c}</span> · 점수 <b>+${gain}</b>${art ? ' (장인 명품 포함)' : ''}${L === 'fort' || L === 'barracks' ? oddsAfter(i, (c2) => { c2.line[i] = L; c2.lv[i]++; }) : ''}${c > g.gold ? ' · <b class="risk">금 부족</b>' : !canPut('build', i) ? ' · 이번 계절 개발 2장 다 씀' : ''}</span><span class="dim">${LN[L].text}</span></button>`;
    }
    if (!g.unlocked('recruit')) h += `<p class="dim">🔒 징병·이동은 ${D.TROOP_SEASON}계절부터(침공도 그때부터).</p>`;
    else {
      const a = { kind: 'recruit', prov: i };
      h += `<button type="button" class="act" data-act='${JSON.stringify(a)}'${canPut('recruit', i) ? '' : ' disabled'}><b>🪖 징병 ${tag(a)}</b><span class="cost">병력 +${g.recruitN(i)}${oddsAfter(i, (c2) => { c2.troops[i] += g.recruitN(i); })}</span></button>`;
      if (g.troops[i] > 0 && g.limit('march')) for (const j of g.nb[i]) {
        const b = { kind: 'march', prov: i, to: j };
        h += `<button type="button" class="act" data-act='${JSON.stringify(b)}'${canPut('march', i) ? '' : ' disabled'}><b>➡ ${esc(g.names[j])}로 이동 ${tag(b)}</b><span>병력 ${g.troops[i]}명 모두${oddsAfter(j, (c2) => { c2.troops[j] += g.troops[i]; })}</span></button>`;
      }
    }
    if (cur) h += `<button type="button" class="wide" id="clear-ord">이 구니 군령 거두기</button>`;
    openSheet(h + '</div>');
    coach();
    document.querySelectorAll('#sheet-body [data-act]').forEach((b) => { b.onclick = () => put(JSON.parse(b.dataset.act)); });
    if (cur) $('clear-ord').onclick = () => { draft = draft.filter((o) => o.prov !== i); shut(); sel = null; render(); };
  }
  // 군령 점(HUD) → 이번 계절 놓은 군령 목록
  function ordersSheet() {
    if (!g || !started || g.phase !== 'plan' || playing) return;
    openSheet(`<div class="order-panel"><h2 id="sheet-title">이번 계절 군령 ${draft.length}/${D.MAX_ORDERS}</h2>` +
      '<p class="dim">펼치는 순서: 개발 → 징병 → 이동 → 침공</p>' +
      (draft.length ? `<ul class="order-list">${draft.map((o, n) => `<li>${orderText(o)}<button type="button" data-rm="${n}">거두기</button></li>`).join('')}</ul>` : '<p class="dim">아직 놓은 군령이 없어요. 지도에서 구니를 누르세요.</p>') + '</div>');
    document.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { draft.splice(+b.dataset.rm, 1); render(); ordersSheet(); }; });
  }
  $('hud-orders').onclick = ordersSheet;
  $('btn-end').onclick = () => {
    if (playing || !g || g.phase !== 'plan') return;
    if (!draft.length) { openSheet('<h2 id="sheet-title">군령 없이 마칠까요?</h2><p>이번 계절에 놓은 군령이 없어요. 그냥 마치면 성장 없이 수입과 침공만 받아요.</p><div class="row2"><button type="button" class="wide" id="no">돌아가기</button><button type="button" class="wide hot" id="yes">그냥 마치기</button></div>'); $('no').onclick = closeSheet; $('yes').onclick = () => { shut(); endSeason(); }; return; }
    endSeason();
  };

  // ---------- 결산 재생(지도 위 애니메이션) ----------
  const fx = (html, x, y, cls) => { const d = document.createElement('div'); d.className = cls; d.style.left = x + 'px'; d.style.top = y + 'px'; d.innerHTML = html; $('dm-fx').appendChild(d); return d; };
  const mapMid = () => { const b = $('dm-map').getBoundingClientRect(); return [b.width / 2, b.height / 2]; };
  // 떠오르는 글씨가 지도 밖으로 잘리지 않게 좌우를 맞춘다
  const clampX = (d, x) => { const W = $('dm-map').clientWidth, w = d.offsetWidth; d.style.left = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, x)) + 'px'; };
  const float = (txt, i, cls = '') => { const [x, y] = posProv[i] || mapMid(); const d = fx(txt, x, Math.max(6, y - 70), 'flt ' + cls); clampX(d, x); setTimeout(() => d.remove(), 1500); };
  async function move(tok, x, y, ms) {
    if (skip || REDUCED) { tok.style.left = x + 'px'; tok.style.top = y + 'px'; return; }
    tok.style.transition = `left ${ms}ms ease-in-out, top ${ms}ms ease-in-out`; void tok.offsetWidth; tok.style.left = x + 'px'; tok.style.top = y + 'px'; await sleep(ms);
  }
  function hudPulse(id, cls) { const e = $(id); if (!e) return; e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); }
  function banner(t) { const [x, y] = mapMid(); const b = fx(t, x, y, 'banner'); setTimeout(() => b.remove(), 1000); }
  function scoreOf(s) { const h = g.clone(); h.lv = s.lv.slice(); h.line = s.line.slice(); h.gold = s.gold; h.craft = s.craft; h.lost = s.lost; return h.score().total; }
  async function playEvents(ev, pre) {
    playing = true; skip = false; play = pre; render();
    const sk = fx('<button type="button">건너뛰기 ⏭</button>', 0, 0, 'fx-skip'); sk.querySelector('button').onclick = () => { skip = true; };
    const setScore = () => { $('hud-score').textContent = scoreOf(play); };
    const KH = { build: '🏯 개발', recruit: '🪖 징병', march: '➡ 이동', raid: '⚔ 침공' };
    for (const e of ev) {
      if (skip) break;
      if (e.type === 'slot') {
        const has = ev.some((x) => x.type === (e.kind === 'raid' ? 'raid' : e.kind));
        if (has) { banner(KH[e.kind]); await sleep(550); }
        continue;
      }
      if (e.type === 'build') {
        play.gold -= e.cost; play.line[e.prov] = e.line; play.lv[e.prov] = e.lv; if (e.craft) play.craft += D.CRAFT_PTS;
        grew = new Set([e.prov]); fell = new Set(); render();
        const gain = D.LV_PTS[e.lv] - D.LV_PTS[e.lv - 1] + (e.craft ? D.CRAFT_PTS : 0);
        float(`🏯 +${gain}점${e.craft ? ' ✦명품' : ''}`, e.prov, 'up'); setScore(); hudPulse('hud-score', 'bump');
        await sleep(950);
      } else if (e.type === 'cancel') {
        float('금 부족 — 개발 취소', e.prov, 'down'); await sleep(800);
      } else if (e.type === 'recruit') {
        play.troops[e.prov] += e.n; grew = new Set(); render(); float(`🪖 병력 +${e.n}`, e.prov, 'up'); await sleep(750);
      } else if (e.type === 'march') {
        const [x0, y0] = posProv[e.prov], [x1, y1] = posProv[e.to];
        play.troops[e.prov] -= e.n; render();
        const tok = fx(`🪖${e.n}`, x0, y0 - 30, 'tok mine');
        await move(tok, x1, y1 - 30, 750); tok.remove();
        play.troops[e.to] += e.n; render();
      } else if (e.type === 'raid') {
        const color = g.clanColor(e.clan);
        const [tx, ty] = posProv[e.prov];
        const from = e.wako ? [Math.min(tx + 90, $('dm-map').clientWidth - 20), ty + 20] : [posCamp[e.rival][0], posCamp[e.rival][1] - 30];
        const tok = fx(`<img src="assets/mon-${e.wako ? 'oda' : g.clanFace(e.clan)}.webp" alt="">${e.wako ? '⛵' : ''}${e.S}`, from[0], from[1], 'tok foe'); tok.style.setProperty('--clan', color);
        await move(tok, tx, ty - 30, 1000);
        const clash = fx('💥', tx, ty - 40, 'clash'); setTimeout(() => clash.remove(), 800);
        await sleep(400);
        if (e.hold) {
          play.troops[e.prov] = e.survivors; play.gold += e.loot || 0; render();
          float(`🛡 막아 냄! 적 ${e.A} : 우리 ${e.D}+${e.bonus}${e.loot ? ` · 금 +${e.loot}` : ''}`, e.prov, 'up');
          tok.classList.add('beaten'); await move(tok, from[0], from[1], 650); tok.remove();
          await sleep(300);
        } else {
          tok.remove();
          play.troops[e.prov] = e.survivors; play.lv[e.prov] = e.lv; play.gold -= e.plunder; play.lost++;
          fell = new Set(e.fell ? [e.prov] : []); grew = new Set(); render(); setScore();
          float(`💔 뚫림! ${e.fell ? '성 한 층 무너짐 · ' : ''}금 −${e.plunder}`, e.prov, 'down'); hudPulse('hud-score', 'drop');
          await sleep(1300);
        }
      } else if (e.type === 'income') {
        play.gold += e.gold; render(); hudPulse('hud-gold-box', 'bump');
        const [x] = mapMid(); const c = fx(`💰 계절 수입 +${e.gold}`, x, 40, 'flt up'); setTimeout(() => c.remove(), 1500);
        await sleep(800);
      } else if (e.type === 'upkeep') {
        play.gold -= e.gold; render();
        const [x] = mapMid(); const c = fx(`🍙 해 끝 군량 −${e.gold}${e.cut ? ` · 병력 ${e.cut}명 흩어짐` : ''}`, x, 70, 'flt down'); setTimeout(() => c.remove(), 1500);
        await sleep(800);
      }
    }
    sk.remove(); $('dm-fx').innerHTML = '';
    playing = false; play = null;
  }
  async function endSeason() {
    const name = `${g.year}년 ${g.seasonName}`, before = g.score().total;
    playLabel = name;
    const pre = { lv: g.lv.slice(), line: g.line.slice(), troops: g.troops.slice(), gold: g.gold, craft: g.craft, lost: g.lost };
    if (tut && tut < 5) tut = 5;
    $('st-more').hidden = true;
    g.plan(draft.map((o) => ({ ...o })));
    const ev = g.resolve();
    draft = []; sel = null;
    await playEvents(ev, pre);
    const sm = U.seasonSummary(ev);
    grew = new Set(); fell = new Set();
    const up = sm.grew.map((e) => `${g.names[e.prov]} ${LN[e.line].steps[e.lv - 1]}${e.craft ? '✦' : ''}`);
    const down = sm.fell.map((e) => `${g.names[e.prov]}${e.line ? ' ' + LN[e.line].name + ' 한 층' : ''}${e.plunder ? ` 금 −${e.plunder}` : ''}`);
    render();
    const nextHint = g.phase === 'done' ? '' : g.raids.length ? `<p class="dim">다음 계절: ${g.raids.map((r) => `${r.wako ? '왜구' : g.clanName(r.clan)} ${r.S}명 → ${r.cand.map((c) => esc(g.names[c])).join('/')}`).join(' · ')}</p>` : '<p class="dim">다음 계절은 침공이 없어요 — 키울 때예요.</p>';
    openSheet(`<div class="season-report"><h2 id="sheet-title">${name} 결산</h2><p class="sum">자란 것: <b>${up.length ? up.map(esc).join(', ') : '없음'}</b><br>무너진 것: <b>${down.length ? down.map(esc).join(', ') : '없음'}</b>${sm.held ? ` · 막아 낸 침공 ${sm.held}번` : ''}<br>점수 ${before} → <b>${g.score().total}</b> (목표 ${g.target})</p>${nextHint}` +
      `<button type="button" class="wide hot" id="next">${g.phase === 'done' ? '판 결산 보기' : '다음 계절로'}</button></div>`, { lock: true });
    $('next').onclick = () => { shut(); render(); if (g.phase === 'done') finalSheet(); };
  }
  function finalSheet() {
    const s = g.result;
    openSheet(`<div class="final-report"><div class="verdict">${s.clear ? '🏯 영지 번영 — 클리어!' : '목표에 못 미쳤어요'}</div><table class="sc-tab">` +
      `<tr><td>성 층수 (1/4/8점)</td><td>${s.dev}</td></tr><tr><td>줄기 가짓수 ${s.kinds}가지</td><td>${s.variety}</td></tr>` +
      `<tr><td>모든 구니 개발</td><td>${s.allDev}</td></tr><tr><td>명품(장인 패로 지은 개발)</td><td>${s.craft}</td></tr>` +
      `<tr><td>철벽 (뚫림 ${g.lost}번, 막음 ${g.repels}번)</td><td>${s.repel}</td></tr><tr><td>남은 금 ${g.gold}</td><td>${s.gold}</td></tr>` +
      `<tr><td><b>합계 / 목표 ${g.target}</b></td><td>${s.total}</td></tr></table>` +
      `<div class="row2"><button type="button" class="wide hot" id="again">다시 하기</button><a class="wide" href="./">쇼군으로</a></div></div>`, { lock: true });
    $('again').onclick = () => { started = false; ['status', 'menu'].forEach((id) => { $(id).hidden = true; }); g = newGame(); drawBoard(); intro(); };
  }

  // ---------- 처음 ----------
  g = newGame();
  requestAnimationFrame(() => { drawBoard(); intro(); });
})();
