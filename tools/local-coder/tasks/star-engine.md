# 작업: star/js/engine.js 작성

아래 설계서의 '엔진 API'를 정확히 구현한 순수 JS UMD 파일 engine.js 하나를 쓴다. 외부 의존 없음.
UMD: (function (root) { 'use strict'; ...상수·함수·클래스... const api = { StarGame, CARDS, COLORS, DUST, SIZE, MAX_HOLD }; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.StarforgeEngine = api; }(typeof self !== 'undefined' ? self : this));
(api 객체는 반드시 클래스 정의 **뒤**에 만든다.)

구현 지침(이대로 하면 테스트가 통과한다):
- 상수: COLORS = 5, DUST = 5, SIZE = 4, MAX_HOLD = 10.
- CARDS 생성: PATTERNS = [
    // [tier, costs(상대 오프셋 → 개수, 키 0은 자기 색), stars, crowns, ability]
    [0, {1:1,2:1,3:1,4:1}, 0, 0, null], [0, {1:2,2:1}, 0, 1, null], [0, {2:2,3:1}, 0, 0, 'again'], [0, {1:3}, 1, 0, null], [0, {3:2,4:2}, 1, 0, null],
    [1, {1:3,2:2,3:1}, 2, 0, null], [1, {2:4,4:1}, 2, 1, null], [1, {0:3,1:3}, 2, 0, 'steal'], [1, {3:5}, 3, 0, null],
    [2, {1:3,2:3,3:3,4:2}, 4, 1, null], [2, {0:2,4:6}, 5, 0, null] ];
  PATTERNS 순서대로, 각 패턴마다 color = 0..4: cost = [0,0,0,0,0]; 각 (k, n)에 대해 cost[(color + k) % 5] += n; CARDS.push({ id: CARDS.length, tier, color, stars, crowns, cost, ability }).
- RNG: this._rngState = (opts.seed === undefined ? Date.now() : opts.seed) >>> 0; _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
- _shuffle(arr): 복사본을 Fisher-Yates(뒤에서부터 j, k = Math.floor(this._rand()*(j+1))).
- 생성자 순서:
  1) bag = _shuffle([0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5]).
  2) crystals = [[0,0,0,0,0,0],[0,0,0,0,0,0]]; bag에서 **마지막으로 나오는 5**(lastIndexOf(5))를 splice로 빼서 crystals[1][5] = 1.
  3) grid = 16칸, i = 0..15 순서로 grid[i] = bag.pop().
  4) decks = [0,1,2].map(t => _shuffle(CARDS.filter(c => c.tier === t).map(c => c.id))); market = [[4장],[3장],[2장]] 각각 decks[t].pop()으로.
  5) bonus = [[0,0,0,0,0],[0,0,0,0,0]], stars = [0,0], crowns = [0,0], reserved = [[],[]], built = [[],[]], current = 0, turn = 0, passes = 0, isOver = false, winner = null, endReason = null.
- held(p) = crystals[p]의 합(6칸).
- need(p, id): 색 c마다 n = max(0, cost[c] - bonus[p][c]); payC = min(n, crystals[p][c]); short += n - payC. canAfford(p, id) = short <= crystals[p][5].
- legalMoves(): isOver면 []. p = current. moves = [].
  (a) 채굴: held(p) 가 h. 칸 i=0..15, 방향 [가로(+1, 같은 행), 세로(+4)], 길이 L=1..3 순서로: 칸들 cells = [i, i+d, ...] (L개). 가로는 같은 행 안이어야(c + L - 1 <= 3), 세로는 r + L - 1 <= 3.
      모든 칸이 null 아니고 5(별가루) 아니고 h + L <= 10 이면 추가. 단 L=1은 가로에서만 추가(세로 L=1과 중복 금지). {type:'take', cells}.
  (b) 예약: reserved[p].length < 3 이면 시장의 null 아닌 각 카드 id(단계 0,1,2 순, 칸 순)에 대해: 광맥의 별가루 칸 목록 ds(오름차순)이 있고 h < 10 이면 ds의 각 칸마다 {type:'reserve', card:id, dust:i}, 아니면 {type:'reserve', card:id, dust:null}.
  (c) 건설: 후보 = 시장 카드(단계·칸 순) + reserved[p]. canAfford면: ability가 'steal'이면 상대 o = 1-p가 가진 색 c(0..4, crystals[o][c] > 0)마다 {type:'build', card:id, steal:c} — 단 (지불 후 내 손 + 1) <= 10 이어야. 그런 색이 없거나 한도 초과면 {type:'build', card:id, steal:null} 하나. ability가 'steal'이 아니면 {type:'build', card:id, steal:null}.
  moves가 비었으면 [{type:'pass'}].
