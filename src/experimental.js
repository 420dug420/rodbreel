// EXPERIMENTS, switched on with ?fx=<list> (comma separated) or ?fx=all:
//   line   — the fishing line, rod tip to lure: sags into a curve with slack, pulls straight under tension, sways in wind
//   clouds — cloud shadows drifting over the water with the wind (on the bottom, so they move with it)
//   mist   — morning / fog mist: pale banks floating above the surface, passing faster than the water (closer to you)
//   bait   — minnow schools (boids) that flee bass and the lure; now and then a bass crashes a school: a boil,
//            scattering bait and jumping minnows, showing where the bass are
//   ripples— live ripple simulation (ripplesim.js)
import { ctx } from './engine.js';

const FX = typeof location !== 'undefined' ? (new URLSearchParams(location.search).get('fx') || '') : '';
const DEFAULT_ON = ['xray', 'wild', 'ripples', 'line', 'bait', 'clouds', 'mist', 'grade'];   // on for everyone unless ?fx=none
export const fx = name => FX === 'all' || FX.split(',').includes(name) || (FX !== 'none' && DEFAULT_ON.includes(name));
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// ---- line ----
// tip, end: screen px. ten: tension 0..100 (-1 slack). wind: 0..1, t: frame
export function drawLine(tip, end, ten, wind, t) {
  if (!tip || !end) return;
  const dx = end.x - tip.x, dy = end.y - tip.y, L = Math.hypot(dx, dy); if (L < 4) return;
  const slack = ten < 0 ? 0.22 : Math.max(0, 0.13 - ten / 600);              // fraction of the length it bellies out
  const nx = -dy / L, ny = dx / L, sway = Math.sin(t * 0.03) * 0.4 + 0.6;
  const cx = tip.x + dx * 0.5 + nx * L * slack * sway * (wind > 0.3 ? 1.4 : 1), cy = tip.y + dy * 0.5 + ny * L * slack * sway + L * slack * 0.5;
  ctx.save(); ctx.fillStyle = ten > 70 ? '#f0e0d0' : '#d8e4dc';
  const n = Math.max(8, Math.round(L / 2));
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
    const x = a * tip.x + b * cx + c * end.x, y = a * tip.y + b * cy + c * end.y;
    // fade toward the lure (it goes under / gets thin), a glint travels along a tight line
    const glint = ten > 40 && Math.abs(((t * 0.02) % 1) - u) < 0.03;
    ctx.globalAlpha = (glint ? 1 : 0.85) * (1 - u * 0.35);
    ctx.fillStyle = '#0a1a14'; ctx.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);   // its shadow on the water
    ctx.fillStyle = glint ? '#ffffff' : ten > 70 ? '#f0e0d0' : '#d8e4dc'; ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
  ctx.restore();
}

// ---- cloud shadows: world-anchored, drifting ----
let CLOUD = null;
function cloudTex() {
  if (CLOUD) return CLOUD;
  const W = 512, H = 512, c = cv(W, H), g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data;
  const blobs = Array.from({ length: 9 }, () => [Math.random() * W, Math.random() * H, 60 + Math.random() * 90, 40 + Math.random() * 60]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (const [bx, by, rx, ry] of blobs) for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) {
      const q = ((x - bx - ox) / rx) ** 2 + ((y - by - oy) / ry) ** 2; if (q < 1) v = Math.max(v, 1 - q);
    }
    d[(y * W + x) * 4 + 3] = Math.round(255 * Math.min(1, v * 1.6));            // soft edge
  }
  g.putImageData(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#021014'; g.fillRect(0, 0, W, H);
  return (CLOUD = c);
}
export function drawClouds(camX, camY, VW, VU, t, wind, weather) {
  if (weather >= 3 && weather !== 5) return;                                     // overcast-type skies: no distinct shadows
  const C = cloudTex(), sp = 0.15 + wind * 0.5, ox = ((-camX - t * sp) % 512 + 512) % 512 - 512, oy = ((-camY - t * sp * 0.3) % 512 + 512) % 512 - 512;
  ctx.save(); ctx.globalAlpha = 0.28;
  for (let y = oy; y < VU; y += 512) for (let x = ox; x < VW; x += 512) ctx.drawImage(C, Math.round(x), Math.round(y));
  ctx.restore();
}

