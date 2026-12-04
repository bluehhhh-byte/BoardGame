// 정원사의 시간 엔진 검증: 규칙 픽스처 + 무작위 대국 불변식. 사용: node tests/garden-sim-eval.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { GardenGame, PIECES, ORIENTS, SIZE, END, HARVEST, PATCHES, ROCK, PATCH, BONUS_ROWS, BONUS_PTS } = require('../garden/js/engine.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const snap = (g) => JSON.stringify({ b: g.boards, k: g.rocks, r: g.ring, o: g.pos, s: g.seeds, t: g.time, f: g.blooms, n: g.pending, q: g.patchTaken, u: g.bonus, e: g.firstEnd, c: g.current, m: g.turn, x: g.isOver, w: g.winner, z: g._rngState });
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };
const empties = (b) => b.filter((v) => v === null).length;
/** 바위 없는 깨끗한 판, 링 = 0..23 순서 */
const fresh = (seed = 1) => {
  const g = new GardenGame({ seed });
  g.rocks = [];
  g.boards = [Array(64).fill(null), Array(64).fill(null)];
  g.ring = Array.from({ length: 24 }, (_, i) => i);
  g.pos = 0;
  return g;
};
const buy = (g, k, o, r, c) => g.play({ type: 'buy', k, o, r, c });

// 1. 상수·조각
check('상수', SIZE === 8 && END === 40 && ROCK === -1 && PATCH === -2 && BONUS_ROWS === 3 && BONUS_PTS === 5);
check('수확 칸', HARVEST.join() === '5,10,15,20,25,30,35,40');
check('화분 칸', PATCHES.join() === '12,18,24,30,36');
check('조각 24종', PIECES.length === 24 && PIECES.every((p, i) => p.id === i));
const sizes = [2, 3, 3, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 6, 6, 6, 7, 7];
check('조각 칸 수', PIECES.every((p, i) => p.cells.length === sizes[i]), PIECES.map((p) => p.cells.length).join());
check('조각 수치', [PIECES[0], PIECES[8], PIECES[19], PIECES[23], PIECES[22]].map((p) => [p.seeds, p.time, p.blooms].join('/')).join(' ') === '2/1/0 7/1/1 8/6/3 10/5/3 1/4/0');
check('조각 2 칸 순서', JSON.stringify(PIECES[2].cells) === '[[0,0],[1,0],[1,1]]');
const oc = ORIENTS.map((o) => o.length);
check('방향 수 I2·O4·X5·I5·T4·S4·L4', [oc[0], oc[4], oc[15], oc[8], oc[5], oc[6], oc[7]].join() === '2,1,1,2,4,4,8', oc.join());
check('방향 수 R6·H7·U7·C6·Z5', [oc[19], oc[23], oc[22], oc[21], oc[16]].join() === '2,2,4,4,4', oc.join());
check('방향 첫 번째 = 원래 모양', ORIENTS.every((o, i) => JSON.stringify(o[0]) === JSON.stringify(PIECES[i].cells)));
check('방향 정규화(최소 0)', ORIENTS.every((os) => os.every((o) => Math.min(...o.map((x) => x[0])) === 0 && Math.min(...o.map((x) => x[1])) === 0)));

