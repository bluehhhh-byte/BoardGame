/* 정원사의 시간 (Garden Time) 엔진 — 규칙: docs/spec/garden-rules.md. UMD: 전역 GardenEngine */
(function (root) {
  'use strict';

  const START_SEEDS = 8; // 5였을 때 AI끼리 선공 승률 ~59% → 8로 50.8%
  const SIZE = 8, END = 40, ROCK = -1, PATCH = -2, BONUS_ROWS = 3, BONUS_PTS = 5;
  const HARVEST = [5, 10, 15, 20, 25, 30, 35, 40];
  const PATCHES = [12, 18, 24, 30, 36];
  // [모양, 씨앗, 시간, 꽃]
  const SHAPES = [
    [['##'], 2, 1, 0], [['###'], 2, 2, 0], [['#.', '##'], 1, 3, 0], [['####'], 3, 3, 1], [['##', '##'], 6, 5, 2], [['###', '.#.'], 2, 2, 0],
    [['.##', '##.'], 3, 2, 1], [['#..', '###'], 4, 2, 1], [['#####'], 7, 1, 1], [['#...', '####'], 4, 4, 1], [['##', '##', '#.'], 5, 3, 1],
    [['###', '.#.', '.#.'], 5, 5, 2], [['#.#', '###'], 1, 2, 0], [['#..', '#..', '###'], 6, 4, 2], [['#..', '##.', '.##'], 3, 3, 1],
    [['.#.', '###', '.#.'], 5, 4, 2], [['##.', '.#.', '.##'], 2, 3, 0], [['.#..', '####'], 3, 4, 1], [['##..', '.###'], 2, 2, 0],
    [['###', '###'], 8, 6, 3], [['#....', '#####'], 7, 2, 2], [['.#.', '###', '#.#'], 4, 6, 2], [['#...#', '#####'], 1, 4, 0], [['#.#', '###', '#.#'], 10, 5, 3],
  ];
  const PIECES = SHAPES.map(([shape, seeds, time, blooms], id) => {
    const cells = [];
    shape.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c] === '#') cells.push([r, c]); });
    return { id, shape, cells, seeds, time, blooms };
  });
  const norm = (pts) => {
    const mr = Math.min(...pts.map((p) => p[0])), mc = Math.min(...pts.map((p) => p[1]));
    return pts.map(([r, c]) => [r - mr, c - mc]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  const ORIENTS = PIECES.map((P) => {
    const seen = new Set(), out = [];
    for (const flip of [false, true]) {
      for (let rot = 0; rot < 4; rot++) {
        let pts = P.cells.map(([r, c]) => (flip ? [r, -c] : [r, c]));
        for (let k = 0; k < rot; k++) pts = pts.map(([r, c]) => [c, -r]);
        const n = norm(pts), key = JSON.stringify(n);
        if (!seen.has(key)) { seen.add(key); out.push(n); }
      }
    }
    return out;
  });

  const keyOf = (m) => {
    if (!m || typeof m !== 'object') return '';
    if (m.type === 'buy') return 'b' + m.k + ',' + m.o + ',' + m.r + ',' + m.c;
    if (m.type === 'patch') return 'p' + m.cell;
    if (m.type === 'rest') return 'r';
    return '';
  };

  class GardenGame {
    constructor(opts = {}) {
      this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
      const rocks = [];
      while (rocks.length < 3) { const i = Math.floor(this._rand() * 64); if (!rocks.includes(i)) rocks.push(i); }
      rocks.sort((a, b) => a - b);
      this.rocks = rocks;
      this.ring = this._shuffle(Array.from({ length: PIECES.length }, (_, i) => i));
      this.pos = 0;
      this.boards = [0, 1].map(() => { const b = Array(64).fill(null); for (const i of rocks) b[i] = ROCK; return b; });
      this.seeds = [START_SEEDS, START_SEEDS];
      this.time = [0, 0];
      this.blooms = [0, 0];
      this.pending = [0, 0];
      this.patchTaken = PATCHES.map(() => false);
      this.bonus = null;
      this.firstEnd = null;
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
      const a = arr.slice();
      for (let j = a.length - 1; j > 0; j--) {
        const k = Math.floor(this._rand() * (j + 1));
        [a[j], a[k]] = [a[k], a[j]];
      }
      return a;
    }

    cellsOf(id, o, r, c) { return ORIENTS[id][o].map(([dr, dc]) => (r + dr) * SIZE + (c + dc)); }

    _fits(p, id, o, r, c) {
      const sh = ORIENTS[id][o];
      if (!sh) return false;
      for (const [dr, dc] of sh) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= SIZE || cc < 0 || cc >= SIZE || this.boards[p][rr * SIZE + cc] !== null) return false;
      }
      return true;
    }

    choices() {
      const n = Math.min(3, this.ring.length), out = [];
      for (let k = 0; k < n; k++) out.push({ k, id: this.ring[(this.pos + k) % this.ring.length] });
      return out;
    }

    legalMoves() {
      if (this.isOver) return [];
      const p = this.current, moves = [];
      if (this.pending[p] > 0) {
        this.boards[p].forEach((v, i) => { if (v === null) moves.push({ type: 'patch', cell: i }); });
        return moves;
      }
      for (const { k, id } of this.choices()) {
        if (this.seeds[p] < PIECES[id].seeds) continue;
        for (let o = 0; o < ORIENTS[id].length; o++) {
          for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (this._fits(p, id, o, r, c)) moves.push({ type: 'buy', k, o, r, c });
        }
      }
      moves.push({ type: 'rest' });
      return moves;
    }

    _advance(p, to, ev) {
      const from = this.time[p];
      for (const h of HARVEST) if (from < h && h <= to) { this.seeds[p] += this.blooms[p]; ev.push({ type: 'harvest', player: p, seeds: this.blooms[p] }); }
      PATCHES.forEach((x, j) => {
        if (from < x && x <= to && !this.patchTaken[j]) { this.patchTaken[j] = true; this.pending[p]++; ev.push({ type: 'patch', player: p }); }
      });
      this.time[p] = to;
      if (to === END && this.firstEnd === null) this.firstEnd = p;
    }

    play(move) {
      const key = keyOf(move);
      if (!key || this.isOver || !this.legalMoves().some((m) => keyOf(m) === key)) throw new Error('Illegal move');
      const p = this.current, o = 1 - p, ev = [];
      if (move.type === 'buy') {
        const idx = (this.pos + move.k) % this.ring.length, id = this.ring[idx], P = PIECES[id];
        const cells = this.cellsOf(id, move.o, move.r, move.c);
        for (const i of cells) this.boards[p][i] = id;
        this.seeds[p] -= P.seeds;
        this.blooms[p] += P.blooms;
        this.ring.splice(idx, 1);
        this.pos = this.ring.length ? idx % this.ring.length : 0;
        ev.push({ type: 'buy', player: p, id, cells });
        this._advance(p, Math.min(END, this.time[p] + P.time), ev);
      } else if (move.type === 'rest') {
        const to = Math.min(END, this.time[o] + 1), steps = to - this.time[p];
        this.seeds[p] += steps;
        ev.push({ type: 'rest', player: p, steps });
        this._advance(p, to, ev);
      } else {
        this.boards[p][move.cell] = PATCH;
        this.pending[p]--;
        ev.push({ type: 'placePatch', player: p, cell: move.cell });
      }
      this.turn++;
      if (this.pending[p] > 0 && !this.boards[p].includes(null)) { this.pending[p] = 0; ev.push({ type: 'patchLost', player: p }); }
      if (move.type !== 'rest' && this.bonus === null) {
        let full = 0;
        for (let r = 0; r < SIZE; r++) { let ok = true; for (let c = 0; c < SIZE; c++) if (this.boards[p][r * SIZE + c] === null) { ok = false; break; } if (ok) full++; }
        if (full >= BONUS_ROWS) { this.bonus = p; ev.push({ type: 'bonus', player: p }); }
      }
      if (this.pending[p] > 0) this.current = p;
      else if (this.time[0] === END && this.time[1] === END) {
        this.isOver = true;
        const s = this.scores();
        this.winner = s[0].total > s[1].total ? 0 : s[1].total > s[0].total ? 1 : this.firstEnd;
        ev.push({ type: 'gameOver', winner: this.winner, scores: s });
      } else if (this.time[p] === END) this.current = o;
      else if (this.time[o] === END) this.current = p;
      else this.current = this.time[p] < this.time[o] ? p : this.time[p] > this.time[o] ? o : p;
      return ev;
    }

    scores() {
      return [0, 1].map((p) => {
        const empty = this.boards[p].filter((v) => v === null).length;
        const bonus = this.bonus === p ? BONUS_PTS : 0;
        return { seeds: this.seeds[p], empty, bonus, total: this.seeds[p] - empty * 2 + bonus };
      });
    }

    clone() {
      const g = Object.create(GardenGame.prototype);
      g._rngState = this._rngState;
      g.boards = this.boards.map((b) => b.slice());
      g.rocks = this.rocks.slice();
      g.ring = this.ring.slice();
      g.pos = this.pos;
      g.seeds = this.seeds.slice(); g.time = this.time.slice(); g.blooms = this.blooms.slice(); g.pending = this.pending.slice();
      g.patchTaken = this.patchTaken.slice();
      g.bonus = this.bonus; g.firstEnd = this.firstEnd;
      g.current = this.current; g.turn = this.turn; g.isOver = this.isOver; g.winner = this.winner;
      return g;
    }
  }

  const api = { GardenGame, PIECES, ORIENTS, SIZE, END, HARVEST, PATCHES, ROCK, PATCH, BONUS_ROWS, BONUS_PTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GardenEngine = api;
}(typeof self !== 'undefined' ? self : this));
