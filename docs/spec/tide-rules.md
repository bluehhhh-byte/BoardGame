# #18 밀물 썰물 (Tide Keepers) — 규칙·엔진 설계서

> 독자 게임(협동). "올라가는 줄 둘·내려가는 줄 둘에 숫자 카드를 이어 놓고, 딱 10 되감기로 숨통을 틔우며 모든 카드를 내려놓는다" 계열이지만
> 카드 2~79·손패 6장·**부탁 표시**(동료에게 줄 하나를 맡겨 달라는 신호)·2인(나 + AI 동료) 고정·별점 평가와 테마는 새로 설계했다.

## 테마
바닷가 등대의 두 파수꾼. 나(좌석 0)와 AI 동료(좌석 1)가 **밀물 둘**(1부터 올라감)과 **썰물 둘**(80부터 내려감)을 함께 다스린다.
파도 카드를 모두 내려놓으면 승리. 남은 카드가 적을수록 좋은 결과.

## 구성
- 파도 카드 2~79 (78장). 줄 4개: 0·1 = 밀물(시작 1, 오름), 2·3 = 썰물(시작 80, 내림).
- 2인 협동, 손패 6장(HAND = 6). 손패는 서로 비공개(AI도 내 손을 보지 않는다).

## 차례
1. 손패에서 카드를 **최소 2장**(덱이 비었으면 최소 1장) 낸다. 원하면 더 낸다.
   - 밀물 줄: 줄 끝보다 **큰** 카드, 또는 줄 끝보다 **딱 10 작은** 카드(되감기).
   - 썰물 줄: 줄 끝보다 **작은** 카드, 또는 줄 끝보다 **딱 10 큰** 카드(되감기).
2. 최소 장수를 냈으면 **차례 끝**. 이때 **부탁 표시**를 줄 하나에 놓거나(옮기거나) 치울 수 있다(동료에게 "이 줄은 내가 곧 이어 쓸게"라는 신호, 규칙 효과 없음).
3. 덱에서 손패를 6장까지 채우고 동료 차례.
4. 최소 장수를 다 내기 전에 더 낼 카드가 없으면 **게임 끝(패배)**. 손에 카드가 없으면(덱도 비어) 그 사람은 건너뛴다.
5. 78장을 모두 내면 **완벽한 승리**.

## 결과
남은 카드 수(덱 + 두 손) = **점수**(낮을수록 좋음). 별점: 0장 ★★★★★, 1~5 ★★★★, 6~10 ★★★, 11~20 ★★, 그 이상 ★.

## 엔진 API (UMD: 전역 `TideEngine`)
```js
const { TideGame, LOW, HIGH, HAND, PILES } = TideEngine; // LOW=2, HIGH=79, HAND=6, PILES=4
const g = new TideGame({ seed });
g.piles        // [줄 끝 숫자 ×4] 시작 [1,1,80,80]
g.hist         // [[놓인 카드...] ×4] (화면용)
g.hands[p]     // 오름차순
g.deck         // 뽑기는 pop
g.current; g.played /* 이번 차례에 낸 장수 */; g.marks /* [줄|null, 줄|null] 좌석별 부탁 표시 */
g.turn; g.isOver; g.won /* true|false */; g.left /* 남은 카드 수 */
g.need()       // 이번 차례 최소 장수: 덱 있으면 2, 없으면 1
g.canPlay(card, pile)
g.legalMoves() // {type:'play', card, pile} … + (played >= need() 이면) {type:'end', mark: null|0..3|'clear'} 6가지
g.play(move)   // 불법이면 throw(상태 그대로). 이벤트 배열
g.stars()      // 1..5
g.clone()
```

## 엔진 세부 규칙 (테스트 기준)
- RNG mulberry32, `_shuffle` 뒤에서부터. 생성자: `deck = _shuffle([2..79])`; hands[0] = deck.pop() ×6, hands[1] = deck.pop() ×6 (각자 오름차순 정렬);
  piles [1,1,80,80], hist [[],[],[],[]], marks [null,null], current 0, played 0, turn 0, isOver false, won false, left = 78.
  생성 직후에도 `_checkStuck()` 실행(아래).
- `canPlay(c, i)`: i<2 → c > piles[i] || c === piles[i] − 10; i≥2 → c < piles[i] || c === piles[i] + 10.
- play `{type:'play', card, pile}`: 내 손에 있고 canPlay. 손에서 빼고 piles[pile]=card, hist에 push, played++, left−−.
  이벤트 `{type:'play', player, card, pile, back: 되감기였는지}`. left === 0 이면 isOver = true, won = true, 이벤트 `{type:'gameOver', won:true, left:0}`.
- end `{type:'end', mark}`: played ≥ need() 여야 함. mark: null(그대로), 0..3(내 표시를 그 줄로), 'clear'(내 표시 치움).
  이벤트 `{type:'end', player, mark: marks[p]}`. 손을 6장까지 채움(덱 pop, 정렬, 이벤트 `{type:'draw', player, n}`), turn++, played = 0,
  current = 다음 좌석(1−p). 다음 사람 손이 비어 있으면(덱도 빔) 그 사람 건너뛰고 다시 p. 그 뒤 `_checkStuck()`.
- `_checkStuck()`: `played < need()` 인데 현재 사람 손에 낼 수 있는 (카드, 줄)이 하나도 없으면 게임 끝: isOver = true, won = false,
  이벤트 `{type:'gameOver', won:false, left}`. 호출 시점: 생성 직후, end 처리 뒤(새 차례 시작), 그리고 play 뒤(게임이 안 끝났을 때).
  (그래서 최소 2장 중 1장만 내고 막혀도 그 순간 패배.)
- `stars()`: left 0 → 5, ≤5 → 4, ≤10 → 3, ≤20 → 2, 그 밖 1.

## 화면 (360×740)
헤더 → 동료 줄(AI 동료 이름, 손 장수, 부탁 표시) → 덱 남은 수 → 줄 4개(밀물 ↑ 둘, 썰물 ↓ 둘: 큰 끝 숫자, 최근 카드 2장, 내 표시/동료 표시 깃발)
→ 상태줄 → 내 손패 6장 → 「차례 끝」·부탁 표시 버튼.
카드를 고르면 낼 수 있는 줄이 빛나고(되감기는 특별 표시), 줄을 누르면 놓는다.

## AI 계약 (agy)
`TideAI.choose(game, rng, weights)` — **내 손(좌석 0)을 보지 않는다**(자기 손·줄·덱 수·부탁 표시만). 부탁 표시를 존중(동료가 표시한 줄에 큰 점프 피하기)하고, 자기도 표시를 남긴다.
`DEFAULT_WEIGHTS`, `FEATURES`. 기준: AI 둘이 하는 판의 평균 남은 카드가 랜덤 둘보다 확실히 적을 것(수치 보고).

## 튜토리얼(필수)
정해 둔 판: ① 밀물·썰물 방향 ② 최소 2장 ③ 딱 10 되감기 ④ 부탁 표시 ⑤ 손 채우기·동료 차례 ⑥ 끝과 별점.
