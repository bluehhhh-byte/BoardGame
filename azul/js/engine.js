/**
 * 아줄(Azul) 규칙 엔진 — 순수 JS, 외부 의존 없음, 시드로 결정적.
 * 규칙: docs/spec/azul-rules.md, API: docs/spec/azul-rose-dev-plan.md
 * 색: 0 파랑, 1 노랑, 2 빨강, 3 검정, 4 흰색. 시작 마커는 바닥에서 'F'.
 *
 * 변형(variants, 기본값 모두 끔 → 원래 규칙과 완전히 같다):
 *   forecast  공방 예보 — 다음 라운드 첫 공장(타일 4개)을 미리 공개한다. 주머니 잔량도 공개 정보.
 *   reserve   예비 칸 — 타일을 가져올 때 1개를 예비 칸에 둘 수 있다(칸이 비어 있을 때).
 *             나중에 내 차례 전체를 써서 예비 타일을 패턴 줄에 놓는다.
 *   freeWall  자유 벽 — 줄을 완성하는 순간 그 행의 빈칸 중 원하는 열을 고른다(같은 열에 같은 색 금지).
 */
(function (root) {
  'use strict';

  const COLORS = 5, TILES_PER_COLOR = 20;
  const FLOOR_PENALTY = [-1, -1, -2, -2, -2, -3, -3];
  const FACTORY_COUNT = { 2: 5, 3: 7, 4: 9 };
  const COLOR_NAMES = ['파랑', '노랑', '빨강', '검정', '흰색'];

  const wallColor = (row, col) => (col - row + 5) % 5;
  const wallCol = (row, color) => (color + row) % 5;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 벽에 (row,col)을 놓은 뒤의 즉시 점수 */
  function scoreTilePlacement(wall, row, col) {
    let h = 1, v = 1;
    for (let c = col - 1; c >= 0 && wall[row][c]; c--) h++;
    for (let c = col + 1; c < 5 && wall[row][c]; c++) h++;
    for (let r = row - 1; r >= 0 && wall[r][col]; r--) v++;
    for (let r = row + 1; r < 5 && wall[r][col]; r++) v++;
    if (h === 1 && v === 1) return 1;
    return (h > 1 ? h : 0) + (v > 1 ? v : 0);
  }

  function endBonus(player, freeWall) {
    const w = player.wall;
    let rows = 0, cols = 0, colors = 0;
    for (let r = 0; r < 5; r++) if (w[r].every(Boolean)) rows++;
    for (let c = 0; c < 5; c++) if (w.every((row) => row[c])) cols++;
    for (let color = 0; color < 5; color++) {
      let n = 0;
      for (let r = 0; r < 5; r++) {
        if (freeWall) { for (let c = 0; c < 5; c++) if (w[r][c] && player.wallColor[r][c] === color) n++; }
        else if (w[r][wallCol(r, color)]) n++;
      }
      if (n === 5) colors++;
    }
    return { rows, cols, colors, total: rows * 2 + cols * 7 + colors * 10 };
  }

  function newPlayer() {
    return {
      score: 0,
      lines: Array.from({ length: 5 }, () => ({ color: -1, count: 0 })),
      wall: Array.from({ length: 5 }, () => [false, false, false, false, false]),
      wallColor: Array.from({ length: 5 }, () => [-1, -1, -1, -1, -1]),
      floor: [],
      hasMarker: false,
      reserve: -1,
    };
  }

  class AzulGame {
    constructor(opts) {
      opts = opts || {};
      const n = opts.players || 2;
      if (!FACTORY_COUNT[n]) throw new Error('players must be 2, 3, or 4');
      this.numPlayers = n;
      const v = opts.variants || {};
      this.variants = { forecast: !!v.forecast, reserve: !!v.reserve, freeWall: !!v.freeWall };
      this.nextFactory = [];
      this.seed = opts.seed == null ? (Date.now() >>> 0) : opts.seed >>> 0;
      this._rngState = this.seed;
      this.bag = [];
      for (let c = 0; c < COLORS; c++) for (let i = 0; i < TILES_PER_COLOR; i++) this.bag.push(c);
      this.lid = [];
      this.factories = Array.from({ length: FACTORY_COUNT[n] }, () => []);
      this.center = [];
      this.markerInCenter = true;
      this.players = Array.from({ length: n }, newPlayer);
      this.startPlayer = opts.startPlayer || 0;
      this.current = this.startPlayer;
      this.round = 0;
      this.isOver = false;
      this.winners = [];
      this.log = [];
      this._fillFactories();
    }

    _rand() {
      // mulberry32를 상태로 굴려 clone 뒤에도 같은 수열을 잇는다
      let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0);
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    _drawTile() {
      if (this.bag.length === 0) {
        if (this.lid.length === 0) return -1;
        this.bag = this.lid; this.lid = [];
      }
      const i = Math.floor(this._rand() * this.bag.length);
      const t = this.bag[i];
      this.bag[i] = this.bag[this.bag.length - 1]; this.bag.pop();
      return t;
    }

    _fillFactories() {
      this.round++;
      this.center = [];
      this.markerInCenter = true;
      for (const p of this.players) p.hasMarker = false;
      this.factories.forEach((f, i) => {
        f.length = 0;
        if (i === 0 && this.variants.forecast && this.round > 1) { f.push(...this.nextFactory); this.nextFactory = []; return; }
        for (let k = 0; k < 4; k++) { const t = this._drawTile(); if (t < 0) break; f.push(t); }
      });
      if (this.variants.forecast) {
        this.nextFactory = [];
        for (let k = 0; k < 4; k++) { const t = this._drawTile(); if (t < 0) break; this.nextFactory.push(t); }
      }
      this.current = this.startPlayer;
    }

    /** 이 행에서 이 색을 놓을 수 있는 벽 열 목록 */
    wallColsFor(p, row, color) {
      const P = this.players[p];
      if (!this.variants.freeWall) { const c = wallCol(row, color); return P.wall[row][c] ? [] : [c]; }
      const out = [];
      for (let c = 0; c < 5; c++) {
        if (P.wall[row][c]) continue;
        let clash = false;
        for (let r = 0; r < 5 && !clash; r++) {
          if (P.wall[r][c] && P.wallColor[r][c] === color) clash = true;
          const L = P.lines[r];
          if (r !== row && L.col === c && L.color === color && L.count === r + 1) clash = true; // 이번 라운드 이미 예약된 열
        }
        if (!clash) out.push(c);
      }
      return out;
    }

    /** 이 줄에 이 색을 놓을 수 있는가 */
    canPlaceOnLine(p, line, color) {
      const L = this.players[p].lines[line];
      if (L.count >= line + 1) return false;
      if (L.color !== -1 && L.color !== color) return false;
      if (this.variants.freeWall) return this.wallColsFor(p, line, color).length > 0;
      if (this.players[p].wall[line][wallCol(line, color)]) return false;
      return true;
    }

    /** n개를 이 줄에 놓으면 줄이 완성되는가 */
    _completes(p, line, n) { const L = this.players[p].lines[line]; return L.count + n >= line + 1; }

    legalMoves() {
      if (this.isOver) return [];
      const moves = [], p = this.current;
      const P = this.players[p], V = this.variants;
      // 줄에 n개 놓기 → 자유 벽에서 줄이 완성되면 열마다 다른 수
      const toLine = (base, line, color, n) => {
        if (V.freeWall && n > 0 && this._completes(p, line, n)) {
          for (const col of this.wallColsFor(p, line, color)) moves.push({ ...base, line, col });
        } else moves.push({ ...base, line });
      };
      const addFor = (source, pool) => {
        for (const color of [...new Set(pool)].sort()) {
          const n = pool.filter((t) => t === color).length;
          const variants = [false];
          if (V.reserve && P.reserve === -1) variants.push(true);
          for (const rv of variants) {
            const base = rv ? { source, color, reserve: true } : { source, color };
            const put = n - (rv ? 1 : 0);
            // 예비로 1개만 가져오면 줄에 놓을 타일이 없다 → '예비만' 수(바닥 0개)만 남긴다
            if (put > 0) for (let line = 0; line < 5; line++) if (this.canPlaceOnLine(p, line, color)) toLine(base, line, color, put);
            moves.push({ ...base, line: 'floor' });
          }
        }
      };
      this.factories.forEach((f, i) => { if (f.length) addFor(i, f); });
      if (this.center.length) addFor('center', this.center);
      if (V.reserve && P.reserve !== -1) {
        const color = P.reserve;
        for (let line = 0; line < 5; line++) if (this.canPlaceOnLine(p, line, color)) toLine({ source: 'reserve', color }, line, color, 1);
      }
      return moves;
    }

    _toFloor(p, item, ev) {
      const P = this.players[p];
      if (P.floor.length < 7) P.floor.push(item);
      else if (item !== 'F') { this.lid.push(item); ev.push({ type: 'toLid', player: p, color: item }); }
      // 바닥이 가득 찬 상태의 시작 마커: 추가 감점 없이 보유만(docs 구현안)
    }

    play(move) {
      if (this.isOver) throw new Error('game over');
      const p = this.current, P = this.players[p], ev = [];
      const { source, color, line } = move;
      // 상태를 바꾸기 전에 합법성부터 확인(불법 수로 판이 반쯤 바뀌는 일이 없도록)
      if (!move || !this.legalMoves().some((m) => m.source === move.source && m.color === move.color && m.line === move.line &&
        m.col === move.col && !!m.reserve === !!move.reserve)) throw new Error('illegal move');
      let taken;
      if (source === 'reserve') {
        if (!this.variants.reserve || P.reserve !== color) throw new Error('no reserve tile');
        taken = [color]; P.reserve = -1;
        ev.push({ type: 'fromReserve', player: p, color });
      } else if (source === 'center') {
        taken = this.center.filter((t) => t === color);
        if (!taken.length) throw new Error('color not in center');
        this.center = this.center.filter((t) => t !== color);
        if (this.markerInCenter) {
          this.markerInCenter = false; P.hasMarker = true;
          this._toFloor(p, 'F', ev);
          ev.push({ type: 'marker', player: p });
        }
      } else {
        const f = this.factories[source];
        if (!f || !f.includes(color)) throw new Error('color not in factory');
        taken = f.filter((t) => t === color);
        const rest = f.filter((t) => t !== color);
        this.center.push(...rest);
        f.length = 0;
        ev.push({ type: 'toCenter', count: rest.length });
      }
      if (move.reserve && source !== 'reserve') {
        if (!this.variants.reserve || P.reserve !== -1) throw new Error('reserve full');
        P.reserve = taken.pop();
        ev.push({ type: 'toReserve', player: p, color });
      }
      if (line !== 'floor') {
        if (!(line >= 0 && line < 5) || !this.canPlaceOnLine(p, line, color)) throw new Error('illegal line');
        const L = P.lines[line];
        const room = line + 1 - L.count, put = Math.min(room, taken.length);
        if (this.variants.freeWall && put > 0 && L.count + put === line + 1) {
          if (!this.wallColsFor(p, line, color).includes(move.col)) throw new Error('illegal wall column');
          L.col = move.col;
        }
        L.color = color;
        L.count += put;
        for (let k = put; k < taken.length; k++) this._toFloor(p, color, ev);
        ev.push({ type: 'take', player: p, source, color, count: taken.length, line, placed: put });
      } else {
        for (const t of taken) this._toFloor(p, t, ev);
        ev.push({ type: 'take', player: p, source, color, count: taken.length, line: 'floor', placed: 0 });
      }

      const empty = source !== 'reserve' && this.center.length === 0 && this.factories.every((f) => f.length === 0);
      if (empty) this._endRound(ev);
      else this.current = (p + 1) % this.numPlayers;
      this.log.push(...ev);
      return ev;
    }

    _endRound(ev) {
      let triggered = false;
      this.players.forEach((P, i) => {
        for (let r = 0; r < 5; r++) {
          const L = P.lines[r];
          if (L.count === r + 1) {
            const col = this.variants.freeWall ? L.col : wallCol(r, L.color);
            P.wall[r][col] = true;
            if (P.wallColor) P.wallColor[r][col] = L.color;
            delete L.col;
            const pts = scoreTilePlacement(P.wall, r, col);
            P.score += pts;
            for (let k = 0; k < r; k++) this.lid.push(L.color);
            ev.push({ type: 'wall', player: i, row: r, col, color: L.color, points: pts });
            L.color = -1; L.count = 0;
          }
        }
        let pen = 0;
        P.floor.forEach((item, k) => { pen += FLOOR_PENALTY[k]; if (item !== 'F') this.lid.push(item); });
        if (pen) ev.push({ type: 'floor', player: i, points: pen });
        P.score = Math.max(0, P.score + pen);
        P.floor = [];
        if (P.hasMarker) this.startPlayer = i;
        if (P.wall.some((row) => row.every(Boolean))) triggered = true;
      });
      ev.push({ type: 'roundEnd', round: this.round });
      if (triggered) this._endGame(ev);
      else this._fillFactories(), ev.push({ type: 'roundStart', round: this.round, startPlayer: this.startPlayer });
    }

    _endGame(ev) {
      this.isOver = true;
      this.players.forEach((P, i) => {
        const b = endBonus(P, this.variants.freeWall);
        P.bonus = b; P.score += b.total;
        ev.push({ type: 'bonus', player: i, ...b });
      });
      const key = (i) => [this.players[i].score, this.players[i].bonus.rows];
      let best = null;
      for (let i = 0; i < this.numPlayers; i++) {
        const k = key(i);
        if (!best || k[0] > best[0] || (k[0] === best[0] && k[1] > best[1])) best = k;
      }
      this.winners = [];
      for (let i = 0; i < this.numPlayers; i++) { const k = key(i); if (k[0] === best[0] && k[1] === best[1]) this.winners.push(i); }
      ev.push({ type: 'gameOver', winners: this.winners.slice() });
    }

    tileCount() {
      let n = this.bag.length + this.lid.length + this.center.length + (this.nextFactory ? this.nextFactory.length : 0);
      for (const f of this.factories) n += f.length;
      this.players.forEach((P, r0) => {
        P.lines.forEach((L) => { n += L.count; });
        P.wall.forEach((row) => row.forEach((x) => { if (x) n++; }));
        P.floor.forEach((x) => { if (x !== 'F') n++; });
        if (P.reserve >= 0) n++;
      });
      return n;
    }

    /** 주머니에 남은 색별 타일 수(공개 정보) */
    bagCounts() { const c = [0, 0, 0, 0, 0]; for (const t of this.bag) c[t]++; return c; }

    clone() {
      const g = Object.create(AzulGame.prototype);
      g.numPlayers = this.numPlayers; g.variants = this.variants; g.seed = this.seed; g._rngState = this._rngState;
      g.bag = this.bag.slice(); g.lid = this.lid.slice(); g.center = this.center.slice();
      g.factories = this.factories.map((f) => f.slice());
      g.nextFactory = (this.nextFactory || []).slice();
      g.markerInCenter = this.markerInCenter; g.startPlayer = this.startPlayer; g.current = this.current;
      g.round = this.round; g.isOver = this.isOver; g.winners = this.winners.slice(); g.log = [];
      g.players = this.players.map((P) => ({
        score: P.score, hasMarker: P.hasMarker, reserve: P.reserve === undefined ? -1 : P.reserve,
        lines: P.lines.map((L) => ({ ...L })), wall: P.wall.map((r) => r.slice()),
        wallColor: (P.wallColor || Array.from({ length: 5 }, () => [-1, -1, -1, -1, -1])).map((r) => r.slice()),
        floor: P.floor.slice(), ...(P.bonus ? { bonus: { ...P.bonus } } : {}),
      }));
      return g;
    }
  }

  const VARIANTS = [
    { key: 'forecast', name: '공방 예보', desc: '다음 라운드 첫 공장과 주머니 잔량을 미리 공개' },
    { key: 'reserve', name: '예비 칸', desc: '가져온 타일 1개를 아껴 두었다가 나중에 한 차례를 써서 놓기' },
    { key: 'freeWall', name: '자유 벽', desc: '줄을 완성할 때 벽의 열을 직접 고르기(같은 열에 같은 색 금지)' },
  ];
  const api = { AzulGame, VARIANTS, wallColor, wallCol, scoreTilePlacement, endBonus, FLOOR_PENALTY, FACTORY_COUNT, COLORS, COLOR_NAMES, mulberry32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AzulEngine = api;
}(typeof self !== 'undefined' ? self : this));
