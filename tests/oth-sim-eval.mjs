// Rule Fixture Gate & 1,000-Game Headless Invariant Eval for #08 Othello
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { OthelloGame, mulberry32, DIRS } = require(path.join(__dirname, '..', 'othello', 'js', 'engine.js'));

const TOTAL_GAMES = 1000;
let failures = 0;
const fail = (msg) => { failures++; console.error(`❌ ${msg}`); };

const empty = () => Array.from({ length: 8 }, () => new Array(8).fill(0));
const boardKey = (g) => JSON.stringify([g.board, g.turn, g.isOver, g.moveCount, g.passCount, g.log.length]);
function setup(rows, turn = 1) {
  const g = new OthelloGame({ seed: 1 });
  g.board = empty();
  for (const [r, c, v] of rows) g.board[r][c] = v;
  g.turn = turn;
  return g;
}
const count = (g, v) => g.board.flat().filter((x) => x === v).length;

// ---------------- 규칙 픽스처 ----------------
const fixtures = [];
const fx = (name, fn) => fixtures.push({ name, fn });
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
const ok = (v, m) => { if (!v) throw new Error(m); };

fx('초기 배치(중앙 4칸, 흑 선공, 흑 합법수 4개)', () => {
  const g = new OthelloGame({ seed: 1 });
  eq(g.board[3][3], 2, 'd4 백'); eq(g.board[4][4], 2, 'e5 백');
  eq(g.board[3][4], 1, 'e4 흑'); eq(g.board[4][3], 1, 'd5 흑');
  eq(g.turn, 1, '흑 선공'); eq(g.score(), { black: 2, white: 2 }, '점수');
  eq(g.isOver, false, '미종료'); eq(g.moveCount, 0, 'moveCount');
  eq(g.legalMoves().map((m) => `${m.r},${m.c}`).sort(), ['2,3', '3,2', '4,5', '5,4'], '초기 합법수');
});

DIRS.forEach(([dr, dc]) => {
  fx(`뒤집기 방향 (${dr},${dc})`, () => {
    const g = setup([[3 + dr, 3 + dc, 2], [3 + 2 * dr, 3 + 2 * dc, 1]]);
    const res = g.play(3, 3);
    ok(res.success, '착수 성공');
    eq(res.flipped, [[3 + dr, 3 + dc]], '뒤집힌 돌');
    eq(g.board[3 + dr][3 + dc], 1, '뒤집힘');
    eq(count(g, 1), 3, '흑 3개');
  });
});

fx('여러 방향 동시 뒤집기 + 한 방향 연속 여러 개', () => {
  const g = setup([[3, 4, 2], [3, 5, 2], [3, 6, 1], [4, 3, 2], [5, 3, 1], [4, 4, 2], [5, 5, 1], [2, 2, 2], [1, 1, 1]]);
  const res = g.play(3, 3);
  ok(res.success, '성공');
  eq(res.flipped.length, 5, '5개 뒤집힘');
  for (const [r, c] of [[3, 4], [3, 5], [4, 3], [4, 4], [2, 2]]) eq(g.board[r][c], 1, `(${r},${c})`);
});

fx('불법수 거부(상태 불변)', () => {
  const g = new OthelloGame({ seed: 1 });
  const before = boardKey(g);
  for (const [r, c] of [[0, 0], [3, 3], [3, 4], [-1, 0], [8, 8], [2, 2]]) {
    const res = g.play(r, c);
    eq(res.success, false, `(${r},${c}) 거부`);
    eq(res.flipped, [], 'flipped 비어 있음');
  }
  eq(g.play(1.5, 2).success, false, '비정수'); eq(g.play('a', 'b').success, false, '문자열');
  eq(boardKey(g), before, '상태 불변');
});

fx('자동 패스(상대 둘 곳 없음 → 내가 계속)', () => {
  const rows = [[0, 1, 2], [0, 2, 1], [7, 6, 2]];
  for (let c = 0; c <= 5; c++) rows.push([7, c, 1]);
  const g = setup(rows);
  const res = g.play(0, 0);
  ok(res.success && res.passed && !res.over, '패스 발생');
  eq(g.turn, 1, '턴 유지'); eq(g.passCount, 1, '패스 횟수');
  ok(g.log.some((e) => e.type === 'pass' && e.player === 2), '패스 로그');
  ok(g.play(7, 7).success, '이어서 착수');
});

