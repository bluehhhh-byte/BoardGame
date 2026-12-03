/* 등롱 잇기 (Lantern Lines) 엔진 — 규칙: docs/spec/lantern-rules.md. UMD: 전역 LanternEngine */
(function (root) {
  'use strict';

  const RADIUS = 3;
  const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const LINE_DIRS = [[1, 0], [0, 1], [1, -1]]; // 세 축
  const CELLS = [];
  for (let r = -RADIUS; r <= RADIUS; r++) {
    for (let q = -RADIUS; q <= RADIUS; q++) {
      if (Math.abs(q + r) <= RADIUS) CELLS.push({ q, r });
    }
  }
  const INDEX = new Map(CELLS.map((c, i) => [c.q + ',' + c.r, i]));
  const cellIndex = (q, r) => { const i = INDEX.get(q + ',' + r); return i === undefined ? -1 : i; };
  const NB = CELLS.map(({ q, r }) => DIRS.map(([dq, dr]) => cellIndex(q + dq, r + dr)).filter((i) => i >= 0));
  const neighbors = (i) => NB[i].slice();
  const CENTER = cellIndex(0, 0);

  function mulberry32(state) {
    let a = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return { state: a, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
  }

  class LanternGame {
    constructor(opts = {}) {
      this._rngState = (opts.seed === undefined ? (Date.now() & 0x7fffffff) : opts.seed) >>> 0;
      this.board = new Array(CELLS.length).fill(null);
      this.hands = [[], []];
      this.decks = [[], []];
      this.played = [[], []];
      this.current = 0;
      this.turn = 0;
      this.passes = 0;
      this.isOver = false;
      this.winner = null;
      this.endReason = null;
      this.winLine = [];
      for (let p = 0; p < 2; p++) {
        const d = [];
        for (let v = 1; v <= 9; v++) d.push(v, v);
        for (let j = d.length - 1; j > 0; j--) {
          const k = Math.floor(this._rand() * (j + 1));
          [d[j], d[k]] = [d[k], d[j]];
        }
        this.decks[p] = d;
        this.hands[p] = [d.pop(), d.pop()];
      }
    }

    _rand() {
      const r = mulberry32(this._rngState);
      this._rngState = r.state >>> 0;
      return r.value;
    }

    _movesFor(p) {
      const hand = this.hands[p];
      if (!hand.length) return [];
      const vals = [...new Set(hand)];
      const empty = this.board.every((c) => c === null);
      const out = [];
      if (empty) {
        for (const v of vals) out.push({ cell: CENTER, v });
        return out;
      }
      for (let i = 0; i < CELLS.length; i++) {
        const top = this.board[i];
        if (top === null) {
          if (NB[i].some((n) => this.board[n] !== null)) for (const v of vals) out.push({ cell: i, v });
        } else {
          for (const v of vals) if (v > top.v) out.push({ cell: i, v });
        }
      }
      return out;
    }

    legalMoves() {
      if (this.isOver) return [];
      return this._movesFor(this.current);
    }

    play(move) {
      if (this.isOver) throw new Error('Game over');
      const p = this.current;
      if (!move || !this._movesFor(p).some((m) => m.cell === move.cell && m.v === move.v)) throw new Error('Illegal move');
      const { cell, v } = move;
      const events = [];
      const covered = this.board[cell] ? { p: this.board[cell].p, v: this.board[cell].v } : null;
      this.board[cell] = { p, v };
      this.hands[p].splice(this.hands[p].indexOf(v), 1);
      this.played[p].push(v);
      this.turn++;
      this.passes = 0;
      events.push({ type: 'place', player: p, cell, v, covered });
      if (this.decks[p].length) {
        const card = this.decks[p].pop();
        this.hands[p].push(card);
        events.push({ type: 'draw', player: p });
      }
      const line = this._lineThrough(cell, p);
      if (line) {
        this.isOver = true; this.winner = p; this.endReason = 'line'; this.winLine = line;
        events.push({ type: 'gameOver', winner: p, reason: 'line', line: line.slice() });
        return events;
      }
      // 다음 사람. 둘 곳이 없으면 패스, 둘 다 없으면 소진 판정.
      let next = 1 - p;
      if (!this._movesFor(next).length) {
        events.push({ type: 'pass', player: next });
        this.passes++;
        if (!this._movesFor(p).length) {
          this.passes++;
          events.push({ type: 'pass', player: p });
          this._finishExhausted(events);
          return events;
        }
        next = p;
      }
      this.current = next;
      return events;
    }

    _finishExhausted(events) {
      const s = this.scores();
      let w = null;
      for (const k of ['longest', 'cells', 'sum']) {
        if (s[0][k] !== s[1][k]) { w = s[0][k] > s[1][k] ? 0 : 1; break; }
      }
      this.isOver = true; this.winner = w; this.endReason = 'exhausted'; this.winLine = [];
      events.push({ type: 'gameOver', winner: w, reason: 'exhausted', line: [] });
    }

    _run(i, dq, dr, p) {
      const out = [];
      let { q, r } = CELLS[i];
      for (;;) {
        q += dq; r += dr;
        const j = cellIndex(q, r);
        if (j < 0 || !this.board[j] || this.board[j].p !== p) break;
        out.push(j);
      }
      return out;
    }

    _lineThrough(cell, p) {
      for (const [dq, dr] of LINE_DIRS) {
        const back = this._run(cell, -dq, -dr, p).reverse();
        const fwd = this._run(cell, dq, dr, p);
        const line = [...back, cell, ...fwd];
        if (line.length >= 4) {
          // 놓은 칸을 포함한 연속 4칸
          const at = back.length;
          const start = Math.max(0, Math.min(at, line.length - 4));
          return line.slice(start, start + 4);
        }
      }
      return null;
    }

    longestLine(p) {
      let best = 0;
      for (let i = 0; i < CELLS.length; i++) {
        const c = this.board[i];
        if (!c || c.p !== p) continue;
        for (const [dq, dr] of LINE_DIRS) {
          const prev = cellIndex(CELLS[i].q - dq, CELLS[i].r - dr);
          if (prev >= 0 && this.board[prev] && this.board[prev].p === p) continue; // 줄의 시작에서만 센다
          const len = 1 + this._run(i, dq, dr, p).length;
          if (len > best) best = len;
        }
      }
      return best;
    }

    scores() {
      return [0, 1].map((p) => {
        let cells = 0, sum = 0;
        for (const c of this.board) if (c && c.p === p) { cells++; sum += c.v; }
        return { longest: this.longestLine(p), cells, sum };
      });
    }

    clone() {
      const g = Object.create(LanternGame.prototype);
      g._rngState = this._rngState;
      g.board = this.board.map((c) => (c ? { p: c.p, v: c.v } : null));
      g.hands = [this.hands[0].slice(), this.hands[1].slice()];
      g.decks = [this.decks[0].slice(), this.decks[1].slice()];
      g.played = [this.played[0].slice(), this.played[1].slice()];
      g.current = this.current;
      g.turn = this.turn;
      g.passes = this.passes;
      g.isOver = this.isOver;
      g.winner = this.winner;
      g.endReason = this.endReason;
      g.winLine = this.winLine.slice();
      return g;
    }
  }

  const api = { LanternGame, CELLS, RADIUS, DIRS, cellIndex, neighbors };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LanternEngine = api;
}(typeof self !== 'undefined' ? self : this));
