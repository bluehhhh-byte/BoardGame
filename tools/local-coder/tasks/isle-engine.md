# 작업: isle/js/engine.js 작성

아래 설계서의 '엔진 API'를 정확히 구현한 순수 JS UMD 파일 engine.js 하나를 쓴다. 외부 의존 없음.
UMD: (function (root) { 'use strict'; ...모든 상수·함수·클래스 정의... const api = { IsleGame, N, EDGES, ISLAND_EDGES, TILESET, BONUS }; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.IsleEngine = api; }(typeof self !== 'undefined' ? self : this));
(api 객체는 반드시 클래스/함수 정의 **뒤**에 만든다.)

구현 지침(이대로 하면 테스트가 통과한다):
- N = 4. TILESET = [1,1,1,2,2,2,2,3,3,3,3,3,4,4,4,4,5,5,5,6]. BONUS = ['pearl','light','storm'].
- EDGES: 먼저 가로 해협 for r=0..4, for c=0..3: { kind:'h', r, c, islands: [] } 에 r>0 이면 (r-1)*4+c, r<4 이면 r*4+c 를 push (이 순서). 
  다음 세로 해협 for r=0..3, for c=0..4: { kind:'v', r, c, islands: [] } 에 c>0 이면 r*4+c-1, c<4 이면 r*4+c 를 push.
  그래서 가로 해협 번호 = r*4+c (0~19), 세로 해협 번호 = 20 + r*5 + c (20~39).
- ISLAND_EDGES[i] (i = r*4+c) = [r*4+c, (r+1)*4+c, 20+r*5+c, 20+r*5+c+1].
- RNG: this._rngState = opts.seed >>> 0; _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
- _shuffle(arr): 복사본을 Fisher-Yates(뒤에서부터 j, k = Math.floor(this._rand()*(j+1)))로 섞어 반환.
- 생성자 순서: bonus = _shuffle([...8개 'pearl', ...5개 'light', ...3개 'storm']); bags = [_shuffle(TILESET), _shuffle(TILESET)];
  hands = [[bags[0].pop(), bags[0].pop()], [bags[1].pop(), bags[1].pop()]];
  edges = 40개 null, owner = 16개 null, pearls = [0,0], current = 0, turn = 0, isOver = false, winner = null.
- legalMoves(): isOver면 []. vals = 손의 서로 다른 값(new Set). 빈 해협 e(0~39 순서)마다 vals 각각 {edge:e, v}.
- islandSums(i): [0,0]에 ISLAND_EDGES[i]의 차 있는 해협마다 sums[t.p] += t.v.
- play(move): move가 없거나 isOver거나 edges[move.edge]가 null이 아니거나(범위 밖 포함) 손에 move.v가 없으면 상태 변경 없이 throw new Error('Illegal move').
  p = current. edges[edge] = {p, v}; hands[p]에서 v 하나 splice; turn++; events.push({type:'place', player:p, edge, v}).
  bags[p]가 비어 있지 않으면 hands[p].push(bags[p].pop()); events.push({type:'draw', player:p}).
  extra = false. EDGES[edge].islands 의 각 섬 i에 대해: owner[i] === null 이고 ISLAND_EDGES[i] 네 칸이 모두 차 있으면
    s = islandSums(i); owner[i] = s[0] > s[1] ? 0 : s[1] > s[0] ? 1 : 2; bonus[i]가 'pearl'이면 pearls[p]++, 'light'이면 extra = true;
    events.push({type:'claim', island:i, owner:owner[i], sums:s, bonus:bonus[i], completer:p}).
  turn === 40 이면(모든 해협 참): isOver = true; winner = 아래 규칙; events.push({type:'gameOver', winner}); return events.
  extra 이고 hands[p].length > 0 이면 events.push({type:'extra', player:p}) 하고 current 그대로.
  아니면 다음 = 1-p; hands[1-p].length > 0 이면 current = 1-p, 아니면 current = p.
  return events.
