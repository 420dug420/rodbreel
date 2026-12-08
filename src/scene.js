// Living fishing scenes. Two inputs (docs/SCENE_ART_SPEC.md):
//   layered: scenes/<id>/base.png + mask.png + scene.json (+ objects/*.png, fg.png)
//   flat:    scenes/<id>.png (water guessed from colour; no floating objects)
// Effects: per-row water wave (SNES HDMA style) on water pixels only, glint colour pulsing,
// floating objects bob/drift and rock when poked, reeds sway with wind.
import { ctx, getImage, loadImages, listed } from './engine.js';
import { CONFIG } from './config.js';

const W = CONFIG.W;
const cache = new Map();

// greyscale index masks written by the importer (value = index × 30)
function indexMask(img) {
  if (!img) return null;
  const c = canvasOf(img.width, img.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, img.width, img.height).data, out = new Uint8Array(img.width * img.height);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(px[i * 4] / 30);
  return { w: img.width, h: img.height, data: out, at(x, y) { x |= 0; y |= 0; return x < 0 || y < 0 || x >= this.w || y >= this.h ? 1 : this.data[y * this.w + x]; } };
}

function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// Split an image into water / solid / glint layers. waterAmp per pixel: 0 = solid, 1 = open, 0.4 = shallow.
function split(img, classify) {
  const w = img.width, h = img.height;
  const src = canvasOf(w, h), g = src.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, w, h);
  const water = new ImageData(w, h), shallow = new ImageData(w, h), solid = new ImageData(w, h), glint = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4, r = px.data[o], gg = px.data[o + 1], b = px.data[o + 2];
    const kind = classify(i, r, gg, b);       // 'water' | 'shallow' | 'glint' | 'solid'
    const dst = kind === 'water' ? water : kind === 'shallow' ? shallow : kind === 'glint' ? glint : solid;
    dst.data[o] = r; dst.data[o + 1] = gg; dst.data[o + 2] = b; dst.data[o + 3] = 255;
  }
  const out = {};
  for (const [k, d] of Object.entries({ water, shallow, solid, glint })) { const c = canvasOf(w, h); c.getContext('2d').putImageData(d, 0, 0); out[k] = c; }
  return out;
}

const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
function flatClassify(i, r, g, b) {
  const l = lum(r, g, b), sat = Math.max(r, g, b) - Math.min(r, g, b);
  if (l > 150 && sat < 60) return 'glint';
  return l < 62 ? 'water' : 'solid';
}

// format 2 (deepwater revision): under = water + bottom + submerged + underwater cover + pad shade + shadow (static);
// ripples = sparse surface plane that drifts 1 px; fixed = exposed props over the fish; float / sway instances animate.
// pixel data kept compact (1920×1536 fields): ch = number of channels to keep (1 = grey / alpha-as-grey, 3 = RGB)
function pxData(img, ch = 1) {
  const c = canvasOf(img.width, img.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height).data, n = img.width * img.height, out = new Uint8Array(n * ch);
  for (let i = 0; i < n; i++) for (let j = 0; j < ch; j++) out[i * ch + j] = d[i * 4 + j];
  return out;
}
async function loadV2(key) {
  const r = await fetch(`assets/scenes/${key}/scene.json`, { cache: 'no-store' }); if (!r.ok) return null;
  const def = await r.json(); if (def.format !== 2) return null;
  const P = n => `scenes/${key}/${n}`;
  const split = typeof location !== 'undefined' && new URLSearchParams(location.search).get('depth') === '2' && listed(P('bed'));   // depth stack: bed + structure apart
  await loadImages([P('under'), P('water'), P('ripples'), P('fixed'), P('shade'), P('depth'), P('surface'), P('habitat'), ...(split ? [P('bed'), P('struct')] : []), ...new Set(def.objects.map(o => o.asset))]);
  const under = getImage(P('under')); if (!under) return null;
  const water = getImage(P('water')), shade = getImage(P('shade')), depth = getImage(P('depth'));
  const wpx = water && pxData(water, 3), spx = shade && pxData(shade), dpx = depth && pxData(depth), w = under.width, h = under.height;
  const at = (d, x, y, ch, n = 1) => { x |= 0; y |= 0; return x < 0 || y < 0 || x >= w || y >= h ? 0 : d[(y * w + x) * n + ch]; };
  return { v2: true, layered: true, w, h, img: under, bed: split ? getImage(P('bed')) : null, struct: split ? getImage(P('struct')) : null, anchor: def.anchor || null, targets: def.targets || null, under, ripples: getImage(P('ripples')), fixed: getImage(P('fixed')),
    objects: def.objects.map((o, n) => ({ ...o, file: o.asset, img: getImage(o.asset), phase: n * 1.7, kick: 0, kv: 0 })).filter(o => o.img),
    surface: indexMask(getImage(P('surface'))), habitat: indexMask(getImage(P('habitat'))), fg: null,
    waterAt: wpx ? (x, y) => [0, 1, 2].map(c => at(wpx, x, y, c, 3)) : null,
    shadeAt: spx ? (x, y) => at(spx, x, y, 0) / 255 : null,          // shade.png is the alpha written as grey
    depthAt: dpx ? (x, y) => at(dpx, x, y, 0) / 255 : null };        // 1 = shallowest in this art set, 0 = deepest
}

