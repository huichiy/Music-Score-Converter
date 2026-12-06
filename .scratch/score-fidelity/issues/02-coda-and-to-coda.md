# 02: Coda and To Coda are written, kept and played

**What to build:** a D.S. al Coda piece keeps its Coda and To Coda markings through the text editor, a player can type them as `&coda` and `&tocoda`, and playback follows them: after the D.C. / D.S. jump, playback leaves at the To Coda measure and continues at the Coda, with the follow highlight jumping along with the sound. Today both markings vanish on 应用, and playback ignores To Coda and plays straight on to the end. Spec: `.scratch/score-fidelity/spec.md` (stories 8–13, 30).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Decisions (from the spec, and the 2026-12-07 breakdown review):
- Text syntax and the playback jump are one ticket: either half alone changes nothing a user can see.
- `&coda` / `&tocoda` sit next to the existing `&segno` and are read through the shared direction classifier, which already knows both kinds; the serializer stops treating them as untaggable.
- To Coda is followed only after the D.C. / D.S. jump: at the end of a To Coda measure the performance continues at the first Coda measure after it. Before the jump it is ignored. With no Coda after it, playback carries on to the end. One jump per performance, as for D.C. / D.S.

- [ ] Typed `&coda` / `&tocoda` round-trip through the text editor, and a MusicXML score's Coda / To Coda survive serialize → parse
- [ ] Repeat expansion: after D.S. and after D.C., playback goes from the To Coda measure to the Coda
- [ ] Repeat expansion: To Coda is ignored on the first time through
- [ ] Repeat expansion: a To Coda with no Coda after it plays on to the end
- [ ] Existing D.C. / D.S. / Fine expansion tests still pass unchanged
- [ ] Checked in the browser (playwright-cli): the follow highlight jumps to the Coda together with the sound
- [ ] The OCR prompts write Coda signs as `&coda` / `&tocoda`; the text format document and the prompt contract tests change in the same commit
- [ ] The playback and parsers subsystem docs describe the new behaviour
- [ ] `npm run test` and `npm run build` pass
