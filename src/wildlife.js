// EXPERIMENT (?fx=wild): life on the water, drawn in code as small pixel sprites (no new art).
//   loon       — paddles about, dives (ring), surfaces somewhere else, often near fish (it hunts them too)
//   heron      — stands in the shallows by cover, now and then stabs at the water
//   dragonflies— dart and hover over cover, their shadows on the water below
import { ctx } from './engine.js';

const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const px = (g, c, pts) => { g.fillStyle = c; for (const [x, y, w = 1, h = 1] of pts) g.fillRect(x, y, w, h); };
// sprites face right (+x), centre at the canvas centre
let SPR = null;
function sprites() {
  if (SPR) return SPR;
  const loon = cv(18, 9), g = loon.getContext('2d');
  px(g, '#0c1210', [[3, 2, 10, 5], [2, 3, 1, 3], [13, 3, 2, 3]]);                          // body
  px(g, '#1a2420', [[4, 2, 8, 1]]);
  for (let x = 4; x < 12; x += 2) for (let y = 3; y < 6; y++) if ((x + y) % 2) px(g, '#e8ece8', [[x, y]]);   // checkered back
  px(g, '#0a0e0c', [[14, 3, 3, 3]]); px(g, '#d0d8d4', [[14, 2, 2, 1], [14, 6, 2, 1]]);        // head, white necklace
  px(g, '#2a2e2c', [[17, 4, 1, 1]]); px(g, '#b02020', [[15, 3, 1, 1]]);                     // bill, red eye
  const heron = cv(26, 12), h = heron.getContext('2d');
  px(h, '#8a9498', [[2, 3, 10, 6], [1, 4, 1, 4]]); px(h, '#6c767a', [[3, 3, 8, 1], [3, 8, 8, 1]]);     // body
  px(h, '#c8cccc', [[12, 5, 6, 2]]);                                                          // neck
  px(h, '#e8ecec', [[18, 4, 3, 3]]); px(h, '#1a1e20', [[19, 4, 2, 1]]);                      // head, black crest
  px(h, '#e0b020', [[21, 5, 4, 1]]);                                                          // bill
  const fly = cv(7, 7), f = fly.getContext('2d');
  px(f, '#2050c0', [[1, 3, 5, 1]]); px(f, '#40e0f0', [[5, 3, 1, 1]]);
  px(f, 'rgba(220,240,255,0.8)', [[2, 1, 1, 2], [4, 1, 1, 2], [2, 4, 1, 2], [4, 4, 1, 2]]);
  return (SPR = { loon, heron, fly });
}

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
