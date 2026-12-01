import SplendorEnginePkg from '../splendor/js/engine.js';
import SplendorAIPkg from '../splendor/js/ai.js';
const SplendorEngine = SplendorEnginePkg;
const SplendorAI = SplendorAIPkg;

console.log('================================================================');
console.log('✨ BoardGame (#04 스플렌더) 1,000판 헤드리스 Eval 리포트');
console.log('================================================================');

const startTime = Date.now();
let invariantFailures = 0;
const failureReasons = [];

// [회귀] 할 수 있는 행동이 하나도 없으면 패스할 수 있고, 모두가 연속 패스하면 게임이 마감된다
// (예전에는 AI가 영원히 같은 차례를 반복하며 멈췄다)
{
  const g = new SplendorEngine.SplendorGame({ playerCount: 3, playerNames: ['A', 'B', 'C'], seed: 7 });
  const real = g.getLegalActions.bind(g);
  if (g.canPass()) { invariantFailures++; failureReasons.push('[Pass fixture] 행동이 있는데 패스 가능으로 판단'); }
  g.getLegalActions = () => [];
  if (!g.canPass()) { invariantFailures++; failureReasons.push('[Pass fixture] 행동이 없는데 패스 불가로 판단'); }
  const startIdx = g.currentPlayerIndex;
  if (!g.passTurn() || g.currentPlayerIndex !== (startIdx + 1) % 3 || g.isGameOver) {
    invariantFailures++; failureReasons.push('[Pass fixture] 패스 후 차례가 다음 사람으로 넘어가야 함');
  }
  g.passTurn(); g.passTurn();
  if (!g.isGameOver) { invariantFailures++; failureReasons.push('[Pass fixture] 전원 연속 패스 시 게임이 마감되어야 함'); }
  const g2 = new SplendorEngine.SplendorGame({ playerCount: 2, playerNames: ['A', 'B'], seed: 8 });
  if (g2.passTurn()) { invariantFailures++; failureReasons.push('[Pass fixture] 행동이 있을 때는 패스할 수 없어야 함'); }
}

function verifyInvariants(game, gameIdx) {
  const snapshot = game.getStateSnapshot();

  // Invariant 1: Total tokens conserved
  const initialPerGem = game.playerCount === 2 ? 4 : game.playerCount === 3 ? 5 : 7;
  for (const gem of ['diamond', 'sapphire', 'emerald', 'ruby', 'onyx']) {
    let total = game.bank[gem];
    for (const p of game.players) {
      total += p.tokens[gem];
    }
    if (total !== initialPerGem) {
      invariantFailures++;
      failureReasons.push(`[Game ${gameIdx}] Token count mismatch for ${gem}: ${total} !== ${initialPerGem}`);
    }
  }

  let totalGold = game.bank.gold;
  for (const p of game.players) {
    totalGold += p.tokens.gold;
  }
  if (totalGold !== 5) {
    invariantFailures++;
    failureReasons.push(`[Game ${gameIdx}] Gold count mismatch: ${totalGold} !== 5`);
  }

  // Invariant 2: Total cards conserved (90 total)
  let totalCards = 0;
  for (const tier of [1, 2, 3]) {
    totalCards += game.decks[tier].length;
    totalCards += game.market[tier].length;
  }
  for (const p of game.players) {
    totalCards += p.cards.length;
    totalCards += p.reservedCards.length;
  }
  if (totalCards !== 90) {
    invariantFailures++;
    failureReasons.push(`[Game ${gameIdx}] Card count mismatch: ${totalCards} !== 90`);
  }

  // Invariant 3: Total nobles conserved (playerCount + 1)
  const expectedNobles = game.playerCount + 1;
  let totalNobles = game.nobles.length;
  for (const p of game.players) {
    totalNobles += p.nobles.length;
  }
  if (totalNobles !== expectedNobles) {
    invariantFailures++;
    failureReasons.push(`[Game ${gameIdx}] Noble count mismatch: ${totalNobles} !== ${expectedNobles}`);
  }

  // Invariant 4: VP math
  for (const p of game.players) {
    const cardVp = p.cards.reduce((sum, c) => sum + c.vp, 0);
    const nobleVp = p.nobles.length * 3;
    if (p.vp !== cardVp + nobleVp) {
      invariantFailures++;
      failureReasons.push(`[Game ${gameIdx}] VP calculation error for ${p.name}: ${p.vp} !== ${cardVp + nobleVp}`);
    }

    // Invariant 5: Max 10 tokens
    const myTokens = Object.values(p.tokens).reduce((a, b) => a + b, 0);
    if (myTokens > 10) {
      invariantFailures++;
      failureReasons.push(`[Game ${gameIdx}] ${p.name} has ${myTokens} > 10 tokens`);
    }

    // Invariant 6: Max 3 reserved
    if (p.reservedCards.length > 3) {
      invariantFailures++;
      failureReasons.push(`[Game ${gameIdx}] ${p.name} has ${p.reservedCards.length} > 3 reserved cards`);
    }
  }
}

