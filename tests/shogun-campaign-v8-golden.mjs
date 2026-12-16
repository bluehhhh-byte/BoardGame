// v8 황금 시험: 버릇 학습(적응)을 끈 v8 판은 적응 기능을 넣기 전 v8과 결과가 완전히 같아야 한다.
// 기록: node tests/shogun-campaign-v8-golden.mjs --write   확인: node tests/shogun-campaign-v8-golden.mjs
// 정본: docs/spec/shogun-campaign-adapt.md §6 '스위치 끔 = 지금 v8'
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const C = require('../shogun/js/campaign.js');
const B = require('../shogun/js/campaign-bot.js');
const FILE = new URL('./fixtures/campaign-v8-golden.json', import.meta.url);
const N = 300;
const HK = Object.keys(C.HOUSES);
const rows = [];
for (let s = 1; s <= N; s++) {
  for (const target of ['smart', 'strip']) {
    const r = B.playRun({ seed: s * 7919, mode: 'v8', house: HK[s % HK.length] }, { target });
    rows.push([s, target, r.win ? 1 : 0, r.act, r.floor, r.score, r.deckSize, r.relics.join(','), r.comebacks].join('|'));
  }
}
if (process.argv.includes('--write')) {
  fs.writeFileSync(FILE, JSON.stringify(rows, null, 0).replace(/","/g, '",\n"') + '\n');
  console.log(`기록: ${rows.length}판`);
} else {
  const want = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  let bad = 0;
  rows.forEach((r, i) => { if (r !== want[i]) { if (bad < 5) console.log('다름:', want[i], '→', r); bad++; } });
  console.log(bad ? `FAIL v8 황금 시험: ${bad}/${rows.length}판 다름` : `PASS v8 황금 시험: ${rows.length}판 동일`);
  if (bad) process.exit(1);
}
