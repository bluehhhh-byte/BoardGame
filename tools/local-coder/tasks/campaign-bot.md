# 과제: 쇼군 영지 원정 자동 진행 봇 `campaign-bot.js`

카드 로그라이크 게임 엔진(`campaign.js`, 이미 완성)을 자동으로 끝까지 플레이하는 봇을 만든다. 측정(잘 고르는 봇 vs 아무거나 고르는 봇)에 쓴다.
파일 하나 `campaign-bot.js`만 쓴다. 테스트: `node ../../tests/shogun-campaign-bot-unit.mjs`.

## 파일 머리 (UMD, 그대로 쓸 것)
```js
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./campaign.js'));
  else root.CampaignBot = factory(root.Campaign);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  // ... 아래 함수들 ...
  return { cardValue, chooseCombatCard, playCombatTurn, chooseNode, chooseReward, step, playRun };
});
```

## 엔진 API (C = Campaign 모듈, g = new C.Run({seed}))
- `C.CARDS[id]` = `{ name, type:'atk'|'skill'|'power'|'junk', cost, rar:'start'|'common'|'uncommon'|'rare'|'junk', tag?:'str'|'bleed'|'guard'|'combo', dmg?, hits?, block?, draw?, energy?, hpLoss?, ... }`
- `C.cardStat(id, up)` → 강화 반영한 카드 정보(위 필드 + `hits`는 dmg가 있으면 최소 1).
- `C.rng32(seed)` → `() => 0..1` 난수 함수.
- `g.phase`: `'map' | 'combat' | 'reward' | 'bossRelic' | 'rest' | 'shop' | 'chest' | 'event' | 'pickCard' | 'done'`
- `g.hp, g.maxHp, g.gold, g.deck`(= `[{id, up}]`), `g.result`(done일 때 `{win, act, floor, actsCleared, score}`)
- 지도: `g.mapChoices()` → 갈 수 있는 x 배열. 다음 층 번호는 `g.floor + 1`. `g.nodeAt(y, x)` → `{x, y, type}` (type: 'fight','elite','event','shop','rest','chest','boss'). `g.travel(x)`
- 전투: `g.combat` = `{ hand:[{uid,id,up}], energy, block, enemy:{hp, block, intent:{dmg?, hits?, block?, ...}} }`
  - `g.canPlay(i)` → 손패 i번을 쓸 수 있는지. `g.play(i)`, `g.endTurn()`
  - `g.intentDamage()` → 적 공격 한 번의 실제 피해(공격 아니면 0). 총 피해 = `intentDamage() * (intent.hits || 1)`
  - `g.dmgOf(stat)` → 카드 stat 한 번 타격의 실제 피해. `g.blockOf(stat)` → 카드 방어의 실제 값.
- 보상(phase 'reward'): `g.reward.cards` = `[{id, up}]`, `g.takeCard(i)`, `g.skipCard()`, `g.leave()`(금·가보 자동 획득 후 지도로)
- 보스 가보(phase 'bossRelic'): `g.pickBossRelic(0)`
- 휴식(phase 'rest'): `g.canRestHeal()`, `g.rest('heal')`, `g.rest('upgrade')`(성공하면 phase가 'pickCard'), `g.leave()`
- 카드 고르기(phase 'pickCard'): `g.pick.purpose`('upgrade'|'remove'), `g.pickChoices()` → 덱 번호 배열, `g.pickCard(i)`
- 상점(phase 'shop'): `g.shop.cards` = `[{id, up, price, sold}]`, `g.buyCard(i)`, `g.shop.removePrice`, `g.shop.removed`, `g.buyRemove()`(성공하면 'pickCard'), `g.leave()`
- 보물(phase 'chest'): `g.openChest()`, `g.leave()`
- 사건(phase 'event'): `g.event.options` = `[{label, ok}]`, `g.chooseEvent(i)` (ok가 true인 것만)
- `g.drainEvents()` → 화면용 사건 목록 비우기(봇은 매 걸음 호출해 버린다).

## 함수별 구현 지침 (이대로)

### `cardValue(g, id, up)` → 숫자
1. `const s = C.cardStat(id, up)`
2. `if (s.type === 'junk') return -10;`
3. 기본값: `let v = { start: 1, common: 3, uncommon: 5, rare: 7 }[s.rar] || 0;`
4. `if (up) v += 1.5;`
5. 묶음 시너지: `if (s.tag)` 이면 덱에서 `C.CARDS[c.id].tag === s.tag` 인 카드 수 n을 세어 `v += Math.min(n, 4) * 1.5;`
6. 덱이 클수록 덜 받기: `if (g.deck.length > 20) v -= 1;`
7. `return v;`

