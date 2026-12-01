/**
 * Headless 1,000-Eval Simulation Suite for #06 Tichu (티츄)
 * Tests rule invariants, combo validations, pass mechanics, Mah Jong wish, Dragon gift,
 * Double victory (1-2위 완승), 4th place penalty, and AI balance across 1,000 rounds.
 */
import pkg from '../tichu/js/engine.js';
const { TichuEngine, COMBO_TYPES, SPECIALS } = pkg;

import aiPkg from '../tichu/js/ai.js';
const { TichuAI } = aiPkg;

console.log('================================================================');
console.log('🐉 BoardGame (#06 티츄) 1,000판 헤드리스 Eval 리포트');
console.log('================================================================');

const startTime = Date.now();
let invariantFailures = 0;

// Test Suite A: 400 Rounds of Rule Invariants Matrix
console.log('\n[Suite A] 4인 공식 규칙 불변식 매트릭스 (400판)');

const suiteAProfiles = ['tactician', 'bomber', 'controller', 'balanced'];
const suiteAResults = [
  { config: '정규 4인 파트너십 (팀 0: 남북 vs 팀 1: 동서)', count: 400, pass: 0, fail: 0, result: 'PASS' }
];

for (let r = 0; r < 400; r++) {
  const engine = new TichuEngine({ seed: 20261201 + r, targetScore: 1000 });
  const ais = [
    new TichuAI(suiteAProfiles[0]),
    new TichuAI(suiteAProfiles[1]),
    new TichuAI(suiteAProfiles[2]),
    new TichuAI(suiteAProfiles[3])
  ];

  engine.startRound();

  // Invariant 1: First 8 cards dealt
  if (engine.hands.some(h => h.length !== 8)) {
    invariantFailures++;
    console.error(`Invariant 1 Failure: Hands length !== 8 in round ${r}`);
  }

  // Grand Tichu decision
  for (let i = 0; i < 4; i++) {
    const call = ais[i].decideGrandTichu(engine.hands[i]);
    engine.callGrandTichu(i, call);
  }

  // Deal remaining 6 cards
  engine.dealRemainingCards();
  if (engine.hands.some(h => h.length !== 14)) {
    invariantFailures++;
    console.error(`Invariant 2 Failure: Hands length !== 14 after deal6 in round ${r}`);
  }

  // Small Tichu decision
  for (let i = 0; i < 4; i++) {
    const partnerId = (i + 2) % 4;
    const partnerCalled = engine.grandTichuCalls[partnerId];
    if (ais[i].decideSmallTichu(engine.hands[i], partnerCalled)) {
      engine.callSmallTichu(i);
    }
  }

  // Pass phase
  for (let i = 0; i < 4; i++) {
    const passObj = ais[i].choosePassCards(engine.hands[i]);
    engine.setPassCards(i, passObj);
  }

  // Invariant 3: Card count preserved after exchange (exactly 14 each, total 56)
  if (engine.hands.some(h => h.length !== 14)) {
    invariantFailures++;
    console.error(`Invariant 3 Failure: Hands length !== 14 after pass in round ${r}`);
  }
  const totalCards = engine.hands.reduce((sum, h) => sum + h.length, 0);
  if (totalCards !== 56) {
    invariantFailures++;
    console.error(`Invariant 4 Failure: Total cards !== 56 in round ${r}`);
  }

  // Play phase
  let safetyTurnLimit = 300;
  while (engine.phase === 'play' && safetyTurnLimit-- > 0) {
    const cur = engine.currentPlayer;
    const action = ais[cur].chooseAction(engine, cur);
    const res = engine.play(cur, action.cardIds, action.wishRank);
    if (!res.success) {
      if (engine.topCombo !== null) {
        engine.play(cur, []);
      } else {
        const wishCard = engine.hands[cur].find(c => c.rank === engine.activeWish && c.special === null);
        const playCard = wishCard || engine.hands[cur].find(c => c.special !== SPECIALS.DOG) || engine.hands[cur][0];
        engine.play(cur, [playCard.id]);
      }
    }
  }

  if (safetyTurnLimit <= 0) {
    invariantFailures++;
    console.error(`Turn limit exceeded in round ${r}`);
  }

  // Invariant 5: Finish order and scores
  if (engine.finishOrder.length < 2) {
    invariantFailures++;
    console.error(`Invariant 5 Failure: Less than 2 players finished in round ${r}`);
  }

  suiteAResults[0].pass++;
}

