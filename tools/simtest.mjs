// Balance check for lake_01: encounter odds per spot and what gets caught. Run: node tools/simtest.mjs
import { rollCast, interest, activity, waterTemp } from '../src/shared/bite.js';
import { SPECIES, scoreLb } from '../src/shared/rules.js';
import { LURES } from '../src/shared/tackle.js';
import { LAKES, OPEN_WATER, spotType } from '../src/shared/lakes.js';
const lakeId = 'lake_01', N = 4000;
for (const spot of [...LAKES[lakeId].spots, OPEN_WATER]) {
  let hits = 0, tot = 0; const by = {};
  for (let i = 0; i < N; i++) {
    const f = rollCast({ lakeId, spotId: spot.id, lureIdx: i % LURES.length, color: 0, tempF: 68, hour: 12 }, (i * 2654435761) >>> 0);
    if (!f) continue; hits++; tot += f.lb; by[SPECIES[f.sp].id] = (by[SPECIES[f.sp].id] || 0) + 1;
  }
  console.log(`${spot.id.padEnd(16)} encounter ${(100 * hits / N).toFixed(0)}%  avg ${(tot / hits).toFixed(1)}lb  ` + Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k.split('_')[0]} ${(100 * v / hits).toFixed(0)}%`).join(' '));
}
console.log('activity:', [50, 60, 68, 76, 84].map(t => `${t}F=${activity(t)}`).join(' '));
// expected day: 25 casts at mixed spots, best-5 counted weight
const spots = LAKES[lakeId].spots, totals = [];
for (let k = 0; k < 2000; k++) {
  const got = [];
  for (let i = 0; i < 25; i++) { const f = rollCast({ lakeId, spotId: spots[(k + i) % spots.length].id, lureIdx: (k + i * 3) % 16, color: 0, tempF: 68, hour: 12 }, (k * 977 + i * 31337) >>> 0); if (f && Math.random() < 0.5) got.push(f); }
  totals.push(got.map(scoreLb).sort((a, b) => b - a).slice(0, 5).reduce((s, x) => s + x, 0));
}
totals.sort((a, b) => a - b);
console.log(`25 casts, half of encounters landed: best-5 median ${totals[1000].toFixed(1)} lb, top 1% ${totals[1980].toFixed(1)} lb`);