// 2. 새 게임
{
  const g = new GardenGame({ seed: 7 });
  check('바위 3개 서로 다름·정렬', g.rocks.length === 3 && new Set(g.rocks).size === 3 && g.rocks.every((v, i, a) => i === 0 || a[i - 1] < v));
  check('두 정원 같은 바위', [0, 1].every((p) => g.boards[p].every((v, i) => (g.rocks.includes(i) ? v === ROCK : v === null))));
  check('링 = 0..23 순열', g.ring.length === 24 && [...g.ring].sort((a, b) => a - b).every((v, i) => v === i) && g.pos === 0);
  check('시작 값', g.seeds.join() === '8,8' && g.time.join() === '0,0' && g.blooms.join() === '0,0' && g.pending.join() === '0,0');
  check('시작 상태', g.current === 0 && g.turn === 0 && !g.isOver && g.winner === null && g.bonus === null && g.firstEnd === null && g.patchTaken.length === 5 && g.patchTaken.every((x) => !x));
  check('같은 시드 = 같은 판', snap(new GardenGame({ seed: 7 })) === snap(g));
  const ch = g.choices();
  check('선택지 3개', ch.length === 3 && ch.every((x, k) => x.k === k && x.id === g.ring[k]));
  const ms = g.legalMoves();
  check('쉬기 가능', ms.some((m) => m.type === 'rest'));
  check('사기 수는 살 수 있는 조각만', ms.filter((m) => m.type === 'buy').every((m) => PIECES[g.ring[m.k]].seeds <= 8));
  check('사기 칸 모두 빈칸', ms.filter((m) => m.type === 'buy').every((m) => g.cellsOf(g.ring[m.k], m.o, m.r, m.c).every((i) => g.boards[0][i] === null)));
  const keys = ms.map((m) => JSON.stringify(m));
  check('중복 수 없음', new Set(keys).size === keys.length);
}

// 3. 사기
{
  const g = fresh();
  check('cellsOf', g.cellsOf(1, 0, 2, 3).join() === '19,20,21' && g.cellsOf(1, 1, 0, 0).join() === '0,8,16');
  const before = snap(g);
  g.boards[0][1] = ROCK; g.rocks = [1];
  const before2 = snap(g);
  check('바위에 겹치면 불법', throws(() => buy(g, 1, 0, 0, 0)) && snap(g) === before2);
  check('판 밖 불법', throws(() => buy(g, 1, 0, 0, 6)) && snap(g) === before2);
  check('k 범위 밖 불법', throws(() => buy(g, 3, 0, 0, 0)) && snap(g) === before2);
  check('방향 범위 밖 불법', throws(() => buy(g, 1, 2, 3, 3)) && snap(g) === before2);
  check('엉뚱한 수 불법', throws(() => g.play({ type: 'jump' })) && throws(() => g.play(null)) && snap(g) === before2);
  void before;
  const ev = buy(g, 1, 0, 2, 3); // id 1 = ###, 씨앗 2 시간 2
  check('사기 이벤트', ev[0].type === 'buy' && ev[0].player === 0 && ev[0].id === 1 && ev[0].cells.join() === '19,20,21');
  check('사기 결과', g.boards[0][19] === 1 && g.boards[0][21] === 1 && g.seeds[0] === 6 && g.time[0] === 2 && g.turn === 1);
  check('링에서 빠지고 말 이동', g.ring.length === 23 && !g.ring.includes(1) && g.pos === 1 && g.ring[1] === 2);
  check('뒤처진 상대 차례', g.current === 1);
  const g2 = fresh(); g2.seeds[0] = 1;
  check('씨앗 부족 불법', throws(() => buy(g2, 0, 0, 0, 0)));
  check('씨앗 부족 조각은 수 없음', !g2.legalMoves().some((m) => m.type === 'buy' && m.k === 0) && g2.legalMoves().some((m) => m.type === 'buy' && m.k === 2));
  // 꽃
  const g3 = fresh(); g3.ring = [3, 4, 5]; g3.seeds[0] = 9;
  buy(g3, 0, 0, 0, 0);
  check('꽃 누적', g3.blooms[0] === 1);
}

