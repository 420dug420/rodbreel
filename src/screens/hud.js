import { ctx, text, box, wrap, art, panel, textWidth, capHeight, UI, getImage } from '../engine.js';
let speechMsg = null, speechT = 0;
import { state } from '../state.js';
import { CONFIG } from '../config.js';
import { localParts } from '../shared/rules.js';
import { sfx } from '../sound.js';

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
const storm = { next: 0, flash: -1e9, boom: 0 };
export const stormFlash = () => storm.flash;          // last lightning (performance.now ms)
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
  if (weather === 6) {                                                         // storm: dark sky, lightning every 3-8 s, thunder after
    ctx.fillStyle = 'rgba(20,28,40,0.28)'; ctx.fillRect(0, 0, w, h);
    const now = performance.now();
    if (!storm.next) storm.next = now + 3000 + Math.random() * 5000;
    if (now >= storm.next) { storm.flash = now; storm.next = now + 3000 + Math.random() * 5000; storm.boom = now + 300 + Math.random() * 1700; }
    if (storm.boom && now >= storm.boom) { storm.boom = 0; sfx('thunder', { vol: 0.6 + Math.random() * 0.4 }); }
    const fa = Math.max(0, 1 - (now - storm.flash) / 160) * 0.45;           // a brief brightening, no strobing
    if (fa > 0.01) { ctx.fillStyle = `rgba(235,240,255,${fa.toFixed(3)})`; ctx.fillRect(0, 0, w, h); }
  } else storm.next = 0;
  if (weather === 7) {                                                         // fog: thick except near the boat
    if (cx == null) { ctx.fillStyle = 'rgba(200,208,212,0.35)'; ctx.fillRect(0, 0, w, h); return; }
    const g = ctx.createRadialGradient(cx, cy, 40, cx, cy, 170);
    g.addColorStop(0, 'rgba(200,208,212,0.05)'); g.addColorStop(1, 'rgba(200,208,212,0.85)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
}

// Small framed label. align: 'l' (x = left edge), 'c' (x = centre), 'r' (x = right edge). Returns its width.
export function chip(str, x, y, color = UI.cream, align = 'l') {
  const w = Math.ceil(textWidth(str)) + 12, h = 18;
  const left = align === 'c' ? Math.round(x - w / 2) : align === 'r' ? x - w : x;
  panel(left, y, w, h); text(str, left + 6, y + Math.round((h - capHeight()) / 2), color);
  return w;
}
// Top bar: water temp (left), weigh-in countdown (centre), clock (right)
// the shown water temperature eases toward the real one, one ROM raw step (0.4 F) at a time
let shownT = null, shownTick = 0;
export function topHud(tempF) {
  if (shownT == null || Math.abs(tempF - shownT) > 30) shownT = tempF;
  else if (++shownTick % 8 === 0) shownT += Math.max(-0.4, Math.min(0.4, tempF - shownT));
  chip(`WATER ${shownT.toFixed(1)}F`, 3, 3, UI.cream);
  const mins = state.minutesToClose();
  chip(`WEIGH-IN ${Math.floor(mins / 60)}H${String(mins % 60).padStart(2, '0')}`, CONFIG.W / 2, 3, UI.hi, 'c');
  chip(clock(), CONFIG.W - 3, 3, UI.cream, 'r');
}
// Guide speech box (bottom). Portrait: assets/ui/guide.png (32x32) or placeholder.
// face: portrait column to hold (4 = mad); emote: 0 sparkle, 1 anger mark, 2 sweat drop (guide/emotes), drawn after the text
export function speech(msg, x = 40, y = CONFIG.H - 52, w = CONFIG.W - 44, face = null, emote = null) {
  box(x, y, w, 48);
  // the Ranger (Tutorial-Ranger art): 64x64 portrait standing on the box's left edge, mouth moving while new
  const P = getImage('guide/portraits');
  if (P) {
    if (msg !== speechMsg) { speechMsg = msg; speechT = performance.now(); }
    const talking = performance.now() - speechT < 2200, col = face != null ? face : talking ? (Math.floor(performance.now() / 155) & 1) : 0;
    ctx.save(); ctx.beginPath(); ctx.rect(x - 4, y - 24, 70, 70); ctx.clip(); ctx.drawImage(P, col * 64, 0, 64, 64, x + 2, y - 18, 64, 64); ctx.restore();
  } else art('ui/guide', x + 4, y + 8, (px, py) => { ctx.fillStyle = '#c08860'; ctx.fillRect(px, py, 32, 32); ctx.fillStyle = '#402010'; ctx.fillRect(px, py, 32, 8); ctx.fillStyle = '#000'; ctx.fillRect(px + 6, py + 12, 20, 5); });
  const tx = x + (P ? 70 : 42);
  const lines = wrap(msg, Math.floor((w - (tx - x) - 6) / 6)).slice(0, 4);
  lines.forEach((l, i) => text(l, tx, y + 7 + i * 10));
  const E = emote != null && getImage('guide/emotes');
  if (E) { const i = lines.length - 1; ctx.drawImage(E, emote * 16, 0, 16, 16, Math.round(tx + textWidth(lines[i]) + 4), y + 3 + i * 10, 16, 16); }
}
export function meter(x, y, h, v, label1, label2, color = '#e03030') {
  panel(x - 3, y - 3, 16, h + 6); ctx.fillStyle = '#081012'; ctx.fillRect(x, y, 10, h);
  const f = Math.max(0, Math.min(1, v)) * (h - 2);
  ctx.fillStyle = color; ctx.fillRect(x + 2, y + h - 1 - f, 6, f);
  if (label1) text(label1, x - 6, y - 10, '#fff');
  if (label2) text(label2, x - 6, y + h + 3, '#fff');
}
