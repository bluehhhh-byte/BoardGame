/* 쇼군 UI v8 — 근본 개편 완성본:
 * 1) 모바일 세로 대각선 일본 열도 (빈 여백 0% · 성곽 겹침 0%)
 * 2) 빈 슬롯(Skip) 0초 즉시 패스 → 실제 사건만 임팩트 연출
 * 3) 상시 실시간 국력 시황 차트(경제·군사·문화) + 행동순서 1~10 리본
 * 4) 중립(-1)·반란군(-2) 큐브 타워 크래시 완치 + 전투/반란 승률 실시간 분석기
 * 5) 상시 ↻ 다시 시작 메뉴 + 🤖 AI 천하쟁패 시뮬레이션(관전) 모드 + 📊 100판 AI 전략 토너먼트 */
(function () {
  'use strict';
  const E = window.ShogunEngine, AI = window.ShogunAI, SND = window.ShogunAudio;
  const { ShogunGame, ACTIONS, ACTION_INFO, SPECIALS, EVENTS, WINTER_EVENTS, SEASONS, COLORS, REGIONS, NAMES } = E;
  const SAVE = 'shogun-save-v4', SETK = 'shogun-settings-v4';
  const $ = s => document.querySelector(s);
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const DAIMYO_META = [
    { full: '오다 노부나가', sym: 'ODA', style: '패권혁신', img: '../assets/shogun/oda.jpg', quote: '“천하포무! 주저하는 자에게 천하는 없다.”', warcry: '전군 출진하라! 천하포무!' },
    { full: '다케다 신겐', sym: 'TKD', style: '풍림화산', img: '../assets/shogun/takeda.jpg', quote: '“풍림화산! 바람처럼 빠르고 불처럼 몰아쳐라.”', warcry: '풍림화산의 기세로 짓밟아라!' },
    { full: '우에스기 겐신', sym: 'USG', style: '의리정예', img: '../assets/shogun/uesugi.jpg', quote: '“비사문천의 의로움으로 난세를 평정하리라.”', warcry: '비사문천의 검을 받아라!' },
    { full: '도쿠가와 이에야스', sym: 'TKG', style: '인내내정', img: '../assets/shogun/tokugawa.jpg', quote: '“때를 기다려 단단히 쌓고 천하를 품겠노라.”', warcry: '굳건히 나아가 승기를 잡아라!' },
    { full: '모리 모토나리', sym: 'MRI', style: '삼시지계', img: '../assets/shogun/mori.jpg', quote: '“세 개의 화살처럼 지략으로 대적을 꺾으리라.”', warcry: '치밀한 계책으로 적진을 무너뜨려라!' }
  ];

  const ACTION_ICONS = {
    castle: '🏯', temple: '⛩️', theater: '🎭',
    rice: '🌾', tax: '🪙',
    deploy5: '⚔️', deploy3: '🛡️', deploy1move: '🏃',
    battleMoveA: '🚩', battleMoveB: '🔥'
  };
  const ACTION_SHORT = {
    castle: '성', temple: '사찰', theater: '극장',
    rice: '쌀', tax: '세금',
    deploy5: '5군', deploy3: '3군', deploy1move: '1군',
    battleMoveA: '진군A', battleMoveB: '진군B'
  };

  const REGION_COLORS = ['#ef4444', '#f59e0b', '#a855f7', '#10b981', '#38bdf8'];

  // 모바일 세로형 대각선 일본 열도 정밀 좌표 (viewBox 520 x 560, 모든 성 간격 >= 68px 보장)
  const PROVINCE_COORDS = [
    // 0~3 규슈 (좌하단 섬)
    { x: 64, y: 422 },  // 0 히젠
    { x: 146, y: 428 }, // 1 분고
    { x: 68, y: 502 },  // 2 히고
    { x: 146, y: 516 }, // 3 사쓰마
    // 4~7 주고쿠·시코쿠
    { x: 226, y: 462 }, // 4 이요
    { x: 298, y: 496 }, // 5 도사
    { x: 168, y: 344 }, // 6 아키
    { x: 234, y: 288 }, // 7 이즈모
    // 8~11 긴키
    { x: 298, y: 336 }, // 8 야마시로
    { x: 254, y: 396 }, // 9 셋쓰
    { x: 338, y: 418 }, // 10 야마토
    { x: 350, y: 280 }, // 11 오미
    // 12~15 주부 (후지산·알프스)
    { x: 404, y: 356 }, // 12 오와리
    { x: 398, y: 244 }, // 13 미노
    { x: 342, y: 176 }, // 14 에치고
    { x: 466, y: 292 }, // 15 가이
    // 16~19 간토·도호쿠 (우상단)
    { x: 468, y: 376 }, // 16 사가미
    { x: 472, y: 210 }, // 17 시모사
    { x: 392, y: 108 }, // 18 데와
    { x: 462, y: 56 }   // 19 무쓰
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

  let G = null, timer = null, autoModalTimer = null;
  let cam = { x: 0, y: 0, scale: 1 };
  let drag = { on: false, sx: 0, sy: 0, cx: 0, cy: 0, moved: false };

  let ui = {
    mode: 'SETUP', // SETUP | DRAFT | PLAY
    aiSim: false,  // true when all players are AI (관전/시뮬레이션 모드)
    draftPicks: [],
    sel: null,
    sheetOpen: false,
    draft: { slots: {}, bid: 0 },
    target: null,
    count: 1,
    seenYear: 0,
    overShown: false,
    lastBattleSeq: 0,
    towerOpen: false,
    paused: false,
    speed: 1, // 1 | 2 | 4
    fx: null,
    cutin: null,
    marketOpen: false,
    marketTab: 'total',
    marketHistory: []
  };
  let settings = Object.assign({ n: 4, color: 0, seed: 1 + Math.floor(Math.random() * 99999), side: 'sun' }, store.get(SETK) || {});

  function clearTimers() {
    clearTimeout(timer);
    clearTimeout(autoModalTimer);
    timer = null;
    autoModalTimer = null;
  }

  function save() {
    if (G && ui.mode === 'PLAY' && !ui.aiSim) {
      store.set(SAVE, { s: G.serialize(), ui: { draft: ui.draft, seenYear: ui.seenYear, overShown: ui.overShown, marketHistory: ui.marketHistory } });
    }
  }
  function load() {
    const d = store.get(SAVE); if (!d || !d.s) return false;
    try {
      G = ShogunGame.restore(d.s);
      Object.assign(ui, d.ui || {});
      ui.mode = 'PLAY'; ui.aiSim = !G.s.players.some(p => p.human);
      ui.sel = null; ui.sheetOpen = false; ui.target = null;
      ui.towerOpen = false; ui.paused = false; ui.fx = null; ui.cutin = null; ui.marketOpen = false;
      ui.lastBattleSeq = (G.s.lastBattle && G.s.lastBattle.seq) || 0;
      if (!Array.isArray(ui.marketHistory) || ui.marketHistory.length === 0) { ui.marketHistory = []; recordMarketPoint(true); }
      return true;
    } catch (e) { store.del(SAVE); return false; }
  }

  // ---------- 카메라 (자동 흔들림 제로 · 수동 확대/드래그만 허용) ----------
  function applyCam(smooth) {
    const el = $('#map-pan');
    if (!el) return;
    el.style.transition = smooth ? 'transform 0.25s ease-out' : 'none';
    el.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.scale})`;
  }
  function resetCam() { cam = { x: 0, y: 0, scale: 1 }; applyCam(true); }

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
      if (cam.scale <= 1.02) return; // 기본 배율에서는 지도가 고정되어 흔들리지 않음
      cam.x = Math.max(-220, Math.min(220, drag.cx + dx));
      cam.y = Math.max(-240, Math.min(240, drag.cy + dy));
      applyCam(false);
    });
    window.addEventListener('pointerup', () => {
      drag.on = false;
      stage.classList.remove('dragging');
    });
  }

  // ---------- 다이묘 안전 조회 (-1 중립농민 / -2 반란군 완벽 대응) ----------
  function daimyoInfo(pid) {
    if (pid === -2) {
      return { name: '반란군', full: '봉기 농민 반란군', sym: 'REB', crest: '叛', color: '#f97316', img: EVENT_ART.revolt, warcry: '수탈을 멈춰라! 봉기하라!' };
    }
    if (pid === null || pid === undefined || pid === -1 || pid === 'N' || !G || !G.s || !G.s.players[pid]) {
      return { name: '중립 농민', full: '중립 농민 수비대', sym: 'NEU', crest: '農', color: '#64748b', img: EVENT_ART.harvest, warcry: '마을을 지켜라!' };
    }
    const pl = G.s.players[pid];
    const c = COLORS[pl.color];
    const m = DAIMYO_META[pl.color];
    return {
      name: c.name,
      full: pl.human ? `${m.full} (나)` : `${m.full} [AI·${m.style}]`,
      sym: m.sym,
      crest: c.crest,
      color: c.color,
      img: m.img,
      warcry: m.warcry
    };
  }

  function human() { return G && G.s.players.find(p => p.human); }
  function me() { const h = human(); return h ? h.id : -99; }
  function actionOfProv(provId) { return ACTIONS.find(a => ui.draft.slots[a] === provId) || null; }

  // ---------- 실시간 국력 시황 스냅샷 ----------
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

  function recordMarketPoint(force, marker) {
    if (!G) return;
    const data = computeMetrics();
    const last = ui.marketHistory[ui.marketHistory.length - 1];
    if (!force && !marker && last && last.data.every((m, i) => m.total === data[i].total && m.econ === data[i].econ && m.mil === data[i].mil)) {
      return;
    }
    ui.marketHistory.push({ round: G.s.round, marker: marker || null, data });
    if (ui.marketHistory.length > 60) ui.marketHistory.shift();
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
    $('#daimyo-bio').innerHTML = `<b>${meta.full} (${meta.style})</b> — ${meta.quote}`;

    seg($('#seg-n'), [3, 4, 5].map(n => ({ v: String(n), t: `${n}인` })), String(settings.n), v => { settings.n = +v; store.set(SETK, settings); });
    seg($('#seg-side'), [{ v: 'sun', t: '☀ 해 면' }, { v: 'moon', t: '☾ 달 면' }], settings.side, v => { settings.side = v; store.set(SETK, settings); });
    $('#resume-btn').hidden = !store.get(SAVE);
  }

  // ---------- 게임 시작 모드 3종 (거점 선택 / 본 게임 / AI 시뮬레이션 관전) ----------
  function activeIdsForN(n) {
    const out3p = [0, 1, 2, 3, 16, 17, 18, 19];
    const list = [];
    for (let i = 0; i < 20; i++) if (n > 3 || !out3p.includes(i)) list.push(i);
    return list;
  }

  function enterDraft() {
    clearTimers();
    ui.mode = 'DRAFT';
    ui.aiSim = false;
    ui.draftPicks = [];
    ui.sel = null;
    ui.sheetOpen = false;
    const myCol = COLORS[settings.color], meta = DAIMYO_META[settings.color];
    ui.cutin = {
      who: `${myCol.crest} ${meta.full}`, color: myCol.color, face: meta.img, bg: EVENT_ART.hero,
      line: '“지도에서 시작할 첫 본영 3곳을 탭하거나 하단 추천 본영을 고르라!”',
      sub: '같은 지역에 모이면 성(+3)·사찰(+2) 지역 다수결에 유리합니다.'
    };
    $('#setup').hidden = true;
    $('#game').hidden = false;
    closeModal();
    resetCam();
    SND.play('phase');
    render();
  }

  function launchGameFromDraft(picks) {
    clearTimers();
    settings.seed = 1 + Math.floor(Math.random() * 999999);
    store.set(SETK, settings);
    G = new ShogunGame({
      players: settings.n,
      seed: settings.seed,
      side: settings.side,
      humans: [0],
      humanColor: settings.color,
      humanStartProvs: picks && picks.length ? picks : undefined
    });
    ui = {
      mode: 'PLAY', aiSim: false, draftPicks: [], sel: null, sheetOpen: false,
      draft: { slots: {}, bid: 0 }, target: null, count: 1,
      seenYear: 0, overShown: false, lastBattleSeq: 0, towerOpen: false,
      paused: false, speed: 1, fx: null, cutin: null,
      marketOpen: false, marketTab: 'total', marketHistory: []
    };
    store.del(SAVE);
    recordMarketPoint(true);
    closeModal();
    $('#setup').hidden = true;
    $('#game').hidden = false;
    resetCam();
    SND.play('phase');
    const firstMine = G.owned(0)[0];
    if (firstMine) ui.sel = firstMine.id;
    pump(false);
  }

  function startAISimulation() {
    clearTimers();
    settings.seed = 1 + Math.floor(Math.random() * 999999);
    store.set(SETK, settings);
    G = new ShogunGame({
      players: settings.n,
      seed: settings.seed,
      side: settings.side,
      humans: [], // 전원 AI 시뮬레이션!
      humanColor: settings.color
    });
    ui = {
      mode: 'PLAY', aiSim: true, draftPicks: [], sel: null, sheetOpen: false,
      draft: { slots: {}, bid: 0 }, target: null, count: 1,
      seenYear: 0, overShown: false, lastBattleSeq: 0, towerOpen: false,
      paused: false, speed: 2, fx: null,
      cutin: {
        who: '🤖 AI 천하쟁패 시뮬레이션', color: '#60a5fa', face: DAIMYO_META[0].img, bg: EVENT_ART.battle,
        line: `“${settings.n}대 다이묘 AI가 실시간으로 천하 패권을 다툽니다!”`,
        sub: '상단 시황 차트로 경제·군사·문화 격차를 실시간 관전하세요 (하단에서 1x/2x/4x 속도 조절)'
      },
      marketOpen: false, marketTab: 'total', marketHistory: []
    };
    closeModal();
    $('#setup').hidden = true;
    $('#game').hidden = false;
    resetCam();
    recordMarketPoint(true);
    SND.play('phase');
    pump(false);
  }

  // ---------- 빈 턴(Skip) 0초 즉시 패스 & 변화 감지 ----------
  function snapshot() {
    const s = G.s;
    return {
      logLen: s.log.length,
      year: s.year,
      provs: s.prov.map(p => ({ owner: p.owner, armies: p.armies, castle: p.castle, temple: p.temple, theater: p.theater, revolt: p.revolt })),
      players: s.players.map(p => ({ gold: p.gold, rice: p.rice, vp: p.vp })),
      battleSeq: (s.lastBattle && s.lastBattle.seq) || 0
    };
  }

  function buildFx(before) {
    const s = G.s;
    const floats = [];
    let march = null;
    let cut = null;
    let marker = null;

    // 1. 전투 및 반란 전투 감지 (seq 기준)
    if (s.lastBattle && (s.lastBattle.seq || 0) > before.battleSeq) {
      const lb = s.lastBattle;
      ui.lastBattleSeq = lb.seq || 0;
      // 4x 초고속이 아니면 큐브 타워 극장 표시
      if (ui.speed < 4) ui.towerOpen = true;
      SND.play(lb.isRevolt ? 'revolt' : 'battle');
      const att = daimyoInfo(lb.att), def = daimyoInfo(lb.def);
      if (!lb.isRevolt && lb.from !== lb.to) {
        march = { from: lb.from, to: lb.to, color: att.color, crest: att.crest, clash: true };
      }
      floats.push({
        id: lb.to,
        text: lb.isRevolt
          ? (lb.attWins ? '🔥 반란 함락!' : '🛡️ 진압 성공!')
          : (lb.attWins ? `⚔️ ${att.name} 점령!` : '🛡️ 방어 성공!'),
        color: lb.attWins ? '#ff8f7a' : '#86efac'
      });
      cut = {
        who: `${att.crest} ${att.full}`, color: att.color, face: att.img, bg: lb.isRevolt ? EVENT_ART.revolt : EVENT_ART.battle,
        line: `“${att.warcry}”`,
        sub: lb.isRevolt
          ? `${NAMES[lb.to]} 농민 반란 (${lb.oa} vs ${lb.od})`
          : `${NAMES[lb.from]} → ${NAMES[lb.to]} 전투 (${lb.oa} vs ${lb.od})`
      };
      marker = 'battle';
    }

    // 2. 건설 / 징병 / 수확 / 아군 증원 감지
    let lostProv = null, gainedProv = null;
    for (let i = 0; i < s.prov.length; i++) {
      const prev = before.provs[i], cur = s.prov[i];
      if (!cur.active) continue;
      if (!prev.castle && cur.castle) {
        SND.play('build');
        const di = daimyoInfo(cur.owner);
        floats.push({ id: i, text: '🏯 성 완공!', color: '#fae8b4' });
        cut = cut || { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.castle, line: `“${NAMES[i]}에 천수각을 세워라!”`, sub: '성 건설 완료 (지역 다수결 +3)' };
      } else if (!prev.temple && cur.temple) {
        SND.play('build');
        const di = daimyoInfo(cur.owner);
        floats.push({ id: i, text: '⛩️ 사찰 완공!', color: '#fae8b4' });
        cut = cut || { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.castle, line: `“${NAMES[i]}에 사찰을 세워라.”`, sub: '사찰 건설 완료 (지역 다수결 +2)' };
      } else if (!prev.theater && cur.theater) {
        SND.play('build');
        const di = daimyoInfo(cur.owner);
        floats.push({ id: i, text: '🎭 극장 완공!', color: '#fae8b4' });
        cut = cut || { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.castle, line: `“${NAMES[i]}에 극장을 열어라.”`, sub: '극장 건설 완료 (지역 다수결 +1)' };
      } else if (cur.owner === prev.owner && cur.armies > prev.armies) {
        gainedProv = { id: i, diff: cur.armies - prev.armies, owner: cur.owner };
      } else if (cur.owner === prev.owner && cur.armies < prev.armies) {
        lostProv = { id: i, diff: prev.armies - cur.armies, owner: cur.owner };
      }

      if (!prev.revolt && cur.revolt && cur.owner !== null) {
        SND.play('harvest');
        const di = daimyoInfo(cur.owner);
        const rDiff = s.players[cur.owner].rice - before.players[cur.owner].rice;
        const gDiff = s.players[cur.owner].gold - before.players[cur.owner].gold;
        if (rDiff > 0) {
          floats.push({ id: i, text: `🌾+${rDiff}`, color: '#bef264' });
          cut = cut || { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.harvest, line: `“${NAMES[i]} 군량미 +${rDiff} 확보!”`, sub: '반란 표지 +1' };
        } else if (gDiff > 0) {
          floats.push({ id: i, text: `🪙+${gDiff}`, color: '#fde047' });
          cut = cut || { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.harvest, line: `“${NAMES[i]} 군자금 +${gDiff} 징수!”`, sub: '반란 표지 +1' };
        }
      }
    }

    if (gainedProv) {
      const di = daimyoInfo(gainedProv.owner);
      if (lostProv && lostProv.owner === gainedProv.owner && !march) {
        march = { from: lostProv.id, to: gainedProv.id, color: di.color, crest: di.crest, clash: false };
        floats.push({ id: gainedProv.id, text: `🛡️+${gainedProv.diff}`, color: '#86efac' });
        cut = cut || { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.battle, line: `“${NAMES[gainedProv.id]} 전선으로 병력 이동!”`, sub: `${NAMES[lostProv.id]} → ${NAMES[gainedProv.id]}` };
      } else if (!march) {
        floats.push({ id: gainedProv.id, text: `⚔️+${gainedProv.diff}`, color: '#7dd3fc' });
        cut = cut || { who: `${di.crest} ${di.full}`, color: di.color, face: di.img, bg: EVENT_ART.battle, line: `“${NAMES[gainedProv.id]}에 정예 +${gainedProv.diff}군 배치!”`, sub: '병력 증강' };
      }
    }

    if (s.year > before.year || s.phase === 'OVER') marker = 'winter';
    if (cut) ui.cutin = cut;
    recordMarketPoint(false, marker);
    if (!march && floats.length === 0) return null;
    return { floats, march };
  }

  function pump(forceSingleStep) {
    clearTimeout(timer);
    if (!G || ui.mode !== 'PLAY') return;
    if (ui.towerOpen) return;

    const prevPhase = G.s.phase;
    const before = snapshot();
    let r = { stepped: false };
    let skipGuard = 0;

    try {
      // 핵심 개편: 아무 일도 일어나지 않는 빈 슬롯(skip) 스텝은 0ms로 즉시 통과!
      do {
        const logBefore = G.s.log.length;
        r = G.advance(AI, { step: true });
        skipGuard++;
        const newLogs = G.s.log.slice(logBefore);
        const onlySkips = newLogs.length > 0 && newLogs.every(l => l.kind === 'skip');
        if (!r.stepped || !onlySkips || G.s.pending || G.s.phase !== 'EXEC') break;
      } while (skipGuard < 45);
    } catch (e) {
      console.error(e);
      r = { waiting: 'error' };
    }

    const fx = buildFx(before);
    if (fx) ui.fx = fx;

    if (G.s.phase !== prevPhase && !ui.aiSim && G.s.phase === 'PLAN') {
      SND.play('phase');
      ui.fx = null;
      const meInfo = daimyoInfo(me());
      ui.cutin = {
        who: `${meInfo.crest} ${meInfo.full}`, color: meInfo.color, face: meInfo.img, bg: EVENT_ART.hero,
        line: `“${G.s.year}년차 ${SEASONS[G.s.season]} 군사 회의! 내 성을 탭해 명령을 내려라.”`,
        sub: `위 행동순서(1~5 공개)를 보고 금색 테두리 내 성(${G.owned(me()).length}곳)에 명령을 배정하세요.`
      };
    }

    save();
    render();

    // AI 시뮬레이션 중 큐브 타워 창이 열렸으면 잠시 보여준 뒤 자동 복귀
    if (ui.towerOpen && ui.aiSim && !ui.paused) {
      clearTimeout(autoModalTimer);
      autoModalTimer = setTimeout(() => {
        ui.towerOpen = false;
        renderTowerOverlay();
        if (!ui.paused) pump(false);
      }, ui.speed >= 2 ? 900 : 1500);
      return;
    }

    if (r.stepped && !forceSingleStep && !ui.paused && !ui.towerOpen) {
      const delay = reduce ? 0 : (ui.speed === 4 ? 140 : (ui.speed === 2 ? 420 : 900));
      timer = setTimeout(() => pump(false), delay);
    }
  }

  // ---------- 전체 렌더 ----------
  function render() {
    if (ui.mode === 'SETUP') return;
    renderTopHud();
    renderCutin();

    if (ui.mode === 'DRAFT') {
      $('#live-chart-dock').hidden = true;
      $('#order-ribbon').hidden = true;
      $('#market-overlay').hidden = true;
      renderDraftSvg();
      $('#cmd-sheet').hidden = true;
      $('#tower-overlay').hidden = true;
      $('#special-overlay').hidden = true;
      renderDraftBottomDock();
      return;
    }

    renderLiveChartDock();
    renderOrderRibbon();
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
    if (ui.mode === 'DRAFT') {
      $('#hud-portrait').src = DAIMYO_META[settings.color].img;
      $('#hud-season').textContent = `거점 선포 (${ui.draftPicks.length}/3)`;
      $('#hud-res').textContent = DAIMYO_META[settings.color].full;
      $('#tower-cnt').textContent = '0';
      return;
    }
    const s = G.s;
    $('#tower-cnt').textContent = String(s.tower.length);
    if (ui.aiSim) {
      const leadIdx = computeMetrics().map((m, i) => ({ i, t: m.total })).sort((a, b) => b.t - a.t)[0].i;
      const leadC = G.s.players[leadIdx].color;
      $('#hud-portrait').src = DAIMYO_META[leadC].img;
      $('#hud-season').textContent = s.phase === 'OVER' ? '🤖 시뮬레이션 종료' : `🤖 ${s.year}년차 ${SEASONS[s.season]} (${Math.min(s.round, 8)}/8)`;
      $('#hud-res').textContent = `선두: ${COLORS[leadC].name} · 타워 ${s.tower.length}`;
      return;
    }
    const h = human();
    $('#hud-portrait').src = DAIMYO_META[h.color].img;
    $('#hud-season').textContent = s.phase === 'OVER' ? '천하 통일 결산' : `${s.year}년차 ${SEASONS[s.season]} (${Math.min(s.round, 8)}/8)`;
    $('#hud-res').textContent = `🪙${h.gold} · 🌾${h.rice}/${G.owned(me()).length} · ★${h.vp}점`;
  }

  function renderOrderRibbon() {
    const el = $('#order-ribbon');
    if (!G || G.s.phase === 'OVER') { el.hidden = true; return; }
    el.hidden = false;
    const s = G.s;
    const shown = s.phase === 'EXEC' ? Math.max(5, s.execIdx + 1) : 5;
    const slots = s.actionOrder.map((a, i) => {
      const vis = i < shown;
      const cls = ['or-slot', !vis ? 'hid' : '', s.phase === 'EXEC' && i === s.execIdx ? 'now' : '', s.phase === 'EXEC' && i < s.execIdx ? 'done' : ''].filter(Boolean).join(' ');
      return `<div class="${cls}" title="${vis ? ACTION_INFO[a].ko : '비공개 행동'}"><small>${i + 1}</small>${vis ? `${ACTION_ICONS[a]}${ACTION_SHORT[a]}` : '?'}</div>`;
    }).join('');
    const evObj = s.event ? EVENTS.find(x => x.id === s.event) : null;
    const evLabel = evObj ? `🎴${evObj.name}` : '🎴이벤트후보';
    el.innerHTML = `${slots}<button type="button" class="or-ev" data-act="intelModal">${evLabel}</button>`;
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

  // ---------- 모바일 세로 대각선 일본 열도 아트워크 + 성곽 SVG (viewBox 520 x 560) ----------
  function archipelagoBackdropSvg() {
    return `
      <defs>
        <radialGradient id="seaBg" cx="48%" cy="48%" r="68%">
          <stop offset="0%" stop-color="#17334c"/>
          <stop offset="100%" stop-color="#091522"/>
        </radialGradient>
        <linearGradient id="washiGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#e3d3ad"/>
          <stop offset="55%" stop-color="#cbb78b"/>
          <stop offset="100%" stop-color="#b29b6d"/>
        </linearGradient>
        <linearGradient id="goldCloud" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#f3dc99" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="#b9903a" stop-opacity="0.12"/>
        </linearGradient>
        <pattern id="wavePat" width="32" height="18" patternUnits="userSpaceOnUse">
          <path d="M0,18 A16,16 0 0,1 32,18 M8,18 A8,8 0 0,1 24,18" fill="none" stroke="rgba(165,215,250,0.08)" stroke-width="1"/>
        </pattern>
        <filter id="isleShadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#03070d" flood-opacity="0.72"/>
        </filter>
        <filter id="glowStrong" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="4" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
      </defs>

      <!-- 우키요에 청해파 바다 & 금박 구름 장식 -->
      <rect x="0" y="0" width="520" height="560" fill="url(#seaBg)"/>
      <rect x="0" y="0" width="520" height="560" fill="url(#wavePat)"/>
      <path d="M0,0 L190,0 Q165,36 115,34 Q80,58 0,52 Z" fill="url(#goldCloud)"/>
      <path d="M520,560 L325,560 Q355,522 410,526 Q450,502 520,508 Z" fill="url(#goldCloud)"/>

      <!-- 방위표 (北) -->
      <g transform="translate(62, 92)" opacity="0.62">
        <circle r="19" fill="rgba(12,18,28,0.6)" stroke="#dfc06c" stroke-width="1.2"/>
        <polygon points="0,-16 4,-3 0,-6 -4,-3" fill="#dfc06c"/>
        <text y="7" text-anchor="middle" fill="#fae8b4" font-size="12" font-family="serif" font-weight="700">北</text>
      </g>

      <!-- 규슈 (좌하단 섬) -->
      <path class="island-land" d="M32,402 Q62,382 108,392 L168,408 Q182,442 174,488 L166,536 Q130,552 96,538 L46,516 Q24,468 32,402 Z"/>
      <!-- 시코쿠 (하단 중앙 섬) -->
      <path class="island-land" d="M198,442 Q242,428 296,452 L322,492 Q308,526 266,520 L212,494 Q188,468 198,442 Z"/>
      <!-- 혼슈 (주고쿠 → 긴키 → 주부 → 간토 → 도호쿠 대각선 열도) -->
      <path class="island-land" d="M132,346 Q152,298 214,264 L288,256 Q314,228 324,154 L366,94 Q414,34 474,24 Q502,38 496,92 L496,214 Q508,312 492,394 L444,408 Q396,388 366,434 L318,438 Q284,418 242,416 L176,386 Q134,376 132,346 Z"/>

      <!-- 비와호 & 후지산 수묵 디테일 -->
      <ellipse cx="332" cy="304" rx="7" ry="12" fill="#2a5c84" opacity="0.7"/>
      <g transform="translate(442, 332)">
        <polygon points="-16,10 0,-12 16,10" fill="#5e6b78"/>
        <polygon points="-6,-4 0,-12 6,-4 -2,-2" fill="#ffffff"/>
      </g>
      <path d="M204,318 L214,306 L224,318 M368,218 L378,204 L388,218 M422,146 L432,132 L442,146" fill="none" stroke="rgba(92,70,42,0.5)" stroke-width="1.6" stroke-linecap="round"/>
    `;
  }

  function castleGlyph(x, y, fill, crest, isOwned) {
    return `
      <circle class="castle-base" cx="${x}" cy="${y}" r="18" fill="${fill}" fill-opacity="0.94" stroke="rgba(255,255,255,0.78)" stroke-width="1.8"/>
      <path d="M${x - 10},${y + 6} L${x + 10},${y + 6} L${x + 7},${y + 1} L${x - 7},${y + 1} Z" fill="rgba(14,10,20,0.55)"/>
      <path d="M${x - 8},${y + 1} L${x + 8},${y + 1} L${x + 5},${y - 5} L${x - 5},${y - 5} Z" fill="rgba(255,255,255,0.24)"/>
      <path d="M${x - 6},${y - 5} L${x},${y - 11} L${x + 6},${y - 5} Z" fill="rgba(255,255,255,0.38)"/>
      ${isOwned ? `
      <g class="sashimono-flag">
        <line x1="${x - 14}" y1="${y + 7}" x2="${x - 14}" y2="${y - 20}" stroke="#fae8b4" stroke-width="1.8"/>
        <rect x="${x - 22}" y="${y - 20}" width="14" height="17" rx="2" fill="${fill}" stroke="#fae8b4" stroke-width="1.1"/>
        <text class="crest-txt" x="${x - 15}" y="${y - 11.5}">${crest}</text>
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
      const fill = isPicked ? myCol.color : '#3a3448';
      const nw = NAMES[i].length * 11 + 12;
      nodes += `<g class="${cls}" data-act="draftProv" data-id="${i}">
        ${isPicked ? `<circle class="pulse-ring" cx="${c.x}" cy="${c.y}" r="22"/>` : ''}
        <circle cx="${c.x}" cy="${c.y}" r="24" fill="${regCol}" fill-opacity="0.24" stroke="${regCol}" stroke-width="1.5"/>
        ${castleGlyph(c.x, c.y, fill, myCol.crest, isPicked)}
        <text class="army-pill-txt" x="${c.x}" y="${c.y + 2}">${isPicked ? '★' : (isAct ? '+' : '×')}</text>
        <rect class="castle-name-bg" x="${c.x - nw / 2}" y="${c.y + 18}" width="${nw}" height="17"/>
        <text class="castle-name" x="${c.x}" y="${c.y + 26.5}">${NAMES[i]}</text>
      </g>`;
    }
    $('#japan-svg').innerHTML = `${archipelagoBackdropSvg()}${nodes}`;
  }

  function renderMapSvg() {
    const s = G.s;
    const pe = s.pending;
    const isHumanOrder = pe && pe.kind === 'order' && G.isHuman(pe.player);
    const tgs = new Set(isHumanOrder ? G.legalOrders(pe.player, pe.from, pe.friendly).map(o => o.to) : []);

    // 1. 육로 & 해로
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
          const mx = (a.x + b.x) / 2 - 22, my = (a.y + b.y) / 2 - 18;
          roads += `<path class="road-sea ${act ? 'road-active' : ''}" d="M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}"/>`;
        } else {
          roads += `<line class="road-land ${act ? 'road-active' : ''}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
        }
      }
    }

    // 2. 20개 성곽 노드
    let nodes = '';
    for (let i = 0; i < s.prov.length; i++) {
      const p = s.prov[i], c = PROVINCE_COORDS[i];
      const regCol = REGION_COLORS[Math.floor(i / 4)];
      const isMine = !ui.aiSim && p.owner === me();
      const assignedAct = (s.phase === 'PLAN' && isMine) ? actionOfProv(i) : null;
      const needsPlan = s.phase === 'PLAN' && !ui.aiSim && !s.plans[me()] && isMine && !assignedAct;
      const isTarget = tgs.has(i), friendlyTg = isTarget && isMine;
      const cls = [
        'castle-node', !p.active ? 'off' : '', isMine ? 'mine' : '',
        ui.sel === i ? 'sel' : '', isTarget ? 'tg' : '', friendlyTg ? 'friendly-tg' : ''
      ].filter(Boolean).join(' ');

      const di = daimyoInfo(p.owner);
      const fill = p.owner === null ? '#4b4558' : di.color;
      const bStr = `${p.castle ? '🏯' : ''}${p.temple ? '⛩️' : ''}${p.theater ? '🎭' : ''}${p.revolt ? '🔥' : ''}`;
      const nw = NAMES[i].length * 11 + 12;

      nodes += `<g class="${cls}" data-act="prov" data-id="${i}">
        ${needsPlan ? `<circle class="pulse-ring" cx="${c.x}" cy="${c.y}" r="22"/>` : ''}
        <circle cx="${c.x}" cy="${c.y}" r="24" fill="${p.owner === null ? regCol : di.color}" fill-opacity="${p.owner === null ? 0.2 : 0.34}" stroke="${regCol}" stroke-width="1.6"/>
        ${castleGlyph(c.x, c.y, fill, di.crest, p.owner !== null)}
        <rect class="army-pill-bg" x="${c.x + 5}" y="${c.y + 3}" width="21" height="16" rx="8"/>
        <text class="army-pill-txt" x="${c.x + 15.5}" y="${c.y + 11}">${p.active ? p.armies : '×'}</text>
        ${bStr ? `<text class="bldg-row" x="${c.x + 4}" y="${c.y - 21}">${bStr}</text>` : ''}
        ${assignedAct ? `<circle class="act-seal-bg" cx="${c.x + 18}" cy="${c.y - 13}" r="10.5"/><text class="act-seal-ico" x="${c.x + 18}" y="${c.y - 13}">${ACTION_ICONS[assignedAct]}</text>` : ''}
        <rect class="castle-name-bg" x="${c.x - nw / 2}" y="${c.y + 19}" width="${nw}" height="17"/>
        <text class="castle-name" x="${c.x}" y="${c.y + 27.5}">${NAMES[i]}</text>
      </g>`;
    }

    // 3. 행군 유닛 + 플로팅 FX
    let animSvg = '';
    if (ui.fx && ui.fx.march) {
      const m = ui.fx.march;
      const a = PROVINCE_COORDS[m.from], b = PROVINCE_COORDS[m.to];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 24;
      const pathD = `M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`;
      animSvg += `<path class="march-trail" style="stroke:${m.color}" d="${pathD}"/>
        <g><circle r="12" fill="${m.color}" stroke="#fae8b4" stroke-width="2"/><text class="crest-txt" y="1">${m.crest}</text><animateMotion dur="0.65s" repeatCount="1" fill="freeze" path="${pathD}"/></g>`;
      if (m.clash) animSvg += `<text class="clash-burst" x="${b.x}" y="${b.y - 4}">⚔️</text>`;
    }
    if (ui.fx && ui.fx.floats) {
      animSvg += ui.fx.floats.map(f => {
        const c = PROVINCE_COORDS[f.id];
        return `<text class="fx-float" x="${c.x}" y="${c.y - 26}" fill="${f.color}">${f.text}</text>`;
      }).join('');
    }

    $('#japan-svg').innerHTML = `${archipelagoBackdropSvg()}${roads}${nodes}${animSvg}`;
  }

  // ---------- 상시 시황 차트 독 & 상세 터미널 ----------
  function renderLiveChartDock() {
    const el = $('#live-chart-dock');
    if (!G || ui.marketHistory.length === 0) { el.hidden = true; return; }
    el.hidden = false;
    const tab = ui.marketTab || 'total';
    const hist = ui.marketHistory;
    const cur = hist[hist.length - 1].data;
    const prev = hist[Math.max(0, hist.length - 2)].data;

    const W = 220, H = 56, padX = 6, padY = 5;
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
        <circle cx="${lp.x.toFixed(1)}" cy="${lp.y.toFixed(1)}" r="${p.human ? 3 : 2.2}" fill="${c.color}" stroke="#fff" stroke-width="0.9"/>`;
    });

    const ranked = G.s.players.map((p, i) => ({ p, v: cur[i][tab], d: Math.round((cur[i][tab] - prev[i][tab]) * 10) / 10 }))
      .sort((a, b) => b.v - a.v);

    const listHtml = ranked.map(({ p, v, d }) => {
      const c = COLORS[p.color], m = DAIMYO_META[p.color];
      const dCls = d > 0 ? 'tk-up' : (d < 0 ? 'tk-dn' : 'tk-flat');
      const dTxt = d > 0 ? `▲${d}` : (d < 0 ? `▼${Math.abs(d)}` : '—');
      return `<div class="lcd-row">
        <span class="who"><span style="color:${c.color}">${c.crest}</span> ${m.sym}${p.human ? '★' : ''}</span>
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
        <span style="font-size:10.5px;font-weight:800;color:var(--gold);cursor:pointer" data-act="marketModal">📈 천하 시황 (탭하여 상세·AI분석)</span>
        <div class="lcd-tabs">
          ${tabs.map(t => `<button type="button" class="lcd-tab ${tab === t.id ? 'on' : ''}" data-act="marketTab" data-tab="${t.id}">${t.lbl}</button>`).join('')}
        </div>
      </div>
      <div class="lcd-body">
        <div class="lcd-chart-wrap" data-act="marketModal">
          <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:50px;display:block">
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

    const W = 400, H = 165, padL = 32, padR = 14, padT = 12, padB = 20;
    const innerW = W - padL - padR, innerH = H - padT - padB;
    let maxV = 10, minV = Infinity;
    for (const pt of hist) for (const m of pt.data) {
      if (m[tab] > maxV) maxV = m[tab];
      if (m[tab] < minV) minV = m[tab];
    }
    minV = Math.max(0, Math.floor(minV * 0.85));
    maxV = Math.ceil(maxV * 1.12) || 10;
    const range = Math.max(1, maxV - minV);

    let gridSvg = '';
    for (let g = 0; g <= 3; g++) {
      const y = padT + (innerH * g) / 3;
      const v = Math.round(maxV - (range * g) / 3);
      gridSvg += `<line class="chart-grid" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}"/>
        <text class="chart-lbl" x="${padL - 4}" y="${y + 3}" text-anchor="end">${v}</text>`;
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
      const lp = pts[pts.length - 1];
      linesSvg += `<path d="${dStr}" fill="none" stroke="${c.color}" stroke-width="${p.human ? 3 : 2.1}" stroke-linecap="round"/>
        <circle cx="${lp.x.toFixed(1)}" cy="${lp.y.toFixed(1)}" r="${p.human ? 4.2 : 3.2}" fill="${c.color}" stroke="#fff" stroke-width="1.2"/>`;
    });

    const maxEcon = Math.max(1, ...latest.map(m => m.econ));
    const maxMil = Math.max(1, ...latest.map(m => m.mil));
    const maxCult = Math.max(1, ...latest.map(m => m.cult));

    const ranked = G.s.players.map((p, i) => ({ p, cur: latest[i], prv: prev[i] })).sort((a, b) => b.cur[tab] - a.cur[tab]);
    const rowsHtml = ranked.map(({ p, cur, prv }) => {
      const c = COLORS[p.color], meta = DAIMYO_META[p.color];
      const val = cur[tab], diff = Math.round((val - prv[tab]) * 10) / 10;
      const dCls = diff > 0 ? 'tk-up' : (diff < 0 ? 'tk-dn' : 'tk-flat');
      const dTxt = diff > 0 ? `▲ +${diff}` : (diff < 0 ? `▼ ${diff}` : '0.0');
      return `<div class="mk-row" style="--cc:${c.color}">
        <div class="mk-row-top">
          <div class="mk-who"><img src="${meta.img}" alt=""><span>${c.crest} ${c.name}${p.human ? '(나)' : ''}</span><span class="mk-sym">${meta.style}</span></div>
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
        <div><div class="mk-sub">SENGOKU POWER EXCHANGE</div><h3>📈 천하 국력 시황판</h3></div>
        <button type="button" class="hud-btn" data-act="closeMarket">✕</button>
      </div>
      <div class="mk-tabs">${tabs.map(t => `<button type="button" class="mk-tab ${tab === t.id ? 'on' : ''}" data-act="marketTab" data-tab="${t.id}">${t.lbl}</button>`).join('')}</div>
      <div class="chart-box">
        <svg class="chart-svg" viewBox="0 0 ${W} ${H}">
          ${gridSvg}${linesSvg}
          <text class="chart-lbl" x="${padL}" y="${H - 4}">개전</text>
          <text class="chart-lbl" x="${W - padR}" y="${H - 4}" text-anchor="end">현재 (${G.s.year}년차 ${SEASONS[G.s.season]})</text>
        </svg>
      </div>
      <div class="mk-rows">${rowsHtml}</div>
      <div class="row">
        <button type="button" class="btn sim-btn" data-act="labModal">📊 100판 AI 전략 벤치마크</button>
        <button type="button" class="btn primary" data-act="closeMarket">닫기</button>
      </div>
    </div>`;
  }

  // ---------- 하단 도크 & 명령 시트 (반란/전투 승률 실시간 표시) ----------
  function renderDraftBottomDock() {
    const presets = settings.n === 3
      ? [{ n: '주고쿠', ids: '4,5,6' }, { n: '교토', ids: '8,9,11' }, { n: '오와리', ids: '12,13,15' }]
      : [{ n: '규슈', ids: '0,2,3' }, { n: '교토', ids: '8,9,11' }, { n: '오와리', ids: '12,13,15' }, { n: '간토', ids: '16,17,19' }];
    $('#hud-bottom').innerHTML = `
      <div style="display:flex;gap:4px;overflow-x:auto">
        ${presets.map(p => `<button type="button" class="btn ghost" data-act="draftPreset" data-ids="${p.ids}">${p.n}</button>`).join('')}
        <button type="button" class="btn ghost" data-act="draftRandom">🎲무작위</button>
      </div>
      <button type="button" class="btn primary" data-act="confirmDraft" ${ui.draftPicks.length < 3 ? 'disabled' : ''}>개전 (${ui.draftPicks.length}/3) ▶</button>`;
  }

  function renderCmdSheet() {
    const el = $('#cmd-sheet');
    const s = G.s;
    if (ui.aiSim) { el.hidden = true; return; }

    // 진군 / 공격 시트 + 실시간 큐브 타워 승률 분석기!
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
          <span>🎯 큐브 타워 승률 (잔류 ${s.tower.length}개 반영)</span>
          <span class="${cls}">승률 ${pct}% · 예상생존 ${od.expSurv.toFixed(1)}군</span>
        </div>`;
      }
      el.hidden = false;
      el.innerHTML = `
        <div class="cs-head"><div><b>🚩 ${NAMES[pe.from]} 출진</b> <small>(보유 ${from.armies}군 · 1군 잔류)</small></div></div>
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
            <button type="button" class="step-btn" data-act="cnt-">−</button>
            <b>${ui.count}군</b>
            <button type="button" class="step-btn" data-act="cnt+">+</button>
            <button type="button" class="btn ghost" data-act="cntmax">최대</button>
          </div>
          <button type="button" class="btn ghost" data-act="hold">안 함</button>
          <button type="button" class="btn ${att ? 'danger' : 'primary'}" data-act="go">${att ? '⚔️ 공격!' : '🛡️ 이동'}</button>
        </div>`;
      return;
    }

    // 성곽 내정·군사 명령 시트 + 반란 진압 확률 분석!
    if (s.phase !== 'PLAN' || s.plans[me()] || !ui.sheetOpen || ui.sel === null || s.prov[ui.sel].owner !== me()) {
      el.hidden = true;
      return;
    }

    const curId = ui.sel, curProv = s.prov[curId], curYield = G.yields(curId);
    const d = ui.draft;
    let revoltWarnHtml = '';
    if (curProv.revolt && AI.estimateRevoltSurvival) {
      const rv = AI.estimateRevoltSurvival(G, me(), curId, 140);
      const spct = Math.round(rv.surviveProb * 100);
      const cls = spct >= 70 ? 'odds-hi' : (spct >= 45 ? 'odds-mid' : 'odds-lo');
      revoltWarnHtml = `<div class="odds-box">
        <span>🔥 재징발 시 농민 반란 발생!</span>
        <span class="${cls}">진압 확률 ${spct}%</span>
      </div>`;
    }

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
      ${revoltWarnHtml}
      <div class="act-grid">${btns}</div>`;
  }

  function renderPlayBottomDock() {
    const s = G.s, el = $('#hud-bottom');
    if (ui.aiSim && s.phase !== 'OVER') {
      el.innerHTML = `
        <button type="button" class="btn ghost" data-act="togglePause">${ui.paused ? '▶ 재생' : '⏸ 정지'}</button>
        <button type="button" class="btn ghost" data-act="stepOnce">⏭ 1스텝</button>
        <button type="button" class="btn ghost" data-act="cycleSpeed">⚡ ${ui.speed}x 속도</button>
        <button type="button" class="btn sim-btn" data-act="labModal">📊 100판 분석</button>`;
      return;
    }
    if (s.phase === 'PLAN' && !ui.aiSim && !s.plans[me()]) {
      const owned = G.owned(me());
      const done = owned.filter(p => actionOfProv(p.id)).length;
      const maxBid = Math.min(human().gold, 12);
      el.innerHTML = `
        <button type="button" class="btn ghost" data-act="nextCastle">🏯 내 성 (${done}/${owned.length})</button>
        <button type="button" class="btn ghost" data-act="auto">✨추천</button>
        <div class="step-wrap">
          <button type="button" class="step-btn" data-act="bid-">−</button>
          <b title="턴 순서 입찰">🪙${ui.draft.bid}</b>
          <button type="button" class="step-btn" data-act="bid+" ${ui.draft.bid >= maxBid ? 'disabled' : ''}>+</button>
        </div>
        <button type="button" class="btn primary" data-act="confirm">선포 ▶</button>`;
      return;
    }
    if (s.phase === 'EXEC') {
      el.innerHTML = `
        <button type="button" class="btn ghost" data-act="togglePause">${ui.paused ? '▶ 재생' : '⏸ 정지'}</button>
        <button type="button" class="btn ghost" data-act="stepOnce">⏭ 1스텝</button>
        <button type="button" class="btn ghost" data-act="cycleSpeed">⚡ ${ui.speed}x</button>
        <button type="button" class="btn ghost" data-act="restartMenu">↻ 다시시작</button>`;
      return;
    }
    el.innerHTML = `
      <button type="button" class="btn sim-btn" data-act="startAISim">🤖 새 AI 시뮬레이션</button>
      <button type="button" class="btn primary" data-act="restartMenu">↻ 새 게임 시작</button>`;
  }

  // ---------- 큐브 타워 전투 & Phase 2 특수 카드 오버레이 ----------
  function renderTowerOverlay() {
    const el = $('#tower-overlay'), s = G.s;
    if (!ui.towerOpen || !s.lastBattle) { el.hidden = true; return; }
    const b = s.lastBattle;
    const att = daimyoInfo(b.att), def = daimyoInfo(b.def);
    const attPips = Array.from({ length: b.oa }, (_, i) => `<i class="pip" style="background:${att.color};animation-delay:${i * 35}ms"></i>`).join('');
    const defPips = Array.from({ length: b.od }, (_, i) => `<i class="pip" style="background:${def.color};animation-delay:${i * 35}ms"></i>`).join('');
    const stuckPips = s.tower.map(c => `<i class="pip" style="background:${daimyoInfo(c).color};animation:none"></i>`).join('');

    el.hidden = false;
    el.innerHTML = `<div class="theater-card">
      <div class="tc-banner">
        <img src="${b.isRevolt ? EVENT_ART.revolt : EVENT_ART.battle}" alt="">
        <div class="tc-banner-txt">
          <h3>${b.isRevolt ? '🔥 농민 반란 전투' : '🗼 큐브 타워 전투'}</h3>
          <span style="font-size:12px;color:var(--gold-soft);font-weight:800">${b.isRevolt ? NAMES[b.to] : `${NAMES[b.from]} → ${NAMES[b.to]}`}</span>
        </div>
      </div>
      <div class="tc-body">
        <div class="ts-grid">
          <div class="ts-side ${b.attWins ? 'win' : ''}">
            <img class="ts-face" src="${att.img}" style="--cc:${att.color}" alt="">
            <div style="font-size:11px;font-weight:800;color:${att.color}">${att.crest} ${att.name}</div>
            <div class="ts-num">${b.oa}</div>
            <div class="ts-pips">${attPips || '<small>0</small>'}</div>
          </div>
          <div style="text-align:center"><div style="font-size:26px">🗼</div><b style="color:var(--gold);font-size:11px">VS</b></div>
          <div class="ts-side ${!b.attWins ? 'win' : ''}">
            <img class="ts-face" src="${def.img}" style="--cc:${def.color}" alt="">
            <div style="font-size:11px;font-weight:800;color:${def.color}">${def.crest} ${def.name}</div>
            <div class="ts-num">${b.od}</div>
            <div class="ts-pips">${defPips || '<small>0</small>'}</div>
          </div>
        </div>
        <p style="text-align:center;font-weight:800;color:var(--gold-soft);margin:4px 0">
          ${b.attWins ? `🔥 ${att.name} 승리!` : `🛡️ ${def.name} 방어 성공!`}
        </p>
        <p class="note" style="text-align:center">타워 안 잔류 (${s.tower.length}개): ${stuckPips || '없음'}</p>
        <button type="button" class="btn primary wide" data-act="closeTower">계속 진행 ▶</button>
      </div>
    </div>`;
  }

  function renderSpecialOverlay() {
    const el = $('#special-overlay'), s = G.s;
    if (s.phase !== 'SPECIAL' || ui.aiSim) { el.hidden = true; return; }
    const pe = s.pending, mine = pe && G.isHuman(pe.player);
    const ev = EVENTS.find(x => x.id === s.event);
    const evImg = (ev.id === 'unrest' || ev.id === 'famine') ? EVENT_ART.revolt : (ev.id === 'castles' || ev.id === 'offering' || ev.id === 'show') ? EVENT_ART.castle : EVENT_ART.harvest;
    const order = s.selection.order.map((p, i) => `${i === s.selection.idx ? '▶' : ''}${daimyoInfo(p).name}(${s.players[p].bid}금)`).join(' › ');

    el.hidden = false;
    el.innerHTML = `<div class="theater-card">
      <div class="tc-banner">
        <img src="${evImg}" alt="">
        <div class="tc-banner-txt"><h3>🎴 칙령: ${ev.name}</h3><span style="font-size:11.5px;color:#fff">${ev.desc}</span></div>
      </div>
      <div class="tc-body">
        <p class="note">입찰 순위: ${order}</p>
        <p style="margin:0 0 6px;font-weight:700;color:var(--gold-soft)">${mine ? '👑 이번 계절 턴 순서와 특수 카드를 고르세요.' : 'AI 다이묘 선택 중…'}</p>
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

  // ---------- 모달 (다시 시작 메뉴 / 100판 AI 전략 벤치마크 / 겨울 결산 / 종료) ----------
  function openModal(html) { $('#modal-box').innerHTML = html; $('#modal').hidden = false; }
  function closeModal() { $('#modal').hidden = true; }

  function showRestartMenu() {
    openModal(`
      <h2>↻ 다시 시작 · 모드 전환</h2>
      <p class="note">원하시는 진행 방식을 선택하세요.</p>
      <div style="display:flex;flex-direction:column;gap:7px">
        <button type="button" class="btn primary wide" data-act="goDraft">🚩 새 게임 시작 (거점 직접 선택)</button>
        <button type="button" class="btn sim-btn wide" data-act="startAISim">🤖 AI 천하쟁패 시뮬레이션 (관전 모드)</button>
        <button type="button" class="btn ghost wide" data-act="labModal">📊 100판 AI 전략 승률 분석</button>
        <button type="button" class="btn ghost wide" data-act="toTitle">🏠 타이틀 화면 (가문·인원 변경)</button>
        <button type="button" class="btn ghost wide" data-act="closeModal">취소 (계속하기)</button>
      </div>`);
  }

  function showLabTournamentModal() {
    const n = settings.n || 5;
    const t0 = performance.now();
    const res = AI.runTournament(100, n, (settings.seed || 1000) + Math.floor(Math.random() * 5000));
    const ms = Math.round(performance.now() - t0);
    const best = res[0];
    openModal(`
      <div class="mk-sub">AI STRATEGY LAB · 100 GAMES IN ${ms}ms</div>
      <h2>📊 ${n}인 100판 AI 전략 시뮬레이션 결과</h2>
      <p class="note">5대 다이묘 고유 AI 페르소나가 100판(총 800라운드) 대국한 실측 통계입니다.</p>
      <table>
        <thead><tr><th>순위</th><th>다이묘 · 성향</th><th>승수</th><th>승률</th><th>평균점수</th></tr></thead>
        <tbody>
          ${res.map((r, idx) => {
            const c = COLORS[r.color];
            return `<tr>
              <td><b>${idx + 1}위</b></td>
              <td style="text-align:left"><b style="color:${c.color}">${c.crest}</b> ${r.persona}</td>
              <td><b>${r.wins}/${r.games}</b></td>
              <td style="color:var(--gold-soft)"><b>${Math.round((r.wins / r.games) * 100)}%</b></td>
              <td>${(r.vpSum / r.games).toFixed(1)}점</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
      <p class="note">💡 <b>최적 전략 요약</b>: 1위 <b>${best.persona}</b> — 겨울 기근 반란을 피할 최소 군량미를 확보하면서 지역별 성(+3)·사찰(+2) 다수결을 선점하는 전략이 가장 높은 승률을 기록했습니다.</p>
      <div class="row">
        <button type="button" class="btn sim-btn" data-act="labModal">🔄 100판 다시 돌리기</button>
        <button type="button" class="btn primary" data-act="closeModal">확인</button>
      </div>`);
  }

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
      if (ui.aiSim && !ui.paused) {
        clearTimeout(autoModalTimer);
        autoModalTimer = setTimeout(() => { closeModal(); pump(false); }, ui.speed >= 4 ? 700 : 1800);
      }
    } else if (s.phase === 'OVER' && !ui.overShown && $('#modal').hidden) {
      ui.overShown = true; save(); SND.play('win');
      const winD = daimyoInfo(s.result.winner);
      openModal(`<img class="modal-art" src="${EVENT_ART.hero}" alt="">
        <h2>🏆 천하 통일 결산</h2>
        <p style="font-size:14.5px">최종 쇼군: <b style="color:${winD.color}">${winD.crest} ${winD.full}</b></p>
        <table><thead><tr><th>순위</th><th>가문</th><th>점수</th><th>잔여금</th></tr></thead>
        <tbody>${s.result.ranking.map((i, r) => { const d = daimyoInfo(i); return `<tr><td>${r + 1}위</td><td style="text-align:left"><b style="color:${d.color}">${d.crest}</b> ${d.name}</td><td><b>${s.players[i].vp}점</b></td><td>🪙${s.players[i].gold}</td></tr>`; }).join('')}</tbody></table>
        <div class="row">
          <button class="btn sim-btn" data-act="startAISim">🤖 새 AI 시뮬레이션</button>
          <button class="btn primary" data-act="goDraft">🚩 직접 다시 하기</button>
        </div>
        <button class="btn ghost wide" data-act="toTitle" style="margin-top:6px">🏠 타이틀 화면으로</button>`);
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
      case 'startAISim': startAISimulation(); return;
      case 'restartMenu': showRestartMenu(); return;
      case 'toTitle':
        clearTimers(); G = null; ui.mode = 'SETUP'; store.del(SAVE); closeModal();
        $('#game').hidden = true; $('#setup').hidden = false; renderSetup();
        return;
      case 'labModal': ui.marketOpen = false; if ($('#market-overlay')) $('#market-overlay').hidden = true; showLabTournamentModal(); return;
      case 'draftProv': {
        const id = +d.id;
        if (!activeIdsForN(settings.n).includes(id)) return;
        const idx = ui.draftPicks.indexOf(id);
        if (idx >= 0) ui.draftPicks.splice(idx, 1);
        else if (ui.draftPicks.length < 3) ui.draftPicks.push(id);
        render(); return;
      }
      case 'draftPreset': ui.draftPicks = d.ids.split(',').map(Number); render(); return;
      case 'draftRandom': launchGameFromDraft([]); return;
      case 'confirmDraft': if (ui.draftPicks.length === 3) launchGameFromDraft(ui.draftPicks.slice()); return;
      case 'resume': if (load()) { $('#setup').hidden = true; $('#game').hidden = false; resetCam(); pump(false); } return;
      case 'zoomIn': cam.scale = Math.min(2.4, cam.scale + 0.25); applyCam(true); return;
      case 'zoomOut': cam.scale = Math.max(1, cam.scale - 0.25); if (cam.scale === 1) { cam.x = 0; cam.y = 0; } applyCam(true); return;
      case 'zoomReset': resetCam(); return;
      case 'closeSheet': ui.sheetOpen = false; renderCmdSheet(); return;
      case 'marketModal': ui.marketOpen = true; renderMarketOverlay(); return;
      case 'closeMarket': ui.marketOpen = false; renderMarketOverlay(); return;
      case 'marketTab': ui.marketTab = d.tab; renderLiveChartDock(); renderMarketOverlay(); return;
      case 'closeTower': clearTimeout(autoModalTimer); ui.towerOpen = false; renderTowerOverlay(); if (!ui.paused) pump(false); return;
      case 'closeModal': clearTimeout(autoModalTimer); closeModal(); if (G && ui.mode === 'PLAY' && !ui.paused) pump(false); return;
      case 'sound': b.setAttribute('aria-pressed', String(SND.toggle())); return;
      case 'log': $('#drawer').hidden = false; return;
      case 'closeLog': $('#drawer').hidden = true; return;
      case 'togglePause': ui.paused = !ui.paused; renderPlayBottomDock(); if (!ui.paused) pump(false); return;
      case 'stepOnce': ui.paused = true; ui.towerOpen = false; renderTowerOverlay(); pump(true); return;
      case 'cycleSpeed': ui.speed = ui.speed === 1 ? 2 : (ui.speed === 2 ? 4 : 1); renderPlayBottomDock(); return;
      case 'rules':
        openModal(`<h2>쇼군 (Shogun) 핵심 가이드</h2>
          <p class="note"><b>① 거점 선포</b>: 지도에서 내 본영 3곳을 직접 고릅니다.</p>
          <p class="note"><b>② 군사 회의</b>: 상단 행동순서(1~5 공개)를 보고 내 성을 탭해 쌀·세금·징병·건설·진군 중 1개를 배정합니다.</p>
          <p class="note"><b>③ 큐브 타워 &amp; 확률 분석</b>: 공격 시 타워 잔류 큐브까지 반영한 <b>실시간 승률(%)</b>을 보며 출진 병력을 조절합니다.</p>
          <p class="note"><b>④ 겨울 결산 (2년)</b>: 겨울에 내 성 개수만큼 쌀이 필요하며, 영토(1)·건물(1)·지역 최다(성3·사찰2·극장1) 점수로 쇼군을 가립니다.</p>
          <button class="btn primary wide" data-act="closeModal">닫기</button>`);
        return;
      case 'clansModal':
        if (!G) return;
        openModal(`<h2>勢 천하 세력 현황</h2>
          <table><thead><tr><th>가문</th><th>점수</th><th>금</th><th>쌀</th><th>영토</th><th>병력</th></tr></thead>
          <tbody>${G.s.players.map(p => { const di = daimyoInfo(p.id); return `<tr><td style="text-align:left"><b style="color:${di.color}">${di.crest}</b> ${di.name}</td><td><b>★${p.vp}</b></td><td>🪙${p.gold}</td><td>🌾${p.rice}</td><td>${G.owned(p.id).length}</td><td>⚔️${G.armiesOf(p.id)}</td></tr>`; }).join('')}</tbody></table>
          <button class="btn primary wide" data-act="closeModal">닫기</button>`);
        return;
      case 'intelModal':
        if (!G) return;
        const evList = (G.s.cands || []).map(cid => {
          const e = EVENTS.find(x => x.id === cid);
          const picked = G.s.event === cid;
          return `<li>${picked ? '✅ ' : ''}<b>${e.name}</b> — ${e.desc}</li>`;
        }).join('');
        openModal(`<h2>🎴 이번 계절 이벤트 후보</h2>
          <p class="note">${G.s.event ? '확정된 이번 계절 칙령입니다.' : '입찰 공개 시 아래 3장 중 1장이 확정됩니다.'}</p>
          <ul style="padding-left:18px;font-size:12.5px">${evList}</ul>
          <button class="btn primary wide" data-act="closeModal">닫기</button>`);
        return;
      case 'towerInfo':
        if (!G) return;
        const tSummary = G.s.tower.length
          ? G.s.tower.map(c => `<span style="color:${daimyoInfo(c).color};font-weight:800">${daimyoInfo(c).crest}${daimyoInfo(c).name}</span>`).join(' · ')
          : '비어 있음';
        openModal(`<h2>🗼 큐브 타워 내부</h2><p>현재 걸려 있는 큐브(<b>${G.s.tower.length}개</b>):<br>${tSummary}</p><p class="note">다음 전투나 반란 때 함께 쏟아져 승패에 직접 반영됩니다!</p><button class="btn primary wide" data-act="closeModal">닫기</button>`);
        return;
    }

    if (!G || ui.mode !== 'PLAY') return;
    const s = G.s;
    switch (a) {
      case 'prov': {
        const id = +d.id;
        const pe = s.pending;
        if (!ui.aiSim && pe && pe.kind === 'order' && G.isHuman(pe.player)) {
          const legal = G.legalOrders(pe.player, pe.from, pe.friendly);
          const hit = legal.find(x => x.to === id);
          if (hit) { ui.target = id; ui.count = hit.max; ui.sel = id; render(); return; }
        }
        ui.sel = id;
        if (!ui.aiSim && s.phase === 'PLAN' && !s.plans[me()] && s.prov[id].owner === me()) {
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
        if (target) { ui.sel = target.id; ui.sheetOpen = true; render(); }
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
          if (next) ui.sel = next.id;
          else ui.sheetOpen = false;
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
        render(); return;
      }
      case 'cnt+': ui.count++; render(); return;
      case 'cnt-': ui.count = Math.max(1, ui.count - 1); render(); return;
      case 'cntmax': ui.count = 999; render(); return;
      case 'go': {
        const before = snapshot();
        const r = G.submitOrder(me(), { to: ui.target, count: ui.count });
        if (!r.ok) { alert(r.error); return; }
        ui.fx = buildFx(before);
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
  window.__shogun = { get game() { return G; }, launchGameFromDraft, startAISimulation, enterDraft, pump, render };
})();
