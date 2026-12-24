// Tests for the small modules several parts share: direction text, meter strings,
// Route B header lines, tuplet factors, unpitched notes in playback.
// Run via: npx tsx scripts/test-shared.ts

import { classifyDirection, addDirections } from '../src/lib/directions'
import { parseMeter, barBeatsOf } from '../src/lib/meter'
import { HEADER_LINE_RE, cleanTitle, parseHeaderLine } from '../src/lib/textHeader'
import { tupletFactor } from '../src/lib/duration'
import { scoreArcs } from '../src/lib/slurs'
import { buildPlaybackEvents, expandRepeats, nearestNoteStart, totalBeatsOf } from '../src/lib/playback'
import { isUnpitched } from '../src/types/score'
import type { Measure, MeasureArray, NoteObject } from '../src/types/score'

let pass = 0
let fail = 0

function assertEq(label: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a === e) {
    pass++
    console.log(`  ✓ ${label}`)
  } else {
    fail++
    console.log(`  ✗ ${label}`)
    console.log(`    expected: ${e}`)
    console.log(`    actual:   ${a}`)
  }
}

function describe(name: string, fn: () => void) {
  console.log(`\n── ${name} ──`)
  fn()
}

function note(p: Partial<NoteObject> = {}): NoteObject {
  return {
    degree: 1, octave: 0, type: 'quarter', dot: false, tie: false, rest: false,
    accidental: '', slurStart: false, slurStop: false, ...p,
  }
}
const measure = (notes: NoteObject[], meta: Partial<MeasureArray> = {}): MeasureArray =>
  Object.assign(notes.slice() as unknown as MeasureArray, meta)

describe('addDirections: one of each kind on a bar, in reading order', () => {
  assertEq('two kinds are both kept, as written', addDirections([], ['To Coda', 'D.S.']), ['To Coda', 'D.S.'])
  assertEq('a repeated kind keeps the last one, where it was written', addDirections(['D.S.', 'To Coda'], ['D.S. al Coda']), ['To Coda', 'D.S. al Coda'])
  assertEq('D.C. and D.S. are two kinds', addDirections(['D.C.'], ['D.S.']), ['D.C.', 'D.S.'])
  assertEq('free text is no kind: kept, and not doubled', addDirections(['rit.'], ['Fine', 'rit.']), ['Fine', 'rit.'])
  assertEq('an empty text adds nothing, and nothing given is an empty list', [addDirections(undefined, ['']), addDirections(undefined, [])], [[], []])
})

describe('classifyDirection: one reading of the printed words', () => {
  const kinds = (xs: string[]) => [...new Set(xs.map(classifyDirection))]
  assertEq('Fine', kinds(['Fine', 'FINE', ' fine ', 'Fine.']), ['fine'])
  assertEq('D.C. in every spelling', kinds(['D.C.', 'D.C', 'DC', 'D. C. al Fine', 'D.C. al Fine', 'DC al Fine', 'Da Capo', 'Da capo al Fine']), ['dc'])
  assertEq('D.S. in every spelling', kinds(['D.S.', 'D.S', 'DS', 'D. S. al Coda', 'DS al Fine', 'Dal Segno', 'dal segno al Coda']), ['ds'])
  assertEq('Segno', kinds(['Segno', 'segno', '𝄋']), ['segno'])
  assertEq('To Coda is not Coda', [classifyDirection('To Coda'), classifyDirection('Coda'), classifyDirection('𝄌')], ['tocoda', 'coda', 'coda'])
  assertEq('a sign in front of words is decoration: the words decide',
    ['𝄌 To Coda', '𝄌To Coda', '𝄋 D.S. al Coda', '𝄌 Coda', '𝄋 Segno'].map(classifyDirection), ['tocoda', 'tocoda', 'ds', 'coda', 'segno'])
  assertEq('…and a sign with other words stays that sign', ['𝄌 2', '𝄋 rit.'].map(classifyDirection), ['coda', 'segno'])
  assertEq('other words are nothing', kinds(['', 'rit.', 'define', 'dolce', 'dsus', 'dcx', 'Allegro', 'finely']), [null])
  assertEq('missing text', [classifyDirection(undefined), classifyDirection(null)], [null, null])
})

