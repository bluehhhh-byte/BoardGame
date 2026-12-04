# #19 모자이크 광장 (Mosaic Plaza) — 규칙·엔진 설계서

> 독자 게임. "카드에 그려진 칸에 돌을 놓아 다섯 줄을 만든다" 계열이지만 8×8 광장·무늬 30종(색 5 × 숫자 6)·
> **중앙 보석 4칸(지나는 무늬는 2점)**·3점 승리·쓸모없는 카드 바꾸기·2인(나 vs AI)과 테마는 새로 설계했다.

## 테마
햇살 드는 지중해 광장에 모자이크 타일을 까는 두 장인. 카드에 그려진 무늬 자리에 내 색 돌(타일)을 놓아 **다섯 줄 무늬**를 완성한다.

## 구성
- 광장 8×8(칸 번호 i = r*8 + c). 네 모서리(0, 7, 56, 63)는 **분수**: 돌을 놓을 수 없고, 두 사람 모두의 돌로 친다.
- 나머지 60칸에 무늬 30종(색 0~4 × 숫자 1~6, 무늬 번호 d = 색*6 + (숫자−1))이 **두 칸씩** 그려져 있다(배치는 고정).
- **중앙 보석** 4칸: 27, 28, 35, 36.
- 카드 68장: 무늬 카드 30종 × 2장(60) + **바람**(번호 30) 4장 + **균열**(번호 31) 4장. 손패 6장.

## 차례
1. (선택, 차례에 한 번) **바꾸기**: 지금 쓸 곳이 없는 카드(무늬의 두 칸이 다 찼거나, 균열인데 없앨 돌이 없음) 1장을 버리고 1장 뽑는다. 덱이 비었으면 못 한다. 바꾼 뒤에도 차례는 계속된다.
2. 카드 1장을 낸다(버림 더미로).
   - **무늬 카드**: 그 무늬가 그려진 두 칸 중 빈 칸 하나에 내 돌.
   - **바람**: 분수가 아닌 아무 빈 칸에 내 돌.
   - **균열**: 상대 돌 하나를 없앤다. 단 완성된 무늬에 들어간 돌은 **잠겨** 있어 못 없앤다.
3. 덱에서 1장 뽑고(덱이 비었으면 안 뽑음) 상대 차례.
4. 낼 수 있는 카드가 하나도 없고 바꾸기도 못 하면 **쉼**(카드 그대로, 뽑기 없음).

## 무늬(다섯 줄)
- 가로·세로·대각선으로 **연속 5칸**이 모두 내 돌 또는 분수면 무늬 완성. 그 5칸의 내 돌은 잠긴다.
- 새 무늬는 내 기존 무늬 각각과 **최대 1칸**만 겹칠 수 있다(그래서 9칸 줄이면 무늬 2개).
- 무늬 점수: 보석 칸을 하나라도 포함하면 **2점**, 아니면 **1점**.
- **3점** 이상이 되면 즉시 승리.

## 게임 끝
- 3점 도달 → 그 사람 승리.
- 차례가 된 사람의 손이 비었거나, 두 사람이 연달아 쉬면 끝: 점수 높은 쪽 → 판 위 돌이 많은 쪽 → 무승부.

## 엔진 API (UMD: 전역 `PlazaEngine`)
```js
const { PlazaGame, SIZE, DESIGNS, WILD, CRACK, CORNERS, GEMS, BOARD, POS, TARGET, HAND } = PlazaEngine;
// SIZE=8, DESIGNS=30, WILD=30, CRACK=31, CORNERS=[0,7,56,63], GEMS=[27,28,35,36], TARGET=3, HAND=6
// BOARD[i] = 무늬 번호(0..29) 또는 −1(분수). POS[d] = [작은 칸, 큰 칸]
const g = new PlazaGame({ seed });
g.cells        // 64칸: null(빈칸·분수) | 0 | 1
g.hands[p]     // 카드 번호 오름차순
g.deck; g.discard
g.current; g.turn; g.swapped /* 이번 차례 바꾸기 했는지 */; g.passes /* 연속 쉼 수 */
g.patterns[p]  // [[5칸 번호(오름차순)], ...]
g.score        // [점, 점]
g.isOver; g.winner /* 0 | 1 | null(무승부) */
g.isLocked(i)  // 완성 무늬에 든 돌인지
g.legalMoves() // {type:'place', card, cell} | {type:'remove', card:31, cell} | {type:'swap', card} | {type:'pass'}
g.play(move)   // 불법이면 throw(상태 그대로). 이벤트 배열
g.clone()
```

