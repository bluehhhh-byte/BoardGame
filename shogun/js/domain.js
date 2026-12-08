/* #24 쇼군 — 영지 모드 엔진(v5 · 영지 로그라이크). 일반 판·원정(engine.js)과 완전히 따로 돈다. UMD: 전역 DomainEngine
 *
 * 한 줄 요약: 작은 영지(3곳)에서 시작해 계절마다 「공물 문턱(위세)」을 넘기며 버틴다. 넘길 때마다 보상 3개 중 1개 —
 *   🃏 비책 카드(규칙을 바꾸는 패시브, 다시 고르면 레벨업) · 👤 가신(구니에 배치, 그 구니에 능력) · 🗾 새 구니(영지 확장).
 *   문턱을 못 넘기면 판 끝, 9계절(3년)을 버티면 클리어.
 *  - 계절마다: 사건 1장 · 장인 패(싸게 지을 줄기) · 적 가문의 침공 예고(세기·노리는 후보 구니)
 *  - 군령: 구니마다 1장, 4장까지(개발 2 · 징병 1 · 이동 1). 펼치는 순서는 늘 개발 → 징병 → 이동 → 침공.
 *  - 침공에 뚫리면 그 구니 성이 한 층 무너지고 금 2를 약탈당한다(위세가 줄어 문턱이 위험해진다).
 * 규칙 숫자는 아래 상수에 모아 두었다(측정으로 고친다 — tests/shogun-domain-eval.mjs).
 */
