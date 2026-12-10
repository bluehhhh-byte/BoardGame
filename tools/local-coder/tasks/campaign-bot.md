# 과제: 쇼군 영지 원정(v7 탑 합전) 자동 진행 봇 `campaign-bot.js`

카드 로그라이크 엔진(`campaign.js`, 이미 완성)을 자동으로 끝까지 플레이하는 봇. 측정(잘 하는 봇 vs 아무렇게나 하는 봇, 탑 운)에 쓴다.
파일 하나 `campaign-bot.js`만 쓴다. 테스트: `node ../../tests/shogun-campaign-bot-unit.mjs`.

## 파일 머리 (UMD, 그대로)
```js
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./campaign.js'));
  else root.CampaignBot = factory(root.Campaign);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  // ... 함수들 ...
  return { cardValue, threat, chooseTarget, chooseCombatCard, playCombatTurn, chooseNode, chooseReward, step, playRun };
});
```

## 게임 규칙 요약
- 전투: 적 = 장수(`foes[0]`, 쓰러뜨리면 승리) + 부대(`foes[1..]`). 카드는 탑에 큐브를 넣는다. 붉은(r)·무거운 붉은(R)=공격, 푸른(b)=방어, 검은(k)=적 공격, 회색(g)=아무 일 없음.
- 차례 끝(`g.endTurn()`)에 탑 아래부터 `g.dropCount()`개가 쏟아진다. 푸른 → 방어, 붉은 → 지금 대상(`combat.target`)에 피해, 검은 → 그 부대가 나를 친다.

## 엔진 API (C = Campaign, g = new C.Run({seed, towerSeed?}))
- `C.CARDS[id]`: `{name, type:'atk'|'skill'|'power'|'junk', cost, rar, tag?:'assault'|'guard'|'trick'|'ambush'}`
- `C.cardStat(id, up)`: 강화 반영 카드 정보. 쓸 필드: `type, cost, red, heavy, blue, at('bottom'|'top'|undefined), dmg, dmgAll, block, draw, energy, peek, shake, wedge, lift, power, hpLoss`
- `C.rng32(seed)` → 0..1 난수 함수
- `g.phase`: `'map'|'combat'|'reward'|'bossRelic'|'rest'|'shop'|'chest'|'event'|'pickCard'|'done'`
- `g.hp, g.maxHp, g.gold, g.deck([{id,up}]), g.result`
- 지도: `g.mapChoices()`, `g.floor`, `g.nodeAt(g.floor + 1, x).type`(다음 층 칸), `g.travel(x)`
- 전투: `const c = g.combat` → `c.hand([{uid,id,up}]), c.energy, c.block, c.foes([{role,name,hp,block,alive,intent}]), c.target, c.put, c.shake`
  - `g.tower`: 탑 속 큐브 배열(0번이 맨 아래 = 다음에 떨어짐). 원소 `{c:'r'|'R'|'b'|'k'|'g', u?}`
  - `g.visibleBottom()`: 지금 보이는 탑 아래 큐브 배열
  - `g.dropCount()`: 이번 차례 끝에 쏟아질 수
  - `g.cubeDmg(i)`: foes[i]의 검은 큐브 1개 피해
  - `g.redValue(false)`: 붉은 큐브 1개 피해, `g.blueValue()`: 푸른 큐브 1개 방어, `g.directDmg(n)`: 확정 피해 n의 실제 값(지금 대상 기준)
  - `g.canPlay(i)`, `g.play(i)`, `g.setTarget(i)`, `g.endTurn()`, `g.alive()` → 살아 있는 적 번호 배열
- 보상: `g.reward.cards([{id,up}])`, `g.takeCard(i)`, `g.leave()`
- 보스 가보 `g.pickBossRelic(0)`, 휴식 `g.canRestHeal(), g.rest('heal'|'upgrade'), g.leave()`
- 카드 고르기: `g.pick.purpose`('upgrade'|'remove'), `g.pickChoices()`, `g.pickCard(i)`
- 상점: `g.shop.cards([{id,up,price,sold}]), g.buyCard(i), g.shop.removed, g.shop.removePrice, g.buyRemove(), g.leave()`
- 보물 `g.openChest(); g.leave()` / 사건 `g.event.options([{label,ok}]), g.chooseEvent(i)` (ok인 것만, **원래 번호로**)
- `g.drainEvents()`

## 함수별 구현 지침

### `cardValue(g, id, up)` → 숫자
1. `const s = C.cardStat(id, up); if (s.type === 'junk') return -10;`
2. `let v = TIER[id] != null ? TIER[id] : 3;` — TIER 표(이대로):
   `{ charge: 7, cleave: 7, traitor: 7, dump: 6, fire: 7, hidden: 6, signal: 5, banner: 7, drum: 6, counter: 6, lurk: 5, scheme: 5, flip: 5, wedge: 5, shake: 4, twin: 5, melee: 5, kiai: 5, volley: 5, feint: 4, wall: 4, formation: 5, palisade: 4, smoke: 4, breath: 3, ambush: 5, warcry: 4, ironwall: 4, bash: 4, discipline: 5, initiative: 6, secondwind: 5 }`
3. `if (up) v += 1.5;`
4. 묶음 시너지: `if (s.tag)` 덱에서 같은 tag 카드 수 n → `v += Math.min(n, 4) * 0.8;`
5. `if (g.deck.length > 18) v -= (g.deck.length - 18) * 0.3;`
6. `return v;`

