// Daily seed: one number per tournament fixes, for every player, each spot's scene variant, the weather (and whether it
// changes during the day), the fish living at each spot, and where the day's monster is.
// Caught fish leave their slot for a while; a new one (next generation of that slot) moves in after REFILL_MS.
import { rng, hashStr, SPECIES, SPECIES_INDEX } from './rules.js';
import { LAKES } from './lakes.js';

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

// ROM fish (handoff 4): each spot gets one of Bassin's lake-0 zone pools per day; a fish takes a random slot of
// the pool for its type 0-3 → speed (2:3:4:5) and fight strength (0-1 strong, 2-3 weak), hidden from the player.
// Our lakes ignore the pools' size limits: weight is rolled open-ended and the size class follows from it.
export const ROM_POOLS = [
  [0x00, 0x00, 0x10, 0x10, 0x62, 0x62, 0x51, 0x51, 0x30, 0x30],
  [0x00, 0x00, 0x00, 0x10, 0x10, 0x10, 0x30, 0x30, 0x30, 0x30],
  [0x00, 0x10, 0x62, 0x62, 0x62, 0x62, 0x62, 0x30, 0x30, 0x30],
  [0x00, 0x10, 0x51, 0x51, 0x51, 0x51, 0x51, 0x51, 0x51, 0x52],
  [0x01, 0x01, 0x01, 0x11, 0x11, 0x11, 0x51, 0x51, 0x52, 0x52],
  [0x62, 0x62, 0x62, 0x62, 0x51, 0x51, 0x52, 0x30, 0x30, 0x30],
  [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x10, 0x10, 0x10],
];
export const SIZE_LB = [[0.5, 1.5], [1.5, 2.5], [2.5, 3.5], [3.5, 5], [5, 6.5], [6.5, 8], [8, 10], [10, Infinity]];
export const sizeOf = lb => SIZE_LB.findIndex(([lo, hi]) => lb < hi);   // size class from weight (7 = 10 lb and up)
export const LB_MEAN = 1.8;                // weight = 0.5 + exponential(mean 1.8): open-ended, bigger = rarer
export const BIG_SIZE = 5;                 // 6.5 lb+: usually a home of its own
export const zoneFor = (tid, spotId) => Math.floor(R(tid, 'zone', spotId)() * ROM_POOLS.length);   // random pool per spot per day
// how many fish live at a spot today: 1-5 (tid optional for old callers: then 3)
export const slotsFor = (spot, tid) => tid ? 1 + Math.floor(R(tid, 'count', spot.id)() * 5) : 3;
// shared home areas at a spot today: 1-5; big fish mostly get their own (home id 100 + slot)
export const homesFor = (tid, spotId) => 1 + Math.floor(R(tid, 'homes', spotId)() * 5);
function homeOf(tid, spotId, slot, size) {
  const r = R(tid, 'home', spotId, slot);
  if (size >= BIG_SIZE && r() < 0.8) return 100 + slot;
  return Math.floor(r() * homesFor(tid, spotId));
}

// the day's monster: one spot, slot 0, first generation only
export function monsterSpot(tid, lakeId) { const s = LAKES[lakeId].spots; return s[Math.floor(R(tid, 'monster')() * s.length)].id; }

// the fish in one slot (deterministic). gen = how many times this slot has been fished out today.
export function slotFish(tid, lakeId, spot, slot, gen) {
  if (!spot) return null; const spotId = spot.id;
  const r = R(tid, 'fish', spotId, slot, gen), sp = SPECIES_INDEX.largemouth_bass;   // ROM pools are bass
  const pool = ROM_POOLS[zoneFor(tid, spotId)], type = pool[Math.floor(r() * pool.length)] & 15;   // the pool picks the type only
  // weight: no upper limit on any lake, every pound rarer than the last (10 lb+ about 1 in 200, 14 lb+ about 1 in 2000)
  let lb = Math.round((0.5 + LB_MEAN * -Math.log(1 - r())) * 10) / 10, monster = false;
  let size = sizeOf(lb);
  if (slot === 0 && gen === 0 && monsterSpot(tid, lakeId) === spotId) {   // the day's monster: well past the trophy range
    const top = SPECIES[sp].classes[2][1]; lb = Math.round(top * (1.35 + r() * 0.55) * 10) / 10; size = 7; monster = true;
  }
  const cls = size >= 6 ? 2 : size >= 4 ? 1 : 0;                         // old 3-class scale, kept for the server rows
  const stamina = Math.round(lb * 5 * (type < 2 ? 1.25 : 0.8));          // ROM strength 10 (types 0-1) vs 5 (2-3)
  return { id: `${spotId}#${slot}#${gen}`, slot, gen, sp, cls, size, type, lb, stamina, monster, home: monster ? 100 + slot : homeOf(tid, spotId, slot, size) };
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
  for (let s = 0; s < slotsFor(spot, tid); s++) {
    const e = m[`${spotId}#${s}`];
    if (e && now - e.at < REFILL_MS) continue;
    const f = slotFish(tid, lakeId, spot, s, e ? e.gen : 0); if (f) out.push(f);
  }
  return out;
}
