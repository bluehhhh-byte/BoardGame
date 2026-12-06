// 「번짐」 규칙 엔진 — 장미전쟁(#11) 엔진을 바탕으로 번짐(감염)과 덤을 넣었다.
// 규칙서: docs/spec/beonjim-rules.md. 연구 근거: docs/research/rose-king-sequel.md
/**
 * 장미전쟁(The Rose King) 규칙 엔진 — 순수 JS, 외부 의존 없음, 시드로 결정적.
 * 규칙: docs/spec/rose-king-rules.md, API: docs/spec/azul-rose-dev-plan.md
 * 0 = 빨강(선), 1 = 흰색. 판 9×9, 왕관은 가운데(4,4)에서 시작하고 그 칸에는 토큰이 없다.
 *
 * 변형(variants, 기본값 모두 끔 → 원래 규칙과 완전히 같다):
 *   terrain  영지 지형 — 판마다 점대칭으로 성채 4칸(영토 크기 +1씩)과 호수 2칸(착지 불가)을 깐다.
 *   market   전령 시장 — 카드 2장을 앞면으로 공개해 두고, 뽑을 때 시장에서 골라 가져올 수 있다.
 */
(function (root) {
  'use strict';

  const SIZE = 9, TOKENS = 52, HEROES = 4, HAND_MAX = 5, KOMI = 8;
  const N4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const N8 = [...N4, [-1, -1], [-1, 1], [1, -1], [1, 1]];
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

  /** 변으로 이어진 영역 크기 목록 (castles가 있으면 영역마다 포함된 성채 수만큼 크기를 더한다) */
  function regionsWithCastles(board, who, castles) {
    const seen = Array.from({ length: SIZE }, () => Array(SIZE).fill(false));
    const isCastle = (r, c) => castles.some((k) => k[0] === r && k[1] === c);
    const sizes = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== who || seen[r][c]) continue;
      let size = 0, bonus = 0; const st = [[r, c]]; seen[r][c] = true;
      while (st.length) {
        const [y, x] = st.pop(); size++; if (isCastle(y, x)) bonus++;
        for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ny = y + dy, nx = x + dx;
          if (ny >= 0 && ny < SIZE && nx >= 0 && nx < SIZE && !seen[ny][nx] && board[ny][nx] === who) { seen[ny][nx] = true; st.push([ny, nx]); }
        }
      }
      sizes.push({ size, eff: size + bonus });
    }
    return sizes;
  }

  function scoreBoard(board, who, castles) {
    if (castles && castles.length) {
      const rs = regionsWithCastles(board, who, castles);
      return {
        total: rs.reduce((s, x) => s + x.eff * x.eff, 0),
        largest: rs.length ? Math.max(...rs.map((x) => x.eff)) : 0,
        stones: rs.reduce((s, x) => s + x.size, 0),
        regions: rs.map((x) => x.eff).sort((a, b) => b - a),
      };
    }
    const sizes = regions(board, who);
    return {
      total: sizes.reduce((s, n) => s + n * n, 0),
      largest: sizes.length ? Math.max(...sizes) : 0,
      stones: sizes.reduce((s, n) => s + n, 0),
      regions: sizes.sort((a, b) => b - a),
    };
  }

  class BeonjimGame {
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
      const v = opts.variants || {};
      this.variants = { terrain: !!v.terrain, market: !!v.market };
      // 번짐 규칙: mode 'mid' = 값 I·II 상하좌우, 'strong' = 값 I 주변 8칸 + 값 II 상하좌우. komi = 선(0번) 덤
      // 'v2' = I 8방향 · II 상하좌우 · III 진행 방향 앞 1칸, 덧칠도 그 카드대로 번짐
      const mode = ['strong', 'v2'].includes(opts.mode) ? opts.mode : 'mid';
      this.rule = { mode, komi: opts.komi == null ? KOMI : opts.komi, heroBleed: opts.heroBleed == null ? mode === 'v2' : !!opts.heroBleed };
      this.infections = 0;
      this.castles = []; this.lakes = [];
      if (this.variants.terrain) this._makeTerrain();
      this.market = this.variants.market ? [this.deck.pop(), this.deck.pop()] : [];
      const H = opts.heroes == null ? HEROES : opts.heroes; this.heroes = [H, H];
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

    /** 점대칭 지형: 성채 2쌍, 호수 1쌍 (가운데 제외, 서로 떨어뜨림) */
    _makeTerrain() {
      const used = [[4, 4]];
      const far = (r, c, d) => used.every(([y, x]) => Math.abs(y - r) + Math.abs(x - c) >= d);
      const pick = (minD, maxD, gap) => {
        for (let tries = 0; tries < 500; tries++) {
          const r = Math.floor(this._rand() * SIZE), c = Math.floor(this._rand() * SIZE);
          const d = Math.max(Math.abs(r - 4), Math.abs(c - 4));
          if (d < minD || d > maxD || (r === 8 - r && c === 8 - c)) continue;
          if (!far(r, c, gap) || !far(8 - r, 8 - c, gap)) continue;
          const pair = [[r, c], [8 - r, 8 - c]];
          used.push(...pair);
          return pair;
        }
        throw new Error('terrain placement failed');
      };
      this.castles = [...pick(1, 2, 2), ...pick(3, 4, 3)];
      this.lakes = pick(1, 4, 2);
    }

    isLake(r, c) { return this.lakes.some((k) => k[0] === r && k[1] === c); }
    isCastle(r, c) { return this.castles.some((k) => k[0] === r && k[1] === c); }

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
        if (!t || (this.lakes.length && this.isLake(t.r, t.c))) continue;
        const cell = this.board[t.r][t.c];
        if (cell === null) { if (this.tokensLeft > 0) moves.push({ type: 'play', cardId: card.id }); }
        else if (cell === 1 - p && this.heroes[p] > 0) moves.push({ type: 'hero', cardId: card.id });
      }
      if (this.hands[p].length < HAND_MAX) {
        if ((this.deck.length + this.discard.length) > 0) moves.push({ type: 'draw' });
        this.market.forEach((c, i) => { if (c) moves.push({ type: 'draw', market: i }); });
      }
      return moves;
    }

    _isLegal(move, p) {
      return this.legalMoves(p).some((m) => m.type === move.type &&
        (m.type === 'draw' ? m.market === move.market : m.cardId === move.cardId));
    }

    _deckPop(ev) {
      if (this.deck.length === 0) {
        if (!this.discard.length) return null;
        this.deck = this._shuffle(this.discard); this.discard = []; ev.push({ type: 'reshuffle' });
      }
      return this.deck.pop();
    }

    play(move) {
      if (this.isOver) throw new Error('game over');
      const p = this.current, ev = [];
      if (!move || !this._isLegal(move, p)) throw new Error('illegal move');
      if (move.type === 'draw' && move.market !== undefined) {
        const card = this.market[move.market];
        this.hands[p].push(card);
        this.market[move.market] = this._deckPop(ev);
        ev.push({ type: 'draw', player: p, card, market: move.market });
      } else if (move.type === 'draw') {
        const card = this._deckPop(ev);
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
          if (this.rule.heroBleed) { const hf = this.infect(p, t, card.n, card.dir); if (hf.length) ev.push({ type: 'bleed', player: p, cells: hf, hero: true }); }
        } else {
          this.board[t.r][t.c] = p;
          this.tokensLeft--;
          ev.push({ type: 'place', player: p, card, r: t.r, c: t.c });
          const flips = this.infect(p, t, card.n, card.dir);
          if (flips.length) ev.push({ type: 'bleed', player: p, cells: flips });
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

    /** 번짐 방향(값별). 없으면 빈 배열 */
    bleedDirs(n, dir) {
      if (this.rule.mode === 'v2') {
        if (n === 1) return N8;
        if (n === 2) return N4;
        if (n === 3) return dir == null ? [] : [DIRS[dir]];
        return [];
      }
      if (n === 1) return this.rule.mode === 'strong' ? N8 : N4;
      if (n === 2) return N4;
      return [];
    }

    /** 칸 t에 p가 값 n 획으로 찍었을 때 물들 상대 먹 칸 목록(판은 바꾸지 않음) */
    bleedPreview(p, t, n, dir) {
      const out = [];
      for (const [dr, dc] of this.bleedDirs(n, dir)) {
        const r = t.r + dr, c = t.c + dc;
        if (r >= 0 && r < SIZE && c >= 0 && c < SIZE && this.board[r][c] === 1 - p) out.push({ r, c });
      }
      return out;
    }

    infect(p, t, n, dir) {
      const cells = this.bleedPreview(p, t, n, dir);
      for (const k of cells) this.board[k.r][k.c] = p;
      this.infections += cells.length;
      return cells;
    }

    /** total = 덩어리 점수(제곱 합) + 덤(0번만), area = 덤 뺀 점수 */
    scores() { return [0, 1].map((p) => { const s = scoreBoard(this.board, p, this.castles); return { total: s.total + (p === 0 ? this.rule.komi : 0), area: s.total, largest: s.largest, stones: s.stones }; }); }

    stonesOnBoard() {
      let n = 0;
      for (const row of this.board) for (const x of row) if (x !== null) n++;
      return n;
    }

    cardCount() { return this.hands[0].length + this.hands[1].length + this.deck.length + this.discard.length + this.market.filter(Boolean).length; }

    clone() {
      // 카드 객체는 바뀌지 않으므로 참조를 공유하고 배열만 복사한다(시뮬레이션 속도)
      const g = Object.create(BeonjimGame.prototype);
      g.seed = this.seed; g._rngState = this._rngState;
      g.board = this.board.map((r) => r.slice());
      g.crown = { r: this.crown.r, c: this.crown.c };
      g.deck = this.deck.slice(); g.discard = this.discard.slice();
      g.hands = [this.hands[0].slice(), this.hands[1].slice()];
      g.variants = this.variants || { terrain: false, market: false };
      g.castles = this.castles || []; g.lakes = this.lakes || [];
      g.market = (this.market || []).slice();
      g.heroes = this.heroes.slice(); g.tokensLeft = this.tokensLeft; g.current = this.current;
      g.isOver = this.isOver; g.winner = this.winner; g.endReason = this.endReason;
      g.rule = this.rule; g.infections = this.infections;
      g.passes = this.passes; g.turn = this.turn; g.log = [];
      return g;
    }
  }

  const VARIANTS = [
    { key: 'terrain', name: '영지 지형', desc: '성채 4칸(영토 크기 +1)과 호수 2칸(착지 불가)이 판마다 새로 깔림' },
    { key: 'market', name: '전령 시장', desc: '공개된 카드 2장 중에서 골라 뽑을 수 있음' },
  ];
  const api = { BeonjimGame, KOMI, VARIANTS, DIRS, DIR_NAMES, SIZE, TOKENS, HEROES, HAND_MAX, regions, scoreBoard, makeCards };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BeonjimEngine = api;
}(typeof self !== 'undefined' ? self : this));
