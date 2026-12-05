// The theme song. Plays as soon as the game opens (or on the first key/tap if the browser blocks it).
// First launch ever: it plays all the way through, into the tournament. Every launch after that, it fades out
// when you pick START TODAYS TOURNAMENT. It also plays over the weigh-in results. Routed through the sound
// master, so M mutes it too.
import { connectMusic } from './sound.js';

const KEY = 'bassgame.launched';
let first = true;
try { first = !localStorage.getItem(KEY); localStorage.setItem(KEY, '1'); } catch {}
export const firstLaunch = () => first;

let el = null, fadeT = null, wanted = false;
function audio() {
  if (el) return el;
  el = new Audio(); el.preload = 'auto'; el.loop = false;
  el.src = el.canPlayType('audio/ogg; codecs="vorbis"') ? 'assets/music/theme.ogg' : 'assets/music/theme.mp3';
  connectMusic(el);
  return el;
}
function tryPlay() { if (!wanted) return; const a = audio(); a.play().catch(() => {}); }
if (typeof window !== 'undefined') { window.addEventListener('keydown', tryPlay); window.addEventListener('pointerdown', tryPlay); }

export function playTheme(fromStart = false) {
  const a = audio(); clearInterval(fadeT); a.volume = 1; wanted = true;
  if (fromStart) a.currentTime = 0;
  a.play().catch(() => {});                       // blocked until the first key or tap; tryPlay retries then
}
export function stopTheme(ms = 1500) {
  wanted = false; if (!el || el.paused) return;
  const a = el, v0 = a.volume, t0 = performance.now(); clearInterval(fadeT);
  fadeT = setInterval(() => { const k = (performance.now() - t0) / ms; if (k >= 1) { clearInterval(fadeT); a.pause(); a.volume = 1; } else a.volume = v0 * (1 - k); }, 50);
}
export const themePlaying = () => !!el && !el.paused;
