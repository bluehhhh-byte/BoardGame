/**
 * Triad (삼각 대치) 엔진 — 2인 동시 선택 게임. 스펙: docs/spec/triad-spec.md
 * 매 라운드 양쪽이 소득을 공격(a)·방어(d)·투자(i)로 동시에 비공개 배분한다.
 * UMD: 브라우저 전역 TriadEngine, Node(CommonJS)에서는 module.exports.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TriadEngine = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EVENTS = ['none', 'windfall', 'tax', 'noreflect', 'wall'];

  function mulberry32(a) {
    const f = function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.getState = () => a;
    f.setState = (s) => { a = s | 0; };
    return f;
  }

  const isNat = (x) => Number.isInteger(x) && x >= 0;

  class TriadGame {
    constructor(opts = {}) {
      this.opts = {
        seed: opts.seed === undefined ? 1 : opts.seed,
        events: !!opts.events,
        eventSequence: Array.isArray(opts.eventSequence) ? opts.eventSequence.slice() : null,
        hp: opts.hp === undefined ? 16 : opts.hp,
        income: opts.income === undefined ? 5 : opts.income,
        rounds: opts.rounds === undefined ? 10 : opts.rounds,
        reflect: opts.reflect === undefined ? 0.75 : opts.reflect,
        investCost: opts.investCost === undefined ? 4 : opts.investCost,
      };
      this.rng = mulberry32(this.opts.seed);
      this.round = 1;
      this.players = [0, 1].map(() => ({ hp: this.opts.hp, income: this.opts.income, carry: 0 }));
      this.history = [];
      this.isOver = false;
      this.winner = null;
      this.event = this._drawEvent(1);
    }

    _drawEvent(round) {
      if (!this.opts.events) return 'none';
      const seq = this.opts.eventSequence;
      if (seq) return EVENTS.includes(seq[round - 1]) ? seq[round - 1] : 'none';
      return EVENTS[Math.floor(this.rng() * EVENTS.length) % EVENTS.length];
    }

    effectiveIncome(p) {
      let e = this.players[p].income;
      if (this.event === 'windfall') e += 1;
      if (this.event === 'tax') e -= 1;
      return Math.max(1, e);
    }

    legalAllocation(p, alloc) {
      if (this.isOver || !alloc) return false;
      const { a, d, i } = alloc;
      if (!isNat(a) || !isNat(d) || !isNat(i)) return false;
      return a + d + i === this.effectiveIncome(p);
    }

    playRound(allocs) {
      if (this.isOver) return { success: false, error: '이미 종료된 게임입니다.' };
      if (!Array.isArray(allocs) || allocs.length !== 2) return { success: false, error: '배분 2개가 필요합니다.' };
      for (let p = 0; p < 2; p++) {
        if (!this.legalAllocation(p, allocs[p])) return { success: false, error: `플레이어 ${p}의 배분이 합법이 아닙니다.` };
      }
      const al = allocs.map((x) => ({ a: x.a, d: x.d, i: x.i }));
      const reflectRate = this.event === 'noreflect' ? 0 : this.opts.reflect;
      const wall = this.event === 'wall' ? 2 : 0;
      const damage = [0, 0], reflected = [0, 0];
      for (let k = 0; k < 2; k++) {
        const o = 1 - k;
        const atk = al[k].a, def = al[o].d + wall;
        damage[o] += Math.max(0, atk - def);          // 막히지 않은 공격은 방어자에게
        const bounce = Math.floor(Math.min(atk, def) * reflectRate);
        damage[k] += bounce;                           // 막힌 공격의 반사는 공격자에게
        reflected[k] += bounce;
      }
      const gain = [0, 0];
      for (let p = 0; p < 2; p++) {
        const pl = this.players[p];
        pl.hp -= damage[p];
        pl.carry += al[p].i;
        gain[p] = Math.floor(pl.carry / this.opts.investCost);
        pl.carry -= gain[p] * this.opts.investCost;
        pl.income += gain[p];
      }
      this.history.push({ round: this.round, event: this.event, allocs: al, damage: damage.slice(), gain: gain.slice() });
      const over = this.round >= this.opts.rounds || this.players[0].hp <= 0 || this.players[1].hp <= 0;
      if (over) {
        this.isOver = true;
        const [p0, p1] = this.players;
        this.winner = p0.hp > p1.hp ? 0 : p0.hp < p1.hp ? 1 : p0.income > p1.income ? 0 : p0.income < p1.income ? 1 : null;
      } else {
        this.round += 1;
        this.event = this._drawEvent(this.round);
      }
      return { success: true, damage, reflected, gain, over };
    }

    clone() {
      const c = new TriadGame(this.opts);
      c.rng.setState(this.rng.getState());
      c.round = this.round;
      c.event = this.event;
      c.players = this.players.map((p) => ({ ...p }));
      c.history = this.history.map((h) => ({ ...h, allocs: h.allocs.map((x) => ({ ...x })), damage: h.damage.slice(), gain: h.gain.slice() }));
      c.isOver = this.isOver;
      c.winner = this.winner;
      return c;
    }

    getStateSnapshot() {
      return JSON.parse(JSON.stringify({ round: this.round, event: this.event, players: this.players, history: this.history, isOver: this.isOver, winner: this.winner }));
    }
  }

  return { TriadGame, EVENTS, mulberry32 };
}));
