/* 선인장 선반 (Cactus Shelf) 엔진 — 규칙: docs/spec/cactus-rules.md. UMD: 전역 CactusEngine */
(function (root) { 'use strict';

const MAX_CARD = 80;
const ROWS = 3;
const ROW_MAX = 4;
const HAND = 10;
const ROUNDS = 3;
const PLAYERS = 4;

function thorns(v) {
  if (v === 55) return 7;
  if (v % 11 === 0) return 5;
  if (v % 10 === 0) return 3;
  if (v % 5 === 0) return 2;
  return 1;
}

class CactusGame {
  constructor(opts = {}) {
    this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
    this.piles = [[], [], [], []];
    this.pearls = [0, 0, 0, 0];
    this.round = 0;
    this.isOver = false;
    this.winner = null;
    this._queue = [];
    this._deal();
  }

  _rand() {
    let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  _shuffle(arr) {
    let a = arr.slice();
    for (let j = a.length - 1; j > 0; j--) {
      let k = Math.floor(this._rand() * (j + 1));
      [a[j], a[k]] = [a[k], a[j]];
    }
    return a;
  }

  _deal() {
    let d = this._shuffle([...Array(MAX_CARD + 1).keys()].slice(1));
    this.hands = d.slice(0, 40).reduce((acc, card, i) => {
      acc[Math.floor(i / 10)].push(card);
      return acc;
    }, Array.from({ length: PLAYERS }, () => [])).map((h) => h.sort((a, b) => a - b));
    this.rows = [[d[40]], [d[41]], [d[42]]];
    this.deck = d.slice(43);
    this.picks = [null, null, null, null];
    this.trick = 0;
    this.phase = 'pick';
    this.current = 0;
    this.pending = null;
    this._queue = [];
  }

  legalMoves() {
    if (this.isOver) return [];
    if (this.phase === 'pick') {
      return this.hands[this.current].map(card => ({ type: 'pick', card }));
    } else if (this.phase === 'row') {
      return [0, 1, 2].map(row => ({ type: 'row', row }));
    }
    return [];
  }

  play(move) {
    if (!move || typeof move !== 'object' || this.isOver) {
      throw new Error('Illegal move');
    }
    let ev = [];
    if (move.type === 'pick') {
      if (this.phase !== 'pick' || !this.hands[this.current].includes(move.card)) {
        throw new Error('Illegal move');
      }
      let p = this.current;
      this.hands[p] = this.hands[p].filter(card => card !== move.card);
      this.picks[p] = move.card;
      ev.push({ type: 'pick', player: p });
      let next = this.picks.findIndex(x => x === null);
      if (next >= 0) {
        this.current = next;
      } else {
        ev.push({ type: 'reveal', picks: this.picks.slice() });
        this._queue = [0, 1, 2, 3].sort((a, b) => this.picks[a] - this.picks[b]);
        this._resolve(ev);
      }
    } else if (move.type === 'row') {
      if (this.phase !== 'row' || ![0, 1, 2].includes(move.row)) {
        throw new Error('Illegal move');
      }
      let p = this.current;
      let c = this.pending;
      this._take(p, move.row, ev);
      this.rows[move.row] = [c];
      this.pending = null;
      this.phase = 'pick';
      this._queue.shift();
      this._resolve(ev);
    } else {
      throw new Error('Illegal move');
    }
    return ev;
  }

  _take(p, r, ev) {
    let cards = this.rows[r].slice();
    this.piles[p].push(...cards);
    ev.push({ type: 'take', player: p, row: r, cards, thorns: cards.reduce((sum, card) => sum + thorns(card), 0) });
  }

  _resolve(ev) {
    while (this._queue.length) {
      let p = this._queue[0];
      let c = this.picks[p];
      let r = -1;
      let best = -1;
      for (let i = 0; i < 3; i++) {
        let end = this.rows[i][this.rows[i].length - 1];
        if (end < c && end > best) {
          best = end;
          r = i;
        }
      }
      if (r < 0) {
        this.phase = 'row';
        this.current = p;
        this.pending = c;
        ev.push({ type: 'needRow', player: p, card: c });
        return;
      }
      if (this.rows[r].length === ROW_MAX) {
        this._take(p, r, ev);
        this.rows[r] = [c];
      } else {
        this.rows[r].push(c);
        ev.push({ type: 'place', player: p, card: c, row: r });
        if (c === best + 1) {
          this.pearls[p]++;
          ev.push({ type: 'tail', player: p, row: r });
        }
      }
      this._queue.shift();
    }
    // 트릭 끝
    this.picks = [null, null, null, null];
    this.trick++;
    if (this.trick === HAND) {
      ev.push({ type: 'roundEnd', round: this.round });
      this.round++;
      if (this.round === ROUNDS) {
        this.phase = 'over';
        this.isOver = true;
        this.winner = this._winner();
        ev.push({ type: 'gameOver', winner: this.winner, scores: this.scores() });
        return;
      }
      this._deal();
      return;
    }
    this.phase = 'pick';
    this.current = 0;
  }

  score(p) {
    return this.piles[p].reduce((sum, card) => sum + thorns(card), 0) - this.pearls[p];
  }

  scores() {
    return [0, 1, 2, 3].map(p => this.score(p));
  }

  _winner() {
    let s = this.scores();
    let best = Math.min(...s);
    let cand = s.reduce((acc, score, p) => {
      if (score === best) acc.push(p);
      return acc;
    }, []);
    let m = Math.min(...cand.map(p => this.piles[p].length));
    let c2 = cand.filter(p => this.piles[p].length === m);
    return c2.length === 1 ? c2[0] : null;
  }

  clone() {
    let clone = Object.create(CactusGame.prototype);
    clone.piles = this.piles.map(row => row.slice());
    clone.rows = this.rows.map(row => row.slice());
    clone.hands = this.hands.map(hand => hand.slice());
    clone.deck = this.deck.slice();
    clone.picks = this.picks.slice();
    clone.pearls = this.pearls.slice();
    clone._queue = this._queue.slice();
    clone.round = this.round;
    clone.trick = this.trick;
    clone.phase = this.phase;
    clone.current = this.current;
    clone.pending = this.pending;
    clone.isOver = this.isOver;
    clone.winner = this.winner;
    clone._rngState = this._rngState;
    return clone;
  }
}

const api = {
  CactusGame,
  thorns,
  MAX_CARD,
  ROWS,
  ROW_MAX,
  HAND,
  ROUNDS,
  PLAYERS
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.CactusEngine = api;

}(typeof self !== 'undefined' ? self : this));
