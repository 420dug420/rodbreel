// Effect strips from the art hand-off (assets/fx/<name>.png, timings in shared/fx_guide.js).
// A list holds live effects in whatever coordinates the owner uses; draw() takes a projector → {x, y, vis}.
import { ctx, getImage } from './engine.js';
import { FX as GUIDE } from './shared/fx_guide.js';
import { tintedFx } from './shadows.js';
// mask strips from the AI artist spec: 128×128 frames, drawn at scale `k` (in-game size)
const MASK = { strike: { w: 128, h: 128, frames: 6, ms: 70, loop: false, k: 0.5 }, bubbles: { w: 128, h: 128, frames: 4, ms: 90, loop: true, k: 1 },
  ring: { w: 128, h: 128, frames: 5, ms: 120, loop: false, k: 0.6 }, trail: { w: 128, h: 128, frames: 3, ms: 170, loop: false, k: 1 },
  // lure water effects (Lake-01-Lure-Art): 32×32, wake has one row per heading (opts.row)
  lure_entry: { w: 32, h: 32, frames: 6, ms: 65, loop: false }, lure_idle: { w: 32, h: 32, frames: 4, ms: 120, loop: false },
  lure_bubbles: { w: 32, h: 32, frames: 4, ms: 80, loop: false }, lure_wake: { w: 32, h: 32, frames: 4, ms: 60, loop: false } };
const FX = { ...GUIDE, ...MASK };

export function fxList() {
  const list = [];
  return {
    list,
    add(name, x, y, opts = {}) { if (FX[name]) list.push({ name, x, y, t: 0, ...opts }); },
    step(dtMs = 1000 / 60) {
      for (const f of list) f.t += dtMs;
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i], g = FX[f.name];
        if (!g.loop && f.t >= g.frames * g.ms) list.splice(i, 1);
        else if (g.loop && f.until !== undefined && f.t >= f.until) list.splice(i, 1);
      }
    },
    draw(project, scale = 1) {
      for (const f of list) {
        const g = FX[f.name]; let img = getImage('fx/' + f.name); if (!img) continue; if (MASK[f.name]) img = tintedFx(img);
        const p = project(f.x, f.y); if (!p.vis) continue;
        const fr = Math.floor(f.t / g.ms) % g.frames, w = g.w * scale * (p.s || 1) * (g.k || 1), h = g.h * scale * (p.s || 1) * (g.k || 1);
        ctx.drawImage(img, fr * g.w, (f.row || 0) * g.h, g.w, g.h, Math.round(p.x - w / 2), Math.round(p.y - h / 2), Math.round(w), Math.round(h));
      }
    },
  };
}
