# 05: A tie shorter than one beat is drawn as the digit under a tie arc

**What to build:** a tie continuation shorter than one beat (a half-beat 5 carried across a barline, common in syncopated phrases) is drawn the way jianpu draws it: the continued pitch's digit again, with its 减时线 and dots, under a tie arc from the note it continues. Today the score draws it as an underlined `-`, a symbol jianpu does not have (a 增时线 `-` is always one beat). Spec: `.scratch/score-fidelity/spec.md` (story 22, Implementation Decisions → Renderer).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Decisions (from the spec, and the 2026-12-07 breakdown review):
- Applies to continuations shorter than one beat: eighth, 16th, 32nd, dotted, or inside a tuplet. A continuation of one beat or longer keeps drawing `-` (out of scope to change).
- The arc is drawn within a bar, across a barline, and across a line break.
- **Prefactor for 06:** the arcs the score draws (slurs and these short-tie arcs) come from one shared pairing that both the renderer and the text serializer read, extending the existing single-source slur pairing rule. Ticket 06 writes the text form from that same pairing, so the score and the text never disagree about which notes an arc joins.
- Playback is unchanged: a tie continuation already sounds as part of the note it continues.

- [ ] Renderer test (reading the SVG string): a half-beat tie across a barline draws a digit with its 减时线, not `-`, and an arc between the two notes
- [ ] The same within one bar, across a line break, and for a dotted and a tuplet continuation
- [ ] A one-beat or longer continuation still draws `-`
- [ ] Slurs draw exactly as before, including a note that ends one slur and starts the next
- [ ] One pairing feeds both the renderer and the serializer (no second copy of "which notes an arc joins")
- [ ] The renderer subsystem doc describes the drawing and the shared pairing
- [ ] `npm run test` and `npm run build` pass
