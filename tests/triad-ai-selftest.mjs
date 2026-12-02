// Triad AI 성향 셀프테스트. 스펙: docs/spec/triad-spec.md §5. 설계 시뮬레이션의 결정적 승패 행렬을 실제 엔진으로 재현한다.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { TriadGame } = require(path.join(ROOT, 'triad', 'js', 'engine.js'));
const AI = require(path.join(ROOT, 'triad', 'js', 'ai.js')).TriadAI || require(path.join(ROOT, 'triad', 'js', 'ai.js'));

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let failed = 0, total = 0;
const check = (ok, name) => { total++; if (!ok) failed++; console.log(`${ok ? '✅' : '❌'} ${name}`); };
const A = (a, d, i) => ({ a, d, i });
const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
const alloc = (g, p, persona, noise = 0, seed = 1) => AI.chooseAllocation(g, p, persona, mulberry32(seed), { noise });

check(eq(AI.PERSONAS, ['random', 'rush', 'boom', 'turtle', 'reader']), `PERSONAS: ${AI.PERSONAS && AI.PERSONAS.join(',')}`);

// 1) 라운드 1(소득 5)에서 noise=0 배분
{
  const g = new TriadGame({ seed: 1 });
  check(eq(alloc(g, 0, 'rush'), A(5, 0, 0)), 'rush 라운드1 = {5,0,0}  (0.9×5=4.5 → Math.round → 5)');
  check(eq(alloc(g, 0, 'boom'), A(0, 0, 5)), 'boom 라운드1 = 전부 투자 {0,0,5}');
  check(eq(alloc(g, 0, 'turtle'), A(1, 4, 0)), 'turtle 라운드1 = {1,4,0}');
  check(eq(alloc(g, 0, 'reader'), A(2, 2, 1)), 'reader 라운드1(기록 없음) = clamp(E/3,E/3) = {2,2,1}');
}

// 2) boom: 라운드 4까지 투자, 5라운드부터 전부 공격
{
  const g = new TriadGame({ seed: 1 });
  const idle = [A(0, 5, 0), A(0, 5, 0)];
  for (let r = 1; r <= 4; r++) { const a = alloc(g, 0, 'boom'); if (!eq(a, A(0, 0, g.effectiveIncome(0)))) { check(false, `boom 라운드 ${r}은 전부 투자`); break; } g.playRound([a, A(0, g.effectiveIncome(1), 0)]); }
  const a5 = alloc(g, 0, 'boom');
  check(eq(a5, A(g.effectiveIncome(0), 0, 0)), `boom 라운드 5 = 전부 공격 (소득 ${g.effectiveIncome(0)})`);
}

// 3) reader: 상대의 직전 라운드 배분에 반응
{
  const mk = (opp) => { const g = new TriadGame({ seed: 1 }); g.playRound([A(5, 0, 0), opp]); return g; };
  check(eq(alloc(mk(A(5, 0, 0)), 0, 'reader'), A(0, 4, 1)), 'reader: 상대가 공격 중심이면 방어 {0,4,1}');
  check(eq(alloc(mk(A(0, 0, 5)), 0, 'reader'), A(4, 0, 1)), 'reader: 상대가 투자 중심이면 공격 {4,0,1}');
  check(eq(alloc(mk(A(0, 5, 0)), 0, 'reader'), A(0, 0, 5)), 'reader: 상대가 방어 중심이면 투자 {0,0,5}');
  check(eq(alloc(mk(A(2, 2, 1)), 0, 'reader'), A(0, 4, 1)), 'reader: 공격=방어 동률(공격 우선)이면 방어 {0,4,1}');
  // 좌석 1에서도 상대(좌석 0)의 직전 배분을 본다
  const g = new TriadGame({ seed: 1 }); g.playRound([A(0, 0, 5), A(0, 5, 0)]);
  check(eq(alloc(g, 1, 'reader'), A(4, 0, 1)), 'reader(좌석 1): 상대(좌석 0)가 투자 중심이면 공격');
}

