// AI Lab 어댑터 — #08 오델로 (계약: docs/spec/othello-ai-lab-spec.md §4)
//  · 흑 = 좌석 0, 백 = 좌석 1. 처음 OPENING_RANDOM_MOVES수는 시드 무작위 합법수(성향 무관, 모든 판 동일 규칙).
//  · 결정 번호 = 게임 전체 수 번호(0부터, 오프닝 포함, 패스는 결정이 아님).
//  · pivot { seat, atDecision, toPersona }: 해당 좌석은 결정 번호 ≥ atDecision부터 toPersona로 둔다.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { OthelloGame, mulberry32 } = require(path.join(__dirname, '..', '..', 'othello', 'js', 'engine.js'));
const OthelloAI = require(path.join(__dirname, '..', '..', 'othello', 'js', 'ai.js'));

export const OPENING_RANDOM_MOVES = 4;
const MAX_DECISIONS = 70; // 8x8 오델로의 최대 수는 60. 넘으면 비정상.

export default {
  id: 'othello',
  name: '오델로',
  seats: [2],
  defaultSeats: 2,
  personas: OthelloAI.PERSONAS.filter((p) => p !== 'random'),
  randomPersona: 'random',
  anchorPersonas: ['greedy'], // 쉬움 난이도 앵커(의도적으로 약함): weakest·viableCount·dominance에서 제외
  baselinePersonas: ['minimax'], // 깊은 탐색은 휴리스틱과 같은 축이 아니라 천장 기준선
  async runGame({ seed, seatPersonas, pivot }) {
    const s = (Number.isFinite(seed) ? seed : 1) >>> 0;
    const game = new OthelloGame({ seed: s });
    const openRng = mulberry32((s ^ 0x9e3779b9) >>> 0);
    const aiRng = [mulberry32((s ^ 0x85ebca6b) >>> 0), mulberry32((s ^ 0xc2b2ae35) >>> 0)];
    const history = []; // 수마다 (흑, 백) 돌 수
    let decisions = 0;
    while (!game.isOver) {
      if (decisions >= MAX_DECISIONS) throw new Error('othello: decision cap exceeded');
      const seat = game.turn === 1 ? 0 : 1;
      let move;
      if (decisions < OPENING_RANDOM_MOVES) {
        const legal = game.legalMoves();
        const m = legal[Math.floor(openRng() * legal.length) % legal.length];
        move = { r: m.r, c: m.c };
      } else {
        let persona = seatPersonas[seat];
        if (pivot && pivot.seat === seat && decisions >= pivot.atDecision) persona = pivot.toPersona;
        move = OthelloAI.chooseMove(game, persona, aiRng[seat]);
      }
      const res = game.play(move.r, move.c);
      if (!res.success) throw new Error(`othello: illegal move ${move.r},${move.c} at decision ${decisions}`);
      decisions++;
      const sc = game.score();
      history.push([sc.black, sc.white]);
    }
    const sc = game.score();
    const w = game.winner;
    const winners = w === 1 ? [0] : w === 2 ? [1] : [0, 1];
    const half = history[Math.max(0, Math.floor(decisions / 2) - 1)] || [2, 2];
    const midRank = half.map((v) => half.filter((o) => o > v).length); // 0 = 선두, 동률은 같은 순위
    return { winners, scores: [sc.black, sc.white], decisions, midRank };
  },
};
