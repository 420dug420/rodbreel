// Fishing close-up: each POI has its own tall, angled scene (assets/scenes/<spot_id>.png, 384 wide, far = top).
// The angler stands in a bottom panel. When the lure leaves the panel, a black line splits the screen and the
// upper view scrolls up the scene to follow the lure (then the fish). Cast distance = cast power.
// Fish logic (ROM handoff 4): wander on 8 headings → lure in the fish's box → straight chase → mouth contact → 1 s hookset → stamina-limited runs.
import { ctx, text, ctext, box, input, go, art, getImage, hasArt, panel, title, UI, snapping, textWidth } from '../engine.js';
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { LURES, SPOTS } from '../shared/tackle.js';
import { spotType } from '../shared/lakes.js';
import { minFightMs, hashStr, SPECIES, RULES } from '../shared/rules.js';
import { interest } from '../shared/bite.js';
import { strainStep, startRun, RUN, STRAIN_FRAMES, SLACK_FRAMES, lineMeter } from '../shared/fight.js';
import { cast, land, sendPresence, online, spotFish, hookFish, setGone, escape } from '../net/net.js';
import { variantFor, markCaught, weatherAt, WEATHER_BITE } from '../shared/population.js';
import { activity } from '../shared/bite.js';
import { rng } from '../shared/rules.js';
import { drawRear, poseAt, clipLength, eventTime, angler8Ready, drawAngler8, holdFor } from '../players.js';
import { topHud, meter, skyOverlay, chip, speech } from './hud.js';
import { drawFeed } from '../chat.js';
import { makePause } from './pause.js';
import { loadScene, drawRows, drawObjects, drawFg, poke, stepObjects, shadeAt } from '../scene.js';
import { SCENE_POOLS } from '../shared/scene_pools.js';
import { SCENE_POOLS_GEN } from '../shared/scene_pools_gen.js';
import { fxList } from '../fx.js';
// 3 hard fade steps (SNES colour-math feel): faint = deep / cruising, half = closing on the lure, solid = hooked
const FADE = [0.55, 0.75, 0.95];
const fadeStep = f => FADE[f.kind === 3 || f.depth < 3 ? 1 : 0];
import { drawLure, rowFor, LURE_ART, lureCentre } from '../lurewater.js';
import { drawUwFish, uwReady, buildFor, beginUw, flushTopUw } from '../uwfish.js';
import { tip, maybeHint, drawRanger } from '../tutorial.js';
import { sfx, loop, loons } from '../sound.js';
import { startSurface, surfaceFrame, drawSurface, reentryPx, profileLen, surfaceReady } from '../surfacefish.js';
import { silhouette, streak, streakLen, girthFor, POSE, tintedFx } from '../shadows.js';
// B: fish under a shade layer (dock / stump shadows: static objects named */shadow) draw darker and fainter
function shadeMul(p) {
  if (!S.sc) return 1;
  const x = p.x + S.camX, y = p.y + S.camY, rom = ROMFISH;          // ROM fish: depth is in their colour already, so they stay mostly solid
  const deep = S.sc.depthAt ? (rom ? 0.85 + 0.15 * S.sc.depthAt(x, y) : 0.55 + 0.45 * S.sc.depthAt(x, y)) : 1;   // deep water hides fish more
  return (1 - (rom ? 0.4 : 0.65) * shadeAt(S.sc, x, y)) * deep;
}
// water colour under a screen point (sampled from what is already drawn this frame)
function waterAt(x, y) { if (S && S.sc && S.sc.waterAt) return S.sc.waterAt(x + S.camX, y + S.camY); try { const d = ctx.getImageData(Math.max(0, Math.round(x) - 1), Math.max(0, Math.round(y) - 1), 3, 3).data; const m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) m[j] += d[i + j] / 9; return m.map(Math.round); } catch { return [32, 56, 32]; } }
const ROMSHADOW = typeof location !== 'undefined' && new URLSearchParams(location.search).has('romshadow');
import { getImage as _img } from '../engine.js';   // crankbait sprite
import { DEPTHFX, drawDeep, drawMid, drawSky, drawNear, drawCanopyShade, bottomOffset, sinkShift, CANOPY_ASSETS } from '../depthfx.js';
import { loadImages } from '../engine.js';
import { DEPTH2, drawStack, layerShift, fishShadow, lureShadow, ZBED, ZFISH } from '../depthfx2.js';
import { setShadowHook } from '../uwfish.js';
import { RIPPLES, drop as rdropPx, rippleFrame } from '../ripplesim.js';
import { fx, drawLine, drawClouds, drawMist, gradeFX, xrayLight } from '../experimental.js';
import { stormFlash } from './hud.js';
import { makeWildlife, stepWildlife, drawWildlife } from '../wildlife.js';
import { makeSchools, stepSchools, drawSchools } from '../baitfish.js';
import { ROMFISH, drawRomFish, romSurfReady, startRomSurface, drawRomSurface, romSurfDone } from '../romfish.js';
import { setPadShadows } from '../scene.js';
const WQ = typeof location !== 'undefined' && /test\.html|[?&]dev/.test(location.href) ? new URLSearchParams(location.search).get('weather') : null;   // test page: ?weather=0-7 forces it

const W = CONFIG.W, H = CONFIG.H;
const PANEL = 86, U = H - PANEL;            // player panel height; upper view height
// Scene zoom: the water is drawn at Z (0.75 = see a third more of the field). The scene works in a virtual
// screen VW x VH; the HUD stays at the real screen size. ?zoom=1 / 0.75 / 0.5 to compare.
const ZQ = typeof location !== 'undefined' ? parseFloat(new URLSearchParams(location.search).get('zoom')) : NaN;
const Z = ZQ > 0 && ZQ <= 1.5 ? ZQ : 1.5;            // ROM scale (a big bass ~1/4 of the screen); ?zoom=0.75 for the old wide view
const VW = W / Z, VH = H / Z, VU = U / Z, VPANEL = PANEL / Z;
const MAXFT_OLD = 130;                       // strip / tall scenes: depth in ft (bottom edge → 130)
// Longcast fields (1920×1536, flat, boat anchor from cast-layout.json): a fixed px-per-ft. ROM timing check in the
// art brief: a ~37 ft cast moved the background ~569 px → about 15 px per ft. The far edge sits ~94 ft out.
const PXFT = 15;
// One shared fight for every fish (ROM): surface moments are looks only. Odds of each at a run / between runs.
const SURF = { jump: 0.35, shake: 0.4, roll: 0.2 };
const LC = () => !!(S && S.sc && S.sc.anchor);
const MAXFT_ = () => LC() ? S.sc.anchor[1] / PXFT : MAXFT_OLD;
const DEPTH = [6, 14, 26];                  // bottom (ft) by water layer
const r = Math.random;
let S, pause;

