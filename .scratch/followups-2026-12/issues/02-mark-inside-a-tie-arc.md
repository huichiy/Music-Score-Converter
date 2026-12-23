# 02: A mark written inside a tie's arc is kept, and the site has an icon

**What to build:** `( 5 | 5[>] )` keeps its accent after 应用. Today the bracket lands on the tie's second note, which draws no mark, and the serializer drops it. A mark after the arc (`( 5 | 5 )[>]`) already goes on the held note: do the same for a mark inside it, grace notes too.

Also `/favicon.ico` answers 404 on every first load: add a small SVG icon and link it from `index.html` through `%BASE_URL%`.

**Blocked by:** None

**Status:** ready-for-agent

- [ ] Editor tests: `( 5 | 5[>] )`, `( 5 5/[>] )`, `( 5 | 5[2] )`; a slur `( 5 | 6[>] )` keeps its mark on the 6
- [ ] A mark on both notes: the later one wins, as it does within a bar
- [ ] No 404 on first load, in dev and in the production build's subpath
- [ ] `npm run test` and `npm run build` pass
