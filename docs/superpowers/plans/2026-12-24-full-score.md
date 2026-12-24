# Full Score Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show, play, export and edit all parts of a file together as one aligned full score.

**Architecture:** A pure model (`fullScore.ts`) turns the parsed parts into rows of equal bar count with shared marks. A pure grid (`scoreGrid.ts`) gives every bar its width and every onset its x. `drawScore` in `renderer.ts` gets an optional grid and then draws one part's lines on it; `fullScoreSvg.ts` stacks those lines into systems and draws names, brackets and barlines.

**Tech Stack:** React 18, TypeScript, Vite 6, Zustand, Tone.js, JSZip, tsx tests with linkedom. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-24-full-score-design.md`

## Global Constraints

- No push, no merge. Work only on branch `feat/full-score` in this worktree. Commit subjects follow `type(scope): description` and end with the trailer named in the dispatch.
- A score viewed as a single part keeps its SVG byte for byte, its text (`serializeToText`) and its playback events. Without a grid `drawScore` must behave exactly as before.
- One copy of each rule: slurs, ornaments, beams, durations, pitch math, meter, `isCollapsibleRest` (see CLAUDE.md's table). Import them, never copy.
- Value imports inside `src/lib/` are relative. No `any`. No module-level mutable state; UI state lives in the Zustand store.
- UI strings are Simplified Chinese, exactly as in the spec. Follow the look of the neighbouring sidebar components on THIS branch (inline styles with `var(--color-…)`); no new design.
- Never read a file's number into a loop count unchecked.
- Docs change in the same commit as the behaviour: `CLAUDE.md` (file list, rules), `docs/agents/{parsers,renderer,playback}.md`, `docs/JIANPU_FORMAT.md` (Task 7), `README.md` (Task 6 and 7).
- New test file `scripts/test-full-score.ts`, added to `package.json`'s `test` script in Task 1.

## Review Focus

- Parts that disagree: different bar counts, different meters in one bar, a repeat sign in one part only, a pickup in one part only (Tasks 1, 2).
- A part name that is empty, repeated, all digits, or holds `]` (Tasks 1, 7).
- 30 parts × 200 bars: drawing stays under 2 s, playback does not drop or clip notes, export does not come out blank (Tasks 3, 5, 6).
- Switching view, part or ticks while playing, while transposed, or after an edit (Tasks 4, 5).
- A phone 390 px wide with long part names (Task 3).

---

### Task 1: The model

**Files:** Create `src/lib/fullScore.ts`, `scripts/test-full-score.ts`, `tests/full_score.xml`; Modify `src/lib/scoreFile.ts`, `package.json`, `CLAUDE.md`, `docs/agents/parsers.md`

**Interfaces — produces:**

```ts
// scoreFile.ts
interface ParsedPart { /* as today */ transposeSemis?: number }  // sounding minus written, only when not 0

