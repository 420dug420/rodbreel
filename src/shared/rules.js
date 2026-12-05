// Shared rules: imported by the client, inlined into the worker by tools/build-worker.mjs.
// Keep this file free of imports and browser/worker APIs.

export const RULES = {
  tz: 'America/Toronto',
  closeHour: 21,          // tournament closes 9pm local
  scoreFish: 5,           // best N fish count toward the day total
  lakes: ['lake_01'],     // cycle order; add lake ids as art arrives (src/shared/lakes.js)
};

// ---- seeded RNG (mulberry32) ----
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---- tournament day ----
// A tournament runs from 21:00 local on day D-1 to 21:00 local on day D; its id is D (YYYY-MM-DD).
export function localParts(ms, tz = RULES.tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute };
}
export function tournamentId(ms) {
  const p = localParts(ms);
  let { y, m, d } = p;
  if (p.h >= RULES.closeHour) { // after close → tomorrow's tournament
    const t = new Date(Date.UTC(y, m - 1, d + 1));
    y = t.getUTCFullYear(); m = t.getUTCMonth() + 1; d = t.getUTCDate();
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
export function dayNumber(tid) { return Math.floor(Date.UTC(+tid.slice(0, 4), +tid.slice(5, 7) - 1, +tid.slice(8, 10)) / 86400000); }
export function lakeFor(tid) { return RULES.lakes[dayNumber(tid) % RULES.lakes.length]; }
export function weatherFor(tid) { const d = [1, 2, 3, 4, 7]; return d[Math.floor(rng(hashStr('weather:' + tid))() * d.length)]; } // start weather; population.js has the full plan

// Shortest fight the server accepts (client waits at the boat until this passes).
export const minFightMs = stamina => Math.max(2500, stamina * 120);

export const WEATHER = ['clear', 'sunny', 'overcast', 'light rain', 'rain', 'windy', 'storm', 'fog'];

// ---- species ----
// ids match the art hand-off (fishing-spots.json, assets/fish/<id>.png).
// classes: 0 small, 1 good, 2 trophy → [min lb, max lb, fold]. fold > 1 makes light fish more likely.
// mult: share of weight that counts toward the top-5 total. Bass only for now: other species bite, are logged, score 0.
export const SPECIES = [
  { id: 'largemouth_bass', name: 'LARGEMOUTH BASS', mult: 1,   classes: [[1.0, 5.8, 1.5], [6.0, 11.8, 1.5], [12.0, 19.8, 1.6]], shy: [10, 30, 50] },
  { id: 'smallmouth_bass', name: 'SMALLMOUTH BASS', mult: 1,   classes: [[1.0, 5.4, 1.5], [5.6, 10.6, 1.5], [5.6, 10.6, 1.5]], shy: [10, 30, 30] },
  { id: 'spotted_bass',    name: 'SPOTTED BASS',    mult: 1,   classes: [[1.0, 5.0, 1.5], [5.2, 9.8, 1.5], [5.2, 9.8, 1.5]], shy: [10, 30, 30] },
  { id: 'black_crappie',   name: 'BLACK CRAPPIE',   mult: 0,   classes: [[0.5, 2.6, 1.6], [2.8, 4.6, 1.6], [2.8, 4.6, 1.6]], shy: [10, 20, 20] },
  { id: 'bluegill',        name: 'BLUEGILL',        mult: 0,   classes: [[0.3, 1.8, 1.6], [2.0, 3.6, 1.6], [2.0, 3.6, 1.6]], shy: [10, 30, 30] },
  { id: 'walleye',         name: 'WALLEYE',         mult: 0,   classes: [[2.0, 7.0, 1.2], [2.0, 7.0, 1.2], [7.2, 13.8, 1.1]], shy: [0, 20, 40] },
  { id: 'northern_pike',   name: 'NORTHERN PIKE',   mult: 0,   classes: [[4.0, 11.8, 1.4], [12.0, 23.8, 1.5], [12.0, 23.8, 1.5]], shy: [0, 10, 20] },
  { id: 'channel_catfish', name: 'CATFISH',         mult: 0,   classes: [[3.0, 11.8, 1.4], [12.0, 27.8, 1.4], [12.0, 27.8, 1.4]], shy: [0, 40, 60] },
  { id: 'yellow_perch',    name: 'YELLOW PERCH',    mult: 0,   classes: [[0.3, 1.4, 1.5], [1.5, 2.6, 1.5], [1.5, 2.6, 1.5]], shy: [5, 20, 20] },
  { id: 'rock_bass',       name: 'ROCK BASS',       mult: 0,   classes: [[0.3, 1.2, 1.5], [1.3, 2.2, 1.5], [1.3, 2.2, 1.5]], shy: [5, 20, 20] },
];
export const SPECIES_INDEX = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));
// Only species with a full art set (surface clips, shadows, catch portrait, weigh-in) are put in the water.
// Add an id here when its art lands. Spots with none of these get largemouth.
export const FULL_ART = ['largemouth_bass'];
export const spotWeights = spot => {
  const w = Object.entries(spot.weights || {}).filter(([id]) => FULL_ART.includes(id));
  return w.length ? w : [['largemouth_bass', 1]];
};
export const isBass = sp => /_bass$/.test(SPECIES[sp].id) && SPECIES[sp].id !== 'rock_bass';
export const scoreLb = c => Math.round(c.lb * SPECIES[c.sp].mult * 10) / 10;   // weight that counts

export function rollWeight(speciesIdx, cls, r) {
  const [lo, hi, spanMul] = SPECIES[speciesIdx].classes[cls];
  const n = Math.round((hi - lo) / 0.2) + 1;           // entries
  const span = Math.max(n, Math.round(n * spanMul));   // >n means folding → small fish more likely
  let i = Math.floor(r() * span);
  if (i >= n) i -= (n - 1);
  if (i >= n) i = n - 1;
  const tenth = Math.floor(r() * 2) / 10;              // 0.0 or 0.1 so weights aren't all even
  return Math.round((lo + i * 0.2 + tenth) * 10) / 10;
}

