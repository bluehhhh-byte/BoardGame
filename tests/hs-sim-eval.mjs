// Deterministic 1,000-Game Headless Eval & Official Rule Fixture Gate for #02 High Society
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENGINE_PATH = path.join(ROOT, 'high-society', 'js', 'engine.js');
const AI_PATH = path.join(ROOT, 'high-society', 'js', 'ai.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sum(arr) {
  return (arr || []).reduce((s, x) => s + x, 0);
}

function createSandbox() {
  const timerQueue = [];
  let nextId = 1;
  const activeIds = new Set();
  let rng = mulberry32(1);

  const sandbox = {
    console,
    Math: Object.create(Math),
    Date,
    setTimeout(fn) {
      const id = nextId++;
      activeIds.add(id);
      timerQueue.push({ id, fn });
      return id;
    },
    clearTimeout(id) {
      activeIds.delete(id);
    },
    gameSpeed: 'fast',
  };
  sandbox.Math.random = () => rng();
  sandbox.window = sandbox;

  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(AI_PATH, 'utf8'), sandbox, { filename: 'ai.js' });
  vm.runInContext(fs.readFileSync(ENGINE_PATH, 'utf8'), sandbox, { filename: 'engine.js' });

  return {
    sandbox,
    setSeed(seed) {
      rng = mulberry32(seed);
      timerQueue.length = 0;
      activeIds.clear();
    },
    drainTimers(maxEvents = 4000) {
      let steps = 0;
      while (timerQueue.length > 0) {
        if (++steps > maxEvents) throw new Error(`Timer queue exceeded ${maxEvents} events (infinite loop/hang)`);
        const item = timerQueue.shift();
        if (activeIds.has(item.id)) {
          activeIds.delete(item.id);
          item.fn();
        }
      }
      return steps;
    },
  };
}

function verifyPlayerMoneyInvariant(game, label) {
  for (const p of game.players) {
    const handSum = sum(p.hand);
    const bidSum = sum(p.bidCards);
    const total = handSum + bidSum + p.spentTotal;
    if (total !== 106000) {
      throw new Error(`[${label}] Money conservation violated for player ${p.name}: hand(${handSum}) + bid(${bidSum}) + spent(${p.spentTotal}) = ${total} !== 106000`);
    }
    const uniq = new Set([...p.hand, ...p.bidCards]);
    if (uniq.size !== p.hand.length + p.bidCards.length) {
      throw new Error(`[${label}] Duplicate money denomination detected for player ${p.name}`);
    }
  }
}

