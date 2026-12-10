// #24 쇼군 영지 원정 v7 자동 플레이 봇. 측정(실력 격차·탑 운)과 시험용.
// 로컬 모델(qwen2.5-coder:14b) 초안이 6번 모두 테스트에 실패해 클로드가 지침서(tools/local-coder/tasks/campaign-bot.md) 그대로 고쳐 씀.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./campaign.js'));
  else root.CampaignBot = factory(root.Campaign);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  const TIER = { charge: 7, cleave: 7, traitor: 7, dump: 6, fire: 7, hidden: 6, signal: 5, banner: 7, drum: 6, counter: 6, lurk: 5, scheme: 5, flip: 5, wedge: 5, shake: 4, twin: 5, melee: 5, kiai: 5, volley: 5, feint: 4, wall: 4, formation: 5, palisade: 4, smoke: 4, breath: 3, ambush: 5, warcry: 4, ironwall: 4, bash: 4, discipline: 5, initiative: 6, secondwind: 5 };

  function cardValue(g, id, up) {
    const s = C.cardStat(id, up);
    if (s.type === 'junk') return -10;
    let v = TIER[id] != null ? TIER[id] : 3;
    if (up) v += 1.5;
    if (s.tag) {
      const n = g.deck.filter(card => C.cardStat(card.id, card.up).tag === s.tag).length;
      v += Math.min(n, 4) * 0.8;
    }
    if (g.deck.length > 18) v -= (g.deck.length - 18) * 0.3;
    return v;
  }

  function threat(g) {
    const c = g.combat, t = g.tower;
    if (!c || !t.length) return 0;
    const K = Math.min(t.length, c.put + c.shake + 2);
    let sum = 0;
    for (let k = 0; k < t.length; k++) if (t[k].c === 'k') sum += (k < K ? 1 : 0.25) * g.cubeDmg(t[k].u);
    return Math.max(0, sum - c.block);
  }

  function chooseTarget(g, mode, rng) {
    const c = g.combat, al = g.alive();
    if (!al.length) return 0;
    if (mode === 'random') return al[Math.floor(rng() * al.length)];
    const gen = c.foes[0];
    if (gen.alive && gen.hp + gen.block <= 12) return 0;
    let best = -1, bestV = -1;
    for (const i of al) {
      if (i === 0) continue;
      const f = c.foes[i];
      const th = (f.intent && f.intent.cubes ? f.intent.cubes : 0) * g.cubeDmg(i);
      const v = th / Math.max(1, f.hp + f.block);
      if (v > bestV) { bestV = v; best = i; }
    }
    return best >= 0 ? best : 0;
  }

  function chooseCombatCard(g) {
    const c = g.combat;
    const playable = c.hand.map((_, i) => i).filter(i => g.canPlay(i));
    if (!playable.length) return -1;
    const st = i => C.cardStat(c.hand[i].id, c.hand[i].up);
    const gen = c.foes[0];
    // 2) 장수 마무리
    for (const i of playable) {
      const s = st(i);
      if (s.dmg != null) {
        const keep = c.target; g.setTarget(0);
        if (g.directDmg(s.dmg) >= gen.hp + gen.block) return i;
        g.setTarget(keep);
      }
    }
    // 3) 비전
    for (const i of playable) if (st(i).type === 'power') return i;
    // 4) 공짜 뽑기·들여다보기
    for (const i of playable) { const s = st(i); if (g.costOf(c.hand[i]) === 0 && (s.draw || s.peek || s.energy) && !s.hpLoss) return i; }
    const th = threat(g);
    // 6) 보이는 검은 큐브 치우기
    const vis = g.visibleBottom().filter(x => x.c === 'k').length;
    if (th > 0 && vis > 0) for (const i of playable) { const s = st(i); if (s.wedge || s.lift) return i; }
    // 7) 방어
    if (th >= 6) {
      let best = -1, bs = -1;
      for (const i of playable) {
        const s = st(i);
        if (!s.blue && s.block == null) continue;
        const sc = ((s.blue || 0) * g.blueValue() * (s.at === 'bottom' ? 1.3 : 0.8) + (s.block || 0)) / Math.max(1, g.costOf(c.hand[i]));
        if (sc > bs) { bs = sc; best = i; }
      }
      if (best >= 0) return best;
    }
    // 8) 전체 피해
    if (g.alive().length >= 2) for (const i of playable) if (st(i).dmgAll != null) return i;
    // 9) 공격
    {
      let best = -1, bs = -1;
      for (const i of playable) {
        const s = st(i);
        if (!s.red && !s.heavy && s.dmg == null) continue;
        const sc = ((s.red || 0) * g.redValue(false) * (s.at === 'bottom' ? 1.3 : 0.9) + (s.heavy || 0) * g.redValue(true) * 0.7 + (s.dmg != null ? g.directDmg(s.dmg) : 0)) / Math.max(1, g.costOf(c.hand[i]));
        if (sc > bs) { bs = sc; best = i; }
      }
      if (best >= 0) return best;
    }
    // 10) 나머지
    for (const i of playable) if (st(i).type === 'skill' && !st(i).hpLoss) return i;
    for (const i of playable) if (st(i).blue || st(i).block != null) return i;
    return -1;
  }

  function playCombatTurn(g, mode, rng) {
    const c = g.combat;
    if (mode === 'random') {
      for (let n = 0; n < 30; n++) {
        if (g.phase !== 'combat') break;
        g.setTarget(chooseTarget(g, 'random', rng));
        const pl = g.combat.hand.map((_, i) => i).filter(i => g.canPlay(i));
        if (!pl.length) break;
        g.play(pl[Math.floor(rng() * pl.length)]);
        if (rng() < 0.15) break;
      }
    } else {
      for (let n = 0; n < 30; n++) {
        if (g.phase !== 'combat') break;
        g.setTarget(chooseTarget(g, 'smart', rng));
        const i = chooseCombatCard(g);
        if (i < 0) break;
        g.play(i);
      }
    }
    if (g.phase === 'combat') { g.setTarget(chooseTarget(g, mode, rng)); g.endTurn(); }
    return c;
  }

  function chooseNode(g, mode, rng) {
    const xs = g.mapChoices();
    if (mode === 'random') return xs[Math.floor(rng() * xs.length)];
    const hr = g.hp / g.maxHp;
    const score = t => ({ rest: hr < 0.5 ? 10 : 2, elite: hr > 0.7 ? 8 : hr > 0.5 ? 3 : -5, shop: g.gold >= 150 ? 6 : 1, fight: 4, event: 3, chest: 5, boss: 0 })[t] ?? 0;
    let best = xs[0], bs = -Infinity;
    for (const x of xs) { const n = g.nodeAt(g.floor + 1, x); const s = score(n ? n.type : ''); if (s > bs) { bs = s; best = x; } }
    return best;
  }

  function chooseReward(g, mode, rng) {
    const cards = g.reward.cards;
    if (!cards.length) return -1;
    if (mode === 'random') return Math.floor(rng() * cards.length);
    let best = -1, bv = -Infinity;
    cards.forEach((card, i) => { const v = cardValue(g, card.id, card.up); if (v > bv) { bv = v; best = i; } });
    return bv >= 4 ? best : -1;
  }

  function step(g, mode, rng) {
    switch (g.phase) {
      case 'map': g.travel(chooseNode(g, mode, rng)); break;
      case 'combat': playCombatTurn(g, mode, rng); break;
      case 'reward': { const i = chooseReward(g, mode, rng); if (i >= 0) g.takeCard(i); g.leave(); break; }
      case 'bossRelic': g.pickBossRelic(0); break;
      case 'rest':
        if (g.hp < g.maxHp * 0.6 && g.canRestHeal()) g.rest('heal');
        else if (!g.rest('upgrade')) g.leave();
        break;
      case 'pickCard': {
        const ch = g.pickChoices();
        if (g.pick.purpose === 'remove') {
          const j = ch.find(i => C.CARDS[g.deck[i].id].rar === 'junk');
          if (j != null) { g.pickCard(j); break; }
          const s = ch.find(i => g.deck[i].id === 'slash');
          if (s != null) { g.pickCard(s); break; }
          g.pickCard(ch[0]); break;
        }
        let best = ch[0], bv = -Infinity;
        for (const i of ch) { const v = cardValue(g, g.deck[i].id, g.deck[i].up); if (v > bv) { bv = v; best = i; } }
        g.pickCard(best);
        break;
      }
      case 'shop':
        if (mode === 'random') {
          if (rng() < 0.5) { const k = g.shop.cards.findIndex(x => !x.sold && x.price <= g.gold); if (k >= 0) g.buyCard(k); }
          g.leave(); break;
        }
        if (!g.shop.removed && g.gold >= g.shop.removePrice) { g.buyRemove(); break; }
        {
          const k = g.shop.cards.findIndex(x => !x.sold && x.price <= g.gold && cardValue(g, x.id, x.up) >= 5);
          if (k >= 0) { g.buyCard(k); break; }
        }
        g.leave(); break;
      case 'chest': g.openChest(); g.leave(); break;
      case 'event': {
        const ok = g.event.options.map((o, k) => (o.ok ? k : -1)).filter(k => k >= 0);
        g.chooseEvent(mode === 'random' ? ok[Math.floor(rng() * ok.length)] : ok[0]);
        break;
      }
    }
    if (g.drainEvents) g.drainEvents();
  }

  function playRun(opts, cfg) {
    const mode = (cfg || {}).pick || 'smart';
    const g = new C.Run(opts);
    const rng = C.rng32(((opts && opts.seed) || 1) * 31 + 7);
    let n = 0;
    while (g.phase !== 'done' && n++ < 8000) step(g, mode, rng);
    if (g.phase !== 'done') throw new Error('playRun stuck: ' + g.phase);
    return g.result;
  }

  return { cardValue, threat, chooseTarget, chooseCombatCard, playCombatTurn, chooseNode, chooseReward, step, playRun };
});
