import { CONFIG } from './config.js';

// ---------- canvas & scaling ----------
export const canvas = document.getElementById('screen');
export const ctx = canvas.getContext('2d');
canvas.width = CONFIG.W; canvas.height = CONFIG.H;
ctx.imageSmoothingEnabled = false;
function fit() {
  const s = Math.max(1, Math.floor(Math.min(innerWidth / CONFIG.W, innerHeight / CONFIG.H)));
  canvas.style.width = CONFIG.W * s + 'px'; canvas.style.height = CONFIG.H * s + 'px';
}
addEventListener('resize', fit); fit();

// ---------- input ----------
// Logical buttons: up down left right A (fish/cast/reel/confirm) B (back) MENU (Esc) L R (page)
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right', KeyZ: 'A', Space: 'A', Enter: 'A', KeyX: 'B', Backspace: 'B', Escape: 'MENU', KeyP: 'MENU',
  KeyQ: 'L', KeyE: 'R',
};
export const input = { down: {}, pressed: {}, released: {}, pointer: null, frame: 0, textMode: false };
addEventListener('keydown', e => {
  if (input.chatOpen) return;                          // chat line has the keyboard (chat.js)
  const b = KEYMAP[e.code]; if (!b) return;
  if (input.textMode && (e.code.startsWith('Key') || e.code === 'Space' || e.code === 'Backspace')) return; // typing a name
  e.preventDefault();
  if (!input.down[b]) input.pressed[b] = true;
  input.down[b] = true;
});
addEventListener('keyup', e => {
  const b = KEYMAP[e.code]; if (!b) return;
  input.down[b] = false; input.released[b] = true;
});
// pointer → internal coords; tap = A at that point
function toInternal(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * CONFIG.W / r.width, y: (e.clientY - r.top) * CONFIG.H / r.height };
}
canvas.addEventListener('pointerdown', e => { input.pointer = { ...toInternal(e), down: true, tap: true }; });
canvas.addEventListener('pointermove', e => { if (input.pointer) Object.assign(input.pointer, toInternal(e)); });
addEventListener('pointerup', () => { if (input.pointer) { input.pointer.down = false; input.pointer.up = true; } });

// ---------- assets ----------
// Every visual goes through art(name). If assets/<name>.png exists it is used, else the placeholder draws.
const images = {};
let present = null;   // names listed in assets/manifest.json (run: node tools/make-manifest.mjs)
export async function loadImages(names) {
  if (!present) {
    try { present = new Set(await (await fetch('assets/manifest.json', { cache: 'no-store' })).json()); }
    catch { present = new Set(); }
  }
  names = names.filter(n => present.has(n));
  return Promise.all(names.map(n => new Promise(res => {
    const img = new Image();
    img.onload = () => { images[n] = img; res(); };
    img.onerror = () => res();                 // missing art → placeholder
    img.src = `assets/${n}.png${window.__V ? '?v=' + window.__V : ''}`;   // ?v from tools/stamp.mjs: fresh files after a push
  })));
}
export function art(name, x, y, placeholder, opts = {}) {
  const img = images[name];
  if (img) {
    if ('rot' in opts) { ctx.save(); ctx.translate(x, y); ctx.rotate(opts.rot); ctx.drawImage(img, -img.width / 2, -img.height / 2); ctx.restore(); }
    else ctx.drawImage(img, x, y);
    return true;
  }
  placeholder && placeholder(x, y);
  return false;
}
export const hasArt = n => !!images[n];
export const listed = n => !!(present && present.has(n));   // in assets/manifest.json
export const getImage = n => images[n];

