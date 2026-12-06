# Spec: what the score says survives editing, playback and import

**Status:** ready-for-agent

## Problem Statement

A musician loads a score, opens it in the text editor (Route B), maybe fixes a note, and presses 应用. Several things on the page quietly change or disappear on the way through, and nothing tells them:

- A **mid-piece key change** (`_key`) has no text syntax, so after 应用 every later degree is re-read in the opening key: the music after the modulation is now wrong.
- **Coda / To Coda** markings have no text syntax and vanish.
- A note longer than a whole note does not survive: `1-----` (six beats, a dotted whole in 6/4 or 3/2) reads back as a four-beat whole note, and a dotted whole note is written out as `1---`, losing its dot.
- A **tie shorter than one beat** across a barline (a half-beat 5 at the end of one bar that carries half a beat into the next, common in syncopated phrases) is written as `-`, which always means one beat. After 应用 the next bar is half a beat too long, and the score and playback both change. The score itself also draws that continuation as an underlined `-`, a symbol jianpu does not have: a 增时线 `-` is always one beat.

Playback has two gaps:

- **To Coda** is ignored: a D.S. al Coda piece plays straight on to the end instead of jumping to the Coda.
- A **third ending** (`{3}`) never plays: repeat sections are played twice, whatever the endings say.

And **MIDI import** reads only the track with the most notes. A player whose part is not that track (an inner or bass voice) cannot choose it: the part selector is hidden for MIDI files, and the remembered part (我的声部) is never applied.

## Solution

- The text editor writes and reads everything the score holds in these cases, so opening a score in the text editor and pressing 应用 without changes leaves it exactly as it was:
  - a mid-piece key change is written `1=D` at the start of the measure where it happens, the way a jianpu page prints it;
  - Coda and To Coda are written `&coda` and `&tocoda`, next to the existing `&segno`;
  - six beats are `1-----` and read back as a dotted whole note;
  - a tie shorter than one beat is written the way jianpu writes it: the digit again with its own length, joined to the previous note by an arc, `(5/ | 5/)`. An arc around exactly two adjacent notes of the same pitch is a tie (延音线, played once); around different notes it stays a slur (连音线).
- The score draws a tie shorter than one beat the standard way: the digit again, with its 减时线, under a tie arc from the note it continues. A one-beat (or longer) continuation keeps drawing `-`.
- Playback follows To Coda after the D.C. / D.S. jump, and plays every ending of a volta bracket in order (a `{3}` gets a third pass).
- A MIDI file lists every pitched track as a part. The default is chosen the same way as for MusicXML (remembered part first, then melody scoring), the part selector is shown when there is more than one, and choosing another part re-reads that track from the file already loaded.

## User Stories

