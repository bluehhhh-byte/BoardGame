/* 가로등 골목 (Gaslight Lane) 엔진 — 규칙: docs/spec/gaslight-rules.md. UMD: 전역 GaslightEngine */
(function (root) { 'use strict';

const SIZE = 6;
const LAMPS = 2;
const PIECES = [
  [[0,0]],
  [[0,0],[0,1]],
  [[0,0],[0,1],[0,2]],
  [[0,0],[1,0],[1,1]],
  [[0,0],[0,1],[0,2],[0,3]],
  [[0,0],[1,0],[2,0],[2,1]],
  [[0,0],[0,1],[0,2],[1,1]],
  [[0,1],[0,2],[1,0],[1,1]],
  [[0,0],[0,1],[1,0],[1,1]]
];

function oris(cells) {
  let out = [], keys = new Set();
  for (const flip of [false, true]) for (let rot = 0; rot < 4; rot++) {
    let cs = cells.map(([r,c]) => [r, flip ? -c : c]);
    for (let k = 0; k < rot; k++) cs = cs.map(([r,c]) => [c, -r]);
    const mr = Math.min(...cs.map(x=>x[0])), mc = Math.min(...cs.map(x=>x[1]));
    cs = cs.map(([r,c]) => [r-mr, c-mc]).sort((a,b) => a[0]-b[0] || a[1]-b[1]);
    const key = cs.map(x=>x.join(',')).join('|');
    if (!keys.has(key)) { keys.add(key); out.push(cs); }
  }
  return out;
}

const ORIS = PIECES.map(oris);

class GaslightGame {
  constructor(opts = {}) {
    this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
    this.bag = this._shuffle([0,0,0,0,0,0,1,1,1,1,1,1,2,2,2,2,2,2]);
    this.colors = Array(36);
    for (let i = 0; i < 18; i++) {
      this.colors[i] = this.bag[i];
      this.colors[35 - i] = this.bag[i] === 2 ? 2 : 1 - this.bag[i];
    }
    this.own = Array(36).fill(null);
    this.pid = Array(36).fill(-1);
    this.used = [Array(9).fill(false), Array(9).fill(false)];
    this.lamps = [LAMPS, LAMPS];
    this.current = 0;
    this.turn = 0;
    this.passes = 0;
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
    let arrCopy = arr.slice();
    for (let j = arrCopy.length - 1; j > 0; j--) {
      let k = Math.floor(this._rand() * (j + 1));
      [arrCopy[j], arrCopy[k]] = [arrCopy[k], arrCopy[j]];
    }
    return arrCopy;
  }

  _cells(piece, ori, at) {
    let r0 = Math.floor(at / 6), c0 = at % 6;
    if (!ORIS[piece] || !ORIS[piece][ori]) return null;
    let cs = ORIS[piece][ori].map(([r, c]) => [r0 + r, c0 + c]);
    if (cs.some(([r, c]) => r < 0 || r >= SIZE || c < 0 || c >= SIZE)) return null;
    return cs.map(([r, c]) => r * SIZE + c).sort((a, b) => a - b);
  }

  _okPiece(piece, ori, at) {
    if (piece < 0 || piece >= PIECES.length || at < 0 || at >= SIZE * SIZE) return false;
    if (this.used[this.current][piece]) return false;
    let cs = this._cells(piece, ori, at);
    if (!cs) return false;
    return cs.every(i => this.own[i] === null && (this.colors[i] === this.current || this.colors[i] === 2));
  }

  legalMoves() {
    if (this.isOver) return [];
    let ms = [];
    for (let piece = 0; piece < PIECES.length; piece++) {
      for (let ori = 0; ori < ORIS[piece].length; ori++) {
        for (let at = 0; at < SIZE * SIZE; at++) {
          if (this._okPiece(piece, ori, at)) {
            ms.push({ type: 'piece', piece, ori, at });
          }
        }
      }
    }
    if (this.lamps[this.current] > 0) {
      for (let i = 0; i < SIZE * SIZE; i++) {
        if (this.own[i] === null) {
          ms.push({ type: 'lamp', cell: i });
        }
      }
    }
    ms.push({ type: 'pass' });
    return ms;
  }

  play(move) {
    if (!move || typeof move !== 'object' || this.isOver) {
      throw new Error('Illegal move');
    }
    let p = this.current, ev = [];
    if (move.type === 'piece') {
      if (!this._okPiece(move.piece, move.ori, move.at)) {
        throw new Error('Illegal move');
      }
      let cs = this._cells(move.piece, move.ori, move.at);
      cs.forEach(i => {
        this.own[i] = p;
        this.pid[i] = move.piece;
      });
      this.used[p][move.piece] = true;
      this.passes = 0;
      ev.push({ type: 'piece', player: p, piece: move.piece, cells: cs });
    } else if (move.type === 'lamp') {
      if (move.cell < 0 || move.cell >= SIZE * SIZE || this.own[move.cell] !== null || this.lamps[p] <= 0) {
        throw new Error('Illegal move');
      }
      this.own[move.cell] = 'L';
      this.lamps[p]--;
      this.passes = 0;
      ev.push({ type: 'lamp', player: p, cell: move.cell });
    } else if (move.type === 'pass') {
      this.passes++;
      ev.push({ type: 'pass', player: p });
    } else {
      throw new Error('Illegal move');
    }
    this.turn++;
    this.current = 1 - p;
    if (this.passes >= 2) {
      this.isOver = true;
      let s = this.scores();
      let left = q => PIECES.reduce((a, pc, k) => a + (this.used[q][k] ? 0 : pc.length), 0);
      this.winner = s[0] !== s[1] ? (s[0] > s[1] ? 0 : 1) : left(0) !== left(1) ? (left(0) < left(1) ? 0 : 1) : 1; // 완전 동점이면 후공(좌석 1) 승리 — 선공 우위 보정
      ev.push({ type: 'gameOver', winner: this.winner, scores: s });
    }
    return ev;
  }

  _nb(i) {
    let r = Math.floor(i / SIZE), c = i % SIZE;
    let nb = [];
    if (r > 0) nb.push(i - SIZE);
    if (r < SIZE - 1) nb.push(i + SIZE);
    if (c > 0) nb.push(i - 1);
    if (c < SIZE - 1) nb.push(i + 1);
    return nb;
  }

  detail(p) {
    let group = 0, light = 0;
    let visited = Array(36).fill(false);
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (this.own[i] === p && !visited[i]) {
        let stack = [i], size = 0;
        while (stack.length > 0) {
          let j = stack.pop();
          if (!visited[j]) {
            visited[j] = true;
            size++;
            this._nb(j).forEach(k => {
              if (this.own[k] === p && !visited[k]) {
                stack.push(k);
              }
            });
          }
        }
        group = Math.max(group, size);
      }
    }
    for (let k = 0; k < PIECES.length; k++) {
      if (this.used[p][k]) {
        for (let i = 0; i < SIZE * SIZE; i++) {
          if (this.own[i] === p && this.pid[i] === k) {
            if (this._nb(i).some(j => this.own[j] === 'L')) {
              light += PIECES[k].length;
              break;
            }
          }
        }
      }
    }
    return { group, light, total: group + light };
  }

  scores() {
    return [this.detail(0).total, this.detail(1).total];
  }

  clone() {
    let clone = Object.create(GaslightGame.prototype);
    clone.colors = this.colors.slice();
    clone.own = this.own.slice();
    clone.pid = this.pid.slice();
    clone.lamps = this.lamps.slice();
    clone.used = this.used.map(arr => arr.slice());
    clone.current = this.current;
    clone.turn = this.turn;
    clone.passes = this.passes;
    clone.isOver = this.isOver;
    clone.winner = this.winner;
    clone._rngState = this._rngState;
    return clone;
  }
}

const api = { GaslightGame, SIZE, PIECES, ORIS, LAMPS };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.GaslightEngine = api;

}(typeof self !== 'undefined' ? self : this));
