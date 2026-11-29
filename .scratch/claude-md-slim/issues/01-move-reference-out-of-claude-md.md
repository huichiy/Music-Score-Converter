# 01: CLAUDE.md holds rules and pointers; reference detail lives in docs/agents/

**What to build:** a session that starts cold loads a CLAUDE.md that carries the project's rules, architecture and pointers, and reads the subsystem reference only when its task needs it. Today the always-loaded file is about 79 KB after the audit-2 rewrite (it was about 49 KB). Found by the final standards review of audit-2 (judged against the `writing-for-agents` skill).

Decided with the user (2026-11-29): the reference moves to new files under `docs/agents/`, for example `docs/agents/parsers.md` (MusicXML / ABC / MIDI import, Route B parser rules, file loading) and `docs/agents/renderer.md` (layout and pixel maths). CLAUDE.md keeps a one-line pointer per moved section. Use the `writing-for-agents` skill; where the doc and the code differ, the code is right.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] The Route B parser rules, file loading, per-format import detail and renderer pixel maths sit in `docs/agents/` files, each pointed at from CLAUDE.md
- [x] Nothing that goes stale on the next commit stays in CLAUDE.md: per-file assertion counts, the full model-id list (point at the code's table instead), grep results such as "nothing imports `@radix-ui/*`"
- [x] Each rule is stated once: the `pause()` start-cancel rule, the Gemini model allowlist and `slurPairs` each appear in one place and are referenced elsewhere
- [x] A "used to" / "the old …" clause stays only where it is the reason for a rule
- [x] The Architecture Rules table and the Doc Maintenance Policy are kept, and the policy names the new `docs/agents/` files
- [x] No fact is lost: every statement removed from CLAUDE.md is either in a `docs/agents/` file or was a duplicate
- [x] CLAUDE.md is clearly smaller than now (aim: back near its pre-audit-2 size)

## Comments

- Done 2026-11-29 on branch `docs/claude-md-slim`. CLAUDE.md 78,960 → 34,821 bytes (pre-audit-2 was about 36 KB). New files: `docs/agents/parsers.md` (pitch, transposition, file loading, MusicXML / ABC / MIDI, key changes, Route B parser rules), `renderer.md` (signature, rendering rules, slurs, measures per line), `playback.md`, `ocr.md` (OCR, crop, PDF input). CLAUDE.md keeps overview, dev, file map, score model, My Part, export, UI/DOM, CSS, the Architecture Rules table, doc policy (now names `docs/agents/`), roadmap and strategy, plus a pointer section.
- Single places: `pause()` start-cancel (one Architecture row, now also saying `App` pauses on ← / ≡), the Worker model allowlist (the two Gemini rows merged into one, naming `ALLOWED_MODELS` / `MODEL_OPTIONS.auto` instead of ids), `slurPairs` (defined in renderer.md, Slurs). Reference files mark the rules they rely on *(Architecture Rules)* instead of restating them.
- Removed as stale: per-file assertion counts, the model-id list (now: read `vision/types.ts`), the `@radix-ui` grep, MIDI's "only caller" note, model ids in the roadmap / key decisions.
- No-fact-lost check: every original sentence missing verbatim from the new files was listed and reviewed; each was a rewrite, a duplicate of an Architecture row, or one of the stale items above. Content was moved, not re-verified line by line against the code.
