// 어댑터 #02 하이소사이어티 — docs/spec/othello-ai-lab-spec.md §4 계약.
// tests/hs-sim-eval.mjs와 같은 방식(vm 샌드박스 + 큐 타이머 + mulberry32 시드)으로 엔진·AI를 로드한다.
// 기존 high-society/js/*.js 는 수정하지 않는다.
//
// 결정(decision) 정의: 경매 중 AI 좌석이 행동(입찰 또는 패스)을 고르는 호출(hsAI.chooseAction) 1회 = 1결정.
//   게임 전체에서 1부터 순서대로 번호를 매긴다(좌석 무관).
//   pivot: 해당 좌석의 결정 중 전체 번호가 atDecision 이상인 것부터 toPersona로 전환한다.
// scores: 최종 점수(finalScore). 꼴찌 현금 탈락자(castOut)는 승자가 될 수 없지만 점수는 그대로 기록한다.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAX_DECISIONS = 3000; // 정상 판은 카드 ≤ 16장 × 입찰 몇 번 ≈ 수백. 초과 시 예외.

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let rng = mulberry32(1);
const timerQueue = [];
let nextId = 1;
const activeIds = new Set();
const sb = {
  console, Math: Object.create(Math), Date,
  setTimeout(fn) { const id = nextId++; activeIds.add(id); timerQueue.push({ id, fn }); return id; },
  clearTimeout(id) { activeIds.delete(id); },
  gameSpeed: 'fast',
};
sb.Math.random = () => rng();
sb.window = sb;
vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'high-society', 'js', 'ai.js'), 'utf8'), sb, { filename: 'ai.js' });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'high-society', 'js', 'engine.js'), 'utf8'), sb, { filename: 'engine.js' });
const realAI = sb.hsAI;

function drainTimers(maxEvents) {
  let steps = 0;
  while (timerQueue.length > 0) {
    if (++steps > maxEvents) throw new Error(`high-society: 타이머 큐 ${maxEvents}회 초과(무한 루프 의심)`);
    const item = timerQueue.shift();
    if (activeIds.has(item.id)) { activeIds.delete(item.id); item.fn(); }
  }
}

const PERSONAS = ['showoff', 'survivor', 'bluffer', 'calculator'];
const RANDOM = 'random';

// 합법 행동 전체(패스 + 현재 최고가를 넘는 모든 손패 부분집합 입찰) 중 균등 무작위 1개
function randomAction(game, player) {
  const committed = game.getCommittedBid(player);
  const actions = [{ type: 'PASS' }];
  const n = player.hand.length;
  for (let mask = 1; mask < (1 << n); mask++) {
    let add = 0;
    const cards = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) { add += player.hand[i]; cards.push(player.hand[i]); }
    if (committed + add > game.highestBid) actions.push({ type: 'BID', cards });
  }
  return actions[Math.floor(rng() * actions.length)];
}

let run = null;

sb.hsAI = {
  chooseAction(game, player) {
    if (!run) return realAI.chooseAction(game, player);
    run.decisions++;
    if (run.decisions > MAX_DECISIONS) throw new Error(`high-society: 결정 수 상한(${MAX_DECISIONS}) 초과`);
    const d = run.decisions;
    let persona = run.seatPersonas[player.id];
    if (run.pivot && run.pivot.seat === player.id && d >= run.pivot.atDecision) persona = run.pivot.toPersona;
    if (run.trace) run.trace.push({ d, seat: player.id, persona });
    if (persona === RANDOM) return randomAction(game, player);
    player.personality = persona; // 기존 AI는 player.personality를 읽는다
    return realAI.chooseAction(game, player);
  },
};

export default {
  id: 'high-society',
  name: '하이소사이어티',
  seats: [3, 4, 5],
  defaultSeats: 4,
  personas: PERSONAS,
  randomPersona: RANDOM,
  async runGame({ seed, seatPersonas, pivot, trace = false }) {
    if (!Array.isArray(seatPersonas) || seatPersonas.length < 3 || seatPersonas.length > 5) {
      throw new Error('high-society: seatPersonas는 3~5개여야 한다');
    }
    for (const p of [...seatPersonas, ...(pivot ? [pivot.toPersona] : [])]) {
      if (p !== RANDOM && !PERSONAS.includes(p)) throw new Error(`high-society: 알 수 없는 성향 ${p}`);
    }
    rng = mulberry32(seed);
    timerQueue.length = 0; activeIds.clear();
    run = { decisions: 0, seatPersonas: [...seatPersonas], pivot: pivot || null, trace: trace ? [] : null };
    try {
      const game = new sb.HighSocietyGame();
      const seats = seatPersonas.map((p, i) => ({ name: `AI_${i + 1}`, isHuman: false, personality: p === RANDOM ? 'survivor' : p }));
      game.startNewGame({ seats });
      drainTimers(20000);
      if (game.state !== 'GAME_OVER' || !game.isGameOver) throw new Error(`high-society: 게임이 끝나지 않음 (state=${game.state})`);
      const ranking = game.getFinalRanking();
      const key = (r) => `${r.castOut}|${r.scoreData.finalScore}|${r.remainingCash}|${r.maxLuxuryValue}`;
      const topKey = key(ranking[0]);
      const winners = ranking.filter((r) => key(r) === topKey).map((r) => r.player.id).sort((a, b) => a - b);
      const scores = game.players.map((p) => ranking.find((r) => r.player.id === p.id).scoreData.finalScore);
      const out = { winners, scores, decisions: run.decisions };
      if (trace) out.trace = run.trace;
      return out;
    } finally {
      run = null;
    }
  },
};
