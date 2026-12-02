p = 'docs/spec/othello-ai-lab-spec.md'
L = open(p, encoding='utf8').read().split('\n')
# 줄 번호(1기반) 76~100 = §5 본문 교체, 61행 뒤에 필드 추가, 72행 뒤에 설명 추가
sec5 = """## 5. 지표 정의 (`lab/core/metrics.mjs`)

기호: N = 좌석 수, P = `random`과 `baselinePersonas`를 뺀 성향(휴리스틱) 집합, P_core = P에서 `anchorPersonas`까지 뺀 집합.
한 판마다 P에서 N개를 중복 없이 뽑는다(P가 N보다 작으면 그때만 중복 허용). 좌석 배정은 균형 순환이다: 2인 게임은 성향 순서쌍(흑/백)을 전수 순환해 성향별 좌석 비율을 같게 하고, 3인 이상은 P 순서로 정렬한 부분집합을 `i % N`만큼 회전한다.
`fieldRate(p)` = p가 참가한 판에서의 승점 비율(공동 승자는 균등 분할). 기대값은 1/N. `rel(p) = fieldRate(p) × N`.

**판정은 3값이다: `pass | fail | inconclusive`.** 점추정치가 아니라 95% CI와 임계값의 위치로 정한다. CI 전체가 기준을 만족하면 pass, 전체가 위반하면 fail, 임계값을 걸치면 inconclusive(판정 보류). 하나라도 fail이면 전체 `불합격`, fail 없이 inconclusive가 있으면 `판정 보류`, 전부 pass면 `합격`. dominance·weakest·viableCount는 max/min 선택 편향(승자의 저주)이 있어 판(record) 단위 부트스트랩(성향별 판 재표집 후 max/min을 다시 계산)으로 CI를 낸다.

**A. 전략 다양성** (P_core 기준; 앵커는 판에는 앉지만 아래 계산에서 빠지고 별도 표로 보고한다)
- `dominance = max rel(p)` — 합격: ≤ 1.6
- `weakest = min rel(p)` — 합격: ≥ 0.4
- `viableCount` = rel ≥ 0.6인 성향 수 — 합격: ≥ 3 (2인 게임은 ≥ 2)
- `entropy` = 승점 분포의 정규화 엔트로피 — **정보용**(합격 기준 아님): 한두 성향에 쏠려도 0.9를 넘어 변별력이 없다.
- `matchupMatrix[a][b]` = a·b가 같은 판에 앉아 **승부가 갈린 판만** 분모로 쓴 a의 승률(+표본 수 n). 승자 집합에 한쪽만 있으면 그쪽이 승, 둘 다 승이거나 둘 다 패면 `scores`(높을수록 좋음)로 가르고, 점수가 같거나 없으면 그 판은 제외한다.
- `cycles` = 각 변이 0.5를 CI로 벗어난(Wilson 하한 > 0.5) 비순환 삼각(A>B>C>A)의 목록. 변마다 승률과 표본 수를 함께 보고한다 — 정보용.
- 해석: 상위·하위 성향의 rel CI가 겹치면 "성향 차별화 부족(구분 불가)". 직접 대결(top vs 다른 성향)이 0.5를 CI로 벗어나지 않으면 "단독 지배 아님, 상위 그룹(a, b)".

**B. 회복력 (중간 전략 전환)**
- 전환 위치 f ∈ {0.25, 0.5, 0.75}: `atDecision = round(f × L)`, L은 사전 50판의 결정 수 중앙값.
- 쌍 (X→Y)는 P(휴리스틱) 안에서 "최저→최고"와 "최저→중간 상위(순위 상위 1/3 지점)" 두 개를 쓴다(X≈Y 쌍을 피하기 위함). 기준선은 쌍에 넣지 않는다.
- 쌍 셀(X 단독, Y 단독, 피벗)의 상대는 baseline과 같은 방식으로 뽑는다: P에서 대상 성향 자신을 뺀 집합에서 중복 없이(모자랄 때만 중복 허용). 같은 인덱스는 같은 시드·상대 배정을 공유한다(공통 난수).
- `recovery(f) = (rate(X→Y@f) − rate(X)) / (rate(Y) − rate(X))` — 0 = 전환 효과 없음, 1 = 처음부터 Y와 같음. 합격: f=0.5에서 ≥ 0.5, f=0.75에서 ≥ 0.25. `|rate(Y) − rate(X)|`가 두 추정치(Wilson) CI 폭의 합보다 작으면 `n/a`로 판정에서 제외하고 이유를 적는다(모든 쌍이 n/a면 판정 보류). 두 쌍 중 사용 가능한 쌍의 최솟값을 판정에 쓴다. CI는 같은 인덱스끼리 짝지은 쌍체 부트스트랩.
- `rawRatio = rate(X→Y@f) / rate(Y)`는 정보용으로만 남긴다. `recovery` 또는 `rawRatio`가 1.05를 넘으면 리포트에 자동 경고를 적는다.
- `lossFromBadStart`: Y 대비 손실(= rate(Y) − rate(X→Y@0.25))과 X 단독 대비 이득(= rate(X→Y@0.25) − rate(X))을 함께 보고한다.
- `comeback` = 중반 최하위였던 좌석이 이긴 비율 — **정보용**(합격 기준 아님). 게임별 중반 점수(돌 수·현금 등)가 형세를 뜻하지 않을 수 있기 때문이다. 최하위가 동률인 판은 제외하고 제외 수를 보고한다. 팀전(티츄)은 같은 팀 좌석이 같은 순위라 동률 판이 제외된다.

**C. 운 대비 실력**
- `randomRel` = 1명의 `random`과 N−1명의 상위 성향이 앉았을 때 random의 `rel` — 합격: ≤ 0.5 (C의 유일한 합격 기준). 어댑터가 `randomNote`를 주면 C절에 그 사실을 적는다(예: 티츄 random은 선언을 하지 않는다).
- `skillGap` = P_core 평균 `rel` − `randomRel` — **정보용**. 균형이 좋을수록 1.0에 가까워지는 구조라 기준으로 쓰면 균형 잡힌 게임이 먼저 떨어진다.
- (기준선이 있으면) `ceilingRel` = 기준선 1명이 P 전체 풀과 앉았을 때 기준선의 `rel`, `ceilingGap` = `ceilingRel` − `dominance` — 정보 지표. 상성 행렬에는 "기준선 대 휴리스틱" 표를 따로 낸다(A의 행렬·cycles에는 넣지 않는다).
- 오델로 같은 무운 게임은 C가 항상 최상으로 나오므로, 오델로의 핵심 지표는 A와 B다.""".split('\n')
L[75:100] = sec5
s = '\n'.join(L)
s = s.replace("  baselinePersonas: ['minimax'],    // (선택, 기본 []) 천장 기준선. random처럼 A·B 성향 집합 P에서 제외된다\n", "  baselinePersonas: ['minimax'],    // (선택, 기본 []) 천장 기준선. random처럼 A·B 성향 집합 P에서 제외된다\n  anchorPersonas: ['greedy'],       // (선택, 기본 []) 의도적으로 약한 난이도 앵커. 판에는 앉지만 weakest·viableCount·dominance에서 제외, 별도 표로 보고\n  randomNote: '...',                // (선택) random 기준선의 특이사항. 리포트 C절에 그대로 적는다\n")
s = s.replace("`personas`에 들어 있어도 러너가 P에서 뺀다.", "`personas`에 들어 있어도 러너가 P에서 뺀다.\n\n`anchorPersonas`: 난이도 설계상 일부러 약하게 만든 성향(오델로의 쉬움 `greedy`)이다. 이들이 weakest 임계값을 깨는 것은 설계 결함이 아니므로 weakest·viableCount·dominance 계산에서 제외하고 별도 표로 보여 준다(상대로는 계속 앉는다).")
s = s.replace("해석 한 줄**(예: \"pumper 지배 — dominance 3.2\")", "해석 한 줄**(데이터로 만든 문장. 예: \"pumper 단독 지배 — dominance 3.2 CI […]\", \"단독 지배 아님, 상위 그룹(a, b)\", \"성향 차별화 부족(구분 불가)\")")
s = s.replace("`run-all.mjs`는 `summary.md`에 8개 게임의 지표를 한 표로 비교한다.", "지표마다 점추정치와 95% CI, 판정(합격/불합격/판정 보류)을 함께 적고 실제로 돌린 판수를 명시한다. `run-all.mjs`는 `summary.md`에 8개 게임의 지표를 한 표로 비교한다.")
open(p, 'w', encoding='utf8').write(s)
print('ok')