- scores(): [0,1].map(p => { islands = owner 중 p인 수; return { islands, pearls: pearls[p], total: islands + pearls[p] }; }).
- winner: s = scores(); total이 다르면 큰 쪽, 아니면 islands가 다르면 큰 쪽, 아니면 null.
- clone(): Object.create(IsleGame.prototype)에 edges(각 객체 복사), owner, bonus, hands, bags, pearls 배열 복사와 current, turn, isOver, winner, _rngState 복사.

## 설계서
# #14 군도 쟁탈 (Isle Claim) — 규칙·엔진 설계서

> 독자 게임. "영역 사이 경계에 숫자 영향력 타일을 놓고, 영역이 둘러싸이면 합이 큰 쪽이 차지" 계열 메커니즘이지만
> 4×4 군도판·양쪽 섬에 동시에 계산되는 해협 타일·완성자 보너스(진주/등대/폭풍)·개인 주머니 규칙과 테마는 새로 설계했다.

## 테마
열여섯 섬이 4×4로 늘어선 군도. 나는 **산호 함대**(좌석 0, 선, 붉은 깃발), 상대는 **청람 함대**(좌석 1, 푸른 깃발).
섬 둘레 바닷길(해협)에 **깃발 타일**을 꽂아 세력을 겨룬다.

## 구성
- 섬 16개: 4×4 격자, 섬 번호 i = r*4 + c.
- 해협 40칸: 섬의 네 변. 가로 해협 h(r,c) r=0..4, c=0..3 (섬 (r,c)의 위 변, r=4는 맨 아래 줄 섬의 아래 변) → 20칸,
  세로 해협 v(r,c) r=0..3, c=0..4 (섬 (r,c)의 왼 변, c=4는 맨 오른쪽 섬의 오른 변) → 20칸.
  - 바깥 해협(판 가장자리) 16칸은 섬 1개에만, 안쪽 해협 24칸은 **양옆 섬 2개 모두**에 계산된다.
- 깃발 타일: 각자 20개, 값 1×3, 2×4, 3×5, 4×4, 5×3, 6×1 (합 63). 각자 **주머니**에서 섞어 뽑는다.
- 손패: 늘 2개(주머니가 비면 줄어듦). 상대 손패는 숨김, **주머니에 남은 값 구성은 공개**.
- 섬 보너스 칩 16개(판마다 무작위 배치, 처음부터 공개): **진주** 8, **등대** 5, **폭풍** 3.

## 진행
1. 내 차례: 손의 타일 하나를 **빈 해협 아무 곳**에 놓고, 주머니에서 1개 보충.
2. 섬의 네 해협이 모두 차면 그 섬이 **결판**: 섬에 닿은 타일 값의 합을 좌석별로 비교해 **큰 쪽이 섬을 차지**. 같으면 **아무도 못 가짐**(무주도).
3. 섬을 결판낸 사람(마지막 해협을 채운 사람)은 그 섬의 보너스를 받는다(차지한 사람과 무관):
   - **진주**: +1점. **등대**: 즉시 한 번 더 둔다. **폭풍**: 없음.
   - 한 수로 두 섬이 동시에 결판나면 둘 다 처리(등대가 둘이어도 추가 차례는 한 번).
4. 둘 곳이 있는데 손이 빈 경우는 없다(타일 40개 = 해협 40칸). 내 타일이 다 떨어지면 상대가 남은 타일을 연달아 놓는다.
5. 해협 40칸이 모두 차면 끝. **점수 = 차지한 섬 수 + 진주**. 동점이면 차지한 섬 수 → 무승부.

## 실력 요소
- 안쪽 해협 타일은 두 섬에 동시에 힘을 보탠다 → 어디에 큰 수를 쓸지.
- 섬의 마지막 해협을 언제 채울지(결판 타이밍, 진주·등대 보너스, 상대에게 완성 기회 주지 않기).
- 공개된 주머니 구성으로 상대가 낼 수 있는 값을 계산.
- 랜덤: 주머니에서 뽑는 순서, 보너스 배치.