### `threat(g)` → 이번 차례 끝에 받을 것으로 보이는 피해(대략)
1. `const c = g.combat; const t = g.tower; if (!t.length) return 0;`
2. `const K = Math.min(t.length, c.put + c.shake + 2);` (내가 더 넣을 큐브 2개를 셈)
3. `let sum = 0;` 탑의 각 원소 `t[k]`에 대해 `t[k].c === 'k'`이면: `k < K` 이면 확률 1, 아니면 `0.25` 를 곱해 `g.cubeDmg(t[k].u)`를 더한다.
4. `return Math.max(0, sum - c.block);`

### `chooseTarget(g, mode, rng)` → 적 번호
1. `const al = g.alive();`
2. random: `return al[Math.floor(rng() * al.length)];`
3. smart: 장수(0번)가 살아 있고 `foes[0].hp + foes[0].block <= 12` 이면 `return 0`.
4. 부대(0번 제외) 중 살아 있는 것 각각의 위협 `(intent && intent.cubes ? intent.cubes : 0) * g.cubeDmg(i)` 를 `hp + block`으로 나눈 값이 가장 큰 부대를 return. 부대가 없으면 `return 0`.

### `chooseCombatCard(g)` → 손패 번호 또는 -1 (smart 정책)
1. `c = g.combat`, `playable` = `g.canPlay(i)`인 손패 번호. 비면 `return -1`. `st = i => C.cardStat(c.hand[i].id, c.hand[i].up)`
2. 마무리: `gen = c.foes[0]`. playable 중 `st(i).dmg != null && g.directDmg(st(i).dmg) >= gen.hp + gen.block` 인 것이 있으면: 먼저 `g.setTarget(0)` 하고 그 번호 return. (directDmg는 대상 기준이므로 setTarget(0) 뒤에 다시 계산해도 됨)
3. 비전(`type === 'power'`) 첫 번째 return.
4. 0비용 카드 중 `draw || peek || energy` 있고 `!hpLoss` 첫 번째 return.
5. `const th = threat(g);`
6. 보이는 검은 큐브 수 `vis = g.visibleBottom().filter(x => x.c === 'k').length`. `th > 0 && vis > 0` 이면 playable 중 `wedge || lift` 있는 첫 카드 return.
7. `th >= 6` 이면 방어: playable 중 `blue || block` 있는 카드 중 점수 `((st.blue||0) * g.blueValue() * (st.at === 'bottom' ? 1.3 : 0.8) + (st.block||0)) / Math.max(1, st.cost)` 가 가장 큰 것 return.
8. 확정 전체 피해: 살아 있는 적이 2 이상이면 `dmgAll` 카드 첫 번째 return.
9. 공격: playable 중 `red || heavy || dmg != null` 인 카드 점수 `((st.red||0) * g.redValue(false) * (st.at === 'bottom' ? 1.3 : 0.9) + (st.heavy||0) * g.redValue(true) * 0.7 + (st.dmg != null ? g.directDmg(st.dmg) : 0)) / Math.max(1, st.cost)` 가 가장 큰 것 return.
10. 나머지 0이 아닌 기술(`type === 'skill'`) 첫 번째 return. 그래도 없으면 blue/block 카드 아무거나, 없으면 `return -1`.

### `playCombatTurn(g, mode, rng)`
1. `mode === 'random'`: 반복(최대 30회) — `g.setTarget(chooseTarget(g, 'random', rng))`, playable 번호 중 무작위 하나를 `g.play(i)`; playable이 없거나 phase가 'combat'이 아니면 멈춤. 각 카드마다 `rng() < 0.15` 이면 그 차례는 그만 쓰고 멈춤.
2. smart: 반복(최대 30회) — `if (g.phase !== 'combat') break; g.setTarget(chooseTarget(g, 'smart', rng)); const i = chooseCombatCard(g); if (i < 0) break; g.play(i);`
3. 끝에 `if (g.phase === 'combat') { g.setTarget(chooseTarget(g, mode, rng)); g.endTurn(); }`

### `chooseNode(g, mode, rng)` → x
- random: 무작위. smart: 점수 rest `hpRate<0.5?10:2`, elite `hpRate>0.7?8:hpRate>0.5?3:-5`, shop `gold>=150?6:1`, fight 4, event 3, chest 5, boss 0 — 가장 큰 x(같으면 앞).

### `chooseReward(g, mode, rng)` → 카드 번호 또는 -1
- random: 무작위 번호. smart: cardValue 최대 번호, 최댓값 < 4면 -1.

### `step(g, mode, rng)`
- 'map' travel(chooseNode) / 'combat' playCombatTurn(g, mode, rng) / 'reward' chooseReward → takeCard, leave / 'bossRelic' pickBossRelic(0)
- 'rest': hp < maxHp*0.6 이고 canRestHeal이면 heal, 아니면 `if (!g.rest('upgrade')) g.leave();`
- 'pickCard': remove면 rar 'junk' 우선, 다음 id 'slash', 다음 pickChoices()[0]. upgrade면 cardValue 최대. `g.pickCard(번호)`
- 'shop': random이면 rng()<0.5일 때 살 수 있는 첫 카드 사고 leave. smart면 (a) 없애기 가능하면 buyRemove (b) 아니면 cardValue ≥ 5 이고 살 수 있는 카드 하나 사기 (c) 아니면 leave. (a)(b) 뒤엔 return.
- 'chest' openChest, leave / 'event' ok인 **원래 번호** 중 random은 무작위, smart는 첫째 → chooseEvent
- 끝에 `g.drainEvents()`

### `playRun(opts, cfg)` → `g.result`
- `mode = (cfg||{}).pick || 'smart'; const g = new C.Run(opts); const rng = C.rng32(((opts && opts.seed) || 1) * 31 + 7);`
- `let n = 0; while (g.phase !== 'done' && n++ < 8000) step(g, mode, rng);` 안 끝나면 throw. `return g.result;`

## 금지
- 엔진 수정·Math.random 사용 금지.
