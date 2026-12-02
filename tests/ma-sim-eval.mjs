import ModernArtEnginePkg from '../modern-art/js/engine.js';
import ModernArtAIPkg from '../modern-art/js/ai.js';
const ModernArtEngine = ModernArtEnginePkg;
const ModernArtAI = ModernArtAIPkg;

console.log('================================================================');
console.log('🎨 BoardGame (#05 모던아트) 1,000판 헤드리스 Eval 리포트');
console.log('================================================================');

const startTime = Date.now();
let invariantFailures = 0;
const failureReasons = [];

function runSingleGame(playerCount, seed, personalities) {
  const game = new ModernArtEngine.ModernArtGame({
    playerCount,
    seed,
    playerNames: personalities.map(p => `AI_${p}`)
  });

  let safetyLimit = 350;

  while (!game.isGameOver && safetyLimit-- > 0) {
    if (!game.currentAuction) {
      // Auctioneer picks card to auction
      const curAuctioneer = game.auctioneerIndex;
      const persona = personalities[curAuctioneer];
      const card = ModernArtAI.pickCardToAuction(game, curAuctioneer, persona);
      if (!card) {
        game.advanceAuctioneer();
        continue;
      }
      game.startAuction(curAuctioneer, card.id);
    } else {
      // Resolve active auction
      const auction = game.currentAuction;
      let highestBid = 0;
      let highestBidder = auction.auctioneerId;

      for (let i = 0; i < game.playerCount; i++) {
        const persona = personalities[i];
        const bid = ModernArtAI.getBidDecision(game, i, persona);
        if (bid > highestBid && bid <= game.players[i].money) {
          highestBid = bid;
          highestBidder = i;
        }
      }

      game.resolveAuction(highestBidder, highestBid);
    }

    // Invariant: No player has negative cash
    for (const p of game.players) {
      if (p.money < 0) {
        invariantFailures++;
        failureReasons.push(`Player ${p.name} has negative cash: $${p.money}`);
      }
    }
  }

  if (!game.isGameOver) {
    invariantFailures++;
    failureReasons.push(`Game seed ${seed} did not finish within ${350} turns`);
  }

  return game;
}

// Suite A: Player count edge matrices (3p, 4p, 5p - 400 games)
const suiteAResults = [
  { config: '3인 플레이 (R1 10장, R2 6장, R3 6장)', runs: 150, passed: 0, failed: 0 },
  { config: '4인 플레이 (R1 9장, R2 4장, R3 4장)', runs: 150, passed: 0, failed: 0 },
  { config: '5인 플레이 (R1 8장, R2 3장, R3 3장)', runs: 100, passed: 0, failed: 0 }
];

let globalCount = 0;
for (const suite of suiteAResults) {
  const pCount = suite.config.startsWith('3') ? 3 : suite.config.startsWith('4') ? 4 : 5;
  const pers = ['evaluator', 'pumper', 'dumper', 'sniper', 'evaluator'].slice(0, pCount);

  for (let i = 0; i < suite.runs; i++) {
    globalCount++;
    const game = runSingleGame(pCount, 10000 + globalCount, pers);
    if (game.isGameOver && game.winner && game.winner.money >= 100000) {
      suite.passed++;
    } else {
      suite.failed++;
    }
  }
}

// Suite B: 4 Personalities balance (600 games, 4p rotated seats)
const personalities = ['evaluator', 'pumper', 'dumper', 'sniper'];
const aiStats = {
  evaluator: { wins: 0, totalMoney: 0 },
  pumper: { wins: 0, totalMoney: 0 },
  dumper: { wins: 0, totalMoney: 0 },
  sniper: { wins: 0, totalMoney: 0 }
};

for (let i = 0; i < 600; i++) {
  globalCount++;
  const seatPersonalities = [
    personalities[(i + 0) % 4],
    personalities[(i + 1) % 4],
    personalities[(i + 2) % 4],
    personalities[(i + 3) % 4]
  ];

  const game = runSingleGame(4, 20000 + i, seatPersonalities);

  if (game.isGameOver && game.winner) {
    const winnerPersona = seatPersonalities[game.winner.id];
    aiStats[winnerPersona].wins++;
    for (let p = 0; p < 4; p++) {
      const persona = seatPersonalities[p];
      aiStats[persona].totalMoney += game.players[p].money;
    }
  }
}

