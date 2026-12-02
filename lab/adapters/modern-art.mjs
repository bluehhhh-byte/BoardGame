// 모던아트(#05) AI Lab 어댑터 — spec §4 계약.
// 엔진·AI는 수정하지 않고 tests/ma-sim-eval.mjs 의 진행 방식(경매 1건 = 출품 결정 1 + 전원 입찰 결정)을 재사용한다.
// 더블 경매는 최신 엔진을 따른다(manualSeats 가 비어 있어 startAuction 안에서 자동 처리).
import ModernArtEngine from '../../modern-art/js/engine.js';
import ModernArtAI from '../../modern-art/js/ai.js';

const MAX_DECISIONS = 3000;   // 정상 판은 수백 이내. 초과 시 예외.
const MAX_STEPS = 600;        // 메인 루프 반복 상한(경매 단위)

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t >>> 0) / 4294967296);
  };
}

export default {
  id: 'modern-art',
  name: '모던아트',
  seats: [3, 4, 5],
  defaultSeats: 4,
  personas: ['evaluator', 'pumper', 'dumper', 'sniper'],
  randomPersona: 'random',

  /**
   * 결정(decision) 정의: 게임 전체에서 순서대로 센다(0부터).
   *   - 경매사의 출품 카드 선택 1회 = 결정 1
   *   - 경매 한 건에서 각 좌석(경매사 포함)의 입찰 금액 산출 1회 = 결정 1 (좌석 0..N-1 순)
   * pivot: 전체 결정 번호 d >= atDecision 인 결정부터, pivot.seat 의 결정에만 toPersona 를 적용한다.
   * random 기준선: 출품은 손패 균등 무작위, 입찰은 0~보유 현금 사이 $1,000 단위 균등 무작위.
   * 동액 최고 입찰이 둘 이상이면 시드 난수로 승자를 뽑는다(좌석 편향 방지; sim-eval 은 낮은 좌석 우선).
   */
  async runGame({ seed, seatPersonas, pivot }) {
    const n = seatPersonas.length;
    const rng = mulberry32((seed >>> 0) ^ 0x9e3779b9);
    const game = new ModernArtEngine.ModernArtGame({
      playerCount: n,
      seed: (seed >>> 0) || 1,
      playerNames: seatPersonas.map((p, i) => `S${i}_${p}`)
    });

    let decisions = 0;
    const snapshots = []; // 결정 직후 좌석별 현금(중반 순위용)
    const personaAt = seat => (pivot && seat === pivot.seat && decisions >= pivot.atDecision)
      ? pivot.toPersona : seatPersonas[seat];
    const tick = () => {
      if (++decisions > MAX_DECISIONS) throw new Error(`modern-art: decision cap ${MAX_DECISIONS} exceeded (seed ${seed})`);
      snapshots.push(game.players.map(p => p.money));
    };

    let steps = MAX_STEPS;
    while (!game.isGameOver) {
      if (steps-- <= 0) throw new Error(`modern-art: step cap exceeded (seed ${seed})`);
      if (!game.currentAuction) {
        const seat = game.auctioneerIndex;
        const persona = personaAt(seat);
        let card;
        if (persona === 'random') {
          const hand = game.players[seat].hand;
          card = hand.length ? hand[Math.floor(rng() * hand.length)] : null;
        } else {
          card = ModernArtAI.pickCardToAuction(game, seat, persona);
        }
        tick();
        if (!card) { game.advanceAuctioneer(); continue; }
        game.startAuction(seat, card.id);
      } else {
        const auction = game.currentAuction;
        let highestBid = 0;
        let tied = [auction.auctioneerId];
        for (let i = 0; i < n; i++) {
          const persona = personaAt(i);
          let bid;
          if (persona === 'random') {
            bid = Math.floor(rng() * (Math.floor(game.players[i].money / 1000) + 1)) * 1000;
          } else {
            bid = ModernArtAI.getBidDecision(game, i, persona);
          }
          tick();
          if (bid > game.players[i].money) continue;
          if (bid > highestBid) { highestBid = bid; tied = [i]; }
          else if (bid === highestBid && bid > 0) tied.push(i);
        }
        const winner = tied[Math.floor(rng() * tied.length)];
        game.resolveAuction(winner, highestBid);
      }
      for (const p of game.players) {
        if (p.money < 0) throw new Error(`modern-art: negative cash ${p.money} (seed ${seed})`);
      }
    }

    const scores = game.players.map(p => p.money);
    const top = Math.max(...scores);
    const winners = scores.map((s, i) => (s === top ? i : -1)).filter(i => i >= 0);
    const half = snapshots.length ? snapshots[Math.max(0, Math.floor(snapshots.length / 2) - 1)] : scores;
    // midRank[seat] = 전체 결정의 50% 시점 순위(0 = 선두, 동률은 같은 순위)
    const midRank = half.map(v => half.filter(o => o > v).length);
    return { winners, scores, decisions, midRank };
  }
};
