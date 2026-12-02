// Triad 엔진 규칙 픽스처 + 1,000판 불변식 검증. 스펙: docs/spec/triad-spec.md
// 규칙 픽스처의 기대값은 스펙 §2~§3에서 손으로 계산한 값이다. 기본값: hp16 income5 rounds10 reflect0.75 investCost4.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { TriadGame } = require(path.join(ROOT, 'triad', 'js', 'engine.js'));

const A = (a, d, i) => ({ a, d, i });
const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
const fixtures = [];
const fx = (name, fn) => fixtures.push([name, fn]);
const hpOf = (g) => g.players.map((p) => p.hp);

fx('초기 상태', () => {
  const g = new TriadGame({ seed: 1 });
  return g.round === 1 && g.event === 'none' && !g.isOver && g.winner === null && g.history.length === 0
    && eq(g.players.map((p) => [p.hp, p.income, p.carry]), [[16, 5, 0], [16, 5, 0]]) && g.effectiveIncome(0) === 5;
});

fx('합법 배분 판정: 합계 5만 합법, 음수·소수 불법', () => {
  const g = new TriadGame({ seed: 1 });
  return g.legalAllocation(0, A(2, 2, 1)) === true && g.legalAllocation(0, A(2, 2, 2)) === false
    && g.legalAllocation(0, A(2, 2, 0)) === false && g.legalAllocation(0, A(-1, 3, 3)) === false
    && g.legalAllocation(0, A(2.5, 2.5, 0)) === false && g.legalAllocation(0, A(5, 0, 0)) === true;
});

fx('전부 막힘: 반사 floor(5×0.75)=3은 공격자에게', () => {
  const g = new TriadGame({ seed: 1 });
  const r = g.playRound([A(5, 0, 0), A(0, 5, 0)]);
  return r.success === true && eq(hpOf(g), [13, 16]) && eq(r.damage, [3, 0]);
});

fx('막히지 않은 공격 5는 상대에게, 투자 5는 소득 +1·이월 1', () => {
  const g = new TriadGame({ seed: 1 });
  g.playRound([A(5, 0, 0), A(0, 0, 5)]);
  return eq(hpOf(g), [16, 11]) && g.players[1].income === 6 && g.players[1].carry === 1 && g.players[0].income === 5;
});

fx('서로 공격: 각 방향을 따로 계산(반사 2와 1)', () => {
  const g = new TriadGame({ seed: 1 });
  g.playRound([A(3, 2, 0), A(2, 3, 0)]); // 0의 공격3 vs 1의 방어3 → 반사 floor(2.25)=2, 1의 공격2 vs 0의 방어2 → 반사 floor(1.5)=1
  return eq(hpOf(g), [14, 15]);
});

fx('부분 방어: 공격4 vs 방어2 → 막히지 않은 2, 반사 floor(1.5)=1', () => {
  const g = new TriadGame({ seed: 1 });
  g.playRound([A(4, 1, 0), A(0, 2, 3)]);
  return eq(hpOf(g), [15, 14]) && g.players[1].carry === 3 && g.players[1].income === 5;
});

fx('투자 이월은 라운드를 넘어 누적되고 4가 되면 소득 +1', () => {
  const g = new TriadGame({ seed: 1 });
  g.playRound([A(2, 0, 3), A(0, 5, 0)]);
  const mid = [g.players[0].income, g.players[0].carry];
  g.playRound([A(4, 0, 1), A(0, 5, 0)]);
  return eq(mid, [5, 3]) && g.players[0].income === 6 && g.players[0].carry === 0;
});

fx('소득 증가는 다음 라운드부터: 6이 된 다음 라운드 합계 6만 합법', () => {
  const g = new TriadGame({ seed: 1 });
  g.playRound([A(5, 0, 0), A(0, 0, 5)]); // 1은 투자 5 → 소득 6
  return g.round === 2 && g.effectiveIncome(1) === 6 && g.effectiveIncome(0) === 5
    && g.legalAllocation(1, A(3, 3, 0)) === true && g.legalAllocation(1, A(3, 2, 0)) === false
    && g.legalAllocation(0, A(3, 3, 0)) === false;
});

fx('불법 배분은 거부되고 상태가 변하지 않는다', () => {
  const g = new TriadGame({ seed: 1 });
  const r = g.playRound([A(5, 1, 0), A(0, 5, 0)]);
  return r.success === false && g.round === 1 && eq(hpOf(g), [16, 16]) && g.history.length === 0;
});

