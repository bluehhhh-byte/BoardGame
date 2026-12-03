import fs from 'node:fs';
import path from 'node:path';
import { recoveryCriterion } from '../core/metrics.mjs';
const cfg = JSON.parse(fs.readFileSync('lab/config.json', 'utf8'));
const dirs = process.argv.slice(2);
const KO = { pass: '합격', fail: '불합격', inconclusive: '보류' };
for (const d of dirs) for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.json') && !x.startsWith('summary')).sort()) {
  const j = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'));
  const others = j.criteria.filter((c) => !c.id.startsWith('recovery'));
  const rec = Object.entries(cfg.thresholds.recoveryMin).map(([k, t]) => recoveryCriterion(j.recovery, k, t));
  const all = [...others, ...rec];
  const v = all.some((c) => c.verdict === 'fail') ? 'fail' : all.some((c) => c.verdict === 'inconclusive') ? 'inconclusive' : 'pass';
  const oldRec = j.criteria.filter((c) => c.id.startsWith('recovery')).map((c) => `${c.value === null ? 'n/a' : c.value.toFixed(2)}${c.verdict === 'pass' ? '✓' : c.verdict === 'fail' ? '✗' : '?'}`).join('/');
  const newRec = rec.map((c) => `${c.value === null ? 'n/a' : c.value.toFixed(2)}${c.verdict === 'pass' ? '✓' : c.verdict === 'fail' ? '✗' : '?'}`).join('/');
  console.log(`${(j.game + ' ' + f.replace(/^.*?-(\w+)\.json$/, '$1')).padEnd(26)} recovery 최솟값 ${oldRec.padEnd(18)} → 최댓값 ${newRec.padEnd(18)} | 전체 ${KO[j.verdict]} → ${KO[v]}`);
}
