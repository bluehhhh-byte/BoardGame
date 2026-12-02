// 티츄 AI 매개변수 영향도 실험: 매개변수 하나를 극단값으로 바꾼 팀(좌석 0·2)이 균형형 팀(1·3)과 붙었을 때 승률.
// "어떤 레버가 실제로 결과를 움직이는가"를 보는 용도다. 어댑터·AI 코드는 수정하지 않는다(AI_PROFILES에 변형을 주입).
// 사용법: node lab/experiments/tichu-levers.mjs [--games N] [--out 파일.md] [--only 매개변수,...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import adapter from '../adapters/tichu.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { AI_PROFILES } = require(path.join(ROOT, 'tichu', 'js', 'ai.js'));

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const GAMES = Number(opt('games', 100));
const ONLY = opt('only', '') ? opt('only', '').split(',') : null;
const OUT = opt('out', '');
const SWEEP = opt('sweep', ''); // 예: --sweep smallThreshold=12,16,20,25,30,35,45

const BASE = 'balanced';
// 매개변수: [낮은 극단, 높은 극단]
const LEVERS = {
  grandThreshold: [18, 45],          // 그랜드 티츄 선언 기준 (낮을수록 자주 선언)
  smallThreshold: [12, 45],          // 스몰 티츄 선언 기준
  comboWeight: [8, 80],              // 다장수 족보 선호
  rankPenalty: [0, 40],              // 높은 카드를 쓰는 데 대한 페널티
  bombHoldPenalty: [0, 4000],        // 폭탄을 쥐고 있는 쪽으로의 편향
  bombTriggerPts: [0, 60],           // 폭탄을 터뜨리는 점수 기준
  bombTriggerOppCards: [1, 10],      // 폭탄을 터뜨리는 상대 잔여 카드 기준
  yieldPartnerRank: [4, 14],         // 파트너에게 양보하는 카드 한계
  leadMahjongBonus: [0, 500],        // 마작 선공 보너스
  supportPartnerTichu: [0.2, 1.0],   // 파트너 티츄 지원
};
const BOOLS = ['passDragonToPartner'];

function wilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n);
  const h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}

const variants = [];
if (SWEEP) {
  const [key, vals] = SWEEP.split('=');
  for (const v of vals.split(',').map(Number)) variants.push({ key, label: `${key}=${v}`, id: `sw_${key}_${v}`, patch: { [key]: v } });
}
for (const [key, [lo, hi]] of SWEEP ? [] : Object.entries(LEVERS)) {
  if (ONLY && !ONLY.includes(key)) continue;
  variants.push({ key, label: `${key}=${lo}`, id: `lev_${key}_lo`, patch: { [key]: lo } });
  variants.push({ key, label: `${key}=${hi}`, id: `lev_${key}_hi`, patch: { [key]: hi } });
}
for (const key of SWEEP ? [] : BOOLS) {
  if (ONLY && !ONLY.includes(key)) continue;
  variants.push({ key, label: `${key}=${!AI_PROFILES[BASE][key]}`, id: `lev_${key}_flip`, patch: { [key]: !AI_PROFILES[BASE][key] } });
}
for (const v of variants) AI_PROFILES[v.id] = { ...AI_PROFILES[BASE], id: v.id, ...v.patch };

const rows = [];
const t0 = Date.now();
for (const v of variants) {
  let wins = 0, played = 0, failed = 0;
  for (let g = 0; g < GAMES; g++) {
    const varFirst = g % 2 === 0; // 좌석 0·2에 변형 팀을 번갈아 배치
    const seats = varFirst ? [v.id, BASE, v.id, BASE] : [BASE, v.id, BASE, v.id];
    try {
      const r = await adapter.runGame({ seed: 7000 + g, seatPersonas: seats });
      const varSeats = varFirst ? [0, 2] : [1, 3];
      const share = r.winners.filter((s) => varSeats.includes(s)).length / r.winners.length;
      wins += share; played++;
    } catch (e) { failed++; }
  }
  const [lo, hi] = wilson(wins, played);
  rows.push({ label: v.label, rate: wins / played, lo, hi, played, failed });
  console.log(`${v.label.padEnd(34)} ${(wins / played * 100).toFixed(1)}%  [${(lo * 100).toFixed(1)}, ${(hi * 100).toFixed(1)}]  n=${played}${failed ? ' 실패=' + failed : ''}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}

const md = [
  `# 티츄 AI 레버 실험`,
  ``,
  `기준: \`${BASE}\` 팀과 대결(변형 팀 승률, 50%가 동일). 변형당 ${GAMES}판, 좌석 교대, 95% 윌슨 CI. CI가 50%를 포함하면 영향 없음으로 본다.`,
  ``,
  `| 변형 | 승률 | 95% CI | 판수 | 유의 |`,
  `|---|---|---|---|---|`,
  ...rows.map((r) => `| ${r.label} | ${(r.rate * 100).toFixed(1)}% | [${(r.lo * 100).toFixed(1)}, ${(r.hi * 100).toFixed(1)}] | ${r.played} | ${r.lo > 0.5 ? '▲ 유리' : r.hi < 0.5 ? '▼ 불리' : '·'} |`),
  ``,
].join('\n');
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, md); console.log('저장:', OUT); }
