// 오델로 복합 평가 성향 탐색: 요소(모서리·X칸·기동력·프런티어·돌 수·가장자리)의 가중치를 다르게 섞은 1수 앞 평가 AI를 많이 만들어
// 총당전을 돌리고, 가위바위보식 순환 상성(A>B>C>A)이 생기는 삼각을 찾는다. 실험 전용 독립 구현이다(게임 코드는 수정하지 않는다).
// 사용법: node lab/experiments/othello-composite.mjs [--n 24] [--games 40] [--confirm 400] [--seed 1] [--out 파일.md]
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const NP = Number(opt('n', 24)), GAMES = Number(opt('games', 40)), CONFIRM = Number(opt('confirm', 400)), SEED = Number(opt('seed', 1));
const OUT = opt('out', '');

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---- 최소 오델로 규칙 (Int8Array 64) ----
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const RAYS = Array.from({ length: 64 }, (_, i) => DIRS.map(([dr, dc]) => { const r0 = i >> 3, c0 = i & 7, ray = []; for (let r = r0 + dr, c = c0 + dc; r >= 0 && r < 8 && c >= 0 && c < 8; r += dr, c += dc) ray.push(r * 8 + c); return ray; }));
const flipsAt = (b, i, p) => { if (b[i]) return null; const o = 3 - p; let out = null; for (const ray of RAYS[i]) { let n = 0; while (n < ray.length && b[ray[n]] === o) n++; if (n && n < ray.length && b[ray[n]] === p) { out = out || []; for (let k = 0; k < n; k++) out.push(ray[k]); } } return out; };
const movesOf = (b, p) => { const m = []; for (let i = 0; i < 64; i++) { const f = flipsAt(b, i, p); if (f) m.push([i, f]); } return m; };
const countMoves = (b, p) => { let n = 0; for (let i = 0; i < 64; i++) if (!b[i] && flipsAt(b, i, p)) n++; return n; };
const initial = () => { const b = new Int8Array(64); b[27] = 2; b[36] = 2; b[28] = 1; b[35] = 1; return b; };
const CORNERS = [0, 7, 56, 63], XSQ = { 9: 0, 14: 7, 49: 56, 54: 63 };
const EDGE = new Set(); for (let i = 0; i < 8; i++) { EDGE.add(i); EDGE.add(56 + i); EDGE.add(i * 8); EDGE.add(i * 8 + 7); }

function frontier(b, p) { let n = 0; for (let i = 0; i < 64; i++) { if (b[i] !== p) continue; for (const ray of RAYS[i]) if (ray.length && !b[ray[0]]) { n++; break; } } return n; }
// 요소 6개 (내 입장에서 내 값 − 상대 값)
function features(b, me) {
  const o = 3 - me; let corner = 0, xsq = 0, edge = 0, disc = 0;
  for (const i of CORNERS) corner += (b[i] === me) - (b[i] === o);
  for (const [x, c] of Object.entries(XSQ)) if (!b[c]) xsq += (b[x] === me) - (b[x] === o);
  for (const i of EDGE) edge += (b[i] === me) - (b[i] === o);
  for (let i = 0; i < 64; i++) disc += (b[i] === me) - (b[i] === o);
  return [corner, xsq, countMoves(b, me) - countMoves(b, o), -(frontier(b, me) - frontier(b, o)), disc / 4, edge];
}
const FNAMES = ['corner', 'xsq', 'mobility', 'frontier', 'disc', 'edge'];

function choose(b, me, w, rng) {
  const ms = movesOf(b, me); let best = -Infinity, pick = [];
  for (const [i, f] of ms) {
    const nb = b.slice(); nb[i] = me; for (const x of f) nb[x] = me;
    const v = features(nb, me).reduce((s, x, k) => s + x * w[k], 0);
    if (v > best + 1e-9) { best = v; pick = [[i, f]]; } else if (Math.abs(v - best) <= 1e-9) pick.push([i, f]);
  }
  return pick[Math.floor(rng() * pick.length)];
}

