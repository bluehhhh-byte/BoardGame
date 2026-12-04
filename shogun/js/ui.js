/* 쇼군 UI v2 — 지도 최상단 · 내 땅 탭 즉시 명령 · 큐브 타워 연출 (ShogunEngine 100% 호환) */
(function () {
  'use strict';
  const E = window.ShogunEngine, AI = window.ShogunAI, SND = window.ShogunAudio;
  const { ShogunGame, ACTIONS, ACTION_INFO, SPECIALS, EVENTS, WINTER_EVENTS, SEASONS, COLORS, REGIONS, NAMES } = E;
  const SAVE = 'shogun-save-v1', SETK = 'shogun-settings-v1';
  const $ = s => document.querySelector(s);
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ACTION_ICONS = {
    castle: '🏯',
    temple: '⛩️',
    theater: '🎭',
    rice: '🌾',
    tax: '🪙',
    deploy5: '⚔️',
    deploy3: '🛡️',
    deploy1: '🏃',
    moveA: '🚩',
    moveB: '🔥'
  };
  const REGION_COLORS = ['#c94a38', '#d49a2a', '#8c58b8', '#3c9660', '#3a74b8'];

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };

  let G = null, timer = null;
  let ui = {
    sel: null,
    planProv: null,
    draft: { slots: {}, bid: 0 },
    target: null,
    count: 1,
    seenYear: 0,
    overShown: false,
    lastBattleKey: null,
    towerDismissed: false
  };
  let settings = Object.assign({ n: 4, color: 0, seed: 1 + Math.floor(Math.random() * 99999), side: 'sun' }, store.get(SETK) || {});

  // ---------- 저장 ----------
  function save() {
    if (G) store.set(SAVE, { s: G.serialize(), ui: { draft: ui.draft, seenYear: ui.seenYear, overShown: ui.overShown } });
  }
  function load() {
    const d = store.get(SAVE); if (!d || !d.s) return false;
    try {
      G = ShogunGame.restore(d.s);
      Object.assign(ui, d.ui || {});
      ui.sel = null; ui.planProv = null; ui.target = null; ui.towerDismissed = false;
      return true;
    } catch (e) { store.del(SAVE); return false; }
  }

  // ---------- 시작 화면 ----------
  function seg(el, items, cur, onPick, label) {
    el.innerHTML = items.map(it => `<button type="button" role="radio" aria-checked="${it.v === cur}" data-v="${it.v}" aria-label="${label}: ${it.aria || it.t}">${it.t}</button>`).join('');
    el.onclick = ev => { const b = ev.target.closest('button'); if (b) { onPick(b.dataset.v); renderSetup(); } };
  }
  function renderSetup() {
    seg($('#seg-n'), [3, 4, 5].map(n => ({ v: String(n), t: `${n}인`, aria: `${n}인(AI ${n - 1}명)` })), String(settings.n), v => { settings.n = +v; store.set(SETK, settings); }, '인원');
    seg($('#seg-color'), COLORS.map(c => ({ v: String(c.id), t: `<span class="sw" style="background:${c.color}"></span>${c.name}`, aria: `${c.name}색` })), String(settings.color), v => { settings.color = +v; store.set(SETK, settings); }, '색');
    seg($('#seg-side'), [{ v: 'sun', t: '☀ 해 면' }, { v: 'moon', t: '☾ 달 면' }], settings.side, v => { settings.side = v; store.set(SETK, settings); }, '보드 면');
    $('#seed').value = settings.seed;
    $('#resume-btn').hidden = !store.get(SAVE);
  }
  function startGame() {
    const seed = parseInt($('#seed').value, 10) || 1;
    settings.seed = seed; store.set(SETK, settings);
    G = new ShogunGame({ players: settings.n, seed, side: settings.side, humans: [0], humanColor: settings.color });
    ui = { sel: null, planProv: null, draft: { slots: {}, bid: 0 }, target: null, count: 1, seenYear: 0, overShown: false, lastBattleKey: null, towerDismissed: false };
    store.del(SAVE);
    enterGame();
    pump();
  }
  function enterGame() { $('#setup').hidden = true; $('#game').hidden = false; }

  // ---------- 진행 ----------
  function pump() {
    clearTimeout(timer);
    let r;
    try { r = G.advance(AI, { step: true }); } catch (e) { console.error(e); r = { waiting: 'error' }; }
    if (G && G.s.lastBattle) {
      const lb = G.s.lastBattle;
      const key = `${lb.round}-${lb.from}-${lb.to}-${lb.oa}-${lb.od}`;
      if (key !== ui.lastBattleKey) {
        ui.lastBattleKey = key;
        ui.towerDismissed = false;
        SND.play('battle');
      }
    }
    save();
    render();
    if (r.stepped) timer = setTimeout(pump, reduce ? 0 : 480);
  }

  function human() { return G.s.players.find(p => p.human); }
  function me() { return human().id; }
  const col = pid => (pid === null || pid === undefined || pid === 'N') ? { name: '농민군', color: '#6b9e6e' } : COLORS[G.s.players[pid].color];
  const pname = pid => (pid === null || pid === undefined || pid === 'N') ? '중립 농민군' : (G.s.players[pid].human ? `나(${col(pid).name})` : `${col(pid).name}군`);

  function actionOfProv(provId) {
    return ACTIONS.find(a => ui.draft.slots[a] === provId) || null;
  }

  function ensurePlanProv() {
    if (!G || G.s.phase !== 'PLAN' || G.s.plans[me()]) return;
    const owned = G.owned(me());
    if (owned.length === 0) { ui.planProv = null; return; }
    if (ui.planProv !== null && owned.some(p => p.id === ui.planProv)) return;
    const firstUnassigned = owned.find(p => !actionOfProv(p.id));
    ui.planProv = (firstUnassigned || owned[0]).id;
    ui.sel = ui.planProv;
  }

  // ---------- 렌더 ----------
  function render() {
    if (!G) return;
    ensurePlanProv();
    const s = G.s, h = human();
    $('#tower-cnt').textContent = String(s.tower.length);
    $('#bar-mid').innerHTML = s.phase === 'OVER'
      ? '<b>쇼군</b> <span>천하 통일 결산</span>'
      : `<b>${s.year}년차 ${SEASONS[s.season]}</b> <span>라운드 ${Math.min(s.round, 8)}/8</span><span class="res-line">🪙금 ${h.gold} · 🌾쌀 ${h.rice}/${G.owned(me()).length} · ★${h.vp}점</span>`;

    renderCoach();
    renderPlayers();
    renderTowerStage();
    renderMap();
    renderPanel();
    renderOrder();
    renderInfo();
    renderLog();
    modalCheck();
  }

  function renderCoach() {
    const s = G.s, el = $('#s-coach');
    if (s.phase === 'OVER') {
      el.innerHTML = `<div>🏆 게임 종료! 승자: ${pname(s.result.winner)}</div>`;
      return;
    }
    if (s.phase === 'PLAN' && !s.plans[me()]) {
      const owned = G.owned(me());
      const assigned = owned.filter(p => actionOfProv(p.id)).length;
      if (assigned < owned.length) {
        el.innerHTML = `<div>👉 금색 테두리 <b>내 땅</b>을 탭하고 아래에서 명령을 고르세요 (${assigned}/${owned.length})<small>겨울에 내 땅 수(${owned.length})만큼 쌀이 필요해요! 현재 쌀 ${human().rice}</small></div>`;
      } else {
        el.innerHTML = `<div>✅ 모든 내 땅(${owned.length}곳) 명령 완료! 입찰액을 정하고 <b>[계획 확정]</b>을 누르세요.<small>입찰이 높으면 먼저 행동하고 유리한 특수 카드를 고릅니다.</small></div>`;
      }
      return;
    }
    if (s.phase === 'SPECIAL') {
      const pe = s.pending, mine = pe && G.isHuman(pe.player);
      el.innerHTML = mine
        ? `<div>👑 내 차례! 아래에서 이번 라운드 <b>턴 순서·특수 카드</b>를 고르세요.</div>`
        : `<div>👑 입찰 순서대로 AI가 특수 카드를 고르는 중…</div>`;
      return;
    }
    if (s.pending && s.pending.kind === 'order' && G.isHuman(s.pending.player)) {
      const pe = s.pending;
      el.innerHTML = `<div>🚩 <b>${NAMES[pe.from]}</b>에서 출진! 지도에서 빛나는 인접 땅을 탭해 공격/이동하세요.</div>`;
      return;
    }
    const cur = s.phase === 'EXEC' ? G.currentExec() : null;
    const msg = cur ? `${ACTION_ICONS[cur.action] || ''} [${Math.min(s.execIdx + 1, 10)}/10 ${ACTION_INFO[cur.action].ko}] ${pname(cur.player)} 실행 중…` : '진행 중…';
    el.innerHTML = `<div>⚔️ ${msg}<small>${lastLine()}</small></div>`;
  }

  function renderPlayers() {
    const s = G.s;
    $('#s-players').innerHTML = `<div class="pl">${s.players.map(p => {
      const sp = p.special ? SPECIALS.find(c => c.id === p.special).ko : `땅 ${G.owned(p.id).length}`;
      return `<div class="pc ${p.human ? 'me' : ''}" style="--oc:${col(p.id).color}">
        <div class="pc-top"><b>${pname(p.id)}</b><span class="pc-vp">★${p.vp}</span></div>
        <div class="pc-res"><span>🪙${p.gold}</span><span>🌾${p.rice}</span><span>⚔️${G.armiesOf(p.id)}</span></div>
        <div class="pc-sub">${s.phase === 'PLAN' ? (s.plans[p.id] ? '✔ 계획완료' : `땅 ${G.owned(p.id).length}`) : `${sp}`}</div>
      </div>`;
    }).join('')}</div>`;
  }

  function renderTowerStage() {
    const s = G.s, el = $('#s-tower');
    if (!s.lastBattle || ui.towerDismissed) { el.hidden = true; return; }
    const b = s.lastBattle;
    const attCol = col(b.att).color;
    const defCol = col(b.def).color;
    const attPips = Array.from({ length: b.oa }, () => `<i class="pip" style="background:${attCol}"></i>`).join('');
    const defPips = Array.from({ length: b.od }, () => `<i class="pip" style="background:${defCol}"></i>`).join('');
    const stuckPips = s.tower.map(c => `<i class="pip" style="background:${col(c).color}"></i>`).join('');
    const verdict = b.attWins
      ? `🔥 ${pname(b.att)} 점령 성공! (${NAMES[b.to]})`
      : `🛡️ ${pname(b.def)} 방어 성공! (동률 시 방어 승)`;

    el.hidden = false;
    el.innerHTML = `<section class="tower-stage" aria-live="polite">
      <div class="ts-head">
        <span class="ts-tag">🗼 큐브 타워 전투</span>
        <span class="ts-prov">${NAMES[b.from]} → ${NAMES[b.to]}</span>
        <button class="ts-close" type="button" data-act="closeTower" aria-label="전투창 닫기">✕</button>
      </div>
      <div class="ts-grid">
        <div class="ts-side ${b.attWins ? 'win' : ''}">
          <div class="ts-name" style="color:${attCol}">${pname(b.att)}</div>
          <div class="ts-num">${b.oa}</div>
          <div class="ts-pips">${attPips || '<small style="color:var(--muted)">0</small>'}</div>
        </div>
        <div class="ts-mid"><div class="ts-ico">🗼</div><small style="color:var(--gold);font-weight:800">VS</small></div>
        <div class="ts-side ${!b.attWins ? 'win' : ''}">
          <div class="ts-name" style="color:${defCol}">${pname(b.def)}</div>
          <div class="ts-num">${b.od}</div>
          <div class="ts-pips">${defPips || '<small style="color:var(--muted)">0</small>'}</div>
        </div>
      </div>
      <div class="ts-foot">${verdict}</div>
      <div class="ts-stuck">타워 안 잔류 (${s.tower.length}개): ${stuckPips || '비어 있음'}</div>
    </section>`;
  }

  function nbSet() { return new Set(ui.sel === null ? [] : G.neighbors(ui.sel).map(e => e.to)); }
  function tgSet() {
    const pe = G.s.pending;
    if (pe && pe.kind === 'order' && G.isHuman(pe.player)) return new Set(G.legalOrders(pe.player, pe.from, pe.friendly).map(o => o.to));
    return new Set();
  }

  function provHtml(id) {
    const s = G.s, p = s.prov[id], y = G.yields(id);
    const isMine = p.owner === me();
    const assignedAct = (s.phase === 'PLAN' && isMine) ? actionOfProv(id) : null;
    const needsPlan = s.phase === 'PLAN' && !s.plans[me()] && isMine && !assignedAct;
    const isTarget = tgSet().has(id);
    const friendlyTarget = isTarget && isMine;
    const cls = [
      'pv-c',
      p.owner !== null ? 'own' : '',
      isMine ? 'mine' : '',
      needsPlan ? 'needs-plan' : '',
      ui.sel === id ? 'sel' : '',
      nbSet().has(id) ? 'nb' : '',
      isTarget ? 'tg' : '',
      friendlyTarget ? 'friendly-tg' : ''
    ].filter(Boolean).join(' ');

    const oc = p.owner === null ? '#777' : col(p.owner).color;
    const b = `${p.castle ? '🏯' : ''}${p.temple ? '⛩️' : ''}${p.theater ? '🎭' : ''}${p.revolt ? '🔥' : ''}`;
    const badge = assignedAct ? `<span class="pv-badge">${ACTION_ICONS[assignedAct]}</span>` : '';
    const label = `${NAMES[id]}, ${p.owner === null ? '중립' : pname(p.owner)}, 군대 ${p.armies}, 쌀 ${y.rice} 세금 ${y.tax}`;

    return `<button type="button" class="${cls}" data-act="prov" data-id="${id}" style="--oc:${oc}" aria-label="${label}">
      ${badge}
      <span class="pv-n">${NAMES[id]}</span>
      <span class="pv-a" style="color:${p.owner === null ? '#ccc' : '#fff'}">${p.armies}</span>
      <span class="pv-y">🌾${y.rice} 🪙${y.tax}</span>
      <span class="pv-b">${b}</span>
    </button>`;
  }

  function renderMap() {
    const s = G.s;
    let html = `<section class="panel map-panel" aria-label="지도">
      <div class="map-head">
        <h2>🗺️ 전국시대 지도 <small class="note">(${s.side === 'moon' ? '달 면' : '해 면'})</small></h2>
        <span class="map-legend">금테=내 땅 · 🔥=반란위험</span>
      </div>
      <div class="map">`;
    REGIONS.forEach((r, rIdx) => {
      const ids = [0, 1, 2, 3].map(c => r.id * 4 + c);
      const on = ids.some(i => s.prov[i].active);
      html += `<div class="reg ${on ? '' : 'off'}" style="--rc:${REGION_COLORS[rIdx]}">
        <div class="reg-h"><span>${r.name}${on ? '' : ' (3인 제외)'}</span><span>다수결 🏯3 ⛩️2 🎭1</span></div>
        <div class="prow">${ids.map(i => s.prov[i].active ? provHtml(i) : `<div class="pv-c" aria-hidden="true"><span class="pv-n">${NAMES[i]}</span><span class="pv-y">제외</span></div>`).join('')}</div>
      </div>`;
    });
    html += `</div><div class="det" id="det">${detail()}</div></section>`;
    $('#s-map').innerHTML = html;
  }

  function detail() {
    if (ui.sel === null) return '지방을 탭하면 인접 지역(점선)과 상세 정보를 볼 수 있습니다.';
    const id = ui.sel, p = G.s.prov[id], y = G.yields(id);
    const nbs = G.neighbors(id).map(e => NAMES[e.to] + (e.sea ? '🌊' : '')).join(', ');
    return `<b>${NAMES[id]}</b> (${REGIONS[Math.floor(id / 4)].name}) · ${p.owner === null ? '중립 농민 2' : `${pname(p.owner)} 병력 ${p.armies}`} · 🌾${y.rice} 🪙${y.tax}${p.revolt ? ' · <b style="color:#ff8f80">🔥반란표지 있음</b>' : ''}<br>인접: ${nbs}`;
  }

  // ---------- 하단 조작 패널 (지도에서 탭한 내 땅에 바로 명령!) ----------
  function renderPanel() {
    const s = G.s, el = $('#s-panel');
    if (s.phase === 'OVER') {
      el.innerHTML = `<section class="panel"><h2>🏆 게임 종료</h2><p>승자: <b>${pname(s.result.winner)}</b> (${s.players[s.result.winner].vp}점)</p><button class="btn primary" data-act="newgame" style="width:100%">새 캠페인 시작</button></section>`;
      return;
    }
    if (s.phase === 'PLAN' && !s.plans[me()]) { el.innerHTML = planHtml(); return; }
    if (s.phase === 'SPECIAL') { el.innerHTML = specialHtml(); return; }
    if (s.pending && s.pending.kind === 'order' && G.isHuman(s.pending.player)) { el.innerHTML = orderHtml(); return; }
    const cur = s.phase === 'EXEC' ? G.currentExec() : null;
    el.innerHTML = `<section class="panel" aria-live="polite">
      <h2>⚔️ 전황 진행 중</h2>
      <p class="note">${cur ? `${ACTION_ICONS[cur.action] || ''} ${pname(cur.player)} — ${ACTION_INFO[cur.action].ko}` : 'AI 계획 취합 중…'}</p>
      <p style="margin:0;font-size:12.5px">${lastLine()}</p>
    </section>`;
  }

  function planHtml() {
    const s = G.s, d = ui.draft, pid = me(), pl = s.players[pid];
    const owned = G.owned(pid);
    const curId = ui.planProv;
    const curProv = curId !== null ? s.prov[curId] : null;
    const curYield = curId !== null ? G.yields(curId) : null;
    const curAct = curId !== null ? actionOfProv(curId) : null;
    const maxBid = Math.min(pl.gold, 12);

    const pills = owned.map(p => {
      const a = actionOfProv(p.id);
      const cls = ['mp-pill', p.id === curId ? 'active' : '', a ? 'done' : ''].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" data-act="pickProv" data-id="${p.id}">
        ${NAMES[p.id]} ${a ? `<small>${ACTION_ICONS[a]} ${ACTION_INFO[a].ko.slice(0, 2)}</small>` : '<small style="color:var(--gold)">미배정</small>'}
      </button>`;
    }).join('');

    let actionGrid = '';
    if (curProv) {
      const btns = ACTIONS.map(a => {
        const info = ACTION_INFO[a];
        const ordIdx = s.actionOrder.indexOf(a);
        const ordTxt = ordIdx < 5 ? `${ordIdx + 1}번` : '?';
        const isChosenHere = d.slots[a] === curId;
        const otherProv = Number.isInteger(d.slots[a]) && d.slots[a] !== curId ? d.slots[a] : null;

        let sub = info.desc;
        if (a === 'rice') sub = `쌀 +${curYield.rice}${curProv.revolt ? ' · <span class="ab-warn">⚠️반란발생!</span>' : ''}`;
        else if (a === 'tax') sub = `금 +${curYield.tax}${curProv.revolt ? ' · <span class="ab-warn">⚠️반란발생!</span>' : ''}`;
        else if (a === 'castle') sub = curProv.castle ? '이미 성 있음' : '금 3 → 성 (+3 다수결)';
        else if (a === 'temple') sub = curProv.temple ? '이미 사찰 있음' : '금 2 → 사찰 (+2 다수결)';
        else if (a === 'theater') sub = curProv.theater ? '이미 극장 있음' : '금 1 → 극장 (+1 다수결)';
        else if (a === 'deploy5') sub = '금 3 → 병력 +5';
        else if (a === 'deploy3') sub = '금 2 → 병력 +3';
        else if (a === 'deploy1') sub = '금 1 → 병력 +1 & 이동';
        else if (a === 'moveA' || a === 'moveB') sub = curProv.armies <= 1 ? '<span class="ab-warn">병력 2이상 필요</span>' : `최대 ${curProv.armies - 1}군 출진`;

        if (otherProv !== null) sub = `${NAMES[otherProv]}에 배정됨 (탭 시 교체)`;

        const cls = ['act-btn', isChosenHere ? 'chosen' : '', otherProv !== null ? 'taken-other' : ''].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-act="assignAct" data-a="${a}">
          <div class="ab-top"><span>${ACTION_ICONS[a]} ${info.ko}</span><span class="ab-ord">${ordTxt}</span></div>
          <div class="ab-sub">${sub}</div>
        </button>`;
      }).join('');

      actionGrid = `
        <div class="act-picker-head">
          <span><b>${NAMES[curId]}</b> (병력 ${curProv.armies} · 🌾${curYield.rice} 🪙${curYield.tax}) 명령</span>
          ${curAct ? `<button type="button" class="btn small ghost" data-act="unassignProv">해제</button>` : '<span style="color:var(--gold);font-size:11px">1개 선택</span>'}
        </div>
        <div class="act-grid">${btns}</div>`;
    }

    return `<section class="panel" aria-label="명령 패널">
      <h2>🎯 내 땅 명령 내리기 <button type="button" class="btn small ghost" data-act="auto">✨ AI 추천</button></h2>
      <div class="my-provs-bar">${pills}</div>
      ${actionGrid}
      <div class="commit-dock">
        <div class="bidrow">
          <span style="font-size:12px;color:var(--muted)">입찰</span>
          <button type="button" class="step-btn" data-act="bid-" aria-label="입찰 감소">−</button>
          <b>${d.bid}</b>
          <button type="button" class="step-btn" data-act="bid+" aria-label="입찰 증가" ${d.bid >= maxBid ? 'disabled' : ''}>+</button>
          <span style="font-size:11px;color:var(--muted)">/ ${pl.gold}금</span>
        </div>
        <button type="button" class="btn ghost small" data-act="clear">초기화</button>
        <button type="button" class="btn primary" data-act="confirm" style="flex:1">계획 확정 ▶</button>
      </div>
    </section>`;
  }

  function specialHtml() {
    const s = G.s, pe = s.pending, mine = pe && G.isHuman(pe.player);
    const order = s.selection.order.map((p, i) => `${i < s.selection.idx ? '✔' : i === s.selection.idx ? '▶' : ''}${pname(p)}(${s.players[p].bid}금)`).join(' › ');
    const cards = SPECIALS.map(c => {
      const taken = s.players.find(p => p.special === c.id);
      return `<button type="button" class="spc" data-act="special" data-id="${c.id}" ${(!mine || taken) ? 'disabled' : ''}>
        <b style="color:var(--gold-soft)">${c.ko}</b><br><span>${c.desc}${taken ? ` — ${pname(taken.id)}` : ''}</span>
      </button>`;
    }).join('');
    return `<section class="panel" aria-label="특수 카드">
      <h2>👑 턴 순서 · 특수 카드 선택</h2>
      <p class="note">입찰 순위: ${order}</p>
      <div class="sp">${cards}</div>
    </section>`;
  }

  function orderHtml() {
    const s = G.s, pe = s.pending, legal = G.legalOrders(pe.player, pe.from, pe.friendly), from = s.prov[pe.from];
    if (!legal.find(o => o.to === ui.target)) { ui.target = legal[0].to; ui.count = legal[0].max; }
    const cur = legal.find(o => o.to === ui.target);
    ui.count = Math.max(1, Math.min(ui.count, cur.max));
    const t = s.prov[ui.target];
    const att = cur.kind !== 'move';

    const tg = legal.map(o => {
      const q = s.prov[o.to];
      const k = o.kind === 'move' ? '🛡️ 아군 증원' : o.kind === 'neutral' ? `⚔️ 중립 농민 ${q.armies}` : `⚔️ ${pname(q.owner)} 수비 ${q.armies}`;
      const cls = ['tg-b', o.kind === 'move' ? 'friendly' : '', o.to === ui.target ? 'on' : ''].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" data-act="target" data-id="${o.to}">
        <b>${NAMES[o.to]}</b>${o.sea ? ' 🌊' : ''}<br><span style="color:var(--muted)">${k}</span>
      </button>`;
    }).join('');

    return `<section class="panel" aria-label="이동 및 공격">
      <h2>🚩 ${NAMES[pe.from]} 출진 (보유 ${from.armies}군 · 1군 잔류)</h2>
      <div class="tgt">${tg}</div>
      <div class="commit-dock">
        <div class="bidrow">
          <span style="font-size:12px;color:var(--muted)">출진</span>
          <button type="button" class="step-btn" data-act="cnt-">−</button>
          <b>${ui.count}</b>
          <button type="button" class="step-btn" data-act="cnt+">+</button>
          <button type="button" class="btn small ghost" data-act="cntmax">최대 ${cur.max}</button>
        </div>
        <button type="button" class="btn ghost small" data-act="hold">안 함</button>
        <button type="button" class="btn ${att ? 'danger' : 'primary'}" data-act="go" style="flex:1">${att ? `⚔️ ${NAMES[ui.target]} 공격` : `🛡️ 이동`}</button>
      </div>
    </section>`;
  }

  function renderOrder() {
    const s = G.s;
    if (s.phase === 'OVER') { $('#s-order').innerHTML = ''; return; }
    const shown = s.phase === 'EXEC' ? Math.max(5, s.execIdx + 1) : 5;
    const cells = s.actionOrder.map((a, i) => {
      const vis = i < shown;
      const cls = ['st', vis ? '' : 'hid', s.phase === 'EXEC' && i === s.execIdx ? 'now' : '', s.phase === 'EXEC' && i < s.execIdx ? 'done' : ''].filter(Boolean).join(' ');
      return `<div class="${cls}"><i>${i + 1}</i><br>${vis ? `${ACTION_ICONS[a]} ${ACTION_INFO[a].ko.slice(0, 3)}` : '?'}</div>`;
    }).join('');
    $('#s-order').innerHTML = `<section class="panel" aria-label="행동 순서">
      <h2>📋 행동 순서 <small class="note">1~5 공개 · 6~10 비밀</small></h2>
      <div class="strip">${cells}</div>
    </section>`;
  }

  function evCard(id, cls) {
    const e = EVENTS.find(x => x.id === id);
    return `<div class="evc ${cls || ''}"><b>${e.name}</b>${e.desc}</div>`;
  }

  function renderInfo() {
    const s = G.s;
    let html = '<section class="panel" aria-label="계절 이벤트"><h2>🎴 계절 이벤트</h2>';
    if (s.phase === 'PLAN' || s.phase === 'OVER') {
      html += s.phase === 'PLAN' && s.cands ? `<div class="ev">${s.cands.map(c => evCard(c)).join('')}</div>` : '';
    } else {
      html += `<div class="ev">${s.cands.map(c => evCard(c, c === s.event ? 'pick' : 'dim')).join('')}</div>`;
    }
    if (s.winterEvent) {
      const w = WINTER_EVENTS.find(x => x.id === s.winterEvent);
      html += `<p class="note" style="margin-top:5px">❄️ 지난 겨울: ${w.name} — ${w.desc}</p>`;
    }
    $('#s-info').innerHTML = html + '</section>';
  }

  function lastLine() {
    const l = G.s.log[G.s.log.length - 1];
    return l ? l.msg : '';
  }

  function renderLog() {
    $('#log-list').innerHTML = G.s.log.slice(-120).reverse().map(l => `<li class="${l.kind}">${l.msg}</li>`).join('');
  }

  // ---------- 모달 ----------
  function openModal(html) { $('#modal-box').innerHTML = html; $('#modal').hidden = false; $('#modal-box').focus(); }
  function closeModal() { $('#modal').hidden = true; }
  function modalCheck() {
    const s = G.s;
    if (s.lastScore && s.lastScore.year > ui.seenYear && $('#modal').hidden) {
      ui.seenYear = s.lastScore.year; save(); SND.play('score');
      const rows = s.lastScore.rows;
      openModal(`<h2 id="modal-h">❄️ ${s.lastScore.year}년차 겨울 점수 결산</h2>
        <table><thead><tr><th>가문</th><th>땅</th><th>건물</th><th>지역</th><th>+점</th><th>누계</th></tr></thead>
        <tbody>${s.players.map(p => `<tr><td>${pname(p.id)}</td><td>${rows[p.id].prov}</td><td>${rows[p.id].build}</td><td>${rows[p.id].region}</td><td><b>+${rows[p.id].total}</b></td><td style="color:var(--gold-soft)"><b>${p.vp}</b></td></tr>`).join('')}</tbody></table>
        <p class="note">지방 1점 · 건물 1점 · 지역별 성 3 / 사찰 2 / 극장 1 최다 보유 (동률은 -1점).</p>
        <button class="btn primary" data-act="closeModal" style="width:100%">계속하기 ▶</button>`);
    } else if (s.phase === 'OVER' && !ui.overShown && $('#modal').hidden) {
      ui.overShown = true; save(); SND.play('win');
      openModal(`<h2 id="modal-h">🏆 전국 통일 결산</h2>
        <p>최종 승자: <b style="color:var(--gold-soft)">${pname(s.result.winner)}</b></p>
        <ol>${s.result.ranking.map(i => `<li><b>${pname(i)}</b> — ${s.players[i].vp}점 (잔여 금 ${s.players[i].gold})</li>`).join('')}</ol>
        <button class="btn primary" data-act="newgame" style="width:100%">새 게임</button>
        <button class="btn ghost" data-act="closeModal" style="width:100%;margin-top:6px">닫기</button>`);
    }
  }

  function rulesHtml() {
    return `<h2 id="modal-h">쇼군 (Shogun) 핵심 규칙</h2>
      <h3>🎯 승리 조건</h3>
      <ul><li><b>2년(봄·여름·가을 + 겨울 × 2)</b> 뒤 점수가 가장 높은 가문이 승리합니다.</li>
      <li>겨울마다 <b>땅 1점 + 건물 1점 + 지역별 최다 건물(성3·사찰2·극장1)</b>을 얻습니다.</li></ul>
      <h3>🕹️ 매 라운드 조작</h3>
      <ol><li>지도에서 <b>금색 테두리 내 땅</b>을 탭하고, 아래에서 시킬 일 1개를 고릅니다.</li>
      <li><b>순서 입찰</b> 금액을 정하고 <b>계획 확정</b>을 누릅니다.</li>
      <li>입찰 순위대로 턴 순서·특수 카드를 고르면 10개 행동이 차례로 실행됩니다.</li></ol>
      <h3>🗼 큐브 타워 &amp; 🌾 겨울 반란</h3>
      <ul><li>전투 시 양측 군대 + 타워 안 큐브가 함께 떨어집니다. 많이 나온 쪽이 승리(동률은 방어 승).</li>
      <li>쌀·세금을 같은 땅에서 또 걷거나, 겨울에 내 땅 수만큼 쌀이 부족하면 농민 반란이 일어납니다.</li></ul>
      <button class="btn primary" data-act="closeModal" style="width:100%;margin-top:8px">닫기</button>`;
  }

  // ---------- 이벤트 ----------
  function act(ev) {
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, d = b.dataset;
    if (a !== 'sound') SND.play('click');

    switch (a) {
      case 'seed': settings.seed = 1 + Math.floor(Math.random() * 99999); $('#seed').value = settings.seed; store.set(SETK, settings); return;
      case 'start': startGame(); return;
      case 'resume': if (load()) { enterGame(); pump(); } return;
      case 'rules': openModal(rulesHtml()); return;
      case 'closeModal': closeModal(); return;
      case 'sound': b.setAttribute('aria-pressed', String(SND.toggle())); return;
      case 'log': $('#drawer').hidden = false; return;
      case 'closeLog': $('#drawer').hidden = true; return;
      case 'closeTower': ui.towerDismissed = true; renderTowerStage(); return;
      case 'towerInfo':
        if (G) openModal(`<h2 id="modal-h">🗼 큐브 타워 상태</h2><p>현재 타워 안에 걸려 있는 큐브는 <b>${G.s.tower.length}개</b>입니다.</p><p class="note">다음 전투나 반란이 일어날 때 이 큐브들이 함께 쏟아져 승패를 뒤집을 수 있습니다!</p><button class="btn primary" data-act="closeModal" style="width:100%">닫기</button>`);
        return;
      case 'newgame':
        if (!G || G.s.phase === 'OVER' || confirm('진행 중인 게임을 버리고 새로 시작할까요?')) {
          clearTimeout(timer); G = null; store.del(SAVE); closeModal();
          $('#game').hidden = true; $('#setup').hidden = false; renderSetup(); window.scrollTo(0, 0);
        }
        return;
    }

    if (!G) return;
    const s = G.s;
    switch (a) {
      case 'prov': {
        const id = +d.id;
        const pe = s.pending;
        if (pe && pe.kind === 'order' && G.isHuman(pe.player) && tgSet().has(id)) {
          ui.target = id;
          const o = G.legalOrders(pe.player, pe.from, pe.friendly).find(x => x.to === id);
          ui.count = o.max;
          ui.sel = id;
          break;
        }
        ui.sel = id;
        if (s.phase === 'PLAN' && !s.plans[me()] && s.prov[id].owner === me()) {
          ui.planProv = id;
        }
        break;
      }
      case 'pickProv': {
        const id = +d.id;
        ui.planProv = id;
        ui.sel = id;
        break;
      }
      case 'assignAct': {
        if (ui.planProv === null) break;
        const aid = d.a, sl = ui.draft.slots;
        const wasHere = sl[aid] === ui.planProv;
        // Remove this province from any previous action
        ACTIONS.forEach(x => { if (sl[x] === ui.planProv) sl[x] = null; });
        if (!wasHere) {
          sl[aid] = ui.planProv;
          // Auto-advance to next unassigned owned province for fast 1-thumb planning!
          const next = G.owned(me()).find(p => !actionOfProv(p.id));
          if (next) { ui.planProv = next.id; ui.sel = next.id; }
        }
        save();
        break;
      }
      case 'unassignProv': {
        if (ui.planProv === null) break;
        ACTIONS.forEach(x => { if (ui.draft.slots[x] === ui.planProv) ui.draft.slots[x] = null; });
        save();
        break;
      }
      case 'bid+': ui.draft.bid = Math.min(ui.draft.bid + 1, Math.min(human().gold, 12)); save(); break;
      case 'bid-': ui.draft.bid = Math.max(0, ui.draft.bid - 1); save(); break;
      case 'clear': ui.draft = { slots: {}, bid: 0 }; save(); break;
      case 'auto': {
        const p = AI.plan(G, me());
        ui.draft = { slots: Object.assign({}, p.slots), bid: p.bid };
        save();
        break;
      }
      case 'confirm': {
        const r = G.submitPlan(me(), { slots: ui.draft.slots, bid: ui.draft.bid });
        if (!r.ok) { alert(r.error); return; }
        ui.draft = { slots: {}, bid: 0 }; ui.planProv = null;
        pump();
        return;
      }
      case 'special': {
        const r = G.chooseSpecial(me(), d.id);
        if (!r.ok) { alert(r.error); return; }
        pump();
        return;
      }
      case 'target': {
        ui.target = +d.id;
        ui.sel = ui.target;
        ui.count = G.legalOrders(me(), s.pending.from, s.pending.friendly).find(o => o.to === ui.target).max;
        break;
      }
      case 'cnt+': ui.count++; break;
      case 'cnt-': ui.count = Math.max(1, ui.count - 1); break;
      case 'cntmax': ui.count = 999; break;
      case 'go': {
        const r = G.submitOrder(me(), { to: ui.target, count: ui.count });
        if (!r.ok) { alert(r.error); return; }
        ui.target = null;
        pump();
        return;
      }
      case 'hold': G.skipOrder(me()); ui.target = null; pump(); return;
    }
    save();
    render();
  }

  document.addEventListener('click', act);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); $('#drawer').hidden = true; } });
  $('#sound-btn').setAttribute('aria-pressed', String(SND.isOn()));
  renderSetup();
  if (store.get(SAVE) && load()) { enterGame(); pump(); }
  window.__shogun = { get game() { return G; }, pump, render };
})();
