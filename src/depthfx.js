// Depth pass for the fishing view (?depth=1 while on trial). Layers, back to front:
//   bottom   — the scene's under layer graded by depth (deep = dark, blue), refraction wobble, parallax 0.82
//   caustics — moving light web on the bottom, only in the shallows and out of shade
//   motes    — suspended specks on 3 planes, each with its own parallax and size
//   rays     — slanted sun shafts that sway (weather and hour dim them)
//   (fish, lure, veil, ripples, props: fishing.js)
//   sky      — the far water reflects the sky (fresnel), in shimmering bands; glints twinkle on top
//   canopy   — near tree crowns at the side edges, parallax 1.35, swaying (tree spots only)
//   vignette
import { ctx, getImage } from './engine.js';

const DQ = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('depth') : null;
export const DEPTHFX = DQ !== '0' && DQ !== '2';          // on by default (look B); ?depth=0 off
export const FULL = DQ === '1';                           // ?depth=1: + shafts, specks, sky, canopy, vignette (first mock)
const PB = 0.82;                                   // bottom moves at 82% of the camera
const LIGHT = [1, 1.15, 0.55, 0.45, 0.35, 0.85, 0.2, 0.4];
const SKY = [[150, 196, 220], [165, 210, 232], [150, 160, 168], [128, 140, 150], [112, 124, 134], [150, 190, 210], [80, 88, 98], [170, 176, 180]];
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- per scene: graded bottom + caustic mask (built once, cached on the scene) ----
function prep(sc) {
  if (sc._dfx) return sc._dfx;
  const w = sc.w, h = sc.h, src = cv(w, h), g = src.getContext('2d', { willReadFrequently: true });
  g.drawImage(sc.under, 0, 0);
  const id = g.getImageData(0, 0, w, h), p = id.data;
  const dimg = sc.depthAt ? null : null;
  // depth map range for this scene → 0 deep .. 1 shallow
  let lo = 255, hi = 0; const D = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = sc.depthAt ? Math.round(sc.depthAt(x, y) * 255) : 160; D[y * w + x] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = Math.max(1, hi - lo);
  const mask = cv(w, h), mg = mask.getContext('2d'), mid = mg.createImageData(w, h), m = mid.data;
  for (let i = 0; i < w * h; i++) {
    const dn = (D[i] - lo) / span, o = i * 4, deep = Math.pow(1 - dn, 1.8) * 0.5, lift = 1 + dn * 0.3;
    // saturation ×1.6 and contrast ×1.45 around a mid green: the bed reads as plants and stones, not haze
    const lm = 0.3 * p[o] + 0.59 * p[o + 1] + 0.11 * p[o + 2];
    for (let c = 0; c < 3; c++) p[o + c] = Math.max(0, Math.min(255, ((lm + (p[o + c] - lm) * 1.6) - 70) * 1.45 + 78));
    // shallows: warmer and brighter (sun reaching the bottom); deep: sinks toward dark teal
    p[o] = Math.min(255, (p[o] * lift + 6 * dn) * (1 - deep) + 6 * deep);
    p[o + 1] = Math.min(255, (p[o + 1] * lift + 8 * dn) * (1 - deep) + 30 * deep);
    p[o + 2] = Math.min(255, p[o + 2] * (1 - deep) + 44 * deep);
    const sh = sc.shadeAt ? sc.shadeAt(i % w, (i / w) | 0) : 0;
    m[o] = m[o + 1] = m[o + 2] = 255; m[o + 3] = Math.round(255 * Math.pow(dn, 1.4) * Math.max(0, 1 - sh * 3));
  }
  g.putImageData(id, 0, 0); mg.putImageData(mid, 0, 0);
  // trees for the near canopy, if this is a tree spot
  return (sc._dfx = { bottom: src, mask });
}

