# 🧠 전략 연구소 (Strategy Lab) — 아줄 · 장미전쟁

AI끼리 수천 판을 두게 해서 **어떤 판단 기준이 이기는지** 찾아내는 도구입니다.
학습 결과는 게임 화면의 **🧠 전략 연구소**에서 읽을 수 있고, 학습된 AI와 바로 대국할 수 있습니다.

## 방법
1. 각 게임 AI의 판단은 **가중치 몇 개**로 정해집니다(아줄 12개, 장미전쟁 6개 — `azul/js/ai.js`, `rose-king/js/ai.js`의 `DEFAULT_WEIGHTS`).
2. **교차 엔트로피 방법(CEM)**: 가중치 후보 N개를 뽑아 → 같은 시드로 기본 AI·직전 세대 챔피언과 **좌석을 바꿔 짝대국** → 상위 25%의 평균·분산으로 분포를 갱신. 이것을 여러 세대 반복합니다.
3. **홀드아웃 검증**: 학습에 쓰지 않은 시드(10,000,000번부터)로 학습 AI vs 기본 AI를 다시 두고, 승률의 **윌슨 95% 신뢰구간**으로 판정합니다.
   - `improved`: 승률 ≥ 55% 이고 구간 하한 > 50% · `slightly-better`: 구간 하한 > 50% · `inconclusive`: 구간이 50% 포함 · `worse`: 구간 상한 < 50%
4. **전략 문장**: ① 학습이 크게 움직인 가중치(방향) ② 이긴 쪽/진 쪽 지표 차이(상관관계 — 인과로 읽지 않기) ③ 선후공 승률.

## 실행
```bash
node strategy-lab/train.mjs --game azul                       # 기본 규칙
node strategy-lab/train.mjs --game rose --variants terrain+market
node strategy-lab/train.mjs --all                             # 두 게임 모든 변형 조합 + results/index.json
```
결과: `strategy-lab/results/<game>/<변형>.json`(화면이 읽음)과 `.md`(사람이 읽음).
브라우저의 "직접 학습"은 `strategy-lab/worker.js`(Web Worker)가 같은 `core.js`로 짧게 돌립니다.

## 변형 규칙
| 게임 | 키 | 이름 | 한 줄 규칙 |
|---|---|---|---|
| 아줄 | `forecast` | 공방 예보 | 다음 라운드 첫 공장(4개)과 주머니 잔량 공개 |
| 아줄 | `reserve` | 예비 칸 | 가져온 타일 1개를 아껴 두었다가, 나중에 한 차례를 써서 줄에 놓기 |
| 아줄 | `freeWall` | 자유 벽 | 줄을 완성할 때 벽의 열을 직접 고르기(같은 열 같은 색 금지) |
| 장미전쟁 | `terrain` | 영지 지형 | 점대칭 성채 4칸(영토 크기 +1)과 호수 2칸(착지 불가) |
| 장미전쟁 | `market` | 전령 시장 | 공개 카드 2장 중 골라 뽑기 |

모든 변형은 기본값이 꺼짐이고, 끈 상태는 원래 규칙과 한 수도 다르지 않습니다(`tests/*-sim-eval.mjs`).
변형 규칙 검증: `node tests/azul-variants-eval.mjs`, `node tests/rose-variants-eval.mjs`.
설계 근거: `docs/design/azul-rose-deepen/` (Claude·Codex·Gemini 제안과 종합).
