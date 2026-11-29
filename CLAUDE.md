# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Jianpu Converter — Claude Knowledge Base (English)

## Project Overview
React + TypeScript web app that converts MusicXML / MIDI / ABC into Chinese Numbered Musical Notation (Jianpu / 简谱) and OCR-extracts Jianpu / staff-notation from images and PDFs. Built for Chinese orchestra musicians who read Jianpu but not Western staff notation. Hosted on GitHub Pages, with an optional Cloudflare Worker proxy for the default OCR provider.

**Live:** https://huichiy.github.io/Music-Score-Converter/
**Repo:** https://github.com/huichiy/Music-Score-Converter/

**Stack:** React 18 · TypeScript · Vite 6 · Tailwind CSS v4 · Zustand · pdfjs-dist (legacy build, lazy) · @tonejs/midi · Tone.js (lazy, playback) · JSZip · Cloudflare Workers (OCR proxy). The `@radix-ui/*` packages are declared in `package.json`, but nothing in `src/` imports them.

## Local Dev
```bash
npm install
npm run dev        # vite dev server, prints URL (default :5173)
npm run build      # tsc -b && vite build, output in dist/
npm run preview    # serve the built bundle
npm run test       # thirteen tsx files in sequence, 1565 assertions: test-shared (38) · test-roundtrip (216) · test-parser (38) · test-parser-fixes (116) · test-renderer-fixes (104) · test-playback-fixes (31) · test-ocr-fixes (196) · test-audit2-parser (143) · test-audit2-abc (127) · test-audit2-renderer (136) · test-audit2-editor (187) · test-audit2-app (78) · test-audit2-ocr (155)
```

- `npm run test` runs via `tsx` (in devDependencies since 2026-07), so it works after a plain `npm install`. `scripts/test-parser.ts` parses inline MusicXML with `linkedom` (devDependency, tests only — never bundled).
- `node scripts/screenshots.mjs` regenerates the README/docs screenshots via Playwright — the dev server must already be running on port 7790 (`npm run dev -- --port 7790`).
- Imports use the `@/` alias → `src/` (defined in `vite.config.ts`); follow it in new files, with one caveat: **value** imports between files under `src/lib/` must be relative (`./parser`), because the tsx test runner doesn't resolve the alias for value imports. Type-only imports (`import type … from '@/types/score'`) are always fine.
- Vite `base` is `/Music-Score-Converter/` in production builds (GitHub Pages subpath) and `/` in dev.

OCR keys: the app reads `VITE_OCR_WORKER_URL` at build time (the Cloudflare Worker URL). Users can also paste a personal API key in the "OCR 设置" modal (BYOK, stored in `localStorage` under `jianpu.ocr.config.v1`, see `OCR_CONFIG_KEY` in `src/lib/vision/types.ts`). Neither path embeds keys in the bundle.

Local OCR dev: put `VITE_OCR_WORKER_URL=<worker url>` in `.env.local` (gitignored) and restart the dev server — otherwise 默认 answers 「未配置 OCR」 and OCR needs BYOK. The production worker URL can be recovered from the deployed Pages bundle if forgotten.

---

## File Structure
```
Music-Score-Converter/
├── docs/JIANPU_FORMAT.md            — Route B text editor format spec
├── docs/agents/                     — issue-tracker / triage-label / domain-doc setup for the engineering skills
├── .scratch/                        — local issue tracker: `<feature>/issues/NN-*.md` tickets (tracked in git)
├── scripts/test-*.ts                — the unit tests `npm run test` runs, in the order of its `test` script (counts above):
│   ├── test-shared.ts               — directions, meter, header lines, tuplet factors, slurPairs, X in playback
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
│   ├── test-audit2-app.ts           — audit 2: `scoreFile.ts` (friendly errors, titles, part key fallback, transpose options)
│   └── test-audit2-ocr.ts           — audit 2: model ids, request bodies, error wording, timeout, Worker cap, merge/normalize, prompts (no network)
├── scripts/screenshots.mjs          — README screenshot capture (Playwright, dev server on :7790)
├── worker/                          — Optional Cloudflare Worker (OCR proxy)
│   ├── src/index.ts                 — OpenAI-shape → Gemini translator (origin 403, 3.6-Flash-only allowlist, 32768 token clamp, body cap)
│   ├── wrangler.toml
│   └── README.md                    — Deploy steps
├── src/
│   ├── App.tsx                      — Two-layer landing/tool entry
│   ├── components/
│   │   ├── EditNotePopup.tsx        — Route A click-to-edit popup
│   │   ├── EditTextOverlay.tsx      — Route B full-screen text editor
│   │   ├── LandingPage.tsx          — Marketing/intro layer (no tool widgets)
│   │   ├── OcrSection.tsx           — OCR drop zone + open settings
│   │   ├── OcrSettings.tsx          — BYOK provider / model / key modal
│   │   ├── PdfPagePicker.tsx        — PDF thumbnail grid (page → ImageCropper)
│   │   ├── ImageCropper.tsx         — box-select crop modal (PDF page / image → cropped PNG)
│   │   ├── PlaybackBar.tsx          — transport strip (play/pause/stop, seek, speed)
│   │   ├── MeasuresPerLineSelect.tsx — 每行小节数 sidebar select (saves to localStorage)
│   │   └── …Sidebar / Toolbar / TransposeSelect / ExportButtons / PartSelector / ScoreOutput / FileUpload
│   ├── hooks/
│   │   ├── useFileHandler.ts        — load orchestration (parse → render → one commit), transpose, part change, text import
│   │   ├── useOcr.ts                — OCR runner, delegates to vision adapter
│   │   ├── usePlayback.ts           — playback orchestration + rAF highlight/progress loop
│   │   └── useBackdropClose.ts      — modal backdrop that closes only when the press STARTED on it
│   ├── lib/
│   │   ├── scoreFile.ts             — file → LoadedScore, pure (no store, no DOM): kind check, MusicXML/MXL/MIDI/ABC reading, part listing + melody scoring, transpose options
│   │   ├── parser.ts                — MusicXML parser, MIDI reader (midiToJianpu), pitch conversion, transposition
│   │   ├── renderer.ts              — SVG layout engine
│   │   ├── editor.ts                — Route B serialize/parse + token positions + Route A `editedNote`
│   │   ├── directions.ts            — `classifyDirection`: Fine / D.C. / D.S. / Segno / Coda from a direction's text
│   │   ├── meter.ts                 — `parseMeter` / `barBeatsOf` (additive `3+2/8`, "none", clamped)
│   │   ├── textHeader.ts            — Route B header lines (`parseHeaderLine`, `HEADER_LINE_RE`, `cleanTitle`)
│   │   ├── slurs.ts                 — `slurPairs`: the slurs a score can draw (start note → stop note)
│   │   ├── pdfTools.ts              — Lazy pdfjs (legacy build) wrapper + canvasToOcrFile (PNG, or JPEG when over 4.5 MB)
│   │   ├── cropTools.ts             — computeCropRect / fitDisplaySize / scaleRect (crop geometry, unit-tested)
│   │   ├── partMatch.ts             — "which part is mine": remembered-instrument matching + localStorage
│   │   ├── layoutPrefs.ts           — measures-per-line options, default (4) + localStorage load/save
│   │   ├── playback.ts              — pure scheduler: expandRepeats + buildPlaybackEvents (beats, unit-tested)
│   │   ├── tonePlayer.ts            — lazy Tone.js audio layer (only file importing tone)
│   │   ├── abcParser.ts             — ABC notation parser
│   │   ├── downloader.ts            — PNG/JPEG export
│   │   ├── utils.ts
│   │   └── vision/                  — Provider-agnostic OCR
│   │       ├── index.ts             — Adapter factory + localStorage persistence
│   │       ├── types.ts             — VisionAdapter + OcrConfig + DEFAULT_MODELS / MODEL_OPTIONS (the model ids)
│   │       ├── prompts.ts           — Shared system/user prompts
│   │       ├── utils.ts             — response extractors, timeout, HTTP error wording, image types, normalize / merge
│   │       └── adapters/{worker,gemini,anthropic,openai,groq,custom,openaiCompat}.ts   — `worker` = the built-in 默认 channel
│   ├── store/scoreStore.ts          — Zustand global state (`commitScore` = one-`set` load)
│   └── types/score.ts               — NoteObject, MeasureArray, ChordNote, Articulation, GraceNote, `isUnpitched`
├── js/                              — LEGACY pre-React vanilla app (tracked for history, NOT built or served — src/ is truth; js/config.js is gitignored)
├── tests/                           — Manual test fixtures: test_scale.mid, test_score.mxl, test_articulations.xml (notations-import verification)
├── .github/workflows/deploy.yml     — Pages auto-deploy, injects VITE_OCR_WORKER_URL
├── index.html
├── package.json
├── tsconfig.json                    — references app / node / scripts projects
├── tsconfig.scripts.json            — type-checks scripts/ (DOM lib + node types + @/ paths + src/vite-env.d.ts)
└── vite.config.ts
```

---

