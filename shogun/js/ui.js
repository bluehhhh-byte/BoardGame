/* 쇼군 UI v5 — 코에이 노부나가의 야망 스타일: 풀스크린 100dvh 일본 지도 · 드래그/줌 카메라 · 성곽+사시모노 깃발 · 행군 유닛 애니메이션 · 다이묘 초상화 컷인 */
(function () {
  'use strict';
  const E = window.ShogunEngine, AI = window.ShogunAI, SND = window.ShogunAudio;
  const { ShogunGame, ACTIONS, ACTION_INFO, SPECIALS, EVENTS, WINTER_EVENTS, SEASONS, COLORS, REGIONS, NAMES } = E;
  const SAVE = 'shogun-save-v3', SETK = 'shogun-settings-v3';
  const $ = s => document.querySelector(s);
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const DAIMYO_META = [
    { full: '오다 노부나가', sym: 'ODA', img: '../assets/shogun/oda.jpg', quote: '“천하포무! 주저하는 자에게 천하는 없다.”', warcry: '전군 출진하라! 천하포무!' },
    { full: '다케다 신겐', sym: 'TKD', img: '../assets/shogun/takeda.jpg', quote: '“풍림화산! 바람처럼 빠르고 불처럼 몰아쳐라.”', warcry: '풍림화산의 기세로 짓밟아라!' },
    { full: '우에스기 겐신', sym: 'USG', img: '../assets/shogun/uesugi.jpg', quote: '“비사문천의 의로움으로 난세를 평정하리라.”', warcry: '비사문천의 검을 받아라!' },
    { full: '도쿠가와 이에야스', sym: 'TKG', img: '../assets/shogun/tokugawa.jpg', quote: '“때를 기다려 단단히 쌓고 천하를 품겠노라.”', warcry: '굳건히 나아가 승기를 잡아라!' },
    { full: '모리 모토나리', sym: 'MRI', img: '../assets/shogun/mori.jpg', quote: '“세 개의 화살처럼 지략으로 대적을 꺾으리라.”', warcry: '치밀한 계책으로 적진을 무너뜨려라!' }
  ];

  const ACTION_ICONS = {
    castle: '🏯', temple: '⛩️', theater: '🎭',
    rice: '🌾', tax: '🪙',
    deploy5: '⚔️', deploy3: '🛡️', deploy1move: '🏃',
    battleMoveA: '🚩', battleMoveB: '🔥'
  };

  const REGION_COLORS = ['#ef4444', '#f59e0b', '#a855f7', '#10b981', '#38bdf8'];

  // 16:9 우키요에 일본 고지도 (viewBox 960 x 540) 정밀 좌표
  const PROVINCE_COORDS = [
    // 0~3 규슈
    { x: 134, y: 344 }, // 0 히젠
    { x: 198, y: 360 }, // 1 분고
    { x: 138, y: 412 }, // 2 히고
    { x: 184, y: 460 }, // 3 사쓰마
    // 4~7 주고쿠·시코쿠
    { x: 288, y: 392 }, // 4 이요
    { x: 364, y: 404 }, // 5 도사
    { x: 292, y: 318 }, // 6 아키
    { x: 352, y: 288 }, // 7 이즈모
    // 8~11 긴키
    { x: 460, y: 312 }, // 8 야마시로
    { x: 426, y: 352 }, // 9 셋쓰
    { x: 460, y: 406 }, // 10 야마토
    { x: 508, y: 326 }, // 11 오미
    // 12~15 주부
    { x: 544, y: 376 }, // 12 오와리
    { x: 562, y: 308 }, // 13 미노
    { x: 628, y: 248 }, // 14 에치고
    { x: 618, y: 340 }, // 15 가이
    // 16~19 간토·도호쿠
    { x: 682, y: 388 }, // 16 사가미
    { x: 724, y: 318 }, // 17 시모사
    { x: 754, y: 214 }, // 18 데와
    { x: 826, y: 142 }  // 19 무쓰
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
  let cam = { x: 0, y: 0, scale: 1 };
  let drag = { on: false, sx: 0, sy: 0, cx: 0, cy: 0, moved: false };

  let ui = {
    mode: 'SETUP', // SETUP | DRAFT | PLAY
    draftPicks: [],
    sel: null,
    sheetOpen: false,
    draft: { slots: {}, bid: 0 },
    target: null,
    count: 1,
    seenYear: 0,
    overShown: false,
    lastBattleKey: null,
    towerOpen: false,
    paused: false,
    fast: false,
    fx: null,
    cutin: null,
    marketOpen: false,
    marketTab: 'total', // total | econ | mil | cult
    marketHistory: []   // [{ round, data: [{econ, mil, cult, total}] }]
  };
  let settings = Object.assign({ n: 4, color: 0, seed: 1 + Math.floor(Math.random() * 99999), side: 'sun' }, store.get(SETK) || {});

  function save() {
    if (G && ui.mode === 'PLAY') {
      store.set(SAVE, { s: G.serialize(), ui: { draft: ui.draft, seenYear: ui.seenYear, overShown: ui.overShown, marketHistory: ui.marketHistory } });
    }
  }
  function load() {
    const d = store.get(SAVE); if (!d || !d.s) return false;
    try {
      G = ShogunGame.restore(d.s);
      Object.assign(ui, d.ui || {});
      ui.mode = 'PLAY'; ui.sel = null; ui.sheetOpen = false; ui.target = null;
      ui.towerOpen = false; ui.paused = false; ui.fx = null; ui.cutin = null; ui.marketOpen = false;
      if (!Array.isArray(ui.marketHistory) || ui.marketHistory.length === 0) { ui.marketHistory = []; recordMarketPoint(true); }
      return true;
    } catch (e) { store.del(SAVE); return false; }
  }

  // ---------- 실시간 국력 시황(경제·군사·문화) 스냅샷 ----------
  function computeMetrics() {
    return G.s.players.map(p => {
      const owned = G.owned(p.id);
      let ySum = 0, castles = 0, temples = 0, theaters = 0;
      for (const pr of owned) {
        const y = G.yields(pr.id);
        ySum += y.rice + y.tax;
        if (pr.castle) castles++;
        if (pr.temple) temples++;
        if (pr.theater) theaters++;
      }
      const armies = G.armiesOf(p.id);
      const econ = Math.round((p.gold + p.rice * 1.5 + ySum) * 10) / 10;
      const mil = armies * 2 + owned.length * 3;
      const cult = Math.round((castles * 4 + temples * 3 + theaters * 2 + p.vp * 1.5) * 10) / 10;
      const total = Math.round((econ + mil + cult) * 10) / 10;
      return { econ, mil, cult, total };
    });
  }

  function recordMarketPoint(force) {
    if (!G) return;
    const data = computeMetrics();
    const last = ui.marketHistory[ui.marketHistory.length - 1];
    if (!force && last && last.data.every((m, i) => m.total === data[i].total && m.econ === data[i].econ && m.mil === data[i].mil)) {
      return;
    }
    ui.marketHistory.push({ round: G.s.round, data });
    if (ui.marketHistory.length > 48) ui.marketHistory.shift();
  }

  // ---------- 카메라 (드래그 패닝 + 줌 + 자동 포커스) ----------
  function applyCam(smooth) {
    const el = $('#map-pan');
    if (!el) return;
    el.style.transition = smooth ? 'transform 0.42s cubic-bezier(0.22, 0.85, 0.32, 1)' : 'none';
    el.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.scale})`;
  }

  function resetCam() {
    cam = { x: 0, y: 0, scale: 1 };
    applyCam(true);
  }

  // 자동 카메라 점프 제거 — 사용자가 수동 확대/드래그할 때만 이동
  function focusProvince() { /* intentionally no auto-pan to keep the map calm and readable */ }

  function bindMapDrag() {
    const stage = $('#map-stage');
    if (!stage) return;
    stage.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      drag = { on: true, sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, moved: false };
      stage.classList.add('dragging');
    });
    window.addEventListener('pointermove', e => {
      if (!drag.on) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) drag.moved = true;
      cam.x = Math.max(-360, Math.min(360, drag.cx + dx));
      cam.y = Math.max(-240, Math.min(240, drag.cy + dy));
      applyCam(false);
    });
    window.addEventListener('pointerup', () => {
      drag.on = false;
      stage.classList.remove('dragging');
    });
  }

  // ---------- 타이틀 화면 ----------
  function seg(el, items, cur, onPick) {
    el.innerHTML = items.map(it => `<button type="button" role="radio" aria-checked="${it.v === cur}" data-v="${it.v}">${it.t}</button>`).join('');
    el.onclick = ev => { const b = ev.target.closest('button'); if (b) { onPick(b.dataset.v); renderSetup(); } };
  }

  function renderSetup() {
    const clanEl = $('#seg-color');
    clanEl.innerHTML = COLORS.map((c, idx) => `
      <button type="button" class="dp-btn" role="radio" aria-checked="${c.id === settings.color}" data-v="${c.id}" style="--cc:${c.color}">
        <img src="${DAIMYO_META[idx].img}" alt="${DAIMYO_META[idx].full}">
        <span>${c.name}</span>
      </button>`).join('');
    clanEl.onclick = ev => { const b = ev.target.closest('button'); if (b) { settings.color = +b.dataset.v; store.set(SETK, settings); renderSetup(); } };

    const meta = DAIMYO_META[settings.color];
    $('#daimyo-bio').innerHTML = `<b>${meta.full}</b> — ${meta.quote}`;

    seg($('#seg-n'), [3, 4, 5].map(n => ({ v: String(n), t: `${n}대 가문` })), String(settings.n), v => { settings.n = +v; store.set(SETK, settings); });
    seg($('#seg-side'), [{ v: 'sun', t: '☀ 해 면' }, { v: 'moon', t: '☾ 달 면' }], settings.side, v => { settings.side = v; store.set(SETK, settings); });
    $('#resume-btn').hidden = !store.get(SAVE);
  }

  // ---------- Phase 0: 거점 직접 선택 ----------
  function activeIdsForN(n) {
    const out3p = [0, 1, 2, 3, 16, 17, 18, 19];
    const list = [];
    for (let i = 0; i < 20; i++) if (n > 3 || !out3p.includes(i)) list.push(i);
    return list;
  }

  function enterDraft() {
    ui.mode = 'DRAFT';
    ui.draftPicks = [];
    ui.sel = null;
    ui.sheetOpen = false;
    const myCol = COLORS[settings.color], meta = DAIMYO_META[settings.color];
    ui.cutin = {
      who: `${myCol.crest} ${meta.full}`,
      color: myCol.color,
      face: meta.img,
      bg: EVENT_ART.hero,
      line: '“지도에서 우리의 첫 본영 3곳을 지정하라!”',
      sub: '성을 직접 탭하거나 아래 추천 본영을 고르세요 (지도를 드래그해 둘러볼 수 있습니다)'
    };
    $('#setup').hidden = true;
    $('#game').hidden = false;
    resetCam();
    SND.play('phase');
    render();
  }

  function launchGameFromDraft(picks) {
    G = new ShogunGame({
      players: settings.n,
      seed: settings.seed || 1,
      side: settings.side,
      humans: [0],
      humanColor: settings.color,
      humanStartProvs: picks && picks.length ? picks : undefined
    });
    ui = {
      mode: 'PLAY', draftPicks: [], sel: null, sheetOpen: false,
      draft: { slots: {}, bid: 0 }, target: null, count: 1,
      seenYear: 0, overShown: false, lastBattleKey: null, towerOpen: false,
      paused: false, fast: false, fx: null, cutin: null,
      marketOpen: false, marketTab: 'total', marketHistory: []
    };
    store.del(SAVE);
    recordMarketPoint(true);
    SND.play('phase');
    const firstMine = G.owned(0)[0];
    if (firstMine) { ui.sel = firstMine.id; focusProvince(firstMine.id); }
    pump(false);
  }

  // ---------- 실시간 변화 감지 + 행군 유닛 애니메이션 + 다이묘 컷인 ----------
  function snapshot() {
    const s = G.s;
    return {
      logLen: s.log.length,
      provs: s.prov.map(p => ({ owner: p.owner, armies: p.armies, castle: p.castle, temple: p.temple, theater: p.theater, revolt: p.revolt })),
      players: s.players.map(p => ({ gold: p.gold, rice: p.rice, vp: p.vp })),
      lastBattle: s.lastBattle ? Object.assign({}, s.lastBattle) : null
    };
  }

  function daimyoInfo(pid) {
    if (pid === null || pid === undefined || pid === 'N') {
      return { name: '농민군', full: '중립 농민군', crest: '農', color: '#6b7280', img: EVENT_ART.revolt, warcry: '농민 봉기!' };
    }
    const c = COLORS[G.s.players[pid].color];
    const m = DAIMYO_META[G.s.players[pid].color];
    return { name: c.name, full: G.s.players[pid].human ? `${m.full} (나)` : m.full, crest: c.crest, color: c.color, img: m.img, warcry: m.warcry };
  }

  function buildFx(before) {
    const s = G.s;
    const floats = [];
    let focusId = null;
    let march = null;
    let cut = null;

    if (s.lastBattle) {
      const lb = s.lastBattle;
      const key = `${lb.round}-${lb.from}-${lb.to}-${lb.oa}-${lb.od}`;
      if (key !== ui.lastBattleKey) {
        ui.lastBattleKey = key;
        ui.towerOpen = true;
        SND.play('battle');
        focusId = lb.to;
        const att = daimyoInfo(lb.att), def = daimyoInfo(lb.def);
        if (lb.from !== lb.to) march = { from: lb.from, to: lb.to, color: att.color, crest: att.crest, clash: true };
        floats.push({ id: lb.to, text: lb.attWins ? `⚔️ ${att.name} 점령!` : '🛡️ 방어 성공!', color: lb.attWins ? '#ff8f7a' : '#86efac' });
        cut = {
          who: `${att.crest} ${att.full}`, color: att.color, face: att.img, bg: EVENT_ART.battle,
          line: `“${att.warcry}”`,
          sub: `${NAMES[lb.from]} → ${NAMES[lb.to]} 격돌 (${lb.oa} vs ${lb.od})`
        };
      }
    }

    let lostProv = null, gainedProv = null;
    for (let i = 0; i < s.prov.length; i++) {
      const prev = before.provs[i], cur = s.prov[i];
      if (!cur.active) continue;
      if (!prev.castle && cur.castle) {
        focusId = i; SND.play('build');
        const di = daimyoInfo(cur.owner);
        floats.push({ id: i, text: '🏯 성 완공!', color: '#fae8b4' });
        cut = { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.castle, line: `“${NAMES[i]}에 견고한 천수각을 세워라!”`, sub: '성 건설 완료 (지역 다수결 +3점)' };
      } else if (!prev.temple && cur.temple) {
        focusId = i; SND.play('build');
        const di = daimyoInfo(cur.owner);
        floats.push({ id: i, text: '⛩️ 사찰 완공!', color: '#fae8b4' });
        cut = { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.castle, line: `“${NAMES[i]}에 사찰을 세워 민심을 모아라.”`, sub: '사찰 건설 완료 (지역 다수결 +2점)' };
      } else if (!prev.theater && cur.theater) {
        focusId = i; SND.play('build');
        const di = daimyoInfo(cur.owner);
        floats.push({ id: i, text: '🎭 극장 완공!', color: '#fae8b4' });
        cut = { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.castle, line: `“${NAMES[i]}의 번영을 천하에 알려라.”`, sub: '극장 건설 완료 (지역 다수결 +1점)' };
      } else if (cur.owner === prev.owner && cur.armies > prev.armies) {
        gainedProv = { id: i, diff: cur.armies - prev.armies, owner: cur.owner };
      } else if (cur.owner === prev.owner && cur.armies < prev.armies) {
        lostProv = { id: i, diff: prev.armies - cur.armies, owner: cur.owner };
      }

      if (!prev.revolt && cur.revolt && cur.owner !== null) {
        focusId = i; SND.play('harvest');
        const di = daimyoInfo(cur.owner);
        const rDiff = s.players[cur.owner].rice - before.players[cur.owner].rice;
        const gDiff = s.players[cur.owner].gold - before.players[cur.owner].gold;
        if (rDiff > 0) {
          floats.push({ id: i, text: `🌾 +${rDiff}`, color: '#bef264' });
          cut = { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.harvest, line: `“${NAMES[i]}의 군량미를 거두어라!”`, sub: `쌀 +${rDiff} 수확 (반란 표지 +1)` };
        } else if (gDiff > 0) {
          floats.push({ id: i, text: `🪙 +${gDiff}`, color: '#fde047' });
          cut = { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.harvest, line: `“${NAMES[i]}에서 군자금을 징수하라!”`, sub: `금 +${gDiff} 징수 (반란 표지 +1)` };
        }
      }
    }

    if (gainedProv) {
      const di = daimyoInfo(gainedProv.owner);
      if (lostProv && lostProv.owner === gainedProv.owner && !march) {
        march = { from: lostProv.id, to: gainedProv.id, color: di.color, crest: di.crest, clash: false };
        focusId = gainedProv.id;
        floats.push({ id: gainedProv.id, text: `🛡️ +${gainedProv.diff} 증원`, color: '#86efac' });
        cut = { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.battle, line: `“${NAMES[gainedProv.id]} 전선으로 병력을 집결하라!”`, sub: `${NAMES[lostProv.id]} → ${NAMES[gainedProv.id]} (+${gainedProv.diff}군)` };
      } else {
        focusId = gainedProv.id;
        floats.push({ id: gainedProv.id, text: `⚔️ +${gainedProv.diff} 징병`, color: '#7dd3fc' });
        cut = cut || { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.battle, line: `“${NAMES[gainedProv.id]}에 정예 병사를 소집하라!”`, sub: `병력 +${gainedProv.diff} 배치` };
      }
    }

    const newMsg = s.log.length > before.logLen ? s.log[s.log.length - 1].msg : '';
    if (newMsg.includes('반란')) {
      SND.play('revolt');
      cut = { who: '🔥 농민 봉기', color: '#ef4444', face: EVENT_ART.revolt, bg: EVENT_ART.revolt, line: '“가혹한 수탈에 백성들이 횃불을 들었다!”', sub: newMsg };
    }

    if (cut) ui.cutin = cut;
    if (focusId !== null) focusProvince(focusId);
    if (focusId === null && !march && floats.length === 0) return null;
    return { focusId, floats, march };
  }

  function pump(forceSingleStep) {
    clearTimeout(timer);
    if (!G || ui.mode !== 'PLAY') return;
    if (ui.towerOpen) return; // Wait until user dismisses Cube Tower battle theater (or clicks next)
    const prevPhase = G.s.phase;
    const before = snapshot();
    let r;
    try { r = G.advance(AI, { step: true }); } catch (e) { console.error(e); r = { waiting: 'error' }; }
    const fx = buildFx(before);
    if (fx) ui.fx = fx;
    recordMarketPoint(false);

    if (G.s.phase !== prevPhase) {
      SND.play('phase');
      if (G.s.phase === 'PLAN') {
        ui.fx = null;
        const meInfo = daimyoInfo(0);
        ui.cutin = {
          who: `${meInfo.crest} ${meInfo.full}`, color: meInfo.color, face: meInfo.img, bg: EVENT_ART.hero,
          line: `“${G.s.year}년차 ${SEASONS[G.s.season]} 군사 회의! 성을 탭해 군령을 내려라.”`,
          sub: `금색 테두리 내 성 ${G.owned(0).length}곳에 명령을 배정한 뒤 [군령 선포]를 누르세요.`
        };
      }
    }

    save();
    render();
    if (r.stepped && !forceSingleStep && !ui.paused && !ui.towerOpen) {
      const delay = reduce ? 0 : (ui.fast ? 420 : 1050);
      timer = setTimeout(() => pump(false), delay);
    }
  }

  function human() { return G.s.players.find(p => p.human); }
  function me() { return human().id; }
  function actionOfProv(provId) { return ACTIONS.find(a => ui.draft.slots[a] === provId) || null; }

  // ---------- 전체 렌더 ----------
  function render() {
    if (ui.mode === 'SETUP') return;
    renderTopHud();
    renderCutin();
    if (ui.mode === 'DRAFT') {
      $('#live-chart-dock').hidden = true;
      $('#market-overlay').hidden = true;
      renderDraftSvg();
      $('#cmd-sheet').hidden = true;
      $('#tower-overlay').hidden = true;
      $('#special-overlay').hidden = true;
      renderDraftBottomDock();
      return;
    }

    renderLiveChartDock();
    renderMarketOverlay();
    renderMapSvg();
    renderTowerOverlay();
    renderSpecialOverlay();
    renderCmdSheet();
    renderPlayBottomDock();
    renderLog();
    modalCheck();
  }

  function renderTopHud() {
    const myColor = ui.mode === 'DRAFT' ? settings.color : G.s.players[me()].color;
    $('#hud-portrait').src = DAIMYO_META[myColor].img;
    if (ui.mode === 'DRAFT') {
      $('#hud-season').textContent = `거점 선포 (${ui.draftPicks.length}/3)`;
      $('#hud-res').textContent = `${DAIMYO_META[myColor].full}`;
      $('#tower-cnt').textContent = '0';
      return;
    }
    const s = G.s, h = human();
    $('#tower-cnt').textContent = String(s.tower.length);
    $('#hud-season').textContent = s.phase === 'OVER' ? '천하 통일' : `${s.year}년차 ${SEASONS[s.season]} (${Math.min(s.round, 8)}/8)`;
    $('#hud-res').textContent = `🪙${h.gold} · 🌾${h.rice}/${G.owned(me()).length} · ★${h.vp}점`;
  }

  function renderCutin() {
    const el = $('#cutin');
    if (!ui.cutin) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `
      <img class="cutin-bg" src="${ui.cutin.bg}" alt="">
      <img class="cutin-face" src="${ui.cutin.face}" style="--cc:${ui.cutin.color}" alt="">
      <div class="cutin-text">
        <div class="cutin-who">${ui.cutin.who}</div>
        <div class="cutin-line">${ui.cutin.line}</div>
        <div class="cutin-sub">${ui.cutin.sub}</div>
      </div>`;
  }

  // ---------- 미니 일본 성곽 + 나부끼는 사시모노 깃발 SVG ----------
  function castleGlyph(x, y, fill, crest, isOwned) {
    // Stylized Japanese tenshukaku silhouette + fluttering vertical sashimono banner
    return `
      <circle class="castle-base" cx="${x}" cy="${y}" r="22" fill="${fill}" fill-opacity="0.92" stroke="rgba(255,255,255,0.75)" stroke-width="2"/>
      <!-- 천수각 지붕 실루엣 -->
      <path d="M${x - 12},${y + 7} L${x + 12},${y + 7} L${x + 9},${y + 1} L${x - 9},${y + 1} Z" fill="rgba(16,12,22,0.55)"/>
      <path d="M${x - 10},${y + 1} L${x + 10},${y + 1} L${x + 6},${y - 6} L${x - 6},${y - 6} Z" fill="rgba(255,255,255,0.22)"/>
      <path d="M${x - 7},${y - 6} L${x},${y - 13} L${x + 7},${y - 6} Z" fill="rgba(255,255,255,0.35)"/>
      ${isOwned ? `
      <g class="sashimono-flag">
        <line x1="${x - 17}" y1="${y + 8}" x2="${x - 17}" y2="${y - 24}" stroke="#f7e4ad" stroke-width="2"/>
        <rect x="${x - 26}" y="${y - 24}" width="16" height="20" rx="2" fill="${fill}" stroke="#f7e4ad" stroke-width="1.3"/>
        <text class="crest-txt" x="${x - 18}" y="${y - 14}">${crest}</text>
      </g>` : ''}
    `;
  }

  function renderDraftSvg() {
    const active = new Set(activeIdsForN(settings.n));
    const myCol = COLORS[settings.color];
    let nodes = '';
    for (let i = 0; i < 20; i++) {
      const c = PROVINCE_COORDS[i];
      const regCol = REGION_COLORS[Math.floor(i / 4)];
      const isAct = active.has(i), isPicked = ui.draftPicks.includes(i);
      const cls = ['castle-node', !isAct ? 'off' : '', isPicked ? 'draft-pick' : ''].filter(Boolean).join(' ');
      const fill = isPicked ? myCol.color : '#363044';
      const nw = NAMES[i].length * 13 + 14;
      nodes += `<g class="${cls}" data-act="draftProv" data-id="${i}">
        ${isPicked ? `<circle class="pulse-ring" cx="${c.x}" cy="${c.y}" r="26"/>` : ''}
        <circle cx="${c.x}" cy="${c.y}" r="30" fill="${regCol}" fill-opacity="0.24" stroke="${regCol}" stroke-width="1.8"/>
        ${castleGlyph(c.x, c.y, fill, myCol.crest, isPicked)}
        <text class="army-pill-txt" x="${c.x}" y="${c.y + 3}">${isPicked ? '★' : (isAct ? '+' : '×')}</text>
        <rect class="castle-name-bg" x="${c.x - nw / 2}" y="${c.y + 22}" width="${nw}" height="20"/>
        <text class="castle-name" x="${c.x}" y="${c.y + 32}">${NAMES[i]}</text>
      </g>`;
    }

    $('#japan-svg').innerHTML = `
      <defs><filter id="glowStrong" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <image href="../assets/shogun/map-japan.jpg" x="0" y="0" width="960" height="540" preserveAspectRatio="xMidYMid slice"/>
      ${nodes}`;
  }

  function renderMapSvg() {
    const s = G.s;
    const nbs = new Set(ui.sel === null ? [] : G.neighbors(ui.sel).map(e => e.to));
    const pe = s.pending;
    const isHumanOrder = pe && pe.kind === 'order' && G.isHuman(pe.player);
    const tgs = new Set(isHumanOrder ? G.legalOrders(pe.player, pe.from, pe.friendly).map(o => o.to) : []);

    // 1. 도로 & 해로
    const drawn = new Set();
    let roads = '';
    for (let i = 0; i < s.prov.length; i++) {
      if (!s.prov[i].active) continue;
      for (const e of G.neighbors(i)) {
        const j = e.to;
        if (!s.prov[j].active) continue;
        const k = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (drawn.has(k)) continue;
        drawn.add(k);
        const a = PROVINCE_COORDS[i], b = PROVINCE_COORDS[j];
        const act = (ui.sel === i || ui.sel === j) || (isHumanOrder && ((pe.from === i && tgs.has(j)) || (pe.from === j && tgs.has(i))));
        if (e.sea) {
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 36;
          roads += `<path class="road-sea ${act ? 'road-active' : ''}" d="M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}"/>`;
        } else {
          roads += `<line class="road-land ${act ? 'road-active' : ''}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
        }
      }
    }

    // 2. 성곽 & 깃발 노드
    let nodes = '';
    for (let i = 0; i < s.prov.length; i++) {
      const p = s.prov[i], c = PROVINCE_COORDS[i];
      const regCol = REGION_COLORS[Math.floor(i / 4)];
      const isMine = p.owner === me();
      const assignedAct = (s.phase === 'PLAN' && isMine) ? actionOfProv(i) : null;
      const needsPlan = s.phase === 'PLAN' && !s.plans[me()] && isMine && !assignedAct;
      const isTarget = tgs.has(i), friendlyTg = isTarget && isMine;
      const cls = [
        'castle-node', !p.active ? 'off' : '', isMine ? 'mine' : '',
        ui.sel === i ? 'sel' : '', isTarget ? 'tg' : '', friendlyTg ? 'friendly-tg' : ''
      ].filter(Boolean).join(' ');

      const di = daimyoInfo(p.owner);
      const fill = p.owner === null ? '#4b4558' : di.color;
      const bStr = `${p.castle ? '🏯' : ''}${p.temple ? '⛩️' : ''}${p.theater ? '🎭' : ''}${p.revolt ? '🔥' : ''}`;
      const nw = NAMES[i].length * 13 + 14;

      nodes += `<g class="${cls}" data-act="prov" data-id="${i}">
        ${needsPlan ? `<circle class="pulse-ring" cx="${c.x}" cy="${c.y}" r="26"/>` : ''}
        <circle class="territory-glow" cx="${c.x}" cy="${c.y}" r="30" fill="${p.owner === null ? regCol : di.color}" fill-opacity="${p.owner === null ? 0.2 : 0.34}" stroke="${regCol}" stroke-width="1.8"/>
        ${castleGlyph(c.x, c.y, fill, di.crest, p.owner !== null)}
        <rect class="army-pill-bg" x="${c.x + 6}" y="${c.y + 4}" width="24" height="19" rx="9"/>
        <text class="army-pill-txt" x="${c.x + 18}" y="${c.y + 13.5}">${p.active ? p.armies : '×'}</text>
        ${bStr ? `<text class="bldg-row" x="${c.x + 6}" y="${c.y - 25}">${bStr}</text>` : ''}
        ${assignedAct ? `<circle class="act-seal-bg" cx="${c.x + 22}" cy="${c.y - 16}" r="13"/><text class="act-seal-ico" x="${c.x + 22}" y="${c.y - 16}">${ACTION_ICONS[assignedAct]}</text>` : ''}
        <rect class="castle-name-bg" x="${c.x - nw / 2}" y="${c.y + 24}" width="${nw}" height="20"/>
        <text class="castle-name" x="${c.x}" y="${c.y + 34}">${NAMES[i]}</text>
      </g>`;
    }

    // 3. 실제 이동하는 행군 유닛 + 충돌 폭발 + 플로팅 수치
    let animSvg = '';
    if (ui.fx && ui.fx.march) {
      const m = ui.fx.march;
      const a = PROVINCE_COORDS[m.from], b = PROVINCE_COORDS[m.to];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 34;
      const pathD = `M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`;
      animSvg += `<path id="marchPath" class="march-trail" style="stroke:${m.color}" d="${pathD}"/>`;
      animSvg += `<g>
        <circle r="15" fill="${m.color}" stroke="#fff3b0" stroke-width="2.5"/>
        <text class="crest-txt" y="1">${m.crest}</text>
        <animateMotion dur="0.72s" repeatCount="1" fill="freeze" path="${pathD}"/>
      </g>`;
      if (m.clash) {
        animSvg += `<text class="clash-burst" x="${b.x}" y="${b.y - 4}">⚔️</text>`;
      }
    }
    if (ui.fx && ui.fx.floats) {
      animSvg += ui.fx.floats.map(f => {
        const c = PROVINCE_COORDS[f.id];
        return `<text class="fx-float" x="${c.x}" y="${c.y - 34}" fill="${f.color}">${f.text}</text>`;
      }).join('');
    }

    $('#japan-svg').innerHTML = `
      <defs><filter id="glowStrong" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <image href="../assets/shogun/map-japan.jpg" x="0" y="0" width="960" height="540" preserveAspectRatio="xMidYMid slice"/>
      ${roads}
      ${nodes}
      ${animSvg}`;
  }

  // ---------- 하단 플로팅 도크 & 슬라이드업 성곽 명령 시트 ----------
  function renderDraftBottomDock() {
    const presets = settings.n === 3
      ? [{ n: '교토', ids: '8,9,11' }, { n: '오와리', ids: '12,13,15' }]
      : [{ n: '규슈', ids: '0,2,3' }, { n: '교토', ids: '8,9,11' }, { n: '오와리', ids: '12,13,15' }, { n: '간토', ids: '16,17,19' }];
    $('#hud-bottom').innerHTML = `
      <div style="display:flex;gap:4px;overflow-x:auto">
        ${presets.map(p => `<button type="button" class="btn ghost" data-act="draftPreset" data-ids="${p.ids}">${p.n}</button>`).join('')}
      </div>
      <button type="button" class="btn primary" data-act="confirmDraft" ${ui.draftPicks.length < 3 ? 'disabled' : ''}>개전 (${ui.draftPicks.length}/3) ▶</button>`;
  }

  function renderCmdSheet() {
    const el = $('#cmd-sheet');
    const s = G.s;

    // 진군 / 공격 명령 시트
    if (s.pending && s.pending.kind === 'order' && G.isHuman(s.pending.player)) {
      const pe = s.pending, legal = G.legalOrders(pe.player, pe.from, pe.friendly), from = s.prov[pe.from];
      if (!legal.find(o => o.to === ui.target)) { ui.target = legal[0].to; ui.count = legal[0].max; }
      const cur = legal.find(o => o.to === ui.target);
      ui.count = Math.max(1, Math.min(ui.count, cur.max));
      const att = cur.kind !== 'move';
      const targetProv = s.prov[ui.target];
      let oddsHtml = '';
      if (att && AI.estimateBattleOdds) {
        const od = AI.estimateBattleOdds(G, me(), ui.count, targetProv.owner, targetProv.armies, 180);
        const pct = Math.round(od.winProb * 100);
        const cls = pct >= 70 ? 'odds-hi' : (pct >= 45 ? 'odds-mid' : 'odds-lo');
        oddsHtml = `<div class="odds-box">
          <span>🎯 AI 큐브 타워 승률 분석</span>
          <span class="${cls}">승률 ${pct}% · 예상생존 ${od.expSurv.toFixed(1)}군</span>
        </div>`;
      }
      el.hidden = false;
      el.innerHTML = `
        <div class="cs-head">
          <div><b>🚩 ${NAMES[pe.from]} 출진 명령</b><small> (병력 ${from.armies} · 1군 잔류)</small></div>
        </div>
        ${oddsHtml}
        <div class="act-grid" style="margin-bottom:8px">
          ${legal.map(o => {
            const q = s.prov[o.to];
            const desc = o.kind === 'move' ? '🛡️ 아군 증원' : `⚔️ ${daimyoInfo(q.owner).name} ${q.armies}군`;
            return `<button type="button" class="act-btn ${o.to === ui.target ? 'chosen' : ''}" data-act="target" data-id="${o.to}">
              <div class="ab-top"><span>${NAMES[o.to]}${o.sea ? ' 🌊' : ''}</span></div>
              <div class="ab-sub">${desc}</div>
            </button>`;
          }).join('')}
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
          <div class="step-wrap">
            <span style="font-size:11.5px;color:var(--muted)">출진</span>
            <button type="button" class="step-btn" data-act="cnt-">−</button>
            <b>${ui.count}</b>
            <button type="button" class="step-btn" data-act="cnt+">+</button>
            <button type="button" class="btn ghost" data-act="cntmax">최대</button>
          </div>
          <button type="button" class="btn ghost" data-act="hold">안 함</button>
          <button type="button" class="btn ${att ? 'danger' : 'primary'}" data-act="go">${att ? '⚔️ 공격!' : '🛡️ 이동'}</button>
        </div>`;
      return;
    }

    // Phase 1 성곽 명령 시트 (내 성을 탭했을 때만 열림)
    if (s.phase !== 'PLAN' || s.plans[me()] || !ui.sheetOpen || ui.sel === null || s.prov[ui.sel].owner !== me()) {
      el.hidden = true;
      return;
    }

    const curId = ui.sel, curProv = s.prov[curId], curYield = G.yields(curId);
    const d = ui.draft;
    const btns = ACTIONS.map(a => {
      const info = ACTION_INFO[a];
      const ordIdx = s.actionOrder.indexOf(a);
      const ordTxt = ordIdx < 5 ? `${ordIdx + 1}번` : '?';
      const isHere = d.slots[a] === curId;
      const other = Number.isInteger(d.slots[a]) && d.slots[a] !== curId ? d.slots[a] : null;
      let sub = info.desc;
      if (a === 'rice') sub = `쌀 +${curYield.rice}${curProv.revolt ? ' <span class="ab-warn">⚠️반란</span>' : ''}`;
      else if (a === 'tax') sub = `금 +${curYield.tax}${curProv.revolt ? ' <span class="ab-warn">⚠️반란</span>' : ''}`;
      else if (a === 'castle') sub = curProv.castle ? '이미 성 있음' : '금3 → 성 (+3)';
      else if (a === 'temple') sub = curProv.temple ? '이미 사찰 있음' : '금2 → 사찰 (+2)';
      else if (a === 'theater') sub = curProv.theater ? '이미 극장 있음' : '금1 → 극장 (+1)';
      else if (a === 'deploy5') sub = '금3 → +5군';
      else if (a === 'deploy3') sub = '금2 → +3군';
      else if (a === 'deploy1move') sub = '금1 → +1군·이동';
      else if (a === 'battleMoveA' || a === 'battleMoveB') sub = curProv.armies <= 1 ? '<span class="ab-warn">2군 필요</span>' : `최대 ${curProv.armies - 1}군 출진`;
      if (other !== null) sub = `${NAMES[other]}과 교체`;

      return `<button type="button" class="act-btn ${isHere ? 'chosen' : ''} ${other !== null ? 'taken-other' : ''}" data-act="assignAct" data-a="${a}">
        <div class="ab-top"><span>${ACTION_ICONS[a]} ${info.ko}</span><span class="ab-ord">${ordTxt}</span></div>
        <div class="ab-sub">${sub}</div>
      </button>`;
    }).join('');

    el.hidden = false;
    el.innerHTML = `
      <div class="cs-head">
        <div><b>${NAMES[curId]}성</b> <small>⚔️${curProv.armies} · 🌾${curYield.rice} 🪙${curYield.tax}</small></div>
        <button type="button" class="hud-btn" data-act="closeSheet">✕</button>
      </div>
      <div class="act-grid">${btns}</div>`;
  }

  function renderPlayBottomDock() {
    const s = G.s, el = $('#hud-bottom');
    if (s.phase === 'PLAN' && !s.plans[me()]) {
      const owned = G.owned(me());
      const done = owned.filter(p => actionOfProv(p.id)).length;
      const maxBid = Math.min(human().gold, 12);
      el.innerHTML = `
        <button type="button" class="btn ghost" data-act="nextCastle">🏯 내 성 (${done}/${owned.length})</button>
        <button type="button" class="btn ghost" data-act="auto">✨추천</button>
        <div class="step-wrap">
          <button type="button" class="step-btn" data-act="bid-">−</button>
          <b title="순서 입찰">🪙${ui.draft.bid}</b>
          <button type="button" class="step-btn" data-act="bid+" ${ui.draft.bid >= maxBid ? 'disabled' : ''}>+</button>
        </div>
        <button type="button" class="btn primary" data-act="confirm">선포 ▶</button>`;
      return;
    }
    if (s.phase === 'EXEC') {
      el.innerHTML = `
        <button type="button" class="btn ghost" data-act="togglePause">${ui.paused ? '▶ 재생' : '⏸ 정지'}</button>
        <button type="button" class="btn ghost" data-act="stepOnce">⏭ 한 단계</button>
        <button type="button" class="btn ghost" data-act="toggleSpeed">${ui.fast ? '⚡ 2x' : '🐢 1x'}</button>
        <button type="button" class="btn ghost" data-act="clansModal">勢 세력</button>`;
      return;
    }
    el.innerHTML = `
      <button type="button" class="btn ghost" data-act="clansModal">勢 세력 현황</button>
      <button type="button" class="btn ghost" data-act="newgame">↻ 새 게임</button>`;
  }

  // ---------- 중앙 극장 오버레이: 큐브 타워 전투 & Phase 2 특수 카드 ----------
  function renderTowerOverlay() {
    const el = $('#tower-overlay'), s = G.s;
    if (!ui.towerOpen || !s.lastBattle) { el.hidden = true; return; }
    const b = s.lastBattle;
    const att = daimyoInfo(b.att), def = daimyoInfo(b.def);
    const attPips = Array.from({ length: b.oa }, (_, i) => `<i class="pip" style="background:${att.color};animation-delay:${i * 45}ms"></i>`).join('');
    const defPips = Array.from({ length: b.od }, (_, i) => `<i class="pip" style="background:${def.color};animation-delay:${i * 45}ms"></i>`).join('');
    const stuckPips = s.tower.map(c => `<i class="pip" style="background:${daimyoInfo(c).color};animation:none"></i>`).join('');

    el.hidden = false;
    el.innerHTML = `<div class="theater-card">
      <div class="tc-banner">
        <img src="${EVENT_ART.battle}" alt="">
        <div class="tc-banner-txt">
          <h3>🗼 큐브 타워 전투</h3>
          <span style="font-size:12px;color:var(--gold-soft);font-weight:800">${NAMES[b.from]} → ${NAMES[b.to]}</span>
        </div>
      </div>
      <div class="tc-body">
        <div class="ts-grid">
          <div class="ts-side ${b.attWins ? 'win' : ''}">
            <img class="ts-face" src="${att.img}" style="--cc:${att.color}" alt="">
            <div style="font-size:11.5px;font-weight:800;color:${att.color}">${att.crest} ${att.name}</div>
            <div class="ts-num">${b.oa}</div>
            <div class="ts-pips">${attPips || '<small>0</small>'}</div>
          </div>
          <div style="text-align:center"><div style="font-size:28px">🗼</div><b style="color:var(--gold);font-size:12px">VS</b></div>
          <div class="ts-side ${!b.attWins ? 'win' : ''}">
            <img class="ts-face" src="${def.img}" style="--cc:${def.color}" alt="">
            <div style="font-size:11.5px;font-weight:800;color:${def.color}">${def.crest} ${def.name}</div>
            <div class="ts-num">${b.od}</div>
            <div class="ts-pips">${defPips || '<small>0</small>'}</div>
          </div>
        </div>
        <p style="text-align:center;font-weight:800;color:var(--gold-soft);margin:4px 0">
          ${b.attWins ? `🔥 ${att.full} 점령 성공!` : `🛡️ ${def.full} 방어 성공!`}
        </p>
        <p class="note" style="text-align:center">타워 안 잔류 (${s.tower.length}개): ${stuckPips || '없음'}</p>
        <button type="button" class="btn primary wide" data-act="closeTower">전장으로 복귀 ▶</button>
      </div>
    </div>`;
  }

  function renderSpecialOverlay() {
    const el = $('#special-overlay'), s = G.s;
    if (s.phase !== 'SPECIAL') { el.hidden = true; return; }
    const pe = s.pending, mine = pe && G.isHuman(pe.player);
    const ev = EVENTS.find(x => x.id === s.event);
    const evImg = (ev.id === 'unrest' || ev.id === 'famine') ? EVENT_ART.revolt : (ev.id === 'castles' || ev.id === 'offering' || ev.id === 'show') ? EVENT_ART.castle : (ev.id === 'levy' || ev.id === 'limit') ? EVENT_ART.battle : EVENT_ART.harvest;
    const order = s.selection.order.map((p, i) => `${i === s.selection.idx ? '▶' : ''}${daimyoInfo(p).name}(${s.players[p].bid}금)`).join(' › ');

    el.hidden = false;
    el.innerHTML = `<div class="theater-card">
      <div class="tc-banner">
        <img src="${evImg}" alt="">
        <div class="tc-banner-txt">
          <h3>🎴 칙령: ${ev.name}</h3>
          <span style="font-size:11.5px;color:#fff">${ev.desc}</span>
        </div>
      </div>
      <div class="tc-body">
        <p class="note">입찰 순위: ${order}</p>
        <p style="margin:0 0 6px;font-weight:700;color:var(--gold-soft)">${mine ? '👑 내 차례! 이번 계절 턴 순서와 특수 카드를 고르세요.' : '다른 다이묘들이 선택 중…'}</p>
        <div class="sp-grid">
          ${SPECIALS.map(c => {
            const taken = s.players.find(p => p.special === c.id);
            return `<button type="button" class="sp-btn" data-act="special" data-id="${c.id}" ${(!mine || taken) ? 'disabled' : ''}>
              <b style="color:var(--gold-soft)">${c.ko}</b><br><span style="color:var(--muted)">${c.desc}${taken ? ` — ${daimyoInfo(taken.id).name}` : ''}</span>
            </button>`;
          }).join('')}
        </div>
      </div>
    </div>`;
  }

  function renderLog() {
    $('#log-list').innerHTML = G.s.log.slice(-120).reverse().map(l => `<li class="${l.kind}">${l.msg}</li>`).join('');
  }

  // ---------- 상시 비차단 실시간 시황 차트 독 (지도 위 고정, 겹침 제로) ----------
  function renderLiveChartDock() {
    const el = $('#live-chart-dock');
    if (!G || ui.marketHistory.length === 0) { el.hidden = true; return; }
    el.hidden = false;
    const tab = ui.marketTab || 'total';
    const hist = ui.marketHistory;
    const cur = hist[hist.length - 1].data;
    const prev = hist[Math.max(0, hist.length - 2)].data;

    // 컴팩트 SVG 스파크라인 차트 (220 x 62)
    const W = 220, H = 62, padX = 6, padY = 6;
    let maxV = 10, minV = Infinity;
    for (const pt of hist) for (const m of pt.data) {
      if (m[tab] > maxV) maxV = m[tab];
      if (m[tab] < minV) minV = m[tab];
    }
    minV = Math.max(0, Math.floor(minV * 0.88));
    maxV = Math.ceil(maxV * 1.1) || 10;
    const range = Math.max(1, maxV - minV);

    let lines = '';
    G.s.players.forEach((p, idx) => {
      const c = COLORS[p.color];
      const pts = hist.map((pt, i) => {
        const x = hist.length === 1 ? W - padX : padX + ((W - padX * 2) * i) / (hist.length - 1);
        const y = padY + (H - padY * 2) - ((pt.data[idx][tab] - minV) / range) * (H - padY * 2);
        return { x, y };
      });
      const d = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
      const lp = pts[pts.length - 1];
      lines += `<path d="${d}" fill="none" stroke="${c.color}" stroke-width="${p.human ? 2.4 : 1.7}" stroke-linecap="round"/>
        <circle cx="${lp.x.toFixed(1)}" cy="${lp.y.toFixed(1)}" r="${p.human ? 3.2 : 2.3}" fill="${c.color}" stroke="#fff" stroke-width="0.9"/>`;
    });

    const ranked = G.s.players.map((p, i) => ({ p, i, v: cur[i][tab], d: Math.round((cur[i][tab] - prev[i][tab]) * 10) / 10 }))
      .sort((a, b) => b.v - a.v);

    const listHtml = ranked.map(({ p, v, d }) => {
      const c = COLORS[p.color], m = DAIMYO_META[p.color];
      const dCls = d > 0 ? 'tk-up' : (d < 0 ? 'tk-dn' : 'tk-flat');
      const dTxt = d > 0 ? `▲${d}` : (d < 0 ? `▼${Math.abs(d)}` : '—');
      return `<div class="lcd-row">
        <span class="who"><span style="color:${c.color}">${c.crest}</span> ${m.sym}</span>
        <span><b class="val">${v.toFixed(0)}</b> <small class="${dCls}">${dTxt}</small></span>
      </div>`;
    }).join('');

    const tabs = [
      { id: 'total', lbl: '종합' },
      { id: 'econ', lbl: '경제' },
      { id: 'mil', lbl: '군사' },
      { id: 'cult', lbl: '문화' }
    ];

    el.innerHTML = `
      <div class="lcd-top">
        <span style="font-size:10.5px;font-weight:800;color:var(--gold)">📈 천하 시황</span>
        <div class="lcd-tabs">
          ${tabs.map(t => `<button type="button" class="lcd-tab ${tab === t.id ? 'on' : ''}" data-act="marketTab" data-tab="${t.id}">${t.lbl}</button>`).join('')}
        </div>
      </div>
      <div class="lcd-body">
        <div class="lcd-chart-wrap" data-act="marketModal" title="탭하여 크게 보기">
          <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:56px;display:block">
            <line class="chart-grid" x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}"/>
            ${lines}
          </svg>
        </div>
        <div class="lcd-list">${listHtml}</div>
      </div>`;
  }

  function renderMarketOverlay() {
    const el = $('#market-overlay');
    if (!ui.marketOpen || !G) { el.hidden = true; return; }
    el.hidden = false;
    const tab = ui.marketTab || 'total';
    const hist = ui.marketHistory.length ? ui.marketHistory : [{ round: G.s.round, data: computeMetrics() }];
    const latest = hist[hist.length - 1].data;
    const prev = hist[Math.max(0, hist.length - 2)].data;

    // SVG 멀티라인 차트 계산 (viewBox 400 x 170)
    const W = 400, H = 170, padL = 34, padR = 16, padT = 14, padB = 22;
    const innerW = W - padL - padR, innerH = H - padT - padB;
    let maxV = 10, minV = Infinity;
    for (const pt of hist) {
      for (const m of pt.data) {
        if (m[tab] > maxV) maxV = m[tab];
        if (m[tab] < minV) minV = m[tab];
      }
    }
    minV = Math.max(0, Math.floor(minV * 0.85));
    maxV = Math.ceil(maxV * 1.12) || 10;
    const range = Math.max(1, maxV - minV);

    let gridSvg = '';
    for (let g = 0; g <= 3; g++) {
      const y = padT + (innerH * g) / 3;
      const v = Math.round(maxV - (range * g) / 3);
      gridSvg += `<line class="chart-grid" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}"/>
        <text class="chart-lbl" x="${padL - 5}" y="${y + 3}" text-anchor="end">${v}</text>`;
    }

    let linesSvg = '';
    G.s.players.forEach((p, idx) => {
      const c = COLORS[p.color];
      const pts = hist.map((pt, i) => {
        const x = hist.length === 1 ? padL + innerW : padL + (innerW * i) / (hist.length - 1);
        const y = padT + innerH - ((pt.data[idx][tab] - minV) / range) * innerH;
        return { x, y };
      });
      const dStr = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
      const lastPt = pts[pts.length - 1];
      linesSvg += `<path d="${dStr}" fill="none" stroke="${c.color}" stroke-width="${p.human ? 3 : 2.2}" stroke-linecap="round" stroke-linejoin="round" opacity="${p.human ? 1 : 0.88}"/>
        <circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="${p.human ? 4.5 : 3.5}" fill="${c.color}" stroke="#fff" stroke-width="1.3"/>`;
    });

    const maxEcon = Math.max(1, ...latest.map(m => m.econ));
    const maxMil = Math.max(1, ...latest.map(m => m.mil));
    const maxCult = Math.max(1, ...latest.map(m => m.cult));

    const ranked = G.s.players.map((p, i) => ({ p, i, cur: latest[i], prv: prev[i] }))
      .sort((a, b) => b.cur[tab] - a.cur[tab]);

    const rowsHtml = ranked.map(({ p, cur, prv }) => {
      const c = COLORS[p.color], meta = DAIMYO_META[p.color];
      const val = cur[tab], diff = Math.round((val - prv[tab]) * 10) / 10;
      const dCls = diff > 0 ? 'tk-up' : (diff < 0 ? 'tk-dn' : 'tk-flat');
      const dTxt = diff > 0 ? `▲ +${diff}` : (diff < 0 ? `▼ ${diff}` : '0.0');
      return `<div class="mk-row" style="--cc:${c.color}">
        <div class="mk-row-top">
          <div class="mk-who"><img src="${meta.img}" alt=""><span>${c.crest} ${c.name}${p.human ? '(나)' : ''}</span><span class="mk-sym">${meta.sym}</span></div>
          <div class="mk-val"><span>${val.toFixed(1)}</span><small class="${dCls}" style="font-size:11px">${dTxt}</small></div>
        </div>
        <div class="pillar-bars">
          <div class="pb-item"><div class="pb-head"><span>🪙경제</span><b>${cur.econ}</b></div><div class="pb-track"><div class="pb-fill" style="width:${Math.round((cur.econ / maxEcon) * 100)}%;background:#f59e0b"></div></div></div>
          <div class="pb-item"><div class="pb-head"><span>⚔️군사</span><b>${cur.mil}</b></div><div class="pb-track"><div class="pb-fill" style="width:${Math.round((cur.mil / maxMil) * 100)}%;background:#ef4444"></div></div></div>
          <div class="pb-item"><div class="pb-head"><span>🏯문화</span><b>${cur.cult}</b></div><div class="pb-track"><div class="pb-fill" style="width:${Math.round((cur.cult / maxCult) * 100)}%;background:#38bdf8"></div></div></div>
        </div>
      </div>`;
    }).join('');

    const tabs = [
      { id: 'total', lbl: '종합 국력' },
      { id: 'econ', lbl: '🪙 경제' },
      { id: 'mil', lbl: '⚔️ 군사' },
      { id: 'cult', lbl: '🏯 문화' }
    ];

    el.innerHTML = `<div class="market-card">
      <div class="mk-head">
        <div><div class="mk-sub">SENGOKU POWER EXCHANGE · LIVE</div><h3>📈 천하 국력 시황판</h3></div>
        <button type="button" class="hud-btn" data-act="closeMarket">✕</button>
      </div>
      <div class="mk-tabs">
        ${tabs.map(t => `<button type="button" class="mk-tab ${tab === t.id ? 'on' : ''}" data-act="marketTab" data-tab="${t.id}">${t.lbl}</button>`).join('')}
      </div>
      <div class="chart-box">
        <svg class="chart-svg" viewBox="0 0 ${W} ${H}">
          ${gridSvg}
          ${linesSvg}
          <text class="chart-lbl" x="${padL}" y="${H - 5}">개전</text>
          <text class="chart-lbl" x="${W - padR}" y="${H - 5}" text-anchor="end">현재 (${G.s.year}년차 ${SEASONS[G.s.season]})</text>
        </svg>
      </div>
      <div class="mk-rows">${rowsHtml}</div>
      <button type="button" class="btn primary wide" data-act="closeMarket">전장으로 돌아가기 ▶</button>
    </div>`;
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
        <h2>❄️ ${s.lastScore.year}년차 겨울 결산</h2>
        <table><thead><tr><th>가문</th><th>땅</th><th>건물</th><th>지역</th><th>+점</th><th>누계</th></tr></thead>
        <tbody>${s.players.map(p => { const d = daimyoInfo(p.id); return `<tr><td><b style="color:${d.color}">${d.crest}</b> ${d.name}</td><td>${rows[p.id].prov}</td><td>${rows[p.id].build}</td><td>${rows[p.id].region}</td><td><b>+${rows[p.id].total}</b></td><td style="color:var(--gold-soft)"><b>${p.vp}</b></td></tr>`; }).join('')}</tbody></table>
        <button class="btn primary wide" data-act="closeModal">다음 해 출진 ▶</button>`);
    } else if (s.phase === 'OVER' && !ui.overShown && $('#modal').hidden) {
      ui.overShown = true; save(); SND.play('win');
      const winD = daimyoInfo(s.result.winner);
      openModal(`<img class="modal-art" src="${EVENT_ART.hero}" alt="">
        <h2>🏆 천하 통일 결산</h2>
        <p style="font-size:15px">최종 쇼군: <b style="color:${winD.color}">${winD.crest} ${winD.full}</b></p>
        <table><thead><tr><th>순위</th><th>가문</th><th>점수</th><th>잔여금</th></tr></thead>
        <tbody>${s.result.ranking.map((i, r) => { const d = daimyoInfo(i); return `<tr><td>${r + 1}위</td><td><b style="color:${d.color}">${d.crest}</b> ${d.full}</td><td><b>${s.players[i].vp}점</b></td><td>🪙${s.players[i].gold}</td></tr>`; }).join('')}</tbody></table>
        <button class="btn primary wide" data-act="newgame">새 캠페인 시작</button>`);
    }
  }

  // ---------- 이벤트 핸들러 ----------
  function act(ev) {
    if (drag.moved) { drag.moved = false; return; }
    const b = ev.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, d = b.dataset;
    if (a !== 'sound') SND.play('click');

    switch (a) {
      case 'goDraft': enterDraft(); return;
      case 'draftProv': {
        const id = +d.id;
        if (!activeIdsForN(settings.n).includes(id)) return;
        const idx = ui.draftPicks.indexOf(id);
        if (idx >= 0) ui.draftPicks.splice(idx, 1);
        else if (ui.draftPicks.length < 3) ui.draftPicks.push(id);
        render(); return;
      }
      case 'draftPreset': {
        ui.draftPicks = d.ids.split(',').map(Number);
        focusProvince(ui.draftPicks[0]);
        render(); return;
      }
      case 'confirmDraft': if (ui.draftPicks.length === 3) launchGameFromDraft(ui.draftPicks.slice()); return;
      case 'resume': if (load()) { $('#setup').hidden = true; $('#game').hidden = false; resetCam(); pump(false); } return;
      case 'zoomIn': cam.scale = Math.min(2.6, cam.scale + 0.25); applyCam(true); return;
      case 'zoomOut': cam.scale = Math.max(0.9, cam.scale - 0.25); applyCam(true); return;
      case 'zoomReset': resetCam(); return;
      case 'closeSheet': ui.sheetOpen = false; renderCmdSheet(); return;
      case 'marketModal': ui.marketOpen = true; renderMarketOverlay(); return;
      case 'closeMarket': ui.marketOpen = false; renderMarketOverlay(); return;
      case 'marketTab': ui.marketTab = d.tab; renderLiveChartDock(); renderMarketOverlay(); return;
      case 'closeTower': ui.towerOpen = false; renderTowerOverlay(); if (!ui.paused) pump(false); return;
      case 'closeModal': closeModal(); return;
      case 'sound': b.setAttribute('aria-pressed', String(SND.toggle())); return;
      case 'log': $('#drawer').hidden = false; return;
      case 'closeLog': $('#drawer').hidden = true; return;
      case 'togglePause': ui.paused = !ui.paused; renderPlayBottomDock(); if (!ui.paused) pump(false); return;
      case 'stepOnce': ui.paused = true; pump(true); return;
      case 'toggleSpeed': ui.fast = !ui.fast; renderPlayBottomDock(); return;
      case 'rules':
        openModal(`<h2>쇼군 (Shogun) 전장 지휘 가이드</h2>
          <p class="note"><b>① 거점 선포</b>: 지도에서 내 본영 3곳을 직접 고릅니다.</p>
          <p class="note"><b>② 군사 회의</b>: 금색 테두리 내 성을 탭해 쌀·세금·징병·건설·진군 중 1개를 배정하고 입찰액을 정해 선포합니다.</p>
          <p class="note"><b>③ 입찰 &amp; 전장 전개</b>: 입찰 순위대로 특수 카드를 고르면 일본 전역에서 군대가 행군·격돌합니다. 전투는 <b>🗼 큐브 타워</b>로 결판납니다.</p>
          <p class="note"><b>④ 겨울 결산 (2년)</b>: 내 영토 수만큼 쌀이 필요하며, 영토(1)·건물(1)·지역 최다(성3·사찰2·극장1) 점수로 쇼군을 가립니다.</p>
          <button class="btn primary wide" data-act="closeModal">닫기</button>`);
        return;
      case 'clansModal':
        if (!G) return;
        openModal(`<h2>勢 천하 세력 현황</h2>
          <table><thead><tr><th>가문</th><th>점수</th><th>금</th><th>쌀</th><th>영토</th><th>병력</th></tr></thead>
          <tbody>${G.s.players.map(p => { const di = daimyoInfo(p.id); return `<tr><td><b style="color:${di.color}">${di.crest}</b> ${di.name}</td><td><b>★${p.vp}</b></td><td>🪙${p.gold}</td><td>🌾${p.rice}</td><td>${G.owned(p.id).length}</td><td>⚔️${G.armiesOf(p.id)}</td></tr>`; }).join('')}</tbody></table>
          <button class="btn primary wide" data-act="closeModal">닫기</button>`);
        return;
      case 'intelModal':
        if (!G) return;
        const shown = G.s.phase === 'EXEC' ? Math.max(5, G.s.execIdx + 1) : 5;
        openModal(`<h2>📋 행동 순서 &amp; 계절 이벤트</h2>
          <p class="note">1~5번은 공개, 6~10번은 실행 시 공개됩니다.</p>
          <ol style="padding-left:18px;font-size:13px">${G.s.actionOrder.map((a, i) => `<li>${i < shown ? `${ACTION_ICONS[a]} <b>${ACTION_INFO[a].ko}</b>` : '❓ 비공개'}</li>`).join('')}</ol>
          <button class="btn primary wide" data-act="closeModal">닫기</button>`);
        return;
      case 'towerInfo':
        if (G) openModal(`<h2>🗼 큐브 타워</h2><p>타워 안에 걸린 큐브: <b>${G.s.tower.length}개</b></p><p class="note">다음 전투나 반란 때 함께 쏟아져 승패를 뒤집을 수 있습니다!</p><button class="btn primary wide" data-act="closeModal">닫기</button>`);
        return;
      case 'newgame':
        if (!G || G.s.phase === 'OVER' || confirm('진행 중인 게임을 버리고 새로 시작할까요?')) {
          clearTimeout(timer); G = null; ui.mode = 'SETUP'; store.del(SAVE); closeModal();
          $('#game').hidden = true; $('#setup').hidden = false; renderSetup();
        }
        return;
    }

    if (!G || ui.mode !== 'PLAY') return;
    const s = G.s;
    switch (a) {
      case 'prov': {
        const id = +d.id;
        const pe = s.pending;
        if (pe && pe.kind === 'order' && G.isHuman(pe.player)) {
          const legal = G.legalOrders(pe.player, pe.from, pe.friendly);
          const hit = legal.find(x => x.to === id);
          if (hit) { ui.target = id; ui.count = hit.max; ui.sel = id; render(); return; }
        }
        ui.sel = id;
        focusProvince(id);
        if (s.phase === 'PLAN' && !s.plans[me()] && s.prov[id].owner === me()) {
          ui.sheetOpen = true;
        } else {
          ui.sheetOpen = false;
          const p = s.prov[id], y = G.yields(id), di = daimyoInfo(p.owner);
          ui.cutin = {
            who: `${di.crest} ${NAMES[id]}성 (${REGIONS[Math.floor(id / 4)].name})`,
            color: di.color, face: di.img, bg: EVENT_ART.castle,
            line: `${di.full} · 병력 ${p.armies}군`,
            sub: `🌾쌀 ${y.rice} · 🪙세금 ${y.tax}${p.revolt ? ' · 🔥반란표지' : ''}`
          };
        }
        render(); return;
      }
      case 'nextCastle': {
        const owned = G.owned(me());
        const target = owned.find(p => !actionOfProv(p.id)) || owned[0];
        if (target) { ui.sel = target.id; ui.sheetOpen = true; focusProvince(target.id); render(); }
        return;
      }
      case 'assignAct': {
        if (ui.sel === null) return;
        const aid = d.a, sl = ui.draft.slots;
        const wasHere = sl[aid] === ui.sel;
        ACTIONS.forEach(x => { if (sl[x] === ui.sel) sl[x] = null; });
        if (!wasHere) {
          sl[aid] = ui.sel;
          const next = G.owned(me()).find(p => !actionOfProv(p.id));
          if (next) { ui.sel = next.id; focusProvince(next.id); }
          else { ui.sheetOpen = false; }
        }
        save(); render(); return;
      }
      case 'bid+': ui.draft.bid = Math.min(ui.draft.bid + 1, Math.min(human().gold, 12)); save(); render(); return;
      case 'bid-': ui.draft.bid = Math.max(0, ui.draft.bid - 1); save(); render(); return;
      case 'auto': {
        const p = AI.plan(G, me());
        ui.draft = { slots: Object.assign({}, p.slots), bid: p.bid };
        ui.sheetOpen = false;
        save(); render(); return;
      }
      case 'confirm': {
        const r = G.submitPlan(me(), { slots: ui.draft.slots, bid: ui.draft.bid });
        if (!r.ok) { alert(r.error); return; }
        ui.draft = { slots: {}, bid: 0 }; ui.sheetOpen = false; ui.paused = false;
        SND.play('phase');
        pump(false); return;
      }
      case 'special': {
        const r = G.chooseSpecial(me(), d.id);
        if (!r.ok) { alert(r.error); return; }
        ui.paused = false; SND.play('phase'); pump(false); return;
      }
      case 'target': {
        ui.target = +d.id; ui.sel = ui.target;
        ui.count = G.legalOrders(me(), s.pending.from, s.pending.friendly).find(o => o.to === ui.target).max;
        focusProvince(ui.target); render(); return;
      }
      case 'cnt+': ui.count++; render(); return;
      case 'cnt-': ui.count = Math.max(1, ui.count - 1); render(); return;
      case 'cntmax': ui.count = 999; render(); return;
      case 'go': {
        const before = snapshot();
        const r = G.submitOrder(me(), { to: ui.target, count: ui.count });
        if (!r.ok) { alert(r.error); return; }
        ui.fx = buildFx(before);
        recordMarketPoint(false);
        ui.target = null; ui.paused = false;
        render();
        if (!ui.towerOpen) pump(false);
        return;
      }
      case 'hold': G.skipOrder(me()); ui.target = null; ui.paused = false; pump(false); return;
    }
  }

  document.addEventListener('click', act);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); $('#drawer').hidden = true; ui.sheetOpen = false; renderCmdSheet(); } });
  $('#sound-btn').setAttribute('aria-pressed', String(SND.isOn()));
  bindMapDrag();
  renderSetup();
  if (store.get(SAVE) && load()) { $('#setup').hidden = true; $('#game').hidden = false; resetCam(); pump(false); }
  window.__shogun = { get game() { return G; }, launchGameFromDraft, enterDraft, pump, render };
})();
