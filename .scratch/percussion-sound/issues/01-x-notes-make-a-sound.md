# 01: X notes make a sound when the score plays

**What to build:** when a score with X notes (unpitched hits: drums, gongs, cymbals) is played, every X makes a short percussive sound at its place and length, and the follow highlight lights it like any other note. Today the scheduler skips X on purpose (time moves, nothing sounds, no highlight), so a percussion part goes quiet after its last pitched note and an all-X part plays nothing at all. Found during the audit-2 browser acceptance (see `.scratch/audit-2/issues/02-integrate-and-accept.md`, Comments).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Decisions (user, 2026-11-29):
- **One sound for every X.** A short percussive hit, the same whatever the instrument. Per-instrument sounds would first need instrument names read from the file, and exporters name the same gong differently (`Tam-tam`, `Gong`, 大锣); that can be a later ticket without undoing this one.
- **Speed follows the melody, volume sits a fixed step below it.** X is scheduled in beats like every other note, so the speed slider moves it too; a percussive hit at the melody's level drowns the tune. No new volume control.
- **X in a chord: not a case.** The MusicXML reader drops unpitched chord members (`docs/agents/parsers.md`, `<unpitched>`) and `ChordNote` cannot hold an X, so every X is a note on its own.

- [ ] A percussion score plays every X, not just its pitched notes
- [ ] Every X uses the same sound, a fixed step quieter than the melody
- [ ] An all-X score plays from start to end
- [ ] Each X is highlighted while it sounds, and clicking an X seeks to it like any other note
- [ ] Ties, rests, repeats, voltas and the speed slider work the same for X as for pitched notes
- [ ] Pitched-only scores sound exactly as before
- [ ] `npm run test` and `npm run build` pass
