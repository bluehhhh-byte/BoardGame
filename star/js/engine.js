/* 별빛 공방 (Starforge) 엔진 — 규칙: docs/spec/star-rules.md. UMD: 전역 StarforgeEngine */
(function (root) {
  'use strict';

  const COLORS = 5, DUST = 5, SIZE = 4, MAX_HOLD = 10, TURN_LIMIT = 120;
  // [단계, 비용(상대 오프셋 → 개수, 0 = 자기 색), 별, 왕관, 능력]
  const PATTERNS = [
    [0, { 1: 1, 2: 1, 3: 1, 4: 1 }, 0, 0, null], [0, { 1: 2, 2: 1 }, 0, 1, null], [0, { 2: 2, 3: 1 }, 0, 0, 'again'],
    [0, { 1: 3 }, 1, 0, null], [0, { 3: 2, 4: 2 }, 1, 0, null],
    [1, { 1: 3, 2: 2, 3: 1 }, 2, 0, null], [1, { 2: 4, 4: 1 }, 2, 1, null], [1, { 0: 3, 1: 3 }, 2, 0, 'steal'], [1, { 3: 5 }, 3, 0, null],
    [2, { 1: 3, 2: 3, 3: 3, 4: 2 }, 4, 1, null], [2, { 0: 2, 4: 6 }, 5, 0, null],
  ];
  const CARDS = [];
  for (const [tier, costs, stars, crowns, ability] of PATTERNS) {
    for (let color = 0; color < COLORS; color++) {
      const cost = [0, 0, 0, 0, 0];
      for (const k of Object.keys(costs)) cost[(color + Number(k)) % 5] += costs[k];
      CARDS.push({ id: CARDS.length, tier, color, stars, crowns, cost, ability });
    }
  }
  const MARKET_SIZE = [4, 3, 2];

  const keyOf = (m) => {
    if (!m || typeof m !== 'object') return '';
    if (m.type === 'take') return JSON.stringify({ type: 'take', cells: m.cells });
    if (m.type === 'reserve') return JSON.stringify({ type: 'reserve', card: m.card, dust: m.dust === undefined ? null : m.dust });
    if (m.type === 'build') return JSON.stringify({ type: 'build', card: m.card, steal: m.steal === undefined ? null : m.steal });
    if (m.type === 'pass') return JSON.stringify({ type: 'pass' });
    return '';
  };

  class StarGame {
    constructor(opts = {}) {
      this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
      const bag = this._shuffle([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5]);
      this.crystals = [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]];
      bag.splice(bag.lastIndexOf(5), 1);
      this.crystals[1][5] = 1; // 후공 보정
      this.grid = [];
      for (let i = 0; i < 16; i++) this.grid.push(bag.pop());
      this.bag = bag;
      this.decks = [0, 1, 2].map((t) => this._shuffle(CARDS.filter((c) => c.tier === t).map((c) => c.id)));
      this.market = [0, 1, 2].map((t) => Array.from({ length: MARKET_SIZE[t] }, () => this.decks[t].pop()));
      this.bonus = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
      this.stars = [0, 0];
      this.crowns = [0, 0];
      this.reserved = [[], []];
      this.built = [[], []];
      this.current = 0;
      this.turn = 0;
      this.passes = 0;
      this.isOver = false;
      this.winner = null;
      this.endReason = null;
    }

    _rand() {
      let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0);
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    _shuffle(arr) {
      const a = arr.slice();
      for (let j = a.length - 1; j > 0; j--) {
        const k = Math.floor(this._rand() * (j + 1));
        [a[j], a[k]] = [a[k], a[j]];
      }
      return a;
    }

    held(p) { let s = 0; for (const x of this.crystals[p]) s += x; return s; }

    _pay(p, id) {
      const card = CARDS[id];
      const paid = [0, 0, 0, 0, 0, 0];
      let short = 0;
      for (let c = 0; c < COLORS; c++) {
        const n = Math.max(0, card.cost[c] - this.bonus[p][c]);
        const payC = Math.min(n, this.crystals[p][c]);
        paid[c] = payC;
        short += n - payC;
      }
      paid[5] = short;
      return paid;
    }

    canAfford(p, id) { return this._pay(p, id)[5] <= this.crystals[p][5]; }

    legalMoves() {
      if (this.isOver) return [];
      const p = this.current, o = 1 - p;
      const h = this.held(p);
      const moves = [];
      // (a) 채굴
      for (let i = 0; i < 16; i++) {
        const r = Math.floor(i / 4), c = i % 4;
        for (const d of [1, 4]) {
          for (let L = 1; L <= 3; L++) {
            if (L === 1 && d === 4) continue;
            if (d === 1 ? c + L - 1 > 3 : r + L - 1 > 3) break;
            const cells = [];
            let ok = true;
            for (let k = 0; k < L; k++) {
              const j = i + d * k, v = this.grid[j];
              if (v === null || v === DUST) { ok = false; break; }
              cells.push(j);
            }
            if (!ok) break;
            if (h + L > MAX_HOLD) break;
            moves.push({ type: 'take', cells });
          }
        }
      }
      // (b) 예약
      if (this.reserved[p].length < 3) {
        const ds = [];
        this.grid.forEach((v, i) => { if (v === DUST) ds.push(i); });
        for (const row of this.market) for (const id of row) {
          if (id === null) continue;
          if (ds.length && h < MAX_HOLD) for (const i of ds) moves.push({ type: 'reserve', card: id, dust: i });
          else moves.push({ type: 'reserve', card: id, dust: null });
        }
      }
      // (c) 건설
      const cands = [];
      for (const row of this.market) for (const id of row) if (id !== null) cands.push(id);
      for (const id of this.reserved[p]) cands.push(id);
      for (const id of cands) {
        if (!this.canAfford(p, id)) continue;
        if (CARDS[id].ability === 'steal') {
          const paid = this._pay(p, id);
          const after = h - paid.reduce((a, b) => a + b, 0);
          const colors = [];
          if (after + 1 <= MAX_HOLD) for (let c = 0; c < COLORS; c++) if (this.crystals[o][c] > 0) colors.push(c);
          if (colors.length) for (const c of colors) moves.push({ type: 'build', card: id, steal: c });
          else moves.push({ type: 'build', card: id, steal: null });
        } else moves.push({ type: 'build', card: id, steal: null });
      }
      if (!moves.length) moves.push({ type: 'pass' });
      return moves;
    }

    _refillSlot(id) {
      const t = CARDS[id].tier;
      const k = this.market[t].indexOf(id);
      if (k < 0) return false;
      this.market[t][k] = this.decks[t].length ? this.decks[t].pop() : null;
      return true;
    }

    _settle() {
      for (let c = 0; c < SIZE; c++) {
        const vals = [];
        for (let r = 0; r < SIZE; r++) { const v = this.grid[r * 4 + c]; if (v !== null) vals.push(v); }
        let k = vals.length - 1;
        for (let r = SIZE - 1; r >= 0; r--) this.grid[r * 4 + c] = k >= 0 ? vals[k--] : null;
      }
      for (let i = 0; i < 16; i++) if (this.grid[i] === null) this.grid[i] = this.bag.length ? this.bag.pop() : null;
    }

    play(move) {
      const key = keyOf(move);
      if (!key || this.isOver || !this.legalMoves().some((m) => keyOf(m) === key)) throw new Error('Illegal move');
      const p = this.current;
      const events = [];
      let again = false;
      if (move.type === 'take') {
        const colors = move.cells.map((i) => this.grid[i]);
        for (const i of move.cells) { this.crystals[p][this.grid[i]]++; this.grid[i] = null; }
        events.push({ type: 'take', player: p, cells: move.cells.slice(), colors });
        this.passes = 0;
      } else if (move.type === 'reserve') {
        this._refillSlot(move.card);
        this.reserved[p].push(move.card);
        const dust = move.dust === undefined ? null : move.dust;
        if (dust !== null) { this.grid[dust] = null; this.crystals[p][DUST]++; }
        events.push({ type: 'reserve', player: p, card: move.card, dust });
        this.passes = 0;
      } else if (move.type === 'build') {
        const card = CARDS[move.card];
        const paid = this._pay(p, move.card);
        for (let k = 0; k < 6; k++) {
          this.crystals[p][k] -= paid[k];
          for (let n = 0; n < paid[k]; n++) this.bag.splice(Math.floor(this._rand() * (this.bag.length + 1)), 0, k);
        }
        const ri = this.reserved[p].indexOf(move.card);
        if (ri >= 0) this.reserved[p].splice(ri, 1); else this._refillSlot(move.card);
        this.built[p].push(move.card);
        this.bonus[p][card.color]++;
        this.stars[p] += card.stars;
        this.crowns[p] += card.crowns;
        events.push({ type: 'build', player: p, card: move.card, paid });
        const steal = move.steal === undefined ? null : move.steal;
        if (card.ability === 'steal' && steal !== null) {
          this.crystals[1 - p][steal]--; this.crystals[p][steal]++;
          events.push({ type: 'steal', player: p, color: steal });
        }
        if (card.ability === 'again') again = true;
        this.passes = 0;
      } else {
        this.passes++;
        events.push({ type: 'pass', player: p });
      }
      this._settle();
      this.turn++;

      let reason = null, winner = null;
      if (this.stars[p] >= 15) { reason = 'stars'; winner = p; }
      else if (this.crowns[p] >= 5) { reason = 'crowns'; winner = p; }
      else if (this.passes >= 2 || this.turn >= TURN_LIMIT) {
        reason = 'limit';
        for (const k of ['stars', 'crowns']) if (winner === null && this[k][0] !== this[k][1]) winner = this[k][0] > this[k][1] ? 0 : 1;
        if (winner === null && this.built[0].length !== this.built[1].length) winner = this.built[0].length > this.built[1].length ? 0 : 1;
      }
      if (reason) {
        this.isOver = true; this.winner = winner; this.endReason = reason;
        events.push({ type: 'gameOver', winner, reason });
        return events;
      }
      if (again) events.push({ type: 'again', player: p });
      else this.current = 1 - p;
      return events;
    }

    clone() {
      const g = Object.create(StarGame.prototype);
      g._rngState = this._rngState;
      g.grid = this.grid.slice();
      g.bag = this.bag.slice();
      g.market = this.market.map((r) => r.slice());
      g.decks = this.decks.map((r) => r.slice());
      g.crystals = this.crystals.map((r) => r.slice());
      g.bonus = this.bonus.map((r) => r.slice());
      g.stars = this.stars.slice();
      g.crowns = this.crowns.slice();
      g.reserved = this.reserved.map((r) => r.slice());
      g.built = this.built.map((r) => r.slice());
      g.current = this.current; g.turn = this.turn; g.passes = this.passes;
      g.isOver = this.isOver; g.winner = this.winner; g.endReason = this.endReason;
      return g;
    }
  }

  const api = { StarGame, CARDS, COLORS, DUST, SIZE, MAX_HOLD, TURN_LIMIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.StarforgeEngine = api;
}(typeof self !== 'undefined' ? self : this));