describe('D.C. spellings drive playback the same way', () => {
  const order = (dir: string) => expandRepeats([
    measure([note()]), measure([note()], { _directions: ['Fine'] }), measure([note()], { _directions: [dir] }),
  ]).map(e => e.measureIdx).join(' ')
  for (const dir of ['D.C.', 'DC al Fine', 'Da Capo', 'D. C. al Fine']) assertEq(dir, order(dir), '0 1 2 0 1')
})

describe('parseMeter / barBeatsOf', () => {
  assertEq('4/4', parseMeter('4/4'), { beats: 4, beatType: 4 })
  assertEq('additive meters add up', [parseMeter('3+2/8'), barBeatsOf('3+2/8')], [{ beats: 5, beatType: 8 }, 2.5])
  assertEq('6/8 is 3 quarters, 2/2 is 4', [barBeatsOf('6/8'), barBeatsOf('2/2')], [3, 4])
  assertEq('unreadable → 4/4', [parseMeter('none'), parseMeter(''), parseMeter(undefined), parseMeter('0/4')].map(m => `${m.beats}/${m.beatType}`), ['4/4', '4/4', '4/4', '4/4'])
  assertEq('a mistyped numerator is capped', parseMeter('44444444/4').beats, 64)
})

describe('parseHeaderLine', () => {
  assertEq('not a header', [parseHeaderLine('| 1 2 3 4 |'), parseHeaderLine(''), HEADER_LINE_RE.test('Keyboard')], [null, null, false])
  assertEq('three fields on one line', parseHeaderLine('Key: C   Time: 4/4   Tempo: 120'), { key: 'C', time: '4/4', tempo: '120' })
  assertEq('a title is the whole line', parseHeaderLine('Title: Tempo: 60 Key: G study'), { title: 'Tempo: 60 Key: G study' })
  assertEq('leading space, case, space before the colon', parseHeaderLine('  key : G   time : 3/4'), { key: 'G', time: '3/4' })
  assertEq('full-width colon', parseHeaderLine('Key：G'), { key: 'G' })
  const key = (s: string) => parseHeaderLine(`Key: ${s}`)?.key
  assertEq('keys as printed in a Jianpu score', ['G', 'Bb', 'B♭', 'F#', 'F♯', '1=G', '1 = ♭B', 'bB', '♯F', '#C'].map(key), ['G', 'Bb', 'Bb', 'F#', 'F#', 'G', 'Bb', 'Bb', 'F#', 'C#'])
  assertEq('key of "1=D Time: 2/4" keeps its line', parseHeaderLine('Key: 1=D   Time: 2/4'), { key: 'D', time: '2/4' })
  const tempo = (s: string) => parseHeaderLine(`Tempo: ${s}`)?.tempo
  assertEq('tempo: plain, ♩=120, 1/4=120, c. 100, 92.6', ['120', '♩=120', '1/4=120', 'c. 100', '92.6'].map(tempo), ['120', '120', '120', '100', '93'])
  assertEq('a tempo of nothing is nothing', tempo('0') ?? null, null)
  assertEq('common time', [parseHeaderLine('Time: C')?.time, parseHeaderLine('Time: C|')?.time], ['4/4', '2/2'])
  assertEq('a title never spans lines', cleanTitle(' 望春風\n  胡阮 '), '望春風 胡阮')
})

describe('tupletFactor: powers of two are compound-meter groups', () => {
  assertEq('2 3 4 5 6 7 8', [2, 3, 4, 5, 6, 7, 8].map(n => +tupletFactor(n).toFixed(4)), [1.5, 0.6667, 0.75, 0.8, 0.6667, 0.5714, 0.75])
  assertEq('a 4:3 group fills three eighths', 4 * 0.5 * tupletFactor(4), 1.5)
})

