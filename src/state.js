// Player profile (saved locally) and today's session state.
import { recordLureLost, touchDay } from './records.js';
import { weatherAt } from './shared/population.js';
import { isBass, tournamentId, lakeFor, weatherFor, localParts, RULES, scoreLb } from './shared/rules.js';

const KEY = 'bassgame.profile.v1';
function safeGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

export const state = {
  profile: safeGet(KEY),            // { id, name, look: { head, outfit } } or null → character creation
  saveProfile(p) { this.profile = p; safeSet(KEY, p); },

  tid: null, lakeId: null, weather: 0,
  refreshDay() {
    this.tid = tournamentId(Date.now());
    this.lakeId = lakeFor(this.tid);
    this.weather = weatherAt(this.tid, this.localHour());           // daily seed (population.js); can change mid-day
    touchDay(this.tid, tournamentId(Date.now() - 86400000));   // daily streak
  },
  localHour() { return localParts(Date.now()).h; },
  minutesToClose() {
    const p = localParts(Date.now());
    let m = (RULES.closeHour * 60) - (p.h * 60 + p.min);
    if (m <= 0) m += 24 * 60;
    return m;
  },

  // boat on the lake
  boat: { x: 0, y: 0, a: Math.PI / 2, v: 0, leftSlip: false },
  // tackle
  lureIdx: 4, color: 0,
  // 2 of each lure per tournament; a snapped line loses the lure (kept per tournament in localStorage)
  luresLeft(id) { const st = safeGet('bassgame.lures.' + this.tid) || {}; return st[id] ?? 2; },
  gainLure(id) { const k = 'bassgame.lures.' + this.tid, st = safeGet(k) || {}; st[id] = (st[id] ?? 2) + 1; safeSet(k, st); },   // got one back from a fish's mouth
  loseLure(id) { const k = 'bassgame.lures.' + this.tid, st = safeGet(k) || {}; st[id] = Math.max(0, (st[id] ?? 2) - 1); safeSet(k, st); recordLureLost(this.tid); },
  // today's catches (server keeps the authoritative copy); best N shown as livewell
  catches: [],
  // livewell: kept (not released) bass, heaviest first; the player releases one when a 6th comes in
  kept() { return this.catches.filter(c => c && !c.released && isBass(c.sp)).sort((a, b) => b.lb - a.lb); },
  livewell() { return this.kept().slice(0, RULES.scoreFish); },
  total() { return Math.round(this.livewell().reduce((s, c) => s + scoreLb(c), 0) * 10) / 10; },
};
state.refreshDay();
