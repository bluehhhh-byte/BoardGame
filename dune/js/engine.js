/* 사막 대상 (Dune Caravan) 엔진 — 규칙: docs/spec/dune-rules.md. UMD: 전역 DuneEngine */
(function (root) {
  'use strict';
  const ROUNDS = 12, HAND_MAX = 3, TABLE_MAX = 10;
  const CELL = [[0, 1], [0, 2], [0, 3], [1, 4], [2, 4], [3, 4], [4, 3], [4, 2], [4, 1], [3, 0], [2, 0], [1, 0]];
  const OPP = [8, 7, 6, 11, 10, 9, 2, 1, 0, 5, 4, 3];
  const ACTIONS = [{ gain: [2, 0, 0, 0] }, { gain: [0, 1, 0, 0] }, { gain: [0, 0, 1, 0] }, { gain: [0, 0, 0, 1] }, { gain: [1, 1, 0, 0] }, { build: true },
    { gain: [1, 0, 1, 0] }, { gain: [0, 1, 1, 0] }, { draw: true }, { gain: [0, 0, 2, 0] }, { gain: [0, 0, 0, 1] }, { build: true }];
  const COL_OF = { 0: 1, 1: 2, 2: 3, 8: 1, 7: 2, 6: 3 };
  const ROW_OF = { 3: 1, 4: 2, 5: 3, 11: 1, 10: 2, 9: 3 };
  const CARDS = [];
  for (let t = 0; t < 5; t++) for (let k = 0; k < 8; k++) {
    const n = [2, 2, 3, 3, 3, 4, 4, 5][k], pts = [1, 1, 2, 2, 2, 3, 3, 4][k];
    const cost = [0, 0, 0], off = (t + k) % 3;
    for (let j = 0; j < n; j++) cost[(off + j) % 3]++;
    CARDS.push({ id: t * 8 + k, tribe: t, cost, pts });
  }

  class DuneGame {
    constructor(opts = {}) {
      this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
      this.deck = this._shuffle([...Array(40).keys()]);
      this.center = [];
      for (let i = 0; i < 9; i++) this.center.push(this.deck.pop());
      this.hands = [[], []]; this.table = [[], []];
      this.goods = [[1, 1, 1, 1], [1, 1, 1, 1]];
      this.caravans = Array(12).fill(null);
      this.storm = 0; this.round = 0; this.start = 0; this.current = 0; this.placed = [0, 0];
      this.phase = 'place'; this.pending = null; this.isOver = false; this.winner = null; this._queue = [];
    }

    _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    _shuffle(arr) { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(this._rand() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; }

    canAfford(p, id) {
      const c = CARDS[id].cost, g = this.goods[p];
      let need = 0; for (let k = 0; k < 3; k++) need += Math.max(0, c[k] - g[k]);
      return need <= g[3];
    }
    _pay(p, id) {
      const c = CARDS[id].cost, g = this.goods[p];
      for (let k = 0; k < 3; k++) { const use = Math.min(g[k], c[k]); g[k] -= use; g[3] -= c[k] - use; }
    }
    claims(p) {
      const C = [], R = [];
      for (let a = 0; a < 12; a++) if (this.caravans[a] === p) {
        if (COL_OF[a] !== undefined) C.push(COL_OF[a]);
        if (ROW_OF[a] !== undefined) R.push(ROW_OF[a]);
      }
      const out = new Set();
      for (const r of R) for (const c of C) out.add((r - 1) * 3 + (c - 1));
      return [...out].sort((x, y) => x - y);
    }
    _canPlace(a) { return this.caravans[a] === null && a !== this.storm && this.caravans[OPP[a]] !== 1 - this.current; }

    legalMoves() {
      if (this.isOver) return [];
      if (this.phase === 'place') {
        const ms = [];
        for (let a = 0; a < 12; a++) if (this._canPlace(a)) ms.push({ type: 'place', a });
        return ms.length ? ms : [{ type: 'skip' }];
      }
      const p = this.pending.p;
      if (this.phase === 'build') {
        const ms = this.hands[p].filter((id) => this.canAfford(p, id)).map((id) => ({ type: 'build', card: id }));
        ms.push({ type: 'build', card: null });
        return ms;
      }
      const id = this.center[this.pending.ci], ms = [];
      if (this.canAfford(p, id) && this.table[p].length < TABLE_MAX) ms.push({ type: 'claim', act: 'buy' });
      if (this.hands[p].length < HAND_MAX) ms.push({ type: 'claim', act: 'hold' });
      ms.push({ type: 'claim', act: 'skip' });
      return ms;
    }

    play(move) {
      if (!move || typeof move !== 'object' || this.isOver) throw new Error('Illegal move');
      if (!this.legalMoves().some((m) => m.type === move.type && m.a === move.a && m.card === move.card && m.act === move.act)) throw new Error('Illegal move');
      const ev = [], p = this.current;
      if (move.type === 'place' || move.type === 'skip') {
        if (move.type === 'place') { this.caravans[move.a] = p; ev.push({ type: 'place', player: p, a: move.a }); } else ev.push({ type: 'skip', player: p });
        this.placed[p]++;
        const o = 1 - p;
        if (this.placed[o] < 3) this.current = o;
        else if (this.placed[p] < 3) this.current = p;
        else { this._startResolve(); this._run(ev); }
        return ev;
      }
      if (move.type === 'build') {
        if (move.card !== null) {
          this._pay(p, move.card);
          this.hands[p].splice(this.hands[p].indexOf(move.card), 1);
          this.table[p].push(move.card);
        }
        ev.push({ type: 'build', player: p, card: move.card });
        this.pending = null; this._run(ev);
        return ev;
      }
      const ci = this.pending.ci, id = this.center[ci];
      if (move.act === 'buy') { this._pay(p, id); this.table[p].push(id); this.center[ci] = null; ev.push({ type: 'buy', player: p, ci, card: id }); }
      else if (move.act === 'hold') { this.hands[p].push(id); this.center[ci] = null; ev.push({ type: 'hold', player: p, ci, card: id }); }
      else ev.push({ type: 'pass', player: p, ci });
      this.pending = null; this._run(ev);
      return ev;
    }

    _startResolve() {
      this._queue = [];
      for (const p of [this.start, 1 - this.start]) {
        for (let a = 0; a < 12; a++) if (this.caravans[a] === p) this._queue.push({ p, a });
        for (const ci of this.claims(p)) this._queue.push({ p, ci });
      }
    }

    _run(ev) {
      while (this._queue.length) {
        const t = this._queue.shift();
        if (t.ci !== undefined) {
          if (this.center[t.ci] !== null) { this.phase = 'claim'; this.current = t.p; this.pending = { p: t.p, kind: 'claim', ci: t.ci }; return; }
          continue;
        }
        const act = ACTIONS[t.a];
        if (act.gain) {
          for (let k = 0; k < 4; k++) this.goods[t.p][k] += act.gain[k];
          ev.push({ type: 'gain', player: t.p, a: t.a, gain: act.gain.slice() });
        } else if (act.draw) {
          if (this.deck.length && this.hands[t.p].length < HAND_MAX) { const c = this.deck.pop(); this.hands[t.p].push(c); ev.push({ type: 'draw', player: t.p, a: t.a, card: c }); }
          else ev.push({ type: 'draw', player: t.p, a: t.a, card: null });
        } else if (this.table[t.p].length < TABLE_MAX && this.hands[t.p].some((id) => this.canAfford(t.p, id))) {
          this.phase = 'build'; this.current = t.p; this.pending = { p: t.p, kind: 'build', a: t.a }; return;
        }
      }
      this._endRound(ev);
    }

    _endRound(ev) {
      for (let ci = 0; ci < 9; ci++) if (this.center[ci] === null) this.center[ci] = this.deck.length ? this.deck.pop() : null;
      this.caravans = Array(12).fill(null);
      ev.push({ type: 'roundEnd', round: this.round });
      this.round++; this.pending = null;
      if (this.round >= ROUNDS || this.table[0].length >= TABLE_MAX || this.table[1].length >= TABLE_MAX) {
        this.isOver = true; this.phase = 'over';
        const s = this.scores(), t0 = this.table[0].length, t1 = this.table[1].length;
        this.winner = s[0] !== s[1] ? (s[0] > s[1] ? 0 : 1) : t0 !== t1 ? (t0 > t1 ? 0 : 1) : null;
        ev.push({ type: 'gameOver', winner: this.winner, scores: s });
        return;
      }
      this.storm = this.round % 12; this.start = this.round % 2; this.current = this.start; this.placed = [0, 0]; this.phase = 'place';
    }

    scores() {
      return [0, 1].map((p) => {
        const cnt = [0, 0, 0, 0, 0]; let pts = 0;
        for (const id of this.table[p]) { pts += CARDS[id].pts; cnt[CARDS[id].tribe]++; }
        return pts + 4 * Math.min(...cnt) + Math.floor(this.goods[p][3] / 2);
      });
    }

    clone() {
      const c = Object.create(DuneGame.prototype);
      c.deck = this.deck.slice(); c.center = this.center.slice(); c.caravans = this.caravans.slice(); c.placed = this.placed.slice();
      c.hands = this.hands.map((h) => h.slice()); c.table = this.table.map((h) => h.slice()); c.goods = this.goods.map((h) => h.slice());
      c.pending = this.pending ? { ...this.pending } : null; c._queue = this._queue.map((t) => ({ ...t }));
      c.storm = this.storm; c.round = this.round; c.start = this.start; c.current = this.current; c.phase = this.phase;
      c.isOver = this.isOver; c.winner = this.winner; c._rngState = this._rngState;
      return c;
    }
  }

  const api = { DuneGame, CARDS, CELL, OPP, ACTIONS, ROUNDS, HAND_MAX, TABLE_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DuneEngine = api;
}(typeof self !== 'undefined' ? self : this));
