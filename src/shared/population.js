// Daily seed: one number per tournament fixes, for every player, each spot's scene variant, the weather (and whether it
// changes during the day), the fish living at each spot, and where the day's monster is.
// Caught fish leave their slot for a while; a new one (next generation of that slot) moves in after REFILL_MS.
import { rng, hashStr, SPECIES, SPECIES_INDEX, localParts } from './rules.js';
import { LAKES } from './lakes.js';

export const REFILL_MS = 20 * 60000;
export const seedFor = tid => hashStr('tournament:' + tid);
const R = (tid, ...k) => rng(hashStr(seedFor(tid) + ':' + k.join(':')));

// one scene variant per spot per day
export function variantFor(tid, spotId, pool) { return pool[Math.floor(R(tid, 'variant', spotId)() * pool.length)]; }

// weather (ROM-style): the day starts from a weighted table, then changes 1-3 times at seeded hours through a
// transition table. Indices into WEATHER: 1 sunny, 2 overcast, 3 light rain, 4 rain, 5 windy, 6 storm, 7 fog.
export const DAY_WEATHER = [1, 2, 3, 4, 5, 6, 7];
const START = { 1: 20, 2: 20, 3: 15, 4: 12, 5: 15, 6: 6, 7: 12 };                 // balanced; storms now and then
const NEXT = { 1: { 2: 5, 5: 3, 7: 2 }, 2: { 1: 3, 3: 4, 5: 2, 4: 1 }, 3: { 4: 4, 2: 4, 6: 2 }, 4: { 6: 3, 3: 5, 2: 2 },
  5: { 1: 3, 2: 4, 6: 3 }, 6: { 4: 6, 2: 4 }, 7: { 1: 5, 2: 5 } };
const pickW = (tab, x) => { const e = Object.entries(tab), t = e.reduce((s, [, w]) => s + w, 0); let v = x * t; for (const [k, w] of e) if ((v -= w) < 0) return +k; return +e[0][0]; };
export function weatherPlan(tid) {
  const r = R(tid, 'weather2'), start = pickW(START, r()), n = 1 + Math.floor(r() * 3), hours = new Set();
  while (hours.size < n) hours.add(6 + Math.floor(r() * 14));                     // between 06:00 and 19:00
  let w = start; const changes = [...hours].sort((a, b) => a - b).map(hour => ({ hour, to: (w = pickW(NEXT[w], r())) }));
  return { start, changes };
}
// the tournament day runs 21:00 → 21:00, so 21:00-23:59 is its start, before any change
export function weatherAt(tid, hour) {
  const p = weatherPlan(tid), h = hour >= 21 ? -1 : hour; let w = p.start;
  for (const c of p.changes) if (h >= c.hour) w = c.to;
  return w;
}
// how weather moves fish (bite chance multiplier): overcast / drizzle best, bright sun worst
export const WEATHER_BITE = { 1: 0.8, 2: 1.15, 3: 1.25, 4: 1.1, 5: 0.95, 6: 0.9, 7: 1.0 };
// ROM: weather adds -2..+2 fish to each school. Spots have 1-5 fish, so with weather 1-7 (7 only when a 5-fish spot
// gets the best weather).
export const WEATHER_FISH = { 1: -1, 2: 1, 3: 2, 4: 1, 5: 0, 6: -2, 7: 0 };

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
export const slotsFor = (spot, tid, now = Date.now()) => {
  if (!tid) return 3;
  const base = 1 + Math.floor(R(tid, 'count', spot.id)() * 5), w = weatherAt(tid, localParts(now).h);
  return Math.max(1, Math.min(7, base + (WEATHER_FISH[w] || 0)));
};
// shared home areas at a spot today: 1-5; big fish mostly get their own (home id 100 + slot)
export const homesFor = (tid, spotId) => 1 + Math.floor(R(tid, 'homes', spotId)() * 5);
function homeOf(tid, spotId, slot, size) {
  const r = R(tid, 'home', spotId, slot);
  if (size >= BIG_SIZE && r() < 0.8) return 100 + slot;
  return Math.floor(r() * homesFor(tid, spotId));
}

// the day's monster: one spot, slot 0, first generation only. It lasts: every angler it gets away from (once each per day)
// makes it MONSTER_GROW times heavier, up to MONSTER_MAX_LB; it moves to a new spot each day; landing it starts a new one.
export const MONSTER_GROW = 1.1, MONSTER_MAX_LB = 99;
export function monsterTitle(m) {
  let n = []; try { n = typeof m.names === 'string' ? JSON.parse(m.names) : m.names || []; } catch {}
  return !n.length ? '' : n.length === 1 ? `THE ONE THAT GOT AWAY FROM ${n[0]}` : `THE ONE THAT GOT AWAY FROM ${n.length} OF YOU`;
}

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
  for (let s = 0; s < slotsFor(spot, tid, now); s++) {
    const e = m[`${spotId}#${s}`];
    if (e && now - e.at < REFILL_MS) continue;
    const f = slotFish(tid, lakeId, spot, s, e ? e.gen : 0); if (f) out.push(f);
  }
  return out;
}