export async function loadScene(key, fallbackKey) {
  if (cache.has(key)) return cache.get(key);
  let sc = null;
  // layered?
  if (listed(`scenes/${key}/under`)) try { sc = await loadV2(key); } catch (e) { console.warn('scene v2', key, e); }
  if (!sc && listed(`scenes/${key}/base`)) try {
    const r = await fetch(`assets/scenes/${key}/scene.json`, { cache: 'no-store' });
    if (r.ok) {
      const def = await r.json();
      const assetOf = o => o.asset || `scenes/${key}/objects/${o.file.replace(/\.png$/, '')}`;
      const names = [`scenes/${key}/base`, `scenes/${key}/mask`, `scenes/${key}/fg`, `scenes/${key}/surface`, `scenes/${key}/habitat`, ...new Set((def.objects || []).map(assetOf))];
      await loadImages(names);
      const base = getImage(`scenes/${key}/base`), mask = getImage(`scenes/${key}/mask`);
      if (base) {
        let mpx = null;
        if (mask) { const mc = canvasOf(mask.width, mask.height), mg = mc.getContext('2d', { willReadFrequently: true }); mg.drawImage(mask, 0, 0); mpx = mg.getImageData(0, 0, mask.width, mask.height).data; }
        const glints = new Set((def.glint || []).map(h => h.toLowerCase()));
        const hex = (r, g, b) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
        sc = { layered: true, w: base.width, h: base.height, img: base, ...split(base, (i, r, g, b) => {
          if (glints.has(hex(r, g, b))) return 'glint';
          if (!mpx) return 'water';                 // no mask: the base layer is clean water (art notes)
          const o = i * 4; if (mpx[o + 2] > 200 && mpx[o + 1] > 200) return 'shallow'; if (mpx[o + 2] > 200) return 'water'; return 'solid';
        }),
          objects: (def.objects || []).map((o, n) => ({ ...o, file: o.file || o.asset, img: getImage(assetOf(o)), phase: n * 1.7, kick: 0, kv: 0 })).filter(o => o.img),
          surface: indexMask(getImage(`scenes/${key}/surface`)), habitat: indexMask(getImage(`scenes/${key}/habitat`)),
          fg: getImage(`scenes/${key}/fg`) };
      }
    }
  } catch {}
  if (!sc) {
    const img = getImage(`scenes/${key}`) || getImage(fallbackKey);
    if (!img) return null;
    sc = { layered: false, w: img.width, h: img.height, img, objects: [], fg: null, ...split(img, flatClassify) };
  }
  cache.set(key, sc);
  return sc;
}

// wave offset for a scene row; stronger toward the boat (bottom), calmer far away
function waveDx(sc, row, t, wind) {
  const near = 0.5 + 1.2 * (row / sc.h);
  return Math.round((Math.sin(row * 0.11 + t * 0.05) * 1.3 + Math.sin(row * 0.031 - t * 0.021) * 0.8) * near * (0.7 + wind * 0.6));
}

// Draw scene rows [srcY, srcY+h) starting at column srcX to screen rows [dstY, dstY+h). t = frame, wind 0..1.
// layer: 'all' (default) draws every object; 'under' draws only shadow layers, leaving the rest for
// drawObjects(..., 'over') after the fish, so pads / flowers / stumps sit above fish shadows.
const isUnder = o => o.type === 'static' && /\/shadow$/.test(o.file || '');
export function drawRows(sc, srcX, srcY, dstY, h, t, wind = 0.3, vw = W, layer = 'all') {
  if (sc.v2) {
    ctx.drawImage(sc.under, Math.round(srcX), Math.round(srcY), vw, h, 0, dstY, vw, h);   // still bottom: no wave
    if (layer !== 'under') drawObjects(sc, srcX, srcY, dstY, h, t, wind, vw, 'over');
    return;
  }
  const W_ = vw;
  srcX = Math.round(srcX); srcY = Math.round(srcY);
  ctx.drawImage(sc.img, srcX, srcY, W_, h, 0, dstY, W_, h);                  // fills gaps the wave opens
  const ga = ctx.globalAlpha;
  for (let y = 0; y < h; y++) {
    const row = srcY + y, dx = waveDx(sc, row, t, wind);
    ctx.drawImage(sc.water, srcX, row, W_, 1, dx, dstY + y, W_, 1);
    ctx.drawImage(sc.shallow, srcX, row, W_, 1, Math.round(dx * 0.4), dstY + y, W_, 1);
  }
  ctx.drawImage(sc.solid, srcX, srcY, W_, h, 0, dstY, W_, h);
  for (let y = 0; y < h; y += 2) {                                          // glints ride the wave and pulse
    const row = srcY + y; ctx.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.sin(t * 0.07 + row * 0.37));
    ctx.drawImage(sc.glint, srcX, row, W_, 2, waveDx(sc, row, t, wind), dstY + y, W_, 2);
  }
  ctx.globalAlpha = ga;
  drawObjects(sc, srcX, srcY, dstY, h, t, wind, vw, layer);
}

