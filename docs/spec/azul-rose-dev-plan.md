# 아줄(#10)·장미전쟁(#11) 개발 계획 (2026-12-04)

## 목표·완성 기준
- 두 게임을 기존 컬렉션 방식(정적 웹, GitHub Pages)으로 추가: `azul/`, `rose-king/`.
- 모바일 우선: 360×740에서 스크롤 없이 한 화면, 가로 스크롤 0, 터치 영역 44px 이상, 확대 금지(viewport max-scale=1, touch-action: manipulation).
- 규칙은 `docs/spec/azul-rules.md`, `docs/spec/rose-king-rules.md` 그대로(⚠️ 항목은 문서의 구현안 채택).
- 완성 기준: 규칙 검증 테스트 통과(`node tests/azul-sim-eval.mjs`, `node tests/rose-sim-eval.mjs`, 1000판 불변식 0건), 브라우저 콘솔 오류 0, 한 판 끝까지 플레이 확인, 허브 카드 등록. 푸시·배포는 사용자 승인 후.

## 역할 분담
| 담당 | 맡는 일 |
|---|---|
| Claude | 엔진(규칙 코드), 모바일 UI, 통합, 허브 등록, 최종 검증·리뷰 |
| Codex | 이미지: 허브 카드 그림 2장, 아줄 타일 5색·공장·판 질감, 장미전쟁 판·장미 토큰·왕관 |
| Gemini(agy) | 규칙 검증 테스트 2개(아래 API 계약 기준), 효과음·배경음(Web Audio 합성, Triad 방식) |
| 로컬 모델(tools/local-coder, qwen2.5-coder) | AI 상대(휴리스틱) 모듈과 그 자체 테스트 — 엔진 완성 후 |

## 엔진 API 계약 (테스트는 이 계약만 사용)
공통: 순수 JS UMD(브라우저 전역 + `module.exports`), 외부 의존 없음, `seed`로 결정적 난수(mulberry32), `clone()` 제공, 상태 필드는 공개(테스트가 직접 세팅 가능).

### `azul/js/engine.js` → `AzulEngine`
- 색: 0 파랑, 1 노랑, 2 빨강, 3 검정, 4 흰색. `AzulEngine.wallColor(row, col) = (col - row + 5) % 5`, `AzulEngine.wallCol(row, color) = (color + row) % 5`.
- `AzulEngine.FLOOR_PENALTY = [-1,-1,-2,-2,-2,-3,-3]`, `FACTORY_COUNT = {2:5, 3:7, 4:9}`.
- `new AzulEngine.AzulGame({ players: 2|3|4, seed })`
- 상태: `bag[]`, `lid[]`(색 숫자 배열), `factories[][]`, `center[]`, `markerInCenter`(bool), `current`, `startPlayer`, `round`, `isOver`, `winners[]`,
  `players[i] = { score, lines: [{color:-1|c, count}]×5, wall: [[bool×5]×5], floor: [색 또는 'F'], hasMarker }`.
- `legalMoves()` → `[{ source: 0..n-1 | 'center', color, line: 0..4 | 'floor' }]` (해당 색이 그 출처에 있을 때만, 줄 규칙 반영, 'floor'는 항상 가능).
- `play(move)` → 이벤트 배열. 차례 진행·라운드 종료 시 벽 타일링·감점·다음 라운드 채우기·종료 판정·보너스까지 자동 처리. 불법 수는 `Error`.
- `scoreTilePlacement(wall, row, col)`(놓은 뒤 기준 인접 점수), `endBonus(player)` → `{rows, cols, colors, total}`.
- `tileCount()` → 전체 타일 수(항상 100).

### `rose-king/js/engine.js` → `RoseEngine`
- 판 9×9, `board[r][c] = null | 0 | 1` (0 빨강, 1 흰색). 왕관 시작 `{r:4,c:4}`(시작 칸에는 토큰 없음).
- 방향 `DIRS = [[-1,0],[-1,1],[0,1],[1,1],[1,0],[1,-1],[0,-1],[-1,-1]]` (0 북, 시계 방향). 카드 `{id, dir:0..7, n:1..3}` 24장.
- `new RoseEngine.RoseGame({ seed })` — 각자 5장, 영웅 4장, 빨강(0) 선.
- 상태: `board`, `crown`, `hands[2][]`, `deck[]`, `discard[]`, `heroes[2]`, `tokensLeft`(52), `current`, `isOver`, `winner`(0|1|null 무승부), `passes`(연속 자동 패스 수, 숫자).
- `legalMoves(p = current)` → `[{type:'play',cardId} | {type:'draw'} | {type:'hero',cardId}]`.
- `play(move)` → 이벤트 배열. 둘 수 없는 다음 플레이어는 자동 패스(이벤트 기록), 종료 조건(두 사람 다 5장·둘 다 불가, 토큰 소진) 즉시 판정.
- `scores()` → `[{total, largest, stones}]×2` (변 연결 영역 크기² 합).
