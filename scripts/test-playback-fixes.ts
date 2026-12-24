// Regression tests for the playback scheduler fixes (audit round 2).
// Run via: npx tsx scripts/test-playback-fixes.ts
//
// Pure scheduler only — the audio layer (tonePlayer) and the hook need a real
// AudioContext / React, so their fixes are covered by reasoning + browser checks.
// Self-contained on purpose: scripts/test-roundtrip.ts keeps its helpers private.

import { parseFromText } from '../src/lib/editor'
import { parseABC } from '../src/lib/abcParser'
import { expandRepeats, buildPlaybackEvents, nearestNoteStart } from '../src/lib/playback'
import type { Measure, MeasureArray, NoteObject } from '../src/types/score'

let pass = 0
let fail = 0
const failures: string[] = []

function assertEq(label: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a === e) {
    pass++
    console.log(`  ✓ ${label}`)
  } else {
    fail++
    failures.push(`${label}\n    expected: ${e}\n    actual:   ${a}`)
    console.log(`  ✗ ${label}`)
    console.log(`    expected: ${e}`)
    console.log(`    actual:   ${a}`)
  }
}

function describe(name: string, fn: () => void) {
  console.log(`\n── ${name} ──`)
  fn()
}

function note(p: Partial<NoteObject>): NoteObject {
  return {
    degree: 1, octave: 0, type: 'quarter', dot: false, tie: false, rest: false,
    accidental: '', slurStart: false, slurStop: false, ...p,
  }
}

function measure(notes: NoteObject[], meta: Partial<MeasureArray> = {}): MeasureArray {
  const arr = notes.slice() as unknown as MeasureArray
  arr._repeatStart = meta._repeatStart || false
  arr._repeatEnd = meta._repeatEnd || false
  arr._directions = meta._directions ?? []
  arr._dynamic = ''
  arr._wedge = null
  if (meta._volta !== undefined) arr._volta = meta._volta
  if (meta._timeSig !== undefined) arr._timeSig = meta._timeSig
  if (meta._key !== undefined) arr._key = meta._key
  return arr
}

/** One-note measure; `deg` doubles as an identity so order checks read naturally. */
const m1 = (deg: number, meta: Partial<MeasureArray> = {}) => measure([note({ degree: deg })], meta)

const order = (ms: Measure[]) => expandRepeats(ms).map((e) => e.measureIdx)
const build = (ms: Measure[], key = 'C', time = '4/4') =>
  buildPlaybackEvents(expandRepeats(ms), ms, key, time)

// ============================================================================

describe('1. mid-piece key change: pitch uses the key in force at each measure', () => {
  // C → D at measure 1; both measures are a plain degree 1
  const ms: Measure[] = [m1(1), m1(1, { _key: 'D' })]
  assertEq('degree 1 is C4 then D4', build(ms).map((e) => e.midi), [60, 62])

  // |: C-major | D-major :|  — the repeat jumps BACK to the C-major measure
  const rep: Measure[] = [m1(1, { _repeatStart: true }), m1(1, { _key: 'D', _repeatEnd: true })]
  assertEq('repeat jump back returns to the earlier key', build(rep).map((e) => e.midi), [60, 62, 60, 62])

  // The key persists until the next _key, and flats work
  const run: Measure[] = [m1(1), m1(1, { _key: 'Bb' }), m1(1), m1(1, { _key: 'C' })]
  assertEq('key persists until the next change', build(run).map((e) => e.midi), [60, 70, 70, 60])

  // Chord notes and grace notes follow the measure's key too
  const rich: Measure[] = [
    measure([note({
      degree: 1,
      chordNotes: [{ degree: 3, octave: -1, accidental: '' }],
      graceNote: { degree: 2, octave: 0, accidental: '' },
    })], { _key: 'G' }),
  ]
  // G major: grace 2 = A4 (69), main 1 = G4 (67), chord 3 an octave down = B3 (59)
  assertEq('grace, main and chord pitches in G', build(rich).map((e) => e.midi), [69, 67, 59])

  const afterRest: Measure[] = [m1(1), { _multiRest: 2 }, m1(1, { _key: 'D' })]
  assertEq('key change after a multi-rest block', build(afterRest).map((e) => e.midi), [60, 62])

  // No _key anywhere → the passed-in initial key is used throughout (old behaviour)
  assertEq('no _key keeps the initial key', build([m1(1), m1(5)], 'F').map((e) => e.midi), [65, 72])
})

