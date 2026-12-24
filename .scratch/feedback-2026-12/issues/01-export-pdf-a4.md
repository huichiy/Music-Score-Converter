# 01: Export a PDF, in A4

**What to build:** an 「导出 PDF」 button beside PNG / JPEG that downloads one `<title>.pdf` with A4 pages, ready to print, for 总谱 and for a single part.

**Status:** needs-triage

**What is there already:** a 总谱 longer than one page is cut into A4 sheets with 12 mm margins and page numbers (`exportPages.ts`, `downloadFullScore`), but downloads as a zip of pictures. A single part, and a 总谱 of one page, export as one picture with no margins and no A4 shape.

**Things to settle:**

- CLAUDE.md says never to re-add PDF export. Its reason is that Chrome blocks printing a canvas from a script. Writing a PDF file and downloading it does not print anything, so the reason does not cover this; the two lines in CLAUDE.md change with this ticket.
- A single part has no page breaks yet: the renderer has to hand over its line boxes the way `renderFullScoreSVG` hands over `systems`.
- Pages as pictures (simple, looks exactly like the PNG) or as vectors (sharper and smaller, but Chinese fonts must be embedded).
- White paper in dark mode too, or the theme on screen as PNG does now.

- [ ] One PDF, every page A4, margins and page numbers, no line cut in half
- [ ] Works for 单声部 and 总谱, one page and many
- [ ] `npm run test` and `npm run build` pass
