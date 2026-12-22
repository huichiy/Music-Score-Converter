# 02: A tie chain adding up to x.75 beats is struck again after 应用

**What to fix:** a held note tied across several notes in one bar must still sound once after the text editor's 应用. Today a chain whose tied part adds up to 0.75, 1.75, 2.75… beats comes back with its last notes struck again:

```
model:  5 (quarter) ⌒ 5 (eighth) ⌒ 5 (16th)      one 1.75-beat note
text:   ( 5 5/ ) 5//                              the 16th is written as its own digit
after:  5 sounds for 1.5 beats, then 5 again for 0.25
```

Found by the property test (`scripts/test-roundtrip-property.ts`, 2026-12-07). Not one of the known limits in `docs/JIANPU_FORMAT.md`: 0.75 is a dotted eighth, so the run has a value to fold into.

**Cause:** `runValue` in `src/lib/editor.ts` spells the run's total with `beatsToType`, which rounds to the nearest value instead of looking one up: `beatsToType(0.75)` is a quarter (its `>= 0.75` boundary), `beatsToType(0.375)` an eighth, `beatsToType(1.75)` a half. The total then never matches, `runValue` returns null and the run's notes are written one by one.

The same bug shows on later presses: a tied note x.75 beats long in all is re-cut by the reader into a run of x.75 (`( 3/ -- 3// )` reads back as half + eighth + 16th tied), and the next 应用 strikes it again. With `ROUNDTRIP_PRESSES=5` about 8% of random scores fail, mostly this way (some through 05).

**Blocked by:** None

**Status:** resolved

- [x] `( 5 5/ ) 5//`-shaped chains (0.75, 1.75, 0.375 beats in all) keep one attack after 应用; a unit test in `scripts/test-audit2-editor.ts`
- [x] The `issues/02` line in `knownBug` (`scripts/test-roundtrip-property.ts`) is deleted, and the test passes with `ROUNDTRIP_SCORES=200000`
- [x] Also run `ROUNDTRIP_PRESSES=5 ROUNDTRIP_SCORES=20000`; say in Comments what still fails and which ticket owns it
- [x] `npm run test` and `npm run build` pass

## Comments

2026-12-23: fixed. `beatsToType` looks up the exact value before rounding. 200000 random scores pass at one press. `ROUNDTRIP_PRESSES=5 ROUNDTRIP_SCORES=20000` still failed about 1040 scores (5%), each counted once by the first press that changes the music:

- about 360: a dash after a dotted 32nd shortens the bar (05)
- about 245: a dash after a tuplet note changes the bar (04)
- 18: a tie after a grace-noted 32nd (06): a later press moves the grace note onto the longer piece
- about 325: a tie run ending on a 32nd remainder, the known limit in `docs/JIANPU_FORMAT.md` (连续的短延音)
- about 90, fixed in the review (next comment): a double-stop chain whose later link names the chord and whose first tie does not. `runValue` compares the run with its first tie, not with the note it continues, so the run is not folded. Example: `5:3` quarter ⌒ `5` eighth ⌒ `5:3` 16th is written `( 5:3 5:3/ ) 5:3//` and struck again on the first press. Random scores reach it on a later press, because the reader writes the chord on the pieces it cuts a long value into.

2026-12-23 (review): the double-stop chain is fixed too. A tie is now compared with the held note (the last note that is not a tie), not with the link before it, in `writableArcs` (`editor.ts`) and in `scoreArcs` (`slurs.ts`), which had the same blind spot: the page drew the later link as a `-` instead of its digit under a tie arc, and across a barline the text had no arc for it. The property test now names the held chord on any link of a chain; 120 of 20000 such scores failed at one press before the fix, none of 200000 after. At 5 presses 962 of 20004 scores still fail, each bar or struck note traced to its cause: 05 (358), the 32nd limit (332: every struck note sits in a run of x.625 or x.875 beats), 04 (242), 04 and 05 together (10), 06 (20).