// ---- caustic frames: tileable 96×96, drawn at 2× (chunky) ----
const CT = 96, CN = 32; let CAUS = null;
function caustics() {
  if (CAUS) return CAUS;
  CAUS = [];
  const TAU = Math.PI * 2;
  for (let f = 0; f < CN; f++) {
    const c = cv(CT, CT), g = c.getContext('2d'), im = g.createImageData(CT, CT), d = im.data, t = f / CN * TAU;
    for (let y = 0; y < CT; y++) for (let x = 0; x < CT; x++) {
      const u = x / CT * TAU, v = y / CT * TAU;
      // three crossing wave sheets; the light gathers where they nearly cancel
      const a = Math.sin(u * 2 + Math.sin(v * 2 + t) * 1.1 + t), b = Math.sin(v * 3 - Math.sin(u * 1 - t) * 1.3 - t), e = Math.sin((u + v) * 2 + Math.sin(u * 3 + t) + 2 * t);
      const s = Math.abs(a + b + e) / 3, k = Math.pow(Math.max(0, 1 - s * 4.2), 2.2);
      const q = k > 0.55 ? 1 : k > 0.22 ? 0.5 : 0;               // posterised: 2 tones, pixel-art look
      d[(y * CT + x) * 4] = 210; d[(y * CT + x) * 4 + 1] = 250; d[(y * CT + x) * 4 + 2] = 205; d[(y * CT + x) * 4 + 3] = Math.round(q * 255);
    }
    g.putImageData(im, 0, 0); CAUS.push(c);
  }
  return CAUS;
}

// ---- state carried between frames ----
let buf = null, motes = null, glints = [], vign = null, vkey = '';
function moteField() {
  if (motes) return motes;
  motes = [];
  for (let i = 0; i < 260; i++) {
    const z = i < 130 ? 0 : i < 220 ? 1 : 2;                        // far / mid / near plane
    motes.push({ u: Math.random() * 4096, v: Math.random() * 4096, z, ph: Math.random() * 6.3, sp: 0.4 + Math.random() * 0.8 });
  }
  return motes;
}

export function bottomOffset(camX, camY, bx, by) { return { x: (camX - bx) * (1 - PB), y: (camY - by) * (1 - PB) }; }
// how far a thing at depthFt slides with the bottom (0 at the surface, the bottom's share at ~15 ft)
export function sinkShift(off, depthFt) { const k = Math.min(1, (depthFt || 0) / 15); return { x: off.x * k, y: off.y * k }; }

const HQ = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('hour') : null;   // ?hour=13 to preview by day
function light(weather, hour) {
  if (HQ != null) hour = +HQ;
  let l = LIGHT[weather] ?? 1;
  if (hour < 6 || hour >= 21) l *= 0.25; else if (hour < 8 || hour >= 18) l *= 0.6;
  return l;
}

