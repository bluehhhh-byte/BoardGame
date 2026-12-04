/* 구름다리 마을 (Cloud Bridges) 엔진 — 규칙: docs/spec/bridge-rules.md. UMD: 전역 BridgeEngine */
(function (root) {
  'use strict';
  const PEAKS = ['솔봉', '매봉', '학봉', '운봉', '구름봉', '별봉', '범봉', '꽃봉'];
  const VALUE = [1, 1, 1, 1, 3, 1, 1, 1];
  const LINKS = [[0, 1], [1, 2], [0, 3], [0, 4], [1, 4], [2, 4], [2, 5], [3, 4], [4, 5], [3, 6], [4, 6], [4, 7], [5, 7], [6, 7]];
  const DEG = PEAKS.map((_, q) => LINKS.filter((l) => l.includes(q)).length);
  const HAND = 5, MARKET = 3, COPIES = 3;
  const sortN = (a) => a.sort((x, y) => x - y);

  class BridgeGame {
    constructor(opts = {}) {
      this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
      const cards = []; for (let q = 0; q < PEAKS.length; q++) for (let i = 0; i < COPIES; i++) cards.push(q);
      this.deck = this._shuffle(cards);
      this.hands = [[], []];
      for (let p = 0; p < 2; p++) { for (let i = 0; i < 3; i++) this.hands[p].push(this.deck.pop()); sortN(this.hands[p]); }
      this.market = []; for (let i = 0; i < MARKET; i++) this.market.push(this.deck.pop());
      this.discard = [];
      this.bridge = Array(LINKS.length).fill(null);
      this.ctrl = Array(PEAKS.length).fill(null);
      // 후(도담) 보정: 구름봉에 닿지 않는 바깥 자리 하나(무작위)에 다리 1개를 놓고 시작
      { let l; do { l = Math.floor(this._rand() * LINKS.length); } while (LINKS[l].includes(4)); this.bridge[l] = 1; this.headStart = l; }
      this.scores = [0, 0]; this.scoring = 0;
      this.current = 0; this.phase = 'play'; this.turn = 0; this.isOver = false; this.winner = null;
    }

    _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    _shuffle(arr) { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(this._rand() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; }

    controlValue(p) { return this.ctrl.reduce((s, o, q) => s + (o === p ? VALUE[q] : 0), 0); }
    _count(h, q) { return h.filter((c) => c === q).length; }

    legalMoves() {
      if (this.isOver) return [];
      const p = this.current, h = this.hands[p], ms = [];
      if (this.phase === 'discard') return sortN([...new Set(h)]).map((c) => ({ type: 'discard', card: c }));
      for (let l = 0; l < LINKS.length; l++) {
        const [a, b] = LINKS[l];
        if (this.bridge[l] !== null || this.ctrl[a] === 1 - p || this.ctrl[b] === 1 - p) continue;
        for (const c of [a, b]) if (h.includes(c)) ms.push({ type: 'build', link: l, card: c });
      }
      for (let l = 0; l < LINKS.length; l++) {
        if (this.bridge[l] !== 1 - p) continue;
        for (const c of LINKS[l]) if (this._count(h, c) >= 2) ms.push({ type: 'cut', link: l, card: c });
      }
      for (let i = 0; i < this.market.length; i++) ms.push({ type: 'end', take: i });
      if (this.deck.length) ms.push({ type: 'end', take: 'deck' });
      return ms;
    }

    _remove(p, card, n) { for (let i = 0; i < n; i++) { this.hands[p].splice(this.hands[p].indexOf(card), 1); this.discard.push(card); } }

    _update(ev) {
      let changed = true;
      while (changed) {
        changed = false;
        for (let q = 0; q < PEAKS.length; q++) {
          const c = [0, 0];
          LINKS.forEach((l, i) => { if (l.includes(q) && this.bridge[i] !== null) c[this.bridge[i]]++; });
          const o = c[0] * 2 > DEG[q] ? 0 : c[1] * 2 > DEG[q] ? 1 : null;
          if (o === this.ctrl[q]) continue;
          this.ctrl[q] = o; changed = true;
          if (o === null) { ev.push({ type: 'lose', peak: q }); continue; }
          const removed = [];
          LINKS.forEach((l, i) => { if (l.includes(q) && this.bridge[i] === 1 - o) { this.bridge[i] = null; removed.push(i); } });
          ev.push({ type: 'claim', player: o, peak: q, removed });
        }
      }
    }

    play(move) {
      if (!move || typeof move !== 'object' || this.isOver) throw new Error('Illegal move');
      const ok = this.legalMoves().some((m) => m.type === move.type && m.link === move.link && m.card === move.card && m.take === move.take);
      if (!ok) throw new Error('Illegal move');
      const p = this.current, ev = [];
      if (move.type === 'build') {
        this._remove(p, move.card, 1); this.bridge[move.link] = p;
        ev.push({ type: 'build', player: p, link: move.link, card: move.card });
        this._update(ev);
      } else if (move.type === 'cut') {
        this._remove(p, move.card, 2); this.bridge[move.link] = null;
        ev.push({ type: 'cut', player: p, link: move.link, card: move.card });
        this._update(ev);
      } else if (move.type === 'end') {
        let card;
        if (move.take === 'deck') card = this.deck.pop();
        else { card = this.market.splice(move.take, 1)[0]; if (this.deck.length) this.market.push(this.deck.pop()); }
        this.hands[p].push(card);
        ev.push({ type: 'take', player: p, from: move.take, card });
        sortN(this.hands[p]);
        if (this.hands[p].length > HAND) { this.phase = 'discard'; return ev; }
        this._afterTurn(ev);
      } else {
        this._remove(p, move.card, 1);
        ev.push({ type: 'discard', player: p, card: move.card });
        this.phase = 'play';
        this._afterTurn(ev);
      }
      return ev;
    }

    _afterTurn(ev) {
      if (!this.deck.length) this._score(ev);
      if (!this.isOver) { this.turn++; this.current = 1 - this.current; }
    }

    _score(ev) {
      this.scoring++;
      const gain = [0, 1].map((p) => this.controlValue(p) * this.scoring);
      this.scores[0] += gain[0]; this.scores[1] += gain[1];
      ev.push({ type: 'score', round: this.scoring, gain, scores: this.scores.slice() });
      if (this.scoring === 3) { this._finish(ev); return; }
      this.deck = this._shuffle(this.discard); this.discard = [];
      while (this.market.length < MARKET && this.deck.length) this.market.push(this.deck.pop());
      ev.push({ type: 'reshuffle', n: this.deck.length });
      if (!this.deck.length) this._score(ev);
    }

    _finish(ev) {
      this.isOver = true;
      const [a, b] = this.scores;
      if (a !== b) this.winner = a > b ? 0 : 1;
      else { const c0 = this.controlValue(0), c1 = this.controlValue(1); this.winner = c0 > c1 ? 0 : 1; }
      ev.push({ type: 'gameOver', winner: this.winner, scores: this.scores.slice() });
    }

    clone() {
      const g = Object.create(BridgeGame.prototype);
      g.deck = this.deck.slice(); g.hands = this.hands.map((h) => h.slice()); g.market = this.market.slice(); g.discard = this.discard.slice();
      g.bridge = this.bridge.slice(); g.ctrl = this.ctrl.slice(); g.scores = this.scores.slice(); g.scoring = this.scoring;
      g.headStart = this.headStart; g.current = this.current; g.phase = this.phase; g.turn = this.turn; g.isOver = this.isOver; g.winner = this.winner;
      g._rngState = this._rngState;
      return g;
    }
  }

  const api = { BridgeGame, PEAKS, VALUE, LINKS, DEG, HAND, MARKET };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BridgeEngine = api;
}(typeof self !== 'undefined' ? self : this));
