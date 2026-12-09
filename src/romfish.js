// ROM bass sprites with depth treatment "B" (approved mock-up):
//   rounded shading from the silhouette (lit from above-left), water swallowing the colour with depth (red first),
//   soft edge on deep fish, row wobble (refraction), a soft shadow on the bottom that moves out and softens the
//   higher the fish swims, and a V wake on the surface for fish in the top 2 ft.
// Art: assets/fish_rom/{small,medium,large}.png + romfish.json (tools/build-romfish.py). 8 headings: up, up-right,
// right drawn; the other five are mirrors. Frames: 4 swim, 2 mouth (taking the lure), 3–4 turn (thrash).
import { ctx, getImage } from './engine.js';

export const ROMFISH = typeof location === 'undefined' || new URLSearchParams(location.search).get('fish') !== 'old';
export const ROM_ART = ['fish_rom/small', 'fish_rom/medium', 'fish_rom/large'];
let META = null;
fetch('assets/fish_rom/romfish.json', { cache: 'no-store' }).then(r => r.json()).then(j => { META = j; }).catch(() => {});
const CAN_BLUR = typeof document !== 'undefined' && 'filter' in (document.createElement('canvas').getContext('2d') || {});
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export const romReady = () => !!META && ROM_ART.every(n => getImage(n));
// size class and scale: small under 2.5 lb, medium to 5, large above; large grows past 7 lb (1.8× at ~19 lb)
export function sizeFor(lb) {
  if (lb < 2.5) return { block: 'small', scale: Math.max(0.75, 0.75 + (lb / 2.5) * 0.25) };
  if (lb < 5) return { block: 'medium', scale: 0.85 + (lb - 2.5) / 2.5 * 0.15 };
  return { block: 'large', scale: Math.min(1.8, 1 + Math.max(0, lb - 7) * 0.065) };   // 10 lb 1.2×, 15 lb 1.5×, ~19 lb+ 1.8×
}

// heading (0 = head up, clockwise) → drawn row + mirror. Rows: 0 steep diag, 1 diag, 2 up, 3 right.
function pick(angle) {
  const a = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2), o = Math.round(a / (Math.PI / 4)) % 8;
  return [{ r: 2, fx: 0, fy: 0 }, { r: 1, fx: 0, fy: 0 }, { r: 3, fx: 0, fy: 0 }, { r: 1, fx: 0, fy: 1 },
          { r: 2, fx: 0, fy: 1 }, { r: 1, fx: 1, fy: 1 }, { r: 3, fx: 1, fy: 0 }, { r: 1, fx: 1, fy: 0 }][o];
}
function frameList(block, r, kind) {
  const row = META[block][r], fr = row.frames.filter(f => f.kind === kind);
  if (fr.length) return fr;
  return META[block][1].frames.filter(f => f.kind === kind);            // the steep diagonal has no mouth frames
}

