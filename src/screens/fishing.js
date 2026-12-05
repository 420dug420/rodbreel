// Fishing close-up: each POI has its own tall, angled scene (assets/scenes/<spot_id>.png, 384 wide, far = top).
// The angler stands in a bottom panel. When the lure leaves the panel, a black line splits the screen and the
// upper view scrolls up the scene to follow the lure (then the fish). Cast distance = cast power.
// Fish logic (ROM-derived): interest sum → attitude ladder (60/90) → strike roll → 1 s hookset → stamina-limited runs.
import { ctx, text, ctext, box, input, go, art, getImage, hasArt, panel, title, UI, snapping, textWidth } from '../engine.js';
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { LURES, SPOTS } from '../shared/tackle.js';
import { spotType } from '../shared/lakes.js';
import { minFightMs, hashStr, SPECIES } from '../shared/rules.js';
import { interest } from '../shared/bite.js';
import { cast, land, sendPresence, online, spotFish, hookFish, setGone } from '../net/net.js';
import { variantFor, markCaught, weatherAt, WEATHER_BITE } from '../shared/population.js';
import { activity } from '../shared/bite.js';
import { rng } from '../shared/rules.js';
import { drawRear, poseAt, clipLength, eventTime } from '../players.js';
import { topHud, meter, skyOverlay, chip } from './hud.js';
import { drawFeed } from '../chat.js';
import { makePause } from './pause.js';
import { loadScene, drawRows, drawObjects, drawFg, poke, stepObjects, shadeAt } from '../scene.js';
import { SCENE_POOLS } from '../shared/scene_pools.js';
import { fxList } from '../fx.js';
// 3 hard fade steps (SNES colour-math feel): faint = deep / cruising, half = closing on the lure, solid = hooked
const FADE = [0.55, 0.75, 0.95];
const fadeStep = f => FADE[f.att >= 2 || f.depth < 3 ? 1 : 0];
import { drawLure, rowFor, LURE_ART, lureCentre } from '../lurewater.js';
import { drawUwFish, uwReady, buildFor, beginUw, flushTopUw } from '../uwfish.js';
import { tip, maybeHint, drawRanger } from '../tutorial.js';
import { sfx, loop } from '../sound.js';
import { startSurface, surfaceFrame, drawSurface, reentryPx, profileLen, surfaceReady } from '../surfacefish.js';
import { silhouette, streak, streakLen, girthFor, POSE, tintedFx } from '../shadows.js';
// B: fish under a shade layer (dock / stump shadows: static objects named */shadow) draw darker and fainter
function shadeMul(p) {
  if (!S.sc) return 1;
  const x = p.x + S.camX, y = p.y + S.camY, deep = S.sc.depthAt ? 0.55 + 0.45 * S.sc.depthAt(x, y) : 1;   // deep water hides fish more
  return (1 - 0.65 * shadeAt(S.sc, x, y)) * deep;
}
// water colour under a screen point (sampled from what is already drawn this frame)
function waterAt(x, y) { if (S && S.sc && S.sc.waterAt) return S.sc.waterAt(x + S.camX, y + S.camY); try { const d = ctx.getImageData(Math.max(0, Math.round(x) - 1), Math.max(0, Math.round(y) - 1), 3, 3).data; const m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) m[j] += d[i + j] / 9; return m.map(Math.round); } catch { return [32, 56, 32]; } }
const ROMSHADOW = typeof location !== 'undefined' && new URLSearchParams(location.search).has('romshadow');
import { getImage as _img } from '../engine.js';   // crankbait sprite

const W = CONFIG.W, H = CONFIG.H;
const PANEL = 86, U = H - PANEL;            // player panel height; upper view height
// Scene zoom: the water is drawn at Z (0.75 = see a third more of the field). The scene works in a virtual
// screen VW x VH; the HUD stays at the real screen size. ?zoom=1 / 0.75 / 0.5 to compare.
const ZQ = typeof location !== 'undefined' ? parseFloat(new URLSearchParams(location.search).get('zoom')) : NaN;
const Z = ZQ > 0 && ZQ <= 1 ? ZQ : 0.75;
const VW = W / Z, VH = H / Z, VU = U / Z, VPANEL = PANEL / Z;
const MAXFT_OLD = 130;                       // strip / tall scenes: depth in ft (bottom edge → 130)
// Longcast fields (1920×1536, flat, boat anchor from cast-layout.json): a fixed px-per-ft. ROM timing check in the
// art brief: a ~37 ft cast moved the background ~569 px → about 15 px per ft. The far edge sits ~94 ft out.
const PXFT = 15;
// Fight style per species. run: how often it runs (×), speed: run pace, len: run length, jump / shake / roll: chance of a
// surface moment at a run or between runs, bite: strike type weights [tap, pull, slam].
const STYLE = {
  largemouth_bass: { run: 1, speed: 1, len: 1, jump: 0.35, shake: 0.4, roll: 0.2, bite: [1, 2, 2] },
  smallmouth_bass: { run: 1.3, speed: 1.2, len: 0.9, jump: 0.55, shake: 0.3, roll: 0.15, bite: [1, 1, 3] },
  spotted_bass: { run: 1.1, speed: 1.1, len: 1, jump: 0.4, shake: 0.35, roll: 0.2, bite: [1, 2, 2] },
  northern_pike: { run: 0.8, speed: 1.5, len: 1.5, jump: 0.15, shake: 0.5, roll: 0.25, bite: [0, 1, 4] },
  walleye: { run: 0.6, speed: 0.8, len: 1.2, jump: 0.05, shake: 0.3, roll: 0.3, bite: [3, 2, 0] },
  channel_catfish: { run: 0.7, speed: 0.7, len: 2, jump: 0, shake: 0.2, roll: 0.5, bite: [1, 3, 1] },
  black_crappie: { run: 0.8, speed: 0.7, len: 0.6, jump: 0.05, shake: 0.2, roll: 0.3, bite: [4, 1, 0] },
  bluegill: { run: 1.4, speed: 0.9, len: 0.5, jump: 0.05, shake: 0.2, roll: 0.4, bite: [4, 1, 0] },
  yellow_perch: { run: 0.9, speed: 0.7, len: 0.6, jump: 0, shake: 0.2, roll: 0.3, bite: [4, 1, 0] },
  rock_bass: { run: 1.1, speed: 0.9, len: 0.6, jump: 0.1, shake: 0.3, roll: 0.3, bite: [3, 2, 1] },
};
const style = sp => STYLE[SPECIES[sp].id] || STYLE.largemouth_bass;
// strike types: hook-set window (frames) and how long S must be held to set it
const BITES = { tap: { window: 40, hold: 6, msg: 'TAP...' }, pull: { window: 90, hold: 12, msg: 'IT\'S PULLING!' }, slam: { window: 55, hold: 8, msg: 'SLAM!' } };
function pickBite(sp) { const w = style(sp).bite, t = w[0] + w[1] + w[2]; let x = r() * t; return x < w[0] ? 'tap' : x < w[0] + w[1] ? 'pull' : 'slam'; }
const LC = () => !!(S && S.sc && S.sc.anchor);
const MAXFT_ = () => LC() ? S.sc.anchor[1] / PXFT : MAXFT_OLD;
const DEPTH = [6, 14, 26];                  // bottom (ft) by water layer
const r = Math.random;
let S, pause;

// ---- scene choice: own art per POI, else a placeholder by habitat ----
function sceneKeys(spot) {
  const green = ['pads', 'marsh'].includes(spot.habitat), n = hashStr(spot.id) % 3;
  const pool = SCENE_POOLS[spot.id];
  const key = pool ? variantFor(state.tid, spot.id, pool) : spot.id;               // the day's field for this spot (seed)
  return [key, `scenes/placeholder_${(green ? 3 : 0) + (spot.id === 'open_water' ? 1 : n)}`];
}
const WIND = [0.15, 0.2, 0.35, 0.4, 0.5, 0.9, 1];

