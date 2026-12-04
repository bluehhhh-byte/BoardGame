(function (root) { 'use strict';

const api = { KoiGame, SIZE: 7, COLORS: 7 };

if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.KoiEngine = api;

function KoiGame(opts) {
  this._rngState = opts.seed >>> 0;
  this.colors = this._generateColors();
  this.lotus = this._generateLotus();
  this.pieces = this._generatePieces();
  this.ripples = [1, 2]; // 선 1개, 후 2개(선 우위 보정)
  this.current = 0;
  this.forced = null;
  this.blockStreak = 0;
  this.lastMover = null;
  this.isOver = false;
  this.winner = null;
  this.endReason = null;
}

KoiGame.prototype._rand = function() {
  let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0);
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

KoiGame.prototype.shuffle = function(n) {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(this._rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

KoiGame.prototype._generateColors = function() {
  const rowP = this.shuffle(7);
  const colP = this.shuffle(7);
  const colorP = this.shuffle(7);
  const colors = Array.from({ length: 7 }, () => Array(7));
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      colors[r][c] = colorP[(rowP[r] * 3 + colP[c]) % 7];
    }
  }
  return colors;
};

KoiGame.prototype._generateLotus = function() {
  const r = this._rand() < 0.5 ? 2 : 4;
  const c = Math.floor(this._rand() * 7);
  return [[r, c], [6 - r, 6 - c]];
};

KoiGame.prototype._generatePieces = function() {
  const pieces = [[], []];
  for (let i = 0; i < 7; i++) {
    pieces[0][i] = { r: 6, c: i, color: this.colors[6][i] };
    pieces[1][i] = { r: 0, c: i, color: this.colors[0][i] };
  }
  return pieces;
};

KoiGame.prototype._pieceMoves = function(p, i) {
  const k = this.pieces[p][i];
  const dr = p === 0 ? -1 : 1;
  const moves = [];
  for (let dc of [-1, 0, 1]) {
    for (let step = 1; ; step++) {
      const nr = k.r + dr * step;
      const nc = k.c + dc * step;
      if (nr < 0 || nr >= 7 || nc < 0 || nc >= 7) break;
      if (this.pieces[0].some(k => k.r === nr && k.c === nc) || this.pieces[1].some(k => k.r === nr && k.c === nc)) break;
      if (this.lotus.some(([lr, lc]) => lr === nr && lc === nc)) continue;
      moves.push({ piece: i, r: nr, c: nc });
    }
  }
  return moves;
};

KoiGame.prototype.legalMoves = function() {
  if (this.isOver) return [];
  const moves = [];
  if (this.forced === null) {
    for (let i = 0; i < 7; i++) {
      moves.push(...this._pieceMoves(this.current, i).map(m => ({ ...m, ripple: false })));
    }
  } else {
    const fi = this.pieces[this.current].findIndex(k => k.color === this.forced);
    moves.push(...this._pieceMoves(this.current, fi).map(m => ({ ...m, ripple: false })));
    if (this.ripples[this.current] > 0) {
      for (let i = 0; i < 7; i++) {
        if (i !== fi) {
          // 물결: 앞(직선·대각) 한 칸만, 끝줄로는 못 간다
          const goalRow = this.current === 0 ? 0 : 6;
          const k = this.pieces[this.current][i];
          moves.push(...this._pieceMoves(this.current, i)
            .filter(m => Math.abs(m.r - k.r) === 1 && m.r !== goalRow)
            .map(m => ({ ...m, ripple: true })));
        }
      }
    }
  }
  if (moves.length === 0) {
    moves.push({ type: 'stay' });
  }
  return moves;
};

KoiGame.prototype.play = function(move) {
  if (!move) throw new Error('Illegal move');
  const legal = this.legalMoves();
  const match = legal.find(m => 
    (m.type === 'stay' && move.type === 'stay') ||
    (m.type === undefined && move.type === undefined && m.piece === move.piece && m.r === move.r && m.c === move.c && m.ripple === move.ripple)
  );
  if (!match) throw new Error('Illegal move');
  const events = [];
  if (move.type === 'stay') {
    const fi = this.pieces[this.current].findIndex(k => k.color === this.forced);
    events.push({ type: 'blocked', player: this.current, piece: fi });
    this.blockStreak++;
    this.forced = this.colors[this.pieces[this.current][fi].r][this.pieces[this.current][fi].c];
    if (this.blockStreak >= 2) {
      this.isOver = true;
      this.endReason = 'deadlock';
      this.winner = this.lastMover === null ? 1 - this.current : 1 - this.lastMover;
      events.push({ type: 'gameOver', winner: this.winner, reason: 'deadlock' });
    } else {
      this.current = 1 - this.current;
    }
  } else {
    const from = { r: this.pieces[this.current][move.piece].r, c: this.pieces[this.current][move.piece].c };
    this.pieces[this.current][move.piece].r = move.r;
    this.pieces[this.current][move.piece].c = move.c;
    if (move.ripple) this.ripples[this.current]--;
    this.lastMover = this.current;
    this.blockStreak = 0;
    this.forced = this.colors[move.r][move.c];
    events.push({ type: 'move', player: this.current, piece: move.piece, from, to: { r: move.r, c: move.c }, ripple: move.ripple });
    if (move.r === (this.current === 0 ? 0 : 6)) {
      this.isOver = true;
      this.winner = this.current;
      this.endReason = 'goal';
      events.push({ type: 'gameOver', winner: this.winner, reason: 'goal' });
    } else {
      this.current = 1 - this.current;
    }
  }
  return events;
};

KoiGame.prototype.clone = function() {
  const clone = Object.create(KoiGame.prototype);
  clone.colors = this.colors.map(row => [...row]);
  clone.lotus = this.lotus.map(x => x.slice());
  clone.pieces = this.pieces.map(ps => ps.map(k => ({ ...k })));
  clone.ripples = [...this.ripples];
  clone.current = this.current;
  clone.forced = this.forced;
  clone.blockStreak = this.blockStreak;
  clone.lastMover = this.lastMover;
  clone.isOver = this.isOver;
  clone.winner = this.winner;
  clone.endReason = this.endReason;
  clone._rngState = this._rngState;
  return clone;
};

}(typeof self !== 'undefined' ? self : this));
