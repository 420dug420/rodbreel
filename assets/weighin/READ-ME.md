# Lake 01 · largemouth bass presentation

This is an art-only handoff for the after-catch portrait and tournament weigh-in. Both scenes use a 320 × 240 native viewport. `layout.json` lists paths, draw order, positions, grip anchors, pixel dimensions and crowd timing. Its coordinates start at top left and increase right and down. Source sprites use straight alpha or indexed PNG transparency.

## Largemouth roster

Five different body builds run from juvenile and lean through average, heavy and trophy. Each build has its own horizontal side portrait, tail left and head right, and a separately drawn jaw-up hanging view. Rare Gilt uses the heavy build and Rare Silver uses the average build. Both are tagged very rare. The game chooses the weight and probability independently. The numbers in the demonstration are examples.

Each fish has a native PNG and a 256-pixel-long master for each view. All fish files are 4-bit indexed PNGs, with index 0 transparent and 15 editable paint slots. The three GIMP-compatible GPL palettes and the named RGB table are in `palettes/`. Rare skins reuse the exact pixel indices of their respective natural builds in both views. Edit an indexed PNG in indexed mode or apply the slot table to its palette. The positions and alpha silhouette stay registered. Use the viewed PNG's own palette when decoding.

To change size, sample the master directly with nearest-neighbour and scale width and height together. Round the scaled grip to the nearest pixel, then recompute the top-left from the desired world grip. For a pixel-centred anchor use round((anchor + 0.5) × scale − 0.5) on each axis. For the horizontal pose, place the jaw hand at the scaled jaw and the other hand beneath the scaled belly_support. The supplied layouts and arm layers fit the supplied native sizes. The separate hand layers can follow different anchors for custom sizes. The fish’s size range, rarity and displayed weight are game choices.

## After a catch

Place the marina plate, the pose-specific forearms, the tournament angler's bust, the side-view fish, and the belly and jaw hands in the manifest order. `catch/portraits/` also supplies ten assembled transparent player-and-fish sprites for a single draw at (0, 0). Each uses the tournament-cap angler from the existing roster. These compositions fit the provided native fish sizes. For palette edits or custom scales use the separate fish and hand layers.

## Weigh-in

Place the marina, crowd, blank scale, numeric glyphs, hanging bass and gripping arm in that order. Pin the fish's jaw and the glove's pinch point to the same world position. The hanging fish sits clear of the scale readout for all ten variants. The platform and its electronic display are in `scale/podium.png`. Overlay the measured value using `scale/readout-glyphs.png`. Its single row contains 0–9, decimal point, lb, kg and a blank cell. The scale ships with an empty screen.

For a static audience, use `stage/marina-with-crowd.png`. For animation, start with `stage/marina.png`, then place the audience from `crowd/` at the listed foot anchors. The coral-shirt spectator waves, the yellow-shirt spectator claps and the blue-jacket spectator gives a thumbs-down. Playback can return to idle cell 0 at any time. The phase values in the scene are offsets for the demonstration. Use nearest-neighbour sampling on all layers.

The two PNGs in `previews/` show the native trophy scenes. The comparison image and GIF show sample staging and numbers. All final scene art, fish and animations are supplied as PNGs.

## Oversized trophy series

Giant, Super Giant and Record Class add three new builds above Trophy. Each has a separately painted broadside catch pose and a jaw-up weigh-in pose. Their display sizes increase in both length and girth. The open_gill palette uses the same indexed slots with two warmer reds for the mouth and gill tissue. Grip the pale lower lip at the supplied jaw anchor. Use the per-fish portrait layout to leave room for the widest gape. All three provide a 256-pixel master per pose. The size tiers describe art only.
