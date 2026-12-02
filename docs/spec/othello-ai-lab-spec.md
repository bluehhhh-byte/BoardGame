# Spec — #08 오델로 + AI Lab (게임 설계 측정 도구)

의도: `docs/intent/othello-ai-lab.md` (확정). 이 문서는 그 의도를 구현 가능한 계약으로 풀어 쓴 것이다.
지표 임계값은 **제안값**이며 설정 파일(`lab/config.json`)에서 바꿀 수 있다. 리포트는 원시 수치와 합격 여부를 함께 낸다.

## 1. 구성

```
othello/                     # #08 게임 (다른 게임과 같은 폴더 구조)
  index.html  css/style.css
  js/engine.js  js/ai.js  js/ui.js  (js/audio.js 선택)
lab/                         # AI Lab (순수 Node ESM, 의존성 없음)
  config.json                # 임계값·판수·시드
  core/metrics.mjs           # 지표 계산 (게임 무관)
  core/runner.mjs            # 시트 배정·시드·피벗 실행
  core/report.mjs            # JSON + 마크다운 리포트
  adapters/<gameId>.mjs      # 게임별 어댑터 (8개)
  run.mjs  run-all.mjs
tests/oth-sim-eval.mjs       # 오델로 규칙 픽스처 + 1,000판 불변식
tests/lab-selftest.mjs       # 지표 수식 검증 (스텁 어댑터)
docs/lab/reports/            # 산출 리포트
```

## 2. 오델로 엔진 계약 (`othello/js/engine.js`)

UMD: 브라우저 전역 `OthelloEngine`, Node에서는 `module.exports`. 다른 게임과 같은 방식.

- 보드 8×8, `board[r][c]` = `0` 빈칸 / `1` 흑 / `2` 백. 초기 배치는 공식 규칙(중앙 4칸, 흑 선공).
- `new OthelloEngine.OthelloGame({ seed })`
- `game.turn` (1|2), `game.isOver`, `game.moveCount`
- `game.legalMoves(player = game.turn)` → `[{ r, c, flips: [[r,c], ...] }]`
- `game.play(r, c)` → `{ success, flipped, passed, over }` (불법수는 `success:false`, 상태 불변)
- 둘 곳이 없으면 자동 패스, 둘 다 없으면 종료. 패스 횟수와 로그를 기록한다.
- `game.score()` → `{ black, white }`, `game.winner` → `1 | 2 | 0(무승부)`
- `game.clone()` (AI 탐색용, 깊은 복사), `game.getStateSnapshot()`
- 결정적 재현: 같은 seed와 같은 수열이면 같은 결과.

## 3. 오델로 AI 계약 (`othello/js/ai.js`)

`OthelloAI.chooseMove(game, personaId, rng)` → `{ r, c }` (항상 합법수). `OthelloAI.PERSONAS` 목록 노출.

| personaId | 전략 |
|---|---|
| `random` | 합법수 균등 무작위 (측정 기준선) |
| `greedy` | 즉시 뒤집는 돌이 가장 많은 수 |
| `positional` | 위치 가중치표(모서리 높음, X칸 낮음) |
| `mobility` | 내 이동 가능 수 최대화, 상대 이동 가능 수 최소화 |
| `corner_hunter` | 모서리 확보·상대의 모서리 허용 회피를 최우선 |
| `stable` | 안정 돌(절대 안 뒤집히는 돌) 확대, 초반엔 돌 적게 가지기 |
| `minimax` | 알파-베타 깊이 제한 탐색 + 종반 완전 탐색 |

난이도 매핑(UI): 쉬움 = `greedy`(+소량 무작위 실수), 보통 = `positional`/`mobility`, 어려움 = `minimax`. 사람이 이길 수 있는 쉬움이 존재해야 한다.

## 4. 어댑터 계약 (`lab/adapters/<gameId>.mjs`)

