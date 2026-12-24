# 03: 「你的網站不能變節奏」 (the site cannot change the 节奏)

**Status:** resolved

**Reported as:** 「你的網站不能「變節奏」」, nothing more. 节奏 can mean three things:

1. **The speed of the whole piece.** Possible today, but easy to miss: a slider without a word beside it, 0.5× to 1.5×, not a number in BPM. The written tempo changes only through 「文本」 (`Tempo: 96`).
2. **A speed change in the middle of the piece** (慢板 → 快板, rit.). Not possible: a score has one tempo from start to end (`tempoStr`, `usePlayback.ts`).
3. **The length of a note** (1 beat → half a beat). Possible today through 「点击编辑」 in 单声部, or 「文本」.

**Needed from the reporter:** which of the three, with the piece it happened in if there is one.

## Comments

Done on `feat/feedback-2026-12` without knowing which meaning was meant: 1 has a label and the BPM now, 2 is new (`♩=120` in the text, read from MusicXML / MIDI / ABC, drawn and played), 3 was possible already. Not done: a gradual rit. (free text, no speed of its own).

Answered 2026-12-25: meaning 1, as practice speed (start at 90, work up to 180). The slider stopped at 1.5 times the written tempo, so it could not do that: the speed is now set in BPM, 30 to 240 (typed, by steps of 5, or with the slider), with 「原速」 to go back.
