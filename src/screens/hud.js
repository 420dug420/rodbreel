import { ctx, text, box, wrap, art } from '../engine.js';
import { CONFIG } from '../config.js';
import { localParts } from '../shared/rules.js';

export const PALETTE = {
  boats: ['#c03030', '#3060c0', '#e0c030', '#30a050', '#a040c0', '#e07020', '#e0e0e0', '#303030'],
  caps: ['#2040a0', '#c02020', '#20a040', '#e0e0e0', '#202020', '#e0a020'],
  shirts: ['#30a050', '#c03030', '#3060c0', '#e0c030', '#a040c0', '#808080'],
};

export function clock() {
  const p = localParts(Date.now());
  const h12 = ((p.h + 11) % 12) + 1;
  return `${h12}:${String(p.min).padStart(2, '0')}${p.h < 12 ? 'A' : 'P'}`;
}
// light through the day (real Toronto clock, tournament runs to 9 PM) + fog. cx, cy: clear spot (boat) in fog.
let skyT = 0, skyHr = 12;
export function skyOverlay(w, h, weather, cx = null, cy = null) {
  if (Date.now() - skyT > 15000) { const t = localParts(Date.now()); skyHr = t.h + t.min / 60; skyT = Date.now(); }   // clock read every 15 s
  const hr = skyHr;
  // [hour, r, g, b, alpha]: dawn warm, midday clear, evening gold, dusk blue
  const K = [[5, 255, 150, 90, 0.18], [8, 255, 220, 180, 0], [16, 255, 220, 180, 0], [19, 255, 160, 70, 0.14], [21, 60, 70, 140, 0.28], [24, 30, 40, 90, 0.4]];
  let a = K[0], b = K[0];
  for (let i = 0; i < K.length - 1; i++) if (hr >= K[i][0] && hr < K[i + 1][0]) { a = K[i]; b = K[i + 1]; }
  if (hr < 5) { a = b = [0, 30, 40, 90, 0.4]; }
  const f = a === b ? 0 : (hr - a[0]) / (b[0] - a[0]), mix = j => a[j] + (b[j] - a[j]) * f, al = mix(4);
  if (al > 0.005) { ctx.fillStyle = `rgba(${mix(1) | 0},${mix(2) | 0},${mix(3) | 0},${al.toFixed(3)})`; ctx.fillRect(0, 0, w, h); }
  if (weather === 7) {                                                         // fog: thick except near the boat
    if (cx == null) { ctx.fillStyle = 'rgba(200,208,212,0.35)'; ctx.fillRect(0, 0, w, h); return; }
    const g = ctx.createRadialGradient(cx, cy, 40, cx, cy, 170);
    g.addColorStop(0, 'rgba(200,208,212,0.05)'); g.addColorStop(1, 'rgba(200,208,212,0.85)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
}

export function topHud(tempF) {
  text(`${tempF.toFixed(1)}F`, 4, 4, '#e0f0ff');
  const c = clock(); text(c, CONFIG.W - c.length * 6 - 4, 4, '#e0f0ff');
}
// Guide speech box (bottom). Portrait: assets/ui/guide.png (32x32) or placeholder.
export function speech(msg, x = 40, y = CONFIG.H - 52, w = CONFIG.W - 44) {
  box(x, y, w, 48);
  art('ui/guide', x + 4, y + 8, (px, py) => { ctx.fillStyle = '#c08860'; ctx.fillRect(px, py, 32, 32); ctx.fillStyle = '#402010'; ctx.fillRect(px, py, 32, 8); ctx.fillStyle = '#000'; ctx.fillRect(px + 6, py + 12, 20, 5); });
  wrap(msg, Math.floor((w - 48) / 6)).slice(0, 4).forEach((l, i) => text(l, x + 42, y + 6 + i * 10));
}
export function meter(x, y, h, v, label1, label2, color = '#e03030') {
  ctx.fillStyle = '#000'; ctx.fillRect(x, y, 10, h);
  ctx.fillStyle = '#4090e0'; ctx.fillRect(x - 1, y - 1, 12, 1); ctx.fillRect(x - 1, y + h, 12, 1);
  const f = Math.max(0, Math.min(1, v)) * (h - 2);
  ctx.fillStyle = color; ctx.fillRect(x + 2, y + h - 1 - f, 6, f);
  if (label1) text(label1, x - 6, y - 10, '#fff');
  if (label2) text(label2, x - 6, y + h + 3, '#fff');
}