describe('scoreArcs().slurs: only slurs that can be drawn', () => {
  const n = (d: number, p: Partial<NoteObject> = {}) => note({ degree: d, ...p })
  const pairs = (...ms: NoteObject[][]) => [...scoreArcs(ms.map(m => measure(m))).slurs].map(([a, b]) => `${a.degree}-${b.degree}`)
  assertEq('a plain slur', pairs([n(1, { slurStart: true }), n(2), n(3, { slurStop: true })]), ['1-3'])
  assertEq('across a barline', pairs([n(1, { slurStart: true })], [n(2, { slurStop: true })]), ['1-2'])
  assertEq('chained on one note', pairs([n(1, { slurStart: true }), n(2, { slurStart: true, slurStop: true }), n(3, { slurStop: true })]), ['1-2', '2-3'])
  assertEq('a start that never closes is not a slur', pairs([n(1, { slurStart: true }), n(2), n(3)]), [])
  assertEq('…and does not swallow the next one', pairs([n(1, { slurStart: true }), n(2)], [n(3, { slurStart: true }), n(4, { slurStop: true })]), ['3-4'])
  assertEq('a stop with no start is nothing', pairs([n(1), n(2, { slurStop: true })]), [])
  assertEq('rests carry no slur', pairs([n(1, { slurStart: true }), n(0, { rest: true, slurStop: true }), n(3)]), [])
})

describe('scoreArcs: slurs and short-tie arcs from one pairing', () => {
  const n = (d: number, p: Partial<NoteObject> = {}) => note({ degree: d, ...p })
  const e = (d: number, p: Partial<NoteObject> = {}) => n(d, { type: 'eighth', ...p })
  const tied = (d: number, p: Partial<NoteObject> = {}) => e(d, { tie: true, ...p })
  const ties = (...ms: Measure[]) => [...scoreArcs(ms).ties].map(([a, b]) => `${a.degree}${a.type[0]}-${b.degree}${b.type[0]}`)
  const bar = (...ns: NoteObject[]) => measure(ns)
  assertEq('a half-beat tie across a barline joins the note it continues',
    ties(bar(n(1), n(5, { type: 'eighth' })), bar(tied(5), n(2))), ['5e-5e'])
  assertEq('…within one bar', ties(bar(e(5), tied(5), n(2))), ['5e-5e'])
  assertEq('a one-beat tie is a dash, not an arc', ties(bar(n(5)), bar(n(5, { tie: true }))), [])
  assertEq('…and so is a longer one', ties(bar(n(5, { type: 'half' }), n(5, { type: 'half', dot: true, tie: true }))), [])
  assertEq('a dotted-eighth continuation is short (0.75 beat)', ties(bar(n(5), n(5, { type: 'eighth', dot: true, tie: true }))), ['5q-5e'])
  assertEq('a triplet quarter (2/3 beat) is short', ties(bar(n(5, { tuplet: 3 }), n(5, { tuplet: 3, tie: true }))), ['5q-5q'])
  assertEq('a note that is not a tie draws no arc', ties(bar(e(5), e(5))), [])
  assertEq('a chain of short ties joins each to the one before', ties(bar(e(5), tied(5), tied(5))), ['5e-5e', '5e-5e'])
  assertEq('a tie after a rest has nothing to continue', ties(bar(n(0, { rest: true }), tied(5))), [])
  assertEq('…nor at the very start', ties(bar(tied(5))), [])
  assertEq('…nor after a multi-rest block', ties(bar(e(5)), { _multiRest: 2 } as unknown as Measure, bar(tied(5))), [])
  assertEq('an X hit is drawn again as X', ties(bar(e(0), tied(0))), ['0e-0e'])
  const slurAndTie = [bar(n(1, { slurStart: true }), e(5), tied(5, { slurStop: true }))]
  assertEq('slurs come out of the same pairing, unchanged', [...scoreArcs(slurAndTie).slurs].map(([a, b]) => `${a.degree}-${b.degree}`), ['1-5'])
  assertEq('a slur and a tie on the same notes are both kept', ties(...slurAndTie), ['5e-5e'])
  assertEq('16th and 32nd continuations are short (type initial: 1 = 16th, 3 = 32nd)',
    ties(bar(n(5, { type: '16th' }), n(5, { type: '16th', tie: true }), n(5, { type: '32nd', tie: true }))), ['51-51', '51-53'])
  assertEq('a short tie after a one-beat "-" joins the digit before the dash',
    ties(bar(n(1), n(2), n(3), n(5)), bar(n(5, { tie: true }), tied(5), n(2, { type: 'eighth' }), n(3), n(4))), ['5q-5e'])
  const head = n(5)
  assertEq('…that digit is the key', scoreArcs([bar(n(1), n(2), n(3), head), bar(n(5, { tie: true }), tied(5), n(2))]).ties.has(head), true)
  assertEq('a continuation whose note before was edited to another pitch stays a dash',
    ties(bar(e(3), tied(5)), bar(e(5), tied(5, { octave: 1 })), bar(e(5, { accidental: '#' }), tied(5))), [])
  // Chords: the same rule as the text reader's ( 5:3 5:3/ ) (sameTiePitch)
  const c3 = [{ degree: 3, octave: 0, accidental: '' as const }]
  const c2 = [{ degree: 2, octave: 0, accidental: '' as const }]
  assertEq('a continuation with the same chord notes is a tie arc', ties(bar(e(5, { chordNotes: c3 }), tied(5, { chordNotes: c3 }))), ['5e-5e'])
  assertEq('…one that names no chord carries the chord on (a long note\'s pieces)', ties(bar(e(5, { chordNotes: c3 }), tied(5))), ['5e-5e'])
  assertEq('…one that names another chord is not drawn as this chord\'s tie', ties(bar(e(5, { chordNotes: c3 }), tied(5, { chordNotes: c2 }))), [])
})

