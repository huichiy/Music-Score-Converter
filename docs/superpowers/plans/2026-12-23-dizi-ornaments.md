# Dizi Ornaments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A note can carry dizi ornaments (颤音, 叠音, 打音 …): typed, imported, drawn, played, edited and exported.

**Architecture:** One new pure module, `src/lib/ornaments.ts`, holds the list of ornaments with their text spellings, order and which notes accept them. `NoteObject` gets `ornaments?: Ornament[]`, next to (not inside) `articulation` and `graceNote`. The text editor, renderer, playback, MusicXML reader and popup all read that module.

**Tech Stack:** React 18, TypeScript, Vite 6, tsx tests with linkedom. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-23-dizi-ornaments-design.md`

## Global Constraints

- Branch `feat/dizi-ornaments`. Do not commit to `main`, `fix/tickets-2026-12` or `redesign/gongche`; no push, no merge.
- Names, printed signs and text spellings are exactly those of the spec's table. 打音 prints 丁; the text is read as `打`, `丁` or `扌` and written `打`. `V` reads as `v`.
- At most one of each ornament on a note, written in the table's order, after the grace note bracket and before the articulation bracket: `1[2][tr][>]`.
- A score without ornaments keeps its text, its SVG (byte for byte) and its playback events. Compare 6000 random scores and the `tests/` fixtures before and after every task.
- Value imports inside `src/lib/` are relative. The score's colours come from `SCORE_COLORS`, its font from `FONT_FAMILY`. Drawn shapes are SVG paths and lines; only tr, 又, 丁, 飞, T, K, TK are text.
- Anything drawn above a note goes through `aboveOfNote` and `marksOfNote`, so a line makes room for it with the headroom that is there. No second mechanism.
- Playback never changes a note's total length or where the next note starts.
- Docs change in the same commit as the behaviour (`docs/JIANPU_FORMAT.md`, `docs/agents/*.md`, `CLAUDE.md`, `README.md`).
- Commit subjects follow `type(scope): description`.

## Review Focus

- An ornament written after a dash or on the second note of a tie's arc belongs to the held note (Task 1).
- 1[tr] on a very short note (32nd, or inside a tuplet) must not produce zero or negative lengths (Task 3).
- Several marks on one high note at a line's start, under a volta: nothing touches the measure number, the label or an arc (Task 2).
- A trill on 3 or 7, on an altered note, after a mid-piece key change: the neighbour comes from the key in force (Task 3).
- Turning a note into a rest or an X in the popup drops the ornaments it cannot carry (Tasks 1 and 5).

---

### Task 1: The ornament list, the text and the note's data

**Files:**
- Create: `src/lib/ornaments.ts`, `scripts/test-ornaments.ts` (add it to `package.json`'s `test` script)
- Modify: `src/types/score.ts`, `src/lib/editor.ts`, `src/lib/renderer.ts` (`isCollapsibleRest` only), `scripts/test-roundtrip-property.ts`, `docs/JIANPU_FORMAT.md`, `docs/agents/parsers.md`, `CLAUDE.md`

**Interfaces — produces:**
```ts
// src/types/score.ts
export type Ornament = 'trill' | 'dieyin' | 'dayin' | 'mordent' | 'flutter' | 'slideUp' | 'slideDown'
  | 'runUp' | 'runDown' | 'duoyin' | 'zengyin' | 'feizhi' | 'tongueT' | 'tongueK' | 'tongueTK' | 'harmonic' | 'breath'
// NoteObject: ornaments?: Ornament[]   (absent, never [], when there are none)

// src/lib/ornaments.ts
export const ORNAMENTS: { id: Ornament; text: string; aliases?: string[]; name: string }[]  // the spec's order
export function ornamentOfText(inner: string): Ornament | null
export function withOrnament(list: Ornament[] | undefined, o: Ornament): Ornament[]          // no doubles, table order
export function allowedOrnaments(note: NoteObject): Ornament[] | undefined                   // what this note may keep
```
`allowedOrnaments`: a rest keeps only `breath`; an X keeps `breath`, `flutter`, `tongueT`, `tongueK`, `tongueTK`; a tie continuation keeps none; any other note keeps all.

- [x] **Step 1:** Failing tests: every table row reads and writes back; `1[丁]` and `1[扌]` write `1[打]`; `1[V]` writes `1[v]`; `1[>][tr][2]` writes `1[2][tr][>]`; `1[tr][tr]` has one; `5. -[tr]` and `( 5 | 5[tr] )` put it on the first 5; `0[v]` stays, `0[tr]` is dropped, `X[T]` stays, `X[tr]` is dropped; `[4]` is still four bars of rest; an unknown bracket is still ignored.
- [x] **Step 2:** Run `npx tsx scripts/test-ornaments.ts`; expect the new assertions to fail.
- [x] **Step 3:** Implement. The bracket branch of `parseFromText` tries articulation, then `ornamentOfText`, then the grace note; `closeArc` moves ornaments to the held note as it moves the articulation; `editedNote` keeps only `allowedOrnaments`; a whole rest with an ornament is not collapsible.
- [x] **Step 4:** The random round-trip test gives notes 0 to 3 ornaments; it, the full check and the comparison pass.
- [x] **Step 5:** Commit `feat(editor): read and write dizi ornaments`.

### Task 2: Drawing

**Files:** Modify `src/lib/renderer.ts`, `docs/agents/renderer.md`; Test `scripts/test-ornaments.ts`

**Interfaces — consumes:** `note.ornaments`, `ORNAMENTS`.

**Where each goes:** above the digit, stacked upwards from the octave dots and the articulation, in table order: tr, 又, 丁, 波浪线, ＊, 飞, T / K / TK, 泛音 circle, 剁音 arrow. Before the digit, in the note's own room (as the grace note has): 上滑 ↗, 下滑 ↘, 上历 / 下历 wavy diagonal. After the digit, inside the note's slot: 赠音 short rising arc, 换气 ∨ at the height of the marks above. A note whose slot is too narrow for its before / after marks gets the width it needs.

- [x] **Step 1:** Failing tests on the SVG string: each ornament draws one `<g class="jn-orn jn-orn-ID">`; no character outside tr 又 丁 飞 T K TK is used; two stacked marks do not overlap; with an octave dot and an accent the stack is above both; at a line's start and under a volta label the line moves down and nothing overlaps; before / after marks do not touch the neighbouring digits in a bar of 16ths; an ornament is never a click target (`data-m` count unchanged).
- [x] **Step 2:** Run; expect failures. **Step 3:** Implement `renderOrnaments` with one ink table read by the drawing, `aboveOfNote` and `marksOfNote`.
- [x] **Step 4:** Tests, full check and comparison pass. Look at every sign at real size and zoomed, light, dark, PNG export, 390 wide.
- [x] **Step 5:** Commit `feat(renderer): draw dizi ornaments`.

### Task 3: Playback

**Files:** Modify `src/lib/playback.ts`, `docs/agents/playback.md`; Test `scripts/test-ornaments.ts`

**Interfaces — produces:** `neighbourOf(note, step: 1 | -1, key): number` (MIDI pitch of the scale step above / below in `key`), private to playback.

**Rules**, in beats, with `U` = 0.125 (a 32nd, the grace note's length), after a written grace note has taken its share:
- 叠音: upper neighbour `U`, then the note. 打音: lower neighbour `U`, then the note.
- 波音: note `U`, upper `U`, then the note for the rest.
- 颤音: note and upper neighbour in turn, `U` each, starting on the note and ending on it; it fills the written note and the ties that continue it.
- A note shorter than 4 × `U` (after the grace note) with 颤音, or shorter than 3 × `U` with 波音, or 2 × `U` with 叠音 / 打音, just sounds plain. 颤音 wins over the other three; of those the first in table order sounds.
- Chord notes sound with the main note and are held through; every event carries the note's `measureIdx` and `noteIdx`.

- [x] **Step 1:** Failing tests: exact event lists for each of the four on a quarter in C; a trill on 3 (4 above), on 7 (1 of the next octave), in D after `1=D`; a trilled half note tied over a barline; a 32nd and a triplet eighth; a grace note plus 叠音; the next note's start unchanged in all of them; the other ornaments change no event.
- [x] **Step 2:** Run; expect failures. **Step 3:** Implement. **Step 4:** Tests, full check, comparison; `nearestNoteStart` still finds the start of an ornamented note; no event has a length of 0 or less over 20000 random scores with ornaments.
- [x] **Step 5:** Commit `feat(playback): sound trills, 叠音, 打音 and 波音`.

### Task 4: MusicXML import and the OCR prompts

**Files:** Modify `src/lib/parser.ts`, `src/lib/vision/prompts.ts`, `src/lib/vision/utils.ts` if `normalizeOcrText` harms a bracket, `docs/agents/parsers.md`, `docs/agents/ocr.md`; Create `tests/test_ornaments.xml`; Test `scripts/test-ornaments.ts`, `scripts/test-roundtrip.ts` (prompt contract)

**Mapping:** `trill-mark` → trill; `mordent`, `inverted-mordent` → mordent; `double-tongue` → tongueTK; `harmonic` → harmonic; `breath-mark` → breath; `scoop` → slideUp; `plop` → slideDown; a `<direction>` whose words are exactly 又, 丁, 扌 or 飞 → that ornament on the next note of the kept voice in that bar.

- [x] **Step 1:** Failing tests for each mapping, for a value split into tied pieces (the ornament only on the first), for a note with several `<notations>` blocks, and for each spelling the prompts now teach (tr, 又, 打, *, T, K, TK, v) parsing as written.
- [x] **Step 2:** Run; expect failures. **Step 3:** Implement; both prompts say to leave an unreadable sign out. **Step 4:** Tests, full check, comparison.
- [x] **Step 5:** Commit `feat(parser): import ornaments from MusicXML`.

### Task 5: The popup, the help and the public docs

**Files:** Modify `src/components/EditNotePopup.tsx`, `src/components/EditTextOverlay.tsx` (format help), `README.md` (both languages), `CLAUDE.md`

- [x] **Step 1:** The popup gets a 装饰音 section: one small toggle button per ornament (`ORNAMENTS[].name`, `aria-pressed`), only those `allowedOrnaments` permits for the note as currently edited; the card scrolls on a short phone screen. Confirm sends `ornaments`.
- [x] **Step 2:** The format help lists every row of the table.
- [x] **Step 3:** In a real browser: add, change and remove ornaments by clicking, turn the note into a rest, reopen; type them in the text editor, press 应用 twice; play; export PNG; 390 wide; light and dark; no console errors.
- [x] **Step 4:** README features and roadmap, CLAUDE.md types / shipped / pending. Full check.
- [x] **Step 5:** Commit `feat(ui): edit ornaments in the note popup`.
