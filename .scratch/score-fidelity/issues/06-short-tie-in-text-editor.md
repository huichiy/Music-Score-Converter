# 06: A tie shorter than one beat survives the text editor (`(5/ | 5/)`)

**What to build:** a syncopated phrase with a tie shorter than one beat keeps its length through the text editor, and a player can type it the way a jianpu page shows it: the note again, joined by an arc, `(5/ | 5/)`. A tied note sounds once and the follow highlight stays on the first note through the tie. Today the continuation is written `-`, which always means one beat, so after 应用 the next bar is half a beat too long and both the score and playback change. Spec: `.scratch/score-fidelity/spec.md` (stories 20–21, 23–28).

**Blocked by:** 05 (the shared arc pairing the serializer writes from)

**Status:** ready-for-agent

Decisions (from the spec, and the 2026-12-07 breakdown review):
- An arc `( … )` that encloses exactly two adjacent notes of the same pitch (degree, octave, accidental; same chord notes) is a tie: the second note becomes a tie continuation with its own written length. Within a bar or across a barline.
- An arc around two different notes, or around three or more notes (even if two are the same), stays a slur.
- The serializer writes a continuation that is not a whole number of beats as the digit with its length, enclosed with the note it continues in one arc. Whole-beat continuations keep being written `-`.
- When the tied-from note already belongs to an open slur, the one-arc-at-a-time rule applies: the tie is written and the slur is not extended through it. This is the known limit of the text form; the score is not changed by it.
- This must not loosen the MusicXML rule that a tie only continues into a note of the same pitch (orchestra pilot issue #1); the text rule is its mirror image.
- **Behaviour change:** text already containing `(1 1)` used to play twice and now plays once. Write this next to the tie rule in the text format document, saying what it was before and what it is now.

- [ ] Typed `(5/ | 5/)` parses to a half-beat 5 tied to a half-beat continuation; it plays as one note and the highlight stays on the first 5
- [ ] A score with a half-beat tie across a barline round-trips through the text editor with every bar's length unchanged
- [ ] A tie inside one bar round-trips the same way
- [ ] `(1 2)` and `(1 1 2)` stay slurs; `(1 1)` becomes a tie
- [ ] A tie whose first note is inside an open slur follows the one-arc-at-a-time rule and the score is unchanged by the round trip
- [ ] MusicXML pitch-changing ties are still read as slurs (existing issue #1 tests pass)
- [ ] The OCR prompts write a tie arc over two identical notes as `(5/ 5/)`; the text format document (with the `(1 1)` behaviour note) and the prompt contract tests change in the same commit
- [ ] The parsers subsystem doc describes the tie rule
- [ ] `npm run test` and `npm run build` pass
