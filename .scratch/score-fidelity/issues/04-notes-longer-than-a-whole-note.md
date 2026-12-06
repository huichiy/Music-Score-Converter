# 04: Notes longer than a whole note survive the text editor

**What to build:** a player with a slow movement in 6/4 or 3/2 can type `1-----` and get one six-beat note (a dotted whole), and a dotted whole note read from MusicXML keeps its dot through the text editor. Today `1-----` reads back as a four-beat whole note, and a dotted whole is written `1---`, so the bar shrinks by two beats. Spec: `.scratch/score-fidelity/spec.md` (stories 17–19).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Decisions (from the spec):
- Each dash keeps meaning one beat.
- Six beats (`1-----`) is a dotted whole note, and the serializer writes a dotted whole as `1-----`.
- Any other length past four beats that is not one written value becomes a whole note followed by one-beat tie continuations: `1----` (five beats) is a whole note tied to one more beat.

- [ ] Typed `1-----` parses to one dotted whole note
- [ ] A dotted whole note round-trips through the text editor (serialize → parse) with its dot
- [ ] Typed `1----` parses to a whole note followed by a one-beat tie continuation, and plays as one five-beat note
- [ ] Notes of four beats or less read and write exactly as before
- [ ] The text format document describes long notes; the OCR prompt contract tests still pass (update prompts with the document if they mention note lengths past four beats)
- [ ] `npm run test` and `npm run build` pass
