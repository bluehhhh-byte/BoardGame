// 어댑터 #03 라이어스다이스 — docs/spec/othello-ai-lab-spec.md §4 계약.
// tests/ld-sim-eval.mjs와 같은 방식(vm 샌드박스 + 큐 타이머 + mulberry32 시드)으로 엔진·AI를 로드한다.
// 기존 liars-dice/js/*.js 는 수정하지 않는다.
//
// 결정(decision) 정의: 입찰 단계에서 AI 좌석이 행동(입찰/도전/정확히)을 고르는 호출(ldAI.chooseAction) 1회 = 1결정.
//   게임 전체에서 1부터 순서대로 번호를 매긴다(좌석 무관, 라운드가 바뀌어도 이어서 센다).
//   pivot: 해당 좌석의 결정 중 전체 번호가 atDecision 이상인 것부터 toPersona로 전환한다.
// 규칙 옵션: 정확히(Calza)는 끈 표준 규칙으로 돌린다.
// scores: 남은 주사위 수. 승자는 마지막 생존자 1명.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAX_DECISIONS = 5000; // 정상 판은 수십~수백. 초과 시 예외.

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
vm.runInContext(fs.readFileSync(path.join(ROOT, 'liars-dice', 'js', 'ai.js'), 'utf8'), sb, { filename: 'ai.js' });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'liars-dice', 'js', 'engine.js'), 'utf8'), sb, { filename: 'engine.js' });
const realAI = sb.ldAI;

function drainTimers(maxEvents) {
  let steps = 0;
  while (timerQueue.length > 0) {
    if (++steps > maxEvents) throw new Error(`liars-dice: 타이머 큐 ${maxEvents}회 초과(무한 루프 의심)`);
    const item = timerQueue.shift();
    if (activeIds.has(item.id)) { activeIds.delete(item.id); item.fn(); }
  }
}

const PERSONAS = ['calculator', 'bluffer', 'cautious', 'hunter'];
const RANDOM = 'random';

// 합법 행동(합법 입찰 전부 + 도전 + 정확히) 중 균등 무작위 1개
function randomAction(game, player) {
  const actions = game.listValidBids(player.id).map((b) => ({ type: 'BID', quantity: b.quantity, face: b.face }));
  if (game.canChallenge(player.id)) actions.push({ type: 'CHALLENGE' });
  if (game.canCalza(player.id)) actions.push({ type: 'CALZA' });
  return actions[Math.floor(rng() * actions.length)];
}

let run = null;

sb.ldAI = {
  chooseAction(game, player) {
    if (!run) return realAI.chooseAction(game, player);
    run.decisions++;
    if (run.decisions > MAX_DECISIONS) throw new Error(`liars-dice: 결정 수 상한(${MAX_DECISIONS}) 초과`);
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
  id: 'liars-dice',
  name: '라이어스 다이스',
  seats: [2, 3, 4, 5],
  defaultSeats: 4,
  personas: PERSONAS,
  randomPersona: RANDOM,
  async runGame({ seed, seatPersonas, pivot, trace = false }) {
    if (!Array.isArray(seatPersonas) || seatPersonas.length < 2 || seatPersonas.length > 5) {
      throw new Error('liars-dice: seatPersonas는 2~5개여야 한다');
    }
    for (const p of [...seatPersonas, ...(pivot ? [pivot.toPersona] : [])]) {
      if (p !== RANDOM && !PERSONAS.includes(p)) throw new Error(`liars-dice: 알 수 없는 성향 ${p}`);
    }
    rng = mulberry32(seed);
    timerQueue.length = 0; activeIds.clear();
    run = { decisions: 0, seatPersonas: [...seatPersonas], pivot: pivot || null, trace: trace ? [] : null };
    try {
      const game = new sb.LiarsDiceGame();
      const seats = seatPersonas.map((p, i) => ({ name: `AI_${i + 1}`, isHuman: false, personality: p === RANDOM ? 'calculator' : p }));
      game.startNewGame({ seats, useCalza: false });
      drainTimers(100000);
      if (game.state !== 'GAME_OVER' || !game.isGameOver) throw new Error(`liars-dice: 게임이 끝나지 않음 (state=${game.state})`);
      const alive = game.getAlivePlayers();
      if (alive.length !== 1) throw new Error(`liars-dice: 생존자 ${alive.length}명 (1명이어야 함)`);
      const out = { winners: [alive[0].id], scores: game.players.map((p) => p.diceCount), decisions: run.decisions };
      if (trace) out.trace = run.trace;
      return out;
    } finally {
      run = null;
    }
  },
};