// 4. 쉬기·차례 순서
{
  const g = fresh();
  buy(g, 1, 0, 0, 0); // 시간 2
  const ev = g.play({ type: 'rest' }); // 좌석1: 0 → 3
  check('쉬기 이벤트', ev[0].type === 'rest' && ev[0].player === 1 && ev[0].steps === 3);
  check('쉬기 결과', g.time[1] === 3 && g.seeds[1] === 11 && g.current === 0);
  buy(g, 0, 0, 1, 0); // 링 [0,2,...] pos 1 → k0 = id 2? 확인은 아래
  check('같은 칸이면 방금 온 사람', g.time[0] === g.time[1] ? g.current === 0 : true, `t=${g.time}`);
}
{
  const g = fresh(); g.ring = [0, 1, 2]; // id0: 시간 1
  g.time = [2, 3]; g.current = 0;
  buy(g, 0, 0, 0, 0);
  check('동점 → 방금 움직인 사람이 또', g.time[0] === 3 && g.current === 0);
}

// 5. 링 둘레
{
  const g = fresh(); g.ring = [10, 11, 12, 13, 14]; g.pos = 4; g.seeds[0] = 20;
  check('둘레 선택지', g.choices().map((x) => x.id).join() === '14,10,11');
  buy(g, 2, 0, 0, 0); // id 11 (idx 1)
  check('둘레 사기 후 말', g.ring.join() === '10,12,13,14' && g.pos === 1);
  const g2 = fresh(); g2.ring = [0, 5];
  check('남은 2개면 선택지 2', g2.choices().length === 2);
  const g3 = fresh(); g3.ring = [0]; g3.seeds[0] = 9;
  buy(g3, 0, 0, 0, 0);
  check('마지막 조각 뒤 링 빔', g3.ring.length === 0 && g3.pos === 0 && g3.choices().length === 0);
}

// 6. 수확
{
  const g = fresh(); g.blooms[0] = 3; g.time = [4, 10];
  const ev = g.play({ type: 'rest' });
  const hv = ev.filter((e) => e.type === 'harvest');
  check('수확 두 번', hv.length === 2 && hv.every((e) => e.seeds === 3 && e.player === 0));
  check('수확 씨앗', g.seeds[0] === 8 + 7 + 6 && g.time[0] === 11);
  const g2 = fresh(); g2.time = [0, 5];
  const ev2 = g2.play({ type: 'rest' });
  check('꽃 0이어도 수확 이벤트', ev2.filter((e) => e.type === 'harvest').length === 1 && g2.seeds[0] === 14);
}

// 7. 새싹 화분
{
  const g = fresh(); g.time = [11, 20];
  const ev = g.play({ type: 'rest' }); // 11 → 21: 12, 18
  check('화분 두 개', ev.filter((e) => e.type === 'patch').length === 2 && g.pending[0] === 2 && g.patchTaken.slice(0, 2).join() === 'true,true');
  check('화분 놓는 사람 = 받은 사람', g.current === 0);
  const ms = g.legalMoves();
  check('화분 대기 중엔 화분 수만', ms.length === 64 && ms.every((m) => m.type === 'patch'));
  check('화분 빈칸 아니면 불법', (() => { g.boards[0][5] = 0; const s = snap(g); const t = throws(() => g.play({ type: 'patch', cell: 5 })); return t && s === snap(g); })());
  const e1 = g.play({ type: 'patch', cell: 9 });
  check('화분 놓기', e1[0].type === 'placePatch' && g.boards[0][9] === PATCH && g.pending[0] === 1 && g.current === 0);
  check('화분 중 사기 불법', throws(() => buy(g, 0, 0, 7, 0)));
  g.play({ type: 'patch', cell: 10 });
  check('화분 끝 → 뒤처진 사람', g.pending[0] === 0 && g.current === 1);
  const ev2 = g.play({ type: 'rest' }); // 좌석1 20 → 22: 화분 칸 없음
  check('지나간 화분은 없음', ev2.every((e) => e.type !== 'patch') && g.pending[1] === 0);
  const g2 = fresh(); g2.boards[0] = Array(64).fill(0); g2.time = [11, 20];
  const ev3 = g2.play({ type: 'rest' });
  check('빈칸 없으면 화분 버림', ev3.some((e) => e.type === 'patchLost') && g2.pending[0] === 0 && g2.current === 1);
}

