// 사용법: node lab/run-all.mjs [--games N] [--budget SEC] [--seed S] [--adapter-dir DIR] [--out-dir DIR] [--date yyyymmdd]
// 어댑터 폴더의 *.mjs를 모두 동적 import해 측정하고 summary.md를 만든다. 없는 게임(config.games 기준)은 경고 후 건너뛴다.
import fs from 'node:fs';
import path from 'node:path';
import { LAB_DIR, ROOT, loadConfig, loadAdapter, runOne, parseArgs } from './run.mjs';
import { renderSummary, yyyymmdd } from './core/report.mjs';

const a = parseArgs(process.argv.slice(2));
const cfg = loadConfig();
const dir = path.resolve(a['adapter-dir'] || path.join(LAB_DIR, 'adapters'));
const outDir = path.resolve(a['out-dir'] || path.join(ROOT, cfg.reportDir));
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.mjs') && !f.startsWith('_')).sort() : [];
const have = new Set(files.map((f) => f.replace(/\.mjs$/, '')));
const skipped = [];
for (const g of cfg.games) if (!have.has(g)) { console.warn(`경고: 어댑터 없음, 건너뜀 — ${g}`); skipped.push(g); }

const analyses = [];
for (const f of files) {
  try {
    const adapter = await loadAdapter(path.join(dir, f));
    const { analysis, files: out } = await runOne(adapter, cfg, {
      games: a.games ? Number(a.games) : undefined, seed: a.seed ? Number(a.seed) : undefined, budget: a.budget ? Number(a.budget) : undefined, outDir, date: a.date,
    });
    analyses.push(analysis);
    console.log(`${{ pass: "합격", fail: "불합격", inconclusive: "판정 보류" }[analysis.verdict]} ${adapter.id}: ${analysis.interpretation} → ${path.relative(process.cwd(), out.md)}`);
  } catch (e) {
    console.warn(`경고: ${f} 실행 실패 — ${e.message}`);
    skipped.push(f.replace(/\.mjs$/, ''));
  }
}
fs.mkdirSync(outDir, { recursive: true });
const summary = path.join(outDir, 'summary.md');
fs.writeFileSync(summary, renderSummary(analyses, skipped));
console.log(`요약: ${path.relative(process.cwd(), summary)}`);