// ---- projection: ft (x lateral, d distance) → field px → screen ----
// Tall fields (far end at the top) get perspective; wide fields (e.g. 960×320) are flat and pan sideways too.
const Fw = () => S.sc ? S.sc.w : W, Sh = () => S.sc ? S.sc.h : H * 3;
const tall = () => Sh() > 600;
const k = d => LC() ? PXFT : tall() ? 2.2 * (1 - 0.45 * Math.min(1, d / MAXFT_OLD)) : 3.4;   // px per ft (lateral); wide fields spread casts across ±400 px
const sceneY = d => LC() ? S.sc.anchor[1] - d * PXFT : Sh() - 34 - d * (Sh() - 70) / MAXFT_OLD;
const sceneX = (x, d) => (LC() ? S.sc.anchor[0] : Fw() / 2) + x * k(d);
const halfWidth = d => (Fw() / 2 - 10) / k(d);
// base view: rod tip (ft 0) sits 34 px above the screen bottom, centred on the boat
const baseX = () => (LC() ? S.sc.anchor[0] : Fw() / 2) - VW / 2, base = () => (LC() ? S.sc.anchor[1] + 34 : Sh()) - VH;
const split = () => Math.abs(S.camX - baseX()) > 0.5 || S.camY < base() - 0.5;
const persp = d => LC() ? 1 : tall() ? k(d) / 2.2 : 1;               // sprite scale with distance (tall fields only)
const AIM = () => LC() ? 0.75 : tall() ? 0.6 : 1.25;
function toScreen(x, d, lift = 0) {
  const sy = sceneY(d), sx = sceneX(x, d);
  const px = sx - baseX(), py = sy - base() - lift;
  if (!split() || (sy >= base() + VU && px >= 0 && px < VW)) return { x: px, y: py, vis: true };
  const ux = sx - S.camX, uy = sy - S.camY - lift;
  return { x: ux, y: uy, vis: uy < VU && ux > -8 && ux < VW + 8 };
}
// full power throws the lure ~12 px past the top edge of the field (always onto the bank)
const maxCast = () => LC() ? (S.sc.anchor[1] + 12) / PXFT : (Sh() - 34 + 12) * MAXFT_OLD / (Sh() - 70);
function fieldToFt(px, py) {
  if (LC()) return { x: (px - S.sc.anchor[0]) / PXFT, d: (S.sc.anchor[1] - py) / PXFT };
  const d = (Sh() - 34 - py) * MAXFT_OLD / (Sh() - 70); return { x: (px - Fw() / 2) / k(d), d };
}
const surfAt = (x, d) => S.sc && S.sc.surface ? S.sc.surface.at(sceneX(x, d), sceneY(d)) : 0;
const say = (m, t = 150) => { S.msg = m; S.msgT = t; };
const ms = () => (S.frame - S.clipStart) * 1000 / 60;
function play(name) { S.clip = name; S.clipStart = S.frame; }

function newScene(arg) {
  const sc = { spot: arg.spot, sc: null, fx: fxList(), tempF: arg.tempF, frame: 0, mode: 'aim', aim: 0, power: 0, pdir: 1, clip: null, clipStart: 0,
    lure: null, fish: null, enc: null, rhythm: 0, work: [], workGrade: 'POOR', fast: false, lastReelTap: -99, biting: false, lastPulse: 0, idle: 0, window: 0, F: null,
    tension: 0, slack: 0, msg: null, msgT: 0, camX: 0, camY: 0 };
  sc.st = spotType(arg.spot); sc.bottom = DEPTH[SPOTS[sc.st].layer];
  return sc;
}

function pulse() {
  S.lastPulse = S.frame;
  if (S.lure && S.lure.depth >= 0.5 && getImage('fx/lure_bubbles')) S.fx.add('lure_bubbles', S.lure.x, S.lure.d);   // jerk under water
  else if (S.lure && getImage('fx/lure_idle')) S.fx.add('lure_idle', S.lure.x, S.lure.d);
}

// ---- working the lure ----
// Each lure has a way it likes to be worked. Reel = Space, steer = A/D while reeling.
//   zigzag  (minnow, crank, stick): fast side to side, A/D flipped quickly while reeling
//   steady  (spinner, inline, spinnerbait): a slow straight line, reel held, no steering
//   still   (frog): barely moving; huge in lily pads, poor anywhere else
//   swing   (the rest): slow reel, changing direction every second or so
export const WORK = { minnow: 'zigzag', crank: 'zigzag', stick: 'zigzag', spinner: 'steady', inline: 'steady', spinnerbait: 'steady', frog: 'still' };
export const workOf = id => WORK[id] || 'swing';
export const WORK_TIP = { zigzag: 'FAST SIDE TO SIDE', steady: 'SLOW AND STRAIGHT', still: 'BARELY MOVE IT', swing: 'SLOW, SWING SIDE TO SIDE' };
const band = (v, lo, hi, soft) => v < lo ? Math.max(0, 1 - (lo - v) / soft) : v > hi ? Math.max(0, 1 - (v - hi) / soft) : 1;
function workScore(style) {                      // 0..1 over the last 3 s of input
  const w = S.work, n = w.length; if (n < 60) return 0;
  let reel = 0, steer = 0, moving = 0, flips = 0, last = 0;
  for (const s of w) { if (s.r) reel++; if (s.d) { steer++; if (last && s.d !== last) flips++; last = s.d; } if (s.r || s.d) moving++; }
  const rf = reel / n, sf = steer / n, mf = moving / n, fps = flips / (n / 60);   // flips per second
  if (style === 'zigzag') return Math.min(1, fps / 2) * Math.min(1, rf / 0.35);
  if (style === 'steady') return band(rf, 0.75, 1, 0.4) * (1 - Math.min(1, sf * 4));
  if (style === 'still') return 1 - Math.min(1, mf / 0.25);
  return band(fps, 0.35, 1.3, 0.6) * band(rf, 0.25, 0.85, 0.3) * Math.min(1, sf / 0.3);   // swing
}
function updateWork() {
  const lure = LURES[state.lureIdx], style = workOf(lure.id);
  S.work.push({ r: !!input.down.A, d: input.down.A ? S.rodX : 0 }); if (S.work.length > 180) S.work.shift();
  const target = S.fast ? 0 : 40 * workScore(style);
  S.rhythm += (target - S.rhythm) * 0.03;
  S.workGrade = S.rhythm >= 28 ? 'GOOD' : S.rhythm >= 14 ? 'OK' : 'POOR';
}
// frog: big bonus in a pad bed or on floating leaves, poor everywhere else
function frogBonus() {
  if (LURES[state.lureIdx].id !== 'frog' || !S.lure) return 0;
  const px = sceneX(S.lure.x, S.lure.d), py = sceneY(S.lure.d);
  const pads = S.spot.habitat === 'pads' || (S.sc && S.sc.habitat && S.sc.habitat.at(px, py) === 2) || surfAt(S.lure.x, S.lure.d) === 3;
  return pads ? 30 : -30;
}

// depth illusion: a light green see-through layer over the bottom, fish and sunk lure (under pads and shore),
// then the scene's own ripple lines once more on top, so fish read as under the surface
const VEIL = 'rgba(40,110,80,0.12)';
function waterLayer() { if (FORCE_PLAIN) return; ctx.save(); ctx.fillStyle = VEIL; ctx.fillRect(0, 0, VW, VU + VPANEL); ctx.restore(); }
function surfaceLines(wind) {
  if (FORCE_PLAIN) return;
  const sc = S.sc, sx = Math.round(S.camX), sy = Math.round(S.camY);
  if (sc.v2 && sc.ripples) for (let y = 0; y < VU; y += 4) {
    const dx = Math.sin((sy + y) * 0.13 + S.frame * 0.03) > 0.3 ? 1 : 0, hh = Math.min(4, VU - y);
    ctx.drawImage(sc.ripples, sx, sy + y, VW, hh, dx, y, VW, hh);
  } else if (sc.glint) { ctx.save(); ctx.globalAlpha = 0.5; ctx.drawImage(sc.glint, sx, sy, VW, VU, 0, 0, VW, VU); ctx.restore(); }
}
const FORCE_PLAIN = new URLSearchParams(location.search).get('fishart') === 'shadow';   // the shadow comparison stays as it was
// how fast a lure floats back up when you stop reeling (ft/s): crank and minnow quickest, worm very slow
const RISE = { crank: 1.2, minnow: 1.2, worm: 0.15 }, RISE_OTHER = 0.8;
const riseOf = lure => lure.depth === 0 ? 99 : RISE[lure.id] ?? RISE_OTHER;
function ripple(x, d, size = 1) { S.fx.add(size > 1.2 ? 'landing' : 'ripple', x, d); }
const pokeAt = (x, d, str) => S.sc && poke(S.sc, sceneX(x, d), sceneY(d), str);

function reset(m) {
  if (m) say(m);
  if (S.fish && S.fish.slot != null) backToPop(S.fish, true);                       // missed / reeled away: it swims off
  if (S.F && S.F.pop && S.mode !== 'landing') backToPop({ ...S.F.pop, x: S.F.x, d: S.F.d }, true);   // got off the hook
  Object.assign(S, { mode: 'aim', lure: null, fish: null, decoys: [], enc: null, F: null, tension: 0, marking: false, mark: null, notch: null, hookHold: 0, rhythm: 0, work: [], fast: false, biting: false, clip: null, power: 0 }); }

async function splash() {
  const L = S.lure, surf = surfAt(L.x, L.d);
  S.mode = 'retrieve'; S.lastPulse = S.frame;
  if (![0, 3, 4, 7].includes(surf)) { L.onLand = true; L.depth = 0; return say('ON THE BANK. REEL IT BACK TO THE WATER.'); }
  enterWater();
}
// lure reaches water (straight from the cast, or dragged off the bank): entry ring, then the server rolls the encounter
async function enterWater() {
  const L = S.lure; L.onLand = false; sfx('splash_s', { vol: 0.8 });
  if (getImage('fx/lure_entry')) S.fx.add('lure_entry', L.x, L.d); else ripple(L.x, L.d, 1.4);
  pokeAt(L.x, L.d, 6);
  spookAt(L);                                                    // a lure landing on a fish scares it off
  if (S.pop && L.d > 25) recruitFollowers(L, 0.25);
  if (S.pop) return popBite(L);                                   // the day's real fish decide (server-confirmed online)
  try {
    const res = await cast({ spotId: S.spot.id, lureIdx: state.lureIdx, color: state.color });
    if (!S.lure) return;
    if (res.none) return;
    if (res.tempF) S.tempF = res.tempF;
    S.enc = res;
    let d = Math.max(15, Math.min(MAXFT_() - 5, L.d + (r() < 0.5 ? -1 : 1) * (10 + r() * 15))), fx0 = L.x + (r() - 0.5) * 30;
    const hab = S.sc.habitat, surf = S.sc.surface;
    if (hab && surf) {                                     // prefer cover (habitat ≠ open) on fishable surface near the lure
      const lx = sceneX(L.x, L.d), ly = sceneY(L.d);
      for (let i = 0; i < 80; i++) {
        const px = lx + (r() - 0.5) * 140, py = ly + (r() - 0.5) * 70, sf = surf.at(px, py);
        if (hab.at(px, py) !== 0 && hab.at(px, py) !== 7 && (sf === 0 || sf === 3 || sf === 7)) { const q = fieldToFt(px, py); if (q.d > 10 && q.d < MAXFT_() - 4) { d = q.d; fx0 = q.x; break; } }
      }
    }
    S.fish = { x: Math.max(-halfWidth(d), Math.min(halfWidth(d), fx0)), d, vx: 0, vd: 0, att: 0, t: 30,
      depth: S.bottom * (0.4 + r() * 0.5), size: 7 + res.cls * 3 + Math.min(9, res.lb * 0.8) };
  } catch (e) { say(/slow/.test(e.message) ? 'EASY! LET THE WATER SETTLE.' : 'NO SIGNAL FROM THE LAKE.'); }
}

