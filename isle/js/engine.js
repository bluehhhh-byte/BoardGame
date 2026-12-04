(function (root) { 'use strict';

const N = 4;
const TILESET = [1,1,1,2,2,2,2,3,3,3,3,3,4,4,4,4,5,5,5,6];
const BONUS = ['pearl','light','storm'];

const EDGES = [];
for (let r = 0; r <= 4; r++) {
  for (let c = 0; c <= 3; c++) {
    const e = { kind: 'h', r, c, islands: [] };
    if (r > 0) e.islands.push((r-1)*4+c);
    if (r < 4) e.islands.push(r*4+c);
    EDGES.push(e);
  }
}
for (let r = 0; r <= 3; r++) {
  for (let c = 0; c <= 4; c++) {
    const e = { kind: 'v', r, c, islands: [] };
    if (c > 0) e.islands.push(r*4+c-1);
    if (c < 4) e.islands.push(r*4+c);
    EDGES.push(e);
  }
}

const ISLAND_EDGES = [];
for (let r = 0; r < 4; r++) {
  for (let c = 0; c < 4; c++) {
    const i = r*4+c;
    ISLAND_EDGES[i] = [
      r*4+c, (r+1)*4+c, 20+r*5+c, 20+r*5+c+1
    ];
  }
}

class IsleGame {
  constructor(opts = {}) {
    this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
    const bonus = this._shuffle([...Array(8).fill('pearl'), ...Array(5).fill('light'), ...Array(3).fill('storm')]);
    const bags = [this._shuffle(TILESET.slice()), this._shuffle(TILESET.slice())];
    const hands = [[bags[0].pop(), bags[0].pop()], [bags[1].pop(), bags[1].pop()]];
    this.edges = Array(40).fill(null);
    this.owner = Array(16).fill(null);
    this.bonus = bonus;
    this.hands = hands;
    this.bags = bags;
    this.pearls = [0, 0];
    this.current = 0;
    this.turn = 0;
    this.isOver = false;
    this.winner = null;
  }

  _rand() {
    let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  _shuffle(arr) {
    const result = arr.slice();
    for (let j = result.length - 1; j > 0; j--) {
      const k = Math.floor(this._rand() * (j + 1));
      [result[j], result[k]] = [result[k], result[j]];
    }
    return result;
  }

  legalMoves() {
    if (this.isOver) return [];
    const vals = new Set(this.hands[this.current]);
    const moves = [];
    for (let e = 0; e < 40; e++) {
      if (!this.edges[e]) {
        for (const v of vals) {
          moves.push({ edge: e, v });
        }
      }
    }
    return moves;
  }

  islandSums(i) {
    const sums = [0, 0];
    for (const e of ISLAND_EDGES[i]) {
      const t = this.edges[e];
      if (t) sums[t.p] += t.v;
    }
    return sums;
  }

  play(move) {
    if (!move || this.isOver || !Number.isInteger(move.edge) || move.edge < 0 || move.edge >= 40 || this.edges[move.edge] || !this.hands[this.current].includes(move.v)) {
      throw new Error('Illegal move');
    }
    const p = this.current;
    this.edges[move.edge] = { p, v: move.v };
    const idx = this.hands[p].indexOf(move.v);
    this.hands[p].splice(idx, 1);
    this.turn++;
    const events = [{ type: 'place', player: p, edge: move.edge, v: move.v }];
    if (this.bags[p].length > 0) {
      this.hands[p].push(this.bags[p].pop());
      events.push({ type: 'draw', player: p });
    }
    let extra = false;
    for (const i of EDGES[move.edge].islands) {
      if (this.owner[i] === null && ISLAND_EDGES[i].every(e => this.edges[e])) {
        const s = this.islandSums(i);
        this.owner[i] = s[0] > s[1] ? 0 : s[1] > s[0] ? 1 : 2;
        if (this.bonus[i] === 'pearl') {
          this.pearls[p]++;
        } else if (this.bonus[i] === 'light') {
          extra = true;
        }
        events.push({ type: 'claim', island: i, owner: this.owner[i], sums: s, bonus: this.bonus[i], completer: p });
      }
    }
    if (this.turn === 40) {
      this.isOver = true;
      const s = this.scores();
      this.winner = s[0].total !== s[1].total ? (s[0].total > s[1].total ? 0 : 1)
        : s[0].islands !== s[1].islands ? (s[0].islands > s[1].islands ? 0 : 1) : null;
      events.push({ type: 'gameOver', winner: this.winner });
      return events;
    }
    if (extra && this.hands[p].length > 0) {
      events.push({ type: 'extra', player: p });
    } else {
      this.current = this.hands[1 - p].length > 0 ? 1 - p : p;
    }
    return events;
  }

  scores() {
    return [0, 1].map(p => {
      const islands = this.owner.filter(o => o === p).length;
      return { islands, pearls: this.pearls[p], total: islands + this.pearls[p] };
    });
  }

  clone() {
    const g = Object.create(IsleGame.prototype);
    g.edges = this.edges.map(e => e ? { ...e } : null);
    g.owner = this.owner.slice();
    g.bonus = this.bonus.slice();
    g.hands = this.hands.map(h => h.slice());
    g.bags = this.bags.map(b => b.slice());
    g.pearls = this.pearls.slice();
    g.current = this.current;
    g.turn = this.turn;
    g.isOver = this.isOver;
    g.winner = this.winner;
    g._rngState = this._rngState;
    return g;
  }
}

const api = { IsleGame, N, EDGES, ISLAND_EDGES, TILESET, BONUS };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.IsleEngine = api;

}(typeof self !== 'undefined' ? self : this));
