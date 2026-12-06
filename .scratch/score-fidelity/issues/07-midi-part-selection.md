# 07: A MIDI file's tracks can be chosen as parts

**What to build:** a 中阮 player given a MIDI file of the whole ensemble can pick their own track from the part selector, and the part they picked before (我的声部) is chosen automatically on later MIDI files. Today only the track with the most notes is read, the part selector is hidden for MIDI, and the remembered part is never applied. Spec: `.scratch/score-fidelity/spec.md` (stories 31–37).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Decisions (from the spec, and the 2026-12-07 breakdown review):
- One ticket, not split: listing parts without switching would show a selector that does nothing.
- Every pitched, non-empty, non-drum track is a part, named by its track name, else its instrument name, else a numbered fallback.
- The default part is chosen the same way as for MusicXML: remembered part first, then melody scoring.
- The part selector shows when there are two or more parts; a single-track file behaves as today.
- Choosing another part re-reads that track from the file already loaded (no second file read) and goes through the same one-commit load path as MusicXML; title, key, meter and tempo stay.
- A file whose tracks are all empty gives the same friendly error as today. Drum tracks are left out (turning them into X parts is out of scope).

- [ ] File-loading test (injected MIDI reader): a multi-track file lists every pitched track, named as above, with drum and empty tracks left out
- [ ] File-loading test: the remembered part wins when it matches; otherwise melody scoring picks the default
- [ ] File-loading test: switching part returns the other track's notes with the same title, key, meter and tempo
- [ ] File-loading test: a single-track file shows no selector; an all-empty file gives today's friendly error
- [ ] Picking a MIDI part by hand saves it as 我的声部, the same as for MusicXML
- [ ] Checked in the browser (playwright-cli): the selector appears for a multi-track MIDI file and switching shows the other track's notes
- [ ] The parsers subsystem doc and CLAUDE.md's My Part section cover MIDI
- [ ] `npm run test` and `npm run build` pass