- play(move): legalMoves() 중 JSON.stringify가 같은 것(키 순서: take는 {type,cells}, reserve는 {type,card,dust}, build는 {type,card,steal}, pass는 {type})이 없으면 상태 변경 없이 throw new Error('Illegal move'). 비교 전에 move를 같은 키 순서로 정규화해서 비교한다.
  p = current, events = [], again = false.
  - take: cells마다 crystals[p][grid[i]]++, grid[i] = null. events {type:'take', player:p, cells, colors}. passes = 0.
  - reserve: 시장에서 그 카드 칸을 찾아 decks[t].length ? decks[t].pop() : null 로 바꾸고, reserved[p].push(id). dust !== null 이면 grid[dust] = null, crystals[p][5]++. events {type:'reserve', player:p, card:id, dust}. passes = 0.
  - build: paid = [0,0,0,0,0,0]; 색마다 n, payC 를 위처럼 계산해 crystals[p][c] -= payC, paid[c] = payC, short 누적; crystals[p][5] -= short; paid[5] = short.
      paid의 각 결정(색 k를 paid[k]번, k = 0..5 순)을 주머니의 무작위 위치에 넣는다: idx = Math.floor(this._rand() * (bag.length + 1)); bag.splice(idx, 0, k).
      카드가 시장에 있으면 그 칸을 decks[t].pop() 또는 null 로, 예약에 있으면 reserved[p]에서 제거. built[p].push(id); bonus[p][color]++; stars[p] += stars; crowns[p] += crowns.
      events {type:'build', player:p, card:id, paid}. ability 'steal' 이고 move.steal !== null: crystals[1-p][steal]--, crystals[p][steal]++, events {type:'steal', player:p, color:steal}. ability 'again' 이면 again = true. passes = 0.
  - pass: passes++, events {type:'pass', player:p}.
  - 그다음 _settle(): 세로줄 c = 0..3 마다: 그 줄의 null 아닌 값을 위(r=0)에서 아래 순서로 모아 vals; 줄을 아래부터 채운다 — r = 3 부터 위로, vals의 마지막 값부터(순서 유지, 아래로 떨어짐); 남는 위 칸은 null.
      그다음 r = 0..3, c = 0..3 순서(칸 번호 오름차순)로 null 칸을 bag.length ? bag.pop() : null 로 채운다.
  - turn++.
  - 승리: stars[p] >= 15 이면 끝(endReason 'stars', winner p), 아니면 crowns[p] >= 5 이면 끝('crowns', p).
  - 아니면 passes >= 2 또는 turn >= 120 이면 끝('limit'): winner = 별 → 왕관 → built 수 비교, 모두 같으면 null.
  - 끝나면 isOver = true, events {type:'gameOver', winner, reason: endReason}, return events.
  - again 이면 events {type:'again', player:p} 하고 current 그대로. 아니면 current = 1 - p.
  - return events.
- clone(): Object.create(StarGame.prototype)에 모든 배열(2차원은 각 행 복사)과 수, _rngState 복사.

## 설계서
# #15 별빛 공방 (Starforge) — 규칙·엔진 설계서

> 독자 게임. "공용 판에서 자원을 한 줄로 가져오고, 카드를 사서 영구 할인을 쌓고, 점수/왕관 중 하나로 이긴다" 엔진빌딩 계열이지만
> 4×4 결정 광맥(중력 낙하·보충), 별가루, 능력 설계도(한 번 더/훔치기), 후공 보정, 카드 목록·수치와 테마는 새로 설계했다.

