// 영지 모드 화면 도우미(shogun/js/domain-util.js) 단위 검증. 사용: node tests/shogun-domain-util-unit.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const U = require('../shogun/js/domain-util.js');
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// ---------- fitView(points, aspect, pad) ----------
// points = [[x,y],...], aspect = 너비/높이. 반환 [x0, y0, w, h]:
//  1) 점들의 최소·최대에서 pad만큼 사방으로 넓힌 상자에서 시작
//  2) 그 상자의 w/h가 aspect보다 작으면 너비를 w = h*aspect로 늘리고 가운데 맞춤(x0를 양쪽 반씩 당김)
//     크면 높이를 h = w/aspect로 늘리고 가운데 맞춤
{
  const v = U.fitView([[0, 0], [100, 50]], 2, 10); // 상자 120×70 → 120/70 < 2 → 너비 140
  check('fitView 너비 늘림', near(v[2], 140) && near(v[3], 70) && near(v[0], -20) && near(v[1], -10), JSON.stringify(v));
  const v2 = U.fitView([[0, 0], [100, 50]], 1, 0); // 상자 100×50 → 높이 100
  check('fitView 높이 늘림', near(v2[2], 100) && near(v2[3], 100) && near(v2[0], 0) && near(v2[1], -25), JSON.stringify(v2));
  const v3 = U.fitView([[5, 5]], 1, 3);
  check('fitView 점 하나', near(v3[0], 2) && near(v3[1], 2) && near(v3[2], 6) && near(v3[3], 6), JSON.stringify(v3));
  check('fitView 비율 지킴', near(U.fitView([[3, 9], [40, 11], [17, 60]], 0.75, 4)[2] / U.fitView([[3, 9], [40, 11], [17, 60]], 0.75, 4)[3], 0.75));
}

// ---------- spreadBoxes(points, W, H, width, height) ----------
// 상자(폭 W·높이 H, 기준점 = 아래 가운데 → 상자는 x-W/2..x+W/2, y-H..y)가 겹치지 않게 서로 밀어낸다.
// 원본 배열은 바꾸지 않고 새 [[x,y],...]를 돌려준다. 모든 점은 W/2 ≤ x ≤ width−W/2, H ≤ y ≤ height 안.
// 겹침이 없으면 (화면 안인 한) 위치 그대로.
{
  const pts = [[100, 200], [300, 200]];
  const r = U.spreadBoxes(pts, 60, 80, 400, 400);
  check('안 겹치면 그대로', near(r[0][0], 100) && near(r[1][0], 300) && near(r[0][1], 200));
  check('원본 그대로', pts[0][0] === 100 && r !== pts && r[0] !== pts[0]);
  const many = [[200, 200], [205, 202], [198, 210], [210, 195], [202, 205], [195, 199]];
  const s = U.spreadBoxes(many, 60, 80, 400, 400);
  let overlap = 0;
  for (let a = 0; a < s.length; a++) for (let b = a + 1; b < s.length; b++) if (Math.abs(s[a][0] - s[b][0]) < 60 - 0.5 && Math.abs(s[a][1] - s[b][1]) < 80 - 0.5) overlap++;
  check('겹친 6개를 떼어 냄', overlap === 0, JSON.stringify(s.map((p) => p.map(Math.round))));
  check('화면 안', s.every(([x, y]) => x >= 30 - 1e-9 && x <= 370 + 1e-9 && y >= 80 - 1e-9 && y <= 400 + 1e-9));
  const edge = U.spreadBoxes([[0, 0]], 60, 80, 400, 400);
  check('가장자리 점을 안으로', near(edge[0][0], 30) && near(edge[0][1], 80), JSON.stringify(edge));
}

// ---------- seasonSummary(events) ----------
// 엔진 resolve()가 돌려준 사건 목록에서 계절 결산 한 줄 재료를 뽑는다.
//  grew = 개발 완성 [{prov, line, lv, craft}] (사건 순서대로)
//  fell = 뚫린 침공 [{prov, line(무너진 줄기 or null), plunder}]
//  held = 막아 낸 침공 수, gold = 징세·수입으로 들어온 금 합계(tax.gold + income.gold), spent = 개발에 쓴 금 합계, cancelled = 취소된 개발 수
{
  const ev = [
    { type: 'slot', kind: 'tax' }, { type: 'tax', prov: 0, gold: 3 }, { type: 'tax', prov: 2, gold: 2 },
    { type: 'build', prov: 1, line: 'farm', lv: 2, cost: 3, craft: true }, { type: 'cancel', prov: 4, kind: 'build', need: 4 },
    { type: 'build', prov: 3, line: 'fort', lv: 1, cost: 4, craft: false },
    { type: 'raid', prov: 3, hold: true, fell: null, plunder: 0 }, { type: 'raid', prov: 5, hold: false, fell: 'market', plunder: 2 },
    { type: 'raid', prov: 0, hold: false, fell: null, plunder: 1 }, { type: 'income', gold: 2 }, { type: 'upkeep', gold: 2, need: 2, cut: 0 },
  ];
  const r = U.seasonSummary(ev);
  check('grew', JSON.stringify(r.grew) === JSON.stringify([{ prov: 1, line: 'farm', lv: 2, craft: true }, { prov: 3, line: 'fort', lv: 1, craft: false }]), JSON.stringify(r.grew));
  check('fell', JSON.stringify(r.fell) === JSON.stringify([{ prov: 5, line: 'market', plunder: 2 }, { prov: 0, line: null, plunder: 1 }]), JSON.stringify(r.fell));
  check('held·gold·spent·cancelled', r.held === 1 && r.gold === 7 && r.spent === 7 && r.cancelled === 1, JSON.stringify(r));
  const z = U.seasonSummary([]);
  check('빈 계절', z.grew.length === 0 && z.fell.length === 0 && z.held === 0 && z.gold === 0 && z.spent === 0 && z.cancelled === 0);
}

console.log(`SHOGUN DOMAIN UTIL: ${fail ? 'FAIL' : 'PASS'} (${pass}/${pass + fail})`);
process.exit(fail ? 1 : 0);
