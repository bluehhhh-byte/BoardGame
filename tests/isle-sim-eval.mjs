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
  let t3 = false; try { g.play({ edge: 99, v: 1 }); } catch (e) { t3 = true; }
  check('찬 해협·없는 값·범위 밖은 throw', t1 && t2 && t3);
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
