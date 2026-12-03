# 작업: lantern/js/engine.js 작성

아래 설계서의 '엔진 API'를 정확히 구현한 순수 JS UMD 파일 engine.js 하나를 쓴다. 외부 의존 없음.
UMD 형식: (function (root) { 'use strict'; ... const api = {...}; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.LanternEngine = api; }(typeof self !== 'undefined' ? self : this));
RNG는 다음과 같이 상태로 굴린다: _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } , seed는 opts.seed>>>0, _rngState=seed. 덱 셔플은 Fisher-Yates(뒤에서부터)로 좌석 0 덱 먼저, 좌석 1 덱 다음. 손패는 각 덱에서 pop 2번.
play(move): 먼저 legalMoves()에 {cell, v}가 있는지 확인하고 없으면 상태 변경 없이 throw. 손패에서 그 밝기 카드 1장을 빼고 played에 넣고 board[cell]={p,v}, 덱이 있으면 pop해 손패 보충(draw 이벤트), turn++. 승리 판정(longestLine(p) >= 4 이면 winLine을 4칸(그 줄의 연속 칸 중 방금 놓은 칸을 포함한 4칸)으로 채우고 끝). 아니면 _advance: 다음 사람이 legal 있으면 넘기고 passes=0, 없으면 pass 이벤트 넣고 지금 사람이 legal 있으면 지금 사람이 계속, 둘 다 없으면 소진 판정으로 끝(winner 비교: longest → cells → sum → null).
legalMoves: isOver면 []. 판이 비었으면 가운데 칸에만. 아니면 각 칸에 대해: 빈칸이면 이웃 중 카드가 있는 칸이 하나라도 있어야 함, 카드가 있으면 v > 맨 위 v. 손패의 서로 다른 밝기마다 {cell, v}.
longestLine(p): 3축 방향 [[1,0],[0,1],[1,-1]] 각각에 대해 직선 연속 최대 길이.
clone(): 모든 배열을 복사한 새 LanternGame(Object.create(LanternGame.prototype)).

## 설계서
# #12 등롱 잇기 (Lantern Lines) — 규칙·엔진 설계서

> 독자 게임. "숫자 카드를 이웃에 놓고, 더 큰 숫자로 덮고, 같은 색 4개를 한 줄로 잇기" 메커니즘 계열이지만
> 육각 호수판·2장 손패·공개 카드 계산·소진 판정 등 규칙과 테마는 새로 설계했다.

## 테마
밤 호수에 띄우는 등롱. 나는 **주홍 등롱**(좌석 0, 선), 상대는 **청록 등롱**(좌석 1). 숫자는 등롱의 밝기(1~9).
밝은 등롱은 어두운 등롱 위에 띄워 가릴 수 있다. 같은 빛깔 등롱 **4개가 한 줄**로 이어지면 승리.

## 구성
- 판: 육각 칸 37개(중심에서 반지름 3인 육각형). 좌표는 축 좌표 (q, r), 조건 `|q| ≤ 3, |r| ≤ 3, |q + r| ≤ 3`.
- 각자 카드 18장: 밝기 1~9 각 2장. 게임 시작 때 시드로 섞는다.
- 손패 2장. 카드를 내면 덱 맨 위에서 1장 보충(덱이 비면 보충 없음).

## 진행
1. 첫 수(좌석 0)는 반드시 **가운데 칸 (0,0)** 에 놓는다.
2. 그다음부터 차례마다 손패 2장 중 1장을 골라 놓는다. 놓을 수 있는 칸:
   - **빈칸**: 이미 놓인 카드(어느 색이든)와 **변으로 이웃**한 칸.
   - **덮기**: 이미 카드가 있는 칸 — 맨 위 카드보다 **밝기가 큰**(같으면 불가) 카드로 덮는다. 색은 상관없다(내 것도 덮을 수 있다). 덮인 카드는 사라진 것으로 본다(맨 위만 의미 있음).