## 엔진 API (UMD: 전역 `IsleEngine`)
```js
const { IsleGame, N, EDGES, ISLAND_EDGES, TILESET, BONUS } = IsleEngine;
// N=4, EDGES[e] = { kind:'h'|'v', r, c, islands:[i...] } (1개 또는 2개), e: h는 r*4+c (0~19), v는 20 + r*5 + c (20~39)
// ISLAND_EDGES[i] = [위 h, 아래 h, 왼 v, 오른 v] 해협 번호, TILESET = [1,1,1,2,2,2,2,3,3,3,3,3,4,4,4,4,5,5,5,6], BONUS = ['pearl','light','storm']
const g = new IsleGame({ seed });
g.edges[e]     // null | { p, v }
g.owner[i]     // null(미결) | 0 | 1 | 2(무주)
g.bonus[i]     // 'pearl' | 'light' | 'storm'
g.hands[p]; g.bags[p] /* 뽑기는 pop */; g.pearls[p]; g.current; g.turn /* 놓은 타일 수 */
g.isOver; g.winner /* 0|1|null */
g.legalMoves()   // [{edge, v}] 빈 해협 × 손의 서로 다른 값. 끝났으면 []
g.islandSums(i)  // [합0, 합1]
g.play(move)     // 불법이면 throw(상태 그대로). 이벤트:
                 //  {type:'place',player,edge,v}, {type:'draw',player}, {type:'claim',island,owner,sums,bonus,completer},
                 //  {type:'extra',player}(등대), {type:'gameOver',winner}
g.scores()       // [{islands, pearls, total}]
g.clone()
```
- 차례 넘김: 등대 보너스가 있었고 지금 사람 손에 타일이 있으면 지금 사람 계속. 아니면 상대(상대 손이 비었으면 지금 사람).

## 화면 (360×740 한 화면)
헤더 → 상대 줄(청람, 손패 뒷면 2개, 주머니 남은 값 표, 진주 수) → 4×4 군도판(섬 = 보너스 아이콘·결판 깃발, 해협 = 놓인 타일 숫자/빈칸) →
상태줄 → 내 줄(손패 타일 2개, 주머니 표, 진주 수, 점수).
타일 고르기 → 빈 해협이 빛남 → 해협 탭 = 놓기. 섬을 누르면 지금 합(내/상대) 말풍선.

## AI 계약 (agy)
`IsleAI.choose(game, rng, weights)`, `DEFAULT_WEIGHTS`, `FEATURES`. 기본 AI는 랜덤 상대 90% 이상.

## 튜토리얼(필수)
정해 둔 판으로: ① 해협에 타일 놓기 ② 안쪽 해협은 두 섬에 계산 ③ 섬 결판(합 비교) ④ 진주·등대 보너스 ⑤ 점수·끝.