// 4) 합법성: 사건 켬/끔, 무작위 진행 중 모든 성향·좌석·노이즈에서 항상 합법
{
  let bad = 0, calls = 0;
  const rng = mulberry32(77);
  for (let n = 0; n < 300; n++) {
    const g = new TriadGame({ seed: n + 1, events: n % 2 === 0 });
    while (!g.isOver) {
      const al = [0, 1].map((p) => { const persona = AI.PERSONAS[Math.floor(rng() * AI.PERSONAS.length)]; const a = AI.chooseAllocation(g, p, persona, rng, { noise: [0, 0.1, 0.5, 1][Math.floor(rng() * 4)] }); calls++; if (!g.legalAllocation(p, a)) bad++; return a; });
      g.playRound(al);
    }
  }
  check(bad === 0, `모든 호출이 합법 배분 (${calls}회, 불법 ${bad})`);
}

// 5) 결정성과 노이즈
{
  const g = new TriadGame({ seed: 5 });
  check(eq(alloc(g, 0, 'turtle', 0, 1), alloc(g, 0, 'turtle', 0, 999)), 'noise=0이면 rng와 무관하게 결정적');
  const seqA = [], seqB = [];
  for (const s of [seqA, seqB]) { const r = mulberry32(3); for (let k = 0; k < 20; k++) s.push(AI.chooseAllocation(g, 0, 'random', r, { noise: 0.1 })); }
  check(eq(seqA, seqB), '같은 rng 시드면 같은 수열');
  const r = mulberry32(11); let diff = 0; const N = 3000;
  for (let k = 0; k < N; k++) if (!eq(AI.chooseAllocation(g, 0, 'rush', r, { noise: 0.5 }), A(5, 0, 0))) diff++;
  check(diff / N > 0.4 && diff / N < 0.55, `noise=0.5에서 rush가 규정 배분에서 벗어나는 비율 ${(diff / N).toFixed(2)} (기대 약 0.48)`);
  const seen = new Set(); const r2 = mulberry32(4);
  for (let k = 0; k < 4000; k++) seen.add(JSON.stringify(AI.chooseAllocation(g, 0, 'random', r2, {})));
  check(seen.size === 21, `random은 E=5의 합법 배분 21가지를 모두 낸다 (${seen.size})`);
  let threw = false; try { AI.chooseAllocation(g, 0, 'nope', mulberry32(1), {}); } catch { threw = true; }
  check(threw, '알 수 없는 성향은 예외');
}

// 6) 설계 행렬 재현: noise=0, 사건 끔, 기본 매개변수. 행이 열을 이기면 1, 지면 0, 비기면 .5 (docs/spec/triad-spec.md §1 표)
function duel(a, b) {
  const g = new TriadGame({ seed: 1 });
  while (!g.isOver) g.playRound([alloc(g, 0, a), alloc(g, 1, b)]);
  return g.winner === 0 ? 1 : g.winner === 1 ? 0 : 0.5;
}
const P = ['rush', 'boom', 'turtle', 'reader'];
const EXPECT = { rush: [0.5, 1, 0, 0], boom: [0, 0.5, 1, 0], turtle: [1, 0, 0.5, 1], reader: [1, 1, 0, 0.5] };
{
  const wrong = [];
  for (const a of P) P.forEach((b, j) => { const got = duel(a, b); if (got !== EXPECT[a][j]) wrong.push(`${a} vs ${b}: ${got} (기대 ${EXPECT[a][j]})`); });
  check(wrong.length === 0, `설계 행렬 재현(16칸) ${wrong.length ? '불일치: ' + wrong.join('; ') : '전부 일치'}`);
  check(duel('rush', 'boom') === 1 && duel('boom', 'turtle') === 1 && duel('turtle', 'rush') === 1, '핵심 순환 rush>boom>turtle>rush');
}

console.log(`\n${failed === 0 ? '모든 검증 통과' : `실패 ${failed}건`} (${total - failed}/${total})`);
process.exit(failed === 0 ? 0 : 1);
