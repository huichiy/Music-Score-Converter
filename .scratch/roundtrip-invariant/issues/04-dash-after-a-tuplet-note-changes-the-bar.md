# 04: A whole-beat tie after a tuplet note changes the bar's length after 应用

**What to fix:** a tuplet note tied to a whole beat outside the tuplet must keep its length after 应用. Today the bar shrinks:

```
model:  ~3:1 5/ ⌒ 5 (quarter) …        triplet eighth (1/3 beat) + 1 beat = 4/3 beats
text:   ~3:1 5/ - …
after:  one dotted quarter inside the triplet, 1 beat; the bar is 1/3 beat short
```

`~3:1 5 -` (a triplet quarter tied to a quarter) loses 1/3 beat the same way. Found by the property test (2026-12-07). Not a known limit.

**Cause:** the reader's standalone-dash rule in `parseFromText` (`src/lib/editor.ts`, "Extension token") lengthens `lastNote` using `durationBeats`, the written value without the tuplet factor, and the merged note keeps `tuplet`, so the factor is applied to the dash's beat too. The serializer writes the tie as `-` because the tie itself is not in a tuplet (`isTextTie` in `slurs.ts`). The fix could be on either side: write such a tie as an arc (`( ~3:1 5/ 5 )`), or make the dash not join a tuplet note.

**Blocked by:** None

**Status:** ready-for-agent

- [ ] `~3:1 5/ -`-shaped scores keep their bar length and playback after 应用; a unit test in `scripts/test-audit2-editor.ts`
- [ ] The `issues/04` line in `knownBug` (`scripts/test-roundtrip-property.ts`) is deleted, and the test passes with `ROUNDTRIP_SCORES=200000`
- [ ] A typed `~3:1 5/ -` still reads the way `docs/JIANPU_FORMAT.md` says, or the doc says what it now means
- [ ] `npm run test` and `npm run build` pass
