# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Jianpu Converter — Claude Knowledge Base (English)

## Project Overview
React + TypeScript web app that converts MusicXML / MIDI / ABC into Chinese Numbered Musical Notation (Jianpu / 简谱) and OCR-extracts Jianpu / staff-notation from images and PDFs. Built for Chinese orchestra musicians who read Jianpu but not Western staff notation. Hosted on GitHub Pages, with an optional Cloudflare Worker proxy for the default OCR provider.

**Live:** https://huichiy.github.io/Music-Score-Converter/
**Repo:** https://github.com/huichiy/Music-Score-Converter/

**Stack:** React 18 · TypeScript · Vite 6 · Tailwind CSS v4 · Zustand · pdfjs-dist (legacy build, lazy) · @tonejs/midi · Tone.js (lazy, playback) · JSZip · Cloudflare Workers (OCR proxy).

## Local Dev
```bash
npm install
npm run dev        # vite dev server, prints URL (default :5173)
npm run build      # tsc -b && vite build, output in dist/
npm run preview    # serve the built bundle
npm run test       # every scripts/test-*.ts in sequence via tsx (the list is package.json's `test` script)
```

- `npm run test` runs via `tsx` (a devDependency), so it works after a plain `npm install`. `scripts/test-parser.ts` parses inline MusicXML with `linkedom` (devDependency, tests only — never bundled).
- `node scripts/screenshots.mjs` regenerates the README/docs screenshots via Playwright (Chinese in `docs/screenshots`, English in `en/`; what it clicks is in its `WORDS`) — the dev server must already be running on port 7790 (`npm run dev -- --port 7790`; another address goes in `SCREENSHOT_URL`).
- Imports use the `@/` alias → `src/` (defined in `vite.config.ts`); follow it in new files, with one caveat: **value** imports between files under `src/lib/` must be relative (`./parser`), because the tsx test runner doesn't resolve the alias for value imports. Type-only imports (`import type … from '@/types/score'`) are always fine.
- Vite `base` is `/Music-Score-Converter/` in production builds (GitHub Pages subpath) and `/` in dev.

Wording: the site says 「图片识别」 / 「识别设置」 and the README says OMR (the input is music, not text); code, file names and these docs keep `ocr`.

OCR keys: the app reads `VITE_OCR_WORKER_URL` at build time (the Cloudflare Worker URL). Users can also paste a personal API key in the "识别设置" modal (BYOK, stored in `localStorage` under `jianpu.ocr.config.v1`, see `OCR_CONFIG_KEY` in `src/lib/vision/types.ts`). Neither path embeds keys in the bundle.

Local OCR dev: put `VITE_OCR_WORKER_URL=<worker url>` in `.env.local` (gitignored) and restart the dev server — otherwise 默认 answers 「未设置图片识别」 and OCR needs BYOK. The production worker URL can be recovered from the deployed Pages bundle if forgotten.

