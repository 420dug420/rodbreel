// RECORDS: species guide, personal bests, trophy wall, lifetime stats, achievements, level and streak (this browser).
import { ctx, text, box, input, go, title } from '../engine.js';
import { CONFIG } from '../config.js';
const W = CONFIG.W, H = CONFIG.H;
import { SPECIES } from '../shared/rules.js';
import { records, level, ACHIEVEMENTS } from '../records.js';
const PAGES = ['GUIDE', 'TROPHIES', 'STATS', 'AWARDS'];
let P = null;
export const recordsScreen = {
  enter({ back } = {}) { P = { back, page: 0 }; },
  update() {
    if (input.pressed.left) P.page = (P.page + PAGES.length - 1) % PAGES.length;
    if (input.pressed.right) P.page = (P.page + 1) % PAGES.length;
    if (input.pressed.B || input.pressed.MENU || input.pressed.A) go(P.back || window.screens.title, {});
  },
  draw() {
    const r = records(), L = level(r.xp);
    ctx.fillStyle = '#0a1420'; ctx.fillRect(0, 0, W, H);
    PAGES.forEach((p, i) => title(p, 60 + i * 88, 2, i === P.page ? '#f0d060' : '#607080', 16));
    text(`ANGLER LV ${L.lv}  ${L.into}/${L.need} XP`, 20, 24, '#80c0ff');
    box(12, 36, W - 24, H - 60);
    const page = PAGES[P.page];
    if (page === 'GUIDE') SPECIES.forEach((s, i) => {
      const seen = r.seen[s.id], b = r.best[s.id], y = 46 + i * 20;
      text(seen ? s.name : '???', 24, y, seen ? '#fff' : '#506070');
      if (seen) text(`CAUGHT ${seen}  BEST ${b.lb.toFixed(1)} LB`, 200, y, '#c0d0c0');
    });
    if (page === 'TROPHIES') {
      if (!r.trophies.length) text('YOUR BIGGEST FISH WILL HANG HERE.', 24, 50, '#a0a8b0');
      r.trophies.forEach((t, i) => text(`${String(i + 1).padStart(2)}. ${SPECIES[t.sp].name.padEnd(16)} ${t.lb.toFixed(1).padStart(5)} LB${t.monster ? '  MONSTER' : ''}`, 24, 46 + i * 18, t.monster ? '#ff9040' : '#fff'));
    }
    if (page === 'STATS') {
      const s = r.stats, rows = [['FISH CAUGHT', s.catches], ['BASS CAUGHT', s.bass], ['TOTAL WEIGHT', `${s.lb.toFixed(1)} LB`],
        ['LURES LOST', s.luresLost], ['DAYS FISHED', s.days], ['STREAK', `${r.streak.n} DAYS (BEST ${r.streak.best})`]];
      rows.forEach(([k, v], i) => { text(k, 24, 50 + i * 22, '#c0d0c0'); text(String(v), 200, 50 + i * 22, '#fff'); });
    }
    if (page === 'AWARDS') ACHIEVEMENTS.forEach((a, i) => text(`${r.ach[a.id] ? '*' : ' '} ${a.name}`, 24, 46 + i * 20, r.ach[a.id] ? '#f0d060' : '#506070'));
    text('A/D PAGE   SPACE / ESC BACK', W / 2 - 80, H - 16, '#808890');
  },
};
