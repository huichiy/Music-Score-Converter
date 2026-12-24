# Round-trip bugs and Segno / Coda directions: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pressing 应用 in the text editor stops changing how a score sounds, and Segno / Coda / To Coda are read, typed and drawn the way a printed page does it.

**Architecture:** Fixes in the existing pure modules (`editor.ts`, `playback.ts`, `directions.ts`, `parser.ts`, `renderer.ts`); no new files in `src/`. The property test `scripts/test-roundtrip-property.ts` guards every text change: each round-trip task deletes its own line from that file's `knownBug`.

**Tech Stack:** TypeScript, React 18, Vite; tests are plain `tsx` scripts.

**Spec:** the tickets. Each task names its ticket(s) and that ticket's checklist is part of the task:
- `.scratch/roundtrip-invariant/issues/02` to `06`
- `.scratch/direction-placement/issues/01`, `02`
- `.scratch/score-fidelity-followups/issues/01`

Left out on purpose: `.scratch/score-fidelity-followups/issues/02` (measure-number clearance waits for the new design), 笛子 ornaments, multi-voice.

## Global Constraints

- Read `CLAUDE.md` (Architecture Rules) and the matching `docs/agents/*.md` before changing a subsystem. ADR 0001 (`docs/adr/`) stands: an arc around exactly two adjacent notes of one pitch is a tie, three notes under an arc are a slur.
- No new Route B syntax. The OCR prompts do not change and their contract tests must pass.
- Value imports inside `src/lib/` are relative (`./parser`); type-only `@/types/score` is fine.
- One copy of every shared rule: `classifyDirection` is the only classifier of direction text; duration tables live in `duration.ts` / `parser.ts`. Never copy one.
- The `data-m` / `data-n` / `data-rest-m` index spaces, note positions and measure widths do not change.
- A bar's length in beats must never change on 应用.
- Docs are updated in the same commit as the behaviour. When a ticket is done, set `**Status:** resolved`, tick its boxes, and add a dated line under `## Comments`.
- Commits: `type(scope): description`, scopes `editor`, `playback`, `parser`, `renderer`. No push, no merge.
- Tests are written first and seen failing.

## Review Focus

1. A dash typed after a finished tuplet that ends on a **rest** or an **X** (`~3 1/ 2/ 0/ -`): one more beat of silence / of the same hit, bar length exact (Task 2).
2. A direction tag typed **after the last barline** (`1 2 3 4 | &fine`, end of text): the last bar gets it; it is not lost (Task 5).
3. A direction tag next to a `[N]` block (`&segno [4]`, `[4] &ds |`): the first / the last bar of the block gets it (Task 5).
4. A printed label that contains the glyph 𝄌 or 𝄋 (`D.S. al 𝄌`): readable words on the page, never an empty box (Task 7).
5. A Segno over a bar whose first note has high octave dots, a grace note or a tuplet bracket: the sign touches none of them (Task 7).

---

### Task 1: Tie chains that add up to x.75 beats stay one note

**Ticket:** `roundtrip-invariant/02`

**Files:** Modify `src/lib/editor.ts` (`beatsToType`, used by `runValue`), `scripts/test-roundtrip-property.ts` (`knownBug`). Test: `scripts/test-audit2-editor.ts`.

**Interfaces:** Produces: `beatsToType(b)` returns the exact value whenever one exists (0.1875 `.///`, 0.375 `.//`, 0.75 `./`, up to 4), and rounds as today only when none does.

- [ ] **Step 1: Failing tests.** Build models (not text) and check `parseFromText(serializeToText(...))`: one attack, same length, same bar length.
  - `5` quarter ⌒ eighth ⌒ 16th (0.75 tied): one playback event of 1.75 beats
  - `5` quarter ⌒ quarter ⌒ eighth ⌒ 16th (1.75 tied): one event of 2.75 beats
  - `5` quarter ⌒ 16th ⌒ 32nd (0.375 tied): one event of 1.375 beats
