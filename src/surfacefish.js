// Fish breaking the surface (Lake-01 surface-fish set): jump, head_shake, surface_roll, tail_slap.
// Per species: shadow (white opacity mask), body (daylight colours), splash, each 1056×320 = 4 rows × 11 cells of 96×80.
// Water anchor (48, 62) goes on the fish's lake point. Sprites face right; left = mirror every plane together.
import { ctx, getImage } from './engine.js';
let ATLAS = null;
export async function loadSurfaceAtlas() {
  try { const r = await fetch('assets/surface/atlas.json'); if (r.ok) ATLAS = await r.json(); } catch {}
  // largemouth builds (Largemouth-Complete-Animations): same 96×80 cells and frames, sized 30/36/41 underwater
  if (ATLAS && ATLAS.species.largemouth_bass) for (const [b, len] of [['standard', 40], ['heavy', 48], ['trophy', 55]])
    ATLAS.species['largemouth_' + b] = { ...ATLAS.species.largemouth_bass, profile_length_px: len, body: `largemouth_${b}/body.png`, shadow: `largemouth_${b}/shadow.png`, splash: `largemouth_${b}/splash.png` };
  return ATLAS;
}
loadSurfaceAtlas();
const fileId = id => id === 'channel_catfish' ? 'catfish' : id;
export const SURF_BUILD_ART = ['standard', 'heavy', 'trophy'].flatMap(b => ['body', 'shadow', 'splash'].map(p => `surface/largemouth_${b}/${p}`));
export const surfaceReady = id => !!(ATLAS && ATLAS.species[fileId(id)] && getImage(`surface/${fileId(id)}/body`));
export const CLIPS = ['jump', 'head_shake', 'surface_roll', 'tail_slap'];

// start a clip: { clip, t0 (ms), dir (+1 right / −1 left) }
export function startSurface(id, clip, dir) { return surfaceReady(id) ? { id: fileId(id), clip, t0: performance.now(), dir: dir < 0 ? -1 : 1, loops: 0 } : null; }

// current frame index, or −1 when a one-shot clip has finished (looping clips run until `until`)
export function surfaceFrame(s, until = 0) {
  const c = ATLAS.clips[s.clip], ms = c.frame_ms, total = ms.reduce((a, b) => a + b, 0);
  let t = performance.now() - s.t0;
  if (c.loop) { if (until && performance.now() > until) return -1; t %= total; } else if (t >= total) return -1;
  for (let i = 0; i < ms.length; i++) { if (t < ms[i]) return i; t -= ms[i]; }
  return ms.length - 1;
}

const shadowCache = new Map();
function shadowCell(id, row, col, rgb) {
  const key = `${id}|${row}|${col}|${rgb}`; let c = shadowCache.get(key); if (c) return c;
  const m = getImage(`surface/${id}/shadow`); c = document.createElement('canvas'); c.width = 96; c.height = 80;
  const g = c.getContext('2d'); g.drawImage(m, col * 96, row * 80, 96, 80, 0, 0, 96, 80);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = `rgb(${rgb})`; g.fillRect(0, 0, 96, 80);
  if (shadowCache.size > 300) shadowCache.clear(); shadowCache.set(key, c); return c;
}

// draw at screen point (x, y) = the fish's lake point. scale: whole-number-ish factor matching the fish length.
// water: local water RGB; bed: 0..1 bottom visibility (shadow fades as the bottom disappears)
export function drawSurface(s, frame, x, y, scale, water, bed = 1) {
  const row = ATLAS.clips[s.clip].row, A = ATLAS.water_anchor_px, w = 96 * scale, h = 80 * scale;
  ctx.save(); ctx.translate(Math.round(x), Math.round(y));
  if (s.dir < 0) ctx.scale(-1, 1);                                   // mirror all planes together
  const ox = -A[0] * scale, oy = -A[1] * scale;
  const dark = (water || [32, 56, 32]).map(v => Math.round(v * 0.45)).join(',');
  ctx.globalAlpha = 0.35 * Math.max(0, Math.min(1, bed));
  if (ctx.globalAlpha > 0.01) ctx.drawImage(shadowCell(s.id, row, frame, dark), ox, oy, w, h);
  ctx.globalAlpha = 1;
  for (const plane of ['body', 'splash']) ctx.drawImage(getImage(`surface/${s.id}/${plane}`), frame * 96, row * 80, 96, 80, ox, oy, w, h);
  ctx.restore();
}
// after a jump the fish re-enters ~24 native px ahead of the anchor (local x 72): resume the underwater fish there
export const reentryPx = (s, scale) => (72 - ATLAS.water_anchor_px[0]) * scale * s.dir;
export const profileLen = id => ATLAS ? ATLAS.species[fileId(id)].profile_length_px : 40;
