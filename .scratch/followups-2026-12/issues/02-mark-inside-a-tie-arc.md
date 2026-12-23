# 02: A mark written inside a tie's arc is kept, and the site has an icon

**What to build:** `( 5 | 5[>] )` keeps its accent after 应用. Today the bracket lands on the tie's second note, which draws no mark, and the serializer drops it. A mark after the arc (`( 5 | 5 )[>]`) already goes on the held note: do the same for a mark inside it, grace notes too.

Also `/favicon.ico` answers 404 on every first load: add a small SVG icon and link it from `index.html` through `%BASE_URL%`.

**Blocked by:** None

**Status:** resolved

- [x] Editor tests: `( 5 | 5[>] )`, `( 5 5/[>] )`, `( 5 | 5[2] )`; a slur `( 5 | 6[>] )` keeps its mark on the 6
- [x] A mark on both notes: the later one wins, as it does within a bar
- [x] No 404 on first load, in dev and in the production build's subpath
- [x] `npm run test` and `npm run build` pass

## Comments

- 2026-12-23: resolved. `closeArc` (editor.ts) moves the second note's articulation and grace note to the held note. Icon: `public/favicon.svg`; its link loads with no error in dev and under `/Music-Score-Converter/`. `npm run preview` on its own serves at `/` while the build points at the subpath (`vite.config.ts` base follows `command`), so the preview check used `npx vite preview --base /Music-Score-Converter/`.
