// Main menu.
import { ctx, text, box, input, go, art, title } from '../engine.js';
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { LAKES } from '../shared/lakes.js';
import { WEATHER } from '../shared/rules.js';
import { drawFront } from '../players.js';

const W = CONFIG.W, H = CONFIG.H;
const ITEMS = ['FISH TODAY\'S TOURNAMENT', 'STANDINGS', 'RECORDS', 'EDIT ANGLER', 'TEST: SNES LAKE', 'TEST: LILY POCKET', 'TEST: ROCK PILE', 'TEST: WHOLE MAP'];
import { LAKES as _L } from '../shared/lakes.js';
let sel = 0;

export const titleScreen = {
  enter() { sel = 0; state.refreshDay(); },
  update() {
    if (input.pressed.up) sel = (sel + ITEMS.length - 1) % ITEMS.length;
    if (input.pressed.down) sel = (sel + 1) % ITEMS.length;
    if (input.pointer?.tap) { const i = Math.floor((input.pointer.y - 130) / 18); if (i >= 0 && i < ITEMS.length) { sel = i; this.choose(); } }
    if (input.pressed.A) this.choose();
  },
  choose() {
    if (sel === 0) go(window.screens.lake, {}, { fade: true });
    if (sel === 2) go(window.screens.records, { back: this });
    if (sel === 1) go(window.screens.weighin, { tid: state.tid, live: true, back: this });
    if (sel === 4) go(window.screens.navtest, {}, { fade: true });
    if (sel === 5) go(window.screens.fishing, { spot: _L.lake_01.spots.find(s => s.habitat === 'pads'), tempF: 70, sceneKey: 'snes_lily' }, { fade: true });
    if (sel === 6) go(window.screens.fishing, { spot: _L.lake_01.spots.find(s => s.habitat === 'stone'), tempF: 70, sceneKey: 'snes_rocks' }, { fade: true });
    if (sel === 7) location.href = 'maptest.html';
    if (sel === 3) go(window.screens.create, { id: state.profile.id, name: state.profile.name, look: state.profile.look, back: this });
  },
  draw() {
    if (!art('ui/title', 0, 0, null)) {
      const L = window.__lakeImg && window.__lakeImg();
      if (L) { ctx.drawImage(L, 400, 1500, W, H, 0, 0, W, H); ctx.fillStyle = 'rgba(0,10,30,0.55)'; ctx.fillRect(0, 0, W, H); }
      else { ctx.fillStyle = '#0a1a30'; ctx.fillRect(0, 0, W, H); }
    }
    title('BASS TOURNAMENT', W / 2, 14, '#f0d060', 30);
    const mins = state.minutesToClose();
    text(`TODAY: ${LAKES[state.lakeId]?.name || state.lakeId}  ${WEATHER[state.weather].toUpperCase()}`, 20, 60, '#c0d0f0');
    text(`WEIGH-IN AT 9 PM  (${Math.floor(mins / 60)}H${String(mins % 60).padStart(2, '0')} LEFT)`, 20, 74, '#c0d0f0');
    text(`ANGLER: ${state.profile.name}   TODAY ${state.total().toFixed(1)} LBS`, 20, 88, '#c0d0f0');
    box(16, 110, 210, ITEMS.length * 18 + 14, '#102060', '#4090e0');
    ITEMS.forEach((s, i) => text((i === sel ? '> ' : '  ') + s, 26, 120 + i * 18, i === sel ? '#fff' : '#90a0c0'));
    drawFront(state.profile.look, W - 80, H - 30, 1);
    text('Z SELECT   ESC MENU IN GAME', 20, H - 14, '#6080b0');
  },
};
