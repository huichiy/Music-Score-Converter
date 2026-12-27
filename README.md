# 简谱 Jianpu Converter

> A client-side web application that converts MusicXML, MIDI, and ABC notation files into Chinese Numbered Musical Notation (Jianpu / 简谱).
> Built by a Chinese orchestra flute player, for Chinese orchestra musicians.

**[🎼 Try the Live Demo](https://huichiy.github.io/Music-Score-Converter/)**

<table>
  <tr>
    <td><img src="docs/screenshots/en/01-landing-light.png" alt="Landing page — light theme" /></td>
    <td><img src="docs/screenshots/en/02-landing-dark.png" alt="Landing page — dark theme" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/en/04-tool-light.png" alt="Conversion tool — light theme" /></td>
    <td><img src="docs/screenshots/en/05-tool-dark.png" alt="Conversion tool — dark theme" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/en/07-text-editor-format-light.png" alt="Route B text editor with format reference" /></td>
    <td><img src="docs/screenshots/en/08-ocr-settings-light.png" alt="OMR settings panel" /></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/en/11-playback-light.png" alt="Playback in progress — the sounding note is highlighted in red while the progress bar, clock and speed slider track the performance" /></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/en/12-full-score-light.png" alt="Full score of seven parts in jianpu during playback, the sounding notes in red" /></td>
  </tr>
</table>

<p align="center"><em>Playback, for one part and for the full score: the sounding notes turn red, with a seekable progress bar and a practice speed you set in BPM (30–240).</em></p>

---

## Motivation

Musicians in Chinese orchestras — especially melody instrument players such as 笛子、二胡、高胡 — primarily read Jianpu (简谱).

However, most sheet music available online is distributed in Western staff notation.

Manual transnotation:

- is slow
- introduces mistakes
- interrupts rehearsal workflow

As a flute player in a Chinese orchestra, I built this tool to automate that conversion so musicians can spend less time copying notes and more time playing.

---

## Features

| Feature | Details |
|---|---|
| **MusicXML, MIDI & ABC Support** | Accepts `.xml`, `.musicxml`, `.mxl`, `.mid`, `.midi`, `.abc` |
| **Auto Melody Detection** | Scores multi-part files (MusicXML parts, or the tracks of a MIDI file) by instrument name keywords, note density, and average pitch. Recognises winds (笛, 箫, 唢呐, 笙, 管子), bowed strings (二胡, 高胡, 中胡, 板胡, 京胡) and plucked strings (琵琶, 柳琴, 古筝, 三弦), and deprioritises typical accompaniment parts (大阮, 中阮, 扬琴, 革胡, 低音, 打击). **Playing one of the deprioritised parts?** Pick it once from the part selector and the app remembers your instrument — every later score defaults to your part instead of the melody |
| **Accurate Music Theory** | Handles key signatures, mid-piece key changes, accidentals, flat/sharp contexts, ties across measures, dotted notes, and all standard rhythmic durations |
| **Authentic Jianpu Output** | Renders proper 增时线 (extension dashes, one beat each), 减时线 (beaming underlines with beat-boundary grouping), and octave dots above/below numbers; a held note that is not a whole number of beats is drawn the jianpu way, the digit again under a tie arc |
| **Tempo & Dynamic Markings** | Reads the tempo and tempo changes inside the piece from MusicXML, MIDI and ABC, shows them (`♩=120`) and plays them; renders fixed dynamics (`p`, `f`, `mf`, `ff`, `sfz`, etc.) and hairpin dynamics (cresc/dim) |
| **Repeat & Direction Markings** | Renders `\|:` and `:\|` repeat barlines; extracts and displays D.C., D.S., Fine and To Coda, and draws Segno and Coda as signs at the start of their bar; playback jumps to the Coda after D.S. / D.C. and plays every ending of a volta, a third ending included |
| **Slurs & Chord Stacks** | Curved slur lines above connected notes; double-stop chord notes stacked under the melody |
| **Articulations & Grace Notes** | Renders accent, staccato, tenuto, marcato, fermata, and grace notes (倚音) above the corresponding number |
| **笛子 Ornaments** | 颤音 (`1[tr]`), 叠音, 打音, 波音, 花舌, slides, 历音, 剁音, 赠音, 飞指, T / K / TK tonguing, harmonics and breath marks: type them in the text editor, tick them in the note popup, or import the standard ones from MusicXML. Playback sounds **颤音, 叠音, 打音 and 波音** only; all the others are drawn but not sounded |
| **Transposition** | Dropdown selector transposes the score to any target key — essential for 笛子 players switching instrument lengths |
| **Measures per Line** | Four measures per line by default, the way Chinese orchestra parts are printed (or 2 / 3 / 5 / 6, or auto-wrap by width). Lines are stretched edge to edge so barlines line up; on a narrow screen a line holds fewer measures instead of shrinking the score. Your choice is remembered |
| **中 / EN** | The `EN` / `中` button at the top switches the whole interface, error messages and format guide included; the choice is remembered. The score, part names and text format stay as they are |
| **Click-to-Edit (Route A)** | Click any number in the rendered score, a beat of a silent bar included, to open a popup and change pitch, duration, accidental, octave or 笛子 ornaments; re-renders instantly. In the full score the popup names the instrument, and only that part changes |
| **Text Editor (Route B)** | Toolbar `≡` button opens a dedicated full-screen editor with a 番茄简谱-aligned text format, live preview underneath, and bidirectional cursor sync between text and rendered notes. Opening a score and pressing **Save** keeps its notes, lengths and playback: mid-piece key changes (`1=D`), Coda / To Coda (`&coda` `&tocoda`), notes longer than a whole note and short ties (`( 5/ \| 5/ )`) all round-trip |
| **PDF Input + Page Picker** | Drop a multi-page PDF into the **Read a picture** drop zone — page thumbnails appear; click a page, then box-select the part you want or use the whole page for OMR |
| **Box-Select Crop** | On a 总谱 (full score) page or photo, drag a box around one instrument's row (e.g. 笛子) and send just that strip to OMR — crop images too via the **Select area** button; iterate row by row into the editable result box |
| **Playback** | Hear the converted score: repeats and voltas are expanded like a real performance, the sounding note is highlighted as it plays, and you get pause/resume, a draggable progress bar, click-a-note-to-start-there, and a practice speed you set in BPM (30–240) for checking dense passages. Percussion `X` notes play as a short drum hit, a little quieter than the melody |
| **OMR (Optical Music Recognition) — Jianpu** | Upload a Jianpu image (`.jpg`, `.png`, `.webp`, `.pdf`) — AI transcribes it straight into the Route B text format; the result is editable and renders as a real score with one click (Beta) |
| **OMR — Staff to Jianpu** | Upload a Western staff notation image — AI converts it to editable, renderable Jianpu text (Beta) |
| **BYOK Multi-Provider OMR** | Default OMR runs Gemini 3.6 Flash via a Cloudflare Worker proxy (key stays on the Worker, never in the JS bundle). Power users can paste their own key for Gemini, Claude, OpenAI, Groq, or any OpenAI-compatible endpoint — keys live in browser `localStorage` only |
| **SVG Score Rendering** | Output is a fully scalable SVG with correct measure layout, barlines, line wrapping, and multi-measure rest brackets |
| **Full Score (总谱)** | For multi-part MusicXML / MIDI files, switch between **One part** and **Full score** in the sidebar: tick the parts you want, ordered by instrument family (winds, plucked, percussion, bowed, voices, others) with brackets on multi-part families and beat-aligned columns across every row; supports ensemble playback, full-score text editing (`[笛子]` sections with live aligned preview and bidirectional cursor sync), transposition, measures per line, and dark mode |
| **Multiple Export Formats** | A4 `.PDF` ready to print, for one part or the full score; `.PNG` and `.JPEG` via Canvas renderer; a long full score splits between whole systems into A4 pages ready to print (12 mm margins, page numbers) and downloads as a `.zip` (`<title>_1.png`, …) |
| **Try with Sample File** | One-click demo with a built-in sample score — no file upload needed to try the tool |
| **Two Themes** | A warm light theme and a dark theme; the SVG output re-renders on theme switch |
| **Mobile Responsive** | Sidebar collapses to a compact top panel on small screens |

---

## Tech Stack

![React](https://img.shields.io/badge/React-18-61DAFB?style=flat&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat&logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-v4-06B6D4?style=flat&logo=tailwindcss&logoColor=white)

| Library | Purpose |
|---|---|
| [React 18](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/) | UI framework + static types |
| [Vite 6](https://vitejs.dev/) | Dev server + build tooling |
| [Tailwind CSS v4](https://tailwindcss.com/) | Utility-first styling |
| [Zustand](https://zustand-demo.pmnd.rs/) | Lightweight global state |
| [@tonejs/midi](https://github.com/Tonejs/Midi) | MIDI file parsing |
| [Tone.js](https://tonejs.github.io/) | Playback engine — lazy-loaded, only downloaded when you press play |
| [JSZip](https://stuk.github.io/jszip/) | `.mxl` compressed file extraction and multi-page full-score `.zip` export |
| [pdfjs-dist](https://github.com/mozilla/pdf.js/) | Render PDF pages to image for OMR (lazy-loaded) |
| [Google Gemini](https://ai.google.dev/) | Vision AI for OMR (default, via Worker proxy) |
| [Anthropic Claude](https://www.anthropic.com/) · [OpenAI](https://openai.com/) · [Groq](https://groq.com/) | Optional BYOK vision providers |
| [Cloudflare Workers](https://workers.cloudflare.com/) | Optional API-key proxy (free tier) |
| GitHub Pages | Hosting |

File parsing, rendering, transposition, and export run **entirely client-side**. OMR is the only network call — it goes either to a Cloudflare Worker proxy (default, key kept off the bundle) or directly to your chosen provider (BYOK).

---

## Project Structure

```
Music-Score-Converter/
├── docs/
│   ├── JIANPU_FORMAT.md          — Route B text editor format spec
│   └── screenshots/              — README screenshots (Chinese; English in `en/`)
├── scripts/
│   ├── test-*.ts                 — Unit tests (run by `npm run test`)
│   └── screenshots.mjs           — README screenshot capture (Playwright)
├── tests/                        — Sample scores used for manual verification
├── worker/                       — Optional Cloudflare Worker (OMR proxy)
│   ├── src/index.ts              — OpenAI-shape → Gemini translator
│   ├── wrangler.toml
│   └── README.md                 — Worker deploy guide
├── src/
│   ├── components/
│   │   ├── EditNotePopup.tsx     — Route A click-to-edit popup
│   │   ├── EditTextOverlay.tsx   — Route B full-screen text editor
│   │   ├── ExportButtons.tsx     — PDF / PNG / JPEG export (single image or paged `.zip`)
│   │   ├── FileUpload.tsx        — Drag & drop / file picker
│   │   ├── FullScorePanel.tsx    — Full-score part selector grouped by instrument family
│   │   ├── ImageCropper.tsx      — Box-select crop (PDF page / image → cropped PNG)
│   │   ├── LandingPage.tsx       — Pre-conversion welcome screen
│   │   ├── LangToggle.tsx        — The 中 / EN button
│   │   ├── OcrSection.tsx        — OMR panel
│   │   ├── OcrSettings.tsx       — BYOK provider / model / API key modal
│   │   ├── MeasuresPerLineSelect.tsx — Measures-per-line selector
│   │   ├── PartSelector.tsx      — Part selector (MusicXML parts, MIDI tracks)
│   │   ├── PdfPagePicker.tsx     — PDF thumbnail grid for picking a page
│   │   ├── PlaybackBar.tsx       — Transport strip (play/pause/stop, seek, speed)
│   │   ├── ScoreOutput.tsx       — Rendered SVG container
│   │   ├── Sidebar.tsx           — Upload + options + export sidebar
│   │   ├── SpeedControl.tsx      — Practice speed in BPM
│   │   ├── Toolbar.tsx           — Top toolbar with editor entry points
│   │   └── TransposeSelect.tsx   — Key transposition dropdown
│   ├── hooks/
│   │   ├── useBackdropClose.ts   — Closes a dialog on a click beside it, not on a drag
│   │   ├── useFileHandler.ts     — File parsing + render orchestration
│   │   ├── useOcr.ts             — OMR runner (delegates to vision adapter)
│   │   ├── usePlayback.ts        — Playback orchestration + highlight/progress loop
│   │   └── useT.ts               — The interface text in the language chosen
│   ├── lib/
│   │   ├── abcParser.ts          — ABC notation parser
│   │   ├── cropTools.ts          — Display → source pixel mapping for the cropper
│   │   ├── directions.ts         — Fine / D.C. / D.S. / Segno / Coda from a direction's text
│   │   ├── duration.ts           — How many beats a note lasts
│   │   ├── editor.ts             — Route B text serialize / parse + position tracking
│   │   ├── exportPages.ts        — A4 page breaks, filename sanitizing and SVG slicing for full-score export
│   │   ├── fullScore.ts          — Full-score data model (family order, shared marks, concert keys)
│   │   ├── fullScoreEdit.ts      — Click-to-edit in the full score
│   │   ├── fullScoreSvg.ts       — Full-score SVG assembler (names, brackets, systems)
│   │   ├── fullScoreText.ts      — Full-score Route B text serialize / parse, bar validation and cursor mapping
│   │   ├── i18n.ts               — 中 / EN: the English for every Chinese string
│   │   ├── langPrefs.ts          — Remembered interface language
│   │   ├── meter.ts              — Time signatures
│   │   ├── parser.ts             — MusicXML parser + pitch conversion + transposition
│   │   ├── layoutPrefs.ts        — Measures-per-line options + remembered choice
│   │   ├── ornaments.ts          — The 笛子 ornaments: text spellings, order, names, which notes take which
│   │   ├── partMatch.ts          — Remembers which part is yours across scores
│   │   ├── pdfTools.ts           — Lazy-loaded pdfjs wrapper
│   │   ├── pdfWriter.ts          — Writes the exported PDF
│   │   ├── printLayout.ts        — A4 layout for the PDF
│   │   ├── playback.ts           — Pure scheduler: repeat/volta expansion → timed events
│   │   ├── scoreFile.ts          — File → score: kinds, parts, friendly errors
│   │   ├── scoreGrid.ts          — Shared horizontal beat grid for full-score alignment
│   │   ├── slurs.ts              — Pairs slur and tie ends
│   │   ├── textHeader.ts         — Route B header lines
│   │   ├── tonePlayer.ts         — Lazy Tone.js audio layer (only file importing tone)
│   │   ├── renderer.ts           — SVG layout engine
│   │   ├── downloader.ts         — PDF / PNG / JPEG export (single image or multi-page `.zip`)
│   │   ├── utils.ts              — Shared helpers
│   │   └── vision/               — Provider-agnostic OMR adapters
│   │       ├── adapters/
│   │       │   ├── gemini.ts     — Google Gemini direct
│   │       │   ├── anthropic.ts  — Claude with browser-direct header
│   │       │   ├── openai.ts     — OpenAI (GPT-6 family)
│   │       │   ├── groq.ts       — Groq (Qwen vision; dev fallback)
│   │       │   ├── custom.ts     — Any OpenAI-compatible endpoint
│   │       │   ├── worker.ts     — The built-in default channel
│   │       │   └── openaiCompat.ts — Shared chat-completions helper
│   │       ├── types.ts          — VisionAdapter interface + provider config
│   │       ├── prompts.ts        — System / user prompts (shared across providers)
│   │       ├── utils.ts          — base64, error unwrap
│   │       └── index.ts          — Adapter factory + localStorage persistence
│   ├── store/
│   │   └── scoreStore.ts         — Zustand global state
│   ├── types/
│   │   └── score.ts              — Note / measure / chord type definitions
│   ├── App.tsx                   — Two-layer landing/tool entry
│   └── main.tsx
├── .github/workflows/deploy.yml  — GitHub Pages auto-deploy (reads VITE_OCR_WORKER_URL)
├── index.html
├── package.json
└── vite.config.ts
```

---

## How It Works

### 1. File Parsing

- **MusicXML / MXL** — The `.mxl` container is decompressed via JSZip, reading `META-INF/container.xml` to locate the root XML file. The XML is then parsed with the browser's native `DOMParser` to extract key signature (`<fifths>`), time signature (`<beats>`, `<beat-type>`), tempo (`<per-minute>`), dynamics (`<dynamics>`), hairpins (`<wedge>`), repeat barlines, slurs, direction markings, and all `<note>` elements per measure.
- **MIDI** — Parsed via `@tonejs/midi`. Key signature and tempo are read from the header. Every pitched, non-empty track is a part, named by its track name (else its instrument): the default is your remembered part, else the melody by the same scoring as MusicXML, and the part selector switches tracks without reading the file again. Simultaneous notes (chords) are deduplicated by keeping the highest pitch. Notes are mapped to measures using tick position and PPQ.
- **ABC** — Custom ABC notation parser handles header fields (`K:`, `M:`, `Q:`, `T:`), accidentals (`^`, `_`, `=`), octave markers (`'`, `,`), and standard durations.

### 2. Pitch Conversion

Each note undergoes a three-step conversion:
1. **Diatonic degree** — The note's step (C, D, E...) is compared against the tonic step to find its scale degree (1–7)
2. **Octave shift** — Calculated as `Math.round((noteSemi - (tonicSemi + scaleDegrees[degree])) / 12)` to determine how many octaves above or below the tonic register the note sits
3. **Accidental** — The intended semitone at the calculated octave is compared to the actual semitone; any mismatch produces a `#` or `b` prefix

Mid-piece key changes are handled by re-reading `<fifths>` inside each measure's `<attributes>` block and updating the tonic on the fly.

### 3. Editing

Two parallel editing routes:

- **Route A — Click-to-edit popup**: Each rendered number carries `data-m` / `data-n` attributes pointing back to its measure/note index. Clicking opens a popup with degree, duration, accidental, octave and ornament controls; confirming patches the note object and re-renders the SVG.
- **Route B — Text editor**: The score is serialized into a compact text format (see [`docs/JIANPU_FORMAT.md`](docs/JIANPU_FORMAT.md)). The editor offers a live preview (180ms debounce), a togglable format reference drawer, and **bidirectional cursor sync** — caret movement in the text highlights the matching note in the preview, and clicking a note in the preview jumps the caret onto its token.

The text format is aligned with the 番茄简谱 convention so users familiar with that ecosystem can paste scripts directly:
- `1/` eighth, `1//` sixteenth, `1.` dotted quarter, `1-` half, `1---` whole
- `&mf` `<` `>` `!` for dynamics and hairpins
- `|:` `:|` `||&fine` `||&dc` for repeats and directions, `||` for a double barline, a blank line to start a new line on the page
- `-.` `-/` `-//` hold the note before for 1½, ½, ¼ beat without striking it again (`-` is one beat)
- `♩=96` a new tempo and `1=D` a new key, at the start of a bar
- `(1 2 3)` slurs, `1[>]` `1[.]` articulations, `1[2]` grace notes
- `1[tr]` `1[又]` `1[打]` `1[~]` and the other 笛子 ornaments, several on one note if needed (`1[2][tr][>]`)
- `[N]` multi-measure rest compression
- `{1}` `{2}` volta / 跳房子 endings, `~3` triplets (and other tuplets; `~3:2` for a group of 2 notes), `@3/4` mid-piece time signature changes, `X` unpitched percussion

### 4. SVG Rendering

A custom layout engine in `renderer.ts` iterates over note objects and:
- Pre-calculates each measure's pixel width based on note durations
- Lays out a fixed number of measures per line (default 4), stretching each line to the full width so barlines align, and starting a new line early when the next measure won't fit; in auto mode it simply wraps when a measure would exceed `maxWidth` (derived from container width)
- Draws barlines, measure numbers, octave dots, beaming underlines grouped by beat boundary, and extension dashes for held notes
- Collapses runs of 2+ consecutive whole-measure rests into a numbered bracket block
- Renders repeat signs, D.C./D.S. direction text, tempo, dynamic markings, hairpins, slur arcs, articulations (accent / staccato / tenuto / marcato / fermata), grace notes, 笛子 ornaments, volta brackets, tuplet brackets (duration-corrected beaming), and mid-piece time signature changes

### 5. Export

| Format | Method |
|---|---|
| `.PDF` | The score is laid out again for A4 (always black on white) and saved as one PDF, one 300 dpi picture per page; no line is ever split |
| `.PNG` / `.JPEG` | SVG serialized → Blob URL → drawn onto a 2× Canvas via `document.fonts.ready` to ensure font loading before rasterization. In full-score mode, scores longer than one A4 page are split cleanly between whole systems, rendered page by page at 2×, and packed into `<title>.zip` (`<title>_1.png` / `.jpg`, …) with JSZip |

---

## Getting Started

**Option A — Live Demo**
Visit **[huichiy.github.io/Music-Score-Converter](https://huichiy.github.io/Music-Score-Converter/)**

**Option B — Run Locally**

```bash
git clone https://github.com/huichiy/Music-Score-Converter.git
cd Music-Score-Converter
npm install
npm run dev
```

Then visit the URL Vite prints (defaults to `http://localhost:5173`).

To produce a production build:

```bash
npm run build       # type-check + bundle into dist/
npm run preview     # serve the built bundle locally
```

To run the tests:

```bash
npm run test
```

### Forking & deploying your own copy

OMR will work in BYOK mode out of the box — users paste their own API key under **Read a picture → ⚙ Model**. If you want OMR to "just work" without users configuring anything, deploy the included Cloudflare Worker (see [`worker/README.md`](worker/README.md)) and set:

```bash
# Build-time secret (GitHub Actions reads this from repo Settings → Secrets)
VITE_OCR_WORKER_URL=https://your-worker.your-name.workers.dev
```

Without `VITE_OCR_WORKER_URL`, choosing the "Default" provider shows a message asking for a key in the recognition settings, so OMR is BYOK-only.

---

## Known Limitations

| Limitation | Reason |
|---|---|
| **Single melody line only** | Chord voices and harmony notes are intentionally folded into stacked chord notes; full multi-voice rendering is not yet supported |
| **MIDI triplets approximate** | MIDI has no semantic triplet encoding; durations are snapped to nearest binary value |
| **MIDI key detection** | Relies on the key signature event in the MIDI header; files exported without this metadata default to C major |
| **Only four ornaments sound** | 颤音, 叠音, 打音 and 波音 are played; 花舌, slides, 历音 and the rest are drawn only. MusicXML import reads the standard ornament marks (see `docs/JIANPU_FORMAT.md`); marks other software invented have to be added by hand |
| **Text editor keeps the notes, not every printed word** | Pressing **Save** changes no pitch, length or playback order, but free-text directions (rit.) are dropped, and "D.S. al Coda" prints as "D.S." — see `docs/JIANPU_FORMAT.md` |

---

## Roadmap

- [x] Mid-piece key change detection and re-mapping
- [x] Repeat signs and D.C. / D.S. markings (段落反复记号)
- [x] Tempo (速度) and dynamic markings (力度记号) in output
- [x] Hairpin dynamics (crescendo / decrescendo)
- [x] Slur curves (连音线) above connected notes
- [x] Chord stacking (double stops)
- [x] Articulations (accent, staccato, tenuto, marcato, fermata)
- [x] Grace notes (倚音)
- [x] Mobile-optimised layout and touch interactions
- [x] Transposition (转调) — dropdown selector
- [x] ABC Notation (.abc) input support
- [x] OMR — Jianpu / staff-notation image transcription (Beta)
- [x] Route A click-to-edit popup editor
- [x] Route B text editor — 番茄简谱-aligned syntax, live preview, bidirectional cursor sync, mobile responsive
- [x] Landing page / tool layer separation
- [x] PDF input + page picker (lazy-loaded pdfjs)
- [x] BYOK multi-provider OMR — Gemini / Claude / OpenAI / Groq / custom OpenAI-compatible
- [x] Cloudflare Worker proxy — default OMR uses Gemini Flash with key off the bundle
- [x] Volta / 跳房子 (`{1}` `{2}`), tuplets (`~3`), and mid-piece time signature changes (`@3/4`) in the text editor
- [x] MusicXML import of articulations, fermata, grace notes (倚音), and tuplets (`<time-modification>`)
- [x] Route C: OMR output is Route B text — normalized, hand-editable, and rendered as a real score in one click
- [x] Box-select crop — extract one instrument's row from a 总谱 PDF/image before OMR
- [x] MusicXML volta (跳房子) import via `<ending>`
- [x] Playback (Tone.js) — repeat expansion, follow highlight, seek, speed control
- [x] Measures-per-line setting (default 4, lines justified) and an export hint on the upload area — from orchestra pilot feedback
- [x] Percussion `X` notes sound in playback — one drum hit for every instrument, quieter than the melody
- [x] Score fidelity — the text editor keeps mid-piece key changes (`1=D`), Coda / To Coda (`&coda` `&tocoda`), notes longer than a whole note and short ties; To Coda and third endings play; short ties drawn as digit + arc; MIDI tracks selectable as parts
- [x] Held notes stay one note after a save, across barlines and inside tuplets too; direction tags (`&segno`, `&ds` …) anywhere in a bar, several on one bar too (`||&tocoda&ds`); Segno / Coda drawn as signs
- [x] 笛子 ornaments — typed, edited, drawn and imported from MusicXML; 颤音 / 叠音 / 打音 / 波音 sound in playback
- [x] Text editor: a blank line starts a new line on the page, `||` draws a double barline, `-.` `-/` hold a note for any length
- [x] Full score (总谱) — beat-aligned multi-part score view with family brackets, ensemble playback, full-score text editor (`[part]` sections), and multi-page A4 `.zip` export (PNG / JPEG)
- [x] A4 PDF export, a sidebar you can hide, and tempo changes inside a piece
- [x] Click-to-edit in the full score and on the beats of silent bars, and a practice speed in BPM
- [x] The interface in Chinese or English
- [ ] Multi-voice rendering — duet parts side by side

---

## 中文说明

**[🎼 在线体验](https://huichiy.github.io/Music-Score-Converter/)**

<table>
  <tr>
    <td><img src="docs/screenshots/01-landing-light.png" alt="首页 — 浅色主题" /></td>
    <td><img src="docs/screenshots/02-landing-dark.png" alt="首页 — 深色主题" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/04-tool-light.png" alt="转换工具 — 浅色主题" /></td>
    <td><img src="docs/screenshots/05-tool-dark.png" alt="转换工具 — 深色主题" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/07-text-editor-format-light.png" alt="Route B 文本编辑器（含格式说明）" /></td>
    <td><img src="docs/screenshots/08-ocr-settings-light.png" alt="识别设置面板" /></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/11-playback-light.png" alt="播放中：正在响的音标成红色，上面有进度条、时间和速度" /></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/12-full-score-light.png" alt="总谱播放中：七个声部的简谱，正在响的音标成红色" /></td>
  </tr>
</table>

---

### 项目动机

华乐团的乐手——尤其是笛子、二胡、高胡等旋律乐器演奏者——主要使用简谱。

然而，网上大多数乐谱都是以西洋五线谱形式发布的。

手动转谱：

- 耗时
- 容易出错
- 打断排练流程

作为一名华乐团的笛子演奏者，我开发了这个工具来自动转换乐谱，让乐手们可以减少抄谱的时间，把更多的时间投入到演奏中。

---

### 功能列表

| 功能 | 说明 |
|---|---|
| **支持 MusicXML、MIDI 与 ABC** | 接受 `.xml`、`.musicxml`、`.mxl`、`.mid`、`.midi`、`.abc` |
| **智能旋律识别** | 多声部文件（MusicXML 的声部，或 MIDI 的音轨）综合乐器名称关键词、音符密度与平均音高自动评分选择主旋律声部。认得吹管（笛、箫、唢呐、笙、管子）、拉弦（二胡、高胡、中胡、板胡、京胡）与弹拨（琵琶、柳琴、古筝、三弦）；大阮、中阮、扬琴、革胡、低音、打击等通常作伴奏的声部会降权。**你就是拉这些声部的？** 用声部选择器选一次，之后会记住你的乐器——以后每份总谱都默认给你自己的声部，不用再选 |
| **精准乐理解析** | 处理调号、中途变调、临时升降号、跨小节延音线、附点音符及所有标准时值 |
| **标准简谱输出** | 输出包含增时线（每个一拍）、按拍分组的减时线与高低八度点；不是整拍的延音按简谱写法画成「数字再写一次 + 延音线」 |
| **速度与力度** | 读取速度和曲子中途的变速（`♩=120`），谱上会写出来，播放也跟着变；渲染固定力度（`p` `f` `mf` `ff` `sfz` 等）与渐强渐弱 hairpin |
| **反复与指示** | 渲染 `\|:` `:\|` 反复纵线；显示 D.C.、D.S.、Fine、To Coda，Segno 和 Coda 画成符号、放在小节开头；播放时 D.S. / D.C. 之后会跳到 Coda，跳房子的每一房（包括第三房）都会按顺序播放 |
| **连线与和弦** | 连音线弧形；双音/和弦垂直堆叠在主旋律下方 |
| **表情记号与倚音** | 重音、staccato、tenuto、marcato、fermata、倚音 |
| **笛子装饰音** | 颤音（`1[tr]`）、叠音、打音、波音、花舌、滑音、历音、剁音、赠音、飞指、吐音 T / K / TK、泛音、换气：可以在文本编辑器里写、在音符弹窗里点选，MusicXML 里的标准记号也能导入。播放时只有**颤音、叠音、打音、波音**会出声，其余只画不响 |
| **转调** | 下拉菜单一键转到目标调——笛子换调必备 |
| **每行小节数** | 默认每行 4 小节，跟华乐团分谱的排法一样（也可选 2 / 3 / 5 / 6，或「自动」按宽度换行）。每行左右撑满、小节线对齐；屏幕太窄时自动少放几个小节，不会把谱缩小。会记住你的选择 |
| **中英文界面** | 右上角（工具里在左边栏顶部）的 `EN` / `中` 按钮切换整个界面，错误提示和格式说明也一起换，会记住你的选择。乐谱、声部名和文本格式不变 |
| **点击编辑（Route A）** | 点击渲染谱面上任何数字（整小节休止的每一拍也可以），弹出 popup 改音高 / 时值 / 升降号 / 八度 / 笛子装饰音；总谱里也可以点，弹窗会写是哪个乐器，只改那个声部 |
| **文本编辑器（Route B）** | 工具栏 `≡` 按钮打开全屏编辑器：上下分栏，文本在上，实时预览在下，光标双向同步；格式说明可侧滑抽屉显示。文本格式对齐番茄简谱约定。打开文本编辑器直接按「保存并渲染」，音符、时值和播放都不变：中途变调（`1=D`）、Coda / To Coda（`&coda` `&tocoda`）、比全音符长的音、短延音（`( 5/ \| 5/ )`）都能保留 |
| **PDF 输入 + 页面选择器** | 把多页 PDF 拖进「图片识别」区，弹出页面缩略图网格，点任一页后框选要的部分，或整页送识别 |
| **框选裁剪** | 在总谱的 PDF 页或照片上，用框框住一个乐器那一行（例如笛子），只把那一行送去识别；图片也可以用「框选区域」。可以一行一行来，结果会接在后面 |
| **播放** | 按反复和跳房子完整展开来播放，正在响的音会标成红色；可以暂停、拖进度条、点一个音从那里开始，练习速度可以直接设成 BPM（30–240）。打击乐 `X` 会响短短一声鼓，比旋律轻一点 |
| **OMR（乐谱图片识别）— 简谱** | 上传简谱图片（JPG / PNG / PDF），AI 直接转录成 Route B 文本格式——识别结果可手改，一键渲染成真谱（Beta）|
| **OMR（乐谱图片识别）— 五线谱转简谱** | 上传五线谱图片，AI 转换成可编辑、可渲染的简谱文本（Beta）|
| **BYOK 多模型 OMR** | 默认走 Cloudflare Worker 代理 Gemini 3.6 Flash（key 在 Worker 里，不进 bundle）。进阶用户可在「识别设置」里粘自己的 key，切换 Gemini / Claude / OpenAI / Groq / 任意 OpenAI 兼容端点。Key 只存浏览器 localStorage |
| **SVG 乐谱渲染** | 输出可缩放 SVG，自动换行、多小节休止括号 |
| **总谱（多声部）** | 多声部 MusicXML / MIDI 文件可在侧边栏切换「单声部 / 总谱」：勾选要看的声部，按吹管 / 弹拨 / 打击 / 拉弦 / 人声 / 其他排好、同族两件及以上自动加括弧、同拍音符上下对齐；支持合奏播放、总谱文本编辑（`[笛子]` 分声部、实时预览与光标双向同步）、转调、每行小节数和深色主题 |
| **多格式导出** | A4 `.PDF`（单声部、总谱都可以，直接打印）；`.PNG` 与 `.JPEG`（Canvas 渲染）；超过一页 A4 的总谱会自动在整行之间分页（四边留 12 mm、页脚有页码，可以直接打印），打包成 `<曲名>.zip`（含 `<曲名>_1.png` / `.jpg` 等） |
| **内置示例试用** | 一键加载示例乐谱 |
| **双色主题** | 浅色与深色主题，切换时 SVG 实时重新渲染 |
| **移动端适配** | 小屏自动折叠侧边栏 |

---

### 技术栈

![React](https://img.shields.io/badge/React-18-61DAFB?style=flat&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat&logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-v4-06B6D4?style=flat&logo=tailwindcss&logoColor=white)

| 库 | 用途 |
|---|---|
| React 18 + TypeScript | UI 框架 + 静态类型 |
| Vite 6 | 开发服务器与打包 |
| Tailwind CSS v4 | 原子化样式 |
| Zustand | 轻量全局状态 |
| @tonejs/midi | MIDI 解析 |
| JSZip | `.mxl` 解压与多页总谱 `.zip` 打包导出 |
| pdfjs-dist | PDF 页面渲染为图片（懒加载）|
| **Tone.js** | 播放引擎（懒加载，仅点播放时下载） |
| Google Gemini | 视觉 OMR（默认，经 Worker 代理）|
| Claude / OpenAI / Groq | BYOK 备选视觉模型 |
| Cloudflare Workers | 可选的 API key 代理（免费层）|
| GitHub Pages | 部署 |

文件解析、渲染、转调、导出**全部在浏览器端完成**。唯一会触发网络请求的是 OMR——默认走 Cloudflare Worker 代理（key 在 Worker 里），或者直接调用你 BYOK 的提供商。

---

### 工作原理

#### 1. 文件解析
- **MusicXML / MXL** — JSZip 解压 `.mxl`，`DOMParser` 提取调号、变调、拍号、速度、力度、hairpin、反复、连线、指示标记、音符
- **MIDI** — `@tonejs/midi` 读取，每条有音符的音轨都是一个声部（用音轨名，没有就用乐器名）；默认选你记住的声部，否则按和 MusicXML 一样的评分选旋律；声部选择器可以切换音轨，不用重新读文件。同时音保留最高音
- **ABC** — 自研 parser 处理头部字段、升降号、八度标记、时值

#### 2. 音高转换
三步：音级（1–7）→ 八度位移 → 临时升降号。中途变调实时跟随 `<fifths>` 更新。

#### 3. 编辑
- **Route A**：点击 SVG 数字 → 弹出 popup 改属性（含装饰音）→ 即时重渲染
- **Route B**：序列化为 [简谱文本格式](docs/JIANPU_FORMAT.md) → 上下分栏编辑器：文本上、实时预览下、180ms 防抖。**光标双向同步**——文本光标移到音符 token 时预览对应数字高亮；点击预览数字时文本光标跳到对应 token

文本格式参考番茄简谱约定，方便熟悉番茄的用户直接粘贴：
- `1/` 八分、`1//` 十六分、`1.` 附点四分、`1-` 二分、`1---` 全音符
- `&mf` 力度、`<` `>` `!` 渐强渐弱
- `|:` `:|` `||&fine` `||&dc` 反复与段落，`||` 双线，空一行 = 谱面换行
- `-.` `-/` `-//` 前面的音再按住一拍半、半拍、四分之一拍，不再吹一次（`-` 是一拍）
- `♩=96` 变速、`1=D` 变调，写在小节开头
- `(1 2 3)` 连线、`1[>]` `1[.]` 表情、`1[2]` 倚音
- `1[tr]` `1[又]` `1[打]` `1[~]` 等笛子装饰音，一个音可以叠加几个（`1[2][tr][>]`）
- `[N]` 多小节休止压缩
- `{1}` `{2}` 跳房子、`~3` 三连音（及其他连音；`~3:2` 表示这一组只有 2 个音）、`@3/4` 中途变拍号、`X` 无固定音高的打击乐

#### 4. SVG 渲染
自定义排版引擎：预计算小节宽度 → 自动换行 → 绘制纵线、小节编号、八度点、减时线、增时线、连续休止合并括号、反复符号、指示文字、力度、hairpin、连音弧、表情、倚音、笛子装饰音、跳房子括号、连音括号（时值修正）、中途变拍号

#### 5. 导出
PDF：按 A4 重新排版（永远白底黑字），每页 300 dpi 图片，不会把一行谱切开。PNG / JPEG：SVG 序列化为 Blob → 等 `document.fonts.ready` → 绘制到 2× Canvas → PNG / JPEG。总谱模式超过一页 A4 比例时，按整行在行距中间分页、逐页 2× 渲染并用 JSZip 打包为 `<曲名>.zip`（不裁断任何一行、连线或记号）

---

### 本地运行

```bash
git clone https://github.com/huichiy/Music-Score-Converter.git
cd Music-Score-Converter
npm install
npm run dev
```

打开 Vite 提示的 URL（默认 `http://localhost:5173`）。

生产构建：

```bash
npm run build       # 类型检查 + 打包到 dist/
npm run preview     # 本地预览生产 bundle
```

跑全部测试：

```bash
npm run test
```

### Fork 后部署到自己的域名

OMR 默认就支持 BYOK——用户在「识别设置」里填自己的 key 即可。如果你想让 OMR **不需要用户配置**就能用，可以部署仓库里附带的 Cloudflare Worker（见 [`worker/README.md`](worker/README.md)）然后配 build secret：

```bash
# 在 GitHub repo Settings → Secrets and variables → Actions 里加
VITE_OCR_WORKER_URL=https://你的-worker.你的名字.workers.dev
```

没设的话，选「默认」会提示去「识别设置」填 key，只能走 BYOK 路径。

---

### 已知限制

| 限制 | 原因 |
|---|---|
| **单旋律线** | 和弦折叠为垂直堆叠，完整多声部尚未支持 |
| **MIDI 三连音近似** | MIDI 无三连音语义，时值对齐至最近二进制 |
| **MIDI 调号依赖文件头** | 无调号元数据时默认 C 大调 |
| **装饰音只有四种会出声** | 颤音、叠音、打音、波音会播放；花舌、滑音、历音等只画不响。MusicXML 导入只读标准记号（见 `docs/JIANPU_FORMAT.md`），其他软件自创的记号要手动加 |
| **文本编辑器只保证音符不变** | 按「保存并渲染」不会改音高、时值和播放顺序，但自由方向文字（rit.）会丢，「D.S. al Coda」会印成「D.S.」——详见 `docs/JIANPU_FORMAT.md` |

---

### 路线图

- [x] 中途变调检测与重新映射
- [x] 段落反复记号（D.C. / D.S.）
- [x] 速度与力度标记输出
- [x] 渐强渐弱 hairpin
- [x] 连音线
- [x] 和弦堆叠（双音）
- [x] 表情记号（accent / staccato / tenuto / marcato / fermata）
- [x] 倚音（grace note）
- [x] 移动端布局优化
- [x] 转调
- [x] ABC Notation 输入
- [x] OMR（乐谱图片识别）— 简谱 / 五线谱图片转录（Beta）
- [x] Route A 点击式编辑器
- [x] Route B 文本编辑器 — 番茄式语法、实时预览、光标双向同步、移动端响应式
- [x] Landing / 工具两层分离
- [x] PDF 输入 + 页面选择器（pdfjs 懒加载）
- [x] BYOK 多模型 OMR — Gemini / Claude / OpenAI / Groq / Custom
- [x] Cloudflare Worker 代理 — 默认走 Gemini Flash，key 不进 bundle
- [x] 跳房子 `{1}` `{2}`、连音 `~3`、中途变拍号 `@3/4`（文本编辑器）
- [x] MusicXML 导入表情记号、fermata、倚音、连音（`<time-modification>`）、跳房子（`<ending>`）
- [x] 总谱框选裁剪 — 在 PDF 页/照片上框一行声部（如笛子）单独送识别
- [x] 播放（Tone.js）— 按反复完整展开、跟随高亮、暂停/进度条/点音起播/变速
- [x] Route C：OMR 结果即 Route B 文本——自动归一化、可手改、一键渲染成真谱
- [x] 每行小节数设置（默认 4 小节、左右对齐）与上传区导出提示——来自乐团试用反馈
- [x] 打击乐 `X` 音符播放时会响——所有乐器同一个鼓声，比旋律轻一些
- [x] 乐谱保真——文本编辑器保留中途变调（`1=D`）、Coda / To Coda（`&coda` `&tocoda`）、比全音符长的音与短延音；播放跟随 To Coda 和第三房；短延音画成「数字 + 延音线」；MIDI 音轨可选声部
- [x] 按住的长音保存后仍只发一次声（跨小节、在连音里也一样）；方向标签（`&segno` `&ds` 等）可写在小节里任何位置，一个小节可以有几个（`||&tocoda&ds`）；Segno / Coda 画成符号
- [x] 笛子装饰音——文本、弹窗、谱面、MusicXML 导入；颤音 / 叠音 / 打音 / 波音 播放出声
- [x] 文本编辑器：空一行 = 谱面换行，`||` 画双线，`-.` `-/` 让长音按住任意长度
- [x] 总谱（多声部）—— 拍点对齐排版、乐器族括弧、合奏播放、总谱文本编辑（`[声部名]` 分段），以及按整行 A4 分页的 `.zip` 导出（PNG / JPEG）
- [x] 导出 A4 PDF、可隐藏的侧栏、中途变速（`♩=120`）
- [x] 总谱和整小节休止也能点击编辑，练习速度可以设 BPM
- [x] 中英文界面
- [ ] 多声部并排渲染

---

## License

MIT
