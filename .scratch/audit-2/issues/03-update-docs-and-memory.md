# 03: Bring CLAUDE.md and the project memory up to date

**What to build:** a session that starts cold reads a correct description of the project. `CLAUDE.md` has not been updated for this audit round. Use the `writing-for-agents` skill. Where the doc and the code differ, the code is right.

**Blocked by:** 02

**Status:** resolved

- [x] Files added this round: directions, meter, text header, slurs, score file, backdrop-close hook, Worker adapter
- [x] New fields: `tupletLen`, `_pickup`, the unpitched X, the store's `ocrSource`
- [x] New rules: the highest chord note is the melody; slurs tracked by number; the measure timeline (`<forward>` / `<backup>`); MIDI meter changes; loading in one commit (`commitScore`); current OCR model ids; the 32768 output cap; the legacy pdf.js build; the five fixes from 01
- [x] Drawing rules: tempo position, grace note room, accidental column, whole-rest symbols by meter
- [x] Test file list and assertion counts match `npm run test`; the statements this round made wrong (model ids, 8192, the old test counts) are gone
- [x] The project memory's status file says what is not merged, not pushed and not deployed, and lists the decisions still waiting for the user

## Comments

### Done (2026-11-29, branch `worktree-agent-ac417971b26d521bc`)

`CLAUDE.md` now describes the code as of `audit2-final` (2c23493). Every statement added or changed here was checked against the source, not against the earlier docs; where they differed the doc was changed. `npm run test` exit 0 (13 files, 1565 assertions, 0 failed), `npm run build` ok.

- **Files:** the file tree lists `directions.ts`, `meter.ts`, `textHeader.ts`, `slurs.ts`, `scoreFile.ts`, `useBackdropClose.ts`, `adapters/worker.ts`, `.scratch/`, `docs/agents/` and one line per test file.
- **Fields:** `tupletLen`, `_pickup` (with its producers and the renderer's numbering rule), the unpitched X (`isUnpitched`, drawing, serializing, transposing, playback, the popup rule), the store's `ocrSource`.
- **Rules (new sections *File Loading* and *Route B Parser Rules*, the rest edited in place):** highest chord note is the melody; slurs by number + `slurPairs`; the measure timeline; MIDI meter changes; `commitScore`; current OCR model ids and the per-provider output caps (32768 for Gemini / the default channel and the Worker's clamp); 3-minute timeout + 取消; second crop from `ocrSource`; the legacy pdf.js build; backdrop-close, relayout and file-drag rules.
- **Drawing:** header y positions (title 30, key 54, tempo 71; staff 100 / 120), grace-note room, accidental column, whole-rest symbols by meter, dotted-whole dashes, chord rows under low-octave dots, `totalHeight = max(currentY + 40, maxBottomY + 8)`.
- **Ticket 01's five fixes:** the narrowed tie/slur guess (Architecture Rules row for issue #1 and the MusicXML *Ties* bullet), Route B markings waiting for their bar and for `[N]`, unknown `&x` drawn as written (user decision), ABC `/0` and the `splitDuration` 256-beat cap, the X popup rule, `pause()` cancelling a start that is still loading (Playback orchestration sentence + a rule row).
- **Statements this round made wrong, now gone:** Gemini 2.5 Flash as the default model, the 8192 cap, "Pro lives under BYOK gemini", the 701-assertion / six-file count, "ABC voltas not tagged yet", the tempo at y=82, "the 默认 provider is disabled locally", the Radix UI stack entry (declared in `package.json`, imported nowhere), `totalHeight = currentY + 40`, the 1500 requests/day figure.
- **Project memory** (outside the repo): `project_status.md` and its `MEMORY.md` line say what is not merged, which commits are not pushed, that `worker/` changed and has not been deployed, and the decisions still waiting for the user.

Two facts that differ from what the task assumed, both checked:
- "Not pushed" is only half true. `git ls-remote origin` shows `fix/audit-2` at 459879c and `audit2-final` at 33387b6 (the 11-24 state). The 11 commits after that (ticket 01 fixes, bug 4, the tickets) are local only. `main` is untouched everywhere.
- `worker/` differs from `main` (`src/index.ts`, `wrangler.toml`, `README.md`), so it needs `wrangler deploy`. There is no record of one.

README not edited. One user-visible fact is missing from it: X notes are silent in playback (see `.scratch/percussion-sound/`); the Known Limitations table has no row for it.

### Final review fixes (2026-11-29, branch `worktree-agent-aeab9237ff16f22a1`, on `audit2-final` 5557977)

Four findings from the final whole-branch review, nothing else touched (the CLAUDE.md slimming stays in `.scratch/claude-md-slim/`).

- `CLAUDE.md` MIDI Parsing heading: the only caller of `midiToJianpu` is `loadMidiScore` in `src/lib/scoreFile.ts` (reached through `loadScoreFile`), not `useFileHandler`.
- `CLAUDE.md` NoteObject comment: `octave` said `-2 .. 2`, which contradicted the never-capped octave-dot rule (−3 is routine for 大提琴 / 革胡 / 大阮). It now says 0 = tonic octave, negative below, positive above, not capped. `src/types/score.ts` carries no range, so only the doc changed.
- `docs/agents/triage-labels.md`: added a `resolved` row (done and closed; work is on the branch), the status the closed tickets already use.
- `src/hooks/usePlayback.ts`: `runRef.current++` appeared in `halt`, the unmount cleanup and `pause()`. It is now one `cancelRun()` helper (a stable `useCallback`); `pause()` keeps its own `startingRunRef.current === runRef.current` guard, while `halt` and unmount still cancel unconditionally. The 4-line comment in `pause()` is down to one line. No behaviour change by construction (same increment, same guards, effect deps stay stable). Not re-run in the browser: bug 4's verification in ticket 01 covers the same code path, and there is no unit seam for the hook.

`npm run test` exit 0 (13 files, 0 failed), `npm run build` ok.
