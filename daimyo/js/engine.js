/* 안개의 다이묘 (Daimyo of Mist) 엔진 — 규칙: docs/spec/daimyo-rules.md. UMD: 전역 DaimyoEngine */
(function (root) {
  'use strict';
  const PROV = [
    ['설봉', 0, 30, 10], ['백하', 0, 55, 8], ['청송', 0, 78, 14], ['운곡', 0, 45, 25],
    ['동림', 1, 82, 32], ['해안', 1, 90, 50], ['금천', 1, 70, 48], ['홍엽', 1, 80, 68], ['송포', 1, 62, 64],
    ['서산', 2, 15, 30], ['장원', 2, 25, 48], ['월계', 2, 40, 42], ['학야', 2, 12, 65], ['묵림', 2, 35, 62],
    ['남천', 3, 30, 82], ['노을', 3, 50, 78], ['황포', 3, 68, 86], ['산호', 3, 48, 92],
  ].map(([name, region, x, y]) => ({ name, region, x, y }));
  const ROADS = [[0, 1], [1, 2], [0, 3], [1, 3], [2, 3], [0, 9], [2, 4], [3, 11], [3, 6], [4, 5], [4, 6], [5, 6], [5, 7], [6, 7], [6, 8], [7, 8], [6, 11], [8, 15], [7, 16], [8, 13],
    [9, 10], [9, 11], [10, 11], [10, 12], [10, 13], [11, 13], [12, 13], [12, 14], [13, 14], [13, 15], [14, 15], [15, 16], [14, 17], [15, 17], [16, 17]];
  const NB = PROV.map((_, i) => ROADS.filter((r) => r.includes(i)).map((r) => (r[0] === i ? r[1] : r[0])).sort((a, b) => a - b));
  const REGIONS = ['북', '동', '서', '남'];
  const NAMES = ['나', '다케루', '세이란', '하야테'];
  const ROUNDS = 6, SUPPLY = 25, GRAY = 4, START_GOLD = 4, WELL_BASE = 5, MAX_ORDERS = 4, BUILD_COST = 3;
  const HOME = [[9, 10, 12], [0, 1, 2], [4, 5, 7], [14, 16, 17]];
  const LIMIT = { tax: 1, recruit: 1, march: 2, build: 1 };

  class DaimyoGame {
    constructor(opts = {}) {
      this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
      this.owner = Array(PROV.length).fill(null);
      this.troops = Array(PROV.length).fill(2);
      this.castle = Array(PROV.length).fill(false);
      HOME.forEach((ps, p) => ps.forEach((i) => { this.owner[i] = p; }));
      this.troops[3] = 1; // 운곡: 낭인 1 (북 다케루 보정)
      this.gold = [START_GOLD, START_GOLD, START_GOLD, START_GOLD];
      this.reserve = [0, 1, 2, 3].map(() => SUPPLY - 6);
      this.well = Array(WELL_BASE).fill(GRAY);
      this.round = 1; this.phase = 'plan'; this.current = 0; this.plans = [null, null, null, null];
      this.scores = [0, 0, 0, 0]; this.isOver = false; this.winners = [];
      this._drawTiebreak();
    }

    // 동률 진군 순서 제비뽑기: tiebreak[k] = k번째로 앞서는 좌석. 계절마다 새로 뽑는다.
    _drawTiebreak() { this.tiebreak = this._shuffle([0, 1, 2, 3]); }

    _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    _shuffle(arr) { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(this._rand() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; }

    provCount(p) { return this.owner.filter((o) => o === p).length; }

    marchOrder() {
      const t = this.tiebreak;
      return [0, 1, 2, 3].sort((a, b) => this.scores[a] - this.scores[b] || this.provCount(a) - this.provCount(b) || t.indexOf(a) - t.indexOf(b));
    }

    planErrors(p, orders) {
      const err = [];
      if (!Array.isArray(orders)) return ['계획이 배열이 아님'];
      if (orders.length > MAX_ORDERS) err.push('명령은 4개까지');
      const seen = new Set(), cnt = { tax: 0, recruit: 0, march: 0, build: 0 };
      for (const o of orders) {
        if (!o || typeof o !== 'object' || !Number.isInteger(o.prov) || o.prov < 0 || o.prov >= PROV.length) { err.push('구니 번호'); continue; }
        if (seen.has(o.prov)) err.push('같은 구니에 명령 둘');
        seen.add(o.prov);
        if (this.owner[o.prov] !== p) err.push('내 구니가 아님');
        if (!(o.kind in LIMIT)) { err.push('명령 종류'); continue; }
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
      for (let p = 0; p < 4; p++) for (const o of plans[p]) if (o.kind === 'tax' && this.owner[o.prov] === p) {
        const gain = this.castle[o.prov] ? 3 : 2; this.gold[p] += gain; ev.push({ type: 'tax', player: p, prov: o.prov, gain });
      }
      for (let p = 0; p < 4; p++) for (const o of plans[p]) if (o.kind === 'recruit' && this.owner[o.prov] === p) {
        const n = Math.min(2, this.reserve[p]); if (!n) continue;
        this.reserve[p] -= n; this.troops[o.prov] += n; ev.push({ type: 'recruit', player: p, prov: o.prov, n });
      }
      for (const p of this.marchOrder()) for (const o of plans[p]) if (o.kind === 'march') {
        if (this.owner[o.prov] !== p || this.troops[o.prov] < 2) { ev.push({ type: 'cancel', player: p, prov: o.prov }); continue; }
        const n = Math.min(o.n, this.troops[o.prov] - 1);
        if (this.owner[o.to] === p) { this.troops[o.prov] -= n; this.troops[o.to] += n; ev.push({ type: 'move', player: p, from: o.prov, to: o.to, n }); }
        else this._battle(p, o.prov, o.to, n, ev);
      }
      for (let p = 0; p < 4; p++) for (const o of plans[p]) if (o.kind === 'build' && this.owner[o.prov] === p && !this.castle[o.prov] && this.gold[p] >= BUILD_COST) {
        this.gold[p] -= BUILD_COST; this.castle[o.prov] = true; ev.push({ type: 'build', player: p, prov: o.prov });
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

    _drawWell(k) {
      const w = this._shuffle(this.well);
      this.well = w.slice(k);
      return w.slice(0, k);
    }

    _battle(p, from, to, n, ev) {
      const d = this.owner[to], dc = d === null ? GRAY : d, m = this.troops[to];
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
      ev.push({ type: 'battle', player: p, from, to, n, defender: d, m, drawn: { A, Dtok, bonus }, win, survivors });
    }

    _score(ev) {
      const gain = [0, 0, 0, 0];
      for (let i = 0; i < PROV.length; i++) { const o = this.owner[i]; if (o !== null) gain[o] += 1 + (this.castle[i] ? 1 : 0); }
      for (let r = 0; r < REGIONS.length; r++) {
        const c = [0, 0, 0, 0];
        PROV.forEach((pv, i) => { if (pv.region === r && this.owner[i] !== null) c[this.owner[i]]++; });
        const top = Math.max(...c);
        if (!top) continue;
        const tops = [0, 1, 2, 3].filter((q) => c[q] === top);
        for (const q of tops) gain[q] += tops.length === 1 ? 3 : 1;
      }
      for (let q = 0; q < 4; q++) this.scores[q] += gain[q];
      ev.push({ type: 'score', round: this.round, gain, scores: this.scores.slice() });
    }

    _flush(ev) {
      for (const c of this.well) if (c !== GRAY) this.reserve[c]++;
      this.well = Array(WELL_BASE).fill(GRAY);
      ev.push({ type: 'flush' });
    }

    clone() {
      const g = Object.create(DaimyoGame.prototype);
      g.owner = this.owner.slice(); g.troops = this.troops.slice(); g.castle = this.castle.slice();
      g.gold = this.gold.slice(); g.reserve = this.reserve.slice(); g.well = this.well.slice();
      g.round = this.round; g.phase = this.phase; g.current = this.current;
      g.plans = this.plans.map((pl) => (pl ? pl.map((o) => ({ ...o })) : null));
      g.scores = this.scores.slice(); g.isOver = this.isOver; g.winners = this.winners.slice(); g.tiebreak = this.tiebreak.slice();
      g._rngState = this._rngState;
      return g;
    }
  }

  const api = { DaimyoGame, PROV, ROADS, NB, REGIONS, NAMES, ROUNDS, SUPPLY, GRAY, HOME, BUILD_COST };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DaimyoEngine = api;
}(typeof self !== 'undefined' ? self : this));
