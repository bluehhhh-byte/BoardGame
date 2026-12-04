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
  check('첫 수: 지정 없음, 물결 선1·후2', g.forced === null && g.ripples[0] === 1 && g.ripples[1] === 2 && g.current === 0);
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
  const rps = ms.filter((x) => x.ripple);
  check('물결 수는 앞으로 한 칸만, 끝줄 아님', rps.length > 0 && rps.every((x) => x.r - g.pieces[1][x.piece].r === 1 && x.r !== 6));
  const rp = rps[0];
  g.play(rp);
  check('물결 1개 소모', g.ripples[1] === 1);
  check('물결 뒤 지정 색 = 멈춘 칸 색', g.forced === g.colors[rp.r][rp.c] && g.current === 0);
  g.current = 1; g.ripples[1] = 0; // 물결이 없으면 물결 수가 안 나옴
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
  if (!g.lotus.every(([a]) => a === 2 || a === 4)) { bad++; console.log('  ✗ 연꽃 행', s); }
  let r = s + 7; const rnd = () => ((r = (r * 48271) % 2147483647) / 2147483647);
  let guard = 0;
  while (!g.isOver && guard++ < 400) {
    const ms = g.legalMoves();
    if (!ms.length) { bad++; console.log('  ✗ 수가 없음', s); break; }
    const m = ms[Math.floor(rnd() * ms.length)];
    if (m.ripple) ripplesUsed++;
    const mover = g.current;
    g.play(m);
    if (m.type !== 'stay' && (g.lastMover !== mover || g.blockStreak !== 0)) { bad++; console.log('  ✗ 이동 뒤 lastMover/blockStreak', s); }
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
