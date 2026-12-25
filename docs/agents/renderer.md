# Renderer

The SVG layout engine (`src/lib/renderer.ts`): what `renderJianpuSVG` draws, where, and the index spaces its output carries. Rules marked *(Architecture Rules)* are stated with their reasons in CLAUDE.md's table.

## renderJianpuSVG Signature
```ts
function renderJianpuSVG(
  measures: Measure[],
  keyStr: string,
  timeStr: string,
  titleStr = "Untitled",
  containerWidth = 540,
  tempoStr = "",
  isDark?: boolean,
  measuresPerLine = 0,
): string
```
- `measures` — array of `MeasureArray` (note objects) or `{ _multiRest: N }` blocks
- `keyStr` — e.g. `"C"`, `"G"`, `"Bb"`
- `timeStr` — e.g. `"4/4"`, `"3/4"`, `"6/8"`
- `titleStr` — score title, SVG-escaped internally
- `containerWidth` — `mainContentRef.current.clientWidth` *(Architecture Rules)*
- `tempoStr` — BPM string e.g. `"120"`, empty string if no tempo
- `isDark` — overrides the runtime theme check; the text editor's preview pane uses this to keep colours consistent with the app theme
- `measuresPerLine` — `0` = auto (wrap by width, the original layout); `N` = fixed N per line, justified (see **Measures per line** below). App callers pass the store's `measuresPerLine`: `useFileHandler` routes every render through its `renderScore` helper, and `EditTextOverlay` passes it to the preview

## Key Rendering Rules

### Whole-measure rest
Strict check `isWholeRestMeasure()` (renderer.ts): `measure.length === 1 && measure[0].rest && measure[0].type === "whole"`. MusicXML `<rest measure="yes">` is forced to `whole` whatever its duration says.
- Renders as `0` symbols **by meter** (`wholeRestSymbols`, meter read by `parseMeter`, so a `_timeSig` changes it from that measure on): one per beat — `0 0 0 0` in 4/4, `0 0 0` in 3/4; 2/2 four; compound 6/8 / 9/8 two / three **dotted** `0`s (duration dot after each); 5/8 five with one underline each, 3/16 three with two (the underlines of a short rest)
- Mixed-rest measures (partial rests) go through normal note rendering
- A lone whole rest shares the closing code with every other measure (barline, repeat sign, volta, direction, dynamic, hairpin); an early `continue` there drops them. It has no `data-m` and does **not** advance `origIdx`; its `0`s sit in `<g class="jn-rest-group" data-rest-m="…">`

