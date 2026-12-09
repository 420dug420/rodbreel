// Overhead lake: drive the boat on the hand-off map, see other anglers, read the spot, open the menu, cast.
import { ctx, text, box, input, go, art, getImage, panel, UI, snapping } from '../engine.js';
import { CONFIG } from '../config.js';
import { state } from '../state.js';
import { lake, loadLake, boatOk, fishOk } from '../lakemap.js';
import { fxList } from '../fx.js';
import { LAKES, OPEN_WATER, spotAt, spotType, SPOTS } from '../shared/lakes.js';
import { waterTemp } from '../shared/bite.js';
import { weatherAt, spotFishNow } from '../shared/population.js';
import { others, sendPresence, prune, connect } from '../net/net.js';
import { topHud, speech, skyOverlay } from './hud.js';
import { tip, maybeHint, drawRanger } from '../tutorial.js';
import { sfx, loop, loons } from '../sound.js';
import { drawFeed } from '../chat.js';
import { makePause } from './pause.js';
import { hashStr, rng } from '../shared/rules.js';
const WQ = typeof location !== 'undefined' && /test\.html|[?&]dev/.test(location.href) ? new URLSearchParams(location.search).get('weather') : null;   // test page: ?weather=0-7 forces it

const W = CONFIG.W, H = CONFIG.H;
const HEADINGS = { north: -Math.PI / 2, south: Math.PI / 2, east: 0, west: Math.PI };
const fx = fxList();
let loaded = null, pause = null, frame = 0, cam = { x: 0, y: 0 }, msg = null, msgT = 0, lastSpot = null, err = null;

function drawBoat(x, y, a, moving, name) {
  const sx = Math.round(x - cam.x), sy = Math.round(y - cam.y);
  if (sx < -40 || sy < -40 || sx > W + 40 || sy > H + 40) return;
  const ok = art(moving ? 'boat/top_run' : 'boat/top', sx, sy, null, { rot: a + Math.PI / 2 });
  if (!ok) {
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
    ctx.fillStyle = '#c03030'; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-10, -7); ctx.lineTo(-10, 7); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  if (name) { text(name, sx - name.length * 3 + 1, sy - 25, '#000'); text(name, sx - name.length * 3, sy - 26, '#fff'); }
}

// Depth finder (bottom-right), SNES fish-finder style: a chart that scrolls right to left a column at a time.
// Bottom depth comes from where the boat is: the nearby spot's water (pads shallow, docks/timber medium, rock and
// open water deep) blended with a smooth wobble, so it changes gradually as you drive. Over a spot, the day's fish
// show as little arches at their depth now and then, bigger fish bigger marks.
const BOTTOM = [6, 14, 26];
const SON = { cols: [], t: 0, fish: null, fishId: null, fishT: 0 };
const smooth = (x, y) => Math.sin(x * 0.011) * Math.cos(y * 0.009) + 0.5 * Math.sin((x + y) * 0.023 + 1.7);   // -1.5 .. 1.5, gentle
function bottomAt(b, spot) {
  const layer = SPOTS[spotType(spot)].layer, base = BOTTOM[layer];
  const open = 22, near = spot && spot.cx != null ? Math.max(0, 1 - Math.hypot(b.x - spot.cx, b.y - spot.cy) / (Math.max(spot.rx, spot.ry) * 3)) : 0;
  return Math.max(3, Math.min(29, open + (base - open) * near + smooth(b.x, b.y) * 2.5));
}
function sonar(spot, b) {
  const x = W - 74, y = H - 66, w = 72, h = 64, gx = x + 4, gy = y + 12, gw = w - 24, gh = h - 16;
  panel(x, y, w, h);
  if (spot && SON.fishId !== spot.id || performance.now() - SON.fishT > 5000) {
    SON.fishId = spot && spot.id; SON.fishT = performance.now();
    SON.fish = spot && spot.cx != null ? spotFishNow(state.tid, state.lakeId, spot).map(f => { const q = rng(hashStr(f.id + 'd')); return { lb: f.lb, at: q() } }) : [];
  }
  const depth = bottomAt(b, spot);
  if (++SON.t % 4 === 0 || !SON.cols.length) {                 // a new column every 4 frames, newest on the right
    const marks = (SON.fish || []).filter(() => Math.random() < 0.035).map(f => ({ d: 1.5 + f.at * Math.max(1, depth - 3), big: f.lb >= 5 }));
    SON.cols.push({ d: depth, marks }); if (SON.cols.length > gw) SON.cols.shift();
  }
  const py = d => gy + Math.round(d / 30 * (gh - 1));
  ctx.fillStyle = '#0c2430'; ctx.fillRect(gx, gy, gw, gh);                               // water
  SON.cols.forEach((c, i) => {
    const cx = gx + gw - SON.cols.length + i, by = py(c.d);
    ctx.fillStyle = '#6a5030'; ctx.fillRect(cx, by, 1, gy + gh - by);                    // bottom
    ctx.fillStyle = '#e0b060'; ctx.fillRect(cx, by, 1, 1);                               // bottom line
  });
  ctx.fillStyle = '#ff5030';
  SON.cols.forEach((c, i) => c.marks.forEach(m => {                                      // fish arches
    const cx = gx + gw - SON.cols.length + i, my = py(m.d);
    if (m.big) { ctx.fillRect(cx - 2, my + 1, 1, 1); ctx.fillRect(cx - 1, my, 3, 1); ctx.fillRect(cx + 2, my + 1, 1, 1); }
    else { ctx.fillRect(cx - 1, my + 1, 1, 1); ctx.fillRect(cx, my, 1, 1); ctx.fillRect(cx + 1, my + 1, 1, 1); }
  }));
  ctx.fillStyle = '#4a7080'; for (const d of [10, 20]) for (let k = 0; k < gw; k += 3) ctx.fillRect(gx + k, py(d), 1, 1);   // depth lines
  text(`${Math.round(depth)}FT`, gx, y + 3, '#e0b060');
  for (const d of [0, 10, 20, 30]) text(String(d), x + w - 18, Math.min(y + h - 10, Math.max(gy, py(d) - 3)), '#e08020');
}

