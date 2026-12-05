# HANDOFF - Bassin's Black Bass (USA) hack: fight and fish-behavior findings

Status: static analysis only. Nothing was run in an emulator. Roles below are inferred from the code; items marked (?) are guesses.
Project: bbb_project.tar.gz (snes2asm output, LoROM 2MB). Labels Lxxxxxx are CPU addresses (bank byte + 16-bit address).
File offset = bank*0x8000 + (addr - 0x8000). Example: table $01F10E = file 0x0F10E.
Rebuild needs WLA-DX + make (not installed in my workspace).

## 1. Frame skeleton (already in Bassins_gameplay_map.md)
- L000549 vblank wait, L0005E7 RNG (returns A=random byte), pad: $0104 held, $012A pressed, $08EA/$08ED = mapped dpad/button state

## 2. Fishing loop (L0096C2) and what each part does
Each frame: L00F58B, L0005E7, then (in order) L00D18E, L00DAD3, L00A873, L00A8C5, L00AD53, L00DBC7, L00ADA0, L00A46E, L00B0A3, L00A9A2, L00B2BB, L00C65A, L00C5F3, L00A79B, L00D7D7, L009B26, L009B8E, L00A8F9, L00A537, L00A5DE, then L00978A and L009E3A/L009EDB (angler sprite) ...
Lure position: $02C4 (x), $02C8 (y); water surface y = $057F, bottom/limit y = $05BF; loop exits when $0B83 bit1/bit5 set or $02C8 >= $059F.

### Lure movement (jig/retrieve), NOT the fight
- L00A46E: reads dpad into $08EA, uses depth (0x05BF-$0251)/0x28 to index tables $01A4FB/$01A507 (animation/speed).
- L00B0A3: velocity from table $01B19B (8 bytes/entry, index $08EC&0x1F, +0x90 if $1100 < 0x3C) into $08AA/$08AC (x vel) and $08AE/$08B0 (y vel); pulls lure toward x=0xF8 (angler) using division.
- L00B2BB: reel speed: WRMPY of $110C * 0x48 -> table $01B338; accumulates $08C2 (reel meter) capped by $08D3.
- L00A5DE: dpad C000 or 8080 combo toggles $1146 bit15 (reel-in mode) and bit0 path = landing; sets lure to drift to x=0xF8 using WRDIV.
- L00A79B: lure collision against terrain, uses L00A71C with $0951.

### Bite / hookset (found)
- L00C5F3: fish interest check. $0952 = per-fish-proximity bits (0x08,0x10,0x20,0x40,0x80); compares RNG-ish $0044 against $08D5..$08D9 thresholds; sets $1147 bit6 ("fish nibbling") only when frame counter $0141&0x3F == 0.
- L00C65A: while $1147 bit6, lure velocity zeroed; when $08ED (button released) set, RNG >= 0xC8 clears the nibble (fish spits).
- L00C76E: $0B83 bit0 = fish on lure. Counts $0955 frames; at 0x3C frames sets $1147 bit2 (too late). If $08E9 bit2 pressed in time -> $1146 bit0 = HOOKED, $1102 = 0x0A (line tension display).
- L00C68B (called from the cast phase, line ~2880): lure-strike roll. Skips if $1103==0x16, $08DB>=3, $1147 bit3, or $08C6<8. Compares RNG against table $01C706[$10FE] (values 0x1E x6, 0x45, 0x89...) -> sets $1147 bit4 and plays SFX 0x26.

### THE FIGHT (what I could identify)
- $1146 bit0 = fish hooked. $1102 = line tension/stress (0x08 idle, 0x0A hooked; L00C7AC adds +2 every frame $0958==0x1E, cap 0x0A). (?)
- L00CA97 (every frame in loop): if hooked: $0B85 bit5 = fish already escaping. If $08EC (retrieve anim idx) nonzero and ($10FA+$0B9C) >= 0x96, a counter $09A0 increments; when it reaches 0x30 it compares $1103-based threshold table $01CB12[$10FC] (all 0xC8 early) against $44; if fish "wins" -> L00CB18 (line break: sfx 0x25, anim tables $01CBB2/$01CBCA, message pointer $8A12, returns to menu via L00EE14) else L00CBE2 (fish gets away: sfx 0x22, message $802C). Condition $0043<=0x14 and $1103 != 0x16 picks which of the two.
- L00CC3D: $1148 bit3 = line snapped -> sfx 0x25, message $CC7F.
- So the "fight" is a tension/stamina check spread over L00CA97, L00C76E, L00B2BB (reel meter $08C2/$08D3) and the lure-velocity code, not one routine. No single "fight loop" exists.
- Landing the fish: L0098FE (after hooked, $1146 bit0) loops L00991E until $0275 set, then L00B07B -> L01A9F4 -> L02481D (catch screen/weigh) (?)

## 3. Fish selection and sizes (all weighted-random tables)
- L00F0EE (called at lake setup, L0220F7): picks species/class $119D by subtracting weights until carry: table $01F10E, 8 bytes per tier ($1130&3): 
  T0 33 9B 32 00 00 00 00 FF | T1 1F 64 46 28 00 00 0F FF | T2 00 19 28 46 00 00 79 FF | T3 34 33 33 33 00 00 33 FF
  (sum ~256, FF terminator).
- L00F17A: reselect from $01F1AF (7 rows x 8): rows are by current class ($119D): e.g. 79 64 23 / 44 78 35 0F / 00 39 78 2A 25 / 00 15 40 5A 42 0F / 00 00 43 37 78 0E / 00 00 1A 26 48 78 / 00 28 24 1E 1E 00 78. Class map $01F1E7 = 00 01 02 03 04 04 05 08. If the class changes it runs L00F52D (SFX/message 0x13) else L00F1EE; classes 5 and 6 set $114A bits 1/2 (big/special fish flags (?)).
- L00F20A: random size bits: $114F from $01F229[RNG&3], $114E = $1103 +(RNG&1) in BCD (decimal mode).
- L00FA09: fish size $1013/$112F = $11C8-$11CA bytes (accumulated from table $01FA52, 4 bytes/entry) + (RNG&3)+(RNG&1)-2, indexed by $0FDE via $01FA7C. This is the size-roll to patch for the "huge fish rarely on any map" goal.
- L027198 (lake map loop): moves other sprites per tier with tables $04F50A-$04F518; uses RNG at L027297/L0272CD.
- Lake/tier setup tables: $04A1FB (10 bytes per tier), $04A223.

## 4. Mapping to the user's hack goals
- Random lake per event: lake id is in $1130/$1103 -> set up in L0220F7 (reads $04A1FB[$1130&3]); start by randomizing there.
- Rival names: names come via the text bytecode (L001C02, opcode $FB) - text tables not located yet.
- Fish size/quantity: L00F0EE/L00F17A weights (quality by tier), L00FA09 (size roll), swarm: add a rare RNG branch in L00F0EE.
- Free space for new code: unknown. Check bank tails for 0xFF runs (EMPTYFILL).

## 5. Next steps / open questions
1. Run the ROM in an emulator with a debugger (Mesen2/bsnes-plus): breakpoints on $1146, $1147, $0B83, $1102 to confirm the fight flags; write breakpoint on $119D, $1013.
2. Locate the fish sprite spawn/AI (swim) code: nothing found yet that moves fish; $0951/$0952 and L00A71C are collision/proximity. Search writers of $0B83.
3. Find the text/name tables for rivals; find free ROM space.
4. Install WLA-DX and confirm snes2asm output reassembles byte-identically before editing.
