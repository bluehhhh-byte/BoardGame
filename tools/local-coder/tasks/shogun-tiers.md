# 쇼군 원정 모드: AI 강도·가문 성향 모듈 `ai-tiers.js`

`shogun/js/ai-tiers.js` 하나를 새로 쓴다. 브라우저와 Node 둘 다에서 동작하는 UMD 형식으로 쓴다.

```js
(function (root) {
  'use strict';
  const AI = (typeof module !== 'undefined' && module.exports) ? require('./ai.js') : root.DaimyoAI;
  // ... 구현 ...
  const api = { TIERS, CLAN_TRAITS, TRAIT_SHARE, mulberry, traitWeights, tierWeights, chooseTiered, makeChooser };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ShogunTiers = api;
}(typeof self !== 'undefined' ? self : this));
```

`AI.DEFAULT_WEIGHTS`는 가중치 객체이고, 키는 `scoreW, regionW, expandW, castleW, frontierCastleW, attackW, towerW, defenseW, recruitW, goldW, leaderTargetW, orderRiskW, bidW, vanguardW, edictEconW`이다. `AI.choose(game, rng, weights)`는 그 판의 현재 좌석이 둘 수를 돌려준다.

## 내보낼 것

1. `TIERS`: 길이 4인 배열. 강도 1~4를 차례로 담는다.
   - `{ tier: 1, name: '우직한 영주', noise: 0.4, blunder: 0.25 }`
   - `{ tier: 2, name: '노련한 영주', noise: 0.25, blunder: 0.12 }`
   - `{ tier: 3, name: '영리한 영주', noise: 0.1, blunder: 0.04 }`
   - `{ tier: 4, name: '명장', noise: 0, blunder: 0 }`
2. `CLAN_TRAITS`: 가문 이름 → `{ line, mul }`. `line`은 화면에 보일 한 줄이다.
   - `'오다': { line: '천하포무 — 교토로 밀고 올라온다', mul: { expandW: 1.4, attackW: 1.3, regionW: 1.3 } }`
   - `'다케다': { line: '바람처럼 친다 — 선봉령을 노린다', mul: { attackW: 1.5, vanguardW: 1.6, defenseW: 0.8 } }`
   - `'우에스기': { line: '의를 지킨다 — 앞서가는 자를 친다', mul: { leaderTargetW: 1.8, defenseW: 1.2, expandW: 0.9 } }`
   - `'모리': { line: '세 화살 — 금과 성을 쌓는다', mul: { goldW: 1.5, edictEconW: 1.5, castleW: 1.3 } }`
   - `'시마즈': { line: '물러서지 않는다 — 들어오면 되친다', mul: { defenseW: 1.4, towerW: 1.3, frontierCastleW: 1.4 } }`
   - `'도쿠가와': { line: '기다린다 — 막판에 뒤집는다', mul: { orderRiskW: 1.5, castleW: 1.3, scoreW: 1.2 } }`
3. `TRAIT_SHARE = 0.5`: 성향을 반만 반영한다는 뜻이다.
4. `mulberry(seed)`: 0 이상 1 미만의 수를 내는 결정적 난수 함수를 돌려준다. 아래 식을 그대로 쓴다.

   ```js
   const mulberry = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
   ```

5. `traitWeights(clanName, rng, jitter = 0.1)`: `AI.DEFAULT_WEIGHTS`를 복사한 새 객체를 돌려준다.
   - 가문에 `CLAN_TRAITS`가 있으면 그 `mul`의 각 키 k에 대해 `w[k] *= 1 + (mul[k] - 1) * TRAIT_SHARE`를 한다.
   - 그다음 **모든 키**에 `w[k] *= 1 + jitter * (2 * rng() - 1)`를 한다. 키 순서는 `Object.keys(AI.DEFAULT_WEIGHTS)` 순서다.
   - 가문이 없거나 모르는 이름이면 성향을 건너뛰고 흔들기만 한다.
   - `jitter`가 0이면 `rng`를 부르지 않는다.
6. `tierWeights(base, tier, rng)`: `base`를 복사한 새 객체를 돌려준다. `tier`는 1~4이다.
   - `noise = TIERS[tier-1].noise`이다. noise가 0보다 크면 모든 키(같은 순서)에 `w[k] *= 1 + noise * (2 * rng() - 1)`를 한다.
   - `tier`가 1이면 `w.leaderTargetW = 0`으로 둔다(우직한 영주는 선두를 견제하지 않는다).
   - `base` 객체 자체를 바꾸지 않는다.
7. `chooseTiered(game, rng, tier, weights)`: 한 수를 돌려준다.
   - `blunder = TIERS[tier-1].blunder`이다.
   - `game.phase === 'plan'`이고 `rng() < blunder`이면 실수한다. 이때는 `weights`의 모든 키를 `1 + 0.6 * (2 * rng() - 1)`로 곱한 임시 가중치로 `AI.choose(game, rng, 임시)`를 돌려준다.
   - 그 밖에는 `AI.choose(game, rng, weights)`를 돌려준다.
   - blunder가 0이면 `rng`를 추가로 부르지 않고 바로 `AI.choose(game, rng, weights)`를 돌려준다.
8. `makeChooser(game, opts)`: 좌석마다 가중치를 한 번 정해 두고, 수를 고르는 함수를 돌려준다.
   - `opts = { tiers: [좌석별 강도 1~4 또는 null], seed: 정수, traits: true/false(기본 true) }`
   - `rng = mulberry(opts.seed)`이다.
   - 좌석 p마다 다음과 같이 정한다(p = 0..game.n-1 순서). `tiers[p]`가 null이나 undefined인 좌석은 사람 자리이므로 건너뛴다.
     - `traits`가 false가 아니면 `base = traitWeights(game.clanName(p), rng)`, false면 `{ ...AI.DEFAULT_WEIGHTS }`
     - `W[p] = tierWeights(base, tiers[p], rng)`
   - 돌려주는 함수 `(g) => chooseTiered(g, rng, opts.tiers[g.current], W[g.current])`.
   - 함수에 `.weights = W` 속성을 붙인다(W는 길이 game.n인 배열이고, 사람 자리는 null).

외부 라이브러리는 쓰지 않는다. `ai.js`와 `engine.js`는 고치지 않는다.
