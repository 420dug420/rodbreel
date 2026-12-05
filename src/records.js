// Long-term records kept in this browser: species guide, personal bests, trophy wall, lifetime stats,
// achievements, angler level (XP; nothing tied to it yet) and the daily login streak.
// Lake records across all players need the server (the board already has every catch); this file is per player.
import { SPECIES, isBass } from './shared/rules.js';

const KEY = 'bassgame.records';
const blank = () => ({ seen: {}, best: {}, trophies: [], stats: { catches: 0, bass: 0, lb: 0, luresLost: 0, days: 0 },
  ach: {}, xp: 0, streak: { last: '', n: 0, best: 0 }, dayLost: {} });
let R = null;
function load() { if (R) return R; try { R = { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { R = blank(); } return R; }
function save() { try { localStorage.setItem(KEY, JSON.stringify(R)); } catch {} }
export const records = () => load();

// level from XP: each level needs a little more than the last
export function level(xp = load().xp) { let lv = 1, need = 100, left = xp; while (left >= need) { left -= need; lv++; need = Math.round(need * 1.15); } return { lv, into: left, need }; }

export const ACHIEVEMENTS = [
  { id: 'first_fish', name: 'FIRST FISH', test: (c, r) => r.stats.catches >= 1 },
  { id: 'first_bass', name: 'FIRST BASS', test: c => isBass(c.sp) },
  { id: 'first_pike', name: 'FIRST PIKE', test: c => SPECIES[c.sp].id === 'northern_pike' },
  { id: 'five_lb', name: '5 LB BASS', test: c => isBass(c.sp) && c.lb >= 5 },
  { id: 'ten_lb', name: '10 LB BASS', test: c => isBass(c.sp) && c.lb >= 10 },
  { id: 'all_species', name: 'EVERY SPECIES', test: (c, r) => SPECIES.every(s => r.seen[s.id]) },
  { id: 'hundred', name: '100 FISH', test: (c, r) => r.stats.catches >= 100 },
  { id: 'monster', name: 'MONSTER', test: c => !!c.monster },
  { id: 'streak_7', name: '7 DAY STREAK', test: (c, r) => r.streak.n >= 7 },
];

// call when a fish is landed; returns short news lines for the catch screen
export function recordCatch(c, tid = '') {
  const r = load(), sp = SPECIES[c.sp], news = [];
  r.stats.catches++; r.stats.lb = Math.round((r.stats.lb + c.lb) * 10) / 10; if (isBass(c.sp)) r.stats.bass++;
  if (!r.seen[sp.id]) { r.seen[sp.id] = 1; news.push(`NEW IN YOUR GUIDE: ${sp.name}`); } else r.seen[sp.id]++;
  if (!r.best[sp.id] || c.lb > r.best[sp.id].lb) { if (r.best[sp.id]) news.push(`PERSONAL BEST ${sp.name}!`); r.best[sp.id] = { lb: c.lb, at: c.at || Date.now() }; }
  r.trophies.push({ sp: c.sp, lb: c.lb, at: c.at || Date.now(), monster: !!c.monster });
  r.trophies.sort((a, b) => b.lb - a.lb); r.trophies.length = Math.min(r.trophies.length, 12);
  r.xp += Math.round(10 + c.lb * 5);
  for (const a of ACHIEVEMENTS) if (!r.ach[a.id] && a.test(c, r)) { r.ach[a.id] = Date.now(); news.push(`ACHIEVEMENT: ${a.name}`); }
  save(); return news;
}
export function recordLureLost(tid) { const r = load(); r.stats.luresLost++; r.dayLost[tid] = (r.dayLost[tid] || 0) + 1; save(); }

// login streak: consecutive tournament days played (one per tid). Cosmetic rewards read r.streak.n.
export function touchDay(tid, prevTid) {
  const r = load(); if (r.streak.last === tid) return r.streak;
  r.streak.n = r.streak.last && r.streak.last === prevTid ? r.streak.n + 1 : 1;
  r.streak.best = Math.max(r.streak.best, r.streak.n); r.streak.last = tid; r.stats.days++;
  for (const a of ACHIEVEMENTS) if (!r.ach[a.id] && a.id.startsWith('streak') && a.test({}, r)) r.ach[a.id] = Date.now();
  save(); return r.streak;
}