// ---- scene choice: own art per POI, else a placeholder by habitat ----
function sceneKeys(spot) {
  const green = ['pads', 'marsh'].includes(spot.habitat), n = hashStr(spot.id) % 3;
  const pool = SCENE_POOLS[spot.id] || SCENE_POOLS_GEN[spot.id];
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
const ky = () => LC() ? PXFT : (Sh() - 70) / MAXFT_OLD;          // screen px per ft of distance (headings need both axes in px)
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
// longcast fields: the farthest cast lands half a view below the top of the art, so the camera (which can't scroll
// past the top) still keeps the lure in the middle of the view instead of under the HUD
const maxCast = () => LC() ? (S.sc.anchor[1] - VU * 0.5) / PXFT : (Sh() - 34 + 12) * MAXFT_OLD / (Sh() - 70);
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
    lure: null, fish: null, enc: null, rhythm: 0, rh: null, fast: false, lastReelTap: -99, biting: false, lastPulse: 0, idle: 0, window: 0, F: null,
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
// Rhythm (ROM, literal): four counters count the frames each input is held: reel, sideways (A/D), rod up (S),
// rod down (W). On any release every counter must be within the lure's limit (tackle.js rhythm[], 0 = no limit):
// pass = streak +1 and rhythm +1 (max 40), fail = streak 0 and rhythm -1; then the counters reset. No release for
// 128 frames resets the streak; every 30-80 frames without a release rhythm drops 1. A streak past the lure's
// "need" resets rhythm to 0 (ROM flag; what follows is not decoded). Hidden from the player.
function updateRhythm() {
  const lure = LURES[state.lureIdx], R = S.rh || (S.rh = { c: [0, 0, 0, 0], prev: [false, false, false, false], streak: 0, quiet: 0, dec: 0, decAt: 30 + r() * 50 });
  if (S.fast) { S.rhythm = 0; R.streak = 0; return; }
  const held = [!!input.down.A, !!(input.down.left || input.down.right), !!input.down.down, !!input.down.up];
  let released = false;
  for (let i = 0; i < 4; i++) { if (held[i]) R.c[i]++; else if (R.prev[i]) released = true; R.prev[i] = held[i]; }
  if (released) {
    if (R.c.every((n, i) => !lure.rhythm[i] || n <= lure.rhythm[i])) {
      if (++R.streak > lure.need) { R.streak = 0; S.rhythm = 0; } else S.rhythm = Math.min(40, S.rhythm + 1);
    } else { R.streak = 0; S.rhythm = Math.max(0, S.rhythm - 1); }
    R.c = [0, 0, 0, 0]; R.quiet = 0; R.dec = 0;
  } else {
    if (++R.quiet >= 128) R.streak = 0;
    if (++R.dec >= R.decAt) { S.rhythm = Math.max(0, S.rhythm - 1); R.dec = 0; R.decAt = 30 + r() * 50; }
  }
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
// The strip behind the angler shows the field right at the boat, which the art paints as bright shallows; out where the
// camera looks it is darker and bluer. Measure both sides of the split (the last rows of the water view, the first rows
// of the panel), and pull the panel's colour toward the view's with a multiply, eased over ~1 s so it never pops.
function matchPanel() {
  const z = Z, y0 = Math.round(VU * z), w = Math.round(VW * z), hh = Math.round(6 * z);
  let up, lo;
  try { up = ctx.getImageData(0, y0 - hh, w, hh).data; lo = ctx.getImageData(0, y0 + 1, w, Math.round(VPANEL * z) - 2).data; } catch (e) { return; }
  const avg = d => { let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 16) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return [r / n, g / n, b / n]; };
  const a = avg(up), c = avg(lo), want = a.map((v, i) => Math.max(0.35, Math.min(1, (v + 4) / (c[i] + 4))));
  S.panelTint = S.panelTint ? S.panelTint.map((v, i) => v + (want[i] - v) * 0.06) : want;
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = `rgb(${S.panelTint.map(v => Math.round(v * 255)).join(',')})`; ctx.fillRect(0, VU, VW, VPANEL); ctx.restore();
}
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
// lure depth (ROM, five classes in tackle.js depthClass). ft per frame.
//  top: always on the surface. dive: dives toward its depth while reeled (weak minnow / strong crank), floats up idle.
//  hold: sinks idle, holds while reeled, reel + rod down (W) lets it sink again. rise: sinks idle, rises while reeled.
//  jig: sinks idle, rises slowly while reeled, reel + W hops it up.
function depthStep(lure, d, reeling, rodDown) {
  const sink = (lure.sink || 1) / 60, bottom = S.bottom || 20;
  switch (lure.depthClass) {
    case 'top': return 0;
    case 'dive': return reeling ? Math.min(bottom, d + (lure.depth - d) * (lure.id === 'crank' ? 0.05 : 0.025)) : Math.max(0, d - (lure.id === 'crank' ? 3 : 2.5) / 60);   // floats up fast, never below the bottom
    case 'hold': return reeling ? (rodDown ? Math.min(bottom, d + sink) : d) : Math.min(bottom, d + sink);
    case 'rise': return reeling ? Math.max(0, d - 1 / 60) : Math.min(bottom, d + sink);
    case 'jig': return reeling ? Math.max(0, d - (rodDown ? 4 : 0.5) / 60) : Math.min(bottom, d + sink);
  }
  return d;
}
function ripple(x, d, size = 1) { S.fx.add(size > 1.2 ? 'landing' : 'ripple', x, d); rdrop(x, d, size > 1.2 ? 3.5 : 2, size > 1.2 ? 3 : 1.4); }
// experimental ripple sim: a pulse at a lake point (ft)
function rdrop(x, d, r, s) { if (!RIPPLES || !S.sc || ![3, 4, 6].includes(state.weather)) return; const p = toScreen(x, d); rdropPx(p.x * Z, p.y * Z, r, s); }
const pokeAt = (x, d, str) => S.sc && poke(S.sc, sceneX(x, d), sceneY(d), str);

// the only message while fishing: the Ranger, mad, at the bottom when a fish is lost
const LOST = { snap: ['LINE SNAPPED!', 1], off: ['FISH GOT OFF!', 2] };
function reset(lost) {
  if (LOST[lost]) S.ranger = { text: LOST[lost][0], emote: LOST[lost][1], until: performance.now() + 2800 };
  if (LOST[lost] && S.mode === 'fight' && S.F) gotAway(S.F, lost, state.lureIdx, state.color);
  if (S.fish && S.fish.slot != null) backToPop(S.fish);                             // missed / reeled away: it swims off
  if (S.F && S.F.pop && S.mode !== 'landing') backToPop({ ...S.F.pop, x: S.F.x, d: S.F.d });   // got off the hook
  Object.assign(S, { mode: 'aim', lure: null, fish: null, claim: null, enc: null, F: null, tension: 0, marking: false, mark: null, notch: null, hookHold: 0, rhythm: 0, rh: null, fast: false, biting: false, clip: null, power: 0 }); }

// a hooked fish broke off: tell the server (a snap leaves the lure in its mouth; the monster grows), then the fish
// swimming at the spot carries its new weight and lures
async function gotAway(F, how, lureIdx, color) {
  const mine = S, slot = F.pop ? F.pop.slot : null;
  const res = await escape(F.fishId, how, lureIdx, color); if (!res || S !== mine) return;
  const o = slot != null && (S.pop || []).find(x => x.slot === slot);
  if (o) { o.lures = res.lures || o.lures; if (res.monster) { o.lb = res.lb; o.title = res.title; o.stamina = Math.round(res.lb * 5 * ((o.type || 0) < 2 ? 1.25 : 0.8)); } }
  if (res.monster) S.ranger = { text: res.grew ? `THE MONSTER GOT AWAY... AND IT'S GROWING. ${res.lb.toFixed(1)} LB NOW!` : 'THE MONSTER GOT AWAY AGAIN!', emote: 1, until: performance.now() + 4200 };
  else if (how === 'snap') S.ranger = { text: 'LINE SNAPPED! IT SWAM OFF WITH YOUR LURE.', emote: 1, until: performance.now() + 3600 };
}
// a lure left in a fish's mouth (the newest one), hanging from the lip
function mouthLure(f, x, y, ang, depth) {
  const l = f.lures && f.lures[f.lures.length - 1], id = l && LURES[l.lure] && LURES[l.lure].id; if (!id || !LURE_ART[id]) return;
  const lr = rowFor(Math.sin(ang), -Math.cos(ang)), sc = Z >= 1.25 ? 1 : 1.75, lh = (lureCentre(id, lr).len || 16) * sc * 0.4;
  drawLure(id, x + Math.sin(ang) * lh, y - Math.cos(ang) * lh, lr, false, { centred: true, depthFt: depth, water: f.water, scale: sc });
}

async function splash() {
  const L = S.lure, surf = surfAt(L.x, L.d);
  S.mode = 'retrieve'; S.lastPulse = S.frame;
  if (![0, 3, 4, 7].includes(surf)) { L.onLand = true; L.depth = 0; return; }
  enterWater();
}
// lure reaches water (straight from the cast, or dragged off the bank): entry ring, then the server rolls the encounter
async function enterWater() {
  const L = S.lure; L.onLand = false; sfx('splash_s', { vol: 0.8 });
  if (getImage('fx/lure_entry')) S.fx.add('lure_entry', L.x, L.d); else ripple(L.x, L.d, 1.4);
  pokeAt(L.x, L.d, 6);
  spookAt(L);                                                    // a lure landing on a fish scares it off
  if (S.pop) return;                                              // the day's fish notice it themselves (updatePop)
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
  } catch (e) { /* no message: the cast just finds nothing */ }
}

