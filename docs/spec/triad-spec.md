# Spec — Triad (삼각 대치): 상성 내장 2인 동시 선택 게임 + AI Lab 검증

의도: `docs/intent/synergy-game-lab.md` (확정). 이 문서는 게임 설계와 구현 계약, 합격 기준을 함께 정한다. 구현 폴더는 `triad/`(웹 UI 없음, 프로토타입), 측정은 `lab/`을 재사용한다.

## 1. 설계 의도

기존 8개 게임에서는 AI 성향이 한 줄로 정렬되었다(`docs/lab/analysis-20261202.md`). 가위바위보식 상성이 생기려면 (1) 서로의 선택을 모른 채 동시에 정하고, (2) 한 라운드 선택이 아니라 **여러 라운드에 걸친 계획** 사이에 상성이 있어야 한다. Triad는 이 두 가지를 규칙으로 심은 최소 게임이다.

세 가지 계획과 상성(고전 RTS 삼각 구조):

| 계획 | 하는 일 | 이기는 상대 | 지는 상대 |
|---|---|---|---|
| **Rush (돌격)** | 매 라운드 자원을 공격에 쏟는다 | Boom — 초반 투자에 방어가 없다 | Turtle — 막히고 반사로 피해를 입는다 |
| **Boom (성장)** | 초반 몇 라운드는 전부 투자하고 이후 전부 공격한다 | Turtle — 방어가 고정이라 성장에 밀린다 | Rush — 성장이 열매 맺기 전에 죽는다 |
| **Turtle (철벽)** | 방어를 두껍게 하고 조금만 공격한다 | Rush — 공격을 막고 반사 피해를 준다 | Boom — 고정 방어를 후반 공격이 뚫는다 |

**회복 가능성 장치**: (1) 상대의 이전 라운드 배분이 모두 공개되어 상대 계획을 읽고 전환할 수 있다(그래서 `reader` 적응형 성향이 존재한다). (2) 반사 피해가 있어 방어가 단순한 버티기가 아니라 역전 수단이다. (3) 투자는 영구 소득 증가라 전환 전에 쌓은 소득은 사라지지 않는다. (4) 체력이 작아(16) 한두 라운드의 판단이 승패를 가르지만, 라운드가 10개라 초반 실수를 만회할 시간은 있다.

**운 요소(선택 규칙)**: 매 라운드 시작에 공개되는 사건 카드 1장이 양쪽에 대칭적으로 영향을 준다. 사건을 끈 모드(기본)와 켠 모드를 모두 측정해 "운 대비 실력"을 본다.

### 설계 단계 시뮬레이션 근거
스크립트 전략(결정적)끼리의 승패로 순환이 성립하는 매개변수 구간을 찾았다(`lab/experiments/triad-design/`). 처음 직관으로 잡은 값(hp 20, income 4, reflect 0.5, investCost 3)은 구간의 **경계 근처**였다: reflect 0.25, investCost 2, hp 24, income 3에서 순환이 깨지고 Boom이 모든 전략을 이기는 만능 전략이 됐다. 그래서 6개 매개변수(reflect, investCost, hp, income, boomUntil, rounds)를 한 칸씩 움직였을 때 순환이 가장 오래 유지되는 중심값을 골랐다(561개 후보 중 이웃 12/12 유지). 아래 값이 그것이다.

| 매개변수 | 값 |
|---|---|
| hp | 16 |
| income (시작 소득) | 5 |
| rounds | 10 |
| reflect (반사율) | 0.75 |
| investCost (소득 +1에 필요한 투자) | 4 |

기본값에서의 결정적 승패 행렬(행 성향이 열 성향을 이긴 정도, 1=승 0.5=무 0=패):

|  | rush | boom | turtle | mixed | reader |
|---|---|---|---|---|---|
| rush | .5 | **1** | 0 | 0 | 0 |
| boom | 0 | .5 | **1** | 1 | 0 |
| turtle | **1** | 0 | .5 | 1 | 1 |
| mixed | 1 | 0 | 0 | .5 | 0 |
| reader | 1 | 1 | 0 | 1 | .5 |

핵심 순환 rush>boom>turtle>rush가 성립하고, 두 번째 순환 reader>boom>turtle>reader도 보인다. 만능 전략은 없다. 단 이것은 노이즈 없는 스크립트 전략의 결과이므로, 노이즈·사건이 있는 실제 측정에서 순환이 유지되는지가 이번 검증의 핵심이다.

## 2. 규칙