function leaveFish(f) {
  const L = S.lure || f; f.att = 0; f.orb = null; f.leaving = 110;
  f.leaveTo = { x: f.x + (f.x >= L.x ? 1 : -1) * 25, d: Math.min(MAXFT_() - 6, Math.max(L.d + 30, MAXFT_() * 0.75)) };
  if (!S.msgT) say('IT LOST INTEREST.', 50);
}
function fishThink(f) {
  const L = S.lure; if (!L || S.mode !== 'retrieve') { f.att = 0; return; }
  const dist = Math.hypot(f.x - L.x, f.d - L.d);
  const ok = (Math.abs(f.depth - L.depth) < 9 || S.rhythm >= 30) && dist < 45;   // good lure work pulls fish from any depth
  const I = ok && !S.fast ? interest(S.enc.sp, S.enc.cls, { tempF: S.tempF, hour: state.localHour(), spotType: S.st, lureIdx: state.lureIdx, color: state.color, rhythm: S.rhythm + frogBonus() }) : 0;
  if (f.att === 0 && I >= 60 && L.d > 20) { f.att = 1; f.judge = 150 + Math.floor(r() * 90); f.good = 0; f.bad = 0; }   // the rest is judged in updateFish
}

// heading for drawing: follows the velocity, but holds the last one when the fish is nearly still (no spinning in place)
function headingOf(f) {
  if (f.h != null) { const a = Math.atan2(Math.sin(f.h) * k(f.d), Math.cos(f.h) || 0.0001); f.ang = a; return a; }
  const v = Math.hypot(f.vx, f.vd);
  if (v > 0.02 || f.ang == null) { const a = Math.atan2(f.vx * k(f.d), (f.vd || 0.0001)); f.ang = f.ang == null ? a : f.ang + Math.atan2(Math.sin(a - f.ang), Math.cos(a - f.ang)) * 0.25; }
  return f.ang;
}
// Swimming: a heading that turns at a limited rate and a speed that eases, so fish move in arcs (never snap).
// orbit(): circle a point at radius R, the angle running round so the fish sweeps past and comes back.
function steer(f, tx, td, speed, turn) {
  if (f.h == null) f.h = Math.atan2(f.vx || 0.001, f.vd || 0.001);
  if (f.spd == null) f.spd = Math.hypot(f.vx, f.vd);
  const want = Math.atan2(tx - f.x, td - f.d), dh = Math.atan2(Math.sin(want - f.h), Math.cos(want - f.h));
  f.h += Math.max(-turn, Math.min(turn, dh));
  f.spd += (speed - f.spd) * 0.08;
  f.vx = Math.sin(f.h) * f.spd; f.vd = Math.cos(f.h) * f.spd;
}
function orbit(f, L, R, speed, turn) {
  if (f.orb == null) { f.orb = Math.atan2(f.x - L.x, f.d - L.d); f.orbDir = Math.random() < 0.5 ? -1 : 1; f.orbR = R * (0.7 + Math.random() * 0.6); }
  f.orb += f.orbDir * speed / Math.max(2, f.orbR) * 0.9;
  if (Math.random() < 0.004) f.orbDir = -f.orbDir;                 // now and then it swings back the other way
  steer(f, L.x + Math.sin(f.orb) * f.orbR, L.d + Math.cos(f.orb) * f.orbR, speed, turn);
}
const SWIM = 0.2;   // ft per frame cruising near the lure (about 12 ft/s)

// surface clips: largemouth uses the build that matches its weight
const surfStart = (F, clip, dir) => { const s = startSurface(surfId(F), clip, dir); if (s) sfx(F.lb >= 7 ? 'splash_b' : 'splash_m'); return s; };   // surface moments splash
const surfId = F => { const id = SPECIES[F.sp].id; if (id !== 'largemouth_bass') return id; const b = 'largemouth_' + buildFor(F.lb); return surfaceReady(b) ? b : id; };
function updateFish() {
  const f = S.fish; if (!f) return;
  const L = S.lure;
  if (f.leaving) {                                               // lost interest: swims off to deep water and is gone
    steer(f, f.leaveTo.x, f.leaveTo.d, 0.3, 0.08);
    f.d = Math.max(8, Math.min(MAXFT_() - 4, f.d + f.vd)); f.x = Math.max(-halfWidth(f.d), Math.min(halfWidth(f.d), f.x + f.vx));
    if (--f.leaving <= 0) { if (f.slot != null) backToPop(f, true); S.fish = null; S.enc = null; }
    return;
  }
  if (S.mode === 'nibble' || S.mode === 'bite') { f.vx = 0; f.vd = 0; return; }   // on the lure
  if (f.att === 0 && --f.t <= 0) { f.t = 40 + Math.floor(r() * 60); fishThink(f); if (f.att === 0) { f.h = null; f.orb = null; f.vx = (r() - 0.5) * 0.2; f.vd = (r() - 0.5) * 0.2; } }
  // Interested → it sizes the lure up for 2.5-4 s. Worked the right way it gets keen and strikes; worked wrong
  // (or reeled to the boat, or fast-reeled) it gives up and leaves. No endless following.
  if ((f.att === 1 || f.att === 2) && L) {
    const work = S.rhythm + frogBonus();
    if (work >= 20) f.good++; else f.bad++;
    if (f.att === 1 && f.good > 60 && f.good > f.bad) { f.att = 2; say('IT\'S INTERESTED...', 50); }
    // keen (att 2): every half second a strike roll, likelier the better the work; a lure that isn't moving
    // gets no strike (except the frog, which is meant to sit). ROM: ~12% rolls, skipped when the lure is slow.
    const moving = S.idle < 30 || workOf(LURES[state.lureIdx].id) === 'still';
    if (f.att === 2 && f.judge % 30 === 0 && moving && L.d >= 14 && !S.fast && r() < 0.08 + 0.17 * Math.min(1, work / 40)) { f.att = 3; f.strikeT = 120; }
    else if (--f.judge <= 0 || L.d < 16 || S.fast || L.onLand) return leaveFish(f);
  }
  if (f.att === 2 && !L) return leaveFish(f);
  if (f.att === 3 && --f.strikeT <= 0) return leaveFish(f);        // missed its chance
  if (f.att > 0 && L) {
    // steer toward the lure (or a spot just behind it) instead of snapping: ease off near the target so it
    // never overshoots and flips round, and turn gradually
    // interested: circles the lure in wide arcs, tighter as it gets keen; striking: darts straight in
    const m = Math.hypot(L.x - f.x, L.d - f.d);
    if (f.att === 3) steer(f, L.x, L.d, 0.5, 0.2);
    else if (m > 16) steer(f, L.x, L.d, SWIM * 1.2, 0.07);
    else orbit(f, L, f.att === 2 ? 3 : 5, SWIM, 0.1);
    f.depth += Math.sign(L.depth - f.depth) * 0.08;
    if (f.att === 3 && m < 2 && S.mode === 'retrieve') { S.mode = 'nibble'; S.window = 40 + Math.floor(r() * 60); say('NIBBLE... KEEP HOLDING REEL', 60); S.fx.add('ring', L.x, L.d); f.vx = 0; f.vd = 0; }
  }
  f.d = Math.max(8, Math.min(MAXFT_() - 4, f.d + f.vd)); f.x = Math.max(-halfWidth(f.d), Math.min(halfWidth(f.d), f.x + f.vx));
}

