# 02: Coda and To Coda are written, kept and played

**What to build:** a D.S. al Coda piece keeps its Coda and To Coda markings through the text editor, a player can type them as `&coda` and `&tocoda`, and playback follows them: after the D.C. / D.S. jump, playback leaves at the To Coda measure and continues at the Coda, with the follow highlight jumping along with the sound. Today both markings vanish on 应用, and playback ignores To Coda and plays straight on to the end. Spec: `.scratch/score-fidelity/spec.md` (stories 8–13, 30).

**Blocked by:** None (can start immediately)

**Status:** resolved

Decisions (from the spec, and the 2026-12-07 breakdown review):
- Text syntax and the playback jump are one ticket: either half alone changes nothing a user can see.
- `&coda` / `&tocoda` sit next to the existing `&segno` and are read through the shared direction classifier, which already knows both kinds; the serializer stops treating them as untaggable.
- To Coda is followed only after the D.C. / D.S. jump: at the end of a To Coda measure the performance continues at the first Coda measure after it. Before the jump it is ignored. With no Coda after it, playback carries on to the end. One jump per performance, as for D.C. / D.S.

- [x] Typed `&coda` / `&tocoda` round-trip through the text editor, and a MusicXML score's Coda / To Coda survive serialize → parse
- [x] Repeat expansion: after D.S. and after D.C., playback goes from the To Coda measure to the Coda
- [x] Repeat expansion: To Coda is ignored on the first time through
- [x] Repeat expansion: a To Coda with no Coda after it plays on to the end
- [x] Existing D.C. / D.S. / Fine expansion tests still pass unchanged
- [x] Checked in the browser (playwright-cli): the follow highlight jumps to the Coda together with the sound
- [x] The OCR prompts write Coda signs as `&coda` / `&tocoda`; the text format document and the prompt contract tests change in the same commit
- [x] The playback and parsers subsystem docs describe the new behaviour
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-07 reviewer: checked every box against the diff and tests (browser check per the implementer's notes: data-m sequence 0,1,2,0,1,3). Fixed: `expandRepeats` took a second To Coda (e.g. one inside the Coda) — now one Coda jump per performance (`codaTaken`), as the spec says. Added tests for To Coda on the last volta ending, a Fine inside the Coda, `&coda` after `[N]` / on an empty bar / with `{2} &f :|` on the same bar. README limitations row no longer says To Coda is not followed.
