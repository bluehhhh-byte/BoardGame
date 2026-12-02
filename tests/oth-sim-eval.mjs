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

// 음성 픽스처: 기대 착수 가능 여부와 뒤집힌 칸을 직접 지정
fx('음성: 가로줄 끝에서 반대편 줄로 래핑하지 않음', () => {
  // (0,7)=백, (1,0)=흑. 1차원 인덱스로는 이어지지만 판에서는 이어지지 않는다. 흑이 (0,6)에 두어도 (0,7)은 뒤집히지 않음.
  const g = setup([[0, 7, 2], [1, 0, 1]]);
  eq(g.legalMoves().length, 0, '래핑으로 생기는 합법수 없음');
  eq(g.play(0, 6).success, false, '(0,6) 래핑 착수 거부');
  // 반대 방향: 백 (1,0), 흑 (0,7). 흑이 (1,1)에 두면 (1,0) 왼쪽은 판 밖이라 이어지지 않음
  const h = setup([[1, 0, 2], [0, 7, 1]]);
  eq(h.play(1, 1).success, false, '(1,1) 왼쪽 래핑 착수 거부');
  eq(h.legalMoves().length, 0, '합법수 없음');
});
fx('음성: 사이에 빈칸이 있으면 뒤집지 않음', () => {
  const g = setup([[3, 4, 2], [3, 6, 1]]); // 흑(3,3) 후보: (3,4)백 (3,5)빈 (3,6)흑
  eq(g.play(3, 3).success, false, '빈칸 낀 줄은 불법');
  const h = setup([[3, 4, 2], [3, 5, 2], [3, 7, 1], [5, 5, 2], [6, 6, 0], [7, 7, 1]]); // 가로는 (3,6) 빈칸에서 끊김, 대각선은 (6,6) 빈칸에서 끊김
  eq(h.play(3, 3).success, false, '(3,3) 거부'); eq(h.play(4, 4).success, false, '(4,4): (5,5)백 (6,6)빈 (7,7)흑 → 거부');
  eq(count(h, 2), 3, '백 돌 그대로');
});
fx('음성: 내 돌 바로 옆(사이에 상대 돌 없음)에는 놓을 수 없음', () => {
  const g = setup([[3, 4, 1]]);
  eq(g.legalMoves(1), [], '내 돌만 있으면 합법수 없음');
  eq(g.play(3, 3).success, false, '내 돌 옆 거부');
  const h = setup([[3, 4, 1], [3, 5, 2]]); // (3,3): 내 돌 바로 옆. 그 너머 백이 있어도 불가
  eq(h.play(3, 3).success, false, '내 돌 너머 상대 돌이 있어도 거부');
});
fx('음성: 끝까지 상대 돌만 있고 내 돌로 닫히지 않으면 뒤집지 않음', () => {
  const g = setup([[3, 4, 2], [3, 5, 2], [3, 6, 2], [3, 7, 2]]);
  eq(g.play(3, 3).success, false, '판 끝까지 백이면 거부');
});
fx('방향마다 2칸 이상 연속 뒤집기', () => {
  DIRS.forEach(([dr, dc]) => {
    // 착수점이 판 안쪽에서 3칸 앞까지 닿도록 방향 반대쪽 모서리 근처에서 시작
    const r0 = dr > 0 ? 1 : dr < 0 ? 6 : 3, c0 = dc > 0 ? 1 : dc < 0 ? 6 : 3;
    const h = setup([[r0 + dr, c0 + dc, 2], [r0 + 2 * dr, c0 + 2 * dc, 2], [r0 + 3 * dr, c0 + 3 * dc, 1]]);
    const res = h.play(r0, c0);
    ok(res.success, `(${dr},${dc}) 착수 성공`);
    eq(res.flipped.length, 2, `(${dr},${dc}) 2칸 뒤집힘`);
    eq(h.board[r0 + dr][c0 + dc], 1, '첫 칸'); eq(h.board[r0 + 2 * dr][c0 + 2 * dc], 1, '둘째 칸');
    eq(count(h, 1), 4, '흑 4개'); eq(count(h, 2), 0, '백 0개');
  });
});
fx('clone: rng 진행 상태 복사 (같은 호출 수열 → 같은 난수)', () => {
  const g = new OthelloGame({ seed: 11 });
  for (let i = 0; i < 17; i++) g.rng();
  const c = g.clone();
  const seqC = Array.from({ length: 25 }, () => c.rng());
  const seqG = Array.from({ length: 25 }, () => g.rng());
  eq(seqC, seqG, '복제 후 같은 호출 수열은 같은 난수');
  const fresh = new OthelloGame({ seed: 11 });
  ok(g.clone().rng() !== fresh.rng(), '시드 처음으로 되돌아가지 않음');
  // 복제본 진행이 원본에 영향 없음
  const h = g.clone(); h.rng(); h.rng();
  const peek = g.clone().rng();
  eq(g.rng(), peek, '원본 위치 불변');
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

// ---------------- 독립 참조 구현 (엔진과 다른 방식: 10×10 테두리 1차원 배열 + 오프셋 순회) ----------------
// 테두리(값 3)가 있어 줄바꿈 래핑이 구조적으로 불가능하다. 엔진의 board/DIRS/_flipsAt를 쓰지 않는다.
const REF_OFFS = [-11, -10, -9, -1, 1, 9, 10, 11];
const refIdx = (r, c) => (r + 1) * 10 + (c + 1);
function refNew() {
  const b = new Array(100).fill(3);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) b[refIdx(r, c)] = 0;
  b[refIdx(3, 3)] = 2; b[refIdx(4, 4)] = 2; b[refIdx(3, 4)] = 1; b[refIdx(4, 3)] = 1;
  return { b, turn: 1, over: false };
}
function refFlips(b, i, p) {
  if (b[i] !== 0) return [];
  const q = 3 - p, out = [];
  for (const o of REF_OFFS) {
    let j = i + o, n = 0;
    while (b[j] === q) { j += o; n++; }
    if (n > 0 && b[j] === p) for (let k = 1; k <= n; k++) out.push(i + k * o);
  }
  return out;
}
function refMoves(b, p) {
  const res = new Map();
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const f = refFlips(b, refIdx(r, c), p);
    if (f.length) res.set(refIdx(r, c), f);
  }
  return res;
}
function refPlay(s, i) {
  const f = refMoves(s.b, s.turn).get(i);
  const me = s.turn;
  s.b[i] = me; for (const k of f) s.b[k] = me;
  if (refMoves(s.b, 3 - me).size) s.turn = 3 - me;
  else if (!refMoves(s.b, me).size) s.over = true;
  return f;
}
function refCounts(b) { let x = 0, y = 0; for (const v of b) { if (v === 1) x++; else if (v === 2) y++; } return [x, y]; }
const sortedNums = (a) => a.slice().sort((x, y) => x - y);
let refMismatch = 0, refPlies = 0;
const REF_GAMES = 300;
for (let i = 0; i < REF_GAMES; i++) {
  const g = new OthelloGame({ seed: 5000 + i });
  const s = refNew();
  const rng = mulberry32(i * 104729 + 7);
  const bad = (m) => { refMismatch++; fail(`ref game ${i} ply ${refPlies}: ${m}`); };
  for (let ply = 0; ; ply++) {
    // 매 수마다 보드·턴·종료 일치
    const flat = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (g.board[r][c] !== s.b[refIdx(r, c)]) flat.push([r, c]);
    if (flat.length) { bad('보드 불일치'); break; }
    if (g.turn !== s.turn || g.isOver !== s.over) { bad(`턴/종료 불일치 (${g.turn},${g.isOver}) vs (${s.turn},${s.over})`); break; }
    if (s.over) {
      const [bk, wh] = refCounts(s.b);
      const w = bk > wh ? 1 : wh > bk ? 2 : 0;
      if (g.winner !== w) bad(`승자 불일치 ${g.winner} vs ${w}`);
      break;
    }
    const em = g.legalMoves().map((m) => m.r * 8 + m.c).sort((x, y) => x - y);
    const rm = sortedNums([...refMoves(s.b, s.turn).keys()].map((k) => Math.floor(k / 10 - 1) * 8 + (k % 10 - 1)));
    if (JSON.stringify(em) !== JSON.stringify(rm)) { bad(`합법수 집합 불일치 ${em} vs ${rm}`); break; }
    const pick = em[Math.floor(rng() * em.length)];
    const [pr, pc] = [Math.floor(pick / 8), pick % 8];
    const res = g.play(pr, pc);
    const rf = refPlay(s, refIdx(pr, pc));
    const ef = sortedNums(res.flipped.map(([r, c]) => refIdx(r, c)));
    if (JSON.stringify(ef) !== JSON.stringify(sortedNums(rf))) { bad(`뒤집힌 칸 불일치 (${pr},${pc})`); break; }
    refPlies++;
  }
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
console.log(`• 독립 참조 구현 대조: ${REF_GAMES}판 ${refPlies}수, 불일치 ${refMismatch}건`);
console.log(`• 합법수/play 불일치: ${mismatch}건`);
console.log(`• 소요 시간       : ${elapsed} ms`);
console.log(`• 불변식 실패 건수: ${failures}건 → ${failures === 0 ? '✅ PASS' : '❌ FAIL'}`);

if (failures > 0) process.exit(1);
