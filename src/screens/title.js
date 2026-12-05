// Main menu.
import { ctx, text, box, input, go, art, title } from '../engine.js';
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { LAKES } from '../shared/lakes.js';
import { WEATHER } from '../shared/rules.js';
import { drawFront } from '../players.js';

const W = CONFIG.W, H = CONFIG.H;
// Main menu: the Rod and Reel startup art (assets/startup/), 320x240 centred. Options holds the rest.
const ITEMS = ['START TOURNAMENT', 'OPTIONS', 'CREDITS'];
const CUR = [[179, 164], [179, 184], [179, 204]];
const OX = (W - 320) >> 1, OY = (H - 240) >> 1;
let sel = 0;

export const titleScreen = {
  enter() { sel = 0; state.refreshDay(); },
  update() {
    if (input.pressed.up) sel = (sel + ITEMS.length - 1) % ITEMS.length;
    if (input.pressed.down) sel = (sel + 1) % ITEMS.length;
    if (input.pointer?.tap) { const i = CUR.findIndex(([, y]) => Math.abs(input.pointer.y - OY - y - 4) < 9 && input.pointer.x > OX + 170); if (i >= 0) { sel = i; this.choose(); } }
    if (input.pressed.A) this.choose();
  },
  choose() {
    if (sel === 0) go(window.screens.lake, {}, { fade: true });
    if (sel === 1) go(window.screens.options, {}, { fade: true });
    if (sel === 2) go(window.screens.credits, {}, { fade: true });
  },
  draw() {
    ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, W, H);
    art('startup/marina', OX, OY, (x, y) => { ctx.fillStyle = '#0a1a30'; ctx.fillRect(x, y, 320, 240); });
    art('startup/menu-overlay', OX, OY, null);
    const [cx, cy] = CUR[sel], bob = (Math.floor(Date.now() / 300) & 1);
    art('startup/cursor', OX + cx - bob, OY + cy, (x, y) => text('>', x, y, '#f0d060'));
    const mins = state.minutesToClose();
    text(`${LAKES[state.lakeId]?.name || state.lakeId}  ${WEATHER[state.weather].toUpperCase()}   WEIGH-IN 9 PM (${Math.floor(mins / 60)}H${String(mins % 60).padStart(2, '0')} LEFT)`, OX + 2, OY + 242, '#8098b8');
  },
};

// Options: everything that used to be on the main menu besides fishing.
const OPT = ['STANDINGS', 'RECORDS', 'EDIT ANGLER', 'TEST: SNES LAKE', 'TEST: LILY POCKET', 'TEST: ROCK PILE', 'TEST: WHOLE MAP', 'BACK'];
let osel = 0;
export const optionsScreen = {
  enter() { osel = 0; },
  update() {
    if (input.pressed.up) osel = (osel + OPT.length - 1) % OPT.length;
    if (input.pressed.down) osel = (osel + 1) % OPT.length;
    if (input.pointer?.tap) { const i = Math.floor((input.pointer.y - 100) / 18); if (i >= 0 && i < OPT.length) { osel = i; this.choose(); } }
    if (input.pressed.B || input.pressed.MENU) go(titleScreen, {}, { fade: true });
    else if (input.pressed.A) this.choose();
  },
  choose() {
    const back = this;
    if (osel === 0) go(window.screens.weighin, { tid: state.tid, live: true, back });
    if (osel === 1) go(window.screens.records, { back });
    if (osel === 2) go(window.screens.create, { id: state.profile.id, name: state.profile.name, look: state.profile.look, back });
    if (osel === 3) go(window.screens.navtest, {}, { fade: true });
    if (osel === 4) go(window.screens.fishing, { spot: LAKES.lake_01.spots.find(s => s.habitat === 'pads'), tempF: 70, sceneKey: 'snes_lily' }, { fade: true });
    if (osel === 5) go(window.screens.fishing, { spot: LAKES.lake_01.spots.find(s => s.habitat === 'stone'), tempF: 70, sceneKey: 'snes_rocks' }, { fade: true });
    if (osel === 6) location.href = 'maptest.html';
    if (osel === 7) go(titleScreen, {}, { fade: true });
  },
  draw() {
    ctx.fillStyle = '#0a1a30'; ctx.fillRect(0, 0, W, H);
    title('OPTIONS', W / 2, 8, '#f0d060', 24);
    const mins = state.minutesToClose();
    text(`TODAY: ${LAKES[state.lakeId]?.name || state.lakeId}  ${WEATHER[state.weather].toUpperCase()}`, 20, 44, '#c0d0f0');
    text(`WEIGH-IN AT 9 PM  (${Math.floor(mins / 60)}H${String(mins % 60).padStart(2, '0')} LEFT)`, 20, 58, '#c0d0f0');
    text(`ANGLER: ${state.profile.name}   TODAY ${state.total().toFixed(1)} LBS`, 20, 72, '#c0d0f0');
    box(16, 92, 210, OPT.length * 18 + 14, '#102060', '#4090e0');
    OPT.forEach((s, i) => text((i === osel ? '> ' : '  ') + s, 26, 102 + i * 18, i === osel ? '#fff' : '#90a0c0'));
    drawFront(state.profile.look, W - 80, H - 30, 1);
    text('Z SELECT   ESC BACK', 20, H - 14, '#6080b0');
  },
};

// Credits
const CREDITS = [['GAME', 'FX STUDIOS'], ['TITLE FONT', 'RIO GRANDE'], ['TEXT FONT', 'SUPER SMASH TV BY JOHNDOO'], ['', ''], ['THANKS FOR PLAYING', '']];
export const creditsScreen = {
  enter() {},
  update() { if (input.pressed.A || input.pressed.B || input.pressed.MENU || input.pointer?.tap) go(titleScreen, {}, { fade: true }); },
  draw() {
    ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, W, H);
    title('CREDITS', W / 2, 12, '#f0d060', 24);
    CREDITS.forEach(([a, b], i) => { if (a) text(a, 40, 70 + i * 26, '#80c0ff'); if (b) text(b, 150, 70 + i * 26, '#fff'); });
    text('SPACE / ESC BACK', W / 2 - 50, H - 16, '#808890');
  },
};
