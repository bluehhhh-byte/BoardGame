// 티츄(#06) AI Lab 어댑터 — spec §4 계약. 4인 2:2 팀전(팀 0 = 좌석 0·2, 팀 1 = 좌석 1·3).
// 엔진·AI는 수정하지 않고 tests/tc-sim-eval.mjs 의 라운드 진행 방식을 재사용하되,
// 한 "판"은 목표 점수(1000)까지의 전체 매치(여러 라운드)로 돌린다(다음 라운드: resetRoundState + startRound, ui.js 와 동일).
import pkg from '../../tichu/js/engine.js';
import aiPkg from '../../tichu/js/ai.js';
const { TichuEngine, SPECIALS } = pkg;
const { TichuAI } = aiPkg;

const MAX_DECISIONS = 20000;  // 한 매치 전체 결정 수 상한
const MAX_ROUNDS = 60;        // 매치 라운드 상한
const MAX_TURNS_PER_ROUND = 400;
const TARGET_SCORE = 1000;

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
  id: 'tichu',
  name: '티츄',
  seats: [4],
  defaultSeats: 4,
  personas: ['tactician', 'bomber', 'controller', 'balanced'],
  randomPersona: 'random',
  randomNote: 'random은 티츄(그랜드/스몰) 선언을 하지 않는다(선언 벌점으로 매치가 끝나지 않기 때문). randomRel은 "무작위 행동"이 아니라 "선언 안 하는 무작위" 대비다.',

  /**
   * 결정(decision) 정의: 매치 전체(모든 라운드)에서 순서대로 센다(0부터). 각 좌석의 다음 선택이 1회씩이다.
   *   - 그랜드 티츄 선언 여부(좌석당 라운드당 1)
   *   - 스몰 티츄 선언 여부(좌석당 라운드당 1)
   *   - 카드 교환 3장 선택(좌석당 라운드당 1)
   *   - 플레이 턴의 낼 카드/패스 선택(턴마다 1)
   * pivot: 전체 결정 번호 d >= atDecision 인 결정부터, pivot.seat 의 결정에만 toPersona 를 적용한다.
   * 성향은 좌석별로 주입한다(좌석마다 TichuAI 인스턴스). 같은 팀 두 좌석이 다른 성향일 수 있다.
   *
   * random 기준선(예외 사항): 엔진 합법 행동 열거 대신 AI 의 후보 생성 함수(findCandidatePlays)를 재사용해
   * 후보(+선이 아니면 패스)를 균등 무작위로 고른다. 소원 제약은 후보 생성기가 이미 반영한다.
   * 티츄(그랜드/스몰) 선언은 하지 않는다 — 균등 동전(50%)으로 선언하면 선언 실패 벌점(-100/-200)이 쌓여
   * random 만 앉은 매치가 목표 점수에 닿지 않아 끝나지 않기 때문이다. 카드 교환은 무작위 서로 다른 3장.
   *
   * winners: 이긴 팀의 두 좌석(동점이면 4좌석 모두). scores: 좌석별로 소속 팀의 누적 점수.
   */
  async runGame({ seed, seatPersonas, pivot }) {
    if (seatPersonas.length !== 4) throw new Error('tichu: 4 seats required');
    const rng = mulberry32((seed >>> 0) ^ 0x51ed270b);
    const engine = new TichuEngine({ seed: (seed >>> 0) || 1, targetScore: TARGET_SCORE });
    const ais = {};
    const aiFor = persona => (ais[persona] ||= new TichuAI(persona));

    let decisions = 0;
    const snapshots = [];
    const personaAt = seat => (pivot && seat === pivot.seat && decisions >= pivot.atDecision)
      ? pivot.toPersona : seatPersonas[seat];
    const tick = () => {
      if (++decisions > MAX_DECISIONS) throw new Error(`tichu: decision cap ${MAX_DECISIONS} exceeded (seed ${seed})`);
      snapshots.push([engine.teamScores[0], engine.teamScores[1]]);
    };

    for (let round = 0; ; round++) {
      if (round >= MAX_ROUNDS) throw new Error(`tichu: round cap exceeded (seed ${seed})`);
      if (round > 0) engine.resetRoundState();
      engine.startRound();

      for (let i = 0; i < 4; i++) {
        const p = personaAt(i);
        const call = p === 'random' ? false : aiFor(p).decideGrandTichu(engine.hands[i]);
        tick();
        engine.callGrandTichu(i, call);
      }
      engine.dealRemainingCards();

      for (let i = 0; i < 4; i++) {
        const p = personaAt(i);
        let call;
        if (p === 'random') call = false;
        else call = aiFor(p).decideSmallTichu(engine.hands[i], engine.grandTichuCalls[(i + 2) % 4]);
        tick();
        if (call) engine.callSmallTichu(i);
      }

      for (let i = 0; i < 4; i++) {
        const p = personaAt(i);
        let passObj;
        if (p === 'random') {
          const ids = engine.hands[i].map(c => c.id);
          for (let k = ids.length - 1; k > 0; k--) { const j = Math.floor(rng() * (k + 1)); [ids[k], ids[j]] = [ids[j], ids[k]]; }
          passObj = { toLeft: ids[0], toPartner: ids[1], toRight: ids[2] };
        } else {
          passObj = aiFor(p).choosePassCards(engine.hands[i]);
        }
        tick();
        if (!engine.setPassCards(i, passObj)) throw new Error(`tichu: invalid pass cards seat ${i} (seed ${seed})`);
      }

      let turns = MAX_TURNS_PER_ROUND;
      while (engine.phase === 'play') {
        if (turns-- <= 0) throw new Error(`tichu: turn cap exceeded in round ${round} (seed ${seed})`);
        const cur = engine.currentPlayer;
        const p = personaAt(cur);
        let action;
        if (p === 'random') {
          const cands = aiFor('balanced').findCandidatePlays(engine.hands[cur], engine.topCombo, engine.activeWish, engine.wishFulfilled);
          // 선이 아니고, 소원 카드를 낼 수 있는 상황이 아니면 패스도 선택지(엔진이 같은 조건으로 패스를 거부한다)
          const mustPlayWish = engine.playerHasWishRank(cur) && engine.findLegalPlaysContainingRank(cur, engine.activeWish).length > 0;
          const canPass = engine.topCombo !== null && !mustPlayWish;
          const options = cands.length + (canPass ? 1 : 0);
          if (options === 0) throw new Error(`tichu: no legal action seat ${cur} (seed ${seed}) top=${JSON.stringify(engine.topCombo && [engine.topCombo.type, engine.topCombo.rank])} wish=${engine.activeWish}/${engine.wishFulfilled} hand=${engine.hands[cur].map(c => c.special || c.rank).join(",")} mustWish=${mustPlayWish}`);
          const k = Math.floor(rng() * options);
          if (k >= cands.length) action = { cardIds: [], wishRank: null };
          else {
            const cand = cands[k];
            let wishRank = null;
            if (cand.cards.some(c => c.special === SPECIALS.MAHJONG)) wishRank = 2 + Math.floor(rng() * 13);
            action = { cardIds: cand.cards.map(c => c.id), wishRank };
          }
        } else {
          action = aiFor(p).chooseAction(engine, cur);
        }
        tick();
        let res = engine.play(cur, action.cardIds, action.wishRank);
        if (!res.success) {
          // tc-sim-eval 과 같은 폴백: 패스, 선이면 소원 카드 → 개 아닌 카드 → 아무 카드
          if (engine.topCombo !== null) res = engine.play(cur, []);
          else {
            const wishCard = engine.hands[cur].find(c => c.rank === engine.activeWish && c.special === null);
            const playCard = wishCard || engine.hands[cur].find(c => c.special !== SPECIALS.DOG) || engine.hands[cur][0];
            res = engine.play(cur, [playCard.id]);
          }
          if (!res.success) throw new Error(`tichu: engine rejected play and fallback (seed ${seed}): ${res.reason}`);
        }
        // 엔진 엣지 케이스 우회: 개(Dog)를 마지막 카드로 내서 3등으로 탈출하면 play() 의 개 분기가
        // resolveRoundEnd 를 호출하지 않아 phase 가 'play' 로 남는다(일반 분기는 3명 탈출 시 호출). 같은 정산을 여기서 호출한다.
        if (engine.phase === 'play' && engine.finishOrder.length >= 3) engine.resolveRoundEnd();
      }

      if (engine.isMatchOver) break;
    }

    const [t0, t1] = engine.teamScores;
    const winners = t0 > t1 ? [0, 2] : t1 > t0 ? [1, 3] : [0, 1, 2, 3];
    const scores = [t0, t1, t0, t1];
    const half = snapshots[Math.max(0, Math.floor(snapshots.length / 2) - 1)] || [t0, t1];
    const teamRank = [half[0] < half[1] ? 1 : 0, half[1] < half[0] ? 1 : 0];
    const midRank = [teamRank[0], teamRank[1], teamRank[0], teamRank[1]];
    return { winners, scores, decisions, midRank };
  }
};
