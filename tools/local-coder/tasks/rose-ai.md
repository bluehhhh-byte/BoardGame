# 과제: rose-king/js/ai.js 작성
장미전쟁 AI 모듈을 작성한다. 엔진은 rose-king/js/engine.js(컨텍스트로 제공)이며 수정하지 않는다.
- UMD 형식: `(function(root){ ... const api = { choose }; if (typeof module !== 'undefined' && module.exports) module.exports = { RoseAI: api }; root.RoseAI = api; }(typeof self !== 'undefined' ? self : this));`
- 엔진은 브라우저에서는 전역 `root.RoseEngine`, Node에서는 `require('./engine.js')`로 얻는다.
- `choose(game, rng)` → `game.legalMoves()` 중 하나를 반환. game 상태를 바꾸지 말 것(평가는 `game.clone()`에 play).
- 평가: 각 수를 clone에 둔 뒤 `me = game.current`, `s = clone.scores()`, 값 = s[me].total - s[1-me].total. 'hero' 수는 값에서 영웅 카드 가치 15를 빼고, 'draw'는 현재 값 - 2 로 평가. 가장 높은 수, 동점은 rng.
- 테스트: `node rose-king/js/ai.test.mjs` 가 ALL PASS.
