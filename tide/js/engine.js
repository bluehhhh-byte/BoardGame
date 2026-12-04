/* 밀물 썰물 (Tide Keepers) 엔진 — 규칙: docs/spec/tide-rules.md. UMD: 전역 TideEngine */
(function (root) { 'use strict';

const LOW = 2;
const HIGH = 79;
const HAND = 6;
const PILES = 4;

function _rand() {
    let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function _shuffle(arr) {
    let j, k, a = arr.slice();
    for (j = a.length - 1; j > 0; j--) {
        k = Math.floor(_rand.call(this) * (j + 1));
        [a[j], a[k]] = [a[k], a[j]];
    }
    return a;
}

class TideGame {
    constructor(opts = {}) {
        this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
        this.deck = _shuffle.call(this, Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i));
        this.hands = [[], []];
        for (let p of [0, 1]) {
            for (let i = 0; i < HAND; i++) {
                this.hands[p].push(this.deck.pop());
            }
            this.hands[p].sort((a, b) => a - b);
        }
        this.piles = [1, 1, 80, 80];
        this.hist = [[], [], [], []];
        this.marks = [null, null];
        this.current = 0;
        this.played = 0;
        this.turn = 0;
        this.isOver = false;
        this.won = false;
        this.left = 78;
        this._checkStuck([]);
    }

    need() {
        return this.deck.length > 0 ? 2 : 1;
    }

    canPlay(c, i) {
        return i < 2 ? (c > this.piles[i] || c === this.piles[i] - 10) : (c < this.piles[i] || c === this.piles[i] + 10);
    }

    _plays() {
        let ms = [];
        for (let i = 0; i < PILES; i++) {
            for (let c of this.hands[this.current]) {
                if (this.canPlay(c, i)) {
                    ms.push({ type: 'play', card: c, pile: i });
                }
            }
        }
        return ms;
    }

    legalMoves() {
        if (this.isOver) return [];
        let ms = this._plays();
        if (this.played >= this.need()) {
            for (let mark of [null, 'clear', 0, 1, 2, 3]) {
                ms.push({ type: 'end', mark });
            }
        }
        return ms;
    }

    _checkStuck(ev = []) {
        if (!this.isOver && this.played < this.need() && this._plays().length === 0) {
            this.isOver = true;
            this.won = false;
            ev.push({ type: 'gameOver', won: false, left: this.left });
        }
    }

    play(move) {
        if (!move || typeof move !== 'object' || this.isOver) {
            throw new Error('Illegal move');
        }
        let ev = [];
        let p = this.current;
        if (move.type === 'play') {
            if (!this.hands[p].includes(move.card) || move.pile < 0 || move.pile >= PILES || !this.canPlay(move.card, move.pile)) {
                throw new Error('Illegal move');
            }
            let back = move.pile < 2 ? move.card === this.piles[move.pile] - 10 : move.card === this.piles[move.pile] + 10;
            this.hands[p].splice(this.hands[p].indexOf(move.card), 1);
            this.piles[move.pile] = move.card;
            this.hist[move.pile].push(move.card);
            this.played++;
            this.left--;
            ev.push({ type: 'play', player: p, card: move.card, pile: move.pile, back });
            if (this.left === 0) {
                this.isOver = true;
                this.won = true;
                ev.push({ type: 'gameOver', won: true, left: 0 });
            }
        } else if (move.type === 'end') {
            if (this.played < this.need() || ![null, 'clear', 0, 1, 2, 3].includes(move.mark)) {
                throw new Error('Illegal move');
            }
            if (move.mark === 'clear') {
                this.marks[p] = null;
            } else if (typeof move.mark === 'number') {
                this.marks[p] = move.mark;
            }
            ev.push({ type: 'end', player: p, mark: this.marks[p] });
            let n = 0;
            while (this.hands[p].length < HAND && this.deck.length) {
                this.hands[p].push(this.deck.pop());
                n++;
            }
            this.hands[p].sort((a, b) => a - b);
            if (n > 0) {
                ev.push({ type: 'draw', player: p, n });
            }
            this.turn++;
            this.played = 0;
            let nx = 1 - p;
            this.current = this.hands[nx].length > 0 ? nx : p;
        } else {
            throw new Error('Illegal move');
        }
        this._checkStuck(ev);
        return ev;
    }

    stars() {
        if (this.left === 0) return 5;
        if (this.left <= 5) return 4;
        if (this.left <= 10) return 3;
        if (this.left <= 20) return 2;
        return 1;
    }

    clone() {
        let clone = Object.create(TideGame.prototype);
        clone.piles = this.piles.slice();
        clone.deck = this.deck.slice();
        clone.marks = this.marks.slice();
        clone.hist = this.hist.map(arr => arr.slice());
        clone.hands = this.hands.map(arr => arr.slice());
        clone.current = this.current;
        clone.played = this.played;
        clone.turn = this.turn;
        clone.isOver = this.isOver;
        clone.won = this.won;
        clone.left = this.left;
        clone._rngState = this._rngState;
        return clone;
    }
}

const api = { TideGame, LOW, HIGH, HAND, PILES };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.TideEngine = api;

}(typeof self !== 'undefined' ? self : this));
