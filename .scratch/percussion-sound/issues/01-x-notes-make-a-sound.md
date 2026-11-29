# 01: X notes make a sound when the score plays

**What to build:** when a score with X notes (unpitched hits: drums, gongs, cymbals) is played, every X makes a short percussive sound at its place and length, and the follow highlight lights it like any other note. Today the scheduler skips X on purpose (time moves, nothing sounds, no highlight), so a percussion part goes quiet after its last pitched note and an all-X part plays nothing at all. Found during the audit-2 browser acceptance (see `.scratch/audit-2/issues/02-integrate-and-accept.md`, Comments).

**Blocked by:** None (can start immediately)

**Status:** needs-triage

Open questions for the user before this is ready for an agent:
- One sound for every X, or a different sound per instrument (drum / gong / cymbal) where the file names it?
- Should the sound follow the playback volume and speed like the melody, or be quieter?
- Does an X in a chord (an X together with pitched notes) sound both?

- [ ] A percussion score plays every X, not just its pitched notes
- [ ] An all-X score plays from start to end
- [ ] Each X is highlighted while it sounds, and clicking an X seeks to it like any other note
- [ ] Ties, rests, repeats, voltas and the speed slider work the same for X as for pitched notes
- [ ] Pitched-only scores sound exactly as before
- [ ] `npm run test` and `npm run build` pass