// ---- one processed cell: flip, scale, shade, depth colour, soft edge ----
const cache = new Map();
const K = [0.07, 0.03, 0.045], MURK = [18, 58, 40];   // eased: a 6 ft fish keeps most of its colour
function cell(block, r, fi, kind, fx, fy, scale, dft, a8) {
  const key = `${block}|${r}|${kind}|${fi}|${fx}${fy}|${scale}|${dft}`; let c = cache.get(key); if (c) return c;
  const f = frameList(block, r, kind)[fi], src = getImage('fish_rom/' + block);
  const w = Math.max(1, Math.round(f.w * scale)), h = Math.max(1, Math.round(f.h * scale)), P = 3;
  c = cv(w + P * 2, h + P * 2); const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = scale !== 1; g.imageSmoothingQuality = 'high';
  g.save(); g.translate(P + (fx ? w : 0), P + (fy ? h : 0)); g.scale(fx ? -1 : 1, fy ? -1 : 1);
  g.drawImage(src, f.x, f.y, f.w, f.h, 0, 0, w, h); g.restore();
  const W = c.width, H = c.height, id = g.getImageData(0, 0, W, H), p = id.data;
  // height field: distance to the edge (two-pass chamfer), sqrt for a rounded body
  const D = new Float32Array(W * H), INF = 1e4;
  for (let i = 0; i < W * H; i++) D[i] = p[i * 4 + 3] > 90 ? INF : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!D[i]) continue;
    let v = D[i]; if (x) v = Math.min(v, D[i - 1] + 1); if (y) v = Math.min(v, D[i - W] + 1); if (x && y) v = Math.min(v, D[i - W - 1] + 1.4); if (y && x < W - 1) v = Math.min(v, D[i - W + 1] + 1.4); D[i] = v; }
  let mx = 1;
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (!D[i]) continue;
    let v = D[i]; if (x < W - 1) v = Math.min(v, D[i + 1] + 1); if (y < H - 1) v = Math.min(v, D[i + W] + 1); if (x < W - 1 && y < H - 1) v = Math.min(v, D[i + W + 1] + 1.4); if (y < H - 1 && x) v = Math.min(v, D[i + W - 1] + 1.4); D[i] = v; if (v > mx) mx = v; }
  const Hh = new Float32Array(W * H); for (let i = 0; i < W * H; i++) Hh[i] = Math.sqrt(D[i] / mx);
  const L = [-0.45, -0.55, 0.7], ln = Math.hypot(...L); L[0] /= ln; L[1] /= ln; L[2] /= ln;
  const HV = [L[0], L[1], L[2] + 1], hn = Math.hypot(...HV); HV[0] /= hn; HV[1] /= hn; HV[2] /= hn;
  const sh = new Float32Array(W * H), sp = new Float32Array(W * H); let sum = 0, cnt = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (!D[i]) continue;
    const gx = (Hh[i + 1] - Hh[i - 1]) * 1.5, gy = (Hh[i + W] - Hh[i - W]) * 1.5, n = Math.hypot(gx, gy, 1);
    const nx = -gx / n, ny = -gy / n, nz = 1 / n, d = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    sh[i] = 0.55 + 0.75 * d; sp[i] = Math.pow(Math.max(0, nx * HV[0] + ny * HV[1] + nz * HV[2]), 18); sum += sh[i]; cnt++;
  }
  let head = 0; const hx = Math.sin(a8), hy = -Math.cos(a8);                    // mouth: the far end of the body along the heading
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (D[y * W + x]) head = Math.max(head, (x + 0.5 - W / 2) * hx + (y + 0.5 - H / 2) * hy);
  const norm = cnt ? 0.95 / (sum / cnt) : 1, m = 1 - Math.exp(-0.05 * dft), T = K.map(k => Math.exp(-k * dft));
  for (let i = 0; i < W * H; i++) {
    const o = i * 4; if (!D[i]) { p[o + 3] = 0; continue; }
    const s = (sh[i] || 0.95) * norm, spec = sp[i] * 90;
    for (let j = 0; j < 3; j++) { const v = p[o + j] * s + spec * (j === 2 ? 0.85 : 1); p[o + j] = Math.max(0, Math.min(255, v * T[j] + MURK[j] * m)); }
    p[o + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  const blur = dft > 7 ? Math.min(0.7, (dft - 7) * 0.06) : 0;
  if (CAN_BLUR && blur > 0.1) { const b = cv(W, H), bg = b.getContext('2d'); bg.filter = `blur(${blur.toFixed(2)}px)`; bg.drawImage(c, 0, 0); c = b; }
  c.head = Math.max(0, head - 1);
  if (cache.size > 700) cache.clear();
  cache.set(key, c); return c;
}
const shadows = new Map();
function shadowOf(c, hgt) {
  const hb = Math.round(hgt), key = c; let m = shadows.get(key); if (!m) { m = {}; shadows.set(key, m); if (shadows.size > 700) shadows.clear(); }
  if (m[hb]) return m[hb];
  const P = 8, s = cv(c.width + P * 2, c.height + P * 2), g = s.getContext('2d');
  if (CAN_BLUR) g.filter = `blur(${(0.6 + hb * 0.22).toFixed(2)}px)`;
  g.drawImage(c, P, P); g.filter = 'none'; g.globalCompositeOperation = 'source-in'; g.fillStyle = '#04100c'; g.fillRect(0, 0, s.width, s.height);
  return (m[hb] = s);
}

// f: fish state (keeps its own animation clock). x, y: screen centre. angle: 0 = head up, clockwise.
// opts: { mode: 'swim' | 'mouth' | 'thrash', speed (ft/frame), alpha, bottomFt, t (frame) }
export function drawRomFish(f, lb, x, y, angle, depthFt, opts = {}) {
  if (!romReady()) return false;
  const { block, scale } = sizeFor(lb), pk = pick(angle), dft = Math.max(0, Math.min(20, Math.round(depthFt || 0)));
  const kind = opts.mode === 'mouth' ? 'mouth' : opts.mode === 'thrash' ? 'turn' : 'swim';
  const list = frameList(block, pk.r, kind);
  const a = f.rom || (f.rom = { ph: Math.random() * 40 });
  const sp = opts.speed || 0;
  a.ph += kind === 'swim' ? (sp < 0.03 ? 0.035 : sp < 0.08 ? 0.06 : 0.1) : kind === 'mouth' ? 0.08 : 0.12;   // tail beats faster with speed (≈2–6 frames/s: slow, lazy swimming)
  const fi = Math.floor(a.ph) % list.length;
  const a8 = Math.round((((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8 * Math.PI / 4;
  const c = cell(block, pk.r, fi, kind, pk.fx, pk.fy, Math.round(scale * 20) / 20, dft, a8);
  // (x, y) is the mouth (the fish's position in the game): the body sits behind it
  const mx = x, my = y; x = mx - Math.sin(a8) * c.head; y = my + Math.cos(a8) * c.head;
  const alpha = opts.alpha ?? 1, bottom = Math.max(dft + 1, opts.bottomFt || 14), hgt = bottom - dft;
  // shadow on the bottom: further out and softer the higher the fish
  if (opts.sil) { const s0 = shadowOf(c, 0); ctx.save(); ctx.globalAlpha = opts.sil; ctx.drawImage(s0, Math.round(x - s0.width / 2), Math.round(y - s0.height / 2)); ctx.restore(); return true; }   // backlit silhouette (lightning)
  const s = shadowOf(c, hgt);
  ctx.save(); ctx.globalAlpha = alpha * Math.max(0.12, 0.62 - 0.03 * hgt);
  ctx.drawImage(s, Math.round(x - s.width / 2 + hgt * 1.3 + 2), Math.round(y - s.height / 2 + hgt * 2.1 + 3)); ctx.restore();
  // fish, in 2-px strips that slide a pixel with the water (more water above, more wobble)
  const amp = 0.4 + dft * 0.07, t = opts.t || 0, x0 = Math.round(x - c.width / 2), y0 = Math.round(y - c.height / 2);
  ctx.save(); ctx.globalAlpha = alpha;
  for (let yy = 0; yy < c.height; yy += 2) {
    const dx = Math.round(Math.sin((y0 + yy) * 0.45 + t * 0.25) * amp), hh = Math.min(2, c.height - yy);
    ctx.drawImage(c, 0, yy, c.width, hh, x0 + dx, y0 + yy, c.width, hh);
  }
  ctx.restore();
  // V wake for fish in the top 2 ft that are moving
  if (dft <= 2 && sp > 0.02) {
    const hx = mx, hy = my;
    const bx = -Math.sin(angle), by = Math.cos(angle), px = -by, py = bx;
    ctx.save(); ctx.fillStyle = '#e1f8ee';
    for (let j = 0; j < 6; j++) {
      const age = (t + j * 5) % 30, al = Math.max(0, 0.67 - age * 0.024); if (al <= 0) continue;
      const back = 4 + age, spread = 2 + age * 0.55; ctx.globalAlpha = al * alpha;
      for (const sg of [-1, 1]) {
        const cx = hx + bx * back + px * sg * spread, cy = hy + by * back + py * sg * spread;
        ctx.fillRect(Math.round(cx), Math.round(cy), 2, 1); ctx.fillRect(Math.round(cx + bx * 2 + px * sg), Math.round(cy + by * 2 + py * sg), 1, 1);
      }
    }
    ctx.restore();
  }
  return true;
}

// ---- surface events (ROM frames): head shake, vertical jump, lateral jump — by size class ----
export const ROM_SURF_ART = ['fish_rom/surface_small', 'fish_rom/surface_medium', 'fish_rom/surface_large'];
let SURF = null;
fetch('assets/fish_rom/surface.json', { cache: 'no-store' }).then(r => r.json()).then(j => { SURF = j; }).catch(() => {});
export const romSurfReady = () => !!SURF && ROM_SURF_ART.every(n => getImage(n));
// type: 'shake' | 'vjump' | 'ljump'. dir: +1 right, -1 left (the ROM frames face left; mirrored for right)
export function startRomSurface(lb, type, dir, until) {
  if (!romSurfReady()) return null;
  const { block, scale } = sizeFor(lb), F = SURF[block], len = 60 * scale;
  let steps;                                                   // [clip, index, ms, x0, x1, lift0, lift1] (x in sprite lengths, lift 0..1)
  if (type === 'shake') steps = null;
  else if (type === 'vjump') steps = [['emerge', 0, 130, 0, 0, 0, 0.55], ['emerge', 0, 150, 0, 0, 0.55, 1], ['emerge', 0, 110, 0, 0, 1, 0.3], ['splash', 0, 230, 0, 0, 0, 0], ['drops', 0, 170, 0, 0, 0, 0]];
  else {
    const n = F.arcs.length, span = 1.4; steps = [['emerge', 0, 110, 0, 0.1, 0, 0.2]];
    for (let i = 0; i < n; i++) { const a = 0.1 + (span - 0.2) * i / n, b = 0.1 + (span - 0.2) * (i + 1) / n; steps.push(['arcs', i, 105, a, b, Math.sin(Math.PI * a / span), Math.sin(Math.PI * b / span)]); }
    steps.push(['dive', 0, 105, span - 0.1, span, 0.25, 0]);
    if (F.down) steps.push(['down', 0, 90, span, span, 0, 0]);
    steps.push(['splash', 0, 230, span, span, 0, 0], ['drops', 0, 170, span, span, 0, 0]);
  }
  return { rom: true, type, block, scale, len, dir: dir < 0 ? -1 : 1, t0: performance.now(), steps, until: until || performance.now() + 900 + Math.random() * 700,
           landPx: type === 'ljump' ? (dir < 0 ? -1 : 1) * 1.4 * len : 0 };
}
// current step, or null when it has finished
function stepOf(s, now) {
  const t = now - s.t0;
  if (!s.steps) { if (now > s.until) return null; const i = Math.floor(t / 95) % 4; return ['shake', i, 0, 0, 0, 0, 0, 0]; }
  let acc = 0;
  for (const st of s.steps) { if (t < acc + st[2]) return [...st, (t - acc) / st[2]]; acc += st[2]; }
  return null;
}
export const romSurfDone = s => !stepOf(s, performance.now());
// (x, y): where the fish meets the water
export function drawRomSurface(s, x, y) {
  const st = stepOf(s, performance.now()); if (!st) return false;
  const [clip, i, , x0, x1, l0, l1, k] = st, fr = SURF[s.block][clip][Math.min(i, SURF[s.block][clip].length - 1)]; if (!fr) return true;
  const im = getImage('fish_rom/surface_' + s.block), w = fr.w * s.scale, h = fr.h * s.scale;
  const dx = (x0 + (x1 - x0) * k) * s.len * s.dir, lift = (l0 + (l1 - l0) * k) * s.len * 0.55;
  const air = clip === 'arcs' || clip === 'dive';
  const cx = x + dx, by = y - lift + (air ? h / 2 : 0);          // in the air: centred on the arc; otherwise sitting on the water line
  if (air && lift > 2) {                                          // its shadow on the water under the leap
    ctx.save(); ctx.globalAlpha = 0.25; ctx.fillStyle = '#04100c';
    ctx.fillRect(Math.round(cx - w * 0.35), Math.round(y + 2), Math.round(w * 0.7), 2); ctx.restore();
  }
  ctx.save(); ctx.imageSmoothingEnabled = s.scale !== 1;
  ctx.translate(Math.round(cx), Math.round(by)); if (s.dir > 0) ctx.scale(-1, 1);   // ROM jump frames face left: mirror for a jump to the right
  ctx.drawImage(im, fr.x, fr.y, fr.w, fr.h, Math.round(-w / 2), Math.round(-h + h * 0.15), Math.round(w), Math.round(h));
  ctx.restore();
  return true;
}
