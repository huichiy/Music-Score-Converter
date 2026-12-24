# 05: An arc that starts or ends on a rest sounds the same before and after 应用

**What to build:** `( 0 5 5 ) 1` plays two 5s as typed, but is written back as `0 ( 5 5 ) 1`, which is a tie: after 应用 one long 5. Found by the review of ticket 02; older than this branch.

**Blocked by:** None

**Status:** resolved

Decision: a rest at an arc's edge is not part of the arc, already when the text is first read. `( 0 5 5 )` is read as `0 ( 5 5 )`, so the tie rule (exactly two adjacent notes of one pitch) applies at once and the first sound equals every later one. There is no spelling for "a slur over two separate 5s", so keeping it a slur is not possible. A rest between two notes (`( 5 0 5 )`) still separates them: no tie.

- [x] Editor tests: `( 0 5 5 )`, `( 5 5 0 )`, `( 0 5 5 0 )`, `( 0 0 5 5 )`, `( 0 5 6 )`, `( 5 0 5 )`, `( 0 5 )`, a rest and the notes on two sides of a barline: same events before and after one 应用
- [x] `docs/JIANPU_FORMAT.md` says it in one line
- [x] `npm run test` and `npm run build` pass

## Comments

2026-12-23: done. The text reader counts an arc from its first pitched note to its last one, and a slur's stop goes on the last pitched note when a rest closes the arc. `( 1 0 ) 3 4` and `( 0 1 1 ) 4` were pinned as slurs by old tests; they now read as `1 0 3 4` and a tie, as the decision says.