## 엔진 세부 규칙 (테스트 기준)
- RNG mulberry32(`_rand`, 상태 `_rngState`), `_shuffle`은 복사본을 뒤에서부터 섞는다(j = n−1 → 1, k = floor(rand·(j+1))).
- **판 배치(고정)**: 별도 RNG 상태 1919로 `[0..29, 0..29]`(60개: 0,1,…,29,0,1,…,29)를 같은 방식으로 섞고, 분수가 아닌 칸에 칸 번호 순서대로 채운다.
- 생성자: deck = _shuffle(카드 68장 [0..29 각 2장(0,0,1,1,…,29,29 순), 30×4, 31×4]); hands[0] = pop ×6, hands[1] = pop ×6, 각자 오름차순.
  cells 전부 null, discard [], current 0, turn 0, swapped false, passes 0, patterns [[],[]], score [0,0], isOver false, winner null.
- legalMoves (isOver면 []): 손의 **서로 다른** 카드 값마다(오름차순)
  - d < 30: POS[d]의 빈 칸마다 place.
  - 30: 분수가 아닌 빈 칸마다(칸 번호 순) place.
  - 31: 상대 돌이 있고 잠기지 않은 칸마다 remove.
  - 그 카드의 place/remove가 하나도 없고, !swapped, deck.length > 0 → {type:'swap', card}.
  - 위가 전부 하나도 없으면 [{type:'pass'}].
- play:
  - place: 이벤트 `{type:'place', player, card, cell}`. 손에서 그 카드 1장 제거, discard에 push, cells[cell] = p, passes = 0.
    무늬 검사 → 새 무늬마다 `{type:'pattern', player, cells:[5칸], gem:bool, points}`; score 갱신. score ≥ 3이면 isOver, winner = p, `{type:'gameOver', winner, score}` 하고 반환(뽑기 없음).
    그 밖엔 차례 마치기(아래).
  - remove: `{type:'remove', player, cell, victim}`. 카드 버림, cells[cell] = null, passes = 0, 차례 마치기.
  - swap: `{type:'swap', player, card}`. 카드 버림, deck.pop()을 손에 넣고 정렬, swapped = true. 차례 그대로.
  - pass: `{type:'pass', player}`. passes++, 차례 마치기(뽑기 없음).
- 차례 마치기: (pass가 아니면) 덱이 있으면 1장 뽑아 정렬, `{type:'draw', player, n:1}`. turn++, swapped = false, current = 1 − current.
  그 뒤 끝 검사: passes ≥ 2 이거나 hands[current]가 비었으면 isOver, winner = 점수 비교 → 돌 수 비교 → null. `{type:'gameOver', winner, score}`.
- 무늬 검사(놓은 칸 x 기준): 방향 (0,1),(1,0),(1,1),(1,−1) 순서로, x를 포함하는 길이 5 창(시작 오프셋 −4 → 0 순서, 즉 시작칸이 앞쪽인 것부터)마다
  5칸 모두 판 안, 각 칸이 cells === p 이거나 분수, 그리고 기존 무늬(이번에 추가된 것 포함) 각각과 겹침 ≤ 1이면 무늬로 추가.
  무늬 칸 배열은 오름차순 정렬, gem = 보석 칸 포함 여부, points = gem ? 2 : 1.
- isLocked(i): cells[i]가 p이고 patterns[p] 중 하나가 i를 포함.

## 화면 (360×740)
헤더 → 상대 줄(이름, 손 장수, 점수) → 8×8 광장(무늬 칸: 색 바탕 + 숫자, 보석 테두리, 분수 아이콘, 돌, 잠긴 돌 표시)
→ 상태줄 → 내 손패 6장(무늬 카드/바람/균열) → 바꾸기 버튼.
카드를 고르면 둘 수 있는 칸이 빛나고, 칸을 누르면 놓는다. 마지막 수 강조, 완성 무늬 선 표시.

## AI 계약 (agy)
`PlazaAI.choose(game, rng, weights)` — 상대 손패·덱 내용을 보지 않는다. `DEFAULT_WEIGHTS`, `FEATURES`. 기준: 무작위 상대에게 90% 이상 승리.

## 튜토리얼(필수)
정해 둔 판: ① 카드 = 두 칸 ② 분수 ③ 다섯 줄 무늬 ④ 보석 2점 ⑤ 바람·균열 ⑥ 바꾸기 ⑦ 3점 승리.
