# 01: Random scores survive the text editor unchanged (property test)

**What to build:** a test that generates many random scores, puts each through the text editor's round trip (`serializeToText` → `parseFromText`), and fails when anything a player would notice changed. Score fidelity promised that 应用 without edits changes nothing (`.scratch/score-fidelity/spec.md`, story 38). That promise was broken three times by bugs that only a reviewer reading code caught:
- a 1.5-beat tie rounded to `--` grew its bar by half a beat;
- a chain of short ties grew a bar from 4 to 4.75 beats; every per-ticket review missed this, and only the whole-branch review found it;
- the third-ending fix was checked by a 200k random-score comparison that a reviewer wrote and then threw away.

This test keeps that comparison. Found in the score-fidelity retro (2026-12-07).

**Blocked by:** None (can start immediately). Do it before the other open tickets: `.scratch/direction-placement/issues/02` changes how the text is read, and this test is its safety net.

**Status:** resolved

Decisions:
- New file `scripts/test-roundtrip-property.ts`, added to the `test` script in `package.json` and to the test list in CLAUDE.md.
- A seeded generator (a small PRNG such as mulberry32, with a fixed seed), so a failure reproduces. On a failure, print the seed and the score's text.
- The generator covers what the text form claims to keep:
  - note lengths 32nd to dotted whole, dots;
  - ties, short ties and tie chains;
  - slurs, tuplets including `tupletLen`, chords, rests and X;
  - octave dots and accidentals;
  - articulations and grace notes;
  - `[N]` rest runs, repeats, `{N}` endings, `@N/M`, `1=X`;
  - dynamics and hairpins, and the Fine / D.C. / D.S. / Segno / Coda / To Coda directions.
- It leaves out exactly the cases `docs/JIANPU_FORMAT.md` lists as known limits, each named in a comment beside the exclusion, so the list and the test stay in step:
  - a slur over two identical notes (ADR 0001);
  - a slur ending between a tie's two notes;
  - tie chains inside a tuplet;
  - 32nd-note remainders;
  - a short tie after a rest;
  - the "D.S. al Coda" label.
- For every score, all of these hold after the round trip:
  - the same number of measures;
  - every measure the same length in beats (`noteBeats`);
  - the same `expandRepeats` measure order;
  - the same `buildPlaybackEvents` list (start beat, length, pitch);
  - serializing the result gives the same text again.
- The whole file runs in a few seconds (about 2000 scores), so `npm run test` stays quick. More scores can be run through an environment variable for a deep check.

- [x] A known-bad change is caught: temporarily writing a 1.5-beat tie as `--` again makes the test fail with a reproducible seed. Show this in the ticket's Comments; do not commit it.
- [x] `npm run test` runs the new file and it passes on `main`
- [x] Every exclusion names the `JIANPU_FORMAT.md` limitation it stands for
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-07 (Opus): `scripts/test-roundtrip-property.ts`, last in `npm run test`: 2000 scores in about 0.3 s; `ROUNDTRIP_SCORES=200000` passes in about 30 s (seeds 20261207 and 1 checked). Coverage over the default 2000 scores includes about 7200 ties (5300 short, 760 chains in a bar, 970 inside tuplets), 750 `tupletLen` groups, 5000 chords, 2400 X, 2400 grace notes, 465 `[N]` blocks, 670 `1=X`, 930 `@N/M`, and every direction tag.
- Known-bad change, not committed: `serializeNote` writes any tie of a beat or more as rounded dashes, and `isTextTie` lets it. The test fails on 416 of 2000 scores, first `seed 20261222`: measure lengths `[4,4,2,…]` → `[4,4,2.5,…]` (a 2/4 bar with `3':1/// --` grew by half a beat). Replay: `ROUNDTRIP_SEED=20261222 ROUNDTRIP_SCORES=1 npx tsx scripts/test-roundtrip-property.ts`.
- **The test found open bugs on `main`.** About 1 in 4 random scores failed at first, and none of these failures is a known limit. The user chose (2026-12-07) to keep this ticket to the test: the generator leaves those shapes out in `knownBug`, each line naming its ticket, and the line is deleted when the ticket is fixed:
  - `02` a tie chain in one bar adding up to x.75 beats is struck again (`runValue` spells the run with `beatsToType`, which rounds);
  - `03` a tie chain across a barline is struck again after the barline;
  - `04` a dash after a tuplet note changes the bar's length;
  - `05` a dash after a dotted 32nd shortens the bar by a 64th;
  - `06` a tie after a 32nd with a grace note holds the grace note's pitch (a playback bug that 应用 happens to fix, so the sound changes).
  This departs from the decision that every exclusion names a `JIANPU_FORMAT.md` limit: the six known-limit exclusions do; the five bug exclusions name tickets.
- Checks beyond the ticket: each measure's markings (repeats, volta, `1=X`, `@N/M`, dynamic, hairpin, direction kind) must also come back.
- "Serializing the result gives the same text again" holds for every score except a **respelled** one (45% of the default run): a whole-beat tie after a note in its own bar (`5 -` reads back as `5-`) or a tie chain (folded into one value). Its first text is right for the music but is not the text 应用 settles on, so with one press only its music is checked. `ROUNDTRIP_PRESSES=5` presses it again and checks the music each time. Today about 8% of scores fail that way (2026-12-07, 20000 scores). The cause is mostly 02: re-cutting a tied note makes new x.75 runs. 02's acceptance asks for this run.
- Generator scope decisions: tie continuations use quarter-beat multiples only (the 32nd-remainder limit); a tie always follows the pitched note right before it (the short-tie-after-a-rest limit); a slur never ends on a note that a tie continues (the one-arc-at-a-time limit, dash ties included: `( 1 5. ) -` re-reads as `( 1 ( 5- ) 5/ )` and loses the slur on the next press); two silent bars side by side are generated as a `[2]` block, which is how the text reads them back.