// ---- mist: banks above the water, parallax 1.3 ----
let MIST = null;
function mistTex() {
  if (MIST) return MIST;
  const W = 640, H = 320, c = cv(W, H), g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W * Math.PI * 2, v = y / H * Math.PI * 2;
    const n = Math.sin(u * 2 + Math.sin(v * 3) * 1.5) * 0.5 + Math.sin(u * 5 - v * 2 + 1.3) * 0.3 + Math.sin(v * 2 + 0.5) * 0.6;
    const o = (y * W + x) * 4; d[o] = 220; d[o + 1] = 232; d[o + 2] = 228; d[o + 3] = Math.round(255 * Math.max(0, Math.min(1, (n - 0.15) / 0.9)));
  }
  g.putImageData(im, 0, 0); return (MIST = c);
}
export function drawMist(camX, camY, bx, by, VW, VU, t, hour, weather) {
  const amt = weather === 7 ? 0.5 : hour >= 5 && hour < 9 ? 0.35 * (1 - (hour - 5) / 4) : FX.split(',').includes('mist') ? 0.3 : 0;   // naming it in the URL forces it on
  if (amt <= 0.02) return;
  const M = mistTex(), k = 1.3, ox = ((-(camX - bx) * k - t * 0.12) % 640 + 640) % 640 - 640, oy = ((-(camY - by) * k) % 320 + 320) % 320 - 320;
  ctx.save(); ctx.globalAlpha = amt;
  for (let y = oy; y < VU; y += 320) for (let x = ox; x < VW; x += 640) ctx.drawImage(M, Math.round(x), Math.round(y));
  ctx.restore();
}

// ---- grade: time-of-day colour grading (multiply + light), replaces the flat sky tint ----
// hour: 0-24 (fractional). (lx, ly): the angler's lantern on screen. t: frame
const GRADE = [  // [hour, multiply rgb, glow rgb, glow alpha (top of the view), lantern 0..1, moon 0..1]
  [0, [70, 88, 150], [80, 110, 170], 0.0, 1, 1], [4.5, [80, 92, 150], [90, 110, 170], 0.0, 1, 0.8],
  [6, [255, 196, 170], [255, 170, 110], 0.35, 0.5, 0], [8, [255, 236, 214], [255, 220, 170], 0.15, 0, 0],
  [11, [255, 255, 255], [255, 255, 255], 0, 0, 0], [16, [255, 250, 236], [255, 240, 200], 0.05, 0, 0],
  [19, [255, 178, 128], [255, 150, 70], 0.4, 0.2, 0], [20.5, [150, 120, 170], [200, 110, 90], 0.25, 0.7, 0.3],
  [22, [70, 88, 150], [80, 110, 170], 0, 1, 1], [24, [70, 88, 150], [80, 110, 170], 0, 1, 1]];
export function gradeFX(w, h, hour, lx, ly, t, weather) {
  let a = GRADE[0], b = GRADE[0];
  for (let i = 0; i < GRADE.length - 1; i++) if (hour >= GRADE[i][0] && hour < GRADE[i + 1][0]) { a = GRADE[i]; b = GRADE[i + 1]; }
  const f = (hour - a[0]) / Math.max(0.01, b[0] - a[0]), m = (x, y) => x + (y - x) * f;
  const mul = a[1].map((v, i) => m(v, b[1][i]) | 0), glow = a[2].map((v, i) => m(v, b[2][i]) | 0), ga = m(a[3], b[3]), lan = m(a[4], b[4]), moon = m(a[5], b[5]);
  ctx.save();
  if (mul.some(v => v < 254)) { ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = `rgb(${mul})`; ctx.fillRect(0, 0, w, h); }
  if (ga > 0.01) {                                                                // low sun: warm light from the far shore
    const g = ctx.createLinearGradient(0, 0, 0, h * 0.6); g.addColorStop(0, `rgba(${glow},${ga})`); g.addColorStop(1, `rgba(${glow},0)`);
    ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  if (moon > 0.05 && weather < 3) {                                               // moon path: a column of glitter on the far water
    ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = '#c8d8ff';
    for (let i = 0; i < 70; i++) {
      const y = (i * 37 % 100) / 100 * h * 0.55, spread = 6 + y * 0.25, x = w * 0.62 + Math.sin(i * 12.9 + t * 0.07) * spread;
      if (((t + i * 7) % 24) < 12) { ctx.globalAlpha = moon * 0.8; ctx.fillRect(Math.round(x), Math.round(y), (i % 3) + 1, 1); }
    }
    ctx.globalAlpha = 1;
  }
  if (lan > 0.05) {                                                               // lantern on the boat: warm pool of light
    const fl = 1 + Math.sin(t * 0.13) * 0.04 + Math.sin(t * 0.31) * 0.03, R = 95 * fl;
    const g = ctx.createRadialGradient(lx, ly, 4, lx, ly, R);
    g.addColorStop(0, `rgba(255,200,120,${0.55 * lan})`); g.addColorStop(0.5, `rgba(255,170,90,${0.2 * lan})`); g.addColorStop(1, 'rgba(255,160,80,0)');
    ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

// ---- lightning X-ray: for a moment after a flash the whole bottom lights and every fish shows as a silhouette ----
export function xrayLight(w, h, k) {
  ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = `rgba(190,215,255,${(0.65 * k).toFixed(3)})`; ctx.fillRect(0, 0, w, h); ctx.restore();
}