function runFixtureTests(env) {
  const { sandbox } = env;
  const deckById = {};
  sandbox.HS_STATUS_DECK.forEach(c => { deckById[c.id] = { ...c }; });

  const humanSeats = [
    { name: 'P0', isHuman: true, personality: 'human' },
    { name: 'P1', isHuman: true, personality: 'human' },
    { name: 'P2', isHuman: true, personality: 'human' },
  ];

  // Fixture 1: Free normal auction (everyone passes -> last player gets card for 0F)
  {
    const g = new sandbox.HighSocietyGame();
    g.startNewGame({
      seats: humanSeats,
      customDeck: [
        deckById['lux-10'],
        deckById['prestige-1'],
        deckById['prestige-2'],
        deckById['prestige-3'],
        deckById['disgrace-scandale'],
      ],
    });
    if (!g.passTurn(0) || !g.passTurn(1)) throw new Error('Fixture 1 passTurn failed');
    if (g.players[2].luxuryCards.length !== 1 || g.players[2].spentTotal !== 0) {
      throw new Error('Fixture 1: Last standing player must win luxury card for 0F when all others pass');
    }
  }

  // Fixture 2: Disgrace avoidance auction (first passer takes card & recovers own bid; others lose bids!)
  {
    const g = new sandbox.HighSocietyGame();
    g.startNewGame({
      seats: humanSeats,
      customDeck: [
        deckById['disgrace-passe'],
        deckById['prestige-1'],
        deckById['prestige-2'],
        deckById['prestige-3'],
        deckById['disgrace-scandale'],
      ],
    });
    if (g.state !== 'AVOID_AUCTION') throw new Error(`Fixture 2 expected AVOID_AUCTION, got ${g.state}`);
    if (!g.placeBid(0, [2000])) throw new Error('Fixture 2 P0 bid failed');
    if (!g.placeBid(1, [4000])) throw new Error('Fixture 2 P1 bid failed');
    if (!g.placeBid(2, [6000])) throw new Error('Fixture 2 P2 bid failed');
    // Now P0 passes! P0 must recover 2000 (spent 0) & get Passe; P1 loses 4000, P2 loses 6000!
    if (!g.passTurn(0)) throw new Error('Fixture 2 P0 pass failed');
    verifyPlayerMoneyInvariant(g, 'Fixture2');
    if (g.players[0].spentTotal !== 0 || g.players[0].disgraceCards.length !== 1) {
      throw new Error(`Fixture 2: First passer must recover own bid and receive disgrace card (spent=${g.players[0].spentTotal})`);
    }
    if (g.players[1].spentTotal !== 4000 || g.players[2].spentTotal !== 6000) {
      throw new Error(`Fixture 2: Non-passers must lose bids (got ${g.players[1].spentTotal}, ${g.players[2].spentTotal})`);
    }
  }

  // Fixture 3: Faux Pas with 0 luxury cards -> reserves pendingFauxPas and discards next won luxury card!
  {
    const g = new sandbox.HighSocietyGame();
    g.startNewGame({
      seats: humanSeats,
      customDeck: [
        deckById['disgrace-fauxpas'],
        deckById['lux-8'],
        deckById['prestige-1'],
        deckById['prestige-2'],
        deckById['prestige-3'],
        deckById['disgrace-scandale'],
      ],
    });
    // P0 immediately passes on Faux Pas -> gets pendingFauxPas = true, becomes starter (0) for lux-8!
    g.passTurn(0);
    if (!g.players[0].pendingFauxPas) throw new Error('Fixture 3: P0 should have pendingFauxPas = true');
    // Next card is lux-8, starter is P0. P0 bids 1000, P1 passes, P2 passes -> P0 wins lux-8, which is auto-discarded!
    g.placeBid(0, [1000]);
    g.passTurn(1);
    g.passTurn(2);
    if (g.players[0].luxuryCards.length !== 0 || g.players[0].discardedLuxury.length !== 1 || g.players[0].pendingFauxPas !== false) {
      throw new Error('Fixture 3: Pending Faux Pas must immediately discard the next won luxury card');
    }
  }

  // Fixture 4: Immediate game end on 4th trigger card (not auctioned) + Cast-Out Poorest + Scoring formula
  {
    const g = new sandbox.HighSocietyGame();
    g.startNewGame({
      seats: humanSeats,
      customDeck: [
        deckById['lux-10'],          // P0 wins for 25k -> rem 81k (poorest!)
        deckById['lux-4'],           // P1 wins for 1k  -> rem 105k
        deckById['prestige-1'],      // trigger 1: P0 wins for 20k -> rem 61k
        deckById['prestige-2'],      // trigger 2: P1 wins for 2k  -> rem 103k
        deckById['prestige-3'],      // trigger 3: P2 wins for 1k  -> rem 105k
        deckById['disgrace-scandale'] // trigger 4 -> IMMEDIATE GAME OVER!
      ],
    });
    // Card 1: lux-10 -> P0 bids 25k, P1 & P2 pass
    g.placeBid(0, [25000]); g.passTurn(1); g.passTurn(2);
    // Card 2: lux-4 (starter P0) -> P0 passes, P1 bids 1k, P2 passes
    g.passTurn(0); g.placeBid(1, [1000]); g.passTurn(2);
    // Card 3: prestige-1 (starter P1) -> P1 passes, P2 passes, P0 wins free! Wait: let's have P0 bid 20k first:
    // Actually starter is P1: P1 bids 1k? No, P1 already used 1k! P1 bids 2k, P2 passes, P0 bids 20k, P1 passes
    g.placeBid(1, [2000]); g.passTurn(2); g.placeBid(0, [20000]); g.passTurn(1);
    // Card 4: prestige-2 (starter P0) -> P0 passes, P1 bids 2k, P2 passes
    g.passTurn(0); g.placeBid(1, [2000]); g.passTurn(2);
    // Card 5: prestige-3 (starter P1) -> P1 passes, P2 bids 1k, P0 passes
    g.passTurn(1); g.placeBid(2, [1000]); g.passTurn(0);
    // Card 6 is disgrace-scandale (4th trigger!) -> game MUST already be GAME_OVER immediately!
    if (g.state !== 'GAME_OVER' || !g.isGameOver) {
      throw new Error(`Fixture 4: 4th trigger must end game immediately without auction (state=${g.state})`);
    }
    const ranking = g.getFinalRanking();
    // P0 has score 10*2 = 20, but remainingCash = 61k (lowest!) -> MUST be castOut and NOT rank 1!
    const r0 = ranking.find(r => r.player.id === 0);
    if (!r0.castOut || ranking[0].player.id === 0) {
      throw new Error('Fixture 4: Poorest player (P0) must be cast out even with highest prestige score');
    }
    // P1 has lux-4 (4) * prestige-2 (2) = 8, rem 103k -> rank 1!
    if (ranking[0].player.id !== 1 || ranking[0].scoreData.finalScore !== 8) {
      throw new Error(`Fixture 4: Expected P1 to win with score 8, got P${ranking[0].player.id} (${ranking[0].scoreData.finalScore})`);
    }
  }

  // Fixture 5: AI must value disgrace cards (regression: card.effect, not card.name) -> bids to avoid Passe instead of insta-taking it
  {
    const g = new sandbox.HighSocietyGame();
    g.startNewGame({
      seats: [
        { name: 'AI0', isHuman: false, personality: 'calculator' },
        { name: 'AI1', isHuman: false, personality: 'calculator' },
        { name: 'AI2', isHuman: false, personality: 'calculator' },
      ],
      customDeck: [
        deckById['disgrace-passe'],
        deckById['prestige-1'],
        deckById['prestige-2'],
        deckById['prestige-3'],
        deckById['disgrace-scandale'],
      ],
    });
    g.clearTimers();
    const action = sandbox.hsAI.chooseAction(g, g.players[0]);
    if (!action || action.type !== 'BID') {
      throw new Error('Fixture 5: AI must bid to avoid a disgrace card (Passe) when affordable, got ' + JSON.stringify(action));
    }
  }
}

