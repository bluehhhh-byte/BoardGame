// #24 쇼군 영지 원정 v7 자동 플레이 봇. 측정(실력 격차·탑 운)과 시험용.
// 로컬 모델(qwen2.5-coder:14b) 초안이 6번 모두 테스트에 실패해 클로드가 지침서(tools/local-coder/tasks/campaign-bot.md) 그대로 고쳐 씀.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./campaign.js'));
  else root.CampaignBot = factory(root.Campaign);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  const TIER = { oda_gun: 6, oda_pistol: 5, oda_naga: 7, oda_tenka: 7, oda_raku: 4, oda_ship: 7, tk_wind: 5, tk_forest: 5, tk_fire: 6, tk_mount: 6, tk_scout: 5, tk_cav: 6, tk_camp: 5, us_blade: 6, us_wheel: 6, us_duel: 7, us_kawa: 6, us_god: 7, us_salt: 4, mo_arrow: 6, mo_shield: 5, mo_oath: 6, mo_itsu: 6, mo_block: 5, mo_silver: 4, sh_feint: 5, sh_signal: 5, sh_satsuma: 7, sh_wrath: 6, sh_break: 5, sh_stake: 5, tg_wait: 5, tg_cuckoo: 5, tg_seki: 7, tg_edo: 6, tg_ally: 4, tg_dream: 6, charge: 7, cleave: 7, traitor: 7, dump: 6, fire: 7, hidden: 6, signal: 5, banner: 7, drum: 6, counter: 6, lurk: 5, scheme: 5, flip: 5, wedge: 5, shake: 4, twin: 5, melee: 5, kiai: 5, volley: 5, feint: 4, wall: 4, formation: 5, palisade: 4, smoke: 4, breath: 3, ambush: 5, warcry: 4, ironwall: 4, bash: 4, discipline: 5, initiative: 6, secondwind: 5 };

  function cardValue(g, id, up) {
    const s = C.cardStat(id, up);
    if (s.type === 'junk') return -10;
    let v = TIER[id] != null ? TIER[id] : 3;
    if (up) v += 1.5;
    if (s.house && s.house === g.house) v += 1.5;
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
    if (g.v8) return chooseTargetV8(g, g._botTarget || 'smart');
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

  // v8 지휘가 있을 때 대상 고르기. strip: 부대부터(v7 방식) · rush: 장수만 · smart: 지휘 값까지 따져 '피 1당 없애는 위협'이 큰 쪽
  let PLAN_D = 14, PLAN_LEFT = 2, PLAN_FLAWLESS = 4;
  const CMD_VAL = { genBlock: 1 / 3, redCut: 1, genDmg: 0, genCubes: 0, genBottom: 1, peekCut: 0.5, genRally: 0.5, genHeal: 1 / 3, ward: 1, loot: 1.5 };
  function cmdValue(g, f) {
    const cm = C.COMMANDS[f.id]; if (!cm) return 0;
    const gen = g.combat.foes[0];
    const genCubes = gen.intent && gen.intent.cubes ? gen.intent.cubes : 2;
    let v = 0;
    for (const k of Object.keys(cm)) {
      if (typeof cm[k] !== 'number') continue;
      if (k === 'genDmg') v += cm[k] / 3 * genCubes;
      else if (k === 'genCubes') v += cm[k] / 3 * Math.max(3, g.cubeDmg(0));
      else v += cm[k] * (CMD_VAL[k] || 0);
    }
    return v;
  }
  function chooseTargetV8(g, policy) {
    const c = g.combat, al = g.alive(), gen = c.foes[0];
    if (policy === 'rush' || !gen.alive) return gen.alive ? 0 : al[0];
    if (/^k\d$/.test(policy)) { // 실험용: 부대 k개를 (위협 비율 순으로) 먼저 잡고 장수
      const killed = c.foes.slice(1).filter(f => !f.alive).length;
      if (killed >= +policy[1]) return 0;
      policy = 'strip';
    }
    const threatOf = i => { const f = c.foes[i]; return (f.intent && f.intent.cubes ? f.intent.cubes : 0) * g.cubeDmg(i); };
    if (policy === 'strip') {
      if (gen.hp + gen.block <= 12) return 0;
      let best = -1, bestV = -1;
      for (const i of al) { if (i === 0) continue; const f = c.foes[i]; const v = threatOf(i) / Math.max(1, f.hp + f.block); if (v > bestV) { bestV = v; best = i; } }
      return best >= 0 ? best : 0;
    }
    // smart: 처치 순서 후보(부대 k개를 먼저 잡고 장수)마다 '받을 피해 합'을 어림해 가장 적은 순서의 첫 대상
    if (gen.hp + gen.block <= 12) return 0;
    const p = planKill(g);
    return p.k > 0 ? p.order[0] : 0;
  }
  function planKill(g, D) {
    const c = g.combat, al = g.alive(), gen = c.foes[0];
    const units = al.filter(i => i !== 0);
    D = (D || PLAN_D) + 3 * (c.status.str || 0);                   // 한 차례에 넣는 피해 어림
    const extra = f => (f.status.rally || 0) + g.diff.dmg + C.V8.actDmg[g.act - 1] - (g.has('helmet') ? 1 : 0) - (f.status.weak ? 2 : 0);
    const cmdsOf = alive => { const o = {}; alive.forEach(i => { const cm = C.COMMANDS[c.foes[i].id]; if (cm) for (const k in cm) if (typeof cm[k] === 'number') o[k] = (o[k] || 0) + cm[k] * (k === 'genBottom' || k === 'peekCut' || k === 'ward' || k === 'loot' ? 1 : C.V8.cmdMul); }); return o; };
    const avgT = (i, cm) => {
      const f = c.foes[i], mv = i === 0 ? C.GENERALS[f.id].moves : C.UNITS[f.id].moves;
      let s = 0;
      mv.forEach(m => { if (!m.cubes) return; const n = m.cubes + (i === 0 ? cm.genCubes || 0 : 0); s += n * (i === 0 ? Math.max(0, m.dmg + extra(f) + (cm.genDmg || 0)) : Math.max(1, m.dmg + extra(f) + C.V8.unitDmg)); });
      return s / mv.length;
    };
    const cost = order => {
      let alive = units.slice(), sum = 0;
      for (const x of order) {
        const cm = cmdsOf(alive), f = c.foes[x];
        const T = avgT(0, cm) + alive.reduce((a, i) => a + avgT(i, cm), 0);
        sum += T * (f.hp + f.block) / D;
        alive = alive.filter(i => i !== x);
      }
      const cm = cmdsOf(alive);
      const net = Math.max(3, D - (cm.redCut || 0) * 4 - (cm.genBlock || 0) - (cm.genHeal || 0));
      const T = avgT(0, cm) + alive.reduce((a, i) => a + avgT(i, cm), 0);
      // 남긴 부대: 잔당으로 다음 전투에 합류(보스전 제외), 완승 보상(카드 +1·금 50%)을 놓침
      const later = c.kind === 'boss' ? 0 : alive.slice(0, C.V8.stragglerMax).reduce((a, i) => a + avgT(i, {}) * (c.foes[i].maxHp * C.V8.stragglerHp) / D + PLAN_LEFT, 0);
      return sum + T * (gen.hp + gen.block) / net + (cm.loot ? 3 : 0) + later + (alive.length && c.kind !== 'boss' ? PLAN_FLAWLESS : 0);
    };
    const cmAll = cmdsOf(units);
    const ratio = i => { const f = c.foes[i]; return (avgT(i, cmAll) + cmdValue(g, f)) / Math.max(1, f.hp + f.block); };
    const order = units.slice().sort((a, b) => ratio(b) - ratio(a));
    let k = 0, bestC = cost([]);
    for (let j = 1; j <= order.length; j++) { const v = cost(order.slice(0, j)); if (v < bestC) { bestC = v; k = j; } }
    return { order, k };
  }

  function chooseCombatCard(g) {
    const c = g.combat;
    const playable = c.hand.map((_, i) => i).filter(i => g.canPlay(i));
    if (!playable.length) return -1;
    const st = i => (g.house ? g.playStat(c.hand[i]) : C.cardStat(c.hand[i].id, c.hand[i].up));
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
    // 3-0) 오다: 연사 카드가 손에 있으면 싼 공격부터 써서 연사를 쌓는다
    if (g.house === 'oda' && playable.some(i => st(i).rapid || st(i).rapidAll)) {
      const cheap = playable.find(i => st(i).type === 'atk' && !st(i).rapid && !st(i).rapidAll && g.costOf(c.hand[i]) === 0);
      if (cheap != null) return cheap;
      const atkNoRapid = playable.find(i => st(i).type === 'atk' && !st(i).rapid && !st(i).rapidAll && (st(i).red || st(i).dmg != null) && g.costOf(c.hand[i]) <= 1 && c.energy >= 2);
      if (atkNoRapid != null) return atkNoRapid;
    }
    // 3-1) 다케다: 연계가 이어지는 카드를 먼저, 아니면 이어질 짝이 손에 있는 글자 카드로 시작
    if (g.house === 'takeda') {
      const ch = playable.find(i => st(i).chained);
      if (ch != null) return ch;
      const NEXT = { 풍: '림', 림: '화', 화: '산', 산: '풍' };
      const markOf = i => C.CARDS[c.hand[i].id].mark;
      const runLen = i => { const used = new Set([i]); let m = markOf(i), n = 1; for (;;) { const j = c.hand.findIndex((h, k) => !used.has(k) && C.CARDS[h.id].mark === NEXT[m]); if (j < 0) return n; used.add(j); m = NEXT[m]; n++; } };
      let best = -1, bl = 1;
      for (const i of playable) if (markOf(i)) { const L = runLen(i); if (L > bl) { bl = L; best = i; } }
      if (best >= 0) return best;
    }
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
        if (g.house === 'uesugi' && g.combat.foes[0].alive) { const s = C.cardStat(g.combat.hand[i].id, g.combat.hand[i].up); if (s.duel || s.sp === 'duel') g.setTarget(0); }
        g.play(i);
      }
    }
    if (g.phase === 'combat') { g.setTarget(chooseTarget(g, mode, rng)); g.endTurn(); }
    return c;
  }

  // v8 영지 발전: 무엇을 올릴지. g._botBuild(측정용)가 있으면 그 순서를 따른다
  const BUILD_ORDER = ['heiei', 'tenshu', 'yagura', 'shrine', 'kura'];
  function buildPick(g, affordable) {
    const order = g._botBuild || BUILD_ORDER;
    for (const k of order) if (g.buildCost(k) != null && (!affordable || g.gold >= g.buildCost(k))) return k;
    for (const k of Object.keys(C.BUILDINGS)) if (g.buildCost(k) != null && (!affordable || g.gold >= g.buildCost(k))) return k;
    return null;
  }
  function castleScore(g) {
    if (!g.castle) return 0;
    const costs = Object.keys(C.BUILDINGS).map(k => g.buildCost(k)).filter(x => x != null);
    return costs.length && g.gold >= Math.min(...costs) ? 6 : -1;
  }
  function chooseNode(g, mode, rng) {
    const xs = g.mapChoices();
    if (mode === 'random') return xs[Math.floor(rng() * xs.length)];
    const hr = g.hp / g.maxHp;
    const score = t => ({ rest: hr < 0.5 ? 10 : 2, elite: hr > 0.7 ? 8 : hr > 0.5 ? 3 : -5, shop: g.gold >= 150 ? 6 : 1, fight: 4, event: 3, chest: 5, boss: 0, castle: castleScore(g) })[t] ?? 0;
    if (g.v8 && mode !== 'noscout') return chooseNodeV8(g, xs, hr, score);
    let best = xs[0], bs = -Infinity;
    for (const x of xs) { const n = g.nodeAt(g.floor + 1, x); const s = score(n ? n.type : ''); if (s > bs) { bs = s; best = x; } }
    return best;
  }

  // v8 길 고르기: 칸 종류 점수 + 정찰한 적의 위험(지휘·부대 HP) + 그 칸에서 두 층 앞까지 내다본 최선
  const CMD_RISK = { tate: 6, yari: 5, sohei: 5, yumi: 4, teppo: 5, kiba: 3, taiko: 3, jutsu: 2, shinobi: 2, sanzoku: 1 };
  function enemyRisk(g, sc) {
    if (!sc) return 0;
    const G = C.GENERALS[sc.gen];
    let r = G.hp / 12;
    sc.units.forEach(u => { r += (CMD_RISK[u] || 2) + C.UNITS[u].hp / 10; });
    if (g.house === 'uesugi') r -= 2;                            // 일기토로 지휘를 끊을 수 있음
    return r;
  }
  function nodeScore(g, n, hr, score) {
    if (!n) return 0;
    let s = score(n.type);
    if (n.type === 'fight' || n.type === 'elite') s -= enemyRisk(g, g.scout(n.y, n.x)) * (hr < 0.5 ? 0.6 : 0.3);
    if (n.region === 'coast' && g.gold < 120) s += 1;
    return s;
  }
  function chooseNodeV8(g, xs, hr, score) {
    let best = xs[0], bs = -Infinity;
    for (const x of xs) {
      const n = g.nodeAt(g.floor + 1, x);
      let s = nodeScore(g, n, hr, score);
      if (n && n.next.length) s += 0.5 * Math.max(...n.next.map(nx => nodeScore(g, g.nodeAt(n.y + 1, nx), hr, score)));
      if (s > bs) { bs = s; best = x; }
    }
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
      case 'castle': { const k = mode === 'random' ? null : buildPick(g, true); if (k && !g._botNoCastle) g.buildAt(k); else g.leave(); break; }
      case 'domain': { const ks = Object.keys(C.BUILDINGS).filter(k => g.buildCost(k) != null); g.buildFree(mode === 'random' ? ks[Math.floor(rng() * ks.length)] : buildPick(g, false)); break; }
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
    if ((cfg || {}).target) g._botTarget = cfg.target;
    const rng = C.rng32(((opts && opts.seed) || 1) * 31 + 7);
    let n = 0;
    while (g.phase !== 'done' && n++ < 8000) step(g, mode, rng);
    if (g.phase !== 'done') throw new Error('playRun stuck: ' + g.phase);
    return g.result;
  }

  return { cardValue, threat, chooseTarget, chooseTargetV8, planKill, setPlan: (d, l, f) => { PLAN_D = d; PLAN_LEFT = l; PLAN_FLAWLESS = f; }, cmdValue, chooseCombatCard, playCombatTurn, chooseNode, chooseReward, buildPick, BUILD_ORDER, step, playRun };
});