```js
export default {
  id: 'modern-art', name: '모던아트', seats: [3, 4, 5], defaultSeats: 4,
  personas: ['evaluator', 'pumper', 'dumper', 'sniper'],  // random 제외
  randomPersona: 'random',          // 합법 행동을 균등 무작위로 고르는 기준선. 어댑터가 구현
  baselinePersonas: ['minimax'],    // (선택, 기본 []) 천장 기준선. random처럼 A·B 성향 집합 P에서 제외된다
  async runGame({ seed, seatPersonas, pivot }) {
    // seatPersonas: 좌석별 persona id 배열
    // pivot (선택): { seat, atDecision, toPersona } — 해당 좌석이 atDecision번째 결정부터 toPersona로 전환
    return { winners: [seatIdx...],  // 공동 승자 허용(무승부는 모두 포함)
             scores: [..], decisions: n,       // 총 결정 수(피벗 위치 계산용)
             midRank: [seatIdx rank at 50%]? }; // 선택: 중반 순위(역전 지표용)
  }
}
```

`baselinePersonas`: 여기에 든 성향(예: 오델로의 깊은 탐색 `minimax`)은 `random`처럼 **기준선**으로 취급한다. 완전정보 게임에서 더 깊이 읽는 탐색이 이기는 것은 설계 결함이 아니라 AI 강도 문제이므로, 다양성(A)은 서로 다른 전략 성향(휴리스틱)끼리만 비교한다. `personas`에 들어 있어도 러너가 P에서 뺀다.

규칙: 기존 게임의 **엔진·AI 코드는 수정하지 않는다.** 어댑터는 기존 `tests/*-sim-eval.mjs`가 쓰는 로드 방식(vm 샌드박스 등)을 재사용한다. 기존 AI가 외부에서 성향을 바꿀 수 없으면, 어댑터에서 좌석별 `personality`를 주입한다. `random` 기준선은 엔진의 합법 행동 열거를 이용해 어댑터가 직접 구현한다.

## 5. 지표 정의 (`lab/core/metrics.mjs`)

기호: N = 좌석 수, P = `random`과 `baselinePersonas`를 뺀 성향(휴리스틱) 집합. 한 판마다 P에서 N개를 (중복 없이, 좌석 회전하며) 뽑는다. P가 N보다 작으면 중복 허용.
`fieldRate(p)` = p가 참가한 판에서의 승점 비율(공동 승자는 균등 분할). 기대값은 1/N. `rel(p) = fieldRate(p) × N`.

**A. 전략 다양성**
- `dominance = max rel(p)` — 합격: ≤ 1.6
- `weakest = min rel(p)` — 합격: ≥ 0.4
- `viableCount` = rel ≥ 0.6인 성향 수 — 합격: ≥ 3 (2인 게임은 ≥ 2)
- `entropy` = 승점 분포의 정규화 엔트로피 — 합격: ≥ 0.9
- `matchupMatrix[a][b]` = a가 b와 같이 앉았을 때 a의 상대 승률, `cycles` = 승률 > 0.55인 비순환 삼각(A>B>C>A) 수 — 정보 지표(합격 기준 없음, 많을수록 상성 구조가 풍부함)

**B. 회복력 (중간 전략 전환)**
- 전환 위치 f ∈ {0.25, 0.5, 0.75}: `atDecision = round(f × L)`, L은 사전 50판의 결정 수 중앙값.
- 쌍 (X→Y)는 `fieldRate`가 최저 성향 X에서 최고 성향 Y로 가는 경우와, 중간 순위 성향에서 최고로 가는 경우를 기본으로 한다.
- `recovery(f) = fieldRate(X→Y at f) / fieldRate(Y 단독)` — 합격: f=0.5에서 ≥ 0.6, f=0.75에서 ≥ 0.3
- `lossFromBadStart = fieldRate(X 단독)`와 `fieldRate(X→Y, f=0.25)`의 차이도 함께 보고한다.
- (선택) `comeback` = 중반 최하위였던 좌석이 이긴 비율 — 합격: ≥ 0.5/N

