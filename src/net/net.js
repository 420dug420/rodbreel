// Server link. Online: Cloudflare worker (server/worker.js). Offline: same API answered locally.
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { rollCast } from '../shared/bite.js';
import { spotById, OPEN_WATER } from '../shared/lakes.js';
import { waterTemp } from '../shared/bite.js';
import { SPECIES, scoreLb, isBass } from '../shared/rules.js';

export const others = new Map();   // id → { name, boat, x, y, a, mode, t }
let ws = null, lastSend = 0;

export const online = () => !!CONFIG.WORKER_URL;

async function api(path, body) {
  const r = await fetch(CONFIG.WORKER_URL + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

// ---- presence ----
export function connect() {
  if (!online()) return;
  const url = CONFIG.WORKER_URL.replace(/^http/, 'ws') + `/ws?tid=${state.tid}&id=${encodeURIComponent(state.profile.id)}`;
  ws = new WebSocket(url);
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'pos') others.set(m.id, { ...others.get(m.id), ...m, seen: performance.now() });
    if (m.t === 'bye') others.delete(m.id);
    if (m.t === 'catch' || m.t === 'chat' || m.t === 'escape') onCatchFeed && onCatchFeed(m);
    if (m.t === 'gone') onGone && onGone(m);
  };
  ws.onclose = () => setTimeout(connect, 3000);
}
export let onCatchFeed = null, onGone = null;
export function setGone(fn) { onGone = fn; }
export function sendChat(text) { if (ws && ws.readyState === 1 && text) ws.send(JSON.stringify({ t: 'chat', name: state.profile.name, text: String(text).slice(0, 120) })); }
export function setCatchFeed(fn) { onCatchFeed = fn; }
export function sendPresence(mode) {
  if (!ws || ws.readyState !== 1) return;
  const now = performance.now();
  if (now - lastSend < 1000 / CONFIG.PRESENCE_HZ) return;
  lastSend = now;
  const b = state.boat, p = state.profile;
  ws.send(JSON.stringify({ t: 'pos', name: p.name, look: p.look, x: Math.round(b.x), y: Math.round(b.y), a: +b.a.toFixed(2), v: +b.v.toFixed(2), mode }));
}
export function prune() { const now = performance.now(); for (const [k, v] of others) if (now - v.seen > 10000) others.delete(k); }