(function (root) {
  'use strict';

  // ---------- 상수 ----------
  const TERRAIN = {
    rice: { name: '논', icon: '🌾', lines: ['farm', 'fort'] },
    mount: { name: '산', icon: '⛰', lines: ['barracks', 'fort'] },
    sea: { name: '바다', icon: '🌊', lines: ['market', 'barracks'] },
    town: { name: '마을', icon: '🏘', lines: ['farm', 'market'] },
  };
  const TERRAIN_IDS = Object.keys(TERRAIN);
  const LINES = {
    farm: { name: '농', icon: '🌾', steps: ['논밭', '창고', '곳간'], text: '계절마다 금 +층수' },
    barracks: { name: '병', icon: '🪖', steps: ['훈련장', '병영', '무가 저택'], text: '징병 때 병력 +층수 · 3층 방어 +1' },
    market: { name: '상', icon: '💰', steps: ['시장', '상단', '항구'], text: '계절마다 금 +1/+1/+2' },
    fort: { name: '성', icon: '🏯', steps: ['망루', '성채', '천수각'], text: '이 구니 방어 +층수' },
  };
  const LINE_IDS = Object.keys(LINES);
  const COST = [2, 3, 4]; // 0→1, 1→2, 2→3층 개발 금
  const NO_ARTISAN = 2; // 장인 패 없이 지으면 금 +2
  const LOOT = 1; // 침공을 막으면 전리품 금 +1(계절당 한 번)
  const CRAFT_PTS = 1; // 장인 패로 지은 개발은 「명품」 +1위세(무너져도 남음)
  const ARTISANS = 3; // 계절마다 펼치는 장인 패 수
  const MARKET_GOLD = [0, 1, 1, 2];
  const FARM_GOLD = 1;
  const BASE_INC = 3; // 영지 연공: 계절마다 자동으로 들어오는 금
  const LV_PTS = [0, 1, 4, 8]; // 구니 한 곳의 성 층수 위세
  const VARIETY = [0, 0, 2, 4, 7]; // 1층 이상인 줄기 가짓수 위세
  const ALL_DEV = 4; // 모든 구니가 1층 이상
  const SEASONS = 9, START_GOLD = 5, MAX_ORDERS = 4, GRAY = 2, TROOP_CAP = 8;
  const REGION = 8, START_OWNED = 3, START_TROOPS = 2; // 지역 8곳 중 3곳을 갖고 시작
  const LIMIT = { recruit: 1, march: 1, build: 2 };
  const KINDS = ['build', 'recruit', 'march', 'raid']; // 펼치는 순서(고정)
  const KIND_NAME = { recruit: '징병', march: '이동', build: '개발', raid: '침공' };
  const RECRUIT_BASE = 2, HOME_DEF = 1;
  const PLUNDER = 2;
  const UPKEEP_PER = 4; // 해 끝 군량: 병력 4명마다 금 1(올림)
  // 압박 강도: base = 첫 침공 세기, waves[계절] = 그 계절 침공하는 적 가문 수
  const DIFFS = {
    2: { name: '보통', base: 2, ramp: 0, waves: [0, 1, 1, 2, 1, 2, 2, 2, 2], quota: 1 },
    3: { name: '강', base: 2, ramp: 1, waves: [0, 1, 2, 2, 2, 2, 2, 2, 2], quota: 1.1 },
  };
  // 공물 문턱: 계절 끝 위세가 이 값 이상이어야 살아남는다(보통 기준, 강은 ×quota)
  const QUOTA = [2, 7, 13, 19, 26, 34, 42, 51, 60];
  const TROOP_SEASON = 2; // 징병·이동·침공은 이 계절부터
  const OFFER_N = 3, REROLL_BASE = 1, MAX_BOONS = 6;
  const EVENTS = [
    { id: 'harvest', name: '풍년', text: '이번 계절 수입 금 +2' },
    { id: 'famine', name: '흉년', text: '이번 계절 수입 금 −2' },
    { id: 'rain', name: '장마', text: '이동 군령을 놓을 수 없음' },
    { id: 'merchant', name: '상인 행렬', text: '금 +1' },
    { id: 'plague', name: '역병', text: '병력 4명 이상인 구니마다 −1' },
    { id: 'ronin', name: '떠도는 무사', text: '징병 +1명' },
    { id: 'mist', name: '짙은 안개', text: '안개 탑에 회색 큐브 +2 (전투 운이 커짐)' },
    { id: 'guild', name: '목수 조합', text: '개발 금 −1' },
    { id: 'wako', name: '왜구', text: '바다 구니 하나에 왜구가 쳐들어옴' },
  ];
  const CLANS = [
    { name: '오다', face: 'oda', color: '#5a5a5a' }, { name: '우에스기', face: 'uesugi', color: '#2e7f6f' }, { name: '모리', face: 'mori', color: '#b4452e' },
    { name: '시마즈', face: 'shimazu', color: '#a8802e' }, { name: '다케다', face: 'takeda', color: '#7a4a7e' }, { name: '도쿠가와', face: 'tokugawa', color: '#2f5d8c' },
  ];

  // ---------- 성장: 비책 카드 · 가신 · 새 구니 특수 건물 ----------
  // tag = 시너지 묶음(화면에서 같은 색 테두리). t(L) = 레벨 L일 때 설명
  const BOONS = {
    harvest: { name: '풍년제', icon: '🌾', tag: 'farm', t: (L) => `🌾농 구니마다 계절 수입 +${L}` },
    guild: { name: '상인 조합', icon: '💰', tag: 'market', t: (L) => `💰상 구니마다 계절 수입 +${L}` },
    stone: { name: '돌담', icon: '🧱', tag: 'fort', t: (L) => `🏯성 구니 방어 +${L}` },
    ironwall: { name: '철벽 가문', icon: '🛡', tag: 'fort', t: (L) => `침공을 막을 때마다 위세 +${L}` },
    counter: { name: '역습', icon: '⚔', tag: 'war', t: (L) => `침공을 막을 때마다 금 +${2 * L}` },
    drill: { name: '무사 수련', icon: '🪖', tag: 'war', t: (L) => `징병 병력 +${L}` },
    artisan: { name: '장인 마을', icon: '🔨', tag: 'craft', t: (L) => `장인 패 +${L}장` },
    master: { name: '명장', icon: '✦', tag: 'craft', t: (L) => `명품 하나마다 위세 +${L} 더` },
    balance: { name: '조화', icon: '☯', tag: 'wide', t: (L) => `줄기 2가지 이상이면 위세 +${2 * L}` },
    shrine: { name: '사찰 시주', icon: '⛩', tag: 'wide', t: (L) => `계절 끝마다 위세가 영구히 +${L}씩 쌓임` },
    roots: { name: '깊은 뿌리', icon: '🌳', tag: 'deep', t: (L) => `3층 구니마다 위세 +${2 * L}` },
    tenshu: { name: '축성술', icon: '🏗', tag: 'deep', t: (L) => `2·3층 개발 금 −${L}` },
    scout: { name: '척후', icon: '👁', tag: 'war', t: (L) => (L === 1 ? '침공이 노리는 구니를 미리 앎' : `침공 대상을 미리 알고 세기 −${L - 1}`) },
    ration: { name: '둔전', icon: '🍙', tag: 'war', t: (L) => `군량: 병력 ${UPKEEP_PER + 2 * L}명마다 금 1` },
    interest: { name: '곳간 이자', icon: '🏦', tag: 'gold', t: (L) => `계절 끝 남은 금 4마다 +${L} (최대 +${3 * L})` },
    strategist: { name: '군사의 책략', icon: '📜', tag: 'gold', t: (L) => ['개발 군령 +1장', '개발 +1장 · 군령 +1장', '개발 +1 · 군령 +1 · 징병 +1장'][L - 1] },
  };
  const RETAINERS = {
    castellan: { name: '성대', icon: '🏯', tag: 'fort', t: (L) => `이 구니 방어 +${L + 1}` },
    merchant: { name: '거상', icon: '💰', tag: 'gold', t: (L) => `이 구니 계절 수입 +${L + 1}` },
    ninja: { name: '닌자', icon: '🥷', tag: 'war', t: (L) => `이 구니를 치는 침공 세기 −${L}` },
    smith: { name: '목수 두령', icon: '🔨', tag: 'craft', t: (L) => `이 구니 개발 금 −${L}` },
    spear: { name: '창술 사범', icon: '🗡', tag: 'war', t: (L) => `계절마다 이 구니 병력 +${L + 1}` },
    tea: { name: '다인', icon: '🍵', tag: 'deep', t: (L) => `이 구니 성 층수 × ${L} 위세` },
    monk: { name: '승병 대장', icon: '📿', tag: 'fort', t: (L) => (L === 1 ? '이 구니가 뚫려도 성이 안 무너짐' : `뚫려도 안 무너짐 · 방어 +${L - 1}`) },
  };
  const SPECIALS = {
    goldmine: { name: '금광', icon: '⛏', t: '계절 수입 +2' },
    shrine: { name: '신사', icon: '⛩', t: '위세 +3' },
    gate: { name: '관문', icon: '🚧', t: '방어 +2' },
  };
  // 도감: 처음부터 열린 것과 판을 거듭하며 열리는 순서
  const STARTER = { boons: ['harvest', 'guild', 'stone', 'counter', 'drill', 'artisan', 'balance', 'shrine'], rets: ['castellan', 'merchant', 'ninja'] };
  const UNLOCK_ORDER = ['ironwall', 'r:smith', 'master', 'roots', 'r:spear', 'tenshu', 'scout', 'r:tea', 'ration', 'r:monk', 'interest', 'strategist'];
  const fullPool = () => ({ boons: Object.keys(BOONS), rets: Object.keys(RETAINERS) });
  // 도감 해제 수 → 후보 풀
  function poolFor(unlocked) {
    const p = { boons: STARTER.boons.slice(), rets: STARTER.rets.slice() };
    for (const id of UNLOCK_ORDER.slice(0, unlocked)) { if (id.startsWith('r:')) p.rets.push(id.slice(2)); else p.boons.push(id); }
    return p;
  }
  // 한 판이 끝나면 몇 개가 새로 열리나(넘긴 계절이 많을수록)
  const unlockGain = (seasonsPassed, clear) => 1 + Math.floor(seasonsPassed / 3) + (clear ? 1 : 0);

  // 원정과 같은 지도(map-data.js).
  const MAP = (typeof module !== 'undefined' && module.exports) ? require('./map-data.js') : root.DaimyoMap;
  const MNB = MAP.TERR.map((_, i) => MAP.ROADS.filter((r) => r.includes(i)).map((r) => (r[0] === i ? r[1] : r[0])));

  // 지역 모양: 씨앗 구니에서 이웃을 붙여 가며 N곳(뭉친 모양). 앞쪽 구니가 씨앗 가까이 → 처음 가진 땅.
  function shape(n, rand) {
    for (let tries = 0; tries < 50; tries++) {
      const seed = Math.floor(rand() * MAP.TERR.length);
      const set = [seed];
      while (set.length < n) {
        const cand = [...new Set(set.flatMap((i) => MNB[i]))].filter((j) => !set.includes(j));
        if (!cand.length) break;
        let best = [], bv = -1;
        for (const j of cand) { const v = MNB[j].filter((k) => set.includes(k)).length; if (v > bv) { bv = v; best = [j]; } else if (v === bv) best.push(j); }
        set.push(best[Math.floor(rand() * best.length)]);
      }
      if (set.length < n) continue;
      const nb = set.map((m) => MNB[m].map((k) => set.indexOf(k)).filter((k) => k >= 0));
      const outside = set.map((m) => MNB[m].filter((k) => !set.includes(k)));
      const cx = set.reduce((a, m) => a + MAP.TERR[m].x, 0) / n;
      const border = set.map((_, i) => i).filter((i) => outside[i].length);
      let west = border.filter((i) => MAP.TERR[set[i]].x < cx), east = border.filter((i) => MAP.TERR[set[i]].x >= cx);
      if (!west.length || !east.length) {
        const srt = border.slice().sort((a, b) => MAP.TERR[set[a]].x - MAP.TERR[set[b]].x), h = Math.ceil(srt.length / 2);
        west = srt.slice(0, h); east = srt.slice(h);
      }
      if (!west.length || !east.length) continue;
      const camp = (side, dir) => { const o = [...new Set(side.flatMap((i) => outside[i]))]; return o.sort((a, b) => dir * (MAP.TERR[a].x - MAP.TERR[b].x))[0]; };
      return { provs: set, nb, west, east, border, camp: [camp(west, 1), camp(east, -1)] };
    }
    throw new Error('영지를 만들 수 없음');
  }

  class DomainGame {
    constructor(opts = {}) {
      this._rng = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
      this.diff = opts.diff === undefined ? 2 : opts.diff;
      if (!DIFFS[this.diff]) throw new Error('압박 강도는 2(보통)·3(강)');
      this.quotas = opts.quotas ? opts.quotas.slice() : QUOTA.slice();
      this.pool = opts.pool ? { boons: opts.pool.boons.slice(), rets: opts.pool.rets.slice() } : fullPool();
      this.n = REGION;
      const sh = shape(this.n, () => this._rand());
      this.provs = sh.provs; this.nb = sh.nb; this.camp = sh.camp;
      // 지형: 네 가지가 한 번씩은 나오게 섞고, 처음 가진 3곳은 서로 다른 지형 2가지 이상
      for (let k = 0; k < 20; k++) {
        const ter = TERRAIN_IDS.slice();
        while (ter.length < this.n) ter.push(TERRAIN_IDS[this._int(TERRAIN_IDS.length)]);
        this.terrain = this._shuffle(ter).slice(0, this.n);
        if (new Set(this.terrain.slice(0, START_OWNED)).size >= 2) break;
      }
      this.names = this.provs.map((m) => MAP.TERR[m].name);
      this.owned = this.provs.map((_, i) => i < START_OWNED);
      this.special = Array(this.n).fill(null);
      const cl = this._shuffle([0, 1, 2, 3, 4, 5]);
      this.me = opts.clan === undefined ? cl[0] : opts.clan;
      const rest = cl.filter((c) => c !== this.me);
      this.rivals = [rest[0], rest[1]];
      this.line = Array(this.n).fill(null);
      this.lv = Array(this.n).fill(0);
      this.troops = this.provs.map((_, i) => (i < START_OWNED ? START_TROOPS : 0));
      this.gold = START_GOLD;
      this.well = Array(GRAY).fill('g');
      this.repels = 0; this.lost = 0; this.plundered = 0; this.craft = 0;
      this.repelPts = 0; this.shrinePts = 0;
      this.crafted = Array(this.n).fill(0);
      this.boons = {}; // id → 레벨
      this.retainers = []; // [{id, lv, prov}]
      this.offers = []; this.rerollCost = REROLL_BASE; this.picks = [];
      this.events = this._shuffle(EVENTS.map((e) => e.id));
      const calm = ['harvest', 'merchant', 'guild', 'famine'], k0 = this.events.findIndex((id) => calm.includes(id));
      [this.events[0], this.events[k0]] = [this.events[k0], this.events[0]];
      this.season = 0; this.phase = 'plan'; this.log = [];
      this.history = []; this.raidHistory = [];
      this._startSeason();
    }

    // ---------- 난수(결정적) ----------
    _rand() { let t = (this._rng = (this._rng + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    _int(k) { return Math.floor(this._rand() * k); }
    _shuffle(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = this._int(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; }

    clone() {
      const g = Object.create(DomainGame.prototype);
      for (const k of Object.keys(this)) { const v = this[k]; g[k] = Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? (Array.isArray(x) ? x.slice() : { ...x }) : x)) : v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v; }
      return g;
    }

    // ---------- 조회 ----------
    get event() { return EVENTS.find((e) => e.id === this.events[this.season - 1]) || null; }
    get year() { return Math.floor((this.season - 1) / 3) + 1; }
    get seasonName() { return ['봄', '여름', '가을'][(this.season - 1) % 3]; }
    clanName(c) { return CLANS[c].name; }
    clanFace(c) { return CLANS[c].face; }
    clanColor(c) { return c < 0 ? '#3d6f8f' : CLANS[c].color; }
    mine() { return this.owned.map((o, i) => (o ? i : -1)).filter((i) => i >= 0); }
    B(id) { return this.boons[id] || 0; }
    retAt(i) { return this.retainers.find((r) => r.prov === i) || null; }
    RL(i, id) { const r = this.retAt(i); return r && r.id === id ? r.lv : 0; }
    quotaAt(s) { return Math.round(this.quotas[s - 1] * DIFFS[this.diff].quota); }
    get quota() { return this.quotaAt(this.season); }
    unlocked(kind) { return !(kind === 'recruit' || kind === 'march') || this.season >= TROOP_SEASON; }
    maxOrders() { return MAX_ORDERS + (this.B('strategist') >= 2 ? 1 : 0); }
    limit(kind) {
      if (!this.unlocked(kind)) return 0;
      if (kind === 'march' && this.event && this.event.id === 'rain') return 0;
      const sL = this.B('strategist');
      return LIMIT[kind] + (kind === 'build' && sL >= 1 ? 1 : 0) + (kind === 'recruit' && sL >= 3 ? 1 : 0);
    }
    canLines(i) { return this.line[i] ? [this.line[i]] : TERRAIN[this.terrain[i]].lines; }
    buildCost(i, line) {
      if (!this.owned[i] || this.lv[i] >= 3) return null;
      const L = line || this.line[i];
      if (!L || !this.canLines(i).includes(L)) return null;
      let c = COST[this.lv[i]];
      if (!this.artisans.includes(L)) c += NO_ARTISAN;
      if (this.event && this.event.id === 'guild') c -= 1;
      if (this.lv[i] >= 1) c -= this.B('tenshu');
      c -= this.RL(i, 'smith');
      return Math.max(1, c);
    }
    recruitN(i) {
      let k = RECRUIT_BASE + (this.line[i] === 'barracks' ? this.lv[i] : 0) + this.B('drill');
      if (this.event && this.event.id === 'ronin') k += 1;
      return k;
    }
    defBonus(i) {
      const monk = this.RL(i, 'monk');
      return HOME_DEF + (this.line[i] === 'fort' ? this.lv[i] + (this.lv[i] > 0 ? this.B('stone') : 0) : 0) + (this.line[i] === 'barracks' && this.lv[i] >= 3 ? 1 : 0) +
        (this.RL(i, 'castellan') ? this.RL(i, 'castellan') + 1 : 0) + (monk > 1 ? monk - 1 : 0) + (this.special[i] === 'gate' ? 2 : 0);
    }
    provIncome(i) {
      if (!this.owned[i]) return 0;
      const L = this.line[i], lv = this.lv[i];
      let g = L === 'farm' ? FARM_GOLD * lv + (lv > 0 ? this.B('harvest') : 0) : L === 'market' ? MARKET_GOLD[lv] + (lv > 0 ? this.B('guild') : 0) : 0;
      g += (this.RL(i, 'merchant') ? this.RL(i, 'merchant') + 1 : 0) + (this.special[i] === 'goldmine' ? 2 : 0);
      return g;
    }
    income() {
      let g = BASE_INC; for (let i = 0; i < this.n; i++) g += this.provIncome(i);
      if (this.event) { if (this.event.id === 'harvest') g += 2; if (this.event.id === 'famine') g -= 2; }
      return Math.max(0, g);
    }
    // 이 구니를 치는 침공의 실제 세기(닌자가 줄임)
    raidS(rd, i) { return Math.max(1, rd.S - this.RL(i, 'ninja')); }
    needTroops(i, S, p = 0.7) { for (let m = 0; m <= TROOP_CAP; m++) if (this.holdOdds(i, S, m) >= p) return m; return null; }
    upkeep() { return Math.ceil(this.troops.reduce((a, b) => a + b, 0) / (UPKEEP_PER + 2 * this.B('ration'))); }
    score() {
      const O = this.mine();
      const dev = O.reduce((a, i) => a + LV_PTS[this.lv[i]], 0);
      const kinds = new Set(O.filter((i) => this.line[i] && this.lv[i] > 0).map((i) => this.line[i])).size;
      const variety = VARIETY[kinds] + (kinds >= 2 ? 2 * this.B('balance') : 0);
      const allDev = O.every((i) => this.lv[i] > 0) ? ALL_DEV : 0;
      const craft = this.craft * (CRAFT_PTS + this.B('master'));
      const repel = this.repelPts;
      const deep = O.filter((i) => this.lv[i] === 3).length * 2 * this.B('roots') + this.retainers.reduce((a, r) => a + (r.id === 'tea' ? r.lv * this.lv[r.prov] : 0), 0);
      const bonus = this.shrinePts + O.filter((i) => this.special[i] === 'shrine').length * 3;
      return { dev, variety, kinds, allDev, craft, repel, deep, bonus, total: dev + variety + allDev + craft + repel + deep + bonus };
    }
    // 이 구니가 세기 S 침공을 막을 확률(지금 탑 상태 기준, 다변량 초기하)
    holdOdds(i, S, troops) {
      const m = troops === undefined ? this.troops[i] : troops;
      const x = this.well.filter((c) => c === 'me').length + m, y = this.well.filter((c) => c === 'r').length + S;
      const z = this.well.length + m + S - x - y, K = m + S, b = this.defBonus(i);
      const C = (nn, kk) => { if (kk < 0 || kk > nn) return 0; let r = 1; for (let q = 1; q <= kk; q++) r = (r * (nn - kk + q)) / q; return r; };
      const tot = C(x + y + z, K); let hold = 0;
      for (let a = 0; a <= Math.min(y, K); a++) for (let d = 0; d <= Math.min(x, K - a); d++) {
        const w = C(y, a) * C(x, d) * C(z, K - a - d);
        if (w && !(a > d + b)) hold += w / tot;
      }
      return hold;
    }

    // ---------- 계절 시작 ----------
    _startSeason() {
      this.season++;
      this._looted = false;
      const ev = this.event;
      this.artisans = Array.from({ length: ARTISANS + this.B('artisan') }, () => LINE_IDS[this._int(LINE_IDS.length)]);
      if (ev && ev.id === 'mist') for (let k = 0; k < 2; k++) this.well.push('g');
      if (ev && ev.id === 'merchant') this.gold += 1;
      if (ev && ev.id === 'plague') this.troops = this.troops.map((t) => (t >= 4 ? t - 1 : t));
      for (const r of this.retainers) if (r.id === 'spear' && this.owned[r.prov]) this.troops[r.prov] = Math.min(TROOP_CAP, this.troops[r.prov] + r.lv + 1);
      // 침공 예고: 적 가문은 제 진지에서 가까운 내 구니 2곳 중 한 곳을 몰래 고른다
      const D = DIFFS[this.diff], waves = D.waves[this.season - 1];
      const sc = this.B('scout'), cut = Math.max(0, sc - 1);
      const strength = Math.max(1, D.base + Math.floor((this.season - 1 + D.ramp) / 3) - cut);
      const who = waves >= 2 ? [0, 1] : waves === 1 ? [this._int(2)] : [];
      const O = this.mine();
      this.raids = who.map((r) => {
        const c = MAP.TERR[this.camp[r]];
        const near = O.slice().sort((a, b) => { const A = MAP.TERR[this.provs[a]], Bq = MAP.TERR[this.provs[b]]; return Math.hypot(A.x - c.x, A.y - c.y) - Math.hypot(Bq.x - c.x, Bq.y - c.y); });
        const cand = near.slice(0, 2);
        const target = this._raidTarget(cand);
        return { rival: r, clan: this.rivals[r], cand: sc ? [target] : cand, target, S: strength, base: strength };
      });
      if (ev && ev.id === 'wako') {
        const seaP = O.filter((i) => this.terrain[i] === 'sea');
        if (seaP.length) { const t = seaP[this._int(seaP.length)], S = Math.max(1, 2 + Math.floor(this.season / 2) - cut); this.raids.push({ rival: -1, clan: -1, cand: [t], target: t, S, base: S, wako: true }); }
      }
      this.orders = [];
      this.phase = 'plan';
    }
    _raidTarget(cand) {
      let best = cand[0], bv = -1;
      for (const i of cand) { const v = (LV_PTS[this.lv[i]] + 1) / (this.troops[i] + this.defBonus(i) + 1) + this._rand() * 0.6; if (v > bv) { bv = v; best = i; } }
      return best;
    }
    // ---------- 군령 ----------
    validate(orders) {
      if (orders.length > this.maxOrders()) return '군령은 ' + this.maxOrders() + '장까지';
      const used = {}, provs = new Set();
      for (const o of orders) {
        if (!KIND_NAME[o.kind] || o.kind === 'raid') return '모르는 군령';
        if (!(o.prov >= 0 && o.prov < this.n) || !this.owned[o.prov]) return '내 구니가 아님';
        if (provs.has(o.prov)) return '구니마다 군령 1장';
        provs.add(o.prov);
        used[o.kind] = (used[o.kind] || 0) + 1;
        if (used[o.kind] > this.limit(o.kind)) return KIND_NAME[o.kind] + ' 한도 초과';
        if (o.kind === 'march' && (!this.nb[o.prov].includes(o.to) || !this.owned[o.to])) return '이웃한 내 구니로만 이동';
        if (o.kind === 'build') { const L = o.line || this.line[o.prov]; if (!L || !this.canLines(o.prov).includes(L)) return '이 구니에 지을 수 없는 줄기'; }
      }
      return null;
    }
    plan(orders) {
      if (this.phase !== 'plan') throw new Error('군령 단계가 아님');
      const err = this.validate(orders); if (err) throw new Error(err);
      this.orders = orders.map((o) => ({ ...o }));
      this.phase = 'resolve';
    }
    resolve() {
      if (this.phase !== 'resolve') throw new Error('펼칠 단계가 아님');
      const ev = [];
      this.history.push(this.orders.map((o) => ({ kind: o.kind, prov: o.prov, to: o.to, line: o.kind === 'build' ? (o.line || this.line[o.prov]) : null, terrain: this.terrain[o.prov] })));
      this.raidHistory.push(this.raids.map((r) => r.cand.slice()));
      for (const kind of KINDS) {
        ev.push({ type: 'slot', kind });
        if (kind === 'raid') { for (const rd of this.raids) this._raid(rd, ev); continue; }
        for (const o of this.orders.filter((x) => x.kind === kind)) {
          const i = o.prov;
          if (kind === 'recruit') { const k = Math.min(this.recruitN(i), TROOP_CAP - this.troops[i]); this.troops[i] += k; ev.push({ type: 'recruit', prov: i, n: k }); }
          else if (kind === 'march') { const k = Math.min(this.troops[i], TROOP_CAP - this.troops[o.to]); this.troops[i] -= k; this.troops[o.to] += k; ev.push({ type: 'march', prov: i, to: o.to, n: k }); }
          else if (kind === 'build') {
            const L = o.line || this.line[i], c = this.buildCost(i, L);
            if (c === null || this.gold < c) { ev.push({ type: 'cancel', prov: i, kind, need: c }); continue; }
            this.gold -= c; this.line[i] = L; this.lv[i]++;
            const ai = this.artisans.indexOf(L), craft = ai >= 0;
            if (craft) { this.artisans.splice(ai, 1); this.craft++; this.crafted[i]++; }
            ev.push({ type: 'build', prov: i, line: L, lv: this.lv[i], cost: c, craft });
          }
        }
      }
      const inc = this.income();
      if (inc) { this.gold += inc; ev.push({ type: 'income', gold: inc }); }
      if (this.season % 3 === 0) {
        const up = this.upkeep();
        const pay = Math.min(up, this.gold); this.gold -= pay;
        let short = (up - pay) * 2, cut = 0;
        while (short > 0 && this.troops.some((t) => t > 0)) { const j = this.troops.indexOf(Math.max(...this.troops)); this.troops[j]--; short--; cut++; }
        ev.push({ type: 'upkeep', gold: pay, need: up, cut });
      }
      const sh = this.B('shrine'); if (sh) { this.shrinePts += sh; ev.push({ type: 'boon', id: 'shrine', pts: sh }); }
      const it = this.B('interest'); if (it) { const k = Math.min(3 * it, Math.floor(this.gold / 4) * it); if (k) { this.gold += k; ev.push({ type: 'boon', id: 'interest', gold: k }); } }
      this.log.push(ev);
      // 공물 문턱
      const have = this.score().total, need = this.quota, ok = have >= need;
      ev.push({ type: 'quota', have, need, ok, season: this.season });
      this.raids = [];
      if (!ok || this.season >= SEASONS) {
        this.phase = 'done';
        this.result = { ...this.score(), clear: ok, season: this.season, passed: ok ? this.season : this.season - 1 };
        ev.push({ type: 'end', score: this.result });
      } else {
        this.phase = 'reward'; this.rerollCost = REROLL_BASE; this._makeOffers();
      }
      return ev;
    }
    _raid(rd, ev) {
      const i = rd.target, m = this.troops[i], S = this.raidS(rd, i), b = this.defBonus(i), odds = this.holdOdds(i, S);
      const before = this.well.length;
      for (let k = 0; k < m; k++) this.well.push('me');
      for (let k = 0; k < S; k++) this.well.push('r');
      this.troops[i] = 0;
      const w = this._shuffle(this.well), drawn = w.slice(0, m + S); this.well = w.slice(m + S);
      const A = drawn.filter((c) => c === 'r').length, Dt = drawn.filter((c) => c === 'me').length, D = Dt + b;
      const hold = !(A > D);
      let fell = null, plunder = 0, loot = 0, pts = 0, saved = false;
      if (hold) {
        this.troops[i] = Math.min(Dt, D - A);
        if (!this._looted) { loot += LOOT; this._looted = true; }
        loot += 2 * this.B('counter'); this.gold += loot;
        pts = this.B('ironwall'); this.repelPts += pts;
        this.repels++;
      } else {
        this.lost++;
        if (this.lv[i] > 0) { if (this.RL(i, 'monk')) saved = true; else { this.lv[i]--; fell = this.line[i]; } }
        plunder = Math.min(PLUNDER, this.gold); this.gold -= plunder; this.plundered += plunder;
      }
      ev.push({ type: 'raid', odds, loot, pts, saved, rival: rd.rival, clan: rd.clan, wako: !!rd.wako, prov: i, S, m, bonus: b, A, D: Dt, hold, survivors: this.troops[i], fell, lv: this.lv[i], plunder, towerBefore: before });
    }

    // ---------- 보상 ----------
    // 지금 가진 땅에 이웃한, 아직 안 가진 지역 구니
    frontier() { return this.provs.map((_, i) => i).filter((i) => !this.owned[i] && this.nb[i].some((j) => this.owned[j])); }
    _makeOffers() {
      const nBoon = Object.keys(this.boons).length;
      const boons = this.pool.boons.filter((id) => (this.boons[id] ? this.boons[id] < 3 : nBoon < MAX_BOONS));
      const rets = this.pool.rets.filter((id) => { const r = this.retainers.find((x) => x.id === id); return r ? r.lv < 3 : true; });
      const land = this.frontier();
      const out = [], take = (arr) => { const a = arr.filter((x) => !out.some((o) => o.id === x)); return a.length ? a[this._int(a.length)] : null; };
      const mk = {
        boon: () => { const id = take(boons); return id && { type: 'boon', id }; },
        ret: () => { const id = take(rets); return id && { type: 'ret', id }; },
        land: () => { if (!land.length || out.some((o) => o.type === 'land')) return null; const p = land[this._int(land.length)], r = this._rand(); return { type: 'land', id: 'land', prov: p, special: r < 0.2 ? 'goldmine' : r < 0.4 ? 'shrine' : r < 0.55 ? 'gate' : null }; },
      };
      for (const t of this._shuffle(['boon', 'ret', 'land'])) { const o = mk[t](); if (o) out.push(o); }
      while (out.length < OFFER_N) { const o = mk.boon() || mk.ret(); if (!o) break; out.push(o); }
      // 늘 카드 → 가신 → 땅 순서로 보여 준다
      const ord = { boon: 0, ret: 1, land: 2 };
      this.offers = out.slice(0, OFFER_N).sort((a, b) => ord[a.type] - ord[b.type]);
    }
    reroll() {
      if (this.phase !== 'reward') throw new Error('보상 단계가 아님');
      if (this.gold < this.rerollCost) throw new Error('금이 모자람');
      this.gold -= this.rerollCost; this.rerollCost++;
      this._makeOffers();
    }
    // k번째 보상을 고른다. 새 가신은 prov(내 구니)가 필요(그 구니에 가신이 있으면 바꿈)
    pick(k, prov) {
      if (this.phase !== 'reward') throw new Error('보상 단계가 아님');
      const o = this.offers[k]; if (!o) throw new Error('없는 보상');
      if (o.type === 'boon') this.boons[o.id] = (this.boons[o.id] || 0) + 1;
      else if (o.type === 'ret') {
        const have = this.retainers.find((r) => r.id === o.id);
        if (have) have.lv++;
        else {
          if (!(prov >= 0 && this.owned[prov])) throw new Error('가신을 둘 내 구니를 골라야 함');
          this.retainers = this.retainers.filter((r) => r.prov !== prov);
          this.retainers.push({ id: o.id, lv: 1, prov });
        }
      } else if (o.type === 'land') {
        this.owned[o.prov] = true; this.special[o.prov] = o.special; this.troops[o.prov] = Math.max(this.troops[o.prov], 1);
      }
      this.picks.push({ type: o.type, id: o.id, season: this.season });
      this.offers = [];
      this._startSeason();
      return o;
    }
    // 보상 없이 넘기기(금 +2)
    pass() { if (this.phase !== 'reward') throw new Error('보상 단계가 아님'); this.gold += 2; this.offers = []; this._startSeason(); }

    view() {
      return {
        season: this.season, year: this.year, seasonName: this.seasonName, phase: this.phase, gold: this.gold,
        event: this.event, artisans: this.artisans.slice(), quota: this.quota,
        raids: this.raids.map((r) => ({ rival: r.rival, clan: r.clan, cand: r.cand.slice(), S: r.S, wako: !!r.wako })),
        score: this.score(),
      };
    }
  }

  // ---------- AI(측정용 플레이어 봇) ----------
  function stateValue(g) {
    if (g.phase === 'done' && g.result && !g.result.clear) return -200 + g.result.total;
    const left = g.phase === 'done' ? 0 : g.phase === 'reward' ? SEASONS - g.season : SEASONS - g.season + 1;
    const sc = g.score();
    let v = sc.total;
    v += g.gold * (left > 0 ? 0.5 : 0.1);
    v += left * g.income() * 0.35;
    if (g.phase === 'plan' && left > 0) for (const rd of g.raids) {
      let loss = 0;
      for (const c of rd.cand) { const val = g.lv[c] ? LV_PTS[g.lv[c]] - LV_PTS[g.lv[c] - 1] : 0.7; loss += (1 - g.holdOdds(c, g.raidS(rd, c))) * val; }
      v -= 0.6 * loss / rd.cand.length;
    }
    // 다음 문턱까지 여유(모자라면 크게 깎음)
    if (g.phase === 'reward') { const gap = sc.total - g.quotaAt(g.season + 1); if (gap < 0) v += gap * 0.6; }
    if (left > 0) v -= g.troops.reduce((a, b) => a + b, 0) * 0.08;
    return v;
  }
  function candidateActions(g) {
    const out = [];
    for (const i of g.mine()) {
      out.push({ kind: 'recruit', prov: i });
      if (g.troops[i] > 0) for (const j of g.nb[i]) if (g.owned[j]) out.push({ kind: 'march', prov: i, to: j });
      if (g.lv[i] < 3) for (const L of g.canLines(i)) out.push({ kind: 'build', prov: i, line: L });
    }
    return out;
  }
  function simulate(g, orders, seed) {
    const s = g.clone();
    s._rng = seed >>> 0;
    for (const rd of s.raids) rd.target = rd.cand[s._int(rd.cand.length)];
    s.orders = orders; s.phase = 'resolve';
    s.resolve();
    return s;
  }
  function evalPlan(g, orders, samples, base) {
    let tot = 0;
    for (let k = 0; k < samples; k++) tot += stateValue(simulate(g, orders, base + k * 7919));
    return tot / samples;
  }
  function choosePlan(g, opts = {}) {
    const samples = opts.samples || 10;
    const base = (g._rng ^ 0x9e3779b9) >>> 0;
    let plan = [], best = evalPlan(g, plan, samples, base);
    for (let step = 0; step < g.maxOrders(); step++) {
      let pick = null, pv = best;
      for (const a of candidateActions(g)) {
        const tryP = plan.concat([a]);
        if (g.validate(tryP)) continue;
        const v = evalPlan(g, tryP, samples, base);
        if (v > pv + 1e-9) { pv = v; pick = a; }
      }
      if (!pick) break;
      plan.push(pick); best = pv;
    }
    return plan;
  }
  // 보상 고르기 봇. 'random' = 아무거나, 'smart' = 지금 영지와의 시너지·남은 계절로 값 매김
  const FUTURE = { // 계절당 기대 가치(위세 환산, 대략)
    shrine: 1, ironwall: 0.7, counter: 0.5, drill: 0.35, artisan: 0.45, master: 0.6, scout: 0.6, ration: 0.2, interest: 0.4, strategist: 1.1,
    roots: 0.4, tenshu: 0.45, balance: 0.2, stone: 0.3, harvest: 0, guild: 0,
    castellan: 0.35, merchant: 0, ninja: 0.45, smith: 0.4, spear: 0.4, tea: 0.4, monk: 0.45, land: 0.8,
  };
  function offerValue(g, k) {
    const o = g.offers[k], left = SEASONS - g.season;
    const base = stateValue(g);
    const tryOne = (prov) => { const h = g.clone(); h.pick(k, prov); h.season--; h.phase = 'reward'; h.raids = []; return stateValue(h) - base; };
    let best = -Infinity, prov;
    if (o.type === 'ret' && !g.retainers.some((r) => r.id === o.id)) {
      for (const i of g.mine()) { const v = tryOne(i) + (g.retAt(i) ? -0.5 : 0); if (v > best) { best = v; prov = i; } }
    } else best = tryOne();
    const id = o.type === 'land' ? 'land' : o.id;
    // 시너지: 같은 묶음 카드를 이미 가졌으면 가산
    const tag = o.type === 'boon' ? BOONS[o.id].tag : o.type === 'ret' ? RETAINERS[o.id].tag : null;
    const syn = tag ? Object.keys(g.boons).filter((b) => BOONS[b].tag === tag).length * 0.25 + g.retainers.filter((r) => RETAINERS[r.id].tag === tag).length * 0.25 : 0;
    return { v: best + (FUTURE[id] || 0) * left * (1 + syn), prov };
  }
  function chooseReward(g, how = 'smart') {
    if (how === 'random') {
      const k = g._int(g.offers.length), o = g.offers[k];
      const O = g.mine();
      return { k, prov: o.type === 'ret' ? O[g._int(O.length)] : undefined };
    }
    let best = null;
    g.offers.forEach((_, k) => { const r = offerValue(g, k); if (!best || r.v > best.v) best = { k, prov: r.prov, v: r.v }; });
    return best;
  }
  // 한 판 통째로(측정용)
  function playGame(opts = {}, ai = {}) {
    const g = new DomainGame(opts);
    while (g.phase !== 'done') {
      if (g.phase === 'reward') { const r = chooseReward(g, ai.pick || 'smart'); g.pick(r.k, r.prov); continue; }
      g.plan(choosePlan(g, ai));
      g.resolve();
    }
    return g;
  }

  const api = {
    DomainGame, TERRAIN, LINES, LINE_IDS, COST, BASE_INC, FARM_GOLD, LV_PTS, VARIETY, ALL_DEV, MARKET_GOLD, NO_ARTISAN, ARTISANS, CRAFT_PTS,
    SEASONS, MAX_ORDERS, LIMIT, KINDS, KIND_NAME, DIFFS, QUOTA, TROOP_SEASON, EVENTS, CLANS, REGION, START_OWNED, MAX_BOONS, REROLL_BASE,
    BOONS, RETAINERS, SPECIALS, STARTER, UNLOCK_ORDER, poolFor, unlockGain, fullPool,
    choosePlan, evalPlan, playGame, chooseReward, offerValue, stateValue, shape, MAP,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DomainEngine = api;
})(typeof self !== 'undefined' ? self : this);
