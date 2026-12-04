/* 안개의 다이묘 (Daimyo of Mist) 엔진 v2 — 규칙: docs/spec/daimyo-rules.md. UMD: 전역 DaimyoEngine (DaimyoMap 필요) */
(function (root) {
  'use strict';
  const MAP = (typeof module !== 'undefined' && module.exports) ? require('./map-data.js') : root.DaimyoMap;
  const PROV = MAP.TERR.map((t) => ({ name: t.name, kanji: t.kanji, region: t.region, x: t.x, y: t.y }));
  const ROADS = MAP.ROADS;
  const NB = PROV.map((_, i) => ROADS.filter((r) => r.includes(i)).map((r) => (r[0] === i ? r[1] : r[0])).sort((a, b) => a - b));
  const REGIONS = MAP.REGIONS;
  const CLANS = ['오다', '우에스기', '모리', '시마즈'];
  const NAMES = CLANS;
  const KINDS = ['tax', 'recruit', 'march', 'build'];
  const ROUNDS = 6, SUPPLY = 30, GRAY = 4, START_GOLD = 4, TOWER_BASE = 7, MAX_ORDERS = 5, BUILD_COST = 3;
  const id = (name) => { const i = PROV.findIndex((p) => p.name === name); if (i < 0) throw new Error('구니 없음: ' + name); return i; };
  const HOME = [['오와리', '미노', '미카와'], ['에치고', '엣추', '가가'], ['아키', '나가토', '이와미'], ['사쓰마', '휴가', '히고']].map((l) => l.map(id));
  const CAPITAL = id('야마시로');
  // 시작 병력(HOME 순서). 좌석 균형: 규슈에 갇힌 시마즈는 정예 4·사쓰마 성, 길목이 넓은 오다는 미노 2.
  const START_TROOPS = [[3, 2, 3], [3, 3, 3], [3, 3, 3], [4, 4, 4]];
  const START_CASTLES = [id('사쓰마')];
  const LIMIT = { tax: 1, recruit: 1, march: 2, build: 1 };
  // 칙령: 번호(0~3) = 이번 계절 차례. 계절마다 같은 4장.
  const EDICTS = [
    // 수치: atk 공격 보너스 · tax 징세 금 · recruit 징병 · build 축성 할인 · gold 고르는 즉시 금
    { id: 'vanguard', name: '선봉령', text: '공격 전투 +1', atk: 1, tax: 0, recruit: 0, build: 0, gold: 0 },
    { id: 'commerce', name: '상인 보호령', text: '징세 금 +1 · 즉시 금 +1', atk: 0, tax: 1, recruit: 0, build: 0, gold: 1 },
    { id: 'levy', name: '모병령', text: '징병 +2명', atk: 0, tax: 0, recruit: 2, build: 0, gold: 0 },
    { id: 'castle', name: '축성 지원령', text: '축성 금 −1', atk: 0, tax: 0, recruit: 0, build: 1, gold: 0 },
  ];
  // 계절 사건: 계절마다 1장(10장 중 6장).
  const EVENTS = [
    { id: 'harvest', name: '풍년', text: '징세 금 +1' },
    { id: 'famine', name: '흉년', text: '징세 금 −1 (최소 1)' },
    { id: 'rain', name: '장마', text: '진군 카드는 1장만' },
    { id: 'typhoon', name: '태풍', text: '바다 건너 진군 금지' },
    { id: 'ikki', name: '잇키', text: '중립 구니마다 낭인 +1' },
    { id: 'merchant', name: '상인 행렬', text: '모든 가문 금 +1' },
    { id: 'plague', name: '역병', text: '병력 4 이상 구니마다 −1' },
    { id: 'ronin', name: '떠도는 무사', text: '징병 +1명' },
    { id: 'mist', name: '짙은 안개', text: '안개 탑에 회색 큐브 +3' },
    { id: 'carpenter', name: '목수 조합', text: '축성 금 −1' },
  ];
  const SEA = MAP.SEA.map(([a, b]) => (a < b ? a + ',' + b : b + ',' + a));
  const isSea = (a, b) => SEA.includes(a < b ? a + ',' + b : b + ',' + a);

  class DaimyoGame {
    constructor(opts = {}) {
      this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
      this.owner = Array(PROV.length).fill(null);
      this.troops = Array(PROV.length).fill(1);
      this.troops[CAPITAL] = 3;
      this.castle = Array(PROV.length).fill(false);
      HOME.forEach((ps, p) => ps.forEach((i, k) => { this.owner[i] = p; this.troops[i] = START_TROOPS[p][k]; }));
      START_CASTLES.forEach((i) => { this.castle[i] = true; });
      this.gold = [START_GOLD, START_GOLD, START_GOLD, START_GOLD];
      this.reserve = START_TROOPS.map((t) => SUPPLY - t.reduce((a, b) => a + b, 0));
      this.well = Array(TOWER_BASE).fill(GRAY);
      this.round = 1; this.current = 0; this.plans = [null, null, null, null];
      this.scores = [0, 0, 0, 0]; this.isOver = false; this.winners = [];
      this.lastOrder = null;
      this.useEvents = opts.events !== false;
      this._drawTiebreak();
      this.turn = this.tiebreak.slice(); // 지난 계절 차례(첫 계절은 제비뽑기) — 공매 동률 깨기
      this.eventDeck = this.useEvents ? this._shuffle(EVENTS.map((e) => e.id)).slice(0, ROUNDS) : [];
      this.seasonLog = [];
      this._startSeason(this.seasonLog);
    }

    // 계절 시작: 사건 공개(즉시 효과), 칙령 공매 준비
    _startSeason(ev) {
      this.event = this.useEvents ? this.eventDeck[this.round - 1] : null;
      this.bids = [null, null, null, null]; this.edictOf = [null, null, null, null]; this.pickQueue = [];
      this.phase = 'bid'; this.current = 0;
      const e = this.event, eff = [];
      if (e === 'ikki') this.owner.forEach((o, i) => { if (o === null) { this.troops[i]++; eff.push(i); } });
      if (e === 'merchant') for (let p = 0; p < 4; p++) this.gold[p]++;
      if (e === 'plague') this.owner.forEach((o, i) => { if (o !== null && this.troops[i] >= 4) { this.troops[i]--; this.reserve[o]++; eff.push(i); } });
      if (e === 'mist') for (let k = 0; k < 3; k++) this.well.push(GRAY);
      ev.push({ type: 'season', round: this.round, event: e, provs: eff });
    }

    edictIndex(p) { return this.edictOf[p]; }
    has(p, edictId) { const k = this.edictOf[p]; return k !== null && EDICTS[k].id === edictId; }
    edictVal(p, key) { const k = this.edictOf[p]; return k === null || k === undefined ? 0 : EDICTS[k][key] || 0; }
    taxGain(p, prov) {
      let g = (this.castle[prov] ? 3 : 2) + this.edictVal(p, 'tax') + (this.event === 'harvest' ? 1 : 0) - (this.event === 'famine' ? 1 : 0);
      return Math.max(1, g);
    }
    recruitSize(p) { return 2 + this.edictVal(p, 'recruit') + (this.event === 'ronin' ? 1 : 0); }
    buildCost(p) { return Math.max(1, BUILD_COST - this.edictVal(p, 'build') - (this.event === 'carpenter' ? 1 : 0)); }
    marchLimit() { return this.event === 'rain' ? 1 : LIMIT.march; }
    canMarch(a, b) { return NB[a].includes(b) && !(this.event === 'typhoon' && isSea(a, b)); }

    _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    _shuffle(arr) { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(this._rand() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; }
    // 동률 차례 제비뽑기: tiebreak[k] = k번째로 앞서는 좌석. 계절마다 새로 뽑는다.
    _drawTiebreak() { this.tiebreak = this._shuffle([0, 1, 2, 3]); }

    provCount(p) { let n = 0; for (const o of this.owner) if (o === p) n++; return n; }

    // 이번 계절 차례: 칙령을 다 고른 뒤엔 칙령 번호 순, 그 전엔 지난 계절 차례
    marchOrder() {
      if (this.edictOf.every((k) => k !== null)) return [0, 1, 2, 3].sort((a, b) => this.edictOf[a] - this.edictOf[b]);
      return this.turn.slice();
    }

    // 공매 순서: 많이 건 쪽 먼저, 같으면 지난 차례가 앞선 쪽
    bidOrder() { return [0, 1, 2, 3].sort((a, b) => this.bids[b] - this.bids[a] || this.turn.indexOf(a) - this.turn.indexOf(b)); }
    freeEdicts() { return [0, 1, 2, 3].filter((k) => !this.edictOf.includes(k)); }

    planErrors(p, orders) {
      const err = [];
      if (!Array.isArray(orders)) return ['계획이 배열이 아님'];
      if (orders.length > MAX_ORDERS) err.push('행동은 5장까지');
      const seen = new Set(), cnt = { tax: 0, recruit: 0, march: 0, build: 0 };
      for (const o of orders) {
        if (!o || typeof o !== 'object' || !Number.isInteger(o.prov) || o.prov < 0 || o.prov >= PROV.length) { err.push('구니 번호'); continue; }
        if (seen.has(o.prov)) err.push('같은 구니에 행동 둘');
        seen.add(o.prov);
        if (this.owner[o.prov] !== p) err.push('내 구니가 아님');
        if (!(o.kind in LIMIT)) { err.push('행동 종류'); continue; }
        if (++cnt[o.kind] > (o.kind === 'march' ? this.marchLimit() : LIMIT[o.kind])) err.push(o.kind + ' 개수 초과');
        if (o.kind === 'march') {
          if (!NB[o.prov].includes(o.to)) err.push('이웃이 아닌 목적지');
          else if (!this.canMarch(o.prov, o.to)) err.push('태풍: 바다 건너 진군 금지');
          if (!Number.isInteger(o.n) || o.n < 1) err.push('병력 수');
        }
      }
      return err;
    }

    play(move) {
      if (!move || typeof move !== 'object') throw new Error('Illegal move');
      if (this.phase === 'bid') {
        const p = this.current, b = move.gold;
        if (move.type !== 'bid' || !Number.isInteger(b) || b < 0 || b > this.gold[p]) throw new Error('Illegal move');
        this.bids[p] = b; this.current++;
        if (this.current < 4) return [{ type: 'bid', player: p }];
        for (let q = 0; q < 4; q++) this.gold[q] -= this.bids[q];
        this.pickQueue = this.bidOrder(); this.phase = 'pick'; this.current = this.pickQueue[0];
        return [{ type: 'bids', bids: this.bids.slice(), order: this.pickQueue.slice() }];
      }
      if (this.phase === 'pick') {
        const p = this.current, k = move.edict;
        if (move.type !== 'edict' || !this.freeEdicts().includes(k)) throw new Error('Illegal move');
        this.edictOf[p] = k; this.gold[p] += EDICTS[k].gold;
        const ev = [{ type: 'edict', player: p, edict: k }];
        const left = this.pickQueue.filter((q) => this.edictOf[q] === null);
        if (left.length === 1) { const q = left[0], kk = this.freeEdicts()[0]; this.edictOf[q] = kk; this.gold[q] += EDICTS[kk].gold; ev.push({ type: 'edict', player: q, edict: kk, forced: true }); }
        if (this.edictOf.every((x) => x !== null)) { this.phase = 'plan'; this.current = 0; ev.push({ type: 'turn', order: this.marchOrder() }); }
        else this.current = this.pickQueue.find((q) => this.edictOf[q] === null);
        return ev;
      }
      if (this.phase !== 'plan' || move.type !== 'plan') throw new Error('Illegal move');
      const orders = move.orders;
      if (this.planErrors(this.current, orders).length) throw new Error('Illegal move');
      this.plans[this.current] = orders.map((o) => (o.kind === 'march' ? { prov: o.prov, kind: o.kind, to: o.to, n: o.n } : { prov: o.prov, kind: o.kind }));
      const p = this.current;
      this.current++;
      if (this.current < 4) return [{ type: 'planned', player: p }];
      const ev = [];
      this._resolve(ev);
      return ev;
    }

    _resolve(ev) {
      const plans = this.plans;
      ev.push({ type: 'reveal', plans: plans.map((pl) => pl.map((o) => ({ ...o }))) });
      const order = this.marchOrder();
      const kinds = this._kindOrder();
      this.lastOrder = kinds.slice();
      ev.push({ type: 'order', kinds: kinds.slice(), players: order.slice() });
      for (const kind of kinds) {
        ev.push({ type: 'card', kind });
        for (const p of order) for (const o of plans[p]) if (o.kind === kind) this._act(p, o, ev);
      }
      if (this.round % 3 === 0) { this._score(ev); this._flush(ev); }
      if (this.round === ROUNDS) {
        this.isOver = true; this.phase = 'over';
        const best = Math.max(...this.scores);
        this.winners = [0, 1, 2, 3].filter((q) => this.scores[q] === best);
        ev.push({ type: 'gameOver', scores: this.scores.slice(), winners: this.winners.slice() });
        return;
      }
      this.turn = order.slice();
      this.round++; this.plans = [null, null, null, null]; this.current = 0;
      this._startSeason(ev);
    }

    _act(p, o, ev) {
      if (o.kind === 'tax') {
        if (this.owner[o.prov] !== p) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'tax' }); return; }
        const gain = this.taxGain(p, o.prov); this.gold[p] += gain; ev.push({ type: 'tax', player: p, prov: o.prov, gain });
      } else if (o.kind === 'recruit') {
        if (this.owner[o.prov] !== p) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'recruit' }); return; }
        const n = Math.min(this.recruitSize(p), this.reserve[p]);
        if (!n) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'recruit' }); return; }
        this.reserve[p] -= n; this.troops[o.prov] += n; ev.push({ type: 'recruit', player: p, prov: o.prov, n });
      } else if (o.kind === 'march') {
        if (this.owner[o.prov] !== p || this.troops[o.prov] < 2 || !this.canMarch(o.prov, o.to)) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'march' }); return; }
        const n = Math.min(o.n, this.troops[o.prov] - 1);
        if (this.owner[o.to] === p) { this.troops[o.prov] -= n; this.troops[o.to] += n; ev.push({ type: 'move', player: p, from: o.prov, to: o.to, n }); }
        else this._battle(p, o.prov, o.to, n, ev);
      } else if (o.kind === 'build') {
        const cost = this.buildCost(p);
        if (this.owner[o.prov] !== p || this.castle[o.prov] || this.gold[p] < cost) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'build' }); return; }
        this.gold[p] -= cost; this.castle[o.prov] = true; ev.push({ type: 'build', player: p, prov: o.prov, cost });
      }
    }

    // 이번 계절 행동 순서(테스트는 이 함수를 바꿔 끼울 수 있다)
    _kindOrder() { return this._shuffle(KINDS); }

    _drawWell(k) {
      const w = this._shuffle(this.well);
      this.well = w.slice(k);
      return w.slice(0, k);
    }

    _battle(p, from, to, n, ev) {
      const d = this.owner[to], dc = d === null ? GRAY : d, m = this.troops[to];
      const before = this.well.length;
      this.troops[from] -= n;
      for (let i = 0; i < n; i++) this.well.push(p);
      for (let i = 0; i < m; i++) this.well.push(dc);
      this.troops[to] = 0;
      const drawn = this._drawWell(n + m);
      const A = drawn.filter((c) => c === p).length, Dtok = drawn.filter((c) => c === dc).length;
      const bonus = this.castle[to] ? 2 : 0, D = Dtok + bonus, atk = this.edictVal(p, 'atk'), AA = A + atk;
      const win = AA > D;
      const survivors = win ? Math.min(A, AA - D) : Math.min(Dtok, D - AA);
      const winC = win ? p : dc;
      let keep = survivors;
      for (const c of drawn) {
        if (c === winC && keep > 0) { keep--; continue; }
        if (c !== GRAY) this.reserve[c]++;
      }
      if (win) this.owner[to] = p;
      this.troops[to] = survivors;
      ev.push({ type: 'battle', player: p, from, to, n, defender: d, m, drawn: { A, Dtok, bonus, atk, cubes: drawn.slice() }, towerBefore: before, towerAfter: this.well.length, win, survivors });
    }

    regionCounts(r) {
      const c = [0, 0, 0, 0];
      PROV.forEach((pv, i) => { if (pv.region === r && this.owner[i] !== null) c[this.owner[i]]++; });
      return c;
    }

    _score(ev) {
      const gain = [0, 0, 0, 0], detail = [];
      for (let i = 0; i < PROV.length; i++) { const o = this.owner[i]; if (o !== null) gain[o] += 1 + (this.castle[i] ? 1 : 0); }
      for (let r = 0; r < REGIONS.length; r++) {
        const c = this.regionCounts(r);
        const top = Math.max(...c);
        if (!top) { detail.push({ region: r, tops: [], bonus: 0 }); continue; }
        const tops = [0, 1, 2, 3].filter((q) => c[q] === top);
        const bonus = tops.length === 1 ? 3 : 1;
        for (const q of tops) gain[q] += bonus;
        detail.push({ region: r, tops, bonus });
      }
      for (let q = 0; q < 4; q++) this.scores[q] += gain[q];
      ev.push({ type: 'score', round: this.round, gain, scores: this.scores.slice(), regions: detail });
    }

    _flush(ev) {
      for (const c of this.well) if (c !== GRAY) this.reserve[c]++;
      this.well = Array(TOWER_BASE).fill(GRAY);
      ev.push({ type: 'flush' });
    }

    clone() {
      const g = Object.create(DaimyoGame.prototype);
      g.owner = this.owner.slice(); g.troops = this.troops.slice(); g.castle = this.castle.slice();
      g.gold = this.gold.slice(); g.reserve = this.reserve.slice(); g.well = this.well.slice();
      g.round = this.round; g.phase = this.phase; g.current = this.current;
      g.plans = this.plans.map((pl) => (pl ? pl.map((o) => ({ ...o })) : null));
      g.scores = this.scores.slice(); g.isOver = this.isOver; g.winners = this.winners.slice(); g.tiebreak = this.tiebreak.slice();
      g.lastOrder = this.lastOrder ? this.lastOrder.slice() : null;
      g.useEvents = this.useEvents; g.turn = this.turn.slice(); g.eventDeck = this.eventDeck.slice(); g.seasonLog = [];
      g.event = this.event; g.bids = this.bids.slice(); g.edictOf = this.edictOf.slice(); g.pickQueue = this.pickQueue.slice();
      g._rngState = this._rngState;
      return g;
    }
  }

  const api = { EDICTS, EVENTS, isSea, START_TROOPS, START_CASTLES, DaimyoGame, PROV, ROADS, NB, REGIONS, NAMES, CLANS, KINDS, ROUNDS, SUPPLY, GRAY, HOME, CAPITAL, BUILD_COST, TOWER_BASE, MAP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DaimyoEngine = api;
}(typeof self !== 'undefined' ? self : this));
