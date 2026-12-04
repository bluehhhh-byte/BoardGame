# #17 선인장 선반 (Cactus Shelf) — 규칙·엔진 설계서

> 독자 게임. "모두 동시에 숫자 카드를 내고, 작은 수부터 줄 끝에 오름차순으로 붙이며, 줄이 넘치면 그 줄을 벌점으로 가져간다" 계열이지만
> 카드 1~80·선반 3줄·줄 한도 4장·가시 점수표·**꼬리 잇기(딱 +1로 이으면 진주)**·3라운드 고정 진행과 테마는 새로 설계했다.

## 테마
온실 시장의 선인장 화분 진열대. 나(좌석 0)와 AI 상인 셋(좌석 1~3)이 화분을 선반에 올린다.
선반이 넘치면 그 줄의 화분을 몽땅 떠안는데, 화분마다 **가시**가 있다. 가시가 가장 적은 사람이 이긴다.

## 구성
- 화분 카드 1~80 (80장). 카드마다 가시 수:
  - 11, 22, 33, 44, 66, 77 → **5**, 55 → **7**
  - 그 밖의 10의 배수 → **3**, 그 밖의 5의 배수 → **2**, 나머지 → **1**
- 선반 3줄(ROWS = 3), 한 줄 최대 4장(ROW_MAX = 4). 4명(PLAYERS = 4), 손패 10장(HAND = 10), 3라운드(ROUNDS = 3).

## 라운드
1. 80장을 섞어(덱) 앞에서부터 10장씩 좌석 0,1,2,3에게 나누고(오름차순 정렬), 다음 3장을 선반 0,1,2의 첫 카드로 놓는다. 나머지 37장은 쓰지 않는다.
2. **10번의 차례(트릭)**: 모두 손패에서 1장을 몰래 고른다 → 동시에 공개 → **작은 카드부터** 하나씩 놓는다.
   - 놓을 줄 = 줄 끝 카드가 내 카드보다 **작은 줄 중 끝 카드가 가장 큰 줄**.
   - 그 줄이 이미 **4장**이면: 그 줄 4장을 내 벌점 더미로 가져가고, 내 카드가 새 줄의 첫 카드가 된다.
   - 아니면 줄 끝에 붙인다. 이때 내 카드가 줄 끝 + 1(딱 이어짐)이면 **진주 1개**(끝에 가시 −1).
   - 내 카드가 **모든 줄 끝보다 작으면**: 내가 **아무 줄 하나를 골라** 가져가고, 내 카드가 그 줄의 첫 카드가 된다.
3. 10트릭 뒤 다음 라운드(다시 섞어 나눔). 벌점 더미·진주는 이어진다.

## 끝·점수
3라운드 뒤 끝. **점수 = 벌점 더미 가시 합 − 진주 수**(낮을수록 좋음). 가장 낮은 사람 승리.
같으면 벌점 더미 카드 수가 적은 사람, 그래도 같으면 무승부(winner = null).

## 엔진 API (UMD: 전역 `CactusEngine`)
```js
const { CactusGame, thorns, MAX_CARD, ROWS, ROW_MAX, HAND, ROUNDS, PLAYERS } = CactusEngine;
// MAX_CARD=80, ROWS=3, ROW_MAX=4, HAND=10, ROUNDS=3, PLAYERS=4
const g = new CactusGame({ seed });
g.rows        // [[카드...] ×3]
g.hands[p]    // 오름차순
g.deck        // 이번 라운드에 안 쓰인 37장
g.picks       // [카드|null ×4]  (공개 전에는 다른 사람 것을 보면 안 됨 — AI 계약)
g.piles[p]    // 가져간 카드
g.pearls[p]
g.round       // 0..2
g.trick       // 0..9 (현재 라운드의 트릭)
g.phase       // 'pick' | 'row' | 'over'
g.current     // pick: 아직 안 고른 가장 작은 좌석, row: 줄을 골라야 하는 사람
g.pending     // row 단계에서 놓으려는 카드, 아니면 null
g.isOver; g.winner /* 0..3 | null */
g.legalMoves() // pick: 손패 카드마다 {type:'pick', card} / row: {type:'row', row: 0..2}
g.play(move)   // 불법이면 throw(상태 그대로). 이벤트 배열
g.score(p); g.scores()  // [점수 ×4]
g.clone()
```