// ---- fish ----
// cast(): one encounter roll for where the lure landed (server decides species + weight). land(): report it landed.
const localHooks = new Map();
export function registerLocalHook(id, f) { localHooks.set(id, f); }
// the day's fish at a spot: the server's list online (shared catches), the seed + this browser offline
export async function spotFish(spot) {
  if (online()) { try { return (await api('/spot', { tid: state.tid, spotId: spot.id })).fish; } catch { return []; } }
  const { spotFishNow, monsterTitle } = await import('../shared/population.js');
  const m = localMonster(), lf = localLureFish();
  return spotFishNow(state.tid, state.lakeId, spot).map(f => {
    if (f.monster && m.lb) return { ...f, lb: m.lb, stamina: Math.round(m.lb * 5 * (f.type < 2 ? 1.25 : 0.8)), title: monsterTitle(m), lures: m.lures || [] };
    return { ...f, lures: lf[f.id] || [] };
  });
}
// offline copies of the lasting monster (per lake, kept across days) and the lures left in fish today
const MK = () => 'bassgame.monster.' + state.lakeId, LK = () => 'bassgame.lurefish.' + state.tid;
const jget = k => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch { return {}; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const localMonster = () => jget(MK()), localLureFish = () => jget(LK());
// a hooked fish got away. how: 'snap' (the lure stays in its mouth) or 'off'. The monster grows once per angler per day.
export async function escape(fishId, how, lureIdx, color) {
  if (!fishId) return null;
  if (online()) return api('/escape', { tid: state.tid, id: state.profile.id, name: state.profile.name, fishId, how, lureIdx, color }).catch(() => null);
  const f = localHooks.get(fishId); if (!f) return null; localHooks.delete(fishId);
  const { MONSTER_GROW, MONSTER_MAX_LB, monsterTitle } = await import('../shared/population.js');
  const lure = how === 'snap' ? { lure: lureIdx, color: color ? 1 : 0, name: state.profile.name } : null;
  if (f.monster) {
    const m = localMonster(); if (!m.lb) Object.assign(m, { lb: f.lb, names: [], lures: [], grown: [] });
    if (!m.names.includes(state.profile.name)) m.names.push(state.profile.name);
    let grew = 0; const key = state.tid + ':' + state.profile.id;
    if (!m.grown.includes(key)) { m.grown.push(key); const n = Math.min(MONSTER_MAX_LB, Math.round(m.lb * MONSTER_GROW * 10) / 10); grew = Math.round((n - m.lb) * 10) / 10; m.lb = n; }
    if (lure) m.lures.push(lure);
    jset(MK(), m); return { monster: true, lb: m.lb, grew, title: monsterTitle(m), lures: m.lures };
  }
  const lf = localLureFish(); if (lure && f.pid) { (lf[f.pid] = lf[f.pid] || []).push(lure); jset(LK(), lf); }
  return { monster: false, lures: (f.pid && lf[f.pid]) || [] };
}
// a fish took interest in the lure: claim it (online the server refuses if someone else already caught it)
export async function hookFish(spot, f) {
  if (online()) return api('/hook', { tid: state.tid, id: state.profile.id, spotId: spot.id, slot: f.slot });
  const fishId = 'L' + f.id + ':' + Date.now(); localHooks.set(fishId, { sp: f.sp, cls: f.cls, lb: f.lb, stamina: f.stamina, monster: f.monster, pid: f.id });
  return { fishId, ...f };
}
export async function cast({ spotId, lureIdx, color }) {
  if (online()) return api('/cast', { tid: state.tid, id: state.profile.id, spotId, lureIdx, color });
  const spot = spotById(state.lakeId, spotId) || OPEN_WATER, hour = state.localHour();
  const tempF = waterTemp(state.lakeId, spot, hour, state.weather, state.tid);
  const seed = (Math.random() * 2 ** 32) >>> 0;
  const f = rollCast({ lakeId: state.lakeId, spotId: spot.id, lureIdx, color, tempF, hour }, seed);
  if (!f) return { none: true, spot: spot.id, tempF };
  const fishId = 'L' + seed;
  localHooks.set(fishId, f);
  return { fishId, ...f, spot: spot.id, tempF };
}
export async function land(fishId) {
  if (online()) return api('/land', { tid: state.tid, id: state.profile.id, name: state.profile.name, look: `${state.profile.look.head}|${state.profile.look.outfit}`, fishId });
  const f = localHooks.get(fishId); localHooks.delete(fishId);
  const c = { sp: f.sp, lb: f.lb, name: SPECIES[f.sp].name, at: Date.now(), monster: !!f.monster, lures: [] };
  if (f.monster) { const m = localMonster(); if (m.lb) { const { monsterTitle } = await import('../shared/population.js'); c.lures = m.lures || []; c.title = monsterTitle(m); } localStorage.removeItem(MK()); }
  else if (f.pid) { const lf = localLureFish(); c.lures = lf[f.pid] || []; delete lf[f.pid]; jset(LK(), lf); }
  const all = JSON.parse(localStorage.getItem('bassgame.local.' + state.tid) || '[]'); all.push(c);
  try { localStorage.setItem('bassgame.local.' + state.tid, JSON.stringify(all)); } catch {}
  return { ok: true, catch: c };
}
// let a fish go: it stops counting (livewell limit, or non-bass while only bass score)
export async function release(at) {
  if (online()) return api('/release', { tid: state.tid, id: state.profile.id, at }).catch(() => null);
  const k = 'bassgame.local.' + state.tid, all = JSON.parse(localStorage.getItem(k) || '[]');
  for (const c of all) if (c.at === at) c.released = 1;
  try { localStorage.setItem(k, JSON.stringify(all)); } catch {}
}
export async function myCatches() {
  if (online()) return (await api(`/me?tid=${state.tid}&id=${encodeURIComponent(state.profile.id)}`)).catches;
  try { return JSON.parse(localStorage.getItem('bassgame.local.' + state.tid) || '[]'); } catch { return []; }
}
export async function leaderboard(tid) {
  if (online()) return api(`/board?tid=${tid}`);
  const c = (() => { try { return JSON.parse(localStorage.getItem('bassgame.local.' + tid) || '[]'); } catch { return []; } })();
  const kept = c.filter(x => !x.released), best = [...kept].sort((a, b) => scoreLb(b) - scoreLb(a)).slice(0, 5);
  const bass = kept.filter(x => isBass(x.sp));
  return { tid, closed: false, bonus: null,
    rows: [{ id: state.profile.id, name: state.profile.name, look: `${state.profile.look.head}|${state.profile.look.outfit}`, total: Math.round(best.reduce((s, x) => s + scoreLb(x), 0) * 10) / 10, fish: best.length, big: Math.max(0, ...bass.map(x => x.lb)) }] };
}
// your weighed fish for a tournament: the 5 best kept fish, lightest first (the weigh-in brings them up in that order)
export async function weighFish(tid) {
  let c = [];
  try { c = online() ? (await api(`/me?tid=${tid}&id=${encodeURIComponent(state.profile.id)}`)).catches : JSON.parse(localStorage.getItem('bassgame.local.' + tid) || '[]'); } catch { c = []; }
  return c.filter(x => !x.released).sort((a, b) => scoreLb(b) - scoreLb(a)).slice(0, 5).sort((a, b) => scoreLb(a) - scoreLb(b));
}
// results of a closed tournament the player took part in and hasn't seen yet
export async function pendingWeighIn() {
  if (!online()) return null;
  return api(`/pending?id=${encodeURIComponent(state.profile.id)}`).catch(() => null);
}
export async function ackWeighIn(tid) { if (online()) return api('/ack', { id: state.profile.id, tid }).catch(() => null); }