describe('2. temp time signature: bar length survives a repeat jump back', () => {
  // |: 0 - - - | @3/4 1 2 3 :|   — the rest bar is 4/4 on BOTH passes
  const ms: Measure[] = [
    measure([note({ degree: 0, type: 'whole', rest: true })], { _repeatStart: true }),
    measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 })], { _timeSig: '3/4', _repeatEnd: true }),
  ]
  assertEq('second-pass notes at 11, 12, 13', build(ms).map((e) => e.startBeat), [4, 5, 6, 11, 12, 13])

  // A multi-rest BEFORE the 3/4 measure is 4/4 bars on the second pass too
  const mr: Measure[] = [
    m1(1, { _repeatStart: true }),
    { _multiRest: 2 },
    m1(2, { _timeSig: '3/4', _repeatEnd: true }),
  ]
  // pass 1: 1 beat | 2 bars x 4 | note at 9 ; pass 2: 1 beat from 10 | 2 bars x 4 | note at 19
  assertEq('multi-rest keeps its own 4/4 meter on the second pass', build(mr).map((e) => e.startBeat),
    [0, 9, 10, 19])

  // D.C. also goes back to the start: the first rest bar is 4/4 again
  const dc: Measure[] = [
    measure([note({ degree: 0, type: 'whole', rest: true })]),
    measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 })], { _timeSig: '3/4', _directions: ['D.C.'] }),
  ]
  assertEq('D.C. replays the rest bar at 4/4', build(dc).map((e) => e.startBeat), [4, 5, 6, 11, 12, 13])
})

describe('3. expandRepeats: a `:|` with no `|:` repeats from the end of the previous section', () => {
  assertEq('1 2 3 4 :| 5 6 7 1 :|  →  0,0,1,1',
    order([m1(1, { _repeatEnd: true }), m1(5, { _repeatEnd: true })]), [0, 0, 1, 1])

  assertEq('A :| B :| C :|  →  0,0,1,1,2,2',
    order([m1(1, { _repeatEnd: true }), m1(2, { _repeatEnd: true }), m1(3, { _repeatEnd: true })]),
    [0, 0, 1, 1, 2, 2])

  // A {1}B :| {2}C D {1}E :| {2}F  →  A B A C D E D F
  const twoBrackets: Measure[] = [
    m1(1),
    m1(2, { _volta: 1, _repeatEnd: true }),
    m1(3, { _volta: 2 }),
    m1(4),
    m1(5, { _volta: 1, _repeatEnd: true }),
    m1(6, { _volta: 2 }),
  ]
  assertEq('second volta bracket without |: repeats from D', order(twoBrackets), [0, 1, 0, 2, 3, 4, 3, 5])

  // |: A B :| C   — the section still closes properly
  assertEq('plain section then more music',
    order([m1(1, { _repeatStart: true }), m1(2, { _repeatEnd: true }), m1(3)]), [0, 1, 0, 1, 2])

  // |: A | {1} B :| C D :|  — no second ending; the later `:|` repeats from C, not from A
  const noSecond: Measure[] = [
    m1(1, { _repeatStart: true }),
    m1(2, { _volta: 1, _repeatEnd: true }),
    m1(3),
    m1(4, { _repeatEnd: true }),
  ]
  assertEq('late `:|` after a first-ending-only section', order(noSecond), [0, 1, 0, 2, 3, 2, 3])

  // `|:` in the middle still wins over the previous section end
  const explicit: Measure[] = [
    m1(1, { _repeatEnd: true }),
    m1(2),
    m1(3, { _repeatStart: true }),
    m1(4, { _repeatEnd: true }),
  ]
  assertEq('explicit |: after a finished section', order(explicit), [0, 0, 1, 2, 3, 2, 3])

  // Runaway guard: every measure both opens and closes a repeat
  const pathological: Measure[] = Array.from({ length: 6 }, () => m1(1, { _repeatStart: true, _repeatEnd: true }))
  assertEq('runaway guard still caps output', order(pathological).length <= 6 * 4, true)
})

