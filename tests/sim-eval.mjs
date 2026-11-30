import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const aiCode = fs.readFileSync(path.join(rootDir, 'js', 'ai.js'), 'utf8');
const lasVegasCode = fs.readFileSync(path.join(rootDir, 'js', 'lasvegas.js'), 'utf8');

// ── 1. 시드 고정 PRNG (mulberry32) & 큐 기반 타이머 ──
let prngState = 1;
function setSeed(seed) {
  prngState = (seed >>> 0) || 1;
}
function nextRandom() {
  prngState = (prngState + 0x6d2b79f5) | 0;
  let t = Math.imul(prngState ^ (prngState >>> 15), 1 | prngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

let timerQueue = [];
let nextTimerId = 1;

function resetTimers() {
  timerQueue = [];
  nextTimerId = 1;
}

function fakeSetTimeout(fn) {
  const id = nextTimerId++;
  timerQueue.push({ id, fn, cancelled: false });
  return id;
}

function fakeClearTimeout(id) {
  for (const item of timerQueue) {
    if (item.id === id) item.cancelled = true;
  }
}

function drainQueue(maxEvents = 3000) {
  let processed = 0;
  while (timerQueue.length > 0) {
    if (processed >= maxEvents) {
      return { hung: true, processed };
    }
    const item = timerQueue.shift();
    if (!item.cancelled) {
      processed++;
      item.fn();
    }
  }
  return { hung: false, processed };
}

// ── 2. 단일 VM 컨텍스트 로드 (ai.js → lasvegas.js 딱 1회) ──
const seededMath = Object.create(Math);
seededMath.random = () => nextRandom();

// log()의 Intl.DateTimeFormat 반복 생성 비용 제거용 경량 Date 스텁
class FastDate {
  toLocaleTimeString() {
    return '00:00:00';
  }
}

const sandbox = {
  console,
  Date: FastDate,
  Math: seededMath,
  setTimeout: fakeSetTimeout,
  clearTimeout: fakeClearTimeout,
  gameSpeed: 'fast',
  sound: null,
};
sandbox.window = sandbox;

const context = vm.createContext(sandbox);
vm.runInContext(aiCode, context, { filename: 'js/ai.js' });
vm.runInContext(lasVegasCode, context, { filename: 'js/lasvegas.js' });

const { LasVegasGame, NEUTRAL_ID } = sandbox.window;

const PERSONALITIES = ['aggressive', 'greedy', 'tactical', 'balanced'];
const PERSONALITY_KR = {
  aggressive: '공격형(aggressive)',
  greedy: '탐욕형(greedy)',
  tactical: '전술형(tactical)',
  balanced: '밸런스형(balanced)',
};

function sum(arr) {
  let total = 0;
  for (const v of arr) total += v;
  return total;
}

function expectedNeutralPerPlayer(N, useNeutralDice) {
  if (!useNeutralDice) return 0;
  if (N === 2) return 4;
  if (N === 3 || N === 4) return 2;
  return 0;
}

// ── 3. 단일 판 실행 & 6개 결정론적 불변식 검증 ──
function runSingleGame({ seed, playerCount, useNeutralDice, personalities }) {
  setSeed(seed);
  resetTimers();

  const failures = [];
  const combo = `${playerCount}인 / 중립 ${useNeutralDice ? 'ON' : 'OFF'}`;
  const fail = (invariantId, detail) => {
    failures.push({ seed, combo, invariantId, detail });
  };

  const game = new LasVegasGame();
  const expNeutralEach = expectedNeutralPerPlayer(playerCount, useNeutralDice);
  const expNeutralTotal = expNeutralEach * playerCount;

  // settleRound 래핑: 매 라운드 정산 직전·직후 불변식 검증
  const origSettleRound = game.settleRound.bind(game);
  let settledRounds = 0;

  game.settleRound = () => {
    settledRounds++;
    const r = game.currentRound;

    // INV_DICE_CONSERVED
    const anyLeft = game.players.some(
      (p) => p.diceRemaining !== 0 || p.neutralRemaining !== 0
    );
    let totalPlayerDice = 0;
    let totalNeutralDice = 0;
    let unexpectedNeutralKey = false;

    for (const casino of game.casinos) {
      if (!useNeutralDice && Object.prototype.hasOwnProperty.call(casino.dice, NEUTRAL_ID)) {
        unexpectedNeutralKey = true;
      }
      for (const p of game.players) {
        totalPlayerDice += casino.dice[p.id] || 0;
      }
      totalNeutralDice += casino.dice[NEUTRAL_ID] || 0;
    }

    if (
      anyLeft ||
      totalPlayerDice !== 8 * playerCount ||
      totalNeutralDice !== expNeutralTotal ||
      unexpectedNeutralKey
    ) {
      fail(
        'INV_DICE_CONSERVED',
        `R${r}: left=${anyLeft}, playerDice=${totalPlayerDice}/${8 * playerCount}, neutral=${totalNeutralDice}/${expNeutralTotal}, badNeutralKey=${unexpectedNeutralKey}`
      );
    }

    // INV_CASINO_BILLS
    let roundTotalCash = 0;
    for (const casino of game.casinos) {
      const billSum = sum(casino.bills);
      roundTotalCash += casino.totalCash;
      const isDesc = casino.bills.every((b, idx) => idx === 0 || casino.bills[idx - 1] >= b);
      const validDenoms = casino.bills.every(
        (b) => Number.isInteger(b) && b >= 10000 && b <= 90000 && b % 10000 === 0
      );
      if (casino.totalCash < 50000 || casino.totalCash !== billSum || !isDesc || !validDenoms) {
        fail(
          'INV_CASINO_BILLS',
          `R${r} 카지노#${casino.number}: totalCash=${casino.totalCash}, billSum=${billSum}, desc=${isDesc}, valid=${validDenoms}`
        );
      }
    }

    // INV_TIE_AND_PAYOUT (정산 전 평가)
    let expectedPlayerPayoutSum = 0;
    let expectedNeutralPayoutSum = 0;
    let expectedUnclaimedSum = 0;
    const expectedPlayerDelta = new Map(game.players.map((p) => [p.id, 0]));

    for (const casino of game.casinos) {
      const ev = game.evaluateCasino(casino);
      const survivorCounts = ev.survivors.map((s) => s.count);
      if (new Set(survivorCounts).size !== survivorCounts.length) {
        fail(
          'INV_TIE_AND_PAYOUT',
          `R${r} 카지노#${casino.number}: survivors에 동점 개수 잔존 [${survivorCounts.join(',')}]`
        );
      }
      for (const payout of ev.payouts) {
        if (payout.isNeutral) {
          expectedNeutralPayoutSum += payout.billWon;
        } else {
          expectedPlayerPayoutSum += payout.billWon;
          expectedPlayerDelta.set(
            payout.id,
            (expectedPlayerDelta.get(payout.id) || 0) + payout.billWon
          );
        }
      }
      expectedUnclaimedSum += sum(ev.unclaimedBills);
    }

    const accounted = expectedPlayerPayoutSum + expectedNeutralPayoutSum + expectedUnclaimedSum;
    if (accounted !== roundTotalCash) {
      fail(
        'INV_TIE_AND_PAYOUT',
        `R${r}: 지폐 합 불일치 (지급+중립+미지급=${accounted} !== 카지노합=${roundTotalCash})`
      );
    }

    const beforeCash = new Map(game.players.map((p) => [p.id, p.cash]));
    origSettleRound();

    let actualPlayerIncrease = 0;
    for (const p of game.players) {
      const delta = p.cash - (beforeCash.get(p.id) || 0);
      actualPlayerIncrease += delta;
      const expDelta = expectedPlayerDelta.get(p.id) || 0;
      if (delta !== expDelta) {
        fail(
          'INV_TIE_AND_PAYOUT',
          `R${r} 플레이어#${p.id}: 지급 오차 (실제=${delta} !== 예상=${expDelta})`
        );
      }
    }
    if (actualPlayerIncrease !== expectedPlayerPayoutSum) {
      fail(
        'INV_TIE_AND_PAYOUT',
        `R${r}: 총 플레이어 지급 오차 (실제=${actualPlayerIncrease} !== 예상=${expectedPlayerPayoutSum})`
      );
    }
  };

  const seats = personalities.map((personality, idx) => ({
    name: `AI_${idx + 1}_${personality}`,
    isHuman: false,
    personality,
  }));

  game.startNewGame({ seats, useNeutralDice });
  const { hung, processed } = drainQueue(3000);

  // INV_NO_HANG
  if (hung) {
    fail('INV_NO_HANG', `큐 이벤트 ${processed}회 초과로 강제 중단`);
  }

  // INV_GAME_OVER
  if (
    game.state !== 'GAME_OVER' ||
    game.isGameOver !== true ||
    game.currentRound !== 4 ||
    settledRounds !== 4
  ) {
    fail(
      'INV_GAME_OVER',
      `state=${game.state}, isGameOver=${game.isGameOver}, round=${game.currentRound}, settledRounds=${settledRounds}`
    );
  }

  // INV_FINAL_CASH
  for (const p of game.players) {
    const billsSum = sum(p.billsWon);
    if (!Number.isFinite(p.cash) || p.cash < 0 || p.cash !== billsSum) {
      fail(
        'INV_FINAL_CASH',
        `플레이어#${p.id}: cash=${p.cash}, sum(billsWon)=${billsSum}`
      );
    }
  }

  return { game, failures };
}

// ── 4. Suite A (400판) + Suite B (600판) = 총 1,000판 실행 ──
const startMs = Date.now();
const allFailures = [];
let totalGames = 0;

// Suite A: 8조합 (N=2..5 × 중립 ON/OFF) × 50판 = 400판
const suiteARows = [];
let seedCursor = 100001;

for (const playerCount of [2, 3, 4, 5]) {
  for (const useNeutralDice of [true, false]) {
    let passed = 0;
    let failed = 0;
    for (let i = 0; i < 50; i++) {
      const personalities = Array.from(
        { length: playerCount },
        (_, idx) => PERSONALITIES[(idx + i) % PERSONALITIES.length]
      );
      const { failures } = runSingleGame({
        seed: seedCursor++,
        playerCount,
        useNeutralDice,
        personalities,
      });
      totalGames++;
      if (failures.length === 0) {
        passed++;
      } else {
        failed++;
        allFailures.push(...failures);
      }
    }
    suiteARows.push({
      조합: `${playerCount}인 / 중립 ${useNeutralDice ? 'ON ' : 'OFF'}`,
      판수: 50,
      통과: passed,
      실패: failed,
      결과: failed === 0 ? 'PASS' : 'FAIL',
    });
  }
}

// Suite B: 4인(중립 ON) 좌석 회전 600판 공정 성향 밸런스 벤치마크
const stats = Object.fromEntries(
  PERSONALITIES.map((p) => [p, { wins: 0, totalCash: 0, totalBills: 0, games: 0 }])
);
let suiteBPassed = 0;
let tiedTopGames = 0;

for (let gameIdx = 0; gameIdx < 600; gameIdx++) {
  const shift = gameIdx % 4;
  const personalities = Array.from(
    { length: 4 },
    (_, idx) => PERSONALITIES[(idx + shift) % 4]
  );
  const { game, failures } = runSingleGame({
    seed: 200001 + gameIdx,
    playerCount: 4,
    useNeutralDice: true,
    personalities,
  });
  totalGames++;
  if (failures.length === 0) {
    suiteBPassed++;
  } else {
    allFailures.push(...failures);
  }

  for (const p of game.players) {
    const s = stats[p.personality];
    s.games++;
    s.totalCash += p.cash;
    s.totalBills += p.billsWon.length;
  }

  const ranking = game.getFinalRanking();
  const top = ranking[0];
  const coWinners = ranking.filter(
    (p) => p.cash === top.cash && p.billsWon.length === top.billsWon.length
  );
  if (coWinners.length > 1) tiedTopGames++;
  const winShare = 1 / coWinners.length;
  for (const w of coWinners) {
    stats[w.personality].wins += winShare;
  }
}

const elapsedMs = Date.now() - startMs;

// ── 5. 한국어 요약 리포트 출력 ──
console.log('================================================================');
console.log('🎰 BoardGame (#01 라스베가스) 1,000판 헤드리스 Eval 리포트');
console.log('================================================================');
console.log(`• 총 실행 판수     : ${totalGames.toLocaleString('ko-KR')}판 (Suite A 400판 + Suite B 600판)`);
console.log(`• 소요 시간        : ${elapsedMs.toLocaleString('ko-KR')} ms`);
console.log(`• 불변식 실패 건수 : ${allFailures.length}건 → ${allFailures.length === 0 ? '✅ PASS' : '❌ FAIL'}`);

if (allFailures.length > 0) {
  console.log('\n[실패 상세 (상위 5건)]');
  for (const f of allFailures.slice(0, 5)) {
    console.log(`  - seed=${f.seed} | ${f.combo} | ${f.invariantId} | ${f.detail}`);
  }
}

console.log('\n[Suite A] 전 조합 엣지케이스 매트릭스 (8조합 × 50판 = 400판)');
console.table(suiteARows);

console.log(
  `\n[Suite B] 4인 공정 성향 밸런스 (600판, 중립 ON, 매 판 좌석 회전 · 통과 ${suiteBPassed}/600)`
);
console.log(
  `  ※ 우승 판정: getFinalRanking()[0] 기준, 1위와 상금(cash) 및 지폐 수(billsWon) 모두 완전 동률 시 1/k 분할 공동 우승 (완전 동률 판: ${tiedTopGames}판)`
);

const suiteBRows = PERSONALITIES.map((p) => {
  const s = stats[p];
  return {
    성향: PERSONALITY_KR[p],
    '우승(점)': Number(s.wins.toFixed(2)),
    '승률(%)': Number(((s.wins / 600) * 100).toFixed(1)),
    '평균 상금($)': `$${Math.round(s.totalCash / s.games).toLocaleString('en-US')}`,
    '평균 지폐 수': Number((s.totalBills / s.games).toFixed(2)),
  };
}).sort((a, b) => b['승률(%)'] - a['승률(%)']);

console.table(suiteBRows);

process.exitCode = allFailures.length > 0 ? 1 : 0;