- 2인. 각자 체력 `hp`(16), 소득 `income`(5), 투자 이월분 `carry`(0)로 시작한다. 총 `rounds`(10) 라운드.
- **라운드 진행**
  1. (사건 모드일 때) 사건 카드 1장을 공개한다.
  2. 양쪽이 **동시에 비공개로** 이번 라운드 소득 `E`(유효 소득)를 세 칸 `a`(공격), `d`(방어), `i`(투자)에 나눈다. `a, d, i`는 0 이상의 정수이고 **`a+d+i = E`** 여야 한다(전부 써야 함).
  3. 동시에 공개하고 해결한다.
- **해결** (사건 효과는 §3): 플레이어 k의 공격 `a_k`가 상대 o의 방어 `d_o`와 만난다.
  - 막히지 않은 공격: `o`에게 `max(0, a_k − d_o)` 피해
  - 반사: 막힌 공격 `min(a_k, d_o)`의 `floor(× reflect)`만큼 **공격자 `k`에게** 피해
  - 두 방향이 동시에 적용된다(양쪽이 서로 공격하는 것을 각각 계산).
  - 투자: `carry += i`; `gain = floor(carry / investCost)`; `carry −= gain × investCost`; `income += gain` (소득 증가는 **다음 라운드부터**).
- 이전 라운드의 양쪽 배분과 사건은 모두 공개 기록이다.
- **종료**: `rounds` 라운드가 끝나거나, 라운드 해결 후 어느 한쪽 `hp ≤ 0`이면 종료한다.
- **승패**: `hp`가 더 높은 쪽 승. 같으면 `income`이 더 높은 쪽 승. 그래도 같으면 무승부. (체력이 0 이하로 동시에 떨어져도 같은 규칙으로 비교한다.)

## 3. 사건 카드 (선택, `events: true`)

매 라운드 시작에 시드 난수로 5종 중 균등하게 1장(전 라운드와 같아도 됨). 양쪽에 대칭으로 적용한다.

| id | 효과 |
|---|---|
| `none` | 없음 |
| `windfall` | 이번 라운드 양쪽 유효 소득 +1 |
| `tax` | 이번 라운드 양쪽 유효 소득 −1 (최소 1) |
| `noreflect` | 이번 라운드 반사율 0 |
| `wall` | 이번 라운드 양쪽 방어 값에 +2 (실제 `d` 값과 무관하게 방어 판정에서) |

`events: false`이면 항상 `none`이고 난수를 쓰지 않는다. 유효 소득 `E` = 현재 `income` + (windfall) − (tax), 최소 1.

## 4. 엔진 계약 (`triad/js/engine.js`)

UMD: 브라우저 전역 `TriadEngine`, Node에서는 `module.exports`. 시드 난수는 mulberry32.

```js
const game = new TriadEngine.TriadGame({ seed, events=false, eventSequence=null, hp=16, income=5, rounds=10, reflect=0.75, investCost=4 });
// eventSequence: 테스트용. 사건 id 배열이면 난수 대신 이 순서로(라운드 1부터, 모자라면 'none') 사건을 정한다. events:true일 때만 의미.
game.round        // 지금 진행할 라운드 번호(1부터). 종료 후엔 마지막으로 해결한 번호.
game.event        // 이번 라운드 사건 id ('none' 포함)
game.players      // [{hp, income, carry}, {hp, income, carry}]
game.history      // 해결된 라운드 배열: [{round, event, allocs:[{a,d,i},{a,d,i}], damage:[d0,d1], gain:[g0,g1]}]
game.effectiveIncome(p)           // 이번 라운드 p의 유효 소득 E
game.legalAllocation(p, alloc)    // 합법이면 true
game.playRound([alloc0, alloc1])  // 두 배분을 동시에 해결. 불법이면 {success:false, error}를 반환하고 상태 불변.
                                  // 성공: {success:true, damage:[..], reflected:[..], gain:[..], over:boolean}
                                  // damage[k] = 이번 라운드 플레이어 k가 입은 총 피해(막히지 않은 공격 + 반사), reflected[k] = 그중 반사로 입은 몫
game.isOver, game.winner          // winner: 0 | 1 | null(무승부)
game.clone()                      // 깊은 복사(난수 진행 상태 포함)
game.getStateSnapshot()
```

결정적 재현: 같은 `seed`와 같은 배분 수열이면 같은 결과.

## 5. 전략 AI 계약 (`triad/js/ai.js`)

