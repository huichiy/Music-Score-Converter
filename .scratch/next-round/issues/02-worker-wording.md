# 02: The deployed Worker still says 「OCR 设置」

**Status:** ready-for-human

**What to do:** `worker/src/index.ts` already says 「识别设置」, but a Worker is deployed by hand. The site shows its own 429 text, so no user sees the old one: no hurry, take it along with the next Worker change.

- [ ] In `worker/`: `npx wrangler deploy` (needs the user's Cloudflare login)
- [ ] One picture recognised on the live site afterwards
