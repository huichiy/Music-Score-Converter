# 02: `&segno`, `&coda` and the other direction tags work anywhere in a bar

**What to build:** a player who types `| &segno 2 2 2 2 |` or `| 4 4 4 4 &ds |` gets a Segno or D.S. on that bar, just as they would with `||&segno` / `||&ds`. Today only the form hung on a barline is read as a direction. The same word inside a bar falls into the dynamics branch (`parseFromText` in `editor.ts`: every `&xxx` token sets `_dynamic`). So the score prints "segno" as a dynamic, draws no sign, and playback never jumps, with nothing to say why. Found in the score-fidelity browser acceptance (2026-12-07): a D.S. al Coda typed this way played straight through. Once ticket 01 draws Segno and Coda at the start of their bar, writing them at the bar's start is the natural way to type them.

**Blocked by:** `.scratch/roundtrip-invariant/issues/01` (the round-trip property test guards this change to the text reader)

**Status:** ready-for-agent

Decisions:
- An `&` token whose word `classifyDirection` (`directions.ts`, the one classifier) recognises sets that bar's `_direction` instead of `_dynamic`, wherever it sits in the bar. The words are fine, dc, ds, segno, coda and tocoda.
- Any other `&` word stays a dynamic as today. That includes unknown words, which the user decided earlier are drawn as written.
- `||&tag` keeps working exactly as now. It stays the form the serializer writes, so a typed `| &segno 1 2 3 4 |` comes back from 应用 as `| 1 2 3 4 ||&segno |`. That is the same bar, written in the canonical form.
- A bar can hold one direction (`_direction` is a single field). First find out what `||&tag` does today when a bar gets two, make the in-bar form do the same, and document it.
- No new syntax, so the OCR prompts do not change. Their contract tests must still pass.

- [ ] Editor test: `| &segno 1 2 3 4 |`, `| 1 2 &segno 3 4 |` and `| 1 2 3 4 &segno |` all put Segno on that bar, the same as `| 1 2 3 4 ||&segno |`
- [ ] The same for `&coda`, `&tocoda`, `&ds`, `&dc` and `&fine`, and none of them sets `_dynamic`
- [ ] `&mf`, `&ff`, `&sfz` and an unknown `&xyz` are still dynamics
- [ ] Playback test: a D.S. al Coda typed with in-bar tags plays the same measure order as the `||&` form
- [ ] The round-trip property test still passes
- [ ] `docs/JIANPU_FORMAT.md` (the direction table) and `docs/agents/parsers.md` (Route B parser rules) describe both forms
- [ ] `npm run test` and `npm run build` pass
