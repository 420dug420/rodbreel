// Character creation from the hand-off roster. Head and outfit pick independently. Saved locally.
import { ctx, text, box, input, go, title } from '../engine.js';
import { menuBg } from '../ui.js';
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { P, drawFront, drawRear, poseAt, defaultLook, angler8Ready, drawAngler8 } from '../players.js';

const W = CONFIG.W, H = CONFIG.H;
const ROWS = ['NAME', 'HEAD', 'OUTFIT', 'START'];
let row = 0, p = null, hi = 0, oi = 0, t = 0;
const typed = e => {
  if (row !== 0 || !p) return;
  if (e.key.length === 1 && /[a-z0-9 \-]/i.test(e.key) && p.name.length < 12) p.name += e.key.toUpperCase();
  if (e.key === 'Backspace') p.name = p.name.slice(0, -1);
};

export const createScreen = {
  menu: true,
  enter(defaults = {}) {
    const n = Math.floor(Math.random() * P.roster.roster.length), look = defaults.look || defaultLook(n);
    hi = P.heads.findIndex(h => h.key === look.head); oi = P.outfits.findIndex(o => o.key === look.outfit);
    p = { id: defaults.id || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)), name: (defaults.name || '').toUpperCase().slice(0, 12) };
    row = 0; t = 0; addEventListener('keydown', typed);
  },
  look() { return { head: P.heads[hi].key, outfit: P.outfits[oi].key }; },
  update() {
    t++; input.textMode = row === 0;
    if (input.pressed.up) row = (row + ROWS.length - 1) % ROWS.length;
    if (input.pressed.down) row = (row + 1) % ROWS.length;
    const dir = (input.pressed.right ? 1 : 0) - (input.pressed.left ? 1 : 0);
    if (dir && row === 1) hi = (hi + dir + P.heads.length) % P.heads.length;
    if (dir && row === 2) oi = (oi + dir + P.outfits.length) % P.outfits.length;
    if (input.pressed.A && row < 3) { row++; return; }                // Enter on name / head / outfit: next row
    if ((input.pressed.A && row === 3) || (input.pointer?.tap && input.pointer.y > H - 40)) {
      if (!p.name.trim()) p.name = 'ANGLER';
      removeEventListener('keydown', typed); input.textMode = false;
      state.saveProfile({ ...p, look: this.look() });
      go(window.screens.title, {}, { fade: true });
    }
  },
  draw() {
    menuBg();
    title('CREATE YOUR ANGLER', W / 2, 4, '#f0d060', 18);
    const look = this.look();
    box(196, 28, 180, 206, '#16324c', '#4090e0');
    drawFront(look, 286, 226, 2);
    box(20, 168, 104, 70, '#16324c', '#4090e0');
    if (angler8Ready(look)) {                                          // new angler: cycles its rod positions, kept inside the box
      ctx.save(); ctx.beginPath(); ctx.rect(22, 170, 100, 66); ctx.clip();
      drawAngler8(look, 'N' + [0, 3, 1, 2][Math.floor(t / 24) % 4], 72, 236); ctx.restore();
    } else drawRear(look, poseAt('cast', (t * 1000 / 60) % 1400), 72, 230);
    ROWS.forEach((r, i) => {
      const y = 34 + i * 30, on = i === row;
      text((on ? '> ' : '  ') + r, 16, y, on ? '#fff' : '#90a0c0');
      if (i === 0) text((p.name || (on ? '' : '---')) + (on && (t >> 4) & 1 ? '_' : ''), 34, y + 11, '#f0d060');
      if (i === 1) text(`< ${P.heads[hi].key.replace('/default', '').replace('/', ' ').toUpperCase().replace(/_/g, ' ')} >`, 24, y + 11, '#c0d0f0');
      if (i === 2) text(`< ${P.outfits[oi].key.replace('/default', '').replace('/', ' ').toUpperCase().replace(/_/g, ' ')} >`, 24, y + 11, '#c0d0f0');
    });
    text('TYPE NAME, ENTER NEXT, ARROWS PICK', W / 2 - 102, H - 14, '#6080b0');
  },
};