fx('양쪽 모두 못 두면 종료 + 승자', () => {
  const g = setup([[0, 1, 2], [0, 2, 1]]);
  const res = g.play(0, 0);
  ok(res.success && res.over && g.isOver, '종료');
  eq(g.winner, 1, '흑 승'); eq(g.score(), { black: 3, white: 0 }, '점수');
  eq(g.legalMoves(), [], '종료 후 합법수 없음');
  const key = boardKey(g);
  eq(g.play(5, 5).success, false, '종료 후 착수 거부'); eq(boardKey(g), key, '불변');
});

function fullBoardEnd(blackPlaysLast) {
  // (0,0) 빈칸, (0,1) 상대, (0,2) 내 돌 → 둔 뒤 보드 가득, 32:32
  const me = blackPlaysLast ? 1 : 2, opp = 3 - me;
  const g = setup([], me);
  g.board[0][1] = opp; g.board[0][2] = me;
  for (let c = 3; c < 8; c++) g.board[0][c] = opp;
  let n = 0;
  for (let r = 1; r < 8; r++) for (let c = 0; c < 8; c++) g.board[r][c] = (n++ < 29) ? me : opp;
  return g;
}
fx('무승부(32:32) + 보드 가득 참', () => {
  const g = fullBoardEnd(true);
  eq(count(g, 0), 1, '빈칸 1');
  const res = g.play(0, 0);
  ok(res.success && res.over, '종료'); eq(res.flipped.length, 1, '1개만 뒤집힘');
  eq(count(g, 0), 0, '가득 참'); eq(g.score(), { black: 32, white: 32 }, '32:32');
  eq(g.winner, 0, '무승부');
});

fx('백 착수 종료 / 백 승리 / 진행 중 winner는 null', () => {
  const g = fullBoardEnd(false);
  eq(g.winner, null, '진행 중 winner null');
  ok(g.play(0, 0).success, '백 착수'); ok(g.isOver, '종료'); eq(g.winner, 0, '32:32 무승부');
  const h = setup([[0, 1, 1], [0, 2, 2]], 2);
  h.play(0, 0); eq(h.winner, 2, '백 승');
});

fx('clone 독립성', () => {
  const g = new OthelloGame({ seed: 7 });
  g.play(2, 3);
  const c = g.clone();
  eq(boardKey(c), boardKey(g), '복제 직후 동일');
  const before = boardKey(g);
  const cm = c.legalMoves()[0];
  c.play(cm.r, cm.c);
  eq(boardKey(g), before, '복제본 착수가 원본에 영향 없음');
  const before2 = boardKey(c);
  const m = g.legalMoves()[0]; g.play(m.r, m.c);
  eq(boardKey(c), before2, '원본 착수가 복제본에 영향 없음');
  c.board[0][0] = 1; eq(g.board[0][0], 0, 'board 깊은 복사');
  c.log.push({}); ok(g.log.length !== c.log.length, 'log 깊은 복사');
});

fx('getStateSnapshot 깊은 복사', () => {
  const g = new OthelloGame({ seed: 1 });
  const s = g.getStateSnapshot();
  s.board[0][0] = 9;
  eq(g.board[0][0], 0, '스냅샷 변경이 원본에 영향 없음');
  eq(s.turn, 1, 'turn'); eq(s.score, { black: 2, white: 2 }, 'score');
});

function playRandom(seed) {
  const g = new OthelloGame({ seed });
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const seq = [];
  while (!g.isOver) {
    const ms = g.legalMoves();
    const m = ms[Math.floor(rng() * ms.length)];
    g.play(m.r, m.c); seq.push([m.r, m.c]);
  }
  return { g, seq };
}
fx('같은 시드·수열 → 결정적 재현', () => {
  const a = playRandom(42), b = playRandom(42);
  eq(a.seq, b.seq, '같은 수열');
  eq(JSON.stringify(a.g.getStateSnapshot()), JSON.stringify(b.g.getStateSnapshot()), '같은 결과');
  const g1 = new OthelloGame({ seed: 5 }), g2 = new OthelloGame({ seed: 5 });
  for (const [r, c] of a.seq) { g1.play(r, c); g2.play(r, c); }
  eq(JSON.stringify(g1.getStateSnapshot()), JSON.stringify(g2.getStateSnapshot()), '수열 재생 결과 동일');
  eq(g1.rng(), g2.rng(), '같은 시드 난수열');
  ok(new OthelloGame({ seed: 5 }).rng() !== new OthelloGame({ seed: 6 }).rng(), '다른 시드 다른 난수');
});

const failedFixtures = [];
for (const f of fixtures) {
  try { f.fn(); } catch (e) { failedFixtures.push(f.name); fail(`픽스처 [${f.name}]: ${e.message}`); }
}

