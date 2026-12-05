/* #24 쇼군 원정 모드 — 순수 로직(화면 없음). 전역 ShogunRun.
   원정 = 2년 판 5단계. 가보(플레이어만)·묶음·짝·경험치·후보 뽑기·새로찾기·도감 해제·공훈·영구 강화.
   상태는 모두 JSON으로 직렬화되는 평범한 객체다(meta = 영구, run = 이번 원정). */
(function (root) {
  'use strict';
  const E = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : root.DaimyoEngine;

  const TAGS = {
    mu: { name: '무용', kanji: '武' }, sang: { name: '상업', kanji: '商' }, seong: { name: '축성', kanji: '城' },
    min: { name: '민심', kanji: '民' }, mu2: { name: '안개', kanji: '霧' }, myeong: { name: '명성', kanji: '名' },
  };

  // 가보 20종: lv[0..2] = 레벨별 엔진 보정(mods). peek은 화면 전용(군령 순서판 더 보기).
  const TREASURES = [
    { id: 'spear', name: '붉은 창끝', tag: 'mu', icon: '🗡️', open: true, lv: [{ atkFirst: 1 }, { atkFirst: 1, atkNeutral: 1 }, { atk: 1, recruit: 1 }], text: ['계절 첫 공격 +1', '계절 첫 공격 +1 · 중립 공격 +1', '모든 공격 +1 · 징병 +1'] },
    { id: 'drum', name: '돌격 북', tag: 'mu', icon: '🥁', open: true, lv: [{ march: 1, recruit: 1 }, { march: 1, recruit: 1, atkFirst: 1 }, { march: 2, recruit: 2 }], text: ['진군 카드 +1장 · 징병 +1', '진군 카드 +1장 · 징병 +1 · 계절 첫 공격 +1', '진군 카드 +2장 · 징병 +2'] },
    { id: 'hawk', name: '매의 깃발', tag: 'mu', icon: '🦅', open: true, lv: [{ atkNeutral: 1 }, { atkNeutral: 1, recruit: 1 }, { atkNeutral: 1, recruit: 1, tax: 1 }], text: ['중립 구니 공격 +1', '중립 공격 +1 · 징병 +1', '중립 공격 +1 · 징병 +1 · 징세 금 +1'] },
    { id: 'bell', name: '징병 종', tag: 'mu', icon: '🔔', open: true, lv: [{ recruit: 1 }, { recruit: 1, tax: 1 }, { recruit: 2 }], text: ['징병 +1명', '징병 +1명 · 징세 금 +1', '징병 +2명'] },
    { id: 'pirate', name: '해적 깃발', tag: 'mu', icon: '🏴', open: false, lv: [{ atkSea: 1 }, { atkSea: 2 }, { atkSea: 3 }], text: ['바다 건너 공격 +1', '바다 건너 공격 +2', '바다 건너 공격 +3'], unlock: { key: 'seaTake', need: 2, text: '바다 건너 구니 2곳 점령' } },
    { id: 'ledger', name: '쌀가마 장부', tag: 'sang', icon: '🌾', open: true, lv: [{ tax: 1 }, { tax: 2 }, { tax: 3 }], text: ['징세 금 +1', '징세 금 +2', '징세 금 +3'] },
    { id: 'seal', name: '상인 인장', tag: 'sang', icon: '💮', open: true, lv: [{ seasonGold: 1 }, { seasonGold: 1, rerollDisc: 1 }, { seasonGold: 2 }], text: ['계절 시작 금 +1', '계절 시작 금 +1 · 새로찾기 금 −1', '계절 시작 금 +2'] },
    { id: 'market', name: '국경 시장', tag: 'sang', icon: '⚖️', open: false, lv: [{ tradeGold: 2 }, { tradeGold: 3 }, { tradeGold: 3, tax: 1 }], text: ['국경 교역 금 +2', '국경 교역 금 +3', '국경 교역 금 +3 · 징세 금 +1'], unlock: { key: 'tradeTax', need: 5, text: '국경 교역 징세 5번' } },
    { id: 'stone', name: '주춧돌', tag: 'seong', icon: '🪨', open: true, lv: [{ build: 1 }, { build: 1, defCastle: 1 }, { build: 2, defCastle: 1 }], text: ['축성 금 −1', '축성 금 −1 · 성 방어 +1', '축성 금 −2 · 성 방어 +1'] },
    { id: 'gate', name: '철벽 문', tag: 'seong', icon: '🚪', open: false, lv: [{ defCastle: 2, build: 1 }, { defCastle: 2, def: 1 }, { defCastle: 2, def: 1, build: 1 }], text: ['성 방어 +2 · 축성 금 −1', '성 방어 +2 · 방어 +1', '성 방어 +2 · 방어 +1 · 축성 금 −1'], unlock: { key: 'castleHold', need: 2, text: '성으로 공격 2번 막기' } },
    { id: 'tower', name: '망루', tag: 'seong', icon: '🗼', open: false, lv: [{ def: 1 }, { def: 1, tower: 1 }, { def: 2 }], text: ['방어 +1', '방어 +1 · 안개 큐브 +1', '방어 +2'], unlock: { key: 'built', need: 4, text: '성 4곳 쌓기' } },
    { id: 'mill', name: '물레방아', tag: 'min', icon: '🎡', open: true, lv: [{ rebels: 1, tax: 1 }, { rebels: 2, tax: 2 }, { rebels: 3, tax: 2, upkeep: 1 }], text: ['봉기군 −1 · 징세 금 +1', '봉기군 −2 · 징세 금 +2', '봉기군 −3 · 징세 금 +2 · 겨울 군량 −1'] },
    { id: 'inn', name: '다다미 숙소', tag: 'min', icon: '🏮', open: false, lv: [{ quellGold: 2, recruit: 1 }, { quellGold: 3, recruit: 1, rebels: 1 }, { quellGold: 4, recruit: 2, rebels: 1 }], text: ['징병 +1 · 봉기 진압하면 금 +2', '징병 +1 · 봉기군 −1 · 진압 금 +3', '징병 +2 · 봉기군 −1 · 진압 금 +4'], unlock: { key: 'quell', need: 3, text: '봉기 3번 진압' } },
    { id: 'granary', name: '곡창', tag: 'min', icon: '🍚', open: false, lv: [{ upkeep: 1, seasonGold: 1 }, { upkeep: 2, seasonGold: 1 }, { upkeep: 9, seasonGold: 2 }], text: ['겨울 군량 −1 · 계절 시작 금 +1', '겨울 군량 −2 · 계절 시작 금 +1', '겨울 군량 없음 · 계절 시작 금 +2'], unlock: { key: 'maxGold', need: 15, text: '금 15 모으기' } },
    { id: 'fan', name: '안개 부채', tag: 'mu2', icon: '🪭', open: true, lv: [{ tower: 1 }, { tower: 1, seasonGold: 1 }, { tower: 1, seasonGold: 1, build: 1 }], text: ['싸울 때 안개 큐브 +1', '안개 큐브 +1 · 계절 시작 금 +1', '안개 큐브 +1 · 계절 시작 금 +1 · 축성 금 −1'] },
    { id: 'spy', name: '그림자 첩자', tag: 'mu2', icon: '🥷', open: false, lv: [{ peek: 1, seasonGold: 1 }, { peek: 2, seasonGold: 1 }, { peek: 2, tower: 1 }], text: ['가려진 군령 1장 더 보기 · 계절 시작 금 +1', '가려진 군령 2장 더 보기 · 계절 시작 금 +1', '군령 모두 보기 · 안개 큐브 +1'], unlock: { key: 'seasonWins', need: 3, text: '한 계절에 전투 3번 승리' } },
    { id: 'beacon', name: '봉화대', tag: 'mu2', icon: '🔥', open: false, lv: [{ def: 1 }, { def: 1, seasonGold: 1 }, { def: 1, tower: 1 }], text: ['방어 +1', '방어 +1 · 계절 시작 금 +1', '방어 +1 · 안개 큐브 +1'], unlock: { key: 'held', need: 3, text: '가문의 공격 3번 막기' } },
    { id: 'scroll', name: '족보 두루마리', tag: 'myeong', icon: '📜', open: true, lv: [{ score: 1 }, { score: 1, seasonGold: 1 }, { score: 2 }], text: ['결산 승점 +1', '결산 승점 +1 · 계절 시작 금 +1', '결산 승점 +2'] },
    { id: 'kyoto', name: '교토 연줄', tag: 'myeong', icon: '⛩️', open: false, lv: [{ kyotoGold: 1, kyotoPts: 1, seasonGold: 1 }, { kyotoGold: 2, kyotoPts: 2, seasonGold: 1 }, { kyotoGold: 2, kyotoPts: 3, seasonGold: 2 }], text: ['상경 금·승점 +1 · 계절 시작 금 +1', '상경 금·승점 +2 · 계절 시작 금 +1', '상경 금 +2·승점 +3 · 계절 시작 금 +2'], unlock: { key: 'kyoto', need: 4, text: '야마시로를 4계절 차지' } },
    { id: 'banner', name: '가문 문장기', tag: 'myeong', icon: '🎌', open: false, lv: [{ region: 1 }, { region: 1, seasonGold: 1 }, { region: 1, score: 1 }], text: ['단독 지방 1위마다 +1', '단독 지방 1위마다 +1 · 계절 시작 금 +1', '단독 지방 1위마다 +1 · 결산 승점 +1'], unlock: { key: 'soloRegions', need: 3, text: '한 결산에 지방 단독 1위 3곳' } },
  ];
  const BY_ID = Object.fromEntries(TREASURES.map((t) => [t.id, t]));
  const MAX_LV = 3, MAX_KINDS = 5;

  // 묶음: 같은 태그 가보 2종·3종
  const SETS = {
    mu: [{ recruit: 1 }, { atkFirst: 1 }], sang: [{ tax: 1 }, { seasonGold: 1 }], seong: [{ build: 1 }, { defCastle: 1 }],
    min: [{ rebels: 1, upkeep: 1 }, { seasonGold: 1 }], mu2: [{ peek: 1, seasonGold: 1 }, { tower: 1 }], myeong: [{ seasonGold: 1 }, { score: 1 }],
  };
  const SET_TEXT = {
    mu: ['징병 +1', '계절 첫 공격 +1'], sang: ['징세 금 +1', '계절 시작 금 +1'], seong: ['축성 금 −1', '성 방어 +1'],
    min: ['봉기군 −1 · 겨울 군량 −1', '계절 시작 금 +1'], mu2: ['군령 1장 더 보기 · 계절 시작 금 +1', '안개 큐브 +1'], myeong: ['계절 시작 금 +1', '결산 승점 +1'],
  };
  // 짝: 두 가보를 함께 가지면
  const PAIRS = [
    { a: 'spear', b: 'drum', name: '돌격 진형', mods: { atkFirst: 1 }, text: '계절 첫 공격 +1' },
    { a: 'ledger', b: 'granary', name: '풍요한 곳간', mods: { seasonGold: 1 }, text: '계절 시작 금 +1' },
    { a: 'stone', b: 'gate', name: '난공불락', mods: { def: 1 }, text: '방어 +1' },
    { a: 'fan', b: 'spy', name: '안개 속 눈', mods: { tower: 1 }, text: '안개 큐브 +1' },
    { a: 'kyoto', b: 'banner', name: '천하 호령', mods: { region: 1 }, text: '단독 지방 1위마다 +1' },
    { a: 'mill', b: 'inn', name: '민심 수습', mods: { quellGold: 2 }, text: '봉기 진압하면 금 +2' },
  ];

  // 영구 강화(공훈으로 산다). cost[단계]
  const UPGRADES = [
    { id: 'gold', name: '군자금', text: '단계마다 시작 금 +1', cost: [4] },
    { id: 'reroll', name: '첫 새로찾기 무료', text: '판마다 첫 새로찾기 무료', cost: [5] },
    { id: 'xp', name: '수련', text: '경험치 +10% (단계마다)', cost: [5, 8] },
    { id: 'heir', name: '가전 보물', text: '원정 시작 때 가보 1개 고르기', cost: [8] },
    { id: 'offer', name: '넓은 안목', text: '가보 후보 4장', cost: [10] },
    { id: 'clan', name: '동맹 가문', text: '고를 수 있는 가문 하나 더(시마즈 → 다케다 → 도쿠가와)', cost: [3, 3, 3] },
  ];
  const BASE_CLANS = [0, 1, 2], EXTRA_CLANS = [3, 4, 5]; // CLAN_POOL 번호: 오다·우에스기·모리, 그다음 시마즈·다케다·도쿠가와

  // 단계: 인원·AI 강도·문턱(이 등수 안)·압박
  const STAGES = [
    // 봇 원정 측정(2026-12-05, 도감 전부 열림·상한·경험치 0.7): 플레이어 강도 3이면 클리어 30%, 강도 4면 53%
    { n: 3, tiers: [1, 1], rank: 2, name: '첫 출진' },
    { n: 4, tiers: [3, 3, 3], rank: 2, name: '세력 다툼' },
    { n: 4, tiers: [4, 4, 4], rank: 1, name: '패권 경쟁', focus: 1.5 },
    { n: 5, tiers: [4, 4, 5, 5], rank: 1, name: '명장들의 땅', focus: 2 },
    { n: 6, tiers: [5, 5, 5, 5, 5], rank: 1, name: '대장전', worst: true, focus: 2 },
  ];

  const mulberry = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const addMods = (into, m) => { for (const k in m) into[k] = (into[k] || 0) + m[k]; return into; };
  // 상태 안 난수: run.rng 정수를 한 번씩 굴린다(저장·불러오기 뒤에도 이어짐)
  const roll = (run) => { const r = mulberry(run.rng); const x = r(); run.rng = (run.rng + 0x9E3779B1) >>> 0; return x; };

  // ---------- 영구(meta) ----------
  function newMeta() {
    return { v: 1, codex: TREASURES.filter((t) => t.open).map((t) => t.id), merit: 0, up: {}, runs: 0, clears: 0, best: 0, progress: {} };
  }
  const upLv = (meta, id) => (meta && meta.up && meta.up[id]) || 0;
  function clansOpen(meta) { return BASE_CLANS.concat(EXTRA_CLANS.slice(0, upLv(meta, 'clan'))); }
  function upgradeCost(meta, id) { const u = UPGRADES.find((x) => x.id === id); const l = upLv(meta, id); return u && l < u.cost.length ? u.cost[l] : null; }
  function buyUpgrade(meta, id) {
    const c = upgradeCost(meta, id);
    if (c === null || meta.merit < c) return false;
    meta.merit -= c; meta.up[id] = upLv(meta, id) + 1; return true;
  }

  // ---------- 원정(run) ----------
  function newRun(meta, clan, seed) {
    if (!clansOpen(meta).includes(clan)) throw new Error('열리지 않은 가문');
    return { v: 1, clan, seed: seed >>> 0, rng: (seed ^ 0x5bd1e995) >>> 0, stage: 1, held: [], xp: 0, level: 0, picks: 0, offer: null, rerolls: 0,
      stats: { seaTake: 0, tradeTax: 0, castleHold: 0, built: 0, quell: 0, maxGold: 0, seasonWins: 0, held: 0, kyoto: 0, soloRegions: 0 },
      unlocked: [], results: [], over: false, cleared: false, heirPending: upLv(meta, 'heir') > 0 };
  }
  const heldLv = (run, id) => { const h = run.held.find((x) => x.id === id); return h ? h.lv : 0; };

  function tagCounts(run) { const c = {}; for (const h of run.held) { const t = BY_ID[h.id].tag; c[t] = (c[t] || 0) + 1; } return c; }
  function activeSets(run) { const c = tagCounts(run), out = []; for (const t in c) for (let k = 0; k < Math.min(2, c[t] - 1); k++) out.push({ tag: t, size: k + 2, mods: SETS[t][k], text: SET_TEXT[t][k] }); return out; }
  function activePairs(run) { return PAIRS.filter((p) => heldLv(run, p.a) && heldLv(run, p.b)); }
  // 엔진에 넘길 플레이어 보정(가보 레벨 + 묶음 + 짝). peek·rerollDisc는 화면·원정 전용 키.
  // 효과 종류별 상한: 가보를 아무리 모아도 한 효과는 여기까지(넓게 강해지게, 한 방향 몰빵 방지)
  const CAPS = { atk: 1, atkFirst: 1, atkNeutral: 1, atkSea: 2, def: 1, defCastle: 2, tower: 1, score: 1, region: 1, recruit: 2, tax: 2, tradeGold: 3,
    seasonGold: 2, build: 2, rebels: 3, upkeep: 9, march: 1, kyotoGold: 2, kyotoPts: 3, quellGold: 4, peek: 2, rerollDisc: 1 };
  function modsFor(run) {
    const m = {};
    for (const h of run.held) addMods(m, BY_ID[h.id].lv[h.lv - 1]);
    for (const s of activeSets(run)) addMods(m, s.mods);
    for (const p of activePairs(run)) addMods(m, p.mods);
    for (const k in m) if (CAPS[k] !== undefined) m[k] = Math.min(m[k], CAPS[k]);
    return m;
  }

  // 자리 보상 배율: 역사 배치의 2년 명망 보정(불리한 자리일수록 큼) 0~2 → ×1.0~×1.5
  function seatOf(n, clan, slots, seat) {
    const hist = E.HISTORIC[n];
    if (slots) return slots[seat];
    const k = hist.clans.indexOf(clan); return k;
  }
  function seatMul(n, slot) { const f = E.HISTORIC[n].fame2; return 1 + 0.25 * ((f && f[slot]) || 0); }

  // 이번 단계 대국 설정. 플레이어는 좌석 0.
  function stageSetup(run, meta) {
    const st = STAGES[run.stage - 1], n = st.n, hist = E.HISTORIC[n], r = mulberry((run.seed + run.stage * 7919) >>> 0);
    let others = hist.clans.filter((c) => c !== run.clan);
    // 플레이어 가문이 이 인원의 역사 가문이 아니면 역사 가문 하나가 빠진다(그 자리를 플레이어가 받음)
    while (others.length > n - 1) others.splice(Math.floor(r() * others.length), 1);
    const clans = [run.clan].concat(others);
    let slots = null, slot;
    if (st.worst) {
      // 대장전: 플레이어는 명망 보정이 가장 큰(가장 불리한) 자리에. 나머지는 남은 자리를 역사 가문 순서대로.
      const f = hist.fame2, worst = f.indexOf(Math.max(...f));
      const rest = [...Array(n).keys()].filter((k) => k !== worst);
      const histOf = (c) => hist.clans.indexOf(c);
      const order = others.slice().sort((a, b) => (histOf(a) < 0 ? 99 : histOf(a)) - (histOf(b) < 0 ? 99 : histOf(b)));
      slots = [worst]; const byClan = {};
      // 제 역사 자리가 남아 있으면 그 자리, 아니면 남은 자리
      const free = rest.slice();
      for (const c of order) { const k = histOf(c); if (k >= 0 && free.includes(k)) { byClan[c] = k; free.splice(free.indexOf(k), 1); } }
      for (const c of order) if (byClan[c] === undefined) byClan[c] = free.shift();
      for (const c of others) slots.push(byClan[c]);
      slot = worst;
    } else {
      const k = hist.clans.indexOf(run.clan);
      slot = k >= 0 ? k : hist.clans.map((_, j) => j).find((j) => !clans.includes(hist.clans[j]));
    }
    const seed = (run.seed * 31 + run.stage * 104729) >>> 0;
    const opts = { seed, players: n, clans, years: 2, fame: false, mods: { 0: modsFor(run) } };
    if (slots) opts.slots = slots;
    return { stage: run.stage, name: st.name, n, opts, tiers: [null].concat(st.tiers), rank: st.rank, focus: st.focus || 0, mul: seatMul(n, slot), slot, startGold: upLv(meta, 'gold') };
  }

  // ---------- 경험치 ----------
  const xpNeed = (level) => 8 + 2 * level;
  // 한 번의 play() 결과(이벤트 묶음)에서 플레이어(me)가 얻는 경험치
  function xpFromEvents(evs, me) {
    let x = 0;
    for (const e of evs) {
      if (e.type === 'battle' && e.player === me && e.win) x += 2 + (e.defender === null ? 1 : 2);
      else if (e.type === 'uprising' && e.player === me && e.hold) x += 1;
      else if (e.type === 'score') x += e.gain[me];
    }
    return x;
  }
  const XP_RATE = 0.7; // 가보가 너무 빨리 쌓이면 원정이 쉬워진다(1.0이면 봇 클리어 75%)
  function xpMul(run, setup, meta) { return XP_RATE * setup.mul * (1 + 0.1 * upLv(meta, 'xp')); }
  // 경험치를 더하고 새로 오른 레벨 수를 돌려준다(그만큼 가보를 고른다)
  function addXp(run, x) {
    run.xp += x; let ups = 0;
    while (run.xp >= xpNeed(run.level)) { run.xp -= xpNeed(run.level); run.level++; ups++; }
    run.picks += ups; return ups;
  }

  // ---------- 가보 후보 ----------
  function pool(run, meta) {
    const kinds = run.held.length;
    const up = run.held.filter((h) => h.lv < MAX_LV).map((h) => h.id);
    if (kinds >= MAX_KINDS) return up;
    const fresh = meta.codex.filter((id) => BY_ID[id] && !heldLv(run, id));
    return fresh.concat(up);
  }
  // 후보 3장(넓은 안목이면 4장). 고를 것이 없으면 빈 배열(그땐 금 +3).
  function drawOffer(run, meta) {
    const p = pool(run, meta).slice(), k = upLv(meta, 'offer') ? 4 : 3, out = [];
    while (out.length < k && p.length) out.push(p.splice(Math.floor(roll(run) * p.length), 1)[0]);
    run.offer = out; return out;
  }
  function rerollCost(run, meta) {
    if (upLv(meta, 'reroll') && run.rerolls === 0) return 0;
    const disc = modsFor(run).rerollDisc || 0;
    return Math.max(0, 1 + run.rerolls - disc);
  }
  // 새로찾기: 금 비용을 돌려주고 후보를 다시 뽑는다(금은 부르는 쪽이 게임에서 뺀다)
  function reroll(run, meta) { const c = rerollCost(run, meta); run.rerolls++; drawOffer(run, meta); return c; }
  function pick(run, id) {
    if (!run.offer || !run.offer.includes(id)) throw new Error('후보에 없음');
    const h = run.held.find((x) => x.id === id);
    if (h) h.lv = Math.min(MAX_LV, h.lv + 1); else { if (run.held.length >= MAX_KINDS) throw new Error('가보 5종 가득'); run.held.push({ id, lv: 1 }); }
    run.offer = null; run.picks = Math.max(0, run.picks - (run.heirPending ? 0 : 1)); run.heirPending = false;
    return h ? h.lv : 1;
  }
  // 고를 게 없을 때: 후보 없이 넘기고 금 +3
  function skipPick(run) { run.offer = null; run.picks = Math.max(0, run.picks - 1); return 3; }

  // ---------- 도감 해제 ----------
  // play() 결과 이벤트와 대국 상태로 원정 기록을 갱신하고, 새로 해제된 가보 id를 돌려준다
  function track(run, meta, evs, game, me) {
    const s = run.stats;
    let wins = 0;
    for (const e of evs) {
      if (e.type === 'battle' && e.player === me && e.win) {
        wins++;
        const sea = e.via === undefined ? E.isSea(e.from, e.to) : E.isSea(e.from, e.via) || E.isSea(e.via, e.to);
        if (sea) s.seaTake++;
      }
      if (e.type === 'battle' && e.defender === me && !e.win && e.player !== me) { s.held++; if (game.castle[e.to]) s.castleHold++; }
      if (e.type === 'tax' && e.player === me && e.trade) s.tradeTax++;
      if (e.type === 'build' && e.player === me) s.built++;
      if (e.type === 'uprising' && e.player === me && e.hold) s.quell++;
      if (e.type === 'kyoto' && e.player === me) s.kyoto++;
      if (e.type === 'score') s.soloRegions = Math.max(s.soloRegions, e.regions.filter((r) => r.tops.length === 1 && r.tops[0] === me).length);
    }
    s.seasonWins = Math.max(s.seasonWins, wins);
    s.maxGold = Math.max(s.maxGold, game.gold[me]);
    const fresh = [];
    for (const t of TREASURES) if (t.unlock && !meta.codex.includes(t.id) && s[t.unlock.key] >= t.unlock.need) { meta.codex.push(t.id); run.unlocked.push(t.id); fresh.push(t.id); }
    return fresh;
  }

  // ---------- 단계 결과·원정 끝 ----------
  // 등수: 나보다 점수가 높은 가문 수 + 1 (동점은 플레이어에게 유리)
  const rankOf = (game, me) => 1 + game.seats.filter((q) => q !== me && game.scores[q] > game.scores[me]).length;
  function finishStage(run, meta, game, setup) {
    const rank = rankOf(game, 0), pass = rank <= setup.rank;
    run.results.push({ stage: run.stage, rank, pass, score: game.scores[0], mul: setup.mul });
    run.rerolls = 0;
    if (!pass) run.over = true;
    else if (run.stage === STAGES.length) { run.over = true; run.cleared = true; }
    else run.stage++;
    return { rank, pass, over: run.over, cleared: run.cleared };
  }
  // 원정을 마치고 공훈을 정산해 meta에 더한다
  function endRun(run, meta) {
    const passed = run.results.filter((r) => r.pass);
    const merit = Math.round(passed.reduce((a, r) => a + 2 * r.mul, 0)) + (run.cleared ? 5 : 0);
    meta.merit += merit; meta.runs++; if (run.cleared) meta.clears++;
    meta.best = Math.max(meta.best, passed.length);
    return merit;
  }

  const api = { CAPS, TAGS, TREASURES, BY_ID, SETS, SET_TEXT, PAIRS, UPGRADES, STAGES, MAX_LV, MAX_KINDS, BASE_CLANS, EXTRA_CLANS,
    newMeta, clansOpen, upgradeCost, buyUpgrade, upLv, newRun, heldLv, tagCounts, activeSets, activePairs, modsFor, seatMul, seatOf, stageSetup,
    xpNeed, xpFromEvents, xpMul, addXp, pool, drawOffer, rerollCost, reroll, pick, skipPick, track, rankOf, finishStage, endRun };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ShogunRun = api;
}(typeof self !== 'undefined' ? self : this));
