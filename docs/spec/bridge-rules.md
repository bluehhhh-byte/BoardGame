# #23 구름다리 마을 (Cloud Bridges) — 규칙·엔진 설계서

> 독자 게임. "장소 카드로 장소 사이에 다리를 놓고, 다리 과반으로 장소를 장악하면 상대 다리가 끊긴다" 계열이지만
> 구름 위 산마을 8곳(가운데 큰 마을)·장악 마을엔 상대가 못 놓음·손 5장 제한·점수 3번(×1·×2·×3)과 테마는 새로 설계했다.

## 테마
구름 위로 솟은 산봉우리 마을들. 나(주황 줄, 좌석 0)와 AI 산지기 **도담**(파랑 줄, 좌석 1)이 마을 사이에 출렁다리를 놓아 마을을 장악한다.

## 구성
- 마을 8곳 P0..P7: 0 솔봉, 1 매봉, 2 학봉, 3 운봉, 4 구름봉(가운데), 5 별봉, 6 범봉, 7 꽃봉. 값 VALUE = [1,1,1,1,3,1,1,1].
- 다리 자리 14곳 LINKS (번호 = 배열 순서):
  `[[0,1],[1,2],[0,3],[0,4],[1,4],[2,4],[2,5],[3,4],[4,5],[3,6],[4,6],[4,7],[5,7],[6,7]]`
  마을마다 닿은 다리 자리 수 DEG = [3,3,3,3,7,3,3,3].
- 마을 카드: 마을마다 3장, 24장.

## 준비
덱을 섞고 나 3장, 도담 3장(나 3장 → 도담 3장), 펼친 시장 3장.
**후 보정**: 도담은 구름봉에 닿지 않는 바깥 다리 자리 하나(무작위)에 다리 1개를 놓고 시작한다.
(AI 대 AI 400판 측정: 보정 없음 선 64.8%, 후 시작 카드 +1장 선 39~41%, 이 보정 선 52.8%.)

## 차례
1. **행동**(몇 번이든, 순서 자유):
   - **다리 놓기**: 빈 다리 자리 하나의 양 끝 마을 중 하나의 카드 1장을 버리고 내 다리를 놓는다.
     단 양 끝 중 **상대가 장악한 마을**이 있으면 못 놓는다.
   - **다리 끊기**: 상대 다리 하나의 양 끝 마을 중 하나의 카드 **2장**을 버리고 그 다리를 없앤다.
2. **차례 끝**: 시장 카드 1장 또는 덱 맨 위 1장을 가져온다(반드시). 시장에서 가져오면 덱에서 채운다.
   손이 6장이 되면 1장을 버린다.
3. 가져온 뒤 덱이 비면 **점수 계산**(1번째 ×1, 2번째 ×2, 3번째 ×3). 3번째면 게임 끝.
   아니면 버린 카드를 섞어 새 덱을 만들고 시장을 3장까지 채운다. 새 덱이 비어 있으면 바로 3번째(마지막) 점수로 끝.

## 장악
- 어떤 마을에 닿은 내 다리 수가 DEG의 **절반 초과**(3곳 마을은 2개, 구름봉은 4개)면 내가 장악.
- 다리가 생기거나 없어질 때마다: 마을 0→7 순서로 확인해 새로 장악한 마을이 생기면 그 마을에 닿은 **상대 다리를 모두 없앤다**. 바뀐 게 없을 때까지 되풀이.
- 과반이 깨지면 장악도 풀린다(중립).

## 점수
점수 계산 때 각자 장악한 마을 값의 합 × 배수(1, 2, 3)를 더한다. 끝에 점수가 높은 쪽 승리.
같으면 마지막에 장악한 마을 값 합이 큰 쪽, 그것도 같으면 **도담(나중 차례)** 승리.

## 엔진 API (UMD: 전역 `BridgeEngine`)
```js
const { BridgeGame, PEAKS, VALUE, LINKS, DEG, HAND, MARKET } = BridgeEngine; // HAND=5, MARKET=3
const g = new BridgeGame({ seed });
g.bridge   // [14] null | 0 | 1
g.ctrl     // [8] null | 0 | 1
g.hands[p] // 카드(마을 번호) 배열, 오름차순
g.market   // 길이 3 이하, 카드 배열(빈 자리 없음, 가져오면 그 자리에서 빼고 끝에 덱에서 추가)
g.deck; g.discard; g.scores /* [2] */; g.scoring /* 지난 점수 계산 횟수 0..3 */
g.current; g.phase /* 'play' | 'discard' */; g.turn; g.isOver; g.winner /* 0|1 */
g.legalMoves()
// play:    {type:'build', link, card} | {type:'cut', link, card} | {type:'end', take}  (take: 시장 번호 0.. 또는 'deck')
// discard: {type:'discard', card}
g.play(move) // 불법이면 throw(상태 그대로). 이벤트 배열
g.controlValue(p) // 장악 마을 값 합
g.clone()
```

