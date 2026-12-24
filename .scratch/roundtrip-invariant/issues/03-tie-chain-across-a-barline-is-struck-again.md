# 03: A tie chain across a barline is struck again after 应用

**What to fix:** a note held across a barline as a chain of ties must sound once after 应用. Today the first short link after the barline is written as its own digit and struck again:

```
model:  | 5 (dotted half) ⌒ 5 (eighth) | ⌒ 5 (eighth) 1./ 1- 1// |
text:   | ( 5-- 5/ ) | 5/ 1./ 1- 1// |
after:  5 sounds 3.5 beats, then 5 again at the barline
```

Also `| … ( 5/ 5/ ) | - 5/ …`: a whole-beat link at the bar start is kept (written `-`), but the short link after it is struck again. Found by the property test (2026-12-07). `docs/JIANPU_FORMAT.md` says chains in one bar are folded; it says nothing about chains across a barline, so this is a bug, not a known limit.

**Cause:** `writableArcs` in `src/lib/editor.ts` skips every link whose `from` is itself a tie end ("further down a chain", it expects the head's run to cover it), but a run is only collected inside the continuation's own bar. A link in the next bar is in no run and gets no arc, so `serializeNote` writes it as a digit.

**Blocked by:** None

**Status:** resolved

- [x] Both shapes above keep one attack after 应用; a unit test in `scripts/test-audit2-editor.ts`
- [x] The `issues/03` line in `knownBug` (`scripts/test-roundtrip-property.ts`) is deleted, and the test passes with `ROUNDTRIP_SCORES=200000`
- [x] If the text form cannot say it, the case goes into `docs/JIANPU_FORMAT.md` 已知限制 instead, and the `knownBug` line becomes a known-limit comment naming that entry
- [x] `npm run test` and `npm run build` pass

## Comments

2026-12-23: A held note now takes its own bar's links (`( 5/ --- | 5/ )`) and the arc goes to the later bar, so both shapes sound once. What one arc cannot say (digits needed in a second later bar; a held part that is not one value plus whole beats) is a known limit, JIANPU_FORMAT.md 跨小节的延音链, left out of the property test by `beyondText`. Deep check: the failures left at 200000 scores are ticket 06 (grace-noted 32nd in playback).

2026-12-23 (review): Three shapes the exclusion hid can be said and now sound once: a middle bar whose links add up to whole beats (`5. | 5. 5. | 5.` → `( 5. | --- | 5. )`), a dotted 32nd held for whole beats, and the last note of a triplet held for whole beats. `beyondText` is narrowed to what is left.
