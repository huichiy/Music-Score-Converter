# Line Breaks, Double Barlines and Held Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the text editor a blank line starts a new line on the page, `||` draws a double barline, and a note can be held for any length without being struck again.

**Architecture:** Two new measure fields, `_lineBreak` (this bar starts a new line) and `_doubleBar` (this bar ends with a thin double line), are written by the text parser and read by the renderer and serializer. The continuation is a dash with a duration suffix, parsed into the tie notes that already exist, so playback does not change.

**Tech Stack:** React 18, TypeScript, Vite 6, tsx tests with linkedom. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-23-line-breaks-and-held-notes-design.md`

## Global Constraints

- No push, no merge. Commit subjects follow `type(scope): description`.
- ADR 0001 stands: an arc around exactly two adjacent notes of one pitch is a tie; three notes under an arc are a slur.
- A single Enter means nothing, as today. A glued `||&tag` is drawn with a single line, as today.
- A text or file that uses none of the three keeps its text, SVG (byte for byte) and playback events. Only exceptions: held notes that were drawn as `-` with a dot, held X remainders, an inner bare `||`, and imported `light-light` / ABC `||` barlines.
- A bar's length in beats never changes on saving the text.
- `isCollapsibleRest`, the rest-run collapsing and the `data-m` / `data-rest-m` index spaces keep one shared copy in `renderer.ts`.
- The OCR prompts do not change.
- Docs change in the same commit as the behaviour.

## Review Focus

- A blank line next to a `[N]` block, a repeat sign, a volta, a `1=D` key change or an open slur (Task 1).
- Breaks at phone width and with automatic wrapping: no lone bar where an even split fits (Task 1).
- `||` followed by `|:`, `[4]`, a new key, the end of the text, or a blank line and `&ds` (Task 2).
- `-/` after a chord, a grace note, an ornament, a tuplet, a rest, a `[N]` block, or nothing (Task 3).
- Old saved text that happens to contain `-.` or `-/`, which was ignored until now (Task 3).

---

### Task 1: A blank line starts a new line

**Files:** Modify `src/types/score.ts`, `src/lib/editor.ts`, `src/lib/renderer.ts`, `src/lib/vision/utils.ts`, `src/components/EditTextOverlay.tsx` (help); Create `scripts/test-line-breaks.ts` (add to `package.json`'s `test`); Modify `scripts/test-roundtrip-property.ts`, `docs/JIANPU_FORMAT.md`, `docs/agents/renderer.md`, `docs/agents/parsers.md`, `CLAUDE.md`

**Interfaces — produces:** `MeasureArray._lineBreak?: true`, `MultiRestBlock._lineBreak?: true`: the bar or block is the first of a new line. Absent on the first measure.

- [x] **Step 1:** Failing tests. Text: `| 1 2 3 4 |⏎⏎| 5 6 7 1 ||` breaks before bar 2; a line of spaces counts as blank; three blank lines are one break; one Enter is none; a blank line after the header, before the first bar, after the last bar, or inside a bar is none; `… |⏎⏎5 6 7 1` and `…⏎⏎| 5 6 7 1` both break. Saving writes one blank line before the bar and settles. A run of whole-bar rests is cut by a break: `[2]⏎⏎[3]` stays two blocks, and two rests with a break between them do not merge. Transposition and a popup edit keep the break. `normalizeOcrText` removes blank lines from the body.
- [x] **Step 2:** Failing layout tests, read from the SVG: with 4 per line, bars 1-2 / 3-6 give lines of 2 and 4; a section of 4 bars where 3 fit gives 2 + 2; 7 bars with at most 4 give 4 + 3; `measuresPerLine` 0 obeys breaks and wraps by width inside a section; an open slur, a volta and a hairpin continue over a break as over any line end; measure numbers count on.
- [x] **Step 3:** Implement. Sections between breaks are planned one by one; the even split applies only when the score has a break, so every other score keeps its layout. A section's last short line is stretched no wider than the line before it, as today.
- [x] **Step 4:** The random round-trip test sets breaks; full check; comparison. Look at it: light, 390 wide, PNG.
- [x] **Step 5:** Commit `feat(editor): start a new line at a blank line`.

### Task 2: `||` is a double barline

**Files:** Modify `src/types/score.ts`, `src/lib/editor.ts`, `src/lib/renderer.ts`, `src/lib/parser.ts`, `src/lib/abcParser.ts`, `src/components/EditTextOverlay.tsx` (help), docs as in Task 1; Test `scripts/test-line-breaks.ts`

**Interfaces — produces:** `MeasureArray._doubleBar?: true`, `MultiRestBlock._doubleBar?: true`: ends with a thin double line. Never on the last bar.

- [x] **Step 1:** Failing tests. A bare `||` inside the text sets it, draws two thin lines 4px apart at the bar's end, and is written back as `||`; the last bar's `||` is the final barline as today; `||&ds` stays single; `1 2 3 4 &ds || 5 6 7 1 |` has both and is written that way. After a bare `||` or a `:|`, with a space, Enter or blank line between: `&ds`, `&dc`, `&fine`, `&tocoda` go to the bar before, `&segno`, `&coda` to the bar after; `| &ds 5 6 7 1 |` still marks its own bar. A double bar at a line's end is drawn double; before `|:` the repeat sign replaces it; a whole-bar rest with a double bar is not collapsed into a longer block. `<bar-style>light-light</bar-style>` on a right barline, and ABC `||`, import as double.
- [x] **Step 2:** Run; expect failures. **Step 3:** Implement. **Step 4:** Round-trip test, full check, comparison, a look in the browser.
- [x] **Step 5:** Commit `feat(editor): draw || as a double barline`.

### Task 3: Hold a note for any length

**Files:** Modify `src/lib/editor.ts`, `src/lib/slurs.ts`, `src/lib/renderer.ts`, `src/components/EditTextOverlay.tsx` (help), `scripts/test-roundtrip-property.ts`, docs as in Task 1; Test `scripts/test-line-breaks.ts`

**Syntax:** a dash with a duration suffix: `-.` 1.5 beats, `-/` 0.5, `-./` 0.75, `-//` 0.25, `-.//` 0.375, `-///` 0.125. It continues the note, chord or X before it, across barlines too. After a rest it is more rest. After nothing it is ignored. In a tuplet it fills one slot (`~3 1/ -/ 3/`); a plain `-` keeps its meaning everywhere.

- [x] **Step 1:** Failing tests: `( 5. | 5. ) | -. | 1. ||` in 3/8 gives one event of 4.5 beats; `X. -// 1// 1 1` one hit and a full bar; `5/ -/ 5` one of 1 beat and one of 1; a chord held; the tuplet case; after a rest; after `[2]`; at the start of the text; `-.[v]` marks the held note; `5 -. -/ -//` several in a row.
- [x] **Step 2:** Failing tests on saving: the third and later pieces of a held chain, the remainder of an X, and a tie whose first note ends a slur are written with the new form and come back equal in sound, length and arcs; everything the old `( 5 | 5. )` form can write is still written that way.
- [x] **Step 3:** Failing tests on drawing: a continuation that is not a whole number of beats is drawn as its digit (or X, or chord digits) joined by a tie arc, never as `-` with a dot; whole-beat ones stay `-`.
- [x] **Step 4:** Implement. Remove the known limits this ends from the random round-trip test and from `docs/JIANPU_FORMAT.md`; five presses over 60000 random scores must fail 0 times.
- [x] **Step 5:** Full check, comparison, a look in the browser at light, dark and PNG. Commit `feat(editor): hold a note for any length`.
