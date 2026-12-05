// Main menu.
import { ctx, text, ctext, box, panel, rule, UI, input, go, art, title, getImage, textWidth } from '../engine.js';
import { menuBg } from '../ui.js';
import { only } from '../sound.js';
import { stopTheme, firstLaunch } from '../music.js';
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { LAKES } from '../shared/lakes.js';
import { WEATHER } from '../shared/rules.js';
import { drawFront } from '../players.js';

const W = CONFIG.W, H = CONFIG.H;
// Main menu: Rod and Reel startup art (marina + title), our own two-item panel. 320x240 centred over a soft copy.
const ITEMS = ['START TODAYS TOURNAMENT', 'STATS'];
const OX = (W - 320) >> 1, OY = (H - 240) >> 1;
const PX = W - 186, PY = H - 82, PW = 176, ROW = 22;
let sel = 0;

export const titleScreen = {
  menu: true,
  enter() { sel = 0; state.refreshDay(); only(); },
  update() {
    if (input.pressed.up) sel = (sel + ITEMS.length - 1) % ITEMS.length;
    if (input.pressed.down) sel = (sel + 1) % ITEMS.length;
    if (input.pointer?.tap) { const p = input.pointer, i = Math.floor((p.y - PY - 5) / ROW); if (p.x > PX && i >= 0 && i < ITEMS.length) { sel = i; this.choose(); } }
    if (input.pressed.A) this.choose();
  },
  choose() {
    if (sel === 0) { if (!firstLaunch()) stopTheme(1800); go(window.screens.lake, {}, { fade: true }); }   // first launch: the theme plays on
    if (sel === 1) go(window.screens.records, { back: this }, { fade: true });
  },
  draw() {
    // the main-menu art stretched over the whole screen (320x240 -> 384x288, nearest neighbour)
    const bgImg = getImage('startup/marina');
    if (bgImg) ctx.drawImage(bgImg, 0, 0, W, H); else { ctx.fillStyle = '#0a1a30'; ctx.fillRect(0, 0, W, H); }
    title('ROD AND REEL', W / 2, 8, UI.hi, 44, false, 2);
    { const sub = 'ULTIMATE ANGLING', sw = Math.ceil(textWidth(sub)) + 28; panel(W / 2 - sw / 2, 58, sw, 20, UI.fill); ctext(sub, W / 2, 64, UI.cream); }
    panel(PX, PY, PW, 10 + ITEMS.length * ROW, UI.fill);
    ITEMS.forEach((s, i) => {
      const y = PY + 5 + i * ROW, on = i === sel;
      if (i) rule(PX + 10, y - 1, PW - 20);
      if (on) { ctx.fillStyle = 'rgba(240,208,96,0.10)'; ctx.fillRect(PX + 4, y, PW - 8, ROW - 2); }
      ctext(s, PX + PW / 2 + 5, y + 6, on ? UI.hi : UI.cream);
      if (on) art('startup/cursor', PX + 9 - (Math.floor(Date.now() / 300) & 1), y + 6, (x, yy) => text('>', x, yy, UI.hi));
    });
    const mins = state.minutesToClose();
    const info = `${LAKES[state.lakeId]?.name || state.lakeId}  ${WEATHER[state.weather].toUpperCase()}   WEIGH-IN 9 PM (${Math.floor(mins / 60)}H${String(mins % 60).padStart(2, '0')} LEFT)`;
    { const iw = Math.ceil(textWidth(info)) + 12; panel(6, H - 20, iw, 16, UI.fill); text(info, 12, H - 15, UI.dim); }
  },
};