// ---- ROM fish (Bassin's handoff 4) ------------------------------------------------------------------------------
// Every fish at the spot is real. Idle: straight lines on 8 headings inside its home rectangle, a new random inward
// heading only when it reaches an edge. Notices the lure when it is inside the fish's box (size by size class;
// 75% of ROM by default, up to 125% with the right lure worked the right way). Chases straight at it; touching it
// = on the lure (1 s to set the hook). The lure leaving its box = it gives up and swims off.
const BOX_FT = [6, 6, 5, 5, 4, 10, 3, 3];          // ROM C0 C0 A0 A0 80 140 60 (/32: halved from /16); size 7 not in the ROM table: as 6
const CHASE_FTS = [4, 6, 8, 10];                    // ft/s by type (ROM 16/24/32/40)
const WANDER = 0.35;                                 // idle speed vs chase speed
const HOME_W = 15, HOME_D = 10, BIG_W = 30;          // home rectangle (ft); big fish roam wider side to side
const MOUTH = 1.5;                                   // ft: lure this close to the head = on the lure
const NEAR_BOAT = 16;                                // ft: no chasing a lure this close to the boat
const sz = f => f.size ?? (f.lb >= 8 ? 6 : f.lb >= 5 ? 4 : f.lb >= 2.5 ? 2 : 0);
const H8 = i => (((i % 8) + 8) % 8) * Math.PI / 4;    // 0 = straight out from the boat, clockwise
const toH8 = a => ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
function boxMul() {                                  // 0.75 … 1.25: right lure for the spot + right work
  const lure = LURES[state.lureIdx];
  const fit = Math.max(0, Math.min(1, ((lure.spot[SPOTS[S.st]?.id] || 0) + (lure.species.largemouth_bass || 0)) / 70));
  const work = Math.max(0, Math.min(1, (S.rhythm + frogBonus()) / 40));
  return 0.75 + 0.5 * (fit * 0.5 + work * 0.5);
}
function swim(f, ang, speed, rate = 0.14) {          // quick smooth turn to the heading, speed eases
  if (f.h == null) f.h = ang;
  if (f.spd == null) f.spd = 0;
  const dh = Math.atan2(Math.sin(ang - f.h), Math.cos(ang - f.h));
  f.h += Math.max(-rate, Math.min(rate, dh));
  f.spd += (speed - f.spd) * 0.1;
  f.vx = Math.sin(f.h) * f.spd; f.vd = Math.cos(f.h) * f.spd;
}
function move(f) {
  f.d = Math.max(8, Math.min(MAXFT_() - 4, f.d + f.vd)); f.x = Math.max(-halfWidth(f.d), Math.min(halfWidth(f.d), f.x + f.vx));
}
function homeRect(f) {
  const w = (sz(f) >= 5 ? BIG_W : HOME_W) / 2, d = HOME_D / 2, h = f.homePt;
  return { x0: h.x - w, x1: h.x + w, d0: Math.max(NEAR_BOAT + 6, h.d - d), d1: Math.min(MAXFT_() - 5, h.d + d) };
}
function wander(f) {
  const b = homeRect(f), sp = CHASE_FTS[f.type || 0] / 60 * WANDER;
  if (f.h8 == null) f.h8 = Math.floor(Math.random() * 8);
  const out = [f.x < b.x0 ? 1 : f.x > b.x1 ? -1 : 0, f.d < b.d0 ? 1 : f.d > b.d1 ? -1 : 0];   // which way is back inside
  const a = H8(f.h8), hx = Math.round(Math.sin(a)), hd = Math.round(Math.cos(a));
  if ((out[0] && hx !== out[0]) || (out[1] && hd !== out[1])) {   // at an edge heading out: a random inward heading
    const ok = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => { const ix = Math.round(Math.sin(H8(i))), id = Math.round(Math.cos(H8(i))); return (!out[0] || ix === out[0]) && (!out[1] || id === out[1]); });
    f.h8 = ok[Math.floor(Math.random() * ok.length)];
  }
  swim(f, H8(f.h8), sp);
  f.depth += (f.depth0 - f.depth) * 0.01;
}
// how each lure moves while you hold reel: a cycle of cyc frames, the first `on` frames at hi × the base speed (a pop,
// hop, dart or burst), the rest at lo ×. side: sideways swing (ft) with period sideT (walk-the-dog, wobble). tap: how
// far one tap moves it. pop: splash / puff at each cycle start. hop: ft/s it lifts during the burst.
const PROFILE = {
  _:           { cyc: 1,  on: 1,  hi: 1,    lo: 1,    tap: 1 },
  spinner:     { cyc: 1,  on: 1,  hi: 1.15, lo: 1.15, tap: 1 },                                          // steady, a touch quick
  popper:      { cyc: 42, on: 7,  hi: 3.2,  lo: 0.12, tap: 1.2, pop: 1 },                               // pop … rest … pop
  rattle:      { cyc: 1,  on: 1,  hi: 1,    lo: 1,    tap: 1, side: 0.08, sideT: 6 },                   // steady, shaking
  stick:       { cyc: 1,  on: 1,  hi: 0.7,  lo: 0.7,  tap: 0.8, side: 0.7, sideT: 34 },                 // walk the dog
  minnow:      { cyc: 52, on: 9,  hi: 2.1,  lo: 0.75, tap: 1, side: 0.12, sideT: 26 },                  // swims, darts now and then
  crank:       { cyc: 1,  on: 1,  hi: 1,    lo: 1,    tap: 1, side: 0.15, sideT: 8 },                   // steady, tight wobble
  vibe:        { cyc: 1,  on: 1,  hi: 1.3,  lo: 1.3,  tap: 1, side: 0.06, sideT: 5 },                   // fast, buzzing
  inline:      { cyc: 1,  on: 1,  hi: 1.2,  lo: 1.2,  tap: 1 },
  jig:         { cyc: 54, on: 9,  hi: 2.4,  lo: 0.08, tap: 0.8, pop: 1, hop: 3 },                       // hop … settle … hop
  worm:        { cyc: 70, on: 14, hi: 1.1,  lo: 0.25, tap: 0.6, pop: 1, hop: 1 },                       // slow drag and lift
  grub:        { cyc: 1,  on: 1,  hi: 0.7,  lo: 0.7,  tap: 0.8, side: 0.1, sideT: 20 },                 // slow, tail swimming
  frog:        { cyc: 36, on: 10, hi: 1.9,  lo: 0.3,  tap: 1, pop: 1, side: 0.25, sideT: 36 },          // hop, hop across the top
  spinnerbait: { cyc: 1,  on: 1,  hi: 1,    lo: 1,    tap: 1 },
  buzz:        { cyc: 1,  on: 1,  hi: 1.35, lo: 1.35, tap: 1.1 },                                        // fast, churning
  craw:        { cyc: 62, on: 10, hi: 1.6,  lo: 0.2,  tap: 0.6, pop: 1, hop: 1.5, side: 0.2, sideT: 62 },// scoot … crawl
  tube:        { cyc: 80, on: 12, hi: 1.3,  lo: 0.4,  tap: 0.7, pop: 1, hop: 1.5 },
};
const meanSpeed = P => (P.on * P.hi + (P.cyc - P.on) * P.lo) / P.cyc * 0.075;
// retrieve speed each lure class wants (smoothed ft/frame; held reel ≈ 0.075, each tap adds a burst)
const RETRIEVE = { top: [0.02, 0.09], dive: [0.05, 0.14], hold: [0.04, 0.12], rise: [0.06, 0.16], jig: [0.004, 0.05] };
function leave(f, from) {                            // ROM kind 5: back off from the lure, then home again
  const L = from || S.lure || f;
  f.kind = 5; f.leaveT = 70 + Math.floor(Math.random() * 40); f.int = null; f.commit = false;
  f.h8 = toH8(Math.atan2(f.x - L.x, f.d - L.d));
}
function seesLure(f, L, mul) {
  const R = BOX_FT[Math.min(7, sz(f))] * mul, a = f.h ?? H8(f.h8 || 0), cx = f.x + Math.sin(a) * 0.5, cd = f.d + Math.cos(a) * 0.5;
  return Math.abs(L.x - cx) <= R && Math.abs(L.d - cd) <= R;
}
// interest of a fish at the lure (bite.js): activity by water temp, shyness by size, lure for the spot, colour,
// feeding hours, rhythm. ROM ladder: under 60 rarely takes it, 60-90 often, 90+ nearly always.
function takeChance(f) {
  const I = interest(f.sp, f.cls || 0, { tempF: S.tempF, hour: state.localHour(), spotType: S.st, lureIdx: state.lureIdx, color: state.color, rhythm: S.rhythm + frogBonus() });
  return (I >= 90 ? 0.9 : I >= 60 ? 0.5 : 0.1) * (f.lures && f.lures.length ? 0.5 : 1);   // a fish with a lure in its mouth is wary
}
// while a fish is on the lure (nibble / bite): reel creeps it in at ~0.7 ft/s, the fish follows head first,
// swishes now and then and takes a little line
function nibbleCreep() {
  const L = S.lure, f = S.fish; if (!L || !f) return;
  if (input.down.A && L.d > 6) { const m = Math.hypot(L.x, L.d) || 1, st = 0.012; L.x -= L.x / m * st; L.d -= L.d / m * st; }
  f.x += (L.x - f.x) * 0.2; f.d += (L.d + 0.6 - f.d) * 0.2;           // head on the lure
  if (S.frame >= (S.swishAt || 0)) { sfx('swish', { vol: 0.5 + r() * 0.4, pitch: 0.9 + r() * 0.3 }); S.swishAt = S.frame + 30 + Math.floor(r() * 35); pokeAt(L.x, L.d, 1.5); }
}
function onLure(f) {                                 // ROM kind 3: on the lure, 1 s to set the hook
  const L = S.lure;
  S.pop.splice(S.pop.indexOf(f), 1);
  for (const o of S.pop) if (o.kind === 1) leave(o);  // only one fish on the lure; the rest give up
  f.kind = 3; f.vx = 0; f.vd = 0; f.spd = 0; S.fish = f;
  S.enc = { fishId: null, sp: f.sp, cls: f.cls, size: f.size, type: f.type, lb: f.lb, stamina: f.stamina, monster: f.monster, title: f.title, lures: f.lures };
  const enc = S.enc;
  S.claim = hookFish(S.spot, f).then(h => { if (S.enc === enc) enc.fishId = h.fishId; return h; }).catch(() => null);   // online: refused if someone else caught it
  S.mode = 'nibble'; S.window = 60 + Math.floor(r() * 90); S.nibHold = 0;   // 1-2.5 s, then the 1 s hook window
  S.fx.add('ring', L.x, L.d);
}
function updatePop() {
  const L = S.lure, live = L && S.mode === 'retrieve' && !L.onLand && !S.fast && L.d >= NEAR_BOAT;
  const stillTop = L && (L.depth || 0) < 0.5 && S.frame - (L.movedAt ?? -99) >= 30;   // ROM: a still surface lure is ignored
  const mul = live ? boxMul() : 0;
  for (const f of [...(S.pop || [])]) {
    if (!f.homePt) f.homePt = { x: f.x, d: f.d };
    if (f.kind === 1) {
      if (!live || !seesLure(f, L, mul)) { if (S.fast || (L && L.d < NEAR_BOAT + 3)) f.spook = 300; leave(f); f.int = null; f.commit = false; }   // reeled fast or into the boat: spooked
      else if (!f.commit) {
        // follow, then decide: it trails a few ft behind the lure; a retrieve at the lure's own pace builds its interest,
        // too fast or dead still wears it down. Full interest: it closes in (then the ROM bite check at the mouth).
        const lid = LURES[state.lureIdx], m0 = meanSpeed(PROFILE[lid.id] || PROFILE._), slowOk = lid.depthClass === 'jig' || /worm|craw|tube/.test(lid.id);
        const lo = slowOk ? 0.004 : m0 * 0.5, hi = m0 * 1.8, v = S.lureEma ?? 0;   // its own rhythm is right; overreeling (taps) or stopping is not (bottom baits may sit)
        if (f.int == null) f.int = 30;
        f.int += v > hi ? -1.4 : v < lo ? -0.6 : 1;
        if (f.int <= 0) { f.spook = 180; leave(f); f.int = null; continue; }   // lost interest: turns away
        if (f.int >= 220) { f.commit = true; continue; }                  // ~3 s of good retrieve
        const m = Math.hypot(L.x, L.d) || 1, tx = L.x + L.x / m * 4, td = L.d + L.d / m * 4;   // 4 ft behind the lure (away from the boat)
        const gap = Math.hypot(tx - f.x, td - f.d), want = Math.atan2(tx - f.x, td - f.d);
        swim(f, gap < 2 ? Math.atan2(L.x - f.x, L.d - f.d) : want, gap < 1.5 ? Math.min(CHASE_FTS[f.type || 0] / 60, (S.lureSpd || 0) + 0.005) : CHASE_FTS[f.type || 0] / 60 * 0.7, 0.12);
        f.depth += Math.sign((L.depth || 0) - f.depth) * Math.min(0.05, Math.abs((L.depth || 0) - f.depth));
        move(f); continue;
      } else {
        const m = Math.hypot(L.x - f.x, L.d - f.d), want = Math.atan2(L.x - f.x, L.d - f.d);
        const chase = CHASE_FTS[f.type || 0] / 60, sp = m < MOUTH ? Math.min(chase, (S.lureSpd || 0) + 0.01) : chase;   // at the lure: keep pace with it
        swim(f, m < 3 ? want : H8(toH8(want)), sp, 0.2);              // 8 headings; straight in for the last few ft
        f.depth += Math.sign((L.depth || 0) - f.depth) * Math.min(0.08, Math.abs((L.depth || 0) - f.depth));
        move(f);
        if (Math.hypot(L.x - f.x, L.d - f.d) < MOUTH && S.frame - (f.rollAt ?? -999) >= 64) {   // at the lure: ROM interest check, again every 64 frames
          f.rollAt = S.frame;
          if (r() < takeChance(f)) { onLure(f); return; }
        }
        continue;
      }
    }
    if (f.kind === 5) {
      swim(f, H8(f.h8), CHASE_FTS[f.type || 0] / 60, 0.14); move(f);
      if (--f.leaveT <= 0) f.kind = 0;                              // a spooked fish stays wary (f.spook counts down at home)
      continue;
    }
    f.kind = 0;
    if (live && !stillTop && !f.spook && seesLure(f, L, mul)) { f.kind = 1; continue; }
    if (f.spook > 0) f.spook--;
    wander(f); move(f);
  }
}
function updateFish() {                              // the fish on the lure holds still until hooked, spit or too late
  const f = S.fish; if (!f) return;
  f.vx = 0; f.vd = 0;
}
function fishGoes(f) {                               // off the lure: back to the spot's fish, swimming away
  if (!f) return; S.fish = null; S.enc = null; S.claim = null;
  if (f.slot == null || !S.pop) return;
  S.pop.push(f); leave(f);
}