let PAD_SH = false;
export function setPadShadows(on) { PAD_SH = on; }
function silOf(o) { if (o.sil) return o.sil; const c = document.createElement('canvas'); c.width = o.img.width; c.height = o.img.height; const g = c.getContext('2d'); g.drawImage(o.img, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#000a06'; g.fillRect(0, 0, c.width, c.height); return (o.sil = c); }
export function drawObjects(sc, srcX, srcY, dstY, h, t, wind = 0.3, vw = W, layer = 'all') {
  const W_ = vw; srcX = Math.round(srcX); srcY = Math.round(srcY);
  if (sc.v2 && layer !== 'under') {
    // ripple plane: bands of 4 rows drift by one pixel (art notes), then the exposed props
    if (sc.ripples) for (let y = 0; y < h; y += 4) {
      const dx = Math.sin((srcY + y) * 0.13 + t * 0.03) > 0.3 ? 1 : 0;
      ctx.drawImage(sc.ripples, srcX, srcY + y, W_, Math.min(4, h - y), dx, dstY + y, W_, Math.min(4, h - y));
    }
    if (sc.fixed) ctx.drawImage(sc.fixed, srcX, srcY, W_, h, 0, dstY, W_, h);
  }
  for (const o of (sc.only || sc.objects)) {
    if (layer === 'under' && !isUnder(o)) continue;
    if (layer === 'over' && isUnder(o)) continue;
    const ox = o.x - srcX, oy = o.y - srcY + dstY;
    if (oy > dstY + h || oy + o.img.height < dstY || ox > W_ || ox + o.img.width < 0) continue;
    ctx.save(); ctx.beginPath(); ctx.rect(0, dstY, W_, h); ctx.clip();
    if (o.type === 'float') {
      const bx = Math.sin(t * 0.017 + o.phase) * 1.2, by = Math.sin(t * 0.031 + o.phase) * 0.9 + o.kick;
      if (PAD_SH) { ctx.save(); ctx.globalAlpha = 0.35; ctx.drawImage(silOf(o), Math.round(ox + bx + 3), Math.round(oy + by + 4)); ctx.restore(); }   // pad shade on the water
      ctx.translate(ox + o.img.width / 2 + bx, oy + o.img.height / 2 + by); ctx.rotate(Math.sin(t * 0.023 + o.phase) * 0.015 + o.kick * 0.02);
      ctx.drawImage(o.img, -o.img.width / 2, -o.img.height / 2);
    } else if (o.type === 'sway') {
      const [pxx, pyy] = o.pivot || [o.img.width / 2, o.img.height];
      ctx.translate(ox + pxx, oy + pyy); ctx.rotate(Math.sin(t * 0.025 + o.phase) * (0.02 + wind * 0.05) + o.kick * 0.03);
      ctx.drawImage(o.img, -pxx, -pyy);
    } else ctx.drawImage(o.img, ox, oy);
    ctx.restore();
  }
}

// lure/fish passing → nearby floating objects rock (spring back over time)
export function poke(sc, x, y, strength = 3) {
  for (const o of sc.objects) {
    if (o.type === 'static') continue;
    const cx = o.x + o.img.width / 2, cy = o.y + o.img.height / 2;
    if (Math.hypot(cx - x, cy - y) < Math.max(o.img.width, o.img.height) * 0.7 + 10) o.kv += strength;
  }
}
export function stepObjects(sc) { for (const o of sc.objects) { o.kv += -o.kick * 0.08; o.kv *= 0.9; o.kick += o.kv * 0.1; } }

export function drawFg(sc, srcX, srcY, dstY, h, vw = W) { if (sc.fg) ctx.drawImage(sc.fg, Math.round(srcX), Math.round(srcY), vw, h, 0, dstY, vw, h); }

// 0..1 shade at a scene pixel: alpha of any shadow layer covering it (read once per layer, cached on the object)
export function shadeAt(sc, x, y) {
  if (sc.v2) return sc.shadeAt ? sc.shadeAt(x, y) : 0;
  let a = 0;
  for (const o of sc.objects) {
    if (!isUnder(o)) continue;
    const lx = Math.floor(x - o.x), ly = Math.floor(y - o.y);
    if (lx < 0 || ly < 0 || lx >= o.img.width || ly >= o.img.height) continue;
    if (!o.alpha) { const c = document.createElement('canvas'); c.width = o.img.width; c.height = o.img.height; const g = c.getContext('2d'); g.drawImage(o.img, 0, 0); o.alpha = g.getImageData(0, 0, c.width, c.height).data; }
    a = Math.max(a, o.alpha[(ly * o.img.width + lx) * 4 + 3] / 255);
  }
  return a;
}
