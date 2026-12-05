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
    img.src = `assets/${n}.png`;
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

// ---------- text (bitmap font later: assets/font.png 8x8, ASCII 32-95) ----------
export function text(str, x, y, color = '#fff', size = 8) {
  str = String(str).toUpperCase();
  const font = images['font'];
  if (font) {
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i) - 32; if (c < 0 || c > 63) continue;
      ctx.drawImage(font, (c % 16) * 8, Math.floor(c / 16) * 8, 8, 8, x + i * 8, y, 8, 8);
    }
    return;
  }
  ctx.fillStyle = color; ctx.font = `${size}px monospace`; ctx.textBaseline = 'top';
  ctx.fillText(str, x, y);
}
export function box(x, y, w, h, fill = '#102060', border = '#4090e0') {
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
export function go(screen, arg, opts = {}) {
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