export const lakeScreen = {
  isGame: true,
  async enter() {
    tip('lake_welcome'); tip('lake_drive'); tip('lake_cast');
    pause = pause || makePause(this, 'cast'); pause.open = false;
    if (loaded !== state.lakeId) {
      loaded = state.lakeId; lake.img = null; err = null;
      try { await loadLake(state.lakeId); } catch (e) { err = e.message; return; }
      const L = LAKES[state.lakeId];
      Object.assign(state.boat, { x: L.spawn[0], y: L.spawn[1], a: HEADINGS[L.heading] ?? Math.PI / 2, v: 0, leftSlip: false });
      connect();
    }
  },
  spot() { return spotAt(state.lakeId, state.boat.x, state.boat.y) || OPEN_WATER; },
  temp() { return waterTemp(state.lakeId, this.spot(), state.localHour(), state.weather, state.tid); },
  inSlip() { const r = LAKES[state.lakeId].ret, b = state.boat; return b.x >= r[0] && b.y >= r[1] && b.x < r[0] + r[2] && b.y < r[1] + r[3]; },
  update() {
    maybeHint();
    state.weather = WQ != null ? +WQ : weatherAt(state.tid, state.localHour());
    if (!lake.img) return;
    const b = state.boat;
    if (pause.update()) { sendPresence('idle'); return; }
    // driving: up throttle, down brake/reverse, left/right steer (turning needs a little way on)
    const turn = (input.down.left ? -1 : 0) + (input.down.right ? 1 : 0);
    b.a += turn * 0.04 * Math.min(1, 0.25 + Math.abs(b.v) / 1.5);
    if (input.down.up) b.v = Math.min(2.0, b.v + 0.035);
    else if (input.down.down) b.v = Math.max(-0.6, b.v - 0.06);
    else b.v *= 0.985;
    const nx = b.x + Math.cos(b.a) * b.v, ny = b.y + Math.sin(b.a) * b.v;
    if (boatOk(nx, ny)) { b.x = nx; b.y = ny; }
    else if (boatOk(nx, b.y) && Math.abs(nx - b.x) > 0.05) { b.x = nx; b.v *= 0.92; }          // glide along the shore instead of sticking
    else if (boatOk(b.x, ny) && Math.abs(ny - b.y) > 0.05) { b.y = ny; b.v *= 0.92; }
    else { if (Math.abs(b.v) > 0.3) sfx('bump', { vol: Math.min(1, Math.abs(b.v) / 1.5) }); b.v *= -0.25; }     // bump: mask already includes hull clearance
    // other players' boats are solid: overlapping hulls push apart and the bump knocks your speed back
    for (const [id, o] of others) {
      if (id === state.profile.id || o.x == null) continue;
      const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy);
      if (d > 0 && d < 22) { const px = b.x + dx / d * (22 - d), py = b.y + dy / d * (22 - d); if (boatOk(px, py)) { b.x = px; b.y = py; } if (Math.abs(b.v) > 0.3) sfx('bump', { vol: 0.8 }); b.v *= -0.3; }
    }
    if (Math.abs(b.v) < 0.02) b.v = 0;
    // sound: ambience (+ rain); motor idles when stopped, runs up in pitch with speed
    loop('amb_wind', state.weather === 5 ? 1.8 : state.weather === 6 ? 1.4 : 1); loons(state.weather); loop('amb_rain', [3, 4, 6].includes(state.weather) ? (state.weather === 6 ? 1.3 : 1) : 0); loop('reel', 0); loop('reel_load', 0); loop('drag', 0);
    { const sp = Math.min(1, Math.abs(b.v) / 2); loop('motor_idle', sp < 0.05 ? 1 : Math.max(0, 0.6 - sp)); loop('motor_run', sp < 0.05 ? 0 : 0.35 + 0.65 * sp, 0.8 + 0.4 * sp); }
    // marina slip: arm after first leaving, trigger when stopped inside
    if (!this.inSlip()) b.leftSlip = true;
    else if (b.leftSlip && b.v === 0) { b.leftSlip = false; msg = 'BACK AT THE MARINA. YOUR CATCHES ALREADY COUNT; FISH ON UNTIL 9 PM.'; msgT = 300; go(window.screens.livewell, { back: this }); return; }
    // spot change while stopped → guide tip
    const s = this.spot();
    if (b.v === 0 && s.id !== lastSpot) { lastSpot = s.id; msg = SPOTS[spotType(s)].tip; msgT = 240; }
    if (msgT > 0) msgT--;
    if (input.pressed.A || input.pointer?.tap) return this.startFishing();
    frame++; fx.step();
    if (Math.abs(b.v) > 0.5 && frame % 6 === 0) fx.add('wake', b.x - Math.cos(b.a) * 16, b.y - Math.sin(b.a) * 16, { until: 500 });
    if (frame % 10 === 0) { const x = cam.x + Math.random() * W, y = cam.y + Math.random() * H; if (fishOk(x, y)) fx.add('glint', x, y); }
    if ([3, 4, 6].includes(state.weather) && Math.random() < 0.6) { const x = cam.x + Math.random() * W, y = cam.y + Math.random() * H; if (fishOk(x, y)) fx.add('rain', x, y); }
    sendPresence(b.v ? 'driving' : 'idle'); prune();
    cam.x = Math.max(0, Math.min(lake.w - W, b.x - W / 2));
    cam.y = Math.max(0, Math.min(lake.h - H, b.y - H / 2));
  },
  // one button: stop and drop into this spot's close-up scene
  startFishing() {
    state.boat.v = 0;
    go(window.screens.fishing, { spot: this.spot(), tempF: this.temp() }, { fade: true });
  },
  draw() {
    if (err) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); text(err, 8, 120, '#f66'); return; }
    if (!lake.img) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); text('LOADING LAKE...', W / 2 - 45, H / 2); return; }
    ctx.drawImage(lake.img, Math.round(cam.x), Math.round(cam.y), W, H, 0, 0, W, H);
    fx.draw((x, y) => ({ x: x - cam.x, y: y - cam.y, vis: x > cam.x - 32 && y > cam.y - 32 && x < cam.x + W + 32 && y < cam.y + H + 32 }));
    for (const [id, o] of others) if (id !== state.profile.id) drawBoat(o.x, o.y, o.a, o.v > 0.1, null);
    const b = state.boat; drawBoat(b.x, b.y, b.a, Math.abs(b.v) > 0.1, null);
    // shoreline cover + tree crowns sit above the boats (hand-off layer order)
    if (lake.over) ctx.drawImage(lake.over, Math.round(cam.x), Math.round(cam.y), W, H, 0, 0, W, H);
    for (const [id, o] of others) if (id !== state.profile.id && o.name) { const sx = Math.round(o.x - cam.x), sy = Math.round(o.y - cam.y); text(o.name, sx - o.name.length * 3 + 1, sy - 25, '#000'); text(o.name, sx - o.name.length * 3, sy - 26, '#fff'); }
    skyOverlay(W, H, state.weather, state.boat.x - cam.x, state.boat.y - cam.y);
    if (snapping) return;
    topHud(this.temp());
    drawFeed(6, 34, W - 90, H - 110);
    art(`ui/weather_${state.weather}`, 4, 22, (x, y) => { ctx.fillStyle = state.weather < 2 ? '#f06020' : '#a0a8b0'; ctx.beginPath(); ctx.arc(x + 10, y + 10, 8, 0, Math.PI * 2); ctx.fill(); });
    const mins = state.minutesToClose();
    void mins;
    // spot card: the spot's own cover art, cut from the lake map
    const s = this.spot();
    sonar(s, b);
    {
      box(2, H - 66, 72, 64, '#d0e8f8', '#4090e0');
      if (s.cover) { const [cx, cy, cw, ch] = s.cover, k = Math.min(64 / cw, 44 / ch); ctx.drawImage(lake.img, cx, cy, cw, ch, 6 + (64 - cw * k) / 2, H - 62 + (44 - ch * k) / 2, cw * k, ch * k); }
      else { ctx.drawImage(lake.img, Math.round(b.x - 40), Math.round(b.y - 28), 80, 56, 6, H - 62, 64, 44); }
      text(s.name.slice(0, 11), 7, H - 15, UI.cream);
    }
    if (msgT > 0 && msg && !pause.open) speech(msg, 78, H - 54, W - 160);
    drawRanger(40, 42, W - 80, 'lake');
    pause.draw();
  },
};
