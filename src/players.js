// Anglers from the hand-off: roster.json (heads + torsos, front/rear), motion.json (rear fishing animation).
// Front portrait: 100×96 canvas, torso then head at the same origin. Rear fishing frame: 88×56, pivot (44,52);
// rod drawn under the torso from rod_grip_px, rear head drawn at head_offset_px.
import { ctx, getImage, loadImages } from './engine.js';

export const P = { roster: null, motion: null, heads: [], outfits: [] };
const img = path => getImage('players/' + path.replace(/\.png$/, ''));

export async function loadPlayers() {
  const j = async f => (await fetch('assets/players/' + f)).json();
  [P.roster, P.motion] = await Promise.all([j('roster.json'), j('motion.json')]);
  const files = new Set(['players/Angler-Motion-Atlas']);
  const heads = new Map(), outfits = new Map();
  for (const a of P.roster.roster) for (const [cw, f] of Object.entries(a.colorways)) {
    heads.set(`${a.head_id}/${cw}`, { key: `${a.head_id}/${cw}`, front: f.front_head, rear: f.rear_head, name: a.name });
    outfits.set(`${a.torso_id}/${cw}`, { key: `${a.torso_id}/${cw}`, front: f.front_torso, rear: f.rear_torso, name: a.name });
    for (const p of Object.values(f)) files.add('players/' + p.replace(/\.png$/, ''));
  }
  P.heads = [...heads.values()]; P.outfits = [...outfits.values()];
  await loadImages([...files]);
}

// ---- new 8-direction angler (assets/angler8, built by tools/build-angler8.py) ----
// Body back layer, then any head (at the body's own head anchor for that frame), then the body's front layer
// (raised arms, hands, rod). Frames: <DIR><0-3> rod positions, <DIR>p0-p5 pull, <DIR>p6-p9 reel loop.
export const A8 = { meta: null, idx: null, loading: new Set() };
const A8_ON = false;                       // switched off: back to the previous angler (the new packs need rework)
export async function loadAngler8() {
  try { A8.meta = await (await fetch('assets/angler8/meta.json')).json(); A8.idx = new Map(A8.meta.frames.map((f, i) => [f, i])); } catch {}
}
const k8 = s => s.replace('/', '_');
const files8 = look => [`angler8/body/${k8(look.outfit)}_back`, `angler8/body/${k8(look.outfit)}_front`, `angler8/head/${k8(look.head)}`];
export function angler8Ready(look) {
  if (!A8_ON || !A8.meta || !look || typeof look.head !== 'string' || typeof look.outfit !== 'string') return false;
  const f = files8(look); if (f.every(n => getImage(n))) return true;
  const id = f.join('|'); if (!A8.loading.has(id)) { A8.loading.add(id); loadImages(f); }
  return false;
}
export function drawAngler8(look, frame, px, py, g = ctx) {
  const M = A8.meta, i = A8.idx && A8.idx.get(frame); if (i == null) return false;
  const [back, front, head] = files8(look).map(n => getImage(n)); if (!back) return false;
  const [W, H] = M.cell, c = i % M.cols, r = Math.floor(i / M.cols), ox = Math.round(px - M.pivot[0]), oy = Math.round(py - M.pivot[1]);
  g.drawImage(back, c * W, r * H, W, H, ox, oy, W, H);
  const a = M.head[look.outfit]?.[i];
  if (a && head) { const [hw, hh] = M.headCell; g.drawImage(head, c * hw, r * hh, hw, hh, ox + a[0] - hw / 2, oy + a[1] - hh / 2, hw, hh); }
  if (front) g.drawImage(front, c * W, r * H, W, H, ox, oy, W, H);
  return true;
}

export const headOf = k => P.heads.find(h => h.key === k) || P.heads[0];
export const outfitOf = k => P.outfits.find(o => o.key === k) || P.outfits[0];
export const defaultLook = (i = 0) => { const a = P.roster.roster[i % P.roster.roster.length]; return { head: `${a.head_id}/default`, outfit: `${a.torso_id}/default` }; };

// Front portrait (catch / weigh-in / creation). (x, y) = bottom centre. scale = integer.
export function drawFront(look, x, y, scale = 1, g = ctx) {
  const t = img(outfitOf(look.outfit).front), h = img(headOf(look.head).front);
  const w = 100 * scale, hh = 96 * scale;
  if (t) g.drawImage(t, Math.round(x - w / 2), Math.round(y - hh), w, hh);
  if (h) g.drawImage(h, Math.round(x - w / 2), Math.round(y - hh), w, hh);
}

