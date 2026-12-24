# 02: Hide the sidebar

**What to build:** a button that hides the left sidebar in the tool and one that brings it back, so the score gets the whole width.

**Status:** resolved

**What is there already:** the score is laid out again when the width of `main` changes (`ResizeObserver` in `App.tsx`), so it should fill the new width by itself.

**Things to settle:** whether the choice is remembered for the next visit; what the phone layout does, where the sidebar sits above the score.

- [x] Hide and show with one click each; the way back is always visible
- [x] The score fills the new width, in 单声部 and 总谱; playback goes on without a jump
- [x] Usable by keyboard, with a label a screen reader can read
- [x] `npm run test` and `npm run build` pass

## Comments

Done on `feat/feedback-2026-12`. The button is the first one in the bar above the score. Decided: the choice is not remembered, and opening another score after 重置 shows the sidebar again; on a phone the same button folds away the options above the score.
