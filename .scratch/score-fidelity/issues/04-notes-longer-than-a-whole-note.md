# 04: Notes longer than a whole note survive the text editor

**What to build:** a player with a slow movement in 6/4 or 3/2 can type `1-----` and get one six-beat note (a dotted whole), and a dotted whole note read from MusicXML keeps its dot through the text editor. Today `1-----` reads back as a four-beat whole note, and a dotted whole is written `1---`, so the bar shrinks by two beats. Spec: `.scratch/score-fidelity/spec.md` (stories 17–19).

**Blocked by:** None (can start immediately)

**Status:** resolved

Decisions (from the spec):
- Each dash keeps meaning one beat.
- Six beats (`1-----`) is a dotted whole note, and the serializer writes a dotted whole as `1-----`.
- Any other length past four beats that is not one written value becomes a whole note followed by one-beat tie continuations: `1----` (five beats) is a whole note tied to one more beat.

- [x] Typed `1-----` parses to one dotted whole note
- [x] A dotted whole note round-trips through the text editor (serialize → parse) with its dot
- [x] Typed `1----` parses to a whole note followed by a one-beat tie continuation, and plays as one five-beat note
- [x] Notes of four beats or less read and write exactly as before
- [x] The text format document describes long notes; the OCR prompt contract tests still pass (update prompts with the document if they mention note lengths past four beats)
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-07 (review): met. One deviation from "one-beat tie continuations": a length past a whole note is cut like `splitDuration` and the bar-start `---` path (7 = whole + one dotted-half tie, 8 = two wholes). The renderer draws every continuation one `-` per beat and the serializer writes one dash per beat, so page, text and playback are the same as one-beat pieces (renderer tests pin it). Documented in `docs/agents/parsers.md`.
- Left for 05: sub-beat leftovers (`1. - - -` = 4.5 beats → whole + eighth tie) still serialize as one dash, so they grow to 5 beats on 应用. Tail pieces of `1:3----` carry no chordNotes (same as a bar-start `-`); playback still holds both voices.
