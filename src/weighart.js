// Lake 01 trophy art: the after-catch portrait and the weigh-in scale scene (assets/weighin/, 320x240 native).
// Positions come from assets/weighin/layout.json (the artist's handoff). Largemouth bass only.
import { ctx, getImage } from './engine.js';

const P = 'weighin/';
export const VARIANTS = ['juvenile', 'lean', 'average', 'heavy', 'trophy', 'rare_gilt', 'rare_silver', 'giant', 'super_giant', 'record_class'];
const CROWD = ['coral', 'mustard', 'navy'];
export const WEIGH_ART = [
  `${P}stage/marina`, `${P}scale/podium`, `${P}scale/lip-grip`, `${P}scale/readout-glyphs`,
  ...CROWD.map(c => `${P}crowd/${c}`),
  ...VARIANTS.flatMap(v => [`${P}fish/${v}/side`, `${P}fish/${v}/hanging`]),
];

let L = null;
export async function loadWeighLayout() {
  try { L = await (await fetch('assets/weighin/layout.json')).json(); } catch { L = null; }
}
export const weighReady = () => !!(L && getImage(`${P}stage/marina`));

// Body build from the weight. Rare skins: 1 in 150 fish of the matching build, picked from the catch itself.
const hash = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
export function variantFor(lb, seed = '') {
  const v = lb < 1.5 ? 'juvenile' : lb < 3 ? 'lean' : lb < 5 ? 'average' : lb < 8 ? 'heavy' : lb < 12 ? 'trophy'
    : lb < 16 ? 'giant' : lb < 20 ? 'super_giant' : 'record_class';
  if (seed !== '' && hash(seed) % 150 === 0) { if (v === 'heavy') return 'rare_gilt'; if (v === 'average') return 'rare_silver'; }
  return v;
}
export const hasArtFor = speciesId => speciesId === 'largemouth_bass';

function img(n, x, y) { const i = getImage(P + n); if (i) ctx.drawImage(i, x, y); return !!i; }

// After a catch: marina plate, the player's own angler (front bust with the cupped-hands arms, 2x),
// the side-view fish resting in those hands, then the bust's hand strip redrawn over the fish so the hands sit in front.
const HANDS_TOP = 74;                                      // bust row (of 96) where the cupped hands start
export function drawCatchScene(variant, ox, oy, look, drawBust) {
  img('stage/marina', ox, oy);
  const cx = ox + 160, bottom = oy + 240;
  drawBust(look, cx, bottom, 2);
  const fish = getImage(`${P}fish/${variant}/side`); if (!fish) return;
  const handY = bottom - (96 - HANDS_TOP) * 2;               // top of the hands on screen
  const chin = bottom - 192 + 84;                            // big fish sit lower so the face stays in view
  const fx = Math.round(cx - fish.width / 2), fy = Math.max(handY + 20 - fish.height, chin);
  ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, 320, 240); ctx.clip(); ctx.drawImage(fish, fx, fy); ctx.restore();
  const hands = handsLayer(look, drawBust);
  if (hands) ctx.drawImage(hands, cx - 100, bottom - 192);   // only the hands (skin + outline) go over the fish
}

// The bust's hands cut out of the lower rows: skin-coloured pixels plus the dark outline touching them.
const handCache = new Map();
function handsLayer(look, drawBust) {
  const key = `${look.head}|${look.outfit}`;
  if (handCache.has(key)) return handCache.get(key);
  const c = document.createElement('canvas'); c.width = 200; c.height = 192;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  drawBust(look, 100, 192, 2, g);
  const d = g.getImageData(0, 0, 200, 192), px = d.data, top = HANDS_TOP * 2;
  const skin = new Uint8Array(200 * 192);
  for (let y = top; y < 192; y++) for (let x = 0; x < 200; x++) {
    const i = (y * 200 + x) * 4, r = px[i], gg = px[i + 1], b = px[i + 2];
    if (px[i + 3] > 0 && r > gg && gg > b && r - b > 45 && r > 110) skin[y * 200 + x] = 1;
  }
  for (let y = 0; y < 192; y++) for (let x = 0; x < 200; x++) {
    const k = y * 200 + x, i = k * 4;
    if (y < top || px[i + 3] === 0) { px[i + 3] = 0; continue; }
    if (skin[k]) continue;
    const dark = px[i] + px[i + 1] + px[i + 2] < 210;
    let near = false;
    for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < 192 && xx >= 0 && xx < 200 && skin[yy * 200 + xx]) { near = true; break; } }
    if (!(dark && near)) px[i + 3] = 0;
  }
  g.putImageData(d, 0, 0);
  handCache.set(key, c); return c;
}

