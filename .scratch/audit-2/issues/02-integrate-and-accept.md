# 02: Bring the fixes into fix/audit-2 and accept them in the browser

**What to build:** `fix/audit-2` contains the fixes from 01, and the user has clicked through the app and accepted it. An agent may do the fast-forward and run the tests once the user says so; the browser part is the user's. They declined one run of the Playwright scripts, so do not run those without asking.

**Blocked by:** 01

**Status:** resolved

- [x] `fix/audit-2` is fast-forwarded to `audit2-final`; `main` is untouched and nothing is pushed
- [x] `npm run test` and `npm run build` pass on `fix/audit-2`
- [x] Dialogs: pressing inside, dragging out and releasing does not close them
- [x] OCR: crop a row, then crop a second row from the same whole picture
- [x] Playback: a failed audio download can be retried; a percussion score shows X and does not crash
- [x] Note popup: edit a note, a rest and an X
- [x] PDF: the page picker opens, and a crop of a page reaches OCR
- [x] A wrong or broken file leaves the score on screen and says why

## Comments

### Browser acceptance by agent (2026-11-29)

The user asked for the browser part to be run by an agent. Playwright via `playwright-cli`, on `audit2-final` 58e52ae, dev server :7790, OCR through the default Worker.

- Dialogs PASS: press inside, release on the backdrop stays open; a plain backdrop click closes. Same for the PDF picker, note popup and cropper.
- OCR PASS: the second 框选区域 opens on the whole picture; the second row's result is appended. Worker 200.
- Playback PASS: an aborted Tone chunk shows 「音频加载失败，请重试」 and the next ▶ plays. A percussion score draws its X notes and plays with no console errors.
- Note popup PASS: note, rest and X edits. On an X, octave and accidental don't stick; picking 3 makes it `3`.
- PDF PASS: picker → page → cropper → crop reaches OCR (Worker 200).
- Wrong/broken file PASS: the score stays on screen; the toast explains (MusicXML parse error / MIDI unreadable).

Seen on the way, not on the checklist:
- X notes make no sound and get no follow highlight (the scheduler skips degree 0), so a percussion score goes quiet after its last pitched note.
- Choosing the same file name a second time through the hidden input does nothing (the input value is probably not reset). The agent could only trigger this through the automated file input; with a real file chooser it worked.
- A drag that starts on the backdrop and ends inside a dialog still closes it.
- The cropper logs a `blob:` ERR_FILE_NOT_FOUND once per open in dev (likely the StrictMode double effect).

Still open: the fast-forward of `fix/audit-2` (waits for the user's go-ahead) and the tests on `fix/audit-2` after it.

### Closed (2026-11-29)

- On the user's go-ahead, `fix/audit-2` was fast-forwarded to `audit2-final` (8d0fa73). `main` untouched, nothing pushed.
- On `fix/audit-2`: `npm run test` exit 0 (13 files, 0 failed), `npm run build` exit 0.
