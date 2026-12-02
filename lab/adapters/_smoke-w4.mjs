// W4 스모크: 모던아트·티츄·카르카손 어댑터의 계약 준수, seed 재현성, 전 성향 완주, 피벗 동작 확인.
// 실행: node lab/adapters/_smoke-w4.mjs
import assert from 'node:assert/strict';
import modernArt from './modern-art.mjs';
import tichu from './tichu.mjs';
import carcassonne from './carcassonne.mjs';

const adapters = [modernArt, tichu, carcassonne];
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const same = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };

function validResult(a, r, n, label) {
  ok(Array.isArray(r.winners) && r.winners.length >= 1 && r.winners.every(w => Number.isInteger(w) && w >= 0 && w < n), `${label}: winners`);
  ok(Array.isArray(r.scores) && r.scores.length === n && r.scores.every(Number.isFinite), `${label}: scores`);
  ok(Number.isInteger(r.decisions) && r.decisions > 0, `${label}: decisions`);
  if (a.id === 'tichu') {
    const w = new Set(r.winners);
    ok(w.size === 2 || w.size === 4, `${label}: tichu winners are a team`);
    if (w.size === 2) ok(w.has(0) === w.has(2) && w.has(1) === w.has(3), `${label}: team seats together`);
  }
}

for (const a of adapters) {
  console.log(`\n== ${a.id} (${a.name}) ==`);
  for (const k of ['id', 'name', 'seats', 'defaultSeats', 'personas', 'randomPersona', 'runGame']) ok(k in a, `${a.id}: missing ${k}`);
  ok(!a.personas.includes('random') && a.randomPersona === 'random', `${a.id}: random excluded from personas`);
  ok(a.seats.includes(a.defaultSeats), `${a.id}: defaultSeats in seats`);
  const N = a.defaultSeats;
  const mix = Array.from({ length: N }, (_, i) => a.personas[i % a.personas.length]);

  // 1) 같은 seed 재현성 (+ 다른 seed 는 달라질 수 있음)
  const r1 = await a.runGame({ seed: 12345, seatPersonas: mix });
  const r2 = await a.runGame({ seed: 12345, seatPersonas: mix });
  same(r1, r2, `${a.id}: same seed must reproduce`);
  const mixRandom = mix.map((p, i) => (i === 1 ? 'random' : p));
  same(await a.runGame({ seed: 777, seatPersonas: mixRandom }), await a.runGame({ seed: 777, seatPersonas: mixRandom }), `${a.id}: reproducible with random seat`);
  const others = [];
  for (const s of [1, 2, 3]) others.push(JSON.stringify(await a.runGame({ seed: s, seatPersonas: mix })));
  ok(new Set(others).size > 1, `${a.id}: different seeds give different games`);
  console.log(`  재현성 OK (seed 12345 → winners ${JSON.stringify(r1.winners)}, scores ${JSON.stringify(r1.scores)}, decisions ${r1.decisions})`);

  // 2) 모든 성향(+random) 완주 — 전원 동일 성향, 좌석 수별
  for (const n of a.seats) {
    for (const p of [...a.personas, a.randomPersona]) {
      for (const seed of [11, 22]) {
        const r = await a.runGame({ seed, seatPersonas: Array(n).fill(p) });
        validResult(a, r, n, `${a.id} n=${n} all-${p} seed=${seed}`);
      }
    }
  }
  // 성향 혼합(팀 내 다른 성향 포함) + random 1좌석
  for (const seed of [31, 32, 33]) {
    validResult(a, await a.runGame({ seed, seatPersonas: mix }), N, `${a.id} mix seed=${seed}`);
    validResult(a, await a.runGame({ seed, seatPersonas: mixRandom }), N, `${a.id} mix+random seed=${seed}`);
  }
  console.log(`  전 성향 + random 완주 OK (좌석 수 ${a.seats.join('/')})`);

  // 3) 피벗: 판 처음부터 전환하면 처음부터 그 성향인 판과 정확히 같고,
  //    끝 이후로 전환하면 피벗 없는 판과 같으며, 중간 전환은 실제로 결과를 바꾼다.
  const X = a.personas[0], Y = a.randomPersona;
  const seatsX = Array(N).fill(X);
  let midDiffers = 0;
  for (const seed of [101, 102, 103, 104, 105, 106]) {
    const base = await a.runGame({ seed, seatPersonas: seatsX });
    const seatsPivotFromStart = seatsX.map((p, i) => (i === 0 ? Y : p));
    const fromStart = await a.runGame({ seed, seatPersonas: seatsPivotFromStart });
    const pivoted0 = await a.runGame({ seed, seatPersonas: seatsX, pivot: { seat: 0, atDecision: 0, toPersona: Y } });
    same(pivoted0, fromStart, `${a.id}: pivot at 0 == persona from start (seed ${seed})`);
    const late = await a.runGame({ seed, seatPersonas: seatsX, pivot: { seat: 0, atDecision: base.decisions + 1000, toPersona: Y } });
    same(late, base, `${a.id}: pivot after the end changes nothing (seed ${seed})`);
    const mid = await a.runGame({ seed, seatPersonas: seatsX, pivot: { seat: 0, atDecision: Math.round(base.decisions * 0.5), toPersona: Y } });
    if (JSON.stringify(mid) !== JSON.stringify(base)) midDiffers++;
    validResult(a, mid, N, `${a.id}: pivot mid result`);
  }
  ok(midDiffers > 0, `${a.id}: mid-game pivot must change at least one outcome`);
  console.log(`  피벗 OK (처음 전환 = 처음부터 ${Y}, 종료 후 전환 = 무변화, 중간 전환은 6판 중 ${midDiffers}판 결과 변경)`);
}

console.log(`\n✅ _smoke-w4 통과 (${checks} checks)`);
