/* 쇼군(Shogun, 2006) 엔진 — UI와 분리된 결정론적 규칙 모듈 (CommonJS + 브라우저 전역)
 * 모든 상태는 JSON 직렬화 가능한 평범한 객체 g.s 에 있고, 난수는 s.rng(uint32) 하나로 흐른다.
 * 잘못된 입력은 {ok:false,error} 를 돌려주며 상태를 바꾸지 않는다. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShogunEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ACTIONS = ['castle', 'temple', 'theater', 'rice', 'tax', 'deploy5', 'deploy3', 'deploy1move', 'battleMoveA', 'battleMoveB'];
  const ACTION_INFO = {
    castle: { ko: '성 건설', cost: 3, desc: '비용 3 · 지방에 성 1개(점수 3점 다수)' },
    temple: { ko: '사찰 건설', cost: 2, desc: '비용 2 · 지방에 사찰 1개(2점 다수)' },
    theater: { ko: '극장 건설', cost: 1, desc: '비용 1 · 지방에 극장 1개(1점 다수)' },
    rice: { ko: '쌀 징발', cost: 0, desc: '지방 쌀 수확 · 반란 표지' },
    tax: { ko: '세금 징수', cost: 0, desc: '지방 세금 수입 · 반란 표지' },
    deploy5: { ko: '5군 배치', cost: 3, desc: '비용 3 · 지방에 군대 5' },
    deploy3: { ko: '3군 배치', cost: 2, desc: '비용 2 · 지방에 군대 3' },
    deploy1move: { ko: '1군+이동', cost: 1, desc: '비용 1 · 군대 1 배치 후 자기 인접 지방으로 이동' },
    battleMoveA: { ko: '진군 A', cost: 0, desc: '지방에서 인접 지방으로 이동·공격' },
    battleMoveB: { ko: '진군 B', cost: 0, desc: '지방에서 인접 지방으로 이동·공격' }
  };
  const SPECIALS = [
    { id: 'tax', order: 1, ko: '1번 · +1 세금', desc: '이번 라운드 모든 세금 징수 +1' },
    { id: 'rice', order: 2, ko: '2번 · +1 쌀', desc: '이번 라운드 모든 쌀 징발 +1' },
    { id: 'deploy6', order: 3, ko: '3번 · 6군 배치', desc: '5군 배치가 6군이 된다' },
    { id: 'attack', order: 4, ko: '4번 · +1 공격', desc: '공격할 때 내 큐브 +1' },
    { id: 'defense', order: 5, ko: '5번 · +1 방어', desc: '방어할 때 내 큐브 +1' }
  ];
  const SEASONS = ['봄', '여름', '가을', '겨울'];
  const COLORS = [
    { id: 0, name: '오다', crest: '織', color: '#ef4444' },
    { id: 1, name: '다케다', crest: '武', color: '#f59e0b' },
    { id: 2, name: '우에스기', crest: '上', color: '#38bdf8' },
    { id: 3, name: '도쿠가와', crest: '徳', color: '#10b981' },
    { id: 4, name: '모리', crest: '毛', color: '#c084fc' }
  ];
  const REGIONS = [
    { id: 0, name: '규슈' }, { id: 1, name: '주고쿠·시코쿠' }, { id: 2, name: '긴키' },
    { id: 3, name: '주부' }, { id: 4, name: '간토·도호쿠' }
  ];
  const NAMES = ['히젠', '분고', '히고', '사쓰마', '이요', '도사', '아키', '이즈모', '야마시로', '셋쓰', '야마토', '오미',
    '오와리', '미노', '에치고', '가이', '사가미', '시모사', '데와', '무쓰'];
  const RICE = [2, 1, 2, 3, 1, 2, 3, 1, 3, 2, 1, 2, 2, 3, 1, 2, 1, 2, 2, 3];
  const TAX = [1, 2, 2, 1, 3, 1, 1, 2, 2, 3, 2, 1, 1, 1, 3, 2, 2, 2, 1, 1];
  const SEA = [[0, 7], [3, 4], [8, 15], [11, 12], [14, 19], [16, 12]];
  const START_GOLD = { 3: 18, 4: 15, 5: 12 };
  const ARMY_SUPPLY = 40;
  const PEASANTS = 2;
  const REBELS = 2;
  const TOWER_MAX = 8;
  const BUILD_PTS = { castle: 3, temple: 2, theater: 1 };

  // 인접: 같은 지역 줄 좌우, 위아래, (r+c)가 짝수일 때 대각, 그리고 해로 6개
  function buildAdj() {
    const adj = Array.from({ length: 20 }, () => []);
    const link = (a, b, sea) => { adj[a].push({ to: b, sea: !!sea }); adj[b].push({ to: a, sea: !!sea }); };
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) {
      const id = r * 4 + c;
      if (c < 3) link(id, id + 1);
      if (r < 4) link(id, id + 4);
      if (r < 4 && c < 3 && (r + c) % 2 === 0) link(id, id + 5);
    }
    SEA.forEach(([a, b]) => link(a, b, true));
    return adj;
  }
  const ADJ = buildAdj();
  const OUT_3P = []; // 3인: 규슈 줄(0~3)과 간토 줄(16~19) 8개 지방 제외
  for (let i = 0; i < 4; i++) { OUT_3P.push(i); OUT_3P.push(16 + i); }

  const EVENTS = [
    { id: 'harvest', name: '풍년', desc: '쌀 징발 +1', mods: { riceDelta: 1 } },
    { id: 'famine', name: '흉년', desc: '쌀 징발 −1', mods: { riceDelta: -1 } },
    { id: 'boom', name: '호황', desc: '세금 징수 +1', mods: { taxDelta: 1 } },
    { id: 'slump', name: '불황', desc: '세금 징수 −1', mods: { taxDelta: -1 } },
    { id: 'levy', name: '징집령', desc: '모든 배치 +1군', mods: { deployDelta: 1 } },
    { id: 'shortage', name: '병참 부족', desc: '모든 배치 −1군(최소 1)', mods: { deployDelta: -1 } },
    { id: 'castles', name: '축성 장려', desc: '성 건설비 −1', mods: { cost: { castle: -1 } } },
    { id: 'offering', name: '사찰 공양', desc: '사찰 건설비 −1', mods: { cost: { temple: -1 } } },
    { id: 'show', name: '극장 흥행', desc: '극장 건설 무료', mods: { cost: { theater: -1 } } },
    { id: 'burden', name: '부역 부담', desc: '모든 건설비 +1', mods: { cost: { castle: 1, temple: 1, theater: 1 } } },
    { id: 'unrest', name: '농민 불만', desc: '반란군 +1', mods: { revoltDelta: 1 } },
    { id: 'peace', name: '태평성대', desc: '반란군 −1(최소 1)', mods: { revoltDelta: -1 } },
    { id: 'limit', name: '행군 제한', desc: '진군 한 번에 최대 3군', mods: { moveLimit: 3 } },
    { id: 'cap', name: '수입 상한', desc: '쌀·세금 수입 최대 2', mods: { incomeCap: 2 } }
  ];
  const WINTER_EVENTS = [
    { id: 'rats', name: '쥐떼', desc: '쌀 1 손실', loss: 1 },
    { id: 'flood', name: '홍수', desc: '쌀 2 손실', loss: 2 },
    { id: 'fire', name: '창고 화재', desc: '쌀 절반 손실(내림)', loss: 'half' },
    { id: 'calm', name: '평온한 겨울', desc: '쌀 손실 없음', loss: 0 }
  ];

  // ---------- 난수 ----------
  function rnd(s) {
    s.rng = (s.rng + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function rint(s, n) { return Math.floor(rnd(s) * n); }
  function shuffle(s, arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = rint(s, i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  function provYield(side, id) { return side === 'moon' ? { rice: TAX[id], tax: RICE[id] } : { rice: RICE[id], tax: TAX[id] }; }

  class ShogunGame {
    constructor(opts) {
      if (opts && opts.__state) { this.s = opts.__state; return; }
      opts = opts || {};
      const n = opts.players || opts.playerCount || 4;
      if (![3, 4, 5].includes(n)) throw new Error('players must be 3..5');
      const seed = (opts.seed >>> 0) || 1;
      const side = opts.side === 'moon' ? 'moon' : 'sun';
      const s = { v: 1, seed, rng: seed, n, side, year: 1, season: 0, round: 1, phase: 'PLAN', log: [], pending: null, result: null };
      const humans = Array.isArray(opts.humans) ? opts.humans : (opts.humans === undefined ? [0] : []);
      const hc = Number.isInteger(opts.humanColor) ? opts.humanColor % 5 : 0;
      const colors = [hc]; for (let c = 0; colors.length < n; c++) if (c !== hc) colors.push(c);
      s.players = colors.map((color, i) => ({ id: i, color, human: humans.includes(i), gold: START_GOLD[n], rice: 0, vp: 0, special: null, bid: 0 }));
      s.active = []; for (let i = 0; i < 20; i++) if (n > 3 || !OUT_3P.includes(i)) s.active.push(i);
      s.prov = [];
      for (let i = 0; i < 20; i++) s.prov.push({ id: i, active: s.active.includes(i), owner: null, armies: s.active.includes(i) ? PEASANTS : 0, castle: false, temple: false, theater: false, revolt: false });
      const deal = shuffle(s, s.active);
      if (Array.isArray(opts.humanStartProvs) && opts.humanStartProvs.length > 0 && humans.length > 0) {
        const picked = opts.humanStartProvs.filter(id => s.active.includes(id)).slice(0, 3);
        const rest = deal.filter(id => !picked.includes(id));
        const humanId = humans[0];
        let rIdx = 0;
        for (let slot = 0; slot < 3; slot++) {
          for (let pid = 0; pid < n; pid++) {
            const provId = (pid === humanId && slot < picked.length) ? picked[slot] : rest[rIdx++];
            const p = s.prov[provId];
            p.owner = pid;
            p.armies = 2;
          }
        }
      } else {
        for (let k = 0; k < n * 3; k++) { const p = s.prov[deal[k]]; p.owner = k % n; p.armies = 2; }
      }
      s.eventDeck = shuffle(s, EVENTS.map(e => e.id));
      s.tower = [];
      s.plans = {};
      this.s = s;
      this.startRound();
    }

    // ---------- 공통 ----------
    static restore(json) { return new ShogunGame({ __state: typeof json === 'string' ? JSON.parse(json) : JSON.parse(JSON.stringify(json)) }); }
    serialize() { return JSON.stringify(this.s); }
    clone() { return ShogunGame.restore(this.serialize()); }
    log(msg, kind) { const s = this.s; s.log.push({ round: s.round, kind: kind || 'info', msg }); if (s.log.length > 500) s.log.splice(0, s.log.length - 500); }
    name(pid) { return pid === null || pid === undefined ? '중립' : `${COLORS[this.s.players[pid].color].name}군`; }
    pname(id) { return NAMES[id]; }
    neighbors(id) { return ADJ[id].filter(e => this.s.prov[e.to].active); }
    owned(pid) { return this.s.prov.filter(p => p.owner === pid); }
    armiesOf(pid) { return this.s.prov.reduce((a, p) => a + (p.owner === pid ? p.armies : 0), 0); }
    reserve(pid) { return ARMY_SUPPLY - this.armiesOf(pid); }
    yields(id) { return provYield(this.s.side, id); }
    isHuman(pid) { return !!this.s.players[pid].human; }
    buildingCount(p) { return (p.castle ? 1 : 0) + (p.temple ? 1 : 0) + (p.theater ? 1 : 0); }
    eventMods() { const e = this.s.event ? EVENTS.find(x => x.id === this.s.event) : null; return e ? e.mods : {}; }
    buildCost(action) { const base = ACTION_INFO[action].cost; const d = ((this.eventMods().cost || {})[action]) || 0; return Math.max(0, base + d); }
    deployCost(action) { return ACTION_INFO[action].cost; }
    hasSpecial(pid, id) { return this.s.players[pid].special === id; }
    actionRevealed() { const s = this.s; return s.phase === 'EXEC' ? Math.max(5, s.execIdx + 1) : 5; }

    // ---------- 라운드 ----------
    startRound() {
      const s = this.s;
      if (s.season === 3) { this.winter(); return; }
      s.actionOrder = shuffle(s, ACTIONS);
      s.execIdx = 0; s.execTurn = 0; s.turnOrder = []; s.selection = null; s.event = null;
      s.cands = [];
      for (let i = 0; i < 3; i++) {
        if (!s.eventDeck.length) s.eventDeck = shuffle(s, EVENTS.map(e => e.id));
        s.cands.push(s.eventDeck.shift());
      }
      s.plans = {}; s.players.forEach(p => { p.special = null; p.bid = 0; });
      s.phase = 'PLAN';
      this.log(`${s.year}년차 ${SEASONS[s.season]} — 행동 순서 1~5 공개: ${s.actionOrder.slice(0, 5).map(a => ACTION_INFO[a].ko).join(' → ')}`, 'round');
    }

    planOf(pid) { return this.s.plans[pid] || null; }

    validatePlan(pid, plan) {
      const s = this.s;
      if (s.phase !== 'PLAN') return { ok: false, error: '계획 단계가 아닙니다' };
      const p = s.players[pid];
      if (!p) return { ok: false, error: '없는 플레이어' };
      if (s.plans[pid]) return { ok: false, error: '이미 계획을 확정했습니다' };
      if (!plan || typeof plan !== 'object' || typeof plan.slots !== 'object' || plan.slots === null) return { ok: false, error: '계획 형식 오류' };
      const used = new Set();
      for (const k of Object.keys(plan.slots)) {
        if (!ACTIONS.includes(k)) return { ok: false, error: `알 수 없는 행동 ${k}` };
        const v = plan.slots[k];
        if (v === null || v === undefined) continue;
        if (!Number.isInteger(v) || v < 0 || v > 19) return { ok: false, error: '지방 카드 오류' };
        const pr = s.prov[v];
        if (!pr.active || pr.owner !== pid) return { ok: false, error: `${NAMES[v]} 카드를 보유하지 않았습니다` };
        if (used.has(v)) return { ok: false, error: `${NAMES[v]} 카드를 중복 배정할 수 없습니다` };
        used.add(v);
      }
      if (!Number.isInteger(plan.bid) || plan.bid < 0 || plan.bid > p.gold) return { ok: false, error: '입찰액이 올바르지 않습니다' };
      return { ok: true };
    }

    submitPlan(pid, plan) {
      const v = this.validatePlan(pid, plan);
      if (!v.ok) return v;
      const slots = {}; ACTIONS.forEach(a => { slots[a] = Number.isInteger(plan.slots[a]) ? plan.slots[a] : null; });
      this.s.plans[pid] = { slots, bid: plan.bid };
      if (this.s.players.every(p => this.s.plans[p.id])) this.resolvePlans();
      return { ok: true };
    }

    resolvePlans() {
      const s = this.s;
      // 입찰 공개
      const tie = shuffle(s, s.players.map(p => p.id));
      const order = s.players.map(p => p.id).sort((a, b) => (s.plans[b].bid - s.plans[a].bid) || (tie.indexOf(a) - tie.indexOf(b)));
      s.players.forEach(p => { p.bid = s.plans[p.id].bid; p.gold -= p.bid; });
      s.event = s.cands[rint(s, 3)];
      const ev = EVENTS.find(e => e.id === s.event);
      this.log(`입찰 공개: ${order.map(i => `${this.name(i)} ${s.players[i].bid}`).join(', ')}`, 'bid');
      this.log(`이벤트 결정: ${ev.name} — ${ev.desc}`, 'event');
      s.selection = { order, idx: 0 };
      s.phase = 'SPECIAL';
      s.pending = { kind: 'special', player: order[0] };
    }

    availableSpecials() { const taken = this.s.players.map(p => p.special); return SPECIALS.filter(c => !taken.includes(c.id)); }

    chooseSpecial(pid, id) {
      const s = this.s;
      if (s.phase !== 'SPECIAL' || !s.pending || s.pending.kind !== 'special') return { ok: false, error: '특수 카드를 고르는 단계가 아닙니다' };
      if (s.pending.player !== pid) return { ok: false, error: '당신의 선택 차례가 아닙니다' };
      if (!this.availableSpecials().some(c => c.id === id)) return { ok: false, error: '선택할 수 없는 카드입니다' };
      s.players[pid].special = id;
      this.log(`${this.name(pid)}: 특수 카드 「${SPECIALS.find(c => c.id === id).ko}」 선택`, 'special');
      s.selection.idx++;
      if (s.selection.idx >= s.players.length) {
        s.turnOrder = s.players.map(p => p.id).sort((a, b) => SPECIALS.find(c => c.id === s.players[a].special).order - SPECIALS.find(c => c.id === s.players[b].special).order);
        s.pending = null; s.phase = 'EXEC'; s.execIdx = 0; s.execTurn = 0;
        this.log(`턴 순서: ${s.turnOrder.map(i => this.name(i)).join(' → ')}`, 'order');
      } else s.pending = { kind: 'special', player: s.selection.order[s.selection.idx] };
      return { ok: true };
    }

    // ---------- 실행 ----------
    currentExec() {
      const s = this.s;
      if (s.phase !== 'EXEC') return null;
      const pid = s.turnOrder[s.execTurn];
      const action = s.actionOrder[s.execIdx];
      return { player: pid, action, province: s.plans[pid].slots[action] };
    }

    nextExecCursor() {
      const s = this.s;
      s.execTurn++;
      if (s.execTurn >= s.turnOrder.length) { s.execTurn = 0; s.execIdx++; }
      if (s.execIdx >= 10) this.endRound();
    }

    endRound() {
      const s = this.s;
      s.phase = 'PLAN'; s.pending = null;
      s.season++; s.round++;
      if (s.round > 8) { this.finish(); return; }
      this.startRound();
    }

    /** 현재 (행동, 플레이어) 하나를 처리한다. 사람 입력이 필요하면 pending을 만들고 멈춘다. */
    execOne() {
      const s = this.s;
      const cur = this.currentExec();
      if (!cur) return false;
      const pid = cur.player, action = cur.action, id = cur.province;
      const label = `${this.name(pid)} ${ACTION_INFO[action].ko}`;
      const pl = s.players[pid];
      const prov = id === null ? null : s.prov[id];
      if (!prov || prov.owner !== pid) { this.log(`${label}: 쓸 수 있는 지방 카드가 없어 건너뜀`, 'skip'); this.nextExecCursor(); return true; }
      if (['castle', 'temple', 'theater'].includes(action)) {
        const cost = this.buildCost(action);
        if (prov[action]) this.log(`${label}: ${NAMES[id]}에 이미 있어 건너뜀`, 'skip');
        else if (pl.gold < cost) this.log(`${label}: 자금 부족(${cost}) 건너뜀`, 'skip');
        else { pl.gold -= cost; prov[action] = true; this.log(`${label}: ${NAMES[id]} 건설 (−${cost})`, 'build'); }
      } else if (action === 'rice' || action === 'tax') {
        this.requisition(pid, id, action, label);
      } else if (action.startsWith('deploy')) {
        const cost = this.deployCost(action);
        let n = action === 'deploy5' ? 5 : action === 'deploy3' ? 3 : 1;
        if (action === 'deploy5' && this.hasSpecial(pid, 'deploy6')) n = 6;
        n = Math.max(1, n + (this.eventMods().deployDelta || 0));
        if (pl.gold < cost) this.log(`${label}: 자금 부족 건너뜀`, 'skip');
        else {
          n = Math.min(n, this.reserve(pid));
          if (n <= 0) this.log(`${label}: 보급 군대 없음 건너뜀`, 'skip');
          else {
            pl.gold -= cost; prov.armies += n;
            this.log(`${label}: ${NAMES[id]}에 군대 +${n} (−${cost})`, 'deploy');
            if (action === 'deploy1move' && prov.armies >= 2 && this.legalOrders(pid, id, true).length) {
              s.pending = { kind: 'order', player: pid, action, from: id, friendly: true };
              return true;
            }
          }
        }
      } else { // battleMoveA/B
        if (prov.armies < 2 || !this.legalOrders(pid, id, false).length) this.log(`${label}: ${NAMES[id]}에서 움직일 수 없어 건너뜀`, 'skip');
        else { s.pending = { kind: 'order', player: pid, action, from: id, friendly: false }; return true; }
      }
      this.nextExecCursor();
      return true;
    }

    legalOrders(pid, from, friendlyOnly) {
      const s = this.s, pr = s.prov[from];
      if (!pr || pr.owner !== pid || pr.armies < 2) return [];
      const max = Math.min(pr.armies - 1, this.eventMods().moveLimit || 99);
      const out = [];
      for (const e of this.neighbors(from)) {
        const t = s.prov[e.to];
        if (friendlyOnly && t.owner !== pid) continue;
        out.push({ to: e.to, max, sea: e.sea, kind: t.owner === pid ? 'move' : (t.owner === null ? 'neutral' : 'attack') });
      }
      return out;
    }

    submitOrder(pid, order) {
      const s = this.s;
      if (!s.pending || s.pending.kind !== 'order') return { ok: false, error: '이동 명령을 받는 단계가 아닙니다' };
      if (s.pending.player !== pid) return { ok: false, error: '당신의 차례가 아닙니다' };
      if (!order || !Number.isInteger(order.to) || !Number.isInteger(order.count)) return { ok: false, error: '명령 형식 오류' };
      const legal = this.legalOrders(pid, s.pending.from, s.pending.friendly).find(o => o.to === order.to);
      if (!legal) return { ok: false, error: '인접하지 않거나 갈 수 없는 지방입니다' };
      if (order.count < 1 || order.count > legal.max) return { ok: false, error: `이동 군대는 1~${legal.max}(출발지에 1군 잔류)` };
      const from = s.pending.from;
      s.pending = null;
      this.doMove(pid, from, order.to, order.count);
      this.nextExecCursor();
      return { ok: true };
    }

    skipOrder(pid) {
      const s = this.s;
      if (!s.pending || s.pending.kind !== 'order') return { ok: false, error: '이동 명령을 받는 단계가 아닙니다' };
      if (s.pending.player !== pid) return { ok: false, error: '당신의 차례가 아닙니다' };
      this.log(`${this.name(pid)}: 이동하지 않음`, 'skip');
      s.pending = null; this.nextExecCursor();
      return { ok: true };
    }

    doMove(pid, from, to, count) {
      const s = this.s, A = s.prov[from], T = s.prov[to];
      A.armies -= count;
      if (T.owner === pid) { T.armies += count; this.log(`${this.name(pid)}: ${NAMES[from]}→${NAMES[to]} 군대 ${count} 이동`, 'move'); return; }
      const defCode = T.owner === null ? -1 : T.owner;
      const res = this.fight({ who: pid, n: count, bonus: this.hasSpecial(pid, 'attack') ? 1 : 0 },
        { who: defCode, n: T.armies, bonus: defCode >= 0 && this.hasSpecial(defCode, 'defense') ? 1 : 0 });
      const defName = T.owner === null ? '중립(농민)' : this.name(T.owner);
      if (res.attWins) {
        T.owner = pid; T.armies = res.attLeft; T.revolt = false;
        this.log(`⚔ ${this.name(pid)} ${NAMES[from]}→${NAMES[to]}(${defName}) 승리: 낙하 ${res.oa}:${res.od}, 점령군 ${res.attLeft}`, 'battle');
      } else {
        T.armies = res.defLeft;
        this.log(`⚔ ${this.name(pid)} ${NAMES[from]}→${NAMES[to]}(${defName}) 패배: 낙하 ${res.oa}:${res.od}, 수비 ${res.defLeft} 잔존`, 'battle');
      }
      s.lastBattle = { from, to, att: pid, def: defCode, attWins: res.attWins, oa: res.oa, od: res.od, round: s.round, isRevolt: false, seq: (s.battleSeq = (s.battleSeq || 0) + 1) };
    }

    /** 큐브 타워 모델: 공격+방어+타워 잔류 큐브를 섞어 일부만 떨어뜨리고, 나머지는 타워에 남아 다음 전투로 이월 */
    fight(att, def) {
      const s = this.s;
      const pool = [];
      for (let i = 0; i < att.n + att.bonus; i++) pool.push(att.who);
      for (let i = 0; i < def.n + def.bonus; i++) pool.push(def.who);
      s.tower.forEach(c => pool.push(c));
      const mixed = shuffle(s, pool);
      let stuck = Math.min(Math.floor(mixed.length * 0.12 + rnd(s) * 0.7), mixed.length - 2);
      if (stuck < 0) stuck = 0;
      const kept = mixed.slice(0, stuck), out = mixed.slice(stuck);
      s.tower = kept.slice(-TOWER_MAX);
      const oa = out.filter(c => c === att.who).length, od = out.filter(c => c === def.who).length;
      const attWins = oa > od; // 동률은 방어 승리
      return { oa, od, attWins, attLeft: attWins ? Math.max(1, att.n - od) : 0, defLeft: attWins ? 0 : Math.max(1, def.n - oa) };
    }

    requisition(pid, id, kind, label) {
      const s = this.s, pr = s.prov[id], pl = s.players[pid], m = this.eventMods();
      const y = this.yields(id)[kind];
      let amt = y + (kind === 'rice' ? (m.riceDelta || 0) : (m.taxDelta || 0));
      if (kind === 'rice' && this.hasSpecial(pid, 'rice')) amt += 1;
      if (kind === 'tax' && this.hasSpecial(pid, 'tax')) amt += 1;
      amt = Math.max(0, amt);
      if (m.incomeCap) amt = Math.min(amt, m.incomeCap);
      if (kind === 'rice') pl.rice += amt; else pl.gold += amt;
      this.log(`${label}: ${NAMES[id]}에서 ${kind === 'rice' ? '쌀' : '자금'} +${amt}`, 'income');
      if (pr.revolt) this.revolt(id, `${NAMES[id]}에 이미 반란 표지가 있어 반란 발생`);
      else pr.revolt = true;
    }

    revolt(id, why) {
      const s = this.s, pr = s.prov[id], owner = pr.owner;
      if (owner === null) return;
      const rebels = Math.max(1, REBELS + (this.eventMods().revoltDelta || 0));
      const res = this.fight({ who: -2, n: rebels, bonus: 0 }, { who: owner, n: pr.armies, bonus: this.hasSpecial(owner, 'defense') ? 1 : 0 });
      if (res.attWins) {
        pr.owner = null; pr.armies = PEASANTS; pr.castle = pr.temple = pr.theater = false; pr.revolt = false;
        this.log(`🔥 ${why}: 반란군 승리(${res.oa}:${res.od}) — ${NAMES[id]}은(는) ${this.name(owner)}의 손을 떠나 중립이 되고 건물이 파괴됨`, 'revolt');
      } else {
        pr.armies = res.defLeft; pr.revolt = false;
        this.log(`🔥 ${why}: ${this.name(owner)} 진압 성공(${res.oa}:${res.od}), 잔존 ${pr.armies}`, 'revolt');
      }
      s.lastBattle = { from: id, to: id, att: -2, def: owner, attWins: res.attWins, oa: res.oa, od: res.od, round: s.round, isRevolt: true, seq: (s.battleSeq = (s.battleSeq || 0) + 1) };
    }

    // ---------- 겨울·점수 ----------
    winter() {
      const s = this.s;
      const we = WINTER_EVENTS[rint(s, WINTER_EVENTS.length)];
      s.winterEvent = we.id; s.event = null;
      this.log(`❄ ${s.year}년차 겨울 — ${we.name}: ${we.desc}`, 'round');
      const order = s.turnOrder && s.turnOrder.length ? s.turnOrder : s.players.map(p => p.id);
      for (const pid of order) {
        const pl = s.players[pid];
        const loss = we.loss === 'half' ? Math.floor(pl.rice / 2) : we.loss;
        pl.rice = Math.max(0, pl.rice - loss);
        const mine = this.owned(pid);
        const need = mine.length;
        if (pl.rice >= need) { pl.rice -= need; this.log(`${this.name(pid)}: 쌀 ${need} 소비(잔여 ${pl.rice})`, 'winter'); continue; }
        const short = need - pl.rice; pl.rice = 0;
        const left = this.name((pid + 1) % s.n);
        const pick = shuffle(s, mine.map(p => p.id)).slice(0, short);
        this.log(`${this.name(pid)}: 쌀 ${short} 부족 → ${left}이(가) 지방 카드 ${short}장을 무작위로 골라 반란`, 'winter');
        pick.forEach(id => this.revolt(id, `겨울 기근으로 ${NAMES[id]} 반란`));
      }
      const sc = this.computeScores();
      s.players.forEach(p => { p.vp += sc[p.id].total; });
      s.lastScore = { year: s.year, rows: sc };
      this.log(`겨울 점수: ${s.players.map(p => `${this.name(p.id)} +${sc[p.id].total}(합 ${p.vp})`).join(', ')}`, 'score');
      s.prov.forEach(p => { p.revolt = false; });
      s.season = 0; s.year++; s.round++;
      if (s.round > 8) { this.finish(); return; }
      this.startRound();
    }

    computeScores() {
      const s = this.s;
      const rows = s.players.map(p => ({ prov: this.owned(p.id).length, build: 0, region: 0, total: 0 }));
      s.prov.forEach(p => { if (p.owner !== null) rows[p.owner].build += this.buildingCount(p); });
      for (let r = 0; r < 5; r++) for (const b of ['castle', 'temple', 'theater']) {
        const cnt = s.players.map(() => 0);
        s.prov.forEach(p => { if (p.active && Math.floor(p.id / 4) === r && p.owner !== null && p[b]) cnt[p.owner]++; });
        const mx = Math.max(...cnt); if (mx <= 0) continue;
        const lead = cnt.map((c, i) => c === mx ? i : -1).filter(i => i >= 0);
        const pts = Math.max(0, BUILD_PTS[b] - (lead.length > 1 ? 1 : 0));
        lead.forEach(i => { rows[i].region += pts; });
      }
      rows.forEach(r => { r.total = r.prov + r.build + r.region; });
      return rows;
    }

    finish() {
      const s = this.s;
      s.phase = 'OVER'; s.pending = null;
      const ranked = s.players.slice().sort((a, b) => (b.vp - a.vp) || (b.gold - a.gold) || (a.id - b.id));
      s.result = { winner: ranked[0].id, ranking: ranked.map(p => p.id) };
      this.log(`게임 종료 — 승자: ${this.name(ranked[0].id)} (${ranked[0].vp}점, 전쟁 자금 ${ranked[0].gold})`, 'end');
    }

    // ---------- 진행기 ----------
    /** AI·자동 처리를 수행. opts.step=true 면 실행 행동 한 건만 진행. 사람의 입력이 필요하면 멈춘다. */
    advance(ai, opts) {
      opts = opts || {};
      const s = this.s;
      let guard = 0;
      const limit = 10 * s.n * 12 + 50;
      while (s.phase !== 'OVER') {
        if (++guard > limit) throw new Error('advance guard exceeded');
        if (s.phase === 'PLAN') {
          const wait = s.players.filter(p => !s.plans[p.id]);
          for (const p of wait) if (!p.human && !s.plans[p.id]) {
            const plan = ai ? ai.plan(this, p.id) : { slots: {}, bid: 0 };
            const r = this.submitPlan(p.id, plan);
            if (!r.ok) { const f = this.submitPlan(p.id, { slots: {}, bid: 0 }); if (!f.ok) throw new Error(r.error); }
            if (s.phase !== 'PLAN') break;
          }
          if (s.phase === 'PLAN') return { waiting: 'plan' };
        } else if (s.phase === 'SPECIAL') {
          const who = s.pending.player;
          if (this.isHuman(who)) return { waiting: 'special' };
          const pick = ai ? ai.chooseSpecial(this, who) : this.availableSpecials()[0].id;
          let r = this.chooseSpecial(who, pick);
          if (!r.ok) r = this.chooseSpecial(who, this.availableSpecials()[0].id);
        } else if (s.phase === 'EXEC') {
          if (s.pending) {
            const pe = s.pending;
            if (this.isHuman(pe.player)) return { waiting: 'order' };
            const o = ai ? ai.chooseOrder(this, pe.player, pe) : null;
            let r = o ? this.submitOrder(pe.player, o) : this.skipOrder(pe.player);
            if (!r.ok) this.skipOrder(pe.player);
            if (opts.step) return { stepped: true };
          } else {
            this.execOne();
            if (opts.step && !s.pending) return { stepped: true };
          }
        }
      }
      return { waiting: 'over' };
    }
  }

  return { ShogunGame, ACTIONS, ACTION_INFO, SPECIALS, EVENTS, WINTER_EVENTS, SEASONS, COLORS, REGIONS, NAMES, ADJ, OUT_3P, START_GOLD, ARMY_SUPPLY, PEASANTS, REBELS, BUILD_PTS, RICE, TAX, provYield };
});
