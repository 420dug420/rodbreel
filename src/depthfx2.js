// Depth stack (?depth=2), from the 2.5D water handoff. Four Z planes, pixel-exact:
//   Z 0.00  lakebed      — graded by depth in stepped, dithered ramps: deep → low-contrast #0a2a33, shallow → warm olive/ochre
//   Z 0.25  structure    — weeds / logs (struct.png), with a short dithered drop shadow on the bed along the sun
//   Z 0.60  fish + lures — dithered silhouette shadows on the bed: tight and dark near the bottom, wide and faint near the top
//   Z 1.00  surface      — two caustic sprite layers scrolling at opposing angles, added at ~20%, masked by depth in steps
// Every plane shifts by  cam × (1 − Z) × STRENGTH,  rounded to whole pixels. No blur, no smooth gradients.
import { ctx } from './engine.js';

export const DEPTH2 = typeof location !== 'undefined' && new URLSearchParams(location.search).get('depth') === '2';
const STRENGTH = 0.01;                                   // handoff: a few px between bed and surface over a full pan (bed ~9 px, fish ~4 px over 900 px)
export const ZBED = 0, ZSTRUCT = 0.25, ZFISH = 0.6, ZSURF = 1;
const SUN = [0.55, 1];                                   // shadow direction on screen (sun high, behind the angler's left)
const DEEP = [10, 42, 51];                               // #0a2a33
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const bay = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function layerShift(camX, camY, bx, by, z) {
  const k = (1 - z) * STRENGTH;
  return { x: Math.round((camX - bx) * k), y: Math.round((camY - by) * k) };
}

// ---- per scene, once: graded bed, structure shadow, caustic mask ----
function prep(sc) {
  if (sc._d2) return sc._d2;
  const w = sc.w, h = sc.h, src = sc.bed || sc.under;
  const bed = cv(w, h), g = bed.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0);
  const id = g.getImageData(0, 0, w, h), p = id.data;
  let lo = 255, hi = 0; const D = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const v = sc.depthAt ? Math.round(sc.depthAt(i % w, (i / w) | 0) * 255) : 160; D[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = Math.max(1, hi - lo);
  const mask = cv(w, h), mg = mask.getContext('2d'), mid = mg.createImageData(w, h), m = mid.data;
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i / w) | 0, dn = (D[i] - lo) / span, o = i * 4;
    // depth in 5 steps, dithered between steps (the deep end uses all 4 steps of tint)
    const st = Math.min(4, Math.floor((1 - dn) * 4 + bay(x, y))), wdeep = [0, 0.18, 0.36, 0.55, 0.72][st];
    const lm = 0.3 * p[o] + 0.59 * p[o + 1] + 0.11 * p[o + 2];
    for (let c = 0; c < 3; c++) {
      let v = lm + (p[o + c] - lm) * (1.25 - 0.6 * wdeep);                                // contrast falls off with depth
      if (st === 0) v *= [1.1, 1.06, 0.88][c];                                             // shallows: warm olive / ochre
      p[o + c] = Math.max(0, Math.min(255, v * (1 - wdeep) + DEEP[c] * wdeep));
    }
    // caustic mask: brightest over the shallow beds, gone over the drop-offs, in 4 dithered steps
    const ms = Math.max(0, Math.min(4, Math.floor(dn * 4 + bay(x + 1, y) - 0.6)));
    m[o] = m[o + 1] = m[o + 2] = 255; m[o + 3] = [0, 64, 128, 192, 255][ms];
  }
  g.putImageData(id, 0, 0); mg.putImageData(mid, 0, 0);
  // structure drop shadow: its silhouette, a few px along the sun, 50% checker
  let sshadow = null;
  if (sc.struct) {
    sshadow = cv(w, h); const sg = sshadow.getContext('2d');
    sg.drawImage(sc.struct, Math.round(SUN[0] * 3), Math.round(SUN[1] * 4));
    sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#061a1c'; sg.fillRect(0, 0, w, h);
    sg.globalCompositeOperation = 'destination-in'; sg.fillStyle = sg.createPattern(dither(2), 'repeat'); sg.fillRect(0, 0, w, h);
  }
  return (sc._d2 = { bed, mask, sshadow });
}

// 4×4 ordered-dither stencils: level 1..3 = 25 / 50 / 75 % of pixels
const DITH = {};
function dither(level) {
  if (DITH[level]) return DITH[level];
  const c = cv(4, 4), g = c.getContext('2d'); g.fillStyle = '#fff';
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (bay(x, y) < level / 4) g.fillRect(x, y, 1, 1);
  return (DITH[level] = c);
}

// two caustic tiles: 1-bit webs, tileable, different scale so they never line up
function causticTile(n, seed) {
  const c = cv(n, n), g = c.getContext('2d'), im = g.createImageData(n, n), d = im.data, T = Math.PI * 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n * T, v = y / n * T;
    const a = Math.sin(u * 2 + Math.sin(v * 3 + seed) * 1.2), b = Math.sin(v * 2 - Math.sin(u * 2 + seed * 2) * 1.1), e = Math.sin((u + v) * 3 + Math.sin(u - v + seed));
    const s = Math.abs(a + b + e) / 3, on = s < 0.07 ? 255 : s < 0.12 && ((x + y) & 1) ? 255 : 0;   // line + dithered fringe
    const o = (y * n + x) * 4; d[o] = 200; d[o + 1] = 245; d[o + 2] = 210; d[o + 3] = on;
  }
  g.putImageData(im, 0, 0); return c;
}
let CA = null, CB = null, buf = null;

