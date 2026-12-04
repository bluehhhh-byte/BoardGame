/* 항구 상회 (Harbor Guilds) 엔진 — 규칙: docs/spec/harbor-rules.md. UMD: 전역 HarborEngine */
(function (root) {
  'use strict';
  const COLS = 9, ROWS = 6, CELLS = 54, HAND = 5, SHARES = 10, SAFE = 11, END_SIZE = 25, START_MONEY = 30, NCO = 5, LOOSE = 5;
  const TIER = [0, 0, 1, 1, 2];
  function base(size) {
    if (size <= 2) return 2;
    if (size <= 5) return size;
    if (size <= 10) return 6;
    if (size <= 20) return 7;
    if (size <= 30) return 8;
    return 9;
  }
  const price = (k, size) => base(size) + TIER[k];
  const cellName = (i) => `${(i % COLS) + 1}${'ABCDEF'[Math.floor(i / COLS)]}`;
  function nbs(i) {
    const r = Math.floor(i / COLS), c = i % COLS, out = [];
    if (r > 0) out.push(i - COLS);
    if (r < ROWS - 1) out.push(i + COLS);
    if (c > 0) out.push(i - 1);
    if (c < COLS - 1) out.push(i + 1);
    return out;
  }

  class HarborGame {
    constructor(opts = {}) {
      this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
      this.deck = this._shuffle([...Array(CELLS).keys()]);
      this.hands = [[], [], []];
      for (let p = 0; p < 3; p++) { for (let i = 0; i < HAND; i++) this.hands[p].push(this.deck.pop()); this.hands[p].sort((a, b) => a - b); }
      this.board = Array(CELLS).fill(null);
      this.size = [0, 0, 0, 0, 0];
      this.money = [START_MONEY, START_MONEY, START_MONEY];
      this.shares = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
      this.bank = [SHARES, SHARES, SHARES, SHARES, SHARES];
      this.current = 0; this.phase = 'place'; this.turn = 0; this.stuck = 0; this.isOver = false; this.winners = [];
    }

    _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    _shuffle(arr) { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(this._rand() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; }

    analyze(t) {
      const cs = new Set(); let hasLoose = false;
      for (const n of nbs(t)) { const v = this.board[n]; if (v === LOOSE) hasLoose = true; else if (v !== null) cs.add(v); }
      const companies = [...cs].sort((a, b) => a - b);
      if (!companies.length) {
        if (!hasLoose) return { kind: 'loose', companies };
        return { kind: this.size.some((s) => s === 0) ? 'found' : 'blocked', companies };
      }
      if (companies.length === 1) return { kind: 'grow', companies };
      if (companies.filter((k) => this.size[k] >= SAFE).length >= 2) return { kind: 'dead', companies };
      let survivor = companies[0];
      for (const k of companies) if (this.size[k] > this.size[survivor] || (this.size[k] === this.size[survivor] && k > survivor)) survivor = k;
      return { kind: 'merge', companies, survivor };
    }

    _buyOptions() {
      const p = this.current, out = [], counts = [0, 0, 0, 0, 0];
      const rec = (k, total, cost) => {
        if (k === NCO) { out.push({ type: 'buy', counts: counts.slice() }); return; }
        if (this.size[k] === 0) { rec(k + 1, total, cost); return; }
        const pr = price(k, this.size[k]);
        for (let n = 0; total + n <= 3 && n <= this.bank[k] && cost + n * pr <= this.money[p]; n++) {
          counts[k] = n; rec(k + 1, total + n, cost + n * pr);
        }
        counts[k] = 0;
      };
      rec(0, 0, 0);
      return out;
    }

    legalMoves() {
      if (this.isOver) return [];
      if (this.phase === 'buy') return this._buyOptions();
      const ms = [];
      for (const t of this.hands[this.current]) {
        const a = this.analyze(t);
        if (a.kind === 'dead' || a.kind === 'blocked') continue;
        if (a.kind === 'found') { for (let k = 0; k < NCO; k++) if (this.size[k] === 0) ms.push({ type: 'place', tile: t, found: k }); }
        else ms.push({ type: 'place', tile: t });
      }
      return ms.length ? ms : [{ type: 'skip' }];
    }

    /** 놓은 타일 t와 이어진 외톨이 전부를 상회 k로 */
    _absorb(t, k) {
      const st = [t]; this.board[t] = k; let n = 1;
      while (st.length) { const x = st.pop(); for (const y of nbs(x)) if (this.board[y] === LOOSE) { this.board[y] = k; n++; st.push(y); } }
      this.size[k] += n;
    }

    _bonus(k, pr, ev) {
      const pay = [0, 0, 0], held = this.shares.map((s) => s[k]);
      const top = Math.max(...held);
      if (top > 0) {
        const maj = 10 * pr, min = 5 * pr;
        const firsts = [0, 1, 2].filter((q) => held[q] === top);
        if (firsts.length >= 2) firsts.forEach((q) => { pay[q] += Math.floor((maj + min) / firsts.length); });
        else {
          pay[firsts[0]] += maj;
          const rest = held.filter((h, q) => q !== firsts[0] && h > 0);
          if (!rest.length) pay[firsts[0]] += min;
          else { const sec = Math.max(...rest); const seconds = [0, 1, 2].filter((q) => q !== firsts[0] && held[q] === sec); seconds.forEach((q) => { pay[q] += Math.floor(min / seconds.length); }); }
        }
      }
      for (let q = 0; q < 3; q++) this.money[q] += pay[q];
      ev.push({ type: 'bonus', k, price: pr, pay });
    }

    _sellAll(k, pr) {
      const sold = [0, 0, 0];
      for (let q = 0; q < 3; q++) { sold[q] = this.shares[q][k]; this.money[q] += sold[q] * pr; this.bank[k] += sold[q]; this.shares[q][k] = 0; }
      return sold;
    }

    play(move) {
      if (!move || typeof move !== 'object' || this.isOver) throw new Error('Illegal move');
      const p = this.current, ev = [];
      if (this.phase === 'place') {
        const ok = this.legalMoves().some((m) => m.type === move.type && m.tile === move.tile && m.found === move.found);
        if (!ok) throw new Error('Illegal move');
        if (move.type === 'skip') {
          ev.push({ type: 'skip', player: p });
          this.stuck = this.deck.length ? 0 : this.stuck + 1;
          this.phase = 'buy';
          return ev;
        }
        const t = move.tile, a = this.analyze(t);
        this.hands[p].splice(this.hands[p].indexOf(t), 1);
        ev.push({ type: 'place', player: p, tile: t });
        if (a.kind === 'loose') this.board[t] = LOOSE;
        else if (a.kind === 'found') {
          const k = move.found; this._absorb(t, k);
          ev.push({ type: 'found', player: p, k, size: this.size[k] });
          if (this.bank[k] > 0) { this.shares[p][k]++; this.bank[k]--; }
        } else if (a.kind === 'grow') {
          const k = a.companies[0]; this._absorb(t, k);
          ev.push({ type: 'grow', k, size: this.size[k] });
        } else {
          const s = a.survivor;
          const defunct = a.companies.filter((k) => k !== s).sort((x, y) => this.size[y] - this.size[x] || y - x);
          for (const d of defunct) {
            const pr = price(d, this.size[d]);
            this._bonus(d, pr, ev);
            const sold = this._sellAll(d, pr);
            ev.push({ type: 'merge', survivor: s, defunct: d, price: pr, sold });
            for (let i = 0; i < CELLS; i++) if (this.board[i] === d) this.board[i] = s;
            this.size[s] += this.size[d]; this.size[d] = 0;
          }
          this._absorb(t, s);
        }
        this.stuck = 0;
        this.phase = 'buy';
        return ev;
      }
      // buy
      const c = move.counts;
      if (move.type !== 'buy' || !Array.isArray(c) || !this._buyOptions().some((m) => m.counts.join() === c.join())) throw new Error('Illegal move');
      let cost = 0;
      for (let k = 0; k < NCO; k++) if (c[k]) { const pr = price(k, this.size[k]); cost += c[k] * pr; this.shares[p][k] += c[k]; this.bank[k] -= c[k]; }
      this.money[p] -= cost;
      ev.push({ type: 'buy', player: p, counts: c.slice(), cost });
      // 차례 마치기
      const dead = this.hands[p].filter((t) => this.analyze(t).kind === 'dead');
      if (dead.length) { this.hands[p] = this.hands[p].filter((t) => !dead.includes(t)); ev.push({ type: 'dead', player: p, tiles: dead }); }
      let n = 0;
      while (this.hands[p].length < HAND && this.deck.length) { this.hands[p].push(this.deck.pop()); n++; }
      this.hands[p].sort((a, b) => a - b);
      if (n) ev.push({ type: 'draw', player: p, n });
      const active = this.size.filter((s) => s > 0);
      const end = this.size.some((s) => s >= END_SIZE) || (active.length > 0 && active.every((s) => s >= SAFE)) || this.stuck >= 3 ||
        (!this.deck.length && this.hands.every((h) => !h.length));
      if (end) { this._final(ev); return ev; }
      this.turn++; this.current = (p + 1) % 3; this.phase = 'place';
      return ev;
    }

    _final(ev) {
      for (let k = 0; k < NCO; k++) if (this.size[k] > 0) {
        const pr = price(k, this.size[k]);
        this._bonus(k, pr, ev);
        this._sellAll(k, pr);
      }
      this.isOver = true;
      const best = Math.max(...this.money);
      this.winners = [0, 1, 2].filter((q) => this.money[q] === best);
      ev.push({ type: 'gameOver', money: this.money.slice(), winners: this.winners.slice() });
    }

    clone() {
      const g = Object.create(HarborGame.prototype);
      g.board = this.board.slice(); g.size = this.size.slice(); g.hands = this.hands.map((h) => h.slice()); g.deck = this.deck.slice();
      g.money = this.money.slice(); g.shares = this.shares.map((s) => s.slice()); g.bank = this.bank.slice();
      g.current = this.current; g.phase = this.phase; g.turn = this.turn; g.stuck = this.stuck; g.isOver = this.isOver; g.winners = this.winners.slice();
      g._rngState = this._rngState;
      return g;
    }
  }

  const api = { HarborGame, COLS, ROWS, CELLS, HAND, SHARES, SAFE, END_SIZE, START_MONEY, NCO, TIER, LOOSE, price, cellName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HarborEngine = api;
}(typeof self !== 'undefined' ? self : this));
