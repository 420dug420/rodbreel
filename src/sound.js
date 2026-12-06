// Sound: Web Audio. One context, every sound decoded once. Loops are named channels that fade in/out and can
// change speed (playbackRate); one-shots vary pitch a little. Sound starts after the first key or tap (browser rule).
// M mutes (remembered). MP3 adds silent padding at both ends, so loops trim it off and loop on the real audio.
const FILES = ['amb_wind', 'amb_rain', 'reel', 'reel_load', 'drag', 'motor_idle', 'motor_run', 'bump', 'splash_s', 'splash_m', 'splash_b', 'thunder', 'swish', 'loon_1', 'loon_2', 'loon_3', 'loon_4', 'crowd_small', 'crowd_mid', 'crowd_big'];
const VOL = { amb_wind: 0.4, amb_rain: 0.45, reel: 0.7, reel_load: 0.8, drag: 0.8, motor_idle: 0.32, motor_run: 0.32, bump: 0.9, splash_s: 0.8, splash_m: 0.9, splash_b: 1, thunder: 0.9, swish: 0.7, loon_1: 0.8, loon_2: 0.8, loon_3: 0.8, loon_4: 0.8, crowd_small: 0.9, crowd_mid: 0.9, crowd_big: 1 };
// loons across the lake: one every 25-70 s while on the water (not in storms or rain), random call, random pitch
let loonAt = 0;
export function loons(weather) {
  const now = performance.now();
  if (!loonAt) loonAt = now + 8000 + Math.random() * 15000;
  if (now < loonAt) return;
  loonAt = now + 25000 + Math.random() * 45000;
  if ([4, 6].includes(weather)) return;
  sfx('loon_' + (1 + Math.floor(Math.random() * 4)), { vol: 0.6 + Math.random() * 0.4, pitch: 0.92 + Math.random() * 0.16 });
}
let ac = null, master = null, sfxBus = null, musicBus = null, buf = {}, loops = {}, muted = false;
let vols = { sfx: 0.8, music: 0.7 };                 // Esc → SOUND sliders, remembered
try { muted = localStorage.getItem('bassgame.mute') === '1'; Object.assign(vols, JSON.parse(localStorage.getItem('bassgame.vol') || '{}')); } catch {}
export const getVolume = k => vols[k];
export function setVolume(k, v) {
  vols[k] = Math.max(0, Math.min(1, Math.round(v * 10) / 10));
  try { localStorage.setItem('bassgame.vol', JSON.stringify(vols)); } catch {}
  const bus = k === 'music' ? musicBus : sfxBus; if (bus) bus.gain.setTargetAtTime(vols[k], ac.currentTime, 0.05);
}

function ctx() {
  if (ac) return ac;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ac = new AC(); master = ac.createGain(); master.gain.value = muted ? 0 : 1; master.connect(ac.destination);
  sfxBus = ac.createGain(); sfxBus.gain.value = vols.sfx; sfxBus.connect(master);
  musicBus = ac.createGain(); musicBus.gain.value = vols.music; musicBus.connect(master);
  return ac;
}
// trim MP3 encoder padding (near-silent samples at the ends) so a loop has no gap
function trimmed(b) {
  const d = b.getChannelData(0); let s = 0, e = d.length - 1;
  while (s < d.length && Math.abs(d[s]) < 2e-4) s++;
  while (e > s && Math.abs(d[e]) < 2e-4) e--;
  return [s / b.sampleRate, (e + 1) / b.sampleRate];
}
export async function loadSounds() {
  const c = ctx(); if (!c) return;
  await Promise.all(FILES.map(async n => {
    try { const r = await fetch(`assets/sfx/${n}.mp3${window.__V ? '?v=' + window.__V : ''}`); const b = await c.decodeAudioData(await r.arrayBuffer()); buf[n] = { b, span: trimmed(b) }; } catch {}
  }));
}
const unlock = () => { const c = ctx(); if (c && c.state !== 'running') c.resume(); };
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', e => {
    unlock();
    if (e.code === 'KeyM' && !(window.__input && window.__input.chatOpen)) { muted = !muted; try { localStorage.setItem('bassgame.mute', muted ? '1' : '0'); } catch {} if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ac.currentTime, 0.05); }
  });
  window.addEventListener('pointerdown', unlock);
}
export const isMuted = () => muted;
// music: an <audio> element routed through the same master volume (so M mutes it)
export function connectMusic(el) {
  const c = ctx(); if (!c) return;
  try { const src = c.createMediaElementSource(el); const g = c.createGain(); g.gain.value = 0.85; src.connect(g); g.connect(musicBus); } catch {}
}

// one-shot. opts: { vol, pitch } — pitch varies ±4% by default
export function sfx(name, opts = {}) {
  const c = ac, s = buf[name]; if (!c || !s || c.state !== 'running') return;
  const src = c.createBufferSource(); src.buffer = s.b;
  src.playbackRate.value = (opts.pitch || 1) * (0.96 + Math.random() * 0.08);
  const g = c.createGain(); g.gain.value = (VOL[name] || 1) * (opts.vol ?? 1);
  src.connect(g); g.connect(sfxBus); src.start(0, s.span[0]);
}
// loop channel: loop(name, vol, rate) keeps it playing at that volume / speed (call every frame or when it changes);
// loop(name, 0) fades it out and stops it
export function loop(name, vol = 1, rate = 1) {
  const c = ac, s = buf[name]; if (!c || !s) return;
  let L = loops[name];
  if (vol <= 0) { if (L && !L.stopping) { L.stopping = true; L.g.gain.setTargetAtTime(0, c.currentTime, 0.12); setTimeout(() => { try { L.src.stop(); } catch {} }, 700); delete loops[name]; } return; }
  if (!L) {
    const src = c.createBufferSource(); src.buffer = s.b; src.loop = true; src.loopStart = s.span[0]; src.loopEnd = s.span[1];
    const g = c.createGain(); g.gain.value = 0; src.connect(g); g.connect(sfxBus);
    src.start(0, s.span[0] + Math.random() * (s.span[1] - s.span[0]) * (name.startsWith('amb') ? 1 : 0));   // ambience starts at a random point
    L = loops[name] = { src, g, vol: -1, rate: -1 };
  }
  const v = vol * (VOL[name] || 1);
  if (Math.abs(v - L.vol) > 0.01) { L.g.gain.setTargetAtTime(v, c.currentTime, 0.15); L.vol = v; }
  if (Math.abs(rate - L.rate) > 0.01) { L.src.playbackRate.setTargetAtTime(rate, c.currentTime, 0.1); L.rate = rate; }
}
// stop everything except the listed loops (used when changing screens)
export function only(...keep) { for (const n of Object.keys(loops)) if (!keep.includes(n)) loop(n, 0); }
if (typeof window !== 'undefined') window.__soundLoops = () => Object.fromEntries(Object.entries(loops).map(([k, v]) => [k, Math.round(v.vol * 100) / 100]));   // debug
