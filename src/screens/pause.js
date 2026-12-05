// Esc menu: icon bar across the top (lake + fishing). Left/right pick, Z choose, Esc/X close.
// Icons: assets/ui/icon_<name>.png 24×24 (placeholder boxes until then).
import { ctx, text, box, input, go, art } from '../engine.js';
import { CONFIG } from '../config.js';

const W = CONFIG.W;
const LABEL = { cast: 'CAST', lake: 'LAKE', lures: 'LURES', catch: 'CATCH', info: 'INFO', quit: 'QUIT' };

export function makePause(owner, first) {        // first: 'cast' on the lake, 'lake' while fishing
  const m = { open: false, sel: 0 };
  m.items = () => [first, 'lures', 'catch', 'info', 'quit'];
  const x0 = () => W / 2 - (m.items().length * 52) / 2;
  m.update = () => {
    if (!m.open) { if (input.pressed.MENU) { m.open = true; m.sel = 0; return true; } return false; }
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
  }
  m.draw = () => {
    if (!m.open) return;
    m.items().forEach((k, i) => {
      const x = x0() + i * 52, y = 22, on = i === m.sel;
      box(x, y, 48, 42, on ? '#3a2a20' : '#202830', on ? '#e03020' : '#a0a8b0');
      art(`ui/icon_${k}`, x + 12, y + 4, (px, py) => { ctx.fillStyle = on ? '#e0a060' : '#607080'; ctx.fillRect(px, py, 24, 22); });
      text(LABEL[k], x + 24 - LABEL[k].length * 3, y + 30, '#fff');
    });
  };
  return m;
}
