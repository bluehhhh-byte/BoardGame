# #22 항구 상회 (Harbor Guilds) — 규칙·엔진 설계서

> 독자 게임. "타일을 놓아 회사를 세우고 키우며, 지분을 사고, 흡수 때 다수 주주 보너스를 받는다" 계열이지만
> 9×6 항구·상회 5곳(등급 3단)·흡수된 지분 자동 매각·3인(나 + AI 2)·작은 숫자 경제와 테마는 새로 설계했다.

## 테마
안개 낀 옛 항구. 세 상인이 부두 구획(타일)을 열어 상회를 세우고, 상회 지분을 사 모아 큰 상회에 흡수될 때 보상을 챙긴다.

## 구성
- 항구 9열 × 6행(칸 i = 행·9 + 열; 이름은 열 1~9 + 행 A~F, 예 "4C"). 타일 54장(칸마다 1장).
- 상회 5곳: 0 등대, 1 돛, 2 닻, 3 고래, 4 진주. 등급 TIER = [0,0,1,1,2]. 상회마다 지분 10장.
- 3인: 나(좌석 0) + AI 2(좌석 1, 2). 시작 돈 30, 손 타일 5장(비공개).

## 차례 (좌석 0 → 1 → 2 → …)
1. **타일 놓기**(놓을 수 있는 것이 없으면 건너뜀): 손 타일 하나를 그 칸에 놓는다.
   - 이웃(상하좌우)에 놓인 타일이 없으면 그냥 놓임(외톨이).
   - 이웃이 외톨이뿐이면 **새 상회 설립**: 아직 없는 상회 하나를 골라, 놓은 타일과 이어진 외톨이 전부가 그 상회가 된다. 설립자는 지분 1장 공짜(은행에 있으면).
     (상회 5곳이 모두 있으면 이런 타일은 지금 못 놓는다.)
   - 이웃 상회가 하나면 그 상회가 커진다(이어진 외톨이도 흡수).
   - 이웃 상회가 둘 이상이면 **흡수**: 가장 큰 상회가 살아남고(크기가 같으면 번호 큰 상회), 나머지는 사라진다.
     사라지는 상회마다(크기 큰 순, 같으면 번호 큰 순): 그 크기 기준 값으로 **주주 보너스**를 주고, 모든 주주는 그 지분을 **전부 그 값에 판다**(지분은 은행으로).
     그 뒤 사라진 상회 칸·놓은 타일·이어진 외톨이가 모두 살아남은 상회가 된다.
   - **안전한 상회**(11칸 이상) 둘 이상을 잇는 타일은 영영 못 놓는다(죽은 타일).
2. **지분 사기**: 있는 상회의 지분을 합쳐 **3장까지** 값을 내고 산다(0장도 됨).
3. 손의 죽은 타일은 버리고, 덱에서 손을 5장까지 채운다.
4. 끝 검사: 25칸 이상 상회가 있거나, 상회가 하나 이상 있고 모두 안전하면 게임 끝. 덱이 비었고 세 사람이 연달아 놓기를 건너뛰어도 끝.

## 값과 보너스
- 값 = 기본(크기) + 등급. 기본: 2칸 2, 3칸 3, 4칸 4, 5칸 5, 6~10칸 6, 11~20칸 7, 21~30칸 8, 31칸 이상 9.
- 보너스: 1위 10 × 값, 2위 5 × 값. 지분 0장은 받지 못함.
  1위가 여럿이면 (1위 + 2위 보너스)를 1위끼리 나눔(내림). 1위가 혼자이고 2위(지분 있는 사람)가 없으면 1위가 둘 다. 2위가 여럿이면 2위 보너스를 나눔(내림).
- 게임 끝: 있는 상회마다(번호 순) 보너스를 주고 모든 지분을 값에 판다. 돈이 가장 많은 사람이 승리(같으면 공동 승리).

## 엔진 API (UMD: 전역 `HarborEngine`)
```js
const { HarborGame, COLS, ROWS, CELLS, HAND, SHARES, SAFE, END_SIZE, START_MONEY, NCO, TIER, LOOSE, price, cellName } = HarborEngine;
// COLS=9, ROWS=6, CELLS=54, HAND=5, SHARES=10, SAFE=11, END_SIZE=25, START_MONEY=30, NCO=5, LOOSE=5
// price(k, size) = 값, cellName(i) = "4C"
const g = new HarborGame({ seed });
g.board        // 54칸: null(빈칸) | 0..4(상회) | 5(외톨이)
g.size         // [5] 상회 크기(0이면 없음)
g.hands[p]; g.deck; g.money[p]; g.shares[p] /* [5] */; g.bank /* [5] 남은 지분 */
g.current; g.phase /* 'place' | 'buy' */; g.turn; g.stuck /* 덱 빈 뒤 연속 건너뜀 */; g.isOver; g.winners /* 좌석 배열 */
g.analyze(tile) // { kind:'loose'|'found'|'grow'|'merge'|'dead'|'blocked', companies:[이웃 상회], survivor? }
g.legalMoves() // place: {type:'place', tile} | {type:'place', tile, found:k} | {type:'skip'}
               // buy:   {type:'buy', counts:[5]}
g.play(move)   // 불법이면 throw(상태 그대로). 이벤트 배열
g.clone()
```