UMD: 전역 `TriadAI`. `TriadAI.chooseAllocation(game, playerIdx, personaId, rng, options)` → `{a,d,i}` (항상 합법). `TriadAI.PERSONAS` 노출. `options.noise`(기본 0.1)는 "이번 라운드를 합법 배분 중 균등 무작위로 두는 확률"이다. `options.noise = 0`이면 결정적이다.

`E`는 유효 소득, `clamp(a, d)`는 `a = round(a)`를 `[0, E]`로 자르고 `d = round(d)`를 `[0, E−a]`로 자른 뒤 `i = E−a−d`로 하는 함수다(`Math.round`).

| id | 배분 |
|---|---|
| `random` | 합법 배분을 균등 무작위(측정 기준선) |
| `rush` | `clamp(0.9E, 0)` — 공격 위주 |
| `boom` | 라운드 ≤ 4: `clamp(0, 0)`(전부 투자). 그 이후: `clamp(E, 0)`(전부 공격) |
| `turtle` | `clamp(0.25E, 0.75E)` |
| `reader` | 첫 라운드는 `clamp(E/3, E/3)`. 이후 상대의 **직전 라운드** 배분 `o`를 보고: `o.a ≥ o.d and o.a ≥ o.i`이면 `clamp(0, 0.8E)`(방어). 아니고 `o.i ≥ o.a and o.i ≥ o.d`이면 `clamp(0.85E, 0)`(공격). 그 외(방어 위주)이면 `clamp(0, 0)`(투자) |

`mixed`(`clamp(E/3, E/3)`)는 설계 시뮬레이션에서만 쓰고 측정 대상이 아니다.

## 6. 어댑터 계약 (`lab/adapters/triad.mjs`, `lab/adapters/triad-events.mjs`)

두 파일은 `events` 값만 다르다. `docs/spec/othello-ai-lab-spec.md` §4 계약을 따른다: `id`('triad' / 'triad-events'), `seats:[2]`, `defaultSeats:2`, `personas:['rush','boom','turtle','reader']`, `randomPersona:'random'`, `baselinePersonas:[]`, `anchorPersonas:[]`, `runGame({seed, seatPersonas, pivot})` → `{winners, scores(최종 hp), decisions(라운드 수), midRank}`. 결정 번호는 **라운드 번호**(1부터)이며 `pivot.atDecision` 라운드부터 해당 좌석이 `toPersona`로 전환한다. `midRank`는 5라운드 종료 시점의 hp 순위(0=선두, 동률 같은 순위). 좌석 0이 먼저라는 이점은 없다(동시 선택).

## 7. 합격 기준 (Definition of Done)

1. `node tests/triad-sim-eval.mjs`: 규칙 픽스처 전부 통과 + 1,000판 불변식 실패 0(사건 끔/켬 각각).
2. `node tests/triad-ai-selftest.mjs`: 모든 성향이 합법 배분만 반환, 결정성(`noise=0`), 설계 시뮬레이션 행렬 재현(`noise=0`, 사건 끔에서 위 표의 결정적 승패와 일치), 어댑터 스모크(재현성·완주·피벗).
3. AI Lab 측정(`node lab/run.mjs --game triad --games 1000`): 두 개의 서로 다른 시드로 각각 측정해 아래를 보고한다. **합격은 두 시드 모두에서 성립해야 한다.**
   - **의도한 순환**: rush>boom, boom>turtle, turtle>rush 세 변 모두 승률의 95% 신뢰구간 하한이 0.5 초과.
   - **지배 전략 없음**: dominance ≤ 1.6 (lab 지표, CI 걸치면 판정 보류).
   - **운 대비 실력**: randomRel ≤ 0.5.
   - **회복력**: 정규화 recovery와 CI를 보고(합격 기준은 lab 설정을 따름, 판정 보류 허용).
   - 사건 모드(`triad-events`)에서도 같은 항목을 측정하고 사건 끔과 비교한다.
4. 측정 결과 문서 `docs/lab/triad-report-<날짜>.md`: 수치, CI, 의도한 설계와의 대조, 실패 시 원인 분석(게임 설계 vs 측정 도구).
5. 기존 8개 게임 eval과 `tests/lab-selftest.mjs`는 그대로 통과한다. 기존 게임 코드는 수정하지 않는다.
6. 푸시·배포는 사용자 승인 뒤에만 한다.

## 8. 범위 밖

웹 UI(→ 2026-12-03 사용자 요청으로 **시연용 화면 `triad/index.html`을 추가**함. 허브 등록·배포는 여전히 범위 밖), 허브 등록·배포, 기존 게임 수정, 강화학습·신경망 학습, 3인 이상.
