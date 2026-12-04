/* 모자이크 광장 (Mosaic Plaza) 엔진 — 규칙: docs/spec/plaza-rules.md. UMD: 전역 PlazaEngine */
(function (root) { 'use strict';

const SIZE = 8;
const DESIGNS = 30;
const WILD = 30;
const CRACK = 31;
const CORNERS = [0, 7, 56, 63];
const GEMS = [27, 28, 35, 36];
const TARGET = 3;
const HAND = 6;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

function mulberry(st) {
  let a = (st.s = (st.s + 0x6D2B79F5) | 0);
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffleWith(arr, st) {
  let a = arr.slice();
  for (let j = a.length - 1; j > 0; j--) {
    let k = Math.floor(mulberry(st) * (j + 1));
    [a[j], a[k]] = [a[k], a[j]];
  }
  return a;
}

let st = { s: 1919 };
let ds = shuffleWith([...Array(DESIGNS).keys(), ...Array(DESIGNS).keys()], st);
let BOARD = Array(64).fill(null);
let k = 0;
for (let i = 0; i < 64; i++) {
  if (CORNERS.includes(i)) {
    BOARD[i] = -1;
  } else {
    BOARD[i] = ds[k++];
  }
}

let POS = Array(DESIGNS).fill(null).map(() => []);
for (let i = 0; i < 64; i++) {
  if (BOARD[i] >= 0) {
    POS[BOARD[i]].push(i);
  }
}

class PlazaGame {
  constructor(opts = {}) {
    this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
    let base = [];
    for (let d = 0; d < DESIGNS; d++) {
      base.push(d, d);
    }
    for (let i = 0; i < 4; i++) base.push(WILD);
    for (let i = 0; i < 4; i++) base.push(CRACK);
    this.deck = this._shuffle(base);
    this.hands = [[], []];
    for (let i = 0; i < HAND; i++) this.hands[0].push(this.deck.pop());
    for (let i = 0; i < HAND; i++) this.hands[1].push(this.deck.pop());
    this.hands[0].sort((a, b) => a - b);
    this.hands[1].sort((a, b) => a - b);
    this.cells = Array(64).fill(null);
    this.discard = [];
    this.current = 0;
    this.turn = 0;
    this.swapped = false;
    this.passes = 0;
    this.patterns = [[], []];
    this.score = [0, 0];
    this.isOver = false;
    this.winner = null;
  }

  _rand() {
    let st = { s: this._rngState };
    let v = mulberry(st);
    this._rngState = st.s;
    return v;
  }

  _shuffle(arr) {
    let a = arr.slice();
    for (let j = a.length - 1; j > 0; j--) {
      let k = Math.floor(this._rand() * (j + 1));
      [a[j], a[k]] = [a[k], a[j]];
    }
    return a;
  }

  isLocked(i) {
    let p = this.cells[i];
    if (p === null) return false;
    return this.patterns[p].some(pt => pt.includes(i));
  }

  _uses(card) {
    let p = this.current;
    let o = 1 - p;
    let moves = [];
    if (card < DESIGNS) {
      for (let cell of POS[card]) {
        if (this.cells[cell] === null) {
          moves.push({ type: 'place', card, cell });
        }
      }
    } else if (card === WILD) {
      for (let i = 0; i < 64; i++) {
        if (!CORNERS.includes(i) && this.cells[i] === null) {
          moves.push({ type: 'place', card: WILD, cell: i });
        }
      }
    } else if (card === CRACK) {
      for (let i = 0; i < 64; i++) {
        if (this.cells[i] === o && !this.isLocked(i)) {
          moves.push({ type: 'remove', card: CRACK, cell: i });
        }
      }
    }
    return moves;
  }

  legalMoves() {
    if (this.isOver) return [];
    let ms = [];
    for (let c of [...new Set(this.hands[this.current])].sort((a, b) => a - b)) {
      let u = this._uses(c);
      if (u.length > 0) {
        ms.push(...u);
      } else if (!this.swapped && this.deck.length > 0) {
        ms.push({ type: 'swap', card: c });
      }
    }
    if (ms.length === 0) {
      ms.push({ type: 'pass' });
    }
    return ms;
  }

  play(move) {
    if (!move || typeof move !== 'object' || this.isOver) {
      throw new Error('Illegal move');
    }
    let legal = this.legalMoves().some(m => m.type === move.type && m.card === move.card && m.cell === move.cell);
    if (!legal) {
      throw new Error('Illegal move');
    }
    let ev = [];
    let p = this.current;
    if (move.type === 'place') {
      let idx = this.hands[p].indexOf(move.card);
      this.hands[p].splice(idx, 1);
      this.discard.push(move.card);
      this.cells[move.cell] = p;
      this.passes = 0;
      ev.push({ type: 'place', player: p, card: move.card, cell: move.cell });
      this._patterns(move.cell, p, ev);
      if (this.score[p] >= TARGET) {
        this.isOver = true;
        this.winner = p;
        ev.push({ type: 'gameOver', winner: p, score: this.score.slice() });
      } else {
        this._endTurn(ev, true);
      }
    } else if (move.type === 'remove') {
      let idx = this.hands[p].indexOf(CRACK);
      this.hands[p].splice(idx, 1);
      this.discard.push(CRACK);
      let victim = this.cells[move.cell];
      this.cells[move.cell] = null;
      this.passes = 0;
      ev.push({ type: 'remove', player: p, cell: move.cell, victim });
      this._endTurn(ev, true);
    } else if (move.type === 'swap') {
      let idx = this.hands[p].indexOf(move.card);
      this.hands[p].splice(idx, 1);
      this.discard.push(move.card);
      this.hands[p].push(this.deck.pop());
      this.hands[p].sort((a, b) => a - b);
      this.swapped = true;
      ev.push({ type: 'swap', player: p, card: move.card });
    } else if (move.type === 'pass') {
      this.passes++;
      ev.push({ type: 'pass', player: p });
      this._endTurn(ev, false);
    }
    return ev;
  }

  _endTurn(ev, draw) {
    let p = this.current;
    if (draw && this.deck.length > 0) {
      this.hands[p].push(this.deck.pop());
      this.hands[p].sort((a, b) => a - b);
      ev.push({ type: 'draw', player: p, n: 1 });
    }
    this.turn++;
    this.swapped = false;
    this.current = 1 - p;
    if (this.passes >= 2 || this.hands[this.current].length === 0) {
      this.isOver = true;
      let s0 = this.cells.filter(c => c === 0).length;
      let s1 = this.cells.filter(c => c === 1).length;
      this.winner = this.score[0] !== this.score[1] ? (this.score[0] > this.score[1] ? 0 : 1) : s0 !== s1 ? (s0 > s1 ? 0 : 1) : null;
      ev.push({ type: 'gameOver', winner: this.winner, score: this.score.slice() });
    }
  }

  _patterns(x, p, ev) {
    let r0 = Math.floor(x / SIZE);
    let c0 = x % SIZE;
    for (let [dr, dc] of DIRS) {
      for (let off = -4; off <= 0; off++) {
        let cells5 = [];
        let ok = true;
        for (let k = 0; k < 5; k++) {
          let r = r0 + (off + k) * dr;
          let c = c0 + (off + k) * dc;
          if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) {
            ok = false;
            break;
          }
          let i = r * SIZE + c;
          if (!CORNERS.includes(i) && this.cells[i] !== p) {
            ok = false;
            break;
          }
          cells5.push(i);
        }
        if (!ok) continue;
        let sorted = cells5.slice().sort((a, b) => a - b);
        let overlap = this.patterns[p].some(pt => sorted.filter(i => pt.includes(i)).length >= 2);
        if (overlap) continue;
        this.patterns[p].push(sorted);
        let gem = sorted.some(i => GEMS.includes(i));
        let pts = gem ? 2 : 1;
        this.score[p] += pts;
        ev.push({ type: 'pattern', player: p, cells: sorted, gem, points: pts });
      }
    }
  }

  clone() {
    let clone = Object.create(PlazaGame.prototype);
    clone.cells = this.cells.slice();
    clone.deck = this.deck.slice();
    clone.discard = this.discard.slice();
    clone.score = this.score.slice();
    clone.hands = this.hands.map(hand => hand.slice());
    clone.patterns = this.patterns.map(patterns => patterns.map(pattern => pattern.slice()));
    clone.current = this.current;
    clone.turn = this.turn;
    clone.swapped = this.swapped;
    clone.passes = this.passes;
    clone.isOver = this.isOver;
    clone.winner = this.winner;
    clone._rngState = this._rngState;
    return clone;
  }
}

const api = { PlazaGame, SIZE, DESIGNS, WILD, CRACK, CORNERS, GEMS, BOARD, POS, TARGET, HAND };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.PlazaEngine = api;

}(typeof self !== 'undefined' ? self : this));
