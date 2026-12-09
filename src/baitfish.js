// EXPERIMENT (?fx=bait): minnow schools. Each school is ~20 boids (cohesion, alignment, separation) around a slowly
// wandering centre near cover. They flee bass and a moving lure. Every so often a bass that is near a school crashes
// it: a boil on the surface, the bait sprays outward, a few minnows skip out of the water. That is the tell: bass
// are feeding there.
import { ctx } from './engine.js';

export function makeSchools(spotSeed, homes, maxFt) {
  let s = spotSeed | 0; const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const out = [];
  const n = 2 + Math.floor(r() * 2);
  for (let k = 0; k < n; k++) {
    const h = homes && homes.length ? homes[Math.floor(r() * homes.length)] : { x: (r() - 0.5) * 30, d: 20 + r() * (maxFt - 30) };
    const cx = h.x + (r() - 0.5) * 12, cd = Math.max(12, Math.min(maxFt - 6, h.d + (r() - 0.5) * 12));
    const fish = Array.from({ length: 16 + Math.floor(r() * 10) }, () => ({ x: cx + (r() - 0.5) * 4, d: cd + (r() - 0.5) * 4, vx: (r() - 0.5) * 0.05, vd: (r() - 0.5) * 0.05, air: 0, ax: 0, ad: 0 }));
    out.push({ cx, cd, hx: cx, hd: cd, wa: r() * 6.28, fish, boil: 0, next: 900 + r() * 1800 });
  }
  return out;
}

// threats: [{x, d}] (bass in the top few feet, a moving lure)
export function stepSchools(schools, threats, onBoil) {
  for (const S of schools) {
    // the school wanders around its home
    S.wa += (Math.random() - 0.5) * 0.08;
    S.cx += Math.sin(S.wa) * 0.012 + (S.hx - S.cx) * 0.001; S.cd += Math.cos(S.wa) * 0.012 + (S.hd - S.cd) * 0.001;
    // crash: a bass near the school feeds
    if (--S.next <= 0) {
      S.next = 1500 + Math.random() * 2400;
      const near = threats.find(t => t.bass && Math.hypot(t.x - S.cx, t.d - S.cd) < 30);
      if (near || Math.random() < 0.35) { S.boil = 50; S.bx = S.cx; S.bd = S.cd; onBoil && onBoil(S.cx, S.cd); }
    }
    if (S.boil > 0) S.boil--;
    for (const f of S.fish) {
      if (f.air > 0) { f.air--; f.x += f.ax; f.d += f.ad; continue; }       // skipping out of the water
      let ax = (S.cx - f.x) * 0.0015, ad = (S.cd - f.d) * 0.0015, n = 0, avx = 0, avd = 0;
      for (const g of S.fish) {
        if (g === f) continue; const dx = g.x - f.x, dd = g.d - f.d, q = dx * dx + dd * dd;
        if (q < 0.25) { ax -= dx * 0.01; ad -= dd * 0.01; }
        if (q < 4) { avx += g.vx; avd += g.vd; n++; }
      }
      if (n) { ax += (avx / n - f.vx) * 0.05; ad += (avd / n - f.vd) * 0.05; }
      for (const t of threats) {                                          // flee
        const dx = f.x - t.x, dd = f.d - t.d, q = Math.hypot(dx, dd);
        if (q < (t.bass ? 5 : 3)) { ax += dx / (q + 0.1) * 0.02; ad += dd / (q + 0.1) * 0.02; }
      }
      if (S.boil > 40) {                                                   // the crash: spray outward, some skip out
        const dx = f.x - S.bx, dd = f.d - S.bd, q = Math.hypot(dx, dd) + 0.1;
        ax += dx / q * 0.06; ad += dd / q * 0.06;
        if (Math.random() < 0.02) { f.air = 10 + (Math.random() * 10 | 0); f.ax = dx / q * 0.25; f.ad = dd / q * 0.25; }
      }
      f.vx = (f.vx + ax) * 0.96; f.vd = (f.vd + ad) * 0.96;
      const sp = Math.hypot(f.vx, f.vd), mx = S.boil > 30 ? 0.3 : 0.08;
      if (sp > mx) { f.vx *= mx / sp; f.vd *= mx / sp; }
      f.x += f.vx; f.d += f.vd;
    }
  }
}

// toScreen(x, d) → {x, y, vis}; t: frame
export function drawSchools(schools, toScreen, t) {
  ctx.save();
  for (const S of schools) for (const f of S.fish) {
    const p = toScreen(f.x, f.d); if (!p.vis && !(p.x > -10 && p.y > -10)) continue;
    if (f.air > 0) {                                                       // in the air: bright, with a lift
      const lift = Math.sin(f.air / 20 * Math.PI) * 5;
      ctx.globalAlpha = 1; ctx.fillStyle = '#f4fff8'; ctx.fillRect(Math.round(p.x), Math.round(p.y - lift), 2, 1);
      continue;
    }
    const ang = Math.atan2(f.vx, f.vd), hz = Math.abs(Math.sin(ang)) > 0.5;
    const flash = ((t + (f.x * 37 | 0)) % 90) < 3;                         // a flank catches the light now and then
    const X = Math.round(p.x), Y = Math.round(p.y), w = hz ? 4 : 2, h = hz ? 2 : 4;
    ctx.globalAlpha = 0.5; ctx.fillStyle = '#06140e'; ctx.fillRect(X + 2, Y + 3, w, h);   // shadow below
    ctx.globalAlpha = flash ? 1 : 0.9; ctx.fillStyle = flash ? '#ffffff' : '#b8d0c8'; ctx.fillRect(X, Y, w, h);
  }
  ctx.restore();
}