### Multi-measure rest collapsing
`collapseRestRuns()` in `src/lib/renderer.ts` — collapses 2+ consecutive whole-measure rests into `{ _multiRest: N }` bracket block. The predicate is the exported `isCollapsibleRest()`: the strict check above **minus any marked rest** — an ornament on the rest note, `_volta`, `_timeSig`, `_key`, `_repeatStart`, `_repeatEnd`, `_dynamic`, `_wedge`, `_directions`, `_doubleBar` (the marking would vanish inside a `[N]` block). `editor.ts` (`computeOrigIdxMap`, `serializeToText`'s `[N]` auto-collapse) **imports** this predicate *(Architecture Rules: one copy)*.

A `{ _multiRest: N }` whose N is below 1 or not a number is a block of no length: `blockLengthOf()` reads it as 0 (renderer and `computeOrigIdxMap` share it) and the renderer drops it before line planning, so it costs no width, slot or line break.

**Two index spaces, don't mix them:**
- `data-m` = renderer `origIdx` (whole rests skip, a `[N]` block adds N). A whole rest's `0`s have no `data-m`: they are `data-b` (the beat) inside a `data-rest-m` group, a click target in edit mode only. Anything that turns a clicked note's `data-m` into a `currentMeasures` index goes through `measureIdxFromOrigIdx()` (editor.ts) — Route A does. Playback events carry `origIdx` too.
- `data-rest-m` = index into the array the renderer was **given** (before collapsing); a collapsed run (and its `[N]` block group) is keyed by its first measure. `collapseRestRunsIndexed()` returns that mapping; the text editor's `restMeasureIdx` uses `restRunStart()` to match.

### Beat-boundary beaming
Pre-compute cumulative beat positions per measure. Only connect beaming underlines when adjacent notes are in the same beam group: `beamGroupLength()` = `4 / beatType` for simple meters, **1.5 (three eighths) for compound /8 meters** (6/8, 9/8, 12/8 — any `/8` whose numerator divides by 3). `beamGroupOf()` adds `1e-9` before flooring — tuplet sums are inexact (six sextuplet 16ths = 0.9999999999999999).

### Extension dashes
`dashStep = (noteWidth - numXOffset) / (extraBeats + 1)` — evenly spaced, accounts for accidental offset. `extraBeatsOf()` is the one count of marks after the digit: half 1, dotted half 2, whole 3, **dotted whole 5** (6 beats = the digit plus 5, not 3); a rest draws `0` instead of `-`. The duration dot is drawn only when there are no marks (`extraBeats === 0`), so the dash drawing and the dot cannot disagree.

### Octave dots
- **One dot per octave, never capped.** Above: start `currentY - 18`, step −6 per dot. Below: start `currentY + 10` (+4 per beam line after the first, so a 16th's second underline doesn't cut the dot), step +6. Chord notes use the same rule from their own baselines (−14 / +6); grace notes too, at 5px spacing since the glyph is smaller. Rests, tie dashes and X draw none (`drawsOctaveDots`); a short tie's digit (see **Short ties**) draws its pitch's dots like any note; an articulation mark rides above the topmost dot (6px per octave).
- The cap used to be ±2 in all three places, which **silently drew the wrong pitch**: a 大提琴 / 革胡 / 大阮 part sits three octaves below the tonic routinely, and `octave: -3` rendered zero dots — indistinguishable from the tonic octave. Grace notes were worse: capped at one dot, so even ±2 was wrong. Don't reintroduce a cap.
- Chord notes: rows are 16px apart + **6px per octave dot** (`Math.max(0, cn.octave)` above / `Math.max(0, -cn.octave)` below) — without this the dots land on the neighbouring chord digit. The first row starts below the beam lines (`getBeamingLines × 4`) **and** below the melody note's own low-octave dots (`-octave × 6 + 4`). A tied chord draws one `-` per row (no digits, accidentals or dots — they would read as a new attack); a short-tie continuation draws its rows as digits with dots (no accidentals); a rest draws no rows even when an edit left stale `chordNotes`.
- `chordRowsOf()` is the one place that computes the rows: `renderNote` draws from it and `chordExtent()` reads its height, so a line's deepest chord stack pushes the **next line** down (`lineChordExtra`) and the dynamic text / hairpin below it by exactly what was drawn.

### Dizi ornaments (笛子装饰音)
`note.ornaments` (`ornaments.ts`), drawn by `renderOrnaments`, each in its own `<g class="jn-orn jn-orn-ID">` with no `data-m`: never a click or seek target. `ORNAMENT_INK` is the one table of where each goes and how big it is; the drawing, the note's room, `aboveOfNote` and `marksOfNote` all read it (through `placeOrnaments`). Only tr, 又, 丁, 飞, T, K, TK are text (`textLength` holds each to its box); the others are lines and paths. A note draws what `allowedOrnaments` lets it keep, except that `ornamentsByNote` moves the after marks of a held note to the last tie that continues it, over barlines and line breaks (they come at the end of the sound; the data stays on the struck note). A rest or a `[N]` block ends the hold.

- **Above the digit** (tr 又 丁 波音 花舌 飞 T/K/TK 泛音, and 剁音 always on top): stacked upwards in the table's order from `STACK_FOOT` (17 above the baseline), or from 2px over the octave dots or the articulation when those reach higher. A mark wider than the distance to the nearest neighbouring digit (波音 or TK on 16th triplets) is drawn narrower, so two side by side do not touch.
- **Before the digit** (上滑 下滑 上历 下历): in a `lead` of their own in front of the note. The first starts `BEFORE_GAP` into it, clear of a barline. The grace note, accidental and digit start after it.
- **After the digit:** 赠音 hangs right of the note's ink (its digit, dot or last dash); 换气 ∨ stands midway between that ink and the next digit (a grace note's counts) or the barline (a repeat end's dots), at the height of the marks above; in a narrow slot it only stays 1px clear of the ink (a 赠音 arc too) and of the slot's end. They add a `tail` to the slot only when the note has not that much free (a 16th does, a quarter does not), and keep `REPEAT_END_KEEP` left of a repeat end's dots. A whole-rest bar's ∨ follows its last `0`.
- **Rooms** (`roomOf` / `roomsOf`) are fixed widths, never stretched, counted in line breaking and justification. A beam underline that begins or ends at the note, a tuplet bracket, a slur and a tie arc are placed from the note itself, not from its rooms; a connected underline runs through them.
- **Arcs and brackets go above the ornaments, not the other way round.** A slur or tie arc is raised to `ARC_OVER` above the highest ornament under its piece on that line (`OpenArc.over`), a tuplet bracket's line to `TUPLET_OVER` above (its end hooks hang 5). With one mark over a note, a slur stays where it was. Everything else goes by touch (`settleArc`): an arc that comes within `ARC_AIR` (0.5) of any ink in `lineInk` (articulations, octave dots, ornaments, a resting word label) is raised to `ARC_OVER` above it and redrawn in place. An accent over an octave dot at a slur's end asks for it; the same accent under the middle of the bow does not. It runs when the arc closes, so signs, words and brackets see the arc as raised, and again when the line is complete, for what stands after the arc (`settleArcs`). An arc still open counts as high as the marks under it so far ask (`openBase`); a mark further on that raises it later can still bring it into a sign already placed.
- **Room above:** the boxes go into `above` (Segno / Coda signs lift over them; a lone word label goes by the ink itself, `loneWordsRise`) and into the marks under the measure number and volta label. A note whose stack, with whatever is raised over it, passes the sign's ceiling (`ceilingAt`: 52, 50 under a hairpin, 43 under a volta line or the header) takes **headroom** like a sign.

### Note width: grace room and accidental column
`noteWidthOf` = `noteWidths[type]` × 1.5 if dotted × `tupletFactor` + `ACCIDENTAL_ROOM` (8) when the note has an accidental column + `graceRoomOf`. Ornaments before or after a note add rooms outside this width (**Dizi ornaments**).
- **Accidental column:** a note whose own accidental OR any chord row's accidental is set (`hasStackAccidental`; never a tie or rest) draws every accidental at +2 and every digit at +10 (otherwise the digit sits at +2), so a double stop's digits line up and the accidental never touches the barline.
- **Grace room:** a 倚音 gets `GRACE_ROOM` (14, +4 when it carries an accidental) at the note's left edge, **inside** the note's own width, so it never hangs onto the previous measure or the margin. The main digit moves right by that room and a slur starts after it. A tied note or rest has no grace note (`drawsGrace`). Both widths are inside `noteWidthOf`, so line breaking and justification count them.

### Repeat signs
- `_repeatStart`: thick + thin line + two dots, advances `currentX` by 12px (so `measureStartX` is captured before it, *Architecture Rules*).
- `_repeatEnd`: two dots + thin + thick line, drawn after notes, in place of the normal barline *(Architecture Rules)*.
- The sign stands inside the bar's last slot (`REPEAT_END_KEEP`, 10 left of the barline). A last note whose digit or duration dot comes within 1px of the dots (a 16th or shorter, a triplet eighth) gets a `tail` of what is missing (`roomOf`); any other note has the room and nothing changes.

### Double barline
`_doubleBar` (never drawn on the last bar or beside `_repeatEnd`): the bar's normal barline, then a second thin line `DOUBLE_BAR_GAP` (4) to the right, where the next bar starts; its width is fixed, not stretched (`doubleWidthOf`). Both stand before the next bar's `1=X` / time-signature label. When the next bar starts with a repeat sign and no label, that sign replaces the pair: nothing is reserved, and the second line is drawn only if the next bar wraps (`replaced`, drawn by `wrapLine`); a planned line keeps its 4px free (`ItemWidth.atEnd`), so it ends flush with the others.

### Header and tempo
All three header lines sit above the first measure number: title y=30, `Key: 1=X   Time: N/M` y=54, `Tempo: ${tempoStr}` y=71 (only when a tempo exists). `paddingTop` is `100` with a tempo, `80` without, and the first staff baseline is `paddingTop + 20` = y 120 / 100; its measure number sits at baseline − 30 (90 / 70), so both lines clear it. Unicode music symbols (♩) not supported by Inter font — use plain text.

### Fonts and escaping
Every `<text>` uses `FONT_FAMILY` (Inter + system fallbacks): Inter is only guaranteed on the page, not inside the exported `<img>`, so a bare `font-family="Inter"` exported in serif. Every user-derived string in the SVG (title, key, time, tempo, `_key`, `_timeSig`, `_directions`, `_dynamic`) goes through `escapeSVG`.

### Dynamic markings
Rendered at `measureStartX + 2`, `currentY + 22`, italic, font-size 12.

### SVG height
`totalHeight = Math.max(currentY + 40, maxBottomY + 8)` *(Architecture Rules)*; `maxBottomY` is the bottom of the deepest chord stack (+ its dynamic).

### Direction marks: Segno / Coda signs, D.C. / D.S. text
A bar's `_directions` is a list; `classifyDirection` (`directions.ts`) picks each one's placement; the label text is not tested again.
- **`segno` and `coda`** mark where the music jumps **to**: a sign at the bar's **start**, never words. `renderSign` draws it as shapes in `svgColor`, 14×14 (`SIGN_SIZE`), in `<g class="jn-sign jn-segno|jn-coda">` with no `data-m`. Never the characters 𝄋 / 𝄌: most fonts have no glyph, and a PNG export would show an empty box.
- **Everything else** (`fine`, `dc`, `ds`, `tocoda`, unknown words) marks where the music leaves: italic text at `currentX - 4`, `currentY - 20`, text-anchor end. `spellSigns` prints a 𝄌 / 𝄋 inside such a label as `Coda` / `Segno`, or drops it when the label has that word already (`𝄌 To Coda`).

**A lone label** rests at baseline − 20 unless something reaches into it there (`loneWordsRise`): a second octave dot, an articulation, a tuplet bracket, an ornament or a short tie arc. Marks are read one by one (`lineInk`), not by their note's outline: a dot beside the label leaves it. A slur stays above a resting label, and where its end comes down close it is the slur that goes up, by 1 (`settleArc`). A label lifted by something else goes over the slur too, and is then placed as the words of a bar with several directions are.

**Several on one bar** (`_directions.length > 1`): the signs stand side by side in list order (`SIGN_GAP` apart, one common height) and the words make one `<text>` at the bar's end, the second and later in `<tspan dx>`. Words too wide for their bar (a 2/4 bar with "To Coda" and "D.S. al Coda") stand one above the other instead, `WORDS_LINE` apart, in list order from the top, each its own `<text>` ending at the barline: side by side, the first would sit over the bar before and be read as that bar's. A bar with one direction draws exactly as before. The box of the words is reckoned (`WORDS_CHAR_WIDTH` per letter) and, like a sign, lifted over whatever the line already holds under it (`lineAbove`: earlier bars' marks, signs and words), taking headroom when there is no room. Words that reach a volta's `N.` label stay under it, and the line moves down for them as it does for a mark (**Headroom**). A single line still wider than its bar runs left of its bar as far as the measure number at the line's start; with less room than that it is squeezed (`textLength`), never below `WORDS_SQUEEZE` (0.75) of its width, and then runs on past the bar's end. A box that passes the end of its bar is `carried`, and the next bars' signs and words clear it.

Sign placement:
- Left edge at `measureStartX + 2`, plus `labelShift` (the measure number's width at a line start, shared with the volta label), plus the volta's `N.` label where one is printed. It never moves further right: over a later beat it would mark the wrong place to jump to.
- Its bottom rests at baseline − 20 and lifts 2px above whatever is drawn under it (`signRise`). The bar loop collects that as `above` (`Above`: x range + height): `aboveOfNote` for octave dots, articulation and grace note; tuplet brackets, slurs and tie arcs where they are drawn, plus arcs still open at the bar's end.
- Its top has to stay at baseline − 52, − 50 when the line above carries a hairpin (which reaches 53), or − 43 under a volta line (at 44) and under the header text on the first line (`headerRight`, an estimate). A bar that needs more gets **headroom**.

### Headroom: a line with no room above moves down
Four things ask for it, besides a tall stack of ornaments (**Dizi ornaments**). Each takes what is lacking and nothing when the marks do not touch, so a line with none of them is drawn byte for byte as before.
- **A crowded Segno / Coda bar:** the sign's top over its limit above.
- **The words of a bar with several directions:** their top over the same limits, or over a volta's `N.` label.
- **A mark on a note under the measure number or a volta's `N.` label** (`marksUnderLabel`): an articulation, the third octave dot or higher, a grace note four dots up. `marksOfNote` lists them one by one and `ARTICULATION_INK` holds each articulation's size. When one comes within 1px of the label, everything of that note under the label goes below it. A mark that rides above the label (a fermata four dots up over a one-digit number) asks for nothing. An accent or marcato needs this from one dot up, a fermata from one under a number and two under a volta label.
- **An arc passing over a volta label** mid-line, a slur or a tie arc lifted over octave dots (`arcOverLabel`): its height over the label's width, so an arc that only passes near the label with its low end asks for nothing.
- **The header over the first line:** its lowest text ends about 43 above the baseline, as far as `headerRight`. Signs, words and ornaments stop there by their ceiling (above). Octave dots, articulations, grace dots, arcs and tuplet brackets that reach higher move the line down by what is missing (`clearOfHeader`). A volta line (baseline − 44) starting under the header moves the whole line, itself included, `VOLTA_UNDER_HEADER` (4) down (`Headroom.header`). In such a bar the marks and arcs go under that line, so their share is not reduced by the 4.
- A line's baseline moves down; later lines follow and the SVG grows by the same. Only y changes, for the whole line: x, widths and the index spaces stay.
- A volta line and its label stay at the y they had, so on a moved line they are that much higher above the notes (every volta on the line, so a bracket that runs on stays joined).
- The measure number moves with the line by the sign's share only, and stays put for a mark or an arc. A sign and a mark under the number on one line therefore add up; a mark or an arc under a volta label only needs the line that far down (`down = max(sign + number, volta)`, the number moves by `sign`).
- The need is only known after a line's bars are drawn, so `renderJianpuSVG` calls `drawScore` once to collect `lacking[line]` and, if any line lacks something, a second time with `headroom[line]`. Don't replace this with a separate measuring pass: it would be a second copy of the layout.
- Drawing twice costs about 3 ms on 300 bars, and only a score with such a line pays it.
- Slurs that start on a label are not a headroom case: their start moves (**Arcs and the labels at a bar's start**).

### Route B v3: volta / tuplet / temp time signature (renderer)
- **Volta `{N}`** — horizontal bracket at `currentY - 44` from `measureStartX` to measure end, wrapped in `<g class="jn-volta">`; hook + `N.` label only drawn when the previous measure's `_volta` differs (consecutive same-number measures join into one visual bracket; line wraps break it naturally). At a line start the label shifts right of the measure number it would otherwise sit on. A hairpin reaches baseline + 35, so a line carrying one pushes the next line down by `HAIRPIN_CLEARANCE` (8) to keep the next volta bracket off it.
- **Tuplet `~N`** — note durations (beam `cumulative` AND pixel widths) are multiplied by `tupletFactor(n)`: `2→3/2`, a power of two from 4 up `→3/4` (compound-meter quadruplet 4:3, octuplet 8:6), else `pow2floor(n)/n` (3→2/3, 5→4/5, 6→2/3, 7→4/7). Bracket + italic digit drawn above the group in `<g class="jn-tuplet">` at `currentY - 28`. A group closes after `tupletLen ?? tuplet` notes (a quarter + eighth triplet is 2) and never crosses a barline. A group that begins a line starts its bracket right of the measure number (`labelShift`, as the volta label does), and the digit is centred on what is left; notes and widths do not move. With less than 12px left (32nds beside a three-digit number) the digit is drawn alone, without lines. A group with a tie arc over any of its notes (inside it, or coming in or leaving) that runs where the bracket is (not one lifted clear above it) has its bracket lifted above that arc, and above a slur over the same notes; it then starts right of a volta's label too, and takes headroom if it passes the ceiling.
- **Temp time sig `@N/M`** — `meter` / `beamGroup` are `let` and update at the top of the measure loop from `_timeSig` (read by `parseMeter`); a bold `N/M` label is drawn before the measure (`timeSigWidthOf`: 24px, +8 per character past `N/M`, so `12/8` doesn't run into the first note; added to `measureWidth` too). Affects beat grouping and the whole-rest symbols from that measure on.
- **Key change `_key`** — bold `1=X` label drawn before the time-sig label (+32px, `fixed` width in line planning).
- **Tempo change `_tempo`** — `♩=N` after the time-sig label (`tempoWidthOf`, fixed width; `renderTempo` draws the note as shapes, because few fonts have the sign). In a full score only the top row draws it; the others keep the room.

### Arcs: slurs and ties
`scoreArcs()` (`slurs.ts`) is the ONE pairing of every arc a score draws: `{ slurs, ties, textTies }`. The renderer draws from it and the text serializer writes from it, so the score and the text never disagree about which notes an arc joins. All maps are note → note. The renderer reads `slurs` and `ties`; the serializer writes `slurs` as `( … )` and `textTies` as `( 5/ | 5/ )`. `textTies` is `ties` plus the continuations of a beat or more that are not a whole number of beats (a dotted quarter): the score draws those as `-`, but in text every `-` is one beat, so they are written `( 5 | 5. )` (parsers.md, Writing ties). Same pairing walk, one more predicate.

### Arcs and the labels at a bar's start
A slur is as high as the measure number and a volta's `N.` label, so its piece on a line starts at `labelEnd` or later: right of the number at a line start, and right of the label on a bar that prints one (mid-line too). `clearLabels` applies it to an arc that starts in the bar and to one continued from the line above; the sign uses the same `labelEnd`. A tie arc does this only when it is lifted over a second octave dot; a plain one passes below. Only the arc's start moves. `arcSpan` keeps every piece at least 8px long, so an arc that closes on a line's first note is a short arc right of the number, never a backwards one.
- An arc that comes from an earlier bar and passes over a mid-line volta label cannot be moved along: its line moves down instead (**Headroom**).

### Slurs
The model has one arc at a time and no slur numbers. `scoreArcs().slurs` is the ONE list of drawable slurs, start note → stop note: a start only counts when the next slur event after it is a stop, so a start that never closes (its end was edited into a rest, or lives in a voice we don't convert) can't trail across every line or be closed by a later, unrelated slur. Renderer and serializer both draw / write from it, applying a note's stop **before** its start *(Architecture Rules)*: a note that ends one slur and opens the next (`<slur stop/><slur start/>`) draws both arcs, and the serializer writes `( 1 ( 2 ) 3 )` — note 2 closes the first slur and opens the second. A slur that crosses a line break is closed at the line end (also through a multi-rest block) and resumed at `startX + 22`, right of the measure number (further right beside a volta label), at least 8px long.

### Held notes (a tie that is not a whole number of beats)
A 增时线 `-` is always one beat, so a tie continuation that is not a whole number of beats is drawn the jianpu way: **the digit again** (an X as `X`; its 减时线 beam underlines and duration dot from the usual code) **under a tie arc** from the note it continues. It is by LENGTH: `isDrawnTie` (`slurs.ts`) = `noteBeats(note)` not an integer, so an eighth, a dotted quarter and a triplet quarter count. Whole beats keep drawing `-` (one per beat, `extraBeatsOf`), and so does a tie with nothing to continue (after a rest, a multi-rest block, or at the score's start). A later ending's opening hold (`{2}` after a `{1}` since the last `|:`) stays a dash too, with no arc from the ending before it: it holds the note before the first ending, which is what playback sounds (a bar with a tuplet keeps its text arc, `textTies`). One arc per link: `5.⌒5.⌒5.`.
- **Pairing:** `scoreArcs(measures, keyStr).ties` maps the last digit before (across a barline too) → the drawn continuation: the note right before, or the one before a whole-beat `-`, so `5 - | 5/` is one arc from the first 5 over the dash. The held note (the last one that is not a tie, not the link before: a link may name no chord and a later one name it again) must be the continuation's pitch by `sameTiePitch` (slurs.ts; also the text reader's rule: degree, octave, accidental, and the chord notes when the continuation names any), either as written or **moved into the key now in force** (`pitchInKey`, parser.ts), which is why `keyStr` is passed: after a `1=D` the continuation is the new key's digit under an arc from the old one. A tie with another pitch than the held note stays a dash: playback sounds the held pitch, so a redrawn 5 under an arc from a 3 would lie. (A popup edit of the held note gives the notes tied on to it the new pitch, `withNoteEdited`.) The renderer builds `redrawn = new Set(ties.values())` and passes it to `renderNote`, `drawsOctaveDots`, `chordRowsOf` / `chordExtent`; a continuation that names no chord is drawn with the held one (`heldChords`).
- **The digit is the same `jn-note` text** with the same `data-m` / `data-n` the dash had, so index spaces, the follow highlight and click-to-edit are unchanged (playback is too: a tie continuation is no new event, it lengthens the note it continues). Beaming (`renderBeamingUnderlines`) already treated the tie as a note of its type.
- **Not repeated on the digit:** accidental, grace note, articulation (a tie carries none). Octave dots and chord rows (as digits) are.
- **The arc** is `<path class="jn-tie" …>` (its own class, so `arcs()`-style readers of slur paths don't count it): 24px above the baseline (lifted 6px per octave above the 1st, of either digit, so it clears the dots), flatter than a slur (which may run over it), from 8px right of the first digit's left edge to 3px right of the second's. Like a slur it is closed at the line end and continued after the measure number; an arc that would end at a bar's first digit is a short arc over that digit (right of the barline, at least 8px).

### Measures per line (`measuresPerLine > 0`)
- Requested by an orchestra tester ("五 bar 一行真的丑，求求 4 bar 一行"); Chinese orchestra parts are usually printed 4 per line, so **4 is the default** (`DEFAULT_MEASURES_PER_LINE` in `src/lib/layoutPrefs.ts`, remembered under `jianpu.measuresPerLine.v1`). Auto (`0`) keeps the old wrap-by-width output byte-for-byte; a test pins that.
- `planLines()` runs before the measure loop on the collapsed (`collapseRestRuns`) array, so a multi-rest block counts as one item. A line takes up to N items and **breaks early when the next one would overflow**: narrow screens get fewer per line instead of a shrunken score.
- Each line stretches its `flex` widths (notes, whole-rest, multi-rest block) by `(available - fixed) / flex` so the closing barline lands on `maxWidth`; `fixed` parts (time-sig label, repeat sign) don't stretch. A short **last** line takes the stretch of the nearest full line above it (a one-line score stays natural); a lone measure wider than the line overflows rather than squashing (stretch is never < 1).
- **Line breaks** (`_lineBreak` on a `MeasureArray` or `MultiRestBlock`, a blank line in the text editor; never on the first): `planLines()` splits each section between two breaks on its own, in either setting (`measuresPerLine` 0 = no upper limit, nothing stretched). A score with at least one break is split by `balancedLines()`, one without by `filledLines()`, so every other score keeps its layout. `balancedLines()`: as few lines as the limit and the width allow, then no lone last bar where a split without one fits, then counts as even as the widths let them be, longer lines first (4 where 3 fit = 2 + 2; 7 at most 4 = 4 + 3). A section's short last line takes the stretch of the nearest full line above it; before the first full line, of that one (a two-bar introduction has bars as wide as the lines below it). With no full line anywhere, the longest line (`FILL_FROM` 3 bars or more, not in auto) fills the width and the others take its stretch: 3 + 3 + 2 ends at the edge twice, not half way across; with only one- and two-bar lines the widths stay natural. A break is a line end like any other (`wrapLine`): slurs, ties, voltas, hairpins and measure numbers go on.
- **A break cuts a run of silent bars.** `joinsRestRun()` is the one statement of that: `collapseRestRunsIndexed`, `restRunStart`, `computeOrigIdxMap` and the serializer all ask it. A collapsed block takes its first rest's `_lineBreak`.
- Beam underlines that **connect** to the next note span the stretched width; one that **ends** (a lone eighth, a group's last note) keeps its natural length via `naturalWidth`, otherwise it reads as beamed to its neighbour.

## Shared Grid Rendering (`scoreGrid.ts` + `renderRowOnGrid`)

A bar's first digit stands 8 px off the barline (`BAR_AIR` 6 + the usual 2) (a single part keeps its 2): beside a barline that runs through several rows a digit right against it reads as part of the line.

Full-score rows are aligned on a shared horizontal grid so digits that sound at the same beat share the exact same `x`, while reusing `drawScore`'s slur, tie, tuplet, ornament, beaming, direction and headroom rules without copying them.

### `planGrid` (`src/lib/scoreGrid.ts`)
```ts
export interface GridBar { line: number; x: number; width: number; lead: number; digitAt(beat: number): number; slotEnd(beat: number): number }
export interface ScoreGrid { bars: GridBar[]; lines: number; left: number; right: number }
export function planGrid(rows: MeasureArray[][], timeStr: string, available: number, perLine: number, left: number): ScoreGrid
```
- **Onset walk:** For each bar, collects every note onset across all rows plus every beat inside notes longer than a beat (`extraBeatsOf`, so extension dashes align) and inside whole-bar rests (`wholeRestSymbols`, so `6/8` gets beats `0, 1.5` and `5/8` gets `0, 0.5, 1, 1.5, 2`). Near-equal beats (tuplet sums) merge within `1e-6`.
- **Shared width helpers:** Imports `noteWidthOf`, `digitOffsetOf`, `extraBeatsOf`, `ornamentsByNote`, `roomsOf`, `wholeRestSymbols`, `timeSigWidthOf`, `KEY_SIG_WIDTH`, `RENDER_CONFIG`, `DIGIT_WIDTH`, `DOUBLE_BAR_GAP` and `planLines` from `renderer.ts` (never copies them).
- **Left-of-digit room:** Accidentals, grace notes and before-ornaments take their `rooms[j].lead + digitOffsetOf(note)` **before** the shared digit `x`, so digits align regardless of what stands left of them in any row. Every note's right-of-digit need is clamped to at least `DIGIT_WIDTH` (+5 when dotted with no dashes), so no two digits in a row are closer than their width even in 16th/32nd tuplets.
- **`bar.lead`:** Fixed width at the bar's start before beat 0: `_key` (32, if any row has one) + `_timeSig` + `_tempo` + `_repeatStart` (12).
- **Lines & slack:** Line breaks and stretching are planned by `planLines` on each bar's `{ flex: naturalContentW, fixed: lead + doubleW, atEnd }` (including `_lineBreak`). Line slack is distributed within each bar in proportion to beats (`slack * beat / barEndBeat`), so beat 0 stays anchored and wider beat spans receive proportionally more space.

### `renderRowOnGrid` (`src/lib/renderer.ts`)
```ts
export interface RowLine { svg: string; up: number; down: number }   // y relative to the baseline: ink reaches from -up to +down
export function renderRowOnGrid(row: FullRow, timeStr: string, grid: ScoreGrid, opts: { top: boolean; partIndex: number; isDark?: boolean }): RowLine[]
```
- Calls `drawScore` with an optional grid (`gridOpts`); without a grid, `renderJianpuSVG` is byte-for-byte unchanged.
- Each line is drawn with baseline `y = 0` and flushed into its own `RowLine` after `settleArcs()`, reporting the exact ink reach above (`up`) and below (`down`) the baseline (octave dots, articulations, ornaments, settled arcs, tuplets, signs, words, measure number, volta, beams, low dots, chords, dynamics, hairpins).
- Draws **no** header, barline, repeat sign or double line (those belong to the full-score system assembler); draws measure numbers and voltas **only** when `opts.top` is true (using the same two-pass `headroom` mechanism so voltas and measure numbers clear crowded marks); draws `_directions` as stored on the row.
- Whole-bar rests are never collapsed into `[N]` blocks; their `0`s and all extension dashes stand at `digitAt` of their beats.
- Every note `<text>` carries `data-p="<partIndex>"` alongside `data-m` and `data-n`, and every whole-bar rest `<g class="jn-rest-group">` carries `data-p="<partIndex>"` and `data-rest-m`. `data-m` uses the same `origIdx` sequence as `computeOrigIdxMap(row.measures)` so playback highlighting and cursor sync match even across consecutive whole-bar rests.
- Shared primitives exported from `renderer.ts` so `fullScoreSvg.ts` never copies them: `FONT_FAMILY`, `escapeSVG`, `SVG_COLORS`, `svgColorOf`, `renderHeader`, `renderBarlineSpan`, `renderBarline`, `renderRepeatStartLines`, `renderRepeatEndLines`, `renderRepeatDots`.

### Full-score SVG page (`src/lib/fullScoreSvg.ts`)
```ts
export interface SystemBox { top: number; bottom: number }
export function renderFullScoreSVG(score: FullScore, width: number, measuresPerLine: number, isDark?: boolean): { svg: string; systems: SystemBox[] }
```
- **Name column:** 14 px right-aligned (`<text class="jn-part-name">`), 12 px left of the bracket (`bracketX = systemX - 10`, `nameRightX = bracketX - 12`), repeated left of every system. Column width is the longest name's width capped at `110` px (`64` px when `width < 600`). Names wider than the cap squeeze via `textLength` down to `0.7×` of their width; anything still wider is truncated with `…` (keeping any `textLength` squeeze `>= 0.7`). Names are SVG-escaped after measurement/truncation.
- **Brackets & groups:** Contiguous rows of the same non-`other` family with 2+ rows form a bracketed group; single rows and every `other` row form 1-row unbracketed groups. Each bracketed group gets a 2 px `<path class="jn-bracket">` with 8 px right-pointing hooks at `systemX - 10`, spanning `ys[start] - 18` to `ys[end] + 8`.
- **System line, barlines & repeats:** One thin system line at `systemX` joins all rows (`ys[0] - 18` to `ys[last] + 8`). Barlines run from `18` above each group's first baseline to `8` below its last (broken between families, continuous inside bracketed families). `_repeatStart` draws thick+thin lines over each group at `bar.x + bar.lead - RENDER_CONFIG.repeatSignWidth` and two dots per row (`+8`). `_repeatEnd` draws two dots per row (`-8`) and thin+thick lines over each group at `bar.x + bar.width`. The last bar ends with the final double line (unless `_repeatEnd`); `_doubleBar` draws a second thin line `DOUBLE_BAR_GAP` (4 px) further, omitted when the next bar on the same line starts with `_repeatStart` and has no `_key` / `_timeSig`.
- **Vertical layout & `SystemBox`:** Baselines within a system are at least `54` px apart, expanding to `down + next.up + 8` when row ink needs more (accounting for group barline ends between unjoined rows). Systems sit `40` px apart beyond their ink (`systems[s].top === systems[s - 1].bottom + 40`), with system 0 cleared below `renderHeader` (`title`, `Key`/`Time`, `Tempo`) so top-row voltas and directions never touch it. Each `RowLine.svg` is wrapped in `<g class="jn-row" data-p="<row.index>" transform="translate(0, <y>)">`, with `partIndex: row.index` passed to `renderRowOnGrid` so `data-p` holds the part's file index everywhere.
- **Page width:** `planGrid` receives `available = pageWidth - systemX - rightPad - 6`, so no multi-bar line exceeds `width`; a single bar wider than a narrow phone may widen the SVG (and `.score-output svg { max-width: 100%; height: auto }` scales it down).

