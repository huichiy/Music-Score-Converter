# 01: MusicXML To Coda written as a sound or a sign is read as To Coda

**What to build:** a D.S. al Coda score from MuseScore, Sibelius or Finale plays its Coda jump whichever way the file writes To Coda. Today the MusicXML reader (`parseXMLToNoteObjects`, the direction block in `parser.ts`) gets three forms wrong:
- **`<sound tocoda="…"/>` with no words:** never read. The `<sound>` fallback knows dacapo, dalsegno, fine and segno only, and `<sound coda="…"/>` is not read either.
- **The word "To" plus a `<coda/>` sign:** "To" is not a direction word, so the sign alone is read and the bar becomes a **Coda**, not a To Coda. After a D.S. playback then finds no To Coda and plays straight through, and the Coda target sits on the wrong bar.
- **The text "To 𝄌":** `classifyDirection` matches "To Coda" and a lone "𝄌", not this combination.

Seen in the ticket 02 review of score fidelity (`.scratch/score-fidelity/issues/02-coda-and-to-coda.md`); left out of that ticket.

**Blocked by:** None (can start immediately)

**Status:** resolved

Decisions:
- `classifyDirection` stays the one classifier and learns "To 𝄌" (and "to 𝄌") as `tocoda`. The parser does not test the text a second time.
- In one `<direction>`, a `<words>` that is exactly "To" next to a `<coda/>` sign reads as "To Coda".
- The `<sound>` fallback reads `tocoda` → "To Coda" and `coda` → "Coda", in the same way as the attributes it already reads.
- Printed words still win over `<sound>`, as now.

- [x] Parser test with one inline MusicXML file per form: `<sound tocoda>` alone, `<sound coda>` alone, "To" + `<coda/>`, "To 𝄌". Each gives the right `_direction`.
- [x] Words "To Coda" with a `<sound tocoda>` still read as To Coda (the MuseScore export), unchanged
- [x] Playback test: a D.S. al Coda file using `<sound tocoda>` plays the same measure order as `tests/fidelity_b_ds_al_coda.xml`
- [x] `docs/agents/parsers.md` (MusicXML directions) lists the forms
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-23: all three forms are read. `classifyDirection` knows "To 𝄌", so the text editor writes `&tocoda` for it and playback takes the jump. The page still draws the printed words.
- 2026-12-23 (review): a `<coda/>` with a `<sound tocoda>` in its own `<direction>` is To Coda too, and so are "To" and "𝄌" / "Coda" split over two `<words>`. "To 𝄌" ranks with the signs, so a printed D.S., Fine or Segno on the same bar still wins.
- 2026-12-23 (branch review): a sign printed in front of the words ("𝄌 To Coda", "𝄋 D.S.") no longer decides. "𝄌 To Coda" read as the Coda, so the page drew a Coda sign there and playback had no To Coda to leave from.