// fullScore.ts
export type Family = 'wind' | 'plucked' | 'percussion' | 'strings' | 'voice' | 'other'
export const FAMILY_LABEL: Record<Family, string>   // 吹管 弹拨 打击 拉弦 人声 其他
export function familyOf(partName: string): Family
/** Part indices in score order: by family in the order above, file order inside a family. */
export function scoreOrder(names: string[]): number[]
export interface FullPart { index: number; name: string; part: ParsedPart }
export interface FullRow { index: number; name: string; family: Family; keyStr: string; measures: MeasureArray[]; transposeSemis: number }
export interface FullScore { rows: FullRow[]; keyStr: string; timeStr: string; tempoStr: string; titleStr: string; barBeats: number[] }
/** `parts` are the ticked ones, any order. Throws a ScoreFileError when empty. */
export function buildFullScore(parts: FullPart[]): FullScore
/** Every row moved by the interval from the header key to `targetKey`. */
export function transposeFullScore(score: FullScore, targetKey: string): FullScore
```

`FullRow.keyStr` is the concert key: the written key moved by `transposeSemis`; `_key` changes inside the row move with it. Digits and octave marks stay as written. Rows whose key differs from `FullScore.keyStr` get `_key` on their first bar (allowed only in this model). `barBeats[i]` is the longest row's written length of bar i, the meter's bar length when all rest.

- [ ] **Step 1:** Write `tests/full_score.xml`: 茉莉花 opening, 8 bars, 4/4, D major, 72 bpm, parts 笛子, 笙, 琵琶, 鼓 (unpitched), 二胡, 中胡, 大提琴 in a different order from the family order, with a repeat in bars 1-4, a slur, a grace note, a trill in 笛子 and sixteenths in 琵琶.
- [ ] **Step 2:** Failing tests. `familyOf`: 梆笛 曲笛 新笛 高音笙 低音笙 唢呐 管子 箫 Flute Oboe Bassoon `Bass Clarinet` Trumpet Horn → wind; 琵琶 柳琴 月琴 扬琴 中阮 大阮 古筝 三弦 箜篌 Guitar Harp `Bass Guitar` → plucked; 鼓 排鼓 板鼓 定音鼓 大锣 小镲 云锣 木鱼 碰铃 Timpani `Bass Drum` Percussion → percussion; 二胡 高胡 板胡 革胡 低音革胡 大提琴 倍大提琴 低音提琴 Violin Viola Cello `Double Bass` → strings; 女高音 合唱 Voice Choir → voice; 钢琴 Piano `Part 3` '' → other. `scoreOrder` is stable. Rows: `[N]` blocks become N single whole-bar rests; a short part is padded with whole-bar rests; `_repeatStart`, `_repeatEnd`, `_volta`, `_timeSig`, `_doubleBar`, `_lineBreak`, `_pickup` are the union on every row, `_directions` the union on the first row and absent on the others, a conflict taken from the topmost row; the input measures are not mutated. A clarinet with `<transpose><chromatic>-2</chromatic></transpose>` written in C (fifths 2 over a concert C score written in D) gets the concert key; `<octave-change>-1` gives −12 more. Header key by majority, first on a tie.
- [ ] **Step 3:** Implement. **Step 4:** All tests and `npm run build` pass; a single part's `ParsedPart` is otherwise unchanged.
- [ ] **Step 5:** Commit `feat(parser): model a full score from all parts`.

### Task 2: One part drawn on a shared grid

**Files:** Create `src/lib/scoreGrid.ts`; Modify `src/lib/renderer.ts`, `docs/agents/renderer.md`, `CLAUDE.md`; Test `scripts/test-full-score.ts`

**Interfaces — consumes:** `FullRow`. **Produces:**

```ts
// scoreGrid.ts
export interface GridBar { line: number; x: number; width: number; lead: number; digitAt(beat: number): number; slotEnd(beat: number): number }
export interface ScoreGrid { bars: GridBar[]; lines: number; left: number; right: number }
export function planGrid(rows: MeasureArray[][], timeStr: string, available: number, perLine: number, left: number): ScoreGrid
// renderer.ts
export interface RowLine { svg: string; up: number; down: number }   // y relative to the baseline: ink reaches from -up to +down
export function renderRowOnGrid(row: FullRow, timeStr: string, grid: ScoreGrid, opts: { top: boolean; partIndex: number; isDark?: boolean }): RowLine[]
```

`digitAt(beat)` is the left edge of the digit that starts at that beat. For each bar collect every onset of every row plus every whole beat inside a note longer than a beat and inside a whole-bar rest. Walk the onsets left to right: an onset's x is the greatest `x(start) + width needed by the note` over all notes that end there. A note's need comes from the renderer's own `noteWidthOf`, rooms, grace and accidental offsets, so export those helpers and do not copy them. What stands left of a digit (accidental, grace note, before-marks) takes its room before the shared x, so digits align whatever stands before them. Lines are chosen by the existing `planLines` on the bars' widths, breaks included; a line is stretched to the full width by the existing rule, slack shared out in proportion to beats.

On a grid the renderer draws no header, barline, repeat sign or double line; the measure number and volta only with `top`; signs and words as the row's `_directions` hold them (the model already keeps the shared ones on the first row only). Every note element carries `data-p="<partIndex>"` besides `data-m` / `data-n`; rest groups too. Extension dashes and the 0s of a whole-bar rest stand at `digitAt` of their beats.

- [ ] **Step 1:** Failing tests, read from the SVG: with 笛子 `3 3/ 5/ 6/ 1'/ 1'/ 6/` over 笙 `3 - 6 -` over 琵琶 `3// 3// 3// 3// 5// 5// 5// 5// 6/ 6/ 1'/ 6/` digits at equal beats have equal x (±0.01), the dash of 笙 stands at beat 2; same with an accidental, a grace note, a 垛音 or a T K sign before one row's digit; triplet over two eighths; 5-tuplet over 4 sixteenths; no two digits of a row closer than their width; meter 6/8 and 5/8 whole-bar rests; a bar of 3 beats over one of 4 beats; a slur over a line end is drawn on both lines; bars 1-2 / 3-6 with a `_lineBreak`.
- [ ] **Step 2:** Implement. **Step 3:** Byte-for-byte check: render every fixture in `tests/`, plus 500 random scores from the generator in `scripts/test-roundtrip-property.ts`, at widths 390 and 1000 with the renderer of `e0b8b28` and the new one; no difference. Report the count.
- [ ] **Step 4:** Full tests and build. **Step 5:** Commit `feat(renderer): draw a part on a shared grid`.

