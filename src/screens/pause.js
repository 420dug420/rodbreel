// Esc menu: icon bar across the top (lake + fishing). Left/right pick, Z choose, Esc/X close.
// Icons: assets/ui/icon_<name>.png 24×24 (placeholder boxes until then).
import { ctx, text, ctext, box, panel, UI, input, go, art } from '../engine.js';
import { getVolume, setVolume } from '../sound.js';
import { CONFIG } from '../config.js';

const W = CONFIG.W;
const LABEL = { cast: 'CAST', lake: 'LAKE', lures: 'LURES', catch: 'CATCH', info: 'INFO', sound: 'SOUND', reset: 'RESET', quit: 'QUIT' };

// wipe every saved key of this game and open the full game, so it starts exactly like a first launch
function resetAll() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('bassgame')) localStorage.removeItem(k); } catch {}
  try { sessionStorage.clear(); } catch {}
  location.href = new URL('./', location.href).href;   // the full game from the boot screen, even from test.html
}

export function makePause(owner, first) {        // first: 'cast' on the lake, 'lake' while fishing
  const m = { open: false, sel: 0, vol: false, vrow: 0, confirm: false };
  m.items = () => [first, 'lures', 'catch', 'info', 'sound', 'reset', 'quit'];
  const x0 = () => W / 2 - (m.items().length * 52) / 2;
  m.update = () => {
    if (!m.open) { if (input.pressed.MENU) { m.open = true; m.sel = 0; return true; } return false; }
    if (m.vol) {                                   // SOUND panel: W/S pick a slider, A/D change it, Esc/Space back
      if (input.pressed.up || input.pressed.down) m.vrow = 1 - m.vrow;
      const k = m.vrow ? 'music' : 'sfx';
      if (input.pressed.left) setVolume(k, getVolume(k) - 0.1);
      if (input.pressed.right) setVolume(k, getVolume(k) + 0.1);
      if (input.pressed.MENU || input.pressed.B || input.pressed.A) m.vol = false;
      return true;
    }
    if (m.confirm) {                               // RESET: Z wipes everything and relaunches, Esc backs out
      if (input.pressed.A) resetAll();
      if (input.pressed.MENU || input.pressed.B) m.confirm = false;
      return true;
    }
    const it = m.items();
    if (input.pressed.left) m.sel = (m.sel + it.length - 1) % it.length;
    if (input.pressed.right) m.sel = (m.sel + 1) % it.length;
    if (input.pointer?.tap) { const i = Math.floor((input.pointer.x - x0()) / 52); if (input.pointer.y < 64 && i >= 0 && i < it.length) { m.sel = i; choose(it[i]); return true; } }
    if (input.pressed.MENU || input.pressed.B) { m.open = false; return true; }
    if (input.pressed.A) choose(it[m.sel]);
    return true;
  };
  function choose(item) {
    m.open = false;
    if (item === 'cast') owner.startFishing();
    if (item === 'lake') go(window.screens.lake, { resume: true }, { fade: true });
    if (item === 'lures') go(window.screens.tackle, { back: owner });
    if (item === 'catch') go(window.screens.livewell, { back: owner });
    if (item === 'info') go(window.screens.weighin, { tid: window.__tid(), live: true, back: owner });
    if (item === 'quit') go(window.screens.title, {}, { fade: true });
    if (item === 'sound') { m.open = true; m.vol = true; m.vrow = 0; }
    if (item === 'reset') { m.open = true; m.confirm = true; }
  }
  m.draw = () => {
    if (!m.open) return;
    if (m.confirm) {
      const pw = 240, px = W / 2 - pw / 2, py = 30;
      panel(px, py, pw, 70, '#2b1414');
      ctext('RESET THE GAME?', W / 2, py + 9, UI.hi);
      ctext('CLEARS YOUR SAVE, TIPS AND SETTINGS', W / 2, py + 28, UI.cream);
      ctext('AND STARTS LIKE THE FIRST LAUNCH', W / 2, py + 40, UI.cream);
      ctext('Z RESET     ESC CANCEL', W / 2, py + 56, UI.dim);
      return;
    }
    if (m.vol) {
      const pw = 220, px = W / 2 - pw / 2, py = 30;
      panel(px, py, pw, 86, '#14272b');
      ctext('SOUND', W / 2, py + 9, UI.hi);
      [['SOUND FX', 'sfx'], ['MUSIC', 'music']].forEach(([lab, k], i) => {
        const y = py + 30 + i * 24, on = m.vrow === i, v = getVolume(k);
        text(lab, px + 12, y + 2, on ? UI.hi : UI.cream);
        const bx = px + 96, bw = 100;
        ctx.fillStyle = '#081012'; ctx.fillRect(bx, y + 2, bw, 8); ctx.fillStyle = on ? UI.hi : UI.gold; ctx.fillRect(bx, y + 2, Math.round(bw * v), 8);
        ctx.fillStyle = UI.frame; for (let t = 1; t < 10; t++) ctx.fillRect(bx + t * bw / 10, y + 2, 1, 8);
        text(`${Math.round(v * 100)}`, bx + bw + 6, y + 2, on ? UI.hi : UI.dim);
      });
      ctext('W/S PICK   A/D CHANGE   M MUTES ALL', W / 2, py + 76, UI.dim);
      return;
    }
    m.items().forEach((k, i) => {
      const x = x0() + i * 52, y = 22, on = i === m.sel;
      box(x, y, 48, 42, on ? '#3a2a20' : '#202830', on ? '#e03020' : '#a0a8b0');
      art(`ui/icon_${k}`, x + 12, y + 4, (px, py) => { ctx.fillStyle = on ? '#e0a060' : '#607080'; ctx.fillRect(px, py, 24, 22); });
      text(LABEL[k], x + 24 - LABEL[k].length * 3, y + 30, '#fff');
    });
  };
  return m;
}
