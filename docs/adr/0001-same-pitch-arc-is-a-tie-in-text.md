# In the text form, an arc over two notes of one pitch is a tie, even when the source drew a slur

The text editor has one arc symbol, `( … )`, and printed jianpu draws ties and slurs as the same arc, so `( 1 1 )` has to mean one of them. We chose tie: it is how players read that arc, and it is the only way to type a short tie (`( 5/ | 5/ )`). The cost is a MusicXML slur over two identical notes, such as a string bowing mark where both notes are played in one bow. On screen it looks the same as a tie. After the text editor's 应用 it comes back as a tie: two notes become one held note that sounds once (score-fidelity, 2026-12; `docs/JIANPU_FORMAT.md`, the `( 1 1 )` note).

**Considered Options**

- **A separate text spelling for "slur over repeated notes."** Rejected for now: it is new syntax that the OCR prompts, the format document and their contract tests must all carry from then on. Nobody has yet brought a real score where the loss mattered.
- **Leave such pairs out of the text.** Rejected: losing the arc silently is worse than a documented change.

Reopen this when a player's real score hits it, for example an 二胡 part whose bowing turns repeated notes into held notes after 应用. The fix would be that separate spelling, decided through `/grill-with-docs`.
