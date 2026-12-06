// Esc menu: icon bar across the top (lake + fishing). Left/right pick, Z choose, Esc/X close.
// Icons: assets/ui/icon_<name>.png 24×24 (tools/make-icons.py). OPTIONS (Ranger Lexi's face) holds sound + reset.
import { ctx, text, ctext, box, panel, UI, input, go, art } from '../engine.js';
import { getVolume, setVolume } from '../sound.js';
import { CONFIG } from '../config.js';
import { state } from '../state.js';

const W = CONFIG.W;
const LABEL = { cast: 'CAST', lake: 'LAKE', lures: 'LURES', catch: 'CATCH', info: 'INFO', options: 'OPTIONS', quit: 'QUIT' };

// wipe every saved key of this game and open the full game, so it starts exactly like a first launch
function resetAll() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('bassgame')) localStorage.removeItem(k); } catch {}
  try { sessionStorage.clear(); } catch {}
  location.href = new URL('./', location.href).href;   // the full game from the boot screen, even from test.html
}

// OPTIONS > TEST WEIGH-IN: the end-of-day results show (scale cutscene, theme, board) with sample anglers and
// you on top. Doesn't touch the real standings or mark the day's weigh-in as seen.
function testWeighIn(owner) {
  const fish = [1.2, 2.4, 3.1, 4.5, 7.4].map((lb, i) => ({ lb, seed: 'test' + i }));        // lightest first
  const look = state.profile?.look, me = { id: state.profile?.id || 'me', name: state.profile?.name || 'YOU', total: 18.6, fish: 5, big: 7.4, look: look ? `${look.head}|${look.outfit}` : '' };
  const others = [['BIG JIM', 15.2, 5, 4.9], ['SALLY MAE', 12.8, 4, 5.6], ['RIVER RAT', 11.1, 5, 3.2], ['OL PETE', 9.7, 3, 4.1], ['DUSTY', 6.3, 2, 3.8]]
    .map(([name, total, fish, big], i) => ({ id: 'test' + i, name, total, fish, big, look: '' }));
  go(window.screens.weighin, { tid: window.__tid ? window.__tid() : state.tid, live: false, test: true, fish, back: owner, results: { rows: [me, ...others], closed: true, bonus: null } });
}

// testing rows (RESET GAME, TEST WEIGH-IN) only on the personal test page (test.html) or with ?dev, never in the
// general client / Discord
const DEV = /test\.html$/.test(location.pathname) || new URLSearchParams(location.search).has('dev');
const OPT_ROWS = DEV ? 4 : 2;

export function makePause(owner, first) {        // first: 'cast' on the lake, 'lake' while fishing
  const m = { open: false, sel: 0, vol: false, vrow: 0, confirm: false };
  m.items = () => [first, 'lures', 'catch', 'info', 'options', 'quit'];
  const STEP = 44, x0 = () => Math.round(W / 2 - (m.items().length * STEP) / 2);
  m.update = () => {
    if (!m.open) { if (input.pressed.MENU) { m.open = true; m.sel = 0; return true; } return false; }
    if (m.vol) {                                   // OPTIONS: W/S pick a row, A/D change a slider, Z on RESET, Esc back
      if (input.pressed.up) m.vrow = (m.vrow + OPT_ROWS - 1) % OPT_ROWS;
      if (input.pressed.down) m.vrow = (m.vrow + 1) % OPT_ROWS;
      const k = ['sfx', 'music'][m.vrow];
      if (k && input.pressed.left) setVolume(k, getVolume(k) - 0.1);
      if (k && input.pressed.right) setVolume(k, getVolume(k) + 0.1);
      if (DEV && input.pressed.A && m.vrow === 2) { m.vol = false; m.confirm = true; return true; }
      if (DEV && input.pressed.A && m.vrow === 3) { m.vol = false; m.open = false; testWeighIn(owner); return true; }
      if (input.pressed.MENU || input.pressed.B || (input.pressed.A && m.vrow < 2)) m.vol = false;
      return true;
    }
    if (m.confirm) {                               // RESET: Z wipes everything and relaunches, Esc backs out
      if (input.pressed.A) resetAll();
      if (input.pressed.MENU || input.pressed.B) { m.confirm = false; m.vol = true; }
      return true;
    }
    const it = m.items();
    if (input.pressed.left) m.sel = (m.sel + it.length - 1) % it.length;
    if (input.pressed.right) m.sel = (m.sel + 1) % it.length;
    if (input.pointer?.tap) { const i = Math.floor((input.pointer.x - x0()) / STEP); if (input.pointer.y < 64 && i >= 0 && i < it.length) { m.sel = i; choose(it[i]); return true; } }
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
    if (item === 'options') { m.open = true; m.vol = true; m.vrow = 0; }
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
      panel(px, py, pw, DEV ? 122 : 94, '#14272b');
      art('ui/icon_options', px + 8, py + 4);
      ctext('OPTIONS', W / 2, py + 9, UI.hi);
      [['SOUND FX', 'sfx'], ['MUSIC', 'music']].forEach(([lab, k], i) => {
        const y = py + 30 + i * 24, on = m.vrow === i, v = getVolume(k);
        text(lab, px + 12, y + 2, on ? UI.hi : UI.cream);
        const bx = px + 96, bw = 100;
        ctx.fillStyle = '#081012'; ctx.fillRect(bx, y + 2, bw, 8); ctx.fillStyle = on ? UI.hi : UI.gold; ctx.fillRect(bx, y + 2, Math.round(bw * v), 8);
        ctx.fillStyle = UI.frame; for (let t = 1; t < 10; t++) ctx.fillRect(bx + t * bw / 10, y + 2, 1, 8);
        text(`${Math.round(v * 100)}`, bx + bw + 6, y + 2, on ? UI.hi : UI.dim);
      });
      if (DEV) {
        text('RESET GAME', px + 12, py + 80, m.vrow === 2 ? '#ff6050' : UI.cream);
        if (m.vrow === 2) text('Z', px + 96, py + 80, UI.dim);
        text('TEST WEIGH-IN', px + 12, py + 94, m.vrow === 3 ? UI.hi : UI.cream);
        if (m.vrow === 3) text('Z', px + 108, py + 94, UI.dim);
      }
      ctext('W/S PICK   A/D CHANGE   M MUTES ALL', W / 2, py + (DEV ? 110 : 80), UI.dim);
      return;
    }
    m.items().forEach((k, i) => {                  // SNES-style: small framed icon, outlined label under it
      const x = x0() + i * STEP + 6, y = 22, on = i === m.sel, lift = on ? -2 : 0;
      ctx.fillStyle = '#0c1014'; ctx.fillRect(x - 1, y - 1 + lift, 34, 34);
      ctx.fillStyle = on ? '#e03020' : '#c8d0d0'; ctx.fillRect(x, y + lift, 32, 32);
      ctx.fillStyle = on ? '#3a2018' : '#1c2a30'; ctx.fillRect(x + 2, y + 2 + lift, 28, 28);
      art(`ui/icon_${k}`, x + 4, y + 4 + lift, (px, py) => { ctx.fillStyle = '#607080'; ctx.fillRect(px, py, 24, 24); });
      const lab = LABEL[k], lx = x + 16, ly = y + 36;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) ctext(lab, lx + dx, ly + dy, '#0c1014');
      ctext(lab, lx, ly, on ? UI.hi : '#fff');
    });
  };
  return m;
}
