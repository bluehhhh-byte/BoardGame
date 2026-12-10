// v7 황금 시험: v8 옵션을 끈 판은 v7과 결과가 완전히 같아야 한다.
// 기록: node tests/shogun-campaign-golden.mjs --write   확인: node tests/shogun-campaign-golden.mjs
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const C = require('../shogun/js/campaign.js');
const B = require('../shogun/js/campaign-bot.js');
const FILE = new URL('./fixtures/campaign-v7-golden.json', import.meta.url);
const N = 300;
const rows = [];
for (let s = 1; s <= N; s++) {
  for (const pick of ['smart', 'random']) {
    const r = B.playRun({ seed: s * 7919 }, { pick });
    rows.push([s, pick, r.win ? 1 : 0, r.act, r.floor, r.score, r.deckSize, r.relics.join(','), r.comebacks].join('|'));
  }
}
if (process.argv.includes('--write')) {
  fs.writeFileSync(FILE, JSON.stringify(rows, null, 0).replace(/","/g, '",\n"') + '\n');
  console.log(`기록: ${rows.length}판`);
} else {
  const want = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  let bad = 0;
  rows.forEach((r, i) => { if (r !== want[i]) { if (bad < 5) console.log('다름:', want[i], '→', r); bad++; } });
  console.log(bad ? `FAIL v7 황금 시험: ${bad}/${rows.length}판 다름` : `PASS v7 황금 시험: ${rows.length}판 동일`);
  if (bad) process.exit(1);
}