// E: extra fish that follow the lure but never bite (only the server-rolled fish can). They hang 8–25 ft off the
// lure and scatter when it strikes, is pulled out, or a fight starts.
function spawnDecoys(L, n, res) {
  S.decoys = [];
  const sp = res ? res.sp : 0, lb0 = res ? res.lb : 1 + r() * 3;   // largemouth (the only species with full art)
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, dist = 18 + r() * 20, d = Math.max(10, Math.min(MAXFT_() - 5, L.d + Math.cos(a) * dist));
    S.decoys.push({ sp, lb: Math.max(0.5, lb0 * (0.6 + r() * 0.6)), x: Math.max(-halfWidth(d), Math.min(halfWidth(d), L.x + Math.sin(a) * dist)), d,
      vx: 0, vd: 0, t: 20 + Math.floor(r() * 40), depth: 1 + r() * 4, att: 0, keep: 8 + r() * 17, flee: 0 });
  }
}
function updateDecoys() {
  const L = S.lure, scatter = !L || S.mode === 'bite' || S.mode === 'nibble' || S.mode === 'fight' || S.mode === 'landing';
  for (const f of S.decoys || []) {
    if (scatter && !f.flee) { const ox = L ? f.x - L.x : f.x, od = L ? f.d - L.d : 1, m = Math.hypot(ox, od) || 1; f.vx = ox / m * 0.6; f.vd = od / m * 0.6; f.flee = 1; }
    if (f.flee) f.flee++;
    else if (--f.t <= 0) {
      f.t = 30 + Math.floor(r() * 50);
      const tx = L.x - f.x, td = L.d - f.d, m = Math.hypot(tx, td) || 1;
      const sp = m > f.keep ? 0.12 : -0.04;                  // close in to `keep` ft, then hover / drift off
      f.vx = tx / m * sp + (r() - 0.5) * 0.08; f.vd = td / m * sp + (r() - 0.5) * 0.08; f.att = m < 20 ? 1 : 0;
    }
    f.d = Math.max(6, Math.min(MAXFT_() - 4, f.d + f.vd)); f.x = Math.max(-halfWidth(f.d), Math.min(halfWidth(f.d), f.x + f.vx));
  }
  if (S.decoys) S.decoys = S.decoys.filter(f => f.flee < 90);
}

// ---- the day's fish at this spot (population.js): roaming from the start, spooked by a lure landing on them ----
function homePoint(rr) {
  const hab = S.sc && S.sc.habitat, surf = S.sc && S.sc.surface;
  for (let i = 0; i < 120; i++) {
    const far = i < 90 && rr() < 0.8;                         // 80%: the far quarter of the water (back of the scene)
    const px = rr() * Fw(), py = far ? rr() * Sh() * 0.25 : rr() * Sh() * 0.92, sf = surf ? surf.at(px, py) : 0;
    if (surf && !(sf === 0 || sf === 3 || sf === 7)) continue;
    const q = fieldToFt(px, py);
    if (q.d < 28 || q.d > MAXFT_() - 6 || Math.abs(q.x) > halfWidth(q.d)) continue;   // never hang about near the boat
    if (!hab || i > 60 || (hab.at(px, py) !== 0 && hab.at(px, py) !== 7)) return q;   // cover first, then anywhere wet
  }
  return { x: 0, d: 30 };
}
async function spawnPop() {
  const mine = S, list = await spotFish(S.spot); if (S !== mine) return;
  setGone(m => { if (S.spot && m.spot === S.spot.id && S.pop) S.pop = S.pop.filter(f => f.slot !== m.slot); });   // caught by someone else
  S.pop = list.map(f => {
    const rr = rng(hashStr(state.tid + f.id)), h = homePoint(rr);
    return { ...f, home: h, x: h.x, d: h.d, vx: 0, vd: 0, t: Math.floor(rr() * 60), depth: 1 + rr() * 5, att: 0, spook: 0 };
  });
}
function backToPop(f, spooked) { if (!S.pop || S.pop.includes(f)) return; f.att = 0; f.spook = spooked ? 90 : 0; f.home = homePoint(Math.random); S.pop.push(f); }
function spookAt(L) {
  for (const f of S.pop || []) if (Math.hypot(f.x - L.x, f.d - L.d) < 5) {
    const ox = f.x - L.x, od = f.d - L.d, m = Math.hypot(ox, od) || 1;
    f.vx = ox / m * 0.7; f.vd = od / m * 0.7; f.spook = 90; f.home = homePoint(Math.random);   // swims off to another part
  }
}
// Other fish nearby come and look too: up to 3 of the day's fish swirl round the lure for a while, crossing
// each other in arcs, then drift back home. Good lure work keeps them coming.
function recruitFollowers(L, chance) {
  const now = (S.pop || []).filter(f => f.follow).length;
  for (const f of S.pop || []) {
    if (now >= 3) break;
    if (f.follow || f.spook > 0 || Math.hypot(f.x - L.x, f.d - L.d) > 40 || Math.random() > chance) continue;
    f.follow = 120 + Math.floor(Math.random() * 120); f.orb = null; f.h = null;
  }
}
function updatePop() {
  const L = S.lure, live = L && S.mode === 'retrieve' && !L.onLand;
  if (live && S.frame % 60 === 0 && S.rhythm >= 15 && L.d > 25) recruitFollowers(L, 0.1 + S.rhythm / 120);
  for (const f of S.pop || []) {
    if (f.follow) {
      if (S.rhythm < 12) f.follow -= 2;                            // worked wrong: they drift off sooner
      if (!live || S.fast || L.d < 22 || --f.follow <= 0) { f.follow = 0; f.orb = null; f.h = null; f.t = 0; f.spook = 60; f.vx = 0; f.vd = 0.5; f.home = homePoint(Math.random); }
      else { orbit(f, L, 4.5, SWIM, 0.1); f.d = Math.max(8, Math.min(MAXFT_() - 4, f.d + f.vd)); f.x = Math.max(-halfWidth(f.d), Math.min(halfWidth(f.d), f.x + f.vx)); continue; }
    }
    if (f.spook > 0) { f.spook--; if (f.spook === 0) { f.vx = 0; f.vd = 0; } }
    else if (--f.t <= 0) {                                       // wander around its home
      f.t = 40 + Math.floor(Math.random() * 90);
      const tx = f.home.x + (Math.random() - 0.5) * 12 - f.x, td = f.home.d + (Math.random() - 0.5) * 8 - f.d, m = Math.hypot(tx, td) || 1, v = 0.04 + Math.random() * 0.08;
      f.vx = tx / m * v; f.vd = td / m * v;
    }
    f.d = Math.max(8, Math.min(MAXFT_() - 4, f.d + f.vd)); f.x = Math.max(-halfWidth(f.d), Math.min(halfWidth(f.d), f.x + f.vx));
  }
}
// offline encounter: the chance of an encounter is the spot's (with temperature and weather); which fish comes is
// weighted by distance to the lure and how much that species likes the lure
async function popBite(L, work = 1) {
  const act = activity(S.tempF), base = (S.spot.chance || 0.3) * (0.75 + act / 140) * (WEATHER_BITE[state.weather] || 1) * work;
  const lure = LURES[state.lureIdx], near = S.pop.filter(f => !f.spook && Math.hypot(f.x - L.x, f.d - L.d) < 40);
  if (!near.length || Math.random() >= base) return;
  const w = near.map(f => (1 / (1 + Math.hypot(f.x - L.x, f.d - L.d) / 12)) * (1 + (lure.species[SPECIES[f.sp].id] || 0) / 40));
  let x = Math.random() * w.reduce((a, b) => a + b, 0), f = near[0];
  for (let i = 0; i < near.length; i++) if ((x -= w[i]) < 0) { f = near[i]; break; }
  S.pop.splice(S.pop.indexOf(f), 1);
  let h; try { h = await hookFish(S.spot, f); } catch { return; }    // online: refused if it was just caught by someone else
  if (!S.lure) { backToPop(f); return; }
  S.enc = { fishId: h.fishId, sp: f.sp, cls: f.cls, lb: f.lb, stamina: f.stamina, monster: f.monster };
  f.att = 0; f.t = 20; f.size = 7 + f.cls * 3 + Math.min(9, f.lb * 0.8); S.fish = f;
}

function hookset() {
  const f = S.fish, e = S.enc;
  S.F = { ...e, pop: f.slot != null ? f : null, x: f.x, d: f.d, max: e.stamina, st: e.stamina, run: 0, runT: 0, dir: 0, nextRun: (50 + r() * 90) / style(e.sp).run, slackT: 0, surfT: 120 + r() * 120, surf: null, tired: 1, seed: r() * 9, start: performance.now() };
  S.fish = null; S.mode = 'fight'; S.tension = 0; S.msgT = 0; say('FISH ON!', 60);
}