3. **승리**: 놓은 직후 판에서 맨 위가 내 색인 칸이 육각 직선(3축 중 하나)으로 **4개 연속** 이어지면 즉시 승리.
4. **패스**: 놓을 곳이 없거나 손패가 비면 차례를 넘긴다. 두 사람 연속 패스면 끝.
5. **소진 판정**(아무도 4줄을 못 만들고 끝났을 때):
   ① 내 색 맨 위 카드로 만든 **가장 긴 직선** 길이가 긴 쪽 승 → ② 같으면 **맨 위가 내 색인 칸 수** → ③ 같으면 **맨 위 밝기 합** → ④ 그래도 같으면 무승부.

## 실력 요소
- 손패 2장 중 선택(지금 쓸 카드 vs 아껴 둘 큰 카드).
- 상대가 낸 카드는 모두 공개 → 상대 덱에 남은 밝기를 계산할 수 있다(화면에 "남은 카드" 표시).
- 상대의 3줄을 끊으려면 그 줄 끝 칸을 내 카드로 막거나, 줄 가운데 카드를 더 큰 카드로 덮는다. 9는 아무도 못 덮는다.

## 엔진 API (UMD: 브라우저 전역 `LanternEngine`, Node `module.exports`)
```js
const { LanternGame, CELLS, RADIUS, DIRS, cellIndex, neighbors } = LanternEngine;
// CELLS: 37개 {q, r} 배열(정렬: r 오름차순, 같은 r이면 q 오름차순). cellIndex(q, r) → 인덱스 또는 -1
// DIRS: 축 좌표 6방향 [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]]
// neighbors(i) → 이웃 칸 인덱스 배열
const g = new LanternGame({ seed });
g.board      // 길이 37, 각 칸 null | { p: 0|1, v: 1..9 }  (맨 위 카드만)
g.hands      // [[v, v], [v, v]]  손패 밝기 배열
g.decks      // [[...], [...]]    남은 덱(끝이 맨 위: pop으로 뽑음)
g.played     // [[...], [...]]    지금까지 낸 밝기(공개 정보)
g.current    // 0 | 1
g.turn       // 놓은 수(패스 제외)
g.passes     // 연속 패스 수
g.isOver; g.winner /* 0|1|null */; g.endReason /* 'line'|'exhausted' */; g.winLine /* 칸 인덱스 4개 또는 [] */
g.legalMoves()        // [{ cell, v }] — 같은 밝기 2장이면 한 번만. 놓을 곳이 없으면 []
g.play(move)          // 불법이면 상태를 바꾸지 않고 throw. 반환: 이벤트 배열
                      //   {type:'place', player, cell, v, covered: null|{p,v}}, {type:'draw', player}
                      //   {type:'pass', player}, {type:'gameOver', winner, reason, line}
g.longestLine(p)      // 맨 위가 p색인 칸들의 가장 긴 직선 길이
g.scores()            // [{ longest, cells, sum }, ...]
g.clone()             // 깊은 복사(RNG 상태 포함, 이후 같은 수 → 같은 결과)
```
- 시드 RNG: mulberry32를 `_rngState`로 굴린다(다른 게임 엔진과 같은 방식).
- 차례 진행: `play` 뒤 다음 사람에게 넘긴다. 다음 사람이 둘 수 없으면 자동으로 `pass` 이벤트를 넣고 다시 넘긴다.
  두 사람 모두 둘 수 없으면 소진 판정으로 끝낸다.
- 덱 소진 + 손패 소진 = 둘 수 없음.

## 화면(360×740 한 화면, 스크롤 없음)
- 위: 헤더(허브·소리·규칙·새 게임) → 상대 줄(청록, 손패 2장은 뒷면, 남은 카드 9칸 표: 밝기별 남은 수)
- 가운데: 육각 호수판(37칸, 가로 폭 맞춤). 놓을 수 있는 칸은 금빛 테두리, 덮기 가능 칸은 점선 표시. 이긴 줄은 빛남.
- 아래: 내 손패 2장(카드 → 칸 탭 = 놓기), 내 남은 카드 표, 상태줄.
- 설정: 상대 AI(기본 / 🧠 연구소 / 내 학습), 시작, 🎓 튜토리얼.

## AI 계약 (agy 담당)
`LanternAI.choose(game, rng, weights)` → 합법 수. `DEFAULT_WEIGHTS`, `FEATURES` 내보내기(전략 연구소 학습용).
기본 AI는 랜덤 상대에게 90% 이상 승리, 합법 수만 둠, 게임 상태를 바꾸지 않음.

