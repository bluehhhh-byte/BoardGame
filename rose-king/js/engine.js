/**
 * 장미전쟁(The Rose King) 규칙 엔진 — 순수 JS, 외부 의존 없음, 시드로 결정적.
 * 규칙: docs/spec/rose-king-rules.md, API: docs/spec/azul-rose-dev-plan.md
 * 0 = 빨강(선), 1 = 흰색. 판 9×9, 왕관은 가운데(4,4)에서 시작하고 그 칸에는 토큰이 없다.
 */
(function (root) {
  'use strict';

  const SIZE = 9, TOKENS = 52, HEROES = 4, HAND_MAX = 5;
  const DIRS = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1]];
  const DIR_NAMES = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

  function makeCards() {
    const cards = [];
    let id = 0;
    for (let d = 0; d < 8; d++) for (let n = 1; n <= 3; n++) cards.push({ id: id++, dir: d, n });
    return cards;
  }

  /** 변으로 이어진 영역 크기 목록 */
  function regions(board, who) {
    const seen = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
    const sizes = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== who || seen[r][c]) continue;
      let size = 0; const st = [[r, c]]; seen[r][c] = true;
      while (st.length) {
        const [y, x] = st.pop(); size++;
        for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ny = y + dy, nx = x + dx;
          if (ny >= 0 && ny < SIZE && nx >= 0 && nx < SIZE && !seen[ny][nx] && board[ny][nx] === who) { seen[ny][nx] = true; st.push([ny, nx]); }
        }
      }
      sizes.push(size);
    }
    return sizes;
  }

  function scoreBoard(board, who) {
    const sizes = regions(board, who);
    return {
      total: sizes.reduce((s, n) => s + n * n, 0),
      largest: sizes.length ? Math.max(...sizes) : 0,
      stones: sizes.reduce((s, n) => s + n, 0),
      regions: sizes.sort((a, b) => b - a),
    };
  }

  class RoseGame {
    constructor(opts) {
      opts = opts || {};
      this.seed = opts.seed == null ? (Date.now() >>> 0) : opts.seed >>> 0;
      this._rngState = this.seed;
      this.board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
      this.crown = { r: 4, c: 4 };
      this.deck = this._shuffle(makeCards());
      this.discard = [];
      this.hands = [[], []];
      for (let k = 0; k < HAND_MAX; k++) for (let p = 0; p < 2; p++) this.hands[p].push(this.deck.pop());
      this.heroes = [HEROES, HEROES];
      this.tokensLeft = TOKENS;
      this.current = 0;
      this.isOver = false;
      this.winner = undefined; // 끝나면 0 | 1 | null(완전 동점)
      this.endReason = null;
      this.passes = 0; // 연속 자동 패스 수
      this.turn = 0;
      this.log = [];
    }

    _rand() {
      let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0);
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    _shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this._rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
      return arr;
    }

    /** 카드를 냈을 때 도착 칸(판 밖이면 null) */
    target(card) {
      const [dr, dc] = DIRS[card.dir];
      const r = this.crown.r + dr * card.n, c = this.crown.c + dc * card.n;
      return r >= 0 && r < SIZE && c >= 0 && c < SIZE ? { r, c } : null;
    }

    legalMoves(p) {
      if (p === undefined) p = this.current;
      if (this.isOver) return [];
      const moves = [];
      for (const card of this.hands[p]) {
        const t = this.target(card);
        if (!t) continue;
        const cell = this.board[t.r][t.c];
        if (cell === null) { if (this.tokensLeft > 0) moves.push({ type: 'play', cardId: card.id }); }
        else if (cell === 1 - p && this.heroes[p] > 0) moves.push({ type: 'hero', cardId: card.id });
      }
      if (this.hands[p].length < HAND_MAX && (this.deck.length + this.discard.length) > 0) moves.push({ type: 'draw' });
      return moves;
    }

    _isLegal(move, p) {
      return this.legalMoves(p).some((m) => m.type === move.type && (m.type === 'draw' || m.cardId === move.cardId));
    }

    play(move) {
      if (this.isOver) throw new Error('game over');
      const p = this.current, ev = [];
      if (!move || !this._isLegal(move, p)) throw new Error('illegal move');
      if (move.type === 'draw') {
        if (this.deck.length === 0) { this.deck = this._shuffle(this.discard); this.discard = []; ev.push({ type: 'reshuffle' }); }
        const card = this.deck.pop();
        this.hands[p].push(card);
        ev.push({ type: 'draw', player: p, card });
      } else {
        const idx = this.hands[p].findIndex((c) => c.id === move.cardId);
        const card = this.hands[p].splice(idx, 1)[0];
        const t = this.target(card);
        this.discard.push(card);
        if (move.type === 'hero') {
          this.heroes[p]--;
          this.board[t.r][t.c] = p;
          ev.push({ type: 'hero', player: p, card, r: t.r, c: t.c });
        } else {
          this.board[t.r][t.c] = p;
          this.tokensLeft--;
          ev.push({ type: 'place', player: p, card, r: t.r, c: t.c });
        }
        this.crown = { r: t.r, c: t.c };
        if (move.type === 'play' && this.tokensLeft === 0) { this._finish('tokens', ev); }
      }
      this.turn++;
      if (!this.isOver) this._advance(ev);
      this.log.push(...ev);
      return ev;
    }

    /** 다음 차례로 넘긴다. 둘 수 없는 사람은 자동 패스, 둘 다 못 두면 종료 */
    _advance(ev) {
      const next = 1 - this.current;
      if (this.legalMoves(next).length) { this.current = next; this.passes = 0; return; }
      if (this.legalMoves(this.current).length) {
        ev.push({ type: 'pass', player: next });
        this.passes++;
        return; // 같은 사람이 계속 둔다
      }
      this._finish('blocked', ev);
    }

    _finish(reason, ev) {
      this.isOver = true;
      this.endReason = reason;
      const s = this.scores();
      const cmp = (a, b) => a.total - b.total || a.largest - b.largest || a.stones - b.stones;
      const d = cmp(s[0], s[1]);
      this.winner = d > 0 ? 0 : d < 0 ? 1 : null;
      ev.push({ type: 'gameOver', reason, winner: this.winner, scores: s });
    }

    scores() { return [0, 1].map((p) => { const s = scoreBoard(this.board, p); return { total: s.total, largest: s.largest, stones: s.stones }; }); }

    stonesOnBoard() {
      let n = 0;
      for (const row of this.board) for (const x of row) if (x !== null) n++;
      return n;
    }

    cardCount() { return this.hands[0].length + this.hands[1].length + this.deck.length + this.discard.length; }

    clone() {
      const g = Object.create(RoseGame.prototype);
      Object.assign(g, JSON.parse(JSON.stringify({ ...this, log: [] })));
      return g;
    }
  }

  const api = { RoseGame, DIRS, DIR_NAMES, SIZE, TOKENS, HEROES, HAND_MAX, regions, scoreBoard, makeCards };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RoseEngine = api;
}(typeof self !== 'undefined' ? self : this));
