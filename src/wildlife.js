// EXPERIMENT (?fx=wild): life on the water, drawn in code as small pixel sprites (no new art).
//   loon       — paddles about, dives (ring), surfaces somewhere else, often near fish (it hunts them too)
//   heron      — stands in the shallows by cover, now and then stabs at the water
//   dragonflies— dart and hover over cover, their shadows on the water below
import { ctx } from './engine.js';

const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const px = (g, c, pts) => { g.fillStyle = c; for (const [x, y, w = 1, h = 1] of pts) g.fillRect(x, y, w, h); };
// sprites face right (+x), centre at the canvas centre. Drawn larger with shading so they read at the close camera.
let SPR = null;
function sprites() {
  if (SPR) return SPR;
  // loon, 30×13: black body with a sheen, white checker on the back, striped white necklace, dark green head, red eye
  const loon = cv(30, 13), g = loon.getContext('2d');
  for (let y = 0; y < 13; y++) for (let x = 0; x < 30; x++) {
    const bx = (x - 11) / 10, by = (y - 6.5) / 5, inBody = bx * bx + by * by <= 1 && x >= 2;
    const hx = x - 22.5, hy = y - 6.5, inHead = hx * hx + hy * hy <= 12.5, inNeck = x >= 18 && x <= 21 && Math.abs(y - 6.5) <= 3;
    let c = null;
    if (inBody) {
      c = by < -0.2 ? '#22302c' : '#0c1210';
      if (x >= 6 && x <= 16 && Math.abs(by) < 0.75 && (x + y) % 2 === 0 && (x % 4 < 2)) c = '#e8ece6';   // checker
      if (by > 0.75) c = '#060908';
    }
    if (inNeck) c = (x === 19 || x === 21) && (y % 2 === 0) ? '#e8ece6' : '#0e1a14';                       // necklace stripes
    if (inHead) c = hy < -1 ? '#1c3a2c' : '#0e1c16';
    if (x === 23 && y === 5) c = '#d02020';                                                                  // eye
    if (x >= 25 && x <= 29 && (y === 6 || (y === 7 && x <= 27))) c = '#3a3e3c';                            // bill
    if (c) { g.fillStyle = c; g.fillRect(x, y, 1, 1); }
  }
  // great blue heron, 36×17: blue-grey body, dark wing edge, white S-neck, black crest, yellow dagger bill
  const heron = cv(36, 17), h = heron.getContext('2d');
  for (let y = 0; y < 17; y++) for (let x = 0; x < 36; x++) {
    const bx = (x - 10) / 9, by = (y - 8.5) / 6, inBody = bx * bx + by * by <= 1;
    let c = null;
    if (inBody) c = Math.abs(by) > 0.7 ? '#4e5a62' : by < -0.1 ? '#9aa8b0' : '#7f8c94';
    if (x < 3 && Math.abs(y - 8.5) < 2) c = '#3c464c';                                                   // tail
    const nx = x - 19, ny = y - (8.5 + Math.sin(nx / 9 * Math.PI) * 2);
    if (nx >= 0 && nx <= 9 && Math.abs(ny) <= 1) c = ny < 0 ? '#f2f4f2' : '#d6dad8';                       // neck
    const hx = x - 29.5, hy = y - 8.5; if (hx * hx + hy * hy <= 5) c = hy < 0 ? '#fafcfa' : '#e2e6e4';     // head
    if (x >= 27 && x <= 31 && y === 7) c = '#141618';                                                       // crest stripe
    if (x >= 32 && x <= 35 && (y === 8 || (y === 9 && x <= 33))) c = '#e8b828';                            // bill
    if (c) { h.fillStyle = c; h.fillRect(x, y, 1, 1); }
  }
  // dragonfly, 13×13: blue segmented body, teal head, four glassy wings
  const fly = cv(13, 13), f = fly.getContext('2d');
  f.fillStyle = 'rgba(210,235,255,0.55)'; for (const [x, y, w, hh] of [[3, 2, 2, 4], [6, 2, 2, 4], [3, 7, 2, 4], [6, 7, 2, 4]]) f.fillRect(x, y, w, hh);
  f.fillStyle = 'rgba(255,255,255,0.8)'; f.fillRect(4, 2, 1, 1); f.fillRect(7, 10, 1, 1);
  for (let x = 0; x < 10; x++) { f.fillStyle = x % 2 ? '#2a5ad0' : '#1a3aa0'; f.fillRect(x, 6, 1, 1); }
  f.fillStyle = '#30d8e8'; f.fillRect(10, 5, 2, 3);
  return (SPR = { loon, heron, fly });
}
export const wildSprites = () => sprites();

