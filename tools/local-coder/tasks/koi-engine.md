# 작업: koi/js/engine.js 작성

아래 설계서의 '엔진 API'를 정확히 구현한 순수 JS UMD 파일 engine.js 하나를 쓴다. 외부 의존 없음.
UMD: (function (root) { 'use strict'; ... const api = { KoiGame, SIZE: 7, COLORS: 7 }; if (typeof module !== 'undefined' && module.exports) module.exports = api; root.KoiEngine = api; }(typeof self !== 'undefined' ? self : this));

구현 지침(이대로 하면 테스트가 통과한다):
- RNG: this._rngState = opts.seed >>> 0; _rand() { let a = (this._rngState = (this._rngState + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
- 셔플 함수 shuffle(n): [0..n-1]을 Fisher-Yates(뒤에서부터, k = floor(_rand()*(j+1)))로 섞은 배열.
- 색 배치: rowP = shuffle(7), colP = shuffle(7), colorP = shuffle(7); colors[r][c] = colorP[(rowP[r] * 3 + colP[c]) % 7]. (7과 3이 서로소라 라틴 방진이 된다.)
- 연꽃: lr = _rand() < 0.5 ? 2 : 4; lc = floor(_rand()*7); lotus = [[lr, lc], [6 - lr, 6 - lc]].
- 잉어: pieces[0][i] = { r: 6, c: i, color: colors[6][i] }, pieces[1][i] = { r: 0, c: i, color: colors[0][i] } (i = 0..6).
- 상태: ripples=[1,1], current=0, forced=null, blockStreak=0, lastMover=null, isOver=false, winner=null, endReason=null.
- _pieceMoves(p, i): 잉어 k = pieces[p][i]; dr = p === 0 ? -1 : 1; dc 는 -1, 0, 1 세 방향. 각 방향마다 step=1부터: nr = k.r + dr*step, nc = k.c + dc*step; 판 밖이면 중단; 어떤 잉어(양쪽 모두)가 있으면 중단; 연꽃 칸이면 그 칸은 건너뛰고(목록에 넣지 않고) 계속; 아니면 {piece:i, r:nr, c:nc} 추가하고 계속.
- legalMoves(): isOver면 []. forced === null 이면 내 모든 잉어의 수에 ripple:false. 아니면 fi = pieces[current].findIndex(k => k.color === forced); fi의 수에 ripple:false; ripples[current] > 0 이면 fi가 아닌 다른 잉어들의 수에 ripple:true. 이렇게 모은 목록이 비어 있으면 [{ type: 'stay' }].
- play(move): legalMoves()에서 같은 수(stay면 type, 아니면 piece·r·c·ripple 모두 같음)를 찾고 없으면 상태 변경 없이 throw new Error('Illegal move').
  - stay: fi 잉어 제자리. events [{type:'blocked', player: current, piece: fi}]. blockStreak++; forced = colors[k.r][k.c] (막힌 잉어가 선 칸 색). blockStreak >= 2 이면 isOver=true, endReason='deadlock', winner = lastMover === null ? 1 - current : 1 - lastMover, gameOver 이벤트. 아니면 current = 1 - current.
  - 이동: from={r,c}, 잉어 위치 갱신, ripple이면 ripples[current]--, lastMover=current, blockStreak=0, forced = colors[r][c]. 이벤트 {type:'move', player, piece, from, to:{r,c}, ripple}. 도착 행이 끝줄(좌석0은 0행, 좌석1은 6행)이면 isOver, winner=current, endReason='goal', {type:'gameOver', winner, reason:'goal'}. 아니면 current = 1 - current.
  - 이벤트 배열을 반환.
- clone(): Object.create(KoiGame.prototype) 에 colors(행 복사), lotus(복사), pieces(객체 복사), ripples 등 모든 필드와 _rngState 복사.

## 설계서
# #13 물빛 정원 (Koi Garden) — 규칙·엔진 설계서

> 독자 게임. "말이 멈춘 칸의 색이 상대가 움직일 말을 정한다" 색 연쇄 추격 메커니즘 계열이지만,
> 7×7 판·판마다 바뀌는 색 배치·연꽃 칸·물결(1회 자유 이동) 규칙과 테마는 새로 설계했다.

## 테마
일곱 빛깔 연못. 나는 **금빛 잉어**(좌석 0, 선, 아래쪽에서 출발), 상대는 **먹빛 잉어**(좌석 1, 위쪽에서 출발).
잉어는 물살을 거슬러 **앞으로만** 헤엄친다. 내 잉어 하나가 **상대 쪽 끝줄**에 닿으면 승리.

## 구성
- 판 7×7. 칸마다 7색 중 하나(0 홍, 1 주황, 2 노랑, 3 초록, 4 하늘, 5 남, 6 보라).
  각 행·각 열에 7색이 한 번씩(라틴 방진). **판마다 시드로 새 배치**: 순환 방진 `(r*3 + c) % 7`의 행·열·색을 각각 섞는다.
- 연꽃 칸 2개: 3행(가운데 행)을 제외한 2~4행 중 점대칭 위치 한 쌍 `(r,c)`, `(6-r,6-c)`(가운데 (3,3) 제외). 잉어는 연꽃 칸에 **멈출 수 없지만 지나갈 수는 있다**.
- 잉어 각 7마리. 좌석 0은 6행, 좌석 1은 0행에 한 마리씩. **잉어의 색 = 시작 칸의 색**(그래서 판마다 순서가 다르다).
- 물결 토큰 각 1개.

## 진행
1. 이동: 잉어는 **앞쪽**(좌석 0은 위로 r 감소, 좌석 1은 아래로 r 증가)으로 직선 또는 앞 대각선으로 **원하는 만큼** 간다. 다른 잉어를 뛰어넘을 수 없고, 잉어가 있는 칸·연꽃 칸에는 멈출 수 없다. 0칸 이동은 이동이 아니다.
2. 첫 수: 좌석 0이 아무 잉어나 고른다.
3. 그다음: 직전에 움직인 잉어가 **멈춘 칸의 색**과 같은 색의 **상대 잉어**를 상대가 움직여야 한다(지정 잉어).
4. **물결**(각자 한 판에 1번): 지정 잉어 대신 **내 아무 잉어**나 움직인다. 이 경우에도 다음 지정 색은 멈춘 칸의 색.
5. **막힘**: 지정 잉어가 움직일 수 없고 물결도 안 쓰면(또는 물결으로도 둘 곳이 없으면) 그 잉어는 제자리(이동 0)로 차례가 끝나고,
   다음 지정 색은 **그 잉어가 서 있는 칸의 색** → 상대가 그 색 잉어를 움직인다.
6. **교착**: 막힘이 두 번 연속 일어나면, 마지막으로 **실제로 이동한 사람이 진다**(교착을 만든 책임).
7. **승리**: 내 잉어가 상대 끝줄(좌석 0은 0행, 좌석 1은 6행)에 멈추면 즉시 승리.

## 실력 요소
- 내가 멈추는 칸의 색이 **상대가 움직일 잉어**를 정한다 → 상대 잉어가 위험한 길을 열지 못하게 색을 고른다.
- 물결 1회의 타이밍(위기 탈출 / 결정타).
- 판·연꽃이 판마다 달라 외운 수가 통하지 않는다(랜덤 요소).

## 엔진 API (UMD: 전역 `KoiEngine`)
```js
const { KoiGame, SIZE, COLORS } = KoiEngine;   // SIZE=7, COLORS=7
const g = new KoiGame({ seed });
g.colors      // 7×7 숫자 배열 (색 0~6)
g.lotus       // [[r,c],[r,c]]
g.pieces      // [[{r,c,color}×7], [{...}×7]]  좌석별, 인덱스 = 잉어 색과 무관한 고정 번호 0~6
g.ripples     // [1, 1] 남은 물결
g.current     // 0|1
g.forced      // null(첫 수) | 색 번호 — 지금 사람이 움직여야 할 잉어의 색
g.blockStreak // 연속 막힘 수
g.lastMover   // 마지막으로 실제 이동한 좌석
g.isOver; g.winner /* 0|1 */; g.endReason /* 'goal'|'deadlock' */
g.legalMoves()  // [{piece, r, c, ripple:false}] 지정 잉어 이동들 + (물결이 남았으면) 다른 잉어 이동 {ripple:true}
                //  둘 다 없으면 [{type:'stay'}] 하나 (막힘)
g.play(move)    // 불법이면 throw(상태 그대로). 이벤트: {type:'move',player,piece,from,to,ripple}, {type:'blocked',player,piece},
                //  {type:'gameOver',winner,reason}
g.clone()
```
- 지정 잉어가 움직일 수 있으면 물결 수도 함께 낼 수 있다(물결은 선택).
- `forced`는 다음 사람 기준 색. 첫 수만 null.

## 화면 (360×740 한 화면)
헤더 → 상대 정보(먹빛, 남은 물결) → 7×7 연못판(칸 색, 연꽃, 잉어 말: 테두리 금/먹 + 속은 자기 색) → 지정 색 안내(상태줄) → 내 정보·물결 버튼.
잉어 탭 → 갈 수 있는 칸 표시 → 칸 탭 = 이동. 지정 잉어는 빛나는 테두리.

## AI 계약 (agy)
`KoiAI.choose(game, rng, weights)`, `DEFAULT_WEIGHTS`, `FEATURES`. 기본 AI: 랜덤 상대 95% 이상, 1수 앞 필승·필패 확인 포함.

## 튜토리얼(필수)
정해 둔 판(시드 고정)으로: ① 앞으로만·막힘 없이 ② 멈춘 칸 색 = 상대 잉어 ③ 상대에게 나쁜 색 주기 ④ 물결 ⑤ 막힘·교착 ⑥ 끝줄 도착 승리.

## 테스트 (이 파일이 통과해야 함: node ../../tests/koi-sim-eval.mjs)
```js
// 물빛 정원 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/koi-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { KoiGame, SIZE } = require('../koi/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ p: g.pieces, c: g.current, f: g.forced, r: g.ripples, b: g.blockStreak, o: g.isOver, w: g.winner });
const at = (g, r, c) => { for (const p of [0, 1]) for (let i = 0; i < 7; i++) { const k = g.pieces[p][i]; if (k.r === r && k.c === c) return { p, i }; } return null; };

// 1. 판 구성
{
  const g = new KoiGame({ seed: 1 });
  check('SIZE 7', SIZE === 7 && g.colors.length === 7 && g.colors.every((row) => row.length === 7));
  let latin = true;
  for (let i = 0; i < 7; i++) {
    if (new Set(g.colors[i]).size !== 7) latin = false;
    if (new Set(g.colors.map((row) => row[i])).size !== 7) latin = false;
  }
  check('행·열마다 7색 한 번씩', latin);
  const g2 = new KoiGame({ seed: 2 });
  check('시드마다 다른 배치', JSON.stringify(g.colors) !== JSON.stringify(g2.colors) || JSON.stringify(g.lotus) !== JSON.stringify(g2.lotus));
  check('같은 시드는 같은 배치', JSON.stringify(new KoiGame({ seed: 1 }).colors) === JSON.stringify(g.colors));
  const [[a, b], [c, d]] = g.lotus;
  check('연꽃 점대칭', c === 6 - a && d === 6 - b && !(a === 3 && b === 3));
  check('연꽃은 2~4행', [a, c].every((r) => r >= 2 && r <= 4));
  check('좌석 0은 6행, 좌석 1은 0행', g.pieces[0].every((k) => k.r === 6) && g.pieces[1].every((k) => k.r === 0));
  check('잉어 색 = 시작 칸 색, 7색', g.pieces.every((ps) => ps.every((k) => k.color === g.colors[k.r][k.c]) && new Set(ps.map((k) => k.color)).size === 7));
  check('첫 수: 지정 없음, 물결 1개씩', g.forced === null && g.ripples[0] === 1 && g.ripples[1] === 1 && g.current === 0);
  const ms = g.legalMoves();
  check('첫 수는 모든 잉어 가능, 물결 아님', ms.length > 0 && ms.every((m) => m.ripple === false) && new Set(ms.map((m) => m.piece)).size === 7);
  check('첫 수는 앞으로만(r 감소)', ms.every((m) => m.r < 6));
}

// 2. 이동 규칙: 직선·대각, 뛰어넘기 금지, 연꽃 정지 금지
{
  const g = new KoiGame({ seed: 3 });
  const [lr, lc] = g.lotus[0];
  const ms = g.legalMoves();
  check('연꽃 칸에는 멈출 수 없음', !ms.some((m) => m.r === lr && m.c === lc));
  check('직선·앞대각만', ms.every((m) => { const k = g.pieces[0][m.piece]; const dr = k.r - m.r, dc = Math.abs(m.c - k.c); return dr > 0 && (dc === 0 || dc === dr); }));
  // 앞을 막으면 그 뒤로 못 감
  const k = g.pieces[0][3];
  g.pieces[1][0].r = 4; g.pieces[1][0].c = k.c;
  const blocked = g.legalMoves().filter((m) => m.piece === 3 && m.c === k.c);
  check('잉어를 뛰어넘을 수 없음', blocked.every((m) => m.r === 5));
}

// 3. 색 연쇄: 멈춘 칸의 색 = 상대가 움직일 잉어
{
  const g = new KoiGame({ seed: 4 });
  const m = g.legalMoves().find((x) => x.r === 4);
  g.play(m);
  const col = g.colors[m.r][m.c];
  check('차례 넘어감', g.current === 1);
  check('지정 색 = 멈춘 칸 색', g.forced === col);
  const ms = g.legalMoves();
  const forcedPiece = g.pieces[1].findIndex((k) => k.color === col);
  check('지정 잉어 수 + 물결 수만', ms.length > 0 && ms.every((x) => x.ripple ? x.piece !== forcedPiece : x.piece === forcedPiece));
  check('지정 잉어 수가 있음', ms.some((x) => !x.ripple));
  check('좌석 1은 아래로(r 증가)', ms.filter((x) => x.piece === forcedPiece).every((x) => x.r > 0));
  const before = snap(g);
  let threw = false;
  try { g.play({ piece: (forcedPiece + 1) % 7, r: 1, c: g.pieces[1][(forcedPiece + 1) % 7].c, ripple: false }); } catch (e) { threw = true; }
  check('지정 아닌 잉어(물결 표시 없이)는 불법', threw && snap(g) === before);
  // 물결 사용
  const rp = ms.find((x) => x.ripple);
  g.play(rp);
  check('물결 1개 소모', g.ripples[1] === 0);
  check('물결 뒤 지정 색 = 멈춘 칸 색', g.forced === g.colors[rp.r][rp.c] && g.current === 0);
  g.current = 1; // 물결이 없으면 물결 수가 안 나옴
  check('물결 소진 후 물결 수 없음', g.legalMoves().every((x) => !x.ripple));
}

// 4. 막힘 → 제자리, 지정 색 = 그 칸 색
{
  const g = new KoiGame({ seed: 5 });
  g.ripples = [0, 0];
  // 좌석 1의 지정 잉어 바로 앞(아래)과 양 대각 앞을 막는다
  const target = g.pieces[1][2];
  g.current = 1; g.forced = target.color;
  const blockers = [[1, target.c], [1, target.c - 1], [1, target.c + 1]].filter(([r, c]) => c >= 0 && c < 7);
  blockers.forEach(([r, c], i) => { const k = g.pieces[0][i]; k.r = r; k.c = c; });
  const ms = g.legalMoves();
  check('막히면 stay 하나', ms.length === 1 && ms[0].type === 'stay');
  const ev = g.play(ms[0]);
  check('blocked 이벤트', ev.some((e) => e.type === 'blocked' && e.player === 1));
  check('막힌 잉어 제자리', g.pieces[1][2].r === 0);
  check('다음 지정 색 = 막힌 잉어 칸 색', g.forced === g.colors[0][target.c] && g.current === 0 && g.blockStreak === 1);
}

// 5. 끝줄 도착 승리
{
  const g = new KoiGame({ seed: 6 });
  const k = g.pieces[0][0];
  // 앞길을 비우고 바로 끝줄로
  for (const p of [0, 1]) for (const x of g.pieces[p]) if (x !== k && x.c === k.c) { x.r = p === 0 ? 6 : 0; }
  g.pieces[1].forEach((x) => { if (x.c === k.c) x.c = (k.c + 3) % 7; });
  g.lotus = [[2, (k.c + 2) % 7], [4, (6 - (k.c + 2) % 7)]];
  const win = g.legalMoves().find((m) => m.piece === 0 && m.r === 0);
  check('끝줄로 가는 수가 있음', !!win);
  if (win) { g.play(win); check('끝줄 도착 = 승리', g.isOver && g.winner === 0 && g.endReason === 'goal'); check('끝나면 수 없음', g.legalMoves().length === 0); }
}

// 6. clone
{
  const g = new KoiGame({ seed: 7 });
  for (let i = 0; i < 4 && !g.isOver; i++) g.play(g.legalMoves()[0]);
  const c = g.clone();
  check('clone 같은 상태', snap(c) === snap(g) && JSON.stringify(c.colors) === JSON.stringify(g.colors));
  if (!g.isOver) { const m = g.legalMoves()[0]; g.play(m); c.play(m); check('clone 뒤 같은 결과', snap(c) === snap(g)); }
}

// 7. 무작위 대국 불변식
let bad = 0, games = 0, goals = 0, deadlocks = 0, firstWins = 0, ripplesUsed = 0;
for (let s = 0; s < 2000; s++) {
  const g = new KoiGame({ seed: s * 13 + 1 });
  let r = s + 7; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647);
  let guard = 0;
  while (!g.isOver && guard++ < 400) {
    const ms = g.legalMoves();
    if (!ms.length) { bad++; console.log('  ✗ 수가 없음', s); break; }
    const m = ms[Math.floor(rnd() * ms.length)];
    if (m.ripple) ripplesUsed++;
    g.play(m);
    const cells = new Set();
    for (const p of [0, 1]) for (const k of g.pieces[p]) {
      const key = k.r * 7 + k.c;
      if (cells.has(key)) { bad++; console.log('  ✗ 두 잉어가 한 칸', s); }
      cells.add(key);
      if (g.lotus.some(([a, b]) => a === k.r && b === k.c)) { bad++; console.log('  ✗ 연꽃 위 잉어', s); }
    }
    if (g.ripples.some((x) => x < 0)) { bad++; break; }
  }
  if (!g.isOver) { bad++; console.log('  ✗ 안 끝남', s); continue; }
  games++;
  if (g.endReason === 'goal') { goals++; const goalRow = g.winner === 0 ? 0 : 6; if (!g.pieces[g.winner].some((k) => k.r === goalRow)) { bad++; console.log('  ✗ 도착 잉어 없음', s); } }
  else if (g.endReason === 'deadlock') deadlocks++;
  else { bad++; console.log('  ✗ endReason', g.endReason); }
  if (g.winner === 0) firstWins++;
}

console.log('\n=== 물빛 정원 엔진 검증 ===');
console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 도착 승리 ${goals}, 교착 ${deadlocks}, 선 승리 ${firstWins}, 물결 사용 ${ripplesUsed}`);
console.log(`• 불변식 실패 건수: ${bad}건 → ${bad ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !bad;
console.log(`KOI EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${bad} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
```
