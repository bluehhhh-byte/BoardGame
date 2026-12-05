// 후속작 후보 규칙 변형 — #11 엔진을 고치지 않고 상속으로 붙인다(연구 전용).
//  infect: 'none' | 'orth' | 'all8'
//    값 I 카드(1칸 이동)로 장미를 놓으면 주변 상대 장미를 감염(뒤집기). 'orth'=상하좌우 4칸, 'all8'=8칸.
//    값 II·III(점프)는 감염 없음 — 세균전의 복제/점프 구분을 해석한 것.
//  heroes: 영웅 카드 수(기본 4)
(function (root) {
'use strict';
const E = typeof module !== 'undefined' && module.exports ? require('../../rose-king/js/engine.js') : root.RoseEngine;

const N4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const N8 = [...N4, [-1, -1], [-1, 1], [1, -1], [1, 1]];

class VariantGame extends E.RoseGame {
  constructor(opts) {
    super(opts);
    this.rule = { infect: 'none', heroes: 4, ...(opts.rule || {}) };
    // heroes2: 후공(1번 자리)의 덧칠 수(없으면 heroes와 같음), komi: 선공(0번 자리) 점수에 더하는 덤
    this.heroes = [this.rule.heroes, this.rule.heroes2 == null ? this.rule.heroes : this.rule.heroes2];
    this.infections = 0;
  }
  play(move) {
    const p = this.current;
    let target = null;
    let mode = 'none';
    if (move && move.type === 'play') {
      const card = this.hands[p].find((c) => c.id === move.cardId);
      if (card) { mode = this.infectMode(card.n); if (mode !== 'none') target = this.target(card); }
    }
    const ev = super.play(move);
    if (target) {
      const dirs = mode === 'all8' ? N8 : N4;
      let flipped = 0;
      for (const [dr, dc] of dirs) {
        const r = target.r + dr, c = target.c + dc;
        if (r >= 0 && r < E.SIZE && c >= 0 && c < E.SIZE && this.board[r][c] === 1 - p) { this.board[r][c] = p; flipped++; }
      }
      this.infections += flipped;
      if (flipped && this.isOver) { const tmp = []; this._finish(this.endReason, tmp); }
    }
    return ev;
  }
  // infect가 문자열이면 값 I 카드만, 객체면 {1:'all8',2:'orth'}처럼 카드 값별로 정한다
  scores() { const s = super.scores(); if (this.rule.komi) s[0].total += this.rule.komi; return s; }
  infectMode(n) { const f = this.rule.infect; return typeof f === 'object' ? (f[n] || 'none') : (n === 1 ? f : 'none'); }
  clone() {
    const g = super.clone();
    Object.setPrototypeOf(g, VariantGame.prototype);
    g.rule = this.rule; g.infections = this.infections;
    return g;
  }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { VariantGame };
root.RoseVariant = { VariantGame };
}(typeof self !== 'undefined' ? self : this));