// 더블 경매 공식 규칙 픽스처
function doubleSetup(seed, manual = []) {
  const g = new ModernArtEngine.ModernArtGame({ playerCount: 4, seed, playerNames: ['a', 'b', 'c', 'd'] });
  manual.forEach(i => g.manualSeats.add(i));
  g.players.forEach(p => { p.hand = p.hand.filter(c => c.artist !== 'yoko'); });
  const find = type => g.deck.find(c => c.artist === 'yoko' && c.type === type);
  g.auctioneerIndex = 0;
  return { g, find };
}
const doubleFixtures = [
  ['시계 방향 다음 사람이 카드를 더하면 그 사람이 경매사, 두 번째 카드 방식을 따름', () => {
    const { g, find } = doubleSetup(1);
    const d = find('double'), c = find('fixed');
    g.players[0].hand.push(d); g.players[2].hand.push(c);
    g.startAuction(0, d.id);
    const a = g.currentAuction;
    if (!a || a.auctioneerId !== 2 || a.cards.length !== 2 || a.type !== 'fixed') return false;
    g.resolveAuction(1, 5000);
    return g.players[2].money === 105000 && g.players[1].money === 95000 && g.auctioneerIndex === 1 && g.players[1].boughtPaintings.length === 2;
  }],
  ['아무도 더하지 않으면 출품자가 무료로 가져가고 순서가 넘어감', () => {
    const { g, find } = doubleSetup(2);
    const d = find('double');
    g.players[0].hand.push(d);
    g.startAuction(0, d.id);
    return g.currentAuction === null && g.pendingDouble === null && g.players[0].money === 100000 && g.players[0].boughtPaintings.length === 1 && g.auctioneerIndex === 1;
  }],
  ['사람 좌석은 거절 가능하고 거절하면 다음 사람에게 넘어감', () => {
    const { g, find } = doubleSetup(3, [2]);
    const d = find('double'), c2 = find('once'), c3 = find('open');
    g.players[0].hand.push(d); g.players[2].hand.push(c2); g.players[3].hand.push(c3);
    g.startAuction(0, d.id);
    if (!g.pendingDouble || g.pendingDouble.askIdx !== 2) return false;
    g.declineDouble(2);
    return g.currentAuction && g.currentAuction.auctioneerId === 3 && g.currentAuction.type === 'open';
  }]
];
let doubleOk = 0;
for (const [name, fn] of doubleFixtures) {
  let ok = false;
  try { ok = fn(); } catch (e) { ok = false; }
  if (ok) doubleOk++; else { invariantFailures++; failureReasons.push(`더블 경매 픽스처 실패: ${name}`); }
}
console.log(`• 더블 경매 공식 규칙 픽스처 : ${doubleOk}/${doubleFixtures.length} PASS`);

const elapsed = Date.now() - startTime;
console.log(`• 총 실행 판수     : 1,000판 (Suite A 400판 + Suite B 600판)`);
console.log(`• 소요 시간        : ${elapsed} ms`);
console.log(`• 불변식 실패 건수 : ${invariantFailures}건 → ${invariantFailures === 0 ? '✅ PASS' : '❌ FAIL'}`);

if (failureReasons.length > 0) {
  console.error('실패 사유:', failureReasons.slice(0, 5));
}

console.log('\n[Suite A] 인원수별 규칙 매트릭스 (400판)');
console.table(suiteAResults.map(s => ({
  '설정': s.config,
  '판수': s.runs,
  '통과': s.passed,
  '실패': s.failed,
  '결과': s.failed === 0 ? 'PASS' : 'FAIL'
})));

console.log('\n[Suite B] 4종 AI 성향 공정 밸런스 리포트 (600판, 4인 순환 좌석)');
console.table(personalities.map(p => ({
  '성향': p,
  '우승(승)': aiStats[p].wins,
  '승률(%)': ((aiStats[p].wins / 600) * 100).toFixed(1),
  '평균 자산($)': '$' + Math.round(aiStats[p].totalMoney / 600).toLocaleString()
})));

if (invariantFailures > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
