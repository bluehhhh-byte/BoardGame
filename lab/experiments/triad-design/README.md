# Triad 설계 단계 시뮬레이션

`docs/spec/triad-spec.md` §1의 근거. 스크립트 전략(결정적)끼리의 승패로 순환(rush>boom>turtle>rush)이 성립하는 매개변수 구간을 찾는다.

- `sim2.mjs`: 규칙 프로토타입 + 전략 5개(rush, boom, turtle, mixed, reader). 직접 실행하면 기본값 행렬과 격자(720개) 요약.
- `sens.mjs`: 한 매개변수씩 바꿔 순환 유지 여부 확인.
- `center.mjs`: 6개 축의 이웃에서 순환이 가장 오래 유지되는 중심값 탐색(결과: reflect 0.75, investCost 4, hp 16, income 5, rounds 10).

주의: `sim2.mjs`의 기본값(`hp 20, inc 4, reflect 0.5, investCost 3`)은 처음 직관의 값이며 구간 경계 근처다. 확정 값은 스펙을 따른다.
