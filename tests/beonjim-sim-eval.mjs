// 「번짐」 엔진·AI 검증: node tests/beonjim-sim-eval.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const E = require('../beonjim/js/engine.js');
const AI = require('../beonjim/js/ai.js');
const { VariantGame } = require('../research/rose-sequel/variants.js');

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('❌', name); } };
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const empty = (g) => { g.board = g.board.map((r) => r.map(() => null)); };
const card = (dir, n) => ({ id: 900 + dir * 3 + n, dir, n });

// 1. 픽스처
{
  const g = new E.BeonjimGame({ seed: 1 }); empty(g);
  g.crown = { r: 4, c: 4 }; g.current = 0;
  g.board[3][5] = 1; g.board[5][5] = 1; g.board[4][6] = 1; g.board[3][6] = 1; // (4,5) 주변
  g.hands[0] = [card(2, 1)]; // → 1칸: (4,5)
  const ev = g.play({ type: 'play', cardId: g.hands[0][0].id });
  ok(g.board[4][5] === 0, 'I 획: 찍은 칸이 내 먹');
  ok(g.board[3][5] === 0 && g.board[5][5] === 0 && g.board[4][6] === 0, 'I 획: 상하좌우 상대 먹 3개 물듦');
  ok(g.board[3][6] === 1, 'mid 모드: 대각선은 안 물듦');
  ok(ev.some((e) => e.type === 'bleed' && e.cells.length === 3), 'bleed 이벤트에 3칸');
}
{
  const g = new E.BeonjimGame({ seed: 1, mode: 'strong' }); empty(g);
  g.crown = { r: 4, c: 4 }; g.current = 0; g.board[3][6] = 1; g.board[5][6] = 1;
  g.hands[0] = [card(2, 1)];
  g.play({ type: 'play', cardId: g.hands[0][0].id });
  ok(g.board[3][6] === 0 && g.board[5][6] === 0, 'strong 모드 I 획: 대각선도 물듦');
}
for (const mode of ['mid', 'strong']) {
  const g = new E.BeonjimGame({ seed: 1, mode }); empty(g);
  g.crown = { r: 4, c: 4 }; g.current = 0; g.board[3][6] = 1; g.board[4][7] = 1; g.board[3][7] = 1;
  g.hands[0] = [card(2, 2)]; // (4,6)
  g.play({ type: 'play', cardId: g.hands[0][0].id });
  ok(g.board[3][6] === 0 && g.board[4][7] === 0, `${mode} II 획: 상하좌우 물듦`);
  ok(g.board[3][7] === 1, `${mode} II 획: 대각선 안 물듦`);
}
{
  const g = new E.BeonjimGame({ seed: 1 }); empty(g);
  g.crown = { r: 4, c: 4 }; g.current = 0; g.board[3][7] = 1;
  g.hands[0] = [card(2, 3)]; // (4,7)
  g.play({ type: 'play', cardId: g.hands[0][0].id });
  ok(g.board[3][7] === 1, 'III 획: 번짐 없음');
}
{
  const g = new E.BeonjimGame({ seed: 1 }); empty(g);
  g.crown = { r: 4, c: 4 }; g.current = 0; g.board[4][5] = 1; g.board[3][5] = 1;
  g.hands[0] = [card(2, 1)];
  g.play({ type: 'hero', cardId: g.hands[0][0].id });
  ok(g.board[4][5] === 0 && g.board[3][5] === 1, '덧칠: 그 칸만 빼앗고 번지지 않음');
  ok(g.heroes[0] === 3, '덧칠 1번 사용');
}
{
  const g = new E.BeonjimGame({ seed: 1 }); empty(g);
  ok(g.scores()[0].total === 8 && g.scores()[1].total === 0, '덤: 선(0번) 8점');
  g.board[0][0] = 1; g.board[0][1] = 1; g.board[0][2] = 1; // 후공 9점
  g.board[8][8] = 0; // 선 1 + 덤 8 = 9 → 동점이면 최대 덩어리로 판정
  const tmp = []; g._finish('test', tmp);
  ok(g.winner === 1, '덤 포함 동점 → 최대 덩어리 큰 쪽 승');
}

// 2. 연구용 규칙(VariantGame)과 같은 결과 (무작위 수열 300판)
let same = 0;
for (let i = 0; i < 300; i++) {
  const mode = i % 2 ? 'strong' : 'mid';
  const rule = { infect: mode === 'strong' ? { 1: 'all8', 2: 'orth' } : { 1: 'orth', 2: 'orth' }, komi: 8 };
  const a = new E.BeonjimGame({ seed: 5000 + i, mode }), b = new VariantGame({ seed: 5000 + i, rule });
  const rng = mulberry(i + 1); let okGame = true;
  while (!a.isOver && !b.isOver) {
    const ma = a.legalMoves(); const m = ma[Math.floor(rng() * ma.length)];
    a.play(m); b.play(m);
    if (JSON.stringify(a.board) !== JSON.stringify(b.board)) { okGame = false; break; }
  }
  if (okGame && a.isOver === b.isOver && a.winner === b.winner && a.scores()[0].total === b.scores()[0].total) same++;
}
ok(same === 300, `연구용 규칙과 일치 ${same}/300`);

