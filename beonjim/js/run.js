// 「번짐」 수행길(로그라이크) — 비급/비기 규칙 변형. 엔진은 고치지 않고 상속으로 얹는다.
// mods[p] = 그 좌석에 붙은 변형 키 목록. 같은 목록을 내 비급과 적 비기로 함께 쓴다.
(function (root) {
  'use strict';
  const E = root.BeonjimEngine || (typeof require !== 'undefined' ? require('./engine.js') : null);
  const { BeonjimGame, SIZE } = E;
  const N4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const N8 = [...N4, [-1, -1], [-1, 1], [1, -1], [1, 1]];

  // name·desc는 화면용. tier는 측정 뒤 확정(docs/spec/beonjim-run.md)
  const MODS = {
    spareBrush: { name: '여분의 붓', desc: '덧칠 +1회' },
    wideSleeve: { name: '넓은 소매', desc: '손패 최대 6장' },
    twinBleed: { name: '쌍번짐', desc: 'II 획도 대각선까지 8방향으로 번짐' },
    farBleed: { name: '먼 번짐', desc: 'III 획이 앞 1칸에 더해 상하좌우로도 번짐' },
    inkSeed: { name: '먹씨', desc: '대국 시작 때 내 먹 4칸 덩어리(2×2)가 깔려 있음' },
    refill: { name: '되살아나는 먹', desc: '한 번에 4칸 이상 번지면 덧칠 +1회(최대 5)' },
    hardInk: { name: '굳은 먹', desc: '12칸 이상 덩어리에 속한 내 먹은 번짐에 물들지 않음' },
    komi10: { name: '먹 항아리', desc: '최종 점수 +30' },
    heroBleed: { name: '번지는 덧칠', desc: '덧칠 +1회, 덧칠하면 그 칸 주변 8방향까지 번짐' },
    heart: { name: '먹의 심장', desc: '가장 큰 덩어리를 2칸 더 크게 셈' },
  };

  const has = (g, p, k) => g.mods[p].includes(k);
  const REFILL_AT = 4, REFILL_MAX = 5;

  class RunGame extends BeonjimGame {
    constructor(opts) {
      super(opts);
      this.mods = [(opts.mods && opts.mods[0]) || [], (opts.mods && opts.mods[1]) || []];
      for (const p of [0, 1]) {
        if (has(this, p, 'spareBrush')) this.heroes[p]++;
        if (has(this, p, 'heroBleed')) this.heroes[p]++;
        if (has(this, p, 'wideSleeve') && this.deck.length) this.hands[p].push(this.deck.pop());
      }
      for (const p of [0, 1]) if (has(this, p, 'inkSeed')) {
        for (let guard = 0; guard < 200; guard++) {
          const r = Math.floor(this._rand() * (SIZE - 1)), c = Math.floor(this._rand() * (SIZE - 1));
          const cells = [[r, c], [r + 1, c], [r, c + 1], [r + 1, c + 1]];
          if (cells.some(([y, x]) => (y === 4 && x === 4) || this.board[y][x] !== null)) continue;
          for (const [y, x] of cells) { this.board[y][x] = p; this.tokensLeft--; }
          break;
        }
      }
    }
    handMax(p) { return has(this, p, 'wideSleeve') ? 6 : 5; }
    legalMoves(p) {
      if (p === undefined) p = this.current;
      const ms = super.legalMoves(p);
      // 엔진은 손패 5장 기준으로 뽑기를 막는다 → 넓은 소매면 6장째 뽑기 허용
      if (this.handMax(p) > 5 && this.hands[p].length === 5 && !this.isOver && (this.deck.length + this.discard.length) > 0) ms.push({ type: 'draw' });
      if (this.hands[p].length >= this.handMax(p)) return ms.filter((m) => m.type !== 'draw');
      return ms;
    }
    bleedDirsFor(p, n, dir) {
      let d = BeonjimGame.prototype.bleedDirs.call(this, n, dir);
      if (n === 2 && has(this, p, 'twinBleed')) d = N8;
      if (n === 3 && has(this, p, 'farBleed')) { const u = N4.slice(); for (const x of d) if (!u.some((y) => y[0] === x[0] && y[1] === x[1])) u.push(x); d = u; }
      return d;
    }
    bleedDirs(n, dir) { return this.bleedDirsFor(this.current, n, dir); }
    bleedPreview(p, t, n, dir, dirs) {
      const out = [], q = 1 - p;
      let shield = null;
      if (has(this, q, 'hardInk')) shield = this._bigCells(q, 12);
      for (const [dr, dc] of (dirs || this.bleedDirsFor(p, n, dir))) {
        const r = t.r + dr, c = t.c + dc;
        if (r >= 0 && r < SIZE && c >= 0 && c < SIZE && this.board[r][c] === q && !(shield && shield.has(r * SIZE + c))) out.push({ r, c });
      }
      return out;
    }
    _bigCells(who, min) {
      const seen = new Set(), out = new Set();
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        if (this.board[r][c] !== who || seen.has(r * SIZE + c)) continue;
        const grp = [], st = [[r, c]]; seen.add(r * SIZE + c);
        while (st.length) {
          const [y, x] = st.pop(); grp.push(y * SIZE + x);
          for (const [dy, dx] of N4) { const ny = y + dy, nx = x + dx, k = ny * SIZE + nx;
            if (ny >= 0 && ny < SIZE && nx >= 0 && nx < SIZE && !seen.has(k) && this.board[ny][nx] === who) { seen.add(k); st.push([ny, nx]); } }
        }
        if (grp.length >= min) grp.forEach((k) => out.add(k));
      }
      return out;
    }
    play(move) {
      const p = this.current;
      const card = move && move.cardId != null ? this.hands[p].find((c) => c.id === move.cardId) : null;
      const t = card ? this.target(card) : null;
      const ev = super.play(move);
      // 번지는 덧칠: 덧칠한 칸 주변 8방향까지 번짐(카드 번짐에 더해)
      if (move.type === 'hero' && t && has(this, p, 'heroBleed')) {
        const cells = this.bleedPreview(p, t, card.n, card.dir, N8);
        for (const k of cells) this.board[k.r][k.c] = p;
        this.infections += cells.length;
        if (cells.length) ev.push({ type: 'bleed', player: p, cells, hero: true });
      }
      const b = ev.filter((e) => e.type === 'bleed' && e.player === p).reduce((s, e) => s + e.cells.length, 0);
      if (b >= REFILL_AT && has(this, p, 'refill') && this.heroes[p] < REFILL_MAX) { this.heroes[p]++; ev.push({ type: 'refill', player: p }); }
      return ev;
    }
    infect(p, t, n, dir) {
      const cells = this.bleedPreview(p, t, n, dir);
      for (const k of cells) this.board[k.r][k.c] = p;
      this.infections += cells.length;
      return cells;
    }
    scores() {
      const s = super.scores();
      for (const p of [0, 1]) {
        if (has(this, p, 'komi10')) s[p].total += 30;
        if (has(this, p, 'heart') && s[p].largest > 0) { const L = s[p].largest; s[p].total += (L + 2) * (L + 2) - L * L; }
      }
      return s;
    }
    clone() {
      const g = super.clone();
      Object.setPrototypeOf(g, RunGame.prototype);
      g.mods = this.mods;
      return g;
    }
  }

  const api = { RunGame, MODS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BeonjimRun = api;
}(typeof self !== 'undefined' ? self : this));
