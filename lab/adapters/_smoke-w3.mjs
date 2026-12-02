// W3 어댑터(#01~#04) 스모크 테스트: node lab/adapters/_smoke-w3.mjs
// 검사: ① 같은 seed 재현성 ② 모든 성향 + random 완주 ③ 피벗이 성향 호출 로그에서 실제로 바뀜 ④ 계약 필드·결정 상한
import lasVegas from './las-vegas.mjs';
import highSociety from './high-society.mjs';
import liarsDice from './liars-dice.mjs';
import splendor from './splendor.mjs';

const ADAPTERS = [lasVegas, highSociety, liarsDice, splendor];
const GAMES_PER_PERSONA = 10; // 성향(+random)마다 좌석을 돌려 가며 돌리는 판 수
let failures = 0;
const fail = (msg) => { failures++; console.log(`    ❌ ${msg}`); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function checkResult(a, seatPersonas, r) {
  const n = seatPersonas.length;
  if (!Array.isArray(r.winners) || r.winners.length < 1 || !r.winners.every((w) => Number.isInteger(w) && w >= 0 && w < n)) fail(`winners 형식 오류 ${JSON.stringify(r.winners)}`);
  if (!Array.isArray(r.scores) || r.scores.length !== n || !r.scores.every(Number.isFinite)) fail(`scores 형식 오류 ${JSON.stringify(r.scores)}`);
  if (!Number.isInteger(r.decisions) || r.decisions < 1) fail(`decisions 오류 ${r.decisions}`);
}

for (const a of ADAPTERS) {
  console.log(`\n■ ${a.id} (${a.name})`);
  const n = a.defaultSeats;
  const all = [...a.personas, a.randomPersona];
  let played = 0;
  let completed = 0;

  // 계약 필드
  if (a.personas.includes('random') || a.randomPersona !== 'random') fail('personas에 random이 있거나 randomPersona가 random이 아님');
  if (!a.seats.includes(a.defaultSeats)) fail('defaultSeats가 seats에 없음');
  console.log(`  • 성향 ${a.personas.length}개 (${a.personas.join(', ')}) + random, 좌석 ${a.seats.join('/')} (기본 ${n})`);

  // ② 모든 성향 + random 완주: 각 성향이 좌석을 돌며 같이 앉는다
  const lens = [];
  for (const p of all) {
    for (let g = 0; g < GAMES_PER_PERSONA; g++) {
      const seatPersonas = Array.from({ length: n }, (_, s) => (s === g % n ? p : a.personas[(s + g) % a.personas.length]));
      played++;
      try {
        const r = await a.runGame({ seed: 1000 + g, seatPersonas });
        checkResult(a, seatPersonas, r);
        completed++;
        lens.push(r.decisions);
      } catch (e) { fail(`[${p} g${g}] 예외: ${e.message}`); }
    }
  }
  // 다른 인원수도 한 판씩
  for (const s of a.seats) {
    played++;
    try {
      const seatPersonas = Array.from({ length: s }, (_, i) => a.personas[i % a.personas.length]);
      checkResult(a, seatPersonas, await a.runGame({ seed: 77, seatPersonas }));
      completed++;
    } catch (e) { fail(`[${s}인] 예외: ${e.message}`); }
  }
  // 전원 random
  for (let g = 0; g < 3; g++) {
    played++;
    try {
      const seatPersonas = Array(n).fill(a.randomPersona);
      checkResult(a, seatPersonas, await a.runGame({ seed: 500 + g, seatPersonas }));
      completed++;
    } catch (e) { fail(`[전원 random g${g}] 예외: ${e.message}`); }
  }
  lens.sort((x, y) => x - y);
  const median = lens[Math.floor(lens.length / 2)];
  console.log(`  • 완주 ${completed}/${played}판 (성향별 ${GAMES_PER_PERSONA}판 × ${all.length} + 인원수별 ${a.seats.length} + 전원 random 3), 결정 수 중앙값 ${median} (최대 ${lens[lens.length - 1]})`);

  // ① 재현성: 같은 seed 두 번 → 결과 동일. 교차 실행(다른 seed 사이에 끼워도) 같아야 함
  let reproOk = 0;
  const reproN = 10;
  for (let i = 0; i < reproN; i++) {
    const seatPersonas = Array.from({ length: n }, (_, s) => (i % 3 === 0 && s === 0 ? a.randomPersona : a.personas[(s + i) % a.personas.length]));
    const pivot = i % 2 ? { seat: 1, atDecision: Math.max(2, Math.round(median / 2)), toPersona: a.personas[0] } : undefined;
    const r1 = await a.runGame({ seed: 4242 + i, seatPersonas, pivot });
    await a.runGame({ seed: 9 + i, seatPersonas }); // 사이에 다른 판을 끼워 상태 누수 검사
    const r2 = await a.runGame({ seed: 4242 + i, seatPersonas, pivot });
    if (eq(r1, r2)) reproOk++; else fail(`재현 불일치 seed=${4242 + i}: ${JSON.stringify(r1)} vs ${JSON.stringify(r2)}`);
  }
  console.log(`  • 재현성: 같은 seed 두 번 결과 일치 ${reproOk}/${reproN}`);

  // ③ 피벗: 성향 호출 로그에서 해당 좌석이 atDecision 전엔 원래 성향, 이후엔 toPersona
  let pivotOk = 0;
  let pivotDiff = 0;
  const pivotN = 12;
  for (let i = 0; i < pivotN; i++) {
    const from = a.personas[i % a.personas.length];
    const to = i % 4 === 3 ? a.randomPersona : a.personas[(i + 1) % a.personas.length];
    const seat = i % n;
    const seatPersonas = Array.from({ length: n }, (_, s) => (s === seat ? from : a.personas[(s + i + 2) % a.personas.length]));
    const atDecision = Math.max(2, Math.round(median * [0.25, 0.5, 0.75][i % 3]));
    const pivot = { seat, atDecision, toPersona: to };
    const r = await a.runGame({ seed: 8800 + i, seatPersonas, pivot, trace: true });
    const mine = r.trace.filter((t) => t.seat === seat);
    const before = mine.filter((t) => t.d < atDecision);
    const after = mine.filter((t) => t.d >= atDecision);
    const others = r.trace.filter((t) => t.seat !== seat);
    const ok = before.every((t) => t.persona === from)
      && after.every((t) => t.persona === to)
      && others.every((t) => t.persona === seatPersonas[t.seat])
      && r.trace.length === r.decisions
      && (after.length > 0 || r.decisions < atDecision || mine.length === before.length);
    if (ok && after.length > 0) pivotOk++;
    else if (!ok) fail(`피벗 로그 불일치 (seat ${seat} ${from}→${to} @${atDecision}): 이전 ${before.length}건/이후 ${after.length}건`);
    // 피벗이 없는 같은 판과 결과가 달라지는 경우가 있는지(성향이 실제 행동에 반영되는지)
    const base = await a.runGame({ seed: 8800 + i, seatPersonas });
    if (!eq(base, { winners: r.winners, scores: r.scores, decisions: r.decisions })) pivotDiff++;
  }
  console.log(`  • 피벗: 로그에서 전환 확인 ${pivotOk}/${pivotN}판 (이전=원래 성향, 이후=toPersona, 타 좌석 불변), 피벗 없는 판과 결과가 달라진 판 ${pivotDiff}/${pivotN}`);
  if (pivotOk < pivotN - 2) fail(`피벗이 실제로 전환된 판이 너무 적음 (${pivotOk}/${pivotN})`);
  if (pivotDiff === 0) fail('피벗을 줘도 결과가 한 번도 달라지지 않음(성향이 행동에 반영되지 않는 의심)');

  // ④ 잘못된 성향은 예외
  try {
    await a.runGame({ seed: 1, seatPersonas: Array(n).fill('nope') });
    fail('알 수 없는 성향을 받아들임');
  } catch { /* 기대된 예외 */ }
}

console.log(`\n${failures === 0 ? '✅ PASS' : '❌ FAIL'} — 실패 ${failures}건`);
process.exit(failures === 0 ? 0 : 1);
