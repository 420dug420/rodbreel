import { go, run, loadImages, loadFonts, input } from './engine.js';
import { WEIGH_ART, loadWeighLayout } from './weighart.js';
import { UW_ART } from './uwfish.js';
import { ROM_ART, ROM_SURF_ART } from './romfish.js';
import { loadSounds, only } from './sound.js';
import { SURF_BUILD_ART } from './surfacefish.js';
import { state } from './state.js';
import { discordIdentity } from './discord.js';
import { pendingWeighIn, myCatches } from './net/net.js';
import { createScreen } from './screens/create.js';
import { recordsScreen } from './screens/records.js';
import { titleScreen } from './screens/title.js';
import { bootScreen } from './screens/boot.js';
import { navTestScreen } from './screens/navtest.js';
import { lake } from './lakemap.js';
import { lakeScreen } from './screens/lake.js';
import { fishingScreen } from './screens/fishing.js';
import { caughtScreen, tackleScreen, livewellScreen, weighinScreen } from './screens/menus.js';
import { LURES } from './shared/tackle.js';
import { SPECIES } from './shared/rules.js';
import { LAKES, spotById } from './shared/lakes.js';
import { loadPlayers, defaultLook } from './players.js';

window.screens = { boot: bootScreen, records: recordsScreen, title: titleScreen, navtest: navTestScreen, create: createScreen, lake: lakeScreen, fishing: fishingScreen, caught: caughtScreen, tackle: tackleScreen, livewell: livewellScreen, weighin: weighinScreen };

// Every art file the game will try to load. Missing files fall back to placeholders. See ASSETS.md.
window.__tid = () => state.tid;
window.__lakeImg = () => lake.img;
const ART = [
  ...UW_ART, ...ROM_ART, ...ROM_SURF_ART, ...SURF_BUILD_ART, 'guide/portraits', 'guide/emotes',
  'startup/boot-fade-frames', 'startup/marina', 'startup/menu-overlay', 'startup/cursor',
  ...WEIGH_ART,
  ...[0, 1, 2, 3, 4, 5].map(i => `scenes/placeholder_${i}`), ...LAKES.lake_01.spots.map(s => `scenes/${s.id}`), 'scenes/open_water', 'ui/title',
  ...[0, 1, 2, 3, 4, 5, 6].map(i => `ui/weather_${i}`), ...['cast', 'lake', 'lures', 'catch', 'info', 'options', 'quit'].map(i => `ui/icon_${i}`),
  'font', 'ui/bg', 'ui/guide', 'ui/medal_1', 'ui/medal_2', 'ui/medal_3',
  ...['cast', 'livewell', 'info', 'tackle', 'quit'].map(i => `ui/icon_${i}`),
  ...['bass', 'long', 'deep', 'cat'].map(n => `shadows/${n}`), ...SPECIES.map(x => `shadows/species/${x.id === 'channel_catfish' ? 'catfish' : x.id}`), ...['strike', 'bubbles', 'ring', 'trail'].map(n => `fx/${n}`),
...['copper_spinner', 'blue_minnow', 'violet_jig', 'frog_prop', 'green_stickbait', 'amber_crankbait', 'ribbon_worm', 'willow_spinnerbait', 'popper', 'rattle_bait', 'lipless', 'inline_spinner', 'grub', 'buzzbait', 'crawdad', 'tube'].flatMap(n => [`lurewater/${n}`, `lurewater/shadow_${n}`]),
  ...['entry', 'idle', 'wake', 'bubbles'].map(n => `fx/lure_${n}`),
  ...['black_crappie', 'bluegill', 'catfish', 'largemouth_bass', 'northern_pike', 'rock_bass', 'smallmouth_bass', 'spotted_bass', 'walleye', 'yellow_perch'].flatMap(n => ['body', 'shadow', 'splash'].map(p => `surface/${n}/${p}`)),
  'boat/top', 'boat/top_run', 'boat/top_2x', 'fx/jump', '_ref/rom_fish_0', '_ref/rom_fish_1', ...['landing', 'ripple', 'wake', 'rain', 'glint', 'bass', 'crankbait'].map(n => `fx/${n}`), ...['landing', 'ripple', 'wake', 'rain', 'glint', 'bass', 'crankbait'].map(n => `fx/${n}`),
  ...LURES.map(l => `lures/${l.id}`), ...LURES.map(l => `lures/${l.id}_s`),
  ...SPECIES.map(s => `fish/${s.id}`), ...SPECIES.map(s => `fish/${s.id}_swim`),
];

(async function boot() {
  await Promise.all([loadImages(ART), loadPlayers(), loadFonts(), loadWeighLayout(), loadSounds()]);
  window.__input = input;
  window.__onScreen = s => { if (!s.isGame) only('amb_wind', 'amb_rain'); };   // menus: ambience keeps going, reel/motor stop
  const who = await discordIdentity();
  // maptest.html → index.html#fish-<spot id>: straight into that spot's fishing scene (test profile if none yet)
  const jump = /^#fish-([a-z0-9_]+)$/.exec(location.hash || '');
  if (jump) {
    if (!state.profile) state.saveProfile({ id: 'test', name: 'TEST', look: defaultLook(0) });
    const spot = spotById('lake_01', jump[1]);
    history.replaceState(null, '', location.pathname);
    if (spot) { go(fishingScreen, { spot, tempF: 70 }, { fade: true }); run(); return; }
  }
  // test.html: straight to the lake (no logo, menu or angler creation); Esc → Quit comes back to the lake
  if (window.__TEST) {
    if (!state.profile) state.saveProfile({ id: 'test-' + Math.random().toString(36).slice(2, 8), name: 'TESTER', look: defaultLook(0) });
    if (!state.profile.look) state.saveProfile({ ...state.profile, look: defaultLook(0) });
    window.screens.title = lakeScreen;
    try { state.catches = await myCatches(); } catch {}
    go(lakeScreen, {}); run(); return;
  }
  if (!state.profile) { go(bootScreen, { next: createScreen, arg: who || {} }); run(); return; }
  if (!state.profile.look) state.saveProfile({ ...state.profile, look: defaultLook(0) });   // profiles from before the roster
  if (who && state.profile.id !== who.id) state.saveProfile({ ...state.profile, id: who.id });
  try { state.catches = await myCatches(); } catch {}
  const pending = await pendingWeighIn();
  if (pending && pending.tid) go(bootScreen, { next: weighinScreen, arg: { tid: pending.tid, results: pending, back: titleScreen } });
  else go(bootScreen, { next: titleScreen });
  run();
  // tournament rollover while the game is open → weigh-in for everyone still playing
  setInterval(async () => {
    const before = state.tid; state.refreshDay();
    if (state.tid !== before) { state.catches = []; go(weighinScreen, { tid: before, back: lakeScreen }); }
  }, 15000);
})();