// ---------------- 1,000판 헤드리스 불변식 ----------------
const t0 = Date.now();
const results = { black: 0, white: 0, draw: 0 };
let totalMoves = 0, totalPasses = 0, fullBoards = 0, mismatch = 0;
for (let i = 0; i < TOTAL_GAMES; i++) {
  const seed = 1000 + i;
  const g = new OthelloGame({ seed });
  const rng = mulberry32(seed * 7919 + 13);
  let plies = 0;
  while (!g.isOver) {
    if (plies++ > 70) { fail(`game ${i}: 무한 루프 의심`); break; }
    const moves = g.legalMoves();
    if (!moves.length) { fail(`game ${i}: 진행 중인데 합법수 없음`); break; }
    const listed = new Set(moves.map((m) => m.r * 8 + m.c));
    const key = boardKey(g);
    // 합법수 목록 ↔ play 결과 일치 (목록 밖 칸은 거부 + 상태 불변)
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if (listed.has(r * 8 + c)) continue;
      if (g.play(r, c).success) { mismatch++; fail(`game ${i}: 목록에 없는 (${r},${c}) 착수 성공`); }
    }
    if (boardKey(g) !== key) fail(`game ${i}: 불법수 시도 후 상태 변함`);
    const m = moves[Math.floor(rng() * moves.length)];
    const me = g.turn;
    const before = g.score();
    const res = g.play(m.r, m.c);
    if (!res.success) { mismatch++; fail(`game ${i}: 합법수 (${m.r},${m.c}) 착수 실패`); break; }
    if (JSON.stringify(res.flipped) !== JSON.stringify(m.flips)) { mismatch++; fail(`game ${i}: flips 불일치`); }
    const s = g.score();
    const gain = m.flips.length;
    const [mine, theirs] = me === 1 ? ['black', 'white'] : ['white', 'black'];
    if (s[mine] !== before[mine] + 1 + gain || s[theirs] !== before[theirs] - gain) fail(`game ${i}: 돌 수 증감 오류`);
    if (s.black + s.white !== 4 + g.moveCount) fail(`game ${i}: 돌 수 보존 위반 (${s.black}+${s.white} != 4+${g.moveCount})`);
    if (!g.isOver && g.legalMoves().length === 0) fail(`game ${i}: 턴 플레이어가 둘 곳 없는데 미종료`);
  }
  if (!g.isOver) continue;
  const s = g.score();
  if (g.legalMoves(1).length || g.legalMoves(2).length) fail(`game ${i}: 종료인데 합법수 존재`);
  if (g.moveCount !== s.black + s.white - 4) fail(`game ${i}: 종료 점수 합 오류`);
  const expected = s.black > s.white ? 1 : s.white > s.black ? 2 : 0;
  if (g.winner !== expected) fail(`game ${i}: winner 불일치`);
  if (g.log.filter((e) => e.type === 'move').length !== g.moveCount) fail(`game ${i}: 로그 수 불일치`);
  if (g.log.filter((e) => e.type === 'pass').length !== g.passCount) fail(`game ${i}: 패스 수 불일치`);
  results[expected === 1 ? 'black' : expected === 2 ? 'white' : 'draw']++;
  totalMoves += g.moveCount; totalPasses += g.passCount;
  if (s.black + s.white === 64) fullBoards++;
}
const elapsed = Date.now() - t0;

console.log('================================================================');
console.log('⚫⚪ BoardGame (#08 오델로) 1,000판 헤드리스 Eval 리포트');
console.log('================================================================');
console.log(`• 규칙 픽스처     : ${fixtures.length - failedFixtures.length}/${fixtures.length} PASS`);
fixtures.forEach((f) => console.log(`    ${failedFixtures.includes(f.name) ? '✗' : '✓'} ${f.name}`));
console.log(`• 총 실행 판수    : ${TOTAL_GAMES}판 (무작위 합법수)`);
console.log(`• 결과 분포       : 흑 ${results.black} / 백 ${results.white} / 무승부 ${results.draw}`);
console.log(`• 평균 착수 수    : ${(totalMoves / TOTAL_GAMES).toFixed(1)} (보드 가득 참 ${fullBoards}판, 패스 ${totalPasses}회)`);
console.log(`• 합법수/play 불일치: ${mismatch}건`);
console.log(`• 소요 시간       : ${elapsed} ms`);
console.log(`• 불변식 실패 건수: ${failures}건 → ${failures === 0 ? '✅ PASS' : '❌ FAIL'}`);

if (failures > 0) process.exit(1);
