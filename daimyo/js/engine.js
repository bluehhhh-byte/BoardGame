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
      this.round = 1; this.phase = 'plan'; this.current = 0; this.plans = [null, null, null, null];
      this.scores = [0, 0, 0, 0]; this.isOver = false; this.winners = [];
      this.lastOrder = null;
      this._drawTiebreak();
    }

    _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    _shuffle(arr) { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(this._rand() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; }
    // 동률 차례 제비뽑기: tiebreak[k] = k번째로 앞서는 좌석. 계절마다 새로 뽑는다.
    _drawTiebreak() { this.tiebreak = this._shuffle([0, 1, 2, 3]); }

    provCount(p) { let n = 0; for (const o of this.owner) if (o === p) n++; return n; }

    marchOrder() {
      const t = this.tiebreak;
      return [0, 1, 2, 3].sort((a, b) => this.scores[a] - this.scores[b] || this.provCount(a) - this.provCount(b) || t.indexOf(a) - t.indexOf(b));
    }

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
        if (++cnt[o.kind] > LIMIT[o.kind]) err.push(o.kind + ' 개수 초과');
        if (o.kind === 'march') {
          if (!NB[o.prov].includes(o.to)) err.push('이웃이 아닌 목적지');
          if (!Number.isInteger(o.n) || o.n < 1) err.push('병력 수');
        }
      }
      return err;
    }

    play(move) {
      if (this.phase !== 'plan' || !move || move.type !== 'plan') throw new Error('Illegal move');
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
      this.round++; this.plans = [null, null, null, null]; this.current = 0;
      this._drawTiebreak();
    }

    _act(p, o, ev) {
      if (o.kind === 'tax') {
        if (this.owner[o.prov] !== p) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'tax' }); return; }
        const gain = this.castle[o.prov] ? 3 : 2; this.gold[p] += gain; ev.push({ type: 'tax', player: p, prov: o.prov, gain });
      } else if (o.kind === 'recruit') {
        if (this.owner[o.prov] !== p) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'recruit' }); return; }
        const n = Math.min(2, this.reserve[p]);
        if (!n) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'recruit' }); return; }
        this.reserve[p] -= n; this.troops[o.prov] += n; ev.push({ type: 'recruit', player: p, prov: o.prov, n });
      } else if (o.kind === 'march') {
        if (this.owner[o.prov] !== p || this.troops[o.prov] < 2) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'march' }); return; }
        const n = Math.min(o.n, this.troops[o.prov] - 1);
        if (this.owner[o.to] === p) { this.troops[o.prov] -= n; this.troops[o.to] += n; ev.push({ type: 'move', player: p, from: o.prov, to: o.to, n }); }
        else this._battle(p, o.prov, o.to, n, ev);
      } else if (o.kind === 'build') {
        if (this.owner[o.prov] !== p || this.castle[o.prov] || this.gold[p] < BUILD_COST) { ev.push({ type: 'cancel', player: p, prov: o.prov, kind: 'build' }); return; }
        this.gold[p] -= BUILD_COST; this.castle[o.prov] = true; ev.push({ type: 'build', player: p, prov: o.prov });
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
      const bonus = this.castle[to] ? 2 : 0, D = Dtok + bonus;
      const win = A > D;
      const survivors = win ? A - D : Math.min(Dtok, D - A);
      const winC = win ? p : dc;
      let keep = survivors;
      for (const c of drawn) {
        if (c === winC && keep > 0) { keep--; continue; }
        if (c !== GRAY) this.reserve[c]++;
      }
      if (win) this.owner[to] = p;
      this.troops[to] = survivors;
      ev.push({ type: 'battle', player: p, from, to, n, defender: d, m, drawn: { A, Dtok, bonus, cubes: drawn.slice() }, towerBefore: before, towerAfter: this.well.length, win, survivors });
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
      g._rngState = this._rngState;
      return g;
    }
  }

  const api = { START_TROOPS, START_CASTLES, DaimyoGame, PROV, ROADS, NB, REGIONS, NAMES, CLANS, KINDS, ROUNDS, SUPPLY, GRAY, HOME, CAPITAL, BUILD_COST, TOWER_BASE, MAP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DaimyoEngine = api;
}(typeof self !== 'undefined' ? self : this));
