// Caught fish, tackle box, livewell, weigh-in.
import { ctx, text, ctext, box, panel, UI, input, go, art, wrap, title as header } from '../engine.js';
import { drawLure, lureCentre } from '../lurewater.js';
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { LURES, COLORS } from '../shared/tackle.js';
import { SPECIES, RULES, scoreLb, isBass } from '../shared/rules.js';
import { myCatches, leaderboard, ackWeighIn, release, weighFish } from '../net/net.js';
import { recordCatch } from '../records.js';
import { drawFront } from '../players.js';
import { menuBg } from '../ui.js';
import { tip } from '../tutorial.js';
import { playTheme, stopTheme } from '../music.js';
import { lake } from '../lakemap.js';
import { variantFor, hasArtFor, weighReady, drawCatchScene, drawWeighScene, drawWeighStage } from '../weighart.js';
import { sfx } from '../sound.js';

const W = CONFIG.W, H = CONFIG.H;
const bg = () => { if (!art('ui/bg', 0, 0, null)) menuBg(); };
const title = t => header(t, W / 2, 4, '#f0d060', 20);

// ---------------- caught ----------------
let C = null;
export const caughtScreen = {
  enter({ fish, res }) {
    tip('fish_landed');
    const c = res.catch; state.catches.push(c);
    C = { fish, c, rank: 0, t: 0, pick: null, sel: 0, note: '' }; window.__caught = (window.__caught || 0) + 1;
    C.variant = variantFor(c.lb, `${c.at}:${c.lb}`);
    C.news = recordCatch(c);                                     // personal bests / guide / achievements (records.js)
    if (c.title) C.news = [c.title, ...(C.news || [])];          // the lasting monster's name
    if (c.lures && c.lures.length) {                             // lures it had in its mouth come back to whoever lands it
      for (const l of c.lures) if (LURES[l.lure]) state.gainLure(LURES[l.lure].id);
      C.got = 'GOT BACK: ' + c.lures.map(l => LURES[l.lure] ? LURES[l.lure].name : '?').join(', ').slice(0, 40);
    }
    if (!isBass(c.sp)) { c.released = 1; release(c.at); C.note = 'RELEASED. ONLY BASS COUNT.'; }
    else if (state.kept().length > RULES.scoreFish) {            // livewell full: the player picks one to let go
      C.pick = state.kept(); C.sel = C.pick.length - 1;
    } else C.rank = state.livewell().indexOf(c) + 1;
  },
  update() {
    C.t++;
    if (C.pick) {
      if (input.pressed.up) C.sel = (C.sel + C.pick.length - 1) % C.pick.length;
      if (input.pressed.down) C.sel = (C.sel + 1) % C.pick.length;
      if (C.t > 30 && input.pressed.A) {
        const out = C.pick[C.sel]; out.released = 1; release(out.at);
        C.note = `RELEASED A ${out.lb.toFixed(1)} LB ${SPECIES[out.sp].name}.`; C.pick = null; C.t = 0;
        C.rank = state.livewell().indexOf(C.c) + 1;
      }
      return;
    }
    if (C.t > 30 && (input.pressed.A || input.pointer?.tap)) go(window.screens.fishing, { resume: true });
  },
  draw() {
    const sp = SPECIES[C.c.sp], b = state.boat;
    if (hasArtFor(sp.id) && weighReady()) {                        // trophy portrait art (largemouth)
      menuBg('stage');
      drawCatchScene(C.variant, 32, 0, state.profile.look, drawFront);
      text(`${sp.name}  ${C.c.lb.toFixed(1)} LBS${C.variant.startsWith('rare') ? '  RARE ' + C.variant.slice(5).toUpperCase() : ''}`, 36, 244, '#f0d060');
      if (C.news && C.news.length) text(C.news[0], 36, 258, '#fff');
      if (C.note) text(C.note, 36, 272, '#80c0ff');
      else if (C.got && C.t % 240 < 120) text(C.got, 36, 272, '#ff9040');
      else if (C.rank) text(`#${C.rank} IN YOUR LIVEWELL`, 36, 272, '#80ff80');
      this.drawPick(); return;
    }
    bg(); title('FISH CAUGHT');
    // backdrop: the lake around the boat, 2x
    ctx.save(); ctx.beginPath(); ctx.rect(24, 22, W - 48, 172); ctx.clip();
    if (lake.img) ctx.drawImage(lake.img, b.x - (W - 48) / 4, b.y - 43, (W - 48) / 2, 86, 24, 22, W - 48, 172);
    drawFront(state.profile.look, W / 2, 194, 2);
    // held fish: assets/fish/<id>.png when the new fish art lands, else a placeholder sized by weight
    const len = Math.min(150, 50 + C.c.lb * 5), fy = 150;
    if (!art(`fish/${sp.id}`, W / 2 - len / 2, fy - 14, null)) {
      ctx.fillStyle = '#6f7f3a'; ctx.beginPath(); ctx.ellipse(W / 2, fy, len / 2, 6 + len / 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(W / 2 + len / 2 - 4, fy); ctx.lineTo(W / 2 + len / 2 + 14, fy - 10); ctx.lineTo(W / 2 + len / 2 + 14, fy + 10); ctx.fill();
      ctx.fillStyle = '#111'; ctx.fillRect(W / 2 - len / 2 + 8, fy - 3, 3, 3);
    }
    ctx.restore();
    box(W / 2 - 120, 200, 240, 76);
    text(sp.name, W / 2 - 110, 208);
    text('APPROX.WT:', W / 2 - 110, 220);
    text(`${C.c.lb.toFixed(1)}LBS.`, W / 2 - 110, 232, '#f0d060');
    if (C.news && C.news.length) text(C.news[0], W / 2 - 110, 246, '#f0d060');
    if (C.note) text(C.note, W / 2 - 110, 260, '#80c0ff');
    else if (C.got && C.t % 240 < 120) text(C.got, W / 2 - 110, 260, '#ff9040');
    else if (C.rank) text(`#${C.rank} IN YOUR LIVEWELL`, W / 2 - 110, 260, '#80ff80');
    this.drawPick();
  },
  drawPick() {
    if (C.pick) {                                                 // livewell full: choose one to release
      box(W / 2 - 130, 40, 260, 48 + C.pick.length * 16, '#000', '#f0d060');
      text('LIVEWELL FULL. RELEASE ONE:', W / 2 - 120, 48, '#f0d060');
      C.pick.forEach((f, i) => text(`${i === C.sel ? '>' : ' '} ${SPECIES[f.sp].name.slice(0, 15)} ${f.lb.toFixed(1)} LB${f === C.c ? ' NEW' : ''}`, W / 2 - 120, 64 + i * 16, i === C.sel ? '#fff' : '#a0a8b0'));
      text('W/S CHOOSE  SPACE RELEASE', W / 2 - 75, 70 + C.pick.length * 16, '#c0c0c0');
    }
  },
};

// ---------------- tackle box ----------------
let T = { sel: 0, page: 0, pickColor: false, csel: 0, back: null };
export const tackleScreen = {
  menu: true,
  enter({ back }) { T = { sel: state.lureIdx % 8, page: Math.floor(state.lureIdx / 8), pickColor: false, csel: state.color, back }; },
  update() {
    if (T.pickColor) {
      if (input.pressed.left || input.pressed.right) T.csel ^= 1;
      if (input.pressed.A) { state.lureIdx = T.page * 8 + T.sel; state.color = T.csel; go(T.back, { resume: true }); }
      if (input.pressed.B) T.pickColor = false;
      return;
    }
    if (input.pressed.left) T.sel = (T.sel + 7) % 8;
    if (input.pressed.right) { if (T.sel % 4 === 3 && T.page === 0) { T.page = 1; T.sel -= 3; } else T.sel = (T.sel + 1) % 8; }
    if (input.pressed.up || input.pressed.down) T.sel ^= 4;
    if (input.pressed.L) T.page = 0; if (input.pressed.R) T.page = 1;
    if (input.pressed.A && state.luresLeft(LURES[T.page * 8 + T.sel].id) > 0) T.pickColor = true;
    if (input.pressed.B || input.pressed.MENU) go(T.back, { resume: true });
  },
  draw() {
    bg(); title('TACKLE BOX');
    for (let i = 0; i < 8; i++) {
      const L = LURES[T.page * 8 + i]; if (!L) continue;
      const x = 36 + (i % 4) * 80, y = 24 + Math.floor(i / 4) * 80;
      const on = i === T.sel, left = state.luresLeft(L.id);
      if (on) { ctx.fillStyle = 'rgba(240,208,96,0.12)'; ctx.fillRect(x + 3, y + 3, 68, 68); }
      panel(x, y, 74, 74);
      if (on) { ctx.strokeStyle = UI.hi; ctx.lineWidth = 1; ctx.strokeRect(x + 4.5, y + 4.5, 65, 65); }
      // the lure's own sprite (side-on heading row 2), wiggling when selected; greyed when none left
      ctx.save(); ctx.beginPath(); ctx.rect(x + 3, y + 3, 68, 68); ctx.clip(); if (!left) ctx.globalAlpha = 0.35;
      const [ox, oy] = lureCentre(L.id, 2);
      if (!drawLure(L.id, Math.round(x + 37 - ox * 3), Math.round(y + 31 - oy * 3), 2, on, { air: true, scale: 3 })) { ctx.fillStyle = '#c04040'; ctx.fillRect(x + 24, y + 28, 26, 10); }
      ctx.restore();
      ctext(L.name.slice(0, 11), x + 37, y + 58, on ? UI.hi : UI.cream);
      text(`X${left}`, x + 54, y + 7, left ? UI.hi : '#ff4040');
    }
    text(T.page ? '< Q' : 'E >', T.page ? 4 : W - 24, 100, '#80c0ff');
    const L = LURES[T.page * 8 + T.sel];
    box(36, 196, W - 72, 72);
    text(L.name + ':', 46, 206);
    wrap(L.desc, 48).slice(0, 2).forEach((l, i) => text(l, 46, 220 + i * 12));
    if (T.pickColor) {
      box(W / 2 - 70, 120, 140, 40, '#102060', '#f0d060');
      COLORS.forEach((c, i) => text((i === T.csel ? '>' : ' ') + c, W / 2 - 62 + i * 66, 136, i === T.csel ? '#fff' : '#8090b0'));
    }
  },
};

// ---------------- livewell ----------------
let LW = { back: null, list: [] };
export const livewellScreen = {
  menu: true,
  async enter({ back }) { LW = { back, list: state.livewell() }; try { state.catches = await myCatches(); LW.list = state.livewell(); } catch {} },
  update() { if (input.pressed.A || input.pressed.B || input.pressed.MENU || input.pointer?.tap) go(LW.back, { resume: true }); },
  draw() {
    bg(); title('LIVEWELL');
    box(40, 26, W - 80, 170);
    if (!LW.list.length) text('NOTHING YET. GO CATCH SOMETHING.', 56, 44);
    LW.list.forEach((c, i) => { text(`${i + 1}. ${SPECIES[c.sp].name}`, 56, 44 + i * 22); text(`${scoreLb(c).toFixed(1)} LBS`, W - 120, 44 + i * 22, isBass(c.sp) ? '#f0d060' : '#80c0ff'); });
    text(`TOTAL ${state.total().toFixed(1)} LBS`, 56, 170, '#80ff80');
    text(`UP TO ${RULES.scoreFish} BASS COUNT. TIES: BIGGEST BASS.`, 56, 214, '#c0c0c0');
    text(`${state.catches.length} CAUGHT TODAY, ${state.catches.filter(c => c && c.released).length} RELEASED`, 56, 228, '#c0c0c0');
  },
};

// ---------------- weigh-in / leaderboard ----------------
// Results show (not live): your weigh-in on the dock stage. The scale starts at 0. Your weighed fish come up lightest
// first: a hand slides each one into frame and lowers it off the bottom of the screen while the scale counts up, and
// the crowd reacts by size (light clap / hoot and clap / big cheer). With the total on the scale, the board shows
// where you placed, and the crowd cheers if it's the top 3. Live (INFO / standings): just the board.
let WI = null;
const SLIDE = 40, HOLD = 20, LOWER = 50, AFTER = 45, PER = SLIDE + HOLD + LOWER + AFTER;   // frames per fish
const sizeLevel = lb => lb >= 6 ? 3 : lb >= 3 ? 2 : 1;                                  // small / medium / lunker
const easeOut = k => 1 - (1 - k) ** 3, easeIn = k => k * k;
export const weighinScreen = {
  menu: true,
  async enter({ tid, live, back, results, test, fish }) {
    WI = { tid, live, back, rows: null, t: 0, results, phase: live ? 'board' : 'load', test, fish: null, react: null, cheered: false };
    if (!live) playTheme(true);                                  // the theme plays over the weigh-in
    try { const b = results || await leaderboard(tid); WI.rows = b.rows; WI.closed = b.closed; WI.bonus = b.bonus; } catch { WI.rows = []; }
    if (live) return;
    try { WI.fish = fish || (await weighFish(tid)).map(c => ({ lb: scoreLb(c), seed: c.id || '' })); } catch { WI.fish = []; }
    WI.phase = weighReady() ? 'weigh' : 'board'; WI.t = 0;
  },
  update() {
    WI.t++;
    if (WI.phase === 'load') return;
    if (WI.phase === 'weigh') {
      const n = WI.fish.length, i = Math.floor(WI.t / PER), k = WI.t % PER;
      if (i < n && k === SLIDE + HOLD + LOWER) {                // fish is down: the crowd reacts by its size
        const lv = sizeLevel(WI.fish[i].lb); WI.react = { t0: WI.t, level: lv };
        sfx(['crowd_small', 'crowd_mid', 'crowd_big'][lv - 1]);
      }
      if (WI.t >= Math.max(1, n) * PER + 90 || (WI.t > 30 && input.pressed.A && WI.t < n * PER)) {   // Space skips to the total
        if (WI.t < n * PER) { WI.t = n * PER; return; }
        WI.phase = 'board'; WI.t = 0;
      }
      return;
    }
    if (!WI.live && !WI.cheered && WI.rows) {                     // your row is revealed: top 3 gets a cheer
      const mine = WI.rows.findIndex(r => r.id === state.profile.id);
      if (mine >= 0 && Math.floor(WI.t / 20) > mine) { WI.cheered = true; if (mine < 3 && WI.rows[mine].total > 0) sfx('crowd_big'); }
    }
    if (WI.t > 30 && (input.pressed.A || input.pressed.B || input.pressed.MENU || input.pointer?.tap)) {
      if (!WI.live && !WI.test) ackWeighIn(WI.tid);                  // the OPTIONS test run doesn't count
      if (!WI.live) stopTheme(1500);
      go(WI.back || window.screens.lake, { resume: true });
    }
  },
  draw() {
    if (WI.phase === 'load') { menuBg('stage'); text('LOADING...', 100, 100); return; }
    if (WI.phase === 'weigh') {
      const n = WI.fish.length, i = Math.min(Math.floor(WI.t / PER), n), k = WI.t % PER;
      const done = WI.fish.slice(0, i).reduce((s, f) => s + f.lb, 0);
      let lb = done, variant = null, dx = 0, dy = 0;
      if (i < n) {
        const f = WI.fish[i]; variant = variantFor(f.lb, f.seed);
        if (k < SLIDE) dx = -260 * (1 - easeOut(k / SLIDE));                              // slides in from the left
        else if (k >= SLIDE + HOLD) { const q = Math.min(1, (k - SLIDE - HOLD) / LOWER); dy = 260 * easeIn(q); lb = done + f.lb * q; }   // lowered off the bottom, scale counts up
        if (k >= SLIDE + HOLD + LOWER) variant = null;
      }
      menuBg('stage');
      drawWeighStage({ variant, lb, t: WI.t, ox: 32, oy: 0, dx, dy, react: WI.react });
      text(state.profile.name || 'YOU', 36, 244, '#f0d060');
      if (!n) text('NO FISH TO WEIGH IN.', 36, 258, '#fff');
      else if (i < n) text(`FISH ${i + 1} OF ${n}${k >= SLIDE + HOLD + LOWER ? `   ${WI.fish[i].lb.toFixed(1)} LB` : ''}`, 36, 258, '#fff');
      else text(`TOTAL ${done.toFixed(1)} LBS, ${n} BASS`, 36, 258, '#fff');
      if (WI.t > 30 && i < n) text('SPACE: SKIP', 36, 272, '#80c0ff');
      return;
    }
    menuBg(WI.live ? undefined : 'stage');
    title(WI.live ? 'STANDINGS' : 'WEIGH-IN RESULTS');
    text(WI.tid, W / 2 - 30, 27, '#c0c0c0');
    if (!WI.rows) { text('LOADING...', 100, 100); return; }
    // reveal one row every 20 frames on the results show
    const shown = WI.live ? WI.rows.length : Math.floor(WI.t / 20);
    WI.rows.slice(0, 12).forEach((r, i) => {
      if (i >= shown) return;
      const y = 42 + i * 16, me = r.id === state.profile.id;
      if (i < 3) art(`ui/medal_${i + 1}`, 14, y - 2, (x, yy) => { ctx.fillStyle = ['#f0d060', '#c0c0c0', '#c08040'][i]; ctx.fillRect(x + 2, yy + 2, 8, 8); });
      text(`${i + 1}`, 30, y, me ? '#80ff80' : '#fff');
      text(r.name.slice(0, 12), 48, y, me ? '#80ff80' : '#fff');
      text(`${r.total.toFixed(1)}`, 140, y, '#f0d060');
      text(`${r.fish}F BASS ${r.big.toFixed(1)}`, 180, y, '#a0a0c0');
    });
    // winner portrait
    const top = WI.rows[0];
    if (top && shown > 0 && top.look) { const [head, outfit] = top.look.split('|'); if (head && outfit) drawFront({ head, outfit }, W - 52, 132, 1); }
    const mine = WI.rows.findIndex(r => r.id === state.profile.id);
    if (mine >= 12) text(`YOU: #${mine + 1} ${WI.rows[mine].total.toFixed(1)} LBS`, 48, 236, '#80ff80');
    if (WI.bonus && (WI.live || shown >= Math.min(12, WI.rows.length))) text(`BIG OTHER FISH: ${WI.bonus.name.slice(0, 12)} ${WI.bonus.species} ${WI.bonus.lb.toFixed(1)}`, 14, 252, '#80c0ff');
    if (!WI.live && shown >= Math.min(12, WI.rows.length)) text('PRIZES: TOP 3 + BIG OTHER FISH', W / 2 - 90, 272, '#f0d060');
  },
};
