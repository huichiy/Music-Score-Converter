# 01: Choosing the same file again loads it again

**What to build:** a user who picks a file, changes something (another part, a transposition, an edit) and then picks the very same file again through an upload box gets it loaded afresh, the same as any other file. Seen during the audit-2 browser acceptance (`.scratch/audit-2/issues/02-integrate-and-accept.md`, Comments): choosing `score12.abc` or `score.pdf` a second time through the hidden file input did nothing, probably because the input keeps its value, so the browser fires no change event for the same file. It was only seen through an automated file input; the tester's note that a real file chooser worked is unclear, so reproduce it in a real browser first.

**Blocked by:** None (can start immediately)

**Status:** wontfix

- [ ] Reproduced first in a real browser (score upload box, OCR upload box, PDF). If picking the same file twice already works there, close this ticket as `wontfix` with what was seen
- [ ] Picking the same score file twice loads it twice (the score, part list and transposition reset as for a fresh load)
- [ ] The same holds for the OCR image / PDF upload
- [ ] Picking a different file, drag-and-drop, and a refused file behave as before
- [ ] `npm run test` and `npm run build` pass

## Comments

### Reproduction (2026-11-29): not a bug, closed as wontfix

Checked in Chromium through playwright-cli on `fix/ui-papercuts`, dev server :7790, opening the chooser the way a user does (clicking the upload box, then answering the file chooser), not by setting files on the hidden input.

- Score box: `test_score.mxl` loaded, transposed to D, then the same file picked again: the score reloaded and the transposition went back to C.
- OCR box, image: `score.png` picked, cropped (box showed `score_crop.png`, 框选自 score.png), the same PNG picked again: the box showed `score.png` again.
- OCR box, PDF: `score.pdf` opened the page picker; after 取消, the same PDF picked again opened the picker again.

Why: both inputs already clear their value in `onClick` (`FileUpload.tsx`, `OcrSection.tsx`), and the box opens the chooser through `inputRef.current.click()`, which runs that handler, so the browser sees a change every time. The audit-2 agent set files on the hidden input directly, which skips the click; a user can't. No code changed.
