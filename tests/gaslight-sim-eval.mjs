// 가로등 골목 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/gaslight-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { GaslightGame, SIZE, PIECES, ORIS, LAMPS } = require('../gaslight/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ c: g.colors, o: g.own, i: g.pid, u: g.used, l: g.lamps, cu: g.current, t: g.turn, ps: g.passes, x: g.isOver, w: g.winner, z: g._rngState });
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const mul = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const shuf = (arr, r) => { const a = arr.slice(); for (let j = a.length - 1; j > 0; j--) { const k = Math.floor(r() * (j + 1)); [a[j], a[k]] = [a[k], a[j]]; } return a; };
const key = (cells) => cells.map((x) => x.join(',')).join('|');
const PC = (piece, ori, at) => ({ type: 'piece', piece, ori, at });
const LP = (cell) => ({ type: 'lamp', cell });
const PASS = { type: 'pass' };
const gray = (seed = 1) => { const g = new GaslightGame({ seed }); g.colors = Array(36).fill(2); return g; };
// 독립 점수 계산
const nb = (i) => { const r = Math.floor(i / 6), c = i % 6, out = []; if (r > 0) out.push(i - 6); if (r < 5) out.push(i + 6); if (c > 0) out.push(i - 1); if (c < 5) out.push(i + 1); return out; };
const myDetail = (g, p) => {
  const seen = new Set(); let group = 0;
  for (let i = 0; i < 36; i++) if (g.own[i] === p && !seen.has(i)) {
    let n = 0; const st = [i]; seen.add(i);
    while (st.length) { const x = st.pop(); n++; for (const y of nb(x)) if (g.own[y] === p && !seen.has(y)) { seen.add(y); st.push(y); } }
    group = Math.max(group, n);
  }
  let light = 0;
  for (let k = 0; k < 9; k++) if (g.used[p][k]) {
    let lit = false; for (let i = 0; i < 36; i++) if (g.own[i] === p && g.pid[i] === k && nb(i).some((y) => g.own[y] === 'L')) lit = true;
    if (lit) light += PIECES[k].length;
  }
  return { group, light, total: group + light };
};

// 1. 상수·조각
check('상수', SIZE === 6 && LAMPS === 2 && PIECES.length === 9);
check('조각 표', key(PIECES[0]) === '0,0' && key(PIECES[3]) === '0,0|1,0|1,1' && key(PIECES[7]) === '0,1|0,2|1,0|1,1' && PIECES.reduce((a, p) => a + p.length, 0) === 29);
check('방향 수', ORIS.map((o) => o.length).join() === '1,2,2,4,2,8,4,4,1', ORIS.map((o) => o.length).join());
check('두 칸 방향 순서', key(ORIS[1][0]) === '0,0|0,1' && key(ORIS[1][1]) === '0,0|1,0');
check('ㄱ3 두 번째 방향', key(ORIS[3][1]) === '0,0|0,1|1,0', key(ORIS[3][1]));
check('방향 정규화·정렬·중복 없음', ORIS.every((os, k) => new Set(os.map(key)).size === os.length && os.every((o) => o.length === PIECES[k].length && Math.min(...o.map((x) => x[0])) === 0 && Math.min(...o.map((x) => x[1])) === 0 && key(o) === key(o.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])))));

