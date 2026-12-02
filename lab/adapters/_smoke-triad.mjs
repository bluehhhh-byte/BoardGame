// Triad 어댑터 스모크: 재현성, 전 성향+random 완주, 피벗 동작. 실행: node lab/adapters/_smoke-triad.mjs
import triad from './triad.mjs';
import triadEv from './triad-events.mjs';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(`${c ? '✅' : '❌'} ${m}`); };
for (const ad of [triad, triadEv]) {
  const P = [...ad.personas, ad.randomPersona];
  let all = true, n = 0;
  for (const a of P) for (const b of P) for (let s = 1; s <= 5; s++) { try { const r = await ad.runGame({ seed: s, seatPersonas: [a, b] }); n++; if (!(r.winners.length >= 1 && r.decisions >= 1 && r.decisions <= 10 && r.scores.length === 2 && r.midRank.length === 2)) all = false; } catch (e) { all = false; console.error(a, b, s, String(e).slice(0, 100)); } }
  ok(all, `${ad.id}: 모든 성향·random 조합 완주 (${n}판)`);
  let same = true; for (let s = 1; s <= 10; s++) { const x = JSON.stringify(await ad.runGame({ seed: s, seatPersonas: ['rush', 'reader'] })), y = JSON.stringify(await ad.runGame({ seed: s, seatPersonas: ['rush', 'reader'] })); if (x !== y) same = false; }
  ok(same, `${ad.id}: 같은 seed 재현성 10/10`);
  let diff = 0; for (let s = 1; s <= 40; s++) { const base = JSON.stringify(await ad.runGame({ seed: s, seatPersonas: ['boom', 'turtle'] })); const pv = JSON.stringify(await ad.runGame({ seed: s, seatPersonas: ['boom', 'turtle'], pivot: { seat: 0, atDecision: 3, toPersona: 'rush' } })); if (base !== pv) diff++; }
  ok(diff > 0, `${ad.id}: 3라운드 피벗(boom→rush)이 결과를 바꿈 (${diff}/40판)`);
  let none = 0; for (let s = 1; s <= 20; s++) { const base = JSON.stringify(await ad.runGame({ seed: s, seatPersonas: ['boom', 'turtle'] })); const pv = JSON.stringify(await ad.runGame({ seed: s, seatPersonas: ['boom', 'turtle'], pivot: { seat: 0, atDecision: 11, toPersona: 'rush' } })); if (base !== pv) none++; }
  ok(none === 0, `${ad.id}: 종료 이후 피벗은 영향 없음`);
}
console.log(fails ? `실패 ${fails}건` : '모든 검증 통과'); process.exit(fails ? 1 : 0);
