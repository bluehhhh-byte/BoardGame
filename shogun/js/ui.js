/* #24 쇼군 화면: 나 = 좌석 0(고른 가문), AI = 나머지 2~5가문. 엔진 DaimyoEngine(+DaimyoMap), AI DaimyoAI, 소리 DaimyoAudio.
   계획: 내 구니 탭 → 손의 행동 카드 탭(또는 카드 먼저 → 구니). 진군은 이웃 탭 → 병력 −/+ → 진군 명령.
   공개: 모두의 카드가 뒤집히고, 행동 순서 카드 4장이 한 장씩 펼쳐지며 그 행동을 차례로 보여 준다. 전투는 안개 탑 연출.
   관전: AI끼리 두는 판을 빠르기 조절하며 본다(2·5·10년). */
(function () {
  'use strict';
  const E = window.DaimyoEngine, M = E.MAP;
  const $ = (id) => document.getElementById(id);
  const sleepRaw = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ME = 0;
  // 좌석별 가문 이름·얼굴·색은 판마다 정해진다(syncClans).
  let CL = E.CLANS.slice(), FACE = ['oda', 'uesugi', 'mori', 'shimazu'], SEATS = [0, 1, 2, 3];
  const CLAN_COLOR = ['#d9532b', '#3a5aa6', '#3d8a4f', '#8a46a0', '#c9a227', '#1f9aa8'];
  const CLAN_FILL = ['#c65a35', '#4e69a8', '#4f8d5c', '#8a5a9c', '#b8962e', '#2b8d98'];
  function syncClans(g) {
    SEATS = g.seats.slice(); CL = SEATS.map((p) => g.clanName(p)); FACE = SEATS.map((p) => g.clanOf(p).face);
    const st = document.documentElement.style;
    SEATS.forEach((p) => { st.setProperty('--c' + p, CLAN_COLOR[g.clans[p]]); st.setProperty('--f' + p, CLAN_FILL[g.clans[p]]); });
  }
  const KIND = { tax: '징세', recruit: '징병', march: '진군', build: '축성' };
  const KDESC = { tax: '금 +2', recruit: '병력 +2', march: '2칸까지', build: '금3 → 성' };
  const HAND = ['tax', 'recruit', 'march', 'march', 'build'];
  const LIMIT = { tax: 1, recruit: 1, march: 2, build: 1 };
  // 원정 가보 '돌격 북'이면 진군 카드가 더 생긴다
  const handKinds = () => { const x = game && game.modVal ? game.modVal(ME, 'march') : 0; return x > 0 ? HAND.slice(0, 4).concat(Array(x).fill('march'), ['build']) : HAND; };
  // 원정 가보 '그림자 첩자'면 가려진 군령 순서판을 더 본다(내 화면에서만)
  const peekN = () => (game && game.modVal ? game.modVal(ME, 'peek') : 0);
  const myKinds = (g) => { const v = g.visibleKinds(); const k = peekN(); return k && g.kindOrder ? g.kindOrder.map((x, i) => (i < g.openKinds + k ? x : v[i])) : v; };
  const SEASON = ['봄', '여름', '가을'];
  const EICON = ['⚔️', '💰', '🥁', '🏯', '🛡️', '🍙'];
  const EVICON = { harvest: '🌾', famine: '🥀', rain: '🌧️', typhoon: '🌀', ikki: '🔥', merchant: '🪙', plague: '☠️', ronin: '🗡️', mist: '🌫️', carpenter: '🔨' };
  const EVT = (id) => E.EVENTS.find((e) => e.id === id);
  const PN = (i) => E.PROV[i].name;
  // 조사 붙이기: 받침에 맞춰 이/가·을/를·은/는·으로/로(ㄹ 받침은 '로')를 고른다.
  function J(w, pair) {
    const c = String(w).charCodeAt(String(w).length - 1), han = c >= 0xAC00 && c <= 0xD7A3, jong = han ? (c - 0xAC00) % 28 : 0;
    const [withB, noB] = pair.split('/');
    if (pair === '으로/로') return w + (jong && jong !== 8 ? '으로' : '로');
    return w + (jong ? withB : noB);
  }
  const NS = 'http://www.w3.org/2000/svg';

  let homeResolve = null; // 거점 고르기: 내 차례에 구니 탭을 기다림
  const SPEEDS = [1, 1.5, 2, 3];
  let userSpeed = 1; try { const v = +localStorage.getItem('shogun-speed'); if (SPEEDS.includes(v)) userSpeed = v; } catch (e) { /* 저장소 없음 */ }
  let game = null, busy = false, token = 0, practice = false, spectate = false, speed = userSpeed, paused = false, stepping = false;
  let draft = [], sel = null, selCard = null, march = null; // march = {from, to|null, n}
  let view = null, shown = null, track = null, lastProv = [], phaseLabel = '계획';
  const sfx = (n) => { try { window.DaimyoAudio && window.DaimyoAudio.play(n); } catch (e) { /* 소리 실패 무시 */ } };
  async function wait(ms) {
    const my = token;
    let left = reduced ? Math.min(ms, 120) : ms / speed;
    while (left > 0) { const step = Math.min(left, 60); await sleepRaw(step); if (my !== token) return; if (!paused || stepping) left -= step; }
  }
  // 1스텝: 일시정지 중 '한 단계'를 누르면 다음 장면 경계까지만 진행
  const boundary = () => { if (stepping) stepping = false; };

  // ---------- AI ----------
  function fallbackChoose(g) {
    const p = g.current, mine = g.owner.map((o, i) => (o === p ? i : -1)).filter((i) => i >= 0);
    const orders = [], used = new Set();
    const big = mine.filter((i) => g.troops[i] >= 3).sort((a, b) => g.troops[b] - g.troops[a]);
    for (const i of big.slice(0, 2)) {
      const t = E.NB[i].filter((j) => g.owner[j] !== p).sort((a, b) => g.troops[a] - g.troops[b])[0];
      if (t !== undefined) { orders.push({ prov: i, kind: 'march', to: t, n: g.troops[i] - 1 }); used.add(i); }
    }
    const free = mine.filter((i) => !used.has(i));
    if (free[0] !== undefined) orders.push({ prov: free[0], kind: 'tax' });
    if (free[1] !== undefined) orders.push({ prov: free[1], kind: 'recruit' });
    if (free[2] !== undefined && g.gold[p] >= 3) orders.push({ prov: free[2], kind: 'build' });
    return { type: 'plan', orders };
  }
  let aiOverride = null, aiWeights = null;
  const legal = (g, m) => {
    if (!m) return false;
    if (g.phase === 'plan') return m.type === 'plan' && !g.planErrors(g.current, m.orders).length;
    if (g.phase === 'bid') return m.type === 'bid' && Number.isInteger(m.gold) && m.gold >= 0 && m.gold <= g.gold[g.current];
    if (g.phase === 'pick') return m.type === 'edict' && g.freeEdicts().includes(m.edict);
    if (g.phase === 'home') return m.type === 'home' && g.homeOptions(g.current).includes(m.prov);
    return false;
  };
  const aiChoose = (g) => {
    const o = aiOverride && aiOverride(g); if (legal(g, o)) return o;
    if (RUN.on && RUN.chooser && g.current !== ME) { try { const m = RUN.chooser(g); if (legal(g, m)) return m; } catch (e) { /* 강도 AI 실패 → 기본 AI */ } }
    try {
      if (window.DaimyoAI && window.DaimyoAI.choose) { const m = window.DaimyoAI.choose(g, Math.random, aiWeights); if (legal(g, m)) return m; }
    } catch (e) { /* AI 실패 → 대체 */ }
    if (g.phase === 'bid') return { type: 'bid', gold: Math.min(1, g.gold[g.current]) };
    if (g.phase === 'pick') return { type: 'edict', edict: g.freeEdicts()[0] };
    if (g.phase === 'home') return { type: 'home', prov: g.homeOptions(g.current)[0] };
    const f = fallbackChoose(g);
    let mc = 0; f.orders = f.orders.filter((x) => x.kind !== 'march' || (g.canMarch(x.prov, x.to) && ++mc <= g.marchLimit()));
    f.orders = f.orders.filter((x) => x.kind !== 'build' || g.gold[g.current] >= g.buildCost(g.current));
    return f;
  };

  // ---------- 상태 도우미 ----------
  const planning = () => !!game && !game.isOver && game.phase === 'plan' && game.current === ME && !busy && !spectate;
  const orderAt = (i) => draft.find((o) => o.prov === i);
  const countKind = (k, except) => draft.filter((o) => o.kind === k && o.prov !== except).length;
  const S = () => view || game;
  const snapshot = (g) => ({ round: g.round, order: g.marchOrder(), owner: g.owner.slice(), troops: g.troops.slice(), castle: g.castle.slice(), gold: g.gold.slice(), reserve: g.reserve.slice(), well: g.well.slice(), scores: g.scores.slice(), openKinds: g.openKinds + peekN(), unrest: g.unrest.slice() });
  const yearOf = (r) => Math.ceil(r / 3);
  const seasonName = (r) => `${yearOf(r)}년 · ${SEASON[(r - 1) % 3]}`;

  // ---------- 카메라 ----------
  const mapEl = $('map'), board = $('board'), marks = $('marks');
  const [VX, VY, VW, VH] = M.VIEW;
  const cam = { cx: VX + VW / 2, cy: VY + VH / 2, s: 1 };
  const mapSize = () => { const r = mapEl.getBoundingClientRect(); return { W: r.width || 348, H: r.height || 400 }; };
  const fitScale = () => { const { W, H } = mapSize(); return Math.min(W / VW, H / VH); };
  function clampCam() {
    const { W, H } = mapSize();
    cam.s = Math.max(fitScale() * 0.95, Math.min(cam.s, 7));
    const hw = W / 2 / cam.s, hh = H / 2 / cam.s;
    cam.cx = Math.max(VX + Math.min(hw, VW / 2), Math.min(cam.cx, VX + VW - Math.min(hw, VW / 2)));
    cam.cy = Math.max(VY + Math.min(hh, VH / 2), Math.min(cam.cy, VY + VH - Math.min(hh, VH / 2)));
  }
  function applyCam() {
    clampCam();
    const { W, H } = mapSize();
    const vx = cam.cx - W / 2 / cam.s, vy = cam.cy - H / 2 / cam.s;
    board.setAttribute('viewBox', `${vx} ${vy} ${W / cam.s} ${H / cam.s}`);
    const far = cam.s < 1.15;
    marks.querySelectorAll('.mk').forEach((m) => {
      const i = +m.dataset.i, pv = E.PROV[i];
      m.style.left = ((pv.x - vx) * cam.s) + 'px'; m.style.top = ((pv.y - vy) * cam.s) + 'px';
      m.classList.toggle('far', far);
    });
    marks.querySelectorAll('.fx').forEach((f) => { const x = +f.dataset.x, y = +f.dataset.y; f.style.left = ((x - vx) * cam.s) + 'px'; f.style.top = ((y - vy) * cam.s) + 'px'; });
  }
  function fitTo(ids, minW = 150, pad = 18) {
    const xs = ids.map((i) => E.PROV[i].x), ys = ids.map((i) => E.PROV[i].y);
    const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    const { W, H } = mapSize();
    const w = Math.max(x1 - x0, minW), h = Math.max(y1 - y0, minW * H / W);
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, s: Math.min(W / w, H / h) };
  }
  let camAnim = 0;
  // 따라가기: 대상이 이미 화면 안에 읽을 만한 크기로 보이면 카메라를 움직이지 않는다(어지러운 자동 이동 방지).
  // 넓은 화면(데스크톱)은 전국이 다 보이므로 거의 움직이지 않는다.
  function follow(t, ms = 450, ids = null) {
    const { W } = mapSize(), readable = W >= 700 ? 0 : fitScale() * 1.5;
    if (ids && cam.s >= readable) {
      const hw = W / 2 / cam.s, hh = mapSize().H / 2 / cam.s, m = 12 / cam.s;
      if (ids.every((i) => Math.abs(E.PROV[i].x - cam.cx) < hw - m && Math.abs(E.PROV[i].y - cam.cy) < hh - m)) return Promise.resolve();
    }
    if (W >= 700) t = { ...t, s: Math.min(t.s, Math.max(cam.s, fitScale() * 1.6)) }; // 넓은 화면은 과하게 확대하지 않는다
    return tweenCam(t, ms);
  }
  function tweenCam(t, ms = 450) {
    const my = ++camAnim, a = { ...cam }, t0 = performance.now(), dur = reduced ? 1 : ms / Math.max(speed, 0.5);
    return new Promise((res) => {
      const stepf = (now) => {
        if (my !== camAnim) return res();
        const k = Math.min(1, (now - t0) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        cam.cx = a.cx + (t.cx - a.cx) * e; cam.cy = a.cy + (t.cy - a.cy) * e; cam.s = a.s + (t.s - a.s) * e;
        applyCam();
        if (k < 1) requestAnimationFrame(stepf); else res();
      };
      requestAnimationFrame(stepf);
    });
  }
  const homeCam = () => {
    const s = S(), mine = s.owner.map((o, i) => (o === ME ? i : -1)).filter((i) => i >= 0);
    const ids = mine.concat(...mine.map((i) => E.NB[i]));
    return fitTo(ids.length ? ids : [E.CAPITAL], 190, 14);
  };
  const allCam = () => ({ cx: VX + VW / 2, cy: VY + VH / 2, s: fitScale() });

  // 손가락: 끌기 = 이동, 두 손가락 = 확대, 살짝 탭 = 구니 고르기
  const pts = new Map(); let gest = null;
  mapEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.map-ctl, .tower-chip')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) gest = { x: e.clientX, y: e.clientY, cx: cam.cx, cy: cam.cy, moved: false, target: e.target };
    else if (pts.size === 2) { const [a, b] = [...pts.values()]; gest = { pinch: Math.hypot(a.x - b.x, a.y - b.y), s: cam.s, moved: true }; }
  });
  window.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !gest) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size >= 2 && gest.pinch) {
      const [a, b] = [...pts.values()]; cam.s = gest.s * Math.hypot(a.x - b.x, a.y - b.y) / gest.pinch; camAnim++; applyCam(); return;
    }
    const dx = e.clientX - gest.x, dy = e.clientY - gest.y;
    if (!gest.moved && Math.hypot(dx, dy) > 7) gest.moved = true;
    if (gest.moved && !gest.pinch) { camAnim++; cam.cx = gest.cx - dx / cam.s; cam.cy = gest.cy - dy / cam.s; applyCam(); }
  });
  const endPt = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (gest && !gest.moved && !gest.pinch && pts.size === 0) {
      const hit = gest.target && gest.target.closest && gest.target.closest('[data-i]');
      if (hit && mapEl.contains(hit)) onProv(+hit.dataset.i);
    }
    if (!pts.size) gest = null;
  };
  window.addEventListener('pointerup', endPt); window.addEventListener('pointercancel', endPt);
  mapEl.addEventListener('wheel', (e) => { e.preventDefault(); cam.s *= e.deltaY < 0 ? 1.15 : 1 / 1.15; camAnim++; applyCam(); }, { passive: false });
  $('zoom-in').addEventListener('click', () => tweenCam({ ...cam, s: cam.s * 1.5 }, 250));
  $('zoom-out').addEventListener('click', () => tweenCam({ ...cam, s: cam.s / 1.5 }, 250));
  $('zoom-all').addEventListener('click', () => tweenCam(cam.s > fitScale() * 1.3 ? allCam() : homeCam(), 350));
  window.addEventListener('resize', () => applyCam());

  // ---------- 지도 그리기(정적) ----------
  function buildBoard() {
    let h = `<path class="backdrop" d="${M.BACKDROP}"/>`;
    h += '<g id="provs">' + M.TERR.map((t, i) => `<path class="prov neutral" data-i="${i}" d="${t.d}"/>`).join('') + '</g>';
    h += '<g id="sealinks">' + M.SEA.map(([a, b]) => `<line class="link-sea" x1="${E.PROV[a].x}" y1="${E.PROV[a].y}" x2="${E.PROV[b].x}" y2="${E.PROV[b].y}"/>`).join('') + '</g>';
    h += '<g id="arrows"></g>';
    board.innerHTML = h;
    marks.innerHTML = E.PROV.map((p, i) => `<div class="mk" data-i="${i}"></div>`).join('');
  }

  function cubesHTML(n, c) {
    const k = Math.min(n, 5);
    return `<span class="stack c${c}">${'<i class="cube"></i>'.repeat(k)}<span class="n">${n}</span></span>`;
  }

  // 진군 화살표: 거쳐 가는 구니가 있으면 꺾인 선(연속 진군)
  function arrowSVG(a, via, b, cls, tip) {
    const A = E.PROV[a], B = E.PROV[b];
    if (via === undefined || via === null) return `<line class="${cls}" x1="${A.x}" y1="${A.y}" x2="${A.x + (B.x - A.x) * tip}" y2="${A.y + (B.y - A.y) * tip}"/>`;
    const V = E.PROV[via];
    return `<polyline class="${cls}" fill="none" points="${A.x},${A.y} ${V.x},${V.y} ${V.x + (B.x - V.x) * tip},${V.y + (B.y - V.y) * tip}"/>`;
  }
  function render() {
    if (!game) return;
    const s = S();
    const plans = shown || SEATS.map((p) => (p === ME ? draft : []));
    const tgt = march && march.to === null ? new Set(game.marchTargets(ME, march.from))
      : (homeResolve && game.phase === 'home' ? new Set(game.homeOptions(ME)) : null);
    // 구니 칠하기
    board.querySelectorAll('.prov').forEach((el) => {
      const i = +el.dataset.i, o = s.owner[i];
      el.setAttribute('class', 'prov ' + (o === null ? 'neutral' : 'o' + o) +
        (sel === i || (march && march.from === i) ? ' sel' : '') + (tgt && tgt.has(i) ? ' target' : '') + (tgt && !tgt.has(i) && (!march || march.from !== i) ? ' dim' : '') +
        (lastProv.includes(i) ? ' last' : ''));
    });
    // 화살표
    let ar = '';
    plans.forEach((pl, p) => (pl || []).forEach((o) => {
      if (o.kind !== 'march') return;
      ar += arrowSVG(o.prov, o.via, o.to, `arrow c${p}`, 0.8);
    }));
    if (march && march.to !== null) ar += arrowSVG(march.from, march.via, march.to, 'arrow c0 pending', 1);
    $('arrows').innerHTML = ar;
    // 표식
    marks.querySelectorAll('.mk').forEach((m) => {
      const i = +m.dataset.i, o = s.owner[i];
      let ord = null, op = 0;
      plans.forEach((pl, p) => (pl || []).forEach((x) => { if (x.prov === i) { ord = x; op = p; } }));
      const up = !!shown || op === ME;
      m.innerHTML = `<b class="nm">${E.PROV[i].name}</b>${cubesHTML(s.troops[i], o === null ? E.GRAY : o)}` + (s.castle[i] ? '<i class="cs"></i>' : '') + (i === E.CAPITAL ? '<i class="kyo" title="교토: 계절마다 승점·금 +1">⛩</i>' : '') + (s.unrest && s.unrest[i] && o !== null ? `<i class="ur" title="불만 ${s.unrest[i]}">🔥${s.unrest[i] > 1 ? s.unrest[i] : ''}</i>` : '') +
        (ord ? `<i class="tok c${op}${up ? ' up' : ''}" data-k="${up ? KIND[ord.kind] : ''}"${up && ord.kind === 'march' ? ` data-n="${ord.n}"` : ''} style="${up ? `background-image:url('assets/card-${ord.kind}.webp')` : ''}"></i>` : '');
      m.setAttribute('aria-label', `${E.PROV[i].name}, ${o === null ? '중립' : CL[o]}, 병력 ${s.troops[i]}`);
    });
    applyCam();
    // 가문 줄
    const order = view ? view.order : game.marchOrder();
    const pc = (p) => s.owner.filter((o) => o === p).length;
    $('clans').className = 'clans n' + SEATS.length;
    // 차례 순서대로 왼쪽부터. 자리가 바뀌면 이전 위치에서 미끄러져 온다(FLIP).
    const before = {}; $('clans').querySelectorAll('.clan').forEach((el) => { before[el.dataset.p] = el.getBoundingClientRect(); });
    const seatsInOrder = order.length === SEATS.length ? order.slice() : SEATS.slice();
    $('clans').innerHTML = seatsInOrder.map((p) => `<div data-p="${p}" class="clan c${p}${p === ME && !spectate ? ' me' : ''}${busy && !view && game.current === p && p !== ME ? ' think' : ''}">` +
      `<img class="face" src="assets/${FACE[p]}.webp" alt="" onerror="this.style.visibility='hidden'"><b>${CL[p]}${p === ME && !spectate ? '(나)' : ''}</b>` +
      `<span class="sc">${s.scores[p]}점</span><span class="mt" title="구니 ${pc(p)}곳 · 금 ${s.gold[p]}">구니<em>${pc(p)}</em>·금<em class="gd">${s.gold[p]}</em></span><i class="ord" title="차례">${order.indexOf(p) + 1}</i>${game.edictOf[p] !== null ? `<i class="edb" title="${E.EDICTS[game.edictOf[p]].name}">${EICON[game.edictOf[p]]}</i>` : ''}</div>`).join('');
    if (!reduced) $('clans').querySelectorAll('.clan').forEach((el) => {
      const b = before[el.dataset.p]; if (!b) return; const a = el.getBoundingClientRect(), dx = b.left - a.left, dy = b.top - a.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 450 / Math.max(speed, 1), easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
    // 계절·행동 순서
    $('season-name').textContent = game.isOver && !view ? '천하 결산' : seasonName(view ? view.round : game.round);
    const evx = game.event ? EVT(game.event) : null;
    $('season-sub').innerHTML = (evx ? `<span class="ev-chip" title="${evx.text}">${EVICON[evx.id]} ${evx.name}</span>` : '') + phaseLabel + ((view ? view.round : game.round) % 3 === 0 && !game.isOver ? ' · 이번 계절 끝에 결산' : '');
    // 군령 순서판: 계획 중엔 앞 openKinds장이 보이고, 공개 중엔 실행한 카드까지 + 미리 보이던 카드
    const live = !!(track && track.live);
    const kinds = live ? track.kinds : (game.isOver && track ? track.kinds : myKinds(game));
    $('order-track').innerHTML = [0, 1, 2, 3].map((k) => {
      const kd = kinds && kinds[k];
      const open = live ? (k < track.open || k < (track.known || 0)) : !!kd;
      return `<div class="ot${open ? ' open' : ' hid'}${live && k === track.open - 1 ? ' now' : ''}"><i class="no">${k + 1}</i><div class="bk">?</div>` +
        `<div class="fc" style="${kd ? `background-image:url('assets/card-${kd}.webp')` : ''}"><span>${kd ? KIND[kd] : ''}</span></div></div>`;
    }).join('');
    // 탑
    const wc = Array(E.GRAY + 1).fill(0); s.well.forEach((c) => wc[c]++);
    $('tower-chip').innerHTML = `<span>탑 ${s.well.length}</span>` + wc.map((n, c) => (n ? `<i class="c${c}"><i class="cube"></i>${n}</i>` : '')).join('');
    // 내 비밀 목표
    const gq = !spectate && game.goalsOn && !game.isOver ? game.goals[ME] : null, gpr = gq ? game.goalProgress(ME) : null;
    $('goal-chip').hidden = !gq;
    if (gq) { const ok = gpr.have >= gpr.need; $('goal-chip').className = 'goal-chip' + (ok ? ' ok' : ''); $('goal-chip').innerHTML = `${goalIcon(gq)} <b>${goalName(gq)}</b> <em>${Math.min(gpr.have, gpr.need)}/${gpr.need}</em>${ok ? ' ✓' : ''}`; $('goal-chip').title = `비밀 목표 — ${goalDesc(gq)} · 이루면 결산에 +${E.GOAL_PTS}점`; }
    // 손 카드
    const can = planning();
    let mSeen = 0;
    $('hand').innerHTML = handKinds().map((k, n) => {
      let used, blocked = false; if (k === 'march') { blocked = mSeen >= game.marchLimit(); used = blocked || countKind('march') > mSeen; mSeen++; } else used = countKind(k) >= 1;
      const on = selCard === k || (march && k === 'march') || (sel !== null && orderAt(sel) && orderAt(sel).kind === k);
      const pick = can && sel !== null && !march && !used;
      const desc = k === 'tax' ? `금 +${game.taxGain(ME, -1)}` : k === 'recruit' ? `병력 +${game.recruitSize(ME)}` : k === 'build' ? (game.teaOn && sel !== null && game.castle[sel] && game.owner[sel] === ME ? `금${E.TEA_COST} → 🍵+${E.TEA_PTS + (sel === E.CAPITAL ? 1 : 0)}점` : `금${game.buildCost(ME)} → 성`) : blocked ? '장마로 못 씀' : '2칸까지';
      return `<button type="button" class="hc${used ? ' used' : ''}${blocked ? ' blocked' : ''}${on ? ' sel' : ''}${pick ? ' pick' : ''}" data-k="${k}" data-n="${n}" style="background-image:url('assets/card-${k}.webp')" aria-label="${KIND[k]} 카드">` +
        `<small>${desc}</small><span>${KIND[k]}</span></button>`;
    }).join('');
    $('hand').querySelectorAll('.hc').forEach((b) => { b.disabled = !can; b.addEventListener('click', () => onCard(b.dataset.k)); });
    renderRunBar();
    const hideHand = spectate || !!view;
    $('ledger').hidden = !(view || spectate) || !hist.length;
    $('status').hidden = !!view;
    $('actions').hidden = hideHand; $('spec-bar').hidden = !spectate;
    const mp = $('march-panel');
    mp.hidden = !(march && march.to !== null);
    if (!mp.hidden) {
      $('march-label').textContent = `${PN(march.from)}${march.via !== undefined ? '⇢' : '→'}${PN(march.to)}`; // 거쳐 가는 길은 상태 줄에
      $('march-n').textContent = march.n; $('march-minus').disabled = march.n <= 1; $('march-plus').disabled = march.n >= maxSend(march.from);
      // 승률 계산기: 지금 탑 상태 기준 정확한 확률(행동 순서상 상대 징병·축성이 먼저 나오면 달라질 수 있음)
      const od = $('march-odds');
      if (game.owner[march.to] === ME) { od.textContent = '이동'; od.className = 'odds mv'; }
      else {
        const o = game.battleOdds(ME, march.to, march.n), pc = Math.round(o.win * 100);
        od.innerHTML = `승률 <b>${pc}%</b>${o.win > 0 ? ` · 남을 병력 ${o.survIfWin.toFixed(1)}` : ''}`;
        od.className = 'odds ' + (pc >= 60 ? 'good' : pc >= 35 ? 'mid' : 'bad');
        od.title = '지금 안개 탑 속 큐브까지 넣어 계산한 정확한 확률이에요. 상대가 그 사이 징병·축성하면 달라져요.';
      }
    }
    $('hand').hidden = hideHand || !mp.hidden;
    $('clear-btn').disabled = !can || (!draft.length && sel === null && !march && !selCard);
    $('confirm-btn').disabled = !can || !!march || game.planErrors(ME, draft).length > 0;
    // 상태
    if (!view) $('status').innerHTML = statusText();
  }

  function statusText() {
    if (game.isOver) return game.winners.includes(ME) && !spectate ? `<b>천하가 ${CL[ME]}의 손에!</b>` : `<b>${game.winners.map((p) => CL[p]).join('·')}</b>의 승리`;
    if (game.phase === 'home') {
      const p = game.current, k = game.provCount(p);
      if (homeResolve) return `<b>${CL[ME]}</b> 차례 (${k + 1}/3) · ${k === 0 ? '<b>본거지</b>: 다른 가문과 붙지 않은 <b>빛나는 구니</b>' : '내 구니 옆 <b>빛나는 구니</b>'}를 누르세요`;
      return `<b>${J(CL[p], '이/가')}</b> 거점을 고르는 중… (${k + 1}/3)`;
    }
    if (summaryOn()) return `⏩ 요약 관전 · <b>${game.years}년</b> 중 ${yearOf(game.round)}년째`;
    if (game.phase === 'bid' || game.phase === 'pick') return '<b>칙령 공매</b> 중';
    if (spectate) return busy ? '다이묘들이 계획하는 중…' : '관전 중';
    if (busy) return '다이묘들이 몰래 계획하는 중…';
    if (march && march.to === null) return `<b>${PN(march.from)}</b>에서 진군 · 빛나는 구니를 누르세요 <small>(내 구니를 거치면 2칸까지)</small>`;
    if (march) return `<b>${PN(march.from)} → ${march.via !== undefined ? `${PN(march.via)} → ` : ''}${PN(march.to)}</b> · 보낼 병력을 정하고 <b>진군 명령</b>`;
    if (selCard) return `<b>${KIND[selCard]}</b> 카드 · 놓을 <b>내 구니</b>를 누르세요`;
    if (sel !== null) { const o = orderAt(sel); return `<b>${PN(sel)}</b>(병력 ${game.troops[sel]}) · 아래 <b>행동 카드</b>를 누르세요${o ? ` · 같은 카드 = 거두기` : ''}`; }
    return `<b>계획</b> · 내 구니(<b style="color:color-mix(in srgb,var(--c0) 60%,#fff)">${CL[ME]} 색</b>)를 누르고 카드를 놓아요 <b>${draft.length}/5</b>${draft.length ? ' · 다 놓았으면 <b>계획 확정</b>' : ''}${game.round % 3 === 0 ? ` · ❄️ 겨울 군량 <b>금 ${game.upkeep(ME)}</b>` : ''}`;
  }

  const maxSend = (from) => Math.max(1, game.troops[from] + 4);

  // ---------- 계획 조작 ----------
  function placeCard(i, k) {
    const cur = orderAt(i);
    if (cur && cur.kind === k) { draft = draft.filter((o) => o !== cur); sel = null; selCard = null; sfx('pick'); render(); return; }
    if (draft.filter((o) => o.prov !== i).length >= 5) { flashStatus('카드는 <b>5장까지</b>예요'); return; }
    if (countKind(k, i) >= (k === 'march' ? game.marchLimit() : LIMIT[k])) { flashStatus(`<b>${KIND[k]}</b> 카드는 이미 다 놓았어요 · 놓인 카드를 눌러 거둘 수 있어요`); return; }
    if (k === 'march') {
      if (game.troops[i] < 2) { flashStatus(`<b>${J(PN(i), '은/는')}</b> 병력이 1이라 진군할 수 없어요`); return; }
      march = { from: i, to: null, n: 1 }; sel = null; selCard = null; sfx('pick'); render();
      follow(fitTo([i, ...E.NB[i]], 120, 16), 300, [i]); return;
    }
    draft = draft.filter((o) => o.prov !== i).concat([{ prov: i, kind: k }]);
    sel = null; selCard = null; sfx('order'); render();
    if (k === 'tax' && game.unrest[i] > 0) {
      const r = E.REBELS + game.unrest[i];
      const hold = Math.round(game.uprisingOdds(i).hold * 100);
      flashStatus(`⚠️ <b>${PN(i)}</b> 불만 ${game.unrest[i]} — 또 징세하면 <b>봉기군 ${r}</b>! 진압 확률 <b>${hold}%</b>(병력 ${game.troops[i]}${game.castle[i] ? '+성 2' : ''})`);
    } else if (game.round % 3 === 0) {
      flashStatus(`❄️ 이번 계절 끝에 <b>겨울 군량 금 ${game.upkeep(ME)}</b>(구니 2곳마다 1) · 지금 금 ${game.gold[ME]}`);
    }
  }
  function flashStatus(h) { $('status').innerHTML = h; }

  let tapFilter = null;
  function onProv(i) {
    if (tapFilter && !tapFilter(i)) return;
    sfx('tap-map');
    if (homeResolve && game.phase === 'home') {
      if (game.homeOptions(ME).includes(i)) { const f = homeResolve; homeResolve = null; f(i); }
      else flashStatus(`<b>${J(PN(i), '은/는')}</b> 고를 수 없어요 · 빛나는 구니 중에서 고르세요`);
      return;
    }
    if (!planning()) return;
    if (march && march.to === null) {
      if (game.marchTargets(ME, march.from).includes(i)) {
        const prev = orderAt(march.from);
        // 바로 이웃이면 그대로, 아니면 거쳐 갈 내 구니(병력 많은 곳 먼저 — 거쳐 가는 동안 잃을 위험이 적다)
        const direct = E.NB[march.from].includes(i) && game.canMarch(march.from, i);
        const vias = direct ? [] : game.marchVias(ME, march.from, i).sort((a, b) => game.troops[b] - game.troops[a]);
        march.via = direct ? undefined : vias[0];
        march.to = i; march.n = prev && prev.kind === 'march' && prev.to === i ? prev.n : Math.max(1, game.troops[march.from] - 1);
        sfx('pick'); render(); return;
      }
      march = null; render(); return;
    }
    if (march) return;
    if (game.owner[i] !== ME) { flashStatus(`<b>${PN(i)}</b> · ${game.owner[i] === null ? '중립(낭인 ' + game.troops[i] + ')' : CL[game.owner[i]] + ' 병력 ' + game.troops[i]} · 카드는 내 구니에만`); return; }
    if (selCard) { placeCard(i, selCard); return; }
    sel = sel === i ? null : i;
    sfx('pick'); render();
  }
  function onCard(k) {
    if (!planning()) return;
    if (sel !== null) { placeCard(sel, k); return; }
    selCard = selCard === k ? null : k; sfx('pick'); render();
  }
  $('march-minus').addEventListener('click', () => { if (march && march.n > 1) { march.n--; render(); } });
  $('march-plus').addEventListener('click', () => { if (march && march.n < maxSend(march.from)) { march.n++; render(); } });
  $('march-ok').addEventListener('click', () => {
    if (!planning() || !march || march.to === null) return;
    draft = draft.filter((o) => o.prov !== march.from).concat([{ prov: march.from, kind: 'march', to: march.to, n: march.n, ...(march.via !== undefined ? { via: march.via } : {}) }]);
    march = null; sfx('order'); render();
  });
  $('march-cancel').addEventListener('click', () => { march = null; render(); });
  $('clear-btn').addEventListener('click', () => { if (!planning()) return; draft = []; sel = null; selCard = null; march = null; render(); });
  $('confirm-btn').addEventListener('click', () => { if (planning() && !march && !game.planErrors(ME, draft).length) submit(); });

  // ---------- 진행 ----------
  async function submit() {
    const my = token;
    sfx('confirm');
    sel = null; selCard = null; march = null; busy = true;
    game.play({ type: 'plan', orders: draft.map((o) => ({ ...o })) });
    await aiPlans(my);
  }
  async function aiPlans(my) {
    while (!game.isOver && game.phase === 'plan') {
      boundary();
      const pre = snapshot(game);
      render();
      await wait(game.current === ME ? 150 : 380); if (my !== token) return;
      const ev = game.play(aiChoose(game));
      if (ev.some((x) => x.type === 'reveal')) { await resolveShow(ev, pre); return; }
    }
  }

  // ---------- 세력 저울·시세 ----------
  const MET = { eco: '💰 경제', mil: '⚔ 군사', cul: '🏯 문화' };
  let hist = [], seasonStart = 0, dtTab = 'eco';
  function metrics(s) {
    const z = () => SEATS.map(() => 0), pc = z(), cs = z(), tr = z();
    s.owner.forEach((o, i) => { if (o !== null) { pc[o]++; tr[o] += s.troops[i]; if (s.castle[i]) cs[o]++; } });
    s.well.forEach((c) => { if (c !== E.GRAY && c < tr.length) tr[c]++; });
    return { eco: SEATS.map((p) => s.gold[p] + pc[p]), mil: tr, cul: SEATS.map((p) => pc[p] + cs[p] * 2), sc: SEATS.map((p) => s.scores[p]) };
  }
  function pushTick(label) { hist.push({ ...metrics(S()), label }); if (hist.length > 1200) { hist.shift(); seasonStart = Math.max(0, seasonStart - 1); } }
  const pctOf = (a, b) => (b ? ((a - b) / b) * 100 : 0);
  const arrow = (v, unit = '%') => `<span class="${v >= 0 ? 'up' : 'dn'}">${v >= 0 ? '▲' : '▼'}${Math.abs(v).toFixed(unit === 'p' ? 1 : 0)}${unit}</span>`;
  function drawLedger() {
    if (!hist.length) return;
    const cur = hist[hist.length - 1], prev = hist[Math.max(0, hist.length - 2)];
    document.querySelectorAll('#ledger .bal').forEach((b) => {
      const m = b.dataset.m, v = cur[m], tot = v.reduce((a, c) => a + c, 0) || 1, pv = prev[m], pt = pv.reduce((a, c) => a + c, 0) || 1;
      if (!b.firstChild) b.innerHTML = `<div class="lb"><span>${MET[m]}</span><small></small></div><div class="bar">${SEATS.map((p) => `<i class="c${p}"></i>`).join('')}</div>`;
      b.querySelectorAll('.bar i').forEach((el, p) => {
        const sh = (v[p] / tot) * 100; el.style.width = sh + '%'; el.dataset.v = sh >= 9 ? `${CL[p].slice(0, 2)} ${Math.round(sh)}%` : '';
        if (v[p] !== pv[p]) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
      });
      const lead = SEATS.slice().sort((a, c) => v[c] - v[a] || a - c)[0], d = (v[lead] / tot - pv[lead] / pt) * 100;
      b.querySelector('small').innerHTML = `<span style="color:color-mix(in srgb,var(--c${lead}) 60%,#fff)">${CL[lead]} 선두</span> ${arrow(d, 'p')}`;
    });
  }
  function feedEv(p, icon, text) {
    const f = $('feed'); f.querySelectorAll('.recap').forEach((x) => x.remove());
    const d = document.createElement('div'); d.className = `ev c${p}`; d.innerHTML = `<div class="ic">${icon}</div>${CL[p]}<br>${text}`;
    f.prepend(d); while (f.children.length > 6) f.lastChild.remove();
  }
  function feedRecap(title) {
    const a = hist[seasonStart] || hist[0], b = hist[hist.length - 1]; if (!a || !b) return;
    $('lg-title').textContent = title;
    $('feed').innerHTML = `<div class="recap">${SEATS.map((p) => `<div class="c${p}"><b>${CL[p]}</b>경제 ${arrow(b.eco[p] - a.eco[p], '')}<br>군사 ${arrow(b.mil[p] - a.mil[p], '')}</div>`).join('')}</div>`;
  }
  function drawDetail() {
    if (!hist.length) return;
    // 긴 판(라벨 9개 이상)은 계절 시작점만 찍어 계절마다 같은 간격으로
    const nLab = hist.filter((h) => h.label).length, longView = nLab > 8;
    const pts = longView ? hist.filter((h, k) => h.label || k === hist.length - 1) : hist;
    const m = dtTab, W = 296, H = 132, n = pts.length;
    const all = pts.flatMap((h) => h[m]), lo = Math.min(...all), hi = Math.max(...all) + 1;
    const X = (k) => 18 + (n > 1 ? (k / (n - 1)) * W : W), Y = (v) => 12 + H - ((v - lo) / (hi - lo || 1)) * H;
    let g = '';
    for (let k = 0; k < 5; k++) g += `<line x1="0" x2="320" y1="${12 + (k * H) / 4}" y2="${12 + (k * H) / 4}" stroke="#ffffff14"/>`;
    pts.forEach((h, k) => { if (h.label && k && (!longView || /봄$/.test(h.label))) g += `<line x1="${X(k)}" x2="${X(k)}" y1="6" y2="150" stroke="#d8b25a44" stroke-dasharray="2 3"/><text x="${X(k) + 2}" y="158" font-size="8" fill="#bfb299">${longView ? h.label.replace(' 봄', '') : h.label}</text>`; });
    SEATS.forEach((p) => {
      const ser = pts.map((h) => h[m][p]), col = getComputedStyle(document.documentElement).getPropertyValue('--c' + p).trim();
      g += `<path d="${ser.map((v, k) => `${k ? 'L' : 'M'}${X(k).toFixed(1)},${Y(v).toFixed(1)}`).join('')}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/>`;
      g += `<circle cx="${X(n - 1)}" cy="${Y(ser[n - 1])}" r="3.5" fill="${col}"/><text x="${X(n - 1) - 5}" y="${Y(ser[n - 1]) - 5}" font-size="9" font-weight="900" fill="${col}" text-anchor="end">${ser[n - 1]}</text>`;
    });
    $('dt-chart').innerHTML = g;
    const cur = hist[hist.length - 1], ss = hist[seasonStart] || hist[0], first = hist[0];
    $('dt-rows').innerHTML = SEATS.slice().sort((a, b) => cur[m][b] - cur[m][a] || a - b).map((p, r) =>
      `<div class="r c${p}"><b style="width:12px;color:var(--ink-dim)">${r + 1}</b><span class="seal"><img src="assets/${FACE[p]}.webp" alt=""></span><span class="nm">${CL[p]}</span><span class="v">${cur[m][p]}</span>` +
      `<span class="p">${arrow(pctOf(cur[m][p], ss[m][p]))} <small style="color:var(--ink-dim)">(${pctOf(cur[m][p], first[m][p]) >= 0 ? '+' : ''}${pctOf(cur[m][p], first[m][p]).toFixed(0)}%)</small></span></div>`).join('');
    const items = SEATS.flatMap((p) => ['eco', 'mil'].map((k) => `<em>${CL[p]} ${k === 'eco' ? '경제' : '군사'} ${cur[k][p]} ${arrow(pctOf(cur[k][p], ss[k][p]))}</em>`)).join('');
    $('tape').firstElementChild.innerHTML = items + items;
  }
  $('ledger').addEventListener('click', () => { drawDetail(); $('detail-modal').hidden = false; });
  $('chart-btn').addEventListener('click', () => { if (!hist.length) pushTick(''); drawDetail(); $('detail-modal').hidden = false; });
  $('detail-close').addEventListener('click', () => { $('detail-modal').hidden = true; });
  $('dt-tabs').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { dtTab = b.dataset.m; $('dt-tabs').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); drawDetail(); }));

  // ---------- 지도 연출 ----------
  function sayLine(p, head, text) {
    const el = $('say'); el.className = `say c${p}`; el.hidden = false;
    el.querySelector('.face').src = `assets/${FACE[p]}.webp`; el.querySelector('b').textContent = head; el.querySelector('span').innerHTML = text;
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  }
  const scr = (i) => { const r = mapEl.getBoundingClientRect(), b = board.viewBox.baseVal; return [(E.PROV[i].x - b.x) * (r.width / b.width), (E.PROV[i].y - b.y) * (r.height / b.height)]; };
  function flashProv(i) { const el = board.querySelector(`.prov[data-i="${i}"]`); if (el) { el.classList.remove('flash'); void el.getBoundingClientRect(); el.classList.add('flash'); } }
  async function marchAnim(p, from, to, n, via) {
    // 연속 진군: 거쳐 가는 구니까지 한 번, 거기서 목적지까지 한 번(합쳐 한 번 진군과 비슷한 시간)
    if (via !== undefined && via !== null) { await marchLeg(p, from, via, n, 1100); fx(via, '거쳐 감', ''); await marchLeg(p, via, to, n, 1100); await wait(250); return; }
    await marchLeg(p, from, to, n, 1900); await wait(350);
  }
  async function marchLeg(p, from, to, n, ms) {
    const [x0, y0] = scr(from), [x1, y1] = scr(to), dur = reduced ? 50 : ms / speed;
    const t = document.createElement('div'); t.className = `trail c${p}`;
    t.style.left = x0 + 'px'; t.style.top = y0 + 'px'; t.style.width = Math.hypot(x1 - x0, y1 - y0) + 'px'; t.style.transform = `rotate(${Math.atan2(y1 - y0, x1 - x0)}rad)`;
    mapEl.appendChild(t); setTimeout(() => t.remove(), 3200 / speed);
    const a = document.createElement('div'); a.className = `army c${p}`; a.innerHTML = `<i class="flag"></i><i class="flag"></i><b>${n}</b>`;
    a.style.left = x0 + 'px'; a.style.top = y0 + 'px'; a.style.transitionDuration = dur + 'ms';
    mapEl.appendChild(a); void a.offsetWidth; a.style.left = x1 + 'px'; a.style.top = y1 + 'px';
    await wait(ms); a.remove();
  }
  function clashAt(i) {
    const [x, y] = scr(i), d = document.createElement('div'); d.className = 'clash'; d.style.left = x + 'px'; d.style.top = y + 'px';
    d.innerHTML = '<svg viewBox="0 0 40 40"><path d="M8 8l24 24M32 8L8 32" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="20" cy="20" r="16" fill="none" stroke="#f0b545" stroke-width="2.5"/></svg>';
    mapEl.appendChild(d); setTimeout(() => d.remove(), 1000);
  }

  function fx(i, text, cls = '') {
    const pv = E.PROV[i], d = document.createElement('div');
    d.className = 'fx ' + cls; d.dataset.x = pv.x; d.dataset.y = pv.y - 6; d.innerHTML = text;
    marks.appendChild(d); applyCam();
    setTimeout(() => d.remove(), 1200);
  }
  function banner(h, ms) { const b = $('banner'); b.innerHTML = h; b.hidden = false; if (ms) setTimeout(() => { b.hidden = true; }, ms / speed); }
  function multisetRemove(arr, items) { const a = arr.slice(); for (const c of items) { const k = a.indexOf(c); if (k >= 0) a.splice(k, 1); } return a; }

  // ---------- 계절 시작: 사건 → 칙령 공매 ----------
  async function showEvent(sev) {
    const my = token, ex = EVT(sev.event);
    sfx('season');
    if (!ex) { banner(`${seasonName(game.round)} — 평온한 계절`, 1200); await wait(900); return; }
    const bc = $('big-card'); bc.className = 'big-card event'; bc.style.backgroundImage = 'none';
    bc.innerHTML = `<em>${seasonName(game.round)} · 계절 사건</em><i class="eic">${EVICON[ex.id]}</i><span>${ex.name}</span><small>${ex.text}</small>`;
    $('flip').hidden = false; bc.style.animation = 'none'; void bc.offsetWidth; bc.style.animation = ''; sfx('flip');
    await wait(1900); $('flip').hidden = true; bc.className = 'big-card'; if (my !== token) return;
    if (sev.provs && sev.provs.length) { sev.provs.forEach((i) => { flashProv(i); fx(i, ex.id === 'ikki' ? '+1 낭인' : '−1', 'big'); }); render(); await wait(900); }
    if (ex.id === 'merchant') { SEATS.forEach((p) => { const h = game.owner.indexOf(p); if (h >= 0) fx(h, '+1금', 'big'); }); await wait(800); }
    if (ex.id === 'mist') { toast('짙은 안개 — 탑 속 회색 큐브 +3', 1400); await wait(900); }
  }
  let bidVal = 0, bidResolve = null, pickResolve = null;
  // 칙령 공매 창이 위쪽 장수 현황(6가문이면 두 줄)을 가리지 않게 그 아래에 붙인다
  function placeCourt() {
    const c = $('court'); if (c.hidden) return;
    c.style.top = ''; c.style.maxHeight = ''; c.style.overflowY = '';
    const par = c.offsetParent; if (!par) return;
    const cl = $('clans').getBoundingClientRect(), cr = c.getBoundingClientRect(), pr = par.getBoundingClientRect();
    if (cl.right <= cr.left || cl.left >= cr.right || cl.bottom + 4 <= cr.top) return;
    const top = Math.round(cl.bottom - pr.top + 4);
    c.style.top = top + 'px'; c.style.maxHeight = Math.max(200, Math.round(pr.height - top - 6)) + 'px'; c.style.overflowY = 'auto';
  }
  window.addEventListener('resize', placeCourt);
  function renderCourt(revealed) {
    const g = game, order = g.pickQueue || [];
    const evx = g.event ? EVT(g.event) : null;
    $('ct-title').textContent = `칙령 공매 · ${seasonName(g.round)}`;
    $('edicts').className = 'edicts n' + g.nEdicts; $('bids').className = 'bids n' + g.n;
    $('ct-event').innerHTML = evx ? `${EVICON[evx.id]} ${evx.name}: ${evx.text}` : '평온한 계절';
    const pickable = g.phase === 'pick' && g.current === ME && !spectate && !!pickResolve;
    $('edicts').innerHTML = E.EDICTS.slice(0, g.nEdicts).map((ed, k) => {
      const h = g.edictOf.indexOf(k);
      return `<button type="button" class="edict${h >= 0 ? ' taken' : ''}${pickable && h < 0 ? ' pick' : ''}" data-k="${k}"${pickable && h < 0 ? '' : ' disabled'}>` +
        `<i class="no">${k + 1}</i><span class="ic">${EICON[k]}</span><b>${ed.name}</b><small>${ed.text}</small>` +
        (h >= 0 ? `<img class="holder c${h}" src="assets/${FACE[h]}.webp" alt="${CL[h]}">` : '') + '</button>';
    }).join('');
    placeCourt();
    $('edicts').querySelectorAll('.edict:not([disabled])').forEach((b) => b.addEventListener('click', () => { if (pickResolve) { const f = pickResolve; pickResolve = null; f(+b.dataset.k); } }));
    $('bids').innerHTML = SEATS.map((p) => {
      const amt = revealed ? `<span class="amt pop">${g.bids[p]}금</span>` : g.bids[p] !== null ? '<span class="amt env">✉</span>' : `<span class="amt env">${p === g.current && g.phase === 'bid' ? '…' : ''}</span>`;
      const rk = revealed && order.length ? `<i class="rank">${order.indexOf(p) + 1}</i>` : '';
      return `<div class="bid c${p}${g.phase === 'pick' && g.current === p ? ' now' : ''}">${rk}<img src="assets/${FACE[p]}.webp" alt=""><b>${CL[p]}${p === ME && !spectate ? '(나)' : ''}</b>${amt}</div>`;
    }).join('');
    $('ct-ctl').hidden = !bidResolve;
    if (bidResolve) { $('bid-n').textContent = bidVal; $('bid-minus').disabled = bidVal <= 0; $('bid-plus').disabled = bidVal >= g.gold[ME]; }
  }
  $('bid-minus').addEventListener('click', () => { if (bidVal > 0) { bidVal--; renderCourt(false); } });
  $('bid-plus').addEventListener('click', () => { if (bidVal < game.gold[ME]) { bidVal++; renderCourt(false); } });
  $('bid-ok').addEventListener('click', () => { if (bidResolve) { const f = bidResolve; bidResolve = null; sfx('confirm'); f(bidVal); } });
  async function auction() {
    const my = token;
    $('court').hidden = false; bidVal = 0;
    $('ct-msg').innerHTML = spectate ? '다이묘들이 몰래 금을 거는 중…' : `내 금 <b>${game.gold[ME]}</b> · 얼마를 걸까요? (축성·징세에 쓸 금도 생각!)`;
    renderCourt(false);
    while (game.phase === 'bid') { boundary();
      let mv;
      if (game.current === ME && !spectate) { const b = await new Promise((r) => { bidResolve = r; renderCourt(false); }); if (my !== token) return; mv = { type: 'bid', gold: b }; $('ct-msg').innerHTML = '다른 다이묘들이 금을 거는 중…'; }
      else { await wait(380); if (my !== token) return; mv = aiChoose(game); }
      game.play(mv); sfx('pick'); renderCourt(false);
    }
    await wait(500); if (my !== token) return;
    sfx('reveal'); renderCourt(true);
    const top = game.pickQueue[0];
    $('ct-msg').innerHTML = `봉투 공개! <b>${J(CL[top], '이/가')}</b> ${game.bids[top]}금으로 먼저 칙령을 골라요`;
    render(); await wait(1500); if (my !== token) return;
    while (game.phase === 'pick') { boundary();
      const p = game.current; let k;
      renderCourt(true);
      if (p === ME && !spectate) {
        $('ct-msg').innerHTML = '<b>내 차례</b> — 원하는 칙령을 누르세요 (번호 = 이번 계절 차례)';
        k = await new Promise((r) => { pickResolve = r; renderCourt(true); }); if (my !== token) return;
      } else { $('ct-msg').innerHTML = `<b>${J(CL[p], '이/가')}</b> 고르는 중…`; await wait(900); if (my !== token) return; k = aiChoose(game).edict; }
      const ev = game.play({ type: 'edict', edict: k }); sfx('order');
      $('ct-msg').innerHTML = ev.filter((x) => x.type === 'edict').map((x) => `<b>${CL[x.player]}</b> → ${EICON[x.edict]} ${E.EDICTS[x.edict].name}${x.forced ? '(남은 칙령)' : ''}`).join(' · ');
      renderCourt(true); render(); await wait(800); if (my !== token) return;
    }
    $('ct-msg').innerHTML = '이번 계절 차례: ' + game.marchOrder().map((p, n) => `${n + 1}. <b>${CL[p]}</b>`).join(' ');
    await wait(1500); if (my !== token) return;
    $('court').hidden = true;
    pushTick(''); drawLedger();
  }
  // ⏩ 요약 관전: 연출 없이 한 계절씩 엔진을 돌리고 지도·세력 저울·시세만 갱신한다(긴 판에서 AI가 크는 모습 보기).
  const SUMMARY = 99;
  const summaryOn = () => spectate && speed >= SUMMARY;
  let summaryCam = false;
  async function rawWait(ms) { const my = token; let left = ms; while (left > 0) { await sleepRaw(40); if (my !== token) return; if (!paused || stepping) left -= 40; } }
  async function summarySeason(my) {
    busy = true; view = null; shown = null; draft = []; $('court').hidden = true; $('flip').hidden = true; $('score-modal').hidden = true;
    if (!summaryCam) { summaryCam = true; Object.assign(cam, allCam()); applyCam(); } // 요약에 들어설 때 한 번만 전체 지도로
    const r = game.round, ev = [];
    let guard = 0;
    while (!game.isOver && game.round === r && guard++ < 60) ev.push(...game.play(aiChoose(game)));
    seasonStart = hist.length; pushTick(`${yearOf(r)}년 ${SEASON[(r - 1) % 3]}`);
    phaseLabel = '⏩ 요약'; lastProv = []; render(); drawLedger();
    // 소식: 가문끼리 전투·교토 주인·봉기·결산만 짧게
    const f = $('feed'); f.innerHTML = '';
    const clanFights = ev.filter((e) => e.type === 'battle' && e.defender !== null);
    const kyo = ev.find((e) => e.type === 'kyoto');
    const ups = ev.filter((e) => e.type === 'uprising' && !e.hold);
    const sc = ev.find((e) => e.type === 'score');
    clanFights.slice(0, 4).forEach((e) => feedEv(e.player, e.win ? '⚔️' : '🛡️', `${CL[e.defender]}의 ${PN(e.to)} ${e.win ? '점령' : '공격 실패'}`));
    ups.slice(0, 2).forEach((e) => feedEv(e.player, '🔥', `${PN(e.prov)} 봉기로 잃음`));
    if (kyo) feedEv(kyo.player, '⛩', '교토 차지 · 상경 +1점');
    $('lg-title').textContent = `${seasonName(r)} 요약 · 가문 전투 ${clanFights.length}`;
    if (sc) {
      const lead = SEATS.slice().sort((a, b) => sc.scores[b] - sc.scores[a])[0];
      banner(`${yearOf(r)}년 결산 — 선두 <b>${CL[lead]}</b> ${sc.scores[lead]}점`, 1200);
    }
    boundary();
    await rawWait(sc ? 1100 : 450); if (my !== token) return;
    busy = false;
    if (game.isOver) { render(); showEnd(); return; }
    await seasonFlow(ev.filter((e) => e.type === 'season').pop());
  }

  async function seasonFlow(sev) {
    const my = token;
    if (summaryOn()) { await summarySeason(my); return; }
    if (RUN.on) { runSave(sev); await runLevelUps(); if (my !== token) return; }
    busy = true; phaseLabel = '칙령 공매'; draft = []; render();
    if (sev) await showEvent(sev); if (my !== token) return;
    if (game.round === 1 && !spectate) {
      if (game.powers) await tipOnce('power'); if (my !== token) return;
      if (game.layout === 'border') await tipOnce('border'); if (my !== token) return;
    }
    if (game.goalsOn && !spectate && game.round % 3 === 1 && game.goals[ME]) { render(); await tipOnce('goal'); if (my !== token) return; await goalCard(game.goals[ME]); if (my !== token) return; }
    if (game.teaOn && !spectate && game.castle.some((c, i) => c && game.owner[i] === ME)) { await tipOnce('tea'); if (my !== token) return; }
    await auction(); if (my !== token) return;
    busy = false; phaseLabel = '계획'; render();
    if (spectate) { busy = true; render(); await aiPlans(my); return; }
    const vk = myKinds(game);
    banner(`${seasonName(game.round)} — 순서판 ${vk.map((k, n) => `${n + 1}.${k ? KIND[k] : '?'}`).join(' ')}<br><small>보이는 칸을 보고 군령을 놓으세요</small>`, 1900);
    await tweenCam(homeCam(), 500);
  }

  async function resolveShow(ev, pre) {
    const my = token;
    view = pre; busy = true; phaseLabel = '공개';
    const say = (h) => { $('status').innerHTML = h; };
    seasonStart = hist.length; pushTick(`${yearOf(pre.round)}년 ${SEASON[(pre.round - 1) % 3]}`);
    $('lg-title').textContent = '세력 저울 · 실시간'; $('feed').innerHTML = '';
    const reveal = ev.find((e) => e.type === 'reveal');
    shown = reveal ? reveal.plans : null;
    const oe = ev.find((e) => e.type === 'order');
    track = { kinds: oe ? oe.kinds : null, known: pre.openKinds || 0, open: 0, live: true };
    lastProv = []; render();
    sfx('reveal'); banner('공개! 모두의 행동 카드', 1100); say('모두의 카드가 뒤집혔어요');
    await tweenCam(allCam(), 500); await wait(900); if (my !== token) return;
    let i = 0, nextSeason = null;
    while (i < ev.length) {
      const e = ev[i++];
      if (e.type === 'order') { track.kinds = e.kinds; view.order = e.players; render(); continue; }
      if (e.type === 'card') {
        boundary();
        // 이 카드의 행동들을 먼저 모은다. 아무도 안 놓은 카드는 연출 없이 바로 넘긴다.
        const grp = [];
        while (i < ev.length && !['card', 'score', 'flush', 'gameOver', 'upkeep', 'kyoto'].includes(ev[i].type)) grp.push(ev[i++]);
        const wasKnown = track.open < (track.known || 0);
        track.open++;
        if (!grp.length) { phaseLabel = `행동 ${track.open}/4 · ${KIND[e.kind]} (없음)`; render(); await wait(120); if (my !== token) return; continue; }
        phaseLabel = `행동 ${track.open}/4 · ${KIND[e.kind]}${wasKnown ? '' : ' (숨은 칸 공개!)'}`; render(); sfx('flip');
        const bc = $('big-card'); bc.style.backgroundImage = `url('assets/card-${e.kind}.webp')`; bc.innerHTML = `<span>${track.open}. ${KIND[e.kind]}</span>`;
        $('flip').hidden = false; bc.style.animation = 'none'; void bc.offsetWidth; bc.style.animation = '';
        say(`<b>${['첫', '두', '세', '네'][track.open - 1] || track.open} 번째 행동: ${KIND[e.kind]}</b> — 차례 순서대로 모두 실행`);
        await wait(950); $('flip').hidden = true; if (my !== token) return;
        for (const g of grp) { await showAct(g); if (my !== token) return; }
        continue;
      }
      if (e.type === 'score') {
        if (view.unrest) view.unrest.fill(0);
        view.scores = e.scores.slice(); phaseLabel = '결산'; lastProv = []; render(); sfx('score');
        await showScore(e); if (my !== token) return;
        continue;
      }
      if (e.type === 'season') { nextSeason = e; continue; }
      if (e.type === 'kyoto') {
        // 상경: 교토(야마시로) 주인에게 계절 끝 금·승점
        boundary();
        view.gold[e.player] += e.gold; view.scores = e.scores.slice();
        phaseLabel = '상경'; lastProv = [E.CAPITAL]; render();
        await follow(fitTo([E.CAPITAL, ...E.NB[E.CAPITAL]], 170, 14), 300, [E.CAPITAL]);
        flashProv(E.CAPITAL); fx(E.CAPITAL, `⛩ 상경 +${e.pts}점 +${e.gold}금`, 'big'); sfx('tax');
        sayLine(e.player, `${CL[e.player]} · 상경`, `교토를 쥔 가문에 조정의 하사품! <b>승점 +${e.pts} · 금 +${e.gold}</b>`); feedEv(e.player, '⛩', `상경 +${e.pts}점`);
        pushTick(''); drawLedger(); await wait(800); if (my !== token) return;
        continue;
      }
      if (e.type === 'raid') {
        if (e.hold && e.gold) { view.gold[e.player] += e.gold; fx(e.prov, `🛡 외침 격퇴 +${e.gold}금`, 'big'); feedEv(e.player, '🛡', `외침 격퇴 +${e.gold}금`); render(); await wait(500); if (my !== token) return; }
        else if (!e.hold) feedEv(e.player, e.kind === 'wako' ? '🏴‍☠️' : '🔥', `${PN(e.prov)} 외침에 잃음`);
        continue;
      }
      if (e.type === 'upkeep' || e.type === 'uprising') {
        if (e.type === 'upkeep' && e.player === SEATS[0]) { phaseLabel = '겨울 군량'; render(); banner('❄️ 겨울 — 구니 2곳마다 금 1을 군량으로', 1500); say('<b>겨울 군량</b> — 모자라면 구니가 들고일어나요'); await tweenCam(allCam(), 400); await wait(900); if (my !== token) return; }
        await showAct(e); if (my !== token) return;
        continue;
      }
      if (e.type === 'flush') { view.well = Array(E.TOWER_BASE).fill(E.GRAY); say('안개 탑을 비웠어요 · 걸려 있던 큐브는 주인에게'); render(); await wait(700); continue; }
    }
    $('say').hidden = true;
    feedRecap(`${seasonName(pre.round)} 시황`); drawLedger();
    await wait(spectate ? 1600 : 2200); if (my !== token) return;
    view = null; shown = null; lastProv = []; draft = []; phaseLabel = '계획';
    track = game.isOver ? track : { kinds: null, open: 0, live: false };
    busy = false;
    render();
    if (RUN.on) { await runLevelUps(); if (my !== token) return; }
    if (!game.isOver) { await seasonFlow(nextSeason); } else { await wait(500); if (RUN.on) runStageEnd(); else showEnd(); }
  }

  async function showAct(g) {
    boundary();
    const s = view, nm = CL[g.player], p = g.player;
    const tick = () => { pushTick(''); drawLedger(); };
    if (['tax', 'recruit', 'build', 'tea', 'cancel'].includes(g.type)) await follow(fitTo([g.prov, ...E.NB[g.prov]], 170, 14), 300, [g.prov]);
    if (g.type === 'tax') {
      s.gold[p] += g.gain; if (s.unrest) s.unrest[g.prov] = g.unrest || 1; lastProv = [g.prov]; render(); flashProv(g.prov); fx(g.prov, `+${g.gain}금 💰${g.trade ? ' 🤝교역' : ''}`, 'big'); sfx('tax');
      sayLine(p, `${nm} · 징세`, `${PN(g.prov)}의 세곡을 거두어라! <b>금 +${g.gain}</b>${g.trade ? ' · 국경 교역 +1 포함' : ''}`); feedEv(p, g.trade ? '🤝' : '💰', `징세 +${g.gain}${g.trade ? '(교역)' : ''}`); tick(); await wait(700); return;
    }
    if (g.type === 'recruit') {
      s.troops[g.prov] += g.n; s.reserve[p] -= g.n; lastProv = [g.prov]; render(); flashProv(g.prov); fx(g.prov, `+${g.n}병 🛡`, 'big'); sfx('recruit');
      sayLine(p, `${nm} · 징병`, `${PN(g.prov)}에 병사 <b>${g.n}명</b>이 모였다!`); feedEv(p, '🛡️', `징병 +${g.n}`); tick(); await wait(700); return;
    }
    if (g.type === 'build') {
      s.castle[g.prov] = true; s.gold[p] -= (g.cost || E.BUILD_COST); lastProv = [g.prov]; render(); flashProv(g.prov); fx(g.prov, '🏯 축성!', 'big'); sfx('build');
      sayLine(p, `${nm} · 축성`, `${PN(g.prov)}에 성을 쌓아라! <b>금 −${g.cost || E.BUILD_COST}</b>`); feedEv(p, '🏯', '축성'); tick(); await wait(900); return;
    }
    if (g.type === 'tea') {
      s.gold[p] -= g.cost; s.scores = g.scores.slice(); lastProv = [g.prov]; render(); flashProv(g.prov); fx(g.prov, `🍵 다회 +${g.pts}점`, 'big'); sfx('score');
      sayLine(p, `${nm} · 다회`, `${PN(g.prov)} 성에서 다회를 열어 이름을 떨쳤다! <b>금 −${g.cost} · 승점 +${g.pts}</b>`); feedEv(p, '🍵', `다회 +${g.pts}점`); tick(); await wait(900); return;
    }
    if (g.type === 'cancel') {
      const why = g.kind === 'build' ? (s.castle[g.prov] ? `다회에 쓸 금 ${E.TEA_COST}이 모자람` : '금이 모자라거나 이미 성') : g.kind === 'march' ? (g.via !== undefined && s.owner[g.via] !== p ? `거쳐 갈 ${J(PN(g.via), '을/를')} 잃음` : '구니를 잃었거나 병력 1') : g.kind === 'recruit' ? '남은 병력 없음' : '구니를 잃음';
      lastProv = [g.prov]; render(); fx(g.prov, '✕ 무산', 'cancel big');
      sayLine(p, `${nm} · ${KIND[g.kind]} 무산`, `${PN(g.prov)}… ${why}`); feedEv(p, '✕', `${KIND[g.kind]} 무산`); await wait(800); return;
    }
    if (g.type === 'move') {
      const path = g.via !== undefined ? [g.from, g.via, g.to] : [g.from, g.to];
      await follow(fitTo(path, 130, 20), 350, path);
      sayLine(p, `${nm} · 진군`, `${PN(g.from)}의 군세 <b>${g.n}</b>, ${g.via !== undefined ? `${J(PN(g.via), '을/를')} 거쳐 ` : ''}${J(PN(g.to), '으로/로')} 이동!`); sfx('march');
      s.troops[g.from] -= g.n; lastProv = path; render();
      await marchAnim(p, g.from, g.to, g.n, g.via);
      s.troops[g.to] += g.n; render(); flashProv(g.to); feedEv(p, '⚑', '이동'); tick(); await wait(300); return;
    }
    if (g.type === 'uprising') { await showUprising(g); tick(); return; }
    if (g.type === 'upkeep') {
      s.gold[p] -= g.paid; const h = s.owner.indexOf(p); render();
      if (h >= 0) fx(h, g.short ? `군량 −${g.paid}금 · ${g.short} 부족!` : `군량 −${g.paid}금`, g.short ? 'cancel big' : '');
      if (g.short) { sayLine(p, `${nm} · 군량 부족`, `겨울 군량 금 <b>${g.need}</b> 중 <b>${g.short}</b>이 모자라 구니 ${g.short}곳이 들고일어난다!`); feedEv(p, '❄️', `군량 ${g.short} 부족`); await wait(900); }
      else { feedEv(p, '❄️', `군량 −${g.paid}`); await wait(260); }
      tick(); return;
    }
    if (g.type === 'battle') { await showBattle(g); feedEv(p, g.win ? '⚔️' : '🛡️', g.win ? `${PN(g.to)} 점령` : `${PN(g.to)} 패배`); tick(); }
  }

  // 농민 봉기: 안개 탑에서 구니 병력 vs 봉기군(회색)
  async function showUprising(e) {
    const my = token, s = view, p = e.player, G = E.GRAY;
    const cube = (c) => `<i class="cube c${c}"></i>`;
    if ((e.cause === 'wako' || e.cause === 'ikki') && !tipSeen('raid')) { await tipOnce('raid'); if (my !== token) return; }
    await follow(fitTo([e.prov, ...E.NB[e.prov]], 150, 16), 300, [e.prov]);
    lastProv = [e.prov]; render(); flashProv(e.prov); sfx('battle');
    const RAID = { wako: ['🏴‍☠️ 왜구 습격!', '바다 건너 왜구가 상륙했다!', '왜구', '습격'], ikki: ['🔥 잇키 진격!', '이웃 중립 땅의 잇키 무리가 쳐들어왔다!', '잇키군', '진격'] }[e.cause];
    if (RAID) sayLine(p, `${CL[p]} · ${RAID[0]}`, `${PN(e.prov)}에 ${RAID[1]} ${RAID[2]} <b>${e.rebels}</b> · 막으면 금 +1`);
    else sayLine(p, `${CL[p]} · 농민 봉기!`, `${PN(e.prov)}에서 ${e.cause === 'winter' ? '굶주린 백성이' : '거듭된 징세에 백성이'} 들고일어났다! 봉기군 <b>${e.rebels}</b>`);
    $('tw-title').innerHTML = `${PN(e.prov)} ${RAID ? RAID[3] : '봉기'}`;
    $('tw-att').innerHTML = `<b style="color:#cfc6b4">${RAID ? RAID[2] : '봉기군'}</b><div class="cubes">${cube(G).repeat(e.rebels)}</div><span>${RAID ? '외침' : e.cause === 'winter' ? '군량 부족' : '재징세'} ${e.rebels}</span>`;
    $('tw-def').innerHTML = `<b class="c${p}" style="color:var(--c)">${CL[p]}${e.drawn.bonus ? ' 🏯' : ''}</b><div class="cubes">${cube(p).repeat(e.m)}</div><span>수비 ${e.m}${e.drawn.bonus ? ' · 성 +2' : ''}</span>`;
    const inside = (w) => { $('tw-inside').innerHTML = w.map((c) => cube(c)).join(''); };
    inside(s.well); $('tw-tray').innerHTML = ''; $('tw-result').innerHTML = `탑 속에 이미 <b>${s.well.length}</b>개`;
    $('tower').hidden = false;
    await wait(500); if (my !== token) return;
    sfx('tower-in');
    const drop = $('tw-drop'), ins = [...Array(e.m).fill(p), ...Array(e.rebels).fill(G)];
    for (const c of ins) { const d = document.createElement('i'); d.className = `cube c${c}`; drop.appendChild(d); setTimeout(() => d.remove(), 600); await wait(70); if (my !== token) return; }
    inside(s.well.concat(ins)); await wait(450); if (my !== token) return;
    sfx('tower-out');
    for (const c of e.drawn.cubes) { $('tw-tray').insertAdjacentHTML('beforeend', cube(c)); await wait(100); if (my !== token) return; }
    s.well = multisetRemove(s.well.concat(ins), e.drawn.cubes); inside(s.well);
    $('tw-result').innerHTML = `${CL[p]} <b>${e.drawn.Dtok + e.drawn.bonus}</b> : <b>${e.drawn.R}</b> 봉기군 → ` +
      (e.hold ? `<b>진압!</b> ${e.survivors}명 남음` : `<b>${PN(e.prov)} 잃음</b>${e.castleLost ? ' · 성 무너짐' : ''}`);
    sfx(p === ME ? (e.hold ? 'win-battle' : 'lose-battle') : 'battle');
    if (e.hold) s.troops[e.prov] = e.survivors;
    else { s.owner[e.prov] = null; s.castle[e.prov] = false; s.troops[e.prov] = e.survivors; if (s.unrest) s.unrest[e.prov] = 0; }
    render(); await wait(1500); $('tower').hidden = true;
    fx(e.prov, e.hold ? '진압' : '봉기 성공', 'big');
    feedEv(p, '🔥', e.hold ? `${PN(e.prov)} 진압` : `${PN(e.prov)} 잃음`);
    await wait(300);
  }

  async function showBattle(e) {
    const my = token, s = view;
    const dc = e.defender === null ? E.GRAY : e.defender, dn = e.defender === null ? '낭인' : CL[e.defender];
    const path = e.via !== undefined ? [e.from, e.via, e.to] : [e.from, e.to];
    await follow(fitTo(path, 130, 20), 350, path);
    s.troops[e.from] -= e.n; lastProv = path; render(); sfx('march');
    sayLine(e.player, `${CL[e.player]} · ${e.via !== undefined ? '강행군 공격' : '공격'}`, `${e.via !== undefined ? `${J(PN(e.via), '을/를')} 거쳐 ` : ''}${J(PN(e.to), '을/를')} 쳐라! <b>${e.n}</b> 대 ${dn} <b>${e.m}</b>${e.drawn.bonus ? ' (성 +2)' : ''}`);
    await marchAnim(e.player, e.from, e.to, e.n, e.via); if (my !== token) return;
    clashAt(e.to); sfx('battle'); await wait(500); if (my !== token) return;
    const cube = (c) => `<i class="cube c${c === 'x' ? E.GRAY : c}"></i>`;
    $('tw-title').innerHTML = `${PN(e.to)} 전투`;
    $('tw-att').innerHTML = `<b class="c${e.player}" style="color:var(--c)">${CL[e.player]}</b><div class="cubes">${cube(e.player).repeat(e.n)}</div><span>공격 ${e.n}</span>`;
    $('tw-def').innerHTML = `<b style="color:${dc === E.GRAY ? '#cfc6b4' : `var(--c${dc})`}">${dn}${e.drawn.bonus ? ' 🏯' : ''}</b><div class="cubes">${cube(dc).repeat(e.m)}</div><span>방어 ${e.m}${e.drawn.bonus ? ' · 성 +2' : ''}</span>`;
    const inside = (w) => { $('tw-inside').innerHTML = w.map((c) => cube(c)).join(''); };
    inside(s.well);
    $('tw-tray').innerHTML = ''; $('tw-result').innerHTML = `탑 속에 이미 <b>${s.well.length}</b>개가 걸려 있어요`;
    $('tower').hidden = false;
    await wait(600); if (my !== token) return;
    // 넣기
    sfx('tower-in');
    const drop = $('tw-drop'), ins = [...Array(e.n).fill(e.player), ...Array(e.m).fill(dc)];
    for (const c of ins) { const d = document.createElement('i'); d.className = `cube c${c}`; drop.appendChild(d); setTimeout(() => d.remove(), 600); await wait(70); if (my !== token) return; }
    const tower = document.querySelector('.tw-tower'); tower.classList.add('shake');
    inside(s.well.concat(ins));
    await wait(650); tower.classList.remove('shake'); if (my !== token) return;
    // 쏟아지기
    sfx('tower-out');
    const cubes = e.drawn.cubes || [];
    for (const c of cubes) { $('tw-tray').insertAdjacentHTML('beforeend', `<i class="cube c${c}"></i>`); await wait(110); if (my !== token) return; }
    s.well = multisetRemove(s.well.concat(ins), cubes);
    inside(s.well);
    const D = e.drawn.Dtok + e.drawn.bonus, others = cubes.length - e.drawn.A - e.drawn.Dtok;
    $('tw-result').innerHTML = `${CL[e.player]} <b>${e.drawn.A}${e.drawn.atk ? '+1⚔' : ''}</b> : <b>${D}</b> ${dn}${e.drawn.bonus ? '(성+2)' : ''} → ` +
      (e.win ? `<b>${CL[e.player]} 점령!</b> ${e.survivors}명 남음` : `<b>${dn} 방어!</b> ${e.survivors}명 남음`) +
      `<br><small>${others > 0 ? `다른 색 ${others}개는 주인에게 · ` : ''}탑에 걸려 남은 큐브 ${s.well.length}개</small>`;
    const mine = e.player === ME || e.defender === ME, good = (e.player === ME && e.win) || (e.defender === ME && !e.win);
    sfx(mine ? (good ? 'win-battle' : 'lose-battle') : 'battle');
    if (e.win) s.owner[e.to] = e.player;
    s.troops[e.to] = e.survivors;
    render();
    await wait(1700);
    $('tower').hidden = true;
    flashProv(e.to);
    sayLine(e.win ? e.player : (e.defender === null ? e.player : e.defender), e.win ? `${CL[e.player]} · 점령!` : `${dn} · 방어 성공`,
      e.win ? `${J(PN(e.to), '을/를')} 손에 넣었다! 남은 병력 <b>${e.survivors}</b>` : `${J(PN(e.to), '을/를')} 지켜 냈다. ${CL[e.player]}의 공격 실패`);
    fx(e.to, e.win ? '점령!' : '격퇴', 'big');
    await wait(600);
  }

  // 지도 위에 지방별 1위를 먼저 보여 준다(지방 중심에 가까운 구니에 표지)
  async function showRegionWinners(e) {
    const my = token;
    await tweenCam(allCam(), 400); if (my !== token) return;
    for (const r of e.regions) {
      const ids = E.PROV.map((pv, i) => (pv.region === r.region ? i : -1)).filter((i) => i >= 0);
      const cx = ids.reduce((a, i) => a + E.PROV[i].x, 0) / ids.length, cy = ids.reduce((a, i) => a + E.PROV[i].y, 0) / ids.length;
      const mid = ids.slice().sort((a, b) => Math.hypot(E.PROV[a].x - cx, E.PROV[a].y - cy) - Math.hypot(E.PROV[b].x - cx, E.PROV[b].y - cy))[0];
      ids.forEach((i) => flashProv(i));
      fx(mid, r.tops.length ? `${E.REGIONS[r.region]} ${r.tops.map((p) => CL[p]).join('·')} +${r.bonus}` : `${E.REGIONS[r.region]} —`, 'big');
      await wait(380); if (my !== token) return;
    }
    await wait(700);
  }

  // 비밀 목표 글
  const goalDef = (g) => E.GOALS.find((x) => x.id === g.id) || { icon: '🎯', name: g.id, text: '' };
  const goalIcon = (g) => goalDef(g).icon;
  const goalName = (g) => (g.id === 'region' ? `${E.REGIONS[g.region]} 평정` : goalDef(g).name);
  const goalDesc = (g) => (g.id === 'region' ? `결산 때 ${E.REGIONS[g.region]} 지방 단독 1등` : goalDef(g).text);
  async function showScore(e) {
    await showRegionWinners(e);
    const s = view;
    const rows = e.regions.map((r) => {
      const c = SEATS.map(() => 0); E.PROV.forEach((pv, i) => { if (pv.region === r.region && s.owner[i] !== null) c[s.owner[i]]++; });
      const n = E.PROV.filter((pv) => pv.region === r.region).length;
      const bars = c.map((v, p) => (v ? `<i class="c${p}" style="width:${(v / n) * 100}%"></i>` : '')).join('');
      const win = r.tops.length ? r.tops.map((p) => `<span class="c${p}" style="color:var(--c)">${CL[p]}</span>`).join('·') + ` +${r.bonus}` : '—';
      return `<div class="sc-row"><span class="rg">${E.REGIONS[r.region]}</span><div class="sc-bars">${bars}</div><span class="sc-win">${win}</span></div>`;
    }).join('');
    const fame = e.fame && e.fame.some((v) => v > 0) ? `<div class="sc-row"><span class="rg">명망</span><span class="sc-win" style="flex:1;text-align:left">${SEATS.filter((p) => e.fame[p] > 0).map((p) => `<span class="c${p}" style="color:var(--c)">${CL[p]}</span> +${e.fame[p]}`).join(' · ')}</span></div>` : '';
    const goals = e.goals ? `<div class="sc-row sc-goals"><span class="rg">비밀 목표</span><span class="sc-win" style="flex:1;text-align:left">${SEATS.filter((p) => e.goals[p]).map((p) => `<span class="c${p}${e.goals[p].ok ? ' ok' : ' no'}" title="${goalDesc(e.goals[p])}"><b style="color:var(--c)">${CL[p]}</b> ${goalIcon(e.goals[p])}${goalName(e.goals[p])} ${e.goals[p].ok ? `✓+${E.GOAL_PTS}` : '✗'}</span>`).join(' · ')}</span></div>` : '';
    const tot = SEATS.map((p) => `<div class="c${p}">${CL[p]}<b>${e.scores[p]}</b><em>+${e.gain[p]}</em></div>`).join('');
    $('score-title').textContent = `${yearOf(e.round)}년 결산${game.years > 2 ? ` (${game.years}년 중)` : ''}`;
    $('score-body').innerHTML = `<p class="lead" style="margin:0 0 6px;font-size:11px">구니 1점 · 성 1점 · 지방 1위 +3(동률 +1)${fame ? ' · 명망(불리한 자리 보정)' : ''}${goals ? ` · 비밀 목표 +${E.GOAL_PTS}` : ''}</p>${rows}${fame}${goals}<div class="sc-tot">${tot}</div>`;
    $('score-modal').hidden = false;
    return new Promise((res) => {
      const my = token;
      const done = () => { $('score-modal').hidden = true; $('score-ok').removeEventListener('click', done); res(); };
      $('score-ok').addEventListener('click', done);
      if (spectate || practice === 'auto') wait(2600).then(() => { if (my === token && !$('score-modal').hidden) done(); });
    });
  }

  function showEnd() {
    const w = game.winners, st = game.stats || {}, n = SEATS.length;
    const rank = SEATS.slice().sort((a, b) => game.scores[b] - game.scores[a] || a - b);
    const top = Math.max(1, ...SEATS.map((p) => game.scores[p]));
    const castles = (p) => game.castle.filter((c, i) => c && game.owner[i] === p).length;
    const v = (k, p) => (st[k] ? st[k][p] : 0);
    $('end-mon').innerHTML = w.map((p) => `<span class="end-hero c${p}"><img class="pt" src="assets/${FACE[p]}.webp" alt="${CL[p]}"><img class="mn" src="assets/mon-${FACE[p]}.webp" alt=""></span>`).join('');
    $('end-kicker').textContent = `${game.years}년 · ${n}가문 천하 쟁탈 끝`;
    $('end-title').textContent = spectate ? `${w.map((p) => CL[p]).join('·')}의 천하` : w.includes(ME) ? (w.length > 1 ? '⚑ 공동 천하!' : `⚑ 천하통일 — ${CL[ME]}!`) : `${w.map((p) => CL[p]).join('·')}의 승리`;
    const second = rank.find((p) => !w.includes(p));
    const gap = second === undefined ? 0 : game.scores[w[0]] - game.scores[second];
    let sub = w.length > 1 ? `${w.length}가문이 ${game.scores[w[0]]}점으로 나란히 섰어요` : second === undefined ? '' : gap <= 2 ? `${CL[second]}에 ${gap}점 차, 아슬아슬한 승부` : gap >= 10 ? `${CL[second]}보다 ${gap}점 앞선 압승` : `${CL[second]}보다 ${gap}점 앞섰어요`;
    if (!spectate && !w.includes(ME)) sub += ` · ${CL[ME]}는 ${rank.indexOf(ME) + 1}위`;
    $('end-sub').textContent = sub;
    $('end-score').innerHTML = rank.map((p, r) => `<div class="er c${p}${p === ME && !spectate ? ' me' : ''}${w.includes(p) ? ' win' : ''}" style="--d:${r * 0.12}s">` +
      `<b class="rk">${w.includes(p) ? '⚑' : r + 1}</b><img src="assets/${FACE[p]}.webp" alt="">` +
      `<div class="bd"><div class="hd"><span class="nm">${CL[p]}${p === ME && !spectate ? ' (나)' : ''}</span><b class="sc" data-v="${game.scores[p]}">0</b><small>점</small></div>` +
      `<div class="bar"><i style="width:${(100 * game.scores[p] / top).toFixed(1)}%"></i></div>` +
      `<div class="ft">구니 ${game.provCount(p)} · 성 ${castles(p)} · 전투 ${v('win', p)}승 ${v('loss', p)}패${v('kyoto', p) ? ` · 상경 ${v('kyoto', p)}` : ''}${fameSum(p) ? ` · 명망 ${fameSum(p)}` : ''}</div></div></div>`).join('');
    $('end-chart').innerHTML = endChart(st.years || []);
    $('end-awards').innerHTML = endAwards(st);
    $('end-epic').innerHTML = endEpic(st.epic);
    $('end-reopen').hidden = true;
    if (!practice) $('end-modal').hidden = false;
    countUp();
    sfx(spectate ? 'win' : w.includes(ME) ? 'win' : 'defeat');
  }
  function fameSum(p) { let t = 0; if (game.fameAt) for (let y = 1; y <= game.years; y++) t += game.fameAt(p, y); return t; }
  function countUp() {
    const els = [...document.querySelectorAll('#end-score .sc')], t0 = performance.now(), dur = 1100;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); els.forEach((el) => { el.textContent = Math.round(+el.dataset.v * e); }); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  // 해마다 점수 흐름(겨울 결산 기준)
  function endChart(years) {
    if (years.length < 2) return '';
    const W = 320, H = 120, L = 22, R = 8, T = 8, B = 18, rows = [Array(SEATS.length).fill(0), ...years];
    const max = Math.max(1, ...rows.flat()), x = (k) => L + (W - L - R) * k / (rows.length - 1), y = (v) => T + (H - T - B) * (1 - v / max);
    const grid = [0, 0.5, 1].map((f) => `<line x1="${L}" x2="${W - R}" y1="${y(max * f)}" y2="${y(max * f)}"/><text x="${L - 4}" y="${y(max * f) + 3}" text-anchor="end">${Math.round(max * f)}</text>`).join('');
    const step = Math.ceil((rows.length - 1) / 10);
    const xl = rows.map((_, k) => (k && (k % step === 0 || k === rows.length - 1) ? `<text x="${x(k)}" y="${H - 4}" text-anchor="middle">${k}년</text>` : '')).join('');
    const lines = SEATS.map((p) => `<polyline class="c${p}${game.winners.includes(p) ? ' win' : ''}" points="${rows.map((r, k) => `${x(k).toFixed(1)},${y(r[p]).toFixed(1)}`).join(' ')}"/>`).join('');
    return `<h3>해마다 점수</h3><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="해마다 가문별 점수 흐름"><g class="gr">${grid}${xl}</g>${lines}</svg>`;
  }
  function endAwards(st) {
    const A = [
      ['⚔️', '백전백승', 'win', (v) => `전투 ${v}승`],
      ['🗺️', '최대 판도', 'peak', (v) => `한때 구니 ${v}곳`],
      ['⛩️', '교토의 주인', 'kyoto', (v) => `${v}계절 상경`],
      ['🛡️', '철벽 수비', 'held', (v) => `침공 ${v}번 막음`],
      ['🏯', '축성가', 'built', (v) => `성 ${v}채 쌓음`],
      ['🪙', '거상', 'taxGold', (v) => `세금 ${v}금`],
      ['🔥', '민심 진압', 'quell', (v) => `봉기 ${v}번 진압`],
    ];
    const out = [];
    for (const [ic, name, k, fmt] of A) {
      const arr = st[k]; if (!arr) continue;
      const best = Math.max(...SEATS.map((p) => arr[p])); if (best <= 0) continue;
      const who = SEATS.filter((p) => arr[p] === best); if (who.length > 2) continue;
      out.push(`<div class="aw"><span class="ic">${ic}</span><b>${name}</b><span class="who">${who.map((p) => `<i class="c${p}">${CL[p]}</i>`).join(' · ')}</span><small>${fmt(best)}</small></div>`);
      if (out.length >= 4) break;
    }
    return out.length ? `<h3>칭호</h3><div class="aws">${out.join('')}</div>` : '';
  }
  function endEpic(e) {
    if (!e) return '';
    const yr = yearOf(e.round), ss = SEASON[(e.round - 1) % 3];
    return `<h3>최대의 격전</h3><p class="epic">${yr}년 ${ss}, <b class="c${e.player}">${CL[e.player]}</b> ${e.n}명이 <b class="c${e.defender}">${CL[e.defender]}</b> ${e.m}명이 지키던 <b>${PN(e.to)}</b>에 쳐들어가 ${e.win ? '빼앗았어요' : '물러났어요'}.</p>`;
  }
  // 전체 전장 보기: 결과 창을 닫고 지도를 전국이 다 보이게 줄인 뒤, 가리는 안내 창을 치운다.
  $('end-map').addEventListener('click', () => {
    $('end-modal').hidden = true; $('end-reopen').hidden = false;
    ['court', 'flip', 'tower', 'banner', 'toast', 'score-modal'].forEach((id) => { if ($(id)) $(id).hidden = true; });
    lastProv = []; render(); tweenCam(allCam(), 500);
  });
  $('end-reopen').addEventListener('click', () => { $('end-reopen').hidden = true; $('end-modal').hidden = false; });

  // ---------- 관전 ----------
  async function runSpectate() {
    const my = token;
    if (!spectate || !game || game.isOver || busy) return;
    busy = true;
    await aiPlans(my);
  }
  document.querySelectorAll('#spec-bar [data-speed]').forEach((b) => b.addEventListener('click', () => {
    speed = +b.dataset.speed; summaryCam = false; document.querySelectorAll('#spec-bar [data-speed]').forEach((x) => x.classList.toggle('on', x === b)); showSpeed();
  }));
  // 상단 진행 속도 버튼: ×1 → ×1.5 → ×2 → ×3 (기억함)
  function showSpeed() { const b = $('speed-btn'); if (b) { b.textContent = '×' + speed; b.setAttribute('aria-label', '진행 속도 ×' + speed); } }
  $('speed-btn').addEventListener('click', () => {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] || 1; userSpeed = speed; summaryCam = false;
    try { localStorage.setItem('shogun-speed', String(speed)); } catch (e) { /* 저장소 없음 */ }
    document.querySelectorAll('#spec-bar [data-speed]').forEach((x) => x.classList.toggle('on', +x.dataset.speed === speed));
    showSpeed();
  });
  showSpeed();
  $('spec-pause').addEventListener('click', () => { paused = !paused; stepping = false; $('spec-pause').textContent = paused ? '계속' : '일시정지'; $('spec-step').disabled = !paused; });
  $('spec-step').addEventListener('click', () => { if (paused) stepping = true; });

  // ---------- 시작 ----------
  function reset() {
    homeResolve = null;
    bidResolve = null; pickResolve = null; $('court').hidden = true;
    hist = []; seasonStart = 0; $('say').hidden = true; $('detail-modal').hidden = true; $('feed').innerHTML = ''; $('lg-title').textContent = '세력 저울';
    document.querySelectorAll('#ledger .bal').forEach((b) => { b.innerHTML = ''; });
    RUN.on = false; RUN.chooser = null; RUN.reopen = false; $('run-bar').hidden = true; ['pick-modal', 'stage-modal', 'hold-modal', 'route-modal'].forEach((id) => { $(id).hidden = true; });
    token++; busy = false; sel = null; selCard = null; march = null; draft = []; view = null; shown = null; track = { kinds: null, open: 0, live: false };
    lastProv = []; practice = false; spectate = false; speed = userSpeed; paused = false; stepping = false; phaseLabel = '계획';
    $('tower').hidden = true; $('flip').hidden = true; $('toast').hidden = true; $('banner').hidden = true; $('score-modal').hidden = true;
    $('spec-pause').textContent = '일시정지'; $('spec-step').disabled = true;
    document.querySelectorAll('#spec-bar [data-speed]').forEach((x) => x.classList.toggle('on', +x.dataset.speed === speed)); showSpeed();
  }
  function newGame(weights, watch) {
    reset();
    aiWeights = weights || null;
    spectate = !!watch; $('end-reopen').hidden = true;
    game = new E.DaimyoGame({ seed: (Math.random() * 2 ** 32) >>> 0, ...setupOpts(), years: watch ? setupState.years : 2 });
    syncClans(game);
    $('start-modal').hidden = true; $('end-modal').hidden = true;
    pushTick('시작'); drawLedger();
    render();
    Object.assign(cam, homeCam()); applyCam();
    if (spectate || game.phase === 'home') { Object.assign(cam, allCam()); applyCam(); }
    if (!spectate && game.powers) { const pw = E.CLAN_POOL[game.clans[ME]].power; banner(`${CL[ME]} 가문 능력 「${pw.name}」<br><small>${pw.text}</small>`, 2600); }
    if (game.phase === 'home') homeFlow().then((sev) => { if (sev) seasonFlow(sev); });
    else seasonFlow(game.seasonLog.find((e) => e.type === 'season'));
  }

  // ---------- 시작 설정: 인원·배치·내 가문 ----------
  const setupState = { n: 4, mode: 'shuffle', clan: 0, years: 2 };
  function setupOpts() {
    const { n, mode, clan } = setupState, hist = E.HISTORIC[n].clans;
    const others = hist.filter((c) => c !== clan);
    if (others.length === n) others.pop(); // 고른 가문이 역사 배치 밖(거점 고르기)이면 마지막 가문을 뺀다
    return { players: n, clans: [clan, ...others], draft: mode === 'draft', layout: mode === 'shuffle' || mode === 'border' ? mode : 'hist', raids: true, powers: true, tea: true, goals: true };
  }
  // 관전 길이(2·5·10년)는 AI끼리 관전할 때만 쓴다. 직접 두는 판은 늘 2년.
  function renderSetup() {
    const { n, mode } = setupState, hist = E.HISTORIC[n].clans;
    document.querySelectorAll('#seg-n button').forEach((b) => b.classList.toggle('on', +b.dataset.n === n));
    document.querySelectorAll('#seg-mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    $('clan-pick').innerHTML = E.CLAN_POOL.map((c, k) => {
      // 역사 배치 밖 가문도 고를 수 있다: 남는 역사 자리(본거지)를 받는다.
      return `<button type="button" data-c="${k}" style="--cc:${CLAN_COLOR[k]}" class="${setupState.clan === k ? 'on' : ''}" aria-pressed="${setupState.clan === k}">` +
        `<img src="assets/${c.face}.webp" alt="">${c.name}</button>`;
    }).join('');
    const rivals = setupOpts().clans.slice(1).map((c) => E.CLAN_POOL[c].name).join('·');
    const hk = hist.indexOf(setupState.clan), slot = hk >= 0 ? hk : hist.findIndex((c) => !setupOpts().clans.includes(c));
    const where = mode === 'hist' && slot >= 0 ? `(${E.HISTORIC[n].home[slot].join('·')})` : '';
    $('sg-note').innerHTML = (mode === 'draft' ? '지그재그로 구니 3곳씩 직접 골라 시작해요. ' : mode === 'shuffle' ? '역사 본거지 중 한 곳을 무작위로 받아요(판마다 다른 곳). ' : mode === 'border' ? '모든 가문이 국경을 맞댄 무작위 거점에서 시작해요. 첫 계절부터 이웃과 부딪혀요. ' : `${hk >= 0 ? '역사 속 본거지' : '빈 역사 자리'}${where}에서 시작해요. `) + `상대: ${rivals}`;
    const f2 = mode === 'hist' && slot >= 0 && E.HISTORIC[n].fame2 ? E.HISTORIC[n].fame2[slot] : 0;
    if (f2) $('sg-note').innerHTML += ` · 불리한 자리라 마지막 결산에 <b>명망 +${f2}</b>`;
    { const pw = E.CLAN_POOL[setupState.clan].power; if (pw) $('sg-note').innerHTML += `<br>가문 능력 <b>「${pw.name}」</b> ${pw.text}`; }
    $('sg-years-note').textContent = setupState.years > 2 ? `${setupState.years}년 관전엔 지리상 불리한 가문에 결산마다 명망 점수가 붙어요(해가 갈수록 커짐). 2년 판은 마지막 결산에 한 번.` : '';
    document.querySelectorAll('#seg-years button').forEach((b) => b.classList.toggle('on', +b.dataset.y === setupState.years));
    $('watch-btn').textContent = `👁 AI끼리 관전하기 (${setupState.years}년)`;
    $('start-btn').textContent = `⚔ 자유 대전 시작 (${E.CLAN_POOL[setupState.clan].name} 가문)`;
  }
  $('seg-n').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { setupState.n = +b.dataset.n; renderSetup(); } });
  $('seg-mode').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { setupState.mode = b.dataset.mode; renderSetup(); } });
  $('seg-years').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { setupState.years = +b.dataset.y; renderSetup(); } });
  $('clan-pick').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) { setupState.clan = +b.dataset.c; renderSetup(); } });
  renderSetup();

  // ---------- AI 성향 벤치마크(전략 연구소 탭) ----------
  // 규칙·배치를 바꾼 뒤 공격형·내정형·수비형 중 한 성향만 너무 센지, 가문(자리)별 승률이 고른지 볼 때 쓴다.
  let benchRun = null;
  function benchTab(pane) {
    if (pane.dataset.ready) return;
    pane.dataset.ready = '1';
    pane.innerHTML = `<p class="sl-lead">기본·공격형·내정형·수비형 AI 넷이 자리를 돌려 가며 같은 판을 여러 번 둬요. <b>규칙이나 시작 배치를 바꾼 뒤</b> 한 성향만 너무 세지 않은지, 가문마다 승률이 고른지 확인할 때 써요. 평소 대국엔 필요 없어요.</p>
      <p class="sl-rule" data-k="bset"></p>
      <div class="sl-seg" data-k="bn"><button type="button" data-g="50">50판<small>빠름</small></button><button type="button" data-g="100" class="on">100판<small>보통</small></button><button type="button" data-g="300">300판<small>정확</small></button></div>
      <button type="button" class="sl-go" data-k="bgo">비교 시작</button>
      <div class="bench-bar"><i data-k="bprog"></i></div><p class="sl-note" data-k="btext"></p>
      <div data-k="bbody"></div>`;
    let N = 100;
    const q = (k) => pane.querySelector(`[data-k="${k}"]`);
    const desc = () => { const o = setupOpts(); return `설정: ${o.players}인 · ${o.draft ? '거점 고르기' : { shuffle: '흩어진 배치', border: '맞붙은 배치', hist: '역사 배치' }[o.layout]} · 2년 (시작 창에서 바꿔요)`; };
    q('bset').textContent = desc();
    pane._refresh = () => { q('bset').textContent = desc(); };
    q('bn').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || benchRun) return; N = +b.dataset.g; q('bn').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); });
    q('bgo').addEventListener('click', async () => {
      if (!window.ShogunBench) return;
      if (benchRun) { benchRun.cancel(); return; }
      const o = setupOpts();
      q('bbody').innerHTML = ''; q('bprog').style.width = '0%'; q('bgo').textContent = '중지';
      benchRun = window.ShogunBench.run({ games: N, ...o }, (i, n) => { q('bprog').style.width = `${(i / n) * 100}%`; q('btext').textContent = `${i}/${n}판`; });
      const r = await benchRun; benchRun = null; q('bgo').textContent = '비교 시작';
      if (!r) { q('btext').textContent = '중지했어요'; return; }
      const pct = (x) => `${(x * 100).toFixed(1)}%`;
      const rows = r.personas.filter((p) => p.seats).sort((a, b) => b.win / b.seats - a.win / a.seats).map((p) => {
        const w = p.win / p.seats;
        return `<tr><th>${p.name}</th><td><span class="bm"><i style="width:${Math.min(100, w * 100 * 2)}%"></i></span>${pct(w)}</td><td>${(p.score / p.seats).toFixed(1)}</td><td>${(p.lost / p.seats).toFixed(2)}</td><td>${(p.short / p.seats).toFixed(2)}</td></tr>`;
      }).join('');
      const cl = Object.entries(r.clans).map(([k, v]) => `${k} ${pct(v.win / v.seats)}`).join(' · ');
      q('btext').textContent = `${r.games}판 · ${(r.ms / 1000).toFixed(1)}초 · 같은 설정이면 결과가 늘 같아요(고정 시드)`;
      q('bbody').innerHTML = `<table class="bench"><thead><tr><th>성향</th><th>승률(공동승 나눔)</th><th>평균 점수</th><th>봉기로 잃은 구니</th><th>군량 부족</th></tr></thead><tbody>${rows}</tbody></table>` +
        `<p class="sl-note">공평하면 승률 ${pct(1 / r.players)} · 가문별 승률: ${cl}</p>`;
    });
  }

  // 거점 고르기(지그재그 3바퀴). 끝나면 첫 계절 사건 이벤트를 돌려준다.
  async function homeFlow() {
    const my = token;
    busy = true; phaseLabel = '거점 고르기'; render();
    banner('🏯 거점 고르기 — 차례대로 구니 3곳씩', 1500);
    await wait(900); if (my !== token) return null;
    while (game.phase === 'home') {
      boundary();
      const p = game.current, k = game.provCount(p);
      let prov;
      if (p === ME && !spectate) {
        busy = false; render();
        flashStatus(`<b>${CL[ME]}</b> 차례 (${k + 1}/3) · ${k === 0 ? '<b>본거지</b>: 다른 가문과 붙지 않은 빛나는 구니를 고르세요' : '내 구니 옆 빛나는 구니를 고르세요'}`);
        prov = await new Promise((r) => { homeResolve = r; render(); });
        if (my !== token) return null;
        busy = true;
      } else {
        render(); flashStatus(`<b>${J(CL[p], '이/가')}</b> 거점을 고르는 중… (${k + 1}/3)`);
        await wait(spectate ? 450 : 650); if (my !== token) return null;
        prov = aiChoose(game).prov;
      }
      const ev = game.play({ type: 'home', prov });
      sfx('order'); lastProv = [prov]; fx(prov, k === 0 ? '본거지' : '+구니', k === 0 ? 'big' : '');
      render(); await wait(320); if (my !== token) return null;
      const sev = ev.find((e) => e.type === 'season');
      if (sev) { lastProv = []; hist = []; pushTick('시작'); drawLedger(); render(); if (!spectate) await tweenCam(homeCam(), 500); return sev; }
    }
    return null;
  }

  const setup = window.StrategyLabUI ? window.StrategyLabUI.mountSetup({
    container: $('setup-extra'), game: 'shogun', gameName: '쇼군', variantDefs: [],
    extraTabs: [{ id: 'bench', label: '성향 비교', onShow: (pane) => { benchTab(pane); if (pane._refresh) pane._refresh(); } }],
    onPlayWith: (w) => newGame(w),
  }) : null;
  const start = (watch) => { if (setup) setup.getWeights().then((w) => newGame(w, watch)); else newGame(null, watch); };
  $('start-btn').addEventListener('click', () => start(false));
  $('watch-btn').addEventListener('click', () => start(true));
  $('again-btn').addEventListener('click', () => { $('end-modal').hidden = true; $('end-reopen').hidden = true; $('start-modal').hidden = false; });
  $('new-btn').addEventListener('click', () => { if (RN && TI) openRunMenu('go'); else $('start-modal').hidden = false; });
  $('rules-btn').addEventListener('click', () => { $('rules-modal').hidden = false; });
  $('rules-close').addEventListener('click', () => { $('rules-modal').hidden = true; });
  $('tower-chip').addEventListener('click', () => {
    const s = S(), wc = Array(E.GRAY + 1).fill(0); s.well.forEach((c) => wc[c]++);
    const names = wc.map((_, c) => (c === E.GRAY ? '낭인' : CL[c] || ''));
    toast(`안개 탑 속 큐브 ${s.well.length}개: ` + wc.map((n, c) => (n ? `${names[c]} ${n}` : '')).filter(Boolean).join(' · ') + '<br><small>전투 때 섞여 나올 수 있어요. 결산 때 비워져요.</small>', 2600);
  });
  // ---------- 처음 보는 규칙: 한 번만 뜨는 설명 ----------
  const TIP_KEY = 'shogun-tips-v1';
  const TIPS = {
    power: () => { const pw = E.CLAN_POOL[game.clans[ME]].power; return ['⚜ 가문 고유 능력', `<p>가문마다 타고난 능력이 하나씩 있어요. 내 가문 <b>${CL[ME]}</b>의 능력은 <b>「${pw.name}」</b> — ${pw.text}.</p><p>다른 가문도 저마다 능력이 있고, AI도 그걸 계산에 넣어 둬요.</p>`]; },
    border: () => ['⚔ 맞붙은 배치', '<p>이번 판은 가문끼리 <b>국경을 맞대고</b> 시작해요. 첫해부터 바로 이웃 가문과 부딪히게 돼요.</p><p>중립 땅을 천천히 먹기보다, 이웃이 약한 곳을 먼저 노리거나 지켜야 해요.</p>'],
    goal: () => ['🎯 비밀 목표', `<p>해마다 봄에 <b>목표 카드 1장</b>을 몰래 받아요. 그해 결산 때 이루면 <b>+${E.GOAL_PTS}점</b>이에요.</p><p>내 목표와 진척은 지도 <b>왼쪽 아래</b>에 보여요. 다른 가문의 목표는 결산 때 공개돼요.</p><p>땅을 넓히지 않고도 점수를 버는 길이에요.</p>`],
    tea: () => ['🍵 다회', `<p>이미 <b>성이 있는 내 구니</b>에 <b>축성 카드</b>를 놓으면 성을 또 짓는 대신 <b>다회</b>가 열려요.</p><p>금 ${E.TEA_COST}을 내고 <b>승점 +${E.TEA_PTS}</b>(교토 성이면 +${E.TEA_PTS + 1}). 금이 모자라면 무산돼요.</p>`],
    raid: () => ['🏴‍☠️ 외침', `<p>2계절째부터 바깥 세력이 가문의 구니를 쳐요. <b>왜구</b>는 바다에 닿은 구니를, <b>잇키</b>는 병력이 많은 중립 구니 옆을 노려요.</p><p>해가 갈수록 세지고, <b>1등을 더 자주</b> 노려요. 1등이 2등보다 ${E.RAID_GAP}점 이상 앞서면 1등을 노린 외침이 한 번 더 와요.</p><p>막아 내면 <b>금 +1</b>. 바닷가와 중립 옆 구니에 병력을 남겨 두세요.</p>`],
  };
  function tipSeen(id) { const s = lsGet(TIP_KEY) || {}; return !!s[id]; }
  function tipOnce(id) {
    if (spectate || practice || tipSeen(id) || !TIPS[id]) return Promise.resolve(false);
    const s = lsGet(TIP_KEY) || {}; s[id] = 1; lsSet(TIP_KEY, s);
    const [t, b] = TIPS[id]();
    $('tip-title').textContent = t; $('tip-body').innerHTML = b; $('tip-modal').hidden = false; sfx('reveal');
    return new Promise((res) => { const done = () => { $('tip-modal').hidden = true; $('tip-ok').removeEventListener('click', done); res(true); }; $('tip-ok').addEventListener('click', done); });
  }
  function goalCard(g) {
    sfx('reveal');
    return toast(`<div class="goal-card"><small>${yearOf(game.round)}년 비밀 목표</small><b>${goalIcon(g)} ${goalName(g)}</b><span>${goalDesc(g)}</span><em>이루면 그해 결산에 +${E.GOAL_PTS}점 · 다른 가문은 몰라요</em></div>`, 2600);
  }
  function toast(html, ms) { const t = $('toast'); t.innerHTML = html; t.hidden = false; return sleepRaw(ms).then(() => { t.hidden = true; }); }

  function syncSound() {
    const A = window.DaimyoAudio;
    $('sfx-btn').setAttribute('aria-pressed', String(!A || A.isSfxOn()));
    $('music-btn').setAttribute('aria-pressed', String(!A || A.isMusicOn()));
  }
  $('sfx-btn').addEventListener('click', () => { if (window.DaimyoAudio) window.DaimyoAudio.toggleSfx(); syncSound(); });
  $('music-btn').addEventListener('click', () => { if (window.DaimyoAudio) window.DaimyoAudio.toggleMusic(); syncSound(); });
  syncSound();

  // ======================= 원정 모드(로그라이크) =======================
  // 원정 = 2년 판 5단계. 가보는 플레이어만. 로직은 ShogunRun(run.js), 적 강도·성향은 ShogunTiers(ai-tiers.js).
  // 저장: 영구 'shogun-meta-v1', 진행 중 원정 'shogun-run-v1'(계절 시작마다: 원정 상태 + 대국 설정 + 둔 수·가보 기록).
  const RN = window.ShogunRun, TI = window.ShogunTiers;
  const RUN = { on: false, meta: null, run: null, setup: null, log: [], chooser: null, sev: null };
  const META_KEY = 'shogun-meta-v1', RUN_KEY = 'shogun-run-v1';
  const lsGet = (k) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
  const lsSet = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장소 없음 */ } };
  const loadMeta = () => { const m = lsGet(META_KEY); return m && m.v === 1 ? m : (RN ? RN.newMeta() : null); };
  const saveMeta = () => lsSet(META_KEY, RUN.meta);
  const TAGC = { mu: '#d9532b', sang: '#c9a227', seong: '#8a8f99', min: '#3d8a4f', mu2: '#6b6fb8', myeong: '#b0478a' };
  const tierName = (t) => (TI && TI.TIERS[t - 1] ? TI.TIERS[t - 1].name : '강도 ' + t);

  // 대국에 둔 수·가보 변화를 기록하고, 경험치·도감 해제를 센다
  function wrapPlay(g) {
    const orig = g.play.bind(g);
    g.play = (m) => {
      const ev = orig(m);
      if (!RUN.on || g !== game) return ev;
      RUN.log.push(m);
      const fresh = RN.track(RUN.run, RUN.meta, ev, g, ME);
      if (fresh.length) { saveMeta(); RUN.fresh = (RUN.fresh || []).concat(fresh); }
      const x = Math.round(RN.xpFromEvents(ev, ME) * RN.xpMul(RUN.run, RUN.setup, RUN.meta));
      if (x > 0) { RUN.run.xpGain = (RUN.run.xpGain || 0) + x; RN.addXp(RUN.run, x); }
      return ev;
    };
  }
  function goldDelta(d) { game.gold[ME] += d; RUN.log.push({ gold: d }); }
  function setMods() { game.mods[ME] = RN.playerMods(RUN.run, RUN.setup); RUN.log.push({ mods: { ...game.mods[ME] } }); }
  function replayLog(opts, log) {
    const g = new E.DaimyoGame(opts);
    for (const e of log) { if (e.gold !== undefined && !e.type) g.gold[ME] += e.gold; else if (e.mods && !e.type) g.mods[ME] = { ...e.mods }; else g.play(e); }
    return g;
  }
  function runSave(sev) {
    if (!RUN.on) return;
    RUN.sev = sev || RUN.sev;
    lsSet(RUN_KEY, { v: 1, run: RUN.run, setup: RUN.setup, log: RUN.log, sev: RUN.sev });
  }

  // 단계 시작(이어하기면 기록을 다시 둔다)
  const RISK = ['안전', '보통', '위험'];
  const goalText = (rank) => (rank === 1 ? '1등' : rank + '등 안');
  // 갈림길: 이번 단계 전장 카드 중 하나를 고른다(고른 뒤에 판이 시작)
  function showRoute() {
    const r = RUN.run, ids = RN.drawRoute(r, RUN.meta);
    lsSet(RUN_KEY, { v: 1, run: r, setup: null, log: [], sev: null });
    ['start-modal', 'end-modal', 'run-modal', 'stage-modal', 'pick-modal'].forEach((id) => { $(id).hidden = true; });
    const last = r.stage === RN.STAGES.length;
    $('route-kicker').textContent = `원정 ${r.stage}/5 · ${E.CLAN_POOL[r.clan].name} 가문 · 레벨 ${r.level}`;
    $('route-title').textContent = last ? '⚔️ 결전 — 마지막 전장을 고르세요' : `갈림길 — ${r.stage}단계 전장을 고르세요`;
    $('route-lead').innerHTML = last ? '어느 결전이든 1등이어야 천하통일이에요.' : '위험한 전장일수록 보상이 커요. 고르면 바로 출진해요.';
    $('route-cards').innerHTML = ids.map((id) => {
      const b = RN.BATTLE_BY[id], st = RN.stageBase(r, b), plain = id === 'plain', risk = plain && last ? 2 : b.risk;
      return `<button type="button" class="rt rk${risk}" data-id="${id}"><span class="rt-ic">${b.icon}</span><span class="rt-main">` +
        `<b>${plain ? st.name : b.name}</b><em class="rt-risk">${RISK[risk]}</em><small class="rt-tx">${b.text}</small>` +
        `<small class="rt-base">${st.n}가문 · 적 ${tierName(Math.max(...st.tiers))}${st.focus ? ' · 선두 견제' : ''}${st.worst ? ' · 불리한 자리' : ''}${b.years === 1 ? ' · 1년' : ''} · <b>${goalText(st.rank)}</b>이면 통과</small>` +
        `<small class="rt-rw">🎁 ${RN.rewardText(b.reward || {})}</small></span></button>`;
    }).join('');
    $('route-cards').querySelectorAll('.rt').forEach((btn) => btn.addEventListener('click', () => {
      if ($('route-modal').hidden) return;
      RN.chooseBattle(RUN.run, btn.dataset.id); sfx('confirm'); $('route-modal').hidden = true; startStage(null);
    }));
    $('route-modal').hidden = false;
  }
  $('route-menu').addEventListener('click', () => { $('route-modal').hidden = true; RUN.on = false; openRunMenu('go'); });

  function startStage(saved) {
    if (!saved && !RUN.run.battle) { showRoute(); return; }
    reset();
    RUN.on = true; aiWeights = null; spectate = false; $('end-reopen').hidden = true;
    if (saved) { RUN.run = saved.run; RUN.setup = saved.setup; RUN.log = saved.log.slice(); RUN.sev = saved.sev; game = replayLog(RUN.setup.opts, RUN.log); }
    else {
      RUN.setup = RN.stageSetup(RUN.run, RUN.meta); RUN.log = []; RUN.run.xpGain = 0; RUN.fresh = [];
      game = new E.DaimyoGame(RUN.setup.opts);
      if (RUN.setup.startGold) goldDelta(RUN.setup.startGold);
      RUN.sev = game.seasonLog.find((e) => e.type === 'season');
    }
    wrapPlay(game);
    RUN.chooser = TI.makeChooser(game, { tiers: RUN.setup.tiers, seed: (RUN.run.seed + RUN.run.stage * 131) >>> 0, focus: RUN.setup.focus });
    syncClans(game);
    ['start-modal', 'end-modal', 'run-modal', 'stage-modal', 'pick-modal'].forEach((id) => { $(id).hidden = true; });
    pushTick('시작'); drawLedger(); render();
    Object.assign(cam, homeCam()); applyCam();
    const su = RUN.setup, b = RN.BATTLE_BY[su.battle || 'plain'] || RN.PLAIN;
    if (!saved) banner(`${b.icon} 원정 ${RUN.run.stage}/5 — ${su.name}<br><small>${b.id === 'plain' ? '' : b.text + '<br>'}${su.n}가문 · 적 ${tierName(Math.max(...su.tiers.slice(1)))} · ${goalText(su.rank)}이면 통과${su.mul > 1 ? ` · 불리한 자리 보상 ×${su.mul}` : ''}${su.layout === 'border' ? ' · 맞붙은 배치' : ''}<br>가문 능력 「${E.CLAN_POOL[RUN.run.clan].power.name}」 ${E.CLAN_POOL[RUN.run.clan].power.text}</small>`, 3800);
    // 지난 전장 보상(가보 선택)이 남아 있으면 먼저 고르고 시작
    if (!saved && RUN.run.picks > 0) { const my = token; (async () => { RUN.rewardPick = true; await runLevelUps(); RUN.rewardPick = false; if (my === token) seasonFlow(RUN.sev); })(); } else seasonFlow(RUN.sev);
  }

  // 레벨업: 고를 가보가 남아 있으면 카드 3장(또는 4장)을 차례로 보여 준다
  let pickResolveRun = null;
  async function runLevelUps() {
    const my = token, r = RUN.run;
    if (RUN.fresh && RUN.fresh.length) {
      const names = RUN.fresh.map((id) => `${RN.BY_ID[id].icon} ${RN.BY_ID[id].name}`).join(' · ');
      RUN.fresh = []; await toast(`📖 도감 해제! <b>${names}</b><br><small>다음 레벨업부터 후보에 나와요</small>`, 2400); if (my !== token) return;
    }
    while (RUN.on && (r.picks > 0 || r.heirPending) && my === token) {
      if (!r.offer) { const o = RN.drawOffer(r, RUN.meta); if (!o.length) { goldDelta(RN.skipPick(r)); await toast('가보가 모두 최고 레벨 — <b>금 +3</b>', 1600); continue; } }
      const id = await new Promise((res) => { pickResolveRun = res; renderPick(); $('pick-modal').hidden = false; });
      $('pick-modal').hidden = true; pickResolveRun = null; if (my !== token) return;
      const lv = RN.pick(r, id); setMods(); sfx('confirm');
      const t = RN.BY_ID[id];
      await toast(`${t.icon} <b>${t.name}</b> ${lv > 1 ? `Lv${lv}로 강화` : '획득'}<br><small>${t.text[lv - 1]}</small>`, 1500); if (my !== token) return;
      render();
    }
    runSave();
  }
  function cardHTML(t, lv, extra = '') {
    const tag = RN.TAGS[t.tag];
    return `<div class="tc" style="--tg:${TAGC[t.tag]}"><div class="tc-top"><span class="tc-ic">${t.icon}</span><span class="tc-tag">${tag.kanji}</span></div>` +
      `<b class="tc-nm">${t.name}</b>${lv ? `<span class="tc-lv">${'●'.repeat(lv)}${'○'.repeat(3 - lv)}</span>` : ''}<p class="tc-tx">${extra}</p></div>`;
  }
  function renderPick() {
    const r = RUN.run, heir = r.heirPending && !r.picks;
    $('pick-title').textContent = heir ? '🎁 가전 보물 — 하나를 가지고 출진' : RUN.rewardPick ? '🎁 전장 보상 — 가보를 고르세요' : `⬆️ 레벨 ${r.level}! 가보를 고르세요`;
    const tc = RN.tagCounts(r);
    $('pick-lead').innerHTML = `가보 ${r.held.length}/${RN.MAX_KINDS}종${r.held.length >= RN.MAX_KINDS ? ' · 가득 차서 가진 가보만 강화' : ''}${r.picks > 1 ? ` · 남은 선택 ${r.picks}` : ''}`;
    $('pick-cards').innerHTML = r.offer.map((id) => {
      const t = RN.BY_ID[id], cur = RN.heldLv(r, id), nx = cur + 1;
      const setNote = !cur && tc[t.tag] ? `<em class="tc-set">${RN.TAGS[t.tag].kanji} ${tc[t.tag] + 1}종 묶음 → ${RN.SET_TEXT[t.tag][Math.min(1, tc[t.tag] - 1)]}</em>` : '';
      const pair = RN.PAIRS.find((p) => (p.a === id && RN.heldLv(r, p.b)) || (p.b === id && RN.heldLv(r, p.a)));
      const pairNote = !cur && pair ? `<em class="tc-set">짝 「${pair.name}」 ${pair.text}</em>` : '';
      return `<button type="button" class="tpick" data-id="${id}">${cardHTML(t, 0, `${cur ? `<small>Lv${cur} → </small>` : '<small>새 가보 · </small>'}<b>Lv${nx}</b> ${t.text[nx - 1]}${setNote}${pairNote}`)}</button>`;
    }).join('');
    $('pick-cards').querySelectorAll('.tpick').forEach((b) => b.addEventListener('click', () => { if (pickResolveRun) pickResolveRun(b.dataset.id); }));
    const c = RN.rerollCost(r, RUN.meta), can = game.gold[ME] >= c;
    $('pick-reroll').hidden = heir;
    $('pick-reroll').disabled = !can;
    $('pick-reroll').innerHTML = `🔄 새로찾기 <small>(${c ? `금 ${c} · 내 금 ${game.gold[ME]}` : '무료'})</small>`;
  }
  $('pick-reroll').addEventListener('click', () => {
    const r = RUN.run, c = RN.rerollCost(r, RUN.meta);
    if (!pickResolveRun || game.gold[ME] < c) return;
    RN.reroll(r, RUN.meta); if (c) goldDelta(-c); sfx('flip'); renderPick(); render();
  });

  // 판 끝 → 단계 결과
  function runStageEnd() {
    const r = RUN.run, res = RN.finishStage(r, RUN.meta, game, RUN.setup);
    let merit = 0;
    if (res.over) { merit = RN.endRun(r, RUN.meta); saveMeta(); lsSet(RUN_KEY, null); } else { saveMeta(); }
    $('stage-kicker').textContent = `원정 ${r.results.length}/5 · ${RUN.setup.name} · ${res.rank}등`;
    $('stage-title').textContent = res.cleared ? '🏯 천하통일 — 원정 완수!' : res.pass ? `⚑ ${r.results.length}단계 통과!` : '원정 실패';
    const gotXp = r.xpGain || 0;
    const sc = SEATS.slice().sort((a, b) => game.scores[b] - game.scores[a]).map((p, k) => `<div class="sr c${p}${p === ME ? ' me' : ''}"><span>${k + 1}</span><img src="assets/${FACE[p]}.webp" alt=""><b>${CL[p]}${p === ME ? '(나)' : ''}</b><em>${game.scores[p]}점</em></div>`).join('');
    const un = r.unlocked.length ? `<p class="st-un">📖 이번 원정에서 해제: ${r.unlocked.map((id) => `${RN.BY_ID[id].icon} ${RN.BY_ID[id].name}`).join(' · ')}</p>` : '';
    const held = r.held.length ? `<p class="st-held">${r.held.map((h) => `${RN.BY_ID[h.id].icon}<small>${h.lv}</small>`).join(' ')}</p>` : '';
    const rw = res.pass && RUN.setup.reward ? [RUN.setup.reward.pick ? `가보 선택 +${RUN.setup.reward.pick}` : '', RUN.setup.reward.merit ? `공훈 +${RUN.setup.reward.merit}` : ''].filter(Boolean).join(' · ') : '';
    const tail = (rw ? `<p class="st-un">🎁 전장 보상: ${rw}</p>` : '') + (res.over ? `<p class="st-merit">공훈 <b>+${merit}</b> (모은 공훈 ${RUN.meta.merit}) · 강화 탭에서 영구 강화를 살 수 있어요</p>` : `<p class="st-next">다음: <b>${r.stage}단계 갈림길</b> — ${RN.STAGES[r.stage - 1].n}가문 · 적 ${tierName(RN.STAGES[r.stage - 1].tiers.slice(-1)[0])}</p>`);
    $('stage-body').innerHTML = `<div class="st-rank">${sc}</div><p class="st-xp">이번 판 경험치 +${gotXp} · 레벨 ${r.level}</p>${held}${un}${tail}`;
    $('stage-next').textContent = res.over ? '원정 메뉴로' : '갈림길로 ⚔️';
    $('stage-modal').hidden = false; sfx(res.pass ? 'score' : 'reveal');
    RUN.after = res.over ? 'menu' : 'next';
    if (!res.over) lsSet(RUN_KEY, { v: 1, run: r, setup: null, log: [], sev: null });
  }
  $('stage-next').addEventListener('click', () => { $('stage-modal').hidden = true; if (RUN.after === 'next') startStage(null); else { RUN.on = false; openRunMenu('go'); } });
  $('stage-map').addEventListener('click', () => { $('stage-modal').hidden = true; $('end-reopen').hidden = false; lastProv = []; render(); tweenCam(allCam(), 500); RUN.reopen = true; });
  $('end-reopen').addEventListener('click', (e) => { if (RUN.reopen) { e.stopImmediatePropagation(); RUN.reopen = false; $('end-reopen').hidden = true; $('stage-modal').hidden = false; } }, true);

  // 화면 아래 원정 막대
  function renderRunBar() {
    const b = $('run-bar'); if (!b) return;
    b.hidden = !RUN.on || !RUN.run;
    if (b.hidden) return;
    const r = RUN.run, need = RN.xpNeed(r.level), st = RUN.setup || RN.STAGES[r.stage - 1], bt = RN.BATTLE_BY[(RUN.setup && RUN.setup.battle) || 'plain'] || RN.PLAIN;
    b.innerHTML = `<span class="rb-st" title="${RUN.setup ? RUN.setup.name : ''}">${bt.icon} ${r.stage}/5</span><span class="rb-lv">Lv${r.level}<i><i style="width:${Math.min(100, (100 * r.xp) / need)}%"></i></i></span>` +
      `<span class="rb-tr">${r.held.length ? r.held.map((h) => `<i title="${RN.BY_ID[h.id].name}">${RN.BY_ID[h.id].icon}<small>${h.lv}</small></i>`).join('') : '<small>가보 없음</small>'}</span><span class="rb-goal">${st.rank === 1 ? '1등' : st.rank + '등 안'}</span>`;
  }
  $('run-bar').addEventListener('click', () => {
    if (!RUN.on) return;
    const r = RUN.run, sets = RN.activeSets(r), pairs = RN.activePairs(r), m = RN.modsFor(r);
    const held = r.held.length ? r.held.map((h) => { const t = RN.BY_ID[h.id]; return `<div class="hl">${cardHTML(t, h.lv, t.text[h.lv - 1])}</div>`; }).join('') : '<p class="lead">아직 가보가 없어요. 경험치를 모으면 고를 수 있어요.</p>';
    const capped = Object.keys(RN.CAPS).filter((k) => m[k] !== undefined && m[k] >= RN.CAPS[k] && k !== 'upkeep');
    $('hold-body').innerHTML = `<p class="lead">레벨 ${r.level} · 경험치 ${r.xp}/${RN.xpNeed(r.level)} · 가보 ${r.held.length}/${RN.MAX_KINDS}종 (종마다 최대 Lv3)</p><div class="hold-grid">${held}</div>` +
      (sets.length ? `<h3>묶음</h3>${sets.map((x) => `<p>${RN.TAGS[x.tag].kanji} ${x.size}종 — ${x.text}</p>`).join('')}` : '') +
      (pairs.length ? `<h3>짝</h3>${pairs.map((x) => `<p>「${x.name}」 ${RN.BY_ID[x.a].icon}+${RN.BY_ID[x.b].icon} — ${x.text}</p>`).join('')}` : '') +
      (capped.length ? `<p class="cap">상한에 닿은 효과가 있어요(같은 효과는 더 쌓이지 않음)</p>` : '');
    $('hold-modal').hidden = false;
  });
  $('hold-close').addEventListener('click', () => { $('hold-modal').hidden = true; });

  // 원정 메뉴: 출진·강화·도감
  let runTab = 'go', runClan = 0;
  function openRunMenu(tab) {
    RUN.meta = loadMeta(); runTab = tab || runTab;
    if (!RN.clansOpen(RUN.meta).includes(runClan)) runClan = RN.clansOpen(RUN.meta)[0];
    $('start-modal').hidden = true; $('run-modal').hidden = false; renderRunMenu();
  }
  function renderRunMenu() {
    const m = RUN.meta, saved = lsGet(RUN_KEY);
    $('run-lead').innerHTML = `공훈 <b>${m.merit}</b> · 도감 ${m.codex.length}/${RN.TREASURES.length} · 원정 ${m.runs}번 · 완수 ${m.clears}번${m.best ? ` · 최고 ${m.best}단계` : ''}`;
    document.querySelectorAll('#run-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === runTab));
    let h = '';
    if (runTab === 'go') {
      const stages = RN.STAGES.map((st, k) => `<li><b>${k + 1 === RN.STAGES.length ? '결전' : k + 1 + '단계'}</b> ${st.n}가문 · 적 ${tierName(st.tiers[st.tiers.length - 1])}${st.tiers.some((t) => t !== st.tiers[0]) ? ' 섞임' : ''}${st.focus ? ' · 선두 견제' : ''} · <em>${goalText(st.rank)}</em></li>`).join('') +
        `<li class="rs-note">단계마다 갈림길에서 전장을 골라요 · 열린 전장 ${RN.BATTLES.filter((b) => RN.battleOpen(m, b)).length + 1}/${RN.BATTLES.length + 1}</li>`;
      if (saved && saved.run) {
        const r = saved.run;
        h = `<div class="run-cont"><img src="assets/${E.CLAN_POOL[r.clan].face}.webp" alt=""><div><b>${E.CLAN_POOL[r.clan].name} 가문 원정 중</b><br>${r.stage}단계 ${RN.STAGES[r.stage - 1].name} · 레벨 ${r.level} · 가보 ${r.held.map((x) => RN.BY_ID[x.id].icon).join('') || '없음'}</div></div>` +
          `<button class="hot wide" id="run-continue" type="button">이어하기</button><button class="ghost wide" id="run-quit" type="button">이 원정 포기</button>`;
      } else {
        const open = RN.clansOpen(m);
        h = `<p class="lead">가문을 고르세요. 2년 판 다섯 전장을 차례로 넘어요. 경험치가 차면 <b>가보</b>를 골라 강해지고, 적은 전장마다 영리해져요.</p>` +
          `<div class="clan-pick run-clans">${E.CLAN_POOL.map((c, k) => `<button type="button" data-c="${k}" style="--cc:${CLAN_COLOR[k]}" class="${runClan === k ? 'on' : ''}"${open.includes(k) ? '' : ' disabled title="강화 탭에서 열기"'}><img src="assets/${c.face}.webp" alt="">${open.includes(k) ? c.name : '🔒'}</button>`).join('')}</div>` +
          (E.CLAN_POOL[runClan].power ? `<p class="lead">가문 능력 <b>「${E.CLAN_POOL[runClan].power.name}」</b> ${E.CLAN_POOL[runClan].power.text}</p>` : '') +
          `<button class="hot wide" id="run-new" type="button">⚔️ ${E.CLAN_POOL[runClan].name} 가문으로 원정 시작</button>`;
      }
      h += `<ul class="run-stages">${stages}</ul>`;
    } else if (runTab === 'up') {
      h = RN.UPGRADES.map((u) => {
        const lv = RN.upLv(m, u.id), c = RN.upgradeCost(m, u.id);
        return `<div class="up-row"><div><b>${u.name}</b> ${u.cost.length > 1 ? `<small>${lv}/${u.cost.length}</small>` : lv ? '<small>✓</small>' : ''}<br><small>${u.text}</small></div>` +
          (c === null ? '<span class="up-done">완료</span>' : `<button type="button" data-u="${u.id}"${m.merit >= c ? '' : ' disabled'}>공훈 ${c}</button>`) + '</div>';
      }).join('') + '<p class="lead">공훈은 원정이 끝날 때 통과한 전장 수만큼 받아요(불리한 자리일수록 더, 완수하면 +5).</p>';
    } else {
      const st = saved && saved.run ? saved.run.stats : null;
      h = `<div class="codex">${RN.TREASURES.map((t) => {
        const open = m.codex.includes(t.id);
        if (open) return `<div class="cx">${cardHTML(t, 0, t.text.map((x, i) => `<small>Lv${i + 1}</small> ${x}`).join('<br>'))}</div>`;
        const prog = st && t.unlock ? ` (${Math.min(st[t.unlock.key] || 0, t.unlock.need)}/${t.unlock.need})` : '';
        return `<div class="cx lock"><div class="tc" style="--tg:${TAGC[t.tag]}"><div class="tc-top"><span class="tc-ic">🔒</span><span class="tc-tag">${RN.TAGS[t.tag].kanji}</span></div><b class="tc-nm">${t.name}</b><p class="tc-tx">해제: ${t.unlock.text}${prog}</p></div></div>`;
      }).join('')}</div><h3>짝</h3>${RN.PAIRS.map((p) => `<p class="pair${m.codex.includes(p.a) && m.codex.includes(p.b) ? '' : ' lock'}">「${p.name}」 ${RN.BY_ID[p.a].icon} ${RN.BY_ID[p.a].name} + ${RN.BY_ID[p.b].icon} ${RN.BY_ID[p.b].name} — ${p.text}</p>`).join('')}` +
        `<h3>전장</h3><div class="bt-list">${RN.BATTLES.map((b) => { const op = RN.battleOpen(m, b); return `<p class="bt${op ? '' : ' lock'}">${op ? b.icon : '🔒'} <b>${b.name}</b> <small>${b.stages.length === 1 && b.stages[0] === RN.STAGES.length ? '결전' : b.stages.join('·') + '단계'} · ${RISK[b.risk]}</small><br><small>${op ? `${b.text} — 🎁 ${RN.rewardText(b.reward || {})}` : RN.unlockText(b)}</small></p>`; }).join('')}</div>` +
        `<h3>묶음 (같은 글자 가보 2종·3종)</h3>${Object.keys(RN.TAGS).map((g) => `<p>${RN.TAGS[g].kanji} ${RN.TAGS[g].name}: 2종 ${RN.SET_TEXT[g][0]} · 3종 ${RN.SET_TEXT[g][1]}</p>`).join('')}`;
    }
    $('run-body').innerHTML = h;
    const q = (id) => $('run-body').querySelector('#' + id);
    $('run-body').querySelectorAll('.run-clans button').forEach((b) => b.addEventListener('click', () => { if (!b.disabled) { runClan = +b.dataset.c; renderRunMenu(); } }));
    if (q('run-new')) q('run-new').addEventListener('click', () => {
      RUN.run = RN.newRun(RUN.meta, runClan, (Math.random() * 2 ** 32) >>> 0); saveMeta(); startStage(null);
    });
    if (q('run-continue')) q('run-continue').addEventListener('click', () => {
      const sv = lsGet(RUN_KEY); RUN.run = sv.run;
      if (sv.setup && sv.log) startStage(sv); else startStage(null);
    });
    if (q('run-quit')) q('run-quit').addEventListener('click', () => {
      if (!window.confirm('이 원정을 포기할까요? 지금까지 통과한 전장만큼 공훈을 받아요.')) return;
      const sv = lsGet(RUN_KEY); if (sv && sv.run) { sv.run.over = true; RN.endRun(sv.run, RUN.meta); saveMeta(); }
      lsSet(RUN_KEY, null); renderRunMenu();
    });
    $('run-body').querySelectorAll('[data-u]').forEach((b) => b.addEventListener('click', () => { if (RN.buyUpgrade(RUN.meta, b.dataset.u)) { saveMeta(); sfx('confirm'); renderRunMenu(); } }));
  }
  $('run-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { runTab = b.dataset.t; renderRunMenu(); } });
  $('run-open').addEventListener('click', () => openRunMenu('go'));
  $('run-close').addEventListener('click', () => { $('run-modal').hidden = true; $('start-modal').hidden = false; });
  if (!RN || !TI) { $('run-open').hidden = true; $('start-modal').hidden = false; }

  buildBoard();
  game = new E.DaimyoGame({ seed: 1 }); syncClans(game);
  track = { kinds: null, open: 0, live: false };
  render();
  requestAnimationFrame(() => { Object.assign(cam, homeCam()); applyCam(); });
  if (RN && TI && new URLSearchParams(window.location.search).get('tutorial') !== '1') openRunMenu('go'); // 혼자 하는 게임: 원정이 정문

  function startPractice(g, opts = {}) {
    reset();
    practice = opts.auto ? 'auto' : true;
    aiWeights = null;
    game = g; syncClans(g);
    $('start-modal').hidden = true; $('end-modal').hidden = true; $('rules-modal').hidden = true; $('run-modal').hidden = true;
    pushTick('시작'); drawLedger();
    render();
    Object.assign(cam, opts.cam ? fitTo(opts.cam, 150, 16) : homeCam()); applyCam();
    const sev = g.seasonLog.find((e) => e.type === 'season');
    if (opts.hold) pendingSeason = sev; else seasonFlow(sev);
  }
  let pendingSeason = null;
  window.DaimyoUI = {
    beginSeason: () => { if (pendingSeason) { const e = pendingSeason; pendingSeason = null; seasonFlow(e); } },
    getGame: () => game, newGame, render, isBusy: () => busy, startPractice,
    isAsking: () => (homeResolve ? 'home' : bidResolve ? 'bid' : pickResolve ? 'pick' : null),
    getDraft: () => draft.map((o) => ({ ...o })), getSel: () => sel, getSelCard: () => selCard, getMarch: () => (march ? { ...march } : null),
    setAIOverride: (fn) => { aiOverride = fn || null; },
    setTapFilter: (fn) => { tapFilter = fn || null; },
    focus: (ids) => tweenCam(fitTo(ids, 150, 16), 350),
    showStart: () => { if (RN && TI) openRunMenu('go'); else $('start-modal').hidden = false; },
  };
}());
