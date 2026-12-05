# Art

Screen is 384×288 (the camera viewport in `lake.json`). Art is drawn with nearest-neighbour scaling.

## Importing a hand-off
```
python3 tools/import-handoff.py /path/to/extracted/handoff
```
Copies the lake, masks, spot data, roster, motion atlas and head/torso sprites into `assets/`, cuts the boat and
splash out of the development sheet, regenerates `src/shared/lake_01.js` (spots for client + server) and
`assets/manifest.json`. Run `node tools/build-worker.mjs` afterwards so the server gets the same spot data.

## Lake 01 layered hand-off (in use)
`python3 tools/import-handoff.py <Lake-01-Layered-Art-Handoff folder>` builds:
- `lakes/lake_01/map.png` (water + terrain + shade, under the boat) and `over.png` (shoreline cover + crowns, over the boat)
- `scenes/l1_<spot>_<a|b|c>/` for all 47 casting fields: `base.png` (water + submerged, gets the wave), `shadow.png`/`fixed.png`
  (static), floating sprites (bob) and reeds (sway) from instances.json, `surface.png`/`habitat.png` index masks
- `fx/` effect strips + `src/shared/fx_guide.js`, `src/shared/scene_pools.js` (spot → its fields)

## In use now
| Path | From the hand-off | Used for |
|---|---|---|
| `lakes/lake_01/map.png` | lake-01/Lake-01.png | lake screen (1×) and fishing view (2× zoom of the same art) |
| `lakes/lake_01/boatmask.png` | boat-water-mask.png | where the boat centre may go |
| `lakes/lake_01/fishmask.png` | fish-water-mask.png | where a lure can land / a fish can swim |
| `players/roster.json`, `sprites/…` | players/ | character creation (head + outfit picked separately), catch + weigh-in portraits |
| `players/motion.json`, `Angler-Motion-Atlas.png` | players/ | rear fishing animation: cast (lure leaves on `line_release`), reel, 8-way holds |
| `boat/top.png`, `top_run.png`, `top_2x.png` | cut from fishing-boats-and-splashes.png | boats on the lake / under the angler |
| `fx/jump.png` | same sheet | fish jumping during a run |

## Still placeholders (file names the game already looks for)
| Path | Size | Used for |
|---|---|---|
| `fish/<species_id>.png` | ~72 px long, side view | fish held on the catch screen |
| `fish/<species_id>_swim.png` | ~30 px | fish under water in the fishing view |
| `lures/<lure_id>.png` | 64×48 | tackle box |
| `lures/<lure_id>_s.png` | 8×8 | lure in the water |
| `ui/icon_cast` `_livewell` `_info` `_tackle` `_quit` | 24×24 | lake menu |
| `ui/guide.png` | 32×32 | tip-box portrait |
| `ui/bg.png` | 384×288 | menu background |
| `ui/medal_1..3.png` | 12×12 | weigh-in |
| `font.png` | 128×32 | 8×8 glyphs, ASCII 32–95, 16 per row (optional) |

Species ids: largemouth_bass smallmouth_bass spotted_bass black_crappie bluegill walleye northern_pike channel_catfish yellow_perch rock_bass
Lure ids: spinner popper rattle stick minnow crank vibe inline jig worm grub frog spinnerbait buzz craw tube

After adding files by hand: `node tools/make-manifest.mjs`.
