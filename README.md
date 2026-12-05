# Bass tournament (working title)

Daily bass tournament as a Discord Activity. Same gameplay layout as Hank Parker's Bassin' (lake map → spot →
fishing screen → caught screen, tackle box, weigh-in); our own code, numbers and art.

## Run it
- Static files: serve this folder (GitHub Pages works). Local: `python3 -m http.server` → http://localhost:8000
- No server set → offline mode (catches and standings kept in this browser only).
- Test against a local server: `index.html?worker=http://localhost:8787`

## Server (free Cloudflare)
1. `node tools/build-worker.mjs` → `server/worker.js` (single file, shared rules inlined)
2. Create a Worker, paste `server/worker.js`, add two Durable Object bindings: `TOURNAMENT` → class `Tournament`,
   `INDEX` → class `Index`, both SQLite-backed (free plan). Or `npx wrangler deploy` from `server/` with `wrangler.toml`.
3. Put the worker URL in `src/config.js` → `WORKER_URL`.

## Day cycle
- Tournament id = local date (America/Toronto). Runs 9 PM → 9 PM; closes at 9 PM (`RULES.closeHour`).
- Lake of the day cycles through `RULES.lakes`; weather is seeded from the date.
- Best 5 fish per angler count. Bass count full weight; other species count half (`mult` in `SPECIES`).
- Side award at the weigh-in: heaviest non-bass fish of the day.
- Anyone still in the game at 9 PM gets the weigh-in; anyone who played and comes back later sees it on launch.

## Fishing flow (lake_01 hand-off rules)
- Aim anywhere around the boat; the lure leaves the rod on the cast animation's `line_release` frame.
- The splash point must be white in `fishmask.png`. One encounter roll per cast: the matching spot ellipse
  (smallest normalised distance) gives `spawn_chance` and species weights; between spots, open-water odds.
- If something shows up, it reacts by the interest/attitude model (ROM-derived): bite → 1 s hookset → fight.
- The marina slip is the return point: arm after leaving, stop inside → livewell.

## Anti-cheat as built
- The server rolls each cast's encounter (`/cast`): species and weight, with its own clock and water temperature.
- `/land` only accepts fish it handed out, once, after a minimum fight time based on the fish's stamina.
- One hook per 5 seconds per angler. A modified client can still choose which fish to land, not their size.

## Discord
`src/discord.js`: set `CLIENT_ID`, vendor the Embedded App SDK to `vendor/discord-sdk.js`, add a `/api/token` route
(OAuth code → token) on the worker. Until then the Activity runs with a local id, which is fine for testing.

## Files
- `src/shared/` rules, tackle, lakes, bite model — used by client and server
- `src/screens/` create, lake, fishing, menus (caught, tackle, livewell, weigh-in)
- `src/players.js` roster + motion atlas renderer · `src/lakemap.js` lake art + masks
- `tools/import-handoff.py` art hand-off importer
- `tools/simtest.mjs` balance numbers · `docs/ROM_NOTES.md` what the original game does
- `ASSETS.md` where art goes