## 테스트 (이 파일이 통과해야 함: node ../../tests/isle-sim-eval.mjs)
```js
// 군도 쟁탈 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/isle-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { IsleGame, N, EDGES, ISLAND_EDGES, TILESET } = require('../isle/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ e: g.edges, o: g.owner, b: g.bonus, h: g.hands, g: g.bags, pe: g.pearls, c: g.current, t: g.turn, x: g.isOver, w: g.winner, s: g._rngState });

// 1. 판 구조
check('N 4', N === 4);
check('해협 40칸', EDGES.length === 40);
check('바깥 16 · 안쪽 24', EDGES.filter((e) => e.islands.length === 1).length === 16 && EDGES.filter((e) => e.islands.length === 2).length === 24);
check('섬마다 해협 4칸', ISLAND_EDGES.length === 16 && ISLAND_EDGES.every((a) => a.length === 4 && new Set(a).size === 4));
check('섬-해협 서로 일치', ISLAND_EDGES.every((a, i) => a.every((e) => EDGES[e].islands.includes(i))));
check('섬 0 해협 = [0,4,20,21]', JSON.stringify(ISLAND_EDGES[0]) === '[0,4,20,21]');
check('해협 21은 섬 0·1', JSON.stringify(EDGES[21].islands.slice().sort()) === '[0,1]');
check('해협 4는 섬 0·4', JSON.stringify(EDGES[4].islands.slice().sort((a, b) => a - b)) === '[0,4]');
check('타일 구성', TILESET.length === 20 && TILESET.reduce((a, b) => a + b, 0) === 63);

// 2. 새 게임
{
  const g = new IsleGame({ seed: 1 });
  check('손 2 · 주머니 18', g.hands.every((h) => h.length === 2) && g.bags.every((b) => b.length === 18));
  check('타일 구성 보존', [0, 1].every((p) => [...g.hands[p], ...g.bags[p]].sort((a, b) => a - b).join() === TILESET.slice().sort((a, b) => a - b).join()));
  const cnt = (k) => g.bonus.filter((x) => x === k).length;
  check('보너스 진주8 등대5 폭풍3', cnt('pearl') === 8 && cnt('light') === 5 && cnt('storm') === 3);
  check('시드마다 다른 보너스', JSON.stringify(new IsleGame({ seed: 2 }).bonus) !== JSON.stringify(g.bonus) || JSON.stringify(new IsleGame({ seed: 3 }).bonus) !== JSON.stringify(g.bonus));
  check('같은 시드는 같은 판', snap(new IsleGame({ seed: 1 })) === snap(g));
  check('선은 좌석 0, 미결', g.current === 0 && g.owner.every((o) => o === null) && g.pearls[0] === 0);
  const ms = g.legalMoves();
  check('첫 수 = 40칸 × 서로 다른 값', ms.length === 40 * new Set(g.hands[0]).size);
  const ev = g.play(ms[0]);
  check('place·draw 이벤트', ev.some((e) => e.type === 'place' && e.player === 0) && ev.some((e) => e.type === 'draw'));
  check('보충 후 손 2 · 주머니 17', g.hands[0].length === 2 && g.bags[0].length === 17 && g.turn === 1);
  check('차례 넘어감', g.current === 1);
}

// 섬 0을 하나만 남기고 채우는 도우미: p0 위(3)·아래(4), p1 왼(5)
function nearIsland0(bonus) {
  const g = new IsleGame({ seed: 9 });
  g.edges[0] = { p: 0, v: 3 }; g.edges[4] = { p: 0, v: 4 }; g.edges[20] = { p: 1, v: 5 };
  g.bonus[0] = bonus; g.current = 1; g.hands[1] = [1, 2]; g.turn = 3;
  return g;
}

// 3. 결판
{
  const g = nearIsland0('storm');
  check('미결 상태 합', JSON.stringify(g.islandSums(0)) === '[7,5]');
  const ev = g.play({ edge: 21, v: 1 });
  const cl = ev.find((e) => e.type === 'claim');
  check('결판 이벤트', cl && cl.island === 0 && cl.owner === 0 && cl.completer === 1 && JSON.stringify(cl.sums) === '[7,6]');
  check('주인 기록', g.owner[0] === 0 && g.owner[1] === null);
  check('안쪽 해협은 옆 섬에도 계산', JSON.stringify(g.islandSums(1)) === '[0,1]');
  check('폭풍: 차례 넘어감', g.current === 0);
  const sc = g.scores();
  check('점수 = 섬 + 진주', sc[0].islands === 1 && sc[0].total === 1 && sc[1].total === 0);
}
{
  const g = nearIsland0('storm');
  g.play({ edge: 21, v: 2 });
  check('동점은 무주(2)', g.owner[0] === 2);
}
{
  const g = nearIsland0('pearl');
  g.play({ edge: 21, v: 1 });
  check('진주는 완성자에게', g.pearls[1] === 1 && g.pearls[0] === 0 && g.scores()[1].total === 1);
}
{
  const g = nearIsland0('light');
  const ev = g.play({ edge: 21, v: 1 });
  check('등대: 완성자가 한 번 더', g.current === 1 && ev.some((e) => e.type === 'extra' && e.player === 1));
}
// 4. 한 수로 두 섬
{
  const g = nearIsland0('storm');
  g.bonus[1] = 'storm';
  g.edges[1] = { p: 1, v: 2 }; g.edges[5] = { p: 1, v: 2 }; g.edges[22] = { p: 0, v: 1 }; // 섬 1: 위·아래·오른
  const ev = g.play({ edge: 21, v: 2 });
  const cls = ev.filter((e) => e.type === 'claim');
  check('두 섬 동시 결판', cls.length === 2 && g.owner[0] === 2 && g.owner[1] === 1);
}
// 5. 불법 수
{
  const g = nearIsland0('storm');
  const before = snap(g);
  let t1 = false, t2 = false;
  try { g.play({ edge: 0, v: 1 }); } catch (e) { t1 = true; }
  try { g.play({ edge: 21, v: 6 }); } catch (e) { t2 = true; }
  check('찬 해협·없는 값은 throw', t1 && t2);
  check('불법 수 뒤 상태 그대로', snap(g) === before);
}
// 6. clone
{
  const g = new IsleGame({ seed: 5 });
  for (let k = 0; k < 7; k++) g.play(g.legalMoves()[(k * 13) % g.legalMoves().length]);
  const c = g.clone();
  check('clone 같은 상태', snap(c) === snap(g));
  const m = g.legalMoves()[3]; g.play(m); c.play(m);
  check('clone 뒤 같은 결과(보충 포함)', snap(c) === snap(g));
}

// 7. 무작위 대국 불변식
let bad = 0, games = 0, firstWins = 0, draws = 0, extras = 0, ties = 0;
for (let s = 0; s < 1500; s++) {
  const g = new IsleGame({ seed: s * 11 + 3 });
  let r = s + 5; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647);
  let guard = 0;
  while (!g.isOver && guard++ < 100) {
    const ms = g.legalMoves();
    if (!ms.length) { bad++; console.log('  ✗ 수가 없음', s); break; }
    const ev = g.play(ms[Math.floor(rnd() * ms.length)]);
    extras += ev.filter((e) => e.type === 'extra').length;
    for (let i = 0; i < 16; i++) {
      const full = ISLAND_EDGES[i].every((e) => g.edges[e]);
      if (full !== (g.owner[i] !== null)) { bad++; console.log('  ✗ 결판 불일치', s, i); }
    }
    for (const p of [0, 1]) {
      const placed = g.edges.filter((e) => e && e.p === p).length;
      if (placed + g.hands[p].length + g.bags[p].length !== 20) { bad++; console.log('  ✗ 타일 수', s, p); }
      if (g.hands[p].length > 2) { bad++; }
    }
  }
  if (!g.isOver) { bad++; console.log('  ✗ 안 끝남', s); continue; }
  games++;
  if (g.edges.some((e) => !e) || g.turn !== 40 || g.owner.some((o) => o === null)) { bad++; console.log('  ✗ 끝 상태', s); }
  ties += g.owner.filter((o) => o === 2).length;
  const sc = g.scores();
  const exp = sc[0].total !== sc[1].total ? (sc[0].total > sc[1].total ? 0 : 1) : sc[0].islands !== sc[1].islands ? (sc[0].islands > sc[1].islands ? 0 : 1) : null;
  if (g.winner !== exp) { bad++; console.log('  ✗ 승자', s); }
  if (g.legalMoves().length) bad++;
  if (g.winner === 0) firstWins++; if (g.winner === null) draws++;
}

console.log('\n=== 군도 쟁탈 엔진 검증 ===');
console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 선 승리 ${firstWins}, 무승부 ${draws}, 등대 추가 차례 ${extras}, 무주도 ${ties}`);
console.log(`• 불변식 실패 건수: ${bad}건 → ${bad ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !bad;
console.log(`ISLE EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${bad} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
```