## File Structure
```
Music-Score-Converter/
├── docs/JIANPU_FORMAT.md            — Route B text editor format spec
├── public/favicon.svg               — the tab icon, linked from index.html via `%BASE_URL%`
├── docs/agents/                     — subsystem reference (parsers / renderer / playback / ocr .md, see below) + issue-tracker / triage-label / domain-doc setup for the engineering skills
├── docs/adr/                        — decisions that look wrong without their reason (e.g. why `( 1 1 )` is a tie); read the ones touching the area you change
├── .scratch/                        — local issue tracker: `<feature>/issues/NN-*.md` tickets (tracked in git)
├── scripts/test-*.ts                — the unit tests `npm run test` runs, in the order of its `test` script:
│   ├── test-shared.ts               — directions, meter, header lines, tuplet factors, scoreArcs (slurs + ties), X in playback
│   ├── test-roundtrip.ts            — Route B round-trip + v3 rendering, OCR normalize / prompt contract, crop geometry, playback scheduler, part matching
│   ├── test-parser.ts               — MusicXML parser via linkedom
│   ├── test-parser-fixes.ts         — audit 1: MusicXML voices/staves/_key/_timeSig, ABC, MIDI reader, pitch spelling
│   ├── test-renderer-fixes.ts       — audit 1: collapse exclusions, data-m / data-rest-m index spaces, beaming, slurs, escaping
│   ├── test-playback-fixes.ts       — audit 1: D.C./D.S./Fine, key/meter per measure, nearestNoteStart
│   ├── test-ocr-fixes.ts            — audit 1: response extractors, normalize/merge, Worker (fetch stubbed), blocked storage, cropper geometry
│   ├── test-audit2-parser.ts        — audit 2: MusicXML chords / slurs by number / silent bars / timeline / directions / tuplets, MIDI meter changes
│   ├── test-audit2-abc.ts           — audit 2: ABC tempo, endings, (p:q:r, ties, Z/X rests, pickup, `/0` and huge lengths
│   ├── test-audit2-renderer.ts      — audit 2: drawing positions read back out of the SVG string
│   ├── test-audit2-editor.ts        — audit 2: Route B parse/serialize, `editedNote`, markings before barlines
│   ├── test-audit2-app.ts           — audit 2: `scoreFile.ts` (friendly errors, titles, part key fallback, transpose options), score-fidelity acceptance (tests/fidelity_* → text editor → 应用: measures, SVG, playback unchanged)
│   ├── test-ornaments.ts            — dizi ornaments: the list, Route B brackets, held notes, rests / X, `editedNote`, the drawing read back out of the SVG
│   ├── test-audit2-ocr.ts           — audit 2: model ids, request bodies, error wording, timeout, Worker cap, merge/normalize, prompts (no network)
│   ├── test-line-breaks.ts          — a blank line starts a new line, a bare `||` draws a double line: Route B read / write, signs after a barline, rest runs, the drawing read back out of the SVG, imports, OCR blank lines; `-.` `-/` hold a note (read, save, draw, popup edit)
│   ├── test-full-score.ts           — the full-score model (`fullScore.ts`), shared grid (`scoreGrid.ts`), per-row grid rendering (`renderRowOnGrid`), full-score page layout (`fullScoreSvg.ts`), store/part collection (`collectParts`, `keepEdit`), full-score playback (`buildFullPlayback`, `barBeats`, `octaveShifts`, `nearestNoteStart` by `partIdx`, `rowVolumeDb`, `polyphonyFor`, `buildRowTimelines` / `activeSpanAt`, 30×200 speed), paged export (`pageBreaks`, `sanitizeExportName`, `sliceSvgMarkup`, `assemblePagesZip`, `fullScoreSystems`), and full-score text editing (`sectionNames`, `serializeFullScore`, `parseFullScore`, `prepareFullScoreParts`, `applyFullScoreTextEdit`, `buildFullScoreCursorMap`, 200 random multi-part round-trips; reads `tests/full_score.xml`)
│   ├── test-full-score-edit.ts      — click-to-edit in the full score: every note of several scores edited one at a time, in several keys (only that note changes, on the page and in sound), and every beat of the silent bars
│   ├── test-print.ts                — the A4 PDF: line boxes, page layout for one part and the full score, the file's bytes
│   ├── test-tempo.ts                — tempo changes: MusicXML / MIDI / ABC, Route B `♩=N`, the label, `buildTempoMap` / `secondsAt`, full-score text edits
│   ├── test-i18n.ts                 — 中 / EN: every Chinese string of the interface and every lib message has English, the choice is kept
│   └── test-roundtrip-property.ts   — property test: 2000 seeded random scores through serializeToText → parseFromText keep measure count, bar lengths, expandRepeats order, playback events, markings and text (`ROUNDTRIP_SCORES=200000` for a deep check; a failure prints its replay seed)
├── scripts/screenshots.mjs          — README screenshot capture (Playwright, dev server on :7790)
├── worker/                          — Optional Cloudflare Worker (OCR proxy)
│   ├── src/index.ts                 — OpenAI-shape → Gemini translator (origin 403, 3.6-Flash-only allowlist, 32768 token clamp, body cap)
│   ├── wrangler.toml
│   └── README.md                    — Deploy steps
├── src/
│   ├── App.tsx                      — Two-layer landing/tool entry
│   ├── components/
│   │   ├── EditNotePopup.tsx        — Route A click-to-edit popup (pitch, length, rest, 装饰音 — only those `offeredOrnaments` allows)
│   │   ├── EditTextOverlay.tsx      — Route B full-screen text editor
│   │   ├── FullScorePanel.tsx       — Full-score part checkboxes grouped under family headings in score order (last ticked disabled)
│   │   ├── LandingPage.tsx          — Marketing/intro layer (no tool widgets)
│   │   ├── OcrSection.tsx           — OCR drop zone + open settings
│   │   ├── OcrSettings.tsx          — BYOK provider / model / key modal
│   │   ├── PdfPagePicker.tsx        — PDF thumbnail grid (page → ImageCropper)
│   │   ├── ImageCropper.tsx         — box-select crop modal (PDF page / image → cropped PNG)
│   │   ├── PlaybackBar.tsx          — transport strip (play/pause/stop, seek, clock)
│   │   ├── SpeedControl.tsx         — practice speed in BPM (typed, ±5, slider 30–240, 原速); kept as a rate of the written tempo
│   │   ├── MeasuresPerLineSelect.tsx — 每行小节数 sidebar select (saves to localStorage)
│   │   └── …Sidebar / Toolbar / TransposeSelect / ExportButtons / PartSelector / ScoreOutput / FileUpload
│   ├── hooks/
│   │   ├── useFileHandler.ts        — load orchestration (parse → render → one commit), transpose, part change, text import
│   │   ├── useOcr.ts                — OCR runner, delegates to vision adapter
│   │   ├── usePlayback.ts           — playback orchestration + rAF highlight/progress loop
│   │   └── useBackdropClose.ts      — modal backdrop that closes only when the press STARTED on it
│   ├── lib/
│   │   ├── scoreFile.ts             — file → LoadedScore, pure (no store, no DOM): kind check, MusicXML/MXL/MIDI/ABC reading, part listing + melody scoring, transpose options
│   │   ├── fullScore.ts             — the full score (总谱) as data: `familyOf` / `scoreOrder` (吹管 弹拨 打击 拉弦 人声 其他), `collectParts` (visible parts: `partEdits` before file, skips hidden, reports unparseable), `buildFullScore` (ticked parts → rows of equal bar count, shared marks, concert keys, `barBeats`), `transposeFullScore`
│   │   ├── fullScoreText.ts         — full-score Route B text: `sectionNames`, `serializeFullScore`, `parseFullScore` / `parseFullScoreDetailed` (bar-count & section refusals, bar-length notices capped at 3 + `还有 N 处`), `prepareFullScoreParts`, `applyFullScoreTextEdit` (keeps unchanged parts untouched, applies `keepEdit` + `transposeSemis`), `buildFullScoreCursorMap` (sounded-bar caret ↔ preview mapping by `data-p` / `data-m` / `data-rest-m`)
│   │   ├── fullScoreEdit.ts         — click-to-edit in the full score: a clicked note (`data-p` / `data-m` / `data-n`) back to its part, and that part with it changed
│   │   ├── scoreGrid.ts             — shared horizontal layout grid for the full score: `planGrid` (`ScoreGrid`, `GridBar`), aligns equal beats across rows using `renderer.ts`'s width/room/line-breaking helpers
│   │   ├── fullScoreSvg.ts          — full-score SVG page assembler: `renderFullScoreSVG` (`SystemBox`), stacks `renderRowOnGrid` lines into systems with part names, family brackets, system lines, group barlines, repeat signs, double lines and `renderHeader`
│   │   ├── parser.ts                — MusicXML parser, MIDI reader (midiToJianpu), pitch conversion, transposition
│   │   ├── renderer.ts              — SVG layout engine (`renderJianpuSVG` for one part, `renderRowOnGrid` for a full-score row on a `ScoreGrid`)
│   │   ├── editor.ts                — Route B serialize/parse + token positions + Route A `editedNote` / `offeredOrnaments`
│   │   ├── ornaments.ts             — `ORNAMENTS`: the dizi ornaments' Route B spellings, order and names; `ornamentOfText`, `withOrnament`, `allowedOrnaments` (rest: breath only; X: no pitched ones; tie: none)
│   │   ├── directions.ts            — `classifyDirection`: Fine / D.C. / D.S. / Segno / To Coda / Coda from a direction's text; `addDirections`: a bar's list
│   │   ├── meter.ts                 — `parseMeter` / `barBeatsOf` (additive `3+2/8`, "none", clamped)
│   │   ├── textHeader.ts            — Route B header lines (`parseHeaderLine`, `HEADER_LINE_RE`, `cleanTitle`)
│   │   ├── slurs.ts                 — `scoreArcs`: every arc a score draws, from one pairing — slurs (start → stop) and tie arcs (digit → continuation that is not a whole number of beats)
│   │   ├── duration.ts              — `durationBeats`, `tupletFactor`, `noteBeats`: how many beats a note lasts (the one copy, read by parsers, renderer, editor, playback and `slurs.ts`)
│   │   ├── pdfTools.ts              — Lazy pdfjs (legacy build) wrapper + canvasToOcrFile (PNG, or JPEG when over 4.5 MB)
│   │   ├── cropTools.ts             — computeCropRect / fitDisplaySize / scaleRect (crop geometry, unit-tested)
│   │   ├── partMatch.ts             — "which part is mine": remembered-instrument matching + localStorage
│   │   ├── layoutPrefs.ts           — measures-per-line options, default (4) + localStorage load/save
│   │   ├── i18n.ts                  — 中 / EN: `translate`, the English text by its Chinese
│   │   ├── langPrefs.ts             — the language chosen, in localStorage
│   │   ├── playback.ts              — pure scheduler: expandRepeats, buildPlaybackEvents, buildFullPlayback, nearestNoteStart, per-row highlight timelines (beats, unit-tested)
│   │   ├── tonePlayer.ts            — lazy Tone.js audio layer (only file importing tone); multi-row gain scaling, dynamic polyphony [64, 256], limiter + soft ceiling for full score, direct path for single part
│   │   ├── abcParser.ts             — ABC notation parser
│   │   ├── exportPages.ts           — pure pagination for the `.zip` and the PDF (`pageBreaks`, `pageFrame`, `pageLabel`, `sanitizeExportName`, `sliceSvgMarkup`)
│   │   ├── printLayout.ts           — A4 layout for the PDF: `printPart` / `printFull` (pure, lazy-loaded)
│   │   ├── pdfWriter.ts             — `buildPdf`: JPEG pages → one A4 PDF file, written by hand (no library)
│   │   ├── downloader.ts            — PNG/JPEG single-image export (`downloadAsImage`) + multi-page full-score `.zip` export (`downloadFullScore`, `assemblePagesZip`, lazy JSZip) + the A4 PDF (`downloadPdf`)
│   │   ├── utils.ts
│   │   └── vision/                  — Provider-agnostic OCR
│   │       ├── index.ts             — Adapter factory + localStorage persistence
│   │       ├── types.ts             — VisionAdapter + OcrConfig + DEFAULT_MODELS / MODEL_OPTIONS (the model ids)
│   │       ├── prompts.ts           — Shared system/user prompts
│   │       ├── utils.ts             — response extractors, timeout, HTTP error wording, image types, normalize / merge
│   │       └── adapters/{worker,gemini,anthropic,openai,groq,custom,openaiCompat}.ts   — `worker` = the built-in 默认 channel
│   ├── store/scoreStore.ts          — Zustand global state (`commitScore` = one-`set` load, resets full-score state whenever `partSource` changes; `scoreView`, `hiddenParts`, `partEdits`, `fullScore`, `fullScoreSystems`)
│   └── types/score.ts               — NoteObject, MeasureArray, ChordNote, Articulation, GraceNote, `isUnpitched`
├── js/                              — LEGACY pre-React vanilla app (tracked for history, NOT built or served — src/ is truth; js/config.js is gitignored)
├── tests/                           — Manual test fixtures: test_scale.mid, test_score.mxl, test_articulations.xml (notations-import verification); test_ornaments.xml (笛子装饰音 import, also read by test-ornaments.ts); `full_score.xml` (茉莉花 opening, 7 parts in an order other than the score order, read by test-full-score.ts); `fidelity_*.xml` / `.abc` are also read by test-audit2-app.ts (score-fidelity round-trip acceptance)
├── .github/workflows/deploy.yml     — Pages auto-deploy on push to main: `npm run test` (a failure stops the deploy), then build with VITE_OCR_WORKER_URL
├── index.html
├── package.json
├── tsconfig.json                    — references app / node / scripts projects
├── tsconfig.scripts.json            — type-checks scripts/ (DOM lib + node types + @/ paths + src/vite-env.d.ts)
└── vite.config.ts
```

