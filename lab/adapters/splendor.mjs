// 어댑터 #04 스플렌더 — docs/spec/othello-ai-lab-spec.md §4 계약.
// tests/sp-sim-eval.mjs와 같은 방식(SplendorEngine/SplendorAI를 직접 불러 pickAction/executeAction 루프)으로 돈다.
// 기존 splendor/js/*.js 는 수정하지 않는다.
//
// 결정(decision) 정의: 차례마다 좌석이 고르는 행동(또는 할 수 있는 행동이 없을 때의 패스) 1회 = 1결정.
//   게임 전체에서 1부터 순서대로 번호를 매긴다(좌석 무관).
//   pivot: 해당 좌석의 결정 중 전체 번호가 atDecision 이상인 것부터 toPersona로 전환한다.
// 재현성: 기존 AI는 동점 처리에 Math.random을 쓴다. 판이 도는 동안(동기 구간) Math.random을 시드 PRNG로 바꿨다가 복원한다.
// scores: 승점(vp). 승자는 엔진 규칙대로 최고 vp, 같으면 카드 수가 적은 쪽; 둘 다 같으면 공동 승자.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SplendorEngine = require('../../splendor/js/engine.js');
const SplendorAI = require('../../splendor/js/ai.js');

const MAX_DECISIONS = 3000; // 정상 판은 4인 ≈ 150~300. 초과 시 예외.
const PERSONAS = ['noble_rusher', 'engine_builder', 'speed_buyer', 'card_reserver'];
const RANDOM = 'random';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export default {
  id: 'splendor',
  name: '스플렌더',
  seats: [2, 3, 4],
  defaultSeats: 4,
  personas: PERSONAS,
  randomPersona: RANDOM,
  async runGame({ seed, seatPersonas, pivot, trace = false }) {
    const n = Array.isArray(seatPersonas) ? seatPersonas.length : 0;
    if (n < 2 || n > 4) throw new Error('splendor: seatPersonas는 2~4개여야 한다');
    for (const p of [...seatPersonas, ...(pivot ? [pivot.toPersona] : [])]) {
      if (p !== RANDOM && !PERSONAS.includes(p)) throw new Error(`splendor: 알 수 없는 성향 ${p}`);
    }
    const rng = mulberry32(seed);
    const origRandom = Math.random;
    Math.random = () => rng();
    const log = trace ? [] : null;
    let decisions = 0;
    try {
      const game = new SplendorEngine.SplendorGame({
        playerCount: n,
        playerNames: seatPersonas.map((p, i) => `AI_${i + 1}_${p}`),
        seed: (seed >>> 0) || 1,
      });
      while (!game.isGameOver) {
        if (++decisions > MAX_DECISIONS) throw new Error(`splendor: 결정 수 상한(${MAX_DECISIONS}) 초과`);
        const seat = game.currentPlayerIndex;
        let persona = seatPersonas[seat];
        if (pivot && pivot.seat === seat && decisions >= pivot.atDecision) persona = pivot.toPersona;
        if (log) log.push({ d: decisions, seat, persona });
        const legal = game.getLegalActions();
        if (legal.length === 0) {
          if (!game.passTurn()) throw new Error('splendor: 행동도 패스도 불가');
          continue;
        }
        const action = persona === RANDOM
          ? legal[Math.floor(rng() * legal.length)]
          : SplendorAI.pickAction(game, persona);
        if (!action) throw new Error('splendor: AI가 행동을 고르지 못함');
        SplendorAI.executeAction(game, action);
      }
      const top = game.winner;
      const winners = game.players
        .filter((p) => p.vp === top.vp && p.cards.length === top.cards.length)
        .map((p) => p.id);
      const out = { winners, scores: game.players.map((p) => p.vp), decisions };
      if (log) out.trace = log;
      return out;
    } finally {
      Math.random = origRandom;
    }
  },
};
