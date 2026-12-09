// EXPERIMENT (?fx=ripples): a live water surface. A low-res height field runs the wave equation every frame;
// anything that touches the water drops a pulse into it (the lure, a pop, fish in the top foot, rain, a jump), and
// the waves spread, cross and bounce. The upper view (bottom + fish, already drawn) is then re-sampled through the
// surface slope: refraction bends what you see under each ripple, and the slopes catch light (bright crests,
// dark troughs). Runs on screen pixels, after the underwater layers and before the pads.
import { ctx } from './engine.js';

const FXQ = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('fx') || '' : 'none';
export const RIPPLES = FXQ !== 'none';                // on (in rain only: see fishing.js); ?fx=none turns it off
const CELL = 3;                                     // one height cell per 3×3 screen pixels
let W = 0, H = 0, A = null, B = null, img = null, src = null;
function ensure(w, h) {
  const gw = Math.ceil(w / CELL) + 2, gh = Math.ceil(h / CELL) + 2;
  if (gw !== W || gh !== H) { W = gw; H = gh; A = new Float32Array(W * H); B = new Float32Array(W * H); }
}
// drop a pulse at screen pixel (sx, sy); r in cells; s strength (± height)
export function drop(sx, sy, r = 1.5, s = 1) {
  if (!A) return;
  const cx = sx / CELL + 1, cy = sy / CELL + 1, R = Math.ceil(r);
  for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
    const d = Math.hypot(x - cx, y - cy); if (d > r) continue;
    A[y * W + x] += s * (Math.cos(d / r * Math.PI) + 1) * 0.5;
  }
}
// shift the field when the camera moves (the waves stay put on the water, not on the screen)
let lastCam = null;
function follow(camX, camY, Z) {
  if (!lastCam) { lastCam = [camX, camY]; return; }
  const dx = Math.round((camX - lastCam[0]) * Z / CELL), dy = Math.round((camY - lastCam[1]) * Z / CELL);
  if (!dx && !dy) return;
  lastCam = [lastCam[0] + dx * CELL / Z, lastCam[1] + dy * CELL / Z];
  for (const F of [A, B]) {
    const C = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const sx = x + dx, sy = y + dy; if (sx >= 0 && sy >= 0 && sx < W && sy < H) C[y * W + x] = F[sy * W + sx]; }
    F.set(C);
  }
}
function step(damp) {
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    B[i] = ((A[i - 1] + A[i + 1] + A[i - W] + A[i + W]) * 0.5 - B[i]) * damp;
  }
  const t = A; A = B; B = t;
}
// w, h: screen pixels of the upper view. wind: 0..1 (rain / wind add their own drops)
export function rippleFrame(w, h, camX, camY, Z, wind, rain) {
  ensure(w, h); follow(camX, camY, Z);
  // ambient: a few tiny drops so open water never goes glassy-dead; many more in rain
  const n = rain ? 4 : 0;
  for (let i = 0; i < n; i++) drop(Math.random() * w, Math.random() * h, rain ? 1.1 : 1, (rain ? 0.9 : 0.5) * (Math.random() < 0.5 ? 1 : -1));
  step(0.975); step(0.975);                         // two steps a frame: waves travel ~2 cells (6 px) a frame
  // refract the picture already on the canvas
  src = ctx.getImageData(0, 0, w, h); const s = src.data;
  if (!img || img.width !== w || img.height !== h) img = ctx.createImageData(w, h);
  const o = img.data;
  for (let y = 0; y < h; y++) {
    const gy = y / CELL + 1, y0 = gy | 0, fy = gy - y0;
    for (let x = 0; x < w; x++) {
      const gx = x / CELL + 1, x0 = gx | 0, fx = gx - x0, i = y0 * W + x0;
      // bilinear height slope
      const hL = A[i - 1] * (1 - fy) + A[i - 1 + W] * fy, hR = A[i + 1] * (1 - fy) + A[i + 1 + W] * fy;
      const hU = A[i - W] * (1 - fx) + A[i - W + 1] * fx, hD = A[i + W] * (1 - fx) + A[i + W + 1] * fx;
      const sx = hR - hL, sy = hD - hU;
      let px = Math.round(x + sx * 3), py = Math.round(y + sy * 3);           // toned down: half the bend
      if (px < 0) px = 0; else if (px >= w) px = w - 1; if (py < 0) py = 0; else if (py >= h) py = h - 1;
      const k = (py * w + px) * 4, d = (y * w + x) * 4, light = (-sx - sy) * 32;   // light from the upper left
      o[d] = s[k] + light; o[d + 1] = s[k + 1] + light; o[d + 2] = s[k + 2] + light * 0.9; o[d + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}
