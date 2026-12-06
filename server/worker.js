// Cloudflare Worker (free tier), deployed as "rodbreel" → https://rodbreel.420dirtydoug420.workers.dev
// Build with: node tools/build-worker.mjs → server/worker.js, then upload (Cloudflare connector or dashboard).
// Bindings (wrangler.toml or dashboard): Durable Object classes Tournament + Index (SQLite-backed).
//
// Routes
//   GET  /ws?tid&id              presence websocket (positions + catch feed)
//   POST /cast  {tid,id,spotId,lureIdx,color}         one encounter roll per cast at that POI; server decides species + weight
//   POST /land  {tid,id,name,look,fishId}             records a landed fish
//   GET  /me?tid&id              my catches today
//   GET  /board?tid              leaderboard (best 5 per angler)
//   GET  /pending?id             latest closed tournament this angler played and hasn't seen
//   POST /ack   {id,tid}
//   POST /token {code,client_id}   Discord Activity sign-in (needs secret DISCORD_CLIENT_SECRET)

// ---- shared/rules.js ----
// Shared rules: imported by the client, inlined into the worker by tools/build-worker.mjs.
// Keep this file free of imports and browser/worker APIs.

const RULES = {
  tz: 'America/Toronto',
  closeHour: 21,          // tournament closes 9pm local
  scoreFish: 5,           // best N fish count toward the day total
  lakes: ['lake_01'],     // cycle order; add lake ids as art arrives (src/shared/lakes.js)
};

