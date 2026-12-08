// Lures in the water (Lake-01-Lure-Art): 48×48 cells, 8 heading rows (N, NE … NW clockwise) × 4-frame loop,
// line tie at (24,24). Colour mixed toward the local water by depth; a white mask gives the shadow on the bed.
import { ctx, getImage } from './engine.js';

// our 16 lures → their art (Lake-01 deepwater lure set: all 16 drawn)
export const LURE_ART = { spinner: 'copper_spinner', inline: 'inline_spinner', minnow: 'blue_minnow', rattle: 'rattle_bait',
  vibe: 'lipless', crank: 'amber_crankbait', stick: 'green_stickbait', popper: 'popper', buzz: 'buzzbait', frog: 'frog_prop',
  jig: 'violet_jig', craw: 'crawdad', tube: 'tube', worm: 'ribbon_worm', grub: 'grub', spinnerbait: 'willow_spinnerbait' };
const MS = {"copper_spinner": 55, "blue_minnow": 65, "violet_jig": 85, "frog_prop": 60, "green_stickbait": 65, "amber_crankbait": 55, "ribbon_worm": 80, "willow_spinnerbait": 55, "popper": 70, "rattle_bait": 55, "lipless": 55, "inline_spinner": 55, "grub": 75, "buzzbait": 50, "crawdad": 85, "tube": 75};   // frame_ms from lurewater/atlas.json
// depth presets from atlas.json: water mix, bed-shadow offset (px), bed-shadow opacity
const PRESET = { surface: [0.10, 0, 0.53], shallow: [0.38, 3, 0.30], deep: [0.67, 1, 0.10] };
export const presetFor = ft => ft < 0.5 ? 'surface' : ft < 4 ? 'shallow' : 'deep';


// screen movement → heading row (0 = N, clockwise)
export const rowFor = (dx, dy) => ((Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) % 8) + 8) % 8;

const cache = new Map();
function cell(img, row, col, mix, water, shadow) {
  const w = water ? water.map(v => v & 0xF0) : null;
  const key = `${img.src}|${row}|${col}|${mix}|${w}|${shadow}`;
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = 48; c.height = 48;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, col * 48, row * 48, 48, 48, 0, 0, 48, 48);
  if (w && (mix || shadow)) {
    const d = g.getImageData(0, 0, 48, 48), px = d.data;
    for (let i = 0; i < px.length; i += 4) if (px[i + 3]) for (let j = 0; j < 3; j++)
      px[i + j] = shadow ? Math.round(w[j] * 0.55) : Math.round(px[i + j] + (w[j] - px[i + j]) * mix);
    const out = document.createElement('canvas'); out.width = 48; out.height = 48; out.getContext('2d').putImageData(d, 0, 0);
    if (cache.size > 600) cache.clear(); cache.set(key, out); return out;   // plain canvas: GPU-friendly to draw every frame
  }
  if (cache.size > 600) cache.clear();
  cache.set(key, c); return c;
}

// returns false when this lure has no water art (caller draws its fallback)
export function drawLure(lureId, x, y, row, moving, { depthFt = 0, water = null, scale = 1, air = false, bed = 1, centred = false } = {}) {
  const name = LURE_ART[lureId], img = name && getImage(`lurewater/${name}`); if (!img) return false;
  const col = moving ? Math.floor(performance.now() / MS[name]) % 4 : 0;
  const [mix, off, op] = PRESET[presetFor(depthFt)];
  if (centred) { const [cx, cy] = lureCentre(lureId, row); x -= cx * scale; y -= cy * scale; }   // the lure's body (not its cell) sits on (x, y)
  const sx = Math.round(x - 24 * scale), sy = Math.round(y - 24 * scale), s = 48 * scale;
  if (!air && water) {                                       // shadow on the bed (separate draw, darker local water)
    const m = getImage(`lurewater/shadow_${name}`);
    if (m) { ctx.save(); ctx.globalAlpha = op * bed; /* bed: depth-map visibility (1 shallow → 0 deep) */ ctx.drawImage(cell(m, row, col, 0, water, true), sx, sy + off, s, s); ctx.restore(); }
  }
  ctx.drawImage(cell(img, row, col, air ? 0 : Math.round(mix * 100) / 100, air ? null : water, false), sx, sy, s, s);
  return true;
}

// Centre of the opaque pixels in a heading row's first frame, relative to the cell centre (for centring in a tile)
const bounds = new Map();
export function lureCentre(lureId, row) {
  const name = LURE_ART[lureId], img = name && getImage(`lurewater/${name}`); if (!img) return [0, 0];
  const key = name + row; if (bounds.has(key)) return bounds.get(key);
  const c = document.createElement('canvas'); c.width = 48; c.height = 48;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, row * 48, 48, 48, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data; let x0 = 48, y0 = 48, x1 = -1, y1 = -1;
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) if (d[(y * 48 + x) * 4 + 3] > 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const r = x1 < 0 ? [0, 0] : [(x0 + x1 + 1) / 2 - 24, (y0 + y1 + 1) / 2 - 24]; r.len = x1 < 0 ? 0 : Math.max(x1 - x0, y1 - y0) + 1; bounds.set(key, r); return r;
}
