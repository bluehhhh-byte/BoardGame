// 가짜 게임 어댑터 팩토리 — 알려진 강도로 AI Lab 지표를 검증하는 데 쓴다 (실제 게임 아님).
// 한 판의 승자는 좌석 가중치에 비례해 뽑는다: P(seat) = w_seat / Σw.
//  - 성향 가중치 = strengths[persona], random 가중치 = randomWeight
//  - 피벗: 좌석 가중치가 w_X → w_Y 쪽으로 g만큼 이동한다. pivotMode 'recover'면 g=1(언제 바꿔도 회복),
//    'locked'면 atDecision/decisions > lockFrac(기본 0.2)인 늦은 전환에서 g=0(회복 못 함).
import { mulberry32 } from '../core/runner.mjs';

export function makeStub({
  id = 'stub', name = '스텁', seats = 3, strengths, randomWeight = 0.02,
  pivotMode = 'recover', lockFrac = 0.2, baseDecisions = 40, delayMs = 0,
  throwWhen = null, overrunWhen = null, baselinePersonas = [], anchorPersonas = [], randomNote = null,
}) {
  const personas = Object.keys(strengths);
  return {
    id, name, seats: [seats], defaultSeats: seats, personas, randomPersona: 'random', baselinePersonas, anchorPersonas, randomNote,
    async runGame({ seed, seatPersonas, pivot }) {
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      if (throwWhen && throwWhen(seed)) throw new Error('스텁 불변식 위반');
      const rng = mulberry32(seed);
      const decisions = baseDecisions + Math.floor(rng() * 5);
      const w = (p) => (p === 'random' ? randomWeight : strengths[p]);
      const weights = seatPersonas.map((p) => w(p));
      if (pivot) {
        const wx = w(seatPersonas[pivot.seat]), wy = w(pivot.toPersona);
        const g = pivotMode === 'recover' ? 1 : pivot.atDecision / decisions <= lockFrac ? 1 : 0;
        weights[pivot.seat] = wx + (wy - wx) * g;
      }
      let r = rng() * weights.reduce((a, b) => a + b, 0), win = weights.length - 1;
      for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r < 0) { win = i; break; } }
      return { winners: [win], scores: weights.map((_, i) => (i === win ? 1 : 0)), decisions: overrunWhen && overrunWhen(seed) ? 10 ** 7 : decisions };
    },
  };
}
