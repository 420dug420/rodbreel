// Bite model (shape from the ROM, numbers ours) + the per-cast encounter roll from the art hand-off.
// Pure functions, shared by client and worker.
import { SPECIES, SPECIES_INDEX, rng, hashStr, rollWeight } from './rules.js';
import { LURES, SPOTS } from './tackle.js';
import { LAKES, CLASS_ODDS, spotById, spotType, spotLayer } from './lakes.js';

// Water temperature in °F for a lake / spot / local hour / weather. Deterministic per day.
export function waterTemp(lakeId, spot, hour, weather, tid) {
  const base = LAKES[lakeId].temps[spotLayer(spot)] * 0.4;
  const day = (rng(hashStr('t' + tid))() - 0.5) * 6;
  const sun = [2, 3, -1, -2, -3, 0, -4, -1][weather] ?? 0;
  const diurnal = Math.sin(((hour - 9) / 24) * Math.PI * 2) * 3;
  return Math.round((base + day + sun + diurnal) * 10) / 10;
}

// Activity 0..70: peaks at 76°F, falls 2.5 per °F away (ROM slope: 1 raw step = 0.4°F).
export function activity(tempF) { return Math.max(0, Math.round(70 - Math.abs(tempF - 76) * 2.5)); }

// Interest of one fish toward the current presentation. ctx: { tempF, hour, spotType, lureIdx, color, rhythm 0..40 }
export function interest(sp, cls, ctx) {
  const lure = LURES[ctx.lureIdx], sid = SPECIES[sp].id;
  let v = activity(ctx.tempF) - SPECIES[sp].shy[cls];
  v += lure.spot[SPOTS[ctx.spotType].id] || 0;
  v += lure.species[sid] || 0;
  const warm = ctx.tempF >= 64 && ctx.tempF < 88;
  if ((ctx.color === 0) === warm) v += 20;                 // bright in warm water, natural in cold
  if (ctx.hour < 8 || ctx.hour >= 18) v += 20;             // dawn / evening feed (real local time)
  v += ctx.rhythm || 0;
  return Math.max(0, Math.min(131, v));
}

// One roll per eligible cast (hand-off rule). Spawn chance is the spot's, nudged by fish activity.
// Species = spot weights × how much each species likes this lure. Returns null when nothing shows up.
export function rollCast({ lakeId, spotId, lureIdx, color, tempF, hour }, seed) {
  const r = rng(seed), spot = spotById(lakeId, spotId);
  if (!spot) return null;
  const act = activity(tempF);
  if (r() >= spot.chance * (0.75 + act / 140)) return null;            // 0.75× when dead cold, 1.25× at peak
  const st = spotType(spot), lure = LURES[lureIdx];
  const opts = Object.entries(spot.weights).filter(([id]) => id in SPECIES_INDEX)
    .map(([id, w]) => [SPECIES_INDEX[id], w * (1 + (lure.species[id] || 0) / 40)]);
  const total = opts.reduce((s, o) => s + o[1], 0);
  let x = r() * total, sp = opts[0][0];
  for (const [i, w] of opts) if ((x -= w) < 0) { sp = i; break; }
  const odds = CLASS_ODDS[LAKES[lakeId].tier];
  const c = r(), cls = c < odds[0] ? 0 : c < odds[0] + odds[1] ? 1 : 2;
  const lb = rollWeight(sp, cls, r);
  return { sp, cls, lb, stamina: Math.round(lb * 5), spotType: st };
}