## 테마
별이 떨어진 산의 두 공방. 나는 **새벽 공방**(좌석 0, 선), 상대는 **황혼 공방**(좌석 1).
광맥에서 결정을 캐서 **설계도**를 완성하고, **별 15개** 또는 **왕관 5개**를 먼저 모으면 승리.

## 구성
- 결정 5색: 0 홍옥, 1 청옥, 2 녹옥, 3 황옥, 4 자수정 — 각 4개. **별가루**(만능, 번호 5) 3개. 모두 23개, 주머니에 넣고 섞는다.
- 후공 보정: 섞은 뒤 **별가루 1개를 후공(좌석 1)에게** 준다.
- 광맥: 4×4 격자 칸 i = r*4 + c (r=0이 맨 위). 주머니에서 i = 0..15 순서로 하나씩 뽑아 채운다.
- 설계도 55장(아래 목록): 단계 Ⅰ 25장, Ⅱ 20장, Ⅲ 10장. 단계별 덱을 섞어 **시장**에 Ⅰ 4장, Ⅱ 3장, Ⅲ 2장을 편다.
- 설계도 = { 색(보너스 색), 별, 왕관, 비용[5색], 능력 }. 지은 설계도는 그 색 결정 **1개 영구 할인**.

## 차례 (셋 중 하나)
1. **채굴**: 광맥에서 **한 줄(가로 또는 세로)로 이어진 1~3칸**의 결정을 가져온다. 별가루 칸은 채굴할 수 없다.
   가져온 뒤 손에 든 결정(별가루 포함)이 **10개를 넘으면 안 된다**(넘는 채굴은 불가).
2. **예약**: 시장의 설계도 1장을 내 예약칸(최대 3장)에 둔다. 광맥에 별가루가 있고 손이 10개 미만이면 **별가루 1개**(원하는 칸)를 함께 가져온다.
3. **건설**: 시장 또는 내 예약칸의 설계도 1장을 산다. 색별로 (비용 − 내 할인)만큼 결정을 내고, 모자란 만큼 별가루로 낸다.
   낸 결정은 주머니의 **무작위 위치**에 돌아간다. 시장의 빈자리는 같은 단계 덱에서 채운다(덱이 비면 빈칸).
   - 능력 **한 번 더**: 이 차례가 끝나면 한 번 더 둔다. 능력 **훔치기**: 상대의 결정(별가루 제외) 1개를 골라 가져온다(손 10개 한도 안에서만).
4. 할 수 있는 것이 없으면 **쉬기**.
- 매 차례 끝: 광맥 **정리** — 각 세로줄의 결정이 아래로 떨어지고(순서 유지), 위쪽 빈칸을 주머니에서(위 칸부터) 채운다. 주머니가 비면 빈칸으로 둔다.

## 끝
- 차례를 마친 사람의 **별 ≥ 15**(endReason 'stars') 또는 **왕관 ≥ 5**('crowns')면 즉시 승리.
- 두 사람이 연달아 쉬거나, 놓은 차례가 **120**에 이르면 끝('limit'): 별 → 왕관 → 지은 설계도 수가 많은 쪽, 모두 같으면 무승부.

## 설계도 목록 (색 c마다, 비용은 c 기준 상대 색 +k = (c+k)%5)
| 단계 | 이름 | 비용 | 별 | 왕관 | 능력 | 장수 |
|---|---|---|---|---|---|---|
| Ⅰ | A | +1:1 +2:1 +3:1 +4:1 | 0 | 0 | – | 5 |
| Ⅰ | B | +1:2 +2:1 | 0 | 1 | – | 5 |
| Ⅰ | C | +2:2 +3:1 | 0 | 0 | 한 번 더 | 5 |
| Ⅰ | D | +1:3 | 1 | 0 | – | 5 |
| Ⅰ | E | +3:2 +4:2 | 1 | 0 | – | 5 |
| Ⅱ | F | +1:3 +2:2 +3:1 | 2 | 0 | – | 5 |
| Ⅱ | G | +2:4 +4:1 | 2 | 1 | – | 5 |
| Ⅱ | H | 0:3 +1:3 | 2 | 0 | 훔치기 | 5 |
| Ⅱ | I | +3:5 | 3 | 0 | – | 5 |
| Ⅲ | J | +1:3 +2:3 +3:3 +4:2 | 4 | 1 | – | 5 |
| Ⅲ | K | 0:2 +4:6 | 5 | 0 | – | 5 |
카드 id: 단계Ⅰ = 패턴순(A..E) × 색순(0..4) → 0~24, Ⅱ(F..I) → 25~44, Ⅲ(J,K) → 45~54. 즉 id = 단계시작 + 패턴번호*5 + 색.