// 3. 불변식 (무작위 1000판)
let inv = 0;
for (let i = 0; i < 1000; i++) {
  const g = new E.BeonjimGame({ seed: 10000 + i, mode: i % 3 ? 'mid' : 'strong' }); const rng = mulberry(i + 7);
  while (!g.isOver) {
    const ms = g.legalMoves(); g.play(ms[Math.floor(rng() * ms.length)]);
    let on = 0; for (const r of g.board) for (const x of r) if (x !== null) on++;
    if (on + g.tokensLeft !== E.TOKENS || g.cardCount() !== 24 || g.heroes.some((h) => h < 0 || h > 4)) { inv++; break; }
  }
  const s = g.scores();
  if (s[0].total !== s[0].area + 8) inv++;
}
ok(inv === 0, `불변식 실패 ${inv}건`);

// 4. AI: 무작위 상대에게 이김 (깊이 3, 60판, 좌석 교환)
let aiWins = 0, aiMs = 0, aiMoves = 0;
for (let i = 0; i < 60; i++) {
  const g = new E.BeonjimGame({ seed: 20000 + i }); const rng = mulberry(i + 99); const aiSeat = i % 2;
  while (!g.isOver) {
    if (g.current === aiSeat) { const t = Date.now(); g.play(AI.choose(g, { depth: 3, samples: 2, rng })); aiMs += Date.now() - t; aiMoves++; }
    else { const ms = g.legalMoves(); g.play(ms[Math.floor(rng() * ms.length)]); }
  }
  if (g.winner === aiSeat) aiWins++;
}
ok(aiWins >= 57, `AI 대 무작위 ${aiWins}/60`);
// 깊이 5 한 수 시간 (브라우저 체감용)
{
  const g = new E.BeonjimGame({ seed: 777 }); const rng = mulberry(3);
  for (let k = 0; k < 30 && !g.isOver; k++) { const ms = g.legalMoves(); g.play(ms[Math.floor(rng() * ms.length)]); }
  const t = Date.now(); AI.choose(g, { depth: 5, samples: 3 }); const ms5 = Date.now() - t;
  console.log(`• 깊이 5 한 수: ${ms5}ms, 깊이 3 평균 ${(aiMs / aiMoves).toFixed(1)}ms`);
  ok(ms5 < 3000, '깊이 5 한 수 3초 미만');
}

// 5. 수행길 비급/비기: 각 변형 무작위 200판 불변식 + 복제 유지
{
  const { RunGame, MODS } = require('../beonjim/js/run.js');
  let bad = 0;
  for (const key of Object.keys(MODS)) for (let i = 0; i < 200; i++) {
    const g = new RunGame({ seed: 30000 + i, mods: i % 2 ? [[key], []] : [[], [key]] }); const rng = mulberry(i + 11);
    try {
      while (!g.isOver) {
        const ms = g.legalMoves(); g.play(ms[Math.floor(rng() * ms.length)]);
        const c = g.clone(); if (!(c instanceof RunGame) || c.mods !== g.mods) { bad++; break; }
        if (g.cardCount() !== 24 || g.heroes.some((h) => h < 0 || h > 6) || g.hands.some((h, p) => h.length > g.handMax(p))) { bad++; break; }
      }
    } catch (e) { bad++; }
  }
  ok(bad === 0, `수행길 변형 불변식 실패 ${bad}건`);
  const g = new RunGame({ seed: 1, mods: [['spareBrush', 'wideSleeve', 'inkSeed'], []] });
  ok(g.heroes[0] === 5 && g.hands[0].length === 6 && g.board.flat().filter((x) => x === 0).length === 4, '여분의 붓·넓은 소매·먹씨 시작 상태');
}

// 6. v2 규칙(정식 화면 기본): I 8방향 · II 상하좌우 · III 앞 1칸 · 덧칠도 번짐
{
  const g = new E.BeonjimGame({ seed: 1, mode: 'v2' }); empty(g);
  g.crown = { r: 4, c: 4 }; g.current = 0; g.board[3][6] = 1; g.board[5][5] = 1;
  g.hands[0] = [card(2, 1)]; g.play({ type: 'play', cardId: g.hands[0][0].id });
  ok(g.board[3][6] === 0 && g.board[5][5] === 0, 'v2 I 획: 대각선·상하 모두 물듦');
}
{
  const g = new E.BeonjimGame({ seed: 1, mode: 'v2' }); empty(g);
  g.crown = { r: 4, c: 4 }; g.current = 0; g.board[4][8] = 1; g.board[3][7] = 1; g.board[5][7] = 1;
  g.hands[0] = [card(2, 3)]; g.play({ type: 'play', cardId: g.hands[0][0].id });
  ok(g.board[4][8] === 0 && g.board[3][7] === 1 && g.board[5][7] === 1, 'v2 III 획: 진행 방향 앞 1칸만 물듦');
}
{
  const g = new E.BeonjimGame({ seed: 1, mode: 'v2' }); empty(g);
  g.crown = { r: 4, c: 4 }; g.current = 0; g.board[4][6] = 1; g.board[3][6] = 1; g.board[4][7] = 1; g.board[3][7] = 1;
  g.hands[0] = [card(2, 2)]; g.play({ type: 'hero', cardId: g.hands[0][0].id });
  ok(g.board[4][6] === 0 && g.board[3][6] === 0 && g.board[4][7] === 0 && g.board[3][7] === 1 && g.heroes[0] === 3, 'v2 덧칠: 빼앗은 칸에서 II 번짐(상하좌우)');
}

console.log(`\nBEONJIM EVAL: ${fail === 0 ? 'PASS' : 'FAIL'} (${pass}/${pass + fail})`);
process.exit(fail ? 1 : 0);