describe('4. D.C. / D.S. / Fine', () => {
  // Route B text → the real direction strings the editor produces
  const parsedOrder = (text: string) => {
    const p = parseFromText(text)
    return order(p.measures)
  }
  assertEq('Route B: 1 1 1 1 ||&fine 2 2 2 2 ||&dc  →  0,1,0',
    parsedOrder('Key: C   Time: 4/4\n1 1 1 1 ||&fine 2 2 2 2 ||&dc'), [0, 1, 0])

  assertEq('D.C. al Fine (MusicXML words, any case)',
    order([m1(1), m1(2, { _directions: ['Fine'] }), m1(3, { _directions: ['d.c. al fine'] })]), [0, 1, 2, 0, 1])

  assertEq('D.C. with no Fine plays to the end again',
    order([m1(1), m1(2, { _directions: ['D.C.'] })]), [0, 1, 0, 1])

  assertEq('Fine is ignored before the jump',
    order([m1(1, { _directions: ['Fine'] }), m1(2)]), [0, 1])

  assertEq('only one jump per performance',
    order([m1(1, { _directions: ['D.C.'] })]), [0, 0])

  // D.S. al Fine
  assertEq('D.S. returns to the Segno, stops at Fine',
    order([m1(1), m1(2, { _directions: ['Segno'] }), m1(3, { _directions: ['Fine'] }), m1(4, { _directions: ['D.S. al Fine'] })]),
    [0, 1, 2, 3, 1, 2])

  assertEq('D.S. without a Segno acts like D.C.',
    order([m1(1), m1(2, { _directions: ['Fine'] }), m1(3, { _directions: ['D.S.'] })]), [0, 1, 2, 0, 1])

  // After the jump: no repeats…
  assertEq('repeats are not taken after D.C.',
    order([m1(1, { _repeatStart: true }), m1(2, { _repeatEnd: true }), m1(3, { _directions: ['D.C.'] })]),
    [0, 1, 0, 1, 2, 0, 1, 2])

  // …and only the last ending of each volta bracket plays
  assertEq('last volta only after D.C.',
    order([
      m1(1, { _repeatStart: true }),
      m1(2, { _volta: 1, _repeatEnd: true }),
      m1(3, { _volta: 2 }),
      m1(4, { _directions: ['D.C.'] }),
    ]),
    [0, 1, 0, 2, 3, 0, 2, 3])

  // Events: the replay is laid out in time
  const ms: Measure[] = [m1(1), m1(2, { _directions: ['Fine'] }), m1(3, { _directions: ['D.C.'] })]
  assertEq('events follow the D.C. performance order', build(ms).map((e) => e.midi), [60, 62, 64, 60, 62])
})

