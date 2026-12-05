// Launch: FX Studios logo fades up, holds, fades out (assets/startup/boot-fade-frames.png, 4 columns of 320x240).
// Any key or tap skips. Then the screen the game was going to open.
import { ctx, input, go, getImage } from '../engine.js';
import { CONFIG } from '../config.js';
import { playTheme } from '../music.js';

const W = CONFIG.W, H = CONFIG.H;
const FRAMES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
const MS = [200, ...Array(14).fill(50), 900, ...Array(14).fill(50), 120];
const TOTAL = MS.reduce((s, d) => s + d, 0);
let B = null;

export const bootScreen = {
  enter({ next, arg }) { B = { next, arg, t: 0 }; playTheme(true); },
  update() {
    B.t += 1000 / 60;
    const skip = B.t > 150 && (input.pressed.A || input.pressed.MENU || input.pointer?.tap);
    if (B.t >= TOTAL || skip || !getImage('startup/boot-fade-frames')) go(B.next, B.arg || {});
  },
  draw() {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const sheet = getImage('startup/boot-fade-frames'); if (!sheet) return;
    let k = B.t, f = 0;
    for (let i = 0; i < MS.length; i++) { if (k < MS[i]) { f = FRAMES[i]; break; } k -= MS[i]; }
    ctx.drawImage(sheet, (f % 4) * 320, Math.floor(f / 4) * 240, 320, 240, (W - 320) >> 1, (H - 240) >> 1, 320, 240);
  },
};