## 엔진 세부 규칙 (테스트 기준)
- RNG mulberry32(`_rngState = seed>>>0`), `_shuffle`은 뒤에서부터 Fisher-Yates. 생성자: piles [[]×4], pearls [0×4], round 0 → `_deal()`.
- `_deal()`: `d = _shuffle([1..80])`; hands[p] = d[p*10 .. p*10+9] 오름차순; rows = [[d[40]], [d[41]], [d[42]]]; deck = d.slice(43);
  picks = [null×4]; trick = 0; phase = 'pick'; current = 0; pending = null.
- pick: `{type:'pick', card}` — phase 'pick', 손에 있어야 함. 손에서 빼고 picks[current] = card. 이벤트 `{type:'pick', player}`(카드는 숨김).
  다음 current = picks가 null인 가장 작은 좌석. 모두 골랐으면 이벤트 `{type:'reveal', picks:[...]}` 후 **해결**.
- 해결: 아직 안 놓은 pick을 작은 순서로 처리(`_queue` = 좌석 배열, 카드 오름차순).
  - 줄 찾기: rows 중 끝 < c 인 줄들 중 끝이 가장 큰 줄 r.
  - 없으면: phase = 'row', current = 그 좌석, pending = c 로 멈춘다. 이벤트 `{type:'needRow', player, card}`.
  - rows[r].length === 4: piles[p]에 4장 추가, rows[r] = [c]. 이벤트 `{type:'take', player, row:r, cards, thorns: 가시합}`.
  - 아니면 push. c === 끝+1 이면 pearls[p]++ 이벤트 `{type:'tail', player, row:r}`. 이벤트 `{type:'place', player, card:c, row:r}` (tail보다 먼저).
- row: `{type:'row', row}` — phase 'row'. rows[row] 전부 piles[current]로, rows[row] = [pending]. 이벤트 take(위와 같음) 후 해결 계속.
- 트릭 끝(큐 빔): picks = [null×4], trick++. trick === 10 이면 round++, 이벤트 `{type:'roundEnd', round: 끝난 라운드}`;
  round === 3 이면 phase = 'over', isOver = true, winner 결정, 이벤트 `{type:'gameOver', winner, scores}`; 아니면 `_deal()`.
  아니면 phase = 'pick', current = 0.
- `score(p) = piles[p]의 가시 합 − pearls[p]`.

## 화면 (360×740)
헤더 → AI 상인 3명(이름, 가시 점수, 진주, 고름 표시) → 선반 3줄(카드 4칸 + 넘침 경고) → 상태줄 → 내 점수 줄 → 내 손패 10장(5×2) → 「내기」 버튼.
카드: 큰 숫자 + 가시 아이콘 개수(1·2·3·5·7). 줄 고르기 단계: 선반 줄을 눌러 고름.

## AI 계약 (agy)
`CactusAI.choose(game, rng, weights)` — pick 단계에서는 **game.picks의 다른 좌석 값을 보면 안 된다**(자기 손·선반·벌점·진주·지나간 카드만).
`DEFAULT_WEIGHTS`, `FEATURES`. 기본 AI 3명 + 랜덤 1명 판에서 랜덤의 승률이 낮아야 함(아래 테스트 기준).

## 튜토리얼(필수)
정해 둔 판: ① 동시에 고르기 ② 작은 수부터, 가장 가까운 줄 끝에 ③ 딱 +1 = 진주 ④ 5번째 카드 = 줄을 떠안음 ⑤ 너무 작은 카드 = 줄 고르기 ⑥ 점수.
