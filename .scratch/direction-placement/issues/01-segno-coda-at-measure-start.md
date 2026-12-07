# 01: Segno and Coda are drawn at the start of the measure they mark

**What to build:** a player reading a D.S. al Coda score sees the Segno and Coda labels over the measure the music jumps **to**, at its start, the way a printed page puts the sign at the jump target. Today every direction is drawn right-aligned at the **end** of its measure (`renderer.ts`, the `_direction` block: `x = currentX - 4`, `text-anchor="end"`), so "Coda" sits against the next measure's barline and reads as if the Coda began there. In `| 5 5 5 5 ||&coda | 6 6 6 6 ||` playback correctly jumps to `5 5 5 5`, but the label points at `6 6 6 6`. Segno has the same problem. Pre-existing on `main` before score fidelity. It is seen more often now that `&coda` can be typed. Found during the score-fidelity browser acceptance (2026-12-07, `.scratch/score-fidelity/issues/08-integrate-and-accept.md`).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Decisions:
- Placement follows the kind from `classifyDirection` (`directions.ts`, the one classifier). Do not test the label text a second time in the renderer.
  - `segno` and `coda` are drawn at the measure's start, left-aligned from `measureStartX`.
  - `fine`, `dc`, `ds` and `tocoda` stay at the measure end as now. They mark where the music leaves.
  - Anything unclassified also stays at the end.
- Only the drawing changes. Data, text syntax (`||&segno` / `||&coda` still close the bar that carries the mark), playback and the `data-m` / `data-rest-m` index spaces stay as they are.
- The label still says "Segno" / "Coda" in words. Drawing the 𝄋 / 𝄌 symbols is out of scope.

- [ ] Renderer test (reading the SVG string): a Coda measure's label is anchored at that measure's start, left of its first note, and not at its end
- [ ] The same for Segno, from MusicXML (`<segno/>`, `<coda/>`) and from typed `||&segno` / `||&coda`
- [ ] D.C., D.S., Fine and To Coda labels are drawn exactly where they are now
- [ ] At a line start the label clears the measure number, the same way the volta label shifts right of it
- [ ] The label does not run into a `1=X` key label, an `N/M` time label, or a volta `N.` label on the same measure
- [ ] A measure that is a whole rest (in `jn-rest-group`) draws its Segno / Coda at its start too
- [ ] `tests/fidelity_b_ds_al_coda.xml` checked in the browser (playwright-cli): Segno over m2, Coda over m6, on screen and in a PNG export
- [ ] `docs/agents/renderer.md` ("D.C. / D.S. direction text") describes the two placements
- [ ] `npm run test` and `npm run build` pass
