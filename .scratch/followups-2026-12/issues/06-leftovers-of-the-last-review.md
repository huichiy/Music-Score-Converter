# 06: Rare leftovers the last reviews found

All are older than this round and were found on 2026-12-23. All fixed 2026-12-24, on branch `fix/leftovers-2026-12`.

**Blocked by:** None

**Status:** resolved

- [x] A repeat with five or more endings followed by a D.C. loses its last bars: playback stops at 4 × the score's length, and tests pin that limit
- [x] A `{2}` ending with no `{1}` before it never plays
- [x] A single word label (Fine, D.C., To Coda) can touch a second octave dot or a slur under it
- [x] Before `:|`, the repeat dots are drawn over a last note that is a 16th or shorter (found 2026-12-23 while drawing the ornaments)
- [x] On the first line, a volta's line touches the header's "Time:" text above it (seen 2026-12-23)
- [x] `[4] | :|` and `[4] || :|` lose the repeat end; `[4] :|` works (found 2026-12-23)
- [x] `1 2 3 4`, Enter, `&mf [4]` with no barline between reads `[4]` as a grace note, because the bracket is not first on its line (found 2026-12-23)
- [x] The marks at the end of a very short slur or tie arc touch it by about 1px (8 in 95309 random marks, found 2026-12-23)
- [x] `5-/` reads as a plain 5, and `5 -/6/` drops both the `-/` and the 6 without a word: both should hold the 5 for half a beat, and the 6 be read (found 2026-12-24)
- [x] A held chain that adds up to whole beats in one bar is spelled anew on each save: `5. -. -` takes four saves to become `5---`. One save should settle it (found 2026-12-24)
- [x] Clicking a held note's continuation digit does not start playback there (found 2026-12-24)
- [x] A tie arc inside a triplet touches the triplet's bracket (found 2026-12-24)
- [x] `-/` that opens a second ending shows the last digit of the first ending, but holds the note played before the jump (found 2026-12-24)