## Note Object Structure
See `src/types/score.ts`.
```ts
interface NoteObject {
  degree: number          // 1–7 scale degree; 0 = rest, or (with rest: false) an unpitched hit X
  octave: number          // relative to the tonic register: 0 = tonic octave, negative below, positive above; not capped
  type: 'whole' | 'half' | 'quarter' | 'eighth' | '16th' | '32nd'
  dot: boolean
  tie: boolean            // tie continuation; renders as "-", or as the digit again under an arc when not whole beats
  rest: boolean
  accidental: '#' | 'b' | ''
  slurStart: boolean      // start of slur curve above
  slurStop: boolean       // end of slur curve
  chordNotes?: ChordNote[]                              // double-stops stacked below the melody
  articulation?: 'accent' | 'staccato' | 'tenuto' | 'marcato' | 'fermata' | ''
  graceNote?: GraceNote | null                          // 倚音 attached to this note
  ornaments?: Ornament[]                                // 笛子装饰音; one of each, table order, absent when none (`src/lib/ornaments.ts`); playback sounds 颤音 / 叠音 / 打音 / 波音 within the note's length (`docs/agents/playback.md`)
  tuplet?: number                                       // tuplet group size (3 = triplet); Route B `~N`
  tupletLen?: number                                    // on a group's FIRST note, when the group isn't `tuplet` notes long (quarter + eighth triplet = 2); Route B `~N:K`
}
```

**Unpitched X** (percussion hit; MusicXML `<unpitched>`, Route B `X`): `degree: 0`, `rest: false`, tested by `isUnpitched()` in `score.ts` (a tie continuation is not one). It has a length and no pitch — no octave, accidental or chord notes; of the ornaments it takes the breath, flutter and T / K / TK. Drawn `X` with no octave dots; Route B writes `X` + length (it used to be written `0` and came back a rest); transposition leaves it alone; playback strikes one drum-like hit for every X, a fixed step under the melody (an event with `midi: null`; `docs/agents/playback.md`), highlighted and seekable like any note. Route A: `editedNote()` resets octave and accidental to none on every edit of an X, so a value picked in the popup cannot stick unseen; picking 1–7 turns it into an ordinary note.

