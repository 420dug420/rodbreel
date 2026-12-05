// TEST: SNES-style navigation sample (Lake-Video-Art-Handoff). 320×240 field shown 1:1, centred.
// Layer order from the art notes: water → canopy shade → boat → reeds → overhanging canopy.
import { ctx, text, input, go, art, getImage } from '../engine.js';
import { CONFIG } from '../config.js';
import { loadScene, drawRows } from '../scene.js';
import { LAKES } from '../shared/lakes.js';

const W = CONFIG.W, H = CONFIG.H, FW = 320, FH = 240, OX = (W - FW) / 2, OY = (H - FH) / 2;
let sc = null, t = 0;
const boat = { x: 220, y: 170, a: -Math.PI / 2, v: 0 };

export const navTestScreen = {
  enter() { t = 0; if (!sc) loadScene('snes_nav').then(s => { sc = s; }); },
  update() {
    t++;
    if (input.pressed.MENU || input.pressed.B) return go(window.screens.title, {}, { fade: true });
    const turn = (input.down.left ? -1 : 0) + (input.down.right ? 1 : 0);
    boat.a += turn * 0.04 * Math.min(1, 0.25 + Math.abs(boat.v) / 1.2);
    if (input.down.up) boat.v = Math.min(1.2, boat.v + 0.03); else if (input.down.down) boat.v = Math.max(-0.4, boat.v - 0.05); else boat.v *= 0.985;
    boat.x = Math.max(10, Math.min(FW - 10, boat.x + Math.cos(boat.a) * boat.v));
    boat.y = Math.max(18, Math.min(FH - 18, boat.y + Math.sin(boat.a) * boat.v));
    if (input.pressed.A) {
      const spot = LAKES.lake_01.spots.find(s => s.habitat === 'pads');
      go(window.screens.fishing, { spot, tempF: 70, sceneKey: 'snes_lily' }, { fade: true });
    }
  },
  draw() {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (!sc) { text('LOADING...', W / 2 - 30, H / 2); return; }
    const by = n => sc.objects.find(o => o.file.startsWith(n));
    ctx.save(); ctx.translate(OX, OY); ctx.beginPath(); ctx.rect(0, 0, FW, FH); ctx.clip();
    sc.only = [by('10')]; drawRows(sc, 0, 0, 0, FH, t, 0.3, FW); sc.only = null;
    // skiff ~16×34 per the notes (current boat sprite scaled down for the test)
    const img = getImage('boat/top');
    ctx.save(); ctx.translate(Math.round(boat.x), Math.round(boat.y)); ctx.rotate(boat.a + Math.PI / 2);
    if (img) ctx.drawImage(img, -8, -17, 16, 34); else { ctx.fillStyle = '#c03030'; ctx.fillRect(-7, -16, 14, 32); }
    ctx.restore();
    for (const n of ['20', '30']) { const o = by(n); if (o) ctx.drawImage(o.img, o.x, o.y); }
    ctx.restore();
    text('TEST: SNES-STYLE LAKE   Z FISH (LILY POCKET)   ESC BACK', 6, H - 12, '#c0c0c0');
  },
};
