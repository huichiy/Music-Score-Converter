# 02: A drag that ends inside a dialog does not close it

**What to build:** a dialog (OCR settings, note popup, PDF page picker, cropper) closes only on a real click on its backdrop: the press starts on the backdrop and the release ends on it. Today a press that starts on the backdrop and is released inside the dialog still closes it, so a slightly late click into a field loses what was typed. The opposite direction (press inside, release on the backdrop) already keeps the dialog open since audit-2. Seen during the audit-2 browser acceptance (`.scratch/audit-2/issues/02-integrate-and-accept.md`, Comments).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Press on the backdrop, release inside the dialog: it stays open (all four dialogs)
- [x] Press inside, release on the backdrop: it stays open, as now
- [x] A plain click on the backdrop still closes it
- [x] The cropper inside the PDF picker still closes only itself
- [x] `npm run test` and `npm run build` pass

## Comments

### Fixed (2026-11-29) on `fix/ui-papercuts`

`useBackdropClose` now also records whether `pointerup` landed on the backdrop, and closes only when both the press and the release did. Checked in Chromium through playwright-cli with real mouse gestures (press, move in steps, release):

| Dialog | backdrop → inside | inside → backdrop | plain backdrop click |
|---|---|---|---|
| Cropper (opened from the PDF picker) | stays open | stays open | closes; the picker stays open |
| PDF page picker | stays open | stays open | closes |
| OCR 设置 | stays open | stays open | closes |
| 编辑音符 popup | stays open | stays open | closes |

Red before the fix: with the old hook, OCR 设置 closed on backdrop → inside. `npm run test` exit 0, `npm run build` exit 0. The cropper's known dev-only `blob:` ERR_FILE_NOT_FOUND is still the only console error.
