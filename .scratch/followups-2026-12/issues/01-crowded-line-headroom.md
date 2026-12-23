# 01: Marks above a crowded bar do not touch each other

**What to build:** on a bar where a Segno / Coda sign meets a volta, a tuplet bracket or a slur (and on the first line under the header), the marks above the notes are all clear of each other. Today the sign stays at its bar's start and a slur or a tuplet "3" can touch its foot, because the line has a fixed headroom.

Do it together with `.scratch/score-fidelity-followups/issues/02-tuplet-number-clears-measure-number.md`: both are about what sits above a line's first bar. The user asked for both on 2026-12-23, without waiting for the new design.

**Blocked by:** None

**Status:** resolved

Decisions:
- The sign stays at its bar's start. A line that needs more room gets it: its baseline moves down by exactly what its most crowded bar lacks. A line that needs none keeps today's position to the pixel.
- Only vertical positions change, for the whole line together. Horizontal positions, widths and the `data-m` / `data-n` / `data-rest-m` index spaces stay as they are.
- A volta keeps its line above everything else on its bar.

- [x] Renderer tests: sign + volta + triplet at a line start, sign + slur on the first line, sign + volta + slur: no overlap between the sign, the "3", the bracket, the arc and the volta label
- [x] A score with no such bar gives the same SVG as before, byte for byte (except the tuplet fix of the other ticket)
- [x] Looked at in a browser, light and dark, and in a PNG export
- [x] `docs/agents/renderer.md` describes the headroom
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-23: done. A sign bar that does not fit moves its line down by what it lacks (5 for volta + triplet, 9 for a slur under the header or a volta); volta lines stay where they were. The limit includes the 2px the sign keeps from what is under it, so a few bars that only came within 0.5-1px (sign over a triplet bracket or a tie, under a volta) move by 1-2px too. Looked at in the browser, light, dark and PNG export. Not covered, no sign involved: a slur from a line's first note still runs through the measure number and a volta's "1." label.
- 2026-12-23 (review): the slur case above is fixed. A slur (and a tie arc lifted over two octave dots) starts right of the measure number and of the volta label, whether it begins in the bar or continues from the line above. Still open: a slur that comes from an earlier bar and passes over a mid-line volta label crosses the label. Also: under a line with a hairpin, a lifted sign keeps 2px more, because it looked joined to the hairpin.
