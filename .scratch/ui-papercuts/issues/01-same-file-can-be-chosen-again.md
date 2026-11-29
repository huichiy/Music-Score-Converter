# 01: Choosing the same file again loads it again

**What to build:** a user who picks a file, changes something (another part, a transposition, an edit) and then picks the very same file again through an upload box gets it loaded afresh, the same as any other file. Seen during the audit-2 browser acceptance (`.scratch/audit-2/issues/02-integrate-and-accept.md`, Comments): choosing `score12.abc` or `score.pdf` a second time through the hidden file input did nothing, probably because the input keeps its value, so the browser fires no change event for the same file. It was only seen through an automated file input; the tester's note that a real file chooser worked is unclear, so reproduce it in a real browser first.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Reproduced first in a real browser (score upload box, OCR upload box, PDF). If picking the same file twice already works there, close this ticket as `wontfix` with what was seen
- [ ] Picking the same score file twice loads it twice (the score, part list and transposition reset as for a fresh load)
- [ ] The same holds for the OCR image / PDF upload
- [ ] Picking a different file, drag-and-drop, and a refused file behave as before
- [ ] `npm run test` and `npm run build` pass
