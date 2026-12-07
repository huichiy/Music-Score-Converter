# 07: A MIDI file's tracks can be chosen as parts

**What to build:** a 中阮 player given a MIDI file of the whole ensemble can pick their own track from the part selector, and the part they picked before (我的声部) is chosen automatically on later MIDI files. Today only the track with the most notes is read, the part selector is hidden for MIDI, and the remembered part is never applied. Spec: `.scratch/score-fidelity/spec.md` (stories 31–37).

**Blocked by:** None (can start immediately)

**Status:** resolved

Decisions (from the spec, and the 2026-12-07 breakdown review):
- One ticket, not split: listing parts without switching would show a selector that does nothing.
- Every pitched, non-empty, non-drum track is a part, named by its track name, else its instrument name, else a numbered fallback.
- The default part is chosen the same way as for MusicXML: remembered part first, then melody scoring.
- The part selector shows when there are two or more parts; a single-track file behaves as today.
- Choosing another part re-reads that track from the file already loaded (no second file read) and goes through the same one-commit load path as MusicXML; title, key, meter and tempo stay.
- A file whose tracks are all empty gives the same friendly error as today. Drum tracks are left out (turning them into X parts is out of scope).

- [x] File-loading test (injected MIDI reader): a multi-track file lists every pitched track, named as above, with drum and empty tracks left out
- [x] File-loading test: the remembered part wins when it matches; otherwise melody scoring picks the default
- [x] File-loading test: switching part returns the other track's notes with the same title, key, meter and tempo
- [x] File-loading test: a single-track file shows no selector; an all-empty file gives today's friendly error
- [x] Picking a MIDI part by hand saves it as 我的声部, the same as for MusicXML
- [x] Checked in the browser (playwright-cli): the selector appears for a multi-track MIDI file and switching shows the other track's notes
- [x] The parsers subsystem doc and CLAUDE.md's My Part section cover MIDI
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-07 review (Opus): every box met (browser check by the implementer on a 2-track file: selector, switch, 我的声部 saved and re-picked). Fixed: `decodeMidiText` (added beyond the ticket) read Latin-1 names as GBK, so `Flûte` became `Fl鹴e` and `Für Elise` `F黵 Elise`; GBK is now believed only where a Latin-1 name can't be meant (pinned by tests, incl. traditional 揚琴 and a lone 笙). Two tracks with the same name (unnamed tracks both say "acoustic grand piano") now get ` (音轨 N)`; a shared slot name becomes plain `音轨 N` so it stays generic. A track `midiToJianpu` can't follow on load says 「MIDI 文件无法读取」 again instead of a raw exception.
- Checked: `parsedMidi` is replaced by every file load (null for MusicXML / ABC), cleared by OCR (`fresh`) and reset, and kept by the text editor exactly like `parsedXmlDoc`; a part change only re-reads the kept Midi. Key / meter / tempo are the header's (tonejs merges every track's meta events), so they stay across switches.
