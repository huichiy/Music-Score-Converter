# 08: Integrate and accept: the text editor changes nothing

**What to build:** with 01–07 together on one branch, a player can open any score in the text editor, press 应用 without changes, and nothing on the score or in playback changes. This ticket checks that promise end to end on real scores, the way a user would, and closes the feature. Spec: `.scratch/score-fidelity/spec.md` (story 38).

**Blocked by:** 01, 02, 03, 04, 05, 06, 07

**Status:** resolved

Decisions (2026-12-07 breakdown review):
- All tickets live on one branch, `feat/score-fidelity`, done in number order, at least one commit each. It merges into `main` only after this ticket passes.
- Each ticket did its own browser check (02: Coda highlight; 07: MIDI part selector); this ticket covers only the whole-feature round trip and wrap-up.
- The `(1 1)` behaviour change is recorded in the text format document (done in 06); there is no separate changelog.

- [x] Round trip on real scores: one with a mid-piece key change, one D.S. al Coda, one with three endings, one in 6/4 or 3/2 with dotted whole notes, one syncopated with half-beat ties across barlines. For each: open the text editor, press 应用 without changes, and the score and playback order are identical
- [x] Spot-check in the browser (playwright-cli) that the round-tripped scores render the key-change label, Coda signs and short-tie arcs
- [x] The text format document has lost the known limitations these tickets fixed
- [x] Opus whole-branch review done, findings fixed
- [x] `npm run test` and `npm run build` pass on the final branch

## Comments

**2026-12-07, Opus whole-branch review (branch `sf/review-fixes`).** Found and fixed:
- Must-fix: a short-tie chain no single value spells (`5/ | 5/ 5/ 5//`) wrote its last link as `-` (one beat), so a 4-beat bar read back as 4.75. Now the tie notes after an arc's continuation are written inside it as one value plus whole-beat dashes the reader re-spells exactly; a tie in a tuplet is an arc too; a tie nothing can carry (tuplet runs, 32nd fractions such as 0.625 beats, after a rest) is its own digit: struck again, bar and onsets exact. Pinned by round-trip tests on bar lengths and playback timing; JIANPU_FORMAT.md's limitation now says what is lost (the note split; a re-attack in the rare cases).
- Two "same pitch for a tie" tests (renderer pairing ignored chord notes, the text reader compared them) → one `sameTiePitch` in slurs.ts; a continuation naming no chord carries the chord on, one naming another chord is not a tie, on both sides.
- `KEY_CHANGE_AT` re-spelled `readKey`'s grammar → built from one source in textHeader.ts.
- Small duplication: `isPitchedTie`, one empty-part error constant, the unexplained `Math.min(beats, 260)` removed (splitDuration caps at 256).
- Store: `parsedXmlDoc` / `parsedMidi` → one tagged `partSource`, read through `parseSourcePart`.
- Docs: CLAUDE.md Shipped line; README no longer says MIDI takes the track with the most notes.

Left for the user (decided earlier, not changed): a bowing slur over two same notes reads back as a tie; D.S. al Coda prints as D.S. after 应用; MusicXML To Coda import forms.
