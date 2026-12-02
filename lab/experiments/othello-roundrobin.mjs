import adapter from '../adapters/othello.mjs';
const P = adapter.personas; const G = 200;
const rows = [];
for (const a of P) { const row = []; for (const b of P) { if (a === b) { row.push('  · '); continue; } let w = 0;
  for (let g = 0; g < G; g++) { const seat = g % 2; const seats = seat ? [b, a] : [a, b]; const r = await adapter.runGame({ seed: 500 + g, seatPersonas: seats }); w += r.winners.includes(seat) ? 1 / r.winners.length : 0; }
  row.push((w / G).toFixed(2)); } rows.push(a.padEnd(14) + row.join(' ')); }
console.log(' '.repeat(14) + P.map((p) => p.slice(0, 4).padStart(4)).join(' ')); console.log(rows.join('\n'));
