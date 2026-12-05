// Underwater fish silhouettes, built from OUR fish art (technique referenced from the ROM: one dark tone,
// fixed rotation steps, size by fish). Source per species: assets/fish/<id>_swim.png → fx/bass.png for bass
// → a simple species-shaped outline until art exists. Cached per species × size × angle.
import { getImage } from './engine.js';
import { SPECIES } from './shared/rules.js';

const STEPS = 16, TONE = [8, 22, 20];          // rotation steps (ROM-like), silhouette colour
// overhead outline profiles: length px at 1×, body width ratio, tail ratio
const PROFILE = {
  largemouth_bass: [28, 0.30, 0.30], smallmouth_bass: [26, 0.28, 0.30], spotted_bass: [26, 0.28, 0.30],
  black_crappie: [22, 0.40, 0.32], bluegill: [18, 0.50, 0.30], walleye: [30, 0.22, 0.28],
  northern_pike: [40, 0.16, 0.24], channel_catfish: [32, 0.30, 0.30], yellow_perch: [20, 0.28, 0.30], rock_bass: [18, 0.42, 0.30],
};
const cache = new Map();
// MOCKUP ONLY: ?romshadow=1 uses two whole fish frames cut from the original ROM (assets/_ref, not shipped)
const ROMREF = typeof location !== 'undefined' && new URLSearchParams(location.search).has('romshadow');
function romFrame(sp, lb, angle) {
  const img = getImage(sp <= 2 ? '_ref/rom_fish_0' : '_ref/rom_fish_1'); if (!img) return null;
  const right = Math.sin(angle) > 0, size = Math.round(Math.min(1.4, Math.max(0.6, 0.6 + lb / 15)) * 10) / 10;
  const key = `rom|${sp <= 2}|${size}|${right}`; if (cache.has(key)) return cache.get(key);
  const c = canvas(Math.round(img.width * size), Math.round(img.height * size)), g = c.getContext('2d');
  g.imageSmoothingEnabled = false; if (right) { g.translate(c.width, 0); g.scale(-1, 1); }   // frames face left
  g.drawImage(img, 0, 0, c.width, c.height); cache.set(key, c); return c;
}

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// hard-edged alpha (no anti-aliasing) and a single tone
function toneHard(c) {
  const g = c.getContext('2d', { willReadFrequently: true }), d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const on = d.data[i + 3] > 110;
    d.data[i] = TONE[0]; d.data[i + 1] = TONE[1]; d.data[i + 2] = TONE[2]; d.data[i + 3] = on ? 255 : 0;
  }
  g.putImageData(d, 0, 0); return c;
}