## Shared Constants (src/lib/parser.ts)
```ts
const scaleDegrees = [0, 2, 4, 5, 7, 9, 11]
const stepMapDiatonic = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }
const keyMap = {
  '-7': 'Cb', '-6': 'Gb', '-5': 'Db', '-4': 'Ab', '-3': 'Eb', '-2': 'Bb', '-1': 'F',
  '0':  'C',  '1':  'G',  '2':  'D',  '3':  'A',  '4':  'E',  '5':  'B',  '6': 'F#', '7': 'C#',
}
```

Session state lives in the Zustand store (`src/store/scoreStore.ts`). Read via `useScoreStore((s) => s.foo)`, write via the matching setter.

---

## renderJianpuSVG Signature
```ts
function renderJianpuSVG(
  measures: Measure[],
  keyStr: string,
  timeStr: string,
  titleStr = "Untitled",
  containerWidth = 540,
  tempoStr = "",
  isDark?: boolean,
  measuresPerLine = 0,
): string
```
- `measures` — array of `MeasureArray` (note objects) or `{ _multiRest: N }` blocks
- `keyStr` — e.g. `"C"`, `"G"`, `"Bb"`
- `timeStr` — e.g. `"4/4"`, `"3/4"`, `"6/8"`
- `titleStr` — score title, SVG-escaped internally
- `containerWidth` — pass `mainContentRef.current.clientWidth`; pages with the sidebar visible should NOT pass `scoreOutputRef.current.clientWidth` (it's 0 before mount)
- `tempoStr` — BPM string e.g. `"120"`, empty string if no tempo
- `isDark` — overrides the runtime theme check; the text editor's preview pane uses this to keep colours consistent with the app theme
- `measuresPerLine` — `0` = auto (wrap by width, the original layout); `N` = fixed N per line, justified (see **Measures per line** below). App callers pass the store's `measuresPerLine`: `useFileHandler` routes every render through its `renderScore` helper, and `EditTextOverlay` passes it to the preview

---

## Note Object Structure
See `src/types/score.ts`.
```ts
interface NoteObject {
  degree: number          // 1–7 scale degree; 0 = rest, or (with rest: false) an unpitched hit X
  octave: number          // relative to the tonic register: 0 = tonic octave, negative below, positive above; not capped
  type: 'whole' | 'half' | 'quarter' | 'eighth' | '16th' | '32nd'
  dot: boolean
  tie: boolean            // tie continuation; renders as "-"
  rest: boolean
  accidental: '#' | 'b' | ''
  slurStart: boolean      // start of slur curve above
  slurStop: boolean       // end of slur curve
  chordNotes?: ChordNote[]                              // double-stops stacked below the melody
  articulation?: 'accent' | 'staccato' | 'tenuto' | 'marcato' | 'fermata' | ''
  graceNote?: GraceNote | null                          // 倚音 attached to this note
  tuplet?: number                                       // tuplet group size (3 = triplet); Route B `~N`
  tupletLen?: number                                    // on a group's FIRST note, when the group isn't `tuplet` notes long (quarter + eighth triplet = 2); Route B `~N:K`
}
```

**Unpitched X** (percussion hit; MusicXML `<unpitched>`, Route B `X`): `degree: 0`, `rest: false`, tested by `isUnpitched()` in `score.ts` (a tie continuation is not one). It has a length and nothing else — no octave, accidental or chord notes. Drawn `X` with no octave dots; Route B writes `X` + length (it used to be written `0` and came back a rest); transposition leaves it alone; playback is silent for it (time moves, no event, no follow highlight — making it sound is `.scratch/percussion-sound/`). Route A: `editedNote()` resets octave and accidental to none on every edit of an X, so a value picked in the popup cannot stick unseen; picking 1–7 turns it into an ordinary note.

Measure arrays also carry these properties (see `MeasureArray` in `score.ts`):
```ts
measure._repeatStart: boolean
measure._repeatEnd: boolean
measure._direction: string      // e.g. "Fine", "D.C.", "D.S."
measure._dynamic: string        // e.g. "mf", "ff"
measure._wedge: 'cresc' | 'dim' | null
measure._volta: number | undefined    // 跳房子 ending number; Route B `{N}`
measure._timeSig: string | undefined  // temp time signature from this measure on, e.g. '3/4'; Route B `@N/M`
measure._key: string | undefined      // mid-piece key change: degrees from this measure on are relative to this key, e.g. 'D'. No Route B syntax yet
measure._pickup: boolean | undefined  // 弱起: an incomplete first measure
```

`_pickup` contract: only ever on measure 0. Producers: MusicXML (first `<measure>` is `implicit="yes"` or numbered `0`), MIDI (a first one-bar segment shorter than the meter that follows), and ABC / Route B text (first measure shorter than its bar, with more measures after it — read off the lengths, there is no syntax). The renderer draws it but does not count it: numbering starts at 0 and the first measure's number is not printed. `serializeToText` does not write it (the text re-infers it); transposition copies it.

`_key` contract: set only on the measure where the key actually changes (never repeated, never on measure 0 — the header key covers that). Producers: MusicXML `<fifths>`, ABC `K:` (field line or inline `[K:]`), MIDI key-signature events. Consumers: `transposeNoteObjects` (switches source key, shifts the label by the same interval), renderer (bold `1=X` label, +32px fixed width), playback (key resolved per measure), `isCollapsibleRest` (a `_key` rest never merges). `serializeToText` **drops** it — opening such a score in the text editor and applying re-reads every degree in the header key.

Articulations and grace notes are rendered by `src/lib/renderer.ts` (small text/circle/path above the note number) and round-tripped through Route B as `1[>]`, `1[2]`, etc. — see `docs/JIANPU_FORMAT.md`.

---

## Pitch Conversion (src/lib/parser.ts — the ONE copy)
- `pitchToJianpu(step, alter, octave, key)` — a **spelled** pitch (MusicXML, ABC): the letter decides the degree, so Bb in C is `b7` and A# is `#6`. Steps: diatonic degree from `stepMapDiatonic`; octave shift `Math.round((noteSemi - (tonicSemi + scaleDegrees[degree])) / 12)`; accidental from intended vs actual semitone. A double alteration (F##, Bbb) is two semitones off the degree, which one accidental can't say: it is spelled by the sounding pitch through `semitoneToJianpu` instead.
- `semitoneToJianpu(semi, key)` — an **unspelled** semitone (MIDI, transposition): in-scale pitches are plain degrees by semitone distance (B in Gb is `4`, not `#3`; F in F# is `7`); only out-of-scale pitches fall back to a letter (flat names in flat keys, sharp names elsewhere).
- `jianpuToSemitone` / `noteToMidi` (= +12) / `tonicSemiOf` go the other way. Semitone space: C4 = 48.

Always use `parseFloat()` for `alter` reads — MusicXML allows 0.5 quarter-tones.

---

## Key Rendering Rules

### Whole-measure rest
Strict check `isWholeRestMeasure()` (renderer.ts): `measure.length === 1 && measure[0].rest && measure[0].type === "whole"`. MusicXML `<rest measure="yes">` is forced to `whole` whatever its duration says.
- Renders as `0` symbols **by meter** (`wholeRestSymbols`, meter read by `parseMeter`, so a `_timeSig` changes it from that measure on): one per beat — `0 0 0 0` in 4/4, `0 0 0` in 3/4; 2/2 four; compound 6/8 / 9/8 two / three **dotted** `0`s (duration dot after each); 5/8 five with one underline each, 3/16 three with two (the underlines of a short rest)
- Mixed-rest measures (partial rests) go through normal note rendering
- A lone whole rest shares the closing code with every other measure (barline, repeat sign, volta, direction, dynamic, hairpin) — it used to `continue` early and drop them. It has no `data-m` and does **not** advance `origIdx`; its `0`s sit in `<g class="jn-rest-group" data-rest-m="…">`

### Multi-measure rest collapsing
`collapseRestRuns()` in `src/lib/renderer.ts` — collapses 2+ consecutive whole-measure rests into `{ _multiRest: N }` bracket block. The predicate is the exported `isCollapsibleRest()`: the strict check above **minus any marked rest** — `_volta`, `_timeSig`, `_key`, `_repeatStart`, `_repeatEnd`, `_dynamic`, `_wedge`, `_direction` (the marking would vanish inside a `[N]` block). `editor.ts` (`computeOrigIdxMap`, `serializeToText`'s `[N]` auto-collapse) **imports** this predicate rather than copying it — a second copy is how the data-m index space drifted before.

A `{ _multiRest: N }` whose N is below 1 or not a number is a block of no length: `blockLengthOf()` reads it as 0 (renderer and `computeOrigIdxMap` share it) and the renderer drops it before line planning, so it costs no width, slot or line break.

**Two index spaces, don't mix them:**
- `data-m` = renderer `origIdx` (whole rests skip, a `[N]` block adds N). Anything that turns a clicked note's `data-m` into a `currentMeasures` index goes through `measureIdxFromOrigIdx()` (editor.ts) — Route A does. Playback events carry `origIdx` too.
- `data-rest-m` = index into the array the renderer was **given** (before collapsing); a collapsed run (and its `[N]` block group) is keyed by its first measure. `collapseRestRunsIndexed()` returns that mapping; the text editor's `restMeasureIdx` uses `restRunStart()` to match.

### Beat-boundary beaming
Pre-compute cumulative beat positions per measure. Only connect beaming underlines when adjacent notes are in the same beam group: `beamGroupLength()` = `4 / beatType` for simple meters, **1.5 (three eighths) for compound /8 meters** (6/8, 9/8, 12/8 — any `/8` whose numerator divides by 3). `beamGroupOf()` adds `1e-9` before flooring — tuplet sums are inexact (six sextuplet 16ths = 0.9999999999999999).

### Extension dashes
`dashStep = (noteWidth - numXOffset) / (extraBeats + 1)` — evenly spaced, accounts for accidental offset. `extraBeatsOf()` is the one count of marks after the digit: half 1, dotted half 2, whole 3, **dotted whole 5** (6 beats = the digit plus 5, not 3); a rest draws `0` instead of `-`. The duration dot is drawn only when there are no marks (`extraBeats === 0`), so the dash drawing and the dot cannot disagree.

### Octave dots
- **One dot per octave, never capped.** Above: start `currentY - 18`, step −6 per dot. Below: start `currentY + 10` (+4 per beam line after the first, so a 16th's second underline doesn't cut the dot), step +6. Chord notes use the same rule from their own baselines (−14 / +6); grace notes too, at 5px spacing since the glyph is smaller. Rests, tie dashes and X draw none (`drawsOctaveDots`); an articulation mark rides above the topmost dot (6px per octave).
- The cap used to be ±2 in all three places, which **silently drew the wrong pitch**: a 大提琴 / 革胡 / 大阮 part sits three octaves below the tonic routinely, and `octave: -3` rendered zero dots — indistinguishable from the tonic octave. Grace notes were worse: capped at one dot, so even ±2 was wrong. Don't reintroduce a cap.
- Chord notes: rows are 16px apart + **6px per octave dot** (`Math.max(0, cn.octave)` above / `Math.max(0, -cn.octave)` below) — without this the dots land on the neighbouring chord digit. The first row starts below the beam lines (`getBeamingLines × 4`) **and** below the melody note's own low-octave dots (`-octave × 6 + 4`). A tied chord draws one `-` per row (no digits, accidentals or dots — they would read as a new attack); a rest draws no rows even when an edit left stale `chordNotes`.
- `chordRowsOf()` is the one place that computes the rows: `renderNote` draws from it and `chordExtent()` reads its height, so a line's deepest chord stack pushes the **next line** down (`lineChordExtra`) and the dynamic text / hairpin below it by exactly what was drawn.

### Note width: grace room and accidental column
`noteWidthOf` = `noteWidths[type]` × 1.5 if dotted × `tupletFactor` + `ACCIDENTAL_ROOM` (8) when the note has an accidental column + `graceRoomOf`.
- **Accidental column:** a note whose own accidental OR any chord row's accidental is set (`hasStackAccidental`; never a tie or rest) draws every accidental at +2 and every digit at +10 (otherwise the digit sits at +2), so a double stop's digits line up and the accidental never touches the barline.
- **Grace room:** a 倚音 gets `GRACE_ROOM` (14, +4 when it carries an accidental) at the note's left edge, **inside** the note's own width — it used to hang 10px left of the note, onto the previous measure or the margin. The main digit moves right by that room and a slur starts after it. A tied note or rest has no grace note (`drawsGrace`). Both widths are inside `noteWidthOf`, so line breaking and justification count them.

### Repeat signs
- `_repeatStart`: thick + thin line + two dots, advances `currentX` by 12px. Record `measureStartX` **before** this block.
- `_repeatEnd`: two dots + thin + thick line, drawn after notes. Skip normal barline when `_repeatEnd` is true to avoid overlap.

### Header and tempo
All three header lines sit above the first measure number: title y=30, `Key: 1=X   Time: N/M` y=54, `Tempo: ${tempoStr}` y=71 (only when a tempo exists). `paddingTop` is `100` with a tempo, `80` without, and the first staff baseline is `paddingTop + 20` = y 120 / 100; its measure number sits at baseline − 30 (90 / 70), so both lines clear it (the old key y=65 / tempo y=82 ran into it). Unicode music symbols (♩) not supported by Inter font — use plain text.

### Fonts and escaping
Every `<text>` uses `FONT_FAMILY` (Inter + system fallbacks): Inter is only guaranteed on the page, not inside the exported `<img>`, so a bare `font-family="Inter"` exported in serif. Every user-derived string in the SVG (title, key, time, tempo, `_key`, `_timeSig`, `_direction`, `_dynamic`) goes through `escapeSVG`.

### Dynamic markings
Rendered at `measureStartX + 2`, `currentY + 22`, italic, font-size 12. `measureStartX` must be captured before `_repeatStart` moves `currentX`.

### SVG height
`totalHeight = Math.max(currentY + 40, maxBottomY + 8)` — `+ 40` leaves room for dynamic text under the last line; `maxBottomY` is the bottom of the deepest chord stack (+ its dynamic), which can reach lower than that on the last line.

### D.C. / D.S. direction text
Rendered at `currentX - 4`, `currentY - 20`, italic, text-anchor end, after closing barline.

### Route B v3: volta / tuplet / temp time signature (renderer)
- **Volta `{N}`** — horizontal bracket at `currentY - 44` from `measureStartX` to measure end, wrapped in `<g class="jn-volta">`; hook + `N.` label only drawn when the previous measure's `_volta` differs (consecutive same-number measures join into one visual bracket; line wraps break it naturally). At a line start the label shifts right of the measure number it would otherwise sit on. A hairpin reaches baseline + 35, so a line carrying one pushes the next line down by `HAIRPIN_CLEARANCE` (8) to keep the next volta bracket off it.
- **Tuplet `~N`** — note durations (beam `cumulative` AND pixel widths) are multiplied by `tupletFactor(n)`: `2→3/2`, a power of two from 4 up `→3/4` (compound-meter quadruplet 4:3, octuplet 8:6), else `pow2floor(n)/n` (3→2/3, 5→4/5, 6→2/3, 7→4/7). Bracket + italic digit drawn above the group in `<g class="jn-tuplet">` at `currentY - 28`. A group closes after `tupletLen ?? tuplet` notes (a quarter + eighth triplet is 2) and never crosses a barline.
- **Temp time sig `@N/M`** — `meter` / `beamGroup` are `let` and update at the top of the measure loop from `_timeSig` (read by `parseMeter`); a bold `N/M` label is drawn before the measure (`timeSigWidthOf`: 24px, +8 per character past `N/M`, so `12/8` doesn't run into the first note; added to `measureWidth` too). Affects beat grouping and the whole-rest symbols from that measure on.
- **Key change `_key`** — bold `1=X` label drawn before the time-sig label (+32px, `fixed` width in line planning).
- **Slurs** — the model has one arc at a time and no slur numbers. `slurPairs()` (`slurs.ts`) is the ONE list of drawable slurs, start note → stop note: a start only counts when the next slur event after it is a stop, so a start that never closes (its end was edited into a rest, or lives in a voice we don't convert) can't trail across every line or be closed by a later, unrelated slur. Renderer and serializer both draw / write from it. On one note the stop comes **before** the start, so a note that ends one slur and opens the next (`<slur stop/><slur start/>`) draws both arcs, and the serializer writes `( 1 ( 2 ) 3 )` — note 2 closes the first slur and opens the second. A slur that crosses a line break is closed at the line end (also through a multi-rest block) and resumed at `startX + 22`, right of the measure number, at least 8px long.

### Measures per line (`measuresPerLine > 0`)
- Requested by an orchestra tester ("五 bar 一行真的丑，求求 4 bar 一行"); Chinese orchestra parts are usually printed 4 per line, so **4 is the default** (`DEFAULT_MEASURES_PER_LINE` in `src/lib/layoutPrefs.ts`, remembered under `jianpu.measuresPerLine.v1`). Auto (`0`) keeps the old wrap-by-width output byte-for-byte; a test pins that.
- `planLines()` runs before the measure loop on the collapsed (`collapseRestRuns`) array, so a multi-rest block counts as one item. A line takes up to N items and **breaks early when the next one would overflow**: narrow screens get fewer per line instead of a shrunken score.
- Each line stretches its `flex` widths (notes, whole-rest, multi-rest block) by `(available - fixed) / flex` so the closing barline lands on `maxWidth`; `fixed` parts (time-sig label, repeat sign) don't stretch. A short **last** line reuses the previous line's stretch (a one-line score stays natural); a lone measure wider than the line overflows rather than squashing (stretch is never < 1).
- Beam underlines that **connect** to the next note span the stretched width; one that **ends** (a lone eighth, a group's last note) keeps its natural length via `naturalWidth`, otherwise it reads as beamed to its neighbour.

---

## Transposition (src/lib/parser.ts)
```ts
function transposeNoteObjects(measures: Measure[], fromKeyStr: string, toKeyStr: string): Measure[]
```
- Returns original `measures` unchanged if `fromKeyStr === toKeyStr`
- **Keeps absolute pitch** (same as before the audit): every note is `semitoneToJianpu(jianpuToSemitone(note, fromKey), toKey)` — the same sound rewritten under a new `1=`. C→Gb turns C F B into `#4,` `7,` `4`
- Enharmonic spelling: in-scale pitches by semitone distance; out-of-scale ones follow toKey character (flat keys → flats)
- A `_key` measure switches the source key; its transposed `_key` moves by the same interval as the whole piece (`shiftKey`, spelled like the TransposeSelect list, or as the target itself when it is that key)
- Handles chord notes, skips rests and X, passes through `{ _multiRest: N }` blocks
- Every own non-index property of a measure (`_repeatStart`, `_repeatEnd`, `_direction`, `_dynamic`, `_wedge`, `_volta`, `_timeSig`, `_pickup`, and whatever is added next) is copied to the new measure array, not a hand-kept list; only `_key` is the transposition's own to set (shifted). `tuplet` / `tupletLen` survive via the `{ ...note }` spread; `graceNote` is re-expressed through the same `reexpress` math as the main pitch (it must transpose, not pass through)
- Route A edits (`withNoteEdited` in editor.ts) copy **every** own `_` property of the edited measure, and `handleNoteConfirm` rebases `original*` on the edit — otherwise the next transpose (which starts from `originalMeasures`) would throw the edit away. The edited note itself comes from `editedNote(old, updated)`: a rest loses pitch, tie, slurs, chord notes, grace note and articulation; a tie continuation given a new pitch stops being a tie (it would draw `-` and show nothing); an X keeps only its length (see Unpitched X)
- Called by `TransposeSelect` via `useFileHandler.transpose()`; `originalMeasures` / `originalKeyStr` in the Zustand store hold the pre-transpose source

---

## File Loading (src/lib/scoreFile.ts + src/hooks/useFileHandler.ts + the store)
A load **parses first and commits once.** `loadScoreFile(file, parseXml, readMidi)` is pure — it touches no store and no DOM, and either returns a complete `LoadedScore` or throws a `ScoreFileError` whose message is ready to show (the parsers are injected, so linkedom and `@tonejs/midi` run it in node tests). `useFileHandler.convert` then renders the SVG, and only then calls `store.commitScore(patch)`, which applies the measures, key, title, tempo, parts, transposition and file in **one `set`** (and sets `isConverted`, clears `errorMsg`). So a file that fails halfway — wrong format, broken XML, a MIDI with no notes, a part with no measures — leaves the score on screen, with its part selector and transposition, exactly as it was; `App.runLoad` shows the message. Setting the store piece by piece let a subscriber see the new measures next to the old part list or key.
- `loadRun` (a ref bumped by every load, text import and reset) guards async loads: one that finds a different number when its parse ends was superseded and resolves `null` (nothing shown, no complaint); `App.loadsInFlight` keeps the converting overlay up until the LAST load ends.
- Decided before reading a byte: `scoreKindOf` (name / type → xml, mxl, midi, abc, image, pdf; unknown = xml, so the XML check says what is wrong); `checkScoreFile` refuses pictures / PDFs (「请用 OCR」) and files over 20 MB. `parseScoreXml` refuses broken XML, `score-timewise` and files without a `<part>`.
- `currentFile` is set by the load itself, once the file proved usable (the upload box used to show the name of a file that had just been refused). `PartSelector` only remembers a part that actually rendered (`onPartChange` resolves a boolean).
- `listParts` (melody scoring by instrument keyword, penalties for accompaniment, note count, average pitch) and `transposeOptions` / `TRANSPOSE_KEYS` live here. A score in a key the list lacks (C#, Cb) gets its own key as an extra first option, or the select would show "C".
- `loadFromText` (text editor and OCR) also commits through `commitScore` and bumps `loadRun`; `fresh` decides whether the old file's parts / XML are cleared.

---

## MusicXML Import (src/lib/parser.ts)
- **One voice only:** the lowest-numbered staff, and the part's first `<voice>` on it (or that measure's first voice when the part's first voice is absent). Merging a piano part's both hands and `<backup>` voices doubled bar lengths. `<cue>` notes are skipped.
- **Measure timeline:** `pos` runs through the measure in quarters across EVERY voice (a note that is neither a chord member nor a grace advances it; `<backup>` / `<forward>` move it), so a kept note's start is known even when another voice was written first. A gap before a kept note is silence in this voice (rests are written for it); a second layer written without `<voice>` after a `<backup>` starts inside notes already kept and is dropped; the bar's tail up to what another voice (or `<forward>`) reached becomes rests, never past the bar. A measure where some note has no `<duration>` can't be timed and gets no gap logic. A bar the kept voice is silent in becomes a whole rest (dropping it shifted every later bar number); only a pickup's leftover half bar (`implicit="yes"`, no notes, nothing else in it) goes. A lone typeless `<rest>` is a bar rest.
- **Chords: the highest note is the melody.** Members are sorted by pitch (not document order); the top one becomes the note, the rest `chordNotes` high → low, duplicates dropped. ABC and MIDI do the same (highest pitch per onset).
- **`<unpitched>`** has no `<pitch>`: it becomes an X (`degree 0`, `rest: false`, see Unpitched X), chord members of it are ignored.
- Children of each `<measure>` are walked **in document order**, so an `<attributes>` key/time change before the first note applies to this measure, one after a note applies to the next. A change emits `_key` / `_timeSig` only when it differs from what is in force; `3+2` additive and senza-misura meters give none.
- Note types MusicXML has but NoteObject doesn't fold: 64th+ → `32nd`, `breve`/`long`/`maxima` → `whole`. Two or more `<dot/>` can't be one dot: the written value is cut into tied pieces (`splitDuration`: a double-dotted half, 3.5 beats, is a dotted half tied to an eighth). A two-note tremolo (`<tremolo type="start|stop">`) takes its sounding `<duration>` the same way and is not a tuplet.
- Every `<notations>` block of a note is read (Finale/MuseScore split slurs and articulations across several). A hairpin that opens and closes in one measure still draws there but doesn't leak into the next.
- **Directions and dynamics** belong to the kept staff: a `<direction>` with another `<staff>` is ignored. `_direction` = the first `<words>` that `classifyDirection` knows (or contains Fine / D.C. / Coda / Segno), else the `<segno/>` / `<coda/>` sign itself (a D.S. needs its Segno to jump to), else `<sound dacapo / dalsegno / fine / segno>`. `<other-dynamics>sffz</other-dynamics>` keeps its letters.
- Tempo: `parseMetronomeTempo` → **quarter notes per minute** (playback counts quarters): `half = 60` → 120, dotted quarter = 60 → 90; the first tempo in document order, a `<metronome>` or a `<sound tempo>` (already quarters; some exporters write only that).
- `.mxl`: the container's rootfile, else the first `.xml`/`.musicxml` outside `META-INF/` (case-insensitive). A file without `<part-list>` still renders.
- Header (`parseXmlPart`, scoreFile.ts): title = `<movement-title>`, else `<work-title>`, else the file name (exporters leave `<movement-title/>` empty); key and time = the part's own signature, else the file's first; a part with no key signature passes that header key to the parser as `fallbackKeyStr`, so its degrees count from the 1 the header shows.
- `<notations><articulations>` children map to `NoteObject.articulation`: `accent`→accent, `staccato`→staccato, `tenuto`→tenuto, `strong-accent`→marcato (first mapped child wins)
- `<notations><fermata>` (direct child, outside `<articulations>`) → `fermata`, only when no articulation was found
- `<grace>` notes: pitch converted via `parseChordNote` and held in `pendingGrace`, attached to the **next pitched note** (survives measure boundaries; consecutive graces keep only the first)
- `<time-modification><actual-notes>N</actual-notes>` → `NoteObject.tuplet = N` (rests included) — pairs with the Route B v3 tuplet renderer so imported triplets keep correct beat math. `tupletLen` on the group's first note records a group that isn't N notes long: from `<tuplet type="start|stop">` (the outermost pair of a run is the group), else guessed (N notes of one value, or as many notes as add up to N × 2^k quarters).
- `<barline><ending>` → `MeasureArray._volta`: `type="start"` opens (number `"1, 2"` → first int), `type="stop"`/`"discontinue"` closes; the closing measure is still tagged. Carried across measures via an `activeVolta` cursor.
- **Ties.** An explicit `<tie type="stop"/>` marks a continuation; a chord continues only when EVERY member writes one. A `type="start"` with no stop continues into the next note **only at the same semitone** (exporters omit stops; for a chord, its highest note). Before a different pitch it becomes a slur instead (`slurStart` on the first note, `slurStop` on the second), and a run of these merges into one slur, tracked by the `tieFrom` cursor. Rests never continue a tie. **That guess runs only when NO member of the next chord writes its own stop**: a chord where only some members stop is a new attack, so E tied to E with a new C below keeps the C (it used to turn the whole chord into `-`) and E tied to E under a new top G draws no slur.
- **Slurs are tracked by `number`** (default `"1"`) in `openSlurs`; the model draws one arc at a time, so a slur that starts on a later note while another is open drops the earlier one (nested 1..5 with 2..3 inside shows 2..3), two starts on one note are one arc ending at the first stop, and a slur that never closes loses its start. A grace note's slur opens its number as `null`: nothing is drawn, and its stop (which sits on the host note) must not close the phrase slur. On one note the stops are applied before the starts.
- `<ornaments>` (trill/mordent/turn) are **not** imported — that's the 笛子 ornaments roadmap item

---

## Mid-piece Key Changes (src/lib/parser.ts)
`applyAttributes()` reads `<fifths>` per `<attributes>` block; a new key sets `keyStr` (must be `let`) and stamps `measure._key` (see the `_key` contract above), deferred to the next measure via `pendingKey` when notes already came first. Every later pitch goes through `pitchToJianpu(…, keyStr)`.

## ABC (src/lib/abcParser.ts)
- `K:` → key-signature fifths via mode offsets (`Ador` = G, `Am` = C, `Dmix` = G…; `K:HP` = D's signature); Jianpu counts from the major key sharing the signature. Body `K:` / `M:` / `L:` field lines and inline `[K:…]` fields apply mid-tune (key/meter from the next measure when the current one already has notes → `_key` / `_timeSig`).
- Header: `%` comments are stripped (`\%` is a literal percent); the first `T:` is the title; text ahead of the first `X:` is ignored; `Q:` → quarters per minute (`1/4=120`, `3/8=80`, `1/4 1/8=80`, bare `120`, quoted words either side). A second `X:` ends the tune.
- Ties `-` join only same-pitch notes (a barline forgets an accidental, the tied note keeps it); `|:` `:|` `::` set repeats; `|1` `[1` `:|2` start an ending and tag its measures `_volta` (a later ending nothing closes is as long as the first ending of its repeat); chords `[CEG]` → top note + `chordNotes`; `(3` and `(p:q:r` tuplets (the written lengths are scaled so the model's `tupletFactor` plays them right; `r` ≠ `p` goes into `tupletLen`); `{g}` grace; `>` `<` broken rhythm; `/`, `//`, `/4` durations; `Zn` / `Xn` n whole-measure rests; `&` (second voice inside a bar) is skipped to the next barline. Unrepresentable lengths become tied pieces via `splitDuration`. `!…!` / `+…+` decorations and `"…"` chord symbols are skipped. Multi-voice: only the first `V:`.
- **A length that is no length can't hang the page.** `parseDuration` reads a zero denominator (`C/0`, `E3/0`) as none written — the note keeps the unit length, so every later bar stays right; an `L:` / `[L:]` unit of `1/0` is ignored and `Q:1/0=120` keeps the plain number; and `splitDuration` itself caps its input at 256 beats (`MAX_SPLIT_BEATS`), so a merely absurd length (`E99999999999`, `L:99999999/1`) can't push pieces until memory runs out. (A `C/0` once sent `splitDuration` into an endless loop: Infinity beats.)

---

## MIDI Parsing (`midiToJianpu` in src/lib/parser.ts; its only caller is `loadMidiScore` in src/lib/scoreFile.ts, via `loadScoreFile`)
- Track: the pitched track with the most notes (percussion / channel 10 skipped). Chords: highest pitch per tick (`tickMap`)
- **Meter changes:** every valid time signature is a segment, in tick order (a later one on the same tick wins; 4/4 until the first). Valid = `beats` 1–12, `beatType` 1/2/4/8/16; a valid signature always wins (the old density heuristic that forced 4/4 is **gone** — it overrode valid signatures of sparse files). A 1-beat signature is believed only when another follows it (a pickup written as 1/4): a trailing one is dropped, it is how some exporters spell "no meter". Bars are laid out per segment with that segment's own length (a bar the next signature arrives in the middle of ends there); the first measure of a changed meter carries `_timeSig`. A first segment that is one short bar before a longer meter is a pickup (`_pickup`), and the header shows the real meter.
- Onsets snap to a 16th grid (32nd when the file really has odd-32nd onsets). Each note runs to the next onset unless a gap > `ppq/5` follows (then its own length + a rest), so bars add up
- The timeline is cut at barlines: a note crossing one continues as `tie` pieces; lengths split via `splitDuration`. A fully silent bar is one whole rest (`collapseRestRuns` may merge them). A file with no pitched notes is refused with `NO_MIDI_NOTES` (a drum-only file counts as none)
- Pitch: `semitoneToJianpu`; later key-signature events → `_key` on the first measure at/after them
- Tempo: `Math.round(midi.header.tempos[0].bpm).toString()`; key: `keySignatures[0].key` (tonejs names the major key of the signature)

---

## Route B Parser Rules (src/lib/editor.ts; the syntax itself is `docs/JIANPU_FORMAT.md`)
What the format doc doesn't say about how text becomes measures:
- **Header** lines go through `parseHeaderLine` (textHeader.ts, shared with OCR merging): up to 4 lines at the top, blank lines between them don't count, field names in any case, `:` or `：`, `Key:` as `G` / `Bb` / `B♭` / `1=G` / `♭B`, `Time: C` = 4/4 and `C|` = 2/2, `Tempo:` the number after the last `=` (`♩=120`). Key / Time / Tempo may share a line; a `Title:` line is all title.
- **Glued notes:** a space-less chunk is cut into notes only when the WHOLE chunk is notes (`1234`, `1/2/`, `#1b2'`, `{1}5`) — `splitGluedNotes`; any non-note part keeps the old reading, so `6/8` stays one 6. `~N` takes only the digits followed by a space, `:` or the end as N (`~10`; `~31/` is `~3` then `1/`); `~N:K` is a group of K notes.
- **A marking waits for its bar's notes.** `|:`, `{N}`, `@N/M`, `&dyn`, `<` and `>` written before the notes they belong to stay on the open bar: a plain barline with no notes since the last one only separates (`flushMeasure`'s `emptyOpenBar`), so `|:` at a line end followed by `|` at the next line start keeps the repeat, and `{1} |` puts the ending on the bar that follows. A dynamic or hairpin before the first note of the text creates the first bar (`&f [4]`, `< [4]` at the start); so `&f 1 2 3 4 |` at the start puts `f` on bar 1.
- **A closing mark with no notes in front of it ends the PREVIOUS bar:** `1 2 3 4 | :|` repeats that bar. After a `[N]` block the last rest is split off the block to carry it (`[4] :|` = a block of 3 + a closing rest).
- **`[N]`** is at most 999, `[0]` is ignored. Markings written before it land on real rest measures: a repeat start / meter / dynamic on the first rest, the rest of the block after it; a volta or an open hairpin on EVERY rest (both are per measure). A tie dash at a measure start is a note like any other: it fills a `~N` slot and takes a pending `(`.
- **`&` + letters is a dynamic, whatever the letters.** An unknown `&xyz` is drawn as written (a decision: the format doc says the letters after `&` are not validated). Only `fine`, `dc`, `ds`, `segno` after `:|` or `||` are direction tags and belong to that barline — in `:|&mf 1 2` the `&mf` is the next bar's dynamic.
- **Serializer drops** what has no syntax: `_key`, `_pickup` (re-inferred: a first measure shorter than its bar with more after it), a Coda / To Coda / free-text `_direction`; directions are written via `classifyDirection` (`D.C. al Fine` → `&dc`). Slurs are written from `slurPairs`.
- **Overlay (EditTextOverlay):** saving text with no measures is refused before `onSave` (it replaced the score with nothing) and says so in the title bar — `errorMsg` is painted behind the full-screen overlay; Esc / ⌘↵ pressed while an IME composes (`isComposing`, `keyCode 229` on Safari) are the IME's, not ours.

---

## OCR System (src/lib/vision/)
Provider-agnostic adapter pattern. `VisionAdapter.transcribe(file, mode)` is the single contract; adapters live in `src/lib/vision/adapters/`.

Resolution order in `buildAdapter(config, env)`:
1. BYOK (config.provider !== 'auto' + config.apiKey) → call provider directly from browser
2. `provider: 'auto'` + `VITE_OCR_WORKER_URL` → `createWorkerAdapter` (the OpenAI-compatible adapter pointed at the Worker, `max_tokens` 32768)
3. No worker URL + `VITE_GROQ_API_KEY` env → legacy Groq direct fallback for dev
4. Otherwise throw a friendly "未配置 OCR" error

**Keys never enter the bundle.** The Worker holds the production Gemini key as a Cloudflare secret; BYOK keys live in `localStorage` under `jianpu.ocr.config.v1`.

**Model ids** live in one table, `DEFAULT_MODELS` / `MODEL_OPTIONS` (`vision/types.ts`); the Settings UI and every adapter read it. Default channel (`auto`) and BYOK Gemini: `gemini-3.6-flash` (BYOK also lists `gemini-3.8-flash`, `gemini-3.5-flash-lite`); Anthropic `claude-sonnet-5-5` (default) / `claude-haiku-5-5`; OpenAI `gpt-6-luna` (default) / `gpt-6.1-terra` / `gpt-6.2-sol`; Groq `qwen/qwen3.8-27b` (preview); `custom` takes any string. The old Gemini 2.5 Flash is routed to the weaker 3.5 Flash-Lite from 2026-12-01 — do not go back to it. `sanitizeOcrConfig` drops any saved model id the provider no longer lists (retired Claude / Gemini ids, Pro on auto); an unknown saved provider falls back to the default.

Anthropic browser-direct calls require the header `anthropic-dangerous-direct-browser-access: true` — already set in the Anthropic adapter. The Anthropic request sends **no `temperature`** (these models 400 on any non-default sampling value) and `max_tokens: 16000` (they think by default, against that cap). OpenAI's GPT-6 models are reasoning models: `max_completion_tokens: 25000`, no sampling parameters, `reasoning_effort: 'low'`. Groq sends `reasoning_format: 'hidden'` (Qwen's `<think>` text otherwise lands in the answer).

**Every call has a 3-minute limit** (`withTimeout`, `OCR_TIMEOUT_MS`), covering the reply body too, and an `AbortSignal` from the 取消 button. Error wording follows the channel (`httpErrorMessage`): 503 / 524 → 「识别模型正忙」; 429 → the shared-quota message on the 默认 channel, the "your key" message on a BYOK one, Anthropic's own text for Anthropic; anything else shows the provider's error message.

**Unusable replies are errors, never results.** Every adapter reads its response through `extractGeminiText` / `extractAnthropicText` / `extractOpenAIText` (utils.ts): all text parts joined (Gemini thought parts dropped); empty, safety-blocked/refused and truncated (`MAX_TOKENS` / `max_tokens` / `length`) throw a Chinese message. The Worker's `geminiToText` does the same with the same wording.

**Runs and accumulation (useOcr.ts):** a module-level run token (`currentRun`) — a reply only lands if it is still the latest run AND its file is still selected; `resetOcr` and `cancelOcr` (the 取消 button, the only way out of a first request that never answers) orphan the in-flight run and abort its request; uploads/drops are refused while analyzing. Results **accumulate** across crops via `mergeOcrResults` (body appended; header fields `prev` already has are dropped, missing ones folded into `prev`'s header; a crop that ends mid-bar gets a closing ` |` so two crops can't fuse into one bar). Header lines are read with the text editor's own `parseHeaderLine` (`textHeader.ts`), so a line one calls a header is never notes to the other. Re-running the same picture while the box still equals the last output replaces that contribution (`ocrMergeBase`). Accepted inputs: PNG / JPEG / WebP / GIF (`resolveOcrImageType`, extension fallback for an empty `type`; HEIC rejected).

**Worker (worker/src/index.ts):** `ALLOWED_ORIGINS` is a `[vars]` entry in `wrangler.toml` (not a secret) — `https://huichiy.github.io` + localhost 5173/7790. Any other Origin, or none, gets **403** before anything else, preflight included; unset or `*` means open (local `wrangler dev` only). Model forced to `ALLOWED_MODELS` (`gemini-3.6-flash` only — no Pro, no 3.8 Flash), `max_tokens` clamped to 32768 (`MAX_OUTPUT_TOKENS`), bodies over 15 MB → 413 (streamed count, not just Content-Length), requests without a PNG/JPEG/WebP/GIF image → 400 (malformed content parts are skipped, not thrown on), key sent as `x-goog-api-key` header; Gemini's 429 and 503 / 524 become Chinese messages with the status kept. Changes only go live after `wrangler deploy`.

**Route C loop (OCR → rendered score):** the prompts in `prompts.ts` teach the model to emit exact Route B format (`Title:`/`Key:` headers, `1/` eighths, `1,` low octave, v3 `{N}` `~N` `@N/M`) so the result feeds `parseFromText` directly. `useOcr.runOcr` pipes every result through `normalizeOcrText` **before** it reaches the store — the text in the result box is exactly what will be parsed. It strips code fences; on body lines it maps every full-width ASCII character (and the ideographic space) to half-width, `～ 〜` → `~`, look-alikes `’ ‘ ′` → `'` and `— – −` → `-`, legacy `_` → `/`; Key / Time / Tempo lines get the full-width → half-width mapping only; `Title:` lines change just their colon and digits (`Title: my_song` is left alone). The prompts also tell the model to write `Key:` as a plain letter and to separate every token with spaces. `extractOcrError` routes `[错误：…]`/`[Error: …]` sentinels to `setOcrError` instead of the result box. The result textarea is editable and stays on screen for any text, blank included (emptying it to retype must not hide it and its 重置); `OcrSection.handleUseAsScore` refuses to render blank text or text where `parseFromText` yields 0 measures, and calls `loadFromText(text, { fresh: true })`: an OCR score must not inherit the loaded file's title/key/tempo, and the old file's parts/XML are cleared (else picking a part re-renders the old file). The text editor calls `loadFromText(text)` (fresh false: missing headers fall back to the loaded score's).

---

## Playback (src/lib/playback.ts + src/lib/tonePlayer.ts + src/hooks/usePlayback.ts)
Two layers, deliberately split so the audio backend is replaceable:

- **Pure scheduler** (`playback.ts`, unit-tested): `expandRepeats()` unrolls `|:` `:|` + `{N}` voltas into performance order (two passes; pass 1 takes `{1}`, pass 2 takes `{2}`; `_volta >= 3` never plays). **The `justJumped` flag is load-bearing** — without it the section's `|:` resets the pass counter on the jump back and playback loops forever. A `:|` without its own `|:` repeats from the end of the previous section (`A :| B :|` = A A B B). **D.C. / D.S.** (read by `classifyDirection`, a case-insensitive match on how `_direction` starts, so MusicXML's "D.C. al Fine" and "Da Capo" count — the same classifier import and Route B use): one jump per performance, to the nearest Segno at or before the jump, else any Segno, else the start; after it repeats are not retaken, only each volta bracket's last ending plays, and `Fine` ends the piece (ignored on the way down). Coda / To Coda are not handled. Output carries original measure indices; a runaway guard caps expansion at 4× score length. `buildPlaybackEvents()` then emits `PlaybackEvent[]` with times in **beats** (quarter = 1), handling dots, tuplets, rests and X hits as silent time (an X advances the clock but emits no event, so it has no sound and no highlight), ties (extend the still-sounding events, never re-attack), chords (same `startBeat`), multi-rests, temp time signatures, and grace notes (`GRACE_BEATS = 0.125`, borrowed from the front of the main note). Key (`_key`) and meter (`_timeSig`, read by `barBeatsOf`) are resolved **in score order** and looked up per measure index, so a repeat or D.C. back to earlier music uses the key/meter in force there. `nearestNoteStart()` picks, for a clicked note that sounds more than once, the occurrence closest to the current position.
- **Audio layer** (`tonePlayer.ts`): the ONLY file that imports `tone`, and it does so lazily (`await import('tone')`, same pattern as pdfjs in pdfTools) so the main bundle is unaffected. Events are scheduled in **Transport ticks**, which is what makes the speed slider (`Transport.bpm`) and seeking work without rebuilding the event list. `PolySynth(FMSynth)` so chords sound together. `Tone.start()` must run inside a user gesture (the play button). A failed `import('tone')` (offline) clears the cached promise, so the next press tries again; `usePlayback` shows 「音频加载失败，请重试」.
- `positionBeats()` reports the **audible** position (`getTicksAtTime(Tone.immediate())`, not `transport.ticks`, which runs ~100 ms lookAhead early), holding a seek target until the jump is audible. `stop(letRing)`: the natural end skips `releaseAll()` so the last note keeps its release.
- **Orchestration** (`usePlayback.ts`): one `requestAnimationFrame` loop serves both the follow highlight and the progress bar. Auto-stops (`halt(true)`, letting the last note ring) and resets at the end. Changing scores calls `stop()` and reuses the existing player (deliberately — avoids AudioContext churn); only unmounting disposes it. Start races are guarded: one shared in-flight `createPlayer()` promise (a player that finishes loading after unmount is disposed), a run counter (`runRef`) bumped by every stop / score change **and by `pause()` while a first start is still loading** (a superseded `play()` returns after its awaits), and a stopped player resumes from the slider position. The `pause()` bump matters because `status` stays `'idle'` until the audio is ready: `App` calls `pause()` when you leave for the landing page (←) or open the text editor (≡), and before that fix the pending `play()` finished anyway and sounded behind a screen with no transport bar. `startingRunRef` marks the run that is loading; pressing play again after the bump starts a fresh run.

Times are in beats everywhere except inside the player: tempo belongs to playback, not to the music. Highlight uses `.jn-note-playing`, deliberately a separate class from the text editor's `jn-note-current` so the two features never fight over styling. There is no rest-measure highlight: rests emit no events, so nothing ever targets one (an earlier `data-rest-m` fallback was removed as unreachable — it also mixed index spaces: `data-rest-m` indexes the renderer's input array while events carry `origIdx`). Clicking a note seeks there only when `editModeA` is off, so edit mode keeps owning the click.

## My Part (src/lib/partMatch.ts + src/components/PartSelector.tsx)
Auto-detection can only guess ONE default — the melody — and that guess is wrong for everyone playing an inner or bass voice (大提琴, 中阮, 扬琴, 革胡). Rather than asking up front (most uploads are single-part, so a first-run question is pure friction), the app **learns from behaviour**: whatever part the user picks by hand is saved to `localStorage` under `jianpu.myPart.v1`, and `matchPartIndex()` selects it on every later score, ahead of melody scoring. Tiers: exact, then whole-word prefix, then any substring — otherwise a remembered `二胡 II` settles on `二胡 I`, and `Flute` picks `Alto Flute` over `Flute 2`. Generic names (`Part 2`, `Track 3`, `P1`, `声部`) are never remembered (`isGenericPartName`): they name a slot, not an instrument. No match returns -1 and the melody scoring stands. The selector then shows 「已记住你的声部：X」 with a 忘记 link that restores auto-detection.

## Box-Select Crop (src/components/ImageCropper.tsx + src/lib/cropTools.ts)
Generic, OCR-agnostic crop step so users can extract one instrument's row from a 总谱 before OCR. `ImageCropper` takes `source: HTMLCanvasElement | File` (PDF page rendered @2.0x, or an uploaded image), shows a draggable/resizable box (pure React pointer events, no library, dim-outside via `box-shadow`), and on confirm maps the display selection to full-resolution pixels via `computeCropRect` (the only logic-bearing piece, unit-tested in test-roundtrip.ts), crops with `drawImage`, and hands back a `File` via `canvasToOcrFile` (PNG, or JPEG on white when the PNG passes 4.5 MB, so it clears the 5 MB image limit). The preview is sized to the measured container (`fitDisplaySize`; a fixed 640px clipped on phones) and the box rescales with it (`scaleRect`). Two entry points: PdfPagePicker (clicking a page opens the cropper; 整页 button = whole page) and OcrSection (optional 框选区域 button for images; not shown for PDFs, which route through the picker). The cropper renders as a **sibling** of PdfPagePicker's backdrop (via fragment), not a child, so its backdrop click doesn't bubble up and close the picker. Single-box, iterate: the editable OCR result box accumulates multiple crops.

**Crop source:** the store keeps `ocrSource`, the WHOLE picture `ocrFile` was cut from (`ocrFile` itself when it is no crop; `setOcrFile(file, source)`). 框选区域 always opens on `ocrSource`, so a second row is cropped from the full picture, not from the first strip; 整张 puts the whole picture back as the file to read. From a PDF, `PdfPagePicker.onSelect(img, page)` also hands over the whole page as an image (`page`), which becomes the source. Crop file names: `<name>_crop.png`, or `<pdf>_page<N>_crop.png` for a page (`cropName`). A drag that ends in the middle of a gesture the browser takes over (`pointercancel`) releases the window listeners.

## PDF Input (src/lib/pdfTools.ts + src/components/PdfPagePicker.tsx)
- `pdfjs-dist` is dynamically imported (lazy chunk ~280 KB + 1.2 MB worker) only when the user drops a PDF. It is the **legacy build** (`pdfjs-dist/legacy/build/pdf.mjs` + `pdf.worker.min.mjs`): the modern one calls `Map.prototype.getOrInsertComputed` (a 2026 addition), so on older iOS Safari and in-app browsers such as WeChat's it failed inside the worker and the page picker showed an empty grid. The legacy build polyfills what it needs and re-exports the same types. If every page still fails to render, the picker says so (`NO_PAGES_MSG`) instead of showing an empty grid.
- `loadPdf(file)` → `PDFDocumentProxy`
- `pageToFile(pdf, n, baseName, 2.0)` → `File` (via `canvasToOcrFile`) that drops into the existing OCR pipeline
- PDFs over 20 MB are rejected at OcrSection before the picker opens

---

## Export System
- **PNG/JPEG**: 2× canvas pipeline via `document.fonts.ready`. `downloadAsImage(...)` resolves `true` once the download was triggered, `false` when the browser couldn't produce the image, and touches no DOM: `ExportButtons` owns the 「已导出 ✓ / 导出失败 ✗」 label as React state (writing the button's `textContent` from outside left the label stuck on whatever the timer restored).
- **TXT**: removed (output too messy)
- **PDF**: removed (Chrome security blocks canvas print from JS — input PDFs go through OCR instead)

---

## UI / DOM Rules
- Always pass `mainContentRef.current.clientWidth` to `renderJianpuSVG` — `scoreOutputRef.current.clientWidth` is 0 before mount
- Read state via `useScoreStore(s => s.foo)`; never `window.*` globals
- File size guards: 20 MB for source files; 5 MB for direct images (a page or crop we render ourselves is re-encoded under 4.5 MB instead of refused); 20 MB for PDFs
- **Modal backdrops** use `useBackdropClose`: close only when the press STARTED and ENDED on the backdrop (`pointerdown` and `pointerup` both on it). A plain `onClick` also fires when a drag crosses the modal's edge in either direction (selecting text in the API-key field and releasing outside, dragging a crop corner past the edge, a late press on the backdrop released on a field) and closed the dialog, losing what was typed. Used by the note popup, OCR settings, PDF picker and cropper; the cropper stays a sibling of the picker's backdrop.
- **The score is laid out for `main`'s width.** `relayout()` runs when the tool layer is entered (on the landing page the sidebar is hidden and `main` is wider), when the theme or measures-per-line changes, and from a `ResizeObserver` on `main` (150 ms debounce, width changes only) for rotation and window resizes.
- **A file dragged anywhere nobody claimed is refused** (window `dragover` / `drop`, files only): left alone, the browser opens it and navigates away with the score. A file dropped on `main` — landing page included — enters the tool layer and loads.
- **Audio follows the screen:** `App` calls `pause()` on ← (landing page) and on opening the text editor; the transport bar isn't visible there.

---

## CSS / Theme
- Light + dark themes driven by `document.documentElement.getAttribute('data-theme')`; CSS variables defined in `src/index.css`
- Theme toggle in Toolbar (tool layer) and LandingPage top bar
- Mobile-first CSS: base rules are the narrow-screen layout; `@media (min-width: 640px)` scales up to desktop (sidebar becomes a fixed 256px column). There is no `max-width` mobile query — put narrow-screen styles in the base and undo them at 640px (see `.app-sidebar`, `.playback-clock` and the landing page's `.lp-*` classes: hero digits scale with the viewport, the scale grid shrinks, the pipeline is 2 × 2 cards on a phone and one strip from 640px). The app root is `h-dvh`, not `h-screen`
- SVG scaling: `.score-output svg { max-width: 100%; height: auto; display: block; }`

---

## Architecture Rules (never violate)
| Rule | Reason |
|---|---|
| `parseFloat()` for all `alter` reads | MusicXML allows 0.5 quarter-tones |
| `mainContentRef.current.clientWidth` to renderer | `scoreOutputRef` is 0 before mount |
| Read/write state through Zustand store | Never use `window.*` globals or module-level mutable state |
| Bracket modifier check before multi-rest in `parseFromText` | Otherwise grace notes `1[2]` get eaten by the `[N]` multi-rest regex |
| `stripRestMeasures` was removed (dead code) | Was never called; would break multi-rest bracket collapsing |
| Never re-add TXT/PDF *export* | TXT output was too messy; PDF export is Chrome-blocked. PDF *input* (via OCR) is fine. |
| Never override valid 2/4, 3/4, 6/8 | Past regression bug — only reject `beats > 12`, an invalid `beatType`, and a 1-beat signature nothing follows (MIDI meter rule above) |
| `measureStartX` captured before `_repeatStart` | `_repeatStart` advances `currentX` by 12px |
| Skip normal barline when `_repeatEnd` is true | Prevents double barline + repeat sign overlap |
| `keyStr` must be `let` in parseXMLToNoteObjects | Needs to update on mid-piece key changes |
| A tie only continues into a note of the same pitch; otherwise it becomes a slur — and that guess is made only when NO member of the chord writes its own `<tie type="stop"/>` | Noteflight exports phrase marks drawn with the tie tool as a dangling `<tie type="start"/>` before a different pitch. The old rule (any note after a tie start is a tie) drew those notes as `-` and lost their pitch everywhere: renderer, text editor and playback. A tester's score lost 14 notes this way (issue #1). The guess must stay narrow: applied to a chord that only partly continues it was wrong both ways — E→E with a new C below turned the whole chord into `-` (the C vanished), E→E under a new top G drew a slur nobody wrote |
| Renderer and serializer close a slur **before** opening one, and both draw from `slurPairs()` | A note can end one slur and start the next (MusicXML `<slur stop/><slur start/>`). Handling start first overwrote the open arc's origin: the first arc vanished and the second was drawn from nowhere. The tie→slur conversion still extends one slur across consecutive pitch-changing ties instead of chaining. One list of drawable slurs: two readings of "which starts have an end" drift (the text editor once closed an unclosed slur on a later, unrelated one) |
| The highest note of a chord is the melody (MusicXML, ABC, MIDI) | MusicXML used to keep document order, so whichever member was written first was the tune; ABC and MIDI already took the highest. The rest stack below it as `chordNotes`, high to low |
| An X keeps only its length | `isUnpitched`; it draws no octave or accidental and the text editor never writes them, so a value picked in the popup would stick to it unseen. `editedNote` clears them on every edit |
| A Route B marking written before a barline or a `[N]` block waits for the notes of its bar | A repeat start at a line end followed by a plain barline, `{1}` before a barline, `&f [4]` and `< [4]` all lost their marking when the barline or the block replaced the empty bar that held it (see Route B Parser Rules). A closing mark with no notes before it ends the PREVIOUS bar instead |
| A load parses first and commits once (`loadScoreFile` → `commitScore`) | Parse step is pure and may throw; a file that fails must leave the score on screen untouched, and no subscriber may see a half-applied score |
| A number read from a file never becomes a loop count unchecked | ABC `C/0` gave `splitDuration` Infinity beats and froze the page; `splitDuration` caps at 256 beats, `parseMeter` at 64 (the renderer draws one symbol per beat of a silent bar), `[N]` at 999, ABC `Zn` at 200, `blockLengthOf` reads a bad block as 0 |
| `pause()` cancels a playback start that is still loading | `status` stays `idle` until Tone has loaded, so `pause()` used to return at once; going to the landing page or opening the text editor during the download left the audio to start behind a screen with no transport bar |
| `totalHeight = max(currentY + 40, maxBottomY + 8)` | `+ 20` clips dynamic text at bottom; a deep chord stack on the last line reaches below `currentY + 40` |
| OCR keys never in the bundle | Either Worker proxy or `localStorage` BYOK; never `import.meta.env.VITE_*_KEY` for real keys |
| OCR prompts must emit Route B format, verbatim | The result is fed straight into `parseFromText`; prompt syntax drift silently corrupts durations/octaves. Contract tests in `scripts/test-roundtrip.ts` pin the format — keep prompts, `docs/JIANPU_FORMAT.md`, and those tests in lockstep |
| Never offer Gemini Pro or 3.8 Flash on the `auto` (Worker) provider | The shared Worker key is free-tier — no Pro quota, instant 429; 3.8 Flash is often busy at peak. `ALLOWED_MODELS` is `gemini-3.6-flash` only (the Worker rewrites anything else to it), and `MODEL_OPTIONS.auto` lists just that. BYOK `gemini` offers 3.6 Flash, 3.8 Flash and 3.5 Flash-Lite. `sanitizeOcrConfig` also drops stale saved model ids on load |
| OCR output caps: Gemini and the default channel 32768, Anthropic 16000, OpenAI `max_completion_tokens` 25000, Groq / custom 8192 | Thinking tokens count against the cap (the Gemini lesson, repeated by Claude 5.5 and GPT-6): 8192 cut a dense 40-bar page off after 9–10 bars, and a test at 40000 returned 36–39 of them. The Worker clamps to 32768 (`MAX_OUTPUT_TOKENS`) — the client's 32768 already sits on that ceiling, so going higher needs a Worker change **and** `wrangler deploy` |
| No `temperature` / `top_p` / `top_k` on Anthropic requests | Claude Sonnet / Haiku 5.5 reject any non-default sampling value with a 400 — `temperature: 0` silently broke every BYOK Claude call when the default model moved to `claude-sonnet-5-5` |
| `normalizeOcrText` runs before the OCR result enters the store | The result box must show exactly what will be parsed; never normalize at render time |
| Pitch math, `tupletFactor`, `computeOrigIdxMap`, `durationBeats`, `isCollapsibleRest`, `classifyDirection`, `parseMeter` / `barBeatsOf`, `parseHeaderLine`, `slurPairs`, `isUnpitched` have exactly ONE copy | Pitch math lives in parser.ts (`pitchToJianpu` / `semitoneToJianpu` / `jianpuToSemitone`) and is used by MusicXML, ABC, MIDI, transposition and playback; editor.ts imports `isCollapsibleRest` from renderer.ts; the direction, meter, header, slur and X readers are the small modules `directions.ts`, `meter.ts`, `textHeader.ts`, `slurs.ts`, `types/score.ts`, each read by import, renderer, editor, playback and OCR alike. A second copy drifts — see the `collapseRestRuns` lesson above; playback followed "Da Capo al Fine" while the text editor dropped it, so saving a score changed how it played |
| Every `localStorage` access — including a `typeof localStorage` guard — sits inside `try` | With storage blocked (Chrome "block all cookies", some in-app browsers) the global getter itself throws; prefs are read at store init, so one escaped throw white-screens the app. BYOK config falls back to an in-memory copy for the session |
| Worker: allowed Origins only, Flash only, never Pro | The key is shared and free-tier; an unchecked `model` was also interpolated into the upstream URL. The Origin check stops other websites, not scripts — the README's Cloudflare rate-limit rule is the real cap |
| Playback times are in beats; only `tonePlayer` knows seconds/BPM | Lets the speed slider change `Transport.bpm` without re-deriving the music, and keeps the scheduler unit-testable without tempo |
| `expandRepeats` must keep the `justJumped` flag | Without it `|:` resets the pass counter on the jump back → infinite loop |
| Playback accumulates written durations; it never pads a short measure to the bar | Padding would fill a dropped/misread note with phantom silence — the exact error playback exists to expose. An under-filled measure just compresses |
| **Value** imports inside `src/lib/` must be relative (`./parser`), not `@/lib/parser` | The tsx test runner doesn't resolve Vite's alias for value imports, so `@/lib/*` breaks `npm run test`. Type-only `@/types/score` imports are fine (erased) — but `isUnpitched` is a value, so it is imported as `'../types/score'`. Precedent: `src/lib/vision/index.ts` |

---

## Doc Maintenance Policy

This file is **load-bearing**: future Claude sessions reload it cold and use it to understand the project. README.md is user-facing.

**When to update what** (do this in the same commit as the feature, not after):

| Change | Update CLAUDE.md? | Update README? |
|---|---|---|
| New file/component | ✓ project structure section | ✓ if user-visible |
| New data field on `NoteObject` / `MeasureArray` | ✓ types section | — |
| New roadmap-level feature shipped | ✓ roadmap "shipped" list | ✓ features table + roadmap |
| Architectural rule learned the hard way | ✓ architecture rules table | — |
| New dependency added | ✓ stack line | ✓ tech stack table |
| Bug fix, refactor inside a file, small tweak | — | — |

If a section of CLAUDE.md ever contradicts the actual code, **fix the doc, not the code** (the doc is a snapshot, the code is truth).

---

## Agent skills

### Issue tracker

Local markdown under `.scratch/`, committed to git. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default roles, written as the `Status:` line of each ticket. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

---

## Commit Convention
```
type(scope): description
```
Types: `feat`, `fix`, `refactor`, `docs`, `style`
Scopes: `renderer`, `parser`, `app`, `downloader`, `ui`

---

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
- [x] Route A click-to-edit popup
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
- [x] Cloudflare Worker proxy — default OCR uses Gemini 3.6 Flash with the key off the bundle
- [x] Test suite (`npm run test`; files and counts under Local Dev)
- [x] Audit 1 (2026-11, ~60 bugs): MusicXML voices/staves/cue, `_key` key changes end to end, `_timeSig` from MusicXML/ABC, ABC syntax (modes, ties, chords, tuplets, broken rhythm), MIDI reader rewrite, D.C./D.S./Fine playback, locked-down Worker, OCR result accumulation + honest errors, blocked-storage safety
- [x] Audit 2 (2026-11): MusicXML chords (highest note = melody), slurs by number, the measure timeline (`<forward>` / `<backup>`), `<unpitched>` → X, pickups (`_pickup`), `tupletLen` groups, directions / signs, MIDI meter changes; ABC tempo / endings / `(p:q:r` / `Z` rests; Route B reads and writes what it dropped (header forms, glued notes, `~N:K`, `X`, `[N]` markings); renderer layout (header, grace room, accidental column, whole rests by meter, slur across lines); one-commit loading with friendly errors (`scoreFile.ts`, `commitScore`); current OCR models, 32768 cap, 3-minute timeout + 取消, second crop from the whole picture, legacy pdf.js; backdrop-drag-safe dialogs; five review fixes (partly tied chords, markings before a barline, X popup edit, `C/0` hang, audio loading when leaving)
- [x] Playback (Tone.js) — full repeat/volta expansion, follow highlight, pause/seek/click-a-note/speed slider
- [x] MusicXML import: `<articulations>` / fermata / grace notes (倚音) / `<time-modification>` tuplets — plus graceNote transposition fix
- [x] MusicXML import: `<ending>` (跳房子/volta) → `_volta`
- [x] Route C: OCR → Route B text → rendered SVG loop — prompts emit exact Route B format (incl. v3), `normalizeOcrText`, editable result box, error sentinels, empty-parse guard

- [x] Phase 3 OCR: box-select crop — extract one instrument's row from a 总谱 PDF/image before OCR (single-box, iterate)
- [x] Orchestra pilot feedback (2026-10): MusicXML pitch-changing ties → slurs (#1), measures-per-line setting with justified lines, default 4 (#2), upload-area export hint (#3)

### Pending
- [ ] X notes make a sound in playback — `.scratch/percussion-sound/issues/01-x-notes-make-a-sound.md` (needs-triage; waits for the user's answers: one sound or one per instrument, quieter than the melody or not, does an X in a chord sound with the pitched notes)
- [ ] 笛子 ornaments — parse MusicXML `<ornaments>` + render symbols; Route B syntax extension: `1[tr]` 颤音, `1[~]` 波音, `1[又]` 叠音, `1[打]` 打音, `1[*]` 花舌
- [ ] Multi-voice rendering (long term — architectural change)

---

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
- OCR is now shipped — default uses Gemini 3.6 Flash via a Cloudflare Worker proxy on a free-tier key (quota numbers change: check AI Studio's usage page, don't write one here), with BYOK paths to upgrade to Claude / GPT-6 / other Gemini models without leaking our key
- Phase 3 OCR (box-select on 总谱 PDF) is the highest-leverage next OCR feature — it's the original "give me just the 笛子 part" workflow the user actually wants
