# #21 가로등 골목 (Gaslight Lane) — 규칙·엔진 설계서

> 독자 게임. "내 색 길에만 건물을 세우고, 가로등 곁의 건물과 가장 큰 건물 덩어리로 점수를 낸다" 계열이지만
> 6×6 점대칭 골목·건물 조각 9개·가로등 2개씩(누구 건물이든 밝힘)·연속 쉼으로 끝·2인(나 vs AI)과 테마는 새로 설계했다.

## 테마
해 질 녘 옛 도시의 골목. 두 건축가가 저마다의 색 포석 길에 집을 짓고, 가로등을 세워 밤거리를 밝힌다.

## 구성
- 골목 6×6(칸 i = r·6 + c). 포석 색: 0 = 나(주황), 1 = AI(파랑), 2 = 회색(공용). 각 색 12칸.
- 건물 조각 9개씩(같은 세트):
  | 번호 | 모양 | 칸 |
  |---|---|---|
  | 0 | 한 칸 | (0,0) |
  | 1 | 두 칸 | (0,0)(0,1) |
  | 2 | 일자 3 | (0,0)(0,1)(0,2) |
  | 3 | ㄱ 3 | (0,0)(1,0)(1,1) |
  | 4 | 일자 4 | (0,0)(0,1)(0,2)(0,3) |
  | 5 | L 4 | (0,0)(1,0)(2,0)(2,1) |
  | 6 | T 4 | (0,0)(0,1)(0,2)(1,1) |
  | 7 | S 4 | (0,1)(0,2)(1,0)(1,1) |
  | 8 | 네모 4 | (0,0)(0,1)(1,0)(1,1) |
- 가로등 2개씩.

## 차례 (나부터 번갈아)
다음 중 하나:
1. **건물**: 남은 조각 하나를 돌리거나 뒤집어 빈 칸에 놓는다. 덮는 칸은 모두 **내 색 또는 회색**이어야 한다.
2. **가로등**: 아무 빈 칸(색 상관없음)에 가로등을 세운다.
3. **쉼**.
두 사람이 **연달아 쉬면** 게임 끝.

## 점수
- **덩어리**: 내 건물 칸 중 상하좌우로 이어진 가장 큰 덩어리의 칸 수.
- **불빛**: 가로등과 상하좌우로 맞닿은 칸이 하나라도 있는 내 건물 조각마다 그 조각의 칸 수(가로등은 누구 것이든).
- 합계 = 덩어리 + 불빛. 높은 쪽 승리, 같으면 남은 조각 칸 수가 적은 쪽, 그래도 같으면 **후공(좌석 1) 승리**(선공 우위 보정: AI끼리 400판에서 무승부 35%·승부판 선공 71.5%였음).

## 엔진 API (UMD: 전역 `GaslightEngine`)
```js
const { GaslightGame, SIZE, PIECES, ORIS, LAMPS } = GaslightEngine; // SIZE=6, LAMPS=2
// PIECES[k] = [[r,c],...] (위 표), ORIS[k] = 그 조각의 서로 다른 방향들(각각 정규화된 칸 배열)
const g = new GaslightGame({ seed });
g.colors       // 36칸: 0 | 1 | 2
g.own          // 36칸: null | 0 | 1 (건물 주인) | 'L' (가로등)
g.pid          // 36칸: 건물 조각 번호 | -1
g.used[p]      // 9개 boolean
g.lamps        // [남은 가로등, 남은 가로등]
g.current; g.turn; g.passes; g.isOver; g.winner /* 0|1 */
g.detail(p)    // { group, light, total }
g.scores()     // [total0, total1]
g.legalMoves() // {type:'piece', piece, ori, at} | {type:'lamp', cell} | {type:'pass'}
g.play(move)   // 불법이면 throw(상태 그대로). 이벤트 배열
g.clone()
```

## 엔진 세부 규칙 (테스트 기준)
- RNG mulberry32(`_rand`, 상태 `_rngState`), `_shuffle` 복사본을 뒤에서부터(j = n−1 → 1, k = floor(rand·(j+1))).
- **골목 색**: bag = _shuffle([0×6, 1×6, 2×6] = 0,0,0,0,0,0,1,…,1,2,…,2). i = 0..17: colors[i] = bag[i], colors[35 − i] = (bag[i] === 2 ? 2 : 1 − bag[i]).
- 생성자 나머지: own 36×null, pid 36×−1, used [9×false, 9×false], lamps [2,2], current 0, turn 0, passes 0, isOver false, winner null.
- **ORIS**: 조각마다 flip ∈ [false, true] 순서, 그 안에서 rot = 0..3 순서로: 각 칸 (r,c)에 flip이면 c → −c, 그다음 rot번 (r,c) → (c, −r).
  정규화(최소 r, 최소 c를 0으로) 후 칸을 (r, c) 오름차순 정렬. 같은 모양(정렬된 칸 문자열)이 이미 있으면 버림.
- **piece 수** {piece, ori, at}: r0 = floor(at/6), c0 = at%6, 칸 = ORIS[piece][ori]의 (r0+r, c0+c). 모두 판 안, own === null, colors ∈ {current, 2}, used[current][piece] === false.
- legalMoves (isOver면 []): piece 0→8(안 쓴 것), ori 0→, at 0→35 순서의 합법 piece 수 → (lamps[current] > 0 이면) 빈 칸 0→35 마다 lamp → 마지막에 항상 {type:'pass'}.
- play:
  - piece: 칸마다 own = p, pid = piece; used 표시; passes = 0. 이벤트 `{type:'piece', player, piece, cells:[칸 오름차순]}`.
  - lamp: own[cell] = 'L'; lamps[p]−−; passes = 0. `{type:'lamp', player, cell}`.
  - pass: passes++. `{type:'pass', player}`.
  - 그다음 turn++, current = 1 − p. passes ≥ 2 이면 isOver, winner = 점수 → 남은 조각 칸 수(적은 쪽) → 1(후공), `{type:'gameOver', winner, scores}`.
- detail(p): group = own === p 인 칸들의 상하좌우 연결 요소 중 최대 크기(없으면 0).
  light = 조각 k(used[p][k])마다, own === p && pid === k 인 칸 중 하나라도 상하좌우 이웃이 'L'이면 PIECES[k].length 더함.
  total = group + light.

## 화면 (360×740)
헤더 → 상대 줄(이름, 점수, 남은 가로등) → 6×6 골목(포석 색, 건물: 주인 색 지붕 + 조각 경계, 가로등, 불빛 받는 건물은 창문에 불) → 상태줄
→ 내 조각 9개(작은 모양 그림, 쓴 것은 흐리게) + 가로등 버튼 → 돌리기·뒤집기·쉬기 버튼. 조각을 고르면 놓을 수 있는 자리 미리보기.

## AI 계약 (agy)
`GaslightAI.choose(game, rng, weights)`. 완전 정보. 기준: 무작위에 90% 이상 승리.

## 튜토리얼(필수)
① 포석 색(내 색·회색만) ② 조각 고르기·돌리기·놓기 ③ 덩어리 점수 ④ 가로등과 불빛 ⑤ 상대 가로등도 내 건물을 밝힘 ⑥ 쉼과 끝.