describe('4b. To Coda / Coda', () => {
  const dir = (d: string) => ({ _directions: [d] })
  // A(0) B(1: To Coda) C(2: D.S. al Coda) D(3: Coda), Segno on A
  const piece: Measure[] = [m1(1, dir('Segno')), m1(2, dir('To Coda')), m1(3, dir('D.S. al Coda')), m1(4, dir('Coda'))]
  assertEq('To Coda is ignored the first time through, followed after D.S.', order(piece), [0, 1, 2, 0, 1, 3])

  const dc: Measure[] = [m1(1), m1(2, dir('To Coda')), m1(3, dir('D.C. al Coda')), m1(4, dir('Coda'))]
  assertEq('…and after D.C.', order(dc), [0, 1, 2, 0, 1, 3])

  const more: Measure[] = [...piece, m1(5)]
  assertEq('the Coda plays on to the end of the score', order(more), [0, 1, 2, 0, 1, 3, 4])

  const noCoda: Measure[] = [m1(1), m1(2, dir('To Coda')), m1(3, dir('D.C.')), m1(4)]
  assertEq('a To Coda with no Coda after it plays on to the end', order(noCoda), [0, 1, 2, 0, 1, 2, 3])

  const codaBefore: Measure[] = [m1(1, dir('Coda')), m1(2, dir('To Coda')), m1(3, dir('D.C.')), m1(4)]
  assertEq('only a Coda AFTER the To Coda counts', order(codaBefore), [0, 1, 2, 0, 1, 2, 3])

  const noJump: Measure[] = [m1(1), m1(2, dir('To Coda')), m1(3), m1(4, dir('Coda'))]
  assertEq('with no D.C. / D.S. nothing jumps', order(noJump), [0, 1, 2, 3])

  const withFine: Measure[] = [m1(1), m1(2, dir('To Coda')), m1(3, dir('Fine')), m1(4, dir('D.C.')), m1(5, dir('Coda'))]
  assertEq('a Fine before the To Coda is not reached: To Coda leaves first', order(withFine), [0, 1, 2, 3, 0, 1, 4])

  const repeated: Measure[] = [
    m1(1, { _repeatStart: true }), m1(2, { _repeatEnd: true, _directions: ['To Coda'] }), m1(3, dir('D.C.')), m1(4, dir('Coda')),
  ]
  assertEq('repeats are not retaken before the Coda jump', order(repeated), [0, 1, 0, 1, 2, 0, 1, 3])

  // |: A {1}B :| {2}C(To Coda) D.S. … the To Coda on the last ending is still followed
  const inVolta: Measure[] = [
    m1(1, { _repeatStart: true, _directions: ['Segno'] }), m1(2, { _volta: 1, _repeatEnd: true }),
    m1(3, { _volta: 2, _directions: ['To Coda'] }), m1(4, dir('D.S. al Coda')), m1(5, dir('Coda')),
  ]
  assertEq('a To Coda on the last volta ending: jumps after D.S.', order(inVolta), [0, 1, 0, 2, 3, 0, 2, 4])

  const twice: Measure[] = [
    m1(1), m1(2, dir('To Coda')), m1(3, dir('D.C.')), m1(4, dir('Coda')), m1(5, dir('To Coda')), m1(6), m1(7, dir('Coda')),
  ]
  assertEq('one Coda jump per performance: a To Coda inside the Coda is ignored', order(twice), [0, 1, 2, 0, 1, 3, 4, 5, 6])

  const fineInCoda: Measure[] = [m1(1), m1(2, dir('To Coda')), m1(3, dir('D.C.')), m1(4, dir('Coda')), m1(5, dir('Fine')), m1(6)]
  assertEq('a Fine inside the Coda still ends the piece', order(fineInCoda), [0, 1, 2, 0, 1, 3, 4])

  assertEq('Route B text: &tocoda / &coda drive the jump',
    order(parseFromText('Key: C   Time: 4/4\n| 1 1 1 1 | 2 2 2 2 ||&tocoda | 3 3 3 3 ||&dc | 4 4 4 4 ||&coda').measures), [0, 1, 2, 0, 1, 3])

  const events: Measure[] = piece
  assertEq('events follow it too', build(events).map((e) => e.measureIdx), [0, 1, 2, 0, 1, 3])
})

