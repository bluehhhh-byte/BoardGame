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
  anchorPersonas: ['greedy'],       // (선택, 기본 []) 의도적으로 약한 난이도 앵커. weakest·viableCount·dominance에서 제외, 별도 표로 보고
  randomNote: '...',                // (선택) random 기준선의 특이사항. 리포트 C절에 그대로 적는다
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

`anchorPersonas`: 난이도 설계상 일부러 약하게 만든 성향(오델로의 쉬움 `greedy`)이다. 이들이 weakest 임계값을 깨는 것은 설계 결함이 아니므로 weakest·viableCount·dominance 계산에서 제외하고 별도 표로 보여 준다(상대로는 계속 앉는다).

규칙: 기존 게임의 **엔진·AI 코드는 수정하지 않는다.** 어댑터는 기존 `tests/*-sim-eval.mjs`가 쓰는 로드 방식(vm 샌드박스 등)을 재사용한다. 기존 AI가 외부에서 성향을 바꿀 수 없으면, 어댑터에서 좌석별 `personality`를 주입한다. `random` 기준선은 엔진의 합법 행동 열거를 이용해 어댑터가 직접 구현한다.

## 5. 지표 정의 (`lab/core/metrics.mjs`)

기호: N = 좌석 수, P = `random`과 `baselinePersonas`를 뺀 성향(휴리스틱) 집합, P_core = P에서 `anchorPersonas`까지 뺀 집합.
한 판마다 P에서 N개를 중복 없이 뽑는다(P가 N보다 작으면 그때만 중복 허용). 좌석 배정은 균형 순환이다: 2인 게임은 성향 순서쌍(흑/백)을 전수 순환해 성향별 좌석 비율을 같게 하고, 3인 이상은 P 순서로 정렬한 부분집합을 `i % N`만큼 회전한다.
`fieldRate(p)` = p가 참가한 판에서의 승점 비율(공동 승자는 균등 분할). 기대값은 1/N. `rel(p) = fieldRate(p) × N`.

**판정은 3값이다: `pass | fail | inconclusive`.** 점추정치가 아니라 95% CI와 임계값의 위치로 정한다. CI 전체가 기준을 만족하면 pass, 전체가 위반하면 fail, 임계값을 걸치면 inconclusive(판정 보류). 하나라도 fail이면 전체 `불합격`, fail 없이 inconclusive가 있으면 `판정 보류`, 전부 pass면 `합격`. dominance·weakest·viableCount는 max/min 선택 편향(승자의 저주)이 있어 판(record) 단위 부트스트랩(판 재표집 후 성향별 rel의 max/min을 다시 계산)으로 CI를 낸다.

**A. 전략 다양성** (P_core 기준; 앵커는 판에는 앉지만 아래 계산에서 빠지고 별도 표로 보고한다)
- `dominance = max rel(p)` — 합격: ≤ 1.6
- `weakest = min rel(p)` — 합격: ≥ 0.4
- `viableCount` = rel ≥ 0.6인 성향 수 — 합격: ≥ 3 (2인 게임은 ≥ 2)
- `entropy` = 승점 분포의 정규화 엔트로피 — **정보용**(합격 기준 아님): 한두 성향에 쏠려도 0.9를 넘어 변별력이 없다.
- `matchupMatrix[a][b]` = a·b가 같은 판에 앉아 **승부가 갈린 판만** 분모로 쓴 a의 승률(+표본 수 n). 승자 집합에 한쪽만 있으면 그쪽이 승, 둘 다 승이거나 둘 다 패면 `scores`(높을수록 좋음)로 가르고, 점수가 같거나 없으면 그 판은 제외한다.
- `cycles` = 각 변이 0.5를 CI로 벗어난(Wilson 하한 > 0.5) 비순환 삼각(A>B>C>A)의 목록. 변마다 승률과 표본 수를 함께 보고한다 — 정보용.
- 해석: 상위·하위 성향의 rel CI가 겹치면 "성향 차별화 부족(구분 불가)". 직접 대결(최상위 vs 다른 성향)이 0.5를 CI로 벗어나지 않으면 "단독 지배 아님, 상위 그룹(a, b)".

