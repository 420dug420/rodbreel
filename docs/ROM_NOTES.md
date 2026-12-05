# Bassin's Black Bass (USA) — decoded systems

Full disassembly: snes2asm + WLA-DX rebuild is byte-identical to the original (see rom-disasm bundle).

Reference only. Our game uses the same gameplay layout, not the code, text or art.
Offsets are file offsets in the 2 MB headerless LoROM; CPU addresses as `$bank:addr`.
"Confirmed" = read from code. "Inferred" = fits the evidence, not proven.

## Units
- Weight: 1 raw unit = 0.02 lb (confirmed: display doubles raw → hundredths).
- Water temp: raw byte; display via ×2 helper. Screenshot 60.8°F fits 0.4 °F/unit (inferred).
- Clock: BCD hour:minute:second at `$1103/$1104/$1105`.

## Key RAM
| Addr | Meaning |
|---|---|
| `$1130` | stage / tournament (0–3) |
| `$1103/$1104` | hour / minute (BCD) |
| `$112F` | displayed water temp |
| `$119D` | weather 0–6 |
| `$110C` | current lure type (0–16) ; `$110D` slot, `$110E` colour (0/1) |
| `$110F+` | lure inventory (16 per colour) |
| `$0FDE` / `$08D2` | spot type of the map tile under the boat (0–12 named, 13–31 unnamed) |
| `$0BC7..` | fish slot table (species<<4 | size class, weight, stamina, attitude…) |
| `$11EF` | player total weight |
| `$11CF` | competitor count ; `$11D3` place (0 = 1st) |
| `$43/$44` | main RNG state |
| `$0EF5` | fish RNG index into fixed 256-byte table `$02:BD8C` |

Debug menu (in ROM, 94-07-13 build) names: STAGE `$1130`, FIGHT MAP `$08D1`, HOUR `$1103`,
MINUTE `$1104`, WATER TEMP `$112F`, WEATHER `$119D`, PLAYER TYPE `$10F8`, COLOUR `$10F9`,
FISH APPEARANCE `$0EE7`.

## Fish weight (`$02:8EFC`) — confirmed
Per species × size class (0–3) a sorted weight list (0.2 lb steps). Pick = random & mask;
if past the end, fold back toward the light end → small fish common.

| Species | class 0 | class 1 | class 2–3 | top-entry odds |
|---|---|---|---|---|
| Largemouth | 1–6 | 6.2–12 | 12.2–19.8 | 1/32–1/48 |
| Smallmouth / Spotted | 1–6 | 6.2–11 | 6.2–11 | 1/32 |
| Crappie / Bluegill | 1–2.8 | 3–5 | 3–5 | 1/16 |
| Walleye | 3–8 | 3–8 | 8.2–14 | 1/32 |
| Pike | 10–24 all | | | 1/128 |
| Catfish | 10–28 all | | | 1/128 |

## Schools (`$02:8AF9`) — confirmed
Map records: school type, base count, species table, x, y. Weather adds −2..+2 fish per school
(`$02:910C`, 6 types × 7 weathers). Each fish rolls species/class from its school's 28-entry table.

## Water temperature (`$04:C33C`) — confirmed
3 layers (`$11C8–CA`) = base (160/150/140/130 raw) + random + stage offset. Hourly: weather×time table;
from 15:00 cooling. Spot type → layer table `$04:C48A`. Shown temp eases 1 step toward target.

## Bite model — confirmed
Fish interest `$0BE4` = activity − shyness + lure×spot + lure×species + colour bonus + dawn/dusk + rhythm.
- Activity `$0B96`: `temp−90` up to raw 190, then `100−(temp−190)` (peak 100).
- Shyness (file 0x11136) per species×class: LMB 10/30/50, catfish up to 60. Bigger = shyer.
- Lure×spot `$01:AA89` (17×32): 0–40. Lure×species `$01:ACA9` (17×8): 0–60.
- +20 when lure colour suits water temp (raw 161–219 one colour, else the other).
- +20 before 8:00 or from 16:00.
- Rhythm `$095E` 0–40: last 4 input gaps must be under the lure's 4 limits; streak raises it.
- Clamp 121/131.

Attitude ladder `$0BD4` 0–3, one step per decision: 0→1 needs interest ≥60, 1→2 needs ≥90,
3 drops to 2 if ≤60. Decision roll: interest <90 → entries 0–31 of a 128-entry species action list,
≥90 → 0–127; entries 103–127 (action 8) = approach lure.

## Hook & fight — partly confirmed
- Hookset window: 60 frames after the bite; press → hook quality `$1102` 8→10; miss → fish lost.
- Stamina = weight in 0.2 lb units. Per decision: rest +3..−1, swim 0, runs (speed 30/36) −2/−3.
- Runs allowed only while stamina > max/4.
- Power tier 6–16 from weight (cutoffs 3.2/6.2/9.4/12.2/17.4 lb) — consumer not found.
- Line tension / FISH-MAN meter: not found. `$08C4` is NOT tension: it is the hooked fish's depth band (0–2, from `$0BE5`), `$08C2` = band×16.
- Line snap check `$01:A5DE` fires on joypad-1 combos B+Y / B+A held (`$0104` = joy1 held, D=$0100) while hooked (`$1146` bit 0). Meaning in play not confirmed.
- Lost lure is zeroed in inventory (`$01:C75A`).

## Day & rivals — confirmed
- Day ends 16:30 for scoring; 16:50 final message. Quit early = clock fast-forward.
- Leaderboard update every half hour (10 per day): place player, grow rivals, sort, tie ranks.
- Roster size per stage (file 0x22223): 50, 80, 80, 30. Names = shuffled 15 first × 40 last.
- Rival types (≤4 strong + Hank): early / late / strong, each with its own gain schedule.
- Gains per update: small 0–1.8 lb; medium base+rand; big 2×base+2 rolls.
  Base per stage (file 0x2607D): 2.4 / 5 / 6 / 8 lb.
- Hank appears stages 2–3; in stage 3 (index 2) he is set to leader + 0–1.8 lb on odd mid-day updates.

## Clock rate
Tick routine `$01:DFD2`: frames per game second set by caller — 15 (bank 01, likely fishing screen),
6 (bank 04, likely boat map). Not confirmed which is which.
