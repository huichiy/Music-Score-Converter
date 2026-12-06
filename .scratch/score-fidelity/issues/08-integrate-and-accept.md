# 08: Integrate and accept: the text editor changes nothing

**What to build:** with 01–07 together on one branch, a player can open any score in the text editor, press 应用 without changes, and nothing on the score or in playback changes. This ticket checks that promise end to end on real scores, the way a user would, and closes the feature. Spec: `.scratch/score-fidelity/spec.md` (story 38).

**Blocked by:** 01, 02, 03, 04, 05, 06, 07

**Status:** ready-for-agent

Decisions (2026-12-07 breakdown review):
- All tickets live on one branch, `feat/score-fidelity`, done in number order, at least one commit each. It merges into `main` only after this ticket passes.
- Each ticket did its own browser check (02: Coda highlight; 07: MIDI part selector); this ticket covers only the whole-feature round trip and wrap-up.
- The `(1 1)` behaviour change is recorded in the text format document (done in 06); there is no separate changelog.

- [x] Round trip on real scores: one with a mid-piece key change, one D.S. al Coda, one with three endings, one in 6/4 or 3/2 with dotted whole notes, one syncopated with half-beat ties across barlines. For each: open the text editor, press 应用 without changes, and the score and playback order are identical
- [x] Spot-check in the browser (playwright-cli) that the round-tripped scores render the key-change label, Coda signs and short-tie arcs
- [x] The text format document has lost the known limitations these tickets fixed
- [ ] Opus whole-branch review done, findings fixed
- [x] `npm run test` and `npm run build` pass on the final branch
