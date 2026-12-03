// 전략 연구소 — Node 실행기. 알고리즘은 strategy-lab/core.js(브라우저 워커와 공용).
//
// 사용법:
//   node strategy-lab/train.mjs --game azul|rose [--variants forecast+reserve] [--gens 20] [--pop 16]
//                               [--seeds 40] [--holdout 500] [--seed 1] [--quiet]
//   node strategy-lab/train.mjs --all      # 두 게임의 모든 변형 조합을 학습하고 index.json 을 쓴다
// 결과: strategy-lab/results/<game>/<variantKey>.json (+ 사람이 읽는 .md), strategy-lab/results/index.json
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const Lab = require('./core.js');
// 게임별 엔진·AI 파일. 새 게임은 여기와 strategy-lab/adapters/<게임>.js 를 추가한다.
const FILES = {
  azul: ['azul/js/engine.js', 'azul/js/ai.js'], rose: ['rose-king/js/engine.js', 'rose-king/js/ai.js'],
};
const deps = {};
for (const [eng, ai] of Object.values(FILES)) {
  const E = require(path.join(ROOT, eng)), A = require(path.join(ROOT, ai));
  Object.assign(deps, E.AzulGame ? { AzulEngine: E } : E.RoseGame ? { RoseEngine: E } : {}, A);
}
const adapterDir = path.join(ROOT, 'strategy-lab', 'adapters');
if (fs.existsSync(adapterDir)) {
  for (const f of fs.readdirSync(adapterDir).filter((x) => x.endsWith('.js'))) {
    const ad = require(path.join(adapterDir, f)); // 어댑터는 { files:[엔진, AI], register(Lab, deps) } 형태
    for (const rel of ad.files || []) Object.assign(deps, require(path.join(ROOT, rel)));
    ad.register(Lab);
  }
}
const GAMES = Lab.makeGames(deps);
export const train = (opts, onProgress) => Lab.train(opts, GAMES, onProgress);

export function saveResult(result) {
  const dir = path.join(ROOT, 'strategy-lab', 'results', result.game);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${result.variantKey}.json`);
  fs.writeFileSync(file, JSON.stringify(result, null, 2) + '\n');
  const md = [`# ${result.gameName} 전략 연구 결과 — 변형: ${result.variantKey}`, '',
    `- 학습: ${result.algorithm}, ${result.params.gens}세대 × 후보 ${result.params.pop}개 × 시드 ${result.params.seedsPerGen}개(좌석 교환), ${result.elapsedSec}초`,
    `- 검증(학습에 안 쓴 시드 ${result.holdout.games}판): 학습 AI 승률 **${(result.holdout.winRate * 100).toFixed(1)}%** (95% CI ${(result.holdout.ci95[0] * 100).toFixed(1)}–${(result.holdout.ci95[1] * 100).toFixed(1)}%), 판정: ${result.holdout.verdict}`,
    '', '## 이기는 전략 요약', ...result.insights.map((s) => `- ${s}`), '',
    '## 가중치 (기본 → 학습)', '| 가중치 | 기본 | 학습 |', '|---|---|---|',
    ...Object.keys(result.learned).map((k) => `| ${k} | ${result.baseline[k]} | ${result.learned[k]} |`), ''].join('\n');
  fs.writeFileSync(file.replace(/\.json$/, '.md'), md);
  return file;
}

/** 결과 목록(index.json) 갱신 — 브라우저가 이 파일로 어떤 변형의 학습 결과가 있는지 안다 */
export function writeIndex() {
  const dir = path.join(ROOT, 'strategy-lab', 'results');
  const index = {};
  for (const game of fs.readdirSync(dir)) {
    const gdir = path.join(dir, game);
    if (!fs.statSync(gdir).isDirectory()) continue;
    index[game] = {};
    for (const f of fs.readdirSync(gdir).filter((x) => x.endsWith('.json'))) {
      const r = JSON.parse(fs.readFileSync(path.join(gdir, f), 'utf8'));
      index[game][r.variantKey] = { winRate: r.holdout.winRate, ci95: r.holdout.ci95, verdict: r.holdout.verdict, games: r.holdout.games, createdAt: r.createdAt };
    }
  }
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index, null, 2) + '\n');
}

function combos(keys) {
  const out = [];
  for (let m = 0; m < 1 << keys.length; m++) { const v = {}; keys.forEach((k, i) => { if (m & (1 << i)) v[k] = true; }); out.push(v); }
  return out;
}

const PRESET = { azul: { gens: 30, pop: 20, seeds: 150, holdout: 1500 }, rose: { gens: 15, pop: 16, seeds: 30, holdout: 400 } };
const presetFor = (g) => PRESET[g] || GAMES[g].preset || { gens: 20, pop: 16, seeds: 60, holdout: 600 };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) a[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  const num = (x) => (x === undefined ? undefined : Number(x));
  const jobs = [];
  if (a.all) {
    for (const game of (a.game && a.game !== true ? [a.game] : ['azul', 'rose'])) for (const v of combos(GAMES[game].variants)) jobs.push({ game, variants: v });
  } else if (a.game) jobs.push({ game: a.game, variants: Lab.parseVariants(a.variants) });
  else { console.error('사용법: node strategy-lab/train.mjs --game azul|rose [--variants a+b] [--gens N] [--pop N] [--seeds N] [--holdout N] | --all'); process.exit(2); }
  for (const j of jobs) {
    const p = presetFor(j.game);
    const res = train({ ...j, gens: num(a.gens) ?? p.gens, pop: num(a.pop) ?? p.pop, seeds: num(a.seeds) ?? p.seeds, holdout: num(a.holdout) ?? p.holdout, seed: num(a.seed), quiet: !!a.quiet });
    const file = saveResult(res);
    console.log(`\n[${j.game}/${res.variantKey}] 검증 승률 ${(res.holdout.winRate * 100).toFixed(1)}% CI [${res.holdout.ci95.map((x) => (x * 100).toFixed(1)).join(', ')}] → ${res.holdout.verdict}`);
    for (const s of res.insights) console.log(' • ' + s);
    console.log('저장:', path.relative(ROOT, file));
  }
  writeIndex();
}