Measure arrays also carry these properties (see `MeasureArray` in `score.ts`):
```ts
measure._repeatStart: boolean
measure._repeatEnd: boolean
measure._directions: string[]   // e.g. ["To Coda", "D.S."]: reading order, at most one of each kind (`addDirections`)
measure._dynamic: string        // e.g. "mf", "ff"
measure._wedge: 'cresc' | 'dim' | null
measure._volta: number | undefined    // 跳房子 ending number; Route B `{N}`
measure._timeSig: string | undefined  // temp time signature from this measure on, e.g. '3/4'; Route B `@N/M`
measure._key: string | undefined      // mid-piece key change: degrees from this measure on are relative to this key, e.g. 'D'. Route B: `1=D` at the start of a measure
measure._tempo: number | undefined    // tempo change: quarter notes a minute from this measure on; Route B `♩=96` (or `q=96`)
measure._lineBreak: true | undefined   // first bar of a new line (a blank line in Route B); on a MultiRestBlock too; never on measure 0
measure._doubleBar: true | undefined    // ends with a thin double line (a bare `||` in Route B, MusicXML light-light, ABC ||); on a MultiRestBlock too; never on the last bar
measure._pickup: boolean | undefined  // 弱起: an incomplete first measure
measure._octaveShift: number | undefined  // full score, transposing parts only: semitones this bar sounds off its digits (`keepRegister`, docs/agents/parsers.md)
```

`_pickup` contract: only ever on measure 0. Producers: MusicXML (first `<measure>` is `implicit="yes"` or numbered `0`), MIDI (a first one-bar segment shorter than the meter that follows), and ABC / Route B text (first measure shorter than its bar, with more measures after it — read off the lengths, there is no syntax). The renderer draws it but does not count it: numbering starts at 0 and the first measure's number is not printed. `serializeToText` does not write it (the text re-infers it); transposition copies it.

`_key` contract: set only on the measure where the key actually changes (never repeated, never on measure 0 — the header key covers that). Producers: MusicXML `<fifths>`, ABC `K:` (field line or inline `[K:]`), MIDI key-signature events. Consumers: `transposeNoteObjects` (switches source key, shifts the label by the same interval), renderer (bold `1=X` label, +32px fixed width), playback (key resolved per measure), `isCollapsibleRest` (a `_key` rest never merges). Route B writes and reads it as `1=X` at the measure start (`serializeToText` writes it on exactly the `_key` measures, never on the first; `parseFromText` drops a `1=X` equal to the key in force and turns one on the first measure into the opening key), so a text-editor round trip keeps every later degree.

`_tempo` contract: like `_key`, only where the tempo changes, never on measure 0 (the header `tempoStr` covers it). Producers: MusicXML `<metronome>` / `<sound tempo>` of ANY part (marks usually stand in the first one only), ABC `Q:`, MIDI tempo events (changes of 4% or more), Route B `♩=N`. A change inside a bar counts from the next bar. Consumers: renderer (inline `♩=N`, on the top row only in a full score), playback (`buildTempoMap`, trill speed), `isCollapsibleRest`, the full score (`SHARED_MARKS`; changed in one text section = changed in all). Transposition copies it.

Articulations and grace notes are rendered by `src/lib/renderer.ts` (small text/circle/path above the note number) and round-tripped through Route B as `1[>]`, `1[2]`, etc. — see `docs/JIANPU_FORMAT.md`.

## Subsystem reference (docs/agents/)

Read the matching file **before changing** that subsystem; it holds the mechanics, this file holds the rules.

- **`docs/agents/parsers.md`** — import and text parsing: pitch conversion, transposition, file loading (`scoreFile.ts`, `commitScore`), the MusicXML / ABC / MIDI readers, mid-piece key changes, Route B parser rules.
- **`docs/agents/renderer.md`** — SVG layout: `renderJianpuSVG`'s signature, rests and `[N]` blocks, the `data-m` / `data-rest-m` index spaces (read these before turning a clicked or highlighted note into a measure index), beaming, dots, widths, slurs and short-tie arcs (`scoreArcs`), voltas / tuplets / meter labels, measures per line.
- **`docs/agents/playback.md`** — playback: repeat expansion, the beat scheduler, the Tone.js layer, `usePlayback`'s start races.
- **`docs/agents/ocr.md`** — OCR: adapter resolution, models and replies, run accumulation, the Worker, the Route C loop, box-select crop, PDF input.

## My Part (src/lib/partMatch.ts + src/components/PartSelector.tsx)
Auto-detection can only guess ONE default — the melody — and that guess is wrong for everyone playing an inner or bass voice (大提琴, 中阮, 扬琴, 革胡). Rather than asking up front (most uploads are single-part, so a first-run question is pure friction), the app **learns from behaviour**: whatever part the user picks by hand is saved to `localStorage` under `jianpu.myPart.v1`, and `matchPartIndex()` selects it on every later score, ahead of melody scoring. Tiers: exact, then whole-word prefix, then any substring — otherwise a remembered `二胡 II` settles on `二胡 I`, and `Flute` picks `Alto Flute` over `Flute 2`. Generic names (`Part 2`, `Track 3`, `P1`, `声部`) are never remembered (`isGenericPartName`): they name a slot, not an instrument. No match returns -1 and the melody scoring stands. MIDI files take part in all of it: every pitched, non-empty, non-drum track is a part (track name, else instrument name; a name two tracks share gets ` (音轨 N)`), the same remembered-part matching and melody scoring pick the default, and the selector shows from two parts (`docs/agents/parsers.md`, MIDI Parsing). The selector then shows 「已记住你的声部：X」 with a 忘记 link that restores auto-detection.

