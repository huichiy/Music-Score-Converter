# 01: Random scores survive the text editor unchanged (property test)

**What to build:** a test that generates many random scores, puts each through the text editor's round trip (`serializeToText` → `parseFromText`), and fails when anything a player would notice changed. Score fidelity promised that 应用 without edits changes nothing (`.scratch/score-fidelity/spec.md`, story 38). That promise was broken three times by bugs that only a reviewer reading code caught:
- a 1.5-beat tie rounded to `--` grew its bar by half a beat;
- a chain of short ties grew a bar from 4 to 4.75 beats; every per-ticket review missed this, and only the whole-branch review found it;
- the third-ending fix was checked by a 200k random-score comparison that a reviewer wrote and then threw away.

This test keeps that comparison. Found in the score-fidelity retro (2026-12-07).

**Blocked by:** None (can start immediately). Do it before the other open tickets: `.scratch/direction-placement/issues/02` changes how the text is read, and this test is its safety net.

**Status:** ready-for-agent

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

- [ ] A known-bad change is caught: temporarily writing a 1.5-beat tie as `--` again makes the test fail with a reproducible seed. Show this in the ticket's Comments; do not commit it.
- [ ] `npm run test` runs the new file and it passes on `main`
- [ ] Every exclusion names the `JIANPU_FORMAT.md` limitation it stands for
- [ ] `npm run test` and `npm run build` pass
