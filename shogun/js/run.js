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

  // ---------- 전장(갈림길) ----------
  // 단계마다 전장 카드 몇 장 중 하나를 골라 간다. 단계의 뼈대(인원·적 강도·통과 문턱)는 STAGES, 전장은 그 위에 비틀기 규칙과 보상을 얹는다.
  // all = 모든 가문 보정, foes = 적 가문 보정, mine = 나만, neutral = 중립 낭인 +N, events = 사건 더미에 더 넣을 사건(같은 사건이 자주 나옴),
  // tierUp = 적 하나 강도 +1, focus = 선두 견제 더하기, years = 판 길이, gold = 내 시작 금, base = 단계 뼈대 덮어쓰기(결전).
  // reward: xp = 이번 판 경험치 배율, pick = 통과하면 가보 선택 +N, merit = 통과하면 공훈 +N, gold = 시작 금 +N. risk 0 안전 · 1 보통 · 2 위험.
  // unlock: best = 최고 통과 단계 수, clears = 완수 횟수. 없으면 처음부터 열림.
  const PLAIN = { id: 'plain', icon: '⚔️', name: '정면 승부', text: '특별한 규칙 없음', risk: 0, reward: {} };
  const BATTLES = [
    { id: 'market', icon: '💰', name: '상인 도시', text: '모든 가문 징세 금 +1', stages: [1, 2, 3], all: { tax: 1 }, reward: { gold: 2 }, risk: 0 },
    { id: 'sea', icon: '⛵', name: '바닷길', text: '모든 가문 바다 건너 공격 +1', stages: [1, 2, 3, 4], all: { atkSea: 1 }, reward: { gold: 1 }, risk: 0 },
    { id: 'castle', icon: '🏯', name: '성곽의 시대', text: '모든 가문 축성 금 −1 · 성 방어 +1', stages: [2, 3, 4], all: { build: 1, defCastle: 1 }, reward: { xp: 1.2 }, risk: 0, unlock: { best: 1 } },
    { id: 'ronin', icon: '🗡️', name: '낭인 소탕', text: '중립 구니마다 낭인 +1', stages: [1, 2], neutral: 1, reward: { xp: 1.3 }, risk: 1 },
    { id: 'ikki', icon: '🔥', name: '잇키의 해', text: '모든 가문 봉기군 +1 · 진압하면 금 +2', stages: [1, 2, 3], all: { rebels: -1, quellGold: 2 }, events: ['ikki', 'ikki'], reward: { xp: 1.3 }, risk: 1 },
    { id: 'rain', icon: '🌧️', name: '장마철', text: '장마(진군 1장)가 자주 와요', stages: [2, 3, 4], events: ['rain', 'rain', 'rain', 'rain'], reward: { xp: 1.3 }, risk: 1 },
    { id: 'famine', icon: '🌾', name: '흉년', text: '흉년이 자주 오고 겨울 군량 +1', stages: [2, 3, 4], events: ['famine', 'famine', 'famine'], all: { upkeep: -1 }, reward: { pick: 1 }, risk: 1 },
    { id: 'mist', icon: '🌫️', name: '짙은 안개', text: '짙은 안개(순서판 1장만 공개)가 자주 와요', stages: [2, 3, 4], events: ['mist', 'mist', 'mist', 'mist'], reward: { pick: 1 }, risk: 1, unlock: { best: 1 } },
    { id: 'kyoto', icon: '⛩️', name: '교토 쟁탈', text: '교토 주인 승점 +1 · 금 +1 (모든 가문)', stages: [3, 4], all: { kyotoPts: 1, kyotoGold: 1 }, reward: { merit: 1 }, risk: 1, unlock: { best: 2 } },
    { id: 'alone', icon: '🏚️', name: '고립무원', text: '내 시작 금 −2', stages: [1, 2, 3], gold: -2, reward: { pick: 1 }, risk: 1, unlock: { best: 1 } },
    { id: 'blitz', icon: '⏱️', name: '속전속결', text: '1년(3계절)만에 결판', stages: [1, 2, 3], years: 1, reward: { merit: 1 }, risk: 1, unlock: { best: 2 } },
    { id: 'border', icon: '⚔️', name: '맞붙은 국경', text: '모든 가문이 국경을 맞대고 시작 · 빈 땅은 낭인 2', stages: [1, 2, 3, 4], layout: 'border', reward: { xp: 1.2 }, risk: 1 },
    { id: 'rival', icon: '👹', name: '강적 출현', text: '적 하나가 한 단계 더 영리함', stages: [1, 2, 3, 4], tierUp: 1, reward: { xp: 1.5 }, risk: 2 },
    { id: 'rich', icon: '💎', name: '부유한 적', text: '적 가문 계절마다 금 +1', stages: [1, 2, 3, 4], foes: { seasonGold: 1 }, reward: { merit: 2 }, risk: 2 },
    { id: 'wall', icon: '🛡️', name: '철벽', text: '적 가문 방어 전투 +1', stages: [2, 3, 4], foes: { def: 1 }, reward: { pick: 1, merit: 1 }, risk: 2 },
    { id: 'elite', icon: '🎌', name: '정예군', text: '적 가문 징병 +1명', stages: [2, 3, 4], foes: { recruit: 1 }, reward: { xp: 1.5 }, risk: 2, unlock: { best: 1 } },
    { id: 'traitor', icon: '🐍', name: '배신자', text: '적들이 선두를 더 집요하게 견제', stages: [3, 4], focus: 1.5, reward: { pick: 1 }, risk: 2, unlock: { best: 2 } },
    // 결전(5단계)
    { id: 'castleboss', icon: '🏯', name: '쇼군의 성', text: '5가문 · 적 전원 천하의 책사 · 한 가문이 방어+1·징병+1·금+1', stages: [5], base: { n: 5, tiers: [5, 5, 5, 5], worst: false, focus: 2 }, boss: { def: 1, recruit: 1, seasonGold: 1 }, reward: { merit: 2 }, risk: 2, unlock: { best: 4 } },
    { id: 'siege', icon: '🌀', name: '천하 포위', text: '적들이 선두를 끝까지 물고 늘어짐(불리한 자리는 아님)', stages: [5], base: { worst: false }, focus: 2, reward: { merit: 2 }, risk: 2, unlock: { best: 4 } },
    { id: 'mistboss', icon: '🌫️', name: '안개 속 결전', text: '짙은 안개가 자주 오고, 적 둘은 명장', stages: [5], base: { tiers: [5, 5, 5, 4, 4] }, events: ['mist', 'mist', 'mist', 'mist'], reward: { merit: 1 }, risk: 2, unlock: { clears: 1 } },
  ];
  const BATTLE_BY = Object.fromEntries(BATTLES.concat([PLAIN]).map((b) => [b.id, b]));
  const ROUTE_N = 3;
  const BORDER_SHARE = 0.5; // 결전 대장전이 아니면 판마다 맞붙은 배치가 나올 확률(나머지는 흩어진 배치)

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

  // ---------- 전장 고르기 ----------
  function battleOpen(meta, b) {
    if (!b.unlock) return true;
    if (b.unlock.best !== undefined) return ((meta && meta.best) || 0) >= b.unlock.best;
    if (b.unlock.clears !== undefined) return ((meta && meta.clears) || 0) >= b.unlock.clears;
    return true;
  }
  const unlockText = (b) => (!b.unlock ? '' : b.unlock.best !== undefined ? `${b.unlock.best}단계까지 통과하면 열림` : `원정 ${b.unlock.clears}번 완수하면 열림`);
  // 이번 단계의 갈림길 카드(저장해 두어 다시 열어도 같은 카드). 정면 승부 + 무작위 전장, 위험한 카드만 나오지 않게 한 장은 위험 0~1.
  function drawRoute(run, meta) {
    if (run.route && run.route.stage === run.stage) return run.route.ids;
    const cand = BATTLES.filter((b) => b.stages.includes(run.stage) && battleOpen(meta, b)).map((b) => b.id);
    const ids = [];
    if (run.stage === STAGES.length) {
      ids.push('plain');
      while (ids.length < ROUTE_N && cand.length) ids.push(cand.splice(Math.floor(roll(run) * cand.length), 1)[0]);
    } else {
      const all = ['plain'].concat(cand);
      while (ids.length < ROUTE_N && all.length) ids.push(all.splice(Math.floor(roll(run) * all.length), 1)[0]);
      if (!ids.some((id) => BATTLE_BY[id].risk <= 1)) ids[ids.length - 1] = 'plain';
      ids.sort((a, b) => BATTLE_BY[a].risk - BATTLE_BY[b].risk);
    }
    run.route = { stage: run.stage, ids }; run.battle = null;
    return ids;
  }
  function chooseBattle(run, id) {
    if (!run.route || run.route.stage !== run.stage || !run.route.ids.includes(id)) throw new Error('갈림길에 없는 전장');
    run.battle = id;
  }
  const curBattle = (run) => (run.battle && run.route && run.route.stage === run.stage && BATTLE_BY[run.battle]) || PLAIN;
  // 전장이 얹힌 이번 단계 뼈대(인원·적 강도·문턱·견제·불리한 자리)
  function stageBase(run, b) {
    const st = { ...STAGES[run.stage - 1], ...(b.base || {}) };
    let tiers = st.tiers.slice(0, st.n - 1);
    if (b.tierUp) { const k = tiers.indexOf(Math.min(...tiers)); tiers[k] = Math.min(5, tiers[k] + b.tierUp); }
    return { ...st, tiers, focus: (st.focus || 0) + (b.focus || 0) };
  }
  const rewardText = (r) => [r.xp ? `경험치 ×${r.xp}` : '', r.gold ? `시작 금 +${r.gold}` : '', r.pick ? `통과하면 가보 선택 +${r.pick}` : '', r.merit ? `통과하면 공훈 +${r.merit}` : ''].filter(Boolean).join(' · ') || '보상 없음';
  // 플레이어 보정 = 가보(상한 적용) + 전장 규칙(모두·나)
  function playerMods(run, setup) {
    const m = modsFor(run);
    if (setup && setup.mine) addMods(m, setup.mine);
    for (const k in m) if (!m[k]) delete m[k];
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
    const b = curBattle(run), st = stageBase(run, b), n = st.n, hist = E.HISTORIC[n], r = mulberry((run.seed + run.stage * 7919) >>> 0);
    let others = hist.clans.filter((c) => c !== run.clan);
    // 플레이어 가문이 이 인원의 역사 가문이 아니면 역사 가문 하나가 빠진다(그 자리를 플레이어가 받음)
    while (others.length > n - 1) others.splice(Math.floor(r() * others.length), 1);
    const clans = [run.clan].concat(others);
    let slots = null, slot;
    let layout = 'hist';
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
    } else if (b.layout === 'border' || r() < BORDER_SHARE) {
      layout = 'border'; slot = -1; // 맞붙은 배치: 무작위 거점(자리 보상 없음)
    } else {
      // 흩어진 배치: 역사 본거지를 가문끼리 섞는다(같은 가문이라도 판마다 다른 곳에서 시작)
      slots = [...Array(n).keys()];
      for (let j = n - 1; j > 0; j--) { const k = Math.floor(r() * (j + 1)); [slots[j], slots[k]] = [slots[k], slots[j]]; }
      slot = slots[0];
    }
    const seed = (run.seed * 31 + run.stage * 104729) >>> 0;
    const mine = addMods(addMods({}, b.all || {}), b.mine || {});
    const mods = { 0: null };
    for (let p = 1; p < n; p++) { const fm = addMods(addMods({}, b.all || {}), b.foes || {}); if (b.boss && p === 1) addMods(fm, b.boss); mods[p] = Object.keys(fm).length ? fm : null; }
    const setup0 = { mine };
    mods[0] = playerMods(run, setup0);
    const opts = { seed, players: n, clans, years: b.years || 2, fame: false, mods, raids: true, powers: true, tea: true, goals: [0] }; // 원정: 비밀 목표는 가보처럼 플레이어만(적도 받으면 완수율 19%)
    if (slots) opts.slots = slots;
    if (layout === 'border') opts.layout = 'border';
    if (b.neutral) opts.neutralPlus = b.neutral;
    if (b.events) opts.eventPool = E.EVENTS.map((e) => e.id).concat(b.events);
    const rw = b.reward || {};
    return { stage: run.stage, name: b.id === 'plain' ? st.name : b.name, battle: b.id, n, opts, mine, tiers: [null].concat(st.tiers), rank: st.rank, focus: st.focus || 0,
      mul: seatMul(n, slot), slot, layout, startGold: upLv(meta, 'gold') + (rw.gold || 0) + (b.gold || 0), xpBonus: rw.xp || 1, reward: rw, years: b.years || 2 };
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
      else if (e.type === 'tea' && e.player === me) x += e.pts;
      else if (e.type === 'raid' && e.player === me && e.hold) x += 1;
    }
    return x;
  }
  const XP_RATE = 0.7; // 가보가 너무 빨리 쌓이면 원정이 쉬워진다(1.0이면 봇 클리어 75%)
  function xpMul(run, setup, meta) { return XP_RATE * setup.mul * (setup.xpBonus || 1) * (1 + 0.1 * upLv(meta, 'xp')); }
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
    run.results.push({ stage: run.stage, rank, pass, score: game.scores[0], mul: setup.mul, battle: setup.battle || 'plain' });
    run.rerolls = 0; run.route = null; run.battle = null;
    if (pass && setup.reward) { run.picks += setup.reward.pick || 0; run.bonusMerit = (run.bonusMerit || 0) + (setup.reward.merit || 0); }
    if (!pass) run.over = true;
    else if (run.stage === STAGES.length) { run.over = true; run.cleared = true; }
    else run.stage++;
    return { rank, pass, over: run.over, cleared: run.cleared };
  }
  // 원정을 마치고 공훈을 정산해 meta에 더한다
  function endRun(run, meta) {
    const passed = run.results.filter((r) => r.pass);
    const merit = Math.round(passed.reduce((a, r) => a + 2 * r.mul, 0)) + (run.cleared ? 5 : 0) + (run.bonusMerit || 0);
    meta.merit += merit; meta.runs++; if (run.cleared) meta.clears++;
    meta.best = Math.max(meta.best, passed.length);
    return merit;
  }

  const api = { BATTLES, PLAIN, BATTLE_BY, battleOpen, unlockText, drawRoute, chooseBattle, curBattle, stageBase, rewardText, playerMods, CAPS, TAGS, TREASURES, BY_ID, SETS, SET_TEXT, PAIRS, UPGRADES, STAGES, MAX_LV, MAX_KINDS, BASE_CLANS, EXTRA_CLANS,
    newMeta, clansOpen, upgradeCost, buyUpgrade, upLv, newRun, heldLv, tagCounts, activeSets, activePairs, modsFor, seatMul, seatOf, stageSetup,
    xpNeed, xpFromEvents, xpMul, addXp, pool, drawOffer, rerollCost, reroll, pick, skipPick, track, rankOf, finishStage, endRun };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ShogunRun = api;
}(typeof self !== 'undefined' ? self : this));
