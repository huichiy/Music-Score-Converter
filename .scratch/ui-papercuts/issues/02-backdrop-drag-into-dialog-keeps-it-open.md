# 02: A drag that ends inside a dialog does not close it

**What to build:** a dialog (OCR settings, note popup, PDF page picker, cropper) closes only on a real click on its backdrop: the press starts on the backdrop and the release ends on it. Today a press that starts on the backdrop and is released inside the dialog still closes it, so a slightly late click into a field loses what was typed. The opposite direction (press inside, release on the backdrop) already keeps the dialog open since audit-2. Seen during the audit-2 browser acceptance (`.scratch/audit-2/issues/02-integrate-and-accept.md`, Comments).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Press on the backdrop, release inside the dialog: it stays open (all four dialogs)
- [ ] Press inside, release on the backdrop: it stays open, as now
- [ ] A plain click on the backdrop still closes it
- [ ] The cropper inside the PDF picker still closes only itself
- [ ] `npm run test` and `npm run build` pass