// 8. 꽃길 보너스
{
  const g = fresh();
  for (let i = 0; i < 22; i++) g.boards[0][i] = 0; // 줄 0,1 + 줄 2의 6칸
  g.boards[0][16] = ROCK;
  const ev = buy(g, 0, 0, 2, 6); // id0 ## → 22, 23
  check('꽃길 보너스', g.bonus === 0 && ev.some((e) => e.type === 'bonus' && e.player === 0));
}
{
  const g = fresh();
  for (let i = 0; i < 23; i++) g.boards[1][i] = 0;
  g.bonus = 0; g.current = 1; g.time = [5, 0]; g.pending[1] = 1;
  const ev = g.play({ type: 'patch', cell: 23 });
  check('보너스는 한 명만', g.bonus === 0 && ev.every((e) => e.type !== 'bonus'));
  const g2 = fresh();
  for (let i = 0; i < 23; i++) g2.boards[1][i] = 0;
  g2.current = 1; g2.time = [5, 0]; g2.pending[1] = 1;
  const ev2 = g2.play({ type: 'patch', cell: 23 });
  check('화분으로도 꽃길', g2.bonus === 1 && ev2.some((e) => e.type === 'bonus'));
}

// 9. 끝·점수
{
  const g = fresh(); g.time = [38, 30]; g.seeds[0] = 20; g.ring = [19, 0, 1]; // id19 시간 6
  buy(g, 0, 0, 0, 0);
  check('시간 40에서 멈춤', g.time[0] === 40 && g.firstEnd === 0);
  check('40 도착 수확(산 조각 꽃 3 포함)', g.seeds[0] === 15, `seeds=${g.seeds[0]}`);
  check('끝난 사람은 안 둠', g.current === 1);
  g.time[1] = 39;
  const ev = g.play({ type: 'rest' }); // → 40
  check('둘 다 40이면 끝', g.isOver && ev[ev.length - 1].type === 'gameOver' && g.legalMoves().length === 0);
  const sc = g.scores();
  check('점수 계산', sc[0].empty === 58 && sc[0].total === sc[0].seeds - 116 && sc[1].empty === 64 && sc[1].total === sc[1].seeds - 128);
  check('승자 = 높은 점수', g.winner === (sc[0].total > sc[1].total ? 0 : sc[1].total > sc[0].total ? 1 : g.firstEnd));
  check('끝난 뒤 수 불법', throws(() => g.play({ type: 'rest' })));
}
{
  const g = fresh(); g.time = [40, 39]; g.firstEnd = 0; g.current = 1; g.seeds = [6, 3];
  g.play({ type: 'rest' }); // 좌석1 +1 씨앗 → 4 + 수확(꽃 0)
  const sc = g.scores();
  check('동점이 아니면 점수', g.isOver && g.winner === (sc[0].total > sc[1].total ? 0 : 1));
  const h = fresh(); h.time = [40, 39]; h.firstEnd = 0; h.current = 1; h.seeds = [5, 4];
  h.play({ type: 'rest' });
  check('동점 → 먼저 40 도착', h.isOver && h.scores()[0].total === h.scores()[1].total && h.winner === 0);
  const b = fresh(); b.bonus = 1;
  check('보너스 점수', b.scores()[1].bonus === 5 && b.scores()[1].total === 8 - 128 + 5 && b.scores()[0].bonus === 0);
}

// 10. clone
{
  const g = new GardenGame({ seed: 3 });
  const c = g.clone();
  check('clone 같음', snap(c) === snap(g));
  c.play(c.legalMoves()[0]);
  check('clone 독립', snap(c) !== snap(g) && g.turn === 0);
}

