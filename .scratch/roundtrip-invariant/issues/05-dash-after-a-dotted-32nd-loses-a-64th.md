# 05: A whole-beat tie after a dotted 32nd shortens the bar by a 64th after 应用

**What to fix:** a dotted 32nd tied to a whole beat must keep its length after 应用. Today the bar loses 1/16 of a beat and every later note starts early:

```
model:  5./// ⌒ 5 (quarter) …       0.1875 + 1 = 1.1875 beats
text:   5./// - …
after:  ( 5 5/// ) …                 1.125 beats
```

Found by the property test (2026-12-07). Rare in real music, but a bar that changes length on 应用 is the bug class the property test exists for. Not a known limit.

**Cause:** the standalone dash in `parseFromText` (`src/lib/editor.ts`) joins the dotted 32nd: 1.1875 beats is no single value, so `unspellableValues` cuts it with `splitDuration` (`parser.ts`), which has no value under a 32nd and drops the last 0.0625. The serializer could write this tie as an arc instead (`( 5./// 5 )`), the way it writes ties dashes cannot spell.

**Blocked by:** None

**Status:** resolved

- [x] `5./// -`-shaped scores keep their bar length after 应用; a unit test in `scripts/test-audit2-editor.ts`
- [x] The `issues/05` line in `knownBug` (`scripts/test-roundtrip-property.ts`) is deleted, and the test passes with `ROUNDTRIP_SCORES=200000`
- [x] `npm run test` and `npm run build` pass

## Comments

2026-12-23: A standalone dash after a note whose joined length no values spell (`5./// -`) is now its own one-beat tie continuation. The serializer is unchanged. Deep check: 200000 scores pass.
