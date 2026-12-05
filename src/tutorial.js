// The Ranger: first-time onboarding through her text box, then a random hint now and then.
// Each onboarding tip shows once (remembered in this browser); tips queue and show one at a time, timed.
import { speech } from './screens/hud.js';

const KEY = 'bassgame.tutorial.v1';
let seen;
try { seen = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { seen = new Set(); }
if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('tutorial')) seen.clear();   // ?tutorial replays the onboarding
const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...seen])); } catch {} };

export const TIPS = {
  lake_welcome: "WELCOME TO DEER CREEK! I'M THE RANGER. TODAY'S TOURNAMENT RUNS UNTIL THE 9 PM WEIGH-IN.",
  lake_drive: 'DRIVE THE BOAT WITH W A S D. THE SONAR AT THE BOTTOM RIGHT SHOWS FISH UNDER YOU.',
  lake_cast: 'PULL UP AT A SPOT, PRESS ESC AND PICK CAST TO START FISHING. ESC ALSO OPENS LURES AND YOUR LIVEWELL.',
  fish_aim: 'A / D AIMS. HOLD SPACE TO BUILD POWER AND LET GO TO CAST. Q PUTS DOWN A MARK TO AIM AT.',
  fish_casting: 'WHILE THE LURE IS IN THE AIR, HOLD A OR D TO CURVE IT.',
  fish_retrieve: 'HOLD SPACE TO REEL. HOLD A OR D WHILE REELING TO DRAG THE LURE SIDEWAYS.',
  fish_work: 'EACH LURE WANTS ITS OWN MOTION. THE TACKLE BOX TELLS YOU HOW TO WORK IT. WORK IT RIGHT AND THEY STRIKE.',
  fish_fast: 'TO GET THE LURE BACK QUICKLY, HOLD S AND DOUBLE-TAP SPACE.',
  fish_nibble: "NIBBLE! KEEP HOLDING SPACE. LET GO AND IT MIGHT SPIT IT OUT.",
  fish_bite: 'BITE! PRESS S RIGHT NOW TO SET THE HOOK. KEEP HOLDING SPACE TILL THEN, LET GO AND IT MIGHT SPIT IT.',
  fish_fight: "FISH ON! REEL WITH SPACE, BUT EASE OFF WHEN IT RUNS. A / D LEADS IT TO THAT SIDE.",
  fish_surface: 'AT THE SURFACE: IF IT JUMPS HOLD W, IF IT SHAKES ITS HEAD HOLD S.',
  fish_landed: 'NICE FISH! ONLY BASS COUNT. YOUR BEST 5 ARE WEIGHED AT 9 PM.',
};
const HINTS = [
  'BIG FISH LIKE THE BACK OF A SPOT. CAST LONG.',
  'THE FROG IS DEADLY IN LILY PADS AND NO GOOD ANYWHERE ELSE.',
  "A FISH THAT DOESN'T LIKE YOUR MOTION WILL LEAVE. CHANGE IT UP.",
  "DON'T CRANK WHILE A FISH IS RUNNING. THAT'S HOW LINES SNAP.",
  'WEATHER CHANGES HOW HUNGRY THEY ARE. OVERCAST AND RAIN ARE GOOD DAYS.',
  'LANDING A LURE RIGHT ON TOP OF A FISH SPOOKS IT.',
  'YOU ONLY GET TWO OF EACH LURE A DAY. A SNAPPED LINE COSTS ONE.',
  'MINNOWS, CRANKBAITS AND STICKBAITS: SNAP THEM SIDE TO SIDE, FAST.',
  'SPINNERS WANT A SLOW, STRAIGHT REEL. NO STEERING.',
  'JIGS, WORMS AND CRAWS: SLOW, SWINGING SIDE TO SIDE NOW AND THEN.',
  'A CAUGHT FISH IS GONE FOR A WHILE BEFORE ANOTHER MOVES IN.',
  'ESC THEN INFO SHOWS TODAY\'S STANDINGS.',
];

let queue = [], cur = null, lastHint = performance.now();
const dur = t => 2600 + t.length * 55;

// queue an onboarding tip (once ever)
export function tip(id) {
  if (seen.has(id) || !TIPS[id] || queue.some(q => q.id === id) || (cur && cur.id === id)) return;
  seen.add(id); save(); queue.push({ id, text: TIPS[id], where: id.split('_')[0] });
}
export const onboarded = () => ['lake_cast', 'fish_retrieve', 'fish_fight'].every(id => seen.has(id));
// a random hint now and then once onboarding is mostly done (every ~2.5 min of play, when nothing else is showing)
export function maybeHint() {
  if (!onboarded() || cur || queue.length || performance.now() - lastHint < 150000) return;
  lastHint = performance.now(); queue.push({ id: 'hint', text: HINTS[Math.floor(Math.random() * HINTS.length)], where: null });
}
// where: 'lake' or 'fish' — a tip only shows on its own screen; one cut off by a screen change shows again later
export function drawRanger(x, y, w, where) {
  const now = performance.now();
  if (cur && now - cur.t0 > dur(cur.text)) cur = null;
  if (cur && cur.where && cur.where !== where) { queue.unshift(cur); cur = null; }
  if (!cur) { const i = queue.findIndex(q => !q.where || q.where === where); if (i >= 0) { cur = queue.splice(i, 1)[0]; cur.t0 = now; } }
  if (cur) speech(cur.text, x, y, w);
}
export const rangerTalking = () => !!cur;
