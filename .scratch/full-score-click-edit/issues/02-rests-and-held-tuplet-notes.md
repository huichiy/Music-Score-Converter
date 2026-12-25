# 02: Rests that can be clicked, and held tuplet notes struck once

**What to build:** what 01 and the text editor left open.

**Status:** resolved

- [x] A click on one `0` of a whole-bar rest edits that beat, in 总谱 and 单声部; the other beats stay rests
- [x] A note held over a quarter's place in a tuplet is written `-~` (a half `-~-`) and is no longer struck again after 应用
- [x] A short first bar that is no pickup does not become one when a part is edited (a part one bar shorter was moved a bar on)
- [x] A full-score screenshot in the README
- [x] `npm run test` and `npm run build` pass

## Comments

A `[N]` block in 单声部 is drawn as one sign, so it has no beat to click: 总谱 draws its bars one by one, there they can be.
