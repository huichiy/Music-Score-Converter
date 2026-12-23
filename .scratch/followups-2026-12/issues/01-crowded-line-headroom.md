# 01: Marks above a crowded bar do not touch each other

**What to build:** on a bar where a Segno / Coda sign meets a volta, a tuplet bracket or a slur (and on the first line under the header), the marks above the notes are all clear of each other. Today the sign stays at its bar's start and a slur or a tuplet "3" can touch its foot, because the line has a fixed headroom.

Do it together with `.scratch/score-fidelity-followups/issues/02-tuplet-number-clears-measure-number.md`: both are about what sits above a line's first bar. The user asked for both on 2026-12-23, without waiting for the new design.

**Blocked by:** None

**Status:** ready-for-agent

Decisions:
- The sign stays at its bar's start. A line that needs more room gets it: its baseline moves down by exactly what its most crowded bar lacks. A line that needs none keeps today's position to the pixel.
- Only vertical positions change, for the whole line together. Horizontal positions, widths and the `data-m` / `data-n` / `data-rest-m` index spaces stay as they are.
- A volta keeps its line above everything else on its bar.

- [ ] Renderer tests: sign + volta + triplet at a line start, sign + slur on the first line, sign + volta + slur: no overlap between the sign, the "3", the bracket, the arc and the volta label
- [ ] A score with no such bar gives the same SVG as before, byte for byte (except the tuplet fix of the other ticket)
- [ ] Looked at in a browser, light and dark, and in a PNG export
- [ ] `docs/agents/renderer.md` describes the headroom
- [ ] `npm run test` and `npm run build` pass