## 엔진 세부 규칙 (테스트 기준)
- RNG mulberry32(`_rand`, 상태 `_rngState`), `_shuffle` 복사본을 뒤에서부터(j = n−1 → 1, k = floor(rand·(j+1))).
- 생성자: deck = _shuffle([0..53]); p = 0,1,2 순서로 각 5장 deck.pop(), 손은 오름차순. board 54×null, size [0×5], money [30,30,30], shares 3×[0×5], bank [10×5],
  current 0, phase 'place', turn 0, stuck 0, isOver false, winners [].
- analyze(t): 이웃 n(위, 아래, 왼, 오른 순)의 board 값 중 0..4 를 모아 중복 없이 오름차순 = companies. 외톨이 이웃이 있는지 = hasLoose.
  - companies 0개: hasLoose ? (없는 상회가 있으면 'found' 아니면 'blocked') : 'loose'.
  - 1개: 'grow'. 2개 이상: 안전(size ≥ 11)한 것이 2개 이상이면 'dead', 아니면 'merge' (survivor = size 최대, 같으면 번호 큰 것).
- legalMoves (isOver면 []):
  - place: 손 타일 오름차순으로 kind가 dead/blocked 가 아니면: found면 없는 상회 k 오름차순마다 {type:'place', tile, found:k}, 아니면 {type:'place', tile}. 하나도 없으면 [{type:'skip'}].
  - buy: 재귀로 k = 0..4 순서, 각 n_k = 0 ↑ (상회가 있어야(size>0), n 합 ≤ 3, n_k ≤ bank[k], 총액 ≤ money). counts 배열을 모두 나열(첫 번째는 전부 0).
- place 처리 (p = current): 손에서 빼고 이벤트 `{type:'place', player, tile}`.
  - loose: board[t] = 5.
  - found: 놓은 타일 + 이어진 외톨이(외톨이를 따라 flood fill) 전부 board = k, size[k] = 그 수, `{type:'found', player, k, size}`. bank[k] > 0 이면 shares[p][k]++, bank[k]−−.
  - grow: c = companies[0]; 놓은 타일 + 이어진 외톨이 → c, size 갱신. `{type:'grow', k:c, size}`.
  - merge: survivor s; defunct = 나머지를 (size 큰 순, 같으면 번호 큰 순)으로. 각 d: pr = price(d, size[d]); _bonus(d, pr, ev); 모든 좌석 q: money[q] += shares[q][d]·pr, 판 장수 기록, bank[d] += shares[q][d], shares[q][d] = 0;
    `{type:'merge', survivor:s, defunct:d, price:pr, sold:[3]}`; d의 칸 전부 board = s, size[s] += size[d], size[d] = 0.
    그다음 놓은 타일 + 이어진 외톨이 → s, size 갱신.
  - 그 뒤 stuck = 0, phase = 'buy'.
- skip: `{type:'skip', player}`; deck이 비었으면 stuck++ 아니면 stuck = 0. phase = 'buy'.
- buy: counts 합법(legalMoves에 같은 counts가 있음) 확인. 각 k: money −= n·price(k,size[k]), shares += n, bank −= n. `{type:'buy', player, counts, cost}`.
  그다음 차례 마치기: 손의 죽은 타일(analyze kind 'dead') 제거, `{type:'dead', player, tiles}`(있을 때만). 손 < 5 이고 덱 있으면 pop해서 채움(정렬), `{type:'draw', player, n}`(n>0).
  끝 검사(size ≥ 25인 상회 있음 || (있는 상회 ≥ 1 && 모두 size ≥ 11) || stuck ≥ 3 || 세 손 모두 비고 덱 빔) → _final(ev).
  아니면 turn++, current = (p+1) % 3, phase = 'place'.
- _bonus(k, pr, ev): 1위 = 지분 최대(>0)인 좌석들, 2위 = 그다음 지분(>0)인 좌석들. pay[3] 계산(위 규칙, Math.floor). money += pay. `{type:'bonus', k, price:pr, pay}`.
- _final(ev): k = 0..4 중 size>0: pr = price(k, size[k]); _bonus; 모든 지분 판매(money += shares·pr, shares=0). isOver = true, winners = 돈 최대 좌석들(오름차순). `{type:'gameOver', money, winners}`.

## 화면 (360×740)
헤더 → AI 두 명 줄(이름, 돈, 지분 요약) → 9×6 항구(타일: 빈칸/외톨이/상회 색, 내 손 타일 칸 표시) → 상회 표(이름·크기·값·내 지분·은행·안전 표시)
→ 상태줄 → 내 손 타일 5장 + 돈 → 지분 사기 패널(상회별 −/+, 합계, 사기/안 사기). 설립 때 상회 고르기 창.

## AI 계약 (agy)
`HarborAI.choose(game, rng, weights)` — 남의 손 타일·덱 순서를 보지 않는다. 기준: [AI 1 + 무작위 2]에서 AI 승률이 33%보다 확실히 높고, [무작위 1 + AI 2]에서 무작위 승률 ≤ 10%.

## 튜토리얼(필수)
① 타일 놓기 ② 상회 설립(공짜 지분) ③ 지분 사기 ④ 상회 키우기·값 ⑤ 흡수와 주주 보너스 ⑥ 안전한 상회 ⑦ 끝과 승리.
