/* 쇼군 AI — 한정된 결정론적 휴리스틱 (난수를 쓰지 않는다. 같은 상태 → 같은 결정) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.ShogunAI = factory(root.ShogunEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  function enemyPressure(g, id) {
    const s = g.s, me = s.prov[id].owner;
    let worst = 0;
    for (const e of g.neighbors(id)) { const t = s.prov[e.to]; if (t.owner !== me) worst = Math.max(worst, t.armies); }
    return worst;
  }
  function isBorder(g, id) { return enemyPressure(g, id) > 0; }

  function weakestTarget(g, id) {
    const s = g.s, me = s.prov[id].owner; let best = null;
    for (const e of g.neighbors(id)) {
      const t = s.prov[e.to]; if (t.owner === me) continue;
      if (best === null || t.armies < best) best = t.armies;
    }
    return best;
  }

  function plan(g, pid) {
    const s = g.s, pl = s.players[pid];
    const mine = g.owned(pid).map(p => p.id);
    const used = new Set();
    const slots = {};
    E.ACTIONS.forEach(a => { slots[a] = null; });
    const bid = Math.min(pl.gold, Math.max(0, Math.floor(pl.gold / 6) + ((pid + s.round) % 2)));
    let budget = pl.gold - bid;
    const needRice = mine.length;
    const pick = (action, score) => {
      let best = null, bs = -1e9;
      for (const id of mine) {
        if (used.has(id)) continue;
        const v = score(id);
        if (v === null) continue;
        if (v > bs || (v === bs && id < best)) { bs = v; best = id; }
      }
      if (best !== null) { used.add(best); slots[action] = best; }
      return best;
    };
    const fresh = id => (s.prov[id].revolt ? -4 : 0);
    const armies = id => s.prov[id].armies;
    // 쌀: 겨울 필요량을 채우도록 먼저 배정
    const riceNeed = pl.rice < needRice + 1;
    if (riceNeed) pick('rice', id => (s.prov[id].revolt && pl.rice + 2 >= needRice ? null : g.yields(id).rice * 2 + fresh(id)));
    pick('tax', id => (s.prov[id].revolt && pl.gold >= 4 ? null : g.yields(id).tax * 2 + fresh(id) + (pl.gold < 6 ? 2 : 0)));
    // 군대 배치: 위협받는 곳
    if (budget >= 3) { if (pick('deploy5', id => enemyPressure(g, id) * 2 - armies(id) + 4) !== null) budget -= 3; }
    if (budget >= 2) { if (pick('deploy3', id => enemyPressure(g, id) * 2 - armies(id) + 3) !== null) budget -= 2; }
    // 건설: 이미 많이 가진 지역을 우선(다수결)
    const regionCount = (b, r) => mine.filter(id => Math.floor(id / 4) === r && s.prov[id][b]).length;
    const buildScore = b => id => s.prov[id][b] ? null : regionCount(b, Math.floor(id / 4)) * 2 + g.yields(id).rice - (isBorder(g, id) ? 1 : 0) - (s.prov[id].revolt ? 1 : 0);
    for (const b of ['castle', 'temple', 'theater']) {
      const cost = Math.max(1, g.buildCost(b) || E.ACTION_INFO[b].cost);
      if (budget >= cost && pick(b, buildScore(b)) !== null) budget -= cost;
    }
    // 진군: 병력이 많고 약한 이웃이 있는 곳
    const atkScore = id => armies(id) < 3 ? null : armies(id) - 2 * (weakestTarget(g, id) === null ? 9 : weakestTarget(g, id));
    pick('battleMoveA', atkScore);
    pick('battleMoveB', atkScore);
    if (budget >= 1) pick('deploy1move', id => enemyPressure(g, id) + armies(id));
    if (!slots.rice) pick('rice', id => (s.prov[id].revolt ? null : g.yields(id).rice));
    // 남은 지방 카드로 아직 비어 있는 슬롯을 채운다(쓸 수 없으면 실행 시 건너뜀)
    return { slots, bid };
  }

  function chooseSpecial(g, pid) {
    const s = g.s, pl = s.players[pid];
    const mine = g.owned(pid);
    const avail = g.availableSpecials();
    const score = c => {
      switch (c.id) {
        case 'tax': return 2 + (pl.gold < 8 ? 2 : 0);
        case 'rice': return 1 + (pl.rice < mine.length ? 3 : 0);
        case 'deploy6': return 1.5 + (g.reserve(pid) > 10 ? 1 : 0);
        case 'attack': return 2 + mine.filter(p => p.armies >= 4).length * 0.5;
        case 'defense': return 1 + mine.filter(p => isBorder(g, p.id)).length * 0.5;
        default: return 0;
      }
    };
    let best = avail[0], bs = -1;
    avail.forEach(c => { const v = score(c); if (v > bs) { bs = v; best = c; } });
    return best.id;
  }

  function chooseOrder(g, pid, pe) {
    const s = g.s, from = pe.from, here = s.prov[from];
    const legal = g.legalOrders(pid, from, pe.friendly);
    if (!legal.length) return null;
    if (pe.friendly) {
      if (isBorder(g, from)) return null;
      let best = null, bs = 0;
      for (const o of legal) { const p = enemyPressure(g, o.to); if (p > bs) { bs = p; best = o; } }
      return best ? { to: best.to, count: Math.min(best.max, here.armies - 1) } : null;
    }
    let best = null, bs = 0;
    for (const o of legal) {
      const t = s.prov[o.to];
      if (o.kind === 'move') continue;
      const need = t.armies + 1;
      if (o.max < need) continue;
      const sure = o.max >= t.armies * 2 ? 2 : 0;
      const v = 3 + g.yields(o.to).rice + g.yields(o.to).tax + g.buildingCount(t) * 2 + (o.kind === 'attack' ? 1 : 0) + sure - t.armies;
      if (v > bs) { bs = v; best = { to: o.to, count: Math.min(o.max, Math.max(need, Math.ceil(o.max * 0.8))) }; }
    }
    if (best) return best;
    // 공격할 곳이 없으면 위협이 큰 아군 지방으로 지원
    let sup = null, ss = 0;
    for (const o of legal) {
      if (o.kind !== 'move') continue;
      const p = enemyPressure(g, o.to) - s.prov[o.to].armies;
      if (p > ss && !isBorder(g, from)) { ss = p; sup = o; }
    }
    return sup ? { to: sup.to, count: Math.min(sup.max, here.armies - 1) } : null;
  }

  return { plan, chooseSpecial, chooseOrder };
});
