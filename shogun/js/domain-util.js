(function (root) {
  'use strict';

  // 점들을 pad만큼 둘러싼 상자를 화면 비율(aspect = 너비/높이)에 맞춰 가운데로 넓힌다. 반환 [x0, y0, w, h]
  function fitView(points, aspect, pad) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of points) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    let x0 = minX - pad, y0 = minY - pad, w = maxX - minX + 2 * pad, h = maxY - minY + 2 * pad;
    if (w / h < aspect) { const nw = h * aspect; x0 -= (nw - w) / 2; w = nw; } else { const nh = w / aspect; y0 -= (nh - h) / 2; h = nh; }
    return [x0, y0, w, h];
  }

  // 상자(폭 W·높이 H, 기준점 = 아래 가운데)들이 겹치지 않게 서로 밀어낸다. 화면(width×height) 밖으로는 안 나감.
  function spreadBoxes(points, W, H, width, height) {
    const p = points.map(([x, y]) => [x, y]);
    const clamp = () => { for (const q of p) { q[0] = Math.max(W / 2, Math.min(width - W / 2, q[0])); q[1] = Math.max(H, Math.min(height, q[1])); } };
    clamp();
    for (let it = 0; it < 200; it++) {
      let moved = false;
      for (let a = 0; a < p.length; a++) for (let b = a + 1; b < p.length; b++) {
        const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], ox = W - Math.abs(dx), oy = H - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          moved = true;
          if (ox / W < oy / H) { const m = (dx >= 0 ? 1 : -1) * (ox / 2 + 0.5); p[a][0] -= m; p[b][0] += m; }
          else { const m = (dy >= 0 ? 1 : -1) * (oy / 2 + 0.5); p[a][1] -= m; p[b][1] += m; }
        }
      }
      clamp();
      if (!moved) break;
    }
    return p;
  }

  function seasonSummary(events) {
    const grew = [];
    const fell = [];
    let held = 0;
    let gold = 0;
    let spent = 0;
    let cancelled = 0;

    for (const event of events) {
      if (event.type === 'build') {
        grew.push({ prov: event.prov, line: event.line, lv: event.lv, craft: event.craft });
        spent += event.cost;
      } else if (event.type === 'cancel') {
        cancelled++;
      } else if (event.type === 'raid') {
        if (event.hold) {
          held++;
        } else {
          fell.push({ prov: event.prov, line: event.fell, plunder: event.plunder });
        }
      } else if (event.type === 'tax' || event.type === 'income') {
        gold += event.gold || 0;
      }
    }

    return { grew, fell, held, gold, spent, cancelled };
  }

  const api = { fitView, spreadBoxes, seasonSummary };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DomainUtil = api;
})(typeof self !== 'undefined' ? self : this);
