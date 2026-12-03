/**
 * 아줄(Azul) 규칙 엔진 — 순수 JS, 외부 의존 없음, 시드로 결정적.
 * 규칙: docs/spec/azul-rules.md, API: docs/spec/azul-rose-dev-plan.md
 * 색: 0 파랑, 1 노랑, 2 빨강, 3 검정, 4 흰색. 시작 마커는 바닥에서 'F'.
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

  function endBonus(player) {
    const w = player.wall;
    let rows = 0, cols = 0, colors = 0;
    for (let r = 0; r < 5; r++) if (w[r].every(Boolean)) rows++;
    for (let c = 0; c < 5; c++) if (w.every((row) => row[c])) cols++;
    for (let color = 0; color < 5; color++) {
      let all = true;
      for (let r = 0; r < 5; r++) if (!w[r][wallCol(r, color)]) all = false;
      if (all) colors++;
    }
    return { rows, cols, colors, total: rows * 2 + cols * 7 + colors * 10 };
  }

  function newPlayer() {
    return {
      score: 0,
      lines: Array.from({ length: 5 }, () => ({ color: -1, count: 0 })),
      wall: Array.from({ length: 5 }, () => [false, false, false, false, false]),
      floor: [],
      hasMarker: false,
    };
  }

  class AzulGame {
    constructor(opts) {
      opts = opts || {};
      const n = opts.players || 2;
      if (!FACTORY_COUNT[n]) throw new Error('players must be 2, 3, or 4');
      this.numPlayers = n;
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
      for (const f of this.factories) {
        f.length = 0;
        for (let k = 0; k < 4; k++) { const t = this._drawTile(); if (t < 0) break; f.push(t); }
      }
      this.current = this.startPlayer;
    }

    /** 이 줄에 이 색을 놓을 수 있는가 */
    canPlaceOnLine(p, line, color) {
      const L = this.players[p].lines[line];
      if (L.count >= line + 1) return false;
      if (L.color !== -1 && L.color !== color) return false;
      if (this.players[p].wall[line][wallCol(line, color)]) return false;
      return true;
    }

    legalMoves() {
      if (this.isOver) return [];
      const moves = [], p = this.current;
      const addFor = (source, colors) => {
        for (const color of colors) {
          for (let line = 0; line < 5; line++) if (this.canPlaceOnLine(p, line, color)) moves.push({ source, color, line });
          moves.push({ source, color, line: 'floor' });
        }
      };
      this.factories.forEach((f, i) => { if (f.length) addFor(i, [...new Set(f)].sort()); });
      if (this.center.length) addFor('center', [...new Set(this.center)].sort());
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
      let taken;
      if (source === 'center') {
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
      if (line !== 'floor') {
        if (!(line >= 0 && line < 5) || !this.canPlaceOnLine(p, line, color)) throw new Error('illegal line');
        const L = P.lines[line];
        L.color = color;
        const room = line + 1 - L.count, put = Math.min(room, taken.length);
        L.count += put;
        for (let k = put; k < taken.length; k++) this._toFloor(p, color, ev);
        ev.push({ type: 'take', player: p, source, color, count: taken.length, line, placed: put });
      } else {
        for (const t of taken) this._toFloor(p, t, ev);
        ev.push({ type: 'take', player: p, source, color, count: taken.length, line: 'floor', placed: 0 });
      }

      const empty = this.center.length === 0 && this.factories.every((f) => f.length === 0);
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
            const col = wallCol(r, L.color);
            P.wall[r][col] = true;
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
        const b = endBonus(P);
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
      let n = this.bag.length + this.lid.length + this.center.length;
      for (const f of this.factories) n += f.length;
      this.players.forEach((P, r0) => {
        P.lines.forEach((L) => { n += L.count; });
        P.wall.forEach((row) => row.forEach((x) => { if (x) n++; }));
        P.floor.forEach((x) => { if (x !== 'F') n++; });
      });
      return n;
    }

    clone() {
      const g = Object.create(AzulGame.prototype);
      const copy = JSON.parse(JSON.stringify({ ...this, log: [] }));
      Object.assign(g, copy);
      return g;
    }
  }

  const api = { AzulGame, wallColor, wallCol, scoreTilePlacement, endBonus, FLOOR_PENALTY, FACTORY_COUNT, COLORS, COLOR_NAMES, mulberry32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AzulEngine = api;
}(typeof self !== 'undefined' ? self : this));