describe('4c. Third endings: a bracket plays as many passes as its highest ending', () => {
  const dir = (d: string) => ({ _directions: [d] })
  // |: A | {1} B :| {2} C | {3} D ||
  const three: Measure[] = [
    m1(1, { _repeatStart: true }), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 2 }), m1(4, { _volta: 3 }),
  ]
  assertEq('{1} {2} {3}: three passes, each with its own ending', order(three), [0, 1, 0, 2, 0, 3])

  assertEq('…and the music after the bracket plays once, after pass 3', order([...three, m1(5)]), [0, 1, 0, 2, 0, 3, 4])

  const noStart: Measure[] = [m1(1), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 2 }), m1(4, { _volta: 3 })]
  assertEq('with no `|:` the passes start from the beginning', order(noStart), [0, 1, 0, 2, 0, 3])

  // ABC style: every ending but the last closes with its own `:|`
  const eachClosed: Measure[] = [
    m1(1, { _repeatStart: true }), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 2, _repeatEnd: true }), m1(4, { _volta: 3 }),
  ]
  assertEq('a `:|` on each ending gives the same order', order(eachClosed), [0, 1, 0, 2, 0, 3])

  // |: A | {1} B | {1} C :| {2} D | {2} E | {3} F | G
  const multi: Measure[] = [
    m1(1, { _repeatStart: true }), m1(2, { _volta: 1 }), m1(3, { _volta: 1, _repeatEnd: true }),
    m1(4, { _volta: 2 }), m1(5, { _volta: 2 }), m1(6, { _volta: 3 }), m1(7),
  ]
  assertEq('endings of several measures each play whole', order(multi), [0, 1, 2, 0, 3, 4, 0, 5, 6])

  const four: Measure[] = [
    m1(1, { _repeatStart: true }), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 2 }), m1(4, { _volta: 3 }), m1(5, { _volta: 4 }),
  ]
  assertEq('a fourth ending gets a fourth pass', order(four), [0, 1, 0, 2, 0, 3, 0, 4])

  const twoSections: Measure[] = [
    ...three, m1(5, { _repeatStart: true, _repeatEnd: true }),
  ]
  assertEq('a repeat after the bracket starts over with two passes', order(twoSections), [0, 1, 0, 2, 0, 3, 4, 4])

  // two endings: same as before
  const two: Measure[] = [m1(1, { _repeatStart: true }), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 2 }), m1(4)]
  assertEq('two endings: two passes, as before', order(two), [0, 1, 0, 2, 3])

  // after D.C. only the last ending plays (now the {3})
  const dc: Measure[] = [...three, m1(5, dir('D.C.'))]
  assertEq('after D.C. only the last ending of the bracket plays', order(dc), [0, 1, 0, 2, 0, 3, 4, 0, 3, 4])

  const ds: Measure[] = [
    m1(1, { _repeatStart: true, _directions: ['Segno'] }), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 2 }), m1(4, { _volta: 3 }),
    m1(5, dir('D.S. al Fine')), m1(6, dir('Fine')),
  ]
  assertEq('after D.S. too: the jump is at measure 4, and Fine (5) ends the piece', order(ds), [0, 1, 0, 2, 0, 3, 4, 0, 3, 4, 5])

  const wide: Measure[] = [
    m1(1, { _repeatStart: true }), m1(2, { _volta: 1, _repeatEnd: true }),
    ...Array.from({ length: 98 }, (_, k) => m1(3, { _volta: k + 2 })),
  ]
  assertEq('a run of many endings stays inside the runaway guard', order(wide).length <= wide.length * 4, true)

  assertEq('Route B text: {1} {2} {3} play three times',
    order(parseFromText('Key: C   Time: 4/4\n|: 1 1 1 1 | {1} 2 2 2 2 :| {2} 3 3 3 3 | {3} 4 4 4 4 |').measures), [0, 1, 0, 2, 0, 3])

  // A shared ending "1, 2" is read as {1}: the pass with no ending of its own takes
  // the nearest lower one, so `{1} {3}` plays {1}, {1}, {3}
  const shared: Measure[] = [
    m1(1, { _repeatStart: true }), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 3 }), m1(4),
  ]
  assertEq('{1} {3} (no {2}): pass 2 replays {1}', order(shared), [0, 1, 0, 1, 0, 2, 3])
  const sharedFour: Measure[] = [
    m1(1, { _repeatStart: true }), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 4 }), m1(5),
  ]
  assertEq('{1} {4} ("1, 2, 3" then "4"): four passes', order(sharedFour), [0, 1, 0, 1, 0, 1, 0, 2, 3])
  assertEq('ABC |1,2 … :|3 plays three passes and what follows',
    order(parseABC('X:1\nM:4/4\nL:1/4\nK:C\n|: CCCC |1,2 DDDD :|3 EEEE || FFFF |]', 'x.abc').measures), [0, 1, 0, 1, 0, 2, 3])
  assertEq('a lone {1} is still played once (no second pass through it)',
    order([m1(1, { _repeatStart: true }), m1(2, { _volta: 1, _repeatEnd: true }), m1(3)]), [0, 1, 0, 2])

  // An absurd ending number from a file: at most MAX_PASSES (8) passes
  const huge: Measure[] = [
    m1(1, { _repeatStart: true }), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 99999999 }), m1(4), m1(5), m1(6),
  ]
  assertEq('{99999999}: capped at 8 passes, then the piece goes on', order(huge),
    [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 3, 4, 5])

  // To Coda after the D.C. jumps from the {3} ending's bar
  const coda: Measure[] = [
    m1(1, { _repeatStart: true }), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 2 }), m1(4, { _volta: 3, _directions: ['To Coda'] }),
    m1(5, dir('D.C. al Coda')), m1(6, dir('Coda')),
  ]
  assertEq('To Coda on the {3}: ignored on the way down, taken after D.C.', order(coda), [0, 1, 0, 2, 0, 3, 4, 0, 3, 5])
})

describe('8. nearestNoteStart: a note that sounds twice seeks to the closer occurrence', () => {
  // |: A B :|  → A B A B ; each note sounds at 0/2 (A) and 1/3 (B)
  const ms: Measure[] = [m1(1, { _repeatStart: true }), m1(2, { _repeatEnd: true })]
  const ev = build(ms)
  const near = (m: number, n: number, at: number) => nearestNoteStart(ev, m, n, at)
  assertEq('at the start → first occurrence', near(0, 0, 0), 0)
  assertEq('in the second pass → second occurrence', near(0, 0, 2.5), 2)
  assertEq('closer to the second pass → second occurrence', near(1, 0, 3), 3)
  assertEq('unknown note → null', near(5, 0, 0), null)

  // Grace + main under one (m, n) are ONE occurrence, starting at the grace
  const grace: Measure[] = [
    measure([note({ degree: 1, graceNote: { degree: 2, octave: 0, accidental: '' } })], { _repeatEnd: true }),
  ]
  const gEv = build(grace)
  assertEq('grace + main are one occurrence', [nearestNoteStart(gEv, 0, 0, 0), nearestNoteStart(gEv, 0, 0, 1.2)], [0, 1])
})

