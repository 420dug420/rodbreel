// Lures and spot types. Numbers are ours; the shape follows the ROM's bite model (docs/ROM_NOTES.md).
// Spot ids index the lake spot map. Names/tips show in the lake screen info box.

export const SPOTS = [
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
export const SPOT_INDEX = Object.fromEntries(SPOTS.map((s, i) => [s.id, i]));
// hand-off habitat → spot type used by the lure tables
export const HABITAT = { open: 0, marina: 1, pads: 3, marsh: 5, stone: 8, dock: 9, laydown: 12 };

// rhythm: ROM limits on how long each input may be HELD between release events, in frames: [reel, sideways (A/D),
// rod up (S), rod down (W)]; 0 = no limit. need = good releases in a row before the ROM resets rhythm.
// depthClass (ROM): top / dive / hold (sinks idle, holds reeled) / rise (sinks idle, rises reeled) / jig.
// spot: bonus 0–40 by spot id. species: bonus 0–60 by species id. depth: running depth in ft.
// sink: ft/s when idle (0 = floats). weedless: fewer snags.
export const LURES = [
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
export const COLORS = ['BRIGHT', 'NATURAL'];
