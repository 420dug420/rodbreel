// STATS: today (your livewell, live rank, angler), species guide, trophy wall, lifetime numbers, awards.
// A/D change page. On TODAY: Q full standings, E edit angler. Space / Esc back.
import { ctx, text, ctext, panel, rule, UI, input, go, title } from '../engine.js';
import { CONFIG } from '../config.js';
import { SPECIES, isBass, scoreLb, RULES } from '../shared/rules.js';
import { records, level, ACHIEVEMENTS } from '../records.js';
import { state } from '../state.js';
import { leaderboard } from '../net/net.js';
import { drawFront } from '../players.js';
import { menuBg } from '../ui.js';

const W = CONFIG.W, H = CONFIG.H;
const PAGES = ['TODAY', 'GUIDE', 'TROPHIES', 'LIFETIME', 'AWARDS'];
let P = null;

export const recordsScreen = {
  menu: true,
  enter({ back } = {}) {
    P = { back, page: 0, rank: null, of: 0 };
    leaderboard(state.tid).then(b => {
      const i = (b.rows || []).findIndex(r => r.id === state.profile.id);
      P.rank = i >= 0 ? i + 1 : null; P.of = (b.rows || []).length;
    }).catch(() => {});
  },
  update() {
    if (input.pressed.left) P.page = (P.page + PAGES.length - 1) % PAGES.length;
    if (input.pressed.right) P.page = (P.page + 1) % PAGES.length;
    if (input.pointer?.tap && input.pointer.y < 40) { const i = Math.floor((input.pointer.x - 12) / ((W - 24) / PAGES.length)); if (i >= 0 && i < PAGES.length) P.page = i; return; }
    if (PAGES[P.page] === 'TODAY') {
      if (input.pressed.L) return go(window.screens.weighin, { tid: state.tid, live: true, back: this });
      if (input.pressed.R) return go(window.screens.create, { id: state.profile.id, name: state.profile.name, look: state.profile.look, back: this });
    }
    if (input.pressed.B || input.pressed.MENU || input.pressed.A) go(P.back || window.screens.title, {}, { fade: true });
  },
  draw() {
    const r = records(), L = level(r.xp);
    menuBg();
    title('STATS', W / 2, 2, UI.hi, 22);
    // tab strip
    const tw = (W - 24) / PAGES.length;
    PAGES.forEach((p, i) => {
      const on = i === P.page, x = 12 + i * tw;
      if (on) panel(x, 25, tw, 19);
      ctext(p, x + tw / 2, 31, on ? UI.hi : UI.dim);
    });
    panel(12, 46, W - 24, H - 66);
    const page = PAGES[P.page], X = 24;

    if (page === 'TODAY') {
      drawFront(state.profile.look, W - 76, 170, 1);
      text(state.profile.name, X, 56, UI.hi);
      text(`ANGLER LEVEL ${L.lv}`, X, 70, UI.cream);
      ctx.fillStyle = '#0c1c1e'; ctx.fillRect(X, 84, 140, 5); ctx.fillStyle = UI.gold; ctx.fillRect(X, 84, Math.round(140 * L.into / L.need), 5);
      text(`${L.into}/${L.need} XP`, X + 146, 82, UI.dim);
      rule(X, 96, W - 48 - 110);
      text(`TODAY ${state.total().toFixed(1)} LBS`, X, 104, UI.hi);
      text(P.rank ? `PLACE ${P.rank} OF ${P.of}` : 'NOT ON THE BOARD YET', X + 130, 104, UI.cream);
      const lw = state.livewell();
      if (!lw.length) text('NO BASS IN THE LIVEWELL YET.', X, 124, UI.dim);
      lw.forEach((c, i) => { text(`${i + 1}. ${SPECIES[c.sp].name}`, X, 122 + i * 14, UI.cream); text(`${scoreLb(c).toFixed(1)} LB`, X + 170, 122 + i * 14, UI.hi); });
      rule(X, 198, W - 48);
      text(`UP TO ${RULES.scoreFish} BASS COUNT. WEIGH-IN 9 PM.`, X, 204, UI.dim);
      text(`STREAK ${r.streak.n} DAYS`, X, 218, UI.dim);
    }
    if (page === 'GUIDE') SPECIES.forEach((s, i) => {
      const seen = r.seen[s.id], b = r.best[s.id], y = 52 + i * 19;
      if (i) rule(X, y - 4, W - 48);
      text(seen ? s.name : '? ? ?', X, y, seen ? UI.cream : '#506060');
      if (seen) text(`CAUGHT ${seen}   BEST ${b.lb.toFixed(1)} LB`, 190, y, isBass(SPECIES.indexOf(s)) ? UI.hi : UI.dim);
    });
    if (page === 'TROPHIES') {
      if (!r.trophies.length) text('YOUR BIGGEST FISH WILL HANG HERE.', X, 56, UI.dim);
      r.trophies.slice(0, 10).forEach((t, i) => {
        const y = 54 + i * 18;
        if (i) rule(X, y - 5, W - 48);
        text(`${i + 1}.`, X, y, UI.dim); text(SPECIES[t.sp].name, X + 22, y, t.monster ? '#ff9040' : UI.cream);
        text(`${t.lb.toFixed(1)} LB${t.monster ? '  MONSTER' : ''}`, 230, y, t.monster ? '#ff9040' : UI.hi);
      });
    }
    if (page === 'LIFETIME') {
      const s = r.stats, rows = [['FISH CAUGHT', s.catches], ['BASS CAUGHT', s.bass], ['TOTAL WEIGHT', `${s.lb.toFixed(1)} LB`],
        ['LURES LOST', s.luresLost], ['DAYS FISHED', s.days], ['STREAK', `${r.streak.n} DAYS (BEST ${r.streak.best})`]];
      rows.forEach(([k, v], i) => { const y = 56 + i * 24; if (i) rule(X, y - 7, W - 48); text(k, X, y, UI.dim); text(String(v), 200, y, UI.cream); });
    }
    if (page === 'AWARDS') ACHIEVEMENTS.forEach((a, i) => {
      const got = r.ach[a.id], y = 54 + i * 20;
      if (i) rule(X, y - 5, W - 48);
      ctx.fillStyle = got ? UI.hi : '#2c403e'; ctx.fillRect(X, y + 1, 6, 6);
      text(a.name, X + 14, y, got ? UI.hi : '#5a6e6a');
    });
    const hint = page === 'TODAY' ? 'A/D PAGE   Q STANDINGS   E EDIT ANGLER   SPACE BACK' : 'A/D PAGE   SPACE / ESC BACK';
    ctext(hint, W / 2, H - 15, UI.dim);
  },
};