1. As a 笛子 player whose piece modulates halfway, I want the key change to survive the text editor, so that fixing one wrong note doesn't re-key the whole second half.
2. As a player typing a score by hand, I want to write `1=D` at the start of a measure, so that the score changes key there just as a printed jianpu page does.
3. As a player, I want the bold `1=D` label to appear on the score where I wrote it, so that I can see where the key changes.
4. As a player, I want the music after a `1=D` in the text to play in the new key, so that playback matches what I typed.
5. As a player, I want transposing a score with a text-entered key change to shift that key change too, so that transposition behaves the same whatever the score came from.
6. As a player who opens a MusicXML score with a key change in the text editor, I want to see the `1=D` written at the right measure, so that I know the editor kept it.
7. As a player, I want a `1=X` the same as the key already in force to be harmless, so that copying a label twice doesn't break anything.
8. As a player using a score with D.S. al Coda, I want the Coda and To Coda markings to survive the text editor, so that the score still shows where to jump.
9. As a player, I want to type `&coda` and `&tocoda`, so that I can enter a Coda piece by hand.
10. As a player, I want playback to jump from To Coda to the Coda after the D.S. or D.C., so that I hear the piece in the order it is played.
11. As a player, I want To Coda to be ignored the first time through, so that playback doesn't skip the middle of the piece.
12. As a player, I want a D.S. / D.C. piece with a To Coda but no Coda to keep playing to the end, so that a half-marked score doesn't stop in the middle.
13. As a player, I want the follow highlight to jump to the Coda with the sound, so that I can follow where we are.
14. As a player with a three-ending repeat, I want the third pass to play the `{3}` ending, so that the third time through sounds the way it is written.
15. As a player, I want a two-ending repeat to play exactly as it does today, so that the change doesn't disturb the common case.
16. As a player, I want after a D.C. / D.S. only the last ending of each bracket to play (as today, now including a `{3}`), so that the return trip is played the usual way.
17. As a player with a slow movement in 6/4 or 3/2, I want `1-----` to be one six-beat note, so that a dotted whole note can be typed.
18. As a player, I want a dotted whole note from a MusicXML file to keep its dot through the text editor, so that the bar doesn't shrink by two beats.
19. As a player, I want five dashes `1----` (five beats) to read as a whole note tied to one more beat, so that every count of dashes means what it says.
20. As a player, I want a tie shorter than one beat to keep its length through the text editor, so that a syncopated phrase doesn't gain half a beat.
21. As a player, I want to write such a tie as `(5/ | 5/)`, so that the text reads like the jianpu page: the note again, joined by an arc.
22. As a player, I want the score to draw that tie as the digit with its 减时线 and a tie arc, so that the page looks like real jianpu and not like an underlined `-`.
23. As a player, I want a tied note to sound once, not twice, so that a tie is heard as one long note.
24. As a player, I want the follow highlight to stay on the first note through its tie, so that the highlight doesn't flash on a note that isn't attacked.
25. As a player, I want an arc around two *different* notes to stay a slur, so that phrasing marks keep working.
26. As a player, I want an arc around three or more notes to stay a slur even if two of them are the same, so that only an arc around exactly a pair of identical notes becomes a tie.
27. As a player, I want a tie inside one bar (not only across a barline) to work the same way, so that syncopation within a bar can be written too.
28. As a player who OCRs a jianpu page, I want the OCR to write a tie arc over two identical notes as `(5/ 5/)`, so that recognised scores keep their ties.
29. As a player who OCRs a page with a key change, I want the OCR to write `1=D` where the page prints it, so that the recognised score keeps the modulation.
30. As a player who OCRs a page with Coda signs, I want them written as `&coda` / `&tocoda`, so that playback can follow them.
31. As a 中阮 player given a MIDI file of the whole ensemble, I want to pick my track from the part selector, so that I see my part and not the melody.
32. As a player, I want the part I picked before to be chosen automatically in MIDI files too, so that I don't pick it on every file.
33. As a player, I want MIDI tracks named the way the file names them (or by instrument when unnamed), so that I can tell which part is which.
34. As a player, I want drum tracks left out of the MIDI part list, so that I am never offered a "part" of drum sounds as pitches.
35. As a player, I want a single-track MIDI file to behave as it does today (no selector), so that simple files stay simple.
36. As a player, I want switching MIDI parts to keep the score's title, key, meter and tempo, so that only the notes change.
37. As a player, I want a MIDI file whose tracks are all empty to give the same friendly error as today, so that a bad file is still explained.
38. As a player, I want every one of these to round-trip: open the text editor, press 应用 without changes, and nothing on the score or in playback changes, so that I can trust the editor.

## Implementation Decisions

- **Text editor syntax** (Route B), all written at the measure positions the existing markings already use, and all following the rule that a marking written before a barline or a `[N]` block waits for the notes of its bar:
  - Key change: `1=X` (X one of the header key spellings) at the start of a measure sets that measure's `_key`. The serializer writes `1=X` on exactly the measures that carry `_key` (never on measure 0, which the header covers). This retires the documented rule that the serializer drops `_key`.
  - Coda / To Coda: `&coda` and `&tocoda`, read through the shared direction classifier, which already knows both kinds; the serializer stops treating them as untaggable.
  - Long notes: dashes keep meaning one beat each. Six beats (`1-----`) is a dotted whole note; the serializer writes a dotted whole as `1-----`. Any other length past four beats that is not one written value becomes a whole note followed by one-beat tie continuations.
  - Ties shorter than a beat: an arc `( … )` that encloses exactly two adjacent notes of the same pitch (degree, octave, accidental; same chord notes) is a tie: the second note becomes a tie continuation with its own written length. The serializer writes a continuation that is not a whole number of beats as the digit with its length, enclosed with the note it continues in one arc. Whole-beat continuations keep being written `-`.
  - When the tied-from note already belongs to an open slur, the model's one-arc-at-a-time rule applies: the tie is written and the slur is not extended through it. This is the known limit of the text form; the score is not changed by it.
