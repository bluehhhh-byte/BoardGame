// 오델로 AI 성향 + AI Lab 어댑터 검증.  실행: node tests/oth-ai-selftest.mjs [--table]
//  --table: 성향 간 100판 총당전(좌석 교대) 승률표를 추가로 출력한다.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import adapter from '../lab/adapters/othello.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { OthelloGame, mulberry32 } = require(path.join(__dirname, '..', 'othello', 'js', 'engine.js'));
const AI = require(path.join(__dirname, '..', 'othello', 'js', 'ai.js'));

let failures = 0;
const check = (cond, msg) => { if (cond) console.log(`✅ ${msg}`); else { failures++; console.error(`❌ ${msg}`); } };
const ALL = AI.PERSONAS;

check(JSON.stringify(ALL) === JSON.stringify(['random', 'greedy', 'positional', 'mobility', 'corner_hunter', 'stable', 'minimax']),
  `PERSONAS 7종 노출: ${ALL.join(',')}`);

// ---- 1. 합법수 (1,000개 무작위 국면 × 모든 성향 × noise 0/0.5) ----
{
  const rng = mulberry32(12345);
  let bad = 0, checked = 0, maxMs = 0, maxMsPersona = '';
  for (let i = 0; i < 1000; i++) {
    const g = new OthelloGame({ seed: i + 1 });
    const plies = Math.floor(rng() * 58);
    for (let k = 0; k < plies && !g.isOver; k++) {
      const lm = g.legalMoves();
      const m = lm[Math.floor(rng() * lm.length)];
      g.play(m.r, m.c);
    }
    if (g.isOver) continue;
    const legal = new Set(g.legalMoves().map((m) => m.r * 8 + m.c));
    const before = JSON.stringify(g.getStateSnapshot());
    for (const p of ALL) {
      for (const noise of [0, 0.5]) {
        const t = Date.now();
        const m = AI.chooseMove(g, p, mulberry32(i * 7 + 1), { noise });
        const ms = Date.now() - t;
        if (ms > maxMs) { maxMs = ms; maxMsPersona = p; }
        checked++;
        if (!m || !legal.has(m.r * 8 + m.c)) bad++;
      }
    }
    if (JSON.stringify(g.getStateSnapshot()) !== before) bad++; // AI가 게임 상태를 건드리면 안 됨
  }
  check(bad === 0, `모든 성향 합법수만 반환 (${checked}회 검사, 불법 ${bad})`);
  check(maxMs < 1000, `한 수 시간 상한: 최대 ${maxMs}ms (${maxMsPersona}) < 1000ms`);
}

// ---- 2. 결정성 ----
{
  const play = (p, seed) => {
    const g = new OthelloGame({ seed }); const rng = mulberry32(seed); const seq = [];
    while (!g.isOver) { const m = AI.chooseMove(g, p, rng, { noise: 0.2 }); seq.push(m.r * 8 + m.c); g.play(m.r, m.c); }
    return seq.join(',');
  };
  let same = true;
  for (const p of ALL) for (const seed of [3, 4]) if (play(p, seed) !== play(p, seed)) { same = false; console.error('  비결정:', p, seed); }
  check(same, '같은 seed·성향이면 결정적');
  const distinct = new Set(ALL.map((p) => play(p, 9))).size;
  check(distinct >= 6, `성향별 수열이 서로 다름 (${distinct}/7 종류)`);
}

// ---- 3. 대 random 승수 (좌석 교대, 어댑터 경유) ----
async function duel(a, b, n, seed0 = 1) {
  let aw = 0, bw = 0, d = 0;
  for (let i = 0; i < n; i++) {
    const aSeat = i % 2;
    const sp = aSeat === 0 ? [a, b] : [b, a];
    const r = await adapter.runGame({ seed: seed0 + i, seatPersonas: sp });
    if (r.winners.length === 2) d++; else if (r.winners[0] === aSeat) aw++; else bw++;
  }
  return { aw, bw, d };
}
{
  const t = Date.now();
  const mm = await duel('minimax', 'random', 100);
  check(mm.aw >= 95, `minimax vs random: ${mm.aw}승 ${mm.bw}패 ${mm.d}무 / 100 (≥95) [${Date.now() - t}ms]`);
  const pos = await duel('positional', 'random', 100);
  check(pos.aw >= 80, `positional vs random: ${pos.aw}승 ${pos.bw}패 ${pos.d}무 / 100 (≥80)`);
}

