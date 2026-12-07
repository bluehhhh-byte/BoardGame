/* #24 쇼군 — 영지 모드(시험판) 엔진. 일반 판·원정(engine.js)과 완전히 따로 돈다. UMD: 전역 DomainEngine
 *
 * 한 줄 요약: 내 영지 N곳(기본 6)을 개발해 점수를 낸다. 땅은 아무도 뺏지 않는다.
 *  - 계절마다: 사건 1장 · 장인 패 3장(이번 계절 싸게 지을 수 있는 개발 줄기) · 적 가문의 침공 예고(세기·노리는 후보 2곳)
 *  - 칙령 입찰: 금을 걸어 칙령 3장 중 먼저 고른다. 적 가문도 입찰해 「선봉령·모병령」을 가져가면 침공이 세진다(선점).
 *  - 군령: 구니마다 1장(징세·징병·이동·개발), 최대 4장. 순서판은 군령 4종을 무작위로 섞고 앞 2칸만 공개, 침공은 늘 맨 끝.
 *  - 침공: 안개 탑 전투. 지면 구니는 그대로 내 것이지만 그 구니의 개발 한 단계가 무너지고 금 2를 약탈당한다.
 *  - 6계절(2년) 뒤 결산: 개발 단계 점수 + 줄기 다양성 + 전 영지 개간 + 격퇴 + 남은 금. 목표 점수 이상이면 클리어.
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
    farm: { name: '농', icon: '🌾', steps: ['논밭', '창고', '곳간'], text: '이 구니 징세 때 금 +2×단계' },
    barracks: { name: '병', icon: '🪖', steps: ['훈련장', '병영', '무가 저택'], text: '징병 때 병력 +단계 · 3단계 방어 +1' },
    market: { name: '상', icon: '💰', steps: ['시장', '상단', '항구'], text: '계절 끝마다 금 +1/+1/+2' },
    fort: { name: '성', icon: '🏯', steps: ['망루', '성채', '천수각'], text: '이 구니 방어 +단계' },
  };
  const LINE_IDS = Object.keys(LINES);
  const COST = [2, 3, 4]; // 0→1, 1→2, 2→3 단계 개발 금
  const NO_ARTISAN = 2; // 장인 패 없이 지으면 금 +2
  const OPEN_GUARD = 0; // (제미나이 1-1) 첫 계절 장인 성·병 개발 → 병력 +1. 실험 결과 첫 개발 분포가 그대로(성·병 0%)라 끔
  const LOOT = 1; // (제미나이 2-1) 침공을 막으면 전리품 금 +1(계절당 한 번)
  const CRAFT_PTS = 1; // 장인 패로 지은 개발은 「명품」 +1점(무너져도 남음)
  const ARTISANS = 3; // 계절마다 펼치는 장인 패 수
  const MARKET_GOLD = [0, 1, 1, 2];
  const FARM_GOLD = 2; // 농 줄기 구니를 징세하면 금 +2×단계
  const LV_PTS = [0, 1, 3, 8]; // 구니 한 곳의 개발 단계 점수(좁게 깊게)
  const VARIETY = [0, 0, 2, 4, 7]; // 1단계 이상인 줄기 가짓수 점수(넓게 얕게)
  const ALL_DEV = 6; // 모든 구니가 1단계 이상
  const REPEL_PTS = 0; // 침공 하나 막을 때마다(선봉령이면 +1 더)
  const WALL = [3, 1]; // 철벽: 한 판 동안 뚫린 침공이 0번이면 +3, 1번이면 +1
  const GOLD_PER_PT = 3; // 결산 때 남은 금 3마다 1점
  const SEASONS = 6, START_GOLD = 5, MAX_ORDERS = 4, GRAY = 2, TROOP_CAP = 8;
  const LIMIT = { tax: 2, recruit: 1, march: 1, build: 2 };
  const KINDS = ['tax', 'recruit', 'march', 'build', 'raid'];
  const KIND_NAME = { tax: '징세', recruit: '징병', march: '이동', build: '개발', raid: '침공' };
  const OPEN_KINDS = 2;
  const TAX_BASE = 2, RECRUIT_BASE = 2, HOME_DEF = 1, START_BORDER = 3; // 징세 기본 금 · 징병 기본 · 모든 구니 지세 방어 · 국경 시작 병력
  const PLUNDER = 2; // 침공에 뚫리면 약탈당하는 금
  const UPKEEP_PER = 4; // 해 끝 군량: 병력 4명마다 금 1(올림)
  // 압박 강도: base = 첫 침공 세기, waves[계절] = 그 계절 침공하는 적 가문 수, target = 클리어 점수
  const DIFFS = {
    2: { name: '보통', base: 2, waves: [0, 1, 2, 1, 2, 2] },
    3: { name: '강', base: 2, waves: [1, 2, 2, 2, 2, 2] },
  };
  const TARGET = 38;
  const EDICTS = [
    { id: 'vanguard', name: '선봉령', text: '내 것: 이번 계절 막아 낸 침공마다 +1점 · 적 것: 침공 +1', raid: 1 },
    { id: 'levy', name: '모병령', text: '내 것: 징병 +2명 · 적 것: 침공 +1', raid: 1, recruit: 2 },
    { id: 'commerce', name: '상인 보호령', text: '징세 금 +1 · 즉시 금 +1', tax: 1, gold: 1 },
    { id: 'carpenter', name: '개발 지원령', text: '개발 금 −1', build: 1 },
    { id: 'guard', name: '수비령', text: '모든 구니 방어 +1', def: 1 },
    { id: 'rice', name: '병량령', text: '즉시 금 +2', gold: 2 },
  ];
  const EVENTS = [
    { id: 'harvest', name: '풍년', text: '징세 금 +1' },
    { id: 'famine', name: '흉년', text: '징세 금 −1 (최소 1)' },
    { id: 'rain', name: '장마', text: '이동 군령을 놓을 수 없음' },
    { id: 'merchant', name: '상인 행렬', text: '금 +1' },
    { id: 'plague', name: '역병', text: '병력 4명 이상인 구니마다 −1' },
    { id: 'ronin', name: '떠도는 무사', text: '징병 +1명' },
    { id: 'mist', name: '짙은 안개', text: '안개 탑에 회색 큐브 +2 · 순서판 1칸만 공개' },
    { id: 'guild', name: '목수 조합', text: '개발 금 −1' },
    { id: 'wako', name: '왜구', text: '바다 구니 하나에 왜구가 쳐들어옴' },
  ];
  const CLANS = [
    { name: '오다', face: 'oda' }, { name: '우에스기', face: 'uesugi' }, { name: '모리', face: 'mori' },
    { name: '시마즈', face: 'shimazu' }, { name: '다케다', face: 'takeda' }, { name: '도쿠가와', face: 'tokugawa' },
  ];
  // 원정과 같은 지도(map-data.js). 영지 = 지도에서 서로 길로 이어진 구니 N곳.
  const MAP = (typeof module !== 'undefined' && module.exports) ? require('./map-data.js') : root.DaimyoMap;
  const MNB = MAP.TERR.map((_, i) => MAP.ROADS.filter((r) => r.includes(i)).map((r) => (r[0] === i ? r[1] : r[0])));

  // 판 모양: 씨앗 구니에서 이웃을 붙여 가며 N곳(이미 붙은 구니와 길이 많이 닿는 쪽 먼저 → 뭉친 영지).
  // 국경 = 영지 밖 구니와 닿은 영지 구니. 영지 무게중심 x보다 서쪽이면 서쪽 적, 동쪽이면 동쪽 적이 노린다.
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
      if (!west.length || !east.length) { // 한쪽이 비면 국경을 x 순서로 반씩
        const srt = border.slice().sort((a, b) => MAP.TERR[set[a]].x - MAP.TERR[set[b]].x), h = Math.ceil(srt.length / 2);
        west = srt.slice(0, h); east = srt.slice(h);
      }
      if (!west.length || !east.length) continue;
      // 적 가문 진지: 그쪽 국경 구니에 닿은 바깥 구니 중 가장 서쪽/동쪽
      const camp = (side, dir) => { const o = [...new Set(side.flatMap((i) => outside[i]))]; return o.sort((a, b) => dir * (MAP.TERR[a].x - MAP.TERR[b].x))[0]; };
      return { provs: set, nb, west, east, border, camp: [camp(west, 1), camp(east, -1)] };
    }
    throw new Error('영지를 만들 수 없음');
  }

  class DomainGame {
    constructor(opts = {}) {
      this._rng = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
      this.n = opts.size === undefined ? 6 : opts.size;
      if (![5, 6, 7].includes(this.n)) throw new Error('영지는 5~7곳');
      this.diff = opts.diff === undefined ? 2 : opts.diff;
      if (!DIFFS[this.diff]) throw new Error('압박 강도는 2(보통)·3(강)');
      this.target = opts.target === undefined ? TARGET : opts.target;
      const sh = shape(this.n, () => this._rand());
      this.provs = sh.provs; this.nb = sh.nb; this.sides = [sh.west, sh.east]; this.camp = sh.camp;
      this.border = sh.border;
      // 지형: 네 가지가 한 번씩은 나오게 섞고 나머지는 무작위
      const ter = TERRAIN_IDS.slice();
      while (ter.length < this.n) ter.push(TERRAIN_IDS[this._int(TERRAIN_IDS.length)]);
      this.terrain = this._shuffle(ter).slice(0, this.n);
      this.names = this.provs.map((m) => MAP.TERR[m].name);
      // 가문: 나 1 + 적 둘(서·동)
      const cl = this._shuffle([0, 1, 2, 3, 4, 5]);
      this.me = opts.clan === undefined ? cl[0] : opts.clan;
      const rest = cl.filter((c) => c !== this.me);
      this.rivals = [rest[0], rest[1]];
      this.line = Array(this.n).fill(null);
      this.lv = Array(this.n).fill(0);
      this.troops = this.provs.map((_, i) => (this.border.includes(i) ? START_BORDER : 1));
      this.gold = START_GOLD;
      this.well = Array(GRAY).fill('g');
      this.repels = 0; this.lost = 0; this.plundered = 0; this.craft = 0;
      this.crafted = Array(this.n).fill(0); // 구니별 명품 낙관(무너져도 남음)
      this.events = this._shuffle(EVENTS.map((e) => e.id)).slice(0, SEASONS);
      this.season = 0; this.phase = 'edict'; this.log = [];
      this.history = []; // 계절마다 [{kind, prov, line}] — 단조로움 측정용
      this.raidHistory = []; // 계절마다 침공 후보 [[구니...], ...] — 대비 반응률 측정용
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
    edictOf(who) { const e = this.edictTaken.find((x) => x.who === who); return e ? EDICTS.find((d) => d.id === e.id) : null; }
    myEdict() { return this.edictOf('me'); }
    limit(kind) { return kind === 'march' && this.event && this.event.id === 'rain' ? 0 : LIMIT[kind]; }
    canLines(i) { return this.line[i] ? [this.line[i]] : TERRAIN[this.terrain[i]].lines; }
    buildCost(i, line) {
      if (this.lv[i] >= 3) return null;
      const L = line || this.line[i];
      if (!L || !this.canLines(i).includes(L)) return null;
      let c = COST[this.lv[i]];
      if (!this.artisans.includes(L)) c += NO_ARTISAN;
      const e = this.myEdict(); if (e && e.build) c -= e.build;
      if (this.event && this.event.id === 'guild') c -= 1;
      return Math.max(1, c);
    }
    taxGold(i) {
      let g = TAX_BASE + (this.line[i] === 'farm' ? FARM_GOLD * this.lv[i] : 0);
      const e = this.myEdict(); if (e && e.tax) g += e.tax;
      if (this.event) { if (this.event.id === 'harvest') g += 1; if (this.event.id === 'famine') g = Math.max(1, g - 1); }
      return g;
    }
    recruitN(i) {
      let k = RECRUIT_BASE + (this.line[i] === 'barracks' ? this.lv[i] : 0);
      const e = this.myEdict(); if (e && e.recruit) k += e.recruit;
      if (this.event && this.event.id === 'ronin') k += 1;
      return k;
    }
    defBonus(i) {
      let b = HOME_DEF + (this.line[i] === 'fort' ? this.lv[i] : 0) + (this.line[i] === 'barracks' && this.lv[i] >= 3 ? 1 : 0);
      const e = this.myEdict(); if (e && e.def) b += e.def;
      return b;
    }
    income() { let g = 0; for (let i = 0; i < this.n; i++) if (this.line[i] === 'market') g += MARKET_GOLD[this.lv[i]]; return g; }
    upkeep() { return Math.ceil(this.troops.reduce((a, b) => a + b, 0) / UPKEEP_PER); }
    score() {
      const dev = this.lv.reduce((a, l) => a + LV_PTS[l], 0);
      const kinds = new Set(this.line.filter((L, i) => L && this.lv[i] > 0)).size;
      const variety = VARIETY[kinds];
      const allDev = this.lv.every((l) => l > 0) ? ALL_DEV : 0;
      const repel = (this.repelPts || 0) + (this.lost < WALL.length ? WALL[this.lost] : 0);
      const gold = Math.floor(this.gold / GOLD_PER_PT), craft = this.craft || 0;
      return { dev, variety, kinds, allDev, repel, craft, gold, total: dev + variety + allDev + repel + craft + gold };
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
      this.edictTaken = []; this._looted = false;
      const ev = this.event;
      this.artisans = Array.from({ length: ARTISANS }, () => LINE_IDS[this._int(LINE_IDS.length)]);
      // 순서판
      this.kindOrder = this._shuffle(KINDS.filter((k) => k !== 'raid')).concat(['raid']);
      this.openKinds = ev && ev.id === 'mist' ? 1 : OPEN_KINDS;
      if (ev && ev.id === 'mist') for (let k = 0; k < 2; k++) this.well.push('g');
      if (ev && ev.id === 'merchant') this.gold += 1;
      if (ev && ev.id === 'plague') this.troops = this.troops.map((t) => (t >= 4 ? t - 1 : t));
      // 침공 예고: waves명의 적 가문이 제 쪽 국경 후보 2곳 중 한 곳을 몰래 고른다
      const D = DIFFS[this.diff], waves = D.waves[this.season - 1];
      const strength = D.base + Math.floor((this.season - 1) / 2);
      const who = waves >= 2 ? [0, 1] : waves === 1 ? [this._int(2)] : [];
      this.raids = who.map((r) => {
        const side = this.sides[r];
        let cand = side.slice();
        if (cand.length > 2) cand = this._shuffle(cand).slice(0, 2);
        if (cand.length < 2) { const extra = this.nb[cand[0]].filter((j) => !cand.includes(j)); if (extra.length) cand.push(extra[this._int(extra.length)]); }
        return { rival: r, clan: this.rivals[r], cand, target: this._raidTarget(cand), S: strength, base: strength };
      });
      if (ev && ev.id === 'wako') {
        const seaP = this.terrain.map((t, i) => i).filter((i) => this.terrain[i] === 'sea');
        if (seaP.length) { const t = seaP[this._int(seaP.length)]; this.raids.push({ rival: -1, clan: -1, cand: [t], target: t, S: 2 + Math.floor(this.season / 2), base: 2 + Math.floor(this.season / 2), wako: true }); }
      }
      // 칙령 3장
      this.offer = this._shuffle(EDICTS.map((e) => e.id)).slice(0, 3);
      this.edictTaken = [];
      this.orders = [];
      this.phase = 'edict';
    }
    // 적 가문이 노리는 곳: 개발이 높고 지키기 약한 곳(조금 흔들림)
    _raidTarget(cand) {
      let best = cand[0], bv = -1;
      for (const i of cand) { const v = (LV_PTS[this.lv[i]] + 1) / (this.troops[i] + this.defBonus(i) + 1) + this._rand() * 0.6; if (v > bv) { bv = v; best = i; } }
      return best;
    }
    // 적 가문 입찰: 선봉령·모병령이 나오면 금을 건다(강도가 셀수록 많이)
    _rivalBid(r) {
      const want = this.offer.some((id) => id === 'vanguard' || id === 'levy');
      return want ? this._int(this.diff + 1) : 0;
    }

    // ---------- 칙령 ----------
    // 내 입찰(금). 걸고 나면 높은 순서대로 고르고(같으면 내가 먼저), 내 차례에 phase = 'pick'
    bid(n) {
      if (this.phase !== 'edict') throw new Error('입찰 단계가 아님');
      n = Math.max(0, Math.min(this.gold, n | 0));
      this.gold -= n;
      const bids = [{ who: 'me', v: n, tie: 1 }, { who: 0, v: this._rivalBid(0), tie: this._rand() }, { who: 1, v: this._rivalBid(1), tie: this._rand() }];
      bids.sort((a, b) => b.v - a.v || b.tie - a.tie);
      this.bids = bids.map((b) => ({ who: b.who, v: b.v }));
      this._pickQueue = bids.map((b) => b.who);
      this._rivalPicks();
      return this.bids;
    }
    _rivalPicks() {
      while (this._pickQueue.length && this._pickQueue[0] !== 'me') {
        const r = this._pickQueue.shift();
        const left = this.offer.filter((id) => !this.edictTaken.some((t) => t.id === id));
        const pref = ['vanguard', 'levy', 'guard', 'commerce', 'carpenter', 'rice'];
        const id = pref.find((p) => left.includes(p));
        this.edictTaken.push({ who: r, id });
        // 적 칙령은 그 가문의 침공을 세게 한다
        const e = EDICTS.find((d) => d.id === id);
        for (const rd of this.raids) if (rd.rival === r && e.raid) rd.S += e.raid;
      }
      this.phase = this._pickQueue.length ? 'pick' : 'plan';
    }
    pickEdict(id) {
      if (this.phase !== 'pick') throw new Error('고를 차례가 아님');
      const left = this.offer.filter((x) => !this.edictTaken.some((t) => t.id === x));
      if (!left.includes(id)) throw new Error('없는 칙령');
      this.edictTaken.push({ who: 'me', id });
      this._pickQueue.shift();
      const e = EDICTS.find((d) => d.id === id);
      if (e.gold) this.gold += e.gold;
      this._rivalPicks();
    }

    // ---------- 군령 ----------
    // orders = [{kind, prov, to?, line?}] — 구니마다 1장, 최대 4장, 종류별 한도
    validate(orders) {
      if (orders.length > MAX_ORDERS) return '군령은 ' + MAX_ORDERS + '장까지';
      const used = {}, provs = new Set();
      for (const o of orders) {
        if (!KIND_NAME[o.kind] || o.kind === 'raid') return '모르는 군령';
        if (!(o.prov >= 0 && o.prov < this.n)) return '구니 번호';
        if (provs.has(o.prov)) return '구니마다 군령 1장';
        provs.add(o.prov);
        used[o.kind] = (used[o.kind] || 0) + 1;
        if (used[o.kind] > this.limit(o.kind)) return KIND_NAME[o.kind] + ' 한도 초과';
        if (o.kind === 'march' && !this.nb[o.prov].includes(o.to)) return '이웃 구니로만 이동';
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
    // 순서판대로 펼친다. 반환: 사건 목록
    resolve() {
      if (this.phase !== 'resolve') throw new Error('펼칠 단계가 아님');
      const ev = [];
      const meE = this.myEdict();
      this.history.push(this.orders.map((o) => ({ kind: o.kind, prov: o.prov, to: o.to, line: o.kind === 'build' ? (o.line || this.line[o.prov]) : null, terrain: this.terrain[o.prov] })));
      this.raidHistory.push(this.raids.map((r) => r.cand.slice()));
      for (const kind of this.kindOrder) {
        ev.push({ type: 'slot', kind });
        if (kind === 'raid') { for (const rd of this.raids) this._raid(rd, ev, meE); continue; }
        for (const o of this.orders.filter((x) => x.kind === kind)) {
          const i = o.prov;
          if (kind === 'tax') { const g = this.taxGold(i); this.gold += g; ev.push({ type: 'tax', prov: i, gold: g }); }
          else if (kind === 'recruit') { const k = Math.min(this.recruitN(i), TROOP_CAP - this.troops[i]); this.troops[i] += k; ev.push({ type: 'recruit', prov: i, n: k }); }
          else if (kind === 'march') { const k = Math.min(this.troops[i], TROOP_CAP - this.troops[o.to]); this.troops[i] -= k; this.troops[o.to] += k; ev.push({ type: 'march', prov: i, to: o.to, n: k }); }
          else if (kind === 'build') {
            const L = o.line || this.line[i], c = this.buildCost(i, L);
            if (c === null || this.gold < c) { ev.push({ type: 'cancel', prov: i, kind, need: c }); continue; }
            this.gold -= c; this.line[i] = L; this.lv[i]++;
            const ai = this.artisans.indexOf(L), craft = ai >= 0;
            if (craft) { this.artisans.splice(ai, 1); this.craft += CRAFT_PTS; this.crafted[i]++; }
            if (craft && this.season === 1 && OPEN_GUARD && (L === 'fort' || L === 'barracks')) this.troops[i] = Math.min(TROOP_CAP, this.troops[i] + OPEN_GUARD);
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
      this.log.push(ev);
      if (this.season >= SEASONS) { this.phase = 'done'; this.result = this.score(); this.result.clear = this.result.total >= this.target; ev.push({ type: 'end', score: this.result }); }
      else this._startSeason();
      return ev;
    }
    _raid(rd, ev, meE) {
      const i = rd.target, m = this.troops[i], S = rd.S, b = this.defBonus(i), odds = this.holdOdds(i, S);
      const before = this.well.length;
      for (let k = 0; k < m; k++) this.well.push('me');
      for (let k = 0; k < S; k++) this.well.push('r');
      this.troops[i] = 0;
      const w = this._shuffle(this.well), drawn = w.slice(0, m + S); this.well = w.slice(m + S);
      const A = drawn.filter((c) => c === 'r').length, Dt = drawn.filter((c) => c === 'me').length, D = Dt + b;
      const hold = !(A > D);
      let fell = null, plunder = 0, loot = 0;
      if (hold) {
        this.troops[i] = Math.min(Dt, D - A);
        if (LOOT && !this._looted) { this.gold += LOOT; this._looted = true; loot = LOOT; }
        this.repels++; const pts = REPEL_PTS + (meE && meE.id === 'vanguard' ? 1 : 0); this.repelPts = (this.repelPts || 0) + pts;
      } else {
        this.lost++;
        if (this.lv[i] > 0) { this.lv[i]--; fell = this.line[i]; }
        plunder = Math.min(PLUNDER, this.gold); this.gold -= plunder; this.plundered += plunder;
      }
      ev.push({ type: 'raid', odds, loot, rival: rd.rival, clan: rd.clan, wako: !!rd.wako, prov: i, S, m, bonus: b, A, D: Dt, hold, survivors: this.troops[i], fell, lv: this.lv[i], plunder, towerBefore: before });
    }

    // 지금 계절 정보(화면용)
    view() {
      return {
        season: this.season, year: this.year, seasonName: this.seasonName, phase: this.phase, gold: this.gold,
        event: this.event, artisans: this.artisans.slice(), kindOrder: this.kindOrder.slice(), openKinds: this.openKinds,
        raids: this.raids.map((r) => ({ rival: r.rival, clan: r.clan, cand: r.cand.slice(), S: r.S, wako: !!r.wako })),
        offer: this.offer.slice(), edictTaken: this.edictTaken.slice(), score: this.score(),
      };
    }
  }

  // ---------- AI(측정·도움말용 플레이어 봇) ----------
  const DEEP_MAX = 4;
  // style: 'best'(제약 없음) · 'deep'(개발 구니 DEEP_MAX곳까지만) · 'wide'(3단계는 짓지 않음)
  // 몬테카를로: 후보 군령을 하나씩 더해 보며, 숨은 순서판·침공 대상·탑을 표본으로 돌려 계절 뒤 상태 가치가 가장 큰 쪽을 고른다.
  function allowedBuild(g, i, style) {
    if (g.lv[i] >= 3) return false;
    if (style === 'deep') { const dev = g.lv.map((l, j) => j).filter((j) => g.line[j]); if (!g.line[i] && dev.length >= DEEP_MAX) return false; }
    if (style === 'wide' && g.lv[i] >= 2) return false;
    return true;
  }
  // 한 계절에 개발 두 장을 놓을 때도 제약을 지키는지(계획 전체 기준)
  function styleOk(g, plan, style) {
    if (style === 'best') return true;
    const builds = plan.filter((o) => o.kind === 'build');
    if (builds.length < 2) return true;
    const lv = g.lv.slice(), line = g.line.slice();
    for (const o of builds) { line[o.prov] = o.line || line[o.prov]; lv[o.prov]++; }
    if (style === 'deep') return line.filter(Boolean).length <= DEEP_MAX;
    return lv.every((l) => l <= 2);
  }
  function stateValue(g) {
    const left = 6 - g.season + (g.phase === 'done' ? 0 : 1); // 남은 계절(지금 계절 포함 전)
    const sc = g.score();
    let v = sc.total - sc.gold;
    const gv = left > 0 ? 0.5 : 1 / 3;
    v += g.gold * gv;
    // 앞으로의 수입
    let farm = 0; for (let i = 0; i < g.n; i++) if (g.line[i] === 'farm') farm = Math.max(farm, g.lv[i]);
    v += left * (g.income() + farm * FARM_GOLD * 0.6) * 0.35;
    // 다음 계절 침공(이미 예고됨)으로 잃을 기대 점수: 대상은 후보 중 하나(모르니 평균), 다음 계절 군령으로 조금은 메울 수 있어 0.6배
    if (left > 0) for (const rd of g.raids) {
      let loss = 0;
      for (const c of rd.cand) { const val = g.lv[c] ? LV_PTS[g.lv[c]] - LV_PTS[g.lv[c] - 1] : 0.7; loss += (1 - g.holdOdds(c, rd.S)) * val; }
      v -= 0.6 * loss / rd.cand.length;
    }
    // 남은 군량 부담
    if (left > 0) v -= g.troops.reduce((a, b) => a + b, 0) * 0.08;
    return v;
  }
  function candidateActions(g, style) {
    const out = [];
    for (let i = 0; i < g.n; i++) {
      out.push({ kind: 'tax', prov: i });
      out.push({ kind: 'recruit', prov: i });
      if (g.troops[i] > 0) for (const j of g.nb[i]) out.push({ kind: 'march', prov: i, to: j });
      if (allowedBuild(g, i, style)) for (const L of g.canLines(i)) out.push({ kind: 'build', prov: i, line: L });
    }
    return out;
  }
  function simulate(g, orders, seed) {
    const s = g.clone();
    s._rng = seed >>> 0;
    // 숨은 것 다시 뽑기: 공개 안 된 순서판 칸, 침공 대상
    const open = s.kindOrder.slice(0, s.openKinds), hidden = s._shuffle(s.kindOrder.slice(s.openKinds, 4));
    s.kindOrder = open.concat(hidden, ['raid']);
    for (const rd of s.raids) rd.target = rd.cand[s._int(rd.cand.length)];
    s.orders = orders; s.phase = 'resolve';
    s.events = s.events.slice(); // 다음 계절 사건은 그대로(모르는 셈 치고 가치 함수엔 안 씀)
    s.resolve();
    return s;
  }
  function evalPlan(g, orders, samples, base) {
    let tot = 0;
    for (let k = 0; k < samples; k++) tot += stateValue(simulate(g, orders, base + k * 7919));
    return tot / samples;
  }
  function choosePlan(g, opts = {}) {
    const style = opts.style || 'best', samples = opts.samples || 10;
    const base = (g._rng ^ 0x9e3779b9) >>> 0;
    let plan = [], best = evalPlan(g, plan, samples, base);
    for (let step = 0; step < MAX_ORDERS; step++) {
      let pick = null, pv = best;
      for (const a of candidateActions(g, style)) {
        const tryP = plan.concat([a]);
        if (g.validate(tryP) || !styleOk(g, tryP, style)) continue;
        const v = evalPlan(g, tryP, samples, base);
        if (v > pv + 1e-9) { pv = v; pick = a; }
      }
      if (!pick) break;
      plan.push(pick); best = pv;
    }
    return plan;
  }
  function chooseBid(g) {
    const hot = g.offer.includes('vanguard') || g.offer.includes('levy');
    const raidSoon = g.raids.length > 0;
    return hot && raidSoon && g.gold >= 4 ? 1 : 0;
  }
  function chooseEdict(g) {
    const left = g.offer.filter((x) => !g.edictTaken.some((t) => t.id === x));
    let best = left[0], bv = -Infinity;
    for (const id of left) {
      const s = g.clone(); s.pickEdict(id);
      if (s.phase !== 'plan') { /* 적이 뒤에 고름 */ }
      const p = choosePlan(s, { samples: 4 });
      const v = evalPlan(s, p, 4, 12345);
      if (v > bv) { bv = v; best = id; }
    }
    return best;
  }
  // 한 판 통째로(측정용)
  function playGame(opts = {}, ai = {}) {
    const g = new DomainGame(opts);
    while (g.phase !== 'done') {
      g.bid(ai.bid ? ai.bid(g) : chooseBid(g));
      if (g.phase === 'pick') g.pickEdict(ai.fastEdict ? quickEdict(g) : chooseEdict(g));
      g.plan(choosePlan(g, ai));
      g.resolve();
    }
    return g;
  }
  function quickEdict(g) {
    const left = g.offer.filter((x) => !g.edictTaken.some((t) => t.id === x));
    const pref = g.raids.length ? ['guard', 'carpenter', 'commerce', 'rice', 'levy', 'vanguard'] : ['carpenter', 'commerce', 'rice', 'guard', 'levy', 'vanguard'];
    return pref.find((p) => left.includes(p));
  }

  const api = {
    DomainGame, TERRAIN, LINES, LINE_IDS, COST, LV_PTS, VARIETY, ALL_DEV, REPEL_PTS, MARKET_GOLD, NO_ARTISAN, ARTISANS, CRAFT_PTS,
    SEASONS, MAX_ORDERS, LIMIT, KINDS, KIND_NAME, DIFFS, TARGET, EDICTS, EVENTS, CLANS, GOLD_PER_PT,
    choosePlan, evalPlan, chooseBid, chooseEdict, quickEdict, playGame, stateValue, shape, MAP,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DomainEngine = api;
})(typeof self !== 'undefined' ? self : this);
