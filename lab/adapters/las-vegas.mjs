// 어댑터 #01 라스베가스 — docs/spec/othello-ai-lab-spec.md §4 계약.
// 기존 tests/sim-eval.mjs와 같은 방식(vm 샌드박스 + 큐 타이머 + 시드 Math.random)으로 엔진·AI를 로드한다.
// 기존 js/ai.js · js/lasvegas.js 는 수정하지 않는다.
//
// 결정(decision) 정의: AI가 굴린 주사위에서 "어느 눈을 가져갈지" 고르는 호출(chooseBestNumber) 1회 = 1결정.
//   게임 전체에서 1부터 순서대로 번호를 매긴다(좌석 무관, 선택지가 하나뿐인 호출도 센다).
//   pivot: 해당 좌석의 결정 중 전체 번호가 atDecision 이상인 것부터 toPersona로 전환한다.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAX_DECISIONS = 2000; // 정상 판은 ≤ 4라운드×(8+중립)×인원 ≈ 200. 초과 시 예외.

// ── 시드 PRNG (mulberry32) — tests/sim-eval.mjs와 동일 ──
let prngState = 1;
function setSeed(seed) { prngState = (seed >>> 0) || 1; }
function nextRandom() {
  prngState = (prngState + 0x6d2b79f5) | 0;
  let t = Math.imul(prngState ^ (prngState >>> 15), 1 | prngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

let timerQueue = [];
let nextTimerId = 1;
const fakeSetTimeout = (fn) => { const id = nextTimerId++; timerQueue.push({ id, fn, cancelled: false }); return id; };
const fakeClearTimeout = (id) => { for (const it of timerQueue) if (it.id === id) it.cancelled = true; };
function drainQueue(maxEvents) {
  let processed = 0;
  while (timerQueue.length > 0) {
    if (processed >= maxEvents) return { hung: true, processed };
    const item = timerQueue.shift();
    if (!item.cancelled) { processed++; item.fn(); }
  }
  return { hung: false, processed };
}

const seededMath = Object.create(Math);
seededMath.random = () => nextRandom();
class FastDate { toLocaleTimeString() { return '00:00:00'; } }
const sandbox = {
  console, Date: FastDate, Math: seededMath,
  setTimeout: fakeSetTimeout, clearTimeout: fakeClearTimeout,
  gameSpeed: 'fast', sound: null,
};
sandbox.window = sandbox;
const context = vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'ai.js'), 'utf8'), context, { filename: 'js/ai.js' });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'lasvegas.js'), 'utf8'), context, { filename: 'js/lasvegas.js' });
const { LasVegasGame } = sandbox.window;
const realAI = sandbox.window.aiEngine;

const PERSONAS = ['aggressive', 'greedy', 'tactical', 'balanced'];
const RANDOM = 'random';

// 현재 판의 상태(어댑터 모듈 안에서 동기적으로만 사용)
let run = null;

// 엔진이 호출하는 aiEngine을 감싸서: 결정 번호 매기기 · 피벗 · random 기준선 · 성향 호출 로그
sandbox.window.aiEngine = {
  chooseBestNumber(game, player, roll) {
    if (!run) return realAI.chooseBestNumber(game, player, roll);
    run.decisions++;
    if (run.decisions > MAX_DECISIONS) throw new Error(`las-vegas: 결정 수 상한(${MAX_DECISIONS}) 초과`);
    const d = run.decisions;
    let persona = run.seatPersonas[player.id];
    if (run.pivot && run.pivot.seat === player.id && d >= run.pivot.atDecision) persona = run.pivot.toPersona;
    if (run.trace) run.trace.push({ d, seat: player.id, persona });
    if (persona === RANDOM) {
      // 합법 행동 = 굴림에 나온 눈 중 하나. 균등 무작위.
      const numbers = Object.keys(game.getRollGroups(roll)).map(Number);
      return numbers[Math.floor(nextRandom() * numbers.length)];
    }
    player.personality = persona; // 기존 AI는 player.personality를 읽는다
    return realAI.chooseBestNumber(game, player, roll);
  },
};

export default {
  id: 'las-vegas',
  name: '라스베가스',
  seats: [2, 3, 4, 5],
  defaultSeats: 4,
  personas: PERSONAS,
  randomPersona: RANDOM,
  async runGame({ seed, seatPersonas, pivot, trace = false }) {
    if (!Array.isArray(seatPersonas) || seatPersonas.length < 2 || seatPersonas.length > 5) {
      throw new Error('las-vegas: seatPersonas는 2~5개여야 한다');
    }
    for (const p of [...seatPersonas, ...(pivot ? [pivot.toPersona] : [])]) {
      if (p !== RANDOM && !PERSONAS.includes(p)) throw new Error(`las-vegas: 알 수 없는 성향 ${p}`);
    }
    setSeed(seed);
    timerQueue = []; nextTimerId = 1;
    run = { decisions: 0, seatPersonas: [...seatPersonas], pivot: pivot || null, trace: trace ? [] : null };
    try {
      const game = new LasVegasGame();
      const seats = seatPersonas.map((personality, i) => ({ name: `AI_${i + 1}`, isHuman: false, personality: personality === RANDOM ? 'balanced' : personality }));
      game.startNewGame({ seats, useNeutralDice: true });
      const { hung, processed } = drainQueue(5000);
      if (hung) throw new Error(`las-vegas: 타이머 큐 ${processed}회 초과(무한 루프 의심)`);
      if (game.state !== 'GAME_OVER' || !game.isGameOver) throw new Error(`las-vegas: 게임이 끝나지 않음 (state=${game.state})`);
      // 우승: 상금(cash) 최다, 동률이면 지폐 수 — 둘 다 같으면 공동 승자(sim-eval과 같은 판정)
      const ranking = game.getFinalRanking();
      const top = ranking[0];
      const winners = game.players
        .filter((p) => p.cash === top.cash && p.billsWon.length === top.billsWon.length)
        .map((p) => p.id);
      const out = { winners, scores: game.players.map((p) => p.cash), decisions: run.decisions };
      if (trace) out.trace = run.trace;
      return out;
    } finally {
      run = null;
    }
  },
};
