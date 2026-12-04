# #20 사막 대상 (Dune Caravan) — 규칙·엔진 설계서

> 독자 게임. "가장자리 칸에 일꾼을 놓고, 내 일꾼의 가로·세로가 만나는 가운데 카드를 얻는다" 계열이지만
> 행동 12칸 구성·**모래폭풍**(한 바퀴 = 12라운드)·교역 카드 40장(오아시스 마을 5곳)·세트 점수·2인(나 vs AI)과 테마는 새로 설계했다.

## 테마
사막을 건너는 두 대상(隊商) 우두머리. 오아시스 시장 가장자리 길목에 낙타 대상을 보내 물품을 모으고, 가운데 교역 카드를 사서 다섯 마을과 연을 맺는다.

## 구성
- 5×5 판. 가장자리 중 모서리 4칸은 장식(못 씀). 나머지 **행동 칸 12개**(A0~A11, 시계 방향):
  | 칸 | 위치(행,열) | 행동 |
  |---|---|---|
  | A0 | (0,1) | 대추 2 |
  | A1 | (0,2) | 소금 1 |
  | A2 | (0,3) | 향료 1 |
  | A3 | (1,4) | 금 1 |
  | A4 | (2,4) | 대추 1 + 소금 1 |
  | A5 | (3,4) | **짓기**: 손 카드 1장을 값을 내고 내 앞에 놓기(안 해도 됨) |
  | A6 | (4,3) | 향료 1 + 대추 1 |
  | A7 | (4,2) | 소금 1 + 향료 1 |
  | A8 | (4,1) | **뽑기**: 덱 맨 위 카드를 손으로(손 3장이면 못 받음) |
  | A9 | (3,0) | 향료 2 |
  | A10 | (2,0) | 금 1 |
  | A11 | (1,0) | **짓기** |
- 가운데 3×3 = 교역 카드 9장(얼굴 위로). 가운데 칸 번호 ci = (행−1)·3 + (열−1).
- 물품: 대추·소금·향료, 그리고 **금**(아무 물품 대신 낼 수 있음). 시작 물품 각자 대추 1·소금 1·향료 1·금 1.
- 교역 카드 40장 = 마을 5곳(0 야자, 1 소금광, 2 향신, 3 별빛, 4 샘) × 8장. 카드 i = 마을 t·8 + k:
  값 개수 n = [2,2,3,3,3,4,4,5][k], 점수 = [1,1,2,2,2,3,3,4][k],
  물품 구성: off = (t + k) % 3, j = 0..n−1마다 물품 (off + j) % 3 을 1개씩(0 대추, 1 소금, 2 향료).
- 손 카드는 최대 3장. 내 앞에 지은 카드는 최대 10장.

## 라운드 (12라운드)
1. **모래폭풍**은 라운드 r(0부터)에 칸 A[r % 12]를 막는다. 선 플레이어 = r % 2.
2. **배치**: 선부터 번갈아 대상 1개씩, 각자 3개. 놓을 수 있는 칸: 비어 있고, 폭풍 칸이 아니고, **맞은편 칸**에 상대 대상이 없을 것
   (맞은편: 위 열 c ↔ 아래 열 c, 왼쪽 행 r ↔ 오른쪽 행 r. 내 대상끼리는 마주 봐도 됨). 놓을 곳이 없으면 그 대상은 건너뜀.
3. **해결**: 선 플레이어 먼저 전부, 그다음 상대.
   - 내 대상이 있는 행동 칸을 A0 → A11 순서로 실행.
   - 그다음 **교차**: 위/아래 줄의 내 대상 열 c와 왼/오른쪽 줄의 내 대상 행 r이 만나는 가운데 칸 (r,c)마다(ci 순서) 그 카드를
     **사기**(값을 내고 내 앞에) / **찜하기**(손으로, 손 3장 미만) / **넘기기** 중 하나.
4. 빈 가운데 칸을 덱에서 채운다(ci 순서). 대상 회수.
5. 12라운드가 끝났거나 누군가 지은 카드가 10장이면 게임 끝.

## 점수
지은 카드 점수 합 + **4 × 세트 수**(다섯 마을을 한 장씩 모은 묶음 수 = 마을별 장수의 최솟값) + **금 2개당 1점**.
높은 쪽 승리, 같으면 지은 카드 수가 많은 쪽, 그래도 같으면 무승부.

## 엔진 API (UMD: 전역 `DuneEngine`)
```js
const { DuneGame, CARDS, CELL, OPP, ACTIONS, ROUNDS, HAND_MAX, TABLE_MAX } = DuneEngine;
// CARDS[i] = { id, tribe, cost:[대추,소금,향료], pts }, CELL[a] = [행,열], OPP[a] = 맞은편 칸, ROUNDS=12, HAND_MAX=3, TABLE_MAX=10
// ACTIONS[a] = { gain:[대추,소금,향료,금] } | { build:true } | { draw:true }
const g = new DuneGame({ seed });
g.deck; g.center /* 9칸: 카드 id | null */; g.hands[p]; g.table[p] /* 지은 카드 id */; g.goods[p] /* [대추,소금,향료,금] */
g.caravans /* 12칸: null | 0 | 1 */; g.storm; g.round; g.start; g.current; g.placed /* [n,n] */
g.phase        // 'place' | 'build' | 'claim' | 'over'
g.pending      // 결정 대기: { p, kind:'build', a } | { p, kind:'claim', ci } | null
g.isOver; g.winner /* 0|1|null */; g.scores() /* [점,점] */
g.canAfford(p, id); g.claims(p) /* p가 교차로 얻는 ci 목록 */
g.legalMoves() // place: {type:'place', a} | {type:'skip'};  build: {type:'build', card:id|null};  claim: {type:'claim', act:'buy'|'hold'|'skip'}
g.play(move)   // 불법이면 throw(상태 그대로). 이벤트 배열
g.clone()
```

