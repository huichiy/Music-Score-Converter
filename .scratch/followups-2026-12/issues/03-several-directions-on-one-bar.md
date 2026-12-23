# 03: One bar can carry several directions

**What to build:** a bar that is both To Coda and D.S. (or Segno and Fine, …) keeps both: imported, typed, drawn, played and written back. Today `_direction` holds one text and the other is lost, so playback misses a jump. The user chose this on 2026-12-23.

**Blocked by:** None

**Status:** ready-for-agent

Decisions:
- A bar holds a list of directions, in reading order, at most one of each kind from `classifyDirection`; a repeated kind keeps the last one written. Free text ("rit.") is not a kind and is kept as before.
- Text: `| 1 2 3 4 &tocoda &ds |` and `||&tocoda&ds` both work; the serializer writes the glued form. A bar with one direction is written exactly as today.
- Drawing: Segno and Coda signs side by side at the bar's start; the word labels at the bar's end on one line, in order.
- Playback on one bar: To Coda is checked first, and counts only after a D.C. / D.S. has jumped; then Fine (also only after a jump); then D.C. / D.S. So To Coda + D.S. plays through, jumps back at the D.S., and at the second visit leaves for the Coda.
- MusicXML: every direction of the kept staff on the bar is read; a sign and its own `<sound>` are one direction, not two.

- [ ] Tests for each decision, a D.S. al Coda whose To Coda and D.S. share a bar included
- [ ] The random round-trip test generates bars with two directions
- [ ] `docs/JIANPU_FORMAT.md`, `docs/agents/*.md` and the types section of `CLAUDE.md` describe it
- [ ] `npm run test` and `npm run build` pass