// 2. 골목 색
{
  const g = new GaslightGame({ seed: 9 });
  const bag = shuf([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2], mul(9));
  const exp = Array(36); for (let i = 0; i < 18; i++) { exp[i] = bag[i]; exp[35 - i] = bag[i] === 2 ? 2 : 1 - bag[i]; }
  check('골목 색 생성', g.colors.join() === exp.join());
  check('색 12칸씩', [0, 1, 2].every((v) => g.colors.filter((x) => x === v).length === 12));
  check('시작 상태', g.own.every((v) => v === null) && g.pid.every((v) => v === -1) && g.used.every((u) => u.length === 9 && u.every((x) => !x)) && g.lamps.join() === '2,2' && g.current === 0 && g.turn === 0 && g.passes === 0 && !g.isOver && g.winner === null);
  check('같은 시드 = 같은 판', snap(new GaslightGame({ seed: 9 })) === snap(g));
  const ms = g.legalMoves();
  const first = g.colors.findIndex((v) => v !== 1);
  check('첫 수 = 한 칸 조각, 첫 가능 칸', ms[0].type === 'piece' && ms[0].piece === 0 && ms[0].ori === 0 && ms[0].at === first);
  check('가로등 36 + 쉼', ms.filter((m) => m.type === 'lamp').length === 36 && ms[ms.length - 1].type === 'pass');
  check('파랑 칸엔 내 조각 없음', !ms.some((m) => m.type === 'piece' && m.piece === 0 && g.colors[m.at] === 1));
}

// 3. 놓기·불법
{
  const g = gray();
  g.colors[3] = 1; // 파랑
  const s0 = snap(g);
  check('상대 색 칸 불법', throws(() => g.play(PC(0, 0, 3))) && snap(g) === s0);
  check('판 밖 불법', throws(() => g.play(PC(4, 0, 4))) && throws(() => g.play(PC(4, 1, 24))) && snap(g) === s0);
  check('엉뚱한 수 불법', throws(() => g.play(null)) && throws(() => g.play({ type: 'x' })) && throws(() => g.play(PC(9, 0, 0))) && throws(() => g.play(PC(1, 2, 0))) && snap(g) === s0);
  const ev = g.play(PC(8, 0, 0));
  check('piece 이벤트', ev[0].type === 'piece' && ev[0].player === 0 && ev[0].piece === 8 && ev[0].cells.join() === '0,1,6,7');
  check('건물 기록', [0, 1, 6, 7].every((i) => g.own[i] === 0 && g.pid[i] === 8) && g.used[0][8] && g.current === 1 && g.turn === 1);
  check('겹침 불법', throws(() => g.play(PC(0, 0, 7))));
  g.play(LP(2));
  check('가로등', g.own[2] === 'L' && g.pid[2] === -1 && g.lamps.join() === '2,1' && g.current === 0);
  check('가로등 위 불법', throws(() => g.play(PC(0, 0, 2))) && throws(() => g.play(LP(2))));
  check('쓴 조각 다시 불법', throws(() => g.play(PC(8, 0, 20))));
  g.play(PC(0, 0, 14));
  const d0 = g.detail(0);
  check('덩어리·불빛', d0.group === 4 && d0.light === 4 && d0.total === 8, JSON.stringify(d0));
  check('scores', g.scores().join() === '8,0');
  g.play(LP(30)); g.play(LP(31));
  check('가로등 다 쓰면 lamp 없음', g.lamps[1] === 0 || g.current !== 1);
}
{
  const g = gray(); g.lamps = [0, 2];
  check('남은 가로등 0이면 lamp 불법', !g.legalMoves().some((m) => m.type === 'lamp') && throws(() => g.play(LP(5))));
}

