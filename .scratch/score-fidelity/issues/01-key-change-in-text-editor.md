# 01: A mid-piece key change survives the text editor (`1=X`)

**What to build:** a player can write `1=D` at the start of a measure in the text editor and the score changes key there: the bold `1=D` label appears on the score at that measure, the music after it plays in the new key, and transposition shifts it like a key change read from a file. Opening a score that already has a key change (from MusicXML, ABC or MIDI) in the text editor shows `1=X` at the right measure, and pressing 应用 without changes leaves every later degree as it was. Today the text form has no key-change syntax, so 应用 re-reads the music after the modulation in the opening key. Spec: `.scratch/score-fidelity/spec.md` (stories 1–7, 29).

**Blocked by:** None (can start immediately)

**Status:** resolved

Decisions (from the spec):
- `1=X` uses the header's key spellings, written at the start of a measure, and follows the rule that a marking written before a barline or a `[N]` block waits for the notes of its bar.
- The serializer writes `1=X` on exactly the measures that carry a key change, never on the first measure (the header covers it). This retires the documented rule that the serializer drops key changes; the `_key` contract in CLAUDE.md changes with it.
- A `1=X` equal to the key already in force is harmless: it changes nothing on the score or in playback.

- [x] Typed `1=D` at the start of a measure sets that measure's key change; the score draws the bold `1=D` label there and playback uses D from there on
- [x] Transposing a score whose key change was typed shifts the key change the same way as one read from MusicXML
- [x] A score with a key change round-trips through the text editor (serialize → parse) with every measure, degree and key change unchanged
- [x] `1=X` written before a barline or a `[N]` block lands on the measure that follows
- [x] A `1=X` repeating the key in force changes nothing
- [x] The OCR prompts teach `1=X` where the page prints a key change; the text format document and the prompt contract tests change in the same commit
- [x] The parsers subsystem doc and CLAUDE.md's `_key` contract describe the new syntax
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-07 review (Opus): all boxes met and tested through `parseFromText` / `serializeToText` / renderer / playback / transposition. Confirmed both implementer decisions: `1=X` on measure 0 becomes the opening key (keeps the `_key` contract "never on measure 0"); mid-bar `1=X` applies to the whole bar like `&f`.
- Fixed: the staff-notation prompt said "where the page prints 1=D" (a staff page prints a key signature) and never said to number notes in the new key afterwards; added round-trip tests from real MusicXML (Bb / F# / Cb) and ABC (`[K:]`, `K:`) key changes; text-editor 格式 guide gains `1=D`; format doc notes `1=Db1` vs `1=D b1` and lists 中途变调 among what MusicXML keeps; ocr.md mentions `1=X`.
