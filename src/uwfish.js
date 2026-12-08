// Underwater fish sprites (Largemouth-Complete-Animations): three builds — standard, heavy, trophy — each with
// cruise (4 frames, loop) and turn_left / turn_right (8 frames, once). Masters are 256×256 cells, fish facing north
// with the head pivot at (128,128); the body runs ~123 px down from it. Builds differ in girth, so a fat trophy
// reads differently from a slim small fish, and the length scales with weight on top of that.
// Colours blend toward the local water with depth (atlas depth settings), drawn rotated about the head.
import { ctx, getImage } from './engine.js';

const P = 'fish_uw/largemouth/';
export const BUILDS = ['standard', 'heavy', 'trophy'];
const CLIP = { cruise: { n: 4, ms: [100, 100, 100, 100], loop: true }, turn_left: { n: 8, ms: [60, 60, 60, 90, 60, 60, 60, 90] }, turn_right: { n: 8, ms: [60, 60, 60, 90, 60, 60, 60, 90] } };
// look "F, sunk in": real colours, mostly water, soft edge; deeper = more water, blurrier, fainter. Near the
// surface (under 2 ft, e.g. on a topwater bite) the fish clears up and is drawn above the green water layer.
const DEPTH = { mixShallow: 0.4, mixDeep: 0.58, mixSurf: 0.26, blurShallow: 0.8, blurDeep: 1.4, opShallow: 0.88, opDeep: 0.76, opSurf: 0.95 };
export const SURF_FT = 2;
const surfK = ft => Math.max(0, 1 - (ft || 0) / SURF_FT);   // 1 at the surface, 0 from 2 ft down
const CAN_BLUR = typeof document !== 'undefined' && 'filter' in (document.createElement('canvas').getContext('2d') || {});
// fish near the surface are queued while drawing and painted after the water layer (flushTopUw)
let topQ = null;
export function beginUw() { topQ = []; }
export function flushTopUw() { const q = topQ || []; topQ = null; for (const fn of q) fn(); }
const MASTER_LEN = 123, STEPS = 64;   // 64 headings: turns read as smooth, not stepped
export const UW_ART = BUILDS.flatMap(b => Object.keys(CLIP).map(c => `${P}${b}/${c}-master`));

export const buildFor = lb => lb < 3.5 ? 'standard' : lb < 7 ? 'heavy' : 'trophy';
const FORCE_SHADOW = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fishart') === 'shadow';   // ?fishart=shadow compares
export const uwReady = (spId) => !FORCE_SHADOW && spId === 'largemouth_bass' && !!getImage(`${P}standard/cruise-master`);

// animation state on the fish object: picks cruise, or a turn clip while it is turning hard. The clip advances by an
// accumulated phase (frame time × rate), so a change of swim speed never makes the frame jump.
function frameOf(f, turn, now) {
  const a = f.uw || (f.uw = { clip: 'cruise', phase: Math.random() * 400, last: now });
  const dt = Math.min(100, now - a.last); a.last = now;
  if (a.clip === 'cruise' && Math.abs(turn) > 0.25) { a.clip = turn > 0 ? 'turn_right' : 'turn_left'; a.phase = 0; }
  a.phase += dt / (f.uwRate || 1);
  let c = CLIP[a.clip], total = c.ms.reduce((s, m) => s + m, 0);
  if (!c.loop && a.phase >= total) { a.clip = 'cruise'; a.phase = 0; c = CLIP.cruise; total = c.ms.reduce((s, m) => s + m, 0); }
  let t = a.phase % total;
  for (let i = 0; i < c.n; i++) { if (t < c.ms[i]) return [a.clip, i]; t -= c.ms[i]; }
  return [a.clip, 0];
}

