/* #24 쇼군 — AI 성향별 100판 벤치마크(브라우저). 전역 ShogunBench.run(opts, onProgress) → Promise<결과>.
   성향 4가지(기본·공격형·내정형·수비형)를 좌석에 돌려 가며 앉혀 공평하게 비교한다. 화면을 막지 않도록 한 판씩 나눠 돈다. */
(function (root) {
  'use strict';
  const E = root.DaimyoEngine, AI = root.DaimyoAI;
  const PERSONAS = [
    { id: 'base', name: '기본', mul: {} },
    { id: 'attack', name: '공격형', mul: { attackW: 1.6, vanguardW: 1.6, defenseW: 0.7 } },
    { id: 'econ', name: '내정형', mul: { goldW: 1.6, castleW: 1.4, edictEconW: 1.6, attackW: 0.7 } },
    { id: 'guard', name: '수비형', mul: { defenseW: 1.5, frontierCastleW: 1.6, attackW: 0.7 } },
  ];
  const weightsOf = (pe) => { const w = { ...AI.DEFAULT_WEIGHTS }; for (const k in pe.mul) w[k] *= pe.mul[k]; return w; };
  const mul = (st) => { let s = st >>> 0; return () => { let a = (s = (s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  function playOne(i, opts) {
    const n = opts.players || 4, g = new E.DaimyoGame({ seed: 7001 + i * 131, players: n, draft: !!opts.draft, clans: opts.clans });
    const seatP = g.seats.map((p) => PERSONAS[(p + i) % PERSONAS.length]); // 판마다 성향 자리를 돌린다
    const W = seatP.map(weightsOf), rand = mul(i + 1);
    const lost = Array(n).fill(0), short = Array(n).fill(0);
    let guard = 0;
    while (!g.isOver && guard++ < 600) {
      const ev = g.play(AI.choose(g, rand, W[g.current]));
      for (const e of ev) {
        if (e.type === 'uprising' && !e.hold) lost[e.player]++;
        if (e.type === 'upkeep' && e.short) short[e.player] += e.short;
      }
    }
    return { g, seatP, lost, short };
  }

  function run(opts, onProgress) {
    const N = opts.games || 100;
    const per = Object.fromEntries(PERSONAS.map((p) => [p.id, { name: p.name, seats: 0, win: 0, score: 0, lost: 0, short: 0 }]));
    const clan = {};
    let i = 0, cancelled = false;
    const t0 = Date.now();
    const p = new Promise((resolve) => {
      const step = () => {
        if (cancelled) return resolve(null);
        const until = Date.now() + 24; // 한 번에 24ms까지만 돌리고 화면에 양보
        while (i < N && Date.now() < until) {
          const { g, seatP, lost, short } = playOne(i, opts);
          g.seats.forEach((s) => {
            const r = per[seatP[s].id], share = g.winners.includes(s) ? 1 / g.winners.length : 0;
            r.seats++; r.win += share; r.score += g.scores[s]; r.lost += lost[s]; r.short += short[s];
            const cn = g.clanName(s); clan[cn] = clan[cn] || { seats: 0, win: 0 }; clan[cn].seats++; clan[cn].win += share;
          });
          i++;
        }
        if (onProgress) onProgress(i, N);
        if (i < N) setTimeout(step, 0);
        else resolve({ games: N, ms: Date.now() - t0, personas: Object.values(per), clans: clan, players: opts.players || 4, draft: !!opts.draft });
      };
      setTimeout(step, 0);
    });
    p.cancel = () => { cancelled = true; };
    return p;
  }

  root.ShogunBench = { run, PERSONAS };
}(typeof self !== 'undefined' ? self : this));
