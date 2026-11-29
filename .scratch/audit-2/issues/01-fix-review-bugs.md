# 01: Fix the five bugs the whole-branch review found

**What to build:** imported scores, text-edited scores and playback behave correctly in the five cases below. Work on branch `audit2-final`; do not touch `fix/audit-2` or `main`, do not push.

1. **Partly tied chords (MusicXML).** When a chord continues only some of the previous notes, the new notes are seen and heard. Today E tied to E with a new C below turns the whole chord into `-` and the C disappears; E tied to E under a new top G draws a slur that isn't there. Both were reproduced. Decision: guessing a tie (same pitch, stop omitted) or a slur (different pitch) only applies when no member of the chord writes its own tie stop. A chord where only some members write one is a new attack.
2. **Markings before a barline or a rest block (Route B).** A marking with no notes after it yet waits for its bar's notes. Today `|:` at a line end followed by `|` loses the repeat, `{1} |` loses the ending, and `&f [4]` at the start of the text moves the dynamic past the rests (all reproduced); read from the code, `< [4]` there loses its hairpin the same way.
3. **Editing an X.** An X (unpitched hit) keeps only its length. Today the note popup lets octave and accidental stick (reproduced).
4. **Leaving while the audio downloads.** Pressing play and going to the landing page or the text editor before the audio has loaded stays silent. Read from the code, not reproduced: reproduce it in the browser before fixing, and report it as not a bug if it does not happen.
5. **Impossible lengths.** A malformed length such as ABC `C/0` must not hang the page. Read from the code, not run: run the red test with a time limit so the hang cannot block the session.

**Test seams, agreed with the user:** MusicXML part parsing for 1, parse text plus serialize text for 2, the edited-note function for 3, ABC parsing for 5. 4 has no unit seam.