## 엔진 API (UMD: 전역 `StarforgeEngine`)
```js
const { StarGame, CARDS, COLORS, DUST, SIZE, MAX_HOLD } = StarforgeEngine; // COLORS=5, DUST=5, SIZE=4, MAX_HOLD=10
// CARDS[id] = { id, tier:0|1|2, color, stars, crowns, cost:[5], ability: null|'again'|'steal' }
const g = new StarGame({ seed });
g.grid        // 16칸: null | 0~5
g.bag         // 뽑기는 pop
g.market      // [[id|null ×4], [×3], [×2]]
g.decks       // [[id...], [...], [...]] 뽑기는 pop
g.crystals[p] // [6] 색별 + 별가루
g.bonus[p]    // [5] 할인
g.stars[p]; g.crowns[p]; g.reserved[p] /* id[] */; g.built[p] /* id[] */
g.current; g.turn /* 끝낸 차례 수 */; g.passes; g.isOver; g.winner /* 0|1|null */; g.endReason
g.legalMoves() // {type:'take', cells:[i...] 오름차순} | {type:'reserve', card, dust: i|null} | {type:'build', card, steal: 색|null} | {type:'pass'}
g.canAfford(p, id); g.held(p) /* 손 결정 수 */
g.play(move)   // 불법이면 throw(상태 그대로). 이벤트: take, reserve, build({player,card,paid:[6]}), steal, again, pass, gameOver
g.clone()
```

## 화면 (360×740)
헤더 → 상대 줄(결정 6칸 수, 할인 5칸, 별·왕관, 예약 수) → 시장(Ⅲ 2 / Ⅱ 3 / Ⅰ 4, 작은 카드) → 4×4 광맥 → 상태줄 → 내 줄(결정·할인·별·왕관, 예약 카드, 행동 버튼).
광맥 칸 탭으로 1~3칸 선택(한 줄만) → 「채굴」. 카드 탭 → 「건설」/「예약」.

## AI 계약 (agy)
`StarforgeAI.choose(game, rng, weights)`, `DEFAULT_WEIGHTS`, `FEATURES`. 기본 AI는 랜덤 상대 95% 이상.

## 튜토리얼(필수)
정해 둔 판: ① 한 줄 채굴(중력·보충) ② 설계도 건설(할인 생김) ③ 할인으로 싸게 짓기 ④ 예약 + 별가루 ⑤ 승리 조건(별 15 / 왕관 5).