// heading for drawing: follows the velocity, but holds the last one when the fish is nearly still (no spinning in place)
function headingOf(f) {
  if (f.h != null) { const a = Math.atan2(Math.sin(f.h) * k(f.d), (Math.cos(f.h) || 0.0001) * ky()); f.ang = a; return a; }
  const v = Math.hypot(f.vx, f.vd);
  if (v > 0.02 || f.ang == null) { const a = Math.atan2(f.vx * k(f.d), (f.vd || 0.0001) * ky()); f.ang = f.ang == null ? a : f.ang + Math.atan2(Math.sin(a - f.ang), Math.cos(a - f.ang)) * 0.25; }
  return f.ang;
}

// surface clips: largemouth uses the build that matches its weight
// ROM fish: only head shake, vertical jump and lateral jump (a jump is one or the other, 50/50), sized by the fish
const surfStart = (F, clip, dir) => { const s = ROMFISH && romSurfReady() ? startRomSurface(F.lb, clip === 'jump' ? (r() < 0.5 ? 'vjump' : 'ljump') : 'shake', dir) : startSurface(surfId(F), clip, dir); if (s) sfx(F.lb >= 7 ? 'splash_b' : 'splash_m'); return s; };   // surface moments splash
const surfId = F => { const id = SPECIES[F.sp].id; if (id !== 'largemouth_bass') return id; const b = 'largemouth_' + buildFor(F.lb); return surfaceReady(b) ? b : id; };
// ---- the day's fish at this spot (population.js): roaming from the start, spooked by a lure landing on them ----
function homePoint(rr) {
  const hab = S.sc && S.sc.habitat, surf = S.sc && S.sc.surface;
  for (let i = 0; i < 120; i++) {
    // where in the scene (fraction of its height from the top): 55% in the back band, moved down 20% from the top
    // (0.20-0.45), 30% around mid scene (0.40-0.62), the rest anywhere from 0.20 down
    // longcast fields measure it on the water you can cast to (boat to the farthest cast), so a scene whose boat sits
    // high (marina, dam) still gets fish across its water
    const band = rr(), lo = i >= 90 ? 0.2 : band < 0.55 ? 0.2 : band < 0.85 ? 0.4 : 0.2, hi = i >= 90 ? 0.92 : band < 0.55 ? 0.45 : band < 0.85 ? 0.62 : 0.92;
    const fr = lo + rr() * (hi - lo), px = rr() * Fw();
    const py = LC() ? S.sc.anchor[1] - (1 - fr) * maxCast() * PXFT : fr * Sh(), sf = surf ? surf.at(px, py) : 0;
    if (surf && !(sf === 0 || sf === 3 || sf === 7)) continue;
    const q = fieldToFt(px, py), near = LC() ? Math.min(28, maxCast() * 0.3) : 28;
    if (q.d < near || q.d > maxCast() - 3 || Math.abs(q.x) > halfWidth(q.d)) continue;   // never hang about near the boat
    if (!hab || i > 60 || (hab.at(px, py) !== 0 && hab.at(px, py) !== 7)) return q;   // cover first, then anywhere wet
  }
  return { x: 0, d: 30 };
}
async function spawnPop() {
  const mine = S, list = await spotFish(S.spot); if (S !== mine) return;
  setGone(m => { if (S.spot && m.spot === S.spot.id && S.pop) S.pop = S.pop.filter(f => f.slot !== m.slot); });   // caught by someone else
  const homes = new Map();                                       // fish sharing a home id share the rectangle
  S.pop = list.map(f => {
    const key = f.home ?? f.slot;
    if (!homes.has(key)) homes.set(key, homePoint(rng(hashStr(state.tid + S.spot.id + ':home:' + key))));
    const rr = rng(hashStr(state.tid + f.id)), hp = homes.get(key), dep = 1 + rr() * 5;
    return { ...f, homePt: hp, x: hp.x + (rr() - 0.5) * 10, d: hp.d + (rr() - 0.5) * 6, vx: 0, vd: 0, depth: dep, depth0: dep, kind: 0, spook: 0, h8: Math.floor(rr() * 8) };
  });
  if (fx('wild')) S.wild = makeWildlife(hashStr(state.tid + S.spot.id + ':wild'), [...homes.values()], maxCast(), S.spot.habitat);   // experiment: wildlife
  if (fx('bait')) S.bait = makeSchools(hashStr(state.tid + S.spot.id + ':bait'), [...homes.values()], maxCast());   // experiment: minnow schools
}
function backToPop(f) { if (!S.pop || S.pop.includes(f)) return; S.pop.push(f); leave(f); }
// a lure landing on a fish scares it off (it backs away, then wanders home)
function spookAt(L) { for (const f of S.pop || []) if (Math.hypot(f.x - L.x, f.d - L.d) < 5) { leave(f, L); f.spook = 120; } }

function hookset() {
  const f = S.fish, e = S.enc;
  const F = S.F = { ...e, pop: f.slot != null ? f : null, x: f.x, d: f.d, max: e.stamina, st: e.stamina, run: 0, runT: 0, dir: 0, nextRun: RUN.firstMin + r() * RUN.firstRand, slackT: 0, strainT: 0, surfT: 120 + r() * 120, surf: null, tired: 1, seed: r() * 9, start: performance.now() };
  S.fish = null; S.mode = 'fight'; S.tension = 0; S.msgT = 0; S.hookFrame = S.frame;
  if (!F.fishId && S.claim) S.claim.then(h => { if (S.F !== F) return; if (h) F.fishId = h.fishId; else reset('off'); });
  if (F.lb >= 3.5 && r() < 0.5) F.surf = surfStart(F, 'jump', r() < 0.5 ? -1 : 1);   // ROM: 50% special action at the hookset
}