- [ ] **Step 2:** `npx tsx scripts/test-audit2-editor.ts`: the new tests fail with two or more events.
- [ ] **Step 3:** Look the value up before rounding in `beatsToType`. Check its other callers (`unspellableValues`, `parseFromText`) still behave.
- [ ] **Step 4:** Delete the `issues/02` line in `knownBug`. Run the deep check with 200000 scores, then 20000 scores at 5 presses; write in the ticket's Comments what still fails at 5 presses and which ticket owns it.
- [ ] **Step 5:** Full check, ticket, commit `fix(editor): a tie chain of x.75 beats stays one note after 应用`.

### Task 2: A dash after a tuplet note or a dotted 32nd adds exactly its beats

**Tickets:** `roundtrip-invariant/04` and `05` (one cause: the reader merges the dash into a note that cannot hold it)

**Files:** Modify `src/lib/editor.ts` (`parseFromText`, "Extension token"), `scripts/test-roundtrip-property.ts`, `docs/JIANPU_FORMAT.md` (独立延音 token), `docs/agents/parsers.md` (Route B parser rules). Test: `scripts/test-audit2-editor.ts`.

**Interfaces:** Produces the reader rule: a standalone dash joins the note before it, except in two cases, where it becomes its own piece of one beat per dash (a tie continuation; for a rest, a rest) with no `tuplet`:
  - the note before is in a **finished** tuplet group (`pendingTupletRemaining === 0`);
  - no combination of note values spells the joined length exactly (`5./// -` = 1.1875).
  Inside an unfinished group (`~3:2 1 - 2`) the dash joins as today.

- [ ] **Step 1: Failing tests**, each checking bar length and playback events:
  - model `~3:1 5/` ⌒ quarter, and `~3:1 5` ⌒ quarter: length and one attack kept through 应用
  - model `5./// ⌒ 5` quarter: 1.1875 beats kept, the next note starts at 1.1875
  - typed `| ~3 1/ 2/ 3/ - 5 5 |`: bar of 4 beats, `3` sounds 1/3 + 1 beats
  - typed `| ~3 1/ 2/ 3/ -- 5 |`: `3` sounds 1/3 + 2 beats
  - typed `| ~3 1/ 2/ 0/ - 5 5 |`: 4 beats, no extra attack; typed `| ~3 X/ X/ X/ - 5 5 |`: 4 beats, three X hits
  - typed `| ~3:2 1 - 2 |`: reads as before the change
- [ ] **Step 2:** Run them; see them fail.
- [ ] **Step 3:** Implement in the reader. The serializer already writes these ties as `-`, which now reads back exactly, so it should need no change. Token positions (cursor sync) must cover the new piece, as `appendTail` does.
- [ ] **Step 4:** Delete the `issues/04` and `issues/05` lines in `knownBug`; deep check with 200000 scores.
- [ ] **Step 5:** Docs, full check, both tickets, commit `fix(editor): a dash after a tuplet note or a dotted 32nd keeps the bar's length`.

### Task 3: Tie chains across a barline stay one note

**Ticket:** `roundtrip-invariant/03`

**Files:** Modify `src/lib/editor.ts` (`writableArcs`, `serializeToText`), `scripts/test-roundtrip-property.ts`, `docs/JIANPU_FORMAT.md` (延音线, 已知限制), `docs/agents/parsers.md`. Test: `scripts/test-audit2-editor.ts`.

**Interfaces:** Consumes Task 1's exact `beatsToType` and Task 2's dash rule.

**Approach (decided):** the reader does not count dashes as notes inside an arc, so `( 5/ --- | 5/ )` already reads as one tie. When a chain goes on past the barline with a part dashes cannot write, spell the head **with its own bar's run** as one value plus whole-beat dashes, and give the arc to the first bar's head and the next bar's run (folded to one value plus dashes). A next bar that opens with whole-beat links and then a short one folds the same way: `( 5/ 5/ ) | - 5/` becomes `( 5 | 5. )`.

What the text still cannot say: a chain over **three or more bars** in which more than one bar after the head's needs a digit (`5. | 5. | 5.` in 3/8). That is a known limit, not to be solved here: no new syntax, and nesting arcs would change what `( ( a b ) c )` means. Also a head and run whose total is not spellable (32nd remainder, or a head in a tuplet). Keep every bar's length exact there.