describe('9. A tie after a very short grace-noted note holds the main pitch (roundtrip-invariant/06)', () => {
  const r6 = (x: number) => Math.round(x * 1e6) / 1e6
  const timed = (ms: Measure[]) => build(ms).map((e) => [r6(e.startBeat), r6(e.durBeats), e.midi])
  const graceNote = { degree: 2, octave: 2, accidental: '#' as const }   // #2'' = 87; 3 = 64
  const short = (p: Partial<NoteObject> = {}) => note({ degree: 3, type: '32nd', graceNote, ...p })
  const held = (p: Partial<NoteObject> = {}) => note({ degree: 3, tie: true, ...p })

  assertEq('3///[#2\'\'] ⌒ 3: the grace, then 3 to the end of the continuation',
    timed([measure([short(), held()])]), [[0, 0.125, 87], [0.125, 1, 64]])
  assertEq('a chord note under the 3 is held with it',
    timed([measure([short({ chordNotes: [{ degree: 1, octave: 0, accidental: '' }] }), held()])]),
    [[0, 0.125, 87], [0.125, 1, 64], [0.125, 1, 60]])
  assertEq('two continuations, across a barline: held to the end of the last one',
    timed([measure([short(), held()]), measure([held()])]), [[0, 0.125, 87], [0.125, 2, 64]])
  assertEq('untied 3///[2] keeps its timing',
    timed([measure([short({ graceNote: { degree: 2, octave: 0, accidental: '' } })])]), [[0, 0.125, 62], [0.125, 0.01, 64]])
  // A tuplet 32nd is shorter than its grace note: the main note starts past its own written end
  assertEq('a tuplet 32nd: held from the end of the grace to the end of the continuation (2/9 of a beat)',
    timed([measure([short({ tuplet: 9 }), held({ type: '32nd', tuplet: 9 })])]), [[0, 0.125, 87], [0.125, 0.097222, 64]])
  assertEq('32nds of a 15-tuplet end 0.0083 beats after the grace: the main note keeps the shortest length, 0.01',
    timed([measure([short({ tuplet: 15 }), held({ type: '32nd', tuplet: 15 })])]), [[0, 0.125, 87], [0.125, 0.01, 64]])

  // Nothing is left to lengthen after silence
  const struck = [[0, 1, 64]]
  const first = () => measure([note({ degree: 3 })])
  assertEq('tie after a rest lengthens nothing',
    timed([measure([note({ degree: 3 }), note({ degree: 0, rest: true }), held()])]), struck)
  assertEq('tie after a silent bar lengthens nothing',
    timed([first(), measure([note({ degree: 0, rest: true, type: 'whole' })]), measure([held()])]), struck)
  assertEq('tie after a [N] block lengthens nothing', timed([first(), { _multiRest: 2 }, measure([held()])]), struck)
  assertEq('tie at the start of the score lengthens nothing', timed([measure([held(), note({ degree: 3 })])]), [[1, 1, 64]])

  // What a tie holds is the note played before it, not the one written before it
  const repeated = measure([held(), short()])
  repeated._repeatStart = true
  repeated._repeatEnd = true
  assertEq('a repeat back to a bar that opens with a tie holds the last note played, not its grace',
    timed([repeated]), [[1, 0.125, 87], [1.125, 1, 64], [2.125, 0.125, 87], [2.25, 0.01, 64]])
})

describe('Route B: direction tags typed inside a bar play like the barline form', () => {
  const read = (body: string) => order(parseFromText(`Key: C   Time: 4/4\n${body}`).measures)
  const hung = read('| 1 1 1 1 | 2 2 2 2 ||&segno | 3 3 3 3 ||&tocoda | 4 4 4 4 ||&ds | 5 5 5 5 ||&coda')
  assertEq('D.S. al Coda on barlines', hung, [0, 1, 2, 3, 1, 2, 4])
  assertEq('the same typed in the bars', read('| 1 1 1 1 | &segno 2 2 2 2 | 3 3 &tocoda 3 3 | 4 4 4 4 &ds | &coda 5 5 5 5 |'), hung)
})

