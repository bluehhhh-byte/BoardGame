/* 쇼군 UI v4 — 전장 지휘관 에디션: 거점 직접 선택 · 5대 가문 문장 · 우키요에 고지도 · 페이즈별 집중 무대 · 이벤트 전용 일러스트 */
(function () {
  'use strict';
  const E = window.ShogunEngine, AI = window.ShogunAI, SND = window.ShogunAudio;
  const { ShogunGame, ACTIONS, ACTION_INFO, SPECIALS, EVENTS, WINTER_EVENTS, SEASONS, COLORS, REGIONS, NAMES } = E;
  const SAVE = 'shogun-save-v2', SETK = 'shogun-settings-v2';
  const $ = s => document.querySelector(s);
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ACTION_ICONS = {
    castle: '🏯', temple: '⛩️', theater: '🎭',
    rice: '🌾', tax: '🪙',
    deploy5: '⚔️', deploy3: '🛡️', deploy1move: '🏃',
    battleMoveA: '🚩', battleMoveB: '🔥'
  };

  const REGION_COLORS = ['#ef4444', '#f59e0b', '#a855f7', '#10b981', '#38bdf8'];

  // 16:9 우키요에 고지도 (assets/shogun/map-japan.jpg, viewBox 800 x 450) 정밀 좌표
  const PROVINCE_COORDS = [
    // 0~3 규슈
    { x: 112, y: 286 }, // 0 히젠
    { x: 166, y: 300 }, // 1 분고
    { x: 116, y: 344 }, // 2 히고
    { x: 154, y: 384 }, // 3 사쓰마
    // 4~7 주고쿠·시코쿠
    { x: 240, y: 326 }, // 4 이요
    { x: 304, y: 336 }, // 5 도사
    { x: 244, y: 266 }, // 6 아키
    { x: 294, y: 240 }, // 7 이즈모
    // 8~11 긴키
    { x: 384, y: 260 }, // 8 야마시로
    { x: 356, y: 294 }, // 9 셋쓰
    { x: 384, y: 338 }, // 10 야마토
    { x: 424, y: 272 }, // 11 오미
    // 12~15 주부
    { x: 454, y: 314 }, // 12 오와리
    { x: 468, y: 256 }, // 13 미노
    { x: 524, y: 206 }, // 14 에치고
    { x: 516, y: 284 }, // 15 가이
    // 16~19 간토·도호쿠
    { x: 568, y: 324 }, // 16 사가미
    { x: 604, y: 266 }, // 17 시모사
    { x: 628, y: 178 }, // 18 데와
    { x: 688, y: 118 }  // 19 무쓰
  ];

  const EVENT_ART = {
    battle: '../assets/shogun/ev-battle.jpg',
    harvest: '../assets/shogun/ev-harvest.jpg',
    castle: '../assets/shogun/ev-castle.jpg',
    revolt: '../assets/shogun/ev-revolt.jpg',
    hero: '../assets/shogun/hub-card.jpg'
  };

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };

  let G = null, timer = null;
  let ui = {
    mode: 'SETUP', // SETUP | DRAFT | PLAY
    draftPicks: [], // Phase 0: user's chosen 3 starting province IDs
    sel: null,
    planProv: null,
    draft: { slots: {}, bid: 0 },
    target: null,
    count: 1,
    seenYear: 0,
    overShown: false,
    lastBattleKey: null,
    towerDismissed: false,
    paused: false,
    fast: false,
    fx: null,
    vignette: null // { img, kicker, title, desc }
  };
  let settings = Object.assign({ n: 4, color: 0, seed: 1 + Math.floor(Math.random() * 99999), side: 'sun' }, store.get(SETK) || {});

  function save() {
    if (G && ui.mode === 'PLAY') {
      store.set(SAVE, { s: G.serialize(), ui: { draft: ui.draft, seenYear: ui.seenYear, overShown: ui.overShown } });
    }
  }
  function load() {
    const d = store.get(SAVE); if (!d || !d.s) return false;
    try {
      G = ShogunGame.restore(d.s);
      Object.assign(ui, d.ui || {});
      ui.mode = 'PLAY'; ui.sel = null; ui.planProv = null; ui.target = null;
      ui.towerDismissed = false; ui.paused = false; ui.fx = null; ui.vignette = null;
      return true;
    } catch (e) { store.del(SAVE); return false; }
  }

  // ---------- 시작 설정 화면 ----------
  function seg(el, items, cur, onPick, label) {
    el.innerHTML = items.map(it => `<button type="button" role="radio" aria-checked="${it.v === cur}" data-v="${it.v}" aria-label="${label}: ${it.aria || it.t}">${it.t}</button>`).join('');
    el.onclick = ev => { const b = ev.target.closest('button'); if (b) { onPick(b.dataset.v); renderSetup(); } };
  }

  function renderSetup() {
    seg($('#seg-n'), [3, 4, 5].map(n => ({ v: String(n), t: `${n}인`, aria: `${n}인(AI ${n - 1}명)` })), String(settings.n), v => { settings.n = +v; store.set(SETK, settings); }, '인원');
    const clanEl = $('#seg-color');
    clanEl.innerHTML = COLORS.map(c => `
      <button type="button" class="clan-btn" role="radio" aria-checked="${c.id === settings.color}" data-v="${c.id}" style="--cc:${c.color}">
        <b>${c.crest || c.name[0]}</b><span>${c.name}</span>
      </button>`).join('');
    clanEl.onclick = ev => { const b = ev.target.closest('button'); if (b) { settings.color = +b.dataset.v; store.set(SETK, settings); renderSetup(); } };

    seg($('#seg-side'), [{ v: 'sun', t: '☀ 해 면' }, { v: 'moon', t: '☾ 달 면' }], settings.side, v => { settings.side = v; store.set(SETK, settings); }, '보드 면');
    $('#seed').value = settings.seed;
    $('#resume-btn').hidden = !store.get(SAVE);
  }

  // ---------- Phase 0: 거점 직접 선택 ----------
  function enterDraft() {
    const seed = parseInt($('#seed').value, 10) || 1;
    settings.seed = seed; store.set(SETK, settings);
    ui.mode = 'DRAFT';
    ui.draftPicks = [];
    ui.sel = null;
    ui.vignette = {
      img: EVENT_ART.hero,
      kicker: 'PHASE 0 · 거점 선포',
      title: `${COLORS[settings.color].name} 가문 출진지 선택`,
      desc: '지도에서 시작할 영토 3곳을 직접 탭하거나, 아래 추천 본영을 선택하세요.'
    };
    $('#setup').hidden = true;
    $('#game').hidden = false;
    SND.play('phase');
    render();
  }

  function activeIdsForN(n) {
    const out3p = [0, 1, 2, 3, 16, 17, 18, 19];
    const list = [];
    for (let i = 0; i < 20; i++) if (n > 3 || !out3p.includes(i)) list.push(i);
    return list;
  }

  function launchGameFromDraft(picks) {
    const seed = settings.seed || 1;
    G = new ShogunGame({
      players: settings.n,
      seed,
      side: settings.side,
      humans: [0],
      humanColor: settings.color,
      humanStartProvs: picks && picks.length ? picks : undefined
    });
    ui = {
      mode: 'PLAY', draftPicks: [], sel: null, planProv: null,
      draft: { slots: {}, bid: 0 }, target: null, count: 1,
      seenYear: 0, overShown: false, lastBattleKey: null, towerDismissed: false,
      paused: false, fast: false, fx: null, vignette: null
    };
    store.del(SAVE);
    SND.play('phase');
    pump(false);
  }

  // ---------- 실시간 시뮬레이션 변화 감지 & 비네트 ----------
  function snapshot() {
    const s = G.s;
    return {
      logLen: s.log.length,
      provs: s.prov.map(p => ({ owner: p.owner, armies: p.armies, castle: p.castle, temple: p.temple, theater: p.theater, revolt: p.revolt })),
      players: s.players.map(p => ({ gold: p.gold, rice: p.rice, vp: p.vp })),
      lastBattle: s.lastBattle ? Object.assign({}, s.lastBattle) : null
    };
  }

  function buildFx(before) {
    const s = G.s;
    const floats = [];
    let spotlightId = null;
    let arrow = null;
    let vig = null;

    if (s.lastBattle) {
      const lb = s.lastBattle;
      const key = `${lb.round}-${lb.from}-${lb.to}-${lb.oa}-${lb.od}`;
      if (key !== ui.lastBattleKey) {
        ui.lastBattleKey = key;
        ui.towerDismissed = false;
        SND.play('battle');
        spotlightId = lb.to;
        if (lb.from !== lb.to) arrow = { from: lb.from, to: lb.to, color: '#ff5e4d' };
        floats.push({
          id: lb.to,
          text: lb.attWins ? `⚔️ ${pname(lb.att)} 점령!` : '🛡️ 방어 성공!',
          color: lb.attWins ? '#ff8f7a' : '#86efac'
        });
        vig = {
          img: EVENT_ART.battle,
          kicker: '⚔️ 전장 격돌 · 큐브 타워',
          title: `${NAMES[lb.from]} → ${NAMES[lb.to]} 전투`,
          desc: lb.attWins ? `${pname(lb.att)}이(가) ${NAMES[lb.to]}을(를) 점령했습니다! (${lb.oa} vs ${lb.od})` : `${pname(lb.def)}이(가) ${NAMES[lb.to]}을(를) 방어했습니다! (${lb.oa} vs ${lb.od})`
        };
      }
    }

    let lostProv = null, gainedProv = null;
    for (let i = 0; i < s.prov.length; i++) {
      const prev = before.provs[i], cur = s.prov[i];
      if (!cur.active) continue;
      if (!prev.castle && cur.castle) {
        spotlightId = i;
        floats.push({ id: i, text: '🏯 성 건설!', color: '#f7e4ad' });
        SND.play('build');
        vig = { img: EVENT_ART.castle, kicker: '🏯 축성 완료', title: `${NAMES[i]}에 성곽 완공`, desc: `${pname(cur.owner)}이(가) 지역 다수결 +3점 거점을 확보했습니다.` };
      } else if (!prev.temple && cur.temple) {
        spotlightId = i;
        floats.push({ id: i, text: '⛩️ 사찰 건설!', color: '#f7e4ad' });
        SND.play('build');
        vig = { img: EVENT_ART.castle, kicker: '⛩️ 사찰 건립', title: `${NAMES[i]}에 사찰 완공`, desc: `${pname(cur.owner)}이(가) 지역 다수결 +2점 사찰을 세웠습니다.` };
      } else if (!prev.theater && cur.theater) {
        spotlightId = i;
        floats.push({ id: i, text: '🎭 극장 건설!', color: '#f7e4ad' });
        SND.play('build');
        vig = { img: EVENT_ART.castle, kicker: '🎭 극장 개관', title: `${NAMES[i]}에 극장 완공`, desc: `${pname(cur.owner)}이(가) 문화 거점 극장을 세웠습니다.` };
      } else if (cur.owner === prev.owner && cur.armies > prev.armies) {
        gainedProv = { id: i, diff: cur.armies - prev.armies, owner: cur.owner };
      } else if (cur.owner === prev.owner && cur.armies < prev.armies) {
        lostProv = { id: i, diff: prev.armies - cur.armies, owner: cur.owner };
      }

      if (!prev.revolt && cur.revolt && cur.owner !== null) {
        spotlightId = i;
        const pDiffRice = s.players[cur.owner].rice - before.players[cur.owner].rice;
        const pDiffGold = s.players[cur.owner].gold - before.players[cur.owner].gold;
        SND.play('harvest');
        if (pDiffRice > 0) {
          floats.push({ id: i, text: `🌾 +${pDiffRice}`, color: '#bef264' });
          vig = { img: EVENT_ART.harvest, kicker: '🌾 군량 징발', title: `${NAMES[i]} 쌀 +${pDiffRice} 수확`, desc: `${pname(cur.owner)}이(가) 겨울 군량을 확보했습니다. (반란 표지 +1)` };
        } else if (pDiffGold > 0) {
          floats.push({ id: i, text: `🪙 +${pDiffGold}`, color: '#fde047' });
          vig = { img: EVENT_ART.harvest, kicker: '🪙 군자금 징수', title: `${NAMES[i]} 세금 +${pDiffGold}금`, desc: `${pname(cur.owner)}이(가) 군자금을 걷었습니다. (반란 표지 +1)` };
        } else {
          floats.push({ id: i, text: '🔥 반란표지', color: '#ff8f7a' });
        }
      }
    }

    if (gainedProv) {
      if (lostProv && lostProv.owner === gainedProv.owner && !arrow) {
        arrow = { from: lostProv.id, to: gainedProv.id, color: '#2ecc87' };
        spotlightId = gainedProv.id;
        floats.push({ id: gainedProv.id, text: `🛡️ +${gainedProv.diff} 증원`, color: '#86efac' });
        vig = { img: EVENT_ART.battle, kicker: '🛡️ 병력 재배치', title: `${NAMES[lostProv.id]} → ${NAMES[gainedProv.id]}`, desc: `${pname(gainedProv.owner)} 병력 ${gainedProv.diff}기가 전선으로 이동했습니다.` };
      } else {
        spotlightId = gainedProv.id;
        floats.push({ id: gainedProv.id, text: `⚔️ +${gainedProv.diff} 징병`, color: '#7dd3fc' });
        vig = vig || { img: EVENT_ART.battle, kicker: '⚔️ 병력 징집', title: `${NAMES[gainedProv.id]} +${gainedProv.diff}군 배치`, desc: `${pname(gainedProv.owner)}의 군세가 집결했습니다.` };
      }
    }

    const newMsg = s.log.length > before.logLen ? s.log[s.log.length - 1].msg : '';
    if (newMsg.includes('반란')) {
      SND.play('revolt');
      vig = { img: EVENT_ART.revolt, kicker: '🔥 농민 반란 발발!', title: '민심이 폭발했습니다', desc: newMsg };
    }

    if (vig) ui.vignette = vig;
    if (spotlightId === null && !arrow && floats.length === 0 && !newMsg) return null;
    return { spotlightId, floats, arrow, ticker: newMsg };
  }

  function pump(forceSingleStep) {
    clearTimeout(timer);
    if (!G || ui.mode !== 'PLAY') return;
    const prevPhase = G.s.phase;
    const before = snapshot();
    let r;
    try { r = G.advance(AI, { step: true }); } catch (e) { console.error(e); r = { waiting: 'error' }; }
    const fx = buildFx(before);
    if (fx) ui.fx = fx;
    if (G.s.phase !== prevPhase) {
      SND.play('phase');
      if (G.s.phase === 'PLAN') { ui.fx = null; ui.vignette = null; }
      if (G.s.phase === 'SPECIAL' && G.s.event) {
        const ev = EVENTS.find(x => x.id === G.s.event);
        const evImg = (ev.id === 'unrest' || ev.id === 'famine') ? EVENT_ART.revolt : (ev.id === 'castles' || ev.id === 'offering' || ev.id === 'show') ? EVENT_ART.castle : (ev.id === 'levy' || ev.id === 'limit') ? EVENT_ART.battle : EVENT_ART.harvest;
        ui.vignette = { img: evImg, kicker: '🎴 이번 계절 확정 칙령', title: ev.name, desc: ev.desc };
      }
    }

    save();
    render();
    if (r.stepped && !forceSingleStep && !ui.paused) {
      const delay = reduce ? 0 : (ui.fast ? 380 : 950);
      timer = setTimeout(() => pump(false), delay);
    }
  }

  function human() { return G.s.players.find(p => p.human); }
  function me() { return human().id; }
  const col = pid => (pid === null || pid === undefined || pid === 'N')
    ? { name: '농민군', crest: '農', color: '#6b7280' }
    : COLORS[G.s.players[pid].color];
  const pname = pid => (pid === null || pid === undefined || pid === 'N')
    ? '중립 농민군'
    : (G.s.players[pid].human ? `${col(pid).name}(나)` : `${col(pid).name} 가문`);

  function actionOfProv(provId) {
    return ACTIONS.find(a => ui.draft.slots[a] === provId) || null;
  }

  function ensurePlanProv() {
    if (!G || ui.mode !== 'PLAY' || G.s.phase !== 'PLAN' || G.s.plans[me()]) return;
    const owned = G.owned(me());
    if (owned.length === 0) { ui.planProv = null; return; }
    if (ui.planProv !== null && owned.some(p => p.id === ui.planProv)) return;
    const firstUnassigned = owned.find(p => !actionOfProv(p.id));
    ui.planProv = (firstUnassigned || owned[0]).id;
    ui.sel = ui.planProv;
  }

  // ---------- 전체 렌더 ----------
  function render() {
    if (ui.mode === 'SETUP') return;
    if (ui.mode === 'DRAFT') {
      $('#tower-cnt').textContent = '0';
      $('#bar-mid').innerHTML = `<b>쇼군</b> <span>Phase 0 · 출진 거점 선포 (${ui.draftPicks.length}/3)</span>`;
      renderStepper(0);
      $('#s-coach').innerHTML = `<div>🚩 지도에서 <b>${COLORS[settings.color].name} 가문</b>이 시작할 영토 3곳을 탭하세요 (${ui.draftPicks.length}/3)<small>한 지역에 모이면 지역 다수결(성+3·사찰+2)에 유리합니다!</small></div>`;
      $('#s-players').innerHTML = '';
      renderVignette();
      renderDraftMap();
      $('#s-tower').hidden = true;
      renderDraftPanel();
      $('#s-intel').hidden = true;
      return;
    }

    ensurePlanProv();
    const s = G.s, h = human();
    $('#s-intel').hidden = false;
    $('#tower-cnt').textContent = String(s.tower.length);
    $('#bar-mid').innerHTML = s.phase === 'OVER'
      ? '<b>쇼군</b> <span>천하 통일 결산</span>'
      : `<b>${s.year}년차 ${SEASONS[s.season]}</b> <span>라운드 ${Math.min(s.round, 8)}/8</span><span class="res-line">🪙금 ${h.gold} · 🌾쌀 ${h.rice}/${G.owned(me()).length} · ★${h.vp}점</span>`;

    const phaseIdx = s.phase === 'PLAN' ? 1 : (s.phase === 'SPECIAL' ? 2 : 3);
    renderStepper(phaseIdx);
    renderCoach();
    renderPlayers();
    renderVignette();
    renderMap();
    renderTowerStage();
    renderPanel();
    renderOrder();
    renderInfo();
    renderLog();
    modalCheck();
  }

  function renderStepper(activeStep) {
    const labels = ['0. 거점 선포', '1. 군사 회의', '2. 입찰·칙령', '3. 전장 전개'];
    $('#s-stepper').innerHTML = labels.map((lbl, idx) => {
      const cls = ['ps-item', idx === activeStep ? 'active' : '', idx < activeStep ? 'done' : ''].filter(Boolean).join(' ');
      return `<div class="${cls}">${lbl}</div>`;
    }).join('');
  }

  function renderVignette() {
    const el = $('#s-vignette');
    if (!ui.vignette) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<div class="vignette-card">
      <img class="vignette-img" src="${ui.vignette.img}" alt="">
      <div class="vignette-grad"></div>
      <div class="vignette-body">
        <span class="vig-kicker">${ui.vignette.kicker}</span>
        <div class="vig-title">${ui.vignette.title}</div>
        <div class="vig-desc">${ui.vignette.desc}</div>
      </div>
    </div>`;
  }

  function renderCoach() {
    const s = G.s, el = $('#s-coach');
    if (s.phase === 'OVER') {
      el.innerHTML = `<div>🏆 천하 통일 완료! 승자: ${pname(s.result.winner)}</div>`;
      return;
    }
    if (s.phase === 'PLAN' && !s.plans[me()]) {
      const owned = G.owned(me());
      const assigned = owned.filter(p => actionOfProv(p.id)).length;
      if (assigned < owned.length) {
        el.innerHTML = `<div>👉 지도에서 금색 테두리 <b>내 영토</b>를 탭하고 명령을 고르세요 (${assigned}/${owned.length})<small>겨울에 내 영토(${owned.length}곳)만큼 쌀이 필요합니다 · 현재 쌀 ${human().rice}</small></div>`;
      } else {
        el.innerHTML = `<div>✅ 모든 내 영토(${owned.length}곳) 명령 완료! 입찰액을 정하고 <b>[군령 선포 ▶]</b>을 누르세요.</div>`;
      }
      return;
    }
    if (s.phase === 'SPECIAL') {
      const pe = s.pending, mine = pe && G.isHuman(pe.player);
      el.innerHTML = mine
        ? `<div>👑 내 차례! 아래에서 이번 라운드 <b>턴 순서·특수 카드</b>를 고르세요.</div>`
        : `<div>👑 입찰 순서대로 다른 다이묘들이 특수 카드를 고르는 중…</div>`;
      return;
    }
    if (s.pending && s.pending.kind === 'order' && G.isHuman(s.pending.player)) {
      const pe = s.pending;
      el.innerHTML = `<div>🚩 <b>${NAMES[pe.from]}</b>에서 출진! 지도에서 붉게/초록빛으로 빛나는 인접 땅을 탭하세요.</div>`;
      return;
    }
    const cur = s.phase === 'EXEC' ? G.currentExec() : null;
    const msg = cur ? `${ACTION_ICONS[cur.action] || ''} [${Math.min(s.execIdx + 1, 10)}/10 ${ACTION_INFO[cur.action].ko}] ${pname(cur.player)} 실행 중` : '전장 전개 중…';
    el.innerHTML = `<div>⚔️ ${msg}<small>${(ui.fx && ui.fx.ticker) || lastLine()}</small></div>`;
  }

  function renderPlayers() {
    const s = G.s;
    const cur = s.phase === 'EXEC' ? G.currentExec() : null;
    $('#s-players').innerHTML = `<div class="pl">${s.players.map(p => {
      const c = col(p.id);
      const sp = p.special ? SPECIALS.find(x => x.id === p.special).ko.split('·')[0].trim() : `땅 ${G.owned(p.id).length}`;
      const acting = cur && cur.player === p.id;
      return `<div class="pc ${p.human ? 'me' : ''} ${acting ? 'acting' : ''}" style="--oc:${c.color}">
        <div class="pc-top"><span><i class="pc-crest">${c.crest}</i><b>${c.name}</b></span><span class="pc-vp">★${p.vp}</span></div>
        <div class="pc-res"><span>🪙${p.gold}</span><span>🌾${p.rice}</span><span>⚔️${G.armiesOf(p.id)}</span></div>
        <div class="pc-sub">${s.phase === 'PLAN' ? (s.plans[p.id] ? '✔ 군령완료' : `땅 ${G.owned(p.id).length}`) : sp}</div>
      </div>`;
    }).join('')}</div>`;
  }

  // ---------- Phase 0 거점 선택용 우키요에 고지도 ----------
  function renderDraftMap() {
    const active = new Set(activeIdsForN(settings.n));
    const myCol = COLORS[settings.color];
    let nodesSvg = '';
    for (let i = 0; i < 20; i++) {
      const c = PROVINCE_COORDS[i];
      const regCol = REGION_COLORS[Math.floor(i / 4)];
      const isAct = active.has(i);
      const isPicked = ui.draftPicks.includes(i);
      const cls = ['pnode', !isAct ? 'off' : '', isPicked ? 'draft-pick' : ''].filter(Boolean).join(' ');
      const fill = isPicked ? myCol.color : 'rgba(30, 26, 38, 0.85)';
      const nameW = NAMES[i].length * 14 + 14;
      nodesSvg += `<g class="${cls}" data-act="draftProv" data-id="${i}" role="button" tabindex="${isAct ? 0 : -1}">
        ${isPicked ? `<circle class="pulse-ring" cx="${c.x}" cy="${c.y}" r="22"/>` : ''}
        <circle cx="${c.x}" cy="${c.y}" r="24" fill="${regCol}" fill-opacity="0.28" stroke="${regCol}" stroke-width="2"/>
        <circle class="ring-main" cx="${c.x}" cy="${c.y}" r="18" fill="${fill}" stroke="rgba(255,255,255,0.7)" stroke-width="2"/>
        <text class="army-txt" x="${c.x}" y="${c.y}">${isPicked ? myCol.crest : (isAct ? '+' : '×')}</text>
        <rect class="name-bg" x="${c.x - nameW / 2}" y="${c.y + 19}" width="${nameW}" height="20"/>
        <text class="name-txt" x="${c.x}" y="${c.y + 29}">${NAMES[i]}</text>
      </g>`;
    }

    const regionPills = REGIONS.map((r, idx) => `<span class="rp"><i style="background:${REGION_COLORS[idx]}"></i>${r.name}</span>`).join('');
    $('#s-map').innerHTML = `<section class="panel map-panel">
      <div class="map-head"><h2>🗺️ 전국시대 고지도 — 거점 3곳 선택</h2><div class="region-pills">${regionPills}</div></div>
      <div class="svg-map-wrap">
        <svg class="japan-svg" viewBox="0 0 800 450">
          <defs><filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
          <image href="../assets/shogun/map-japan.jpg" x="0" y="0" width="800" height="450" preserveAspectRatio="xMidYMid slice"/>
          ${nodesSvg}
        </svg>
      </div>
    </section>`;
  }

  function renderDraftPanel() {
    const presets = settings.n === 3
      ? [
          { name: '주고쿠·시코쿠 본영', ids: [4, 5, 6] },
          { name: '긴키 교토 본영', ids: [8, 9, 11] },
          { name: '주부 오와리 본영', ids: [12, 13, 15] }
        ]
      : [
          { name: '규슈 사쓰마 본영', ids: [0, 2, 3] },
          { name: '주고쿠·시코쿠 본영', ids: [4, 5, 6] },
          { name: '긴키 교토 본영', ids: [8, 9, 11] },
          { name: '주부 오와리 본영', ids: [12, 13, 15] },
          { name: '간토·도호쿠 본영', ids: [16, 17, 19] }
        ];
    const presetBtns = presets.map((pr, idx) => `<button type="button" class="mp-pill" data-act="draftPreset" data-ids="${pr.ids.join(',')}">${pr.name}</button>`).join('');
    const pickedNames = ui.draftPicks.length ? ui.draftPicks.map(id => NAMES[id]).join(' · ') : '아직 선택 안 함';

    $('#s-panel').innerHTML = `<section class="panel">
      <h2>🚩 시작 거점 확정 (${ui.draftPicks.length}/3)</h2>
      <p class="note">선택된 거점: <b style="color:var(--gold-soft)">${pickedNames}</b></p>
      <div class="preset-row">${presetBtns}</div>
      <div class="row">
        <button type="button" class="btn ghost" data-act="draftRandom">🎲 무작위 배치</button>
        <button type="button" class="btn primary" data-act="confirmDraft" ${ui.draftPicks.length < 3 ? 'disabled' : ''}>이 거점으로 개전 ▶</button>
      </div>
    </section>`;
  }

  // ---------- 본 게임 우키요에 고지도 ----------
  function nbSet() { return new Set(ui.sel === null ? [] : G.neighbors(ui.sel).map(e => e.to)); }
  function tgSet() {
    const pe = G.s.pending;
    if (pe && pe.kind === 'order' && G.isHuman(pe.player)) return new Set(G.legalOrders(pe.player, pe.from, pe.friendly).map(o => o.to));
    return new Set();
  }

  function renderMap() {
    const s = G.s;
    const nbs = nbSet(), tgs = tgSet();
    const pe = s.pending;
    const isHumanOrder = pe && pe.kind === 'order' && G.isHuman(pe.player);

    const drawn = new Set();
    let roadsSvg = '';
    for (let i = 0; i < s.prov.length; i++) {
      if (!s.prov[i].active) continue;
      for (const e of G.neighbors(i)) {
        const j = e.to;
        if (!s.prov[j].active) continue;
        const key = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (drawn.has(key)) continue;
        drawn.add(key);
        const a = PROVINCE_COORDS[i], b = PROVINCE_COORDS[j];
        const isActiveEdge = (ui.sel === i || ui.sel === j) || (isHumanOrder && ((pe.from === i && tgs.has(j)) || (pe.from === j && tgs.has(i))));
        if (e.sea) {
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 28;
          roadsSvg += `<path class="road-sea ${isActiveEdge ? 'road-active' : ''}" d="M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}"/>`;
        } else {
          roadsSvg += `<line class="road-land ${isActiveEdge ? 'road-active' : ''}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
        }
      }
    }

    let arrowSvg = '';
    if (ui.fx && ui.fx.arrow) {
      const a = PROVINCE_COORDS[ui.fx.arrow.from], b = PROVINCE_COORDS[ui.fx.arrow.to];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 26;
      arrowSvg = `<path class="march-arrow" style="stroke:${ui.fx.arrow.color}" d="M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}" marker-end="url(#arrowHead)"/>`;
    }

    let nodesSvg = '';
    for (let i = 0; i < s.prov.length; i++) {
      const p = s.prov[i];
      const c = PROVINCE_COORDS[i];
      const regCol = REGION_COLORS[Math.floor(i / 4)];
      const isMine = p.owner === me();
      const assignedAct = (s.phase === 'PLAN' && isMine) ? actionOfProv(i) : null;
      const needsPlan = s.phase === 'PLAN' && !s.plans[me()] && isMine && !assignedAct;
      const isTarget = tgs.has(i);
      const isFriendlyTg = isTarget && isMine;
      const isSpotlight = ui.fx && ui.fx.spotlightId === i;

      const cls = [
        'pnode', !p.active ? 'off' : '', isMine ? 'mine' : '', needsPlan ? 'needs-plan' : '',
        ui.sel === i ? 'sel' : '', nbs.has(i) ? 'nb' : '', isTarget ? 'tg' : '',
        isFriendlyTg ? 'friendly-tg' : '', isSpotlight ? 'spotlight' : ''
      ].filter(Boolean).join(' ');

      const ownerInfo = col(p.owner);
      const fill = p.owner === null ? '#4b4658' : ownerInfo.color;
      const bStr = `${p.castle ? '🏯' : ''}${p.temple ? '⛩️' : ''}${p.theater ? '🎭' : ''}${p.revolt ? '🔥' : ''}`;
      const nameW = NAMES[i].length * 14 + 14;

      nodesSvg += `<g class="${cls}" data-act="prov" data-id="${i}" role="button" tabindex="${p.active ? 0 : -1}" aria-label="${NAMES[i]} ${pname(p.owner)} 병력 ${p.armies}">
        ${needsPlan ? `<circle class="pulse-ring" cx="${c.x}" cy="${c.y}" r="22"/>` : ''}
        ${isSpotlight ? `<circle class="spot-ring" cx="${c.x}" cy="${c.y}" r="25"/>` : ''}
        <circle cx="${c.x}" cy="${c.y}" r="24" fill="${regCol}" fill-opacity="0.28" stroke="${regCol}" stroke-width="2"/>
        <circle class="ring-main" cx="${c.x}" cy="${c.y}" r="18" fill="${fill}" stroke="rgba(255,255,255,0.75)" stroke-width="2"/>
        ${p.owner !== null ? `<text class="crest-mini" x="${c.x}" y="${c.y - 8}">${ownerInfo.crest}</text><text class="army-txt" x="${c.x}" y="${c.y + 6}">${p.armies}</text>` : `<text class="army-txt" x="${c.x}" y="${c.y}">${p.active ? p.armies : '×'}</text>`}
        ${bStr ? `<text class="bldg-txt" x="${c.x}" y="${c.y - 25}">${bStr}</text>` : ''}
        ${assignedAct ? `<circle class="act-badge-bg" cx="${c.x + 19}" cy="${c.y - 16}" r="12"/><text class="act-badge-ico" x="${c.x + 19}" y="${c.y - 16}">${ACTION_ICONS[assignedAct]}</text>` : ''}
        <rect class="name-bg" x="${c.x - nameW / 2}" y="${c.y + 19}" width="${nameW}" height="20"/>
        <text class="name-txt" x="${c.x}" y="${c.y + 29}">${NAMES[i]}</text>
      </g>`;
    }

    let fxSvg = '';
    if (ui.fx && ui.fx.floats) {
      fxSvg = ui.fx.floats.map(f => {
        const c = PROVINCE_COORDS[f.id];
        return `<text class="fx-float" x="${c.x}" y="${c.y - 32}" fill="${f.color}">${f.text}</text>`;
      }).join('');
    }

    const regionPills = REGIONS.map((r, idx) => `<span class="rp"><i style="background:${REGION_COLORS[idx]}"></i>${r.name}</span>`).join('');

    $('#s-map').innerHTML = `<section class="panel map-panel" aria-label="전국시대 일본 지도">
      <div class="map-head">
        <h2>🗺️ 전국시대 일본 지도 <small class="note">(${s.side === 'moon' ? '달 면' : '해 면'})</small></h2>
        <div class="region-pills">${regionPills}</div>
      </div>
      <div class="svg-map-wrap">
        <svg class="japan-svg" viewBox="0 0 800 450" aria-label="쇼군 일본 열도 고지도">
          <defs>
            <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="4" result="b"/>
              <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <marker id="arrowHead" markerWidth="10" markerHeight="10" refX="6" refY="4" orient="auto">
              <polygon points="0 0, 8 4, 0 8" fill="#ff5e4d"/>
            </marker>
          </defs>
          <image href="../assets/shogun/map-japan.jpg" x="0" y="0" width="800" height="450" preserveAspectRatio="xMidYMid slice"/>
          ${roadsSvg}
          ${arrowSvg}
          ${nodesSvg}
          ${fxSvg}
        </svg>
      </div>
      <div class="det" id="det">${detail()}</div>
    </section>`;
  }

  function detail() {
    if (ui.sel === null) return '영토를 탭하면 인접 도로·해로(🌊)와 수확량을 볼 수 있습니다.';
    const id = ui.sel, p = G.s.prov[id], y = G.yields(id);
    const nbs = G.neighbors(id).map(e => NAMES[e.to] + (e.sea ? '🌊' : '')).join(', ');
    return `<b>${NAMES[id]}</b> (${REGIONS[Math.floor(id / 4)].name}) · ${p.owner === null ? '중립 농민 2' : `${pname(p.owner)} 병력 ${p.armies}`} · 🌾쌀 ${y.rice} 🪙세금 ${y.tax}${p.revolt ? ' · <b style="color:#ff8f80">🔥반란표지</b>' : ''}<br>인접: ${nbs}`;
  }

  // ---------- 큐브 타워 전투 극장 ----------
  function renderTowerStage() {
    const s = G.s, el = $('#s-tower');
    if (!s.lastBattle || ui.towerDismissed) { el.hidden = true; return; }
    const b = s.lastBattle;
    const attC = col(b.att), defC = col(b.def);
    const attPips = Array.from({ length: b.oa }, (_, idx) => `<i class="pip" style="background:${attC.color};animation-delay:${idx * 45}ms"></i>`).join('');
    const defPips = Array.from({ length: b.od }, (_, idx) => `<i class="pip" style="background:${defC.color};animation-delay:${idx * 45}ms"></i>`).join('');
    const stuckPips = s.tower.map(c => `<i class="pip" style="background:${col(c).color};animation:none"></i>`).join('');
    const verdict = b.attWins ? `🔥 ${pname(b.att)} 점령 성공! (${NAMES[b.to]})` : `🛡️ ${pname(b.def)} 방어 성공!`;

    el.hidden = false;
    el.innerHTML = `<section class="tower-stage" aria-live="polite">
      <div class="ts-head">
        <span class="ts-tag">🗼 큐브 타워 낙하 결과</span>
        <span class="ts-prov">${NAMES[b.from]} → ${NAMES[b.to]}</span>
        <button class="ts-close" type="button" data-act="closeTower" aria-label="전투창 닫기">✕</button>
      </div>
      <div class="ts-grid">
        <div class="ts-side ${b.attWins ? 'win' : ''}">
          <div class="ts-name" style="color:${attC.color}">${attC.crest} ${pname(b.att)}</div>
          <div class="ts-num">${b.oa}</div>
          <div class="ts-pips">${attPips || '<small style="color:var(--muted)">0</small>'}</div>
        </div>
        <div class="ts-mid"><div class="ts-ico">🗼</div><small style="color:var(--gold);font-weight:800">VS</small></div>
        <div class="ts-side ${!b.attWins ? 'win' : ''}">
          <div class="ts-name" style="color:${defC.color}">${defC.crest} ${pname(b.def)}</div>
          <div class="ts-num">${b.od}</div>
          <div class="ts-pips">${defPips || '<small style="color:var(--muted)">0</small>'}</div>
        </div>
      </div>
      <div class="ts-foot">${verdict}</div>
      <div class="ts-stuck">타워 안 잔류 (${s.tower.length}개): ${stuckPips || '비어 있음'}</div>
    </section>`;
  }

  // ---------- 하단 페이즈별 전용 컨트롤 ----------
  function renderPanel() {
    const s = G.s, el = $('#s-panel');
    if (s.phase === 'OVER') {
      el.innerHTML = `<section class="panel"><h2>🏆 천하 통일 완료</h2><p>최종 승자: <b>${pname(s.result.winner)}</b> (${s.players[s.result.winner].vp}점)</p><button class="btn primary" data-act="newgame" style="width:100%">새 캠페인 시작</button></section>`;
      return;
    }
    if (s.phase === 'PLAN' && !s.plans[me()]) { el.innerHTML = planHtml(); return; }
    if (s.phase === 'SPECIAL') { el.innerHTML = specialHtml(); return; }
    if (s.pending && s.pending.kind === 'order' && G.isHuman(s.pending.player)) { el.innerHTML = orderHtml(); return; }

    const cur = s.phase === 'EXEC' ? G.currentExec() : null;
    el.innerHTML = `<section class="panel" aria-live="polite">
      <h2>⚔️ 전장 전개 컨트롤</h2>
      <p class="note">${cur ? `${ACTION_ICONS[cur.action] || ''} ${pname(cur.player)} — ${ACTION_INFO[cur.action].ko}` : '다음 군령 준비 중…'}</p>
      <div class="sim-controls">
        <button type="button" class="btn ghost" data-act="togglePause">${ui.paused ? '▶ 계속 재생' : '⏸ 일시정지'}</button>
        <button type="button" class="btn ghost" data-act="stepOnce">⏭ 한 단계</button>
        <button type="button" class="btn ghost" data-act="toggleSpeed">${ui.fast ? '⚡ 2x 빠름' : '🐢 1x 보통'}</button>
      </div>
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
        if (a === 'rice') sub = `쌀 +${curYield.rice}${curProv.revolt ? ' · <span class="ab-warn">⚠️반란!</span>' : ''}`;
        else if (a === 'tax') sub = `금 +${curYield.tax}${curProv.revolt ? ' · <span class="ab-warn">⚠️반란!</span>' : ''}`;
        else if (a === 'castle') sub = curProv.castle ? '이미 성 있음' : '금 3 → 성 (+3 다수결)';
        else if (a === 'temple') sub = curProv.temple ? '이미 사찰 있음' : '금 2 → 사찰 (+2 다수결)';
        else if (a === 'theater') sub = curProv.theater ? '이미 극장 있음' : '금 1 → 극장 (+1 다수결)';
        else if (a === 'deploy5') sub = '금 3 → 병력 +5';
        else if (a === 'deploy3') sub = '금 2 → 병력 +3';
        else if (a === 'deploy1move') sub = '금 1 → 병력 +1 & 아군이동';
        else if (a === 'battleMoveA' || a === 'battleMoveB') sub = curProv.armies <= 1 ? '<span class="ab-warn">병력 2이상 필요</span>' : `최대 ${curProv.armies - 1}군 출진`;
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

    return `<section class="panel" aria-label="군사 회의 명령 패널">
      <h2>🎯 Phase 1 · 군사 회의 <button type="button" class="btn small ghost" data-act="auto">✨ AI 추천</button></h2>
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
        <button type="button" class="btn primary" data-act="confirm" style="flex:1">군령 선포 ▶</button>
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
      <h2>👑 Phase 2 · 턴 순서 &amp; 특수 카드</h2>
      <p class="note">입찰 순위: ${order}</p>
      <div class="sp">${cards}</div>
    </section>`;
  }

  function orderHtml() {
    const s = G.s, pe = s.pending, legal = G.legalOrders(pe.player, pe.from, pe.friendly), from = s.prov[pe.from];
    if (!legal.find(o => o.to === ui.target)) { ui.target = legal[0].to; ui.count = legal[0].max; }
    const cur = legal.find(o => o.to === ui.target);
    ui.count = Math.max(1, Math.min(ui.count, cur.max));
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
      <h2>🚩 ${NAMES[pe.from]} 출진 명령 (보유 ${from.armies}군 · 1군 잔류)</h2>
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
    $('#s-order').innerHTML = `<div class="strip">${cells}</div>`;
  }

  function evCard(id, cls) {
    const e = EVENTS.find(x => x.id === id);
    return `<div class="evc ${cls || ''}"><b>${e.name}</b>${e.desc}</div>`;
  }

  function renderInfo() {
    const s = G.s;
    let html = '';
    if (s.phase === 'PLAN' && s.cands) html += `<div class="ev">${s.cands.map(c => evCard(c)).join('')}</div>`;
    else if (s.cands) html += `<div class="ev">${s.cands.map(c => evCard(c, c === s.event ? 'pick' : 'dim')).join('')}</div>`;
    if (s.winterEvent) {
      const w = WINTER_EVENTS.find(x => x.id === s.winterEvent);
      html += `<p class="note" style="margin-top:6px">❄️ 지난 겨울: ${w.name} — ${w.desc}</p>`;
    }
    $('#s-info').innerHTML = html;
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
      openModal(`<img class="modal-art" src="${EVENT_ART.revolt}" alt="">
        <h2 id="modal-h">❄️ ${s.lastScore.year}년차 겨울 결산</h2>
        <table><thead><tr><th>가문</th><th>땅</th><th>건물</th><th>지역</th><th>+점</th><th>누계</th></tr></thead>
        <tbody>${s.players.map(p => `<tr><td><b style="color:${col(p.id).color}">${col(p.id).crest}</b> ${pname(p.id)}</td><td>${rows[p.id].prov}</td><td>${rows[p.id].build}</td><td>${rows[p.id].region}</td><td><b>+${rows[p.id].total}</b></td><td style="color:var(--gold-soft)"><b>${p.vp}</b></td></tr>`).join('')}</tbody></table>
        <p class="note">영토 1점 · 건물 1점 · 지역별 성 3 / 사찰 2 / 극장 1 최다 보유 (동률은 -1점).</p>
        <button class="btn primary" data-act="closeModal" style="width:100%">다음 해 출진 ▶</button>`);
    } else if (s.phase === 'OVER' && !ui.overShown && $('#modal').hidden) {
      ui.overShown = true; save(); SND.play('win');
      openModal(`<img class="modal-art" src="${EVENT_ART.hero}" alt="">
        <h2 id="modal-h">🏆 천하 통일 결산</h2>
        <p>최종 쇼군: <b style="color:var(--gold-soft)">${pname(s.result.winner)}</b></p>
        <ol>${s.result.ranking.map(i => `<li><b style="color:${col(i).color}">${col(i).crest} ${pname(i)}</b> — ${s.players[i].vp}점 (잔여 금 ${s.players[i].gold})</li>`).join('')}</ol>
        <button class="btn primary" data-act="newgame" style="width:100%">새 캠페인 시작</button>
        <button class="btn ghost" data-act="closeModal" style="width:100%;margin-top:6px">닫기</button>`);
    }
  }

  function rulesHtml() {
    return `<h2 id="modal-h">쇼군 (Shogun) 전장 지휘 가이드</h2>
      <h3>0단계 · 거점 선포</h3>
      <p class="note">내 가문(오다·다케다·우에스기·도쿠가와·모리)을 고르고 일본 지도에서 시작 영토 3곳을 직접 선택합니다.</p>
      <h3>1단계 · 군사 회의 (비밀 계획)</h3>
      <p class="note">금색 테두리 내 영토를 탭해 쌀·세금·징병·건설·진군 중 1개를 배정하고, 턴 순서 입찰액을 정해 선포합니다.</p>
      <h3>2단계 · 입찰·칙령 &amp; 3단계 · 전장 전개</h3>
      <p class="note">입찰 순위대로 특수 카드를 고른 뒤, 10개 행동이 일본 전역에서 실시간 실행됩니다. 전투는 <b>🗼 큐브 타워</b>로 결판납니다!</p>
      <h3>겨울 결산 (총 2년)</h3>
      <p class="note">겨울마다 내 영토 수만큼 쌀이 필요하며, 영토(1)·건물(1)·지역별 최다 건물(성3·사찰2·극장1) 점수를 합산합니다.</p>
      <button class="btn primary" data-act="closeModal" style="width:100%;margin-top:8px">닫기</button>`;
  }

  // ---------- 이벤트 ----------
  function act(ev) {
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, d = b.dataset;
    if (a !== 'sound') SND.play('click');

    switch (a) {
      case 'seed': settings.seed = 1 + Math.floor(Math.random() * 99999); $('#seed').value = settings.seed; store.set(SETK, settings); return;
      case 'goDraft': enterDraft(); return;
      case 'draftProv': {
        const id = +d.id;
        if (!activeIdsForN(settings.n).includes(id)) return;
        const idx = ui.draftPicks.indexOf(id);
        if (idx >= 0) ui.draftPicks.splice(idx, 1);
        else if (ui.draftPicks.length < 3) ui.draftPicks.push(id);
        render();
        return;
      }
      case 'draftPreset': {
        ui.draftPicks = d.ids.split(',').map(Number);
        render();
        return;
      }
      case 'draftRandom': launchGameFromDraft([]); return;
      case 'confirmDraft': if (ui.draftPicks.length === 3) launchGameFromDraft(ui.draftPicks.slice()); return;
      case 'resume': if (load()) { $('#setup').hidden = true; $('#game').hidden = false; pump(false); } return;
      case 'rules': openModal(rulesHtml()); return;
      case 'closeModal': closeModal(); return;
      case 'sound': b.setAttribute('aria-pressed', String(SND.toggle())); return;
      case 'log': $('#drawer').hidden = false; return;
      case 'closeLog': $('#drawer').hidden = true; return;
      case 'closeTower': ui.towerDismissed = true; renderTowerStage(); return;
      case 'togglePause': ui.paused = !ui.paused; renderPanel(); if (!ui.paused) pump(false); return;
      case 'stepOnce': ui.paused = true; pump(true); return;
      case 'toggleSpeed': ui.fast = !ui.fast; renderPanel(); return;
      case 'towerInfo':
        if (G) openModal(`<h2 id="modal-h">🗼 큐브 타워 상태</h2><p>현재 타워 안에 걸려 있는 큐브는 <b>${G.s.tower.length}개</b>입니다.</p><p class="note">다음 전투나 반란이 일어날 때 이 큐브들이 함께 쏟아져 승패를 뒤집을 수 있습니다!</p><button class="btn primary" data-act="closeModal" style="width:100%">닫기</button>`);
        return;
      case 'newgame':
        if (!G || G.s.phase === 'OVER' || confirm('진행 중인 게임을 버리고 새로 시작할까요?')) {
          clearTimeout(timer); G = null; ui.mode = 'SETUP'; store.del(SAVE); closeModal();
          $('#game').hidden = true; $('#setup').hidden = false; renderSetup(); window.scrollTo(0, 0);
        }
        return;
    }

    if (!G || ui.mode !== 'PLAY') return;
    const s = G.s;
    switch (a) {
      case 'prov': {
        const id = +d.id;
        const pe = s.pending;
        if (pe && pe.kind === 'order' && G.isHuman(pe.player) && tgSet().has(id)) {
          ui.target = id;
          const o = G.legalOrders(pe.player, pe.from, pe.friendly).find(x => x.to === id);
          ui.count = o.max; ui.sel = id;
          break;
        }
        ui.sel = id;
        if (s.phase === 'PLAN' && !s.plans[me()] && s.prov[id].owner === me()) ui.planProv = id;
        break;
      }
      case 'pickProv': { ui.planProv = +d.id; ui.sel = +d.id; break; }
      case 'assignAct': {
        if (ui.planProv === null) break;
        const aid = d.a, sl = ui.draft.slots;
        const wasHere = sl[aid] === ui.planProv;
        ACTIONS.forEach(x => { if (sl[x] === ui.planProv) sl[x] = null; });
        if (!wasHere) {
          sl[aid] = ui.planProv;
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
        ui.draft = { slots: {}, bid: 0 }; ui.planProv = null; ui.paused = false;
        SND.play('phase');
        pump(false);
        return;
      }
      case 'special': {
        const r = G.chooseSpecial(me(), d.id);
        if (!r.ok) { alert(r.error); return; }
        ui.paused = false;
        SND.play('phase');
        pump(false);
        return;
      }
      case 'target': {
        ui.target = +d.id; ui.sel = ui.target;
        ui.count = G.legalOrders(me(), s.pending.from, s.pending.friendly).find(o => o.to === ui.target).max;
        break;
      }
      case 'cnt+': ui.count++; break;
      case 'cnt-': ui.count = Math.max(1, ui.count - 1); break;
      case 'cntmax': ui.count = 999; break;
      case 'go': {
        const before = snapshot();
        const r = G.submitOrder(me(), { to: ui.target, count: ui.count });
        if (!r.ok) { alert(r.error); return; }
        ui.fx = buildFx(before);
        ui.target = null; ui.paused = false;
        pump(false);
        return;
      }
      case 'hold': G.skipOrder(me()); ui.target = null; ui.paused = false; pump(false); return;
    }
    save();
    render();
  }

  document.addEventListener('click', act);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); $('#drawer').hidden = true; } });
  $('#sound-btn').setAttribute('aria-pressed', String(SND.isOn()));
  renderSetup();
  if (store.get(SAVE) && load()) { $('#setup').hidden = true; $('#game').hidden = false; pump(false); }
  window.__shogun = { get game() { return G; }, launchGameFromDraft, enterDraft, pump, render };
})();