## 엔진 세부 규칙 (테스트 기준)
- RNG mulberry32(`_rand`, `_rngState`), `_shuffle` 복사본 뒤에서부터.
- 생성자: deck = _shuffle([0,0,0,1,1,1,…,7,7,7]); 나 3장 pop, 도담 3장 pop(손 오름차순), market 3장 pop(뽑은 순서). discard [], bridge 14×null, ctrl 8×null; 그다음 같은 RNG로 l = floor(rand·14)를 LINKS[l]에 4가 없을 때까지 뽑아 bridge[l]=1, headStart=l.
  scores [0,0], scoring 0, current 0, phase 'play', turn 0, isOver false, winner null.
- legalMoves (isOver면 []):
  - play: (1) link 0..13 빈 자리, 그 양 끝 a<b 각각(a 먼저) 손에 있고 양 끝 어디도 ctrl===상대가 아니면 {build, link, card}.
    (2) link 0..13 상대 다리, 양 끝(a 먼저) 각각 손에 2장 이상이면 {cut, link, card}.
    (3) market 번호 순서로 {end, take:i}, deck 있으면 {end, take:'deck'}. (덱·시장 모두 비는 일은 없음)
  - discard: 손의 서로 다른 카드 오름차순 {discard, card}.
- build: 손에서 card 1장 빼서 discard에 push, bridge[link]=p. `{type:'build', player, link, card}` 그다음 _update(ev).
- cut: card 2장 빼서 discard에 push, bridge[link]=null. `{type:'cut', player, link, card}` 그다음 _update(ev).
- _update(ev): 반복 { changed=false; 마을 q=0..7: 좌석별 수 c0,c1; o = c0*2>DEG? 0 : c1*2>DEG? 1 : null.
  o !== ctrl[q] 이면 ctrl[q]=o, changed=true, o===null이면 `{type:'lose', peak:q}`, 아니면 `{type:'claim', player:o, peak:q, removed:[없앤 링크들]}` — q에 닿은 상대(1-o) 다리 모두 null(링크 번호 오름차순). } changed 동안.
  (주의: 한 번 돌 때 q 순서대로 바로 반영)
- end: take 가 숫자면 card = market.splice(take,1)[0], 덱이 있으면 market.push(deck.pop()); 'deck' 이면 card = deck.pop(). 손에 넣고 정렬.
  `{type:'take', player, from: take, card}` (나 아닌 사람의 화면에서 'deck' 카드는 숨김 — 엔진은 그대로 기록).
  손 > 5 이면 phase='discard' 하고 끝(차례 유지). 아니면 _afterTurn(ev).
- discard: 손에서 1장 빼 discard에 push. `{type:'discard', player, card}`. phase='play'. _afterTurn(ev).
- _afterTurn(ev): 덱이 비었으면 _score(ev). isOver가 아니면 turn++, current = 1 − current.
- _score(ev): scoring++, mult = scoring; 각 좌석 scores += controlValue × mult. `{type:'score', round: scoring, gain:[2], scores:[2]}`.
  scoring===3 이면 _finish. 아니면 deck = _shuffle(discard), discard = []; market 3장까지 deck.pop()으로 채움;
  `{type:'reshuffle', n}`; 그래도 deck이 비었으면 _score(ev)를 다시(그 안에서 scoring이 3이 될 때까지).
  - 주의: 마지막 점수 전 덱이 계속 비면 바로 다음 점수가 이어진다.
- _finish: isOver=true; winner = scores 큰 쪽, 같으면 controlValue 큰 쪽, 같으면 1. `{type:'gameOver', winner, scores}`.

## 화면 (360×740)
헤더 → 도담 줄(점수, 손 장수, 남은 덱/점수 차수) → 산마을 판(약 340×330: 마을 원 8개 + 다리 선 14개, 장악 깃발)
→ 시장 3장 + 덱 → 상태줄 → 내 손 카드 → 버튼(차례 끝). 카드를 고르면 놓을 수 있는 다리 자리가 빛나고, 끊을 수 있는 상대 다리가 붉게.

## AI 계약 (agy)
`BridgeAI.choose(game, rng, weights)` — 내 손을 보지 않는다(시장·버린 카드·판은 공개). 기준: 무작위 상대에게 ≥ 90%, 기본 대 기본 좌석 승률 확인.

## 튜토리얼(필수)
① 다리 놓기 ② 장악과 상대 다리 끊김 ③ 시장/덱에서 가져오기 ④ 다리 끊기(2장) ⑤ 장악 마을엔 상대가 못 놓음 ⑥ 점수 계산(×1·×2·×3) ⑦ 끝.