- [ ] **Step 1: Failing tests** (model, 应用, compare playback events and bar lengths):
  - `| 5-- ⌒ 5/ | ⌒ 5/ 1./ 1- 1// |`: `5` is one event of 4 beats
  - `| 1-- ⌒…` shape from the ticket: `| … 5/ ⌒ 5/ | ⌒ 5 ⌒ 5/ … |`: one event of 2.5 beats
  - the head is a chord (`5:3`), and the head carries `[>]`: chord voices sustained, mark kept
  - a slur that ends on the head, and one that starts on the note after the chain: both kept
- [ ] **Step 2:** See them fail.
- [ ] **Step 3:** Implement in `writableArcs`; the serializer only writes what it returns.
- [ ] **Step 4:** Replace the `issues/03` line in `knownBug` with an exclusion as narrow as the limit above, its comment naming the new 已知限制 entry. Deep check with 200000 scores, and 20000 at 5 presses (every failure explained).
- [ ] **Step 5:** Docs, full check, ticket, commit `fix(editor): a note tied across a barline in pieces sounds once after 应用`.

### Task 4: A tie after a very short grace-noted note holds the main pitch

**Ticket:** `roundtrip-invariant/06`

**Files:** Modify `src/lib/playback.ts` (`buildPlaybackEvents`), `scripts/test-roundtrip-property.ts`, `docs/agents/playback.md`. Test: `scripts/test-playback-fixes.ts`.

**Interfaces:** Produces the rule: a tie continuation lengthens the main note and chord voices of the note it continues, never its grace note, to end exactly where the continuation ends.

- [ ] **Step 1: Failing test:** `3///[#2'']` ⌒ `3` quarter in key C gives exactly two events: the grace at beat 0 for 0.125, and `3` from 0.125 for 1.0 (tolerance 1e-6). The same with a chord note under the `3`. An untied `3///[2]` keeps today's timing (0.125 and 0.01).
- [ ] **Step 2:** See it fail.
- [ ] **Step 3:** Remember the main events of the note last struck instead of searching for events that end at this beat. A rest, a silent bar and a `[N]` block leave nothing to lengthen. Ties across a repeat or D.C. jump must play as before (the existing playback tests cover them).
- [ ] **Step 4:** Delete the `issues/06` line in `knownBug`, and the imports it alone used; deep check with 200000 scores.
- [ ] **Step 5:** Docs, full check, ticket, commit `fix(playback): a tie after a grace-noted 32nd holds the note, not its grace`.

### Task 5: Direction tags work anywhere in a bar

**Ticket:** `direction-placement/02`

**Files:** Modify `src/lib/editor.ts` (`parseFromText`), `docs/JIANPU_FORMAT.md` (小节线 table), `docs/agents/parsers.md`. Also the text editor's format guide in `src/components/EditTextOverlay.tsx` if it lists `||&…`. Tests: `scripts/test-audit2-editor.ts`, `scripts/test-playback-fixes.ts`.

**Interfaces:** Consumes the existing `DIRECTION_OF_TAG` table. Use it, exactly as the barline form does: `classifyDirection('tocoda')` is null, because it reads printed words, not tags. Produces: `| &segno 1 2 |` sets `_direction = 'Segno'` on that bar.

Rules:
- Two directions on one bar: the last one written wins (what `||&a ||&b` does today). Document it.
- Directly after a `[N]` block, before any barline, the tag closes the block's last bar, as `[4] ||&ds` does.
- Before a `[N]` block it goes on the first bar, like `&f [4]`.
- With no notes after it at the end of the text, it goes on the last bar (`closeLast`).

- [ ] **Step 1: Failing tests:**
  - each of `&fine &dc &ds &segno &coda &tocoda` at the start, middle and end of `| 1 2 3 4 |`: right `_direction`, `_dynamic` empty, same measures as the `||&` form
  - `&mf`, `&ff`, `&sfz`, `&xyz` still set `_dynamic`; `| &mf &segno 1 2 3 4 |` sets both
  - `| 1 2 3 4 | &fine` puts Fine on the only bar; `| &segno [4] |` on the first silent bar; `| [4] &ds |` on the fourth
  - `| 1 &segno 2 ||&ds |` is D.S.
  - `| &segno 1 2 3 4 |` serializes with `||&segno`
  - playback: a D.S. al Coda typed with in-bar tags expands to the same measure order as the `||&` form