const cache = new Map(), shadows = new WeakMap();
let shadowHook = null;
export function setShadowHook(fn) { shadowHook = fn; }
function shadowOf(c) {
  let s = shadows.get(c); if (s) return s;
  s = document.createElement('canvas'); s.width = c.width; s.height = c.height;
  const g = s.getContext('2d'); g.filter = 'blur(2px)'; g.drawImage(c, 0, 0); g.filter = 'none';
  g.globalCompositeOperation = 'source-in'; g.fillStyle = '#061418'; g.fillRect(0, 0, s.width, s.height);
  shadows.set(c, s); return s;
}
function cell(build, clip, frame, step, len, water, depthK, surf) {
  const w = water ? water.map(v => v & 0xF0) : [32, 64, 48], dk = Math.round(depthK * 4) / 4, sk = Math.round(surf * 4) / 4;
  const key = `${build}|${clip}|${frame}|${step}|${len}|${w}|${dk}|${sk}`;
  let c = cache.get(key); if (c) return c;
  const src = getImage(`${P}${build}/${clip}-master`); if (!src) return null;
  const s = len / MASTER_LEN, S = Math.ceil(2 * MASTER_LEN * s * 1.1) + 4;
  c = document.createElement('canvas'); c.width = S; c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.translate(S / 2, S / 2); g.rotate(step * Math.PI * 2 / STEPS);
  g.drawImage(src, frame * 256, 0, 256, 256, -128 * s, -128 * s, 256 * s, 256 * s);   // head pivot on the canvas centre
  // depth: blend toward the local water (sunk in), less of it near the surface
  const deepMix = DEPTH.mixShallow + (DEPTH.mixDeep - DEPTH.mixShallow) * dk, mix = deepMix + (DEPTH.mixSurf - deepMix) * sk;
  const d = g.getImageData(0, 0, S, S), px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 90) { px[i + 3] = 0; continue; }
    const a = px[i + 3] / 255;
    for (let j = 0; j < 3; j++) { const v = px[i + j] / a; px[i + j] = Math.round(v + (w[j] - v) * mix); }
    px[i + 3] = 255;
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.putImageData(d, 0, 0);
  const blur = (DEPTH.blurShallow + (DEPTH.blurDeep - DEPTH.blurShallow) * dk) * (1 - sk);   // soft edge, crisp at the surface
  if (CAN_BLUR && blur > 0.15) {
    const b = document.createElement('canvas'); b.width = S; b.height = S;
    const bg = b.getContext('2d'); bg.filter = `blur(${blur.toFixed(2)}px)`; bg.drawImage(c, 0, 0); c = b;
  }
  if (cache.size > 900) cache.clear();
  cache.set(key, c); return c;
}

// Draw a fish at its head point (x, y). angle: 0 = head up, clockwise. len: scene px. depthFt: 0 shallow … 10+ deep.
// turn: recent heading change (radians, + = right). alpha: extra fade (interest).
export function drawUwFish(f, lb, x, y, angle, len, depthFt, water, turn = 0, alpha = 1) {
  const build = f.build || (f.build = buildFor(lb));
  // tail beats faster the faster it swims (slow lazy fin when hovering); the body sways with the beat
  const sp = Math.hypot(f.vx || 0, f.vd || 0);
  if (!f.uwFixed) f.uwRate = sp < 0.03 ? 2 : sp < 0.08 ? 1.3 : sp < 0.14 ? 0.8 : 0.5;   // 4 tiers: hover / cruise / chase / dart
  const [clip, frame] = frameOf(f, turn, performance.now());
  const step = ((Math.round(angle / (Math.PI * 2 / STEPS)) % STEPS) + STEPS) % STEPS;
  const dk = Math.max(0, Math.min(1, (depthFt || 0) / 10));
  const sk = surfK(depthFt);
  const c = cell(build, clip, frame, step, Math.round(len / 4) * 4, water, dk, sk); if (!c) return false;
  const opD = DEPTH.opShallow + (DEPTH.opDeep - DEPTH.opShallow) * dk, op = (opD + (DEPTH.opSurf - opD) * sk) * alpha;
  // soft shadow on the bottom, offset more the higher the fish swims above it; fainter for deep fish
  const sh = shadowOf(c), off = Math.round(3 + (1 - dk) * 8);
  const paint = () => {
    if (shadowHook) shadowHook(c, x, y, depthFt, op);                 // depth stack: dithered shadow on the lakebed
    else { ctx.save(); ctx.globalAlpha = op * 0.35 * (1 - dk * 0.5); ctx.drawImage(sh, Math.round(x - sh.width / 2 + off * 0.6), Math.round(y - sh.height / 2 + off)); ctx.restore(); }
    ctx.save(); ctx.globalAlpha = op; ctx.drawImage(c, Math.round(x - c.width / 2), Math.round(y - c.height / 2)); ctx.restore();
  };
  if (topQ && sk > 0) topQ.push(paint); else paint();
  return true;
}
