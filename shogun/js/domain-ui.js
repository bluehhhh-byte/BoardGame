/* 쇼군 영지 모드 화면 v2 — 원정과 같은 지도 위에 내 영지 거점, 개발 단계만큼 성이 쌓인다.
   엔진: js/domain.js(전역 DomainEngine), 지도: js/map-data.js(전역 DaimyoMap). 패널 모양은 css/domain.css(제미나이) */
(function () {
  'use strict';
  const D = window.DomainEngine, M = window.DaimyoMap, U = window.DomainUtil;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const KN = D.KIND_NAME, LN = D.LINES;
  const IMG = '../assets/shogun/domain/';
  let g = null, draft = [], sel = null, opts = { diff: 2, size: 6 }, started = false, tut = 0; // tut: 따라 하기 단계(0 = 꺼짐)
  let grew = new Set(), fell = new Set(), castleImg = false, vb = null;

  // 코덱스 성 그림이 있으면 쓰고, 없으면 CSS로 그린 성
  const probe = new Image(); probe.onload = () => { castleImg = true; if (g) drawMarks(); }; probe.src = IMG + 'castle-1.png';

  // ---------- 시트 ----------
  function openSheet(html, { lock = false } = {}) {
    $('sheet-body').innerHTML = html;
    $('sheet-x').hidden = lock;
    $('sheet').classList.add('open');
    $('sheet').dataset.lock = lock ? '1' : '';
  }
  function closeSheet() { if ($('sheet').dataset.lock) return; $('sheet').classList.remove('open'); sel = null; render(); }
  $('sheet-x').addEventListener('click', closeSheet);
  $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) closeSheet(); });

  // ---------- 시작 안내 ----------
  const THREE = `<ol class="three"><li>내 영지 <b>6곳</b>을 <b>3년(9계절)</b> 동안 키워요. 땅을 넓히는 게 아니라 <b>성을 높이 쌓는</b> 게임이에요.</li>` +
    `<li>계절마다 묻는 건 하나: <b>"이번 계절에 어느 구니를, 어느 줄기로 키울까?"</b></li>` +
    `<li>바깥 가문이 침공해 와요. 막지 못하면 성이 한 층 무너져요. 판이 끝날 때 <b>목표 점수</b>를 넘기면 클리어.</li></ol>`;
  function intro() {
    openSheet(`<div class="intro-card"><h2 id="sheet-title">영지 모드 — 키우는 게임</h2>${THREE}` +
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
    g = newGame(); draft = []; sel = null; grew = new Set(); fell = new Set(); started = true; tut = withTut ? 1 : 0;
    try { localStorage.setItem('shogun-domain-intro', '1'); } catch (e) { /* 저장 안 됨 */ }
    ['question', 'omens', 'menu'].forEach((id) => { $(id).hidden = false; });
    $('sheet').dataset.lock = ''; $('sheet').classList.remove('open');
    drawBoard(); render();
  }
  function rules() {
    openSheet(`<h2>규칙 보기</h2>${THREE}<ul class="rules-list">` +
      `<li><b>계절 순서</b>: 군령 놓기(구니마다 1장, 4장까지) → 「계절 마치기」로 펼치기. 순서판은 무작위이고 앞 2칸만 보여요. 침공은 늘 맨 끝.</li>` +
      `<li><b>처음 1계절</b>은 개발·징세만. <b>${D.TROOP_SEASON}계절부터</b> 징병·이동이 열리고 침공이 와요.</li>` +
      `<li><b>개발</b>: 구니마다 줄기 하나를 3단계까지(금 2/3/4). 지형마다 고를 수 있는 줄기 2가지. 🌾농 = 그 구니 징세 금 +2×단계 · 🪖병 = 징병 +단계 · 💰상 = 계절 끝 금 · 🏯성 = 방어 +단계.</li>` +
      `<li><b>장인 패</b>: 계절마다 3장. 장인 패 줄기로 지으면 <b>명품 +${D.CRAFT_PTS}점</b>, 패에 없는 줄기는 금 +${D.NO_ARTISAN}.</li>` +
      `<li><b>침공</b>: 안개 탑 전투(병력 + 방어). 뚫리면 그 구니 성이 한 층 무너지고 금 2를 빼앗겨요(구니는 안 뺏김). 막으면 전리품 금 +1(계절마다 한 번).</li>` +
      `<li><b>결산</b>: 단계 점수 1/4/8 + 줄기 가짓수 2/4/7 + 모든 구니 개발 +6 + 명품 + 철벽(뚫림 0번 +3, 1번 +1) + 남은 금 3마다 1. 목표 <b>${g ? g.target : D.TARGET}</b>점.</li></ul>`);
  }
  $('btn-rules').onclick = rules;

  // ---------- 지도 ----------
  function drawBoard() {
    const pts = g.provs.map((m) => M.TERR[m]).concat(g.camp.map((m) => M.TERR[m]));
    const box = $('dm-map').getBoundingClientRect();
    vb = U.fitView(pts.map((p) => [p.x, p.y + 8]), box.width / Math.max(1, box.height), 40);
    const svg = $('dm-board');
    svg.setAttribute('viewBox', vb.join(' '));
    const mine = new Map(g.provs.map((m, i) => [m, i]));
    let s = `<path class="dm-backdrop" d="${M.BACKDROP}"/>`;
    s += M.TERR.map((t, m) => `<path class="dprov${mine.has(m) ? ' mine' : ''}${g.camp.includes(m) ? ' camp' : ''}" data-i="${mine.has(m) ? mine.get(m) : ''}" d="${t.d}"/>`).join('');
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
    const lv = g.lv[i];
    if (castleImg) return `<span class="castle"><img class="${grew.has(i) ? 'rise' : ''}" src="${IMG}castle-${lv}.png" alt="">${fell.has(i) ? `<img class="ruin" src="${IMG}castle-ruin.png" alt=""><i class="dust"></i>` : ''}</span>`;
    let t = '<i class="stone"></i>';
    for (let k = 1; k <= lv; k++) t += `<i class="tier t${k}${grew.has(i) && k === lv ? '' : ' old'}"></i>`;
    if (fell.has(i)) t += '<i class="rubble"></i><i class="dust"></i>';
    return `<span class="castle">${t}</span>`;
  }
  // 거점끼리 겹치지 않게 밀어내기(거점 한 개 ≈ 폭 66 × 높이 94px, 아래쪽 기준) — DomainUtil.spreadBoxes
  function spread(pts) {
    const box = $('dm-map').getBoundingClientRect();
    return U.spreadBoxes(pts.map(([x, y]) => [x, y + 11]), 66, 94, box.width, box.height).map(([x, y]) => [x, y - 11]);
  }
  function drawMarks() {
    if (!vb) return;
    const v = g.view(), tgt = {};
    v.raids.forEach((r) => r.cand.forEach((c) => { tgt[c] = (tgt[c] || 0) + 1; }));
    let h = '';
    const P = spread(g.provs.concat(g.camp).map((m) => toPx(M.TERR[m].x, M.TERR[m].y))); // 진지 표식도 같이 밀어냄
    g.provs.forEach((m, i) => {
      const [x, y] = P[i], L = g.line[i], o = draft.find((d) => d.prov === i);
      const pips = [1, 2, 3].map((k) => `<i class="${k <= g.lv[i] ? 'on' : ''}"></i>`).join('');
      const ln = L ? `${LN[L].icon}${LN[L].name}<span class="pips">${pips}</span>` : `<span style="color:var(--ink-dim)">빈 터</span>`;
      const ord = o ? (o.kind === 'build' ? `개발${LN[o.line || L].icon}` : o.kind === 'march' ? '이동' : KN[o.kind]) : '';
      h += `<button type="button" class="base${sel === i ? ' sel' : ''}${g.crafted[i] ? ' craft' : ''}" data-i="${i}" style="left:${x}px;top:${y}px" aria-label="${esc(g.names[i])} 개발 ${g.lv[i]}단계">` +
        castleHTML(i) +
        `<span class="tag"><b>${esc(g.names[i])}</b><span class="ln">${ln}</span><span class="tr">🪖${g.troops[i]} 🛡${g.defBonus(i)}</span></span>` +
        (ord ? `<span class="ord">${ord}</span>` : '') + (tgt[i] && g.phase !== 'done' ? '<span class="warn">⚔</span>' : '') + '</button>';
    });
    g.rivals.forEach((c, r) => {
      const m = g.camp[r]; if (m === undefined) return;
      const [x, y0] = P[g.n + r], y = y0 - 40;
      h += `<div class="camp-mk" style="left:${x}px;top:${y}px"><img src="assets/${g.clanFace(c)}.webp" alt=""><span>${g.clanName(c)}</span></div>`;
    });
    $('dm-marks').innerHTML = h;
    // 침공 화살표(진지 → 노리는 후보)
    const arr = $('dm-arrows');
    if (arr) arr.innerHTML = g.phase === 'done' ? '' : v.raids.filter((r) => !r.wako).flatMap((r) => r.cand.map((c) => {
      const a = M.TERR[g.camp[r.rival]], b = M.TERR[g.provs[c]];
      return `<line class="dm-raid-arrow" x1="${a.x}" y1="${a.y}" x2="${(a.x + b.x * 2) / 3}" y2="${(a.y + b.y * 2) / 3}"/>`;
    })).join('');
    document.querySelectorAll('.dprov.mine').forEach((p) => {
      const i = +p.dataset.i;
      p.setAttribute('class', `dprov mine lv${g.lv[i]}${sel === i ? ' sel' : ''}${tgt[i] && g.phase !== 'done' ? ' threat' : ''}`);
    });
  }
  window.addEventListener('resize', () => { if (g) drawBoard(); });
  $('dm-map').addEventListener('click', (e) => {
    if (!started) return;
    const b = e.target.closest('.base') || e.target.closest('.dprov.mine'); if (!b) return;
    provSheet(+b.dataset.i);
  });

  // ---------- 상단 ----------
  function render() {
    if (!g) return;
    const v = g.view();
    $('hud-season').textContent = g.phase === 'done' ? '결산' : `${v.year}년 ${v.seasonName}`;
    $('hud-round').textContent = `계절 ${v.season}/${D.SEASONS} · ${D.DIFFS[g.diff].name}`;
    $('hud-score').textContent = v.score.total;
    $('hud-goal').textContent = g.target;
    $('hud-gold').textContent = g.gold;
    $('hud-orders').textContent = `${D.MAX_ORDERS - draft.length}/${D.MAX_ORDERS}`;
    $('btn-orders-sub').textContent = `${draft.length}/${D.MAX_ORDERS}장`;
    const art = v.artisans.map((L) => LN[L].icon + LN[L].name).join('·') || '없음';
    const hint = g.phase === 'done' ? '판이 끝났어요. 결산을 보세요.'
      : !g.unlocked('recruit') ? `첫 계절은 개발·징세만. 장인 패 줄기(${art})로 지으면 금이 싸고 명품 +${D.CRAFT_PTS}점.`
        : `장인 패 줄기(${art})는 금이 싸고 명품 +${D.CRAFT_PTS}점. 구니를 눌러 개발하거나, ⚔ 침공 후보에 병력을 두세요.`;
    $('question').innerHTML = `<strong class="q-core">이번 계절에 어느 구니를, 어느 줄기로 키울 것인가.</strong><small class="q-hint">${hint}</small>`;
    const ev = v.event;
    let om = ev ? `<div class="omen event"><span>📜</span><div><b>${esc(ev.name)}</b> <small>${esc(ev.text)}</small></div></div>` : '';
    om += `<div class="omen artisan"><span>🔨</span>${v.artisans.length ? v.artisans.map((L) => `<i>${LN[L].icon}${LN[L].name}</i>`).join('') : '<i class="used">장인 없음</i>'}</div>`;
    om += v.raids.length ? v.raids.map((r) => {
      const odds = Math.round(Math.min(...r.cand.map((c) => g.holdOdds(c, r.S))) * 100);
      return `<div class="omen raid"><div>⚔ <b>${r.wako ? '왜구' : g.clanName(r.clan)} ${r.S}명</b> <span class="rk">침공 예고 ·</span> ${r.cand.map((c) => esc(g.names[c])).join(' 또는 ')}</div><strong>막을 확률 ${odds}%~</strong></div>`;
    }).join('') : '<div class="omen raid none"><div>🕊 <b>평온</b> 이번 계절 침공 없음 — 키울 때예요</div></div>';
    $('omens').innerHTML = om;
    $('btn-end').disabled = g.phase !== 'plan';
    ['btn-build', 'btn-tax', 'btn-orders'].forEach((id) => { $(id).disabled = g.phase !== 'plan'; });
    drawMarks();
    coach();
  }


  // ---------- 따라 하기(첫 계절 손잡기) ----------
  // 단계: 1 지도 → 2 장인 패 → 3 징세 놓기 → 4 개발 놓기 → 5 계절 마치기 → 6 (결산 뒤) 병력·침공 안내
  const TUT = {
    1: { at: '#dm-map', next: true, t: () => `이게 내 영지 <b>${g.n}곳</b>이에요. 구니마다 성 그림이 <b>개발 단계</b>(0~3층)예요. 3년(9계절) 동안 성을 키워 <b>${g.target}점</b>을 넘기면 클리어.` },
    2: { at: '.omen.artisan', next: true, t: () => `🔨 <b>장인 패</b>: 이번 계절 이 줄기로 지으면 금이 ${D.NO_ARTISAN} 싸고 <b>명품 +${D.CRAFT_PTS}점</b>(성이 무너져도 남아요).` },
    3: { at: '#btn-tax', t: () => `먼저 금을 걷어요. 아래 <b>「징세」</b>를 누르고 구니 하나를 고르세요. 🌾농 구니는 나중에 금을 더 많이 내요.` },
    4: { at: '#btn-build', t: () => `이제 키울 차례. <b>「개발」</b>을 누르고 <b>장인 패 줄기</b>(테두리가 빛나는 칸)로 성을 한 층 올려 보세요.` },
    5: { at: '#btn-end', t: () => `군령은 계절마다 4장까지. 다 놓았으면 <b>「계절 마치기」</b> — 놓은 군령이 순서판대로 펼쳐져요.` },
    6: { at: '.omen.raid', done: true, t: () => `<b>${D.TROOP_SEASON}계절부터 징병·이동</b>이 열리고 <b>침공</b>이 와요. 빨간 예고 칸과 지도의 ⚔ 구니를 눌러 병력을 두면 <b>막을 확률</b>이 올라가요. 뚫리면 성이 한 층 무너져요.` },
  };
  function coach() {
    document.querySelectorAll('.tut-glow').forEach((e) => e.classList.remove('tut-glow'));
    let box = $('coach');
    if (tut === 3 && draft.some((o) => o.kind === 'tax')) tut = 4;
    if (tut === 4 && draft.some((o) => o.kind === 'build')) tut = 5;
    const st = TUT[tut];
    if (!st || !g || g.phase === 'done') { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.id = 'coach'; box.className = 'dm-coach'; box.setAttribute('role', 'status'); $('dm-map').appendChild(box); }
    box.innerHTML = `<p>${st.t()}</p><div class="coach-row"><button type="button" class="coach-skip">건너뛰기</button>` +
      (st.next ? '<button type="button" class="coach-next hot">다음</button>' : st.done ? '<button type="button" class="coach-next hot">알겠어요</button>' : `<span class="coach-step">${tut}/5</span>`) + '</div>';
    box.querySelector('.coach-skip').onclick = () => { tut = 0; coach(); };
    const nx = box.querySelector('.coach-next'); if (nx) nx.onclick = () => { tut = st.done ? 0 : tut + 1; coach(); };
    const tg = document.querySelector(st.at); if (tg) tg.classList.add('tut-glow');
  }
  function coachAfterSeason() { if (tut === 6) coach(); }

  // ---------- 군령 ----------
  const used = (kind, except) => draft.filter((o) => o.kind === kind && o.prov !== except).length;
  const canPut = (kind, i) => (draft.length < D.MAX_ORDERS || draft.some((o) => o.prov === i)) && used(kind, i) < g.limit(kind);
  function put(o) { draft = draft.filter((d) => d.prov !== o.prov); draft.push(o); $('sheet').classList.remove('open'); sel = null; render(); }
  function orderText(o) {
    const n = esc(g.names[o.prov]);
    if (o.kind === 'tax') return `${n} 징세 (금 +${g.taxGold(o.prov)})`;
    if (o.kind === 'recruit') return `${n} 징병 (병력 +${g.recruitN(o.prov)})`;
    if (o.kind === 'march') return `${n} → ${esc(g.names[o.to])} 이동 (${g.troops[o.prov]}명)`;
    const L = o.line || g.line[o.prov];
    return `${n} ${LN[L].icon}${LN[L].steps[g.lv[o.prov]]} 짓기 (금 ${g.buildCost(o.prov, L)})`;
  }
  function devOptions(i) {
    if (g.lv[i] >= 3) return `<p class="dim">${esc(g.names[i])}은(는) 3단계까지 다 키웠어요.</p>`;
    return g.canLines(i).map((L) => {
      const c = g.buildCost(i, L), art = g.artisans.includes(L), ok = canPut('build', i);
      return `<button type="button" class="dev-option${art ? ' art' : ''}" data-act='${JSON.stringify({ kind: 'build', prov: i, line: L })}'${ok ? '' : ' disabled'}>` +
        `<b>${esc(g.names[i])} · ${LN[L].icon}${LN[L].steps[g.lv[i]]} (${LN[L].name} ${g.lv[i] + 1}단계)</b>` +
        `<span><span class="cost">금 ${c}</span>${art ? ` · 장인 패 있음 → 명품 +${D.CRAFT_PTS}점` : ` · 장인 패 없음(+${D.NO_ARTISAN})`} · 점수 ${D.LV_PTS[g.lv[i]]}→${D.LV_PTS[g.lv[i] + 1]}${L === 'fort' || L === 'barracks' ? oddsAfter(i, (c2) => { c2.line[i] = L; c2.lv[i]++; }) : ''}</span><span class="dim">${LN[L].text}</span></button>`;
    }).join('');
  }
  // 침공 대비: 이 구니가 침공 후보면 「막을 확률 지금 → 군령 뒤」
  const threatS = (i) => Math.max(0, ...g.raids.filter((r) => r.cand.includes(i)).map((r) => r.S));
  function oddsAfter(i, change) {
    const S = threatS(i); if (!S) return '';
    const now = g.holdOdds(i, S), c = g.clone(); change(c);
    const aft = c.holdOdds(i, S), d = Math.round((aft - now) * 100);
    return ` · 막을 확률 ${Math.round(now * 100)}% → <b>${Math.round(aft * 100)}%</b>${d ? ` (${d > 0 ? '+' : ''}${d}%p)` : ''}`;
  }
  function bindActs() { document.querySelectorAll('#sheet-body [data-act]').forEach((b) => { b.onclick = () => put(JSON.parse(b.dataset.act)); }); }
  function provSheet(i) {
    if (g.phase !== 'plan') return;
    sel = i; render();
    const t = D.TERRAIN[g.terrain[i]], cur = draft.find((o) => o.prov === i);
    const side = g.sides[0].includes(i) ? '서쪽 국경' : g.sides[1].includes(i) ? '동쪽 국경' : '안쪽';
    let h = `<div class="dev-panel"><h2>${esc(g.names[i])} <small class="dim">${t.icon}${t.name} · ${side}</small></h2>` +
      `<p class="dim">${g.line[i] ? `${LN[g.line[i]].icon}${LN[g.line[i]].name} ${g.lv[i]}단계` : '아직 빈 터'}${g.crafted[i] ? ` · ★명품 ${g.crafted[i]}` : ''} · 병력 ${g.troops[i]} · 방어 +${g.defBonus(i)}${threatS(i) ? ` · <b>⚔ 침공 후보(${threatS(i)}명), 지금 막을 확률 ${Math.round(g.holdOdds(i, threatS(i)) * 100)}%</b>` : ''}${cur ? `<br>놓은 군령: <b>${orderText(cur)}</b>` : ''}</p>` +
      `<p><b>개발</b> — 어느 줄기로 키울까?</p>${devOptions(i)}<p><b>다른 군령</b></p>`;
    h += `<button type="button" class="act" data-act='${JSON.stringify({ kind: 'tax', prov: i })}'${canPut('tax', i) ? '' : ' disabled'}><b>💰 징세</b><span class="cost">금 +${g.taxGold(i)}</span></button>`;
    if (!g.unlocked('recruit')) h += `<p class="dim">🔒 징병·이동은 ${D.TROOP_SEASON}계절부터 열려요(침공도 그때부터).</p>`;
    else h += `<button type="button" class="act" data-act='${JSON.stringify({ kind: 'recruit', prov: i })}'${canPut('recruit', i) ? '' : ' disabled'}><b>🪖 징병</b><span class="cost">병력 +${g.recruitN(i)}${oddsAfter(i, (c2) => { c2.troops[i] += g.recruitN(i); })}</span></button>`;
    if (g.unlocked('march')) for (const j of g.nb[i]) h += `<button type="button" class="act" data-act='${JSON.stringify({ kind: 'march', prov: i, to: j })}'${canPut('march', i) && g.troops[i] > 0 ? '' : ' disabled'}><b>➡ ${esc(g.names[j])}로 이동</b><span>병력 ${g.troops[i]}명 모두${oddsAfter(j, (c2) => { c2.troops[j] += g.troops[i]; })}</span></button>`;
    if (cur) h += `<button type="button" class="wide" id="clear-ord">이 구니 군령 거두기</button>`;
    openSheet(h + '</div>');
    bindActs();
    if (cur) $('clear-ord').onclick = () => { draft = draft.filter((o) => o.prov !== i); closeSheet(); };
  }
  $('btn-build').onclick = () => {
    const rows = g.provs.map((_, i) => i).filter((i) => g.lv[i] < 3);
    openSheet(`<div class="dev-panel"><h2>개발 — 어느 구니를, 어느 줄기로?</h2><p class="dim">개발 군령은 계절마다 ${g.limit('build')}장. 장인 패 줄기는 금 −${D.NO_ARTISAN}·명품 +${D.CRAFT_PTS}점.</p>${rows.map(devOptions).join('')}</div>`);
    bindActs();
  };
  $('btn-tax').onclick = () => {
    const rows = g.provs.map((_, i) => i).sort((a, b) => g.taxGold(b) - g.taxGold(a));
    openSheet(`<div class="dev-panel"><h2>징세 — 어디서 금을 걷을까?</h2><p class="dim">징세 군령은 계절마다 ${g.limit('tax')}장. 🌾농 줄기 구니가 금을 많이 내요.</p>` +
      rows.map((i) => `<button type="button" class="act" data-act='${JSON.stringify({ kind: 'tax', prov: i })}'${canPut('tax', i) ? '' : ' disabled'}><b>${esc(g.names[i])}</b><span class="cost">금 +${g.taxGold(i)}</span></button>`).join('') + '</div>');
    bindActs();
  };
  function ordersSheet() {
    openSheet(`<div class="order-panel"><h2>군령 — 이번 계절 ${draft.length}/${D.MAX_ORDERS}장</h2>` +
      `<p class="dim">순서판: ${g.kindOrder.map((k, n) => (n < g.openKinds || k === 'raid' ? KN[k] : '?')).join(' → ')} (앞 ${g.openKinds}칸만 보임)</p>` +
      (draft.length ? `<ul class="order-list">${draft.map((o, n) => `<li>${orderText(o)}<button type="button" data-rm="${n}">거두기</button></li>`).join('')}</ul>` : '<p class="dim">아직 놓은 군령이 없어요. 지도에서 구니를 누르거나 「개발」「징세」를 누르세요.</p>') +
      `<div class="row2"><button type="button" class="wide" id="ai-btn">🧠 추천 군령</button><button type="button" class="wide hot" id="end2">계절 마치기</button></div></div>`);
    document.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { draft.splice(+b.dataset.rm, 1); render(); ordersSheet(); }; });
    $('ai-btn').onclick = () => { draft = D.choosePlan(g, { samples: 8 }); render(); ordersSheet(); };
    $('end2').onclick = endSeason;
  }
  $('btn-orders').onclick = ordersSheet;
  $('btn-end').onclick = () => {
    if (!draft.length) { openSheet('<h2>군령 없이 마칠까요?</h2><p>이번 계절에 놓은 군령이 없어요. 그냥 마치면 금·성장 없이 침공만 받아요.</p><div class="row2"><button type="button" class="wide" id="no">돌아가기</button><button type="button" class="wide hot" id="yes">그냥 마치기</button></div>'); $('no').onclick = closeSheet; $('yes').onclick = endSeason; return; }
    endSeason();
  };

  // ---------- 계절 마치기 ----------
  function evLine(e) {
    const n = (i) => esc(g.names[i]);
    switch (e.type) {
      case 'slot': return [`▶ ${KN[e.kind]}`, 'slot'];
      case 'tax': return [`${n(e.prov)} 징세 — 금 +${e.gold}`, ''];
      case 'recruit': return [`${n(e.prov)} 징병 — 병력 +${e.n}`, ''];
      case 'march': return [`${n(e.prov)} → ${n(e.to)} 병력 ${e.n}명 이동`, ''];
      case 'build': return [`${n(e.prov)} ${LN[e.line].icon}${LN[e.line].steps[e.lv - 1]} 완성 (금 ${e.cost})${e.craft ? ' · 명품 +1' : ''}`, 'grew'];
      case 'cancel': return [`${n(e.prov)} 개발 취소 — 금이 모자람(필요 ${e.need})`, 'fell'];
      case 'raid': {
        const who = e.wako ? '왜구' : g.clanName(e.clan), tw = `탑에서 적 ${e.A} : 우리 ${e.D}+방어 ${e.bonus}`;
        return e.hold ? [`${who} ${e.S}명 → ${n(e.prov)} 막아 냄! (${tw})${e.loot ? ` · 전리품 금 +${e.loot}` : ''}`, 'grew'] : [`${who} ${e.S}명 → ${n(e.prov)} 뚫림 (${tw})${e.fell ? ' · 성 한 층 무너짐' : ''}${e.plunder ? ` · 금 −${e.plunder}` : ''}`, 'fell'];
      }
      case 'income': return [`💰 상 줄기 수입 금 +${e.gold}`, 'grew'];
      case 'upkeep': return [`해 끝 군량 금 −${e.gold}${e.cut ? ` · 병력 ${e.cut}명 흩어짐` : ''}`, e.cut ? 'fell' : ''];
      default: return null;
    }
  }
  function endSeason() {
    const name = `${g.year}년 ${g.seasonName}`, before = g.score().total;
    if (tut && tut < 6) tut = 6; // 첫 계절을 마치면 마지막 안내만 남김
    g.plan(draft.map((o) => ({ ...o })));
    const ev = g.resolve();
    draft = []; sel = null;
    const sm = U.seasonSummary(ev);
    grew = new Set(sm.grew.map((e) => e.prov));
    fell = new Set(sm.fell.filter((e) => e.line).map((e) => e.prov));
    const up = sm.grew.map((e) => `${g.names[e.prov]} ${LN[e.line].steps[e.lv - 1]}${e.craft ? '✦' : ''}`);
    const down = sm.fell.map((e) => `${g.names[e.prov]}${e.line ? ' ' + LN[e.line].name + ' 한 층' : ''}${e.plunder ? ` 금 −${e.plunder}` : ''}`);
    const held = sm.held;
    const sum = `자란 것: <b>${up.length ? up.map(esc).join(', ') : '없음'}</b><br>무너진 것: <b>${down.length ? down.map(esc).join(', ') : '없음'}</b>${held ? ` · 막아 낸 침공 ${held}번` : ''}<br>점수 ${before} → <b>${g.score().total}</b> (목표 ${g.target})`;
    render();
    const lines = ev.map(evLine).filter(Boolean);
    openSheet(`<div class="season-report"><h2>${name} 결산</h2><p class="sum">${sum}</p><details><summary class="dim">펼친 순서 자세히</summary><ul class="report">${lines.map(([t, c]) => `<li class="${c}">${t}</li>`).join('')}</ul></details>` +
      `<button type="button" class="wide hot" id="next">${g.phase === 'done' ? '판 결산 보기' : '다음 계절로'}</button></div>`, { lock: true });
    $('next').onclick = () => { $('sheet').dataset.lock = ''; $('sheet').classList.remove('open'); grew = new Set(); fell = new Set(); render(); if (g.phase === 'done') finalSheet(); else coachAfterSeason(); };
  }
  function finalSheet() {
    const s = g.result;
    openSheet(`<div class="final-report"><div class="verdict">${s.clear ? '🏯 영지 번영 — 클리어!' : '목표에 못 미쳤어요'}</div><table class="sc-tab">` +
      `<tr><td>구니 개발 단계 (1/4/8점)</td><td>${s.dev}</td></tr><tr><td>줄기 가짓수 ${s.kinds}가지</td><td>${s.variety}</td></tr>` +
      `<tr><td>모든 구니 개발</td><td>${s.allDev}</td></tr><tr><td>명품(장인 패로 지은 개발)</td><td>${s.craft}</td></tr>` +
      `<tr><td>철벽 (뚫림 ${g.lost}번, 막음 ${g.repels}번)</td><td>${s.repel}</td></tr><tr><td>남은 금 ${g.gold}</td><td>${s.gold}</td></tr>` +
      `<tr><td><b>합계 / 목표 ${g.target}</b></td><td>${s.total}</td></tr></table>` +
      `<div class="row2"><button type="button" class="wide hot" id="again">다시 하기</button><a class="wide" href="./">쇼군으로</a></div></div>`, { lock: true });
    $('again').onclick = () => { started = false; ['question', 'omens', 'menu'].forEach((id) => { $(id).hidden = true; }); g = newGame(); drawBoard(); intro(); };
  }

  // ---------- 처음 ----------
  g = newGame();
  requestAnimationFrame(() => { drawBoard(); intro(); });
})();
