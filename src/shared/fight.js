// Fight model (ROM, programmer handoff P1): each frame your pull (from the inputs held) plus the fish's pull is
// compared with a threshold. Over it while you give any input: the strain counter goes up 1, otherwise down 1.
// Once the counter reaches 48 it rolls every frame; the fish wins 78% per roll (ROM 0xC8 / 256). A fish win is an
// escape with the lure kept 92% of the time and a line snap 8%, independent of weight. In the last 3 hours of the
// tournament (18:00-21:00 local) a fish win is always an escape. Pure functions: used by the game and tools/simtest.mjs.
export const STRAIN_FRAMES = 48, THRESHOLD = 150, FISH_WIN = 0.78, SNAP_SHARE = 0.08;
export const SLACK_FRAMES = 300;                     // 5 s without reeling: the fish throws the hook

// your pull by input (ROM rank, mid-grade values). R = reel (Space), S = rod up/back, W = rod down, A = sideways (A/D)
const PULL = { '': 0, R: 18, W: 21, A: 30, S: 46, RW: 24, RA: 48, RS: 64, AW: 30, AS: 46, RAW: 48, RAS: 64 };
export function playerPull(reel, rx, ry) {
  return PULL[(reel ? 'R' : '') + (rx ? 'A' : '') + (ry > 0 ? 'S' : ry < 0 ? 'W' : '')] ?? 0;
}
// fish pull = weight term x heading (running away 4.5, being led in 1.5) / stamina tier (ROM divisors 12/20/28)
// tuned with tools/simtest.mjs for the "hard" targets: under 3 lb never strains the line, 3-8 lb only when you
// haul with reel + rod up during a run, heavier fish with lighter inputs, trophies even with reel alone
export const pullBase = lb => lb <= 8 ? 18.3 + 0.31 * lb : 20.8 + 1.4 * (lb - 8);   // 3 lb+ can strain on reel + rod up during a run
export const tierFactor = q => q >= 0.5 ? 1 : q >= 0.25 ? 0.6 : 0.43;
export const fishPull = F => pullBase(F.lb) * (F.run ? 4.5 : 1.5) * tierFactor(Math.max(0, F.st) / F.max);

// one frame of strain. Returns null, 'escape' or 'snap'. noSnap: the 18:00-21:00 window.
export function strainStep(F, reel, rx, ry, r, noSnap) {
  const active = reel || rx || ry;
  const strained = active && playerPull(reel, rx, ry) + fishPull(F) >= THRESHOLD;
  F.strainT = strained ? (F.strainT || 0) + 1 : Math.max(0, (F.strainT || 0) - 1);
  if (F.strainT >= STRAIN_FRAMES) {
    if (r() < FISH_WIN) return noSnap || r() >= SNAP_SHARE ? 'escape' : 'snap';
    F.strainT = STRAIN_FRAMES - 1;                   // a safe roll: drops by one, refills on the next straining frame
  }
  return null;
}

// runs (ROM): shorter for fish under 8 lb, so they rarely hold the strain for 48 frames. A run costs 2 stamina (3 for fish over 10 lb) and only starts while stamina is above a quarter
export const RUN = { gapMin: 120, gapRand: 180, firstMin: 50, firstRand: 90, lenMin: 60, lenRand: 90 };
export function startRun(F, r) {
  if (F.st <= F.max / 4) return false;
  F.run = 1; F.dir = r() < 0.5 ? -1 : 1;
  F.runT = Math.round((RUN.lenMin + r() * RUN.lenRand) * (0.5 + 0.5 * F.st / F.max) * Math.min(1, F.lb / 8) ** 1.5);   // small fish: short runs
  F.st -= F.lb > 10 ? 3 : 2;
  return true;
}

// what the LINE bar shows: the load (your pull + the fish's) up to 70% at the strain threshold, plus the strain
// counter on top. Every fish moves it, so you can feel what your inputs and its runs are doing.
export function lineMeter(F, reel, rx, ry) {
  const active = reel || rx || ry, load = (active ? playerPull(reel, rx, ry) : 0) + fishPull(F) * (active ? 1 : 0.5);
  return Math.round(Math.min(70, load / THRESHOLD * 70) + (F.strainT || 0) / STRAIN_FRAMES * 30);
}