// ---- rear animation ----
export function clip(name) { return P.motion.clips[name]; }
// Returns pose name for a clip at time ms since start (holds last frame for non-looping clips).
export function poseAt(name, ms) {
  const c = clip(name); let t = c.loop ? ms % c.frames.reduce((s, f) => s + f.ms, 0) : ms;
  for (const f of c.frames) { if (t < f.ms) return f.pose; t -= f.ms; }
  return c.frames[c.frames.length - 1].pose;
}
export function clipLength(name) { return clip(name).frames.reduce((s, f) => s + f.ms, 0); }
// ms at which a clip's event fires (e.g. cast → line_release)
export function eventTime(name, ev) { let t = 0; for (const f of clip(name).frames) { if (f.event_on_enter === ev) return t; t += f.ms; } return 0; }

// 8-way hold pose from a screen-space direction (dx, dy). dy < 0 = up into the lake.
export function holdFor(dx, dy) {
  const a = Math.atan2(dy, dx) * 180 / Math.PI;           // 0 right, -90 up
  const dirs = [[-90, 'hold_up'], [-45, 'hold_upper_right'], [0, 'hold_right'], [45, 'hold_lower_right'], [90, 'hold_down'], [135, 'hold_lower_left'], [180, 'hold_left'], [-180, 'hold_left'], [-135, 'hold_upper_left']];
  let best = dirs[0], bd = 999;
  for (const d of dirs) { const dd = Math.abs(a - d[0]); if (dd < bd) { bd = dd; best = d; } }
  return best[1];
}

// Pixel rod: cork handle (2 px), reel block, dark blank, pale tip. bend > 0 pulls the middle toward the line.
const ROD = { cork: '#8a6a3a', corkHi: '#b8945a', blank: '#1c1612', blankHi: '#6e5a3e', tip: '#d8d0b8', reel: '#4a4e52', reelHi: '#a0a4a8' };
function px(x, y, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); }
export function drawRod(gx, gy, tx, ty, bend = 0) {
  const len = Math.hypot(tx - gx, ty - gy) || 1, nx = -(ty - gy) / len, ny = (tx - gx) / len;
  const mx = (gx + tx) / 2 + nx * bend * len * 0.12, my = (gy + ty) / 2 + ny * bend * len * 0.12;
  const n = Math.ceil(len * 1.4); let last = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
    const x = a * gx + b * mx + c * tx, y = a * gy + b * my + c * ty, key = Math.round(x) + ',' + Math.round(y);
    if (key === last) continue; last = key;
    if (t < 0.22) { px(x, y, ROD.cork); px(x + 1, y, (i & 1) ? ROD.corkHi : ROD.cork); }          // handle, 2 px
    else if (t < 0.9) px(x, y, (i % 5 === 0) ? ROD.blankHi : ROD.blank);                          // blank with guides
    else px(x, y, ROD.tip);
  }
  // reel just above the handle, offset to the side
  const rx = gx + (tx - gx) * 0.18 + nx * 2, ry = gy + (ty - gy) * 0.18 + ny * 2;
  ctx.fillStyle = ROD.reel; ctx.fillRect(Math.round(rx) - 1, Math.round(ry) - 1, 3, 3); px(rx - 1, ry - 1, ROD.reelHi);
}

// Draw the rear angler. (px, py) = world pivot on screen. rodVec optional override [dx, dy]. Returns rod tip.
export function drawRear(look, pose, px, py, rodVec, rodBend = 0) {
  const v = P.motion.variants[look.outfit] || P.motion.variants[Object.keys(P.motion.variants)[0]];
  const p = v.poses[pose];
  const ox = Math.round(px - P.motion.bottom_center[0]), oy = Math.round(py - P.motion.bottom_center[1]);
  const gx = ox + p.rod_grip_px[0], gy = oy + p.rod_grip_px[1];
  const [vx, vy] = rodVec || p.example_rod_vector_px;
  // rod: pixel-drawn in the angler's own pixel grid (so it scales with the sprite), under the torso
  const tx = gx + vx, ty = gy + vy;
  drawRod(gx, gy, tx, ty, rodBend);
  const atlas = getImage('players/Angler-Motion-Atlas'), r = p.atlas_rect;
  if (atlas) ctx.drawImage(atlas, r[0], r[1], r[2], r[3], ox, oy, r[2], r[3]);
  const head = img(headOf(look.head).rear);
  if (head) ctx.drawImage(head, ox + p.head_offset_px[0], oy + p.head_offset_px[1]);
  return { x: tx, y: ty };
}