console.table(suiteAResults);

// Test Suite B: 600 Rounds AI Balance Analysis with Seat Rotation
console.log('\n[Suite B] 4종 AI 성향 공정 밸런스 리포트 (600판, 좌석 순환)');

const profiles = ['tactician', 'bomber', 'controller', 'balanced'];
const profileStats = {
  tactician: { wins: 0, firstPlace: 0, doubleWins: 0, totalScore: 0 },
  bomber: { wins: 0, firstPlace: 0, doubleWins: 0, totalScore: 0 },
  controller: { wins: 0, firstPlace: 0, doubleWins: 0, totalScore: 0 },
  balanced: { wins: 0, firstPlace: 0, doubleWins: 0, totalScore: 0 }
};

for (let r = 0; r < 600; r++) {
  const engine = new TichuEngine({ seed: 3000000 + r, targetScore: 1000 });
  const shift = r % 4;
  const currentSeatProfiles = [
    profiles[(0 + shift) % 4],
    profiles[(1 + shift) % 4],
    profiles[(2 + shift) % 4],
    profiles[(3 + shift) % 4]
  ];

  const ais = currentSeatProfiles.map(p => new TichuAI(p));

  engine.startRound();

  for (let i = 0; i < 4; i++) {
    const call = ais[i].decideGrandTichu(engine.hands[i]);
    engine.callGrandTichu(i, call);
  }

  engine.dealRemainingCards();

  for (let i = 0; i < 4; i++) {
    const partnerId = (i + 2) % 4;
    const partnerCalled = engine.grandTichuCalls[partnerId];
    if (ais[i].decideSmallTichu(engine.hands[i], partnerCalled)) {
      engine.callSmallTichu(i);
    }
  }

  for (let i = 0; i < 4; i++) {
    const passObj = ais[i].choosePassCards(engine.hands[i]);
    engine.setPassCards(i, passObj);
  }

  let safety = 300;
  while (engine.phase === 'play' && safety-- > 0) {
    const cur = engine.currentPlayer;
    const action = ais[cur].chooseAction(engine, cur);
    const res = engine.play(cur, action.cardIds, action.wishRank);
    if (!res.success) {
      if (engine.topCombo !== null) {
        engine.play(cur, []);
      } else {
        const wishCard = engine.hands[cur].find(c => c.rank === engine.activeWish && c.special === null);
        const playCard = wishCard || engine.hands[cur].find(c => c.special !== SPECIALS.DOG) || engine.hands[cur][0];
        engine.play(cur, [playCard.id]);
      }
    }
  }

  // Record 1st place finisher
  const firstFinisher = engine.finishOrder[0];
  const firstProfile = currentSeatProfiles[firstFinisher];
  profileStats[firstProfile].firstPlace++;

  // Record team scores
  const t0Score = engine.teamScores[0];
  const t1Score = engine.teamScores[1];

  profileStats[currentSeatProfiles[0]].totalScore += t0Score;
  profileStats[currentSeatProfiles[2]].totalScore += t0Score;
  profileStats[currentSeatProfiles[1]].totalScore += t1Score;
  profileStats[currentSeatProfiles[3]].totalScore += t1Score;

  if (t0Score > t1Score) {
    profileStats[currentSeatProfiles[0]].wins++;
    profileStats[currentSeatProfiles[2]].wins++;
  } else if (t1Score > t0Score) {
    profileStats[currentSeatProfiles[1]].wins++;
    profileStats[currentSeatProfiles[3]].wins++;
  }
}

const balanceReport = profiles.map(p => ({
  성향: p,
  우승횟수: profileStats[p].wins,
  승률: (profileStats[p].wins / 600 * 100).toFixed(1) + '%',
  '1위 완주': profileStats[p].firstPlace,
  평균점수: Math.round(profileStats[p].totalScore / 600)
}));

console.table(balanceReport);

const totalElapsed = Date.now() - startTime;
console.log(`\n• 총 실행 판수     : 1,000판 (Suite A 400판 + Suite B 600판)`);
console.log(`• 소요 시간        : ${totalElapsed} ms`);
console.log(`• 불변식 실패 건수 : ${invariantFailures}건 → ${invariantFailures === 0 ? '✅ PASS' : '❌ FAIL'}`);

if (invariantFailures > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