// Weigh-in: marina, animated crowd, scale with readout, hanging fish, gloved grip. t = frames since start, lb shown on the scale.
export function drawWeighScene(variant, lb, t, ox, oy) {
  if (!L) return;
  img('stage/marina', ox, oy);
  const ms = t * 1000 / 60, cr = L.crowd, [cw, ch] = cr.cell_px, [fx, fy] = cr.foot_px;
  for (const inst of cr.instances) {
    const a = cr.actors[inst.id], sheet = getImage(`${P}crowd/${inst.id}`); if (!sheet) continue;
    const total = a.duration_ms.reduce((s, d) => s + d, 0), cycle = total + 1400;   // play the reaction, then rest on idle
    let k = (ms + inst.phase_frames * 230) % cycle, cell = a.idle_cell;
    for (let i = 0; i < a.cells.length; i++) { if (k < a.duration_ms[i]) { cell = a.cells[i]; break; } k -= a.duration_ms[i]; }
    const s = inst.scale, w = Math.round(cw * s), h = Math.round(ch * s);
    ctx.drawImage(sheet, cell * cw, 0, cw, ch, ox + inst.foot_xy[0] - Math.round(fx * s), oy + inst.foot_xy[1] - Math.round(fy * s), w, h);
  }
  const sc = L.scale;
  img('scale/podium', ox + sc.xy[0], oy + sc.xy[1]);
  // readout: "09.84" + lb, centred in the screen rectangle
  const glyphs = getImage(`${P}scale/readout-glyphs`);
  if (glyphs) {
    const str = Math.max(0, lb).toFixed(2).padStart(5, '0'), adv = sc.digit_layout.native_advance_px, [gw, gh] = sc.glyph_cell_px;
    const cells = [...str].map(c => c === '.' ? [10, adv.dot] : [+c, adv.digit]).concat([[11, adv.unit]]);
    const width = cells.reduce((s, c) => s + c[1], 0), [rx, ry, rw, rh] = sc.readout_rect_xywh;
    let x = ox + rx + Math.round((rw - width) / 2); const y = oy + ry + Math.round((rh - gh) / 2);
    for (const [g, a] of cells) { ctx.drawImage(glyphs, g * gw, 0, gw, gh, x, y, gw, gh); x += a; }
  }
  const lay = L.layouts[variant].weigh;
  img(`fish/${variant}/hanging`, ox + lay.hanging_xy[0], oy + lay.hanging_xy[1]);
  img('scale/lip-grip', ox + lay.hand_xy[0], oy + lay.hand_xy[1]);
}

// Your weigh-in: the same stage, but the crowd only reacts when told (react = { t0, level }: 1 small = the clappers,
// 2 medium = clappers + wavers, 3 big = everyone), and the hand + fish can be slid by (dx, dy), clipped to the stage.
const REACT_WHO = { 1: ['mustard'], 2: ['mustard', 'coral'], 3: ['mustard', 'coral', 'navy'] };
export function drawWeighStage({ variant, lb, t, ox, oy, dx = 0, dy = 0, react }) {
  if (!L) return;
  img('stage/marina', ox, oy);
  const ms = t * 1000 / 60, cr = L.crowd, [cw, ch] = cr.cell_px, [fx, fy] = cr.foot_px;
  for (const inst of cr.instances) {
    const a = cr.actors[inst.id], sheet = getImage(`${P}crowd/${inst.id}`); if (!sheet) continue;
    let cell = a.idle_cell;
    const who = react && REACT_WHO[react.level];
    if (who && who.includes(inst.id) && !(inst.id === 'navy' && a.reaction === 'thumbs_down')) {
      const total = a.duration_ms.reduce((s, d) => s + d, 0), reps = react.level === 3 ? 3 : react.level === 2 ? 2 : 1;
      let k = (t - react.t0) * 1000 / 60 - inst.phase_frames * 40;
      if (k >= 0 && k < total * reps) { k %= total; for (let i = 0; i < a.cells.length; i++) { if (k < a.duration_ms[i]) { cell = a.cells[i]; break; } k -= a.duration_ms[i]; } }
    }
    const s = inst.scale, w = Math.round(cw * s), h = Math.round(ch * s);
    const hop = react && react.level === 3 && inst.id === 'navy' && t - react.t0 < 120 ? -Math.round(Math.abs(Math.sin((t - react.t0) * 0.25)) * 4) : 0;   // the thumbs-down crowd just hops for a big one
    ctx.drawImage(sheet, cell * cw, 0, cw, ch, ox + inst.foot_xy[0] - Math.round(fx * s), oy + inst.foot_xy[1] - Math.round(fy * s) + hop, w, h);
  }
  const sc = L.scale;
  img('scale/podium', ox + sc.xy[0], oy + sc.xy[1]);
  const glyphs = getImage(`${P}scale/readout-glyphs`);
  if (glyphs) {
    const str = Math.max(0, lb).toFixed(2).padStart(5, '0'), adv = sc.digit_layout.native_advance_px, [gw, gh] = sc.glyph_cell_px;
    const cells = [...str].map(c => c === '.' ? [10, adv.dot] : [+c, adv.digit]).concat([[11, adv.unit]]);
    const width = cells.reduce((s, c) => s + c[1], 0), [rx, ry, rw, rh] = sc.readout_rect_xywh;
    let x = ox + rx + Math.round((rw - width) / 2); const y = oy + ry + Math.round((rh - gh) / 2);
    for (const [g, a] of cells) { ctx.drawImage(glyphs, g * gw, 0, gw, gh, x, y, gw, gh); x += a; }
  }
  if (!variant) return;
  const lay = L.layouts[variant].weigh;
  ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, 320, 240); ctx.clip();
  img(`fish/${variant}/hanging`, ox + lay.hanging_xy[0] + Math.round(dx), oy + lay.hanging_xy[1] + Math.round(dy));
  img('scale/lip-grip', ox + lay.hand_xy[0] + Math.round(dx), oy + lay.hand_xy[1] + Math.round(dy));
  ctx.restore();
}