// ============================================================================
describe('several directions on one bar (followups-2026-12 03)', () => {
  const two = (...d: string[]) => ({ _directions: d })
  const order = (ms: Measure[]) => expandRepeats(ms).map((e) => e.measureIdx)
  // Segno, To Coda + D.S. on one bar, Coda: through, back at the D.S., and at the second visit to the Coda
  for (const d of [['To Coda', 'D.S. al Coda'], ['D.S. al Coda', 'To Coda']]) {
    assertEq(`${d.join(' + ')}: a D.S. al Coda on one bar`,
      order([m1(1, two('Segno')), m1(2, two(...d)), m1(3, two('Coda'))]), [0, 1, 0, 1, 2])
  }
  assertEq('To Coda + D.C.: the same from the start', order([m1(1), m1(2, two('To Coda', 'D.C.')), m1(3), m1(4, two('Coda'))]), [0, 1, 0, 1, 3])
  assertEq('Fine + D.C.: jumps first, ends there the second time', order([m1(1), m1(2, two('Fine', 'D.C.')), m1(3)]), [0, 1, 0, 1])
  assertEq('To Coda is checked before Fine', order([m1(1, two('To Coda', 'Fine')), m1(2, two('D.C.')), m1(3, two('Coda'))]), [0, 1, 0, 2])
  assertEq('…with no Coda to go to, Fine ends it', order([m1(1, two('To Coda', 'Fine')), m1(2, two('D.C.')), m1(3)]), [0, 1, 0])
  assertEq('a Segno beside a Fine is still the D.S. target',
    order([m1(1), m1(2, two('Segno', 'Fine')), m1(3, two('D.S.'))]), [0, 1, 2, 1])
  assertEq('D.C. and D.S. on one bar: the last written jumps',
    order([m1(1), m1(2, two('Segno')), m1(3, two('D.C.', 'D.S.'))]), [0, 1, 2, 1, 2])
})


// ============================================================================
describe('the runaway guard follows from the score (followups-2026-12 06)', () => {
  const dir = (d: string) => ({ _directions: [d] })
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a + k)
  // `len` bars of a section, its endings {1}…{n} (`:|` on the {1}), then `tail`
  const endings = (len: number, n: number, ...tail: MeasureArray[]): Measure[] => [
    ...range(1, len).map((k) => m1(1, k === 1 ? { _repeatStart: true } : {})),
    ...range(1, n).map((k) => m1(2, { _volta: k, ...(k === 1 && { _repeatEnd: true }) })),
    ...tail,
  ]
  // Bars 0…len-1, then pass k takes ending `len + k - 1`
  const passes = (len: number, n: number) => range(1, n).flatMap((k) => [...range(0, len - 1), len + k - 1])

  assertEq('five endings and a D.C.: played to the last bar',
    order(endings(10, 5, m1(3, dir('D.C.')))), [...passes(10, 5), 15, ...range(0, 9), 14, 15])
  // At most 8 passes; the {9} is heard after the D.C., as the last ending
  assertEq('nine endings and a D.C.', order(endings(10, 9, m1(3, dir('D.C.')))), [...passes(10, 8), 19, ...range(0, 9), 18, 19])

  const nested: Measure[] = [m1(1, { _repeatStart: true }), m1(2), m1(3, { _repeatStart: true }), m1(4, { _repeatEnd: true }), m1(5, { _repeatEnd: true })]
  assertEq('nested |: (the inner one wins)', order(nested), [0, 1, 2, 3, 2, 3, 4, 4])

  const inside: Measure[] = [m1(1, { _repeatStart: true, _directions: ['Segno'] }), m1(2, dir('D.S.')), m1(3, { _repeatEnd: true })]
  assertEq('a D.S. inside a repeat: one jump, no repeats after it', order(inside), [0, 1, 0, 1, 2])

  const noStart: Measure[] = [m1(1), m1(2, { _repeatEnd: true }), m1(3), m1(4, { _repeatEnd: true }), m1(5, dir('D.C.'))]
  assertEq(':| with no |:, then D.C.', order(noStart), [0, 1, 0, 1, 2, 3, 2, 3, 4, 0, 1, 2, 3, 4])

  // 1000 bars: the longest a section can be
  const long = endings(992, 8, m1(3, dir('D.C.')))
  assertEq('1000 bars, eight endings, D.C.: all of it', order(long), [...passes(992, 8), 1000, ...range(0, 991), 999, 1000])

  const pathological = Array.from({ length: 1000 }, () => m1(1, { _repeatStart: true, _repeatEnd: true, _volta: 8, _directions: ['D.C.'] }))
  assertEq('a malformed 1000 bars stops in bounded time', order(pathological).length <= 1000 * 9, true)
})