## 엔진 세부 규칙 (테스트 기준)
- RNG mulberry32(`_rand`, 상태 `_rngState`), `_shuffle` 복사본을 뒤에서부터(j = n−1 → 1, k = floor(rand·(j+1))).
- 생성자: deck = _shuffle([0..39]); center[ci] = deck.pop() (ci 0→8); hands [[],[]]; table [[],[]]; goods [[1,1,1,1],[1,1,1,1]];
  caravans 12×null; storm 0; round 0; start 0; current 0; placed [0,0]; phase 'place'; pending null; isOver false; winner null.
- OPP = [8,7,6,11,10,9,2,1,0,5,4,3]. 열 칸: A0,A1,A2 → 열 1,2,3 / A8,A7,A6 → 열 1,2,3. 행 칸: A3,A4,A5 → 행 1,2,3 / A11,A10,A9 → 행 1,2,3.
- 배치 합법: caravans[a] === null && a !== storm && caravans[OPP[a]] !== 1−current. 없으면 [{type:'skip'}].
  place: 이벤트 `{type:'place', player, a}`; skip: `{type:'skip', player}`. 둘 다 placed[current]++.
  다음 사람: 상대 placed < 3 이면 상대, 아니면 (내 placed < 3 이면) 나. 둘 다 3이면 해결 시작.
- 해결 큐: [선, 후] 각 p에 대해 (A0..A11 중 caravans[a] === p 인 a 마다 {p, a}) 다음 (claims(p)의 ci 마다 {p, ci}).
  큐를 앞에서부터 처리:
  - gain: goods 더함, `{type:'gain', player, a, gain:[4]}`.
  - draw: 덱 있고 손 < 3 이면 deck.pop()을 손에, `{type:'draw', player, a, card}`; 아니면 `{type:'draw', player, a, card:null}`.
  - build: 손에 값을 낼 수 있는 카드가 있고 table < 10 이면 멈추고 phase 'build', current = p, pending = {p, kind:'build', a}. 없으면 그냥 넘어감.
  - claim: center[ci]가 있으면 멈추고 phase 'claim', current = p, pending = {p, kind:'claim', ci}. 없으면 넘어감.
- build 수: card = 손의 값 낼 수 있는 카드 id(손 순서) 또는 null. 지으면 지불(아래) 후 손에서 빼서 table에 push, `{type:'build', player, card}`.
- claim 수: buy(canAfford && table < 10) → 지불, table에 push, center[ci] = null, `{type:'buy', player, ci, card}`;
  hold(손 < 3) → 손에 push, center[ci] = null, `{type:'hold', player, ci, card}`; skip → `{type:'pass', player, ci}`.
- 지불: 물품 k(0..2)마다 쓸 수 = min(goods[k], cost[k]), 모자란 만큼 금에서. canAfford = Σ max(0, cost[k] − goods[k]) ≤ goods[3].
- 큐가 비면 라운드 끝: center 빈 칸을 ci 순서로 deck.pop()으로 채움(덱 없으면 null), caravans 비움, `{type:'roundEnd', round}`.
  round++. round === 12 이거나 table 중 하나가 10장 이상이면 isOver, phase 'over', winner 결정, `{type:'gameOver', winner, scores}`.
  아니면 storm = round % 12, start = round % 2, current = start, placed [0,0], phase 'place'.
- claims(p): 열 집합 C = {열 | p의 대상이 그 열 칸(A0~A2, A6~A8)에 있음}, 행 집합 R 마찬가지. (r,c) ∈ R×C 마다 ci = (r−1)·3 + (c−1), 오름차순.
- scores(): 각 p: Σ CARDS[id].pts (table) + 4·min(마을별 장수) + floor(금/2).
- winner: 점수 → table 장수 → null.

## 화면 (360×740)
헤더 → 상대 줄(이름, 물품, 지은 카드 수, 손 장수) → 5×5 판(가장자리 행동 칸: 아이콘 + 짧은 글, 폭풍 표시, 대상 말; 가운데 교역 카드: 마을 색, 값 아이콘, 점수, 교차 예고 표시)
→ 상태줄 → 내 물품·점수 → 내 손 카드 3칸 + 지은 카드 띠 → 결정 버튼(사기/찜하기/넘기기, 짓기 고르기).

## AI 계약 (agy)
`DuneAI.choose(game, rng, weights)` — 상대 손·덱 순서를 보지 않는다. 기준: 무작위에 90% 이상 승리.

## 튜토리얼(필수)
① 행동 칸과 대상 ② 맞은편 금지 ③ 모래폭풍 ④ 교차로 가운데 카드 ⑤ 사기·찜하기 ⑥ 짓기 ⑦ 점수(세트·금).