## Export System
- **PNG/JPEG (single part & 1-page full score)**: 2× canvas pipeline via `document.fonts.ready`. `downloadAsImage(...)` resolves `true` once the download was triggered, `false` when the browser couldn't produce the image, and touches no DOM (`jianpu_score.png` / `.jpg`, byte-for-byte unchanged for single parts).
- **Multi-page full score (`.zip`)**: `useFileHandler` keeps `renderFullScoreSVG`'s `systems` (`SystemBox[]`) in `scoreStore.fullScoreSystems` beside the SVG on screen so export matches the live width, theme, bars per line, ticked parts and transposition. `pageBreaks(systems, width, headerBottom)` (`src/lib/exportPages.ts`) splits whole systems into slices that fill an A4 sheet with 12 mm margins (`pageFrame`), page 0 starting at `y = 0` (title block), cuts placed at system gap midpoints, oversized single systems given their own height, and the last page a full sheet (blank paper below). The page number (`pageLabel`: 「茉莉花　2 / 7」) is drawn on the canvas in the bottom margin; a one-page score has neither margins nor number. `downloadFullScore` delegates 1-page scores to `downloadAsImage`; for 2+ pages it renders each page sequentially (one canvas in memory at a time, each at 2× under the per-page 16M pixel cap via `sliceSvgMarkup`) and packs `<title>_1.<ext>` … into `<title>.zip` via lazy `JSZip` (`sanitizeExportName` strips `/\:*?"<>|`, empty/forbidden-only falls back to `jianpu_score`). A failure on any page returns `false` and downloads nothing.
- **Export buttons (`ExportButtons.tsx`)**: owns the 「导出中… / 已导出 ✓ / 导出失败 ✗」 labels as React state (writing the button's `textContent` from outside left the label stuck on whatever the timer restored), disables both buttons with `aria-busy` and a polite `role="status"` live region while an export runs so a second export cannot start concurrently and screen readers stay informed.
- **TXT**: removed (output too messy)
- **PDF (A4, print)**: 「导出 PDF」 lays the score out again for paper (`printLayout.ts`: one part at width 840; a full score at the narrowest width from 1000 to 2000 at which every system fits a page), always black on white, whatever the window and theme are. Lines never split: `renderJianpuLines` gives each line's box, `renderFullScoreSVG` its systems. Every page is a JPEG 2480 px wide (300 dpi) in a PDF that `pdfWriter.ts` writes by hand: pictures, because vector text would need Chinese fonts embedded. It is a file download, so Chrome's block on printing from a script does not apply. One part of several is named `曲名 - 声部`

## UI / DOM Rules
- File size guards: 20 MB for source files; 5 MB for direct images (a page or crop we render ourselves is re-encoded under 4.5 MB instead of refused); 20 MB for PDFs
- **Modal backdrops** use `useBackdropClose`: close only when the press STARTED and ENDED on the backdrop (`pointerdown` and `pointerup` both on it). A plain `onClick` also fires when a drag crosses the modal's edge in either direction (selecting text in the API-key field and releasing outside, dragging a crop corner past the edge, a late press on the backdrop released on a field) and closed the dialog, losing what was typed. Used by the note popup, OCR settings, PDF picker and cropper; the cropper stays a sibling of the picker's backdrop.
- **The score is laid out for `main`'s width.** `relayout()` runs when the tool layer is entered (on the landing page the sidebar is hidden and `main` is wider), when the theme or measures-per-line changes, and from a `ResizeObserver` on `main` (150 ms debounce, width changes only) for rotation and window resizes.
- **A file dragged anywhere nobody claimed is refused** (window `dragover` / `drop`, files only): left alone, the browser opens it and navigates away with the score. A file dropped on `main` — landing page included — enters the tool layer and loads.

## Interface language (中 / EN)
- **Every string a component shows goes through `useT()`**: `t('导出 PNG')`, `t('第 {0} 页', n)`. The Chinese text is the key; its English is in `src/lib/i18n.ts` (`EN`, or `PATTERNS` for a lib message with a value in it).
- **Lib code and the store keep Chinese messages**; the component that shows one writes `t(errorMsg)`, so a switch of language also changes what is on screen.
- **Never translated**: the score with its title and part names, Route B text, the recognition prompts.
- The choice is `lang` in the store, kept through `reset()` and under `jianpu.lang.v1` (`langPrefs.ts`). `scripts/test-i18n.ts` reads the source and fails on a Chinese string without English, or shown without `t()`.

## CSS / Theme
- Light + dark themes driven by `document.documentElement.getAttribute('data-theme')`; CSS variables defined in `src/index.css`
- Theme toggle in Toolbar (tool layer) and LandingPage top bar
- Mobile-first CSS: base rules are the narrow-screen layout; `@media (min-width: 640px)` scales up to desktop (sidebar becomes a fixed 256px column). There is no `max-width` mobile query — put narrow-screen styles in the base and undo them at 640px (see `.app-sidebar`, `.playback-clock` and the landing page's `.lp-*` classes: hero digits scale with the viewport, the scale grid shrinks, the pipeline is 2 × 2 cards on a phone and one strip from 640px). The app root is `h-dvh`, not `h-screen`
- SVG scaling: `.score-output svg { max-width: 100%; height: auto; display: block; }`

## Architecture Rules (never violate)
| Rule | Reason |
|---|---|
| `parseFloat()` for all `alter` reads | MusicXML allows 0.5 quarter-tones |
| `mainContentRef.current.clientWidth` to renderer | `scoreOutputRef` is 0 before mount |
| Read/write session state through the Zustand store (`src/store/scoreStore.ts`): `useScoreStore((s) => s.foo)`, write via the matching setter | Never use `window.*` globals or module-level mutable state |
| Bracket modifier check before multi-rest in `parseFromText` | Otherwise grace notes `1[2]` get eaten by the `[N]` multi-rest regex |
| `stripRestMeasures` was removed (dead code) | Was never called; would break multi-rest bracket collapsing |
| Never re-add TXT export, nor PDF through `window.print` | TXT output was too messy; printing a canvas from a script is Chrome-blocked. The PDF export writes a file instead (Export System) |
| Never override valid 2/4, 3/4, 6/8 | Past regression bug: a MIDI density heuristic that forced 4/4 overrode the valid signatures of sparse files. Only reject `beats > 12`, an invalid `beatType`, and a 1-beat signature nothing follows (MIDI meter rule in `docs/agents/parsers.md`) |
| `measureStartX` captured before `_repeatStart` | `_repeatStart` advances `currentX` by 12px |
| Skip normal barline when `_repeatEnd` is true | Prevents double barline + repeat sign overlap |
| `keyStr` must be `let` in parseXMLToNoteObjects | Needs to update on mid-piece key changes |
| A tie only continues into a note of the same pitch; otherwise it becomes a slur — and that guess is made only when NO member of the chord writes its own `<tie type="stop"/>` | Noteflight exports phrase marks drawn with the tie tool as a dangling `<tie type="start"/>` before a different pitch. The old rule (any note after a tie start is a tie) drew those notes as `-` and lost their pitch everywhere: renderer, text editor and playback. A tester's score lost 14 notes this way (issue #1). The guess must stay narrow: applied to a chord that only partly continues it was wrong both ways — E→E with a new C below turned the whole chord into `-` (the C vanished), E→E under a new top G drew a slur nobody wrote |
| Renderer and serializer close a slur **before** opening one, and both draw from `scoreArcs().slurs` (defined in `docs/agents/renderer.md`, Slurs; its `ties` half pairs the tie arcs the same way) | A note can end one slur and start the next (MusicXML `<slur stop/><slur start/>`). Handling start first overwrote the open arc's origin: the first arc vanished and the second was drawn from nowhere. The tie→slur conversion still extends one slur across consecutive pitch-changing ties instead of chaining. One list of drawable slurs: two readings of "which starts have an end" drift (the text editor once closed an unclosed slur on a later, unrelated one) |
| In Route B an arc around EXACTLY two adjacent notes of one pitch is a tie; anything else is a slur. The serializer writes a tie that dashes can't spell (not a whole number of beats, or in a tuplet) as `( 5/ | 5/ )` / `( 5 | 5. )` from `scoreArcs().textTies` | A `-` is always one beat, so a half-beat continuation written `-` grew its bar by half a beat on 应用. The text rule is the mirror image of the MusicXML one above (a tie only continues into the same pitch) and must not loosen it. `( 1 1 )` used to be two notes and is now one (JIANPU_FORMAT.md). Three notes under an arc stay a slur, so a chain of ties is folded into one longer value per bar, with the one arc across the barline (plus whole-beat dashes; a `-` written for anything but whole beats once grew a bar to 4.75 beats). What no arc carries is a dash with its own length (`-.`, `-/`; a continuation, never struck), which is also what a slur ending between a tie's two notes gets, so both arcs survive: `writableArcs` in editor.ts, `closeArc` in `parseFromText` |
| The highest note of a chord is the melody (MusicXML, ABC, MIDI) | MusicXML used to keep document order, so whichever member was written first was the tune; ABC and MIDI already took the highest. The rest stack below it as `chordNotes`, high to low |
| An X has no octave or accidental | `isUnpitched`; it draws no octave or accidental and the text editor never writes them, so a value picked in the popup would stick to it unseen. `editedNote` clears them on every edit |
| A Route B marking written before a barline or a `[N]` block waits for the notes of its bar | A repeat start at a line end followed by a plain barline, `{1}` before a barline, `&f [4]` and `< [4]` all lost their marking when the barline or the block replaced the empty bar that held it (Route B Parser Rules in `docs/agents/parsers.md`). A closing mark with no notes before it ends the PREVIOUS bar instead. An in-bar direction tag waits the same way, so `|| &ds 5 6` is the bar AFTER and only the glued `||&ds` the bar before |
| A load parses first and commits once (`loadScoreFile` → `commitScore`) | Parse step is pure and may throw; a file that fails must leave the score on screen untouched, and no subscriber may see a half-applied score |
| A number read from a file never becomes a loop count unchecked | ABC `C/0` gave `splitDuration` Infinity beats and froze the page; `splitDuration` caps at 256 beats, `parseMeter` at 64 (the renderer draws one symbol per beat of a silent bar), `[N]` at 999, ABC `Zn` at 200, `blockLengthOf` reads a bad block as 0 |
| `pause()` cancels a playback start that is still loading (it bumps `runRef`), and `App` calls `pause()` on ← (landing page) and on opening the text editor | The transport bar isn't shown there. `status` stays `idle` until Tone has loaded, so `pause()` used to return at once; going to the landing page or opening the text editor during the download left the audio to start behind a screen with no transport bar |
| `totalHeight = max(currentY + 40, maxBottomY + 8)` | `+ 20` clips dynamic text at bottom; a deep chord stack on the last line reaches below `currentY + 40` |
| OCR keys never in the bundle | Either Worker proxy or `localStorage` BYOK; never `import.meta.env.VITE_*_KEY` for real keys |
| OCR prompts must emit Route B format, verbatim | The result is fed straight into `parseFromText`; prompt syntax drift silently corrupts durations/octaves. Contract tests in `scripts/test-roundtrip.ts` pin the format — keep prompts, `docs/JIANPU_FORMAT.md`, and those tests in lockstep |
| The `auto` (Worker) channel has one Gemini Flash model and never Pro: `ALLOWED_MODELS` (`worker/src/index.ts`, the Worker rewrites any other model to it) and `MODEL_OPTIONS.auto` (`vision/types.ts`) list only it. The Worker answers allowed Origins only | The shared Worker key is free-tier — no Pro quota, instant 429; the larger Flash is often busy at peak. An unchecked `model` was also interpolated into the upstream URL. The Origin check stops other websites, not scripts — the rate-limit rule in `worker/README.md` is the real cap. BYOK `gemini` lists more models; `sanitizeOcrConfig` drops stale saved model ids on load |
| OCR output caps: Gemini and the default channel 32768, Anthropic 16000, OpenAI `max_completion_tokens` 25000, Groq / custom 8192 | Thinking tokens count against the cap (the Gemini lesson, repeated by Claude 5.5 and GPT-6): 8192 cut a dense 40-bar page off after 9–10 bars, and a test at 40000 returned 36–39 of them. The Worker clamps to 32768 (`MAX_OUTPUT_TOKENS`) — the client's 32768 already sits on that ceiling, so going higher needs a Worker change **and** `wrangler deploy` |
| No `temperature` / `top_p` / `top_k` on Anthropic requests | Claude Sonnet / Haiku 5.5 reject any non-default sampling value with a 400 — `temperature: 0` silently broke every BYOK Claude call when the BYOK default moved to Sonnet 5.5 |
| `normalizeOcrText` runs before the OCR result enters the store | The result box must show exactly what will be parsed; never normalize at render time |
| Pitch math, `tupletFactor`, `computeOrigIdxMap`, `durationBeats` / `noteBeats`, `isCollapsibleRest`, `classifyDirection`, `parseMeter` / `barBeatsOf`, `parseHeaderLine` / `readKey`, `scoreArcs` / `sameTiePitch`, `isUnpitched`, `ornamentOfText` / `allowedOrnaments`, `familyOf` / `scoreOrder` have exactly ONE copy | Pitch math lives in parser.ts (`pitchToJianpu` / `semitoneToJianpu` / `jianpuToSemitone`) and is used by MusicXML, ABC, MIDI, transposition and playback; editor.ts imports `isCollapsibleRest` from renderer.ts; the direction, meter, header, slur, duration and X readers are the small modules `directions.ts`, `meter.ts`, `textHeader.ts`, `slurs.ts`, `duration.ts`, `types/score.ts`, `ornaments.ts`, each read by import, renderer, editor, playback and OCR alike. A second copy drifts: a copied rest predicate let the `data-m` index space drift between renderer and editor; playback followed "Da Capo al Fine" while the text editor dropped it, so saving a score changed how it played |
| Every `localStorage` access — including a `typeof localStorage` guard — sits inside `try` | With storage blocked (Chrome "block all cookies", some in-app browsers) the global getter itself throws; prefs are read at store init, so one escaped throw white-screens the app. BYOK config falls back to an in-memory copy for the session |
| Playback times are in beats; only `tonePlayer` knows seconds/BPM | Lets the speed slider change `Transport.bpm` without re-deriving the music, and keeps the scheduler unit-testable without tempo. Tempo changes in the piece are a list in beats beside the events (`buildTempoMap`) |
| `expandRepeats` must keep the `justJumped` flag | Without it `|:` resets the pass counter on the jump back → infinite loop |
| Playback accumulates written durations; it never pads a short measure to the bar (single part); full-score playback passes `barBeats` so bars stay aligned across rows | Single-part padding would fill a dropped/misread note with phantom silence — the exact error playback exists to expose. In the full score, `barBeats` aligns bar starts across rows so one short part cannot push the ensemble out of step |
| **Value** imports inside `src/lib/` must be relative (`./parser`), not `@/lib/parser` | The tsx test runner doesn't resolve Vite's alias for value imports, so `@/lib/*` breaks `npm run test`. Type-only `@/types/score` imports are fine (erased) — but `isUnpitched` is a value, so it is imported as `'../types/score'`. Precedent: `src/lib/vision/index.ts` |

## Doc Maintenance Policy

This file is **load-bearing**: future Claude sessions reload it cold and use it to understand the project. README.md is user-facing.

**When to update what** (do this in the same commit as the feature, not after):

| Change | Update CLAUDE.md? | Update README? |
|---|---|---|
| Behaviour inside a subsystem changed | ✓ its `docs/agents/` file (parsers / renderer / playback / ocr); CLAUDE.md only when a rule or pointer changes | — |
| New file/component | ✓ project structure section | ✓ if user-visible |
| New data field on `NoteObject` / `MeasureArray` | ✓ types section | — |
| New roadmap-level feature shipped | ✓ roadmap "shipped" list | ✓ features table + roadmap |
| Architectural rule learned the hard way | ✓ architecture rules table | — |
| New dependency added | ✓ stack line | ✓ tech stack table |
| Bug fix, refactor inside a file, small tweak | — | — |

If CLAUDE.md or a `docs/agents/` file ever contradicts the actual code, **fix the doc, not the code** (the doc is a snapshot, the code is truth).

## Agent skills

### Issue tracker

Local markdown under `.scratch/`, committed to git. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default roles, written as the `Status:` line of each ticket. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Commit Convention
```
type(scope): description
```
Types: `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `chore`, `ci`
Scope: optional, one lowercase word naming the area: `app`, `parser`, `renderer`, `playback`, `editor`, `ocr`, `ui`, `downloader`

`.githooks/commit-msg` rejects any other subject (merges and reverts pass). It runs once a clone has `git config core.hooksPath .githooks`.

## What's Next (Roadmap)

### Shipped
- [x] Chord stacking within melody line (double stops)
- [x] Slur curves (连线)
- [x] Ko-fi donation button
- [x] Hairpin dynamics (crescendo/decrescendo)
- [x] MIDI mid-file key change tracking
- [x] ABC Notation (.abc) input support
- [x] 转调 (Transposition) — dropdown selector
- [x] OCR: 简谱 / 五线谱 image → Jianpu text (Beta)
- [x] Route A click-to-edit popup — in the full score too (2026-12, `.scratch/full-score-click-edit/`)
- [x] Route B text editor (toolbar `≡`)
- [x] Route B format v2 — 番茄式 syntax (`1/` `1.` `1-`), dynamics `&mf`, hairpins `<>!`, repeats `|: :|`, Fine/D.C./D.S., slurs `()`, articulations `1[>]`, grace notes `1[2]` — all round-trip
- [x] Route B format v2.1 — chords/double stops `5:3`, 32nd notes `1///`, cross-barline ties (measure-start `-` per beat), rest extension `0 - - -`
- [x] Route B format v3 — volta `{N}` 跳房子, tuplets `~N` 连音 (duration-corrected beaming), temp time signatures `@N/M` — all round-trip + render
- [x] Route B live preview + bidirectional cursor sync
- [x] Landing/tool layer split (LandingPage is intro-only; CTA enters tool)
- [x] Mobile responsive (sidebar collapse + EditTextOverlay drawer overlay)
- [x] Whole-rest cursor highlight in Route B (data-rest-m wrapper)
- [x] PDF input + page picker (lazy pdfjs-dist)
- [x] BYOK multi-provider OCR — Gemini / Anthropic / OpenAI / Groq / Custom (OpenAI-compatible)
- [x] Cloudflare Worker proxy — default OCR uses a Worker-held Gemini key, off the bundle
- [x] Test suite (`npm run test`)
- [x] Audit 1 (2026-11, ~60 bugs): MusicXML voices/staves/cue, `_key` key changes end to end, `_timeSig` from MusicXML/ABC, ABC syntax (modes, ties, chords, tuplets, broken rhythm), MIDI reader rewrite, D.C./D.S./Fine playback, locked-down Worker, OCR result accumulation + honest errors, blocked-storage safety
- [x] Audit 2 (2026-11): MusicXML chords (highest note = melody), slurs by number, the measure timeline (`<forward>` / `<backup>`), `<unpitched>` → X, pickups (`_pickup`), `tupletLen` groups, directions / signs, MIDI meter changes; ABC tempo / endings / `(p:q:r` / `Z` rests; Route B reads and writes what it dropped (header forms, glued notes, `~N:K`, `X`, `[N]` markings); renderer layout (header, grace room, accidental column, whole rests by meter, slur across lines); one-commit loading with friendly errors (`scoreFile.ts`, `commitScore`); current OCR models, 32768 cap, 3-minute timeout + 取消, second crop from the whole picture, legacy pdf.js; backdrop-drag-safe dialogs; five review fixes (partly tied chords, markings before a barline, X popup edit, `C/0` hang, audio loading when leaving)
- [x] Playback (Tone.js) — full repeat/volta expansion, follow highlight, pause/seek/click-a-note/speed slider
- [x] MusicXML import: `<articulations>` / fermata / grace notes (倚音) / `<time-modification>` tuplets — plus graceNote transposition fix
- [x] MusicXML import: `<ending>` (跳房子/volta) → `_volta`
- [x] Route C: OCR → Route B text → rendered SVG loop — prompts emit exact Route B format (incl. v3), `normalizeOcrText`, editable result box, error sentinels, empty-parse guard

- [x] Phase 3 OCR: box-select crop — extract one instrument's row from a 总谱 PDF/image before OCR (single-box, iterate)
- [x] Orchestra pilot feedback (2026-10): MusicXML pitch-changing ties → slurs (#1), measures-per-line setting with justified lines, default 4 (#2), upload-area export hint (#3)
- [x] X notes make a sound in playback (2026-11): one drum-like hit for every X, a fixed step under the melody — `.scratch/percussion-sound/`
- [x] Score fidelity (2026-12): the text editor keeps `1=X` mid-piece key changes, `&coda` / `&tocoda`, notes longer than a whole note and short ties (`( 5/ | 5/ )`, chains included); To Coda playback after D.C. / D.S.; third endings play; short ties drawn as digit + tie arc on the page; MIDI tracks selectable as parts (remembered part, melody scoring, selector) — `.scratch/score-fidelity/`
- [x] Round-trip and direction marks (2026-12): a held note sounds once after 应用 (tie chains, across a barline too), a dash after a full tuplet is a whole beat, direction tags anywhere in a bar, every MusicXML form of To Coda, Segno / Coda drawn as signs at the start of their bar; a property test guards it — `.scratch/roundtrip-invariant/`, `.scratch/direction-placement/`
- [x] Follow-ups (2026-12): several directions on one bar (`_directions`), a rest at an arc's edge is outside the arc, a mark inside a tie's arc is kept, a crowded line moves down so the marks above it do not touch (headroom), a tab icon — `.scratch/followups-2026-12/`
- [x] 笛子 ornaments (2026-12): 17 ornaments typed in Route B (`1[tr]`), ticked in the note popup, drawn, and imported from MusicXML; 颤音 / 叠音 / 打音 / 波音 sound in playback, the rest are drawn only — `docs/superpowers/specs/2026-12-23-dizi-ornaments-design.md`
- [x] Line breaks, double barlines, held notes (2026-12): a blank line in the text starts a new line (`_lineBreak`), a bare `||` is a double line (`_doubleBar`), `-.` `-/` … hold a note for any length and every tie that is not whole beats is drawn as its digit under an arc — `docs/superpowers/specs/2026-12-23-line-breaks-and-held-notes-design.md`
- [x] Full score (总谱, 2026-12): beat-aligned multi-part score view (吹管 / 弹拨 / 打击 / 拉弦 / 人声 / 其他 with family brackets), ensemble playback, multi-page A4 `.zip` export, and full-score text editing (`[part]` sections, live aligned preview, bidirectional caret sync, bar-count validation and beat-length notices) — `docs/superpowers/specs/2026-12-24-full-score-design.md`
- [x] Feedback 2026-12: A4 PDF export for one part and the full score, a button that hides the sidebar, tempo changes inside a piece (`_tempo`, Route B `♩=N`) and a labelled speed control with the BPM: `.scratch/feedback-2026-12/`

### Pending
- [ ] Multi-voice rendering (long term — architectural change)

## Market & Strategy

### Positioning
This is a **portfolio project**, not a revenue target. Its value is demonstrating the ability to independently ship a complete, polished product with domain depth.

### Google Trends (as of 2026-04)
- Keywords "简谱转换" and "musicxml to jianpu" show **near-zero global search volume** over 20 years
- Only 4 non-zero data points across 267 months
- Interpretation: demand exists but is too niche for Google Trends to capture; users may search via Baidu or not know such tools exist

### Competitive Landscape
| Project | Stars | Type | Weakness vs us |
|---|---|---|---|
| ssb22/jianpu-ly | 107 | Python CLI + Lilypond | High barrier — requires Lilypond |
| felixhao28/react-jianpu | 80 | React component | Render only — no conversion |
| lzh9102/musicxml_to_jianpu | 49 | Python CLI | Experimental, limited features |
| OrpheusNet | 23 | Python OCR | Nearly dormant |
| MuseScore jianpu plugins | — | QML plugin | Low activity, version-locked |

**Our differentiator:** Only modern web-based converter with zero install, full MusicXML support, and polished UI.

### Key Decisions
- Do not pursue direct monetization — market is too small
- Ko-fi donations are fine as passive income ($0–50/mo expected)
- Focus on community sharing (Reddit, HN, Chinese orchestra groups) to collect real user feedback
- OCR is now shipped — default uses a Gemini Flash model via a Cloudflare Worker proxy on a free-tier key (quota numbers change: check AI Studio's usage page, don't write one here), with BYOK paths to upgrade to Claude / GPT-6 / other Gemini models without leaking our key
- Phase 3 OCR (box-select on 总谱 PDF) is the highest-leverage next OCR feature — it's the original "give me just the 笛子 part" workflow the user actually wants

