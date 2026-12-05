# Fishing scene art — what to deliver per POI

One folder per fishing spot: `scenes/<spot_id>/` (spot ids are in lake-01/fishing-spots.json, plus `open_water`).
All layers share the same canvas: **384 px wide**, any height (≈850–900 px works: far end at the top, boat end at
the bottom). Draw at final resolution — the game shows it 1:1, no scaling. Same palette across layers.

| File | What it contains | What the game does with it |
|---|---|---|
| `base.png` | Water, shallows, lake bottom, shoreline, rocks — everything that never moves. Opaque. No pads, logs, reeds. | Drawn first. Water areas get the wave effect. |
| `mask.png` | Same size, flat colours only: **blue `#0000ff` = open water**, **cyan `#00ffff` = shallow water** (gentler wave), **black = solid** (shore, rocks, stumps). | Tells the game which pixels may shimmer. Never shown. |
| `objects/*.png` | Each floating or swaying thing as its own transparent sprite: pad clusters, single pads, lily flowers, logs, debris, reed/cattail clumps, posts. Trimmed to the object. | Pads/logs/debris bob and drift a pixel or two and rock when a lure or fish passes. Reeds sway from their base. |
| `scene.json` | List of objects: `{ "file": "pads_01.png", "x": 120, "y": 340, "type": "float" | "sway" | "static" }`. x,y = top-left on the canvas. For `sway`, optional `"pivot": [px, py]` (default bottom-centre). | Places and animates the objects. |
| `fg.png` *(optional)* | Transparent overlay for things in front of the lure: overhanging branches, near reeds. | Drawn last, over lure, line and fish. |
| `highlights` *(note in scene.json)* | Reserve 2–3 palette colours used only for water glints, e.g. `"glint": ["#e8f8ff", "#a8d8e8"]`. | Those colours pulse (SNES-style colour cycling). |

## Notes for the artist
- Leave the water in `base.png` clean under where objects sit (objects are drawn on top; shadow under a pad can be
  part of the pad sprite or a separate `static` sprite).
- Keep sprites small and separate rather than one big pad sheet — separate pieces bob independently and look alive.
- Reeds: draw the clump upright; the game bends it from the pivot.
- The bottom ~86 px is the player panel (the angler stands over it) — keep it readable water/near-shore detail.

## Flat images still work
A single `scenes/<spot_id>.png` is accepted: the game guesses water from colour and applies the wave + glints, but
nothing floats or sways. The six current placeholders run this way.
