# 04: The last two marks that touch a label above the line

**What to build:** two collisions the review of ticket 01 left open. A slur from an earlier bar that passes over a volta label in the middle of a line no longer crosses the label, and a fermata on a line's first note no longer touches the measure number. The user asked on 2026-12-23 for the small problems to be finished.

**Blocked by:** 01

**Status:** resolved

Decisions:
- Use the headroom ticket 01 added: the line's notes move down by what is lacking, while the volta line and the measure number stay where they are. No second mechanism.
- A line without either collision keeps its SVG byte for byte.

- [x] Renderer tests for both, plus both together on the first line under the header
- [x] Random scores: passing arcs that cross a volta label go from 129 in 6000 to 0
- [x] Looked at in a browser, light, dark and PNG export
- [x] `docs/agents/renderer.md` is up to date
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-23: resolved with the headroom of ticket 01 (renderer.md, Headroom). 6000 random scores: arcs crossing a label above a line 129 before, 0 after; 36 fermata-on-number hits, 0 after; only colliding scores differ, in y only. The measure number stays for these two cases; on a sign line it still moves with the sign's share, as before. Seen in Chrome: light, dark, PNG export.
- 2026-12-23 (review): the other marks touched too, so the same headroom now covers all of them (accent, marcato, staccato, tenuto, third octave dot and up, a grace note four dots up), against the measure number and against a volta label mid-line. Measured by ink in Chrome over 3500 random scores: 58 labels touched before, 0 after (2 within half a pixel of an arc, not touching). 251 of 6000 random scores move, in y only.