// ============================================================================
describe('an ending with no first ending before it is a plain bar (followups-2026-12 06)', () => {
  const open = { _repeatStart: true }
  assertEq('{2} with no repeat at all: played', order([m1(1), m1(2, { _volta: 2 }), m1(3)]), [0, 1, 2])
  assertEq('{2} inside a repeat: on every pass',
    order([m1(1, open), m1(2, { _volta: 2 }), m1(3, { _repeatEnd: true })]), [0, 1, 2, 0, 1, 2])
  assertEq('{2} carrying the :| keeps the repeat',
    order([m1(1, open), m1(2, { _volta: 2, _repeatEnd: true }), m1(3)]), [0, 1, 0, 1, 2])
  assertEq('{3} {4} with no {1}: both plain', order([m1(1, { _volta: 3 }), m1(2, { _volta: 4 }), m1(3)]), [0, 1, 2])
  assertEq('a {1} before the last |: does not count',
    order([m1(1, open), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 2 }), m1(4, open), m1(5, { _volta: 2 }), m1(6)]),
    [0, 1, 0, 2, 3, 4, 5])
  // Both were skipped on the first pass of the new section, and there was no second
  assertEq('nor does a {1} of a repeat that is over',
    order([m1(1, open), m1(2, { _volta: 1, _repeatEnd: true }), m1(3, { _volta: 2 }), m1(4), m1(5, { _volta: 2 }), m1(6)]),
    [0, 1, 0, 2, 3, 4, 5])
  assertEq('nor when the first repeat never had its {2}',
    order([m1(1, open), m1(2, { _volta: 1, _repeatEnd: true }), m1(3), m1(4, { _volta: 2 }), m1(5)]), [0, 1, 0, 2, 3, 4])
  // {1} B | C :| {2} D :| {3} E: the bracket after C has no {1} of its own
  assertEq('a {1} further back than the bracket still counts', order([
    m1(1, open), m1(2, { _volta: 1 }), m1(3, { _repeatEnd: true }), m1(4, { _volta: 2, _repeatEnd: true }), m1(5, { _volta: 3 }),
  ]), [0, 1, 2, 0, 2, 3, 0, 2, 4])
})

describe('A click on a held note\'s continuation starts the held note', () => {
  const played = (body: string) => { const p = parseFromText(body); return build(p.measures) }
  const seek = (body: string, m: number, n: number, at = 0) => nearestNoteStart(played(body), m, n, at)
  assertEq('the digit of a short continuation', seek('1 2 3 ( 5/ 5/ ) | 1 2 3 4 ||', 0, 4), 3)
  assertEq('…of one tied over a barline', seek('1 2 3 1/ ( 5/ | 5/ ) 1/ 2 3 4 ||', 1, 0), 3.5)
  assertEq('a plain - that is a tie of its own, as the digit', seek('1 2 3 5 | - 2 3 4 ||', 1, 0), 3)
  assertEq('a chain: every link', [1, 2].map(m => seek('1 2 3 5 | - - - - | - 2 3 4 ||', m, 0)), [3, 3])
  const twice = '|: 1 2 3 5 | - 2 3 4 :|'
  assertEq('a repeat: the nearest time it sounds', [seek(twice, 1, 0, 0), seek(twice, 1, 0, 20)], [3, 11])
  assertEq('a grace note starts it', seek('1 2 3 5[2] | - 2 3 4 ||', 1, 0), 3)
  assertEq('an ornament is one start', seek('1 2 3 5[tr] | - 2 3 4 ||', 1, 0, 3.9), 3)
  assertEq('nothing held: nothing to start', seek('1 2 3 0 | - 2 3 4 ||', 1, 0), null)
  assertEq('a struck note is as before', seek(twice, 0, 3, 20), 11)
})

console.log(`\n${'='.repeat(50)}`)
console.log(`Results: ${pass} passed, ${fail} failed`)
if (fail > 0) {
  console.log('\nFailures:')
  failures.forEach((f) => console.log(`  · ${f}`))
  process.exit(1)
}