// 한 판: a(가중치 wa)가 흑이면 black=true. 처음 4수는 시드 무작위(오프닝 다양성). 반환: a의 승점(1/0.5/0)
function play(wa, wb, aBlack, seed) {
  const rng = mulberry32(seed); const b = initial(); let turn = 1, passes = 0, ply = 0;
  const W = (p) => ((p === 1) === aBlack ? wa : wb);
  while (passes < 2) {
    const ms = movesOf(b, turn);
    if (!ms.length) { passes++; turn = 3 - turn; continue; }
    passes = 0;
    const [i, f] = ply < 4 ? ms[Math.floor(rng() * ms.length)] : choose(b, turn, W(turn), rng);
    b[i] = turn; for (const x of f) b[x] = turn; turn = 3 - turn; ply++;
  }
  let d = 0; for (let i = 0; i < 64; i++) d += b[i] === 1 ? 1 : b[i] === 2 ? -1 : 0;
  const aScore = aBlack ? d : -d;
  return aScore > 0 ? 1 : aScore < 0 ? 0 : 0.5;
}
function duel(wa, wb, n, seed0) { let s = 0; for (let g = 0; g < n; g++) s += play(wa, wb, g % 2 === 0, seed0 + g); return s / n; }

// ---- 탐색 ----
const rng0 = mulberry32(SEED);
const rand = () => FNAMES.map(() => Math.round((rng0() * 2 - 1) * 20) / 20);
const pool = Array.from({ length: NP }, rand);
console.log(`성향 ${NP}개, 쌍당 ${GAMES}판 총당전...`);
const M = Array.from({ length: NP }, () => Array(NP).fill(0.5));
for (let i = 0; i < NP; i++) for (let j = i + 1; j < NP; j++) { const r = duel(pool[i], pool[j], GAMES, 1000 * (i * NP + j)); M[i][j] = r; M[j][i] = 1 - r; }
const strength = M.map((row, i) => row.reduce((s, x, j) => s + (i === j ? 0 : x), 0) / (NP - 1));

const tri = [];
for (let a = 0; a < NP; a++) for (let b = 0; b < NP; b++) for (let c = 0; c < NP; c++) {
  if (a < b && a < c && b !== c) { const e = Math.min(M[a][b], M[b][c], M[c][a]); if (e > 0.58) tri.push({ a, b, c, e }); }
}
tri.sort((x, y) => y.e - x.e);
console.log(`순환 후보 삼각(세 변 모두 >0.58): ${tri.length}개`);

// 확인: 상위 후보를 더 많은 판으로 재측정(다른 시드)
const confirmed = [];
for (const t of tri.slice(0, 12)) {
  const ab = duel(pool[t.a], pool[t.b], CONFIRM, 777000 + t.a), bc = duel(pool[t.b], pool[t.c], CONFIRM, 888000 + t.b), ca = duel(pool[t.c], pool[t.a], CONFIRM, 999000 + t.c);
  confirmed.push({ ...t, ab, bc, ca, e2: Math.min(ab, bc, ca), spread: Math.max(strength[t.a], strength[t.b], strength[t.c]) - Math.min(strength[t.a], strength[t.b], strength[t.c]) });
}
confirmed.sort((x, y) => y.e2 - x.e2);
const fw = (w) => w.map((x, k) => `${FNAMES[k]}=${x.toFixed(2)}`).join(' ');
const lines = [`# 오델로 복합 평가 성향 탐색`, ``, `성향 ${NP}개(요소 ${FNAMES.join('·')} 가중치 무작위), 쌍당 ${GAMES}판(좌석 교대), 확인 ${CONFIRM}판(다른 시드). 순환 후보 ${tri.length}개.`, ``];
if (!confirmed.length) lines.push('순환 후보가 없다.');
else {
  lines.push(`| 순위 | A | B | C | A>B | B>C | C>A | 최약변(재측정) | 세 성향 평균 강도 차 |`, `|---|---|---|---|---|---|---|---|---|`);
  confirmed.forEach((c, k) => lines.push(`| ${k + 1} | P${c.a} | P${c.b} | P${c.c} | ${c.ab.toFixed(2)} | ${c.bc.toFixed(2)} | ${c.ca.toFixed(2)} | **${c.e2.toFixed(2)}** | ${c.spread.toFixed(2)} |`));
  lines.push('', '가중치:');
  const used = [...new Set(confirmed.slice(0, 3).flatMap((c) => [c.a, c.b, c.c]))];
  for (const p of used) lines.push(`- P${p}: ${fw(pool[p])} (평균 강도 ${strength[p].toFixed(2)})`);
}
const text = lines.join('\n');
console.log(text);
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, text + '\n'); }