describe('Unpitched notes', () => {
  const x = note({ degree: 0 })
  assertEq('isUnpitched', [isUnpitched(x), isUnpitched(note({ degree: 0, rest: true })), isUnpitched(note())], [true, false, false])
  const ms: Measure[] = [measure([x, x, note({ degree: 5 }), x])]
  const ev = buildPlaybackEvents(expandRepeats(ms), ms, 'C', '4/4')
  assertEq('every X is a hit at its place, with no pitch (no NaN reaches the synth)',
    ev.map(e => [e.startBeat, e.durBeats, e.midi, e.noteIdx]), [[0, 1, null, 0], [1, 1, null, 1], [2, 1, 67, 2], [3, 1, null, 3]])

  // An all-X part: | X X- 0 X | under |: :| — the tie lengthens the hit
  // (no second attack), the rest is silent time, and the repeat plays it twice.
  const tie = note({ degree: 0, tie: true })
  const rest = note({ degree: 0, rest: true })
  const allX: Measure[] = [measure([x, x, tie, rest], { _repeatStart: true }), measure([x], { _repeatEnd: true })]
  const xEv = buildPlaybackEvents(expandRepeats(allX), allX, 'C', '4/4')
  assertEq('an all-X part plays every hit, through ties, rests and a repeat',
    xEv.map(e => [e.startBeat, e.durBeats, e.measureIdx]),
    [[0, 1, 0], [1, 2, 0], [4, 1, 1], [5, 1, 0], [6, 2, 0], [9, 1, 1]])
  assertEq('…to the end', totalBeatsOf(xEv), 10)
  assertEq('clicking the second X of the second pass seeks to it', nearestNoteStart(xEv, 0, 1, 7), 6)
})

// ============================================================================

console.log(`\n${'='.repeat(50)}`)
console.log(`Results: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
