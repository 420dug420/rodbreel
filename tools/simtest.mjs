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

// ---- fight (shared/fight.js): a "reasonable" bot player. Reels all the time, pulls with the rod now and then,
// and on a run lets go of everything (75% notice it, after 15-40 frames). Landing rate by weight, how fights end.
import { strainStep, startRun, SLACK_FRAMES, RUN } from '../src/shared/fight.js';
import { minFightMs } from '../src/shared/rules.js';
function fight(lb, type, rnd) {
  const max = Math.round(lb * 5 * (type < 2 ? 1.25 : 0.8));
  const F = { lb, max, st: max, run: 0, runT: 0, d: 30 + rnd() * 30, strainT: 0 };
  let nextRun = RUN.firstMin + rnd() * RUN.firstRand, slack = 0, t = 0, rod = 0, notice = -1;
  while (t < 60 * 600) {
    t++;
    if (F.run) { if (--F.runT <= 0) { F.run = 0; nextRun = RUN.gapMin + rnd() * RUN.gapRand; notice = -1; } }
    else if (--nextRun <= 0) { if (startRun(F, rnd)) notice = rnd() < 0.75 ? 15 + Math.floor(rnd() * 25) : 1e9; else nextRun = 120; }
    if (t % 60 === 0) rod = rnd();
    const backOff = F.run && --notice <= 0;
    const reel = !backOff, ry = !backOff && rod < 0.5 ? 1 : 0, rx = !backOff && rod >= 0.5 && rod < 0.8 ? 1 : 0;
    const out = strainStep(F, reel, rx, ry, rnd, false); if (out) return out;
    if (!reel) { if (++slack >= SLACK_FRAMES) return 'slack'; } else slack = 0;
    const tired = 0.45 + 0.55 * Math.max(0, F.st) / F.max;
    if (F.run) F.d += 0.1 * tired; else if (reel) F.d -= 0.07;
    if (F.d <= 6 && t * 1000 / 60 >= minFightMs(F.max)) return 'landed';
    if (F.d < 6) F.d = 6;
  }
  return 'timeout';
}
{
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (const lb of [1, 2, 4, 6, 8, 10, 12, 16]) {
    const res = {}; for (let i = 0; i < 2000; i++) { const o = fight(lb, i % 4, rnd); res[o] = (res[o] || 0) + 1; }
    console.log(`fight ${String(lb).padStart(2)} lb: landed ${(res.landed || 0) / 20}%  escape ${(res.escape || 0) / 20}%  snap ${(res.snap || 0) / 20}%  slack ${(res.slack || 0) / 20}%`);
  }
}
