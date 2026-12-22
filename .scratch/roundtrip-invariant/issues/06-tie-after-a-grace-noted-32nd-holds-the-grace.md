# 06: A tie after a 32nd with a grace note holds the grace note's pitch in playback

**What to fix:** a 32nd note with a grace note (倚音), tied on, must sound its own pitch for the held length. Today playback holds the grace note's pitch instead:

```
model:  3///[#2''] ⌒ 3 (quarter)
plays:  #2'' for 1.125 beats, 3 for 0.01 beats
```

After the text editor's 应用 the dash joins the two into one 1.125-beat note, which plays right (#2'' for 0.125, then 3 for 1). So 应用 changes the sound. Found by the property test (2026-12-07). The bug is in playback, not in the text editor.

**Cause:** `buildPlaybackEvents` (`src/lib/playback.ts`) gives the grace note the front `GRACE_BEATS` (0.125) of its main note. A 32nd is exactly that long, so the main note is left `max(0.01, 0)` and ends after the note's written end. A tie continuation lengthens every event that ends exactly at its start: that is the grace note, not the main note. Any main note no longer than `GRACE_BEATS` has this problem.

**Blocked by:** None

**Status:** resolved

- [x] A tie after a 32nd with a grace note holds the main note's pitch; a test in `scripts/test-playback-fixes.ts`
- [x] The `issues/06` line in `knownBug` (`scripts/test-roundtrip-property.ts`) is deleted, and the test passes with `ROUNDTRIP_SCORES=200000`
- [x] `docs/agents/playback.md` says how a grace note on a very short note is timed
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-23: fixed in `buildPlaybackEvents`. It now remembers the main note and chord voices last struck and ends them where the tie continuation ends, instead of searching for events that end at that beat. The `issues/06` line was the last one in `knownBug`, so the function is gone; 200000 scores pass.
