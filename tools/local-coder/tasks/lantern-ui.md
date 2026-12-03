# 작업: lantern/js/ui.js 작성 (등롱 잇기 화면 로직)

참고 파일 ref-rose-ui.js(장미전쟁 화면)와 **같은 구조**로 쓴다: IIFE, `'use strict'`, `$ = id => document.getElementById(id)`, sleep, reduced-motion,
sfx(n) → window.LanternAudio.play(n) (try/catch), aiOverride·aiWeights, render(), apply(move), handleEvents(ev), toast(), runAI(), showEnd(), newGame(weights), startPractice(g),
설정 모듈 `window.StrategyLabUI.mountSetup({ container: $('setup-extra'), game: 'lantern', gameName: '등롱 잇기', variantDefs: [], onPlayWith: (w) => newGame(w) })`,
`window.LanternUI = { getGame, newGame, render, isBusy, startPractice, getSel: () => selV, setAIOverride, showStart }`.

## 엔진 (전역 LanternEngine — engine.js)
`new LanternEngine.LanternGame({ seed })`, `g.board[i]` null | {p, v}, `g.hands[p]`(밝기 배열 2장), `g.decks[p]`, `g.played[p]`, `g.current`, `g.isOver`, `g.winner`(0|1|null),
`g.endReason`('line'|'exhausted'), `g.winLine`(칸 인덱스), `g.legalMoves()` → [{cell, v}], `g.play({cell, v})` → 이벤트 배열
({type:'place',player,cell,v,covered}, {type:'draw'}, {type:'pass',player}, {type:'gameOver',winner,reason}), `g.scores()` → [{longest,cells,sum}],
`LanternEngine.CELLS`(37개 {q,r}), `LanternEngine.neighbors(i)`.
AI: `window.LanternAI.choose(g, Math.random, aiWeights)` (없으면 legalMoves 중 무작위).

## 화면 (index.html이 이미 있음 — 이 id만 쓴다)
- `#board`: 칸 37개를 `button.hex` 로 만든다. 위치: pointy-top 육각 좌표 → x = √3·(q + r/2), y = 1.5·r.
  모든 칸의 x,y 최소·최대로 정규화해 `style.left`/`style.top`을 4%~96% 범위 퍼센트로 넣는다. `dataset.i = 인덱스`.
  칸에 카드가 있으면 `<span class="lc p0|p1">밝기</span>`. 방금 놓인 칸 `.last`, 이긴 줄 칸 `.win`.
  내가 카드를 골랐고 내 차례면: 그 밝기로 둘 수 있는 칸에 빈칸이면 `.can`, 카드가 있으면 `.cover` 를 붙이고 클릭 시 apply({cell, v: selV}).
- `#my-hand`: 내 손패마다 `button.lcard.p0` (글자 = 밝기), 고른 것 `.sel`, 클릭하면 selV 토글. 내 차례가 아니면 disabled.
- `#opp-hand`: 상대 손패 수만큼 `div.lcard.back.p1`.
- `#my-left`, `#opp-left`: 밝기 1~9마다 `<span class="lv"><b>밝기</b><i>남은수</i></span>`, 남은 수 = 2 − played[p]에서 그 밝기 개수. 0이면 `.zero`.
  (상대 손패는 숨김 정보지만 "아직 안 낸 카드"는 공개 정보다.)
- `#status`: 게임 끝 / "청록 등롱 생각 중…" / "<b>내 차례</b> · 카드를 고르세요" / "<b>밝기 N</b> · 빛나는 칸에 놓으세요(점선 = 덮기)".
- `#opp-side`, `#my-side` 에 차례면 `.turn`.
- `#ai-label`: 학습 AI면 '🧠 학습 AI', 아니면 'AI'.
- 끝: `#end-title`(🏮 승리! / 청록 등롱 승리 / 무승부), `#end-reason`('4개를 한 줄로 이었어요' 또는 '카드가 모두 떨어져 가장 긴 줄로 판정했어요'),
  `#result-table`(행: 주홍(나)/청록(AI), 열: 가장 긴 줄, 칸 수, 밝기 합), `#end-modal` 보이기. sfx('win'|'lose').
- 버튼: `#start-btn` → setup.getWeights().then(w => newGame(w)), `#again-btn` → 끝 창 닫고 시작 창 열기, `#new-btn` → 시작 창, `#rules-btn`/`#rules-close` → 규칙 창,
  `#sfx-btn`/`#music-btn` → LanternAudio.toggleSfx()/toggleMusic() 후 aria-pressed 동기화.
- 효과음 이름: 'pick'(카드 고름), 'place', 'cover'(덮음), 'pass', 'win', 'lose'.
- AI 차례: busy=true, 550ms 기다린 뒤 수를 고르고 놓는다. 패스 이벤트가 있으면 toast로 '…둘 곳이 없어 차례를 건너뜁니다'.
- 처음 로드 시 `game = new LanternGame({ seed: 1 })` 로 render만 해 둔다(시작 창이 떠 있음).
