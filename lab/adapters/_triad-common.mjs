// Triad 어댑터 공통 구현 (계약: docs/spec/triad-spec.md §6, docs/spec/othello-ai-lab-spec.md §4)
//  · 좌석 0·1은 동시 선택이므로 선후 이점이 없다.
//  · 결정 번호 = 라운드 번호(1부터). pivot { seat, atDecision, toPersona }: 해당 좌석은 라운드 ≥ atDecision부터 toPersona로 둔다.
//  · midRank = 5라운드 종료 시점(그 전에 끝났으면 최종)의 hp 순위(0 = 선두, 동률은 같은 순위).
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { TriadGame, mulberry32 } = require(path.join(__dirname, '..', '..', 'triad', 'js', 'engine.js'));
const { TriadAI } = require(path.join(__dirname, '..', '..', 'triad', 'js', 'ai.js'));

export const NOISE = 0.1; // 성향이 규정 배분 대신 무작위 배분을 두는 확률(스펙 §5 기본값)
const MAX_DECISIONS = 12;

export function makeTriadAdapter({ id, name, events, params = {}, noise = NOISE }) {
  return {
    id,
    name,
    seats: [2],
    defaultSeats: 2,
    personas: TriadAI.PERSONAS.filter((p) => p !== 'random'),
    randomPersona: 'random',
    baselinePersonas: [],
    anchorPersonas: [],
    async runGame({ seed, seatPersonas, pivot }) {
      const s = (Number.isFinite(seed) ? seed : 1) >>> 0;
      const game = new TriadGame({ seed: s, events, ...params });
      const rng = [mulberry32((s ^ 0x85ebca6b) >>> 0), mulberry32((s ^ 0xc2b2ae35) >>> 0)];
      const hpAfter = [];
      let decisions = 0;
      while (!game.isOver) {
        if (decisions >= MAX_DECISIONS) throw new Error('triad: decision cap exceeded');
        const round = game.round;
        const allocs = [0, 1].map((seat) => {
          let persona = seatPersonas[seat];
          if (pivot && pivot.seat === seat && round >= pivot.atDecision) persona = pivot.toPersona;
          return TriadAI.chooseAllocation(game, seat, persona, rng[seat], { noise });
        });
        const res = game.playRound(allocs);
        if (!res.success) throw new Error(`triad: illegal allocation (${res.error})`);
        decisions++;
        hpAfter.push(game.players.map((p) => p.hp));
      }
      const w = game.winner;
      const winners = w === 0 ? [0] : w === 1 ? [1] : [0, 1];
      const mid = hpAfter[Math.min(4, hpAfter.length - 1)];
      const midRank = mid.map((v) => mid.filter((o) => o > v).length);
      return { winners, scores: game.players.map((p) => p.hp), decisions, midRank };
    },
  };
}