- **Renderer**: a tie continuation shorter than one beat (eighth, 16th, 32nd, dotted, or in a tuplet) draws the continued pitch's digit with its 减时线 and dots, under a tie arc from the note it continues, including across a barline and across a line break. A one-beat or longer continuation keeps drawing `-`. Drawable arcs keep coming from the single slur/tie pairing so the renderer and serializer agree.
- **Playback scheduler, repeat expansion**:
  - To Coda: only after the D.C. / D.S. jump, at the end of a To Coda measure, the performance continues at the first Coda measure after it; with no Coda after it, playback carries on. Before the jump, To Coda is ignored. One jump per performance, as for D.C. / D.S.
  - Endings: the number of passes through a repeat section is the highest ending number in the bracket that closes it (at least two). Pass k plays the measures marked `{k}`. After a D.C. / D.S. only the last ending of each bracket plays, as today. The runaway guard stays.
- **MIDI import**: the MIDI reader takes a track choice; file loading lists every pitched, non-empty, non-drum track as a part (track name, else instrument name, else a numbered fallback), applies remembered-part matching and then the same melody scoring used for MusicXML, and shows the part selector when there are two or more. The loaded score keeps what it needs to re-read another track without reading the file again. Part change for MIDI goes through the same one-commit load path as MusicXML.
- **OCR prompts**: the prompts teach `1=X` key changes, `&coda` / `&tocoda`, and the two-note tie arc. Prompts, the text format document and the prompt contract tests change together (existing rule).
- **Docs**: the text format document gains the new syntax and loses the matching known limitations; the parsers, renderer and playback subsystem docs and CLAUDE.md's `_key` contract are updated with the behaviour.

## Testing Decisions

- A good test drives a public entry point with a small score and asserts what a user would notice (the measures, durations and markings after a round trip; the order measures play in; the parts a file offers), never internal helpers.
- Seams, all existing (confirmed with the user; the renderer seam added after the tie decision):
  1. **Route B round trip**: serialize a score to text, parse it back, compare. Covers key changes, Coda / To Coda, dotted whole notes and long notes, short ties, and the slur/tie boundary (arc over different notes, over three notes). Also typed text → measures for the new syntax. Prior art: the Route B round-trip and editor test files, and the OCR prompt contract tests that pin the syntax.
  2. **Repeat expansion**: the measure order playback produces. Covers To Coda after D.S. and D.C., To Coda ignored before the jump, To Coda with no Coda, third endings, two endings unchanged, endings after a jump. Prior art: the existing D.C. / D.S. / Fine expansion tests.
  3. **File loading**: load a MIDI file through the injected MIDI reader and check the part list, the default part (remembered part and melody scoring), a part switch, and single-track and drum-only files. Prior art: the file-loading tests (friendly errors, part key fallback) and the MIDI reader tests.
  4. **Renderer SVG**: render a score with a sub-beat tie and read back what was drawn (a digit, not `-`; an arc between the two notes, across a barline). Prior art: the renderer tests that read drawing positions out of the SVG string.
- The part selector itself and the follow highlight through a Coda jump are checked in the browser (playwright-cli), as with earlier features.

## Out of Scope

- 笛子 ornaments (`<ornaments>`, `1[tr]` and the rest): needs its own design round (`/grill-with-docs`): how each symbol is drawn and whether playback performs it.
- Multi-voice rendering: an architectural change, its own effort.
- Whether a one-beat-or-longer tie across a barline should also be drawn as the digit again with an arc rather than a bar-opening `-`: today's `-` is kept; raise it separately if wanted.
- Free-text directions other than Fine / D.C. / D.S. / Segno / Coda / To Coda (e.g. "rit."), which still have no text syntax.
- Turning MIDI drum tracks into X parts.
- An English interface.
- The dev-only `blob:` console error when the cropper opens (not user-facing).

## Further Notes

- Behaviour change to flag in the release notes: text that already contains an arc around two adjacent identical notes, such as `(1 1)`, used to play twice and will now play once, which is how a jianpu reader reads that arc.
- Jianpu facts this spec relies on (checked 2026-11-30 against jianpu theory tutorials): a 增时线 `-` always adds one beat; a 减时线 goes under a digit only; a 延音线 joins notes of the same pitch, played once for their combined length. A tie shorter than one beat therefore has to be the digit again under an arc.
- The orchestra pilot's first issue (#1) was about ties: a tie only continues into a note of the same pitch. The new text tie rule is its mirror image (an arc over a same-pitch pair is a tie) and must not loosen that MusicXML rule.
