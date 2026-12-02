// 카르카손(#07) AI Lab 어댑터 — spec §4 계약.
// 엔진·AI는 수정하지 않고 tests/cr-sim-eval.mjs 의 진행 방식(타일 배치 → 미플 배치)을 재사용한다.
import pkg from '../../carcassonne/js/engine.js';
import aiPkg from '../../carcassonne/js/ai.js';
const { CarcassonneEngine } = pkg;
const { CarcassonneAI } = aiPkg;

const MAX_DECISIONS = 600;  // 정상 판은 타일 71장 x 2 = 약 142 결정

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
  id: 'carcassonne',
  name: '카르카손',
  seats: [2, 3, 4, 5],
  defaultSeats: 4,
  personas: ['builder', 'monk_rusher', 'road_master', 'balanced'],
  randomPersona: 'random',

  /**
   * 결정(decision) 정의: 게임 전체에서 순서대로 센다(0부터).
   *   - 타일 배치(위치·회전) 선택 1회 = 결정 1
   *   - 미플 배치(자리 또는 건너뛰기) 선택 1회 = 결정 1 (place_meeple 단계가 열릴 때만)
   * pivot: 전체 결정 번호 d >= atDecision 인 결정부터, pivot.seat 의 결정에만 toPersona 를 적용한다.
   * random 기준선: 엔진의 getLegalPlacements 중 균등 무작위, 미플은 getMeepleOptions + "놓지 않음" 중 균등 무작위
   * (엔진이 합법 행동을 직접 열거하므로 기존 AI 후보 생성기를 쓰지 않는다).
   * winners: 최고 점수 좌석 전원(공동 승자 포함).
   */
  async runGame({ seed, seatPersonas, pivot }) {
    const n = seatPersonas.length;
    const rng = mulberry32((seed >>> 0) ^ 0xc2b2ae35);
    const engine = new CarcassonneEngine({ seed: (seed >>> 0) || 1, numPlayers: n });
    const ais = {};
    const aiFor = persona => (ais[persona] ||= new CarcassonneAI(persona));

    let decisions = 0;
    const snapshots = [];
    const personaAt = seat => (pivot && seat === pivot.seat && decisions >= pivot.atDecision)
      ? pivot.toPersona : seatPersonas[seat];
    const tick = () => {
      if (++decisions > MAX_DECISIONS) throw new Error(`carcassonne: decision cap ${MAX_DECISIONS} exceeded (seed ${seed})`);
      snapshots.push(engine.players.map(p => p.score));
    };

    while (engine.phase !== 'game_over') {
      const cur = engine.currentPlayer;
      const persona = personaAt(cur);
      if (engine.phase === 'place_tile') {
        let spot;
        if (persona === 'random') {
          const all = engine.getLegalPlacements(engine.currentTile);
          spot = all.length ? all[Math.floor(rng() * all.length)] : null;
        } else {
          spot = aiFor(persona).chooseTilePlacement(engine, cur);
        }
        tick();
        if (spot) {
          const res = engine.placeTile(spot.x, spot.y, spot.rotation);
          if (!res.success) throw new Error(`carcassonne: illegal tile placement (seed ${seed}): ${res.reason}`);
        } else {
          engine.drawNextTile();
        }
      } else if (engine.phase === 'place_meeple') {
        const { x, y } = engine.lastPlacedPos;
        let choice;
        if (persona === 'random') {
          const opts = engine.players[cur].meeples > 0 ? engine.getMeepleOptions(x, y) : [];
          const k = Math.floor(rng() * (opts.length + 1));
          choice = k < opts.length ? { role: opts[k].role, featureIndex: opts[k].featureIndex } : null;
        } else {
          choice = aiFor(persona).chooseMeeplePlacement(engine, cur, x, y);
        }
        tick();
        const res = choice ? engine.placeMeeple(choice.role, choice.featureIndex) : engine.placeMeeple(null);
        if (!res.success) throw new Error(`carcassonne: illegal meeple placement (seed ${seed}): ${res.reason}`);
      } else {
        throw new Error(`carcassonne: unexpected phase ${engine.phase}`);
      }
    }

    const scores = engine.players.map(p => p.score);
    const top = Math.max(...scores);
    const winners = scores.map((s, i) => (s === top ? i : -1)).filter(i => i >= 0);
    const half = snapshots.length ? snapshots[Math.max(0, Math.floor(snapshots.length / 2) - 1)] : scores;
    const midRank = half.map(v => half.filter(o => o > v).length);
    return { winners, scores, decisions, midRank };
  }
};