## 테스트 (이 파일이 통과해야 함: node ../../tests/star-sim-eval.mjs)
```js
// 별빛 공방 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/star-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { StarGame, CARDS, COLORS, DUST, SIZE, MAX_HOLD } = require('../star/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ g: g.grid, b: g.bag, m: g.market, d: g.decks, c: g.crystals, o: g.bonus, s: g.stars, w: g.crowns, r: g.reserved, u: g.built, p: g.current, t: g.turn, x: g.isOver, y: g.winner, z: g._rngState });
const sum = (a) => a.reduce((x, y) => x + y, 0);
const totals = (g) => {
  const t = [0, 0, 0, 0, 0, 0];
  for (const v of g.grid) if (v !== null) t[v]++;
  for (const v of g.bag) t[v]++;
  for (const p of [0, 1]) for (let k = 0; k < 6; k++) t[k] += g.crystals[p][k];
  return t.join();
};
/** 시장 첫 칸에 원하는 카드를 놓는다 */
const putMarket = (g, id) => { const t = CARDS[id].tier; for (const row of g.market) { const k = row.indexOf(id); if (k >= 0) row[k] = null; } g.decks[t] = g.decks[t].filter((x) => x !== id); g.market[t][0] = id; };

// 1. 카드·상수
check('상수', COLORS === 5 && DUST === 5 && SIZE === 4 && MAX_HOLD === 10);
check('카드 55장(25/20/10)', CARDS.length === 55 && CARDS.filter((c) => c.tier === 0).length === 25 && CARDS.filter((c) => c.tier === 1).length === 20 && CARDS.filter((c) => c.tier === 2).length === 10);
check('id 순서', CARDS.every((c, i) => c.id === i));
check('카드 15 = Ⅰ-D 홍옥: 청옥 3, 별 1', CARDS[15].color === 0 && CARDS[15].cost.join() === '0,3,0,0,0' && CARDS[15].stars === 1 && CARDS[15].tier === 0);
check('카드 10 = Ⅰ-C: 한 번 더', CARDS[10].ability === 'again' && CARDS[10].cost.join() === '0,0,2,1,0');
check('카드 5 = Ⅰ-B: 왕관 1', CARDS[5].crowns === 1 && CARDS[5].cost.join() === '0,2,1,0,0');
check('카드 35 = Ⅱ-H: 훔치기', CARDS[35].ability === 'steal' && CARDS[35].cost.join() === '3,3,0,0,0' && CARDS[35].stars === 2);
check('카드 50 = Ⅲ-K 별 5', CARDS[50].stars === 5 && CARDS[50].cost.join() === '2,0,0,0,6');
check('카드 49 = Ⅲ-J 자수정', CARDS[49].color === 4 && CARDS[49].crowns === 1 && CARDS[49].stars === 4);

// 2. 새 게임
{
  const g = new StarGame({ seed: 1 });
  check('광맥 16칸 가득', g.grid.length === 16 && g.grid.every((v) => v !== null));
  check('결정 보존 4×5 + 별가루 3', totals(g) === '4,4,4,4,4,3');
  check('후공 별가루 1', g.crystals[1][5] === 1 && sum(g.crystals[0]) === 0 && sum(g.crystals[1]) === 1);
  check('주머니 6', g.bag.length === 6);
  check('시장 4/3/2', g.market[0].length === 4 && g.market[1].length === 3 && g.market[2].length === 2 && g.market.flat().every((x) => x !== null));
  check('덱 21/17/8', g.decks[0].length === 21 && g.decks[1].length === 17 && g.decks[2].length === 8);
  check('선은 좌석 0', g.current === 0 && !g.isOver && g.turn === 0);
  check('같은 시드 같은 판', snap(new StarGame({ seed: 1 })) === snap(g));
}

// 3. 채굴 규칙과 중력
{
  const g = new StarGame({ seed: 2 });
  g.grid = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 5]; // 칸 15 = 별가루
  g.bag = [1, 1, 4];
  const takes = g.legalMoves().filter((m) => m.type === 'take').map((m) => m.cells.join());
  check('한 칸 채굴', takes.includes('0') && takes.includes('14'));
  check('가로 3칸', takes.includes('0,1,2') && takes.includes('1,2,3'));
  check('세로 3칸', takes.includes('0,4,8') && takes.includes('4,8,12'));
  check('4칸·대각·떨어진 칸 불가', !takes.includes('0,1,2,3') && !takes.includes('0,5') && !takes.includes('0,2'));
  check('별가루 칸 채굴 불가', !takes.some((t) => t.split(',').includes('15')));
  const before = totals(g);
  const ev = g.play({ type: 'take', cells: [4] });
  check('take 이벤트', ev.some((e) => e.type === 'take' && e.player === 0));
  check('가져온 결정', g.crystals[0][4] === 1);
  check('중력: 위 결정이 내려옴', g.grid[4] === 0 && g.grid[8] === 3 && g.grid[12] === 2);
  check('보충: 맨 위는 주머니에서', g.grid[0] === 4 && g.bag.length === 2);
  check('채굴 후에도 결정 보존', totals(g) === before);
  check('차례 넘어감', g.current === 1 && g.turn === 1);
}
// 손 10개 한도
{
  const g = new StarGame({ seed: 3 });
  g.crystals[0] = [2, 2, 2, 2, 1, 0];
  const takes = g.legalMoves().filter((m) => m.type === 'take');
  check('9개면 1칸만', takes.length > 0 && takes.every((m) => m.cells.length === 1));
  g.crystals[0] = [2, 2, 2, 2, 2, 0];
  check('10개면 채굴 불가', !g.legalMoves().some((m) => m.type === 'take'));
}

// 4. 건설
{
  const g = new StarGame({ seed: 4 });
  putMarket(g, 15);
  g.crystals[0] = [0, 3, 0, 0, 0, 0];
  const bag0 = g.bag.length, deck0 = g.decks[0].length;
  check('살 수 있음', g.canAfford(0, 15) && g.legalMoves().some((m) => m.type === 'build' && m.card === 15));
  const ev = g.play({ type: 'build', card: 15, steal: null });
  const b = ev.find((e) => e.type === 'build');
  check('build 이벤트·지불', b && b.card === 15 && b.paid.join() === '0,3,0,0,0,0');
  check('할인·별·목록', g.bonus[0][0] === 1 && g.stars[0] === 1 && g.built[0].includes(15) && g.crystals[0][1] === 0);
  check('낸 결정은 주머니로', g.bag.length === bag0 + 3);
  check('시장 보충', g.market[0][0] !== null && g.market[0][0] !== 15 && g.decks[0].length === deck0 - 1);
}
{
  const g = new StarGame({ seed: 5 });
  putMarket(g, 15);
  g.bonus[0][1] = 2; g.crystals[0] = [0, 0, 0, 0, 0, 1];
  check('할인 + 별가루로 지불 가능', g.canAfford(0, 15));
  g.play({ type: 'build', card: 15, steal: null });
  check('별가루 소모', g.crystals[0][5] === 0 && g.stars[0] === 1);
}
{
  const g = new StarGame({ seed: 6 });
  putMarket(g, 15);
  g.crystals[0] = [0, 2, 0, 0, 0, 0];
  const before = snap(g);
  let threw = false;
  try { g.play({ type: 'build', card: 15, steal: null }); } catch (e) { threw = true; }
  check('못 사는 건설은 throw, 상태 그대로', threw && snap(g) === before);
}

// 5. 예약 + 별가루
{
  const g = new StarGame({ seed: 7 });
  g.grid = [0, 1, 2, 3, 4, 5, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0];
  const id = g.market[1][1];
  const rs = g.legalMoves().filter((m) => m.type === 'reserve' && m.card === id);
  check('예약은 별가루 칸과 함께', rs.length === 1 && rs[0].dust === 5);
  g.play(rs[0]);
  check('예약칸·별가루', g.reserved[0].includes(id) && g.crystals[0][5] === 1 && g.market[1][1] !== id);
  g.current = 0; g.reserved[0] = [1, 2, 3];
  check('예약 3장이면 더 예약 못 함', !g.legalMoves().some((m) => m.type === 'reserve'));
  g.crystals[0] = [1, 1, 1, 0, 1, 0]; // 카드 3(Ⅰ-A 황옥) = 자수정·홍옥·청옥·녹옥 1씩
  const rb = g.legalMoves().find((m) => m.type === 'build' && m.card === 3);
  check('예약한 카드도 건설', !!rb && g.canAfford(0, 3));
  g.play(rb);
  check('예약칸에서 빠짐', !g.reserved[0].includes(3) && g.built[0].includes(3));
}

// 6. 능력
{
  const g = new StarGame({ seed: 8 });
  putMarket(g, 10);
  g.crystals[0] = [0, 0, 2, 1, 0, 0];
  const ev = g.play({ type: 'build', card: 10, steal: null });
  check('한 번 더', g.current === 0 && ev.some((e) => e.type === 'again'));
}
{
  const g = new StarGame({ seed: 9 });
  putMarket(g, 35);
  g.crystals[0] = [3, 3, 0, 0, 0, 0];
  g.crystals[1] = [0, 0, 2, 0, 1, 1];
  const st = g.legalMoves().filter((m) => m.type === 'build' && m.card === 35).map((m) => m.steal).sort().join();
  check('훔칠 색 = 상대가 가진 색(별가루 제외)', st === '2,4');
  g.play({ type: 'build', card: 35, steal: 4 });
  check('훔치기', g.crystals[1][4] === 0 && g.crystals[0][4] === 1 && g.crystals[1][2] === 2);
}

// 7. 승리
{
  const g = new StarGame({ seed: 10 });
  putMarket(g, 15);
  g.crystals[0] = [0, 3, 0, 0, 0, 0]; g.stars[0] = 14;
  const ev = g.play({ type: 'build', card: 15, steal: null });
  check('별 15 승리', g.isOver && g.winner === 0 && g.endReason === 'stars' && ev.some((e) => e.type === 'gameOver'));
  check('끝나면 수 없음', g.legalMoves().length === 0);
}
{
  const g = new StarGame({ seed: 11 });
  putMarket(g, 5);
  g.crystals[0] = [0, 2, 1, 0, 0, 0]; g.crowns[0] = 4;
  g.play({ type: 'build', card: 5, steal: null });
  check('왕관 5 승리', g.isOver && g.winner === 0 && g.endReason === 'crowns');
}

// 8. clone
{
  const g = new StarGame({ seed: 12 });
  for (let k = 0; k < 9 && !g.isOver; k++) { const ms = g.legalMoves(); g.play(ms[(k * 7) % ms.length]); }
  const c = g.clone();
  check('clone 같은 상태', snap(c) === snap(g));
  if (!g.isOver) { const m = g.legalMoves()[0]; g.play(m); c.play(m); check('clone 뒤 같은 결과', snap(c) === snap(g)); }
}

// 9. 무작위 대국 불변식 (건설을 우선하는 무작위 정책 — 순수 무작위는 거의 안 짓기 때문)
let bad = 0, games = 0, firstWins = 0, draws = 0;
const reasons = { stars: 0, crowns: 0, limit: 0 };
for (let s = 0; s < 800; s++) {
  const g = new StarGame({ seed: s * 17 + 2 });
  let r = s + 3; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647);
  let guard = 0;
  while (!g.isOver && guard++ < 400) {
    const ms = g.legalMoves();
    if (!ms.length) { bad++; console.log('  ✗ 수가 없음', s); break; }
    const builds = ms.filter((m) => m.type === 'build');
    const pool = builds.length && rnd() < 0.8 ? builds : ms;
    g.play(pool[Math.floor(rnd() * pool.length)]);
    if (totals(g) !== '4,4,4,4,4,3') { bad++; console.log('  ✗ 결정 보존', s, totals(g)); break; }
    if (g.held(0) > 10 || g.held(1) > 10) { bad++; console.log('  ✗ 10개 초과', s); break; }
    if (g.reserved.some((x) => x.length > 3)) { bad++; break; }
    if (g.crystals.some((c) => c.some((x) => x < 0))) { bad++; console.log('  ✗ 음수', s); break; }
  }
  if (!g.isOver) { bad++; console.log('  ✗ 안 끝남', s); continue; }
  games++;
  reasons[g.endReason] = (reasons[g.endReason] || 0) + 1;
  if (g.endReason === 'stars' && g.stars[g.winner] < 15) { bad++; console.log('  ✗ 별 부족', s); }
  if (g.endReason === 'crowns' && g.crowns[g.winner] < 5) { bad++; console.log('  ✗ 왕관 부족', s); }
  if (g.winner === 0) firstWins++; if (g.winner === null) draws++;
}

console.log('\n=== 별빛 공방 엔진 검증 ===');
console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 별 ${reasons.stars}, 왕관 ${reasons.crowns}, 한도 ${reasons.limit}, 선 승리 ${firstWins}, 무승부 ${draws}`);
console.log(`• 불변식 실패 건수: ${bad}건 → ${bad ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !bad;
console.log(`STAR EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${bad} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
```
