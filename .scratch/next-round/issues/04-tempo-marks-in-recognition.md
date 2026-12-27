# 04: Recognition reads tempo changes

**Status:** ready-for-agent

**What to build:** the text format has `♩=N` at the start of a bar for a tempo change, but the recognition prompts do not teach it, so a printed `♩=120` in the middle of a piece is lost.

- [ ] Both prompts in `src/lib/vision/prompts.ts` teach `♩=N`, with the contract tests and `docs/JIANPU_FORMAT.md` in step
- [ ] Tried on a picture with a tempo change, and on one without (none is made up)
- [ ] `npm run test` and `npm run build` pass
