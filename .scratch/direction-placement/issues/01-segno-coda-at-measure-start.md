# 01: Segno and Coda are drawn at the start of the measure they mark

**What to build:** a player reading a D.S. al Coda score sees the Segno sign 𝄋 and the Coda sign 𝄌 over the measure the music jumps **to**, at its start, the way a printed page puts the sign at the jump target. Today every direction is drawn right-aligned at the **end** of its measure (`renderer.ts`, the `_direction` block: `x = currentX - 4`, `text-anchor="end"`), so "Coda" sits against the next measure's barline and reads as if the Coda began there. In `| 5 5 5 5 ||&coda | 6 6 6 6 ||` playback correctly jumps to `5 5 5 5`, but the label points at `6 6 6 6`. Segno has the same problem. Pre-existing on `main` before score fidelity. It is seen more often now that `&coda` can be typed. Found during the score-fidelity browser acceptance (2026-12-07, `.scratch/score-fidelity/issues/08-integrate-and-accept.md`).

**Blocked by:** None (can start immediately)

**Status:** resolved

Decisions:
- Placement follows the kind from `classifyDirection` (`directions.ts`, the one classifier). Do not test the label text a second time in the renderer.
  - `segno` and `coda` are drawn at the measure's start, left-aligned from `measureStartX`.
  - `fine`, `dc`, `ds` and `tocoda` stay at the measure end as now. They mark where the music leaves.
  - Anything unclassified also stays at the end.
- Only the drawing changes. Data, text syntax (`||&segno` / `||&coda` still close the bar that carries the mark), playback and the `data-m` / `data-rest-m` index spaces stay as they are.
- Segno and Coda are drawn as the signs, not the words (chosen by the user on 2026-12-07 from a mock of three options: words at the end as now, words at the start, signs at the start). Printed scores and the pages OCR reads show the signs.
  - The signs are drawn as SVG paths, never as the Unicode characters 𝄋 / 𝄌. Inter and most system fonts have no glyph for them; a mock drew the Segno character as an empty box, and a PNG export would do the same.
  - Segno: an S with a slanted line through it and a dot on each side. Coda: a circle with a cross through it, the lines reaching past the circle.
  - They are drawn in the score colour (`svgColor`), so dark mode and the export follow, at about the height of the direction text (roughly 14–20px).
- To Coda, D.S., D.C. and Fine keep their words. Writing To Coda as "To 𝄌" is out of scope.

- [x] Renderer test (reading the SVG string): a Coda measure draws the Coda sign as paths at that measure's start, left of its first note; there is no "Coda" text at its end and no 𝄌 character anywhere in the SVG
- [x] The same for Segno, from MusicXML (`<segno/>`, `<coda/>`) and from typed `||&segno` / `||&coda`
- [x] D.C., D.S., Fine and To Coda labels are drawn exactly where they are now
- [x] At a line start the sign clears the measure number, the same way the volta label shifts right of it
- [x] The sign does not run into a `1=X` key label, an `N/M` time label, or a volta `N.` label on the same measure
- [x] A measure that is a whole rest (in `jn-rest-group`) draws its Segno / Coda at its start too
- [x] `tests/fidelity_b_ds_al_coda.xml` checked in the browser (playwright-cli): the Segno sign over m2 and the Coda sign over m6, in light and dark mode and in a PNG export, with no empty boxes
- [x] `docs/agents/renderer.md` ("D.C. / D.S. direction text") describes the signs and the two placements
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-23: done. Signs are drawn by `renderSign` and placed by `placeSign` (`renderer.ts`; see `docs/agents/renderer.md`, Direction marks). Checked with headless Playwright (Chrome): light, dark, PNG export. Where a sign cannot be lifted over a slur or tuplet bracket (volta, or first line under the header), it moves right inside the bar; if the arc or brackets fill the bar it overlaps them.