// ---- draw: bed, structure shadow, structure, caustics (before the fish) ----
export function drawStack(sc, camX, camY, bx, by, VW, VU, t, dstY = 0) {
  const P = prep(sc), sb = layerShift(camX, camY, bx, by, ZBED), ss = layerShift(camX, camY, bx, by, ZSTRUCT);
  const cx = Math.round(camX), cy = Math.round(camY);
  const clampX = v => Math.max(0, Math.min(sc.w - VW, v)), clampY = v => Math.max(0, Math.min(sc.h - VU, v));
  const bxs = clampX(cx - sb.x), bys = clampY(cy - sb.y);
  ctx.drawImage(P.bed, bxs, bys, VW, VU, 0, dstY, VW, VU);
  if (P.sshadow) ctx.drawImage(P.sshadow, bxs, bys, VW, VU, 0, dstY, VW, VU);             // on the bed: moves with the bed
  if (sc.struct) ctx.drawImage(sc.struct, clampX(cx - ss.x), clampY(cy - ss.y), VW, VU, 0, dstY, VW, VU);
  // caustics: Z 1 (they move with the surface), two layers at opposing angles, masked by the bed's depth
  if (!CA) { CA = causticTile(96, 0.7); CB = causticTile(64, 2.9); }
  const bw = Math.ceil(VW), bh = Math.ceil(VU);
  if (!buf || buf.width !== bw || buf.height !== bh) buf = cv(bw, bh);
  const g = buf.getContext('2d'); g.imageSmoothingEnabled = false;
  g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, bw, bh); g.globalCompositeOperation = 'lighter';
  tile(g, CA, cx + Math.floor(t * 0.13), cy + Math.floor(t * 0.07), bw, bh);
  tile(g, CB, cx - Math.floor(t * 0.09), cy + Math.floor(t * 0.11), bw, bh);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(P.mask, bxs, bys, bw, bh, 0, 0, bw, bh);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.2; ctx.drawImage(buf, 0, dstY); ctx.restore();
}
function tile(g, im, ox, oy, w, h) {
  const n = im.width, x0 = -(((ox % n) + n) % n), y0 = -(((oy % n) + n) % n);
  for (let y = y0; y < h; y += n) for (let x = x0; x < w; x += n) g.drawImage(im, x, y);
}

// ---- fish / lure shadows on the bed ----
// h = ft above the bottom. Near the bottom: offset ~2 px, 75% dither. Near the surface: up to ~24 px out, 25%.
const SH = new WeakMap();
function silhouette(c, level) {
  let m = SH.get(c); if (!m) SH.set(c, m = {});
  if (m[level]) return m[level];
  const s = cv(c.width, c.height), g = s.getContext('2d');
  g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#04141a'; g.fillRect(0, 0, s.width, s.height);
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = g.createPattern(dither(level), 'repeat'); g.fillRect(0, 0, s.width, s.height);
  return (m[level] = s);
}
export function shadowFor(h, bottomFt) {
  const k = Math.max(0, Math.min(1, h / Math.max(4, bottomFt)));
  return { dx: Math.round(SUN[0] * (2 + k * 22)), dy: Math.round(SUN[1] * (2 + k * 22)), level: k < 0.34 ? 3 : k < 0.67 ? 2 : 1 };
}
// fish: (x, y) is where the fish is drawn (Z 0.6); the shadow sits on the bed, so it also takes the bed-vs-fish shift
export function fishShadow(c, x, y, depthFt, bottomFt, bedVsFish) {
  const s = shadowFor(Math.max(0, bottomFt - (depthFt || 0)), bottomFt), im = silhouette(c, s.level);
  ctx.drawImage(im, Math.round(x - c.width / 2 + s.dx + bedVsFish.x), Math.round(y - c.height / 2 + s.dy + bedVsFish.y));
}
export function lureShadow(x, y, depthFt, bottomFt, bedVsLure) {
  const s = shadowFor(Math.max(0, bottomFt - (depthFt || 0)), bottomFt);
  const X = Math.round(x + s.dx + bedVsLure.x), Y = Math.round(y + s.dy + bedVsLure.y);
  ctx.save(); ctx.fillStyle = ctx.createPattern(ditherC(s.level, '#04141a'), 'repeat');
  ctx.fillRect(X - 4, Y - 1, 9, 3); ctx.fillRect(X - 2, Y - 2, 5, 5);           // lure body + bill, dithered by height
  ctx.restore();
}
const DC = {};
function ditherC(level, col) {
  const k = level + col; if (DC[k]) return DC[k];
  const c = cv(4, 4), g = c.getContext('2d'); g.drawImage(dither(level), 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, 4, 4);
  return (DC[k] = c);
}