## 튜토리얼(필수)
정해 둔 손패로 5~6단계: ① 판·색·밝기 ② 이웃 칸에 놓기 ③ 큰 숫자로 덮기(상대 3줄 끊기) ④ 4줄 완성 승리 ⑤ 소진 판정·남은 카드 읽기.

## 통과해야 할 테스트 (tests/lantern-sim-eval.mjs)
```js
// 등롱 잇기 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/lantern-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../lantern/js/engine.js');
const { LanternGame, CELLS, cellIndex, neighbors, DIRS } = E;

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ b: g.board, h: g.hands, d: g.decks, p: g.played, c: g.current, t: g.turn, o: g.isOver, s: g._rngState });
const C = (q, r) => cellIndex(q, r);

// 1. 판 구조
check('칸 37개', CELLS.length === 37);
check('가운데 칸 존재', C(0, 0) >= 0);
check('판 밖은 -1', C(4, 0) === -1 && C(2, 2) === -1);
check('가운데 이웃 6칸', neighbors(C(0, 0)).length === 6);
check('모서리 이웃 3칸', neighbors(C(3, 0)).length === 3);
check('DIRS 6방향', Array.isArray(DIRS) && DIRS.length === 6);

// 2. 새 게임
{
  const g = new LanternGame({ seed: 1 });
  check('손패 2장씩', g.hands[0].length === 2 && g.hands[1].length === 2);
  check('덱 16장씩', g.decks[0].length === 16 && g.decks[1].length === 16);
  const all0 = [...g.hands[0], ...g.decks[0]].sort((a, b) => a - b).join();
  check('카드 구성 1~9 각 2장', all0 === '1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9');
  check('선은 좌석 0', g.current === 0 && !g.isOver);
  const ms = g.legalMoves();
  check('첫 수는 가운데만', ms.length > 0 && ms.every((m) => m.cell === C(0, 0)));
  check('같은 밝기 중복 없음', new Set(ms.map((m) => m.v)).size === ms.length);
  const ev = g.play(ms[0]);
  check('place 이벤트', ev.some((e) => e.type === 'place' && e.cell === C(0, 0) && e.player === 0));
  check('보충 후 손패 2장', g.hands[0].length === 2 && g.decks[0].length === 15);
  check('차례 넘어감', g.current === 1);
  const m2 = g.legalMoves();
  const nb = new Set(neighbors(C(0, 0)));
  check('둘째 수는 이웃 빈칸 또는 덮기', m2.every((m) => nb.has(m.cell) || (m.cell === C(0, 0) && m.v > g.board[C(0, 0)].v)));
  check('이웃 6칸 모두 후보', [...nb].every((c) => m2.some((m) => m.cell === c)));
}

// 3. 덮기 규칙: 같은 밝기 불가, 큰 밝기만
{
  const g = new LanternGame({ seed: 2 });
  g.board[C(0, 0)] = { p: 0, v: 5 }; g.turn = 1; g.current = 1; g.hands[1] = [5, 6];
  const cov = g.legalMoves().filter((m) => m.cell === C(0, 0));
  check('5는 5를 못 덮음, 6은 덮음', cov.length === 1 && cov[0].v === 6);
  const before = snap(g);
  let threw = false;
  try { g.play({ cell: C(0, 0), v: 5 }); } catch (e) { threw = true; }
  check('불법 수는 throw', threw);
  check('불법 수 뒤 상태 그대로', snap(g) === before);
  const ev = g.play({ cell: C(0, 0), v: 6 });
  const pl = ev.find((e) => e.type === 'place');
  check('덮은 카드 기록', pl && pl.covered && pl.covered.p === 0 && pl.covered.v === 5);
  check('맨 위가 바뀜', g.board[C(0, 0)].p === 1 && g.board[C(0, 0)].v === 6);
  check('낸 카드 공개 기록', g.played[1].includes(6));
}

// 4. 4줄 승리 (q축 방향 직선)
{
  const g = new LanternGame({ seed: 3 });
  g.board[C(-1, 0)] = { p: 0, v: 2 }; g.board[C(0, 0)] = { p: 0, v: 3 }; g.board[C(1, 0)] = { p: 0, v: 4 };
  g.board[C(0, 1)] = { p: 1, v: 2 }; g.board[C(0, -1)] = { p: 1, v: 2 };
  g.turn = 5; g.current = 0; g.hands[0] = [7, 1];
  check('3줄은 아직 승리 아님', !g.isOver && g.longestLine(0) === 3);
  const ev = g.play({ cell: C(2, 0), v: 7 });
  check('4개 이으면 즉시 승리', g.isOver && g.winner === 0 && g.endReason === 'line');
  check('winLine 4칸', Array.isArray(g.winLine) && g.winLine.length === 4 && g.winLine.includes(C(2, 0)) && g.winLine.includes(C(-1, 0)));
  check('gameOver 이벤트', ev.some((e) => e.type === 'gameOver' && e.winner === 0));
  check('끝난 뒤 legalMoves 비어 있음', g.legalMoves().length === 0);
}

// 5. 대각 축(r축)과 덮어서 끊기
{
  const g = new LanternGame({ seed: 4 });
  g.board[C(0, -1)] = { p: 1, v: 2 }; g.board[C(0, 0)] = { p: 1, v: 3 }; g.board[C(0, 1)] = { p: 1, v: 4 };
  check('r축 3줄 인식', g.longestLine(1) === 3);
  g.turn = 3; g.current = 0; g.hands[0] = [4, 8];
  g.play({ cell: C(0, 0), v: 8 });
  check('가운데를 덮으면 줄이 끊김', g.longestLine(1) === 1 && !g.isOver);
  const sc = g.scores();
  check('scores 형식', sc.length === 2 && sc[0].cells === 1 && sc[1].cells === 2 && sc[0].sum === 8 && sc[1].sum === 6);
}

// 6. clone 결정성
{
  const g = new LanternGame({ seed: 5 });
  for (let k = 0; k < 6; k++) g.play(g.legalMoves()[k % g.legalMoves().length]);
  const c = g.clone();
  check('clone 같은 상태', snap(c) === snap(g));
  const m = g.legalMoves()[0];
  g.play(m); c.play(m);
  check('clone 뒤 같은 수 → 같은 결과(보충 카드 포함)', snap(c) === snap(g));
}

// 7. 무작위 대국 불변식
let bad = 0, games = 0, lineWins = 0, exhausted = 0, draws = 0, firstWins = 0;
for (let s = 0; s < 1500; s++) {
  const g = new LanternGame({ seed: s * 7 + 1 });
  let r = s + 11; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647);
  let guard = 0, places = [0, 0];
  while (!g.isOver && guard++ < 200) {
    const ms = g.legalMoves();
    if (!ms.length) { bad++; console.log('  ✗ 끝나지 않았는데 둘 수가 없음', s); break; }
    const m = ms[Math.floor(rnd() * ms.length)];
    const ev = g.play(m);
    for (const e of ev) if (e.type === 'place') places[e.player]++;
    for (const p of [0, 1]) {
      const n = g.hands[p].length + g.decks[p].length + g.played[p].length;
      if (n !== 18) { bad++; console.log('  ✗ 카드 수', s, p, n); break; }
      if (g.played[p].length !== places[p]) { bad++; console.log('  ✗ played 기록', s); break; }
    }
    if (g.hands[0].length > 2 || g.hands[1].length > 2) { bad++; break; }
  }
  if (!g.isOver) { bad++; console.log('  ✗ 안 끝남', s); continue; }
  games++;
  if (g.endReason === 'line') { lineWins++; if (g.longestLine(g.winner) < 4) { bad++; console.log('  ✗ 승리 줄 없음', s); } if (g.winner === 0) firstWins++; }
  else if (g.endReason === 'exhausted') { exhausted++; if (g.winner === null) draws++; if (g.longestLine(0) >= 4 || g.longestLine(1) >= 4) { bad++; console.log('  ✗ 4줄 있는데 소진 판정', s); } }
  else { bad++; console.log('  ✗ endReason', g.endReason); }
}

console.log('\n=== 등롱 잇기 엔진 검증 ===');
console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 4줄 승리 ${lineWins}, 소진 판정 ${exhausted}(무승부 ${draws}), 선 승리 ${firstWins}`);
console.log(`• 불변식 실패 건수: ${bad}건 → ${bad ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !bad;
console.log(`LANTERN EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${bad} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
```