// bottom + caustics + far motes + rays (before the fish)
const BUFS = {};
export function drawDeep(sc, camX, camY, bx, by, VW, VU, t, wind, weather, hour, dstY = 0) {
  const P = prep(sc), off = bottomOffset(camX, camY, bx, by);
  const sx = Math.max(0, Math.min(sc.w - VW, camX - off.x)), sy0 = Math.max(0, Math.min(sc.h - VU, camY - off.y));
  // refraction: rows of 2 slide sideways on a slow travelling wave, stronger in wind
  const amp = 0.8 + wind * 1.4;
  for (let y = 0; y < VU; y += 2) {
    const dx = Math.round(Math.sin((sy0 + y) * 0.085 + t * 0.045) * amp + Math.sin((sy0 + y) * 0.031 - t * 0.02) * amp * 0.6);
    const hh = Math.min(2, VU - y);
    ctx.drawImage(P.bottom, Math.round(sx), Math.round(sy0 + y), VW + 4, hh, dx - 2, dstY + y, VW + 4, hh);
  }
  const L = light(weather, hour);
  // caustics: tiled, drifting with the bottom, masked to the shallows (kept faintly at night too, so the water stays alive)
  {
    const C = caustics(), fr = C[Math.floor(t / 4) % CN];
    const bk = Math.ceil(VW) + 'x' + Math.ceil(VU), buf = BUFS[bk] || (BUFS[bk] = cv(Math.ceil(VW), Math.ceil(VU)));
    const g = buf.getContext('2d'); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, buf.width, buf.height); g.imageSmoothingEnabled = false;
    const S2 = CT * 2, ox = -((sx + t * 0.15) % S2), oy = -((sy0 + t * 0.08) % S2);
    for (let y = oy; y < VU; y += S2) for (let x = ox; x < VW; x += S2) g.drawImage(fr, Math.round(x), Math.round(y), S2, S2);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(P.mask, Math.round(sx), Math.round(sy0), buf.width, buf.height, 0, 0, buf.width, buf.height);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.max(0.16, Math.min(0.5, 0.42 * L)); ctx.drawImage(buf, 0, dstY); ctx.restore();
  }
  if (!FULL || dstY) return;
  drawMotes(camX, camY, VW, VU, t, 0, L);
  // sun shafts from the upper left, swaying; they slide at mid-water speed
  if (L > 0.3) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const px = camX * 0.9;
    for (let i = 0; i < 6; i++) {
      const base = ((i * 173 + 40 - px) % (VW + 240) + VW + 240) % (VW + 240) - 120 + Math.sin(t * 0.006 + i * 1.9) * 18;
      const wdt = 16 + (i * 37) % 30, a = (0.035 + 0.03 * Math.sin(t * 0.011 + i * 2.3) ** 2) * L;
      const gr = ctx.createLinearGradient(0, 0, 0, VU);
      gr.addColorStop(0, `rgba(200,240,190,${a})`); gr.addColorStop(0.7, `rgba(160,220,170,${a * 0.35})`); gr.addColorStop(1, 'rgba(160,220,170,0)');
      ctx.fillStyle = gr; ctx.beginPath();
      ctx.moveTo(base, 0); ctx.lineTo(base + wdt, 0); ctx.lineTo(base + wdt + VU * 0.42, VU); ctx.lineTo(base + VU * 0.42 - wdt * 0.6, VU); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

function drawMotes(camX, camY, VW, VU, t, plane, L) {
  const M = moteField(), PZ = [0.86, 0.93, 0.98], RW = VW + 16, RH = VU + 16;
  ctx.save();
  for (const m of M) {
    if (plane === 0 ? m.z === 2 : m.z !== 2) continue;
    const pz = PZ[m.z];
    const x = (((m.u + Math.sin(t * 0.01 * m.sp + m.ph) * 6 - camX * pz) % RW) + RW) % RW - 8;
    const y = (((m.v + t * 0.04 * m.sp - camY * pz) % RH) + RH) % RH - 8;
    const tw = 0.5 + 0.5 * Math.sin(t * 0.05 * m.sp + m.ph);
    ctx.globalAlpha = (m.z === 0 ? 0.22 : m.z === 1 ? 0.35 : 0.5) * (0.5 + tw * 0.5) * (0.4 + 0.6 * L);
    ctx.fillStyle = m.z === 2 ? '#d8f0c0' : '#a8d8a8';
    if (m.z === 2) {                                                  // near the lens: a soft 4×4 blob, out of focus
      const X = Math.round(x), Y = Math.round(y), a = ctx.globalAlpha;
      ctx.globalAlpha = a * 0.35; ctx.fillRect(X - 1, Y, 4, 2); ctx.fillRect(X, Y - 1, 2, 4); ctx.globalAlpha = a; ctx.fillRect(X, Y, 2, 2);
    } else ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
  ctx.restore();
}

// after the veil, before the ripples: near motes
export function drawMid(camX, camY, VW, VU, t, weather, hour) { if (FULL) drawMotes(camX, camY, VW, VU, t, 1, light(weather, hour)); }

// after the ripples, before the props: sky reflection on the far water + glints
export function drawSky(sc, camX, camY, VW, VU, t, wind, weather, hour, farFt) {
  if (!FULL) return;
  const [r, g, b] = SKY[weather] || SKY[0], L = light(weather, hour), dim = 0.35 + 0.65 * Math.min(1, L);
  ctx.save();
  for (let y = 0; y < VU; y += 3) {
    const ft = farFt(camY + y);                                       // distance of this row from the boat
    const a = sstep(12, 80, ft) * 0.5;
    if (a <= 0.01) continue;
    const band = 0.7 + 0.3 * Math.sin((camY + y) * 0.55 + t * 0.06) * Math.sin((camY + y) * 0.13 - t * 0.02);
    ctx.globalAlpha = a * band; ctx.fillStyle = `rgb(${r * dim | 0},${g * dim | 0},${b * dim | 0})`;
    ctx.fillRect(0, y, VW, Math.min(3, VU - y));
  }
  ctx.restore();
  // glints: short-lived sparkles, more in wind and sun, more out far
  if (L > 0.3) {
    const n = Math.round((1 + wind * 4) * L * 1.5);
    for (let i = 0; i < n; i++) if (Math.random() < 0.5) {
      const y = Math.random() * VU * 0.85, wx = camX + Math.random() * VW;
      if (sc.surface && sc.surface.at(wx, camY + y) !== 0) continue;
      glints.push({ wx, wy: camY + y, life: 6 + (Math.random() * 10 | 0), big: Math.random() < 0.25 });
    }
    ctx.save(); ctx.fillStyle = '#f4fff0';
    glints = glints.filter(gl => {
      gl.life--; const x = Math.round(gl.wx - camX), y = Math.round(gl.wy - camY);
      ctx.globalAlpha = Math.min(1, gl.life / 4) * 0.9;
      ctx.fillRect(x, y, 1, 1); if (gl.big && gl.life > 3) { ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); }
      return gl.life > 0 && glints.length < 400;
    });
    ctx.restore();
  }
}

// near canopy (tree spots) + vignette: last thing over the upper view
const TREES = ['oak-232-0-0', 'maple-232-0-1', 'ash-232-0-0', 'oak-200-0-1', 'maple-216-0-0', 'cedar-208-18-0'];
export const CANOPY_ASSETS = TREES.map(n => `scenes/art-bank/${n}`);
let crowns = null;
function crownArt() {
  if (crowns) return crowns;
  const out = [];
  for (const a of CANOPY_ASSETS) {
    const im = getImage(a); if (!im) return null;
    // near the camera and against the light: darker, cooler, a touch of rim colour left in
    const c = cv(im.width, im.height), g = c.getContext('2d'); g.drawImage(im, 0, 0);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(6,18,10,0.72)'; g.fillRect(0, 0, c.width, c.height);
    out.push(c);
  }
  return (crowns = out);
}
function crownsAt(camX, camY, bx, by, VW, VU, t, wind, C, fn) {
  const k = 1.35, ox = (camX - bx) * k, oy = (camY - by) * k;
  for (let i = 0; i < 7; i++) {
    const side = i % 2 ? 1 : -1, img = C[i % C.length], s = 1.3, wy = -260 - i * 210;
    const y = wy - oy + VU, x = side < 0 ? -img.width * s * 0.74 - ox * 0.1 : VW - img.width * s * 0.26 - ox * 0.1;   // only the edge of each crown reaches in
    if (y > VU + 60 || y + img.height * s < -60) continue;
    fn(img, x + Math.sin(t * 0.02 + i) * (1 + wind * 3), y, img.width * s, img.height * s);
  }
}
// the crowns' shade lies on the water below them, further out and softer (sun high, a little to the left)
export function drawCanopyShade(camX, camY, bx, by, VW, VU, t, wind, trees) {
  const C = FULL && trees && crownArt(); if (!C) return;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, VW, VU); ctx.clip(); ctx.globalAlpha = 0.45; ctx.filter = 'brightness(0) blur(3px)';
  crownsAt(camX, camY, bx, by, VW, VU, t, wind, C, (img, x, y, w, h) => ctx.drawImage(img, Math.round(x + (x < VW / 2 ? 14 : -14)), Math.round(y + 26), w * 1.05, h * 1.05));
  ctx.restore();
}
export function drawNear(sc, camX, camY, bx, by, VW, VU, t, wind, trees) {
  if (!FULL) return;
  if (trees) {
    const C = crownArt();
    if (C) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, VW, VU); ctx.clip();
      crownsAt(camX, camY, bx, by, VW, VU, t, wind, C, (img, x, y, w, h) => ctx.drawImage(img, Math.round(x), Math.round(y), w, h));
      ctx.restore();
    }
  }
  const key = VW + 'x' + VU;
  if (key !== vkey) {
    vkey = key; vign = cv(Math.ceil(VW), Math.ceil(VU)); const g = vign.getContext('2d');
    const gr = g.createRadialGradient(VW / 2, VU * 0.62, VU * 0.35, VW / 2, VU * 0.62, VW * 0.78);
    gr.addColorStop(0, 'rgba(0,10,8,0)'); gr.addColorStop(1, 'rgba(0,10,8,0.55)');
    g.fillStyle = gr; g.fillRect(0, 0, VW, VU);
  }
  ctx.drawImage(vign, 0, 0);
}
