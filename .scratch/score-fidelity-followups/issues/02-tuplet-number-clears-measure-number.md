# 02: A tuplet bracket at a line start clears the measure number

**What to build:** when a line starts with a tuplet (a triplet on the first beat of a new line), its bracket and its "3" stay clear of the italic measure number printed at the line start. Today the bracket is drawn at baseline − 28 (`renderTupletBracket` in `renderer.ts`) and the measure number at baseline − 30, so the bracket's left line runs through the number. Reported in the score-fidelity whole-branch review; not yet seen in a screenshot.

**Blocked by:** None (can start immediately)

**Status:** resolved

Decisions:
- First reproduce it: render a score whose second line opens with a triplet, and take a PNG through playwright-cli. If nothing overlaps, close the ticket as wontfix with the screenshot in Comments.
- If it does overlap, fix it the way the volta label already does: at a line start, shift the tuplet's left end right by the measure number's width (`labelShift`, from `startLine()`'s digit count). The bracket still spans the group, and the "3" stays centred on what is left of the bracket.
- Only the drawing changes. Note positions, widths and the `data-m` / `data-n` index spaces stay as they are.

- [x] Renderer test (reading the SVG string): at a line start the tuplet bracket's left x is right of the measure number's right edge; mid-line tuplets are unchanged
- [x] Before and after PNGs in the ticket's Comments
- [x] `docs/agents/renderer.md` (tuplets) mentions the shift
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-23: reproduced (a triplet opening line 2: the bracket's left hook ran through the "5"), then fixed: at a line start the bracket begins right of the measure number and the 3 is centred on what is left. Screenshots: `../assets/02-before.png`, `../assets/02-after.png`. One older test (`it spans exactly the two notes`) was a line-start group and now expects the shifted left end.
- 2026-12-23 (review): a group too short for its bracket (32nds beside a three-digit number) had its left line drawn backwards; it now prints the 3 alone.
