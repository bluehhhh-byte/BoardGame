# 과제: azul/js/ai.js 작성
아줄 AI 모듈을 작성한다. 엔진은 azul/js/engine.js(컨텍스트로 제공)이며 수정하지 않는다.
- UMD 형식: `(function(root){ ... const api = { choose }; if (typeof module !== 'undefined' && module.exports) module.exports = { AzulAI: api }; root.AzulAI = api; }(typeof self !== 'undefined' ? self : this));`
- 엔진은 브라우저에서는 전역 `root.AzulEngine`, Node에서는 `require('./engine.js')`로 얻는다.
- `choose(game, rng)` → `game.legalMoves()` 중 하나를 반환. game 상태를 바꾸지 말 것(평가가 필요하면 `game.clone()`에 play).
- 휴리스틱(수마다 점수를 매겨 최댓값, 동점은 rng로): 패턴 줄을 완성하면 크게 가산(완성 줄의 벽 위치 인접 점수 `AzulEngine.scoreTilePlacement`를 wall 복사본에 놓아 계산), 바닥으로 떨어지는 타일 수 × 큰 감점(바닥 칸 감점값 FLOOR_PENALTY 사용), 'floor' 줄 선택은 다른 선택이 없을 때만, 줄을 거의 채우는 수 가산, 아래 줄(긴 줄)을 초반에 시작하면 소폭 가산, 가운데에서 시작 마커를 가져가는 수는 −1 감점 반영.
- 테스트: `node azul/js/ai.test.mjs` 가 ALL PASS.