// Fight. S.tension is hidden (%): starts at 0, wrong inputs push it up; 100 snaps the line (fish + lure lost);
// below 0 is slack, and 5 s of slack lets the fish throw the hook (lure kept). Rod: A/D lateral, S up, W down.
function updateFight() {
  const F = S.F, reeling = input.down.A, rx = S.rodX, ry = S.rodY;
  F.tired = 0.45 + 0.55 * Math.max(0, F.st) / F.max;             // 1 fresh → 0.45 spent
  // runs (ROM): cost stamina, only while it has more than a quarter left
  if (F.run) { if (--F.runT <= 0) { F.run = 0; F.nextRun = RUN.gapMin + r() * RUN.gapRand; } }
  else if (--F.nextRun <= 0) {
    if (startRun(F, r)) {
      if (F.lb >= (ROMFISH ? 3 : 3.5) && r() < SURF.jump) F.surf = surfStart(F, 'jump', F.dir);     // under 3 lb: no jumps, head shakes only
    } else F.nextRun = 120;
  }
  // between runs: now and then a roll, tail slap or a burst of head shakes at the surface (looks only)
  if (!F.surf && !F.run && --F.surfT <= 0) {
    F.surfT = 180 + r() * 240;
    const pick = r() * (SURF.shake + SURF.roll + 0.15);
    if (r() < 0.45 + SURF.shake * 0.3) { const c = pick < SURF.shake ? 'head_shake' : pick < SURF.shake + SURF.roll ? 'surface_roll' : 'tail_slap'; F.surf = surfStart(F, c, r() < 0.5 ? -1 : 1); if (F.surf && c === 'head_shake') F.surf.until = performance.now() + 900 + r() * 700; }
  }
  // movement: a run takes line (more of it if you let it go), mostly straight out; otherwise reeling brings it in
  // (~4 ft/s; rod up while reeling ~5.5 ft/s)
  const haul = reeling && ry > 0;
  S.lineOut = F.run ? (reeling ? 0.05 : 0.1) * F.tired : 0;           // ft/frame of line going out (drag sound)
  if (F.run) { F.d += S.lineOut; F.x += F.dir * 0.05 * F.tired; }
  else { F.x += Math.sin(S.frame * 0.02 + F.seed) * 0.04; if (reeling) { F.d -= haul ? 0.095 : 0.07; F.x *= 0.997; } }
  F.d = Math.min(MAXFT_() - 4, F.d); F.x = Math.max(-halfWidth(F.d), Math.min(halfWidth(F.d), F.x));
  // tension: one smooth value, 0-100. It drifts toward a level set by what you and the fish are doing, so the bar
  // glides instead of jumping:
  //   reeling into a run   -> climbs hard (let it run!)      run, not reeling -> eases off (the drag gives line)
  //   reeling, no run      -> settles at a level by the fish's size and freshness; rod up while reeling adds to it
  //   not reeling          -> falls away toward slack
  // 100: it gets off (92%) or the line snaps (8%; never in the last 3 hours, 18:00-21:00 local).
  const size = Math.min(1, F.lb / 10), fresh = F.tired;
  const goal = F.run ? (reeling ? 115 : 18 + 20 * size) : reeling ? (22 + 38 * size) * fresh + (haul ? 22 : 0) : 4;
  const rate = F.run && reeling ? 0.018 + 0.014 * size : goal > (F.ten ?? 0) ? 0.02 : 0.03;   // reeling into a run: about 1.5 s to the limit
  F.ten = (F.ten ?? 15) + (goal - (F.ten ?? 15)) * rate;
  S.tension = Math.round(Math.max(0, Math.min(100, F.ten)));       // LINE bar
  if (F.ten >= 100) {
    if (state.localHour() < RULES.closeHour - 3 && r() < 0.08) { state.loseLure(LURES[state.lureIdx].id); return reset('snap'); }
    return reset('off');
  }
  if (!reeling && !F.run) { if (++F.slackT >= SLACK_FRAMES) return reset('off'); } else F.slackT = 0;   // 5 s slack (not reeling, not a run): it throws the hook
  if (F.slackT > 90) S.tension = -1;                                  // the bar warns: SLACK (it will throw the hook)
  if (F.d <= 6 && performance.now() - F.start < minFightMs(F.max)) { F.d = 6; if (!F.surf) { F.surf = surfStart(F, 'head_shake', r() < 0.5 ? -1 : 1); if (F.surf) F.surf.until = performance.now() + 1200; } return; }
  if (F.d <= 6) { S.mode = 'landing'; sfx('splash_m'); loop('reel_load', 0); loop('drag', 0); if (F.pop && !online()) markCaught(state.tid, S.spot.id, F.pop.slot); land(F.fishId).then(res => go(window.screens.caught, { fish: F, res })).catch(() => reset('off')); }
}

