# 03: A third ending (`{3}`) is played

**What to build:** a repeat with three endings plays three times, and the third pass plays the `{3}` ending. Today every repeat section is played exactly twice, so a `{3}` ending is never heard. Two-ending repeats sound exactly as they do now. Spec: `.scratch/score-fidelity/spec.md` (stories 14–16).

**Blocked by:** None (can start immediately)

**Status:** resolved

Decisions (from the spec):
- The number of passes through a repeat section is the highest ending number in the bracket that closes it, at least two. Pass k plays the measures marked `{k}`.
- After a D.C. / D.S. only the last ending of each bracket plays, as today (now including a `{3}`).
- The runaway guard stays, and the flag that stops a jump back from resetting the pass counter must keep working.

- [x] Repeat expansion: a `{1} {2} {3}` repeat plays pass 1 with `{1}`, pass 2 with `{2}`, pass 3 with `{3}`, then moves on
- [x] Repeat expansion: a two-ending repeat produces the same measure order as before
- [x] Repeat expansion: after a D.C. / D.S., only the last ending of each bracket plays
- [x] Existing repeat, volta and D.C. / D.S. / Fine expansion tests still pass unchanged
- [x] The playback subsystem doc describes the pass count
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-07 (review): passes = highest ending in the bracket (2..8, `MAX_PASSES` clamps an absurd number from a file). A pass with no ending of its own now takes the bracket's nearest lower ending, so MusicXML `number="1, 2"` / ABC `|1,2` (read as `{1}`) + `{3}` plays `{1} {1} {3}` instead of dropping the `{3}` and everything after it. The roundtrip test "volta 3 is skipped" pinned the old limitation and was updated to the new order; every other existing test is unchanged.
- Two-ending scores: 200k random scores (voltas 1/2, repeats, D.C./D.S./Fine/Coda) give byte-identical order to `feat/score-fidelity`.