fx('체력 0 이하가 되면 즉시 종료하고 체력이 높은 쪽 승', () => {
  const g = new TriadGame({ seed: 1, hp: 3 });
  const r = g.playRound([A(5, 0, 0), A(0, 0, 5)]); // 1이 5 피해 → -2
  return r.over === true && g.isOver === true && g.winner === 0 && g.players[1].hp === -2 && g.history.length === 1;
});

fx('동시에 체력 0 이하 → 체력 비교, 같으면 소득 비교, 같으면 무승부', () => {
  const g = new TriadGame({ seed: 1, hp: 2 });
  g.playRound([A(5, 0, 0), A(5, 0, 0)]); // 둘 다 -3, 소득 5:5
  const g2 = new TriadGame({ seed: 1, hp: 2 });
  g2.playRound([A(5, 0, 0), A(4, 0, 1)]); // 0은 4 피해 → -2, 1은 5 피해 → -3 → 0 승
  return g.isOver && g.winner === null && g2.isOver && g2.winner === 0;
});

fx('라운드 수가 끝나면 종료: 체력 동률이면 소득이 높은 쪽이 승(마지막 라운드의 소득 증가 포함)', () => {
  const g = new TriadGame({ seed: 1, rounds: 1 });
  g.playRound([A(0, 0, 5), A(0, 5, 0)]); // 체력 16:16, 소득 6:5
  return g.isOver === true && g.winner === 0;
});

fx('체력도 소득도 같으면 무승부', () => {
  const g = new TriadGame({ seed: 1, rounds: 1 });
  g.playRound([A(0, 5, 0), A(0, 5, 0)]);
  return g.isOver === true && g.winner === null;
});

fx('10라운드를 합법적으로 끝까지 진행하면 종료되고 이후 playRound는 거부', () => {
  const g = new TriadGame({ seed: 1 });
  for (let k = 0; k < 10; k++) g.playRound([A(0, 5, 0), A(0, 5, 0)]);
  const r = g.playRound([A(0, 5, 0), A(0, 5, 0)]);
  return g.isOver === true && g.history.length === 10 && r.success === false;
});

fx('사건 windfall: 이번 라운드 유효 소득 +1', () => {
  const g = new TriadGame({ seed: 1, events: true, eventSequence: ['windfall'] });
  const r = g.playRound([A(6, 0, 0), A(0, 6, 0)]);
  return g.history[0].event === 'windfall' && r.success === true && eq(hpOf(g), [16 - Math.floor(6 * 0.75), 16]);
});

fx('사건 tax: 유효 소득 −1 (소득 5 → 4)', () => {
  const g = new TriadGame({ seed: 1, events: true, eventSequence: ['tax'] });
  return g.event === 'tax' && g.effectiveIncome(0) === 4 && g.legalAllocation(0, A(2, 1, 1)) === true && g.legalAllocation(0, A(5, 0, 0)) === false;
});

fx('사건 wall: 방어 판정에 +2 (공격5 vs 방어3+2 → 전부 막힘, 반사 3)', () => {
  const g = new TriadGame({ seed: 1, events: true, eventSequence: ['wall'] });
  g.playRound([A(5, 0, 0), A(0, 3, 2)]);
  return eq(hpOf(g), [13, 16]);
});

fx('사건 noreflect: 막혀도 반사가 없다', () => {
  const g = new TriadGame({ seed: 1, events: true, eventSequence: ['noreflect'] });
  g.playRound([A(5, 0, 0), A(0, 5, 0)]);
  return eq(hpOf(g), [16, 16]);
});

fx('사건 모드를 끄면 사건은 항상 none이고, 모드가 켜져 있어도 eventSequence가 모자라면 none', () => {
  const g = new TriadGame({ seed: 1, events: false });
  const h = new TriadGame({ seed: 1, events: true, eventSequence: ['tax'] });
  g.playRound([A(0, 5, 0), A(0, 5, 0)]);
  h.playRound([A(0, 4, 0), A(0, 4, 0)]);
  return g.history[0].event === 'none' && g.event === 'none' && h.event === 'none';
});

fx('결정적 재현: 같은 시드·같은 배분이면 같은 기록(사건 포함)', () => {
  const run = () => { const g = new TriadGame({ seed: 42, events: true }); for (let k = 0; k < 4; k++) { const E = g.effectiveIncome(0); g.playRound([A(E, 0, 0), A(0, E, 0)]); } return JSON.stringify(g.history); };
  return run() === run();
});

