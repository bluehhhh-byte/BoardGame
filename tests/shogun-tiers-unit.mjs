// #24 쇼군 원정: AI 강도·가문 성향 모듈(ai-tiers.js) 단위 검증. 사용: node tests/shogun-tiers-unit.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../shogun/js/engine.js');
const AI = require('../shogun/js/ai.js');
const T = require('../shogun/js/ai-tiers.js');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const KEYS = Object.keys(AI.DEFAULT_WEIGHTS);
const close = (a, b) => Math.abs(a - b) < 1e-9;

check('강도 5단계·이름', Array.isArray(T.TIERS) && T.TIERS.length === 5 && T.TIERS.map((t) => t.tier).join() === '1,2,3,4,5' && T.TIERS[0].name === '우직한 영주' && T.TIERS[3].name === '명장' && T.TIERS[4].name === '천하의 책사' && T.TIERS[4].search);
check('강도 수치(무작위 섞기 0.6·0.35·0.15·0)', close(T.TIERS[0].noise, 0.4) && close(T.TIERS[0].rand, 0.6) && close(T.TIERS[1].rand, 0.35) && close(T.TIERS[2].rand, 0.15) && T.TIERS[3].noise === 0 && T.TIERS[3].rand === 0);
check('여섯 가문 성향', ['오다', '다케다', '우에스기', '모리', '시마즈', '도쿠가와'].every((c) => T.CLAN_TRAITS[c] && typeof T.CLAN_TRAITS[c].line === 'string' && T.CLAN_TRAITS[c].mul));
check('성향 반만 반영', T.TRAIT_SHARE === 0.5);

const r1 = T.mulberry(42), r2 = T.mulberry(42);
const seq = [r1(), r1(), r1()];
check('mulberry 결정적·범위', seq.every((x) => x >= 0 && x < 1) && close(seq[0], r2()) && close(seq[1], r2()));

// traitWeights: jitter 0이면 성향만(반 반영)
const tw = T.traitWeights('다케다', T.mulberry(1), 0);
check('성향 반 반영(다케다 attackW ×1.25, vanguardW ×1.3, defenseW ×0.9)', close(tw.attackW, AI.DEFAULT_WEIGHTS.attackW * 1.25) && close(tw.vanguardW, AI.DEFAULT_WEIGHTS.vanguardW * 1.3) && close(tw.defenseW, AI.DEFAULT_WEIGHTS.defenseW * 0.9) && close(tw.goldW, AI.DEFAULT_WEIGHTS.goldW));
check('기본 가중치를 바꾸지 않음', tw !== AI.DEFAULT_WEIGHTS && AI.DEFAULT_WEIGHTS.attackW === require('../shogun/js/ai.js').DEFAULT_WEIGHTS.attackW);
const unk = T.traitWeights('없는가문', T.mulberry(1), 0);
check('모르는 가문은 기본 그대로', KEYS.every((k) => close(unk[k], AI.DEFAULT_WEIGHTS[k])));
// jitter: 키마다 ±10% 안, 같은 시드면 같음
const j1 = T.traitWeights('오다', T.mulberry(7)), j2 = T.traitWeights('오다', T.mulberry(7)), j0 = T.traitWeights('오다', T.mulberry(7), 0);
check('흔들기 ±10% 안·결정적', KEYS.every((k) => j1[k] >= j0[k] * 0.9 - 1e-9 && j1[k] <= j0[k] * 1.1 + 1e-9 && close(j1[k], j2[k])) && KEYS.some((k) => !close(j1[k], j0[k])));
// jitter 순서: Object.keys 순서로 rng를 하나씩
{
  const rng = T.mulberry(9), w = T.traitWeights(null, rng, 0.1), rr = T.mulberry(9);
  check('흔들기는 키 순서대로 rng 한 번씩', KEYS.every((k) => close(w[k], AI.DEFAULT_WEIGHTS[k] * (1 + 0.1 * (2 * rr() - 1)))));
}

// tierWeights
const base = { ...AI.DEFAULT_WEIGHTS };
const t4 = T.tierWeights(base, 4, T.mulberry(3));
check('강도 4는 그대로', t4 !== base && KEYS.every((k) => close(t4[k], base[k])));
const t1 = T.tierWeights(base, 1, T.mulberry(3));
check('강도 1은 ±40% 흔들고 선두 견제 0', t1.leaderTargetW === 0 && KEYS.filter((k) => k !== 'leaderTargetW').every((k) => t1[k] >= base[k] * 0.6 - 1e-9 && t1[k] <= base[k] * 1.4 + 1e-9) && KEYS.some((k) => k !== 'leaderTargetW' && !close(t1[k], base[k])));
const t3 = T.tierWeights(base, 3, T.mulberry(3));
check('강도 3은 ±10%·선두 견제 유지', t3.leaderTargetW > 0 && KEYS.every((k) => t3[k] >= base[k] * 0.9 - 1e-9 && t3[k] <= base[k] * 1.1 + 1e-9));
check('tierWeights는 base를 바꾸지 않음', KEYS.every((k) => base[k] === AI.DEFAULT_WEIGHTS[k]));

// chooseTiered: 강도 4는 AI.choose와 같은 수
{
  const g = new E.DaimyoGame({ seed: 11, players: 4 });
  const a = T.chooseTiered(g, T.mulberry(5), 4, base), b = AI.choose(g, T.mulberry(5), base);
  check('강도 4 chooseTiered = AI.choose', JSON.stringify(a) === JSON.stringify(b));
}