// Fight. S.tension is hidden (%): starts at 0, wrong inputs push it up; 100 snaps the line (fish + lure lost);
// below 0 is slack, and 5 s of slack lets the fish throw the hook (lure kept). Rod: A/D lateral, S up, W down.
function updateFight() {
  const F = S.F, reeling = input.down.A, rx = S.rodX, ry = S.rodY;
  F.tired = 0.45 + 0.55 * Math.max(0, F.st) / F.max;             // 1 fresh → 0.45 spent
  // surface moments need the rod: jump → lower it (W), head shake → pull up (S). Holding the wrong way for the whole
  // animation snaps the line.
  if (F.surf && (F.surf.clip === 'jump' || F.surf.clip === 'head_shake')) {
    const want = F.surf.clip === 'jump' ? -1 : 1, s = F.surf;
    s.frames = (s.frames || 0) + 1; if (ry === -want) s.wrong = (s.wrong || 0) + 1; else s.okAny = true;
    if (ry === want) S.tension = Math.max(0, S.tension - 0.15);
    if (!S.msgT) say(want < 0 ? 'JUMP! ROD DOWN (W)' : 'HEAD SHAKE! PULL UP (S)', 30);
  }
  if (F.run) { if (--F.runT <= 0) { F.run = 0; F.nextRun = 120 + r() * 180; } }
  else if (--F.nextRun <= 0) {
    if (F.st > F.max / 4) {                                   // runs only while it has strength left
      const St = style(F.sp); F.run = 1; F.dir = r() < 0.5 ? -1 : 1; F.runT = Math.round((60 + r() * 90) * St.len * (0.5 + 0.5 * F.st / F.max)); F.st -= F.lb > 10 ? 3 : 2;
      if (F.lb >= 3.5 && r() < style(F.sp).jump) F.surf = surfStart(F, 'jump', F.dir);     // medium and big fish jump; small ones don't
      say(F.dir < 0 ? 'IT\'S RUNNING LEFT!' : 'IT\'S RUNNING RIGHT!', 60);
    } else F.nextRun = 120;
    if (!F.run) F.nextRun = (120 + r() * 180) / style(F.sp).run;
  }
  // between runs: now and then a roll, tail slap or a burst of head shakes at the surface; head shakes at the boat
  if (!F.surf && !F.run && --F.surfT <= 0) {
    F.surfT = 180 + r() * 240;
    const St = style(F.sp), pick = r() * (St.shake + St.roll + 0.15);
    if (r() < 0.45 + St.shake * 0.3) { const c = pick < St.shake ? 'head_shake' : pick < St.shake + St.roll ? 'surface_roll' : 'tail_slap'; F.surf = surfStart(F, c, r() < 0.5 ? -1 : 1); if (F.surf && c === 'head_shake') F.surf.until = performance.now() + 900 + r() * 700; }
  }
  // A/D: the angler swings the rod to that side and leads the fish that way; heavier fish move less.
  // Strain only builds while you crank into a run (scaled by weight below) and eases whenever you don't.
  let dT = 0;                                                  // tension change, % per second
  const pull = 0.09 / Math.max(1, F.lb / 2.5);
  if (rx) F.x += rx * pull * (F.run ? 0.5 : 1);
  if (F.run) {
    const against = rx === -F.dir;
    if (against) F.runT--;                                     // leading it the other way ends the run sooner
    dT += reeling ? 22 : -20;
    const k2 = (against ? 0.5 : 1) * style(F.sp).speed * F.tired;     // tired fish run slower
    F.d += 0.1 * k2; F.x += F.dir * 0.05 * k2;                 // runs take line slowly, mostly straight out (original)
  } else {
    dT += reeling ? -8 : -25;                                    // cranking a fish that isn't running doesn't strain the line
    if (ry > 0) dT += 3; else if (ry < 0) dT -= 4;
    F.x += Math.sin(S.frame * 0.02 + F.seed) * 0.04;           // wanders
    if (reeling) { F.d -= 0.07; F.x *= 0.997; }   // ~4 ft/s while cranking: fights take a while, as in the original
  }
  if (dT > 0) dT *= Math.max(0.1, Math.min(1.1, (F.lb - 1) / 7));    // small fish barely strain the line; 8 lb+ at full
  S.tension = Math.max(reeling ? 0 : -20, S.tension + dT / 60);   // reeling keeps the line tight (no slack)
  F.d = Math.min(MAXFT_() - 4, F.d); F.x = Math.max(-halfWidth(F.d), Math.min(halfWidth(F.d), F.x));
  // Line check (ROM style): while you crank and the fish is pulling (a run), a counter runs; every 48 frames
  // (0.8 s) it rolls — the line holds ~78% of the time for an 8 lb fish, almost always for small ones.
  // A failed check either snaps the line (lure lost; likelier the heavier the fish) or the fish shakes free.
  if (reeling && F.run) {
    if (++F.strainT >= 48) {
      F.strainT = 0;
      if (r() < 0.22 * Math.max(0.05, Math.min(1.1, (F.lb - 1) / 7))) {
        if (r() < Math.min(0.75, 0.25 + F.lb / 16)) { state.loseLure(LURES[state.lureIdx].id); return reset('THE LINE SNAPPED! FISH AND LURE ARE GONE.'); }
        return reset('IT SHOOK FREE. YOU KEPT THE LURE.');
      }
    }
  } else F.strainT = Math.max(0, (F.strainT || 0) - 2);
  S.tension = Math.round((F.strainT || 0) / 48 * 100);                 // the LINE bar shows the check coming
  if (S.tension < 0 && !input.down.A) { if (++F.slackT >= 480) return reset('SLACK LINE. IT THREW THE HOOK.'); } else F.slackT = 0;   // 8 s without reeling
  if (F.d <= 6 && performance.now() - F.start < minFightMs(F.max)) { F.d = 6; if (!F.surf) { F.surf = surfStart(F, 'head_shake', r() < 0.5 ? -1 : 1); if (F.surf) F.surf.until = performance.now() + 1200; } if (!S.msgT) say('IT\'S THRASHING AT THE BOAT!', 60); return; }
  if (F.d <= 6) { S.mode = 'landing'; sfx('splash_m'); loop('reel_load', 0); loop('drag', 0); if (F.pop && !online()) markCaught(state.tid, S.spot.id, F.pop.slot); land(F.fishId).then(res => go(window.screens.caught, { fish: F, res })).catch(() => reset('LOST IT AT THE BOAT.')); }
}

function anglerPose() {
  if (S.clip === 'cast') return poseAt('cast', ms());
  if (S.mode === 'aim') return S.power > 0 ? 'windup' : S.aim < -0.85 ? poseAt('hold_left', 0) : S.aim > 0.85 ? poseAt('hold_right', 0) : S.aim < -0.25 ? 'upper_left' : S.aim > 0.25 ? 'upper_right' : 'release';
  if (S.mode === 'fight' && S.F && !S.rodX) {                  // fighting: rod follows the fish unless you lead it
    const side = S.F.x < -4 ? -1 : S.F.x > 4 ? 1 : 0;
    if (!input.down.A && side) return side < 0 ? 'upper_left' : 'upper_right';
  }
  if (S.rodX < 0) return S.rodY > 0 ? 'upper_left' : poseAt('hold_left', 0);
  if (S.rodX > 0) return S.rodY > 0 ? 'upper_right' : poseAt('hold_right', 0);
  if ((S.mode === 'retrieve' || S.mode === 'fight') && input.down.A) return poseAt('reel', ms());
  return S.rodY > 0 ? 'release' : 'crank_high';
}

// Tension meter: full and green at 0 %, empties toward bright red as the hidden tension nears 100 % (snap).
// The white notch is the lure / fish distance from the boat. Slack (below 0 %) shows blue.
function tensionMeter(ft) {
  const x = W - 20, y = 40, h = 120, t = S.tension, slack = t < 0;
  ctx.fillStyle = '#000'; ctx.fillRect(x, y, 10, h);
  ctx.fillStyle = slack && (S.frame & 16) ? '#80c0ff' : '#4090e0'; ctx.fillRect(x - 1, y - 1, 12, 1); ctx.fillRect(x - 1, y + h, 12, 1);
  const v = Math.max(0, Math.min(1, 1 - t / 100)), f = Math.round(v * (h - 2)), c = Math.max(0, Math.min(1, t / 100));
  ctx.fillStyle = slack ? '#4080c0' : `rgb(${Math.round(64 + 191 * c)},${Math.round(224 * (1 - c))},${Math.round(48 * (1 - c))})`;
  ctx.fillRect(x + 2, y + h - 1 - f, 6, f);
  const n = Math.max(0, Math.min(1, ft / maxCast())); ctx.fillStyle = '#fff'; ctx.fillRect(x - 4, Math.round(y + h - 1 - n * (h - 2)), 4, 2);
  text('LINE', x - 8, y - 12, UI.cream);
  if (slack) text('SLACK', x - 12, y + h + 3, (S.frame & 16) ? '#80c0ff' : '#fff');
}