**C. 운 대비 실력**
- `randomRel` = 1명의 `random`과 N−1명의 상위 성향이 앉았을 때 random의 `rel` — 합격: ≤ 0.5
- `skillGap` = 최고 휴리스틱 `rel` − `randomRel` — 합격: ≥ 1.0
- (기준선이 있으면) `ceilingRel` = 기준선 1명이 P 전체 풀과 앉았을 때 기준선의 `rel`, `ceilingGap` = `ceilingRel` − `dominance` (기준선이 최고 휴리스틱보다 얼마나 강한가) — 정보 지표(합격 기준 없음). 상성 행렬에는 "기준선 대 휴리스틱" 표를 따로 낸다(A의 행렬·cycles에는 넣지 않는다).
- B의 X/Y 쌍은 P(휴리스틱) 안에서만 고른다. 기준선은 쌍에 넣지 않는다.
- 오델로 같은 무운 게임은 C가 항상 최상으로 나오므로, 오델로의 핵심 지표는 A와 B다.

## 6. 러너 규칙 (`lab/core/runner.mjs`)

- 모든 난수는 시드에서 파생해 재현 가능하게 한다(`mulberry32`). 같은 인자면 같은 리포트.
- 판수는 `lab/config.json`(`gamesPerCell` 기본 400, `--games`로 덮어쓰기). 시간 예산은 `--budget <초>`로 덮어쓴다(`run.mjs`, `run-all.mjs`; run-all은 `--games --budget --seed`를 각 게임에 전달). 예산 때문에 줄면 리포트에 실제 판수를 적는다. 표본이 작으면 리포트에 95% 신뢰구간을 함께 적는다.
- 판마다 `try/catch`: 예외·무한 루프(결정 수 상한)·음수 자원 등은 `invariantFailures`로 센다. 지표 계산은 실패 판을 제외하고 실패 수를 리포트에 기록한다.
- 시간 예산: 게임당 기본 60초 상한, 초과하면 판수를 줄이고 경고한다.

## 7. 리포트 (`lab/core/report.mjs`)

게임별 `docs/lab/reports/<game>-<yyyymmdd>.json|.md`: 성향별 `rel`·신뢰구간, 상성 행렬, 회복 표, 랜덤 대비 표, 지표별 합격/불합격, **해석 한 줄**(예: "pumper 지배 — dominance 3.2"). `run-all.mjs`는 `summary.md`에 8개 게임의 지표를 한 표로 비교한다.

## 8. 완료 기준 (Definition of Done)

1. `node tests/oth-sim-eval.mjs` 통과: 규칙 픽스처(초기 배치, 뒤집기 방향 8개, 패스, 종료, 무승부, 불법수 거부) + 1,000판 불변식 실패 0.
2. 오델로 UI에서 사람 vs AI 한 판을 끝까지 둘 수 있고, 난이도 3단계가 동작한다. 허브(`index.html`)에 #08 카드가 등록된다.
3. `node tests/lab-selftest.mjs` 통과: 알려진 강도의 스텁으로 지표 수식을 검증한다.
4. `node lab/run-all.mjs`가 8개 게임 리포트와 `summary.md`를 생성한다.
5. 기존 7개 `tests/*-sim-eval.mjs`는 그대로 통과(불변식 실패 0)한다. 기존 게임 코드는 수정하지 않는다.
6. 독립 컨텍스트의 리뷰어가 오델로 규칙, 지표 수식, 리포트 해석을 검토해 심각한 문제가 없다고 확인한다.
7. 배포·push는 사용자 승인 뒤에만 한다.

## 9. 범위 밖

강화학습·신경망 학습, 오델로 이후의 신규 게임, 기존 게임의 규칙·밸런스 수정, 다인 온라인 대전.
(튜토리얼은 있으면 좋은 항목이며 완료 기준이 아니다.)
