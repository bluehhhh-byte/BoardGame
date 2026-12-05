// 「번짐」 AI — 알파베타 + 결정화(뽑기 더미 순서는 AI 자신의 난수로 섞어 엿보지 않음). 연구 근거: docs/research/rose-king-sequel.md 6·8절
// - 알파베타(negamax) + 결정화(PIMC): 숨은 정보는 뽑기 더미 순서뿐이므로,
//   탐색 전에 더미를 AI 자신의 난수로 섞은 사본 K개를 만들어 평균한다(실제 더미 순서를 엿보지 않는다).
// - 평가: 제곱 점수 차 + 이동성(다음에 놓을 수 있는 수) 차 + 남은 영웅 카드 차.
(function (root) {
'use strict';

const DEFAULTS = { depth: 4, samples: 3, mobilityW: 2, heroW: 25, largestW: 0.5 };

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function placing(g, p) { let n = 0; for (const m of g.legalMoves(p)) if (m.type !== 'draw') n++; return n; }

function evaluate(g, me, W) {
  if (g.isOver) return g.winner === me ? 1e5 : g.winner === null ? 0 : -1e5;
  const s = g.scores();
  return (s[me].total - s[1 - me].total)
    + W.largestW * (s[me].largest - s[1 - me].largest)
    + W.mobilityW * (placing(g, me) - placing(g, 1 - me))
    + W.heroW * (g.heroes[me] - g.heroes[1 - me]);
}

// 차례가 연속(패스)될 수 있으므로 negamax 대신 max/min을 current로 고른다.
function search(g, depth, alpha, beta, me, W) {
  if (depth === 0 || g.isOver) return evaluate(g, me, W);
  const moves = g.legalMoves();
  const maxing = g.current === me;
  // 수 정렬: 놓기·영웅을 먼저(가지치기 효율)
  moves.sort((a, b) => (a.type === 'draw') - (b.type === 'draw'));
  let best = maxing ? -Infinity : Infinity;
  for (const m of moves) {
    const c = g.clone(); c.play(m);
    const v = search(c, depth - 1, alpha, beta, me, W);
    if (maxing) { if (v > best) best = v; if (best > alpha) alpha = best; }
    else { if (v < best) best = v; if (best < beta) beta = best; }
    if (alpha >= beta) break;
  }
  return best;
}

// 상대 고수 = AI 성향 (docs/spec/beonjim-design.md 2절)
const PERSONAS = {
  cheongyeon: { name: '청연', depth: 2, samples: 2, noise: 40 },
  mukho: { name: '묵호', depth: 4, samples: 3, heroW: 12, largestW: 3, mobilityW: 1 },
  baekha: { name: '백하 노사', depth: 5, samples: 3 },
};

function choose(game, opts) {
  const P = opts && opts.persona ? PERSONAS[opts.persona] : null;
  const W = { ...DEFAULTS, ...(P || {}), ...(opts || {}) };
  const rng = W.rng || mulberry((game.turn * 2654435761) ^ (game.seed || 1));
  const moves = game.legalMoves();
  if (moves.length <= 1) return moves[0] || null;
  const me = game.current;
  const total = new Array(moves.length).fill(0);
  for (let k = 0; k < W.samples; k++) {
    const base = game.clone();
    // 결정화: 뽑기 더미 순서와 엔진 난수 상태를 AI 쪽 난수로 바꾼다
    const d = base.deck;
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    base._rngState = (rng() * 4294967296) >>> 0;
    moves.forEach((m, i) => {
      const c = base.clone(); c.play(m);
      total[i] += search(c, W.depth - 1, -Infinity, Infinity, me, W);
    });
  }
  if (W.noise) for (let i = 0; i < total.length; i++) total[i] += (rng() - 0.5) * W.noise * W.samples;
  let bi = 0;
  for (let i = 1; i < moves.length; i++) if (total[i] > total[bi]) bi = i;
  return moves[bi];
}

const api = { choose, evaluate, DEFAULTS, PERSONAS };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.BeonjimAI = api;
}(typeof self !== 'undefined' ? self : this));