export const fishingScreen = {
  isGame: true,
  enter(arg = {}) {
    pause = pause || makePause(this, 'lake'); pause.open = false;
    if (arg.resume && S) { reset(); return; }
    S = newScene(arg); window.__S = S; window.__fieldToFt = fieldToFt;   // test hooks
    say(arg.spot.name.toUpperCase(), 120);
    const [key, fallback] = arg.sceneKey ? [arg.sceneKey, null] : sceneKeys(arg.spot), mine = S;
    loadScene(key, fallback).then(sc => { if (S === mine) { S.sc = sc; S.camX = baseX(); S.camY = base(); spawnPop(); } });
  },
  update() {
    if (!S.sc) return;
    S.frame++; if (S.msgT > 0) S.msgT--;
    // sound: ambience (+ rain), no motor; reel while reeling, the loaded reel and the drag in a fight
    loop('amb_wind', 1); loop('amb_rain', [3, 4].includes(state.weather) ? 1 : 0); loop('motor_idle', 0); loop('motor_run', 0);
    loop('reel', S.mode === 'retrieve' && (input.down.A || S.fast) ? 1 : 0, S.fast ? 1.8 : 1);
    const fighting = S.mode === 'fight' && S.F;
    loop('reel_load', fighting && input.down.A ? 1 : 0, fighting && S.F.run ? 0.8 : 1);
    loop('drag', fighting && S.F.run ? 0.9 : 0, fighting ? 0.85 + 0.3 * Math.min(1, style(S.F.sp).speed * S.F.tired) : 1);
    S.fx.step(); stepObjects(S.sc);
    if (S.frame % 14 === 0) {                               // glints on open water in view
      const px = S.camX + r() * VW, py = S.camY + r() * VU;
      if ((S.sc.surface ? S.sc.surface.at(px, py) : 0) === 0) { const q = fieldToFt(px, py); S.fx.add('glint', q.x, q.d); }
    }
    if ([3, 4, 6].includes(state.weather)) for (let i = 0; i < (state.weather === 6 ? 3 : 1); i++) if (r() < 0.5) {
      const px = S.camX + r() * VW, py = S.camY + r() * VU, q = fieldToFt(px, py); S.fx.add('rain', q.x, q.d);
    }
    if (S.mode === 'retrieve' && S.lure && S.lure.depth < 0.5) {
      const L = S.lure, moving = S.frame - (L.movedAt || -99) < 20;
      if (moving && S.frame % 6 === 0) S.fx.add(getImage('fx/lure_wake') ? 'lure_wake' : 'ripple', L.x, L.d, { row: L.row || 0 });
      else if (!moving && S.frame % 90 === 0) S.fx.add(getImage('fx/lure_idle') ? 'lure_idle' : 'ripple', L.x, L.d);
    }
    if (S.mode === 'retrieve' && S.lure && S.frame % 10 === 0) pokeAt(S.lure.x, S.lure.d, 1.5);
    if (S.fish && S.fish.att > 0 && S.frame % 12 === 0) pokeAt(S.fish.x, S.fish.d, 1);
    if (S.mode === 'fight' && S.F && S.F.run && S.frame % 8 === 0) { S.fx.add('trail', S.F.x, S.F.d); pokeAt(S.F.x, S.F.d, 3); }
    sendPresence('fishing');
    // the Ranger's first-time tips, by what is happening
    ({ aim: () => tip('fish_aim'), casting: () => tip('fish_casting'), nibble: () => tip('fish_nibble'), bite: () => tip('fish_bite'),
       retrieve: () => { tip('fish_retrieve'); if (S.frame - S.lastPulse > 0 && S.frame % 240 === 0) { tip('fish_work'); tip('fish_fast'); } },
       fight: () => { tip('fish_fight'); if (S.F && S.F.surf) tip('fish_surface'); } }[S.mode] || (() => {}))();
    maybeHint();
    if (S.mode !== 'fight' && S.mode !== 'landing' && pause.update()) return;
    const lure = LURES[state.lureIdx];
    S.rodX = input.down.left ? -1 : input.down.right ? 1 : 0;      // A / D
    S.rodY = input.down.down ? 1 : input.down.up ? -1 : 0;         // S = rod up, W = rod down
    if (S.mode === 'aim') {
      if (input.pressed.L && !input.down.A) {                       // Q: place / finish the X mark
        if (!S.marking) { S.marking = true; if (!S.mark) S.mark = { x: Math.sin(S.aim) * 60, d: Math.cos(S.aim) * 60 }; } else S.marking = false;
      }
      if (S.marking) {
        const M = S.mark;
        if (input.down.left) M.x -= 0.6; if (input.down.right) M.x += 0.6;
        if (input.down.up) M.d += 0.8; if (input.down.down) M.d -= 0.8;
        M.d = Math.max(12, Math.min(MAXFT_(), M.d)); M.x = Math.max(-halfWidth(M.d), Math.min(halfWidth(M.d), M.x));
      } else {
        if (input.down.left) S.aim = Math.max(-AIM(), S.aim - 0.02);
        if (input.down.right) S.aim = Math.min(AIM(), S.aim + 0.02);
        if (S.mark && (input.down.left || input.down.right)) S.mark = null;   // re-aiming by hand drops the mark
      }
      if (S.mark) { S.aim = Math.max(-AIM(), Math.min(AIM(), Math.atan2(S.mark.x, S.mark.d))); S.notch = Math.max(0, Math.min(1, (Math.hypot(S.mark.x, S.mark.d) - 12) / (maxCast() - 12))); }
      else S.notch = null;
      if (input.down.A) { S.marking = false; S.power += 0.012 * S.pdir; if (S.power >= 1) { S.power = 1; S.pdir = -1; } if (S.power <= 0.05 && S.pdir < 0) S.pdir = 1; }
      if (((input.released.A && S.power > 0) || input.pointer?.tap) && state.luresLeft(LURES[state.lureIdx].id) <= 0) { S.power = 0; say(`NO ${LURES[state.lureIdx].name} LEFT. ESC FOR TACKLE.`); }
      else if ((input.released.A && S.power > 0) || input.pointer?.tap) {
        if (input.pointer?.tap) { S.aim = Math.max(-AIM(), Math.min(AIM(), (input.pointer.x - W / 2) / 200)); S.power = Math.max(0.2, Math.min(1, (H - input.pointer.y) / H)); }
        S.mode = 'casting'; S.castPow = S.power; play('cast');
      }
    } else if (S.mode === 'casting') {
      if (ms() >= eventTime('cast', 'line_release') && !S.lure) {
        const dist = 12 + S.castPow * (maxCast() - 12);
        S.lure = { x: 0, d: 3, depth: 0, tx: Math.sin(S.aim) * dist, td: Math.cos(S.aim) * dist, t: 0, dur: LC() ? 60 + dist * 0.9 : 24 + dist * 0.35 };   // longcast: ~1.6 s at 37 ft, ~2.3 s at full length (ROM timing)
        S.lure.tx = Math.max(-halfWidth(S.lure.td), Math.min(halfWidth(S.lure.td), S.lure.tx));
      }
      if (S.lure) {
        const L = S.lure;
        if (S.rodX) { L.tx += S.rodX * (0.25 + 0.5 * L.t); L.tx = Math.max(-halfWidth(L.td), Math.min(halfWidth(L.td), L.tx)); }   // A/D curve the cast in flight
        L.t = Math.min(1, L.t + 1 / L.dur); L.x = L.tx * L.t; L.d = 3 + (L.td - 3) * L.t;
        if (ms() >= clipLength('cast')) S.clip = null;
        if (L.t >= 1) { S.clip = null; S.mode = 'landed'; S.power = 0; splash(); }
      }
    } else if (S.mode === 'retrieve') {
      const L = S.lure; let step = 0;
      // hold S and double-tap Space: fast reel straight back to the boat (no bites)
      if (input.pressed.A) { if (input.down.down && S.frame - S.lastReelTap < 18 && !S.fast) { S.fast = true; say('FAST REEL', 40); } S.lastReelTap = S.frame; }
      updateWork();
      if (S.fast) { step = 0.9; S.idle = 0; if (S.frame % 6 === 0) play('reel'); }
      else {
        if (input.pressed.A || input.pointer?.tap) { pulse(); step += 0.7; S.idle = 0; play('reel'); }
        else if (input.down.A && (S.frame - S.lastPulse) >= 20) pulse();
        if (input.down.A) {
          step += 0.075; L.depth += (lure.depth - L.depth) * 0.03;
          if (S.rodX && !L.onLand) { L.x = Math.max(-halfWidth(L.d), Math.min(halfWidth(L.d), L.x + S.rodX * 0.32)); L.vx = S.rodX; }   // A/D drag it sideways
        }
        // good work draws in nearby fish over time (not only on the splash)
        if (S.pop && !S.fish && !S.biting && !L.onLand && S.frame % 90 === 45 && S.rhythm + frogBonus() >= 15) {
          S.biting = true; popBite(L, (S.rhythm + frogBonus()) / 40).finally(() => { S.biting = false; });
        }
      }
      if (!input.down.A && !S.fast) {
        S.idle++;
        // stop reeling: every lure drifts back up to the surface (RISE, ft/s); topwater never goes under
        if (!L.onLand) L.depth = Math.max(0, L.depth - riseOf(lure) / 60);
      }
      if (lure.depth === 0) L.depth = 0;                           // frog, popper, stick, buzz: always on top
      if (L.onLand) { L.depth = 0; step *= 0.35; }                // dragged slowly over the bank
      if (step) { const m = Math.hypot(L.x, L.d) || 1; L.x -= L.x / m * step; L.d -= L.d / m * step; }
      if (L.onLand && [0, 3, 4, 7].includes(surfAt(L.x, L.d))) { say('IT DROPPED IN THE WATER.', 60); enterWater(); }
      if (L.d <= 4 || input.pressed.B) reset();
    } else if (S.mode === 'nibble') {
      // the lure stops while it mouths it; let go of reel and it may spit it (ROM: ~22% per release)
      if (input.released.A && r() < 0.22) { S.mode = 'retrieve'; if (S.fish) leaveFish(S.fish); say('IT SPIT IT OUT.', 60); }
      else if (--S.window <= 0) { S.mode = 'bite'; S.window = 60; S.hookHold = 0; say('BITE! HOOK IT (S)', 60); S.fx.add('strike', S.lure.x, S.lure.d); S.fx.add('ring', S.lure.x, S.lure.d); }
    } else if (S.mode === 'bite') {
      if (input.pressed.down || input.pointer?.tap) hookset();     // ROM: one second to set the hook
      if (S.mode === 'bite' && --S.window <= 0) { say('TOO LATE. IT LET GO.'); if (S.fish) leaveFish(S.fish); S.mode = 'retrieve'; }
    } else if (S.mode === 'fight') updateFight();
    updateFish(); updateDecoys(); updatePop();
    state.weather = weatherAt(state.tid, state.localHour());     // the seed can change the weather mid-day
    // camera: follow the lure / fish once it is past the panel
    const aimPt = S.mode === 'aim' ? { x: Math.sin(S.aim) * (40 + 70 * Math.max(S.power, 0.5)), d: Math.cos(S.aim) * (40 + 70 * Math.max(S.power, 0.5)) } : null;
    const T = S.mode === 'fight' && S.F ? S.F : S.lure || (S.mode === 'aim' && S.mark) || (!tall() && aimPt);   // wide fields: look where you aim
    const wantX = T ? Math.max(0, Math.min(Fw() - VW, sceneX(T.x, T.d) - VW / 2)) : baseX();
    const wantY = T ? Math.max(0, Math.min(base(), sceneY(T.d) - VU * 0.55)) : base();
    S.camX += (wantX - S.camX) * 0.15; S.camY += (wantY - S.camY) * 0.15;
  },
  draw() {
    if (!S.sc) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); return; }
    const b = base(), wind = WIND[state.weather] ?? 0.3;
    // upper view (follows the action) and player panel (fixed, scene bottom) — both animated
    ctx.save(); ctx.scale(Z, Z); ctx.imageSmoothingEnabled = Z < 1; ctx.imageSmoothingQuality = 'high';   // scene at zoom Z
    drawRows(S.sc, S.camX, S.camY, 0, VU, S.frame, wind, VW, 'under');      // water + bottom shadows; pads come after the fish
    drawRows(S.sc, baseX(), b + VU, VU, VPANEL, S.frame, wind, VW);
    S.fx.draw((x, d) => toScreen(x, d));
    // fish
    beginUw();                                                                // fish near the surface wait for the water layer
    const f = S.fish;
    for (const f of [...(S.decoys || []), ...(S.pop || [])]) {
      const p = toScreen(f.x, f.d); if (!p.vis) continue;
      const ang = headingOf(f);
      const turn = f.prevAng == null ? 0 : Math.atan2(Math.sin(ang - f.prevAng), Math.cos(ang - f.prevAng)); f.prevAng = ang; f.turn = (f.turn || 0) * 0.85 + turn;
      if (!(--f.poseT > 0)) {
        if (Math.abs(f.turn) > 0.3) { f.pose = Math.abs(f.turn) > 0.6 ? POSE.HOOK : POSE.CURVE; f.side = Math.sign(f.turn); f.poseT = 8; }   // bends into its turns
        else { f.pose = Math.hypot(f.vx, f.vd) > 0.05 ? (f.flee ? POSE.STRAIGHT : POSE.SLIGHT) : POSE.STRAIGHT; f.side = -(f.side || 1); f.poseT = f.flee ? 8 : 14; }
        f.water = waterAt(p.x, p.y);
      }
      const fa = (f.att || f.follow ? 1 : 0.8) * shadeMul(p) * (f.flee ? Math.max(0, 1 - f.flee / 90) : 1);
      if (uwReady(SPECIES[f.sp].id) && drawUwFish(f, f.lb, p.x, p.y, ang, streakLen(f.lb, persp(f.d)), f.depth, f.water, f.turn, fa)) continue;   // sprite fish
      const st = streak(f.pose, f.side, ang, streakLen(f.lb, persp(f.d)), 'deep', f.sp, f.water, girthFor(f.lb));
      ctx.save(); ctx.globalAlpha = FADE[f.att || f.follow ? 1 : 0] * shadeMul(p) * (f.flee ? Math.max(0, 1 - f.flee / 90) : 1);
      ctx.drawImage(st.c, Math.round(p.x - st.hx), Math.round(p.y - st.hy)); ctx.restore();
    }
    // fish: pale see-through streak in 4 snapped poses (look taken from the original, our drawing)
    if (f && S.enc) {
      const p = toScreen(f.x, f.d);
      if (p.vis) {
        const ang = headingOf(f);                                                  // head-up = 0, clockwise; held when nearly still
        if (ROMSHADOW) { const sil = silhouette(S.enc.sp, S.enc.lb, ang, persp(f.d)); ctx.drawImage(sil, Math.round(p.x - sil.width / 2), Math.round(p.y - sil.height / 2)); }
        else {
          const turn = f.prevAng == null ? 0 : Math.atan2(Math.sin(ang - f.prevAng), Math.cos(ang - f.prevAng));
          f.prevAng = ang; f.turn = (f.turn || 0) * 0.85 + turn;
          if (!(--f.poseT > 0)) {
            const moving = Math.hypot(f.vx, f.vd) > 0.05;
            if (Math.abs(f.turn) > 0.35) { f.pose = POSE.HOOK; f.side = Math.sign(f.turn); f.poseT = 10; }
            else { f.pose = moving ? (f.att > 1 ? POSE.CURVE : POSE.SLIGHT) : POSE.STRAIGHT; f.side = -(f.side || 1); f.poseT = moving ? 14 + (f.att > 1 ? -6 : 0) : 30; }
          }
          if (f.poseT % 10 === 0 || !f.water) f.water = waterAt(p.x, p.y);
          if (!(uwReady(SPECIES[S.enc.sp].id) && drawUwFish(f, S.enc.lb, p.x, p.y, ang, streakLen(S.enc.lb, persp(f.d)), f.depth, f.water, f.turn, shadeMul(p)))) {
          const st = streak(f.pose, f.side, ang, streakLen(S.enc.lb, persp(f.d)), 'deep', S.enc.sp, f.water, girthFor(S.enc.lb));
          ctx.save(); ctx.globalAlpha = fadeStep(f) * shadeMul(p);
          ctx.drawImage(st.c, Math.round(p.x - st.hx), Math.round(p.y - st.hy)); ctx.restore(); }
        }
      }
    }
    // fight fish
    let end = null;
    if (S.mode === 'fight' && S.F) {
      const F = S.F, p = toScreen(F.x, F.d), s = persp(F.d);
      if (p.vis) {
        if (F.surf) { /* at the surface: drawn above the pads, after the scene objects */ }
        else if (ROMSHADOW) {
          const sil = silhouette(F.sp, F.lb, F.run ? Math.atan2(F.dir * k(F.d), 1) : Math.atan2(-F.x, -F.d), s);
          ctx.drawImage(sil, Math.round(p.x - sil.width / 2), Math.round(p.y - sil.height / 2));
        } else {
          // snap to a new pose + angle every few frames: running = straight away, otherwise thrash (J / curl / curve)
          if (!(F.poseT > 0)) {
            const home = Math.atan2(-F.x, -F.d) + Math.PI;              // head pointing away from the boat
            if (F.run) { F.pose = r() < 0.7 ? POSE.STRAIGHT : POSE.CURVE; F.ang = Math.atan2(F.dir * k(F.d), 1) + (r() - 0.5) * 0.4; F.poseT = 10 + Math.floor(r() * 12); }
            else { F.pose = [POSE.HOOK, POSE.CURL, POSE.CURVE, POSE.HOOK][Math.floor(r() * 4)]; F.ang = input.down.A && S.tension >= 0 ? home + Math.PI + (r() - 0.5) * 0.9 : home + (r() - 0.5) * 3; /* being cranked: dragged in head first */ F.poseT = Math.round((6 + Math.floor(r() * 10)) / (F.tired || 1)); }   // tired = slower thrash
            F.side = r() < 0.5 ? -1 : 1; F.water = waterAt(p.x, p.y);
          }
          F.poseT--;
          if (uwReady(SPECIES[F.sp].id)) {                               // sprite fish: turn smoothly toward the thrash heading, kick faster
            // as in the original: a steady heading with a little wobble — away (and to the side) on a run,
            // otherwise nose toward the boat, being led in
            const toBoat = Math.atan2(-F.x * k(F.d), -F.d), want = (F.run ? toBoat + Math.PI + F.dir * 0.5 : toBoat) + Math.sin(S.frame * 0.15 + F.seed) * 0.25;
            const dA = Math.atan2(Math.sin(want - (F.angS ?? want)), Math.cos(want - (F.angS ?? want)));
            F.angS = (F.angS ?? want) + Math.max(-0.07, Math.min(0.07, dA)); F.uwRate = 0.5; F.uwFixed = true;
            drawUwFish(F, F.lb, p.x, p.y, F.angS, streakLen(F.lb, s), 3, F.water, dA, shadeMul(p));   // fought fish: just under the surface layer
          } else {
          const st = streak(F.pose, F.side, F.ang, streakLen(F.lb, s), 'hooked', F.sp, F.water, girthFor(F.lb));
          ctx.save(); ctx.globalAlpha = FADE[2] * shadeMul(p); ctx.drawImage(st.c, Math.round(p.x - st.hx), Math.round(p.y - st.hy)); ctx.restore(); }
        }
        // bubble puff at the head (where the hook is) — the only sign of the connection, no line drawn
        if (F.surf) { /* splash carries it */ }
        else if (getImage('fx/bubbles')) { const b = tintedFx(getImage('fx/bubbles')), fr = (S.frame >> 3) & 3; ctx.drawImage(b, fr * 128 + 48, 48, 32, 32, Math.round(p.x - 16), Math.round(p.y - 16), 32, 32); }
        else { ctx.fillStyle = '#a8f0f0'; for (let i = 0; i < 5; i++) if (r() < 0.6) ctx.fillRect(Math.round(p.x + (r() - 0.5) * 7), Math.round(p.y + (r() - 0.5) * 6), 1, 1); }
      }
    }
    // pads, flowers, stumps (+ ripple plane on deepwater scenes) go over fish shadows. A sunk lure is drawn
    // before them (it can pass under pads); a lure on top or in the air after.
    const lureNow = !(S.mode === 'fight' && S.F) && S.lure, sunk = lureNow && S.mode !== 'casting' && (S.lure.depth || 0) >= 0.5;
    const drawLureNow = () => {
      const L = S.lure, lift = S.mode === 'casting' ? Math.sin(L.t * Math.PI) * (18 + L.td * 0.5) : 0;
      const end = toScreen(L.x, L.d, lift);
      const crank = LURES[state.lureIdx].id === 'crank' && _img('fx/crankbait');
      // F: mid-flight the lure is nearer the camera → drawn bigger (up to 2.5× at the top of the arc), whole-pixel steps
      const big = 1.75 * (S.mode === 'casting' ? 1 + Math.round(Math.sin(L.t * Math.PI) * 3) / 2 : 1);   // drawn large enough to read, like the original
      // heading from screen movement; water sampled every 10 frames under the lure
      const gnd = { x: sceneX(L.x, L.d), y: sceneY(L.d) };    // heading from travel in scene space (no arc lift, no camera)
      // slow reels move < 1 px a frame, so measure from an anchor and re-anchor every 1.5 px
      if (L.sx == null) { L.sx = gnd.x; L.sy = gnd.y; }
      if (Math.hypot(gnd.x - L.sx, gnd.y - L.sy) > 1.5) { L.row = rowFor(gnd.x - L.sx, gnd.y - L.sy); L.movedAt = S.frame; L.sx = gnd.x; L.sy = gnd.y; }
      if (S.mode !== 'casting' && (S.frame % 10 === 0 || !L.water)) L.water = waterAt(end.x, end.y);
      const moving = S.frame - (L.movedAt || -99) < 20, id = LURES[state.lureIdx].id;
      if (end.vis && LURE_ART[id] && drawLure(id, end.x, end.y, L.row || 0, moving || S.mode === 'casting', { depthFt: L.depth || 0, water: L.water, scale: big, air: S.mode === 'casting', bed: S.sc.depthAt ? S.sc.depthAt(end.x + S.camX, end.y + S.camY) : 1 })) { /* drawn */ }
      else if (end.vis) { ctx.save(); ctx.translate(Math.round(end.x), Math.round(end.y)); ctx.scale(big, big);
        if (crank) { ctx.rotate(Math.atan2(L.x, L.d)); ctx.drawImage(crank, -4, -8); }
        else art(`lures/${LURES[state.lureIdx].id}_s`, -4, -4, (x, y) => { ctx.fillStyle = state.color ? '#c0a060' : '#ff4040'; ctx.fillRect(x + 2, y + 2, 4, 4); });
        ctx.restore(); }
    };
    if (sunk) drawLureNow();
    waterLayer(wind);                                                         // green water over everything underwater
    flushTopUw();                                                             // fish in the top 2 ft: above it, clearer
    surfaceLines(wind);                                                       // the water's ripple lines over the fish
    drawObjects(S.sc, S.camX, S.camY, 0, VU, S.frame, wind, VW, 'over');
    // fish breaking the surface: above water and pads, under overhanging cover (fg)
    if (S.mode === 'fight' && S.F && S.F.surf) {
      const F = S.F, s = F.surf, fr = surfaceFrame(s, s.until);
      if (fr < 0) {                                             // clip over: back underwater where it landed
        if (s.clip === 'jump') F.x += reentryPx(s, s.scale || 1) / k(F.d);
        F.surf = null; F.poseT = 0;
        if (s.clip === 'jump' && s.frames > 10 && !s.okAny) { state.loseLure(LURES[state.lureIdx].id); reset('IT JUMPED AND SNAPPED THE LINE!'); }
        else if (s.clip === 'head_shake' && s.frames > 10 && !s.okAny && r() < 0.22 * Math.max(0.05, Math.min(1.1, (F.lb - 1) / 7))) reset('IT SHOOK FREE. YOU KEPT THE LURE.');   // shake with the rod wrong: one line check, can only shake free
      } else {
        const p = toScreen(F.x, F.d);
        if (!s.scale) s.scale = Math.max(0.75, Math.min(1.5, Math.round(streakLen(F.lb, persp(F.d)) / profileLen(s.id) * 4) / 4));
        if (p.vis) drawSurface(s, fr, p.x, p.y, s.scale, waterAt(p.x, p.y), S.sc.depthAt ? S.sc.depthAt(p.x + S.camX, p.y + S.camY) : 1);
      }
    }
    if (lureNow && !sunk) drawLureNow();
    // foreground overlay (branches, near reeds) sits in front of lure / fish
    if (S.sc.fg) { drawFg(S.sc, S.camX, S.camY, 0, VU, VW); drawFg(S.sc, baseX(), b + VU, VU, VPANEL, VW); }
    // split line: drawn once the action has left the player panel
    if (split()) { ctx.fillStyle = '#000'; ctx.fillRect(0, VU - 1, VW, 3); }
    ctx.restore();
    // angler at 2× in the panel (rod under torso, head on top)
    ctx.save(); ctx.scale(2, 2);
    drawRear(state.profile.look, anglerPose(), W / 4, (H + 26) / 2, null, S.mode === 'fight' ? Math.max(0, S.tension) / 50 : 0);
    ctx.restore();
    // no fishing line drawn (as in the original): rod + tension meter carry the fight
    // aim + power
    if (S.mode === 'aim' && !snapping) {
      const ax = W / 2 + Math.sin(S.aim) * 80, ay = U - 10 - Math.cos(S.aim) * 50;
      ctx.strokeStyle = '#f0d060'; ctx.beginPath(); ctx.moveTo(W / 2, U + 6); ctx.lineTo(ax, ay); ctx.stroke();
      ctx.fillStyle = '#f0d060'; ctx.fillRect(ax - 2, ay - 2, 5, 5);
      panel(5, U + 5, 24, 76); ctx.fillStyle = '#081012'; ctx.fillRect(10, U + 10, 14, 66);
      ctx.fillStyle = S.power > 0.85 ? '#ff4040' : '#40e060'; ctx.fillRect(11, U + 75 - S.power * 64, 12, S.power * 64);
      if (S.notch != null) { ctx.fillStyle = '#ff2020'; ctx.fillRect(8, Math.round(U + 75 - S.notch * 64), 18, 2); }   // let go here for the X
      chip('PWR', 3, U - 14);
    }
    if (S.mode === 'aim' && S.mark) {                          // the X
      const p = toScreen(S.mark.x, S.mark.d);
      if (p.vis) { ctx.fillStyle = (S.marking && (S.frame & 16)) ? '#ffffff' : '#ff2020';
        for (let i = -3; i <= 3; i++) { ctx.fillRect(Math.round(p.x) + i, Math.round(p.y) + i, 1, 1); ctx.fillRect(Math.round(p.x) + i, Math.round(p.y) - i, 1, 1); } }
    }
    // HUD
    skyOverlay(W, U, state.weather);
    if (snapping) return;
    topHud(S.tempF);
    drawFeed(6, 34, W - 40, U - 36);
    const L = S.lure, ft = S.mode === 'fight' && S.F ? Math.hypot(S.F.x, S.F.d) : L ? Math.hypot(L.x, L.d) : 0;
    if (S.mode !== 'aim') {
      panel(2, H - 36, 92, 34);                                  // aligned rows: label left, value right
      const rows = [['LINE', `${ft.toFixed(1)}FT`], ['DEPTH', `${(L ? L.depth : 0).toFixed(1)}FT`]];
      rows.forEach(([k, v], i) => { const y = H - 29 + i * 12; text(k, 9, y, UI.dim); text(v, 87 - textWidth(v), y, UI.hi); });
    }
    box(W - 74, H - 46, 72, 44);
    { const id = LURES[state.lureIdx].id, [ox, oy] = lureCentre(id, 2);
      ctx.save(); ctx.beginPath(); ctx.rect(W - 71, H - 43, 66, 26); ctx.clip();
      if (!drawLure(id, Math.round(W - 42 - ox * 2), Math.round(H - 30 - oy * 2), 2, false, { air: true, scale: 2 })) { ctx.fillStyle = '#f04040'; ctx.fillRect(W - 54, H - 34, 32, 10); }
      ctx.restore(); }
    ctext(LURES[state.lureIdx].name.slice(0, 11), W - 38, H - 14, UI.cream);
    { const n = state.luresLeft(LURES[state.lureIdx].id); text(`X${n}`, W - 22, H - 41, n ? UI.hi : '#ff4040'); }
    if (['retrieve', 'nibble', 'bite', 'fight', 'landing'].includes(S.mode)) tensionMeter(ft);
    if (S.mode === 'bite') title('HOOK IT! PRESS S!', W / 2, 56, (S.frame & 8) ? '#ff4040' : UI.hi, 22);
    if (S.msgT > 0 && S.msg) chip(S.msg, W / 2, 40, UI.hi, 'c');
    if (!snapping) drawRanger(40, 42, W - 80, 'fish');
    pause.draw();
  },
};