// ---- seeded RNG (mulberry32) ----
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---- tournament day ----
// A tournament runs from 21:00 local on day D-1 to 21:00 local on day D; its id is D (YYYY-MM-DD).
function localParts(ms, tz = RULES.tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute };
}
function tournamentId(ms) {
  const p = localParts(ms);
  let { y, m, d } = p;
  if (p.h >= RULES.closeHour) { // after close → tomorrow's tournament
    const t = new Date(Date.UTC(y, m - 1, d + 1));
    y = t.getUTCFullYear(); m = t.getUTCMonth() + 1; d = t.getUTCDate();
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function dayNumber(tid) { return Math.floor(Date.UTC(+tid.slice(0, 4), +tid.slice(5, 7) - 1, +tid.slice(8, 10)) / 86400000); }
function lakeFor(tid) { return RULES.lakes[dayNumber(tid) % RULES.lakes.length]; }
function weatherFor(tid) { const d = [1, 2, 3, 4, 7]; return d[Math.floor(rng(hashStr('weather:' + tid))() * d.length)]; } // start weather; population.js has the full plan

// Shortest fight the server accepts (client waits at the boat until this passes).
const minFightMs = stamina => Math.max(2500, stamina * 120);

const WEATHER = ['clear', 'sunny', 'overcast', 'light rain', 'rain', 'windy', 'storm', 'fog'];

// ---- species ----
// ids match the art hand-off (fishing-spots.json, assets/fish/<id>.png).
// classes: 0 small, 1 good, 2 trophy → [min lb, max lb, fold]. fold > 1 makes light fish more likely.
// mult: share of weight that counts toward the top-5 total. Bass only for now: other species bite, are logged, score 0.
const SPECIES = [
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
const SPECIES_INDEX = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));
// Only species with a full art set (surface clips, shadows, catch portrait, weigh-in) are put in the water.
// Add an id here when its art lands. Spots with none of these get largemouth.
const FULL_ART = ['largemouth_bass'];
const spotWeights = spot => {
  const w = Object.entries(spot.weights || {}).filter(([id]) => FULL_ART.includes(id));
  return w.length ? w : [['largemouth_bass', 1]];
};
const isBass = sp => /_bass$/.test(SPECIES[sp].id) && SPECIES[sp].id !== 'rock_bass';
const scoreLb = c => Math.round(c.lb * SPECIES[c.sp].mult * 10) / 10;   // weight that counts

function rollWeight(speciesIdx, cls, r) {
  const [lo, hi, spanMul] = SPECIES[speciesIdx].classes[cls];
  const n = Math.round((hi - lo) / 0.2) + 1;           // entries
  const span = Math.max(n, Math.round(n * spanMul));   // >n means folding → small fish more likely
  let i = Math.floor(r() * span);
  if (i >= n) i -= (n - 1);
  if (i >= n) i = n - 1;
  const tenth = Math.floor(r() * 2) / 10;              // 0.0 or 0.1 so weights aren't all even
  return Math.round((lo + i * 0.2 + tenth) * 10) / 10;
}


// ---- shared/tackle.js ----
// Lures and spot types. Numbers are ours; the shape follows the ROM's bite model (docs/ROM_NOTES.md).
// Spot ids index the lake spot map. Names/tips show in the lake screen info box.

const SPOTS = [
  { id: 'open',    name: 'OPEN WATER', tip: 'FISH ROAM OPEN WATER. TRY SOMETHING THAT RUNS DEEP.', layer: 2 },
  { id: 'marina',  name: 'MARINA',     tip: 'BAITFISH HIDE UNDER THE DOCKS.', layer: 1 },
  { id: 'weeds',   name: 'WEEDS',      tip: 'WORK THE EDGE OF THE WEEDS.', layer: 0 },
  { id: 'pads',    name: 'LILY PADS',  tip: 'SOMETHING IS WAITING UNDER THE PADS.', layer: 0 },
  { id: 'trees',   name: 'TREES',      tip: 'BUGS FALL FROM THE TREES. FISH KNOW IT.', layer: 1 },
  { id: 'reeds',   name: 'REEDS',      tip: 'BASS LIKE TO FEED IN THE REEDS.', layer: 0 },
  { id: 'dam',     name: 'DAM',        tip: 'DEEP COLD WATER BY THE DAM.', layer: 2 },
  { id: 'bridge',  name: 'BRIDGE',     tip: 'SHADE UNDER THE BRIDGE.', layer: 1 },
  { id: 'rocks',   name: 'ROCKS',      tip: 'CRAYFISH LIVE IN THE ROCKS.', layer: 1 },
  { id: 'piles',   name: 'PILES',      tip: 'FISH HOLD TIGHT TO THE POSTS.', layer: 1 },
  { id: 'dump',    name: 'DROP-OFF',   tip: 'THE BOTTOM FALLS AWAY HERE.', layer: 2 },
  { id: 'buoys',   name: 'BUOYS',      tip: 'CHAINS AND ANCHORS DRAW FISH.', layer: 1 },
  { id: 'timber',  name: 'TIMBER',     tip: 'SUNKEN TIMBER. EXPECT SNAGS.', layer: 2 },
];
const SPOT_INDEX = Object.fromEntries(SPOTS.map((s, i) => [s.id, i]));
// hand-off habitat → spot type used by the lure tables
const HABITAT = { open: 0, marina: 1, pads: 3, marsh: 5, stone: 8, dock: 9, laydown: 12 };

// rhythm: ROM limits on how long each input may be HELD between release events, in frames: [reel, sideways (A/D),
// rod up (S), rod down (W)]; 0 = no limit. need = good releases in a row before the ROM resets rhythm.
// depthClass (ROM): top / dive / hold (sinks idle, holds reeled) / rise (sinks idle, rises reeled) / jig.
// spot: bonus 0–40 by spot id. species: bonus 0–60 by species id. depth: running depth in ft.
// sink: ft/s when idle (0 = floats). weedless: fewer snags.
const LURES = [
  { id: 'spinner',     name: 'SPINNER',      desc: 'FLASHING BLADE. PANFISH CAN\'T RESIST.', depthClass: 'rise', depth: 4,  sink: 1.0, rhythm: [40, 0, 0, 0],    need: 24, spot: {}, species: { black_crappie: 30, bluegill: 30, walleye: 40, yellow_perch: 40, rock_bass: 30 } },
  { id: 'popper',      name: 'POPPER',       desc: 'TOPWATER. SPLASH IT NEAR COVER.',          depthClass: 'top', depth: 0,  sink: 0,   rhythm: [40, 40, 40, 30],  need: 18, spot: { trees: 30, timber: 30 }, species: { largemouth_bass: 30, smallmouth_bass: 30 } },
  { id: 'rattle',      name: 'RATTLE BAIT',  desc: 'LOUD. CALLS FISH FROM A DISTANCE.',        depthClass: 'top', depth: 0,  sink: 0,   rhythm: [40, 40, 40, 40],  need: 18, spot: { trees: 40, timber: 40 }, species: { largemouth_bass: 20, smallmouth_bass: 20 } },
  { id: 'stick',       name: 'STICKBAIT',    desc: 'WALK IT SIDE TO SIDE ON TOP.',             depthClass: 'top', depth: 0,  sink: 0,   rhythm: [0, 40, 40, 0],    need: 18, spot: {}, species: { largemouth_bass: 30, smallmouth_bass: 30 } },
  { id: 'minnow',      name: 'MINNOW',       desc: 'LOOKS LIKE LUNCH TO ANYTHING.',            depthClass: 'dive', depth: 5,  sink: 0.5, rhythm: [40, 40, 40, 40],  need: 18, spot: { open: 35, marina: 35, rocks: 35, piles: 35, dump: 35, buoys: 35 }, species: { largemouth_bass: 30, smallmouth_bass: 40, walleye: 40, northern_pike: 60 } },
  { id: 'crank',       name: 'CRANKBAIT',    desc: 'DIVES DEEP ON A STEADY RETRIEVE.',         depthClass: 'dive', depth: 12, sink: 0,   rhythm: [80, 80, 80, 80],  need: 18, spot: { open: 30, marina: 30, bridge: 30, rocks: 30, piles: 30, dump: 30, buoys: 30 }, species: { largemouth_bass: 40, smallmouth_bass: 40, walleye: 40 } },
  { id: 'vibe',        name: 'LIPLESS VIBE', desc: 'BUZZES THROUGH THE WATER.',                depthClass: 'hold', depth: 8,  sink: 2.0, rhythm: [80, 80, 80, 0],   need: 24, spot: { bridge: 35 }, species: { largemouth_bass: 30, smallmouth_bass: 30 } },
  { id: 'inline',      name: 'INLINE SPIN',  desc: 'SMALL AND QUICK.',                         depthClass: 'hold', depth: 3,  sink: 1.0, rhythm: [40, 80, 80, 0],   need: 24, spot: { bridge: 35 }, species: { black_crappie: 40, bluegill: 40, yellow_perch: 40, rock_bass: 40 } },
  { id: 'jig',         name: 'JIG',          desc: 'HOP IT ALONG THE BOTTOM.',                 depthClass: 'jig', depth: 20, sink: 3.0, rhythm: [40, 80, 80, 0],   need: 24, spot: { pads: 30, reeds: 30 }, species: { largemouth_bass: 40 } },
  { id: 'worm',        name: 'SOFT WORM',    desc: 'SLOW. DEADLY WHEN NOTHING ELSE WORKS.',    depthClass: 'hold', depth: 20, sink: 1.0, rhythm: [40, 40, 40, 0],   need: 24, spot: { dam: 25, bridge: 25 }, species: { largemouth_bass: 40, smallmouth_bass: 30, channel_catfish: 60 } },
  { id: 'grub',        name: 'GRUB',         desc: 'CURLY TAIL. EVERYTHING EATS IT.',          depthClass: 'hold', depth: 10, sink: 1.5, rhythm: [40, 40, 40, 0],   need: 24, spot: { bridge: 30 }, species: { largemouth_bass: 30, smallmouth_bass: 40, black_crappie: 40, bluegill: 40, walleye: 30, yellow_perch: 30, rock_bass: 40 } },
  { id: 'frog',        name: 'FROG',         desc: 'WEEDLESS. DRAG IT OVER THE PADS.',         depthClass: 'top', depth: 0,  sink: 0,   rhythm: [40, 40, 40, 40],  need: 18, spot: { pads: 40 }, species: { largemouth_bass: 30 }, weedless: true },
  { id: 'spinnerbait', name: 'SPINNERBAIT',  desc: 'BLADES AND SKIRT. WORKS ALMOST ANYWHERE.', depthClass: 'hold', depth: 6,  sink: 1.0, rhythm: [40, 40, 40, 40],  need: 24, spot: { open: 25, marina: 25, weeds: 25, pads: 25, reeds: 25, dam: 25, bridge: 25, rocks: 25, piles: 25, dump: 25, buoys: 25 }, species: { largemouth_bass: 40, walleye: 60 } },
  { id: 'buzz',        name: 'BUZZBAIT',     desc: 'CHURNS THE SURFACE.',                      depthClass: 'rise', depth: 4,  sink: 1.0,   rhythm: [40, 40, 40, 40],  need: 24, spot: { weeds: 35, pads: 35, trees: 35, reeds: 35, timber: 35 }, species: { largemouth_bass: 40, smallmouth_bass: 30 }, weedless: true },
  { id: 'craw',        name: 'CRAWDAD',      desc: 'CRAWL IT OVER THE ROCKS.',                 depthClass: 'hold', depth: 18, sink: 2.0, rhythm: [40, 40, 40, 0],   need: 24, spot: { weeds: 25, pads: 25, reeds: 25, dam: 25, rocks: 25 }, species: { largemouth_bass: 40, smallmouth_bass: 40, northern_pike: 60 } },
  { id: 'tube',        name: 'TUBE',         desc: 'SPIRALS AS IT FALLS.',                     depthClass: 'hold', depth: 15, sink: 2.0, rhythm: [40, 40, 40, 0],   need: 24, spot: { dam: 30 }, species: { largemouth_bass: 40, smallmouth_bass: 30 } },
];
const COLORS = ['BRIGHT', 'NATURAL'];

// ---- shared/lake_01.js ----
// Generated by tools/import-handoff.py from lake-01/lake.json + fishing-spots.json. Do not edit by hand.
const LAKE_01 = {"id": "lake_01", "size": [2048, 3072], "spawn": [589, 2433], "heading": "south", "ret": [575, 2410, 26, 46], "view": [384, 288], "landmarks": {"west_arm": [268, 724], "east_inlet": [1856, 855], "northern_pool": [819, 386], "upper_creek": [1106, 232], "main_basin": [1000, 1900], "marina": [589, 2433]}, "spots": [{"id": "upstream_lilies", "name": "Headwater Lily Pocket", "habitat": "pads", "cx": 828, "cy": 384, "rx": 76, "ry": 44, "chance": 0.61, "weights": {"largemouth_bass": 42, "bluegill": 32, "black_crappie": 18, "northern_pike": 8}, "cover": [692, 322, 152, 85]}, {"id": "channel_granite", "name": "Granite Narrows", "habitat": "stone", "cx": 1188, "cy": 532, "rx": 76, "ry": 52, "chance": 0.48, "weights": {"smallmouth_bass": 50, "yellow_perch": 22, "walleye": 20, "rock_bass": 8}, "cover": [1208, 510, 88, 44]}, {"id": "upstream_deadfall", "name": "Bent Cedar", "habitat": "laydown", "cx": 952, "cy": 604, "rx": 76, "ry": 44, "chance": 0.53, "weights": {"largemouth_bass": 40, "black_crappie": 25, "northern_pike": 20, "bluegill": 15}, "cover": [822, 574, 140, 68]}, {"id": "west_dock", "name": "Backwater Fishing Pier", "habitat": "dock", "cx": 264, "cy": 720, "rx": 52, "ry": 48, "chance": 0.47, "weights": {"largemouth_bass": 39, "bluegill": 34, "black_crappie": 20, "yellow_perch": 7}, "cover": [114, 689, 124, 62]}, {"id": "west_pads", "name": "Backwater Pads", "habitat": "pads", "cx": 388, "cy": 864, "rx": 84, "ry": 52, "chance": 0.61, "weights": {"largemouth_bass": 42, "bluegill": 32, "black_crappie": 18, "northern_pike": 8}, "cover": [316, 819, 136, 82]}, {"id": "west_swamp", "name": "Stump Marsh", "habitat": "marsh", "cx": 172, "cy": 1020, "rx": 68, "ry": 56, "chance": 0.56, "weights": {"northern_pike": 35, "largemouth_bass": 32, "yellow_perch": 21, "bluegill": 12}, "cover": [46, 981, 108, 78]}, {"id": "west_snag", "name": "Forked Snag", "habitat": "laydown", "cx": 244, "cy": 1216, "rx": 68, "ry": 52, "chance": 0.53, "weights": {"largemouth_bass": 40, "black_crappie": 25, "northern_pike": 20, "bluegill": 15}, "cover": [246, 1171, 100, 66]}, {"id": "west_point", "name": "Boulder Point", "habitat": "stone", "cx": 692, "cy": 1460, "rx": 88, "ry": 64, "chance": 0.48, "weights": {"smallmouth_bass": 50, "yellow_perch": 22, "walleye": 20, "rock_bass": 8}, "cover": [594, 1389, 124, 62]}, {"id": "east_marsh", "name": "Pickerel Cut", "habitat": "marsh", "cx": 1864, "cy": 864, "rx": 72, "ry": 48, "chance": 0.56, "weights": {"northern_pike": 35, "largemouth_bass": 32, "yellow_perch": 21, "bluegill": 12}, "cover": [1870, 792, 116, 79]}, {"id": "east_lilies", "name": "Crescent Pad Bed", "habitat": "pads", "cx": 1632, "cy": 1164, "rx": 80, "ry": 48, "chance": 0.61, "weights": {"largemouth_bass": 42, "bluegill": 32, "black_crappie": 18, "northern_pike": 8}, "cover": [1584, 1126, 128, 76]}, {"id": "sand_log", "name": "Sandbar Timber", "habitat": "laydown", "cx": 1172, "cy": 1196, "rx": 64, "ry": 44, "chance": 0.53, "weights": {"largemouth_bass": 40, "black_crappie": 25, "northern_pike": 20, "bluegill": 15}, "cover": [1170, 1142, 92, 83]}, {"id": "mid_pier", "name": "East Bank T-Dock", "habitat": "dock", "cx": 1728, "cy": 1820, "rx": 68, "ry": 52, "chance": 0.47, "weights": {"largemouth_bass": 39, "bluegill": 34, "black_crappie": 20, "yellow_perch": 7}, "cover": [1760, 1785, 144, 62]}, {"id": "west_basin", "name": "Flooded Alder", "habitat": "laydown", "cx": 280, "cy": 2184, "rx": 84, "ry": 56, "chance": 0.53, "weights": {"largemouth_bass": 40, "black_crappie": 25, "northern_pike": 20, "bluegill": 15}, "cover": [140, 2140, 136, 64]}, {"id": "southeast_rocks", "name": "Riprap Shelf", "habitat": "stone", "cx": 1576, "cy": 2632, "rx": 88, "ry": 64, "chance": 0.48, "weights": {"smallmouth_bass": 50, "yellow_perch": 22, "walleye": 20, "rock_bass": 8}, "cover": [1574, 2610, 116, 61]}, {"id": "marina", "name": "Marina Piling Shade", "habitat": "dock", "cx": 700, "cy": 2460, "rx": 56, "ry": 40, "chance": 0.47, "weights": {"largemouth_bass": 39, "bluegill": 34, "black_crappie": 20, "yellow_perch": 7}, "cover": [608, 2323, 56, 162]}]};

// ---- shared/lakes.js ----
// Lake registry. Each lake comes from an art hand-off (see tools/import-handoff.py):
//   assets/lakes/<id>/map.png, boatmask.png (white = boat centre allowed), fishmask.png (white = fishable)
//   src/shared/<id>.js  spot ellipses, spawn odds, species weights (generated)
// tier: 0..3 — later lakes in the cycle roll more good/trophy fish (never fewer fish).



const LAKES = {
  lake_01: { ...LAKE_01, name: 'DEER CREEK', tier: 0, temps: [160, 150, 140] },   // temps: raw by water layer (×0.4 = °F)
};

// Open water between the mapped spots: lower odds, mixed species.
const OPEN_WATER = { id: 'open_water', name: 'OPEN WATER', habitat: 'open', chance: 0.22,
  weights: { largemouth_bass: 30, smallmouth_bass: 25, walleye: 25, northern_pike: 10, yellow_perch: 10 } };

// Spot under a point: the matching ellipse with the smallest normalised squared distance (ties: listed order).
// Spots reach well past their drawn cover: the art's ellipses are scaled up by SPOT_RANGE.
const SPOT_RANGE = 3;
function spotAt(lakeId, x, y) {
  let best = null, bd = 1;
  for (const s of LAKES[lakeId].spots) {
    const d = ((x - s.cx) / (s.rx * SPOT_RANGE)) ** 2 + ((y - s.cy) / (s.ry * SPOT_RANGE)) ** 2;
    if (d <= 1 && d < bd) { bd = d; best = s; }
  }
  return best;
}
function spotById(lakeId, id) { return id === OPEN_WATER.id ? OPEN_WATER : LAKES[lakeId].spots.find(s => s.id === id) || null; }
const spotType = spot => HABITAT[spot.id === 'marina' ? 'marina' : spot.habitat] ?? 0;   // index into SPOTS
const spotLayer = spot => SPOTS[spotType(spot)].layer;

// size class odds by lake tier: [small, good, trophy]
const CLASS_ODDS = [[0.80, 0.17, 0.03], [0.74, 0.21, 0.05], [0.68, 0.25, 0.07], [0.62, 0.29, 0.09]];


// ---- shared/bite.js ----
// Bite model (shape from the ROM, numbers ours) + the per-cast encounter roll from the art hand-off.
// Pure functions, shared by client and worker.




// Water temperature in °F for a lake / spot / local hour / weather. Deterministic per day.
function waterTemp(lakeId, spot, hour, weather, tid) {
  const base = LAKES[lakeId].temps[spotLayer(spot)] * 0.4;
  const day = (rng(hashStr('t' + tid))() - 0.5) * 6;
  const sun = [2, 3, -1, -2, -3, 0, -4, -1][weather] ?? 0;
  const diurnal = Math.sin(((hour - 9) / 24) * Math.PI * 2) * 3;
  return Math.round((base + day + sun + diurnal) * 10) / 10;
}

// Activity 0..100 (ROM scale): peaks at 76°F, falls 2.5 per °F away (ROM slope: 1 raw step = 0.4°F).
function activity(tempF) { return Math.max(0, Math.round(100 - Math.abs(tempF - 76) * 2.5)); }

// Interest of one fish toward the current presentation. ctx: { tempF, hour, spotType, lureIdx, color, rhythm 0..40 }
function interest(sp, cls, ctx) {
  const lure = LURES[ctx.lureIdx], sid = SPECIES[sp].id;
  let v = activity(ctx.tempF) - SPECIES[sp].shy[cls];
  v += lure.spot[SPOTS[ctx.spotType].id] || 0;
  v += lure.species[sid] || 0;
  const warm = ctx.tempF >= 64 && ctx.tempF < 88;
  if ((ctx.color === 0) === warm) v += 20;                 // bright in warm water, natural in cold
  if (ctx.hour < 8 || ctx.hour >= 16) v += 20;             // ROM: morning / afternoon feed (real local time)
  v += ctx.rhythm || 0;
  return Math.max(0, Math.min(131, v));
}

// One roll per eligible cast (hand-off rule). Spawn chance is the spot's, nudged by fish activity.
// Species = spot weights × how much each species likes this lure. Returns null when nothing shows up.
function rollCast({ lakeId, spotId, lureIdx, color, tempF, hour }, seed) {
  const r = rng(seed), spot = spotById(lakeId, spotId);
  if (!spot) return null;
  const act = activity(tempF);
  if (r() >= spot.chance * (0.75 + act / 200)) return null;            // 0.75× when dead cold, 1.25× at peak
  const st = spotType(spot), lure = LURES[lureIdx];
  const opts = spotWeights(spot)
    .map(([id, w]) => [SPECIES_INDEX[id], w * (1 + (lure.species[id] || 0) / 40)]);
  const total = opts.reduce((s, o) => s + o[1], 0);
  let x = r() * total, sp = opts[0][0];
  for (const [i, w] of opts) if ((x -= w) < 0) { sp = i; break; }
  const odds = CLASS_ODDS[LAKES[lakeId].tier];
  const c = r(), cls = c < odds[0] ? 0 : c < odds[0] + odds[1] ? 1 : 2;
  const lb = rollWeight(sp, cls, r);
  return { sp, cls, lb, stamina: Math.round(lb * 5), spotType: st };
}

// ---- shared/population.js ----
// Daily seed: one number per tournament fixes, for every player, each spot's scene variant, the weather (and whether it
// changes during the day), the fish living at each spot, and where the day's monster is.
// Caught fish leave their slot for a while; a new one (next generation of that slot) moves in after REFILL_MS.



const REFILL_MS = 20 * 60000;
const seedFor = tid => hashStr('tournament:' + tid);
const R = (tid, ...k) => rng(hashStr(seedFor(tid) + ':' + k.join(':')));

// one scene variant per spot per day
function variantFor(tid, spotId, pool) { return pool[Math.floor(R(tid, 'variant', spotId)() * pool.length)]; }

// weather (ROM-style): the day starts from a weighted table, then changes 1-3 times at seeded hours through a
// transition table. Indices into WEATHER: 1 sunny, 2 overcast, 3 light rain, 4 rain, 5 windy, 6 storm, 7 fog.
const DAY_WEATHER = [1, 2, 3, 4, 5, 6, 7];
const START = { 1: 20, 2: 20, 3: 15, 4: 12, 5: 15, 6: 6, 7: 12 };                 // balanced; storms now and then
const NEXT = { 1: { 2: 5, 5: 3, 7: 2 }, 2: { 1: 3, 3: 4, 5: 2, 4: 1 }, 3: { 4: 4, 2: 4, 6: 2 }, 4: { 6: 3, 3: 5, 2: 2 },
  5: { 1: 3, 2: 4, 6: 3 }, 6: { 4: 6, 2: 4 }, 7: { 1: 5, 2: 5 } };
const pickW = (tab, x) => { const e = Object.entries(tab), t = e.reduce((s, [, w]) => s + w, 0); let v = x * t; for (const [k, w] of e) if ((v -= w) < 0) return +k; return +e[0][0]; };
function weatherPlan(tid) {
  const r = R(tid, 'weather2'), start = pickW(START, r()), n = 1 + Math.floor(r() * 3), hours = new Set();
  while (hours.size < n) hours.add(6 + Math.floor(r() * 14));                     // between 06:00 and 19:00
  let w = start; const changes = [...hours].sort((a, b) => a - b).map(hour => ({ hour, to: (w = pickW(NEXT[w], r())) }));
  return { start, changes };
}
// the tournament day runs 21:00 → 21:00, so 21:00-23:59 is its start, before any change
function weatherAt(tid, hour) {
  const p = weatherPlan(tid), h = hour >= 21 ? -1 : hour; let w = p.start;
  for (const c of p.changes) if (h >= c.hour) w = c.to;
  return w;
}
// how weather moves fish (bite chance multiplier): overcast / drizzle best, bright sun worst
const WEATHER_BITE = { 1: 0.8, 2: 1.15, 3: 1.25, 4: 1.1, 5: 0.95, 6: 0.9, 7: 1.0 };
// ROM: weather adds -2..+2 fish to each school. Spots have 1-5 fish, so with weather 1-7 (7 only when a 5-fish spot
// gets the best weather).
const WEATHER_FISH = { 1: -1, 2: 1, 3: 2, 4: 1, 5: 0, 6: -2, 7: 0 };

// ROM fish (handoff 4): each spot gets one of Bassin's lake-0 zone pools per day; a fish takes a random slot of
// the pool for its type 0-3 → speed (2:3:4:5) and fight strength (0-1 strong, 2-3 weak), hidden from the player.
// Our lakes ignore the pools' size limits: weight is rolled open-ended and the size class follows from it.
const ROM_POOLS = [
  [0x00, 0x00, 0x10, 0x10, 0x62, 0x62, 0x51, 0x51, 0x30, 0x30],
  [0x00, 0x00, 0x00, 0x10, 0x10, 0x10, 0x30, 0x30, 0x30, 0x30],
  [0x00, 0x10, 0x62, 0x62, 0x62, 0x62, 0x62, 0x30, 0x30, 0x30],
  [0x00, 0x10, 0x51, 0x51, 0x51, 0x51, 0x51, 0x51, 0x51, 0x52],
  [0x01, 0x01, 0x01, 0x11, 0x11, 0x11, 0x51, 0x51, 0x52, 0x52],
  [0x62, 0x62, 0x62, 0x62, 0x51, 0x51, 0x52, 0x30, 0x30, 0x30],
  [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10, 0x10, 0x10, 0x10],
];
const SIZE_LB = [[0.5, 1.5], [1.5, 2.5], [2.5, 3.5], [3.5, 5], [5, 6.5], [6.5, 8], [8, 10], [10, Infinity]];
const sizeOf = lb => SIZE_LB.findIndex(([lo, hi]) => lb < hi);   // size class from weight (7 = 10 lb and up)
const LB_MEAN = 1.8;                // weight = 0.5 + exponential(mean 1.8): open-ended, bigger = rarer
const BIG_SIZE = 5;                 // 6.5 lb+: usually a home of its own
const zoneFor = (tid, spotId) => Math.floor(R(tid, 'zone', spotId)() * ROM_POOLS.length);   // random pool per spot per day
// how many fish live at a spot today: 1-5 (tid optional for old callers: then 3)
const slotsFor = (spot, tid, now = Date.now()) => {
  if (!tid) return 3;
  const base = 1 + Math.floor(R(tid, 'count', spot.id)() * 5), w = weatherAt(tid, localParts(now).h);
  return Math.max(1, Math.min(7, base + (WEATHER_FISH[w] || 0)));
};
// shared home areas at a spot today: 1-5; big fish mostly get their own (home id 100 + slot)
const homesFor = (tid, spotId) => 1 + Math.floor(R(tid, 'homes', spotId)() * 5);
function homeOf(tid, spotId, slot, size) {
  const r = R(tid, 'home', spotId, slot);
  if (size >= BIG_SIZE && r() < 0.8) return 100 + slot;
  return Math.floor(r() * homesFor(tid, spotId));
}

// the day's monster: one spot, slot 0, first generation only
function monsterSpot(tid, lakeId) { const s = LAKES[lakeId].spots; return s[Math.floor(R(tid, 'monster')() * s.length)].id; }

// the fish in one slot (deterministic). gen = how many times this slot has been fished out today.
function slotFish(tid, lakeId, spot, slot, gen) {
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
function markCaught(tid, spotId, slot) {
  const m = caughtMap(tid), k = `${spotId}#${slot}`, e = m[k] || { gen: 0 };
  m[k] = { gen: e.gen + 1, at: Date.now() }; try { localStorage.setItem(CK(tid), JSON.stringify(m)); } catch {}
}
// fish present at a spot right now (slots still empty after a catch are skipped)
function spotFishNow(tid, lakeId, spot, now = Date.now()) {
  if (!spot) return []; const spotId = spot.id;
  const m = caughtMap(tid), out = [];
  for (let s = 0; s < slotsFor(spot, tid, now); s++) {
    const e = m[`${spotId}#${s}`];
    if (e && now - e.at < REFILL_MS) continue;
    const f = slotFish(tid, lakeId, spot, s, e ? e.gen : 0); if (f) out.push(f);
  }
  return out;
}


const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', ...CORS } });
const bad = (m, s = 400) => json({ error: m }, s);
const isTid = t => /^\d{4}-\d{2}-\d{2}$/.test(t || '');
const isId = t => typeof t === 'string' && t.length > 0 && t.length <= 64;

// Discord Activity: swap the authorize code for an access token. The client secret is a worker secret
// (DISCORD_CLIENT_SECRET, set in the Cloudflare dashboard); the client id is public.
async function discordToken(body, env) {
  const id = env.DISCORD_CLIENT_ID || String((body && body.client_id) || ''), secret = env.DISCORD_CLIENT_SECRET;
  if (!secret || !/^\d{5,25}$/.test(id) || !body || typeof body.code !== 'string') return bad('token setup', 500);
  const r = await fetch('https://discord.com/api/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'authorization_code', code: body.code }) });
  const j = await r.json().catch(() => ({}));
  return j.access_token ? json({ access_token: j.access_token }) : bad('token', 401);
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/\.proxy/, '').replace(/^\/(server|api)(?=\/)/, '');   // Discord proxy: /.proxy/server/... → /...
    let body = null;
    if (req.method === 'POST') { try { body = await req.json(); } catch { return bad('json'); } }
    const q = k => url.searchParams.get(k) || (body && body[k]);
    if (path === '/token') return discordToken(body, env);                  // Discord Activity sign-in
    if (path === '/pending' || path === '/ack') {
      const id = q('id'); if (!isId(id)) return bad('id');
      return env.INDEX.get(env.INDEX.idFromName('index')).fetch(new Request('https://x' + path, { method: 'POST', body: JSON.stringify({ id, tid: q('tid') }) }));
    }
    const tid = q('tid'); if (!isTid(tid)) return bad('tid');
    const stub = env.TOURNAMENT.get(env.TOURNAMENT.idFromName(tid));
    if (path === '/ws') return stub.fetch(req);
    return stub.fetch(new Request('https://x' + path, { method: 'POST', body: JSON.stringify({ ...(body || {}), tid, id: q('id') }) }));
  },
};

export class Tournament {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS hooks (fish_id TEXT PRIMARY KEY, player TEXT, sp INT, cls INT, lb REAL, stamina INT, t INT, landed INT DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS catches (player TEXT, name TEXT, sp INT, lb REAL, t INT, look TEXT)`);
    try { this.sql.exec(`ALTER TABLE catches ADD COLUMN released INT DEFAULT 0`); } catch {}   // player let it go (livewell limit / non-bass)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS lastHook (player TEXT PRIMARY KEY, t INT)`);
    // daily-seed fish: which slots are fished out (shared by every player); hooks remember the slot they came from
    this.sql.exec(`CREATE TABLE IF NOT EXISTS caught (spot TEXT, slot INT, gen INT, at INT, PRIMARY KEY (spot, slot))`);
    for (const c of ['spot TEXT', 'slot INT', 'gen INT', 'monster INT DEFAULT 0']) try { this.sql.exec(`ALTER TABLE hooks ADD COLUMN ${c}`); } catch {}
  }
  open(tid) { return tournamentId(Date.now()) === tid; }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') return this.ws(req, url);
    const b = await req.json();
    const now = Date.now();
    if (url.pathname === '/cast') {
      if (!this.open(b.tid)) return bad('closed', 409);
      if (!isId(b.id)) return bad('id');
      const lureIdx = b.lureIdx | 0, color = b.color ? 1 : 0;
      const lakeId = lakeFor(b.tid), spot = spotById(lakeId, String(b.spotId || ''));
      if (lureIdx < 0 || lureIdx >= LURES.length || !spot) return bad('args');
      const last = this.sql.exec(`SELECT t FROM lastHook WHERE player=?`, b.id).toArray()[0];
      if (last && now - last.t < 2500) return bad('slow down', 429);
      this.sql.exec(`INSERT OR REPLACE INTO lastHook VALUES (?,?)`, b.id, now);
      const hour = localParts(now).h;
      const tempF = waterTemp(lakeId, spot, hour, weatherFor(b.tid), b.tid);
      const f = rollCast({ lakeId, spotId: spot.id, lureIdx, color, tempF, hour }, crypto.getRandomValues(new Uint32Array(1))[0]);
      if (!f) return json({ none: true, spot: spot.id, tempF });
      const fishId = crypto.randomUUID();
      this.sql.exec(`INSERT INTO hooks VALUES (?,?,?,?,?,?,?,0)`, fishId, b.id, f.sp, f.cls, f.lb, f.stamina, now);
      return json({ fishId, ...f, spot: spot.id, tempF });
    }
    // the fish at a spot right now (seeded by the tournament, minus slots still empty after a catch)
    if (url.pathname === '/spot') return json({ fish: this.fishAt(b.tid, String(b.spotId || '')) });
    // a player's lure drew one of those fish: remember it so /land can record the catch and empty the slot
    if (url.pathname === '/hook') {
      if (!this.open(b.tid)) return bad('closed', 409);
      if (!isId(b.id)) return bad('id');
      const last = this.sql.exec(`SELECT t FROM lastHook WHERE player=?`, b.id).toArray()[0];
      if (last && now - last.t < 1500) return bad('slow down', 429);
      this.sql.exec(`INSERT OR REPLACE INTO lastHook VALUES (?,?)`, b.id, now);
      const f = this.fishAt(b.tid, String(b.spotId || '')).find(x => x.slot === (b.slot | 0));
      if (!f) return bad('gone', 410);                              // someone else caught it first
      const fishId = crypto.randomUUID();
      this.sql.exec(`INSERT INTO hooks (fish_id, player, sp, cls, lb, stamina, t, landed, spot, slot, gen, monster) VALUES (?,?,?,?,?,?,?,0,?,?,?,?)`,
        fishId, b.id, f.sp, f.cls, f.lb, f.stamina, now, String(b.spotId), f.slot, f.gen, f.monster ? 1 : 0);
      return json({ fishId, ...f });
    }
    if (url.pathname === '/land') {
      if (!this.open(b.tid)) return bad('closed', 409);
      const h = this.sql.exec(`SELECT * FROM hooks WHERE fish_id=? AND player=?`, b.fishId, b.id).toArray()[0];
      if (!h || h.landed) return bad('unknown fish', 404);
      const minMs = minFightMs(h.stamina) - 500;                   // from the cast; small allowance for latency
      if (now - h.t < minMs) return bad('too fast', 409);
      if (now - h.t > 10 * 60000) return bad('expired', 410);
      const name = String(b.name || 'ANGLER').toUpperCase().replace(/[^A-Z0-9 \-]/g, '').slice(0, 12) || 'ANGLER';
      this.sql.exec(`UPDATE hooks SET landed=1 WHERE fish_id=?`, b.fishId);
      const look = String(b.look || '').replace(/[^a-z0-9_\/|]/g, '').slice(0, 64);
      this.sql.exec(`INSERT INTO catches (player, name, sp, lb, t, look) VALUES (?,?,?,?,?,?)`, b.id, name, h.sp, h.lb, now, look);
      await this.env.INDEX.get(this.env.INDEX.idFromName('index')).fetch(new Request('https://x/played', { method: 'POST', body: JSON.stringify({ id: b.id, tid: b.tid }) }));
      const c = { sp: h.sp, lb: h.lb, name: SPECIES[h.sp].name, at: now, monster: !!h.monster };
      if (h.spot != null) {                                         // that fish is gone for everyone until a new one moves in
        this.sql.exec(`INSERT OR REPLACE INTO caught VALUES (?,?,?,?)`, h.spot, h.slot, (h.gen | 0) + 1, now);
        this.broadcast({ t: 'gone', spot: h.spot, slot: h.slot });
      }
      this.broadcast({ t: 'catch', id: b.id, who: name, ...c });
      return json({ ok: true, catch: c });
    }
    if (url.pathname === '/me') return json({ catches: this.sql.exec(`SELECT sp, lb, t AS at, released FROM catches WHERE player=? ORDER BY t`, b.id).toArray() });
    if (url.pathname === '/release') { this.sql.exec(`UPDATE catches SET released=1 WHERE player=? AND t=?`, b.id, Number(b.at) || 0); return json({ ok: true }); }
    if (url.pathname === '/board') return json(this.board(b.tid));
    return bad('route', 404);
  }

  fishAt(tid, spotId) {
    const lakeId = lakeFor(tid), spot = spotId === 'open_water' ? OPEN_WATER : spotById(lakeId, spotId);
    if (!spot) return [];
    const done = new Map(this.sql.exec(`SELECT slot, gen, at FROM caught WHERE spot=?`, spot.id).toArray().map(r => [r.slot, r])), now = Date.now(), out = [];
    for (let s = 0; s < slotsFor(spot, tid, now); s++) {
      const e = done.get(s);
      if (e && now - e.at < REFILL_MS) continue;
      const f = slotFish(tid, lakeId, spot, s, e ? e.gen : 0); if (f) out.push(f);
    }
    return out;
  }

  board(tid) {
    const rows = this.sql.exec(`SELECT player, name, sp, lb, look FROM catches WHERE released=0`).toArray()
      .map(r => ({ ...r, score: scoreLb(r) })).sort((a, b) => b.score - a.score);
    const by = new Map();
    let bonus = null;   // side award: heaviest non-bass fish of the day
    for (const r of rows) {
      const e = by.get(r.player) || { id: r.player, name: r.name, look: r.look, fish: 0, total: 0, big: 0 };
      if (e.fish < RULES.scoreFish) { e.fish++; e.total += r.score; }
      if (isBass(r.sp)) e.big = Math.max(e.big, r.lb);
      // side award for non-bass is off while only bass score
      e.name = r.name; by.set(r.player, e);
    }
    const list = [...by.values()].map(e => ({ ...e, total: Math.round(e.total * 10) / 10 }))
      .sort((a, b) => b.total - a.total || b.big - a.big);
    return { tid, closed: !this.open(tid), lake: lakeFor(tid), rows: list, bonus };
  }

  // ---- presence (hibernating websockets) ----
  ws(req, url) {
    if (req.headers.get('upgrade') !== 'websocket') return bad('upgrade', 426);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [url.searchParams.get('id') || 'anon']);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  webSocketMessage(ws, msg) {
    let m; try { m = JSON.parse(msg); } catch { return; }
    const id = this.ctx.getTags(ws)[0];
    if (m.t === 'chat') {                                           // in-game chat: relayed to everyone, no filter
      const text = String(m.text || '').slice(0, 120); if (!text) return;
      return this.broadcast({ t: 'chat', id, who: String(m.name || '').toUpperCase().slice(0, 12), text });
    }
    if (m.t !== 'pos') return;
    const out = JSON.stringify({ t: 'pos', id, name: String(m.name || '').slice(0, 12), boat: m.boat | 0, x: +m.x || 0, y: +m.y || 0, a: +m.a || 0, mode: String(m.mode || '').slice(0, 10) });
    for (const o of this.ctx.getWebSockets()) if (o !== ws) try { o.send(out); } catch {}
  }
  webSocketClose(ws) { const id = this.ctx.getTags(ws)[0]; this.broadcast({ t: 'bye', id }, ws); }
  broadcast(m, except) { const s = JSON.stringify(m); for (const o of this.ctx.getWebSockets()) if (o !== except) try { o.send(s); } catch {} }
}

// Who played which tournament, and which weigh-ins they have seen.
export class Index {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS played (player TEXT, tid TEXT, seen INT DEFAULT 0, PRIMARY KEY (player, tid))`);
  }
  async fetch(req) {
    const url = new URL(req.url), b = await req.json();
    if (url.pathname === '/played') { this.sql.exec(`INSERT OR IGNORE INTO played (player, tid) VALUES (?,?)`, b.id, b.tid); return json({ ok: true }); }
    if (url.pathname === '/ack') { this.sql.exec(`UPDATE played SET seen=1 WHERE player=? AND tid=?`, b.id, b.tid); return json({ ok: true }); }
    if (url.pathname === '/pending') {
      const cur = tournamentId(Date.now());
      const row = this.sql.exec(`SELECT tid FROM played WHERE player=? AND seen=0 AND tid<? ORDER BY tid DESC LIMIT 1`, b.id, cur).toArray()[0];
      if (!row) return json({});
      const t = this.env.TOURNAMENT.get(this.env.TOURNAMENT.idFromName(row.tid));
      return t.fetch(new Request('https://x/board', { method: 'POST', body: JSON.stringify({ tid: row.tid }) }));
    }
    return bad('route', 404);
  }
}