**Review scope:** only the changes after `459879c`. The rest of the branch has been reviewed. This ticket is the spec.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] E tied to E with a new C below: a new attack, with the C shown
- [x] E tied to E under a new top G: no slur
- [x] A fully tied chord, an omitted tie stop at the same pitch, and a pitch-changing tie becoming a slur (GitHub issue #1) read as before
- [x] `|:` at a line end with `|` at the next line start keeps the repeat
- [x] `{1} |` puts the ending on the bar that follows
- [x] `&f [4]` and `< [4]` at the start of the text put the marking on the rests
- [x] `1 2 3 4 | :|` still repeats the bar before it
- [x] Octave and accidental picked on an X do not stick; picking 1–7 makes it an ordinary note
- [x] Leaving during the download stays silent, pressing play again afterwards sounds, and ordinary play / pause / resume is unchanged
- [x] An ABC tune containing `C/0` loads and its later bars are right
- [x] `npm run test` and `npm run build` pass
- [x] The untracked probe script in the scripts folder (`zz-probe.ts`) is moved out of the repo, not committed

## Comments

### Fixes (branch `worktree-agent-a52bf398ee5f2965d`, each test written red first)

1. **Partly tied chords** (`74e8912`, `src/lib/parser.ts` `flush()`): the "omitted stop, same pitch is a tie / different pitch is a slur" guess now runs only when no member of the chord writes its own `<tie type="stop"/>`. A chord where only some members stop is a plain new attack. Tests in `scripts/test-audit2-parser.ts` (E→E+C below, E→E under new G both ways, plus the omitted-stop tie and the pitch-changing slur re-asserted).
2. **Markings before a barline / rest block** (`e684df4`, `src/lib/editor.ts`): `flushMeasure` keeps an empty bar that already carries markings instead of replacing it, so `|:` / `{N}` / `@N/M` / `&dyn` survive a following `|`. `&dyn`, `<`, `>` now create the first bar when written before any note, which fixes `&f [4]` and `< [4]` at the start and makes `pendingDynamic` dead (removed). Side effect on purpose: `&f 1 2 3 4 | ...` at the very start now puts `f` on bar 1 (it used to land on bar 2).
   - **One existing assertion changed:** `| 1 2 3 4 :|&x | 2 |` now gives `['1234 :|', '2 &x']` (was `'2'`). It only passed before because the empty-bar `|` swallowed the `&x` dynamic; `&x` is no direction, it is read as the next bar's dynamic like `&mf`, and a dynamic now waits across a barline like every other marking. Say so if you would rather have unknown `&tag`s dropped.
3. **Editing an X** (`8a367f7`, `editedNote` in `src/lib/editor.ts`): an unpitched note (degree 0, not a rest, not a tie) gets octave 0 and accidental `''` after every edit; picking 1–7 still makes an ordinary note with the chosen octave / accidental.
5. **Impossible lengths** (`dacb8f2`): red run was a heap OOM (exit 134), i.e. the page would freeze or crash. Root cause: `C/0` gives `num / 0 = Infinity` beats and `splitDuration` looped on it for ever. Fixes: `parseDuration` reads a zero denominator as no length written (the note keeps the unit length, so later bars are right); `L:` / `[L:]` with a 1/0 unit are ignored (same hang, found while probing); `Q:1/0=120` no longer produces the tempo string `Infinity`; and `splitDuration` caps its input at 256 beats so a merely absurd length (`E99999999999`, `L:99999999/1`) cannot exhaust memory either. Tests: `scripts/test-audit2-abc.ts`, last describe.

Final run: `npm run test` exit 0, `npm run build` ok. Per-file assertions: shared 38 · roundtrip 216 · parser 38 · parser-fixes 116 · renderer-fixes 104 · playback-fixes 31 · ocr-fixes 196 · audit2-parser 143 (+7) · audit2-abc 127 (+12) · audit2-renderer 136 · audit2-editor 176 (+30) · audit2-app 78 · audit2-ocr 155.

### Bug 4 (leaving while the audio downloads): code trace only, NOT reproduced, NOT fixed, box left unticked

No browser was used and no code was changed for this one.

**Verdict: most likely a real bug.** Read the ticket's wording as "leaving during the download must stay silent". By the code the opposite happens: the audio starts anyway, behind the landing page or behind the text editor.

Trace:
- `src/hooks/usePlayback.ts:120-159` `play()`: on the first press `status` is still `'idle'` while `await ensurePlayer()` (`:141`, which lazily imports Tone, about 340 KB, then `Tone.start()`) and `await player.load(...)` (`:143`) run. `status` only becomes `'playing'` at `:150`, after both awaits.
- `src/App.tsx:141-145` `handleBackToLanding` and `src/App.tsx:219-223` `handleEditModeB` (via `pausePlayback`, `App.tsx:36`) both "stop the audio" by calling `playback.pause`.
- `src/hooks/usePlayback.ts:177-182` `pause()` starts with `if (status !== 'playing') return`. During the download `status` is `'idle'`, so it is a no-op (App.tsx:35 even comments "pause() does nothing unless something is playing").
- The in-flight start is only cancelled by `runRef.current++`, which happens in `halt()` (stop, score change) and on unmount (`:162-175`). `usePlayback` lives in `App` (`App.tsx:34`), which stays mounted when you go to the landing page or open the text editor, and `events` does not change, so nothing bumps the run. After the awaits `run === runRef.current` (`:142`, `:144`), so `player.play()`, `setStatus('playing')` and `startLoop()` run (`:149-151`). Audio starts with no `PlaybackBar` on screen (`App.tsx:350-363` renders it only in the tool layer), which is exactly what commit `35c825c` set out to prevent.
- Only window: the first press after a page load (the Tone chunk is cached afterwards, `tonePromise`), or any press while the network is slow. On a normal connection the window is a few hundred ms, which is why it is easy to miss.
- Suggested fix for ticket 02 or later (not applied): in `pause()`, when `status !== 'playing'` and a start is in flight (`startingRunRef.current === runRef.current`), do `runRef.current++` and return. The pending `play()` then returns at `:142` / `:144`, its `finally` clears `startingRunRef`, and the next press starts a fresh run. Pressing play again afterwards must still sound: check this too.

Manual repro for you (about 3 minutes, in Chrome, on the dev server `npm run dev` or the live site):
1. Open the app in a fresh tab and press Cmd+Shift+R. Open DevTools (Cmd+Option+I) > Network tab, tick "Disable cache", set the throttle dropdown to "Slow 4G" (or "Slow 3G" if you need a longer window). This makes the Tone chunk (an `index-xxxx.js`, about 340 KB) slow to arrive after the first press of play.
2. On the landing page click 试试示例. The tool layer opens with a score and the transport bar (播放 button) above it.
3. Click the 播放 (▶) button once. In the Network tab a new `index-….js` request starts.
4. While that request is still pending (the status column shows it loading), click the ← button at the top-left of the sidebar (hover title 回到首页). Alternative: click the toolbar's "≡ 文本" button to open the text editor instead. Test both.
5. Wait for the request to finish and listen.
   - Bug present: the melody starts playing although you are on the landing page / behind the text editor. When you return to the tool layer the bar shows pause (暂停), not play.
   - No bug: silence. Then go back, press ▶ again: it should sound, and play / pause / resume should work as before.
6. Repeat once without leaving (just press ▶ and wait). It must play normally; this is the control.
If step 5 is silent in both variants, the verdict above is wrong; reply with what you saw and I will look again.


### Review fixes

- Bug 2 test seam completed (`scripts/test-audit2-editor.ts`): the five cases (`|:` at a line end + `|`, `{1} |`, `&f [4]`, `< [4]`, `1 2 3 4 | :|`) now also serialize the parsed result and check that re-parsing the written text gives the same measures. They passed against the unchanged code, no behaviour change.
- `flushMeasure` in `src/lib/editor.ts`: `waiting` renamed to `emptyOpenBar`, comment now says what it checks (no notes yet, and this barline closes nothing).

### Integration (2026-11-29)

- Fixes and review fixes are on `audit2-final` (47ec3b3). Two-axis `/code-review` since `459879c`: Standards 0 hard violations; Spec found only the missing serialize seam, now added. `npm run test` and `npm run build` pass.
- Status moved to `ready-for-human`: the only open item is bug 4, which needs the manual browser repro above (do it during ticket 02).
- Waiting on the user: keep or drop unknown `&x` tags; ABC `E3/0` read as `E` or `E3`; fix bug 4 after the repro.
- CLAUDE.md is not updated for these rules yet; that is ticket 03.
- Bug 4 reproduced in the browser by agent (2026-11-29, Tone chunk held 6 s): after ← 回到首页 and after ≡ 文本 the audio starts anyway (Tone transport "started", button 暂停, progress moving, a red highlight in the editor preview). The control run plays normally. The verdict above stands; the fix waits for the user.
- Bug 4 fix applied (2026-11-29, `fix(app)` on branch worktree-agent-a8bee4cd52f32e8f6): `pause()` in `src/hooks/usePlayback.ts` now bumps `runRef` when a first start is still loading (`startingRunRef.current === runRef.current`), so the pending `play()` returns at its next run check and ← 回到首页 / ≡ 文本 stay silent; status stays `idle` (button 播放) and pressing play again starts a fresh run. No unit seam (hook + Tone), so no new test. Browser verification is pending: repro steps above, plus the control run and play / pause / resume. Box left unticked.

### Closed (2026-11-29)

- Bug 4 fixed in `aee6347` (pause cancels a start that is still loading) and verified in the browser: leaving via ← 回到首页 and via ≡ 文本 during a held download stays silent (2 runs each), ▶ afterwards plays, ordinary play / pause / resume / stop unchanged, no console errors.
- User decisions: unknown `&x` tags stay drawn as written (matches `docs/JIANPU_FORMAT.md`: "`&` 后面的字母不做校验"); ABC `E3/0` stays read as `E`.
- X notes are silent in playback by design; making them sound is filed as `.scratch/percussion-sound/issues/01-x-notes-make-a-sound.md`.
