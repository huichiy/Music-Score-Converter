# 04: The last two marks that touch a label above the line

**What to build:** two collisions the review of ticket 01 left open. A slur from an earlier bar that passes over a volta label in the middle of a line no longer crosses the label, and a fermata on a line's first note no longer touches the measure number. The user asked on 2026-12-23 for the small problems to be finished.

**Blocked by:** 01

**Status:** ready-for-agent

Decisions:
- Use the headroom ticket 01 added: the line's notes move down by what is lacking, while the volta line and the measure number stay where they are. No second mechanism.
- A line without either collision keeps its SVG byte for byte.

- [ ] Renderer tests for both, plus both together on the first line under the header
- [ ] Random scores: passing arcs that cross a volta label go from 129 in 6000 to 0
- [ ] Looked at in a browser, light, dark and PNG export
- [ ] `docs/agents/renderer.md` is up to date
- [ ] `npm run test` and `npm run build` pass