**B. 회복력 (중간 전략 전환)**
- 전환 위치 f ∈ {0.25, 0.5, 0.75}: `atDecision = round(f × L)`, L은 사전 50판의 결정 수 중앙값.
- 쌍 (X→Y)는 P(휴리스틱) 안에서 "최저→최고"와 "최저→중간 상위(순위 상위 1/3 지점)" 두 개를 쓴다(X≈Y 쌍을 피하기 위함). 기준선은 쌍에 넣지 않는다.
- 쌍 셀(X 단독, Y 단독, 피벗)의 상대는 baseline과 같은 방식으로 뽑는다: P에서 대상 성향 자신을 뺀 집합에서 중복 없이(모자랄 때만 중복 허용). 같은 인덱스는 같은 시드·상대 배정을 공유한다(공통 난수).
- `recovery(f) = (rate(X→Y@f) − rate(X)) / (rate(Y) − rate(X))` — 0 = 전환 효과 없음, 1 = 처음부터 Y와 같음. 합격: f=0.5에서 ≥ 0.5, f=0.75에서 ≥ 0.25. `|rate(Y) − rate(X)|`가 두 추정치(Wilson) CI 폭의 합보다 작으면 `n/a`로 판정에서 제외하고 이유를 적는다(모든 쌍이 n/a면 판정 보류). **판정은 "전략을 바꿔도 회복할 수 있는 경로가 있는가"(존재 기준)로, 사용 가능한 쌍 중 recovery가 가장 큰 쌍을 쓴다**(2026-12-03 변경: 이전에는 최솟값을 썼으나 "모든 경로가 회복돼야 한다"는 뜻이 되어 사용자 기준과 맞지 않았다. 시간 의존 성향(초반 투자 후 공격)으로의 늦은 전환은 정의상 효과가 없어 최솟값이 구조적으로 낮게 나온다). 1을 넘는 값은 1로 잘라 판정에 쓰고, 최대 쌍 선택의 편향으로 CI가 낙관적일 수 있음을 note에 적으며, 최저 쌍도 참고로 note에 남긴다. CI는 같은 인덱스끼리 짝지은 쌍체 부트스트랩.
- `rawRatio = rate(X→Y@f) / rate(Y)`는 정보용으로만 남긴다. `recovery` 또는 `rawRatio`가 1.05를 넘으면 리포트에 자동 경고를 적는다.
- `lossFromBadStart`: Y 대비 손실(= rate(Y) − rate(X→Y@0.25))과 X 단독 대비 이득(= rate(X→Y@0.25) − rate(X))을 함께 보고한다.
- `comeback` = 중반 최하위였던 좌석이 이긴 비율 — **정보용**(합격 기준 아님). 게임별 중반 점수(돌 수·현금 등)가 형세를 뜻하지 않을 수 있기 때문이다. 최하위가 동률인 판은 제외하고 제외 수를 보고한다. 팀전(티츄)은 같은 팀 좌석이 같은 순위라 동률 판이 제외된다.

**C. 운 대비 실력**
- `randomRel` = 1명의 `random`과 N−1명의 상위 성향이 앉았을 때 random의 `rel` — 합격: ≤ 0.5 (C의 유일한 합격 기준). 어댑터가 `randomNote`를 주면 C절에 그 사실을 적는다(예: 티츄 random은 선언을 하지 않는다).
- `skillGap` = P_core 평균 `rel` − `randomRel` — **정보용**. 균형이 좋을수록 1.0에 가까워지는 구조라 기준으로 쓰면 균형 잡힌 게임이 먼저 떨어진다.
- (기준선이 있으면) `ceilingRel` = 기준선 1명이 P 전체 풀과 앉았을 때 기준선의 `rel`, `ceilingGap` = `ceilingRel` − `dominance` — 정보 지표. 상성 행렬에는 "기준선 대 휴리스틱" 표를 따로 낸다(A의 행렬·cycles에는 넣지 않는다).
- 오델로 같은 무운 게임은 C가 항상 최상으로 나오므로, 오델로의 핵심 지표는 A와 B다.

## 6. 러너 규칙 (`lab/core/runner.mjs`)

- 모든 난수는 시드에서 파생해 재현 가능하게 한다(`mulberry32`). 같은 인자면 같은 리포트.
- 판수는 `lab/config.json`(`gamesPerCell` 기본 400, `--games`로 덮어쓰기). 시간 예산은 `--budget <초>`로 덮어쓴다(`run.mjs`, `run-all.mjs`; run-all은 `--games --budget --seed`를 각 게임에 전달). 예산 때문에 줄면 리포트에 실제 판수를 적는다. 표본이 작으면 리포트에 95% 신뢰구간을 함께 적는다.
- 판마다 `try/catch`: 예외·무한 루프(결정 수 상한)·음수 자원 등은 `invariantFailures`로 센다. 지표 계산은 실패 판을 제외하고 실패 수를 리포트에 기록한다.
- 시간 예산: 게임당 기본 60초 상한, 초과하면 판수를 줄이고 경고한다.

## 7. 리포트 (`lab/core/report.mjs`)

게임별 `docs/lab/reports/<game>-<yyyymmdd>.json|.md`: 성향별 `rel`·신뢰구간, 상성 행렬, 회복 표, 랜덤 대비 표, 지표별 합격/불합격, **해석 한 줄**(데이터로 만든 문장. 예: "pumper 단독 지배 — dominance 3.2 CI […]", "단독 지배 아님, 상위 그룹(a, b)", "성향 차별화 부족(구분 불가)"). 지표마다 점추정치와 95% CI, 판정(합격/불합격/판정 보류)을 함께 적고 실제로 돌린 판수를 명시한다. `run-all.mjs`는 `summary.md`에 8개 게임의 지표를 한 표로 비교한다.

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