export function makeWildlife(seed, homes, maxFt, habitat) {
  let s = seed | 0; const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const H = homes && homes.length ? homes : [{ x: 0, d: maxFt * 0.7 }];
  const pick = () => H[Math.floor(r() * H.length)];
  const h0 = pick();
  const W = { loon: { x: h0.x + 15, d: Math.min(maxFt - 8, h0.d), a: r() * 6.28, under: 0, next: 500 + r() * 700 }, flies: [], heron: null, maxFt };
  if (['pads', 'marsh', 'laydown'].includes(habitat) || r() < 0.5) { const h = pick(); W.heron = { x: h.x - 6, d: Math.min(maxFt - 4, h.d + 6), a: -Math.PI / 2 + (r() - 0.5), stab: 0, next: 300 + r() * 500 }; }
  for (let i = 0; i < 3; i++) { const h = pick(); W.flies.push({ x: h.x + (r() - 0.5) * 8, d: h.d + (r() - 0.5) * 8, hx: h.x, hd: h.d, tx: h.x, td: h.d, hold: 0 }); }
  return W;
}

// fish: the population (loons surface near them). ring(x, d, big): splash / rings at a lake point
export function stepWildlife(W, fish, ring) {
  const L = W.loon;
  if (L.under > 0) {
    if (--L.under === 0) {                                                  // surfaces: near a fish if one is close, else anywhere
      const f = fish.find(f => Math.hypot(f.x - L.x, f.d - L.d) < 35);
      L.x = f ? f.x + (Math.random() - 0.5) * 6 : L.x + (Math.random() - 0.5) * 30;
      L.d = Math.max(10, Math.min(W.maxFt - 6, f ? f.d + (Math.random() - 0.5) * 6 : L.d + (Math.random() - 0.5) * 20));
      L.next = 500 + Math.random() * 900; ring(L.x, L.d, false);
    }
  } else {
    L.a += (Math.random() - 0.5) * 0.04; L.x += Math.sin(L.a) * 0.02; L.d += Math.cos(L.a) * 0.02;
    if (L.d > W.maxFt - 6 || L.d < 10) L.a = Math.PI - L.a;
    if (--L.next <= 0) { L.under = 200 + Math.random() * 250; ring(L.x, L.d, true); }   // dives
  }
  const He = W.heron;
  if (He) { if (He.stab > 0) { if (--He.stab === 8) ring(He.x + Math.cos(He.a) * 1.4, He.d - Math.sin(He.a) * 1.4, false); } else if (--He.next <= 0) { He.stab = 18; He.next = 400 + Math.random() * 700; } }
  for (const f of W.flies) {
    if (f.hold > 0) { f.hold--; f.x += (Math.random() - 0.5) * 0.04; f.d += (Math.random() - 0.5) * 0.04; continue; }
    const dx = f.tx - f.x, dd = f.td - f.d, q = Math.hypot(dx, dd);
    if (q < 0.3) { f.hold = 30 + Math.random() * 90; f.tx = f.hx + (Math.random() - 0.5) * 14; f.td = f.hd + (Math.random() - 0.5) * 10; }
    else { f.x += dx / q * Math.min(q, 0.35); f.d += dd / q * Math.min(q, 0.35); }
  }
}

export function drawWildlife(W, toScreen, t) {
  const S = sprites();
  const put = (img, p, a, lift = 0, sh = 0.35) => {
    if (sh) { ctx.save(); ctx.globalAlpha = sh; ctx.translate(Math.round(p.x + 2 + lift * 0.6), Math.round(p.y + 2 + lift)); ctx.rotate(a);
      ctx.filter = 'brightness(0)'; ctx.drawImage(img, -img.width / 2, -img.height / 2); ctx.restore(); }
    ctx.save(); ctx.translate(Math.round(p.x), Math.round(p.y)); ctx.rotate(a); ctx.drawImage(img, -img.width / 2, -img.height / 2); ctx.restore();
  };
  const L = W.loon;
  if (!L.under) put(S.loon, toScreen(L.x, L.d), Math.atan2(-Math.cos(L.a), Math.sin(L.a)), 0, 0.3);   // heading a: x = sin a, d = cos a (d away = up)
  if (W.heron) {
    const He = W.heron, p = toScreen(He.x, He.d), reach = He.stab > 8 ? (18 - He.stab) * 0.5 : He.stab > 0 ? He.stab * 0.5 : 0;
    put(S.heron, { x: p.x + Math.cos(He.a) * reach, y: p.y + Math.sin(He.a) * reach }, He.a, 0, 0.3);
  }
  for (const f of W.flies) {
    const p = toScreen(f.x, f.d), bob = Math.sin(t * 0.3 + f.hx) * 1;
    put(S.fly, { x: p.x, y: p.y - 8 + bob }, Math.atan2(-(f.td - f.d), f.tx - f.x), 8, 0.25);
  }
}
