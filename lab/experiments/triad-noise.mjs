// Triad 견고성 실험: (1) 노이즈 크기별 순환 3변의 승률, (2) 게임 길이·종료 방식 분포.
// 사용법: node lab/experiments/triad-noise.mjs [--games 1000] [--out 파일.md]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const { TriadGame, mulberry32 } = require(path.join(ROOT, 'triad', 'js', 'engine.js'));
const { TriadAI } = require(path.join(ROOT, 'triad', 'js', 'ai.js'));
const argv = process.argv.slice(2); const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const N = Number(opt('games', 1000)), OUT = opt('out', '');

function game(a, b, seed, noise, events) {
  const g = new TriadGame({ seed, events }); const r = [mulberry32(seed ^ 0x1234567), mulberry32(seed ^ 0x7654321)];
  while (!g.isOver) g.playRound([TriadAI.chooseAllocation(g, 0, a, r[0], { noise }), TriadAI.chooseAllocation(g, 1, b, r[1], { noise })]);
  return g;
}
const wilson = (k, n, z = 1.96) => { const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - h) / d, (c + h) / d]; };
function edge(a, b, noise, events) { // a가 b를 이긴 비율(승부가 갈린 판만), 좌석 교대
  let w = 0, l = 0;
  for (let s = 1; s <= N; s++) { const sw = s % 2; const g = sw ? game(b, a, s, noise, events) : game(a, b, s, noise, events);
    if (g.winner === null) continue; const aWon = (g.winner === 0) !== !!sw; if (aWon) w++; else l++; }
  const n = w + l; const [lo, hi] = wilson(w, n); return { p: w / n, lo, hi, n };
}
const EDGES = [['rush', 'boom'], ['boom', 'turtle'], ['turtle', 'rush'], ['turtle', 'reader'], ['reader', 'boom']];
const lines = ['# Triad 견고성 실험', '', `판수 ${N}/변, 좌석 교대, 95% 윌슨 CI(승부가 갈린 판만). 각 변은 "앞 성향이 뒤 성향을 이긴 비율"이다.`, ''];
for (const events of [false, true]) {
  lines.push(`## 노이즈 크기별 순환 변 (사건 ${events ? '켬' : '끔'})`, '', '| noise | ' + EDGES.map(([a, b]) => `${a}>${b}`).join(' | ') + ' | 가장 약한 변의 CI 하한 |', '|---|' + EDGES.map(() => '---|').join('') + '---|');
  for (const noise of [0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.75]) {
    const rs = EDGES.map(([a, b]) => edge(a, b, noise, events));
    const core = rs.slice(0, 3); const worst = Math.min(...core.map((r) => r.lo));
    lines.push(`| ${noise} | ` + rs.map((r) => `${r.p.toFixed(2)} [${r.lo.toFixed(2)}, ${r.hi.toFixed(2)}]`).join(' | ') + ` | ${worst.toFixed(2)} ${worst > 0.5 ? '✓' : '✗'} |`);
  }
  lines.push('');
}
// 게임 길이와 종료 방식
lines.push('## 게임 길이와 종료 방식 (noise 0.1, 사건 끔, 4개 성향 총당전)', '', '| 항목 | 값 |', '|---|---|');
const P = ['rush', 'boom', 'turtle', 'reader']; const len = [], ended = { hp: 0, timeout: 0 };
for (let s = 1; s <= N; s++) for (const a of P) for (const b of P) { const g = game(a, b, s, 0.1, false); len.push(g.history.length); if (g.players[0].hp <= 0 || g.players[1].hp <= 0) ended.hp++; else ended.timeout++; }
len.sort((x, y) => x - y); const q = (f) => len[Math.floor(f * (len.length - 1))];
lines.push(`| 라운드 수 중앙값 / 25% / 75% / 최대 | ${q(0.5)} / ${q(0.25)} / ${q(0.75)} / ${len[len.length - 1]} |`, `| 체력 소진으로 끝난 비율 | ${(ended.hp / (ended.hp + ended.timeout) * 100).toFixed(1)}% |`, `| 10라운드를 다 쓴 비율 | ${(ended.timeout / (ended.hp + ended.timeout) * 100).toFixed(1)}% |`, '');
const text = lines.join('\n'); console.log(text);
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, text + '\n'); }