// 4. 쉼·끝
{
  const g = gray();
  g.play(PC(1, 0, 0));        // 나: 0,1
  g.play(PC(2, 1, 5));        // AI: 세로 3 → 5,11,17
  const e1 = g.play(PASS);
  check('pass 이벤트', e1[0].type === 'pass' && e1[0].player === 0 && g.passes === 1 && !g.isOver);
  g.play(LP(12));             // AI 가로등 → passes 0
  check('수 두면 연속 쉼 초기화', g.passes === 0);
  g.play(PASS);
  const e2 = g.play(PASS);
  check('연달아 두 번 쉬면 끝', g.isOver && e2.some((e) => e.type === 'gameOver'));
  check('점수 비교 승자', g.scores().join() === '2,3' && g.winner === 1, g.scores().join());
  check('끝난 뒤 수 없음', g.legalMoves().length === 0 && throws(() => g.play(PASS)));
}
{
  const g = gray();
  g.play(PC(0, 0, 0)); g.play(PC(0, 0, 35)); g.play(PASS); g.play(PASS);
  check('완전 동점 = 후공 승리', g.isOver && g.winner === 1);
}
{
  const g = gray();
  g.play(PC(1, 0, 0)); g.play(PC(0, 0, 35)); g.play(PC(0, 0, 20)); g.play(LP(29)); g.play(PASS); g.play(PASS);
  // 나: 덩어리 2, AI: 덩어리 1 + 불빛 1 = 2 → 동점, 남은 칸: 나 29-3=26, AI 29-1=28 → 나
  check('동점이면 남은 칸 적은 쪽', g.scores().join() === '2,2' && g.winner === 0, g.scores().join());
}
{
  const g = gray();
  g.play(LP(7)); g.play(PC(0, 0, 8));
  check('상대 가로등도 밝힘', g.detail(1).light === 1);
  g.play(PC(1, 0, 0));
  check('두 칸 조각 한 칸만 닿아도 전부', g.detail(0).light === 2);
}

// 5. clone
{
  const g = new GaslightGame({ seed: 3 });
  const c = g.clone();
  check('clone 같음', snap(c) === snap(g));
  c.play(c.legalMoves()[0]);
  check('clone 독립', snap(c) !== snap(g) && g.turn === 0);
}

// 6. 무작위 대국 불변식
let inv = 0, games = 0, w0 = 0, w1 = 0, dr = 0, sum = 0;
const rng = (() => { let s = 31337; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
const bad = (msg) => { inv++; if (inv <= 8) console.log('  ✗ 불변식: ' + msg); };
for (let n = 0; n < 300; n++) {
  const g = new GaslightGame({ seed: 700 + n });
  const log = [];
  let steps = 0;
  while (!g.isOver && steps < 400) {
    const ms = g.legalMoves();
    if (!ms.length) { bad('끝나지 않았는데 수 없음'); break; }
    const nonPass = ms.filter((m) => m.type !== 'pass');
    const m = nonPass.length && rng() < 0.92 ? nonPass[Math.floor(rng() * nonPass.length)] : ms[ms.length - 1];
    if (n % 30 === 0) { const s = snap(g); if (!throws(() => g.play(PC(0, 9, 0))) || s !== snap(g)) bad('불법 수가 상태를 바꿈'); }
    g.play(m); log.push(m); steps++;
    for (let i = 0; i < 36; i++) { const o = g.own[i]; if ((o === 0 || o === 1) && g.colors[i] !== o && g.colors[i] !== 2) bad('남의 색 칸에 건물'); }
    for (let p = 0; p < 2; p++) for (let k = 0; k < 9; k++) {
      const cnt = g.pid.filter((v, i) => v === k && g.own[i] === p).length;
      if (cnt !== (g.used[p][k] ? PIECES[k].length : 0)) bad('조각 칸 수');
    }
    if (g.own.filter((v) => v === 'L').length !== 4 - g.lamps[0] - g.lamps[1]) bad('가로등 수');
    for (let p = 0; p < 2; p++) if (JSON.stringify(g.detail(p)) !== JSON.stringify(myDetail(g, p))) bad('점수 계산');
  }
  games++;
  if (!g.isOver) { bad('끝나지 않음'); continue; }
  sum += g.scores()[0] + g.scores()[1];
  if (g.winner === 0) w0++; else if (g.winner === 1) w1++; else dr++;
  const r = new GaslightGame({ seed: 700 + n });
  for (const m of log) r.play(m);
  if (snap(r) !== snap(g)) bad('재현 불일치');
}

console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 선 ${w0} · 후 ${w1} · 무 ${dr}, 평균 점수 ${(sum / games / 2).toFixed(1)}`);
console.log(`• 불변식 실패 건수: ${inv}건 → ${inv ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !inv;
console.log(`GASLIGHT EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${inv} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