- [ ] **Step 2:** See them fail. **Step 3:** Implement. **Step 4:** Deep check with 200000 scores.
- [ ] **Step 5:** Docs, full check, ticket, commit `feat(editor): direction tags are read anywhere in a bar`.

### Task 6: Every MusicXML form of To Coda is read

**Ticket:** `score-fidelity-followups/01`

**Files:** Modify `src/lib/directions.ts`, `src/lib/parser.ts` (direction block of `parseXMLToNoteObjects`), `docs/agents/parsers.md`. Tests: `scripts/test-audit2-parser.ts`, `scripts/test-playback-fixes.ts` or wherever the fidelity_b order is already tested.

**Interfaces:** Produces: `classifyDirection('To 𝄌') === 'tocoda'`. `_direction` keeps printed words as printed; "To" + `<coda/>` and `<sound tocoda>` give `'To Coda'`, `<sound coda>` gives `'Coda'`.

- [ ] **Step 1: Failing tests**, one inline MusicXML each: `<sound tocoda="coda1"/>` alone; `<sound coda="coda1"/>` alone; `<words>To</words>` with `<coda/>` in one `<direction>`; `<words>To 𝄌</words>`. Assert `classifyDirection(_direction)`, and the exact `_direction` for the first three. Unchanged: words "To Coda" with `<sound tocoda>`; a lone `<coda/>` is Coda; "To" with no sign is no direction; a `<coda/>` written for another staff is ignored. Playback: a D.S. al Coda file using `<sound tocoda>` gives the same `expandRepeats` order as `tests/fidelity_b_ds_al_coda.xml`.
- [ ] **Step 2:** See them fail. **Step 3:** Implement: attributes already read are checked first, then `tocoda`, then `coda`.
- [ ] **Step 4:** Docs, full check, ticket, commit `fix(parser): read To Coda written as a sound or a sign`.

### Task 7: Segno and Coda are drawn as signs at the start of their bar

**Ticket:** `direction-placement/01` (its Decisions fix the look: SVG paths in `svgColor`, never the characters 𝄋 / 𝄌)

**Files:** Modify `src/lib/renderer.ts` (the `_direction` block), `docs/agents/renderer.md`. Test: `scripts/test-audit2-renderer.ts`.

**Interfaces:** Consumes `classifyDirection` (Task 6). Produces: `<g class="jn-sign jn-segno">` / `<g class="jn-sign jn-coda">`, holding only shapes (no `<text>`), with no `data-m`.

Placement:
- Left edge at `measureStartX + 2`; at a line start shifted right by the measure number's width (the volta's `labelShift`, computed once and shared); on a bar that prints a volta label, right of that label too.
- 14 to 16px tall, resting above everything the bar's first notes draw in its x-range: octave dots, grace note, articulation, tuplet bracket (baseline − 28), slur and tie arcs. With nothing in the way it sits at the direction text's height (baseline − 20).
- It never goes above the volta line (baseline − 44) when the bar has a volta, nor above the SVG's top edge or into the header on the first line.
- `fine`, `dc`, `ds`, `tocoda` and unknown text: same place and attributes as now. If such a label contains 𝄌 or 𝄋, draw the word (`Coda`, `Segno`) in its place.

- [ ] **Step 1: Failing tests** (reading the SVG string): the ticket's checklist, plus Review Focus 4 and 5: sign box against octave dots (`5''`), a grace note, a triplet on beat 1, a volta label, `1=D`, `@3/4`, and a measure number of two digits at a line start.
- [ ] **Step 2:** See them fail. **Step 3:** Implement.
- [ ] **Step 4: Look at it.** Serve the worktree on port 7791 and load `tests/fidelity_b_ds_al_coda.xml` in a headless browser (`channel: 'chrome'`): light, dark, and an exported PNG. Also a typed score with Segno on a triplet bar, on a `5''` bar and on a volta bar at a line start. Open the pictures; fix what looks wrong. Save them in the session scratchpad, not in the repo. Stop the server.
- [ ] **Step 5:** Docs, full check, ticket, commit `feat(renderer): draw Segno and Coda as signs at the start of their bar`.