// Suite A: Edge Case Combinations (2p, 3p, 4p - 400 games total)
const suiteAResults = [
  { config: '2인 플레이 (노블 3, 토큰 4)', runs: 150, passed: 0, failed: 0 },
  { config: '3인 플레이 (노블 4, 토큰 5)', runs: 150, passed: 0, failed: 0 },
  { config: '4인 플레이 (노블 5, 토큰 7)', runs: 100, passed: 0, failed: 0 }
];

let globalGameCount = 0;

for (const suite of suiteAResults) {
  const pCount = suite.config.startsWith('2') ? 2 : suite.config.startsWith('3') ? 3 : 4;
  for (let i = 0; i < suite.runs; i++) {
    globalGameCount++;
    const game = new SplendorEngine.SplendorGame({
      playerCount: pCount,
      seed: 100000 + globalGameCount
    });

    let turnLimit = 250;
    while (!game.isGameOver && turnLimit-- > 0) {
      const p = game.getCurrentPlayer();
      const action = SplendorAI.pickAction(game, 'speed_buyer');
      if (!action) break;
      SplendorAI.executeAction(game, action);
    }

    verifyInvariants(game, globalGameCount);

    if (game.isGameOver && game.winner && game.winner.vp >= 15) {
      suite.passed++;
    } else {
      suite.failed++;
      failureReasons.push(`Game ${globalGameCount} did not reach 15 VP within limit`);
    }
  }
}

// Suite B: 4 Personalities Balance (600 games)
const personalities = ['noble_rusher', 'engine_builder', 'speed_buyer', 'card_reserver'];
const aiStats = {
  noble_rusher: { wins: 0, totalVp: 0, totalCards: 0 },
  engine_builder: { wins: 0, totalVp: 0, totalCards: 0 },
  speed_buyer: { wins: 0, totalVp: 0, totalCards: 0 },
  card_reserver: { wins: 0, totalVp: 0, totalCards: 0 }
};

for (let i = 0; i < 600; i++) {
  globalGameCount++;
  // Rotate seats to ensure absolute seat fairness
  const seatPersonalities = [
    personalities[(i + 0) % 4],
    personalities[(i + 1) % 4],
    personalities[(i + 2) % 4],
    personalities[(i + 3) % 4]
  ];

  const game = new SplendorEngine.SplendorGame({
    playerCount: 4,
    playerNames: seatPersonalities.map(p => `AI_${p}`),
    seed: 200000 + i
  });

  let turnLimit = 300;
  while (!game.isGameOver && turnLimit-- > 0) {
    const pIdx = game.currentPlayerIndex;
    const persona = seatPersonalities[pIdx];
    const action = SplendorAI.pickAction(game, persona);
    if (!action) break;
    SplendorAI.executeAction(game, action);
  }

  verifyInvariants(game, globalGameCount);

  if (game.isGameOver && game.winner) {
    const winnerPersona = seatPersonalities[game.winner.id];
    aiStats[winnerPersona].wins++;
    for (let pIdx = 0; pIdx < 4; pIdx++) {
      const persona = seatPersonalities[pIdx];
      aiStats[persona].totalVp += game.players[pIdx].vp;
      aiStats[persona].totalCards += game.players[pIdx].cards.length;
    }
  }
}

const elapsed = Date.now() - startTime;
console.log(`• 총 실행 판수     : 1,000판 (Suite A 400판 + Suite B 600판)`);
console.log(`• 소요 시간        : ${elapsed} ms`);
console.log(`• 불변식 실패 건수 : ${invariantFailures}건 → ${invariantFailures === 0 ? '✅ PASS' : '❌ FAIL'}`);

if (failureReasons.length > 0) {
  console.error('실패 사유 목록 (최대 5건):', failureReasons.slice(0, 5));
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
  '평균 VP': (aiStats[p].totalVp / 600).toFixed(1),
  '평균 카드수': (aiStats[p].totalCards / 600).toFixed(1)
})));

if (invariantFailures > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
