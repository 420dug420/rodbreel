// Lake registry. Each lake comes from an art hand-off (see tools/import-handoff.py):
//   assets/lakes/<id>/map.png, boatmask.png (white = boat centre allowed), fishmask.png (white = fishable)
//   src/shared/<id>.js  spot ellipses, spawn odds, species weights (generated)
// tier: 0..3 — later lakes in the cycle roll more good/trophy fish (never fewer fish).
import { LAKE_01 } from './lake_01.js';
import { LAKE_01_POIS } from './lake_01_pois.js';   // extra spots for every cover area (tools/build-pois.py)
import { HABITAT, SPOTS } from './tackle.js';

export const LAKES = {
  lake_01: { ...LAKE_01, spots: [...LAKE_01.spots, ...LAKE_01_POIS], name: 'DEER CREEK', tier: 0, temps: [160, 150, 140] },   // temps: raw by water layer (×0.4 = °F)
};

// Open water between the mapped spots: lower odds, mixed species.
export const OPEN_WATER = { id: 'open_water', name: 'OPEN WATER', habitat: 'open', chance: 0.22,
  weights: { largemouth_bass: 30, smallmouth_bass: 25, walleye: 25, northern_pike: 10, yellow_perch: 10 } };

// Spot under a point: the matching ellipse with the smallest normalised squared distance (ties: listed order).
// Spots reach well past their drawn cover: the art's ellipses are scaled up by SPOT_RANGE.
export const SPOT_RANGE = 3;
export function spotAt(lakeId, x, y) {
  let best = null, bd = 1;
  for (const s of LAKES[lakeId].spots) {
    const d = ((x - s.cx) / (s.rx * SPOT_RANGE)) ** 2 + ((y - s.cy) / (s.ry * SPOT_RANGE)) ** 2;
    if (d <= 1 && d < bd) { bd = d; best = s; }
  }
  return best;
}
export function spotById(lakeId, id) { return id === OPEN_WATER.id ? OPEN_WATER : LAKES[lakeId].spots.find(s => s.id === id) || null; }
export const spotType = spot => HABITAT[spot.id === 'marina' ? 'marina' : spot.habitat] ?? 0;   // index into SPOTS
export const spotLayer = spot => SPOTS[spotType(spot)].layer;

// size class odds by lake tier: [small, good, trophy]
export const CLASS_ODDS = [[0.80, 0.17, 0.03], [0.74, 0.21, 0.05], [0.68, 0.25, 0.07], [0.62, 0.29, 0.09]];
export { SPOTS };
