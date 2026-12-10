(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./campaign.js'));
  else root.CampaignBot = factory(root.Campaign);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  // [클로드 수정] 카드 가치: 희귀도 대신 실측 강도표(tests 측정: 1막에 그 카드를 가진 판이 몇 층 더 올랐나)
  // + 묶음 시너지(출혈 원천이 있어야 맹독술·상처 벌리기·사신의 표식이 산다 등) + 덱이 두꺼워지는 벌점
  const TIER = {
    cleave: 9, feint: 7, initiative: 7, bash: 6, flurry: 6, discipline: 6, stance: 6, kiai: 6, needle: 6, execute: 6,
    secondwind: 5, chain: 5, smoke: 5, meditate: 5, bleedcut: 5, spikes: 4, mushin: 4,
    quick: 4, thrust: 4, parry: 4, shieldwall: 4, steady: 3, entrench: 3, twin: 3, sweep: 3, heavy: 3, warcry: 3,
    breath: 2, taunt: 2, ironwall: 2, oath: 2, surge: 2, widen: 1, venom: 1, mark: 1,
  };
  function cardValue(g, id, up) {
    const s = C.cardStat(id, up);
    if (s.type === 'junk') return -10;
    let v = TIER[id] != null ? TIER[id] : ({ start: 1, common: 3, uncommon: 4, rare: 5 }[s.rar] || 0);
    if (up) v += 1.5;
    const deck = g.deck.map(c => C.cardStat(c.id, c.up));
    const bleedSrc = deck.filter(c => c.bleed).length;
    const strSrc = deck.filter(c => c.str || (c.power && c.power.id === 'meditate')).length;
    const blockSrc = deck.filter(c => c.block != null && c.tag === 'guard').length;
    const multi = deck.filter(c => c.hits > 1 || c.cost === 0).length;
    if (['venom', 'widen', 'mark'].includes(id)) v += 1.6 * Math.min(bleedSrc, 4);
    if (s.bleed && deck.some(c => ['venom', 'widen', 'mark'].includes(c.id))) v += 2;
    if (['surge', 'heavy'].includes(id)) v += 1.2 * Math.min(strSrc, 3);
    if ((s.str || id === 'meditate') && deck.some(c => ['surge', 'heavy', 'flurry', 'twin'].includes(c.id))) v += 1.5;
    if (['entrench', 'bash', 'ironwall'].includes(id)) v += 0.8 * Math.min(blockSrc, 4);
    if (id === 'chain') v += 0.6 * Math.min(multi, 4);
    if (s.tag) {
      const n = g.deck.filter(c => C.CARDS[c.id].tag === s.tag).length;
      v += Math.min(n, 4) * 0.5;
    }
    if (g.deck.length > 18) v -= (g.deck.length - 18) * 0.3;
    return v;
  }

  function chooseCombatCard(g) {
    const c = g.combat;
    const playable = c.hand.map((_, i) => i).filter(i => g.canPlay(i));
    if (playable.length === 0) return -1;
    const st = i => C.cardStat(c.hand[i].id, c.hand[i].up);
    const incoming = c.enemy.intent.dmg ? g.intentDamage() * (c.enemy.intent.hits || 1) : 0;
    const need = Math.max(0, incoming - c.block);
    const foeLeft = c.enemy.hp + c.enemy.block;
    // [클로드 수정] 방패치기(방어만큼 피해)·굳히기(방어 두 배)도 셈에 넣는다
    const dmgTotal = i => g.cardDamage(c.hand[i]);
    const blockTotal = i => g.cardBlock(c.hand[i]);

    for (const i of playable) {
      if (dmgTotal(i) >= foeLeft) return i;
    }
    for (const i of playable) {
      if (st(i).type === 'power') return i;
    }
    for (const i of playable) {
      const s = st(i);
      if (s.cost === 0 && (s.draw || s.energy) && !s.hpLoss) return i;
      if (s.cost === 0 && s.hpLoss && g.hp > 25) return i;
    }
    if (need > 0) {
      let bestBlock = -1, bestCard = -1;
      for (const i of playable) {
        const s = st(i);
        if (blockTotal(i) > 0) {
          const value = blockTotal(i) / Math.max(1, s.cost);
          if (value > bestBlock) {
            bestBlock = value;
            bestCard = i;
          }
        }
      }
      if (bestCard >= 0) return bestCard;
    }
    // [클로드 수정] 지침 11: 비용 대비 피해가 가장 큰 공격
    let bestAtk = -1, bestRatio = 0;
    for (const i of playable) {
      const r = dmgTotal(i) / Math.max(1, st(i).cost);
      if (r > bestRatio) { bestRatio = r; bestAtk = i; }
    }
    if (bestAtk >= 0) return bestAtk;
    for (const i of playable) {
      const s = st(i);
      if (s.type === 'skill' && s.block == null && s.special !== 'entrench') return i;
    }
    // [클로드 수정] 지침 13: 남은 방어 카드는 아끼지 않고 쓴다
    for (const i of playable) {
      if (blockTotal(i) > 0) return i;
    }
    return -1;
  }

  function playCombatTurn(g) {
    let guard = 0;
    while (g.phase === 'combat' && guard++ < 30) {
      const i = chooseCombatCard(g);
      if (i < 0) break;
      g.play(i);
    }
    if (g.phase === 'combat') g.endTurn();
  }

  function chooseNode(g, mode, rng) {
    const xs = g.mapChoices();
    const y = g.floor + 1;
    if (mode === 'random') return xs[Math.floor(rng() * xs.length)];
    const score = type => {
      const hpRate = g.hp / g.maxHp;
      switch (type) {
        case 'rest': return hpRate < 0.5 ? 10 : 2;
        case 'elite': return hpRate > 0.7 ? 8 : hpRate > 0.5 ? 3 : -5;
        case 'shop': return g.gold >= 150 ? 6 : 1;
        case 'fight': return 4;
        case 'event': return 3;
        case 'chest': return 5;
        case 'boss': return 0;
        default: return 0;
      }
    };
    let bestScore = -Infinity, bestX = -1;
    for (const x of xs) {
      const node = g.nodeAt(y, x);
      const s = score(node.type);
      if (s > bestScore) {
        bestScore = s;
        bestX = x;
      }
    }
    return bestX;
  }

  function chooseReward(g, mode, rng) {
    const cards = g.reward.cards;
    if (!cards.length) return -1;
    if (mode === 'random') return Math.floor(rng() * cards.length);
    let bestValue = -Infinity, bestIndex = -1;
    for (let i = 0; i < cards.length; i++) {
      const value = cardValue(g, cards[i].id, cards[i].up);
      if (value > bestValue) {
        bestValue = value;
        bestIndex = i;
      }
    }
    if (bestValue < 4) return -1; // [클로드 수정] 약한 카드는 건너뛰어 덱을 얇게
    return bestIndex;
  }

  function step(g, mode, rng) {
    switch (g.phase) {
      case 'map':
        g.travel(chooseNode(g, mode, rng));
        break;
      case 'combat':
        playCombatTurn(g);
        break;
      case 'reward':
        const i = chooseReward(g, mode, rng);
        if (i >= 0) g.takeCard(i);
        g.leave();
        break;
      case 'bossRelic':
        g.pickBossRelic(0);
        break;
      case 'rest':
        if (g.hp < g.maxHp * 0.6 && g.canRestHeal()) {
          g.rest('heal');
        } else if (!g.rest('upgrade')) {
          g.leave();
        }
        break;
      case 'pickCard':
        const ch = g.pickChoices();
        if (g.pick.purpose === 'remove') {
          for (const i of ch) {
            if (C.CARDS[g.deck[i].id].rar === 'junk') {
              g.pickCard(i);
              return;
            }
          }
          for (const i of ch) {
            if (g.deck[i].id === 'slash') {
              g.pickCard(i);
              return;
            }
          }
        }
        let bestValue = -Infinity, bestIndex = -1;
        for (const i of ch) {
          const value = cardValue(g, g.deck[i].id, g.deck[i].up);
          if (value > bestValue) {
            bestValue = value;
            bestIndex = i;
          }
        }
        g.pickCard(bestIndex);
        break;
      case 'shop':
        // [클로드 수정] 지침: random은 반반 확률로 살 수 있는 첫 카드를 사고 떠남
        if (mode === 'random') {
          if (rng() < 0.5) { const k = g.shop.cards.findIndex(c => !c.sold && c.price <= g.gold); if (k >= 0) g.buyCard(k); }
          g.leave();
          break;
        }
        if (!g.shop.removed && g.gold >= g.shop.removePrice) {
          g.buyRemove();
          return;
        }
        for (const i of g.shop.cards.map((_, i) => i)) {
          const card = g.shop.cards[i];
          if (!card.sold && card.price <= g.gold && cardValue(g, card.id, card.up) >= 5) {
            g.buyCard(i);
            return;
          }
        }
        g.leave();
        break;
      case 'chest':
        g.openChest();
        g.leave();
        break;
      case 'event':
        // [클로드 수정] 걸러낸 목록의 번호가 아니라 원래 선택지 번호로 고른다
        const options = g.event.options.map((o, k) => (o.ok ? k : -1)).filter(k => k >= 0);
        const index = mode === 'random' ? options[Math.floor(rng() * options.length)] : options[0];
        g.chooseEvent(index);
        break;
    }
    g.drainEvents();
  }

  function playRun(opts, cfg) {
    cfg = cfg || {};
    const mode = cfg.pick || 'smart';
    const g = new C.Run(opts);
    const rng = C.rng32(((opts && opts.seed) || 1) * 31 + 7);
    let n = 0;
    while (g.phase !== 'done' && n++ < 5000) step(g, mode, rng);
    if (g.phase !== 'done') throw new Error('playRun stuck: ' + g.phase);
    return g.result;
  }

  return { cardValue, chooseCombatCard, playCombatTurn, chooseNode, chooseReward, step, playRun };
});
