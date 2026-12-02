// 라스베가스 AI 점수식 레버 실험: 핵심 점수식의 상수를 하나씩 0배/3배로 바꾼 'variant' 좌석 2개가 balanced 좌석 2개와 붙었을 때의 승률.
// 게임 코드는 수정하지 않는다. 임시 폴더에 js/와 lab/adapters를 복사해 ai.js 사본만 패치한다.
// 사용법: node lab/experiments/lasvegas-levers.mjs [--games 300] [--out 파일.md]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const GAMES = Number(opt('games', 300)), OUT = opt('out', ''), ONLY = opt('only', '');

// [이름, 원본 문자열 정규식, 패치 함수(배수 → 새 문자열)]
const LEVERS = [
  ['cashDelta 가중(1.8)', /score \+= \(sim\.cashDelta \/ 1000\) \* 1\.8;/, (m) => `score += (sim.cashDelta / 1000) * ${1.8 * m};`],
  ['afterCash 가중(0.7)', /score \+= \(sim\.afterCash \/ 1000\) \* 0\.7;/, (m) => `score += (sim.afterCash / 1000) * ${0.7 * m};`],
  ['주사위 효율(9)', /score \+= \(sim\.afterCash \/ \(grp\.totalCount \* 10000\)\) \* 9;/, (m) => `score += (sim.afterCash / (grp.totalCount * 10000)) * ${9 * m};`],
  ['헛소모 페널티(18)', /score -= grp\.ownCount \* 18;/, (m) => `score -= grp.ownCount * ${18 * m};`],
  ['동점 상쇄 페널티(42)', /score -= 42;/, (m) => `score -= ${42 * m};`],
  ['상대 탈락 보너스(48)', /score \+= 48 \+ \(casino\.bills\[0\] \/ 10000\) \* 4;/, (m) => `score += ${48 * m} + (casino.bills[0] / 10000) * 4;`],
  ['중립 주사위 보너스(24)', /score \+= 24;/, (m) => `score += ${24 * m};`],
];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lvlev-'));
fs.cpSync(path.join(ROOT, 'js'), path.join(tmp, 'js'), { recursive: true });
fs.cpSync(path.join(ROOT, 'lab', 'adapters'), path.join(tmp, 'lab', 'adapters'), { recursive: true });
// 임시 복사본의 어댑터만 'variant' 성향을 허용하도록 패치한다(저장소의 어댑터는 그대로).
const adPath = path.join(tmp, 'lab', 'adapters', 'las-vegas.mjs');
fs.writeFileSync(adPath, fs.readFileSync(adPath, 'utf8').replace('!PERSONAS.includes(p))', "!PERSONAS.includes(p) && p !== 'variant')"));
const base = fs.readFileSync(path.join(ROOT, 'js', 'ai.js'), 'utf8');

fs.writeFileSync(path.join(tmp, 'match.mjs'), `
import adapter from './lab/adapters/las-vegas.mjs';
const G = Number(process.argv[2]); let w = 0, n = 0, fail = 0;
for (let g = 0; g < G; g++) {
  const first = g % 2 === 0;
  const seats = first ? ['variant', 'balanced', 'variant', 'balanced'] : ['balanced', 'variant', 'balanced', 'variant'];
  try { const r = await adapter.runGame({ seed: 3000 + g, seatPersonas: seats });
    const vs = first ? [0, 2] : [1, 3]; w += r.winners.filter((s) => vs.includes(s)).length / r.winners.length; n++;
  } catch (e) { fail++; if (fail === 1) console.error(String(e).slice(0, 200)); }
}
console.log(JSON.stringify({ w, n, fail }));
`);

function wilson(k, n, z = 1.96) { const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - h) / d, (c + h) / d]; }
function run(src) {
  fs.writeFileSync(path.join(tmp, 'js', 'ai.js'), src + '\nwindow.LV_AI_TUNING.variant = Object.assign({}, window.LV_AI_TUNING.balanced);\n');
  const r = spawnSync(process.execPath, ['match.mjs', String(GAMES)], { cwd: tmp, encoding: 'utf8', timeout: 1800000 });
  if (r.status !== 0) throw new Error((r.stderr || '').slice(0, 300));
  return JSON.parse(r.stdout.trim().split('\n').pop());
}

const rows = [];
const ctl = ONLY ? { w: 0, n: 1 } : run(base); // 대조군: variant = balanced 그대로 → 50%여야 한다
rows.push({ label: '대조군(변경 없음)', ...ctl });
console.log(`대조군 ${(ctl.w / ctl.n * 100).toFixed(1)}% n=${ctl.n}`);
for (const [name, re, patch] of LEVERS) {
  if (ONLY && !name.includes(ONLY)) continue;
  if (!re.test(base)) { console.error('패턴 없음:', name); continue; }
  for (const mult of [0, 3]) {
    // variant 성향에만 적용: 원본 줄을 (성향 === 'variant' ? 새 값 : 원본)으로 바꾼다
    const src = base.replace(re, (orig) => {
      const alt = patch(mult);
      return `if (player.personality === 'variant') { ${alt.replace(/\n$/, '')} } else { ${orig.replace(/\n$/, '')} }\n`.replace(/\n\n$/, '\n');
    });
    const r = run(src);
    rows.push({ label: `${name} ×${mult}`, ...r });
    console.log(`${(name + ' ×' + mult).padEnd(34)} ${(r.w / r.n * 100).toFixed(1)}% n=${r.n}${r.fail ? ' 실패=' + r.fail : ''}`);
  }
}
const md = [
  `# 라스베가스 AI 점수식 레버 실험`, ``,
  `variant 좌석 2개(해당 점수식 상수만 0배 또는 3배)와 balanced 2개의 대결, 판당 좌석 교대, ${GAMES}판, 95% 윌슨 CI. 대조군은 변경 없는 variant로 50%가 나와야 한다.`, ``,
  `| 변형 | variant 승률 | 95% CI | 판수 | 유의 |`, `|---|---|---|---|---|`,
  ...rows.map((r) => { const p = r.w / r.n, [lo, hi] = wilson(r.w, r.n); return `| ${r.label} | ${(p * 100).toFixed(1)}% | [${(lo * 100).toFixed(1)}, ${(hi * 100).toFixed(1)}] | ${r.n} | ${lo > 0.5 ? '▲ 유리' : hi < 0.5 ? '▼ 불리' : '·'} |`; }), ``,
].join('\n');
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, md); }
fs.rmSync(tmp, { recursive: true, force: true });
