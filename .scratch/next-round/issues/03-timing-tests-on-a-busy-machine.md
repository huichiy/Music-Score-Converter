# 03: Timing checks fail when the machine is busy

**Status:** ready-for-agent

**What happened:** on 2026-12-27 `scripts/test-full-score.ts` failed one check in the parallel run while the load was about 47 on 8 cores, and passed alone and once the load fell. The name of the check was not caught; its limits on elapsed time (100 ms, 1 s, 2 s) are the likely cause.

**What to build:** a busy machine does not fail the tests, a real slowdown still does.

- [ ] Reproduce it under load first and name the check
- [ ] Measure in a way load does not disturb (CPU time, or the best of several runs), without just raising the limits
- [ ] A version made slow on purpose still fails
- [ ] `npm run test` passes, alone and under load