### Task 3: The full-score page

**Files:** Create `src/lib/fullScoreSvg.ts`; Modify `docs/agents/renderer.md`, `CLAUDE.md`; Test `scripts/test-full-score.ts`

**Interfaces — consumes:** `buildFullScore`, `planGrid`, `renderRowOnGrid`. **Produces:**

```ts
export interface SystemBox { top: number; bottom: number }
export function renderFullScoreSVG(score: FullScore, width: number, measuresPerLine: number, isDark?: boolean): { svg: string; systems: SystemBox[] }
```

Geometry: baselines 54 apart at least, more where a row's `down` plus the next row's `up` plus 8 needs it; 40 between systems beyond the ink. Names 14 px, right-aligned, 12 left of the bracket; the name column is as wide as the longest name but at most 110 px, on a width under 600 at most 64; longer names are squeezed with `textLength` to no less than 0.7 of their width, then cut with `…`. Names are escaped. Bracket: 2 px line with 8 px hooks, 14 left of the system line. Barlines run from 18 above the first baseline of their group to 8 below its last; a group is a bracketed family, else one row. The system line at the left joins all rows. Repeat signs: thick and thin line over the group, two dots per row. The last bar ends with the final double line; `_doubleBar` two thin lines. The header (title, key, time, tempo) uses the existing `renderHeader`.

- [ ] **Step 1:** Failing tests from the SVG: names left of every system; bracket for 吹管 with two rows, none for one row and none for 其他; barlines broken between families and joined inside; repeat dots in each row; measure numbers once per system; the top row's volta and words do not touch the header; no ink of one row reaches the next row's ink; `systems` cover everything; a name with `<&>`; width 350 with names of 12 characters.
- [ ] **Step 2:** Implement. **Step 3:** Speed: 30 parts × 200 bars under 2 s in tsx. **Step 4:** Look at it: screenshots of `tests/full_score.xml` at 1000 and 390 wide, light and dark, saved where the dispatch says; compare with the sketch.
- [ ] **Step 5:** Full tests, build, commit `feat(renderer): lay out the full score`.

### Task 4: Switch, tick boxes, kept edits

**Files:** Create `src/components/FullScorePanel.tsx`; Modify `src/store/scoreStore.ts`, `src/hooks/useFileHandler.ts`, `src/App.tsx`, `src/components/{Sidebar,PartSelector,ScoreOutput,Toolbar,TransposeSelect}.tsx`, `CLAUDE.md`, `docs/agents/parsers.md`; Test `scripts/test-full-score.ts`

**Interfaces — produces (store):** `scoreView: 'part' | 'full'`, `hiddenParts: number[]`, `partEdits: Record<number, ParsedPart>`, `fullScore: FullScore | null` (as shown, transposed), `setScoreView`, `setPartHidden(index, hidden)`. In `src/lib/fullScore.ts`: `collectParts(source, names, edits, hidden, fileName, parse): { parts: FullPart[]; failed: string[] }`. A load, an OCR import and `reset()` clear all of them.

An edit (popup or text) of a file with several parts is stored in `partEdits` in the part's own key (moved back when it was made while transposed; a key typed in the text stays); a part change and the full score read `partEdits` before the file. The transposition chosen in one view carries over to the other: from each part's own original key as `changePartAndRender` does today. Parts that cannot be parsed are left out, with the notice 「X 没有可以显示的音符，总谱里先略过」. The last ticked box cannot be unticked. The part selector is hidden in 总谱, the panel in 单声部.

- [ ] **Step 1:** Failing tests for `collectParts` and the store actions: an edit survives part A → B → A and shows in the full score; hidden parts absent; a new load clears everything; one failing part does not lose the others.
- [ ] **Step 2:** Implement. **Step 3:** In a real browser with `tests/full_score.xml`: switch, untick, edit a note in 单声部 and see it in 总谱, transpose in both views, 每行小节数, theme, window resize, load another file while in 总谱. No console errors. **Step 4:** Full tests, build, commit `feat(app): switch between one part and the full score`.

### Task 5: Playback of all rows