// new angler: faces the aim / lure / fish (8 directions); frame by what is happening
const DIR8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const dir8 = a => DIR8[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];   // a: 0 = straight out from the boat, clockwise
function angler8Frame() {
  if (S.mode === 'aim') return dir8(S.aim) + (S.power > 0 ? '0' : '2');                    // wind-up pulls the rod back
  if (S.mode === 'casting' || S.clip === 'cast') {                                          // flick: back, bent, follow through
    const L = S.lure, t = ms(), d = dir8(L ? Math.atan2(L.tx ?? L.x, L.td ?? L.d) : S.aim);
    return d + (t < 120 ? '0' : t < 260 ? '3' : '1');
  }
  if ((S.mode === 'fight' || S.mode === 'landing') && S.F) {
    const d = dir8(Math.atan2(S.F.x, S.F.d)), h = S.frame - (S.hookFrame ?? -999);
    if (h < 36) return d + 'p' + Math.min(5, Math.floor(h / 6));                            // hookset: the pull
    if (S.mode === 'landing' || S.rodY > 0) return d + 'p5';                                // rod up: hauled high
    if (input.down.A) return d + 'p' + (6 + ((S.frame >> 3) & 3));                         // reel loop
    return d + '3';                                                                        // rod bent toward the fish
  }
  if (S.lure && ['retrieve', 'nibble', 'bite', 'landed'].includes(S.mode)) return dir8(Math.atan2(S.lure.x, S.lure.d)) + (input.down.A ? '2' : '0');
  return 'N0';
}
const pullingBack = () => input.down.down && ['nibble', 'bite', 'fight'].includes(S.mode);
function anglerPose() {
  if (S.clip === 'cast') return poseAt('cast', ms());
  const since = f => (S.frame - f) * 1000 / 60;
  // pumping: rod up on S (pull-up clip, holds at the top), back down when you let go (push-down clip)
  const pump = pullingBack();
  if (pump !== S.pumpOn) { S.pumpOn = pump; S.pumpF = S.frame; }
  if (S.mode === 'fight' && S.F && since(S.hookFrame) < clipLength('pull_up') + 60) return poseAt('pull_up', since(S.hookFrame));   // the hookset: a hard snap up
  if (pump) return poseAt('pull_up', since(S.pumpF));
  if (S.mode === 'fight' && since(S.pumpF) < clipLength('push_down')) return poseAt('push_down', since(S.pumpF));
  // a twitch with each pop / hop of the lure
  if (S.mode === 'retrieve' && S.twitchF != null && S.frame - S.twitchF < 10) return poseAt('pull_up', since(S.twitchF) * 2.2);
  // not reeling a lure that's out: the rod points at it
  if (S.mode === 'retrieve' && S.lure && !input.down.A && !S.rodX && !S.rodY) return poseAt(holdFor(S.lure.x * k(S.lure.d), -S.lure.d * ky()), 0);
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
    const [key, fallback] = arg.sceneKey ? [arg.sceneKey, null] : sceneKeys(arg.spot), mine = S;
    if (DEPTHFX) loadImages(CANOPY_ASSETS);
    loadScene(key, fallback).then(sc => { if (S === mine) { S.sc = sc; S.camX = baseX(); S.camY = base(); spawnPop(); } });
  },
  update() {
    if (!S.sc) return;
    S.frame++; if (S.msgT > 0) S.msgT--;
    // sound: ambience (+ rain), no motor; reel while reeling, the loaded reel and the drag in a fight
    loop('amb_wind', state.weather === 5 ? 1.8 : state.weather === 6 ? 1.4 : 1); loons(state.weather); loop('amb_rain', [3, 4, 6].includes(state.weather) ? (state.weather === 6 ? 1.3 : 1) : 0); loop('motor_idle', 0); loop('motor_run', 0);
    loop('reel', S.mode === 'retrieve' && (input.down.A || S.fast) ? 1 : 0, S.fast ? 1.8 : 1);
    const fighting = S.mode === 'fight' && S.F;
    loop('reel_load', fighting && input.down.A ? 1 : 0, fighting && S.F.run ? 0.8 : 1);
    const mouthing = S.mode === 'nibble' || S.mode === 'bite';         // a fish on the lure takes a little line
    const taking = S.mode === 'bite' || (fighting && S.frame - S.hookFrame < 50);   // it takes it and runs with it: line peels off
    const out = fighting ? Math.min(1, (S.lineOut || 0) / 0.1) : 0;   // 0..1: how fast line is going out
    loop('drag', fighting && S.F.run ? 0.35 + 0.65 * out : taking ? 1 : mouthing ? 0.35 : 0, fighting && S.F.run ? 0.6 + 0.8 * out : taking ? 1.1 : mouthing ? 0.7 : 1);   // clicks speed up and rise with the line-out speed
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
    for (const f of S.pop || []) if (f.kind === 1 && S.frame % 12 === 0) pokeAt(f.x, f.d, 1);   // chasing fish stir the pads
    if (S.mode === 'fight' && S.F && S.F.run && S.frame % 8 === 0) { S.fx.add('trail', S.F.x, S.F.d); pokeAt(S.F.x, S.F.d, 3); }
    sendPresence('fishing');
    // the Ranger's first-time tips, by what is happening
    ({ aim: () => tip('fish_aim'), casting: () => tip('fish_casting'), nibble: () => tip('fish_nibble'), bite: () => tip('fish_bite'),
       retrieve: () => { tip('fish_retrieve'); if (S.frame - S.lastPulse > 0 && S.frame % 240 === 0) tip('fish_fast'); },
       fight: () => { tip('fish_fight'); } }[S.mode] || (() => {}))();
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
      if (((input.released.A && S.power > 0) || input.pointer?.tap) && state.luresLeft(LURES[state.lureIdx].id) <= 0) { S.power = 0; }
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
      if (input.pressed.A) { if (input.down.down && S.frame - S.lastReelTap < 18 && !S.fast) { S.fast = true; } S.lastReelTap = S.frame; }
      updateRhythm();
      if (S.fast) { step = 0.9; S.idle = 0; if (S.frame % 6 === 0) play('reel'); }
      else {
        const P = PROFILE[lure.id] || PROFILE._, ph = (S.reelT = (input.down.A ? (S.reelT || 0) + 1 : S.reelT || 0)) % P.cyc, burst = ph < P.on;
        if (input.pressed.A || input.pointer?.tap) { pulse(); step += 0.7 * P.tap; S.idle = 0; play('reel'); }
        else if (input.down.A && (S.frame - S.lastPulse) >= 20) pulse();
        if (input.down.A) {
          step += 0.075 * (burst ? P.hi : P.lo);                     // each lure moves to its own rhythm while reeled
          if (S.rodX && !L.onLand) L.vx = S.rodX;                  // A/D: bends the pull a little (below), no sideways slide
          if (!L.onLand && P.side) { const was = L.side || 0; L.side = Math.sin(S.reelT * Math.PI * 2 / P.sideT) * P.side; L.x += L.side - was; }   // walk / wobble / dart
          if (ph === 0 && P.pop) { ripple(L.x, L.d, 1); pulse(); S.twitchF = S.frame; }  // a pop / hop starts: splash or puff, rod twitch
          if (P.hop && burst && L.depth > 0.5) L.depth = Math.max(0, L.depth - P.hop / 60);   // hops lift it off the bottom
        }
      }
      if (!input.down.A && !S.fast) S.idle++;
      if (!L.onLand) L.depth = depthStep(lure, L.depth, input.down.A || S.fast, input.down.up);
      if (L.onLand) { L.depth = 0; step *= 0.35; }                // dragged slowly over the bank
      if (step) {
        const m = Math.hypot(L.x, L.d) || 1, ux = -L.x / m, ud = -L.d / m;
        const b = !S.fast && input.down.A && S.rodX && !L.onLand ? S.rodX * 0.35 : 0;   // A/D: the pull turns ~20° to that side
        const cb = Math.cos(b), sb = Math.sin(b);
        L.x += (ux * cb - ud * sb) * step; L.d += (ud * cb + ux * sb) * step;
        L.x = Math.max(-halfWidth(L.d), Math.min(halfWidth(L.d), L.x));
      }
      S.lureSpd = step; S.lureEma = (S.lureEma ?? step) * 0.96 + step * 0.04;   // smoothed retrieve speed (ft/frame) for the followers
      if (L.onLand && [0, 3, 4, 7].includes(surfAt(L.x, L.d))) { enterWater(); }
      if (L.d <= 4 || input.pressed.B) reset();
    } else if (S.mode === 'nibble') {
      // it mouths the lure: you can still reel, very slowly, and the fish comes with it; let go of reel and it may
      // spit it (ROM: ~22% per release)
      nibbleCreep();
      // holding S (rod up) through the nibble works it: the chance it really takes the lure ramps from 25% to 75%
      // over 1.5 s of holding; otherwise it stays at 25%. Small bass take it far more readily. A miss = it lets go.
      if (input.down.down) S.nibHold = (S.nibHold || 0) + 1;
      if (input.released.A && r() < 0.22) { S.mode = 'retrieve'; fishGoes(S.fish); }
      else if (--S.window <= 0) {
        const base = 0.25 + 0.5 * Math.min(1, (S.nibHold || 0) / 90), lb = S.enc ? S.enc.lb : 8;
        const small = Math.max(0, Math.min(1, (8 - lb) / 7));       // 1 lb and under: 90%, easing pound by pound to the normal odds at 8 lb
        const take = base + (0.9 - base) * small;
        if (r() < take) { S.mode = 'bite'; S.window = 60; S.hookHold = 0; S.fx.add('strike', S.lure.x, S.lure.d); S.fx.add('ring', S.lure.x, S.lure.d); }
        else { S.mode = 'retrieve'; fishGoes(S.fish); }
      }
    } else if (S.mode === 'bite') {
      nibbleCreep();
      // ROM: one second to set the hook
      if (input.pressed.down || input.pointer?.tap) hookset();
      else if (--S.window <= 0) { fishGoes(S.fish); S.mode = 'retrieve'; }
    } else if (S.mode === 'fight') updateFight();
    updateFish(); updatePop();
    if (S.wild) stepWildlife(S.wild, S.pop || [], (x, d, big) => { ripple(x, d, big ? 2 : 1); rdrop(x, d, big ? 3 : 2, big ? 2 : 1); });
    if (S.bait) stepSchools(S.bait, [...(S.pop || []).filter(f => (f.depth || 9) < 6).map(f => ({ x: f.x, d: f.d, bass: true })), ...(S.lure && (S.lureSpd || 0) > 0.02 ? [{ x: S.lure.x, d: S.lure.d }] : [])],
      (x, d) => { ripple(x, d, 2); rdrop(x, d, 4, 3); });
    state.weather = WQ != null ? +WQ : weatherAt(state.tid, state.localHour());     // the seed can change the weather mid-day
    // camera: follow the lure / fish once it is past the panel
    const aimPt = S.mode === 'aim' ? { x: Math.sin(S.aim) * (40 + 70 * Math.max(S.power, 0.5)), d: Math.cos(S.aim) * (40 + 70 * Math.max(S.power, 0.5)) } : null;
    // fight and landing follow the fish (in landing the old lure object still sits where the fish took it, far out:
    // following that sent the camera flying to the top after a catch)
    const T = (S.mode === 'fight' || S.mode === 'landing') && S.F ? S.F : S.lure || (S.mode === 'aim' && S.mark) || (!tall() && aimPt);   // wide fields: look where you aim
    const wantX = T ? Math.max(0, Math.min(Fw() - VW, sceneX(T.x, T.d) - VW / 2)) : baseX();
    const wantY = T ? Math.max(0, Math.min(base(), sceneY(T.d) - VU * 0.55)) : base();
    S.camX += (wantX - S.camX) * 0.15; S.camY += (wantY - S.camY) * 0.15;
  },
  draw() {
    if (!S.sc) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); return; }
    const b = base(), wind = WIND[state.weather] ?? 0.3;
    // upper view (follows the action) and player panel (fixed, scene bottom) — both animated
    ctx.save(); ctx.scale(Z, Z); ctx.imageSmoothingEnabled = Z < 1; ctx.imageSmoothingQuality = 'high';   // scene at zoom Z
    setPadShadows(DEPTHFX);
    const DFX = DEPTHFX && S.sc.v2, hour = state.localHour ? state.localHour() : 12;
    const OFF = DFX ? bottomOffset(S.camX, S.camY, baseX(), base()) : { x: 0, y: 0 };
    const D2 = DEPTH2 && S.sc.v2, SB = D2 ? layerShift(S.camX, S.camY, baseX(), base(), ZBED) : null, SF = D2 ? layerShift(S.camX, S.camY, baseX(), base(), ZFISH) : null;
    const BVF = D2 ? { x: SB.x - SF.x, y: SB.y - SF.y } : null;                                  // bed vs fish plane
    const sink = (p, dep) => {
      if (D2) return p.y >= VU ? p : { ...p, x: p.x + SF.x, y: p.y + SF.y };             // Z 0.6 plane
      if (!DFX) return p; const s2 = sinkShift(OFF, dep); return { ...p, x: p.x + s2.x, y: p.y + s2.y }; };   // always applied: no jump when a fish crosses the split
    setShadowHook(D2 ? (c, x, y, dep) => fishShadow(c, x, y, dep, S.bottom || 12, BVF) : null);
    if (D2) drawStack(S.sc, S.camX, S.camY, baseX(), base(), VW, VU, S.frame);
    if (fx('clouds') && S.sc.v2) drawClouds(S.camX, S.camY, VW, VU, S.frame, wind, state.weather);   // experiment: cloud shadows on the bottom
    if (S.bait) drawSchools(S.bait, (x, d) => toScreen(x, d), S.frame);                              // experiment: bait
    if (D2 && S.lure && S.mode !== 'casting' && !(S.mode === 'fight' && S.F)) {                  // lure shadow on the bed, under everything
      const L = S.lure, sunkL = (L.depth || 0) >= 0.5, e = toScreen(L.x, L.d);
      if (e.vis && e.y < VU) lureShadow(e.x + (sunkL ? SF.x : 0), e.y + (sunkL ? SF.y : 0), L.depth || 0, S.bottom || 12, sunkL ? BVF : SB);
    }
    else if (DFX) drawDeep(S.sc, S.camX, S.camY, baseX(), base(), VW, VU, S.frame, wind, state.weather, hour);
    else drawRows(S.sc, S.camX, S.camY, 0, VU, S.frame, wind, VW, 'under');      // water + bottom shadows; pads come after the fish
    if (D2) { drawStack(S.sc, baseX(), b + VU, baseX(), b + VU, VW, VPANEL, S.frame, VU); drawObjects(S.sc, baseX(), b + VU, VU, VPANEL, S.frame, wind, VW, 'over'); }
    else if (DFX) {
      drawDeep(S.sc, baseX(), b + VU, baseX(), b + VU, VW, VPANEL, S.frame, wind, state.weather, hour, VU);
      matchPanel();                                                       // the water by the angler takes the colour of the water out there
      drawObjects(S.sc, baseX(), b + VU, VU, VPANEL, S.frame, wind, VW, 'over');
    }
    else drawRows(S.sc, baseX(), b + VU, VU, VPANEL, S.frame, wind, VW);
    S.fx.draw((x, d) => toScreen(x, d));
    // fish
    // fish: drawn while any part of the body can be in view (not only the mouth), clipped to the upper view
    const near = () => true;                                                  // every fish, every frame (off-screen ones are simply clipped)
    ctx.save(); if (split()) { ctx.beginPath(); ctx.rect(0, 0, VW, VU); ctx.clip(); }
    beginUw();                                                                // fish near the surface wait for the water layer
    const f = S.fish;
    for (const f of S.pop || []) {
      const p = sink(toScreen(f.x, f.d), f.depth); if (!near(p)) continue;
      const ang = headingOf(f);
      const turn = f.prevAng == null ? 0 : Math.atan2(Math.sin(ang - f.prevAng), Math.cos(ang - f.prevAng)); f.prevAng = ang; f.turn = (f.turn || 0) * 0.85 + turn;
      if (!(--f.poseT > 0)) {
        if (Math.abs(f.turn) > 0.3) { f.pose = Math.abs(f.turn) > 0.6 ? POSE.HOOK : POSE.CURVE; f.side = Math.sign(f.turn); f.poseT = 8; }   // bends into its turns
        else { f.pose = Math.hypot(f.vx, f.vd) > 0.05 ? (f.flee ? POSE.STRAIGHT : POSE.SLIGHT) : POSE.STRAIGHT; f.side = -(f.side || 1); f.poseT = f.flee ? 8 : 14; }
        f.water = waterAt(p.x, p.y);
      }
      const fa = (ROMFISH ? 1 : f.kind === 1 ? 1 : 0.85) * shadeMul(p);
      if (ROMFISH && drawRomFish(f, f.lb, p.x, p.y, ang, f.depth, { speed: Math.hypot(f.vx || 0, f.vd || 0), alpha: fa, bottomFt: S.bottom, t: S.frame })) { mouthLure(f, p.x, p.y, ang, f.depth); continue; }
      if (uwReady(SPECIES[f.sp].id) && drawUwFish(f, f.lb, p.x, p.y, ang, streakLen(f.lb, persp(f.d)), f.depth, f.water, f.turn, fa)) continue;   // sprite fish
      const st = streak(f.pose, f.side, ang, streakLen(f.lb, persp(f.d)), 'deep', f.sp, f.water, girthFor(f.lb));
      ctx.save(); ctx.globalAlpha = FADE[f.kind === 1 ? 1 : 0] * shadeMul(p);
      ctx.drawImage(st.c, Math.round(p.x - st.hx), Math.round(p.y - st.hy)); ctx.restore();
    }
    // fish: pale see-through streak in 4 snapped poses (look taken from the original, our drawing)
    if (f && S.enc) {
      const p = sink(toScreen(f.x, f.d), f.depth);
      if (near(p)) {
        const ang = headingOf(f);                                                  // head-up = 0, clockwise; held when nearly still
        if (ROMSHADOW) { const sil = silhouette(S.enc.sp, S.enc.lb, ang, persp(f.d)); ctx.drawImage(sil, Math.round(p.x - sil.width / 2), Math.round(p.y - sil.height / 2)); }
        else {
          const turn = f.prevAng == null ? 0 : Math.atan2(Math.sin(ang - f.prevAng), Math.cos(ang - f.prevAng));
          f.prevAng = ang; f.turn = (f.turn || 0) * 0.85 + turn;
          if (!(--f.poseT > 0)) {
            const moving = Math.hypot(f.vx, f.vd) > 0.05;
            if (Math.abs(f.turn) > 0.35) { f.pose = POSE.HOOK; f.side = Math.sign(f.turn); f.poseT = 10; }
            else { f.pose = moving ? POSE.SLIGHT : POSE.STRAIGHT; f.side = -(f.side || 1); f.poseT = moving ? 14 : 30; }
          }
          if (f.poseT % 10 === 0 || !f.water) f.water = waterAt(p.x, p.y);
          const shake = S.mode === 'nibble' || S.mode === 'bite' ? 1 : 0;   // mouthing the lure: a slight shiver
          const jx = shake * (r() - 0.5) * 1.4, jy = shake * (r() - 0.5) * 1.4, ja = shake * (r() - 0.5) * 0.12;
          if (!(ROMFISH && drawRomFish(f, S.enc.lb, p.x + jx, p.y + jy, ang, f.depth, { mode: shake ? 'mouth' : 'swim', speed: Math.hypot(f.vx || 0, f.vd || 0), alpha: shadeMul(p), bottomFt: S.bottom, t: S.frame })) && !(uwReady(SPECIES[S.enc.sp].id) && drawUwFish(f, S.enc.lb, p.x + jx, p.y + jy, ang + ja, streakLen(S.enc.lb, persp(f.d)), f.depth, f.water, f.turn, shadeMul(p)))) {
          const st = streak(f.pose, f.side, ang, streakLen(S.enc.lb, persp(f.d)), 'deep', S.enc.sp, f.water, girthFor(S.enc.lb));
          ctx.save(); ctx.globalAlpha = fadeStep(f) * shadeMul(p);
          ctx.drawImage(st.c, Math.round(p.x - st.hx), Math.round(p.y - st.hy)); ctx.restore(); }
        }
      }
    }
    // fight fish
    let end = null;
    if (S.mode === 'fight' && S.F) {
      const F = S.F, p = sink(toScreen(F.x, F.d), F.surf ? 0 : 3), s = persp(F.d);
      if (near(p)) {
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
          if (ROMFISH && (() => { const toBoat = Math.atan2(-F.x * k(F.d), -F.d * ky()), want = (F.run ? toBoat + Math.PI + F.dir * 0.5 : toBoat) + Math.sin(S.frame * 0.15 + F.seed) * 0.25;
            const dA = Math.atan2(Math.sin(want - (F.angS ?? want)), Math.cos(want - (F.angS ?? want))); F.angS = (F.angS ?? want) + Math.max(-0.07, Math.min(0.07, dA));
            const thrash = !F.run && !input.down.A && (S.frame + (F.seed | 0)) % 96 < 10;     // between runs, not while being reeled: a short burst of curls
            S.lineEnd = { x: p.x * Z, y: p.y * Z };
            const ok = drawRomFish(F, F.lb, p.x, p.y, F.angS, 3, { mode: thrash ? 'thrash' : 'swim', speed: F.run ? 0.2 : 0.06, alpha: shadeMul(p), bottomFt: S.bottom, t: S.frame });
            const id = LURES[state.lureIdx].id;                                   // the lure stays in its mouth
            const lr = rowFor(Math.sin(F.angS), -Math.cos(F.angS)), lh = (lureCentre(id, lr).len || 16) * (Z >= 1.25 ? 1 : 1.75) * 0.4;
            if (ok && LURE_ART[id]) drawLure(id, p.x + Math.sin(F.angS) * lh, p.y - Math.cos(F.angS) * lh, lr, true, { centred: true, depthFt: 3, water: F.water, scale: Z >= 1.25 ? 1 : 1.75 });
            return ok; })()) { /* ROM fish */ }
          else if (uwReady(SPECIES[F.sp].id)) {                               // sprite fish: turn smoothly toward the thrash heading, kick faster
            // as in the original: a steady heading with a little wobble — away (and to the side) on a run,
            // otherwise nose toward the boat, being led in
            const toBoat = Math.atan2(-F.x * k(F.d), -F.d * ky()), want = (F.run ? toBoat + Math.PI + F.dir * 0.5 : toBoat) + Math.sin(S.frame * 0.15 + F.seed) * 0.25;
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
    ctx.restore();                                                            // end of the fish clip
    if (fx('xray') && state.weather === 6 && ROMFISH) {                      // experiment: lightning lights the bottom, fish show as silhouettes
      const k = Math.max(0, 1 - (performance.now() - stormFlash()) / 450);
      if (k > 0.02) {
        xrayLight(VW, split() ? VU : VU + VPANEL, k);
        for (const f of S.pop || []) { const p = sink(toScreen(f.x, f.d), f.depth); drawRomFish(f, f.lb, p.x, p.y, headingOf(f), f.depth, { sil: Math.min(1, k * 1.6), t: S.frame }); }
      }
    }
    if (RIPPLES && S.sc && [3, 4, 6].includes(state.weather)) {              // live ripples bend the water: rain only (light rain, rain, storm)
      const L = S.lure;
      if (L && S.mode === 'retrieve' && S.frame % 3 === 0 && (S.lureSpd || 0) > 0.01) rdrop(L.x, L.d, (L.depth || 0) < 0.5 ? 1.6 : 1, (L.depth || 0) < 0.5 ? 0.9 : 0.25);
      for (const f of S.pop || []) if ((f.depth || 9) < 1.5 && S.frame % 5 === 0 && Math.hypot(f.vx || 0, f.vd || 0) > 0.02) rdrop(f.x, f.d, 1.3, 0.35);
      if (S.F && S.mode === 'fight' && S.frame % 4 === 0) rdrop(S.F.x, S.F.d, S.F.surf ? 3 : 1.5, S.F.surf ? 2.2 : 0.6);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      rippleFrame(Math.round(VW * Z), Math.round((split() ? VU : VU + VPANEL) * Z), S.camX, S.camY, Z, wind, [3, 4, 6].includes(state.weather));
      ctx.restore();
    }
    // pads, flowers, stumps (+ ripple plane on deepwater scenes) go over fish shadows. A sunk lure is drawn
    // before them (it can pass under pads); a lure on top or in the air after.
    const lureNow = !(S.mode === 'fight' && S.F) && S.lure, sunk = lureNow && S.mode !== 'casting' && (S.lure.depth || 0) >= 0.5;
    const drawLureNow = () => {
      const L = S.lure, lift = S.mode === 'casting' ? Math.sin(L.t * Math.PI) * (18 + L.td * 0.5) : 0;
      const sunkL = S.mode !== 'casting' && (L.depth || 0) >= 0.5;
      const end = D2 ? (sunkL ? sink(toScreen(L.x, L.d, lift), 0) : toScreen(L.x, L.d, lift)) : sink(toScreen(L.x, L.d, lift), S.mode === 'casting' ? 0 : L.depth || 0);
      S.lineEnd = { x: end.x * Z, y: end.y * Z };                       // for the line experiment (screen px)
      const crank = LURES[state.lureIdx].id === 'crank' && _img('fx/crankbait');
      // F: mid-flight the lure is nearer the camera → drawn bigger (up to 2.5× at the top of the arc), whole-pixel steps
      const big = (Z >= 1.25 ? 1 : 1.75) * (S.mode === 'casting' ? 1 + Math.round(Math.sin(L.t * Math.PI) * 3) / 2 : 1);   // drawn large enough to read, like the original
      // heading from screen movement; water sampled every 10 frames under the lure
      const gnd = { x: sceneX(L.x, L.d), y: sceneY(L.d) };    // heading from travel in scene space (no arc lift, no camera)
      // slow reels move < 1 px a frame, so measure from an anchor and re-anchor every 1.5 px
      if (L.sx == null) { L.sx = gnd.x; L.sy = gnd.y; }
      if (Math.hypot(gnd.x - L.sx, gnd.y - L.sy) > 1.5) { L.row = rowFor(gnd.x - L.sx, gnd.y - L.sy); L.movedAt = S.frame; L.sx = gnd.x; L.sy = gnd.y; }
      if (S.mode !== 'casting' && (S.frame % 10 === 0 || !L.water)) L.water = waterAt(end.x, end.y);
      const moving = S.frame - (L.movedAt || -99) < 20, id = LURES[state.lureIdx].id;
      const inMouth = (S.mode === 'nibble' || S.mode === 'bite') && S.fish && S.fish.ang != null && LURE_ART[id];
      if (inMouth) {                                                       // mouthed: in line with the fish, back end in its mouth, nose out
        const a = S.fish.ang, row = rowFor(Math.sin(a), -Math.cos(a)), half = (lureCentre(id, row).len || 16) * big * 0.4;
        if (end.vis) drawLure(id, end.x + Math.sin(a) * half, end.y - Math.cos(a) * half, row, true, { centred: true, depthFt: L.depth || 0, water: L.water, scale: big });
      } else
      if (end.vis && LURE_ART[id] && drawLure(id, end.x, end.y, L.row || 0, moving || S.mode === 'casting', { centred: true, depthFt: L.depth || 0, water: L.water, scale: big, air: S.mode === 'casting', bed: S.sc.depthAt ? S.sc.depthAt(end.x + S.camX, end.y + S.camY) : 1 })) { /* drawn */ }
      else if (end.vis) { ctx.save(); ctx.translate(Math.round(end.x), Math.round(end.y)); ctx.scale(big, big);
        if (crank) { ctx.rotate(Math.atan2(L.x, L.d)); ctx.drawImage(crank, -4, -8); }
        else art(`lures/${LURES[state.lureIdx].id}_s`, -4, -4, (x, y) => { ctx.fillStyle = state.color ? '#c0a060' : '#ff4040'; ctx.fillRect(x + 2, y + 2, 4, 4); });
        ctx.restore(); }
    };
    if (sunk) drawLureNow();
    waterLayer(wind);                                                         // green water over everything underwater
    flushTopUw();                                                             // fish in the top 2 ft: above it, clearer
    const TREES = S.spot.habitat === 'laydown' || /deadfall|snag|canopy|wood/.test(S.spot.id + (S.spot.kind || ''));
    if (DFX) { drawMid(S.camX, S.camY, VW, VU, S.frame, state.weather, hour); drawCanopyShade(S.camX, S.camY, baseX(), base(), VW, VU, S.frame, wind, TREES); }
    else surfaceLines(wind);                                                  // the water's ripple lines over the fish (depth pass: once, with the props)
    if (DFX) drawSky(S.sc, S.camX, S.camY, VW, VU, S.frame, wind, state.weather, hour, y => LC() ? (S.sc.anchor[1] - y) / PXFT : fieldToFt(0, y).d);
    drawObjects(S.sc, S.camX, S.camY, 0, VU, S.frame, wind, VW, 'over');
    // fish breaking the surface: above water and pads, under overhanging cover (fg)
    if (S.mode === 'fight' && S.F && S.F.surf) {
      const F = S.F, s = F.surf;
      if (s.rom) {
        if (romSurfDone(s)) { F.x += s.landPx / k(F.d); F.surf = null; F.poseT = 0; }
        else { const p = toScreen(F.x, F.d); if (p.vis) drawRomSurface(s, p.x, p.y); }
      } else {
      const fr = surfaceFrame(s, s.until);
      if (fr < 0) {                                             // clip over: back underwater where it landed
        if (s.clip === 'jump') F.x += reentryPx(s, s.scale || 1) / k(F.d);
        F.surf = null; F.poseT = 0;
      } else {
        const p = toScreen(F.x, F.d);
        if (!s.scale) s.scale = Math.max(0.75, Math.min(1.5, Math.round(streakLen(F.lb, persp(F.d)) / profileLen(s.id) * 4) / 4));
        if (p.vis) drawSurface(s, fr, p.x, p.y, s.scale, waterAt(p.x, p.y), S.sc.depthAt ? S.sc.depthAt(p.x + S.camX, p.y + S.camY) : 1);
      }
      }
    }
    if (lureNow && !sunk) drawLureNow();
    // foreground overlay (branches, near reeds) sits in front of lure / fish
    if (S.sc.fg) { drawFg(S.sc, S.camX, S.camY, 0, VU, VW); drawFg(S.sc, baseX(), b + VU, VU, VPANEL, VW); }
    if (S.wild) drawWildlife(S.wild, (x, d) => toScreen(x, d), S.frame);   // experiment: loons, heron, dragonflies
    if (fx('mist') || fx('all')) drawMist(S.camX, S.camY, baseX(), base(), VW, split() ? VU : VU + VPANEL, S.frame, state.localHour ? state.localHour() : 12, state.weather);   // experiment: mist above the water
    if (DFX) drawNear(S.sc, S.camX, S.camY, baseX(), base(), VW, VU, S.frame, wind, TREES);
    // split line: drawn once the action has left the player panel
    if (split()) { ctx.fillStyle = '#000'; ctx.fillRect(0, VU - 1, VW, 3); }
    ctx.restore();
    // angler at 2× in the panel (rod under torso, head on top)
    ctx.save(); ctx.scale(2, 2);
    if (!(angler8Ready(state.profile.look) && drawAngler8(state.profile.look, angler8Frame(), W / 4, (H + 26) / 2)))
      S.tip = drawRear(state.profile.look, anglerPose(), W / 4, (H + 26) / 2, null, pullingBack() ? Math.max(1.2, Math.max(0, S.tension) / 50) : S.mode === 'fight' ? Math.max(0, S.tension) / 50 : 0);
    ctx.restore();
    if (fx('line') && S.tip && S.lineEnd && S.mode !== 'aim') drawLine({ x: S.tip.x * 2, y: S.tip.y * 2 }, S.lineEnd, S.mode === 'fight' ? S.tension : 25, wind, S.frame);   // experiment: the line
    // no fishing line drawn (as in the original): rod + tension meter carry the fight
    // aim + power
    if (S.mode === 'aim' && !snapping) {
      // small red arrow out from the rod, pointing where the cast goes
      const ax = W / 2 + Math.sin(S.aim) * 40, ay = U - 4 - Math.cos(S.aim) * 26, ca = Math.cos(S.aim), sa = Math.sin(S.aim);
      const pt = (f, s2) => [Math.round(ax + sa * f + ca * s2), Math.round(ay - ca * f + sa * s2)];
      ctx.fillStyle = '#ff2020'; ctx.beginPath();
      for (const [x, y] of [pt(6, 0), pt(-1, -5), pt(1, -1.5), pt(-6, -1.5), pt(-6, 1.5), pt(1, 1.5), pt(-1, 5)]) ctx.lineTo(x, y);
      ctx.closePath(); ctx.fill();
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
    if (fx('grade')) { const hq = new URLSearchParams(location.search).get('hour'); gradeFX(W, H, hq != null ? +hq : (state.localHour ? state.localHour() : 12), W / 2 + 14, H - 70, S.frame, state.weather); if (state.weather >= 6) skyOverlay(W, H, state.weather); }   // experiment: time-of-day grading
    else skyOverlay(W, H, state.weather);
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
    if (S.ranger && performance.now() < S.ranger.until && !snapping) speech(S.ranger.text, 40, H - 52, W - 44, 4, S.ranger.emote);
    if (!snapping) drawRanger(40, 42, W - 80, 'fish');
    pause.draw();
  },
};