fx('사건은 5종을 모두 낼 수 있다(시드 난수)', () => {
  const seen = new Set();
  for (let s = 1; s <= 60; s++) { const g = new TriadGame({ seed: s, events: true }); seen.add(g.event); }
  return seen.size === 5 && ['none', 'windfall', 'tax', 'noreflect', 'wall'].every((e) => seen.has(e));
});

fx('clone은 독립적이며 난수 진행 상태까지 복사한다', () => {
  const g = new TriadGame({ seed: 9, events: true });
  g.playRound([A(g.effectiveIncome(0), 0, 0), A(0, g.effectiveIncome(1), 0)]);
  const c = g.clone();
  const E = c.effectiveIncome(0);
  c.playRound([A(0, E, 0), A(0, c.effectiveIncome(1), 0)]);
  const E2 = g.effectiveIncome(0);
  g.playRound([A(0, E2, 0), A(0, g.effectiveIncome(1), 0)]);
  return g.history.length === 2 && c.history.length === 2 && g.history[1].event === c.history[1].event && JSON.stringify(g.history) === JSON.stringify(c.history);
});

fx('clone을 바꿔도 원본은 변하지 않는다', () => {
  const g = new TriadGame({ seed: 3 });
  const c = g.clone();
  c.playRound([A(5, 0, 0), A(0, 0, 5)]);
  return g.round === 1 && g.history.length === 0 && eq(hpOf(g), [16, 16]);
});

// ---- 1,000판 불변식 (사건 끔/켬 반반, 무작위 합법 배분) ----
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function randomAlloc(E, rng) { const a = Math.floor(rng() * (E + 1)); const d = Math.floor(rng() * (E - a + 1)); return A(a, d, E - a - d); }
let invariantFailures = 0; const reasons = [];
const bad = (m) => { invariantFailures++; if (reasons.length < 5) reasons.push(m); };
for (let n = 0; n < 1000; n++) {
  const rng = mulberry32(1000 + n);
  const g = new TriadGame({ seed: n + 1, events: n % 2 === 1 });
  let prevInc = [5, 5], rounds = 0;
  while (!g.isOver && rounds < 20) {
    const E = [g.effectiveIncome(0), g.effectiveIncome(1)];
    const allocs = [randomAlloc(E[0], rng), randomAlloc(E[1], rng)];
    const r = g.playRound(allocs);
    rounds++;
    if (!r.success) { bad(`판 ${n}: 합법 배분 거부 ${r.error}`); break; }
    for (const p of [0, 1]) {
      if (g.players[p].income < prevInc[p]) bad(`판 ${n}: 소득 감소`);
      if (g.players[p].carry < 0 || g.players[p].carry >= 4) bad(`판 ${n}: carry 범위 ${g.players[p].carry}`);
      if (g.players[p].hp > 16) bad(`판 ${n}: 체력이 초기값보다 큼`);
      prevInc[p] = g.players[p].income;
    }
    if (g.history.length !== rounds) bad(`판 ${n}: 기록 길이 불일치`);
  }
  if (!g.isOver) bad(`판 ${n}: 종료되지 않음`);
  if (rounds > 10) bad(`판 ${n}: 10라운드 초과`);
  const [h0, h1] = [g.players[0].hp, g.players[1].hp];
  const [i0, i1] = [g.players[0].income, g.players[1].income];
  const expect = h0 > h1 ? 0 : h0 < h1 ? 1 : i0 > i1 ? 0 : i0 < i1 ? 1 : null;
  if (g.winner !== expect) bad(`판 ${n}: 승자 불일치 ${g.winner} vs ${expect}`);
}

let passed = 0;
for (const [name, fn] of fixtures) {
  let ok = false;
  try { ok = fn() === true; } catch (e) { console.error('  예외:', name, String(e).slice(0, 120)); }
  console.log(`${ok ? '✅' : '❌'} ${name}`);
  if (ok) passed++;
}
console.log(`\n• 규칙 픽스처     : ${passed}/${fixtures.length} ${passed === fixtures.length ? 'PASS' : 'FAIL'}`);
console.log(`• 불변식 실패 건수: ${invariantFailures}건 → ${invariantFailures === 0 ? '✅ PASS' : '❌ FAIL'}`);
if (reasons.length) console.log('  사유:', reasons);
process.exit(passed === fixtures.length && invariantFailures === 0 ? 0 : 1);