// makeChooser: 좌석별 가중치, 사람 자리 null, 판 끝까지 합법 수
{
  const g = new E.DaimyoGame({ seed: 23, players: 4, fame: false });
  const ch = T.makeChooser(g, { tiers: [null, 1, 2, 4], seed: 99 });
  check('makeChooser 가중치 배열·사람 자리 null', Array.isArray(ch.weights) && ch.weights.length === 4 && ch.weights[0] === null && ch.weights[1] && ch.weights[1].leaderTargetW === 0 && ch.weights[3].leaderTargetW > 0);
  const ch2 = T.makeChooser(g, { tiers: [4, 4, 4, 4], seed: 1, traits: false });
  check('traits:false·강도 4면 기본 가중치', ch2.weights.every((w) => KEYS.every((k) => close(w[k], AI.DEFAULT_WEIGHTS[k]))));
  const dflt = T.makeChooser(g, { tiers: [4, 4, 4, 4], seed: 1 });
  check('traits 기본은 켜짐(가문마다 다름)', KEYS.some((k) => !close(dflt.weights[0][k], AI.DEFAULT_WEIGHTS[k])));
  const full = T.makeChooser(g, { tiers: [1, 2, 3, 4], seed: 5 });
  let guard = 0, ok = true;
  try { while (!g.isOver && guard++ < 300) g.play(full(g)); } catch (e) { ok = false; console.log('  ' + e.message); }
  check('강도 1~4 섞인 판 완주', ok && g.isOver);
  // 같은 시드면 같은 판
  const h = new E.DaimyoGame({ seed: 23, players: 4, fame: false }), hc = T.makeChooser(h, { tiers: [1, 2, 3, 4], seed: 5 });
  guard = 0; while (!h.isOver && guard++ < 300) h.play(hc(h));
  check('같은 시드 결정적', JSON.stringify(h.scores) === JSON.stringify(g.scores));
}

// 강도 5: 숨은 정보 다시 정하기·완주·결정적·압박
{
  const g = new E.DaimyoGame({ seed: 31, players: 4 });
  let k = 0; while (g.phase !== 'plan' || g.current !== 2) { g.play(AI.choose(g, T.mulberry(k))); if (++k > 50) break; }
  const d = T.determinize(g, 2, T.mulberry(4));
  const open = g.openKinds;
  check('강도 5: 남이 낸 계획은 다시 짜고 공개된 순서판은 유지', d !== g && d.plans[0] && d.plans[2] === null && JSON.stringify(d.kindOrder.slice(0, open)) === JSON.stringify(g.kindOrder.slice(0, open)) && d._rngState !== g._rngState && snapKeep(g));
  const h = new E.DaimyoGame({ seed: 41, players: 3 }), ch = T.makeChooser(h, { tiers: [5, 4, 4], seed: 2, focus: 2 });
  check('압박: 선두 견제 ×2', close(ch.weights[0].leaderTargetW, T.makeChooser(h, { tiers: [5, 4, 4], seed: 2 }).weights[0].leaderTargetW * 2));
  let guard = 0, ok = true; const t0 = Date.now();
  try { while (!h.isOver && guard++ < 300) h.play(ch(h)); } catch (e) { ok = false; console.log('  ' + e.message); }
  check('강도 5 섞인 3인 판 완주', ok && h.isOver);
  console.log('• 강도 5 한 자리 3인 판: ' + (Date.now() - t0) + 'ms');
  const h2 = new E.DaimyoGame({ seed: 41, players: 3 }), ch2 = T.makeChooser(h2, { tiers: [5, 4, 4], seed: 2, focus: 2 });
  guard = 0; while (!h2.isOver && guard++ < 300) h2.play(ch2(h2));
  check('강도 5 결정적', JSON.stringify(h2.scores) === JSON.stringify(h.scores));
}
function snapKeep(g) { return g.plans[0] && g.plans[1]; }

// 빠른 사다리: 강도 4 두 자리 vs 강도 1 두 자리(자리 돌림) 120판 — 윗강도 우승 몫 75% 이상 (1200판 측정은 1→2 71%·2→3 66%·3→4 62%)
{
  const PAT = [[1, 1, 0, 0], [1, 0, 1, 0], [1, 0, 0, 1], [0, 1, 1, 0], [0, 1, 0, 1], [0, 0, 1, 1]];
  let share = 0; const N = 120;
  for (let i = 0; i < N; i++) {
    const pat = PAT[i % 6], g = new E.DaimyoGame({ seed: 50000 + i * 37, players: 4 });
    const ch = T.makeChooser(g, { tiers: pat.map((h) => (h ? 4 : 1)), seed: 9000 + i });
    let k = 0; while (!g.isOver && k++ < 400) g.play(ch(g));
    share += g.winners.filter((p) => pat[p]).length / g.winners.length;
  }
  check('강도 사다리: 4가 1을 75% 이상 이김', share / N >= 0.75, (100 * share / N).toFixed(1) + '%');
  console.log('• 강도 4 vs 1 (120판): 윗강도 몫 ' + (100 * share / N).toFixed(1) + '%');
}

const ok = fail === 0;
console.log(`SHOGUN TIERS: ${ok ? 'PASS' : 'FAIL'} (${pass}/${pass + fail})`);
process.exit(ok ? 0 : 1);
