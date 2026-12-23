# 03: One bar can carry several directions

**What to build:** a bar that is both To Coda and D.S. (or Segno and Fine, …) keeps both: imported, typed, drawn, played and written back. Today `_direction` holds one text and the other is lost, so playback misses a jump. The user chose this on 2026-12-23.

**Blocked by:** None

**Status:** resolved

Decisions:
- A bar holds a list of directions, in reading order, at most one of each kind from `classifyDirection`; a repeated kind keeps the last one written. Free text ("rit.") is not a kind and is kept as before.
- Text: `| 1 2 3 4 &tocoda &ds |` and `||&tocoda&ds` both work; the serializer writes the glued form. A bar with one direction is written exactly as today.
- Drawing: Segno and Coda signs side by side at the bar's start; the word labels at the bar's end on one line, in order.
- Playback on one bar: To Coda is checked first, and counts only after a D.C. / D.S. has jumped; then Fine (also only after a jump); then D.C. / D.S. So To Coda + D.S. plays through, jumps back at the D.S., and at the second visit leaves for the Coda.
- MusicXML: every direction of the kept staff on the bar is read; a sign and its own `<sound>` are one direction, not two.

- [x] Tests for each decision, a D.S. al Coda whose To Coda and D.S. share a bar included
- [x] The random round-trip test generates bars with two directions
- [x] `docs/JIANPU_FORMAT.md`, `docs/agents/*.md` and the types section of `CLAUDE.md` describe it
- [x] `npm run test` and `npm run build` pass

## Comments

2026-12-23: done. The field is now `_directions`, a list built by `addDirections` (`directions.ts`). Choices made where the decisions said nothing:
- D.C. and D.S. are two kinds, so a bar can hold both; playback jumps at the last written.
- MusicXML: a `<coda/>` with no `<sound coda>` beside "To Coda" or "… al Coda" words is that sign, not a Coda as well.
- Drawing: two words that do not fit run left of their bar (lifted over what is there); at a line start they are squeezed to at least 75% and then run past the bar, and the next bars' signs and words clear them.
- Unchanged: which bar a tag belongs to. So `||&tocoda &ds` (a space) still puts the D.S. on the next bar.

2026-12-23 (review): three changes.
- MusicXML: a `<segno/>` printed beside "D.S." words is part of them, not a Segno on that bar, so the D.S. no longer jumps to its own bar. A `<sound segno>`, or a sign before the first note with the D.S. after one, still makes it a Segno. "D.C. al" + "Fine" in two pieces prints whole.
- Drawing: words too wide for their bar stand one above the other, not on one line as decided above. In a 2/4 bar "To Coda" sat over the bar before and read as that bar's.
- Drawing: words no longer run through a volta's "2." label; the line moves down for them.