const t0 = Date.now();
const env = createSandbox();
if (!Array.isArray(env.sandbox.HS_STATUS_DECK) || env.sandbox.HS_STATUS_DECK.length !== 16) {
  throw new Error(`HS_STATUS_DECK must contain 16 cards`);
}
runFixtureTests(env);

const PERSONALITIES = ['showoff', 'survivor', 'bluffer', 'calculator'];
const stats = {};
PERSONALITIES.forEach(p => { stats[p] = { wins: 0, games: 0, totalScore: 0, totalCash: 0, castOuts: 0 }; });

let failures = 0;
const TOTAL_GAMES = 1000;

for (let i = 0; i < TOTAL_GAMES; i++) {
  const seed = 10000 + i;
  env.setSeed(seed);
  const nPlayers = [3, 4, 5][i % 3];
  const seats = [];
  for (let s = 0; s < nPlayers; s++) {
    const pers = PERSONALITIES[(i + s) % PERSONALITIES.length];
    seats.push({ name: `AI_${pers}_${s}`, isHuman: false, personality: pers });
    stats[pers].games++;
  }

  try {
    const g = new env.sandbox.HighSocietyGame();
    g.startNewGame({ seats });
    env.drainTimers(5000);

    if (g.state !== 'GAME_OVER' || !g.isGameOver) {
      throw new Error(`Game did not terminate in GAME_OVER (state=${g.state})`);
    }
    if (g.triggersRevealed !== 4) {
      throw new Error(`Expected triggersRevealed === 4 at game end, got ${g.triggersRevealed}`);
    }
    verifyPlayerMoneyInvariant(g, `Seed ${seed}`);
    for (const p of g.players) {
      if (p.bidCards.length !== 0) throw new Error(`Seed ${seed}: bidCards not cleared at game end`);
    }

    const ranking = g.getFinalRanking();
    const minCash = Math.min(...g.players.map(p => env.sandbox.HighSocietyGame.prototype.getRemainingCash.call(g, p)));
    for (const r of ranking) {
      const expectedCastOut = r.remainingCash === minCash;
      if (r.castOut !== expectedCastOut) {
        throw new Error(`Seed ${seed}: castOut mismatch for ${r.player.name}`);
      }
      stats[r.player.personality].totalScore += r.scoreData.finalScore;
      stats[r.player.personality].totalCash += r.remainingCash;
      if (r.castOut) stats[r.player.personality].castOuts++;
    }
    const survivors = ranking.filter(r => !r.castOut);
    if (survivors.length > 0) {
      stats[survivors[0].player.personality].wins += 1;
    }
  } catch (err) {
    failures++;
    console.error(`❌ Seed ${seed} (${nPlayers}P) failed:`, err.message);
    if (failures >= 5) break;
  }
}

const elapsed = Date.now() - t0;
console.log('================================================================');
console.log('🎩 BoardGame (#02 하이 소사이어티) 1,000판 헤드리스 Eval 리포트');
console.log('================================================================');
console.log(`• 공식 규칙 픽스처 : 5/5 PASS (무상 낙찰 · 역경매 회수/소멸 · Faux Pas 예약 폐기 · 4번째 트리거 즉시 종료 & 최빈자 탈락 · AI 불명예 카드 회피 입찰)`);
console.log(`• 총 실행 판수     : ${TOTAL_GAMES}판 (3인/4인/5인 순환)`);
console.log(`• 소요 시간        : ${elapsed} ms`);
console.log(`• 불변식 실패 건수 : ${failures}건 → ${failures === 0 ? '✅ PASS' : '❌ FAIL'}`);
console.table(
  PERSONALITIES.map(k => ({
    성향: k,
    판수: stats[k].games,
    우승: stats[k].wins,
    '승률(%)': Number(((stats[k].wins / Math.max(1, stats[k].games)) * 100).toFixed(1)),
    '평균 명성': Number((stats[k].totalScore / Math.max(1, stats[k].games)).toFixed(1)),
    '평균 잔액(F)': Math.round(stats[k].totalCash / Math.max(1, stats[k].games)).toLocaleString(),
    '탈락률(%)': Number(((stats[k].castOuts / Math.max(1, stats[k].games)) * 100).toFixed(1)),
  }))
);

if (failures > 0) process.exit(1);
