// 전환 시점 곡선: 전환 비율 f에 따라 승률이 어떻게 변하는지 본다. 초반이 결정적인지(경로 의존) 판단하는 용도.
//   (f = 전환 시점. 전환 후 남은 구간 1−f를 새 전략이 뛴다.)
//   gain(f) = rate(X→Y@f) − rate(X)     // 약한 전략 X로 시작해 f 시점에 강한 Y로 바꾼 이득
//   loss(f) = rate(Y) − rate(Y→X@f)     // 강한 전략 Y로 시작해 f 시점에 약한 X로 바꾼 손실
// 모든 결정이 같은 비중이면 정규화된 gain과 loss는 둘 다 직선 1−f를 따른다.
// gain이 1−f보다 작으면 늦은 전환의 효과가 비례보다 작다(회복 어려움). loss가 1−f보다 크면 늦은 실수의 피해가 비례보다 크다.
// 사용법: node lab/experiments/pivot-curve.mjs --game othello --x greedy --y corner_hunter --opp positional [--games 400] [--out 파일.md]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const GAME = opt('game', 'othello'), X = opt('x'), Y = opt('y'), OPP = opt('opp');
const GAMES = Number(opt('games', 400)), OUT = opt('out', '');
if (!X || !Y || !OPP) { console.error('필수: --x --y --opp'); process.exit(2); }
const adapter = (await import(`file:///${path.join(ROOT, 'lab', 'adapters', GAME + '.mjs').replace(/\\/g, '/')}`)).default;
const N = adapter.defaultSeats || adapter.seats[0];

function wilson(k, n, z = 1.96) {
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n);
  const h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - h) / d, (c + h) / d];
}

// 사전 측정: 결정 수 중앙값 L
const pilot = [];
for (let i = 0; i < 40; i++) { try { pilot.push((await adapter.runGame({ seed: 100 + i, seatPersonas: Array(N).fill(OPP) })).decisions); } catch { /* 무시 */ } }
pilot.sort((a, b) => a - b);
const L = pilot[Math.floor(pilot.length / 2)];

// 초점 좌석 0(2인은 흑/백 교대), 나머지는 모두 OPP
async function rate(start, to, f) {
  let wins = 0, n = 0;
  for (let g = 0; g < GAMES; g++) {
    const seat = N === 2 ? g % 2 : 0;
    const seats = Array(N).fill(OPP); seats[seat] = start;
    const pivot = to ? { seat, atDecision: Math.round(f * L), toPersona: to } : undefined;
    try {
      const r = await adapter.runGame({ seed: 9000 + g, seatPersonas: seats, pivot });
      wins += r.winners.includes(seat) ? 1 / r.winners.length : 0; n++;
    } catch { /* 불변식 실패 판은 제외 */ }
  }
  return { rate: wins / n, ci: wilson(wins, n), n };
}

const rx = await rate(X, null), ry = await rate(Y, null);
const FS = [0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9];
const rows = [];
for (const f of FS) {
  const xy = await rate(X, Y, f), yx = await rate(Y, X, f);
  rows.push({ f, xy, yx, gain: xy.rate - rx.rate, loss: ry.rate - yx.rate });
  console.log(`f=${f}  X→Y ${(xy.rate * 100).toFixed(1)}%  Y→X ${(yx.rate * 100).toFixed(1)}%  gain ${(100 * (xy.rate - rx.rate)).toFixed(1)}  loss ${(100 * (ry.rate - yx.rate)).toFixed(1)}`);
}
const span = ry.rate - rx.rate;
const lines = [
  `# 전환 시점 곡선 — ${GAME}: X=${X} → Y=${Y}, 상대=${OPP}`,
  ``,
  `판수 ${GAMES}/셀, L(결정 수 중앙값)=${L}. X 단독 ${(rx.rate * 100).toFixed(1)}% [${(rx.ci[0] * 100).toFixed(1)}, ${(rx.ci[1] * 100).toFixed(1)}], Y 단독 ${(ry.rate * 100).toFixed(1)}% [${(ry.ci[0] * 100).toFixed(1)}, ${(ry.ci[1] * 100).toFixed(1)}], 차이 ${(span * 100).toFixed(1)}p.`,
  ``,
  `| f (전환 시점) | X→Y 승률 | Y→X 승률 | gain (X→Y 이득, 정규화) | loss (Y→X 손실, 정규화) | 직선 기대값 = 1−f |`,
  `|---|---|---|---|---|---|`,
  ...rows.map((r) => `| ${r.f} | ${(r.xy.rate * 100).toFixed(1)}% | ${(r.yx.rate * 100).toFixed(1)}% | ${(r.gain / span).toFixed(2)} | ${(r.loss / span).toFixed(2)} | ${(1 - r.f).toFixed(2)} |`),
  ``,
  `정규화 값 1.0은 Y와 X의 승률 차이 전체를 의미한다. gain이 1−f보다 작으면 늦은 전환의 효과가 비례보다 작고(회복 어려움), loss가 1−f보다 크면 늦은 실수의 피해가 비례보다 크다.`,
].join('\n');
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, lines); }