// ---- 4. 어댑터 스모크 ----
{
  check(adapter.id === 'othello' && JSON.stringify(adapter.seats) === '[2]' && adapter.randomPersona === 'random'
    && adapter.personas.length === 6 && !adapter.personas.includes('random'), '어댑터 메타(seats [2], personas 6개, random 제외)');
  const r1 = await adapter.runGame({ seed: 77, seatPersonas: ['greedy', 'mobility'] });
  const r2 = await adapter.runGame({ seed: 77, seatPersonas: ['greedy', 'mobility'] });
  check(JSON.stringify(r1) === JSON.stringify(r2), `seed 재현성 (${JSON.stringify(r1)})`);
  const diffSeed = new Set();
  for (let s = 1; s <= 20; s++) diffSeed.add(JSON.stringify(await adapter.runGame({ seed: s, seatPersonas: ['greedy', 'greedy'] })));
  check(diffSeed.size >= 10, `시드별 오프닝 다양성 (같은 성향끼리 20판에서 ${diffSeed.size}종 결과)`);
  let allOk = true;
  for (const a of adapter.personas) for (const b of ['random', ...adapter.personas]) {
    const r = await adapter.runGame({ seed: 5, seatPersonas: [a, b] });
    const sum = r.scores[0] + r.scores[1];
    if (!(r.winners.length >= 1 && r.decisions >= 4 && r.decisions <= 60 && sum <= 64 && r.midRank.length === 2)) { allOk = false; console.error('  이상:', a, b, r); }
  }
  check(allOk, '모든 성향(random 포함 상대) 완주');
  let consistent = true;
  for (let s = 1; s <= 30; s++) {
    const r = await adapter.runGame({ seed: s, seatPersonas: ['random', 'random'] });
    const exp = r.scores[0] > r.scores[1] ? [0] : r.scores[0] < r.scores[1] ? [1] : [0, 1];
    if (JSON.stringify(exp) !== JSON.stringify(r.winners)) consistent = false;
  }
  check(consistent, 'winners가 점수와 일치(무승부면 두 좌석 모두)');
  const base = await adapter.runGame({ seed: 31, seatPersonas: ['random', 'minimax'] });
  const same = await adapter.runGame({ seed: 31, seatPersonas: ['random', 'minimax'], pivot: { seat: 0, atDecision: 4, toPersona: 'random' } });
  check(JSON.stringify(base) === JSON.stringify(same), '피벗 대상이 원래 성향과 같으면 결과 동일');
  const diff = new Set();
  for (let s = 1; s <= 12; s++) {
    const a = await adapter.runGame({ seed: s, seatPersonas: ['random', 'minimax'] });
    const b = await adapter.runGame({ seed: s, seatPersonas: ['random', 'minimax'], pivot: { seat: 0, atDecision: 10, toPersona: 'corner_hunter' } });
    if (JSON.stringify(a) !== JSON.stringify(b)) diff.add(s);
  }
  check(diff.size >= 8, `피벗(atDecision 10, 흑 random→corner_hunter)이 결과를 바꿈 (${diff.size}/12판)`);
  const late = await adapter.runGame({ seed: 31, seatPersonas: ['random', 'minimax'], pivot: { seat: 0, atDecision: 999, toPersona: 'minimax' } });
  check(JSON.stringify(late) === JSON.stringify(base), '피벗 시점이 게임 끝 이후면 영향 없음');
}

// ---- 5. (선택) 총당전 승률표 ----
if (process.argv.includes('--table')) {
  const N = 100;
  const names = ALL;
  const rate = {};
  for (const a of names) rate[a] = {};
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const r = await duel(names[i], names[j], N, 1000 * (i * 10 + j));
    rate[names[i]][names[j]] = (r.aw + r.d / 2) / N; rate[names[j]][names[i]] = (r.bw + r.d / 2) / N;
  }
  console.log('\n### 100판 총당전 승률표 (행 성향의 열 성향 상대 승률, 무승부 0.5승, 좌석 교대, 오프닝 4수 시드 무작위)');
  console.log('| 성향 | ' + names.join(' | ') + ' | 평균 |');
  console.log('|---|' + names.map(() => '---').join('|') + '|---|');
  for (const a of names) {
    const vals = names.map((b) => (a === b ? '–' : (rate[a][b] * 100).toFixed(0) + '%'));
    const avg = names.filter((b) => b !== a).reduce((s, b) => s + rate[a][b], 0) / (names.length - 1);
    console.log(`| ${a} | ${vals.join(' | ')} | ${(avg * 100).toFixed(1)}% |`);
  }
  const cyc = [];
  for (const a of names) for (const b of names) for (const c of names) {
    if (a < b && a < c && a !== b && b !== c && a !== c && rate[a][b] > 0.55 && rate[b][c] > 0.55 && rate[c][a] > 0.55) cyc.push(`${a}>${b}>${c}>${a}`);
  }
  console.log(`순환 삼각(>55%): ${cyc.length}개 ${cyc.join(', ')}`);
}

if (failures) { console.error(`\n실패 ${failures}건`); process.exit(1); }
console.log('\n모든 검증 통과');
