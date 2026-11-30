// Deterministic 1,000-Game Headless Eval & Rule Fixture Gate for #03 Liar's Dice
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENGINE_PATH = path.join(ROOT, 'liars-dice', 'js', 'engine.js');
const AI_PATH = path.join(ROOT, 'liars-dice', 'js', 'ai.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
    clearTimeout(id) { activeIds.delete(id); },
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
    drainTimers(maxEvents = 20000) {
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

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const FIXTURE_NAMES = [];
function fixture(name, fn) {
  fn();
  FIXTURE_NAMES.push(name);
}

function runFixtures(env) {
  const { sandbox } = env;
  const LD = sandbox.LiarsDiceGame;

  fixture('입찰 규칙(수량↑/눈↑)', () => {
    const prev = { quantity: 5, face: 3 };
    assert(LD.isValidBid(prev, 6, 2, 15, 5), '수량을 올리면 낮은 눈도 가능');
    assert(LD.isValidBid(prev, 5, 4, 15, 5), '같은 수량에서 높은 눈은 가능');
    assert(!LD.isValidBid(prev, 5, 3, 15, 5), '같은 입찰은 불가');
    assert(!LD.isValidBid(prev, 5, 2, 15, 5), '같은 수량에서 낮은 눈은 불가');
    assert(!LD.isValidBid(prev, 4, 6, 15, 5), '수량을 내리면 불가');
    assert(!LD.isValidBid(prev, 16, 3, 15, 5), '전체 주사위 수보다 큰 수량은 불가');
  });

  fixture('1(에이스) 입찰 규칙(절반 올림 / 2배+1)', () => {
    assert(LD.isValidBid({ quantity: 5, face: 3 }, 3, 1, 15, 5), '5×3 → 3×1 (절반 올림) 가능');
    assert(!LD.isValidBid({ quantity: 5, face: 3 }, 2, 1, 15, 5), '5×3 → 2×1 은 불가');
    assert(LD.isValidBid({ quantity: 4, face: 2 }, 2, 1, 15, 5), '4×2 → 2×1 (정확히 절반) 가능');
    assert(LD.isValidBid({ quantity: 1, face: 6 }, 1, 1, 15, 5), '1×6 → 1×1 가능');
    assert(LD.isValidBid({ quantity: 3, face: 1 }, 4, 1, 15, 5), '3×1 → 4×1 가능');
    assert(!LD.isValidBid({ quantity: 3, face: 1 }, 3, 1, 15, 5), '3×1 → 3×1 불가');
    assert(LD.isValidBid({ quantity: 3, face: 1 }, 7, 4, 15, 5), '3×1 → 7×4 (2배+1) 가능');
    assert(!LD.isValidBid({ quantity: 3, face: 1 }, 6, 6, 15, 5), '3×1 → 6×6 은 불가');
  });

  fixture('첫 입찰은 1로 시작 불가(주사위 1개일 때만 예외)', () => {
    assert(!LD.isValidBid(null, 1, 1, 15, 5), '주사위 5개면 첫 입찰을 1로 할 수 없음');
    assert(LD.isValidBid(null, 1, 1, 15, 1), '주사위 1개면 첫 입찰을 1로 할 수 있음');
    assert(LD.isValidBid(null, 3, 4, 15, 5), '일반 첫 입찰');
  });

  fixture('개수 세기(1은 만능)', () => {
    const dice = [1, 3, 3, 5, 6, 1];
    assert(LD.countFace(dice, 3) === 4, '3 입찰: 3 두 개 + 1 두 개 = 4');
    assert(LD.countFace(dice, 1) === 2, '1 입찰: 1만 셈 = 2');
    assert(LD.countFace(dice, 6) === 3, '6 입찰: 6 한 개 + 1 두 개 = 3');
  });

  fixture('확률 계산', () => {
    let s = 0;
    for (let k = 0; k <= 10; k++) s += LD.binomPmf(10, 1 / 3, k);
    assert(Math.abs(s - 1) < 1e-9, '이항분포 합은 1');
    assert(LD.probAtLeast(10, 1 / 3, 0) === 1, 'k<=0 이면 확률 1');
    assert(LD.probAtLeast(3, 1 / 3, 4) === 0, 'k>n 이면 확률 0');
    const p = LD.bidTruthProbability([3, 3, 1, 5, 6], 15, 3, 3);
    assert(p === 1, '내 주사위만으로 이미 3개(3,3,1)면 3×3 은 확실히 참');
  });

  function makeGame(n, calza, dices) {
    const g = new LD();
    const seats = [];
    for (let i = 0; i < n; i++) seats.push({ name: 'P' + i, isHuman: true });
    g.startNewGame({ seats, useCalza: calza });
    g.clearTimers();
    if (dices) dices.forEach((d, i) => { g.players[i].dice = [...d]; g.players[i].diceCount = d.length; });
    return g;
  }

  fixture('도전 성공: 거짓 주장은 입찰자가 주사위를 잃고 라운드를 시작', () => {
    const g = makeGame(3, false, [[1, 3, 3, 5, 6], [2, 3, 4, 4, 6], [2, 5, 5, 6, 6]]);
    assert(g.placeBid(0, 4, 3), 'P0 4×3');
    assert(g.placeBid(1, 5, 3), 'P1 5×3 (실제 4개 → 거짓)');
    assert(g.challenge(2), 'P2 도전');
    assert(g.state === 'REVEAL', '도전 뒤 REVEAL 상태');
    assert(g.lastReveal.count === 4, '실제 3은 4개(3 넷 중 3,3,3 + 1) 아님: ' + g.lastReveal.count);
    assert(g.lastReveal.success === true, '도전 성공');
    assert(g.players[1].diceCount === 4 && g.players[2].diceCount === 5, '입찰자 P1만 주사위 1개 잃음');
    assert(g.lastReveal.starterId === 1, '진 사람(P1)이 다음 라운드 시작');
    g.continueRound();
    assert(g.state === 'BIDDING' && g.activePlayerIndex === 1 && g.round === 2, 'P1이 라운드 2를 시작');
  });

  fixture('도전 실패: 참인 주장이면 도전자가 주사위를 잃음 (동수도 참)', () => {
    const g = makeGame(2, false, [[3, 3, 3, 5, 6], [2, 3, 4, 4, 6]]);
    assert(g.placeBid(0, 4, 3), 'P0 4×3 (실제 4개 = 동수)');
    assert(g.challenge(1), 'P1 도전');
    assert(g.lastReveal.success === false, '정확히 같아도 입찰은 참이므로 도전 실패');
    assert(g.players[1].diceCount === 4 && g.players[0].diceCount === 5, '도전자 P1이 주사위를 잃음');
    assert(g.lastReveal.starterId === 1, '진 사람이 시작');
  });

  fixture('자기 입찰에는 도전 불가 / 입찰 없이 도전 불가', () => {
    const g = makeGame(3, false, [[1, 2, 3, 4, 5], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5]]);
    assert(!g.challenge(0), '입찰이 없으면 도전할 수 없음');
    assert(g.placeBid(0, 2, 3), 'P0 입찰');
    assert(!g.placeBid(0, 3, 3), '차례가 아니면 입찰 불가');
    assert(!g.challenge(0), '자기 입찰엔 도전할 수 없음');
  });

  fixture('탈락 후 시작은 왼쪽 다음 생존자', () => {
    const g = makeGame(3, false, [[2, 2], [3], [4, 4]]);
    g.players[1].diceCount = 1;
    assert(g.placeBid(0, 1, 6), 'P0 1×6');
    assert(g.placeBid(1, 2, 6), 'P1 2×6 (실제 0개)');
    assert(g.challenge(2), 'P2 도전');
    assert(g.players[1].diceCount === 0, 'P1 탈락');
    assert(g.lastReveal.eliminatedId === 1 && g.lastReveal.starterId === 2, '탈락자 다음 생존자(P2)가 시작');
    g.continueRound();
    assert(g.activePlayerIndex === 2, 'P2가 라운드를 시작');
    assert(g.nextAliveIndexAfter(0) === 2, '탈락자는 차례에서 건너뜀');
  });

  fixture('우승: 마지막 1명이 남으면 게임 종료', () => {
    const g = makeGame(2, false, [[2], [5, 5]]);
    assert(g.placeBid(0, 1, 6), 'P0 1×6');
    assert(g.challenge(1), 'P1 도전');
    assert(g.players[0].diceCount === 0, 'P0 탈락');
    g.continueRound();
    assert(g.state === 'GAME_OVER' && g.isGameOver, '게임 종료');
    const r = g.getFinalRanking();
    assert(r[0].player.id === 1 && r[1].player.id === 0, '우승 P1, 2위 P0');
  });

  fixture('정확히(Calza): 적중 시 회복(최대 5), 실패 시 1개 잃음, 조건 확인', () => {
    const off = makeGame(2, false, [[2, 2, 3, 4, 5], [1, 1, 1, 6, 6]]);
    assert(off.placeBid(0, 2, 2) && !off.canCalza(1) && !off.callCalza(1), '옵션이 꺼져 있으면 Calza 불가');

    const hit = makeGame(2, true, [[2, 2, 3, 4, 5], [3, 3, 6, 6]]);
    hit.players[1].diceCount = 4;
    assert(hit.placeBid(0, 3, 2), 'P0 3×2');
    // 실제 2는 2,2 두 개 + 1이 없으므로 2개 → 3×2는 거짓. 정확히 맞추려면 수량 2
    const hit2 = makeGame(2, true, [[2, 2, 3, 4, 5], [3, 3, 6, 6]]);
    hit2.players[1].diceCount = 4;
    assert(hit2.placeBid(0, 2, 2), 'P0 2×2');
    assert(hit2.canCalza(1), 'P1은 Calza 가능');
    assert(hit2.callCalza(1), 'P1 Calza');
    assert(hit2.lastReveal.success === true, '정확히 2개 → 적중');
    assert(hit2.players[1].diceCount === 5, '적중하면 주사위 1개 회복');
    assert(hit2.players[0].diceCount === 5, '직전 입찰자는 Calza로 잃지 않음');
    assert(hit2.lastReveal.starterId === 1, 'Calza를 부른 사람이 시작');

    const miss = makeGame(2, true, [[2, 2, 3, 4, 5], [3, 3, 6, 6]]);
    miss.players[1].diceCount = 4;
    assert(miss.placeBid(0, 1, 2) && miss.callCalza(1), '실패 Calza');
    assert(miss.lastReveal.success === false && miss.players[1].diceCount === 3, '빗나가면 1개 잃음');

    const full = makeGame(2, true, [[2, 2, 3, 4, 5], [2, 3, 4, 5, 6]]);
    assert(full.placeBid(0, 3, 2) && full.callCalza(1), 'P1 Calza');
    assert(full.lastReveal.success === true && full.players[1].diceCount === 5, '이미 5개면 회복되지 않음(최대 5)');

    const few = makeGame(2, true, [[2, 2], [3, 3]]);
    few.players[0].diceCount = 2; few.players[1].diceCount = 2;
    assert(few.placeBid(0, 2, 2) && !few.canCalza(1), '전체 주사위가 처음의 절반 이하이면 Calza 불가');
  });
}

const t0 = Date.now();
const env = createSandbox();
runFixtures(env);

const PERSONALITIES = ['calculator', 'bluffer', 'cautious', 'hunter'];
const stats = {};
PERSONALITIES.forEach(p => { stats[p] = { games: 0, wins: 0, totalRank: 0 }; });
let failures = 0;
let illegalActions = 0;
let totalRounds = 0;
let calzaGames = 0;
const TOTAL_GAMES = 1000;

const realChoose = env.sandbox.ldAI.chooseAction.bind(env.sandbox.ldAI);
let currentGame = null;
env.sandbox.ldAI.chooseAction = (game, player) => {
  const action = realChoose(game, player);
  let legal = false;
  if (action && action.type === 'BID') legal = game.isValidBidFor(player.id, action.quantity, action.face);
  else if (action && action.type === 'CHALLENGE') legal = game.canChallenge(player.id);
  else if (action && action.type === 'CALZA') legal = game.canCalza(player.id);
  if (!legal) illegalActions++;
  return action;
};

for (let i = 0; i < TOTAL_GAMES; i++) {
  const seed = 30000 + i;
  env.setSeed(seed);
  const nPlayers = [2, 3, 4, 5][i % 4];
  const useCalza = i % 2 === 1;
  if (useCalza) calzaGames++;
  const seats = [];
  for (let s = 0; s < nPlayers; s++) {
    const pers = PERSONALITIES[(i + s) % PERSONALITIES.length];
    seats.push({ name: `AI_${pers}_${s}`, isHuman: false, personality: pers });
    stats[pers].games++;
  }

  try {
    const g = new env.sandbox.LiarsDiceGame();
    currentGame = g;
    let maxTotal = nPlayers * 5;
    const origReveal = env.sandbox.onLDReveal;
    env.sandbox.onLDReveal = (rev, game) => {
      const total = game.getTotalDice();
      if (total > maxTotal) throw new Error(`Total dice grew above initial (${total} > ${maxTotal})`);
      for (const p of game.players) {
        if (p.diceCount < 0 || p.diceCount > 5) throw new Error(`Dice count out of range for ${p.name}: ${p.diceCount}`);
      }
    };
    env.sandbox.onLDRoundStart = (game) => {
      for (const p of game.players) {
        if (p.dice.length !== p.diceCount) throw new Error(`Round start dice mismatch for ${p.name}`);
        if (p.dice.some(d => d < 1 || d > 6)) throw new Error('Die face out of range');
      }
    };
    g.startNewGame({ seats, useCalza });
    env.drainTimers(40000);

    if (g.state !== 'GAME_OVER' || !g.isGameOver) throw new Error(`Game did not terminate (state=${g.state}, round=${g.round})`);
    const alive = g.getAlivePlayers();
    if (alive.length !== 1) throw new Error(`Expected exactly 1 survivor, got ${alive.length}`);
    if (g.eliminationOrder.length !== nPlayers - 1) throw new Error('Elimination count mismatch');
    if (g.round > 600) throw new Error(`Game too long (${g.round} rounds)`);
    totalRounds += g.round;

    const ranking = g.getFinalRanking();
    ranking.forEach(r => { stats[r.player.personality].totalRank += r.rank / nPlayers; });
    stats[ranking[0].player.personality].wins++;
  } catch (err) {
    failures++;
    console.error(`❌ Seed ${seed} (${nPlayers}P) failed:`, err.message);
    if (failures >= 5) break;
  }
}

if (illegalActions > 0) {
  failures++;
  console.error(`❌ AI가 불법 행동을 ${illegalActions}번 시도했습니다.`);
}

const elapsed = Date.now() - t0;
console.log('================================================================');
console.log("🎲 BoardGame (#03 라이어스 다이스) 1,000판 헤드리스 Eval 리포트");
console.log('================================================================');
console.log(`• 규칙 픽스처     : ${FIXTURE_NAMES.length}/${FIXTURE_NAMES.length} PASS`);
FIXTURE_NAMES.forEach(n => console.log(`    - ${n}`));
console.log(`• 총 실행 판수    : ${TOTAL_GAMES}판 (2~5인 순환, 정확히 규칙 ${calzaGames}판 포함)`);
console.log(`• 평균 라운드 수  : ${(totalRounds / TOTAL_GAMES).toFixed(1)}`);
console.log(`• AI 불법 행동    : ${illegalActions}건`);
console.log(`• 소요 시간       : ${elapsed} ms`);
console.log(`• 불변식 실패 건수: ${failures}건 → ${failures === 0 ? '✅ PASS' : '❌ FAIL'}`);
console.table(
  PERSONALITIES.map(k => ({
    성향: k,
    판수: stats[k].games,
    우승: stats[k].wins,
    '승률(%)': Number(((stats[k].wins / Math.max(1, stats[k].games)) * 100).toFixed(1)),
    '평균 순위(0=1위, 1=꼴찌)': Number((stats[k].totalRank / Math.max(1, stats[k].games)).toFixed(2)),
  }))
);

if (failures > 0) process.exit(1);
