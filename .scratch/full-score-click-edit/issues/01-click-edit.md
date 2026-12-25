# 01: Click a note in the full score to edit it

**What to build:** 「点击编辑」 works in 总谱 as in 单声部: with it on, a click on a note opens the same card, which says whose note it is; confirming changes that part only.

**Status:** resolved

**Decided:**
- The edit goes to the part in its own key (`partEdits`), so a transposed 总谱 stays transposed and 单声部 shows the same change.
- With edit mode on a click edits, with it off a click plays from there, as in 单声部.
- A bar an instrument rests all through stays out of reach, as in 单声部: that is 文本's job.

- [x] The note clicked is the note changed, in every row, with `[N]` blocks, a pickup and key changes before it
- [x] Transposed scores and transposing instruments: the page shows what was picked, the sound follows
- [x] The other parts do not change; 单声部 shows the edit
- [x] Phone width; `npm run test` and `npm run build` pass

## Comments

Done on `feat/full-score-click-edit`.
