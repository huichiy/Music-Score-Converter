# 02: A tuplet bracket at a line start clears the measure number

**What to build:** when a line starts with a tuplet (a triplet on the first beat of a new line), its bracket and its "3" stay clear of the italic measure number printed at the line start. Today the bracket is drawn at baseline − 28 (`renderTupletBracket` in `renderer.ts`) and the measure number at baseline − 30, so the bracket's left line runs through the number. Reported in the score-fidelity whole-branch review; not yet seen in a screenshot.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Decisions:
- First reproduce it: render a score whose second line opens with a triplet, and take a PNG through playwright-cli. If nothing overlaps, close the ticket as wontfix with the screenshot in Comments.
- If it does overlap, fix it the way the volta label already does: at a line start, shift the tuplet's left end right by the measure number's width (`labelShift`, from `startLine()`'s digit count). The bracket still spans the group, and the "3" stays centred on what is left of the bracket.
- Only the drawing changes. Note positions, widths and the `data-m` / `data-n` index spaces stay as they are.

- [ ] Renderer test (reading the SVG string): at a line start the tuplet bracket's left x is right of the measure number's right edge; mid-line tuplets are unchanged
- [ ] Before and after PNGs in the ticket's Comments
- [ ] `docs/agents/renderer.md` (tuplets) mentions the shift
- [ ] `npm run test` and `npm run build` pass