### `chooseCombatCard(g)` → 손패 번호 또는 -1
1. `const c = g.combat;` `playable` = 손패 번호 중 `g.canPlay(i)`가 true인 것들. 비었으면 `return -1`.
2. `const st = i => C.cardStat(c.hand[i].id, c.hand[i].up);`
3. `incoming` = `c.enemy.intent.dmg ? g.intentDamage() * (c.enemy.intent.hits || 1) : 0`
4. `need = Math.max(0, incoming - c.block)` (더 막아야 할 양)
5. 적 남은 체력 `foeLeft = c.enemy.hp + c.enemy.block`.
6. 공격 카드 피해 함수 `dmgTotal = i => { const s = st(i); return s.dmg != null ? g.dmgOf(s) * s.hits : 0; }`
7. 처치: playable 중 `dmgTotal(i) >= foeLeft` 인 카드가 있으면 그 첫 번째를 return.
8. 비전: playable 중 `st(i).type === 'power'` 인 첫 번째를 return.
9. 0비용 뽑기/기력 카드: playable 중 `st(i).cost === 0 && (st(i).draw || st(i).energy) && !st(i).hpLoss` 첫 번째 return. (`hpLoss`가 있으면 `g.hp > 25` 일 때만 허용)
10. 막기: `need > 0` 이면 playable 중 `st(i).block != null` 인 것 중 `g.blockOf(st(i)) / Math.max(1, st(i).cost)` 가 가장 큰 카드를 return.
11. 공격: playable 중 `dmgTotal(i) > 0` 인 것 중 `dmgTotal(i) / Math.max(1, st(i).cost)` 가 가장 큰 카드를 return.
12. 나머지: playable 중 `st(i).type === 'skill'` 이고 `st(i).block == null` 인 첫 번째를 return (허점·위축·출혈 같은 기술).
13. 그래도 없으면 `return -1` (방어 카드만 남았고 need가 0이면 아끼지 말고 쓰는 게 낫다 → 13 전에: playable 중 block 카드가 있으면 그것을 return).

### `playCombatTurn(g)`
1. `let guard = 0;`
2. `while (g.phase === 'combat' && guard++ < 30)` 안에서 `const i = chooseCombatCard(g); if (i < 0) break; g.play(i);`
3. 반복이 끝나고 `if (g.phase === 'combat') g.endTurn();`

### `chooseNode(g, mode, rng)` → x
1. `const xs = g.mapChoices(); const y = g.floor + 1;`
2. `mode === 'random'` 이면 `return xs[Math.floor(rng() * xs.length)];`
3. smart: 각 x에 점수 `score(type)`을 매겨 가장 큰 x를 return(같으면 앞의 것).
   - `const hpRate = g.hp / g.maxHp;`
   - rest: `hpRate < 0.5 ? 10 : 2`
   - elite: `hpRate > 0.7 ? 8 : hpRate > 0.5 ? 3 : -5`
   - shop: `g.gold >= 150 ? 6 : 1`
   - fight: 4 / event: 3 / chest: 5 / boss: 0

### `chooseReward(g, mode, rng)` → 카드 번호 또는 -1(건너뛰기)
1. `const cards = g.reward.cards; if (!cards.length) return -1;`
2. random: `return Math.floor(rng() * cards.length);`
3. smart: 각 카드의 `cardValue(g, c.id, c.up)`를 구해 가장 큰 번호 b. `if (값 < 3) return -1; return b;`

### `step(g, mode, rng)` — phase 하나를 한 걸음 진행
- 'map': `g.travel(chooseNode(g, mode, rng))`
- 'combat': `playCombatTurn(g)`
- 'reward': `const i = chooseReward(g, mode, rng); if (i >= 0) g.takeCard(i); g.leave();`
- 'bossRelic': `g.pickBossRelic(0)`
- 'rest': HP가 최대의 60% 미만이고 `g.canRestHeal()`이면 `g.rest('heal')`, 아니면 `if (!g.rest('upgrade')) g.leave();`
- 'pickCard': `const ch = g.pickChoices();` purpose가 'remove'면 `C.CARDS[g.deck[i].id].rar`가 'junk' 인 것 우선, 없으면 id가 'slash'인 것, 없으면 ch[0]. 'upgrade'면 cardValue가 가장 큰 것. `g.pickCard(그 번호)`
- 'shop': smart이면 (a) `!g.shop.removed && g.gold >= g.shop.removePrice` 이면 `g.buyRemove()` 하고 return (다음 걸음이 pickCard 처리). (b) 아니면 사지 않은 카드 중 가격 ≤ gold 이고 cardValue ≥ 5 인 것 하나 사고 return. (c) 둘 다 아니면 `g.leave()`. random이면 `rng() < 0.5`일 때 살 수 있는 첫 카드를 사고, 그다음 `g.leave()`.
- 'chest': `g.openChest(); g.leave();`
- 'event': ok인 선택지 번호들 중 random은 무작위, smart는 첫 번째. `g.chooseEvent(i)`
- 끝에 항상 `g.drainEvents();`

### `playRun(opts, cfg)` → `g.result`
1. `cfg = cfg || {}; const mode = cfg.pick || 'smart';`
2. `const g = new C.Run(opts); const rng = C.rng32(((opts && opts.seed) || 1) * 31 + 7);`
3. `let n = 0; while (g.phase !== 'done' && n++ < 5000) step(g, mode, rng);`
4. `if (g.phase !== 'done') throw new Error('playRun stuck: ' + g.phase);`
5. `return g.result;`

## 금지
- 엔진을 고치거나 엔진 내부 필드(`g.rng` 등)를 바꾸지 않는다. Math.random을 쓰지 않는다(전부 인자로 받은 rng).
