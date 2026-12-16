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

  // v8 무리 규칙의 대상 고르기(대상 = 무리 하나). strip: 별동대부터(본진은 맨 나중) · rush: 본진(장수 무리)부터 · gN: 실험용 N번 무리부터
  // smart: 무리를 물리치는 순서마다 '받을 피해 합'을 어림해 가장 적은 순서의 첫 무리
  let PLAN_D = 14, PLAN_LEFT = 2, PLAN_FLAWLESS = 4;
  const CMD_VAL = { genBlock: 1 / 3, redCut: 1, genDmg: 0, genCubes: 0, genBottom: 1, peekCut: 0.5, genRally: 0.5, genHeal: 1 / 3, ward: 1, loot: 1.5 };
  function cmdValue(g, f) {
    const cm = C.COMMANDS[f.id]; if (!cm) return 0;
    let v = 0;
    for (const k of Object.keys(cm)) if (typeof cm[k] === 'number' && k !== 'genDmg' && k !== 'genCubes') v += cm[k] * (CMD_VAL[k] || 0);
    return v + (cm.genDmg ? cm.genDmg / 3 * 2.5 : 0) + (cm.genCubes ? cm.genCubes / 3 * 4 : 0);
  }
  function hordeInfo(g, D) {
    const c = g.combat;
    const extra = f => (f.status.rally || 0) + g.diff.dmg + C.V8.actDmg[g.act - 1] - (g.has('helmet') ? 1 : 0) - (f.status.weak ? 2 : 0);
    return g.alive().map(l => {
      const f0 = c.foes[l], gi = f0.g, h = g.hordeOf(l), cm = g.commands(gi);
      const live = h.members.filter(k => c.foes[k].alive);
      let T = 0;
      for (const k of live) {
        const f = c.foes[k], mv = f.role === 'general' ? C.GENERALS[f.id].moves : C.UNITS[f.id].moves, lead = k === l;
        let s = 0;
        mv.forEach(m => { if (!m.cubes) return; const n = m.cubes + (lead ? cm.genCubes || 0 : 0); let d = m.dmg + extra(f); if (f.role === 'unit') d = Math.max(1, d + C.V8.unitDmg); if (lead) d += cm.genDmg || 0; s += n * Math.max(0, d); });
        T += s / mv.length;
      }
      const net = Math.max(3, D - (cm.redCut || 0) * 4 - (cm.genBlock || 0) - (cm.genHeal || 0));
      const loot = live.some(k => { const x = C.COMMANDS[c.foes[k].id]; return x && x.loot; });
      return { l, gi, H: h.hp + h.block, T, net, loot };
    });
  }
  function planKill(g, D) {
    const c = g.combat;
    D = (D || PLAN_D) + 3 * (c.status.str || 0);
    const hs = hordeInfo(g, D);
    const lootLeft = c.looted ? 0 : Math.max(0, C.V8.lootTurn - c.turn + 1);
    const cost = order => {
      let alive = order.slice(), sum = 0, t = 0;
      for (const x of order) {
        const dt = x.H / x.net;
        sum += alive.reduce((a, y) => a + y.T, 0) * dt; t += dt;
        if (x.loot && t > lootLeft && !c.looted) sum += 4;
        alive = alive.filter(y => y !== x);
      }
      return sum;
    };
    const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms(a.slice(0, i).concat(a.slice(i + 1))).map(p => [x].concat(p)));
    let best = null, bc = Infinity;
    for (const o of perms(hs)) { const v = cost(o); if (v < bc - 1e-9) { bc = v; best = o; } }
    return { order: best ? best.map(x => x.l) : [], cost: bc, hordes: hs };
  }
  function chooseTargetV8(g, policy) {
    const c = g.combat, al = g.alive();
    if (al.length <= 1) return al[0] != null ? al[0] : 0;
    const m = /^g(\d)$/.exec(policy);
    if (m) { const gr = c.groups[+m[1]]; if (gr && c.foes[gr.leader].alive) return gr.leader; policy = 'smart'; }
    if (policy === 'rush') return c.foes[0].alive ? 0 : planKill(g).order[0];
    if (policy === 'strip') {
      const hs = hordeInfo(g, PLAN_D).filter(x => x.l !== 0);
      if (!hs.length) return 0;
      hs.sort((a, b) => b.T / Math.max(1, b.H) - a.T / Math.max(1, a.H));
      return hs[0].l;
    }
    return planKill(g).order[0];
  }

  function chooseCombatCard(g) {
    const c = g.combat;
    const playable = c.hand.map((_, i) => i).filter(i => g.canPlay(i) && !(g._botRedOnly && C.cardStat(c.hand[i].id, c.hand[i].up).blue)); // 🟥만 봇은 🟦 카드를 안 씀
    if (!playable.length) return -1;
    const st = i => (g.house ? g.playStat(c.hand[i]) : C.cardStat(c.hand[i].id, c.hand[i].up));
    const gen = c.foes[0];
    // 2) 장수 마무리 (v8: 바로 물리칠 수 있는 무리 마무리)
    for (const i of playable) {
      const s = st(i);
      if (s.dmg != null) {
        const keep = c.target;
        if (g.v8) {
          for (const l of g.alive()) { g.setTarget(l); const h = g.hordeOf(l); if (g.directDmg(s.dmg) >= h.hp + h.block) return i; }
        } else { g.setTarget(0); if (g.directDmg(s.dmg) >= gen.hp + gen.block) return i; }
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
    if (th >= 6 && !g._botRedOnly) { // _botRedOnly: 🟥만 넣는 버릇 봇(측정용)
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
    if (!g._botRedOnly) for (const i of playable) if (st(i).blue || st(i).block != null) return i;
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
    sc.units.forEach(u => { r += (CMD_RISK[u] || 3) + (C.UNITS[u] ? C.UNITS[u].hp / 10 : 1.5); }); // '?' = 버릇 학습으로 가려진 부대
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
