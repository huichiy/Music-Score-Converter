# 01: CLAUDE.md holds rules and pointers; reference detail lives in docs/agents/

**What to build:** a session that starts cold loads a CLAUDE.md that carries the project's rules, architecture and pointers, and reads the subsystem reference only when its task needs it. Today the always-loaded file is about 79 KB after the audit-2 rewrite (it was about 49 KB). Found by the final standards review of audit-2 (judged against the `writing-for-agents` skill).

Decided with the user (2026-11-29): the reference moves to new files under `docs/agents/`, for example `docs/agents/parsers.md` (MusicXML / ABC / MIDI import, Route B parser rules, file loading) and `docs/agents/renderer.md` (layout and pixel maths). CLAUDE.md keeps a one-line pointer per moved section. Use the `writing-for-agents` skill; where the doc and the code differ, the code is right.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The Route B parser rules, file loading, per-format import detail and renderer pixel maths sit in `docs/agents/` files, each pointed at from CLAUDE.md
- [ ] Nothing that goes stale on the next commit stays in CLAUDE.md: per-file assertion counts, the full model-id list (point at the code's table instead), grep results such as "nothing imports `@radix-ui/*`"
- [ ] Each rule is stated once: the `pause()` start-cancel rule, the Gemini model allowlist and `slurPairs` each appear in one place and are referenced elsewhere
- [ ] A "used to" / "the old …" clause stays only where it is the reason for a rule
- [ ] The Architecture Rules table and the Doc Maintenance Policy are kept, and the policy names the new `docs/agents/` files
- [ ] No fact is lost: every statement removed from CLAUDE.md is either in a `docs/agents/` file or was a duplicate
- [ ] CLAUDE.md is clearly smaller than now (aim: back near its pre-audit-2 size)
