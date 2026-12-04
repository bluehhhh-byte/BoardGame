/* 쇼군 AI v2 — 5대 다이묘 고유 전략 페르소나 + 결정론적 큐브 타워/반란 확률 계산기
 * 주의: 외부 Math.random()을 일절 쓰지 않으며, 같은 게임 상태(g.s)에서는 100% 동일한 결정을 내린다. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.ShogunAI = factory(root.ShogunEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  // 가문 색(0~4)별 고유 전략 성향 (노부나가의 야망 스타일 5대 다이묘)
  const PERSONAS = {
    0: { key: 'oda', name: '패권혁신 (오다)', bidMult: 1.25, aggro: 1.25, buildMult: 1.30, riceMargin: 1, minWinProb: 0.52, seaBonus: 0.5 },
    1: { key: 'takeda', name: '풍림화산 (다케다)', bidMult: 1.15, aggro: 1.40, buildMult: 0.90, riceMargin: 1, minWinProb: 0.50, seaBonus: 0.0 },
    2: { key: 'uesugi', name: '의리정예 (우에스기)', bidMult: 1.00, aggro: 1.05, buildMult: 1.05, riceMargin: 1, minWinProb: 0.62, seaBonus: 0.3 },
    3: { key: 'tokugawa', name: '인내내정 (도쿠가와)', bidMult: 0.85, aggro: 0.85, buildMult: 1.35, riceMargin: 2, minWinProb: 0.64, seaBonus: 0.2 },
    4: { key: 'mori', name: '삼시지계 (모리)', bidMult: 0.95, aggro: 1.10, buildMult: 1.15, riceMargin: 1, minWinProb: 0.56, seaBonus: 1.6 }
  };

  function personaOf(g, pid) {
    const p = g.s.players[pid];
    return PERSONAS[p ? p.color : 0] || PERSONAS[0];
  }

  /**
   * 결정론적 큐브 타워 전투 승률 & 예상 생존 병력 계산기
   * 엔진(engine.js fight)의 정확한 큐브 풀(공격 + 방어 + s.tower 잔류 -1/-2/0..4)과 낙하 공식을 그대로 모사한다.
   */
  function simulateTower(towerArr, attWho, attTotal, defWho, defTotal, attBase, defBase, trials) {
    const pool = [];
    for (let i = 0; i < attTotal; i++) pool.push(attWho);
    for (let i = 0; i < defTotal; i++) pool.push(defWho);
    for (let i = 0; i < towerArr.length; i++) pool.push(towerArr[i]);

    const len = pool.length;
    if (len < 2) {
      const w = attTotal > defTotal ? 1 : 0;
      return { winProb: w, expAttLeft: w ? Math.max(1, attBase) : 0, expDefLeft: w ? 0 : Math.max(1, defBase) };
    }

    const N = trials || 140;
    let rng = (0x9e3779b9 ^ (attTotal * 2654435761) ^ (defTotal * 2246822519) ^ (len * 3266489917) ^ ((attWho + 5) * 668265263)) >>> 0;
    const nextU = () => {
      rng = (rng + 0x6D2B79F5) >>> 0;
      let t = Math.imul(rng ^ (rng >>> 15), 1 | rng);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    let attWins = 0, attLeftSum = 0, defLeftSum = 0;
    for (let tr = 0; tr < N; tr++) {
      const arr = pool.slice();
      for (let i = len - 1; i > 0; i--) {
        const j = Math.floor(nextU() * (i + 1));
        const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      }
      let stuck = Math.min(Math.floor(len * 0.12 + nextU() * 0.7), len - 2);
      if (stuck < 0) stuck = 0;
      let oa = 0, od = 0;
      for (let i = stuck; i < len; i++) {
        if (arr[i] === attWho) oa++;
        else if (arr[i] === defWho) od++;
      }
      if (oa > od) {
        attWins++;
        attLeftSum += Math.max(1, attBase - od);
      } else {
        defLeftSum += Math.max(1, defBase - oa);
      }
    }

    return {
      winProb: attWins / N,
      expAttLeft: attWins > 0 ? attLeftSum / attWins : 0,
      expDefLeft: (N - attWins) > 0 ? defLeftSum / (N - attWins) : 0
    };
  }

  function estimateBattleOdds(g, attPid, attCount, defOwner, defCount, trials) {
    const defWho = (defOwner === null || defOwner === undefined || defOwner === -1) ? -1 : defOwner;
    const attBonus = g.hasSpecial(attPid, 'attack') ? 1 : 0;
    const defBonus = (defWho >= 0 && g.hasSpecial(defWho, 'defense')) ? 1 : 0;
    const res = simulateTower(g.s.tower, attPid, attCount + attBonus, defWho, defCount + defBonus, attCount, defCount, trials || 140);
    return {
      winProb: res.winProb,
      expSurv: res.expAttLeft,
      attBonus,
      defBonus
    };
  }

  /**
   * 반란 표지가 있는 영토에서 다시 쌀/세금을 걷을 때 반란 진압(방어 성공) 확률 계산
   */
  function estimateRevoltSurvival(g, pid, provId, trials) {
    const pr = g.s.prov[provId];
    if (!pr || pr.owner !== pid) return { surviveProb: 0, expLeft: 0 };
    const rebels = Math.max(1, E.REBELS + (g.eventMods().revoltDelta || 0));
    const defBonus = g.hasSpecial(pid, 'defense') ? 1 : 0;
    const res = simulateTower(g.s.tower, -2, rebels, pid, pr.armies + defBonus, rebels, pr.armies, trials || 120);
    return {
      surviveProb: 1 - res.winProb,
      rebels,
      expLeft: res.expDefLeft
    };
  }

  function enemyPressure(g, id) {
    const s = g.s, me = s.prov[id].owner;
    let worst = 0;
    for (const e of g.neighbors(id)) {
      const t = s.prov[e.to];
      if (t.owner !== me) worst = Math.max(worst, t.armies);
    }
    return worst;
  }

  function isBorder(g, id) { return enemyPressure(g, id) > 0; }

  function bestAttackScoreFrom(g, pid, id, persona) {
    const s = g.s, here = s.prov[id];
    if (here.armies < 2) return null;
    const send = here.armies - 1;
    let bestEv = -1e9;
    for (const e of g.neighbors(id)) {
      const t = s.prov[e.to];
      if (t.owner === pid) continue;
      const odds = estimateBattleOdds(g, pid, send, t.owner, t.armies, 60);
      if (odds.winProb < persona.minWinProb) continue;
      const val = 3.5 + g.yields(e.to).rice + g.yields(e.to).tax + g.buildingCount(t) * 2.4 + (e.sea ? persona.seaBonus : 0);
      const ev = (odds.winProb * val - (1 - odds.winProb) * send * 1.2) * persona.aggro;
      if (ev > bestEv) bestEv = ev;
    }
    return bestEv > 0 ? bestEv : null;
  }

  function plan(g, pid) {
    const s = g.s, pl = s.players[pid];
    const persona = personaOf(g, pid);
    const mine = g.owned(pid).map(p => p.id);
    const used = new Set();
    const slots = {};
    E.ACTIONS.forEach(a => { slots[a] = null; });

    const rawBid = Math.round((Math.floor(pl.gold / 5.5) + ((pid + s.round) % 2)) * persona.bidMult);
    const bid = Math.min(pl.gold, Math.max(0, Math.min(5, rawBid)));
    let budget = pl.gold - bid;
    const needRice = mine.length + persona.riceMargin;

    const pick = (action, score) => {
      let best = null, bs = -1e9;
      for (const id of mine) {
        if (used.has(id)) continue;
        const v = score(id);
        if (v === null) continue;
        if (v > bs || (v === bs && id < best)) { bs = v; best = id; }
      }
      if (best !== null) { used.add(best); slots[action] = best; }
      return best;
    };

    const revoltPenalty = id => {
      if (!s.prov[id].revolt) return 0;
      const sv = estimateRevoltSurvival(g, pid, id, 50);
      return sv.surviveProb >= 0.78 ? -1.5 : -6.5;
    };
    const armies = id => s.prov[id].armies;

    // 1. 겨울 군량 확보
    if (pl.rice < needRice) {
      pick('rice', id => {
        if (s.prov[id].revolt && pl.rice >= mine.length) return null;
        return g.yields(id).rice * 2.3 + revoltPenalty(id);
      });
    }

    // 2. 군자금 징수
    pick('tax', id => {
      if (s.prov[id].revolt && pl.gold >= 5) return null;
      return g.yields(id).tax * 2.1 + revoltPenalty(id) + (pl.gold < 6 ? 2.5 : 0);
    });

    // 3. 징병 (공격 성향일수록 중시)
    if (budget >= 3) {
      if (pick('deploy5', id => (enemyPressure(g, id) * 2 - armies(id) + 4) * persona.aggro) !== null) budget -= 3;
    }
    if (budget >= 2) {
      if (pick('deploy3', id => (enemyPressure(g, id) * 1.8 - armies(id) + 3) * persona.aggro) !== null) budget -= 2;
    }

    // 4. 성·사찰·극장 건설 (지역 다수결 시너지)
    const regionCount = (b, r) => mine.filter(id => Math.floor(id / 4) === r && s.prov[id][b]).length;
    const buildScore = b => id => s.prov[id][b] ? null : (regionCount(b, Math.floor(id / 4)) * 2.4 + g.yields(id).rice - (isBorder(g, id) ? 0.8 : 0) - (s.prov[id].revolt ? 1.5 : 0)) * persona.buildMult;
    for (const b of ['castle', 'temple', 'theater']) {
      const cost = Math.max(1, g.buildCost(b) || E.ACTION_INFO[b].cost);
      if (budget >= cost && pick(b, buildScore(b)) !== null) budget -= cost;
    }

    // 5. 확률 기반 진군 배정
    pick('battleMoveA', id => bestAttackScoreFrom(g, pid, id, persona));
    pick('battleMoveB', id => bestAttackScoreFrom(g, pid, id, persona));

    if (budget >= 1) pick('deploy1move', id => enemyPressure(g, id) + armies(id));
    if (!slots.rice) pick('rice', id => (s.prov[id].revolt ? null : g.yields(id).rice));

    return { slots, bid };
  }

  function chooseSpecial(g, pid) {
    const s = g.s, pl = s.players[pid], persona = personaOf(g, pid);
    const mine = g.owned(pid);
    const avail = g.availableSpecials();
    const score = c => {
      switch (c.id) {
        case 'tax': return 2.2 + (pl.gold < 8 ? 2 : 0);
        case 'rice': return 1.4 + (pl.rice < mine.length + persona.riceMargin ? 3.2 : 0);
        case 'deploy6': return (1.6 + (g.reserve(pid) > 10 ? 1 : 0)) * persona.aggro;
        case 'attack': return (2.0 + mine.filter(p => p.armies >= 3).length * 0.6) * persona.aggro;
        case 'defense': return 1.3 + mine.filter(p => isBorder(g, p.id)).length * 0.55;
        default: return 0;
      }
    };
    let best = avail[0], bs = -1;
    avail.forEach(c => { const v = score(c); if (v > bs) { bs = v; best = c; } });
    return best.id;
  }

  function chooseOrder(g, pid, pe) {
    const s = g.s, from = pe.from, here = s.prov[from], persona = personaOf(g, pid);
    const legal = g.legalOrders(pid, from, pe.friendly);
    if (!legal.length) return null;

    if (pe.friendly) {
      if (isBorder(g, from)) return null;
      let best = null, bs = 0;
      for (const o of legal) { const p = enemyPressure(g, o.to); if (p > bs) { bs = p; best = o; } }
      return best ? { to: best.to, count: Math.min(best.max, here.armies - 1) } : null;
    }

    let best = null, bs = 0;
    for (const o of legal) {
      const t = s.prov[o.to];
      if (o.kind === 'move') continue;
      // 최적 파견 병력 탐색 (최소 필요 병력 ~ 최대 출진 가능 병력 중 기댓값 최고점 선택)
      for (let cnt = Math.max(1, t.armies); cnt <= o.max; cnt++) {
        const odds = estimateBattleOdds(g, pid, cnt, t.owner, t.armies, 90);
        if (odds.winProb < persona.minWinProb) continue;
        const keepHome = here.armies - cnt;
        const homeRisk = (keepHome === 1 && g.buildingCount(here) > 0 && isBorder(g, from)) ? 1.8 : 0;
        const targetVal = 4 + g.yields(o.to).rice + g.yields(o.to).tax + g.buildingCount(t) * 2.6 + (o.kind === 'attack' ? 1.4 : 0) + (o.sea ? persona.seaBonus : 0);
        const ev = odds.winProb * targetVal - (1 - odds.winProb) * (cnt * 1.35) - homeRisk;
        if (ev > bs) { bs = ev; best = { to: o.to, count: cnt }; }
      }
    }
    if (best) return best;

    // 공격 대상이 마땅치 않으면 위협받는 전선 아군 성 증원
    let sup = null, ss = 0;
    for (const o of legal) {
      if (o.kind !== 'move') continue;
      const p = enemyPressure(g, o.to) - s.prov[o.to].armies;
      if (p > ss && !isBorder(g, from)) { ss = p; sup = o; }
    }
    return sup ? { to: sup.to, count: Math.min(sup.max, here.armies - 1) } : null;
  }

  /**
   * N판 고속 AI 시뮬레이션 토너먼트 (브라우저 내 AI 연구소 / 시뮬레이션 벤치마크용)
   */
  function runTournament(numGames, playerCount, baseSeed) {
    const n = playerCount || 5;
    const games = numGames || 100;
    const stats = {};
    for (let c = 0; c < 5; c++) {
      stats[c] = { color: c, name: E.COLORS[c].name, persona: PERSONAS[c].name, games: 0, wins: 0, vpSum: 0, goldSum: 0 };
    }
    for (let i = 0; i < games; i++) {
      const g = new E.ShogunGame({ players: n, seed: (baseSeed || 7000) + i * 31, humans: [], humanColor: 0 });
      // 3/4인에서도 5대 가문이 균등하게 참가하도록 가문 색 순환 배정
      for (let pid = 0; pid < n; pid++) g.s.players[pid].color = (i + pid) % 5;
      g.advance({ plan, chooseSpecial, chooseOrder }, { step: false });
      const winPid = g.s.result.winner;
      for (const p of g.s.players) {
        const st = stats[p.color];
        st.games++;
        st.vpSum += p.vp;
        st.goldSum += p.gold;
        if (p.id === winPid) st.wins++;
      }
    }
    return Object.values(stats).filter(s => s.games > 0).sort((a, b) => b.wins - a.wins);
  }

  return { PERSONAS, personaOf, plan, chooseSpecial, chooseOrder, estimateBattleOdds, estimateRevoltSurvival, runTournament };
});
