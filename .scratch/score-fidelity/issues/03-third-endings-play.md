# 03: A third ending (`{3}`) is played

**What to build:** a repeat with three endings plays three times, and the third pass plays the `{3}` ending. Today every repeat section is played exactly twice, so a `{3}` ending is never heard. Two-ending repeats sound exactly as they do now. Spec: `.scratch/score-fidelity/spec.md` (stories 14–16).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Decisions (from the spec):
- The number of passes through a repeat section is the highest ending number in the bracket that closes it, at least two. Pass k plays the measures marked `{k}`.
- After a D.C. / D.S. only the last ending of each bracket plays, as today (now including a `{3}`).
- The runaway guard stays, and the flag that stops a jump back from resetting the pass counter must keep working.

- [ ] Repeat expansion: a `{1} {2} {3}` repeat plays pass 1 with `{1}`, pass 2 with `{2}`, pass 3 with `{3}`, then moves on
- [ ] Repeat expansion: a two-ending repeat produces the same measure order as before
- [ ] Repeat expansion: after a D.C. / D.S., only the last ending of each bracket plays
- [ ] Existing repeat, volta and D.C. / D.S. / Fine expansion tests still pass unchanged
- [ ] The playback subsystem doc describes the pass count
- [ ] `npm run test` and `npm run build` pass
