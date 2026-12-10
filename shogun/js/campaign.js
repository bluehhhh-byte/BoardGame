/* 쇼군 · 영지 원정 (v6) — 덱빌딩 카드 로그라이크 엔진.
 * 정본: docs/intent/shogun-domain.md (v6). 화면 없이 Node·브라우저 둘 다에서 돈다(UMD 전역 Campaign).
 * 한 판 = 3막 × 12층. 층마다 갈림길 지도에서 칸을 골라 올라가고, 전투는 적 장수와 1:1 카드 전투.
 * 결정론: 시드 하나(mulberry32)로 지도·셔플·보상·적 행동이 모두 정해진다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Campaign = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ───────── 난수 ─────────
  function rng32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const ri = (r, n) => Math.floor(r() * n);
  const pickOne = (r, arr) => arr[ri(r, arr.length)];
  function shuffle(r, arr) {
    for (let i = arr.length - 1; i > 0; i--) { const j = ri(r, i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr;
  }
  function sampleN(r, arr, n) { return shuffle(r, arr.slice()).slice(0, n); }

  // ───────── 기본 수치 ─────────
  const START_HP = 80, START_GOLD = 99, ENERGY = 3, HAND = 5, HAND_MAX = 10;
  const ACTS = 3, ROWS = 12, LANES = 4;
  const REST_HEAL = 0.3, REMOVE_BASE = 75, REMOVE_STEP = 25;
  const DIFFS = {
    normal: { name: '보통', hp: 1, dmg: 1, actHeal: 1 },
    hard: { name: '강', hp: 1.12, dmg: 1.12, actHeal: 0.6 },
  };

  // ───────── 상태 ─────────
  // 허점·위축: 자기 차례가 끝날 때 1 줄어듦. 출혈: 자기 차례 시작에 그만큼 HP를 잃고 1 줄어듦.
  const STATUS = {
    str: { name: '기세', icon: '🔥', good: true, text: n => `공격 피해 +${n}` },
    dex: { name: '굳건', icon: '🪨', good: true, text: n => `카드 방어 +${n}` },
    vuln: { name: '허점', icon: '🎯', good: false, text: n => `받는 공격 피해 50% 증가 (${n}턴)` },
    weak: { name: '위축', icon: '💧', good: false, text: n => `주는 공격 피해 25% 감소 (${n}턴)` },
    bleed: { name: '출혈', icon: '🩸', good: false, text: n => `차례 시작에 HP ${n} 잃음, 1씩 줄어듦` },
    thorns: { name: '반격', icon: '🌵', good: true, text: n => `공격받을 때마다 상대에게 ${n} 피해` },
    iron: { name: '철벽', icon: '🏯', good: true, text: () => '차례가 바뀌어도 방어가 사라지지 않음' },
    meditate: { name: '정신집중', icon: '🧘', good: true, text: n => `차례 시작마다 기세 +${n}` },
    venom: { name: '맹독술', icon: '🐍', good: true, text: n => `출혈을 걸 때마다 ${n} 더 걸림` },
    counter: { name: '반격 자세', icon: '🛡', good: true, text: n => `카드로 방어를 얻을 때마다 상대에게 ${n} 피해` },
    mushin: { name: '무념', icon: '🌀', good: true, text: n => `차례 시작에 기력 +${n}, 카드 ${n}장 더 뽑음` },
    deepCut: { name: '사신의 표식', icon: '💀', good: true, text: () => '상대의 출혈이 줄어들지 않음' },
    grow: { name: '광기', icon: '😡', good: true, text: n => `차례 끝마다 기세 +${n}` },
  };

  // ───────── 카드 ─────────
  // type: atk 공격 / skill 기술 / power 비전. rar: start·common·uncommon·rare·junk. tag: 묶음(기세·출혈·방어·연격).
  // 수치 필드: dmg, hits, block, draw, energy, vuln, weak, bleed, str, dex, hpLoss, heal, power{id,n}
  // up: 강화 시 덮어쓸 필드. special: 고유 효과 이름(아래 SPECIAL). note: 고유 효과 설명.
  const CARDS = {
    slash: { name: '베기', type: 'atk', cost: 1, rar: 'start', dmg: 6, up: { dmg: 9 } },
    guard: { name: '막기', type: 'skill', cost: 1, rar: 'start', block: 5, up: { block: 8 } },
    iai: { name: '일섬', type: 'atk', cost: 2, rar: 'start', dmg: 8, vuln: 2, up: { dmg: 10, vuln: 3 } },

    twin: { name: '쌍칼', type: 'atk', cost: 1, rar: 'common', tag: 'combo', dmg: 5, hits: 2, up: { dmg: 7 } },
    quick: { name: '속공', type: 'atk', cost: 0, rar: 'common', tag: 'combo', dmg: 4, up: { dmg: 6 } },
    thrust: { name: '찌르기', type: 'atk', cost: 1, rar: 'common', tag: 'combo', dmg: 8, draw: 1, up: { dmg: 11 } },
    heavy: { name: '내려치기', type: 'atk', cost: 2, rar: 'common', tag: 'str', dmg: 14, strMul: 3, note: '기세 효과 3배', up: { dmg: 18, strMul: 4, note: '기세 효과 4배' } },
    bleedcut: { name: '피베기', type: 'atk', cost: 1, rar: 'common', tag: 'bleed', dmg: 5, bleed: 3, up: { dmg: 6, bleed: 5 } },
    bash: { name: '방패치기', type: 'atk', cost: 1, rar: 'common', tag: 'guard', block: 4, special: 'bash', note: '그다음 내 방어만큼 피해', up: { block: 7 } },
    sweep: { name: '발걸기', type: 'atk', cost: 1, rar: 'common', dmg: 6, weak: 1, up: { dmg: 8, weak: 2 } },
    feint: { name: '허초', type: 'atk', cost: 1, rar: 'common', dmg: 7, vuln: 2, up: { dmg: 9, vuln: 3 } },
    kiai: { name: '기합베기', type: 'atk', cost: 1, rar: 'common', tag: 'str', dmg: 6, str: 1, up: { dmg: 8, str: 2 } },
    parry: { name: '받아넘기기', type: 'skill', cost: 1, rar: 'common', block: 6, draw: 1, up: { block: 9 } },
    steady: { name: '자세잡기', type: 'skill', cost: 1, rar: 'common', tag: 'guard', block: 8, up: { block: 11 } },
    breath: { name: '호흡', type: 'skill', cost: 0, rar: 'common', tag: 'combo', draw: 2, up: { draw: 3 } },
    needle: { name: '독침', type: 'skill', cost: 1, rar: 'common', tag: 'bleed', bleed: 6, up: { bleed: 9 } },
    taunt: { name: '도발', type: 'skill', cost: 1, rar: 'common', vuln: 2, weak: 1, up: { cost: 0 } },

    warcry: { name: '함성', type: 'skill', cost: 1, rar: 'uncommon', tag: 'str', str: 3, exhaust: true, up: { str: 4 } },
    meditate: { name: '정신집중', type: 'power', cost: 2, rar: 'uncommon', tag: 'str', power: { id: 'meditate', n: 1 }, up: { cost: 1 } },
    oath: { name: '피의 맹세', type: 'skill', cost: 0, rar: 'uncommon', tag: 'str', hpLoss: 3, energy: 2, up: { hpLoss: 2, energy: 2, draw: 1 } },
    ironwall: { name: '철벽', type: 'power', cost: 1, rar: 'uncommon', tag: 'guard', power: { id: 'iron', n: 1 }, up: { cost: 0 } },
    spikes: { name: '가시갑옷', type: 'power', cost: 1, rar: 'uncommon', tag: 'guard', power: { id: 'thorns', n: 3 }, up: { power: { id: 'thorns', n: 5 } } },
    shieldwall: { name: '방패벽', type: 'skill', cost: 2, rar: 'uncommon', tag: 'guard', block: 13, up: { block: 17 } },
    entrench: { name: '굳히기', type: 'skill', cost: 1, rar: 'uncommon', tag: 'guard', block: 5, special: 'entrench', note: '그다음 내 방어를 두 배로', up: { block: 9 } },
    discipline: { name: '수련', type: 'power', cost: 1, rar: 'uncommon', tag: 'guard', power: { id: 'dex', n: 2 }, up: { power: { id: 'dex', n: 3 } } },
    flurry: { name: '난도질', type: 'atk', cost: 1, rar: 'uncommon', tag: 'combo', dmg: 3, hits: 4, up: { dmg: 4 } },
    chain: { name: '연환', type: 'atk', cost: 1, rar: 'uncommon', tag: 'combo', dmg: 5, special: 'chain', chainAdd: 4, note: '이번 차례에 먼저 쓴 카드 1장당 피해 +4', up: { chainAdd: 6, note: '이번 차례에 먼저 쓴 카드 1장당 피해 +6' } },
    venom: { name: '맹독술', type: 'power', cost: 1, rar: 'uncommon', tag: 'bleed', power: { id: 'venom', n: 3 }, up: { power: { id: 'venom', n: 4 } } },
    widen: { name: '상처 벌리기', type: 'skill', cost: 1, rar: 'uncommon', tag: 'bleed', special: 'widen', note: '상대의 출혈을 두 배로', exhaust: true, up: { cost: 0 } },
    smoke: { name: '연막', type: 'skill', cost: 1, rar: 'uncommon', tag: 'bleed', block: 5, weak: 1, up: { block: 7, weak: 2 } },

    execute: { name: '참수', type: 'atk', cost: 2, rar: 'rare', tag: 'str', dmg: 15, special: 'feed', feed: 3, note: '이 카드로 쓰러뜨리면 최대 HP +3', up: { dmg: 20, feed: 4, note: '이 카드로 쓰러뜨리면 최대 HP +4' } },
    surge: { name: '기세 폭발', type: 'skill', cost: 1, rar: 'rare', tag: 'str', special: 'surge', note: '내 기세를 두 배로', exhaust: true, up: { exhaust: false } },
    cleave: { name: '일도양단', type: 'atk', cost: 3, rar: 'rare', dmg: 34, exhaust: true, up: { cost: 2 } },
    mushin: { name: '무념', type: 'power', cost: 3, rar: 'rare', tag: 'combo', power: { id: 'mushin', n: 1 }, up: { cost: 2 } },
    stance: { name: '반격 자세', type: 'power', cost: 1, rar: 'rare', tag: 'guard', power: { id: 'counter', n: 3 }, up: { power: { id: 'counter', n: 5 } } },
    mark: { name: '사신의 표식', type: 'power', cost: 2, rar: 'rare', tag: 'bleed', power: { id: 'deepCut', n: 1 }, up: { cost: 1 } },
    initiative: { name: '선수필승', type: 'skill', cost: 0, rar: 'rare', energy: 2, draw: 1, exhaust: true, up: { energy: 3, draw: 2 } },
    secondwind: { name: '기사회생', type: 'skill', cost: 1, rar: 'rare', heal: 10, exhaust: true, up: { heal: 15 } },

    doubt: { name: '번뇌', type: 'junk', cost: -1, rar: 'junk', note: '쓸 수 없음' },
    wound: { name: '상처', type: 'junk', cost: -1, rar: 'junk', note: '쓸 수 없음. 전투가 끝나면 사라짐', temp: true },
  };
  const TAGS = { str: '기세', bleed: '출혈', guard: '방어', combo: '연격' };
  const TYPE_NAME = { atk: '공격', skill: '기술', power: '비전', junk: '잡념' };
  const RAR_NAME = { start: '기본', common: '일반', uncommon: '고급', rare: '희귀', junk: '잡념' };

  function cardStat(id, up) {
    const c = CARDS[id];
    const s = Object.assign({}, c);
    delete s.up;
    if (up && c.up) Object.assign(s, c.up);
    s.id = id; s.upgraded = !!up;
    if (!s.hits && s.dmg != null) s.hits = 1;
    return s;
  }

  // 카드 설명. ctx가 있으면 기세·위축·허점을 반영한 실제 수치로 쓴다.
  function cardText(id, up, ctx) {
    const s = cardStat(id, up);
    const parts = [];
    if (s.hpLoss) parts.push(`HP ${s.hpLoss} 잃음`);
    if (s.energy) parts.push(`기력 +${s.energy}`);
    if (s.block != null) parts.push(`방어 ${ctx ? ctx.blockOf(s) : s.block}`);
    if (s.dmg != null) {
      const d = ctx ? ctx.dmgOf(s) : s.dmg;
      parts.push(s.hits > 1 ? `${d} 피해 ×${s.hits}` : `${d} 피해`);
    }
    if (s.vuln) parts.push(`허점 ${s.vuln}`);
    if (s.weak) parts.push(`위축 ${s.weak}`);
    if (s.bleed) parts.push(`출혈 ${s.bleed}`);
    if (s.str) parts.push(`기세 +${s.str}`);
    if (s.dex) parts.push(`굳건 +${s.dex}`);
    if (s.heal) parts.push(`HP ${s.heal} 회복`);
    if (s.power) parts.push(STATUS[s.power.id].name === s.name ? STATUS[s.power.id].text(s.power.n) : `${STATUS[s.power.id].name}: ${STATUS[s.power.id].text(s.power.n)}`);
    if (s.note) parts.push(s.note);
    if (s.draw) parts.push(`${s.draw}장 뽑기`);
    if (s.exhaust) parts.push('소멸');
    return parts.join(' · ');
  }

  // ───────── 가보 ─────────
  const RELICS = {
    charm: { name: '가문의 부적', rar: 'start', text: '전투가 끝나면 HP 6 회복' },
    whetstone: { name: '숫돌', rar: 'common', tag: 'str', text: '전투 시작 때 기세 +1' },
    plate: { name: '철갑 조각', rar: 'common', tag: 'guard', text: '전투 시작 때 방어 10' },
    herbs: { name: '약초 주머니', rar: 'common', text: '휴식 칸 회복량 +15' },
    coins: { name: '엽전 꾸러미', rar: 'common', text: '전투 보상 금 50% 증가' },
    brush: { name: '붓통', rar: 'common', text: '카드 보상 선택지 4장' },
    teapot: { name: '찻주전자', rar: 'common', text: '전투 첫 차례 기력 +1' },
    third: { name: '세 번째 칼', rar: 'uncommon', tag: 'combo', text: '한 차례에 공격 3장을 쓸 때마다 기세 +1' },
    poison: { name: '독 단지', rar: 'common', tag: 'bleed', text: '전투 시작 때 상대에게 출혈 5' },
    shell: { name: '거북 등껍질', rar: 'uncommon', tag: 'guard', text: '방어 없이 차례를 마치면 방어 6' },
    tatami: { name: '다다미 두루마리', rar: 'common', tag: 'combo', text: '전투 첫 차례에 2장 더 뽑음' },
    tiger: { name: '범 가죽', rar: 'uncommon', tag: 'str', text: '정예·보스 전투 시작 때 기세 +2' },
    beads: { name: '염주', rar: 'common', text: '얻을 때 최대 HP +8' },
    helmet: { name: '낡은 투구', rar: 'uncommon', tag: 'guard', text: '받는 공격 피해가 매번 1 줄어듦' },
    kunai: { name: '쿠나이 꾸러미', rar: 'uncommon', tag: 'bleed', text: '공격으로 피해를 줄 때마다 출혈 1' },
    // 보스 가보: 기력 +1과 대가
    seal: { name: '쇼군의 인장', rar: 'boss', text: '기력 +1. 휴식 칸에서 회복할 수 없음' },
    pact: { name: '피의 맹약', rar: 'boss', text: '기력 +1. 전투 보상 금이 없음' },
    fan: { name: '금박 부채', rar: 'boss', text: '기력 +1. 카드 보상 선택지가 2장' },
    cursedBlade: { name: '요도', rar: 'boss', text: '기력 +1. 차례 시작마다 HP 1 잃음' },
  };

  // ───────── 적 ─────────
  // moves: 행동 정의. ai(e, r, turn) → 이번 차례 행동 id. hp: [최소, 최대].
  // 행동 필드: dmg, hits, block, str, thorns, pVuln, pWeak, pBleed, junk(번뇌/상처 섞기), heal
  const ENEMIES = {
    bandit: { name: '산적 졸개', act: 1, kind: 'normal', hp: [44, 48], moves: { cut: { name: '칼질', dmg: 11 }, rob: { name: '노략질', dmg: 6, block: 6 } },
      ai: (e, r, t) => (e.last === 'cut' && e.last2 === 'cut') ? 'rob' : (r() < 0.6 ? 'cut' : 'rob') },
    ronin: { name: '떠돌이 낭인', act: 1, kind: 'normal', hp: [50, 54], moves: { stance: { name: '칼집 자세', str: 2, block: 6 }, strike: { name: '발도', dmg: 8 } },
      ai: (e, r, t) => (t % 3 === 0 ? 'stance' : 'strike') },
    archer: { name: '야적 궁수', act: 1, kind: 'normal', hp: [38, 42], moves: { volley: { name: '연사', dmg: 4, hits: 2 }, aim: { name: '조준', pVuln: 2, block: 4 }, shot: { name: '강궁', dmg: 12 } },
      ai: (e, r, t) => (t === 0 ? 'aim' : e.last === 'aim' ? 'shot' : (r() < 0.65 ? 'volley' : 'aim')) },
    chief: { name: '산적 두목', act: 1, kind: 'elite', hp: [76, 80], moves: { axe: { name: '큰도끼', dmg: 15 }, roar: { name: '호령', str: 2 }, combo: { name: '연타', dmg: 6, hits: 2 } },
      ai: (e, r, t) => (t === 0 ? 'roar' : ['axe', 'combo', 'axe', 'roar'][(t - 1) % 4]) },
    sohei: { name: '철퇴 승병', act: 1, kind: 'elite', hp: [74, 78], start: { thorns: 2 }, moves: { mace: { name: '철퇴', dmg: 12 }, sutra: { name: '독경', block: 12, dmg: 6 }, curse: { name: '저주의 염불', pWeak: 2, junk: 'doubt' } },
      ai: (e, r, t) => (t % 3 === 2 ? 'curse' : t % 3 === 0 ? 'mace' : 'sutra') },
    oni: { name: '오니가면 산채대장', act: 1, kind: 'boss', hp: [120, 120], moves: { roar: { name: '포효', str: 2, block: 8 }, smash: { name: '내려찍기', dmg: 18 }, flurry: { name: '난타', dmg: 5, hits: 3 }, menace: { name: '위협', pWeak: 2, dmg: 6 } },
      ai: (e, r, t) => ['roar', 'smash', 'flurry', 'menace'][t % 4] },

    ninja: { name: '그림자 닌자', act: 2, kind: 'normal', hp: [50, 54], moves: { stars: { name: '표창', dmg: 4, hits: 3 }, vanish: { name: '연막', block: 15 }, sting: { name: '독침', dmg: 7, pBleed: 4 } },
      ai: (e, r, t) => (e.last === 'vanish' ? 'stars' : pickOne(r, ['stars', 'vanish', 'sting'])) },
    spear: { name: '창병', act: 2, kind: 'normal', hp: [58, 62], moves: { thrust: { name: '찌르기', dmg: 12 }, wall: { name: '창벽', block: 12, thorns: 2 }, charge: { name: '돌격', dmg: 18 } },
      ai: (e, r, t) => (e.last === 'wall' ? 'charge' : (r() < 0.55 ? 'thrust' : 'wall')) },
    gunner: { name: '화승총병', act: 2, kind: 'normal', hp: [48, 52], moves: { load: { name: '장전', block: 6 }, fire: { name: '발포', dmg: 22 } },
      ai: (e, r, t) => (t % 2 === 0 ? 'load' : 'fire') },
    redArmor: { name: '붉은 갑주 무사', act: 2, kind: 'elite', hp: [104, 108], start: { grow: 2 }, moves: { cut: { name: '대검', dmg: 12 }, guard: { name: '갑주 방어', block: 16, dmg: 6 } },
      ai: (e, r, t) => (t % 3 === 2 ? 'guard' : 'cut') },
    kunoichi: { name: '쌍검 쿠노이치', act: 2, kind: 'elite', hp: [90, 94], moves: { dance: { name: '검무', dmg: 5, hits: 4 }, poison: { name: '독바른 칼', dmg: 9, pBleed: 6 }, vanish: { name: '잔상', block: 20, pWeak: 1 } },
      ai: (e, r, t) => ['poison', 'dance', 'vanish'][t % 3] },
    lord: { name: '국경 성주', act: 2, kind: 'boss', hp: [200, 200], moves: { command: { name: '진군 명령', str: 2, block: 12 }, volley: { name: '일제 사격', dmg: 7, hits: 3 }, siege: { name: '공성추', dmg: 28 }, smoke: { name: '봉화', pVuln: 2, pWeak: 2, junk: 'wound' } },
      ai: (e, r, t) => ['smoke', 'volley', 'command', 'siege'][t % 4] },

    guardsman: { name: '친위 무사', act: 3, kind: 'normal', hp: [78, 84], moves: { slash: { name: '베어 가르기', dmg: 16 }, guard: { name: '수비 자세', block: 18, str: 2 } },
      ai: (e, r, t) => (e.last === 'slash' && r() < 0.6 ? 'guard' : 'slash') },
    onmyoji: { name: '음양사', act: 3, kind: 'normal', hp: [68, 72], moves: { hex: { name: '저주부', pWeak: 2, junk: 'doubt' }, fire: { name: '여우불', dmg: 8, hits: 2 }, ward: { name: '결계', block: 14, heal: 10 } },
      ai: (e, r, t) => (t === 0 ? 'hex' : pickOne(r, ['fire', 'fire', 'ward', 'hex'])) },
    cavalry: { name: '기마 무사', act: 3, kind: 'normal', hp: [84, 90], moves: { charge: { name: '돌진', dmg: 20 }, circle: { name: '선회', block: 10, dmg: 8 } },
      ai: (e, r, t) => (t % 2 === 0 ? 'charge' : 'circle') },
    master: { name: '검술 사범', act: 3, kind: 'elite', hp: [124, 128], start: { thorns: 2 }, moves: { iai: { name: '거합', dmg: 24 }, teach: { name: '가르침', str: 2, pVuln: 1 }, storm: { name: '칼바람', dmg: 6, hits: 4 } },
      ai: (e, r, t) => ['teach', 'iai', 'storm'][t % 3] },
    haunted: { name: '원귀 갑옷', act: 3, kind: 'elite', hp: [150, 156], start: { grow: 2 }, moves: { claw: { name: '원한의 손', dmg: 14, pBleed: 4 }, wail: { name: '곡소리', pWeak: 2, junk: 'doubt', block: 20 } },
      ai: (e, r, t) => (t % 3 === 2 ? 'wail' : 'claw') },
    daimyo: { name: '적 다이묘', act: 3, kind: 'boss', hp: [230, 230], moves: { decree: { name: '천하 호령', str: 2, block: 15 }, blade: { name: '명검', dmg: 28 }, storm: { name: '친위 돌격', dmg: 6, hits: 4 }, terror: { name: '공포', pVuln: 2, pWeak: 2, junk: 'doubt' } },
      ai: (e, r, t) => ['terror', 'storm', 'decree', 'blade', 'storm'][t % 5] },
  };

  // ───────── 이벤트 ─────────
  const EVENTS = {
    monk: { title: '떠돌이 승려', text: '“번뇌를 내려놓으시겠소?” 승려가 시주를 청한다.', opts: [
      { label: '금 50 시주 — 카드 1장 없애기', need: g => g.gold >= 50 && g.deck.length > 1, act: g => { g._pickCard('remove'); g.pick.cost = 50; } },
      { label: '그냥 지나간다', act: () => {} }] },
    shrine: { title: '버려진 사당', text: '이끼 낀 사당에 낡은 상자가 놓여 있다.', opts: [
      { label: '상자를 연다 — 가보를 얻고 번뇌 1장', act: g => { g._gainRelic(g._randRelic(['common', 'uncommon'])); g._addCard('doubt'); } },
      { label: '합장하고 지나간다 — HP 5 회복', act: g => { g._heal(5); } }] },
    well: { title: '맑은 우물', text: '시원한 물이 솟는 우물이다.', opts: [
      { label: '마신다 — HP 1/4 회복', act: g => { g._heal(Math.floor(g.maxHp / 4)); } },
      { label: '몸을 씻는다 — 최대 HP +5, HP 7 잃음', act: g => { g.maxHp += 5; g._lose(7); } }] },
    dice: { title: '노름판', text: '주막 뒷방에서 주사위 소리가 난다.', opts: [
      { label: '금 30 건다 — 반반 확률로 금 80', need: g => g.gold >= 30, act: g => { g.gold -= 30; const w = g.rng() < 0.5; if (w) g.gold += 80; g._note(w ? '이겼다! 금 +80' : '졌다…'); } },
      { label: '구경만 한다', act: () => {} }] },
    smith: { title: '시골 대장간', text: '대장장이가 칼을 갈아 주겠다고 한다.', opts: [
      { label: '카드 1장 강화', need: g => g._upgradable().length > 0, act: g => { g._pickCard('upgrade'); } },
      { label: 'HP 6 잃고 무작위 2장 강화', need: g => g._upgradable().length > 0, act: g => { g._lose(6); sampleN(g.rng, g._upgradable(), 2).forEach(i => { g.deck[i].up = true; }); } }] },
    soldier: { title: '부상당한 병사', text: '길가에 쓰러진 병사가 도움을 청한다.', opts: [
      { label: '금 25로 치료해 준다 — 최대 HP +4', need: g => g.gold >= 25, act: g => { g.gold -= 25; g.maxHp += 4; g.hp += 4; } },
      { label: '병사의 칼을 챙긴다 — 무작위 공격 카드, 번뇌 1장', act: g => { g._addCard(g._randCard(c => CARDS[c].type === 'atk')); g._addCard('doubt'); } }] },
    dojo: { title: '산속 도장', text: '노사범이 한 수 가르쳐 주겠다고 한다.', opts: [
      { label: 'HP 8 잃고 희귀 카드 1장 고르기', act: g => { g._lose(8); g._cardChoice('rare'); } },
      { label: '정중히 사양한다', act: () => {} }] },
    merchant: { title: '행상인', text: '등짐을 진 행상인이 물건을 펼친다.', opts: [
      { label: '금 40 — 무작위 가보', need: g => g.gold >= 40, act: g => { g.gold -= 40; g._gainRelic(g._randRelic(['common'])); } },
      { label: '금 15 — HP 12 회복', need: g => g.gold >= 15, act: g => { g.gold -= 15; g._heal(12); } },
      { label: '지나간다', act: () => {} }] },
  };

  const NODE_NAME = { fight: '전투', elite: '정예', event: '사건', shop: '상점', rest: '휴식', chest: '보물', boss: '보스' };

  // ───────── 도감(판 사이 해금) ─────────
  const STARTER_CARDS = ['twin', 'quick', 'thrust', 'heavy', 'bleedcut', 'bash', 'sweep', 'feint', 'kiai', 'parry', 'steady', 'breath', 'needle', 'taunt', 'warcry', 'ironwall', 'shieldwall', 'flurry', 'venom', 'smoke', 'execute', 'cleave'];
  const STARTER_RELICS = ['whetstone', 'plate', 'herbs', 'coins', 'teapot', 'poison', 'tatami', 'beads', 'helmet', 'seal', 'pact', 'fan', 'cursedBlade'];
  const UNLOCK_ORDER = ['meditate', 'r:third', 'entrench', 'chain', 'r:shell', 'widen', 'spikes', 'oath', 'r:brush', 'discipline', 'mushin', 'r:tiger', 'stance', 'mark', 'r:kunai', 'surge', 'initiative', 'secondwind'];
  function poolFor(n) {
    const cards = STARTER_CARDS.slice(), relics = STARTER_RELICS.slice();
    UNLOCK_ORDER.slice(0, Math.max(0, n)).forEach(k => { if (k.startsWith('r:')) relics.push(k.slice(2)); else cards.push(k); });
    return { cards, relics };
  }
  function fullPool() { return poolFor(UNLOCK_ORDER.length); }
  // 판이 끝나면 여는 수: 1 + 통과한 막 수 + (클리어면 1)
  function unlockGain(actsCleared, win) { return 1 + actsCleared + (win ? 1 : 0); }

  // ───────── 지도 생성 ─────────
  function genMap(r, act) {
    const rows = [];
    for (let y = 0; y < ROWS - 1; y++) rows.push(new Map());
    const edges = [];
    const starts = sampleN(r, [0, 1, 2, 3], 2).concat([ri(r, LANES), ri(r, LANES)]);
    starts.forEach(x0 => {
      let x = x0;
      rows[0].set(x, true);
      for (let y = 0; y < ROWS - 2; y++) {
        let opts = [x - 1, x, x + 1].filter(v => v >= 0 && v < LANES);
        // 선 교차 금지: 이미 (x+1→x) 또는 (x-1→x) 가 있으면 반대 사선 금지
        opts = opts.filter(nx => !(nx !== x && edges.some(e => e.y === y && e.a === nx && e.b === x)));
        const nx = pickOne(r, opts);
        if (!edges.some(e => e.y === y && e.a === x && e.b === nx)) edges.push({ y, a: x, b: nx });
        rows[y + 1].set(nx, true);
        x = nx;
      }
    });
    const typed = rows.map((m, y) => [...m.keys()].sort((a, b) => a - b).map(x => ({ x, y, type: 'fight', next: [] })));
    edges.forEach(e => { const n = typed[e.y].find(o => o.x === e.a); if (!n.next.includes(e.b)) n.next.push(e.b); });
    typed.forEach(row => row.forEach(n => n.next.sort((a, b) => a - b)));
    // 칸 종류
    typed.forEach((row, y) => row.forEach(n => {
      if (y === 0) n.type = 'fight';
      else if (y === 5) n.type = 'chest';
      else if (y === ROWS - 2) n.type = 'rest';
      else {
        const roll = r();
        let t = roll < 0.47 ? 'fight' : roll < 0.69 ? 'event' : roll < 0.81 ? 'elite' : roll < 0.9 ? 'rest' : 'shop';
        if (t === 'elite' && y < 3) t = 'fight';
        if (t === 'rest' && (y < 3 || y === ROWS - 3)) t = 'event';
        n.type = t;
      }
    }));
    // 상점이 하나도 없으면 가운데 층 하나를 상점으로
    if (!typed.some(row => row.some(n => n.type === 'shop'))) {
      const row = typed[pickOne(r, [3, 4, 6, 7])];
      pickOne(r, row).type = 'shop';
    }
    typed[ROWS - 2].forEach(n => { n.next = [1]; });
    typed.push([{ x: 1, y: ROWS - 1, type: 'boss', next: [] }]);
    return { act, rows: typed };
  }

  // ───────── 한 판 ─────────
  class Run {
    constructor(opts) {
      opts = opts || {};
      this.seed = opts.seed != null ? opts.seed : (Date.now() & 0xffffffff);
      this.rng = rng32(this.seed);
      this.diffKey = DIFFS[opts.diff] ? opts.diff : 'normal';
      this.diff = DIFFS[this.diffKey];
      this.pool = opts.pool || fullPool();
      this.maxHp = START_HP; this.hp = START_HP; this.gold = START_GOLD;
      this.deck = [];
      ['slash', 'slash', 'slash', 'slash', 'slash', 'guard', 'guard', 'guard', 'guard', 'iai'].forEach(id => this.deck.push({ id, up: false }));
      this.relics = ['charm'];
      this.act = 1; this.floor = -1; this.x = null;
      this.removeCount = 0;
      this.stats = { kills: 0, elites: 0, bosses: 0, floors: 0, picked: [], skipped: 0 };
      this.events = [];
      this.notes = [];
      this.result = null;
      this._uid = 1;
      this._seenEvents = [];
      this._enemyBag = {};
      this._newAct();
    }

    // ── 공통 도우미 ──
    has(rel) { return this.relics.includes(rel); }
    get maxEnergy() { return ENERGY + this.relics.filter(k => RELICS[k].rar === 'boss').length; }
    _emit(ev) { this.events.push(ev); }
    drainEvents() { const e = this.events; this.events = []; return e; }
    _note(t) { this.notes.push(t); this._emit({ type: 'note', text: t }); }
    _heal(n) { const before = this.hp; this.hp = Math.min(this.maxHp, this.hp + n); if (this.hp > before) this._emit({ type: 'heal', who: 'player', n: this.hp - before }); }
    _lose(n) { this.hp = Math.max(0, this.hp - n); this._emit({ type: 'hploss', who: 'player', n }); if (this.hp <= 0) this._die(); }
    _addCard(id, up) { this.deck.push({ id, up: !!up }); this._emit({ type: 'addcard', id }); }
    _upgradable() { return this.deck.map((c, i) => i).filter(i => !this.deck[i].up && CARDS[this.deck[i].id].up && CARDS[this.deck[i].id].rar !== 'junk'); }
    _randCard(filter, rar) {
      let list = this.pool.cards.filter(id => CARDS[id] && (!filter || filter(id)));
      if (rar) { const l2 = list.filter(id => CARDS[id].rar === rar); if (l2.length) list = l2; }
      return pickOne(this.rng, list);
    }
    _rollRarity(elite) {
      const r = this.rng();
      if (elite) return r < 0.12 ? 'rare' : r < 0.55 ? 'uncommon' : 'common';
      return r < 0.04 ? 'rare' : r < 0.36 ? 'uncommon' : 'common';
    }
    _randRelic(rars) {
      const list = this.pool.relics.filter(k => RELICS[k] && rars.includes(RELICS[k].rar) && !this.has(k));
      return list.length ? pickOne(this.rng, list) : null;
    }
    _gainRelic(k) {
      if (!k) { this.gold += 30; this._note('가보가 바닥났다 — 금 +30'); return; }
      this.relics.push(k);
      if (k === 'beads') { this.maxHp += 8; this.hp += 8; }
      this._emit({ type: 'relic', id: k });
    }
    _die() { if (this.phase === 'done') return; this.hp = 0; this._finish(false); }
    _finish(win) {
      this.phase = 'done';
      this.combat = null;
      const actsCleared = win ? 3 : this.act - 1;
      const score = this.stats.floors * 5 + this.stats.elites * 15 + this.stats.bosses * 50 + (win ? 100 + this.hp : 0);
      this.result = { win, act: this.act, floor: this.floor, actsCleared, score, deckSize: this.deck.length, relics: this.relics.slice(), tags: this.tagCounts() };
      this._emit({ type: 'end', win });
    }

    // ── 지도 ──
    _newAct() {
      this.map = genMap(this.rng, this.act);
      this.floor = -1; this.x = null;
      this.phase = 'map';
    }
    mapChoices() {
      if (this.phase !== 'map') return [];
      if (this.floor < 0) return this.map.rows[0].map(n => n.x);
      const cur = this.map.rows[this.floor].find(n => n.x === this.x);
      return cur ? cur.next.slice() : [];
    }
    nodeAt(y, x) { const row = this.map.rows[y]; return row ? row.find(n => n.x === x) : null; }
    travel(x) {
      if (!this.mapChoices().includes(x)) return false;
      this.floor += 1; this.x = x;
      this.stats.floors += 1;
      const node = this.nodeAt(this.floor, x);
      this._emit({ type: 'travel', floor: this.floor, x, node: node.type });
      this._enter(node.type);
      return true;
    }
    _enter(type) {
      this.room = type;
      if (type === 'fight') this._startCombat(this._nextEnemy('normal'), 'fight');
      else if (type === 'elite') this._startCombat(this._nextEnemy('elite'), 'elite');
      else if (type === 'boss') this._startCombat(this._nextEnemy('boss'), 'boss');
      else if (type === 'rest') { this.phase = 'rest'; }
      else if (type === 'shop') this._openShop();
      else if (type === 'chest') { this.phase = 'chest'; this.chest = { relic: this._randRelic(['common', 'uncommon']), gold: 20 + ri(this.rng, 20), opened: false }; }
      else if (type === 'event') this._openEvent();
    }
    _nextEnemy(kind) {
      const key = this.act + kind;
      if (!this._enemyBag[key] || !this._enemyBag[key].length) {
        const ids = Object.keys(ENEMIES).filter(id => ENEMIES[id].act === this.act && ENEMIES[id].kind === kind);
        this._enemyBag[key] = shuffle(this.rng, ids);
      }
      return this._enemyBag[key].pop();
    }

    // ── 전투 ──
    _startCombat(enemyId, kind) {
      const E = ENEMIES[enemyId];
      const mult = this.diff.hp * (this.act === 1 && kind === 'fight' && this.floor <= 1 ? 0.85 : 1);
      const hp = Math.round((E.hp[0] + ri(this.rng, E.hp[1] - E.hp[0] + 1)) * mult);
      const enemy = { id: enemyId, name: E.name, kind, hp, maxHp: hp, block: 0, status: Object.assign({}, E.start || {}), last: null, last2: null, turn: 0, intent: null };
      const draw = shuffle(this.rng, this.deck.map(c => ({ uid: this._uid++, id: c.id, up: c.up })));
      this.combat = { kind, enemy, hand: [], draw, discard: [], exhaust: [], powers: [], block: 0, energy: 0, status: {}, turn: 0, played: 0, attacksThisTurn: 0, won: false };
      this.phase = 'combat';
      this._emit({ type: 'combat', enemy: enemyId, kind });
      const c = this.combat;
      if (this.has('whetstone')) c.status.str = (c.status.str || 0) + 1;
      if (this.has('tiger') && (kind === 'elite' || kind === 'boss')) c.status.str = (c.status.str || 0) + 2;
      if (this.has('plate')) c.block += 10;
      if (this.has('poison')) this._applyBleed(5);
      this._chooseIntent();
      this._startTurn();
    }
    _chooseIntent() {
      const e = this.combat.enemy, E = ENEMIES[e.id];
      const mv = E.ai(e, this.rng, e.turn);
      e.move = mv;
      e.intent = Object.assign({ id: mv }, E.moves[mv]);
      if (e.intent.dmg) e.intent.dmg = Math.round(e.intent.dmg * this.diff.dmg);
    }
    // 적 의도의 실제 피해(한 번 맞을 때) — 화면 표시용
    intentDamage() {
      const c = this.combat; if (!c || !c.enemy.intent || !c.enemy.intent.dmg) return 0;
      return this._calcDmg(c.enemy.intent.dmg, c.enemy.status, c.status, 1, true);
    }
    _calcDmg(base, att, def, strMul, toPlayer) {
      let d = base + (att.str || 0) * (strMul || 1);
      if (att.weak) d = Math.floor(d * 0.75);
      if (def.vuln) d = Math.floor(d * 1.5);
      if (toPlayer && this.has('helmet')) d -= 1;
      return Math.max(0, d);
    }
    blockOf(s) { const c = this.combat; return Math.max(0, s.block + (c ? (c.status.dex || 0) : 0)); }
    dmgOf(s) {
      const c = this.combat; if (!c) return s.dmg;
      let base = s.dmg;
      if (s.special === 'chain') base += c.played * s.chainAdd;
      return this._calcDmg(base, c.status, c.enemy.status, s.strMul || 1, false);
    }
    // 손패 카드 한 장의 총 피해·총 방어(방패치기·굳히기·연타 반영) — 봇·화면용
    cardDamage(card) {
      const c = this.combat; if (!c) return 0;
      const s = cardStat(card.id, card.up);
      if (s.special === 'bash') return this._calcDmg(c.block + (s.block != null ? this.blockOf(s) : 0), c.status, c.enemy.status, 1, false);
      return s.dmg != null ? this.dmgOf(s) * s.hits : 0;
    }
    cardBlock(card) {
      const c = this.combat; if (!c) return 0;
      const s = cardStat(card.id, card.up);
      if (s.special === 'entrench') return c.block;
      return s.block != null ? this.blockOf(s) : 0;
    }
    cardCtx() { return this.combat ? { blockOf: s => this.blockOf(s), dmgOf: s => this.dmgOf(s) } : null; }
    _draw(n) {
      const c = this.combat;
      for (let i = 0; i < n; i++) {
        if (c.hand.length >= HAND_MAX) break;
        if (!c.draw.length) {
          if (!c.discard.length) break;
          c.draw = shuffle(this.rng, c.discard); c.discard = [];
          this._emit({ type: 'reshuffle' });
        }
        c.hand.push(c.draw.pop());
      }
    }
    _startTurn() {
      const c = this.combat;
      c.turn += 1; c.played = 0; c.attacksThisTurn = 0;
      if (!c.status.iron) c.block = 0;
      c.energy = this.maxEnergy + (c.turn === 1 && this.has('teapot') ? 1 : 0) + (c.status.mushin || 0);
      if (this.has('cursedBlade')) { this._lose(1); if (this.phase !== 'combat') return; }
      if (c.status.bleed) {
        const n = c.status.bleed; this.hp = Math.max(0, this.hp - n);
        this._emit({ type: 'bleed', who: 'player', n });
        c.status.bleed -= 1; if (!c.status.bleed) delete c.status.bleed;
        if (this.hp <= 0) { this._die(); return; }
      }
      if (c.status.meditate) c.status.str = (c.status.str || 0) + c.status.meditate;
      let n = HAND + (c.status.mushin || 0) + (c.turn === 1 && this.has('tatami') ? 2 : 0);
      this._draw(n);
      this._emit({ type: 'turn', turn: c.turn });
    }
    canPlay(i) {
      const c = this.combat; if (!c || this.phase !== 'combat') return false;
      const card = c.hand[i]; if (!card) return false;
      const s = cardStat(card.id, card.up);
      if (s.type === 'junk' || s.cost < 0) return false;
      return s.cost <= c.energy;
    }
    _applyBleed(n) {
      const e = this.combat.enemy;
      const add = n + (this.combat.status.venom || 0);
      e.status.bleed = (e.status.bleed || 0) + add;
      this._emit({ type: 'status', who: 'enemy', id: 'bleed', n: add });
    }
    _gainBlock(n, fromCard) {
      const c = this.combat;
      c.block += n;
      this._emit({ type: 'block', who: 'player', n });
      if (fromCard && c.status.counter) this._hitEnemyRaw(c.status.counter, 'counter');
    }
    _hitEnemyRaw(n, src) {
      const e = this.combat.enemy;
      const absorbed = Math.min(e.block, n); e.block -= absorbed;
      const dealt = n - absorbed; e.hp -= dealt;
      this._emit({ type: 'dmg', who: 'enemy', n: dealt, blocked: absorbed, src });
      return dealt;
    }
    _attackEnemy(s) {
      const c = this.combat, e = c.enemy;
      let killed = false;
      for (let h = 0; h < s.hits; h++) {
        const d = this.dmgOf(s);
        const dealt = this._hitEnemyRaw(d, s.id);
        if (dealt > 0 && this.has('kunai')) this._applyBleed(1);
        if (e.status.thorns) { this._takeRaw(e.status.thorns, 'thorns'); if (this.phase !== 'combat') return false; }
        if (e.hp <= 0) { killed = true; break; }
      }
      return killed;
    }
    play(i) {
      if (!this.canPlay(i)) return false;
      const c = this.combat, e = c.enemy;
      const card = c.hand.splice(i, 1)[0];
      const s = cardStat(card.id, card.up);
      c.energy -= s.cost;
      this._emit({ type: 'play', id: card.id, up: card.up, uid: card.uid });
      let killed = false;
      if (s.hpLoss) { this._lose(s.hpLoss); if (this.phase !== 'combat') return true; }
      if (s.energy) c.energy += s.energy;
      if (s.block != null) this._gainBlock(this.blockOf(s), true);
      if (s.special === 'entrench') this._gainBlock(c.block, true);
      if (s.special === 'bash') {
        const d = this._calcDmg(c.block, c.status, e.status, 1, false);
        this._hitEnemyRaw(d, s.id); killed = e.hp <= 0;
      }
      if (s.dmg != null) killed = this._attackEnemy(s) || killed;
      if (this.phase !== 'combat') return true;
      if (s.type === 'atk') {
        c.attacksThisTurn += 1;
        if (this.has('third') && c.attacksThisTurn % 3 === 0) { c.status.str = (c.status.str || 0) + 1; this._emit({ type: 'status', who: 'player', id: 'str', n: 1 }); }
      }
      if (e.hp > 0) {
        if (s.vuln) { e.status.vuln = (e.status.vuln || 0) + s.vuln; this._emit({ type: 'status', who: 'enemy', id: 'vuln', n: s.vuln }); }
        if (s.weak) { e.status.weak = (e.status.weak || 0) + s.weak; this._emit({ type: 'status', who: 'enemy', id: 'weak', n: s.weak }); }
        if (s.bleed) this._applyBleed(s.bleed);
        if (s.special === 'widen' && e.status.bleed) { const add = e.status.bleed; e.status.bleed += add; this._emit({ type: 'status', who: 'enemy', id: 'bleed', n: add }); }
      }
      if (s.str) { c.status.str = (c.status.str || 0) + s.str; this._emit({ type: 'status', who: 'player', id: 'str', n: s.str }); }
      if (s.special === 'surge' && c.status.str > 0) { const add = c.status.str; c.status.str += add; this._emit({ type: 'status', who: 'player', id: 'str', n: add }); }
      if (s.heal) this._heal(s.heal);
      if (s.power) { c.status[s.power.id] = (c.status[s.power.id] || 0) + s.power.n; this._emit({ type: 'status', who: 'player', id: s.power.id, n: s.power.n }); }
      if (s.draw) this._draw(s.draw);
      c.played += 1;
      if (s.type === 'power') c.powers.push(card);
      else if (s.exhaust) c.exhaust.push(card);
      else c.discard.push(card);
      if (killed && s.special === 'feed') { this.maxHp += s.feed; this.hp += s.feed; this._emit({ type: 'feed', n: s.feed }); }
      if (e.hp <= 0) this._winCombat();
      return true;
    }
    _takeRaw(n, src) {
      const c = this.combat;
      const absorbed = Math.min(c.block, n); c.block -= absorbed;
      const dealt = n - absorbed;
      this.hp = Math.max(0, this.hp - dealt);
      this._emit({ type: 'dmg', who: 'player', n: dealt, blocked: absorbed, src });
      if (this.hp <= 0) this._die();
      return dealt;
    }
    endTurn() {
      if (this.phase !== 'combat') return false;
      const c = this.combat, e = c.enemy;
      // 손패 버리기 (상처는 그대로 버림 더미로)
      c.discard.push(...c.hand); c.hand = [];
      if (this.has('shell') && c.block === 0) this._gainBlock(6, false);
      this._tickDown(c.status);
      this._emit({ type: 'endturn' });
      // ── 적 차례 ──
      e.block = 0;
      if (e.status.bleed) {
        const n = e.status.bleed; e.hp -= n;
        this._emit({ type: 'bleed', who: 'enemy', n });
        if (!c.status.deepCut) { e.status.bleed -= 1; if (!e.status.bleed) delete e.status.bleed; }
        if (e.hp <= 0) { this._winCombat(); return true; }
      }
      const it = e.intent;
      this._emit({ type: 'enemyMove', id: it.id, name: it.name });
      if (it.block) { e.block += it.block; this._emit({ type: 'block', who: 'enemy', n: it.block }); }
      if (it.heal) { const h = Math.min(it.heal, e.maxHp - e.hp); e.hp += h; this._emit({ type: 'heal', who: 'enemy', n: h }); }
      if (it.dmg) {
        const hits = it.hits || 1;
        for (let h = 0; h < hits; h++) {
          const d = this._calcDmg(it.dmg, e.status, c.status, 1, true);
          this._takeRaw(d, it.id);
          if (this.phase !== 'combat') return true;
          if (c.status.thorns) { this._hitEnemyRaw(c.status.thorns, 'thorns'); if (e.hp <= 0) { this._winCombat(); return true; } }
        }
      }
      if (it.str) { e.status.str = (e.status.str || 0) + it.str; this._emit({ type: 'status', who: 'enemy', id: 'str', n: it.str }); }
      if (it.thorns) { e.status.thorns = (e.status.thorns || 0) + it.thorns; this._emit({ type: 'status', who: 'enemy', id: 'thorns', n: it.thorns }); }
      if (it.pVuln) { c.status.vuln = (c.status.vuln || 0) + it.pVuln; this._emit({ type: 'status', who: 'player', id: 'vuln', n: it.pVuln }); }
      if (it.pWeak) { c.status.weak = (c.status.weak || 0) + it.pWeak; this._emit({ type: 'status', who: 'player', id: 'weak', n: it.pWeak }); }
      if (it.pBleed) { c.status.bleed = (c.status.bleed || 0) + it.pBleed; this._emit({ type: 'status', who: 'player', id: 'bleed', n: it.pBleed }); }
      if (it.junk) { c.discard.push({ uid: this._uid++, id: it.junk, up: false }); if (it.junk === 'doubt') this._junkThisCombat = true; this._emit({ type: 'junk', id: it.junk }); }
      if (e.status.grow) e.status.str = (e.status.str || 0) + e.status.grow;
      this._tickDown(e.status);
      e.last2 = e.last; e.last = it.id; e.turn += 1;
      this._chooseIntent();
      this._startTurn();
      return true;
    }
    _tickDown(st) {
      ['vuln', 'weak'].forEach(k => { if (st[k]) { st[k] -= 1; if (!st[k]) delete st[k]; } });
    }
    _winCombat() {
      const c = this.combat;
      if (!c || c.won) return;
      c.won = true;
      this.stats.kills += 1;
      if (c.kind === 'elite') this.stats.elites += 1;
      if (c.kind === 'boss') this.stats.bosses += 1;
      this._emit({ type: 'win', enemy: c.enemy.id, kind: c.kind });
      // 전투 중 섞인 번뇌는 덱에 남는다(저주). 상처는 사라진다.
      const doubts = [...c.hand, ...c.draw, ...c.discard, ...c.exhaust].filter(x => x.id === 'doubt').length;
      const had = this.deck.filter(x => x.id === 'doubt').length;
      for (let i = had; i < doubts; i++) this.deck.push({ id: 'doubt', up: false });
      if (this.has('charm')) this._heal(6);
      this.combat = null;
      if (c.kind === 'boss' && this.act >= ACTS) { this._finish(true); return; }
      this._makeReward(c.kind);
    }

    // ── 보상 ──
    _cardOffer(n, elite, forceRar) {
      const out = [];
      let guard = 0;
      while (out.length < n && guard++ < 100) {
        const rar = forceRar || this._rollRarity(elite);
        const id = this._randCard(cid => !['start', 'junk'].includes(CARDS[cid].rar) && !out.some(o => o.id === cid), rar);
        if (id && !out.some(o => o.id === id)) out.push({ id, up: this.act >= 2 && this.rng() < 0.12 * (this.act - 1) });
      }
      return out;
    }
    _makeReward(kind) {
      let gold = kind === 'boss' ? 95 + ri(this.rng, 10) : kind === 'elite' ? 30 + ri(this.rng, 11) : 12 + ri(this.rng, 9);
      if (this.has('coins')) gold = Math.floor(gold * 1.5);
      if (this.has('pact')) gold = 0;
      const n = this.has('fan') ? 2 : this.has('brush') ? 4 : 3;
      this.reward = {
        kind, gold, goldTaken: gold === 0,
        cards: this._cardOffer(n, kind !== 'fight', kind === 'boss' ? 'rare' : null), cardDone: false,
        relic: kind === 'elite' ? this._randRelic(['common', 'uncommon']) : null, relicTaken: false,
      };
      this.phase = 'reward';
    }
    takeGold() { if (this.phase !== 'reward' || this.reward.goldTaken) return false; this.gold += this.reward.gold; this.reward.goldTaken = true; return true; }
    takeCard(i) {
      if (this.phase !== 'reward' || this.reward.cardDone) return false;
      const c = this.reward.cards[i]; if (!c) return false;
      this.deck.push({ id: c.id, up: c.up }); this.reward.cardDone = true;
      this.stats.picked.push(c.id);
      this._emit({ type: 'addcard', id: c.id });
      return true;
    }
    skipCard() { if (this.phase !== 'reward' || this.reward.cardDone) return false; this.reward.cardDone = true; this.stats.skipped += 1; return true; }
    takeRelic() { if (this.phase !== 'reward' || !this.reward.relic || this.reward.relicTaken) return false; this._gainRelic(this.reward.relic); this.reward.relicTaken = true; return true; }
    // 보상 화면 떠나기(안 가진 금·가보는 자동으로 챙김)
    leave() {
      if (this.phase === 'reward') {
        this.takeGold(); this.takeRelic();
        if (!this.reward.cardDone) this.skipCard();
        const kind = this.reward.kind; this.reward = null;
        if (kind === 'boss') { this._bossRelics(); return true; }
        this.phase = 'map'; return true;
      }
      if (['shop', 'rest', 'chest', 'event'].includes(this.phase)) {
        if (this.phase === 'chest' && !this.chest.opened) this.openChest();
        this.shop = null; this.event = null; this.chest = null; this.phase = 'map'; return true;
      }
      return false;
    }
    _bossRelics() {
      const list = this.pool.relics.filter(k => RELICS[k].rar === 'boss' && !this.has(k));
      this.bossOffer = sampleN(this.rng, list, Math.min(3, list.length));
      this.phase = this.bossOffer.length ? 'bossRelic' : 'map';
      if (!this.bossOffer.length) this._nextAct();
    }
    pickBossRelic(i) {
      if (this.phase !== 'bossRelic') return false;
      if (i != null && i >= 0) { const k = this.bossOffer[i]; if (!k) return false; this._gainRelic(k); }
      this.bossOffer = null;
      this._nextAct();
      return true;
    }
    _nextAct() {
      this.act += 1;
      const missing = this.maxHp - this.hp;
      this._heal(Math.ceil(missing * this.diff.actHeal));
      this._newAct();
      this._emit({ type: 'act', act: this.act });
    }

    // ── 휴식 ──
    canRestHeal() { return this.phase === 'rest' && !this.has('seal'); }
    restHealAmount() { return Math.floor(this.maxHp * REST_HEAL) + (this.has('herbs') ? 15 : 0); }
    rest(kind) {
      if (this.phase !== 'rest') return false;
      if (kind === 'heal') { if (!this.canRestHeal()) return false; this._heal(this.restHealAmount()); this.phase = 'map'; return true; }
      if (kind === 'upgrade') { if (!this._upgradable().length) return false; this._pickCard('upgrade', 'map'); return true; }
      return false;
    }

    // ── 덱에서 카드 고르기(없애기·강화) ──
    _pickCard(purpose, after) {
      this.pick = { purpose, after: after || 'map', back: this.phase };
      this.phase = 'pickCard';
    }
    pickChoices() {
      if (this.phase !== 'pickCard') return [];
      return this.pick.purpose === 'upgrade' ? this._upgradable() : this.deck.map((c, i) => i);
    }
    pickCard(i) {
      if (this.phase !== 'pickCard' || !this.pickChoices().includes(i)) return false;
      const c = this.deck[i];
      if (this.pick.cost) this.gold -= this.pick.cost;
      if (this.pick.purpose === 'upgrade') { c.up = true; this._emit({ type: 'upgrade', id: c.id }); }
      else { this.deck.splice(i, 1); this._emit({ type: 'remove', id: c.id }); }
      const p = this.pick; this.pick = null;
      this.phase = p.after === 'back' ? p.back : 'map';
      if (this.phase === 'event') { this.event = null; this.phase = 'map'; }
      return true;
    }
    cancelPick() {
      if (this.phase !== 'pickCard') return false;
      const p = this.pick; this.pick = null;
      this.phase = p.back === 'event' ? 'map' : p.back;
      if (p.purpose === 'remove' && p.back === 'shop' && this.shop) { this.gold += this.shop.removePrice; this.removeCount -= 1; this.shop.removed = false; this.shop.removePrice = REMOVE_BASE + REMOVE_STEP * this.removeCount; }
      return true;
    }

    // ── 상점 ──
    _openShop() {
      const cards = this._cardOffer(5, false).map((c, i) => {
        const base = { common: 50, uncommon: 75, rare: 140 }[CARDS[c.id].rar] || 60;
        return { id: c.id, up: c.up, price: Math.round(base * (0.9 + this.rng() * 0.2)), sold: false, sale: i === 0 };
      });
      if (cards[0]) cards[0].price = Math.floor(cards[0].price / 2);
      const relics = [];
      for (let i = 0; i < 2; i++) {
        const k = this._randRelic(['common', 'uncommon']);
        if (k && !relics.some(x => x.id === k)) relics.push({ id: k, price: (RELICS[k].rar === 'uncommon' ? 190 : 150) + ri(this.rng, 20), sold: false });
      }
      this.shop = { cards, relics, removePrice: REMOVE_BASE + REMOVE_STEP * this.removeCount, removed: false, healPrice: 40, healed: false };
      this.phase = 'shop';
    }
    buyCard(i) {
      const it = this.shop && this.shop.cards[i];
      if (this.phase !== 'shop' || !it || it.sold || this.gold < it.price) return false;
      this.gold -= it.price; it.sold = true; this.deck.push({ id: it.id, up: it.up }); this.stats.picked.push(it.id);
      this._emit({ type: 'addcard', id: it.id });
      return true;
    }
    buyRelic(i) {
      const it = this.shop && this.shop.relics[i];
      if (this.phase !== 'shop' || !it || it.sold || this.gold < it.price) return false;
      this.gold -= it.price; it.sold = true; this._gainRelic(it.id);
      return true;
    }
    buyRemove() {
      if (this.phase !== 'shop' || this.shop.removed || this.gold < this.shop.removePrice || this.deck.length <= 1) return false;
      this.gold -= this.shop.removePrice; this.shop.removed = true; this.removeCount += 1;
      this._pickCard('remove', 'back');
      return true;
    }
    buyHeal() {
      if (this.phase !== 'shop' || this.shop.healed || this.gold < this.shop.healPrice || this.hp >= this.maxHp) return false;
      this.gold -= this.shop.healPrice; this.shop.healed = true; this._heal(Math.floor(this.maxHp * 0.25));
      return true;
    }

    // ── 보물 ──
    openChest() {
      if (this.phase !== 'chest' || this.chest.opened) return false;
      this.chest.opened = true;
      this.gold += this.chest.gold;
      this._gainRelic(this.chest.relic);
      return true;
    }

    // ── 사건 ──
    _openEvent() {
      let ids = Object.keys(EVENTS).filter(k => !this._seenEvents.includes(k));
      if (!ids.length) { this._seenEvents = []; ids = Object.keys(EVENTS); }
      const id = pickOne(this.rng, ids);
      this._seenEvents.push(id);
      const E = EVENTS[id];
      this.event = { id, title: E.title, text: E.text, options: E.opts.map(o => ({ label: o.label, ok: !o.need || o.need(this) })) };
      this.phase = 'event';
    }
    chooseEvent(i) {
      if (this.phase !== 'event') return false;
      const E = EVENTS[this.event.id], o = E.opts[i];
      if (!o || (o.need && !o.need(this))) return false;
      this.phase = 'eventDone';
      o.act(this);
      if (this.phase === 'eventDone') { this.event = null; this.phase = 'map'; }
      else if (this.phase === 'pickCard') this.pick.back = 'event';
      return true;
    }
    _cardChoice(rar) {
      this.reward = { kind: 'event', gold: 0, goldTaken: true, cards: this._cardOffer(3, true, rar), cardDone: false, relic: null, relicTaken: false };
      this.phase = 'reward';
    }

    // ── 화면용 요약 ──
    deckCount() { return this.deck.length; }
    tagCounts() {
      const t = {};
      this.deck.forEach(c => { const g = CARDS[c.id].tag; if (g) t[g] = (t[g] || 0) + 1; });
      this.relics.forEach(k => { const g = RELICS[k].tag; if (g) t[g] = (t[g] || 0) + 1; });
      return t;
    }
  }

  return {
    Run, CARDS, RELICS, ENEMIES, EVENTS, STATUS, TAGS, TYPE_NAME, RAR_NAME, NODE_NAME, DIFFS,
    START_HP, START_GOLD, ENERGY, HAND, ACTS, ROWS, LANES, REST_HEAL,
    STARTER_CARDS, STARTER_RELICS, UNLOCK_ORDER, poolFor, fullPool, unlockGain,
    cardStat, cardText, genMap, rng32, shuffle,
  };
});