// 11. 무작위 대국 불변식
let inv = 0, games = 0, maxTurn = 0;
const wins = [0, 0, 0];
const rng = (() => { let s = 12345; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
const bad = (msg) => { inv++; if (inv <= 8) console.log('  ✗ 불변식: ' + msg); };
for (let n = 0; n < 300; n++) {
  const g = new GardenGame({ seed: 1000 + n });
  const log = [];
  let prevT = [0, 0];
  while (!g.isOver && g.turn < 500) {
    const ms = g.legalMoves();
    if (!ms.length) { bad('수 없음 seed ' + (1000 + n)); break; }
    const buys = ms.filter((m) => m.type === 'buy');
    const m = buys.length && rng() < 0.8 ? buys[Math.floor(rng() * buys.length)] : ms[Math.floor(rng() * ms.length)];
    const p = g.current;
    if (!g.pending[p]) {
      const o = 1 - p;
      if (g.time[p] >= END) bad('끝난 사람이 둠');
      if (g.time[o] < END && g.time[p] > g.time[o]) bad('앞선 사람이 둠');
    }
    if (n % 25 === 0) { const s = snap(g); if (!throws(() => g.play({ type: 'buy', k: 0, o: 99, r: 0, c: 0 })) || s !== snap(g)) bad('불법 수가 상태를 바꿈'); }
    try { g.play(m); } catch (e) { bad('합법 수 실패 ' + e.message); break; }
    log.push(m);
    for (const q of [0, 1]) {
      if (g.seeds[q] < 0) bad('씨앗 음수');
      if (g.time[q] < prevT[q] || g.time[q] > END) bad('시간 이상');
      if (g.pending[q] < 0) bad('화분 음수');
    }
    prevT = g.time.slice();
  }
  games++;
  maxTurn = Math.max(maxTurn, g.turn);
  if (!g.isOver) { bad('끝나지 않음'); continue; }
  wins[g.winner === null ? 2 : g.winner]++;
  // 조각 보존
  const placed = new Set();
  for (const q of [0, 1]) for (const v of g.boards[q]) if (v !== null && v >= 0) placed.add(v);
  if (placed.size + g.ring.length !== 24 || g.ring.some((id) => placed.has(id))) bad('조각 보존');
  for (const q of [0, 1]) {
    let cells = 0;
    for (const id of placed) cells += g.boards[q].filter((v) => v === id).length;
    const ids = [...placed].filter((id) => g.boards[q].includes(id));
    const want = ids.reduce((a, id) => a + PIECES[id].cells.length, 0);
    if (cells !== want) bad('조각 칸 수');
    if (g.blooms[q] !== ids.reduce((a, id) => a + PIECES[id].blooms, 0)) bad('꽃 합');
    if (!g.rocks.every((i) => g.boards[q][i] === ROCK)) bad('바위 보존');
  }
  const patches = g.boards[0].filter((v) => v === PATCH).length + g.boards[1].filter((v) => v === PATCH).length;
  if (patches > g.patchTaken.filter(Boolean).length) bad('화분 수');
  const sc = g.scores();
  const w = sc[0].total > sc[1].total ? 0 : sc[1].total > sc[0].total ? 1 : g.firstEnd;
  if (g.winner !== w) bad('승자 판정');
  if (g.time.join() !== '40,40') bad('끝 시간');
  // 재현
  const r = new GardenGame({ seed: 1000 + n });
  for (const m of log) r.play(m);
  if (snap(r) !== snap(g)) bad('재현 불일치');
}

console.log(`• 규칙 픽스처     : ${pass}/${pass + fail} ${fail ? 'FAIL' : 'PASS'}`);
console.log(`• 무작위 ${games}판 : 선 승리 ${wins[0]}, 후 승리 ${wins[1]}, 최대 행동 ${maxTurn}`);
console.log(`• 불변식 실패 건수: ${inv}건 → ${inv ? '❌ FAIL' : '✅ PASS'}`);
const ok = !fail && !inv;
console.log(`GARDEN EVAL: ${ok ? 'PASS' : 'FAIL'} (fixtures ${pass}/${pass + fail}, invariants ${inv} failures, ${games} games)`);
process.exit(ok ? 0 : 1);