// ---------- text ----------
// Body text: Super Smash TV. Headers and titles: Rio Grande. Characters a font lacks
// (Super Smash TV has no punctuation) fall back to the next font in the stack.
const BODY = '"SmashTV", sans-serif', HEAD = '"RioGrande", "SmashTV", sans-serif';
export const BODY_SCALE = 1.4;            // text(size 8) -> 11px Super Smash TV, about the old width per letter
export async function loadFonts() {
  const list = [['SmashTV', 'assets/fonts/SuperSmashTV.ttf'], ['RioGrande', 'assets/fonts/RioGrande.ttf'], ['RioGrandeStriped', 'assets/fonts/RioGrandeStriped.ttf']];
  await Promise.all(list.map(async ([fam, url]) => {
    try { const f = new FontFace(fam, `url(${url})`); await f.load(); document.fonts.add(f); } catch (e) { console.warn('font', fam, e); }
  }));
}
// Body text with a 1px drop shadow so it reads over art. White defaults to the menu cream.
export function text(str, x, y, color = '#fff', size = 8, shadow = true) {
  str = String(str).toUpperCase(); x = Math.round(x); y = Math.round(y);
  if (color === '#fff' || color === '#ffffff') color = UI.cream;
  const px = Math.round(size * BODY_SCALE); ctx.font = `${px}px ${BODY}`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const by = y + capHeight(px);                    // y = top of the capitals, so text lines up with boxes exactly
  if (shadow) { ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillText(str, x + 1, by + 1); }
  ctx.fillStyle = color; ctx.fillText(str, x, by);
}
// pixel height of capitals for a body-font size (measured once the font has loaded)
const caps = new Map();
export function capHeight(px = Math.round(8 * BODY_SCALE)) {
  if (caps.has(px)) return caps.get(px);
  ctx.font = `${px}px ${BODY}`; const h = Math.round(ctx.measureText('H').actualBoundingBoxAscent) || Math.round(px * 0.62);
  if (document.fonts && document.fonts.check(`${px}px SmashTV`)) caps.set(px, h);
  return h;
}
// Centred body text
export function ctext(str, cx, y, color = '#fff', size = 8) { text(str, cx - textWidth(str, size) / 2, y, color, size); }
export const textWidth = (str, size = 8) => { ctx.font = `${Math.round(size * BODY_SCALE)}px ${BODY}`; return ctx.measureText(String(str).toUpperCase()).width; };
// title(str, centreX, y): large header in Rio Grande, centred on centreX, with a dark drop shadow
export function title(str, cx, y, color = '#f0d060', size = 20, striped = false, outline = 0) {
  ctx.font = `${size}px ${striped ? '"RioGrandeStriped", ' : ''}${HEAD}`; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
  if (outline) { ctx.lineJoin = 'round'; ctx.lineWidth = outline * 2; ctx.strokeStyle = UI.frame; ctx.strokeText(String(str), cx, y); ctx.fillStyle = UI.frame; ctx.fillText(String(str), cx + outline, y + outline + 1); }
  else { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(String(str), cx + 1, y + 1); }
  ctx.fillStyle = color; ctx.fillText(String(str), cx, y);
  ctx.textAlign = 'left';
}
// Panels share the main-menu look: dark frame, gold inner line, deep green fill.
// Old blue-bordered calls get the panel look; boxes given other colours keep them.
export const UI = { frame: '#271b18', gold: '#bb8549', fill: 'rgba(20,39,43,0.94)', rule: '#3c5a52', cream: '#efe3c2', dim: '#9fb0a4', hi: '#f0d060' };
// Menus draw their boxes as frames only (no backdrop) so the scene shows through; the HUD keeps a fill.
function ring(x, y, w, h, t, color) { ctx.fillStyle = color; ctx.fillRect(x, y, w, t); ctx.fillRect(x, y + h - t, w, t); ctx.fillRect(x, y + t, t, h - 2 * t); ctx.fillRect(x + w - t, y + t, t, h - 2 * t); }
export function panel(x, y, w, h, fill = (current && current.menu) ? null : UI.fill) {
  x = Math.round(x); y = Math.round(y);
  if (fill) { ctx.fillStyle = fill; ctx.fillRect(x + 3, y + 3, w - 6, h - 6); }
  ring(x, y, w, h, 2, UI.frame); ring(x + 2, y + 2, w - 4, h - 4, 1, UI.gold); ring(x + 3, y + 3, w - 6, h - 6, 1, UI.frame);
}
export function rule(x, y, w) { ctx.fillStyle = UI.rule; ctx.fillRect(Math.round(x), Math.round(y), w, 1); }
export function box(x, y, w, h, fill = '#102060', border = '#4090e0') {
  if (border === '#4090e0') return panel(x, y, w, h);
  ctx.fillStyle = border; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
}
export function wrap(str, max) {
  const words = String(str).split(' '), lines = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > max) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur); return lines;
}

// ---------- screens ----------
let current = null, fade = null;    // fade: { t, next, arg }
export const currentScreen = () => current;
// Leaving the lake or fishing scene for a menu freezes the scene so the menu draws over it (ui.js menuBg).
let snap = null;
export let snapping = false;
export const sceneSnap = () => snap;
export function go(screen, arg, opts = {}) {
  if (current && current.isGame && !screen.isGame) {
    snapping = true; try { current.draw && current.draw(); } finally { snapping = false; }   // scene only, no HUD
    snap = snap || document.createElement('canvas'); snap.width = CONFIG.W; snap.height = CONFIG.H;
    snap.getContext('2d').drawImage(ctx.canvas, 0, 0, CONFIG.W, CONFIG.H, 0, 0, CONFIG.W, CONFIG.H);
    snap.live = true;
  } else if (screen.isGame || screen === window.screens?.title || screen === window.screens?.boot) { if (snap) snap.live = false; }
  if (window.__onScreen) window.__onScreen(screen);
  if (opts.fade) { fade = { t: 0, next: screen, arg }; return; }
  current = screen; screen.enter && screen.enter(arg);
}
export function run() {
  let last = performance.now(), acc = 0;
  const step = 1000 / 60;
  function frame(t) {
    acc += Math.min(250, t - last); last = t;
    while (acc >= step) {
      if (fade) { if (++fade.t === 14) { current = fade.next; current.enter && current.enter(fade.arg); } if (fade.t >= 28) fade = null; }
      else current && current.update && current.update();
      input.pressed = {}; input.released = {}; input.frame++;
      if (input.pointer) { input.pointer.tap = false; if (input.pointer.up) input.pointer = null; }
      acc -= step;
    }
    ctx.clearRect(0, 0, CONFIG.W, CONFIG.H);
    current && current.draw && current.draw();
    if (fade) { ctx.fillStyle = `rgba(0,0,0,${1 - Math.abs(fade.t - 14) / 14})`; ctx.fillRect(0, 0, CONFIG.W, CONFIG.H); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
