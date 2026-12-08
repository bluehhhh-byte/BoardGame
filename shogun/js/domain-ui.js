/* 쇼군 영지 모드 화면 v5 — 영지 로그라이크.
   · 작은 영지(3곳)에서 시작. 계절마다 「공물 문턱(위세)」을 넘겨야 살아남는다.
   · 넘길 때마다 보상 3개 중 1개: 🃏 비책 카드 · 👤 가신 · 🗾 새 구니. 판이 끝나면 도감이 열려 다음 판 후보가 늘어난다.
   · 행동은 지도 위 내 구니를 눌러서만. 추천 표시는 없다(막을 확률·비용 같은 사실만 보여 준다).
   엔진: js/domain.js(전역 DomainEngine), 지도: js/map-data.js(전역 DaimyoMap), 도우미: js/domain-util.js */
(function () {
  'use strict';
  const D = window.DomainEngine, M = window.DaimyoMap, U = window.DomainUtil;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const LN = D.LINES, BO = D.BOONS, RE = D.RETAINERS, SP = D.SPECIALS;
  const IMG = '../assets/shogun/domain/';
  const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TAGS = { farm: ['농사', '#7fae4a'], market: ['장사', '#d1a23a'], fort: ['수비', '#5b8fc9'], war: ['전투', '#c8553d'], craft: ['장인', '#b07ad1'], wide: ['고르게', '#4fb3a6'], deep: ['깊게', '#d07a3a'], gold: ['금고', '#e0c060'] };
  let g = null, draft = [], sel = null, opts = { diff: 2 }, started = false, tut = 0;
  let grew = new Set(), fell = new Set(), castleImg = false, vb = null, play = null, playing = false, skip = false;
  let posProv = [], posCamp = [], playLabel = '';

  const probe = new Image(); probe.onload = () => { castleImg = true; if (g) drawMarks(); }; probe.src = IMG + 'castle-1.png';
  const sleep = (ms) => new Promise((r) => setTimeout(r, skip || REDUCED ? 0 : ms));
  const st = () => play || g;

  // ---------- 도감(판을 거듭하며 열림) ----------
  const CODEX_KEY = 'shogun-domain-codex';
  function codex() { try { const c = JSON.parse(localStorage.getItem(CODEX_KEY) || '{}'); return { unlocked: c.unlocked || 0, runs: c.runs || 0, clears: c.clears || 0, best: c.best || 0 }; } catch (e) { return { unlocked: 0, runs: 0, clears: 0, best: 0 }; } }
  function saveCodex(c) { try { localStorage.setItem(CODEX_KEY, JSON.stringify(c)); } catch (e) { /* 저장 못 해도 판은 돈다 */ } }
  const unlockName = (id) => (id.startsWith('r:') ? `👤${RE[id.slice(2)].icon} ${RE[id.slice(2)].name}` : `🃏${BO[id].icon} ${BO[id].name}`);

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
  const THREE = () => `<ol class="three"><li><b>작은 영지 ${D.START_OWNED}곳</b>에서 시작해 <b>9계절(3년)</b>을 버티는 게임이에요.</li>` +
    `<li>계절이 끝날 때마다 <b>공물 문턱</b>(위세 점수)을 넘겨야 살아남아요. 문턱은 점점 올라요. 위세는 성을 높이 쌓을수록 커져요.</li>` +
    `<li>넘길 때마다 <b>보상 3개 중 1개</b>: 🃏비책 카드 · 👤가신 · 🗾새 구니. 같은 걸 또 고르면 레벨업. 판마다 다른 영지를 키워 보세요.</li></ol>`;
  function intro() {
    const c = codex(), total = D.UNLOCK_ORDER.length;
    openSheet(`<div class="intro-card"><h2 id="sheet-title">영지 모드 — 키우며 버티기</h2>${THREE()}` +
      `<p class="codex-line">📖 도감 <b>${c.unlocked}/${total}</b> 열림 · ${c.runs}판 · 클리어 ${c.clears}번${c.best ? ` · 최고 ${c.best}계절` : ''}</p>` +
      `<div class="opt-row"><span class="dim">압박</span><div class="seg" id="seg-diff"><button type="button" data-v="2" class="${opts.diff === 2 ? 'on' : ''}">보통</button><button type="button" data-v="3" class="${opts.diff === 3 ? 'on' : ''}">강</button></div></div>` +
      `<button type="button" class="wide hot" id="tut-btn">🏯 따라 하며 시작 (처음이면)</button>` +
      `<button type="button" class="wide" id="start-btn">바로 시작</button>` +
      `<a class="wide" href="./">쇼군으로 돌아가기</a></div>`, { lock: true });
    $('seg-diff').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; opts.diff = +b.dataset.v; $('seg-diff').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); });
    $('start-btn').onclick = () => start(false); $('tut-btn').onclick = () => start(true);
  }
  const newGame = () => new D.DomainGame({ seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0, diff: opts.diff, pool: D.poolFor(codex().unlocked) });
  function start(withTut) {
    g = newGame(); draft = []; sel = null; grew = new Set(); fell = new Set(); started = true; tut = withTut ? 1 : 0; play = null;
    ['status', 'menu'].forEach((id) => { $(id).hidden = false; });
    shut(); drawBoard(); render();
  }
  function rules() {
    const s = g.score();
    openSheet(`<h2 id="sheet-title">규칙·위세</h2>${THREE()}<ul class="rules-list">` +
      `<li><b>한 계절</b>: 지도에서 내 구니를 눌러 군령을 놓아요(구니마다 1장, 계절마다 ${g.maxOrders()}장: 개발 ${g.limit('build') || D.LIMIT.build} · 징병 · 이동). 「계절 마치기」를 누르면 <b>개발 → 징병 → 이동 → 침공</b> 순서로 펼쳐져요.</li>` +
      `<li><b>금</b>: 계절 끝마다 연공 ${D.BASE_INC} + 🌾농 줄기 + 💰상 줄기. 해 끝(가을)엔 병력 군량을 내요.</li>` +
      `<li><b>개발</b>: 구니마다 줄기 하나를 3층까지(금 2/3/4). 🌾농 = 금 · 🪖병 = 징병 +층수 · 💰상 = 금 · 🏯성 = 방어 +층수.</li>` +
      `<li><b>장인 패</b>: 그 줄기로 지으면 금이 ${D.NO_ARTISAN} 싸고 <b>명품 +${D.CRAFT_PTS}위세</b>(무너져도 남음).</li>` +
      `<li><b>침공</b>(${D.TROOP_SEASON}계절부터): 예고된 후보 구니 중 한 곳으로 와요. 뚫리면 성 한 층 무너짐 · 금 −2 → 위세가 줄어 문턱이 위험해요.</li>` +
      `<li><b>보상</b>: 문턱을 넘기면 3개 중 1개. 마음에 안 들면 <b>새로찾기</b>(금, 할 때마다 비싸짐) 또는 <b>넘기기</b>(금 +2).</li>` +
      `<li><b>도감</b>: 판이 끝나면 오래 버틴 만큼 새 카드·가신이 열려 다음 판 후보에 나와요.</li></ul>` +
      `<h3>위세 — 지금 ${s.total} / 이번 문턱 ${g.quota}</h3>${scoreTable(s)}` +
      `<h3>문턱 표</h3><p class="quota-row">${Array.from({ length: D.SEASONS }, (_, k) => `<span class="${k + 1 === g.season ? 'now' : k + 1 < g.season ? 'past' : ''}">${k + 1}<b>${g.quotaAt(k + 1)}</b></span>`).join('')}</p>`);
  }
  function scoreTable(s) {
    return `<table class="sc-tab"><tr><td>성 층수 (1층 1 · 2층 4 · 3층 8)</td><td>${s.dev}</td></tr><tr><td>줄기 가짓수 (2/3/4가지 → 2/4/7)${g.B('balance') ? ' + ☯조화' : ''}</td><td>${s.variety}</td></tr>` +
      `<tr><td>모든 구니 1층 이상 (+${D.ALL_DEV})</td><td>${s.allDev}</td></tr><tr><td>명품 ${g.craft}개${g.B('master') ? ' × ✦명장' : ''}</td><td>${s.craft}</td></tr>` +
      (s.repel ? `<tr><td>🛡 철벽 가문(막은 침공)</td><td>${s.repel}</td></tr>` : '') + (s.deep ? `<tr><td>🌳깊은 뿌리 · 🍵다인</td><td>${s.deep}</td></tr>` : '') +
      (s.bonus ? `<tr><td>⛩ 사찰 시주 · 신사</td><td>${s.bonus}</td></tr>` : '') + '</table>';
  }
  $('btn-rules').onclick = () => { if (g && started && !playing) rules(); };

  // ---------- 지도 ----------
  function drawBoard() {
    const pts = g.provs.map((m) => M.TERR[m]).concat(g.camp.map((m) => M.TERR[m]));
    const box = $('dm-map').getBoundingClientRect();
    vb = U.fitView(pts.map((p) => [p.x, p.y + 8]), box.width / Math.max(1, box.height), 40);
    const svg = $('dm-board');
    svg.setAttribute('viewBox', vb.join(' '));
    const reg = new Map(g.provs.map((m, i) => [m, i]));
    let s = `<path class="dm-backdrop" d="${M.BACKDROP}"/>`;
    s += M.TERR.map((t, m) => {
      const r = g.camp.indexOf(m), i = reg.has(m) ? reg.get(m) : -1;
      const cls = i >= 0 ? (g.owned[i] ? ' mine' : ' wild') : '';
      return `<path class="dprov${cls}${r >= 0 ? ' camp' : ''}" data-i="${i >= 0 ? i : ''}" d="${t.d}"${r >= 0 ? ` style="fill:${g.clanColor(g.rivals[r])}"` : ''}/>`;
    }).join('');
    s += M.SEA.filter(([a, b]) => reg.has(a) && reg.has(b) && g.owned[reg.get(a)] && g.owned[reg.get(b)]).map(([a, b]) => `<line class="dm-link-sea" x1="${M.TERR[a].x}" y1="${M.TERR[a].y}" x2="${M.TERR[b].x}" y2="${M.TERR[b].y}"/>`).join('');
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
  const threatsOn = (i) => g.raids.filter((r) => r.cand.includes(i));
  const threatS = (i) => Math.max(0, ...threatsOn(i).map((r) => g.raidS(r, i)));
  const oddsCls = (p) => (p >= 0.85 ? 'safe' : p >= 0.55 ? 'mid' : 'risk');
  const used = (kind, except) => draft.filter((o) => o.kind === kind && o.prov !== except).length;
  const canPut = (kind, i) => (draft.length < g.maxOrders() || draft.some((o) => o.prov === i)) && used(kind, i) < g.limit(kind);
  function canAct(i) {
    if (draft.length >= g.maxOrders()) return false;
    if (g.lv[i] < 3 && used('build') < g.limit('build') && g.canLines(i).some((L) => g.buildCost(i, L) <= g.gold)) return true;
    if (g.unlocked('recruit') && used('recruit') < g.limit('recruit')) return true;
    return false;
  }
  function drawMarks() {
    if (!vb || !g) return;
    const S = st(), tgt = {}, O = g.mine();
    if (!playing && g.phase === 'plan') g.raids.forEach((r) => r.cand.forEach((c) => { tgt[c] = r; }));
    let h = '';
    const P = spread(O.map((i) => g.provs[i]).concat(g.camp).map((m) => toPx(M.TERR[m].x, M.TERR[m].y)));
    posProv = []; O.forEach((i, k) => { posProv[i] = P[k]; }); posCamp = P.slice(O.length);
    // 아직 내 땅이 아닌 지역 구니: 이름표만
    g.provs.forEach((m, i) => {
      if (g.owned[i]) return;
      const [x, y] = toPx(M.TERR[m].x, M.TERR[m].y), fr = g.frontier().includes(i);
      h += `<div class="wild-mk${fr ? ' fr' : ''}" data-i="${i}" style="left:${x}px;top:${y}px">${fr ? '🗾' : '·'} ${esc(g.names[i])}</div>`;
    });
    O.forEach((i) => {
      const [x, y] = posProv[i], L = S.line[i], o = draft.find((d) => d.prov === i);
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
      const r = g.retAt(i), ret = r ? `<span class="ret-b" title="${esc(RE[r.id].name)} Lv${r.lv}">${RE[r.id].icon}<small>${r.lv}</small></span>` : '';
      const spc = g.special[i] ? `<span class="spc-b" title="${esc(SP[g.special[i]].name)}">${SP[g.special[i]].icon}</span>` : '';
      h += `<button type="button" class="base${sel === i ? ' sel' : ''}${g.crafted[i] ? ' craft' : ''}${o ? ' acted' : ''}" data-i="${i}" style="left:${x}px;top:${y}px" aria-label="${esc(g.names[i])} 성 ${S.lv[i]}층${o ? ', 군령 놓음' : ''}">` +
        castleHTML(i) +
        `<span class="tag"><b>${esc(g.names[i])}</b><span class="ln">${ln}</span><span class="tr">🪖${S.troops[i]} 🛡${g.defBonus(i)}</span></span>` +
        badge + warn + ret + spc + '</button>';
    });
    g.rivals.forEach((c, r) => {
      if (g.camp[r] === undefined) return;
      const [x, y0] = posCamp[r], y = y0 - 40;
      const rd = g.phase !== 'plan' || playing ? null : g.raids.find((q) => q.rival === r);
      h += `<div class="camp-mk${rd && !playing ? ' marching' : ''}" style="left:${x}px;top:${y}px;--clan:${g.clanColor(c)}"><img src="assets/mon-${g.clanFace(c)}.webp" alt="">` +
        `<span class="cn">${g.clanName(c)}</span><span class="cs">${playing ? '…' : rd ? `⚔ ${rd.S}명` : '조용'}</span></div>`;
    });
    $('dm-marks').innerHTML = h;
    const arr = $('dm-arrows');
    if (arr) arr.innerHTML = playing || g.phase !== 'plan' || !started ? '' : g.raids.filter((r) => !r.wako).flatMap((r) => r.cand.map((c) => {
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
    const w = e.target.closest('.wild-mk') || e.target.closest('.dprov.wild');
    if (w) { wildSheet(+w.dataset.i); return; }
    const b = e.target.closest('.base') || e.target.closest('.dprov.mine'); if (!b) return;
    provSheet(+b.dataset.i);
  });

  // ---------- 상단·현황판 ----------
  function render() {
    if (!g) return;
    const v = g.view(), S = st();
    if (!playing) {
      $('hud-season').textContent = g.phase === 'done' ? '결산' : `${v.year}년 ${v.seasonName}`;
      $('hud-round').textContent = `계절 ${v.season}/${D.SEASONS}`;
      $('hud-score').textContent = v.score.total;
      $('hud-goal').textContent = g.quota;
      $('hud-score-box').classList.toggle('short', g.phase === 'plan' && v.score.total < g.quota);
    }
    $('hud-gold').textContent = S.gold;
    $('hud-inc').textContent = `+${g.income()}`;
    $('hud-dots').innerHTML = Array.from({ length: g.maxOrders() }, (_, k) => `<i class="${k < draft.length ? 'on' : ''}"></i>`).join('');
    $('btn-end-sub').textContent = playing ? '펼치는 중…' : `군령 ${draft.length}/${g.maxOrders()}`;
    $('btn-end').disabled = g.phase !== 'plan' || playing;
    const ev = v.event, art = v.artisans.map((L) => LN[L].icon).join('') || '없음';
    const thr = v.raids.length ? v.raids.map((r) => `<span class="thr" style="--clan:${g.clanColor(r.clan)}">⚔${r.wako ? '왜구' : g.clanName(r.clan)} ${r.S}</span>`).join('') : `<span class="calm">${g.unlocked('recruit') ? '🕊 침공 없음' : '🌱 첫 계절'}</span>`;
    const nB = Object.keys(g.boons).length, nR = g.retainers.length;
    $('st-line').innerHTML = playing ? `<span class="calm">▶ ${playLabel} 펼치는 중 — 개발 → 징병 → 이동 → 침공</span>` : g.phase !== 'plan' ? '계절이 끝났어요' :
      `${thr}<span class="art">🔨${art}</span>${ev ? `<span class="evt">📜${esc(ev.name)}</span>` : ''}<span class="kit">🃏${nB} 👤${nR}</span><span class="more">${$('st-more').hidden ? '▾' : '▴'}</span>`;
    if (!$('st-more').hidden && g.phase === 'plan') $('st-more').innerHTML = statusMore();
    drawMarks();
    coach();
  }
  function kitHTML() {
    const bs = Object.entries(g.boons), rs = g.retainers;
    if (!bs.length && !rs.length) return '<p class="dim">아직 비책·가신이 없어요. 문턱을 넘기면 보상으로 얻어요.</p>';
    return `<ul class="kit-list">${bs.map(([id, L]) => `<li style="--tag:${TAGS[BO[id].tag][1]}"><b>${BO[id].icon} ${esc(BO[id].name)} Lv${L}</b> <small>${esc(BO[id].t(L))}</small></li>`).join('')}` +
      `${rs.map((r) => `<li style="--tag:${TAGS[RE[r.id].tag][1]}"><b>${RE[r.id].icon} ${esc(RE[r.id].name)} Lv${r.lv}</b> <small>${esc(g.names[r.prov])} — ${esc(RE[r.id].t(r.lv))}</small></li>`).join('')}</ul>`;
  }
  function statusMore() {
    const v = g.view(), s = g.score();
    const thr = v.raids.length ? v.raids.map((r) => {
      const worst = r.cand.reduce((a, c) => (g.holdOdds(c, g.raidS(r, c)) < g.holdOdds(a, g.raidS(r, a)) ? c : a), r.cand[0]);
      const need = g.needTroops(worst, g.raidS(r, worst));
      return `<li class="thr-li" style="--clan:${g.clanColor(r.clan)}"><b>⚔ ${r.wako ? '왜구' : g.clanName(r.clan)} ${r.S}명</b> → ${r.cand.map((c) => `${esc(g.names[c])} <span class="${oddsCls(g.holdOdds(c, g.raidS(r, c)))}">${Math.round(g.holdOdds(c, g.raidS(r, c)) * 100)}%</span>`).join(' 또는 ')}` +
        `<small>${need === null ? '병력만으론 70%를 못 넘겨요 — 방어를 올려야 해요' : need <= g.troops[worst] ? '지금 병력으로 70% 이상' : `${esc(g.names[worst])}에 병력 ${need}명이면 70% 이상(지금 ${g.troops[worst]}명)`}</small></li>`;
    }).join('') : `<li>${g.unlocked('recruit') ? '이번 계절 침공 없음' : `${D.TROOP_SEASON}계절부터 침공이 와요. 이번 계절은 개발만`}</li>`;
    const ev = v.event, gap = s.total - g.quota;
    return `<p class="quota-now ${gap >= 0 ? 'ok' : 'short'}">이번 계절 공물 문턱 <b>${g.quota}</b> · 지금 위세 <b>${s.total}</b> ${gap >= 0 ? '— 넘김 ✓' : `— <b>${-gap}</b> 모자람`}</p>` +
      `<ul class="st-list">${thr}<li>🔨 <b>장인 패</b> ${v.artisans.map((L) => LN[L].icon + LN[L].name).join(' · ') || '없음'} — 이 줄기로 지으면 금 −${D.NO_ARTISAN} · 명품 +${D.CRAFT_PTS}</li>` +
      (ev ? `<li>📜 <b>${esc(ev.name)}</b> ${esc(ev.text)}</li>` : '') + '</ul>' +
      `<div class="st-score"><span>성 ${s.dev}</span><span>줄기 ${s.variety}</span><span>전 구니 ${s.allDev}</span><span>명품 ${s.craft}</span>${s.repel ? `<span>철벽 ${s.repel}</span>` : ''}${s.deep ? `<span>깊게 ${s.deep}</span>` : ''}${s.bonus ? `<span>시주 ${s.bonus}</span>` : ''}<b>= ${s.total}</b></div>` +
      `<h4 class="kit-h">내 비책·가신</h4>${kitHTML()}`;
  }
  $('st-line').onclick = () => { if (playing || !g) return; const m = $('st-more'); m.hidden = !m.hidden; $('st-line').setAttribute('aria-expanded', String(!m.hidden)); render(); };

  // ---------- 따라 하기 ----------
  const TUT = {
    1: { at: '#hud-score-box', next: true, t: () => `위 <b>위세 ${g.score().total} / ${g.quota}</b>가 핵심이에요. 계절이 끝날 때 위세가 <b>공물 문턱</b> 이상이어야 살아남아요. 문턱은 계절마다 올라요.` },
    2: { at: '.base', t: () => `위세는 <b>성을 쌓아서</b> 올려요. <b>지도에서 내 구니를 눌러</b> 성을 한 층 올려 보세요. 🔨장인 패 줄기로 지으면 싸고 명품 +${D.CRAFT_PTS}.` },
    3: { at: '#btn-end', t: () => `✓가 붙었죠? 이번 계절은 개발 ${g.limit('build')}장까지. 다 놓았으면 <b>「계절 마치기」</b>.` },
    4: { at: '.camp-mk', done: true, t: () => `문턱을 넘기면 <b>보상</b>(카드·가신·새 땅)으로 강해져요. 이제 <b>침공</b>이 와요 — 색 깃발이 적, 점선이 노리는 구니. 뚫리면 성이 무너져 위세가 줄어요. 그 구니에 <b>징병·이동</b>으로 병력을 두세요.` },
  };
  function coach() {
    document.querySelectorAll('.tut-glow').forEach((e) => e.classList.remove('tut-glow'));
    let box = $('coach');
    if (tut === 2 && draft.some((o) => o.kind === 'build')) tut = 3;
    const stp = TUT[tut];
    if (!stp || !g || g.phase !== 'plan' || playing || $('sheet').classList.contains('open') || (tut === 4 && g.season < D.TROOP_SEASON)) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.id = 'coach'; box.className = 'dm-coach'; box.setAttribute('role', 'status'); $('dm-map').appendChild(box); }
    box.innerHTML = `<p>${stp.t()}</p><div class="coach-row"><button type="button" class="coach-skip">건너뛰기</button>` +
      (stp.next ? '<button type="button" class="coach-next hot">다음</button>' : stp.done ? '<button type="button" class="coach-next hot">알겠어요</button>' : `<span class="coach-step">${tut}/3</span>`) + '</div>';
    box.querySelector('.coach-skip').onclick = () => { tut = 0; coach(); };
    const nx = box.querySelector('.coach-next'); if (nx) nx.onclick = () => { tut = stp.done ? 0 : tut + 1; coach(); };
    const tg = document.querySelector(stp.at); if (tg) tg.classList.add('tut-glow');
  }

  // ---------- 구니 시트 ----------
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
  // 개발 한 번으로 오르는 위세(줄기 가짓수·전 구니·명품·뿌리·다인까지 계산)
  function gainOf(i, L) {
    const h = g.clone(), before = h.score().total;
    h.line[i] = L; h.lv[i]++; if (g.artisans.includes(L)) h.craft++;
    return h.score().total - before;
  }
  function provSheet(i) {
    if (g.phase !== 'plan') return;
    sel = i; drawMarks();
    const t = D.TERRAIN[g.terrain[i]], cur = draft.find((o) => o.prov === i), sN = threatS(i), r = g.retAt(i);
    let h = `<div class="dev-panel"><h2 id="sheet-title">${esc(g.names[i])} <small class="dim">${t.icon}${t.name}${g.special[i] ? ` · ${SP[g.special[i]].icon}${SP[g.special[i]].name}` : ''}</small></h2>` +
      `<p class="dim">${g.line[i] ? `${LN[g.line[i]].icon}${LN[g.line[i]].name} ${g.lv[i]}층` : '아직 빈 터'}${g.crafted[i] ? ` · ★명품 ${g.crafted[i]}` : ''} · 병력 ${g.troops[i]} · 방어 +${g.defBonus(i)}${g.provIncome(i) ? ` · 수입 +${g.provIncome(i)}` : ''}</p>` +
      (r ? `<p class="ret-line">${RE[r.id].icon} <b>${esc(RE[r.id].name)} Lv${r.lv}</b> — ${esc(RE[r.id].t(r.lv))}</p>` : '');
    if (sN) {
      const p = g.holdOdds(i, sN), need = g.needTroops(i, sN);
      h += `<p class="threat-line ${oddsCls(p)}">⚔ <b>${sN}명</b>이 노려요 · 지금 막을 확률 <b>${Math.round(p * 100)}%</b>${need === null ? ' · 병력만으론 70%를 못 넘겨요' : need > g.troops[i] ? ` · 70% 넘기려면 병력 <b>${need}명</b>(지금 ${g.troops[i]})` : ' · 지금 병력으로 충분'}</p>`;
    }
    if (cur) h += `<p>놓은 군령: <b>${orderText(cur)}</b></p>`;
    h += '<p><b>이번 계절 이 구니에서 — 하나만</b></p>';
    if (g.lv[i] >= 3) h += '<p class="dim">3층까지 다 키웠어요.</p>';
    else for (const L of g.canLines(i)) {
      const c = g.buildCost(i, L), art = g.artisans.includes(L), a = { kind: 'build', prov: i, line: L };
      const ok = canPut('build', i) && c <= g.gold;
      h += `<button type="button" class="dev-option${art ? ' art' : ''}" data-act='${JSON.stringify(a)}'${ok ? '' : ' disabled'}>` +
        `<b>${LN[L].icon} ${LN[L].steps[g.lv[i]]} 짓기 <small>(${LN[L].name} ${g.lv[i] + 1}층)</small></b>` +
        `<span><span class="cost">금 ${c}</span> · 위세 <b>+${gainOf(i, L)}</b>${art ? ' (장인 명품)' : ''}${L === 'fort' || L === 'barracks' ? oddsAfter(i, (c2) => { c2.line[i] = L; c2.lv[i]++; }) : ''}${c > g.gold ? ' · <b class="risk">금 부족</b>' : !canPut('build', i) ? ` · 이번 계절 개발 ${g.limit('build')}장 다 씀` : ''}</span><span class="dim">${LN[L].text}</span></button>`;
    }
    if (!g.unlocked('recruit')) h += `<p class="dim">🔒 징병·이동은 ${D.TROOP_SEASON}계절부터(침공도 그때부터).</p>`;
    else {
      const a = { kind: 'recruit', prov: i };
      h += `<button type="button" class="act" data-act='${JSON.stringify(a)}'${canPut('recruit', i) ? '' : ' disabled'}><b>🪖 징병</b><span class="cost">병력 +${g.recruitN(i)}${oddsAfter(i, (c2) => { c2.troops[i] += g.recruitN(i); })}</span></button>`;
      if (g.troops[i] > 0 && g.limit('march')) for (const j of g.nb[i]) {
        if (!g.owned[j]) continue;
        const b = { kind: 'march', prov: i, to: j };
        h += `<button type="button" class="act" data-act='${JSON.stringify(b)}'${canPut('march', i) ? '' : ' disabled'}><b>➡ ${esc(g.names[j])}로 이동</b><span>병력 ${g.troops[i]}명 모두${oddsAfter(j, (c2) => { c2.troops[j] += g.troops[i]; })}</span></button>`;
      }
    }
    if (cur) h += `<button type="button" class="wide" id="clear-ord">이 구니 군령 거두기</button>`;
    openSheet(h + '</div>');
    coach();
    document.querySelectorAll('#sheet-body [data-act]').forEach((b) => { b.onclick = () => put(JSON.parse(b.dataset.act)); });
    if (cur) $('clear-ord').onclick = () => { draft = draft.filter((o) => o.prov !== i); shut(); sel = null; render(); };
  }
  function wildSheet(i) {
    const t = D.TERRAIN[g.terrain[i]], fr = g.frontier().includes(i);
    openSheet(`<h2 id="sheet-title">${esc(g.names[i])} <small class="dim">${t.icon}${t.name} · 미개척</small></h2>` +
      `<p>아직 내 땅이 아니에요. ${fr ? '내 영지와 붙어 있어서, 문턱을 넘긴 뒤 <b>🗾 새 구니</b> 보상으로 얻을 수 있어요.' : '내 영지가 더 넓어지면 보상 후보에 나와요.'}</p>` +
      `<p class="dim">이 땅에 지을 수 있는 줄기: ${t.lines.map((L) => LN[L].icon + LN[L].name).join(' · ')}</p>`);
  }
  function ordersSheet() {
    if (!g || !started || g.phase !== 'plan' || playing) return;
    openSheet(`<div class="order-panel"><h2 id="sheet-title">이번 계절 군령 ${draft.length}/${g.maxOrders()}</h2>` +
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
  const clampX = (d, x) => { const W = $('dm-map').clientWidth, w = d.offsetWidth; d.style.left = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, x)) + 'px'; };
  const float = (txt, i, cls = '') => { const [x, y] = posProv[i] || mapMid(); const d = fx(txt, x, Math.max(6, y - 70), 'flt ' + cls); clampX(d, x); setTimeout(() => d.remove(), 1500); };
  const floatMid = (txt, y, cls) => { const [x] = mapMid(); const c = fx(txt, x, y, 'flt ' + cls); clampX(c, x); setTimeout(() => c.remove(), 1500); };
  async function move(tok, x, y, ms) {
    if (skip || REDUCED) { tok.style.left = x + 'px'; tok.style.top = y + 'px'; return; }
    tok.style.transition = `left ${ms}ms ease-in-out, top ${ms}ms ease-in-out`; void tok.offsetWidth; tok.style.left = x + 'px'; tok.style.top = y + 'px'; await sleep(ms);
  }
  function hudPulse(id, cls) { const e = $(id); if (!e) return; e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); }
  function banner(t, cls = '') { const [x, y] = mapMid(); const b = fx(t, x, y, 'banner ' + cls); setTimeout(() => b.remove(), 1000); }
  function scoreOf(s) { const h = g.clone(); h.lv = s.lv.slice(); h.line = s.line.slice(); h.craft = s.craft; h.repelPts = s.repelPts; h.shrinePts = s.shrinePts; return h.score().total; }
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
        const before = scoreOf(play);
        play.gold -= e.cost; play.line[e.prov] = e.line; play.lv[e.prov] = e.lv; if (e.craft) play.craft++;
        grew = new Set([e.prov]); fell = new Set(); render();
        float(`🏯 위세 +${scoreOf(play) - before}${e.craft ? ' ✦명품' : ''}`, e.prov, 'up'); setScore(); hudPulse('hud-score-box', 'bump');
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
          play.troops[e.prov] = e.survivors; play.gold += e.loot || 0; play.repelPts += e.pts || 0; render(); setScore();
          float(`🛡 막아 냄! 적 ${e.A} : 우리 ${e.D}+${e.bonus}${e.loot ? ` · 금 +${e.loot}` : ''}${e.pts ? ` · 위세 +${e.pts}` : ''}`, e.prov, 'up');
          tok.classList.add('beaten'); await move(tok, from[0], from[1], 650); tok.remove();
          await sleep(300);
        } else {
          tok.remove();
          play.troops[e.prov] = e.survivors; play.lv[e.prov] = e.lv; play.gold -= e.plunder;
          fell = new Set(e.fell ? [e.prov] : []); grew = new Set(); render(); setScore();
          float(`💔 뚫림! ${e.fell ? '성 한 층 무너짐 · ' : e.saved ? '📿승병이 성을 지킴 · ' : ''}금 −${e.plunder}`, e.prov, 'down'); hudPulse('hud-score-box', 'drop');
          await sleep(1300);
        }
      } else if (e.type === 'income') {
        play.gold += e.gold; render(); hudPulse('hud-gold-box', 'bump');
        floatMid(`💰 계절 수입 +${e.gold}`, 40, 'up'); await sleep(800);
      } else if (e.type === 'upkeep') {
        play.gold -= e.gold; render();
        floatMid(`🍙 해 끝 군량 −${e.gold}${e.cut ? ` · 병력 ${e.cut}명 흩어짐` : ''}`, 70, 'down'); await sleep(800);
      } else if (e.type === 'boon') {
        if (e.pts) { play.shrinePts += e.pts; setScore(); floatMid(`⛩ 사찰 시주 위세 +${e.pts}`, 100, 'up'); }
        if (e.gold) { play.gold += e.gold; render(); floatMid(`🏦 곳간 이자 금 +${e.gold}`, 100, 'up'); }
        await sleep(700);
      } else if (e.type === 'quota') {
        banner(e.ok ? `공물 ${e.have} / ${e.need} ✓` : `공물 ${e.have} / ${e.need} — 모자람`, e.ok ? 'ok' : 'bad');
        await sleep(1100);
      }
    }
    sk.remove(); $('dm-fx').innerHTML = '';
    playing = false; play = null;
  }
  async function endSeason() {
    const name = `${g.year}년 ${g.seasonName}`, before = g.score().total, need = g.quota;
    playLabel = name;
    const pre = { lv: g.lv.slice(), line: g.line.slice(), troops: g.troops.slice(), gold: g.gold, craft: g.craft, repelPts: g.repelPts, shrinePts: g.shrinePts };
    if (tut && tut < 4) tut = 4;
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
    const have = g.score().total, ok = have >= need;
    const head = `<h2 id="sheet-title">${name} — ${ok ? '공물 문턱 넘김 ✓' : '공물 문턱을 못 넘김'}</h2>` +
      `<p class="quota-now ${ok ? 'ok' : 'short'}">위세 ${before} → <b>${have}</b> / 문턱 <b>${need}</b></p>` +
      `<p class="sum">자란 것: <b>${up.length ? up.map(esc).join(', ') : '없음'}</b><br>무너진 것: <b>${down.length ? down.map(esc).join(', ') : '없음'}</b>${sm.held ? ` · 막아 낸 침공 ${sm.held}번` : ''}</p>`;
    if (g.phase === 'done') { openSheet(`<div class="season-report">${head}<button type="button" class="wide hot" id="next">판 결산 보기</button></div>`, { lock: true }); $('next').onclick = () => { shut(); finalSheet(); }; return; }
    rewardSheet(head);
  }

  // ---------- 보상 고르기 ----------
  function offerCard(o, k) {
    let icon, name, kind, lvTxt, desc, tag = null, have = '';
    if (o.type === 'boon') {
      const B = BO[o.id], L = g.B(o.id);
      icon = B.icon; name = B.name; kind = '🃏 비책'; tag = B.tag; lvTxt = L ? `Lv${L} → <b>Lv${L + 1}</b>` : '<b>새 카드</b>'; desc = B.t(L + 1);
      if (L) have = `지금: ${esc(B.t(L))}`;
    } else if (o.type === 'ret') {
      const R = RE[o.id], r = g.retainers.find((x) => x.id === o.id);
      icon = R.icon; name = R.name; kind = '👤 가신'; tag = R.tag; lvTxt = r ? `Lv${r.lv} → <b>Lv${r.lv + 1}</b> (${esc(g.names[r.prov])})` : '<b>새 가신</b> — 고른 뒤 둘 구니 선택'; desc = R.t(r ? r.lv + 1 : 1);
    } else {
      const t = D.TERRAIN[g.terrain[o.prov]];
      icon = '🗾'; name = g.names[o.prov]; kind = '🗾 새 구니'; lvTxt = `${t.icon}${t.name} · 줄기 ${t.lines.map((L) => LN[L].icon + LN[L].name).join('/')}`;
      desc = o.special ? `${SP[o.special].icon} ${SP[o.special].name}: ${SP[o.special].t}` : '빈 땅 — 성을 새로 쌓을 자리가 늘어요(침공 후보도 늘어요)';
    }
    const tg = tag ? TAGS[tag] : null;
    const same = tag ? Object.keys(g.boons).filter((b) => BO[b].tag === tag && b !== o.id).map((b) => BO[b].icon + BO[b].name).concat(g.retainers.filter((r) => RE[r.id].tag === tag && r.id !== o.id).map((r) => RE[r.id].icon + RE[r.id].name)) : [];
    return `<button type="button" class="offer ${o.type}" data-k="${k}"${tg ? ` style="--tag:${tg[1]}"` : ''}>` +
      `<span class="o-kind">${kind}${tg ? `<i class="o-tag">${tg[0]}</i>` : ''}</span>` +
      `<span class="o-name"><span class="o-ic">${icon}</span>${esc(name)}</span><span class="o-lv">${lvTxt}</span>` +
      `<span class="o-desc">${esc(desc)}</span>${have ? `<span class="o-have">${have}</span>` : ''}` +
      (same.length ? `<span class="o-syn">같은 「${tg[0]}」 묶음: ${same.map(esc).join(', ')}</span>` : '') + '</button>';
  }
  function rewardSheet(head = '') {
    const nq = g.quotaAt(g.season + 1);
    openSheet(`<div class="reward-panel">${head}<h3>보상 — 하나를 고르세요</h3>` +
      `<div class="offers">${g.offers.map(offerCard).join('')}</div>` +
      `<div class="row2"><button type="button" class="wide" id="reroll"${g.gold < g.rerollCost ? ' disabled' : ''}>🔄 새로찾기 (금 ${g.rerollCost})</button><button type="button" class="wide" id="pass">넘기기 (금 +2)</button></div>` +
      `<p class="dim">다음 계절 문턱 <b>${nq}</b> (지금 위세 ${g.score().total}) · 금 ${g.gold}</p></div>`, { lock: true });
    document.querySelectorAll('.offer').forEach((b) => { b.onclick = () => choose(+b.dataset.k); });
    $('reroll').onclick = () => { try { g.reroll(); render(); rewardSheet(head); } catch (e) { /* 금 부족이면 버튼이 꺼져 있음 */ } };
    $('pass').onclick = () => { g.pass(); afterPick(null); };
  }
  function choose(k) {
    const o = g.offers[k];
    if (o.type === 'ret' && !g.retainers.some((r) => r.id === o.id)) { retPlace(k); return; }
    afterPick(g.pick(k));
  }
  function retPlace(k) {
    const o = g.offers[k], R = RE[o.id];
    openSheet(`<div class="reward-panel"><h2 id="sheet-title">${R.icon} ${esc(R.name)} — 어느 구니에 둘까요?</h2><p class="dim">${esc(R.t(1))}</p>` +
      `<div class="place-list">${g.mine().map((i) => { const r = g.retAt(i); return `<button type="button" class="act" data-p="${i}"><b>${esc(g.names[i])}</b><span>${g.line[i] ? `${LN[g.line[i]].icon}${LN[g.line[i]].name} ${g.lv[i]}층` : '빈 터'} · 병력 ${g.troops[i]}${r ? ` · <b class="risk">${RE[r.id].icon}${esc(RE[r.id].name)}을(를) 내보냄</b>` : ''}</span></button>`; }).join('')}</div>` +
      `<button type="button" class="wide" id="back">돌아가기</button></div>`, { lock: true });
    document.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => afterPick(g.pick(k, +b.dataset.p)); });
    $('back').onclick = () => rewardSheet();
  }
  function afterPick(o) {
    shut();
    if (o && o.type === 'land') drawBoard();
    render();
    if (o) {
      const t = o.type === 'boon' ? `${BO[o.id].icon} ${BO[o.id].name} Lv${g.B(o.id)}` : o.type === 'ret' ? `${RE[o.id].icon} ${RE[o.id].name} Lv${g.retainers.find((r) => r.id === o.id).lv}` : `🗾 ${g.names[o.prov]} 얻음`;
      banner(t, 'ok');
      if (o.type === 'land' && posProv[o.prov]) { grew = new Set([o.prov]); drawMarks(); setTimeout(() => { grew = new Set(); }, 900); }
    }
  }
  function finalSheet() {
    const s = g.result, c = codex();
    const gain = D.unlockGain(s.passed, s.clear), before = c.unlocked;
    c.unlocked = Math.min(D.UNLOCK_ORDER.length, c.unlocked + gain); c.runs++; if (s.clear) c.clears++; c.best = Math.max(c.best, s.passed);
    saveCodex(c);
    const opened = D.UNLOCK_ORDER.slice(before, c.unlocked);
    const kit = Object.entries(g.boons).map(([id, L]) => `${BO[id].icon}${BO[id].name} Lv${L}`).concat(g.retainers.map((r) => `${RE[r.id].icon}${RE[r.id].name} Lv${r.lv}`));
    openSheet(`<div class="final-report"><div class="verdict">${s.clear ? '🏯 9계절을 버텼어요 — 클리어!' : `${s.season}계절에 공물을 못 바쳐 영지를 잃었어요`}</div>` +
      `<p>버틴 계절 <b>${s.passed}/${D.SEASONS}</b> · 마지막 위세 <b>${s.total}</b> · 영지 ${g.mine().length}곳 · 막은 침공 ${g.repels} · 뚫림 ${g.lost}</p>` +
      `<p class="dim">이번 판 빌드: ${kit.length ? kit.map(esc).join(' · ') : '없음'}</p>` + scoreTable(s) +
      (opened.length ? `<div class="unlock-box"><b>📖 도감에 새로 열림</b><br>${opened.map(unlockName).map(esc).join(' · ')}<br><small>다음 판부터 보상 후보에 나와요 (${c.unlocked}/${D.UNLOCK_ORDER.length})</small></div>` : `<p class="dim">📖 도감 다 열림 (${c.unlocked}/${D.UNLOCK_ORDER.length})</p>`) +
      `<div class="row2"><button type="button" class="wide hot" id="again">다시 하기</button><a class="wide" href="./">쇼군으로</a></div></div>`, { lock: true });
    $('again').onclick = () => { started = false; ['status', 'menu'].forEach((id) => { $(id).hidden = true; }); g = newGame(); drawBoard(); intro(); };
  }

  // ---------- 처음 ----------
  g = newGame();
  requestAnimationFrame(() => { drawBoard(); intro(); });
})();