// head-up source shape for a species at a given length (px)
function source(id, len) {
  const art = getImage(`fish/${id}_swim`) || (id.endsWith('_bass') && id !== 'rock_bass' ? getImage('fx/bass') : null);
  if (art) {
    const k = len / art.height, c = canvas(Math.max(1, Math.round(art.width * k)), Math.round(len));
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(art, 0, 0, c.width, c.height);
    return c;
  }
  const [, wr, tr] = PROFILE[id] || PROFILE.largemouth_bass;
  const w = Math.max(3, Math.round(len * wr)), c = canvas(w + 2, Math.round(len) + 1), g = c.getContext('2d');
  const cx = c.width / 2, body = len * (1 - tr);
  g.fillStyle = '#000'; g.beginPath(); g.ellipse(cx, body / 2 + 1, w / 2, body / 2, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(cx, body - 1); g.lineTo(cx - w * 0.45, len); g.lineTo(cx, len - tr * len * 0.35); g.lineTo(cx + w * 0.45, len); g.closePath(); g.fill();
  if (id === 'channel_catfish') { g.beginPath(); g.ellipse(cx, w * 0.45, w * 0.55, w * 0.5, 0, 0, Math.PI * 2); g.fill(); }
  return c;
}

// sp: species index, lb: weight, angle: radians (0 = head up, clockwise), scale: perspective factor
export function silhouette(sp, lb, angle, scale = 1) {
  if (ROMREF) { const f = romFrame(sp, lb, angle); if (f) return f; }
  const id = SPECIES[sp].id, base = (PROFILE[id] || PROFILE.largemouth_bass)[0];
  const size = Math.round(Math.min(1.8, Math.max(0.7, 0.7 + lb / 12)) * scale * 10) / 10;
  const step = ((Math.round(angle / (Math.PI * 2 / STEPS)) % STEPS) + STEPS) % STEPS;
  const key = `${id}|${size}|${step}|${getImage(`fish/${id}_swim`) ? 1 : 0}`;
  if (cache.has(key)) return cache.get(key);
  const src = source(id, base * size), a = step * Math.PI * 2 / STEPS;
  const r = Math.ceil(Math.hypot(src.width, src.height)) + 2, c = canvas(r, r), g = c.getContext('2d');
  g.imageSmoothingEnabled = false; g.translate(r / 2, r / 2); g.rotate(a); g.drawImage(src, -src.width / 2, -src.height / 2);
  const out = toneHard(c); cache.set(key, out); return out;
}

// ── Streak shadows (mock-up of the original's look, from the gameplay video) ──────────────────────
// A long thin see-through body (~8:1) drawn along a bent spine, in 4 fixed poses, shown at 16 angle
// steps and swapped every few frames. Head is blunt and sits at the draw point.
//   pose 0 straight (running) · 1 gentle curve · 2 J / hook (turning) · 3 full curl (thrashing)
// tone 'deep' = faint blue-grey (cruising / approaching) · 'hooked' = bright yellow-green near the top
export const POSE = { STRAIGHT: 0, SLIGHT: 1, CURVE: 2, HOOK: 3, CURL: 4 };
const TONES = { deep: ['#5f8088', '#86a8ae'], hooked: ['#9cc060', '#d8f098'] };   // [edge, core]
const BEND = [0, 0.35, 0.9, 2.7, 5.6];                                                // total bend, radians

// fish length in scene px: big, readable shadows (a 3 lb bass is about a fifth of the view wide, as in the original)
export function streakLen(lb, scale = 1) { return Math.round(Math.min(150, Math.max(48, 42 + lb * 9)) * scale); }
// girth: small fish are slim, big ones fat (width relative to the art's proportions)
export function girthFor(lb) { return Math.round(Math.min(1.55, Math.max(0.78, 0.78 + lb * 0.07)) * 10) / 10; }

// returns { c, hx, hy }: canvas plus the head's pixel position in it
export function streak(pose, side, angle, len, tone = 'hooked', sp = null, water = null, girth = 1) {
  if (sp != null && water) { const m = maskStreak(sp, pose, side, angle, len, water, girth); if (m) return m; }
  const step = ((Math.round(angle / (Math.PI * 2 / STEPS)) % STEPS) + STEPS) % STEPS;
  len = Math.max(10, Math.round(len)); side = side < 0 ? -1 : 1;
  const key = `streak|${pose}|${side}|${step}|${len}|${tone}`;
  if (cache.has(key)) return cache.get(key);
  // spine, head first, tail toward +y before rotation
  const pts = [], B = BEND[pose] || 0; let x = 0, y = 0, h = Math.PI / 2;
  for (let i = 0; i <= len; i++) {
    const t = i / len; pts.push([x, y, t]);
    const kap = pose === 3 ? (t < 0.45 ? 0 : B / (0.55 * len)) : B / len;
    h += side * kap; x += Math.cos(h); y += Math.sin(h);
  }
  const Wd = Math.max(3, len / 8), width = t => t < 0.15 ? Wd * (0.75 + t / 0.15 * 0.25) : Math.max(1, Wd * (1 - (t - 0.15) / 0.85));
  const S = len * 2 + 8, c = canvas(S, S), g = c.getContext('2d');
  g.translate(S / 2, S / 2); g.rotate(step * Math.PI * 2 / STEPS);
  const [edge, core] = TONES[tone] || TONES.hooked;
  for (const [px, py, t] of pts) { g.fillStyle = edge; g.beginPath(); g.arc(px, py, width(t) / 2, 0, Math.PI * 2); g.fill(); }
  for (const [px, py, t] of pts) { if (width(t) < 2.5) continue; g.fillStyle = core; g.beginPath(); g.arc(px, py, width(t) / 2 - 1, 0, Math.PI * 2); g.fill(); }
  // hard edges, no anti-aliasing
  const d = g.getImageData(0, 0, S, S);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 100 ? 255 : 0;
  g.setTransform(1, 0, 0, 1, 0, 0); g.putImageData(d, 0, 0);
  const out = { c, hx: S / 2, hy: S / 2 }; cache.set(key, out); return out;
}

// ── Mask shadows (assets/shadows/<body>.png from the AI artist spec) ─────────────────────────────
// Sheet: 5 frames of 256×256 (straight, slight, curve, hook, curl), head tip on the frame centre pointing up,
// tail bending right, spine 120 px. Greyscale: 255 core, 170 body. We rotate + shrink at full res, then
// threshold back to two hard tones and colour them from the water behind the fish.
const BODY = { largemouth_bass: 'bass', smallmouth_bass: 'bass', spotted_bass: 'bass', rock_bass: 'bass', yellow_perch: 'bass',
  northern_pike: 'long', walleye: 'long', black_crappie: 'deep', bluegill: 'deep', channel_catfish: 'cat' };
const TINT = [0xC8, 0xF0, 0xBE];
// Built with plain math from the sheet's pixels (read once per sheet): no canvas-to-canvas copies of the sheet per
// pose, which stalls Chrome's GPU canvas. Shapes are cached apart from colour, so a fish moving over new water
// only re-tints a cached shape.
const sheetPx = new Map(), geo = new Map(), tinted = new Map();
function pixels(img) {
  let p = sheetPx.get(img); if (p) return p;
  const c = canvas(img.width, img.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  p = { w: img.width, h: img.height, d: g.getImageData(0, 0, img.width, img.height).data }; sheetPx.set(img, p); return p;
}
function shape(sheet, pose, side, step, len, girth = 1) {
  const key = `${sheet.src}|${pose}|${side}|${step}|${len}|${girth}`; let s = geo.get(key); if (s) return s;
  const P = pixels(sheet), k = len / 120, S = Math.ceil(256 * k * Math.max(1, girth)) + 2, out = new Uint8Array(S * S);
  const a = step * Math.PI * 2 / STEPS, ca = Math.cos(a), sa = Math.sin(a), half = S / 2, fx0 = pose * 256;
  for (let oy = 0; oy < S; oy++) for (let ox = 0; ox < S; ox++) {
    let hit = 0, core = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {          // 2×2 supersample, then threshold → hard edge
      const dx = ox + 0.25 + i * 0.5 - half, dy = oy + 0.25 + j * 0.5 - half;
      const rx = (dx * ca + dy * sa) / k, ry = (-dx * sa + dy * ca) / k;   // undo rotation, then scale
      const sx = Math.floor(128 + rx / girth * side), sy = Math.floor(128 + ry);  // undo mirror + girth (wider or slimmer); frame centre = head
      if (sx < 0 || sy < 0 || sx > 255 || sy > 255) continue;
      const o = (sy * P.w + fx0 + sx) * 4; if (P.d[o + 3] < 128) continue;
      hit++; if (P.d[o] >= 212) core++;
    }
    if (hit >= 2) out[oy * S + ox] = core * 2 >= hit ? 2 : 1;
  }
  s = { S, m: out }; if (geo.size > 1500) geo.clear(); geo.set(key, s); return s;
}
export function maskStreak(sp, pose, side, angle, len, water, girth = 1) {
  const id = SPECIES[sp].id;   // v2: one sheet per species (catfish file is named 'catfish'), group sheet as fallback
  const sheet = getImage(`shadows/species/${id === 'channel_catfish' ? 'catfish' : id}`) || getImage(`shadows/${BODY[id] || 'bass'}`); if (!sheet) return null;
  const step = ((Math.round(angle / (Math.PI * 2 / STEPS)) % STEPS) + STEPS) % STEPS;
  len = Math.max(12, Math.round(len / 2) * 2); side = side < 0 ? -1 : 1;
  const w = water.map(v => v & 0xF0), key = `${sheet.src}|${pose}|${side}|${step}|${len}|${girth}|${w}`;
  let t = tinted.get(key); if (t) return t;
  const { S, m } = shape(sheet, pose, side, step, len, girth);
  const body = w.map((v, j) => Math.round(v + (TINT[j] - v) * 0.6)), core = w.map((v, j) => Math.round(v + (TINT[j] - v) * 0.85));   // pale, glowing body
  const img = new ImageData(S, S), px = img.data;
  for (let i = 0; i < m.length; i++) if (m[i]) { const c = m[i] === 2 ? core : body, o = i * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255; }
  const c = canvas(S, S); c.getContext('2d').putImageData(img, 0, 0);
  t = { c, hx: S / 2, hy: S / 2 }; if (tinted.size > 800) tinted.clear(); tinted.set(key, t); return t;
}

// effect strips drawn as greyscale masks → white (255) / pale cyan (170), cached per image
const fxTinted = new Map();
export function tintedFx(img) {
  if (fxTinted.has(img)) return fxTinted.get(img);
  const c = canvas(img.width, img.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3]) { const core = px[i] >= 212; px[i] = core ? 255 : 0xA8; px[i + 1] = core ? 255 : 0xF0; px[i + 2] = core ? 255 : 0xF0; }
  const out = canvas(img.width, img.height); out.getContext('2d').putImageData(d, 0, 0);   // plain canvas: GPU-friendly to draw every frame
  fxTinted.set(img, out); return out;
}
