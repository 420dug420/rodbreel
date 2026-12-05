// Daily seed: one number per tournament fixes, for every player, each spot's scene variant, the weather (and whether it
// changes during the day), the fish living at each spot, and where the day's monster is.
// Caught fish leave their slot for a while; a new one (next generation of that slot) moves in after REFILL_MS.
import { rng, hashStr, SPECIES, SPECIES_INDEX, rollWeight } from './rules.js';
import { LAKES, CLASS_ODDS } from './lakes.js';

export const REFILL_MS = 20 * 60000;
export const seedFor = tid => hashStr('tournament:' + tid);
const R = (tid, ...k) => rng(hashStr(seedFor(tid) + ':' + k.join(':')));

// one scene variant per spot per day
export function variantFor(tid, spotId, pool) { return pool[Math.floor(R(tid, 'variant', spotId)() * pool.length)]; }

// weather: sunny, overcast, light rain, rain or fog (indices into WEATHER); ~40% of days change once, between 11:00 and 17:00
export const DAY_WEATHER = [1, 2, 3, 4, 7];
export function weatherPlan(tid) {
  const r = R(tid, 'weather'), w0 = DAY_WEATHER[Math.floor(r() * DAY_WEATHER.length)];
  if (r() >= 0.4) return { start: w0, change: null };
  let w1 = DAY_WEATHER[Math.floor(r() * DAY_WEATHER.length)]; if (w1 === w0) w1 = DAY_WEATHER[(DAY_WEATHER.indexOf(w0) + 1) % DAY_WEATHER.length];
  return { start: w0, change: { hour: 11 + Math.floor(r() * 7), to: w1 } };
}
export function weatherAt(tid, hour) { const p = weatherPlan(tid); return p.change && hour >= p.change.hour ? p.change.to : p.start; }
// how weather moves fish (bite chance multiplier): overcast / drizzle best, bright sun worst
export const WEATHER_BITE = { 1: 0.8, 2: 1.15, 3: 1.25, 4: 1.1, 7: 1.0 };

// how many fish live at a spot (open water fewer)
export const slotsFor = spot => Math.max(3, Math.round(3 + (spot.chance || 0.3) * 6));

// the day's monster: one spot, slot 0, first generation only
export function monsterSpot(tid, lakeId) { const s = LAKES[lakeId].spots; return s[Math.floor(R(tid, 'monster')() * s.length)].id; }

// the fish in one slot (deterministic). gen = how many times this slot has been fished out today.
export function slotFish(tid, lakeId, spot, slot, gen) {
  if (!spot) return null; const spotId = spot.id;
  const r = R(tid, 'fish', spotId, slot, gen);
  const opts = Object.entries(spot.weights || {}).filter(([id]) => id in SPECIES_INDEX).map(([id, w]) => [SPECIES_INDEX[id], w]);
  if (!opts.length) return null;
  let x = r() * opts.reduce((s, o) => s + o[1], 0), sp = opts[0][0];
  for (const [i, w] of opts) if ((x -= w) < 0) { sp = i; break; }
  const odds = CLASS_ODDS[LAKES[lakeId].tier], c = r(); let cls = c < odds[0] ? 0 : c < odds[0] + odds[1] ? 1 : 2;
  let lb = rollWeight(sp, cls, r), monster = false;
  if (slot === 0 && gen === 0 && monsterSpot(tid, lakeId) === spotId) {   // always a bass (only bass score), well past its trophy range
    const bass = opts.filter(([i]) => /_bass$/.test(SPECIES[i].id) && SPECIES[i].id !== 'rock_bass').sort((a, b) => b[1] - a[1]);
    sp = bass.length ? bass[0][0] : SPECIES_INDEX.largemouth_bass; cls = 2;
    const top = SPECIES[sp].classes[2][1]; lb = Math.round(top * (1.35 + r() * 0.55) * 10) / 10; monster = true;
  }
  return { id: `${spotId}#${slot}#${gen}`, slot, gen, sp, cls, lb, stamina: Math.round(lb * 5), monster };
}

// caught-slot bookkeeping (this browser; a server version would share it between players)
const CK = tid => 'bassgame.caught.' + tid;
function caughtMap(tid) { try { return JSON.parse(localStorage.getItem(CK(tid)) || '{}'); } catch { return {}; } }
export function markCaught(tid, spotId, slot) {
  const m = caughtMap(tid), k = `${spotId}#${slot}`, e = m[k] || { gen: 0 };
  m[k] = { gen: e.gen + 1, at: Date.now() }; try { localStorage.setItem(CK(tid), JSON.stringify(m)); } catch {}
}
// fish present at a spot right now (slots still empty after a catch are skipped)
export function spotFishNow(tid, lakeId, spot, now = Date.now()) {
  if (!spot) return []; const spotId = spot.id;
  const m = caughtMap(tid), out = [];
  for (let s = 0; s < slotsFor(spot); s++) {
    const e = m[`${spotId}#${s}`];
    if (e && now - e.at < REFILL_MS) continue;
    const f = slotFish(tid, lakeId, spot, s, e ? e.gen : 0); if (f) out.push(f);
  }
  return out;
}