**Files:** Modify `src/lib/playback.ts`, `src/lib/tonePlayer.ts`, `src/hooks/usePlayback.ts`, `docs/agents/playback.md`, `CLAUDE.md`; Test `scripts/test-full-score.ts`

**Interfaces — produces:** `PlaybackEvent.partIdx?: number`; `buildPlaybackEvents(expanded, measures, keyStr, timeStr, tempo?, barBeats?: number[])` where `barBeats` starts each bar at the sum of the bars before it; `buildFullPlayback(score: FullScore): PlaybackEvent[]` in `src/lib/playback.ts`, sorted by `startBeat`; a row's pitch is `noteToMidi` in the key in force plus `octaveShifts?.[bar] ?? 0` (`FullRow`, Task 1), never `transposeSemis`.

- [ ] **Step 1:** Failing tests: without `barBeats` events are as before; equal beats start together after a bar in which one row is short; repeats, endings and D.S. in one row only are followed by all; ties and ornaments per row; a clarinet in B♭ sounds 2 semitones below its written pitch; X rows stay `midi: null`; seeking to a note in row 3 finds that row's event.
- [ ] **Step 2:** Implement. The volume falls with the number of rows (−10·log10(rows) dB, never below −14) and a limiter stands before the output; `maxPolyphony` follows the greatest number of notes sounding within 1.5 beats, at least 64, at most 256. Highlight: the sounding note of every row at once; the rAF loop must not scan all events each frame. **Step 3:** Browser: play, pause, seek, click a note, speed, untick a part while playing (it stops), leave to the landing page. **Step 4:** Full tests, build, commit `feat(playback): play the full score`.

### Task 6: Export in pages

**Files:** Create `src/lib/exportPages.ts`; Modify `src/lib/downloader.ts`, `src/components/ExportButtons.tsx`, `README.md`, `CLAUDE.md`; Test `scripts/test-full-score.ts`

**Interfaces — produces:** `pageBreaks(systems: SystemBox[], width: number, headerBottom: number): { y: number; height: number }[]` (A4 shape 210:297, whole systems, at least one per page; never cuts a system).

- [ ] **Step 1:** Failing tests for `pageBreaks`: one system, many, one taller than a page, no systems. **Step 2:** Implement: one page → one image as today; more → `<title>.zip` built with JSZip holding `<title>_1.png` …, names cleaned of `/\:*?"<>|`. The single-part view exports exactly as today. While it works the button reads 「导出中…」. **Step 3:** Browser: download from `tests/full_score.xml` and from a long score, open the files, every system present once, dark background right. **Step 4:** Full tests, build, commit `feat(downloader): export a long full score in pages`.

### Task 7: The full score as text

**Files:** Create `src/lib/fullScoreText.ts`; Modify `src/components/EditTextOverlay.tsx`, `src/hooks/useFileHandler.ts`, `src/App.tsx`, `docs/JIANPU_FORMAT.md`, `README.md`, `CLAUDE.md`; Test `scripts/test-full-score.ts`

**Interfaces — produces:**

```ts
export interface TextSection { name: string; index: number }          // names made unique: 二胡, 二胡 (2)
export function sectionNames(rows: { index: number; name: string }[]): TextSection[]
export function serializeFullScore(parts: FullPart[]): string
export function parseFullScore(text: string, parts: FullPart[]): { parts: FullPart[]; notices: string[]; title: string; tempo: string; sectionStart: number[] }  // throws Error with the spec's messages
```

A section line is a line that holds only `[name]` and whose name is not all digits, so `[4]` stays a rest block; a part named `4` is written `[声部 4]`, an empty name `[声部 N]` by its place; `]` in a name becomes `）` and `[` becomes `（`. Each section is written by `serializeToText` and read by `parseFromText`; the shared header lines stand once at the top; a part in its own key has `1=X` right under its section line. The parts are written before the union of marks, so saving without a change changes nothing. Saving writes `partEdits` for the parts in the text; unticked parts keep theirs.

- [ ] **Step 1:** Failing tests: text → parts → text settles for the fixture and for 200 random multi-part scores; every message of the spec; `[4]` alone on a line is a rest block; the four odd names; two parts of one name; a transposed score; a part in its own key; a section with no notes; Windows line ends. **Step 2:** Implement, with live preview, caret mark both ways and the notices under the text. **Step 3:** Browser: open, change a note, delete a bar (refused, message), restore, save, see it in 总谱 and in 单声部. **Step 4:** Full tests, build, commit `feat(editor): edit the full score as text`.
