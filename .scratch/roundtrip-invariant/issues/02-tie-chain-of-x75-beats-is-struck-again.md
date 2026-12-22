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

**Status:** ready-for-agent

- [ ] `( 5 5/ ) 5//`-shaped chains (0.75, 1.75, 0.375 beats in all) keep one attack after 应用; a unit test in `scripts/test-audit2-editor.ts`
- [ ] The `issues/02` line in `knownBug` (`scripts/test-roundtrip-property.ts`) is deleted, and the test passes with `ROUNDTRIP_SCORES=200000`
- [ ] Also run `ROUNDTRIP_PRESSES=5 ROUNDTRIP_SCORES=20000`; say in Comments what still fails and which ticket owns it
- [ ] `npm run test` and `npm run build` pass
