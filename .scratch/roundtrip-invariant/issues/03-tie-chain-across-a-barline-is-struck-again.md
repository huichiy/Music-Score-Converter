# 03: A tie chain across a barline is struck again after 应用

**What to fix:** a note held across a barline as a chain of ties must sound once after 应用. Today the first short link after the barline is written as its own digit and struck again:

```
model:  | 5 (dotted half) ⌒ 5 (eighth) | ⌒ 5 (eighth) 1./ 1- 1// |
text:   | ( 5-- 5/ ) | 5/ 1./ 1- 1// |
after:  5 sounds 3.5 beats, then 5 again at the barline
```

Also `| … ( 5/ 5/ ) | - 5/ …`: a whole-beat link at the bar start is kept (written `-`), but the short link after it is struck again. Found by the property test (2026-12-07). `docs/JIANPU_FORMAT.md` says chains in one bar are folded; it says nothing about chains across a barline, so this is a bug, not a known limit.

**Cause:** `writableArcs` in `src/lib/editor.ts` skips every link whose `from` is itself a tie end ("further down a chain", it expects the head's run to cover it), but a run is only collected inside the continuation's own bar. A link in the next bar is in no run and gets no arc, so `serializeNote` writes it as a digit.

**Blocked by:** None

**Status:** ready-for-agent

- [ ] Both shapes above keep one attack after 应用; a unit test in `scripts/test-audit2-editor.ts`
- [ ] The `issues/03` line in `knownBug` (`scripts/test-roundtrip-property.ts`) is deleted, and the test passes with `ROUNDTRIP_SCORES=200000`
- [ ] If the text form cannot say it, the case goes into `docs/JIANPU_FORMAT.md` 已知限制 instead, and the `knownBug` line becomes a known-limit comment naming that entry
- [ ] `npm run test` and `npm run build` pass
