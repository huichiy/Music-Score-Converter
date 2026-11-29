# 01: X notes make a sound when the score plays

**What to build:** when a score with X notes (unpitched hits: drums, gongs, cymbals) is played, every X makes a short percussive sound at its place and length, and the follow highlight lights it like any other note. Today the scheduler skips X on purpose (time moves, nothing sounds, no highlight), so a percussion part goes quiet after its last pitched note and an all-X part plays nothing at all. Found during the audit-2 browser acceptance (see `.scratch/audit-2/issues/02-integrate-and-accept.md`, Comments).

**Blocked by:** None (can start immediately)

**Status:** resolved

Decisions (user, 2026-11-29):
- **One sound for every X.** A short percussive hit, the same whatever the instrument. Per-instrument sounds would first need instrument names read from the file, and exporters name the same gong differently (`Tam-tam`, `Gong`, 大锣); that can be a later ticket without undoing this one.
- **Speed follows the melody, volume sits a fixed step below it.** X is scheduled in beats like every other note, so the speed slider moves it too; a percussive hit at the melody's level drowns the tune. No new volume control.
- **X in a chord: not a case.** The MusicXML reader drops unpitched chord members (`docs/agents/parsers.md`, `<unpitched>`) and `ChordNote` cannot hold an X, so every X is a note on its own.

- [x] A percussion score plays every X, not just its pitched notes
- [x] Every X uses the same sound, a fixed step quieter than the melody
- [x] An all-X score plays from start to end
- [x] Each X is highlighted while it sounds, and clicking an X seeks to it like any other note
- [x] Ties, rests, repeats, voltas and the speed slider work the same for X as for pitched notes
- [x] Pitched-only scores sound exactly as before
- [x] `npm run test` and `npm run build` pass

## Comments

### Fixed (2026-11-29) on `feat/x-notes-sound`

`buildPlaybackEvents` now emits one event per X with `midi: null`, at the X's place and length; `tonePlayer` strikes a `MembraneSynth` for it (C2 at first, G3 since the fix below), a fixed step under the melody (`X_HIT_STEP_DB`: 8 dB at first, 4 dB since the user asked for it louder), sustain 0 so it is a hit whatever the written length. Highlight, click-to-seek, ties, repeats and the speed slider read the event list and needed no change. Tests in `scripts/test-shared.ts` (Unpitched notes): an X is an event with no pitch; an all-X part under `|: :|` with a tie and a rest plays every hit to the end; clicking an X of the second pass finds it.

Checked in Chromium through playwright-cli with a MusicXML part of `<unpitched>` notes and one pitched note: the highlight walked `X X 5 X | X X` in order to the end, and clicking the last X started playback there. Only console error: the dev server's missing favicon. The sound itself was not heard in automation — listen once in the browser to judge the drum and its level. `npm run test` exit 0, `npm run build` exit 0.

### No sound on laptop speakers (2026-11-30)

The user heard nothing from the X. Measured in Chromium with an `AnalyserNode` tapped onto every node that connects to the speakers: the hit was there (total level close to the melody's), but at C2 (65 Hz) its energy above 150 Hz was -49 to -55 dB against the melody's -29.6, about 20–25 dB down in the band laptop and phone speakers play. At G3 it is -37 to -38 dB, the intended ~8 dB under the melody (with the step later cut to 4 dB, ~4 dB under). No unit-test seam can hold this (the audio layer needs a real AudioContext); the check is the browser measurement.
