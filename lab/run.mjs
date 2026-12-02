// 사용법: node lab/run.mjs --game <id> [--games N] [--seed S] [--budget SEC] [--seats N] [--adapter-dir DIR] [--out-dir DIR] [--date yyyymmdd]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runExperiment } from './core/runner.mjs';
import { analyze } from './core/metrics.mjs';
import { writeReport } from './core/report.mjs';

export const LAB_DIR = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(LAB_DIR, '..');
export const loadConfig = () => JSON.parse(fs.readFileSync(path.join(LAB_DIR, 'config.json'), 'utf8'));

export async function loadAdapter(file) {
  const mod = await import(pathToFileURL(path.resolve(file)).href);
  return mod.default;
}

/** 어댑터 하나를 측정하고 리포트를 쓴다 → { analysis, files } */
export async function runOne(adapter, cfg, opts = {}) {
  if (opts.budget) cfg = { ...cfg, timeBudgetSec: opts.budget };
  const raw = await runExperiment(adapter, cfg, opts);
  const analysis = analyze(raw, cfg);
  const outDir = path.resolve(opts.outDir ?? path.join(ROOT, cfg.reportDir));
  const files = writeReport(analysis, outDir, opts.date);
  return { analysis, files };
}

export function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2);
    o[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  }
  return o;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const a = parseArgs(process.argv.slice(2));
  if (!a.game || a.game === true) { console.error('사용법: node lab/run.mjs --game <id> [--games N] [--seed S]'); process.exit(2); }
  const cfg = loadConfig();
  const dir = path.resolve(a['adapter-dir'] || path.join(LAB_DIR, 'adapters'));
  const file = path.join(dir, `${a.game}.mjs`);
  if (!fs.existsSync(file)) { console.error(`어댑터 없음: ${file}`); process.exit(2); }
  const adapter = await loadAdapter(file);
  const { analysis, files } = await runOne(adapter, cfg, {
    games: a.games ? Number(a.games) : undefined, seed: a.seed ? Number(a.seed) : undefined,
    budget: a.budget ? Number(a.budget) : undefined,
    seats: a.seats ? Number(a.seats) : undefined, outDir: a['out-dir'], date: a.date,
  });
  console.log(`${{ pass: "합격", fail: "불합격", inconclusive: "판정 보류" }[analysis.verdict]}: ${analysis.interpretation}`);
  console.log(`리포트: ${path.relative(process.cwd(), files.md)}`);
  console.log(`JSON: ${path.relative(process.cwd(), files.json)}`);
}
