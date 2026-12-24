# Full score (总谱)

Approved by the user on 2026-12-24 from the sketch `docs/handoffs/2026-12-24-full-score-sketch.png` (main checkout, gitignored): "两个乐器以上才括，草图可以，开始做总谱". Both halves were asked for: A (see, play, export) and B (edit as text).

## Why

Today a file with several instruments shows one part at a time. A player who wants to know what the others do, or a leader who reads the whole piece, has to switch parts and remember.

## What the user gets

**A. See, play, export**

- A switch 单声部 | 总谱 in the sidebar, only when the file has two parts or more. A new file opens in 单声部.
- In 总谱, every ticked part is one row; the rows of one system share their barlines, and notes that sound together stand exactly above each other (digit over digit).
- The part's name stands left of its row, on every system.
- Parts are ordered by family: 吹管, 弹拨, 打击, 拉弦, 人声, 其他; inside a family the file's order stays. A family with two or more ticked parts gets a bracket. One part alone gets none. 其他 never gets one.
- Barlines run through the rows of a bracketed family and stop between families; the line at the left edge joins all rows.
- Tick boxes under family headings choose the parts. At least one stays ticked. A part that is not ticked is neither drawn nor heard.
- Playback plays all ticked parts together and marks the sounding note in every row. Clicking a note starts there.
- Transposition, 每行小节数, dark mode and PNG / JPEG export work in 总谱.
- Notes are not edited by clicking in 总谱. The click-edit button is off there with the hint 「要改音符就切回单声部，或用「文本」」.
- An edit made in 单声部 is kept when the user switches part or goes to 总谱. (Until now switching part threw it away.)

**B. Edit as text**

- The 文本 button in 总谱 opens all ticked parts in one text: the header lines once, then for each part a line `[笛子]` and that part's text as today.
- Every part must have the same number of bars. If not, saving is refused and the message names the part and both numbers: 「[二胡] 有 7 小节，[笛子] 有 8 小节。每个声部的小节数要一样」. A missing, repeated or unknown `[name]` line is refused the same way, naming it.
- A bar whose length differs from the same bar in the other parts can be saved; a notice names part and bar: 「[二胡] 第 3 小节是 3 拍，其他声部是 4 拍」.
- The live preview shows the full score; the caret's note is marked, and clicking a note in the preview moves the caret.

## Decisions made for the user (say so in the report)

1. Marks that belong to the whole piece (repeats, endings, D.C. / segno, double lines, meter, new-line breaks) are taken from all ticked parts together, the topmost part winning a conflict. Repeats and lines are drawn in every row; endings, signs and the words that steer the piece only above the top row. Other words ("pizz.") stand above the part they were written for.
2. Whole-bar rests are always drawn bar by bar, never as one long block, so bars line up.
3. A part with fewer bars is filled with rests at its end. In playback a bar lasts as long as its longest part, so an error in one part cannot push the others out of step. The single-part view keeps its rule: nothing is padded.
4. A transposing instrument (MusicXML `<transpose>`, e.g. clarinet in B♭) sounds at its real pitch in 总谱. Its digits do not change: written 1=C for a B♭ clarinet is concert 1=B♭. The header shows the key most ticked parts share (the first on a tie); a part in another key shows its own `1=X` at its first bar.
5. A long score is exported as several pages: each page holds as many whole systems as fit an A4 shape, at least one. One page is one image as today; more are a `.zip` of `…_1.png`, `…_2.png`.
6. No saving between visits: a reload starts over, as today.

## Limits, unchanged

One staff and one voice per part (a piano's left hand is not read). Drum tracks of a MIDI file are not parts. OCR results, ABC files and text have one part, so no 总谱.

## Approaches

- **One renderer with a grid (chosen).** The present layout engine draws each part's line; a shared grid says where every bar and every beat stands. Slurs, ornaments, tuplets, grace notes and their collision rules are used as they are.
- A second renderer for the full score: simpler at first, but two copies of the slur / ornament rules drift apart. This repo's rules forbid it.
- Drawing the parts separately at equal bar widths: cheap, but notes do not line up.

## Must not change

A score viewed as a single part keeps its SVG byte for byte, its text and its playback events.
