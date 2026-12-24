// Regression tests for the second audit of the Route B text editor (editor.ts) and
// the edit-note logic. The React handlers (IME guard, empty-save guard, backdrop close)
// are not covered here: they have no pure seam, they were checked in the browser.
// Run via: npx tsx scripts/test-audit2-editor.ts

import {
  serializeToText, parseFromText, withNoteEdited, editedNote, measureIdxFromOrigIdx, computeOrigIdxMap,
} from '../src/lib/editor'
import { renderJianpuSVG } from '../src/lib/renderer'
import { DOMParser } from 'linkedom'
import { transposeNoteObjects, parseXMLToNoteObjects, splitDuration } from '../src/lib/parser'
import { parseABC } from '../src/lib/abcParser'
import { buildPlaybackEvents, expandRepeats } from '../src/lib/playback'
import { noteBeats } from '../src/lib/duration'
import { scoreArcs } from '../src/lib/slurs'
import { isUnpitched } from '../src/types/score'
import type { Measure, MeasureArray, NoteObject } from '../src/types/score'

// A bar's directions as one string, so expectations stay short ('' = none)
const dirText = (m: unknown) => ((m as { _directions?: string[] })._directions ?? []).join('+')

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
const measure = (notes: NoteObject[], meta: Partial<MeasureArray> = {}): MeasureArray => {
  const arr = notes.slice() as unknown as MeasureArray
  arr._repeatStart = false
  arr._repeatEnd = false
  arr._directions = []
  arr._dynamic = ''
  arr._wedge = null
  return Object.assign(arr, meta)
}
const bar = (meta: Partial<MeasureArray> = {}) => measure([1, 2, 3, 4].map(d => note({ degree: d })), meta)

const parse = (text: string) => parseFromText(text)
const ms = (text: string) => parse(text).measures
const isMeasure = (m: Measure): m is MeasureArray => Array.isArray(m)
// One line per measure: degrees ('0' = rest, 'X' = unpitched), + the marks that matter here
function shape(measures: Measure[]): string[] {
  return measures.map(m => {
    if (!isMeasure(m)) return `[${(m as { _multiRest: number })._multiRest}]`
    const notes = m.map(n => n.rest ? '0' : isUnpitched(n) ? 'X' : String(n.degree)).join('')
    const marks = [
      m._repeatStart && '|:', m._repeatEnd && ':|', dirText(m) && `&${dirText(m)}`,
      m._dynamic && `&${m._dynamic}`, m._wedge && m._wedge, m._volta !== undefined && `{${m._volta}}`,
      m._timeSig && `@${m._timeSig}`, m._key && `1=${m._key}`, m._pickup && 'pickup',
    ].filter(Boolean).join(' ')
    return marks ? `${notes} ${marks}` : notes
  })
}
const bodyOf = (measures: Measure[], time = '4/4') => serializeToText(measures, 'C', time, '', '').split('\n').slice(1).join('\n')

// Every position must land on the note it names (cursor sync reads both index spaces)
function positionsAgree(text: string): boolean {
  const p = parse(text)
  return p.positions.every(pos => {
    if (pos.measureIdx < 0) return true
    const mi = measureIdxFromOrigIdx(p.measures, pos.measureIdx)
    const m = p.measures[mi]
    const n = isMeasure(m) ? m[pos.noteIdx] : undefined
    if (!n) return false
    const src = text.slice(pos.start, pos.end)
    return n.rest ? src.startsWith('0') : isUnpitched(n) ? /^[Xx]/.test(src) : src.includes(String(n.degree))
  })
}

// ============================================================================

describe('1. a title with a line break stays one header line', () => {
  const text = serializeToText([bar()], 'C', '4/4', '120', '望春風\n胡阮')
  assertEq('Title line is cleaned', text.split('\n')[0], 'Title: 望春風 胡阮')
  const p = parse(text)
  assertEq('time and tempo are read as fields, not notes', [p.titleStr, p.timeStr, p.tempoStr, shape(p.measures)], ['望春風 胡阮', '4/4', '120', ['1234']])
  assertEq('a title of only whitespace writes no Title line', serializeToText([bar()], 'C', '4/4', '', ' \n ').startsWith('Key:'), true)
})

describe('2. header lines go through the shared reader', () => {
  const p = parse('key: 1=G   time: 3/4   tempo: ♩=96\n| 1 2 3 |')
  assertEq('lower case, 1=G, ♩=96', [p.keyStr, p.timeStr, p.tempoStr, shape(p.measures)], ['G', '3/4', '96', ['123']])
  assertEq('♭B and leading spaces', parse('  Key: ♭B\n| 1 |').keyStr, 'Bb')
  assertEq('full-width colon', parse('Key：D\n| 1 |').keyStr, 'D')
  const gap = parse('Title: a\n\n\nKey: D\n\n\nTime: 2/4\n\n| 1 2 |')
  assertEq('blank lines between headers do not count toward the 4', [gap.titleStr, gap.keyStr, gap.timeStr, shape(gap.measures)], ['a', 'D', '2/4', ['12']])
  const five = parse('Key: D\nTime: 2/4\nTempo: 90\nTitle: x\nKey: G\n| 1 2 |')
  assertEq('at most 4 header lines', [five.keyStr, five.titleStr], ['D', 'x'])
  const none = parseFromText('| 1 2 3 4 |', 'G', '3/4', '90', 'T')
  assertEq('no header: the fallbacks stand', [none.keyStr, none.timeStr, none.tempoStr, none.titleStr], ['G', '3/4', '90', 'T'])
  const partial = parseFromText('Tempo: 80\n| 1 |', 'G', '3/4', '90', 'T')
  assertEq('a field that is absent keeps its fallback', [partial.keyStr, partial.timeStr, partial.tempoStr, partial.titleStr], ['G', '3/4', '80', 'T'])
  assertEq('a Title line is all title', parse('Title: Key: G study\n| 1 |').titleStr, 'Key: G study')
  assertEq('"Time: 4/4" never becomes notes', shape(parse('Time: 4/4\nKey: C\n| 1 |').measures), ['1'])
})

describe('3. [0] and huge [N]', () => {
  const p = parse('| [0] | 1 2 3 4 |')
  assertEq('[0] is ignored', shape(p.measures), ['1234'])
  assertEq('and the renderer survives it', renderJianpuSVG(p.measures, 'C', '4/4', 'T', 600, '', false).includes('<svg'), true)
  assertEq('[5000] is capped at 999', (ms('| [5000] |')[0] as { _multiRest: number })._multiRest, 999)
  assertEq('[999] stays', (ms('| [999] |')[0] as { _multiRest: number })._multiRest, 999)
  assertEq('a plain [4] is still one block', shape(ms('| [4] | 1 |')), ['[4]', '1'])
})

describe('4. markings around [N] survive', () => {
  assertEq('repeat start before [N]', shape(ms('|: [4] | 1 2 3 4 :|')), ['0 |:', '[3]', '1234 :|'])
  assertEq('…with N = 2 the rest is a plain measure', shape(ms('|: [2] |')), ['0 |:', '0'])
  assertEq('…with N = 1 there is only the marked one', shape(ms('|: [1] |')), ['0 |:'])
  assertEq('time signature before [N]', shape(ms('| 1 2 3 4 | @3/4 [4] |')), ['1234', '0 @3/4', '[3]'])
  assertEq('dynamic before [N]', shape(ms('| &f [4] |')), ['0 &f', '[3]'])
  assertEq('repeat start + time signature + dynamic together', shape(ms('|: @3/4 &p [3] |')), ['0 |: &p @3/4', '[2]'])
  assertEq('volta before [N] marks all of them', shape(ms('| {1} [3] |')), ['0 {1}', '0 {1}', '0 {1}'])
  assertEq('volta then repeat end', shape(ms('| {1} [2] :|')), ['0 {1}', '0 :| {1}'])
  assertEq('an active hairpin goes through the rests', shape(ms('| < 1 2 3 4 | [2] | 5 6 7 1 ! |')), ['1234 cresc', '0 cresc', '0 cresc', '5671 cresc'])
  assertEq('a hairpin opened right before [N]', shape(ms('| < [2] | 1 ! |')), ['0 cresc', '0 cresc', '1 cresc'])
  assertEq('repeat end right after [N] goes on the last rest', shape(ms('| [4] :|')), ['[3]', '0 :|'])
  assertEq('…also for a block of 2', shape(ms('| [2] :|')), ['0', '0 :|'])
  assertEq('…and a block of 1', shape(ms('| [1] :|')), ['0 :|'])
  assertEq('direction right after [N]', shape(ms('| [4] ||&fine')), ['[3]', '0 &Fine'])
  assertEq(':|&dc right after [N]', shape(ms('| [3] :|&dc')), ['[2]', '0 :| &D.C.'])
  assertEq('a bare [4] with nothing before it is unchanged', shape(ms('[4] | 1 |')), ['[4]', '1'])
  assertEq('a rest block with no closing mark stays a block', shape(ms('| [4] | 1 2 3 4 :|')), ['[4]', '1234 :|'])
  assertEq('a closing mark on an empty measure goes on the previous measure', shape(ms('| 1 2 3 4 | :|')), ['1234 :|'])
  assertEq('…also a direction', shape(ms('| 1 2 3 4 | ||&dc')), ['1234 &D.C.'])
  assertEq('…also a rest block behind a plain barline', shape(ms('| [4] | :| 1 |')), ['[3]', '0 :|', '1'])
  assertEq('a plain barline keeps doing nothing', shape(ms('| 1 2 3 4 | | 5 |')), ['1234', '5'])
  for (const t of ['|: [4] | 1 2 3 4 :|', '| {1} [2] :| {2} 1 2 3 4 ||', '| [4] :| 1 2 3 4 |', '| &f [3] | 1 2 3 4 ||&fine']) {
    assertEq(`positions agree with the measure array: ${t}`, positionsAgree(t), true)
  }
  assertEq('positions after a split rest block (data-m skips the 3 + 1 rest measures)', parse('| [4] :| 1 2').positions.map(p => [p.measureIdx, p.noteIdx]), [[3, 0], [3, 1]])
  // Written back and read again, these survive
  for (const t of ['|: [4] | 1 2 3 4 :|', '| {1} [2] :| {2} 1 2 3 4 ||', '| [4] :| 1 2 3 4 ||', '| @3/4 [4] | 1 2 3 ||']) {
    const first = parse(t)
    const again = parse(serializeToText(first.measures, 'C', '4/4', '', ''))
    assertEq(`round trip: ${t}`, shape(again.measures), shape(first.measures))
  }
})

describe('5. glued tokens', () => {
  assertEq('{1}5 6 7 1', shape(ms('| {1}5 6 7 1 :|')), ['5671 :| {1}'])
  assertEq('1234', shape(ms('| 1234 |')), ['1234'])
  const e = ms('| 1/2/ |')[0] as MeasureArray
  assertEq('1/2/ is two eighths', e.map(n => [n.degree, n.type]), [[1, 'eighth'], [2, 'eighth']])
  const h = ms('| 1-2- |')[0] as MeasureArray
  assertEq('1-2- is two halves', h.map(n => [n.degree, n.type]), [[1, 'half'], [2, 'half']])
  const t = ms('| ~31/ 2/ 3/ |')[0] as MeasureArray
  assertEq('~31/ 2/ 3/ keeps the first note', t.map(n => [n.degree, n.type, n.tuplet]), [[1, 'eighth', 3], [2, 'eighth', 3], [3, 'eighth', 3]])
  assertEq('each glued note has its own text position', parse('| 1234 |').positions.map(p => [p.start, p.end]), [[2, 3], [3, 4], [4, 5], [5, 6]])
  assertEq('…also with suffixes', parse('1/2./3').positions.map(p => [p.start, p.end]), [[0, 2], [2, 5], [5, 6]])
  const mix = ms("| #1b2'3,4.5./6//7--0 |")[0] as MeasureArray
  assertEq('accidentals, octaves and every suffix', mix.map(n => [n.accidental, n.degree, n.octave, n.type, n.dot]), [
    ['#', 1, 0, 'quarter', false], ['b', 2, 1, 'quarter', false], ['', 3, -1, 'quarter', false], ['', 4, 0, 'quarter', true],
    ['', 5, 0, 'eighth', true], ['', 6, 0, '16th', false], ['', 7, 0, 'half', true], ['', 0, 0, 'quarter', false],
  ])
  const chord = ms('| 5:3,6 |')[0] as MeasureArray
  assertEq('a chord then a note', chord.map(n => [n.degree, (n.chordNotes ?? []).map(c => [c.degree, c.octave])]), [[5, [[3, -1]]], [6, []]])
  assertEq('a modifier after glued notes belongs to the last one', (ms('| 12[>] |')[0] as MeasureArray).map(n => n.articulation ?? ''), ['', 'accent'])
  assertEq('…and extends its position', parse('12[>]').positions.map(p => [p.start, p.end]), [[0, 1], [1, 5]])
  const slur = ms('| (1234) |')[0] as MeasureArray
  assertEq('a slur around a glued run', slur.map(n => [n.slurStart, n.slurStop]), [[true, false], [false, false], [false, false], [false, true]])
  assertEq('a glued dash extends the last note', shape(ms('| 1 2- - |')), ['12'])
  // Not entirely notes → exactly as before
  assertEq('6/8 (8 is no note) stays one note 6', (ms('| 6/8 |')[0] as MeasureArray).map(n => [n.degree, n.type]), [[6, 'quarter']])
  assertEq('…while 4/4 is two notes, an eighth 4 and a 4', (ms('| 4/4 |')[0] as MeasureArray).map(n => [n.degree, n.type]), [[4, 'eighth'], [4, 'quarter']])
  assertEq('1.- (not a suffix) stays one quarter note', (ms('| 1.- |')[0] as MeasureArray).map(n => [n.degree, n.type, n.dot]), [[1, 'quarter', false]])
  assertEq('words are ignored', shape(ms('| hello 1 |')), ['1'])
  assertEq('a single note is untouched', shape(ms('| 5:3 #4/ 0 |')), ['540'])
  const tn = (s: string) => (ms(`| ${s} |`)[0] as MeasureArray).map(n => n.tuplet ?? 0)
  assertEq('~10 followed by a space is ten', tn('~10 1/ 2/'), [10, 10])
  assertEq('~3 1 2 3', tn('~3 1 2 3'), [3, 3, 3])
})

describe('6. ~N:K', () => {
  const g = ms('| ~3:2 1 2/ 3 |')[0] as MeasureArray
  assertEq('quarter + eighth triplet does not swallow the next note', g.map(n => [n.degree, n.tuplet ?? 0, n.tupletLen ?? 0]), [[1, 3, 2], [2, 3, 0], [3, 0, 0]])
  assertEq('~3:3 is plain ~3', (ms('| ~3:3 1 2 3 |')[0] as MeasureArray).map(n => n.tupletLen ?? 0), [0, 0, 0])
  assertEq('~3 alone still means three notes', (ms('| ~3 1 2 3 4 |')[0] as MeasureArray).map(n => n.tuplet ?? 0), [3, 3, 3, 0])
  assertEq('~5:3', (ms('| ~5:3 1 2 3 4 |')[0] as MeasureArray).map(n => [n.tuplet ?? 0, n.tupletLen ?? 0]), [[5, 3], [5, 0], [5, 0], [0, 0]])
  const qe = measure([note({ degree: 1, tuplet: 3, tupletLen: 2 }), note({ degree: 2, type: 'eighth', tuplet: 3 }), note({ degree: 3 }), note({ degree: 4 })])
  assertEq('serialize a 2-note triplet', bodyOf([qe]), '| ~3:2 1 2/ 3 4 ||')
  const back = ms(bodyOf([qe]))[0] as MeasureArray
  assertEq('…and read it back', back.map(n => [n.degree, n.tuplet ?? 0, n.tupletLen ?? 0]), [[1, 3, 2], [2, 3, 0], [3, 0, 0], [4, 0, 0]])
  const two = measure([
    note({ degree: 1, tuplet: 3, tupletLen: 2 }), note({ degree: 2, type: 'eighth', tuplet: 3 }),
    note({ degree: 3, tuplet: 3, tupletLen: 2 }), note({ degree: 4, type: 'eighth', tuplet: 3 }),
  ])
  assertEq('two 2-note groups in a row', bodyOf([two]), '| ~3:2 1 2/ ~3:2 3 4/ ||')
  const noLen = measure([note({ degree: 1, tuplet: 3 }), note({ degree: 2, type: 'eighth', tuplet: 3 }), note({ degree: 3 })])
  assertEq('without tupletLen a short run is still written ~N:size when a note follows', bodyOf([noLen]), '| ~3:2 1 2/ 3 ||')
  const tail = measure([note({ degree: 1, tuplet: 3 }), note({ degree: 2, tuplet: 3 })])
  assertEq('…but a run the barline ends keeps today\'s ~3', bodyOf([tail]), '| ~3 1 2 ||')
  const full = measure([1, 2, 3, 4].map(d => note({ degree: d, tuplet: 3 })).slice(0, 3).concat([note({ degree: 4 })]))
  assertEq('a full triplet is written ~3', bodyOf([full]), '| ~3 1 2 3 4 ||')
  const twice = measure([1, 2, 3, 4, 5, 6].map(d => note({ degree: d, type: 'eighth', tuplet: 3 })))
  assertEq('two full triplets in a row', bodyOf([twice]), '| ~3 1/ 2/ 3/ ~3 4/ 5/ 6/ ||')
})

describe('7. a tie dash at measure start takes the pending ~N and (', () => {
  const t = ms('| 1 2 3 4 | ~3 - 2/ 3/ 4 |')[1] as MeasureArray
  assertEq('the dash is the first tuplet slot', t.map(n => [n.tie, n.tuplet ?? 0]), [[true, 3], [false, 3], [false, 3], [false, 0]])
  const s = ms('| 1 2 3 4 | ( - 2 3 ) |')[1] as MeasureArray
  assertEq('the dash takes the slur start', s.map(n => [n.tie, n.slurStart, n.slurStop]), [[true, true, false], [false, false, false], [false, false, true]])
  const l = ms('| 1 2 3 4 | ~3:2 - 2/ 3 |')[1] as MeasureArray
  assertEq('and the group length', l.map(n => [n.tuplet ?? 0, n.tupletLen ?? 0]), [[3, 2], [3, 0], [0, 0]])
  assertEq('without markers nothing changes', (ms('| 1 2 3 4 | - 2 |')[1] as MeasureArray).map(n => [n.tie, n.tuplet ?? 0, n.slurStart]), [[true, 0, false], [false, 0, false]])
})

describe('8. unpitched notes are X', () => {
  const m = measure([note({ degree: 0 }), note({ degree: 0, type: 'eighth', octave: 2, accidental: '#' }), note({ degree: 0, type: 'half', dot: true, articulation: 'accent' }), note({ degree: 0, rest: true })])
  assertEq('serialized as X + duration, rests still 0', bodyOf([m]), '| X X/ X--[>] 0 ||')
  const back = ms('| X X/ X--[>] 0 |')[0] as MeasureArray
  assertEq('parsed back', back.map(n => [isUnpitched(n), n.rest, n.degree, n.octave, n.accidental, n.type, n.dot, n.articulation ?? '']), [
    [true, false, 0, 0, '', 'quarter', false, ''], [true, false, 0, 0, '', 'eighth', false, ''],
    [true, false, 0, 0, '', 'half', true, 'accent'], [false, true, 0, 0, '', 'quarter', false, ''],
  ])
  assertEq('lower case x and glued', (ms('| xX/x. |')[0] as MeasureArray).map(n => [isUnpitched(n), n.type, n.dot]), [[true, 'quarter', false], [true, 'eighth', false], [true, 'quarter', true]])
  assertEq('an X between pitched notes', shape(ms('| 1 X 3 X |')), ['1X3X'])
  assertEq('a word is not a drum hit', shape(ms('| Xylophone 1 |')), ['1'])
  assertEq('positions', parse('| X 1 |').positions.map(p => [p.start, p.end]), [[2, 3], [4, 5]])
})

describe('9. directions go through classifyDirection', () => {
  const tag = (d: string) => bodyOf([bar({ _directions: [d] }), bar()])
  assertEq('Da Capo al Fine', tag('Da Capo al Fine'), '| 1 2 3 4 ||&dc | 1 2 3 4 ||')
  assertEq('D.C al Fine', tag('D.C al Fine'), '| 1 2 3 4 ||&dc | 1 2 3 4 ||')
  assertEq('D.S. al Coda', tag('D.S. al Coda'), '| 1 2 3 4 ||&ds | 1 2 3 4 ||')
  assertEq('Dal Segno', tag('Dal Segno'), '| 1 2 3 4 ||&ds | 1 2 3 4 ||')
  assertEq('Fine.', tag('Fine.'), '| 1 2 3 4 ||&fine | 1 2 3 4 ||')
  assertEq('Segno', tag('Segno'), '| 1 2 3 4 ||&segno | 1 2 3 4 ||')
  assertEq('Coda', tag('Coda'), '| 1 2 3 4 ||&coda | 1 2 3 4 ||')
  assertEq('To Coda', tag('To Coda'), '| 1 2 3 4 ||&tocoda | 1 2 3 4 ||')
  assertEq('To Coda', tag('to coda'), '| 1 2 3 4 ||&tocoda | 1 2 3 4 ||')
  assertEq('free text has no syntax', tag('rit.'), '| 1 2 3 4 | 1 2 3 4 ||')
  assertEq('||&segno parses to Segno', dirText(ms('| 1 2 3 4 ||&segno')[0] as MeasureArray), 'Segno')
  assertEq('||&fine, ||&dc, ||&ds still parse', ['fine', 'dc', 'ds'].map(t => dirText(ms(`| 1 ||&${t}`)[0] as MeasureArray)), ['Fine', 'D.C.', 'D.S.'])
  assertEq('||&coda / ||&tocoda parse to Coda / To Coda', ['coda', 'tocoda'].map(t => dirText(ms(`| 1 ||&${t}`)[0] as MeasureArray)), ['Coda', 'To Coda'])
  assertEq('an unknown tag is just a double bar', dirText(ms('| 1 ||&xyz')[0] as MeasureArray), '')
})

describe('10. repeat end + direction on one measure', () => {
  for (const [dir, tag] of [['Fine', 'fine'], ['D.C.', 'dc'], ['D.S.', 'ds'], ['Segno', 'segno'], ['Coda', 'coda'], ['To Coda', 'tocoda']] as const) {
    const text = bodyOf([bar({ _repeatEnd: true, _directions: [dir] }), bar()])
    assertEq(`write :|&${tag}`, text, `| 1 2 3 4 :|&${tag} | 1 2 3 4 ||`)
    const back = ms(text)[0] as MeasureArray
    assertEq(`read :|&${tag}`, [back._repeatEnd, dirText(back)], [true, dir])
  }
  assertEq('a plain :| is still a plain :|', shape(ms('| 1 2 3 4 :| 2 |')), ['1234 :|', '2'])
  assertEq(':|&fine then more music', shape(ms('| 1 2 3 4 :|&fine | 2 |')), ['1234 :| &Fine', '2'])
  // `&x` is no direction, so the repeat bar takes nothing from it; it is read as a dynamic
  // like `&mf`, and a dynamic waits for the bar's notes even across a barline
  assertEq('an unknown tag after :| is only the repeat', shape(ms('| 1 2 3 4 :|&x | 2 |')), ['1234 :|', '2 &x'])
  assertEq('positions around :|&fine', positionsAgree('| 1 2 :|&fine | 3 4 ||'), true)
})

describe('11. slurs are written from scoreArcs', () => {
  const dangling = measure([note({ degree: 1, slurStart: true }), note({ degree: 2 })])
  const closed = measure([note({ degree: 3, slurStart: true }), note({ degree: 4, slurStop: true })])
  assertEq('a start that never closes is not written, the next slur is', bodyOf([dangling, closed]), '| 1 2 | ( 3 4 ) ||')
  const back = ms(bodyOf([dangling, closed])) as MeasureArray[]
  assertEq('…so it does not close on the wrong note', back.map(m => m.map(n => [n.slurStart, n.slurStop])), [[[false, false], [false, false]], [[true, false], [false, true]]])
  const chained = measure([note({ degree: 1, slurStart: true }), note({ degree: 2, slurStart: true, slurStop: true }), note({ degree: 3, slurStop: true }), note({ degree: 4 })])
  assertEq('a chain on one note, as before', bodyOf([chained]), '| ( 1 ( 2 ) 3 ) 4 ||')
  const plain = measure([note({ degree: 1, slurStart: true }), note({ degree: 2 }), note({ degree: 3, slurStop: true }), note({ degree: 4 })])
  assertEq('a plain slur, as before', bodyOf([plain]), '| ( 1 2 3 ) 4 ||')
  const across = [measure([note({ degree: 1, slurStart: true })]), measure([note({ degree: 2, slurStop: true })])]
  assertEq('across a barline, as before', bodyOf(across), '| ( 1 | 2 ) ||')
  const rest = measure([note({ degree: 1, slurStart: true }), note({ degree: 0, rest: true, slurStop: true }), note({ degree: 3 })])
  assertEq('a slur ending on a rest is not written', bodyOf([rest]), '| 1 0 3 ||')
})

describe('12. a short first measure is a pickup', () => {
  const p = (t: string) => shape(ms(t))
  assertEq('one beat in 4/4', p('Time: 4/4\n| 5 | 1 2 3 4 |'), ['5 pickup', '1234'])
  assertEq('a full first measure is not', p('| 1 2 3 4 | 5 6 7 1 |'), ['1234', '5671'])
  assertEq('a lone measure is not', p('| 5 |'), ['5'])
  assertEq('a whole rest is not', p('| 0--- | 1 2 3 4 |'), ['0', '1234'])
  assertEq('[N] is not', p('| [2] | 1 2 3 4 |'), ['[2]', '1234'])
  assertEq('the measure\'s own time signature is the bar', p('Time: 4/4\n| @3/4 1 2 3 | 1 2 3 |'), ['123 @3/4', '123'])
  assertEq('…and short against it', p('Time: 4/4\n| @3/4 1 2 | 1 2 3 |'), ['12 @3/4 pickup', '123'])
  assertEq('a triplet bar adds up to a full bar', p('| ~3 1/ 2/ 3/ 2 3 4 | 1 2 3 4 |'), ['123234', '1234'])
  assertEq('6/8 is 3 beats', p('Time: 6/8\n| 5/ | 1 2 3 |'), ['5 pickup', '123'])
  assertEq('3/4 with a 1-beat start', p('Time: 3/4\n| 5 | 1 2 3 | 1 2 3 |'), ['5 pickup', '123', '123'])
  assertEq('a short bar later in the piece is not a pickup', p('| 1 2 3 4 | 5 | 1 2 3 4 |'), ['1234', '5', '1234'])
  assertEq('an overfull first bar is not', p('| 1 2 3 4 5 | 1 |'), ['12345', '1'])
})

describe('13. editedNote', () => {
  const tie = note({ degree: 5, octave: 1, accidental: '#', tie: true })
  const toRest = editedNote(note({ degree: 3, tie: true, chordNotes: [{ degree: 1, octave: 0, accidental: '' }], graceNote: { degree: 2, octave: 0, accidental: '' }, articulation: 'accent', slurStart: true, slurStop: true, accidental: 'b', octave: 1 }), { rest: true, degree: 0, accidental: '', type: 'half' })
  assertEq('a note turned into a rest keeps only the rhythm', toRest, {
    degree: 0, octave: 0, type: 'half', dot: false, tie: false, rest: true, accidental: '', slurStart: false, slurStop: false,
  })
  assertEq('a rest keeps its tuplet', editedNote(note({ rest: true, degree: 0, tuplet: 3 }), { type: 'eighth' }).tuplet, 3)
  assertEq('a tie whose degree changed stops being a tie', editedNote(tie, { degree: 6 }).tie, false)
  assertEq('…octave', editedNote(tie, { octave: 0 }).tie, false)
  assertEq('…accidental', editedNote(tie, { accidental: '' }).tie, false)
  assertEq('a tie edited with the same pitch stays a tie', editedNote(tie, { degree: 5, octave: 1, accidental: '#', type: 'half', dot: true }).tie, true)
  assertEq('only the duration changed', editedNote(tie, { type: 'half' }).tie, true)
  assertEq('a pitched note keeps its chord, grace and slurs', editedNote(note({ chordNotes: [{ degree: 1, octave: 0, accidental: '' }], graceNote: { degree: 2, octave: 0, accidental: '' }, slurStart: true, articulation: 'accent' }), { degree: 4 }),
    note({ degree: 4, chordNotes: [{ degree: 1, octave: 0, accidental: '' }], graceNote: { degree: 2, octave: 0, accidental: '' }, slurStart: true, articulation: 'accent' }))
  assertEq('a rest turned back into a note', editedNote(note({ rest: true, degree: 0 }), { rest: false, degree: 3, accidental: '#' }), note({ degree: 3, accidental: '#' }))
  const m = bar()
  ;(m[1] as NoteObject).tie = true
  ;(m[1] as NoteObject).chordNotes = [{ degree: 7, octave: 0, accidental: '' }]
  const edited = withNoteEdited([m], 0, 1, { rest: true, degree: 0, accidental: '' })[0] as MeasureArray
  assertEq('withNoteEdited uses it', edited[1], note({ degree: 0, rest: true }))
  assertEq('…and leaves the original alone', (m[1] as NoteObject).tie, true)
  assertEq('…and the measure marks', [edited._repeatEnd, edited._wedge], [false, null])
})

describe('Review: only known tags belong to a closing barline', () => {
  const p = (t: string) => parseFromText(`Key: C   Time: 4/4\n${t}`).measures as MeasureArray[]
  const rep = p('|: 1 2 3 4 :|&mf 5 6 7 1 ||')
  assertEq(':|&mf is a repeat end, and mf belongs to the next bar', [rep[0]._repeatEnd, rep[0]._dynamic, rep[1]._dynamic], [true, '', 'mf'])
  const dbl = p('| 1 2 3 4 ||&ff 5 6 7 1 ||')
  assertEq('||&ff likewise', [dirText(dbl[0]), dbl[1]._dynamic], ['', 'ff'])
  const glued = p('| 1 2 3 4 ||&fine| 5 6 7 1 :|&dc| 1 ||')
  assertEq('a tag glued to the next barline is still read', [dirText(glued[0]), dirText(glued[1]), glued[1]._repeatEnd], ['Fine', 'D.C.', true])
})

describe('Review: a block of no length takes no data-m', () => {
  const b = (n: number) => ({ _multiRest: n }) as unknown as Measure
  const bar = parseFromText('| 1 2 3 4 | 5 6 7 1 |').measures[0]
  assertEq('negative, NaN and 0 count as nothing, like the renderer', [0, -3, NaN, 2].map(n => computeOrigIdxMap([bar, b(n), bar]).get(2)), [1, 1, 1, 3])
})

describe('Review: a hairpin that ends before rests stays off them', () => {
  const q = () => parseFromText('| 1 2 3 4 |').measures[0] as MeasureArray
  const rest = () => parseFromText('| 0--- |').measures[0]
  const loud = Object.assign(q(), { _wedge: 'cresc' as const })
  const text = serializeToText([loud, rest(), rest(), q()], 'C', '4/4', '')
  assertEq('the hairpin is closed before the block', text.split('\n')[1], '| < 1 2 3 4 | ! [2] | 1 2 3 4 ||')
  const back = parseFromText(text).measures
  assertEq('…and the block comes back as a plain block', back.map(m => Array.isArray(m) ? m._wedge ?? null : m), ['cresc', { _multiRest: 2 }, null])
})

describe('Review: a marking with no notes after it yet waits for its bar', () => {
  // A barline that opens an empty bar must not throw away what was written for it
  assertEq('|: at a line end, | at the next line start', shape(ms('|:\n| 1 2 3 4 :|')), ['1234 |: :|'])
  assertEq('|: then | on one line', shape(ms('| 1 2 3 4 | |: | 5 6 7 1 :|')), ['1234', '5671 |: :|'])
  assertEq('{1} |', shape(ms('{1} | 1 2 3 4 |')), ['1234 {1}'])
  assertEq('{1} | in the middle of the text', shape(ms('| 1 2 3 4 | {1} | 5 6 7 1 :|')), ['1234', '5671 :| {1}'])
  assertEq('@3/4 |', shape(ms('| 1 2 3 4 | @3/4 | 1 2 3 |')), ['1234', '123 @3/4'])
  assertEq('&f | in the middle of the text', shape(ms('| 1 2 3 4 | &f | 5 6 7 1 |')), ['1234', '5671 &f'])
  assertEq('a hairpin before | goes on the bar that follows', shape(ms('| 1 2 3 4 | < | 5 6 7 1 ! |')), ['1234', '5671 cresc'])
  assertEq('several markings and then a barline all reach the bar', shape(ms('|: {2} @3/4 &p |\n1 2 3 :|')), ['123 |: :| &p {2} @3/4'])

  // …at the very start of the text, in front of notes and in front of [N]
  assertEq('&f [4] at the start puts the dynamic on the rests', shape(ms('&f [4] | 1 2 3 4 |')), ['0 &f', '[3]', '1234'])
  assertEq('< [2] at the start puts the hairpin on the rests', shape(ms('< [2] | 1 !')), ['0 cresc', '0 cresc', '1 cresc'])
  assertEq('> [2] at the start too', shape(ms('> [2] | 1 !')), ['0 dim', '0 dim', '1 dim'])
  assertEq('&f in front of the first notes is on the first bar', shape(ms('&f 1 2 3 4 | 5 6 7 1 |')), ['1234 &f', '5671'])
  assertEq('< in front of the first notes is on the first bar', shape(ms('< 1 2 3 4 | 5 6 7 1 ! |')), ['1234 cresc', '5671 cresc'])

  // What waiting must not change
  assertEq('1 2 3 4 | :| still repeats the bar before it', shape(ms('1 2 3 4 | :|')), ['1234 :|'])
  assertEq('a :| after a plain barline still repeats the rest block', shape(ms('| [4] | :| 1 |')), ['[3]', '0 :|', '1'])
  assertEq('| | stays a single barline', shape(ms('| 1 2 3 4 | | 5 |')), ['1234', '5'])
  assertEq('a marking does not leak into the bar after the next', shape(ms('| 1 2 3 4 | {1} | 5 6 7 1 | 2 3 4 5 |')), ['1234', '5671 {1}', '2345'])
  for (const t of ['|:\n| 1 2 3 4 :|', '{1} | 1 2 3 4 |', '&f [4] | 1 2 3 4 |', '< [2] | 1 !']) {
    assertEq(`positions agree with the measure array: ${JSON.stringify(t)}`, positionsAgree(t), true)
  }

  // Parse text plus serialize text: the markings are written back, and reading that text again gives the same measures
  const written = (text: string) => bodyOf(ms(text))
  const fullText = (text: string) => serializeToText(ms(text), 'C', '4/4', '', '')
  const again = (text: string) => shape(parse(fullText(text)).measures)
  assertEq('serialize: |: at a line end, | at the next line start', written('|:\n| 1 2 3 4 :|'), '|: 1 2 3 4 :|')
  assertEq('…and read again', again('|:\n| 1 2 3 4 :|'), shape(ms('|:\n| 1 2 3 4 :|')))
  assertEq('serialize: {1} |', written('{1} | 1 2 3 4 |'), '| {1} 1 2 3 4 ||')
  assertEq('…and read again', again('{1} | 1 2 3 4 |'), shape(ms('{1} | 1 2 3 4 |')))
  assertEq('serialize: &f [4] at the start of the text', written('&f [4] | 1 2 3 4 |'), '| &f 0--- | [3] | 1 2 3 4 ||')
  assertEq('…and read again', again('&f [4] | 1 2 3 4 |'), shape(ms('&f [4] | 1 2 3 4 |')))
  assertEq('serialize: < [4] at the start of the text', written('< [4] | 1 !'), '| < 0--- | 0--- | 0--- | 0--- | 1 ||')
  assertEq('…and read again', again('< [4] | 1 !'), shape(ms('< [4] | 1 !')))
  assertEq('…the hairpin is still on every rest and on the note', again('< [4] | 1 !'), ['0 cresc', '0 cresc', '0 cresc', '0 cresc', '1 cresc'])
  assertEq('serialize: 1 2 3 4 | :|', written('1 2 3 4 | :|'), '| 1 2 3 4 :|')
  assertEq('…and read again', again('1 2 3 4 | :|'), shape(ms('1 2 3 4 | :|')))
})

describe('Review: editing an X keeps only its length', () => {
  const hit = note({ degree: 0 })
  const picked = editedNote(hit, { degree: 0, octave: 1, accidental: '#', rest: false, type: 'half', dot: true })
  assertEq('octave and accidental picked on an X do not stick', [picked.octave, picked.accidental], [0, ''])
  assertEq('…its length does change, and it stays an X', [picked.type, picked.dot, isUnpitched(picked)], ['half', true, true])
  assertEq('…also a flat and a low octave', (({ octave, accidental }) => [octave, accidental])(editedNote(hit, { degree: 0, octave: -2, accidental: 'b' })), [0, ''])
  assertEq('it is written back as a plain X', bodyOf([measure([picked, note(), note(), note()])]), '| X-- 1 1 1 ||')
  const ordinary = editedNote(hit, { degree: 3, octave: 1, accidental: '#', rest: false })
  assertEq('picking 1–7 makes it an ordinary note with that octave and accidental', [ordinary.degree, ordinary.octave, ordinary.accidental, isUnpitched(ordinary)], [3, 1, '#', false])
  const viaMeasure = withNoteEdited([measure([hit, note()])], 0, 0, { degree: 0, octave: 2, accidental: '#' })[0] as MeasureArray
  assertEq('withNoteEdited does the same', [viaMeasure[0].octave, viaMeasure[0].accidental], [0, ''])
  assertEq('a pitched note keeps its octave and accidental', (({ octave, accidental }) => [octave, accidental])(editedNote(note({ degree: 4 }), { octave: 1, accidental: '#' })), [1, '#'])
  assertEq('a rest turned into an X starts clean', (({ octave, accidental, rest }) => [octave, accidental, rest])(editedNote(note({ degree: 0, rest: true }), { rest: false, degree: 0, octave: 1, accidental: 'b' })), [0, '', false])
})


describe('Key change 1=X: typed at the start of a measure', () => {
  const typed = parse('Key: C   Time: 4/4\n| 1 2 3 4 | 1=D 1 2 3 4 | 5 6 7 1 ||')
  assertEq('1=D sets that measure\'s key and makes no note', shape(typed.measures), ['1234', '1234 1=D', '5671'])
  assertEq('the header key stays the opening key', typed.keyStr, 'C')
  assertEq('the score draws the bold 1=D label once, on the measure', (renderJianpuSVG(typed.measures, 'C', '4/4', 'T', 600, '', false).match(/>1=D</g) ?? []).length, 1)
  const evs = buildPlaybackEvents(expandRepeats(typed.measures), typed.measures, 'C', '4/4').filter(e => e.midi !== null)
  assertEq('playback: the same degree sounds a tone higher from the change on (1 in C = 60, 1 in D = 62, 5 in D = 69)', [evs[0].midi, evs[4].midi, evs[8].midi], [60, 62, 69])
  assertEq('positions still land on the notes', positionsAgree('Key: C   Time: 4/4\n| 1 2 3 4 | 1=D 1 2 3 4 | 5 6 7 1 ||'), true)

  // Spellings: the header's, written glued or spaced
  const spell = (k: string) => (ms(`| 1 | 1=${k} 1 |`)[1] as MeasureArray)._key
  assertEq('flats, sharps and the printed forms', ['Bb', 'F#', '♭B', 'bB', '♯F'].map(spell), ['Bb', 'F#', 'Bb', 'Bb', 'F#'])
  assertEq('spaces around =', (ms('| 1 | 1 = D 1 |')[1] as MeasureArray)._key, 'D')
  assertEq('glued to the notes after it', shape(ms('| 1 2 3 4 | 1=D1 2 3 4 |')), ['1234', '1234 1=D'])
  assertEq('a glued b belongs to the key (1=Db1); spaced it is the note\'s flat (1=D b1)', [ms('| 1 | 1=Db1 |'), ms('| 1 | 1=D b1 |')].map(m => { const b = m[1] as MeasureArray; return `${b._key} ${b[0].accidental}${b[0].degree}` }), ['Db 1', 'D b1'])
  assertEq('a later change back to the header key is kept', shape(ms('| 1 2 3 4 | 1=D 1 2 3 4 | 1=C 1 2 3 4 |')), ['1234', '1234 1=D', '1234 1=C'])
})

describe('Key change 1=X: waits for the notes of its bar', () => {
  assertEq('before a barline it lands on the measure that follows', shape(ms('| 1 2 3 4 | 1=D | 5 6 7 1 |')), ['1234', '5671 1=D'])
  assertEq('before a [N] block it lands on the first rest, and the key stays', shape(ms('| 1 2 3 4 | 1=D [2] | 5 6 7 1 |')), ['1234', '0 1=D', '0', '5671'])
  assertEq('after |: and {1} and @3/4 in any order', shape(ms('|: 1 2 3 4 | {1} @3/4 1=G 1 2 3 :|')), ['1234 |:', '123 :| {1} @3/4 1=G'])
  assertEq('1=D | in the middle of two markings', shape(ms('| 1 2 3 4 | &f 1=D | 5 6 7 1 |')), ['1234', '5671 &f 1=D'])
  assertEq('a rest bar with a key change is not collapsed away', shape(ms('| 1 2 3 4 | 0 --- | 1=D 0 --- | 0 --- | 1 2 3 4 |')), ['1234', '0', '0 1=D', '0', '1234'])
  assertEq('positions agree with the measure array', positionsAgree('| 1 2 3 4 | 1=D | 5 6 7 1 |'), true)
})

describe('Key change 1=X: the key already in force', () => {
  assertEq('1=D repeating the header key changes nothing', shape(ms('Key: D\n| 1=D 1 2 3 4 | 1=D 5 6 7 1 |')), ['1234', '5671'])
  assertEq('1=C in C on a later bar changes nothing', shape(ms('| 1 2 3 4 | 1=C 5 6 7 1 |')), ['1234', '5671'])
  assertEq('a second 1=D after the change changes nothing', shape(ms('| 1 2 3 4 | 1=D 1 2 3 4 | 1=D 1 2 3 4 | 1=C 1 2 3 4 |')), ['1234', '1234 1=D', '1234', '1234 1=C'])
  assertEq('on the first measure it is the opening key (the header covers it): no label, key = D', [shape(ms('Key: C\n| 1=D 1 2 3 4 |'))[0], parse('Key: C\n| 1=D 1 2 3 4 |').keyStr], ['1234', 'D'])
  assertEq('a repeat in the middle draws no label', (renderJianpuSVG(ms('Key: D\n| 1 | 1=D 1 |'), 'D', '4/4', 'T', 600, '', false).match(/>1=D</g) ?? []).length, 0)
})

describe('Key change 1=X: round trip through the text editor', () => {
  const m0 = bar()
  const m1 = bar({ _key: 'D' })
  const m2 = measure([note({ degree: 0, rest: true, type: 'whole' })], { _key: 'Bb' })
  const m3 = bar({ _volta: 1, _timeSig: '4/4', _dynamic: 'f', _key: 'C' })
  const m4 = bar()
  const input: Measure[] = [m0, m1, m2, m3, m4]
  const text = serializeToText(input, 'C', '4/4', '', '')
  assertEq('written at the start of the measure, never on the first', text.split('\n')[1], '| 1 2 3 4 | 1=D 1 2 3 4 | 1=Bb 0--- | {1} 1=C @4/4 &f 1 2 3 4 | 1 2 3 4 ||')
  const back = parseFromText(text, 'C', '4/4', '', '')
  assertEq('every measure, degree and key change unchanged', shape(back.measures), shape(input))
  assertEq('the key changes themselves', back.measures.map(m => (m as MeasureArray)._key ?? null), [null, 'D', 'Bb', 'C', null])
  assertEq('serializing again gives the same text', serializeToText(back.measures, 'C', '4/4', '', ''), text)

  // A score whose key change came from a file (the model MusicXML / ABC / MIDI give) keeps its later degrees
  const fromFile: Measure[] = [bar(), measure([note({ degree: 5, octave: 1 }), note({ degree: 3 })], { _key: 'G' })]
  const after = parseFromText(serializeToText(fromFile, 'F', '4/4', '', ''), 'F', '4/4', '', '')
  assertEq('opening the editor and pressing 应用 leaves later degrees as they were', JSON.stringify(after.measures), JSON.stringify(fromFile))
})

describe('Key change 1=X: real MusicXML / ABC key changes survive 应用', () => {
  const keys = (m: Measure[]) => (m as MeasureArray[]).map(x => x._key ?? null)
  const sounds = (m: Measure[], key: string) => buildPlaybackEvents(expandRepeats(m), m, key, '4/4').map(e => e.midi)
  const pn = (step: string, oct: number, alter = 0) =>
    `<note><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${oct}</octave></pitch><duration>1</duration><type>quarter</type></note>`
  const xml = `<score-partwise><part-list><score-part id="P1"><part-name>T</part-name></score-part></part-list><part id="P1">
    <measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${pn('C', 5)}${pn('D', 5)}${pn('E', 5)}${pn('F', 5)}</measure>
    <measure number="2"><attributes><key><fifths>-2</fifths></key></attributes>${pn('B', 4, -1)}${pn('C', 5)}${pn('E', 5)}${pn('E', 5, -1)}</measure>
    <measure number="3"><attributes><key><fifths>6</fifths></key></attributes>${pn('F', 4, 1)}${pn('A', 4, 1)}${pn('C', 5, 1)}${pn('C', 5)}</measure>
    <measure number="4"><attributes><key><fifths>-7</fifths></key></attributes>${pn('C', 5, -1)}${pn('E', 5, -1)}${pn('G', 5, -1)}${pn('G', 5)}</measure>
  </part></score-partwise>`
  const fromXml = parseXMLToNoteObjects(new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document)
  const xmlBack = parseFromText(serializeToText(fromXml, 'C', '4/4', '', ''), 'C', '4/4', '', '')
  assertEq('MusicXML: Bb, F# and Cb key changes come back on their measures', keys(xmlBack.measures), [null, 'Bb', 'F#', 'Cb'])
  assertEq('MusicXML: every note, accidentals included, sounds the same', sounds(xmlBack.measures, xmlBack.keyStr), sounds(fromXml, 'C'))
  assertEq('MusicXML: degrees unchanged', shape(xmlBack.measures), shape(fromXml))

  const abc = parseABC('X:1\nT:t\nM:4/4\nL:1/4\nK:C\nCDEF|[K:D]DEF^c|[K:Bb]B,=Bcd|\nK:F\nFGAB|]', 't.abc')
  const abcBack = parseFromText(serializeToText(abc.measures, abc.keyStr, abc.timeStr, '', ''), abc.keyStr, abc.timeStr, '', '')
  assertEq('ABC: inline [K:] and K: field key changes come back', keys(abcBack.measures), [null, 'D', 'Bb', 'F'])
  assertEq('ABC: every note sounds the same', sounds(abcBack.measures, abcBack.keyStr), sounds(abc.measures, abc.keyStr))
})

describe('Key change 1=X: transposition', () => {
  const typed = ms('Key: C\n| 1 2 3 4 | 1=D 1 2 3 4 |')
  const read = (m: Measure[]) => (m as MeasureArray[]).map(x => x._key ?? null)
  const fromFile: Measure[] = [bar(), bar({ _key: 'D' })]
  assertEq('C → G moves the key change D → A', read(transposeNoteObjects(typed, 'C', 'G')), [null, 'A'])
  assertEq('…the same as one that came from a file', read(transposeNoteObjects(typed, 'C', 'G')), read(transposeNoteObjects(fromFile, 'C', 'G')))
})

describe('Coda / To Coda: a D.S. al Coda piece survives 应用', () => {
  const words = (t: string) => `<direction><direction-type><words>${t}</words></direction-type></direction>`
  const pn = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>`
  const xml = `<score-partwise><part-list><score-part id="P1"><part-name>x</part-name></score-part></part-list><part id="P1">
    <measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${words('Segno')}${pn('C')}</measure>
    <measure number="2">${words('To Coda')}${pn('D')}</measure>
    <measure number="3">${words('D.S. al Coda')}${pn('E')}</measure>
    <measure number="4"><direction><direction-type><coda/></direction-type></direction>${pn('F')}</measure>
  </part></score-partwise>`
  const fromXml = parseXMLToNoteObjects(new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document)
  const dirs = (m: Measure[]) => (m as MeasureArray[]).map(x => dirText(x))
  const back = parseFromText(serializeToText(fromXml, 'C', '4/4', '', ''), 'C', '4/4', '', '')
  assertEq('MusicXML: Segno, To Coda, D.S. and Coda come back on their measures', dirs(back.measures), ['Segno', 'To Coda', 'D.S.', 'Coda'])
  assertEq('…and playback goes the same way round: 0 1 2 0 1 3', expandRepeats(back.measures).map(e => e.measureIdx), [0, 1, 2, 0, 1, 3])
  assertEq('typed &coda / &tocoda with a repeat end', dirs(ms('| 1 :|&tocoda | 2 ||&coda')), ['To Coda', 'Coda'])
  assertEq('positions around ||&coda', positionsAgree('| 1 2 ||&tocoda | 3 4 ||&coda'), true)
  assertEq('&coda right after [N] goes on the last rest', shape(ms('| [4] ||&coda')), ['[3]', '0 &Coda'])
  assertEq('&tocoda on an empty bar ends the previous one', shape(ms('| 1 2 3 4 | ||&tocoda')), ['1234 &To Coda'])
  assertEq('with a volta, a dynamic and a repeat end on the same bar',
    shape(ms('| {2} &f 1 2 3 4 :|&tocoda | 5 5 5 5 ||&coda')), ['1234 :| &To Coda &f {2}', '5555 &Coda'])
  const marked = ms('| {2} &f 1 2 3 4 :|&tocoda | 5 5 5 5 ||&coda')
  assertEq('…and they survive serialize → parse', shape(parseFromText(serializeToText(marked, 'C', '4/4', '', ''), 'C', '4/4', '', '').measures), shape(marked))
})

describe('Long notes: more than a whole note survives the text editor', () => {
  const pitch = (m: Measure) => (m as MeasureArray).filter(n => !n.rest).map(n => n.degree)
  // one [beats, tie?] per note: 'T' marks a tie continuation
  const lens = (m: Measure) => (m as MeasureArray).map(n => `${durationBeatsOf(n)}${n.tie ? 'T' : ''}${n.rest ? 'R' : ''}`)
  const durationBeatsOf = (n: NoteObject) => ({ whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125 }[n.type]) * (n.dot ? 1.5 : 1)
  const sixFour = (body: string) => parseFromText(`Time: 6/4\n${body}`, 'C', '6/4', '', '')
  const play = (measures: Measure[], time = '6/4') => buildPlaybackEvents(expandRepeats(measures), measures, 'C', time)
  const timeline = (measures: Measure[]) => play(measures).map(e => [e.startBeat, e.durBeats])

  // slice 1: six beats is a dotted whole note
  const six = sixFour('| 1----- | 2----- |')
  assertEq('typed 1----- is one dotted whole note', six.measures.map(lens), [['6'], ['6']])
  assertEq('…a dotted whole, not a plain whole', (six.measures[0] as MeasureArray)[0].dot, true)
  assertEq('a dotted whole serializes as 1-----', serializeToText(six.measures, 'C', '6/4', '', '').includes('1-----'), true)
  const sixBack = parseFromText(serializeToText(six.measures, 'C', '6/4', '', ''), 'C', '6/4', '', '')
  assertEq('…and comes back with its dot (serialize → parse)', sixBack.measures.map(lens), [['6'], ['6']])
  assertEq('a dotted whole note plays for six beats', timeline(six.measures), [[0, 6], [6, 6]])

  // slice 2: five beats is a whole note tied to one more beat
  const five = parseFromText('| 1---- | 2 3 4 5 |', 'C', '4/4', '', '')
  assertEq('typed 1---- is a whole note and a one-beat tie', lens(five.measures[0]), ['4', '1T'])
  assertEq('…the tie continues the same pitch', pitch(five.measures[0]), [1, 1])
  assertEq('…and plays as one five-beat note', play(five.measures, '4/4').slice(0, 2).map(e => [e.startBeat, e.durBeats]), [[0, 5], [5, 1]])
  const fiveBack = parseFromText(serializeToText(five.measures, 'C', '4/4', '', ''), 'C', '4/4', '', '')
  assertEq('a note tied past the whole survives serialize → parse', fiveBack.measures.map(lens), five.measures.map(lens))
  assertEq('1 - - - - (standalone dashes) reads the same as 1----', lens(parseFromText('| 1 - - - - |', 'C', '4/4', '', '').measures[0]), ['4', '1T'])
  assertEq('seven beats is a whole note and a dotted half tie', lens(parseFromText('| 1------ |', 'C', '4/4', '', '').measures[0]), ['4', '3T'])
  assertEq('eight beats is two whole notes', lens(parseFromText('| 1------- |', 'C', '4/4', '', '').measures[0]), ['4', '4T'])
  assertEq('a tie at the start of a bar, five dashes long, also splits', lens(parseFromText('| 1--- | ----- |', 'C', '4/4', '', '').measures[1]), ['4T', '1T'])
  assertEq('…and six dashes at a bar start are one dotted whole tie', lens(parseFromText('| 1--- | ------ |', 'C', '6/4', '', '').measures[1]), ['6T'])

  // slice 3: neighbours of the change
  assertEq('four beats or less read exactly as before', ['1', '1-', '1--', '1---'].map(t => lens(parseFromText(`| ${t} |`, 'C', '4/4', '', '').measures[0])), [['1'], ['2'], ['3'], ['4']])
  assertEq('four beats or less still write as before', serializeToText(parseFromText('| 1--- | 2-- 3 | 4- 5- |', 'C', '4/4', '', '').measures, 'C', '4/4', '', '').includes('| 1--- | 2-- 3 | 4- 5- |'), true)
  assertEq('a dotted whole rest 0----- keeps its length', lens(sixFour('| 0----- |').measures[0]), ['6R'])
  assertEq('0 - - - - - (rest extension) is a dotted whole rest', lens(sixFour('| 0 - - - - - |').measures[0]), ['6R'])
  assertEq('a five-beat rest is rests, never a tie', lens(parseFromText('| 0---- |', 'C', '5/4', '', '').measures[0]), ['4R', '1R'])
  const restBack = parseFromText(serializeToText(sixFour('| 0----- | 1----- |').measures, 'C', '6/4', '', ''), 'C', '6/4', '', '')
  assertEq('a dotted whole rest round-trips', restBack.measures.map(lens), [['6R'], ['6']])
  assertEq('a dotted whole rest bar is silent for the bar (6/4)', timeline(sixFour('| 0----- | 1 |').measures), [[6, 1]])
  const chord = parseFromText('| 1:3----- | 2 3 4 |', 'C', '6/4', '', '')
  assertEq('a dotted whole chord keeps both notes', (chord.measures[0] as MeasureArray)[0].chordNotes?.length, 1)
  assertEq('…and sounds both for six beats', play(chord.measures, '6/4').slice(0, 2).map(e => e.durBeats), [6, 6])
  const chord5 = parseFromText('| 1:3---- |', 'C', '5/4', '', '')
  assertEq('a five-beat chord: both voices last five beats', play(chord5.measures, '5/4').map(e => e.durBeats), [5, 5])
  assertEq('standalone dashes add up to the dotted whole: 1 - - - - -', lens(sixFour('| 1 - - - - - |').measures[0]), ['6'])
  assertEq('…whichever way they are split: 1---- -', lens(sixFour('| 1---- - |').measures[0]), ['6'])
  assertEq('…and one dash past six beats: 1 - - - - - -', lens(sixFour('| 1 - - - - - - |').measures[0]), ['4', '3T'])
  assertEq('a long note followed by a note keeps the bar full: 1---- 2', sixFour('| 1---- 2 |').measures.map(m => lens(m).join(' ')), ['4 1T 1'])
  const slurred = parseFromText('| (1---- 2) 3 4 |', 'C', '6/4', '', '')
  assertEq('a slur over a long note and the next one is kept through serialize → parse', shape(parseFromText(serializeToText(slurred.measures, 'C', '6/4', '', ''), 'C', '6/4', '', '').measures), shape(slurred.measures))
  const crossBar = sixFour('| 1----- | ------ | 2 |')
  assertEq('a dotted whole tied across a barline stays six beats on each side', crossBar.measures.map(lens), [['6'], ['6T'], ['1']])
  assertEq('…and sounds once for twelve beats', play(crossBar.measures).slice(0, 2).map(e => [e.startBeat, e.durBeats]), [[0, 12], [12, 1]])
  assertEq('…and survives serialize → parse', parseFromText(serializeToText(crossBar.measures, 'C', '6/4', '', ''), 'C', '6/4', '', '').measures.map(lens), [['6'], ['6T'], ['1']])
  assertEq('a 3/2 bar of three half notes is unchanged', lens(parseFromText('| 1-  2- 3- |', 'C', '3/2', '', '').measures[0]), ['2', '2', '2'])
  const huge = parseFromText(`| 1${'-'.repeat(5000)} |`, 'C', '4/4', '', '').measures
  assertEq('a huge dash run is capped (no hang): the whole note plus at most 256 tied beats',
    huge.length === 1 && (huge[0] as MeasureArray).reduce((s, n) => s + durationBeatsOf(n), 0) <= 260, true)

  // On the page: one symbol per beat, whatever the pieces are (a dotted-half continuation draws three dashes)
  const drawn = (body: string, time: string) => {
    const svg = renderJianpuSVG(parseFromText(body, 'C', time, '', '').measures, 'C', time, 'T', 1200, '', false)
    return [...svg.matchAll(/font-size="18"[^>]*>([-0-7])</g)].map(m => m[1]).join('')
  }
  assertEq('a dotted whole draws its digit and five dashes', drawn('| 1----- |', '6/4'), '1-----')
  assertEq('…and no duration dot', /<circle/.test(renderJianpuSVG(six.measures, 'C', '6/4', 'T', 1200, '', false)), false)
  assertEq('five beats draw 1 and four dashes', drawn('| 1---- |', '5/4'), '1----')
  assertEq('seven beats draw 1 and six dashes (a whole + a dotted-half tie)', drawn('| 1------ |', '7/4'), '1------')
  assertEq('a seven-beat rest draws seven 0s', drawn('| 0------ |', '7/4'), '0000000')

  // slice 4: a real score — a dotted whole from MusicXML keeps its dot through 应用
  const xml = `<score-partwise><part-list><score-part id="P1"><part-name>x</part-name></score-part></part-list><part id="P1">
    <measure number="1"><attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>6</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>12</duration><type>whole</type><dot/></note></measure>
    <measure number="2"><note><pitch><step>D</step><octave>4</octave></pitch><duration>8</duration><type>whole</type></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><type>half</type><tie type="stop"/></note></measure>
  </part></score-partwise>`
  const fromXml = parseXMLToNoteObjects(new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document)
  const xmlBack = parseFromText(serializeToText(fromXml, 'C', '6/4', '', ''), 'C', '6/4', '', '')
  assertEq('MusicXML dotted whole: the bar is still six beats after 应用', xmlBack.measures.map(m => (m as MeasureArray).reduce((s, n) => s + durationBeatsOf(n), 0)), [6, 6])
  assertEq('MusicXML dotted whole: same events before and after 应用', timeline(xmlBack.measures), timeline(fromXml))
})

describe('Short ties: (5/ | 5/) is a tie shorter than one beat', () => {
  const beatsOf = (n: NoteObject) => ({ whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125 }[n.type]) * (n.dot ? 1.5 : 1)
  const barLens = (measures: Measure[]) => measures.map(m => (m as MeasureArray).reduce((s, n) => s + beatsOf(n), 0))
  // What a user could notice about each note: degree, length, tie, slur flags (not object identity)
  const notesOf = (measures: Measure[]) => measures.map(m => (m as MeasureArray).map(n => [n.degree, beatsOf(n), n.tie, n.slurStart, n.slurStop]))
  const flags = (measures: Measure[]) => measures.map(m => (m as MeasureArray).map(n => `${n.degree}${n.tie ? 'T' : ''}${n.slurStart ? '(' : ''}${n.slurStop ? ')' : ''}`).join(' '))
  const rt = (measures: Measure[], time = '4/4') => parseFromText(serializeToText(measures, 'C', time, '', ''), 'C', time, '', '').measures
  const events = (measures: Measure[], time = '4/4') => buildPlaybackEvents(expandRepeats(measures), measures, 'C', time)
  const timeline = (measures: Measure[], time = '4/4') => events(measures, time).map(e => [e.startBeat, e.durBeats])

  // Typed across a barline
  const typed = ms('| 1 2 3 4/ ( 5/ | 5/ ) 1 2 3 4/ ||')
  assertEq('typed (5/ | 5/): both bars stay four beats', barLens(typed), [4, 4])
  assertEq('…the second 5/ is a half-beat tie continuation, with no slur flags anywhere', flags(typed), ['1 2 3 4 5', '5T 1 2 3 4'])
  assertEq('…its own length is kept', (typed[1] as MeasureArray)[0].type, 'eighth')
  const ev = events(typed)
  assertEq('a tied note sounds once: the first 5 lasts a beat, the tie adds no attack', timeline(typed), [[0, 1], [1, 1], [2, 1], [3, 0.5], [3.5, 1], [4.5, 1], [5.5, 1], [6.5, 1], [7.5, 0.5]])
  assertEq('…and the follow highlight stays on the first 5 (bar 0, note 4)', ev[4].measureIdx === 0 && ev[4].noteIdx === 4 && !ev.some(e => e.measureIdx === 1 && e.noteIdx === 0), true)
  assertEq('(5/ | 5/) glued to the parentheses reads the same', notesOf(ms('| 1 2 3 4/ (5/ | 5/) 1 2 3 4/ ||')), notesOf(typed))

  // Across a barline: serialize → parse
  assertEq('a half-beat tie across a barline is written (5/ | 5/), not a dash', bodyOf(typed), '| 1 2 3 4/ ( 5/ | 5/ ) 1 2 3 4/ ||')
  assertEq('…and every bar keeps its length through serialize → parse', barLens(rt(typed)), [4, 4])
  assertEq('…the notes are the same', notesOf(rt(typed)), notesOf(typed))
  assertEq('…and so is playback', timeline(rt(typed)), timeline(typed))

  // Inside one bar
  const inBar = ms('| 1 2 ( 5/ 5/ ) 3 | 4 ||')
  assertEq('a tie inside one bar: (5/ 5/) is one 5 of a whole beat', barLens(inBar), [4, 1])
  assertEq('…written the same way', bodyOf(inBar), '| 1 2 ( 5/ 5/ ) 3 | 4 ||')
  assertEq('…and the notes survive serialize → parse', notesOf(rt(inBar)), notesOf(inBar))
  assertEq('…it plays 5 once, for a beat', timeline(inBar), [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]])

  // The slur / tie boundary
  const slur = (text: string) => flags(ms(text))[0]
  assertEq('(1 2) stays a slur', slur('| ( 1 2 ) 3 4 |'), '1( 2) 3 4')
  assertEq('(1 1 2) stays a slur', slur('| ( 1 1 2 ) 4 |'), '1( 1 2) 4')
  assertEq('(1 1 1) stays a slur: three notes are never a tie', slur('| ( 1 1 1 ) 4 |'), '1( 1 1) 4')
  assertEq('(1 1) becomes a tie (it used to be two notes)', slur('| ( 1 1 ) 3 4 |'), '1 1T 3 4')
  assertEq('…which plays once, for two beats', timeline(ms('| ( 1 1 ) 3 4 |')), [[0, 2], [2, 1], [3, 1]])
  assertEq('…and is written 1-, a whole beat is a dash', bodyOf(ms('| ( 1 1 ) 3 4 |')), '| 1- 3 4 ||')
  assertEq('a rest between two notes keeps them apart: no tie', slur('| ( 1 0 1 ) 4 |'), '1( 0 1) 4')
  assertEq('same degree, other octave: a slur', slur("| ( 1 1' ) 3 4 |"), '1( 1) 3 4')
  assertEq('same degree, other accidental: a slur', slur('| ( 4 #4 ) 3 4 |'), '4( 4) 3 4')
  assertEq('same chord: a tie', slur('| ( 5:3 5:3 ) 3 4 |'), '5 5T 3 4')
  assertEq('other chord notes: a slur', slur('| ( 5:3 5:2 ) 3 4 |'), '5( 5) 3 4')
  assertEq('a second note naming no chord continues the chord: a tie (the score pairs it the same way)', slur('| ( 5:3 5 ) 3 4 |'), '5 5T 3 4')
  assertEq('a second note naming a chord the first lacks: a slur', slur('| ( 5 5:3 ) 3 4 |'), '5( 5) 3 4')
  // A model tie whose continuation names another chord: the score draws no arc for it, so the text
  // writes no arc either; it is its own digit and chord, and the bar keeps its length
  const otherChord = [measure([
    note({ degree: 5, type: 'eighth', chordNotes: [{ degree: 3, octave: 0, accidental: '' }] }),
    note({ degree: 5, type: 'eighth', tie: true, chordNotes: [{ degree: 2, octave: 0, accidental: '' }] }),
    note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }),
  ])]
  assertEq('a tie onto another chord is written as its own chord, no arc', bodyOf(otherChord), '| 5:3/ 5:2/ 1 2 3 ||')
  assertEq('a slur on a pair of different notes still round-trips', notesOf(rt(ms('| ( 1 2 ) 3 4 ||'))), notesOf(ms('| ( 1 2 ) 3 4 ||')))
  assertEq('( 1 ( 2 ) 3 ) (the chain notation) is still two slurs on one note', slur('| ( 1 ( 2 ) 3 ) 4 |'), '1( 2() 3) 4')
  assertEq('an unclosed ( still marks its note', slur('| ( 1 2 3 4 |'), '1( 2 3 4')
  assertEq('a stray ) still ends a slur on the note before it', slur('| 1 2 ) 3 4 |'), '1 2) 3 4')

  // A tie inside / around an open slur
  const inSlur = ms('| ( 1 2 3 4/ ( 5/ | 5/ ) 1 2 3 4/ ) ||')
  assertEq('a tie inside an open slur: bars keep their length', barLens(inSlur), [4, 4])
  assertEq('…the slur runs from the first note to the last, the tie is a tie', flags(inSlur), ['1( 2 3 4 5', '5T 1 2 3 4)'])
  assertEq('…and the round trip leaves the score unchanged', notesOf(rt(inSlur)), notesOf(inSlur))
  assertEq('…written as an arc inside the arc', bodyOf(inSlur), '| ( 1 2 3 4/ ( 5/ | 5/ ) 1 2 3 4/ ) ||')
  const slurOnPair = ms('| 1 2 3 4/ ( ( 5/ | 5/ ) ) 1 2 3 ||')
  assertEq('a slur and a tie on the same two notes: both arcs read back', flags(slurOnPair), ['1 2 3 4 5(', '5T) 1 2 3'])
  assertEq('…and survive serialize → parse', notesOf(rt(slurOnPair)), notesOf(slurOnPair))
  // A slur that ends on the tied-from note cannot be nested with the tie's arc: the continuation is
  // written as `-/` and the slur stays
  const endsOnFrom = [
    measure([note({ degree: 1, slurStart: true }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 5, type: 'eighth', slurStop: true })]),
    measure([note({ degree: 5, type: 'eighth', tie: true }), note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 4, type: 'eighth' })]),
  ]
  assertEq('a slur ending on the tied-from note: the bars keep their length', barLens(rt(endsOnFrom)), [3.5, 4])
  assertEq('…the continuation is still a tie', (rt(endsOnFrom)[1] as MeasureArray)[0].tie, true)
  assertEq('…and the slur is kept', [flags(rt(endsOnFrom)), bodyOf(endsOnFrom)], [['1( 2 3 5)', '5T 1 2 3 4'], '| ( 1 2 3 5/ ) | -/ 1 2 3 4/ ||'])
  assertEq('…and playback does not change', timeline(rt(endsOnFrom)), timeline(endsOnFrom))

  // A continuation of 1.5 beats: dashes would round it to two beats, so it is the digit in an arc too
  const dottedTie = [
    measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 5 })]),
    measure([note({ degree: 5, dot: true, tie: true }), note({ degree: 1, type: 'eighth' }), note({ degree: 2 }), note({ degree: 3 })]),
  ]
  assertEq('a dotted-quarter tie is written ( 5 | 5. ), not --', bodyOf(dottedTie), '| 1 2 3 ( 5 | 5. ) 1/ 2 3 ||')
  assertEq('…every bar keeps its length through serialize → parse', barLens(rt(dottedTie)), [4, 4])
  assertEq('…the notes are the same', notesOf(rt(dottedTie)), notesOf(dottedTie))
  assertEq('…and so is playback', timeline(rt(dottedTie)), timeline(dottedTie))
  const dottedHalfTie = [measure([note({ degree: 5 })]), measure([note({ degree: 5, type: 'half', dot: true, tie: true }), note({ degree: 3 })])]
  assertEq('a whole number of beats (dotted half) keeps its dashes', bodyOf(dottedHalfTie), '| 5 | --- 3 ||')

  // A MusicXML slur (not a tie) over two repeated notes, e.g. a bowing mark: the text writes ( 1 1 ),
  // which reads back as a tie (the format's rule) — two attacks become one (JIANPU_FORMAT.md)
  const bowing = `<score-partwise><part-list><score-part id="P1"><part-name>x</part-name></score-part></part-list><part id="P1">
    <measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><notations><slur type="start" number="1"/></notations></note>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><notations><slur type="stop" number="1"/></notations></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>2</duration><type>half</type></note></measure>
  </part></score-partwise>`
  const bowed = parseXMLToNoteObjects(new DOMParser().parseFromString(bowing, 'text/xml') as unknown as Document)
  assertEq('MusicXML slur over 1 1: two attacks before 应用', timeline(bowed), [[0, 1], [1, 1], [2, 2]])
  assertEq('…written ( 1 1 ) and read back as a tie: one attack after (documented behaviour)', [bodyOf(bowed), timeline(rt(bowed))], ['| ( 1 1 ) 2- ||', [[0, 2], [2, 2]]])

  // Long notes: 4.5 beats is a whole note and an eighth tie, and keeps being 4.5
  for (const [label, text] of [['1. - - -', '| 1. - - - ||'], ['1/ - - - -', '| 1/ - - - - ||']] as const) {
    const m = parseFromText(text, 'C', '9/8', '', '').measures
    assertEq(`${label} is a whole note and an eighth tie`, notesOf(m)[0].map(f => [f[1], f[2]]), [[4, false], [0.5, true]])
    assertEq(`${label} is written as an arc, not a dash`, serializeToText(m, 'C', '9/8', '', '').includes('( 1--- 1/ )'), true)
    assertEq(`${label} keeps its 4.5 beats through serialize → parse`, notesOf(rt(m, '9/8')), notesOf(m))
  }

  // A chain of short ties: written as one continuation, the bar keeps its length and the note sounds once
  const chain = [
    measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 5, type: 'eighth' })]),
    measure([note({ degree: 5, type: 'eighth', tie: true }), note({ degree: 5, type: 'eighth', tie: true }), note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 })]),
  ]
  assertEq('a chain of short ties keeps every bar\'s length', barLens(rt(chain)), [3.5, 4])
  assertEq('…and still plays that 5 once, for 1.5 beats', timeline(rt(chain)), timeline(chain))

  // A chain that no single value spells: every `-` is one beat, so writing a follower as a dash
  // grew its bar (eighth + eighth + 16th = 1.25 beats read back as 2)
  const realLens = (measures: Measure[]) => measures.map(m => (m as MeasureArray).reduce((s, n) => s + noteBeats(n), 0))
  const t5 = (p: Partial<NoteObject>) => note({ degree: 5, tie: true, ...p })
  const unfoldable = [
    measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 4, type: 'eighth' }), note({ degree: 5, type: 'eighth' })]),
    measure([t5({ type: 'eighth' }), t5({ type: 'eighth' }), t5({ type: '16th' }), note({ degree: 1, type: '16th' }), note({ degree: 2 }), note({ degree: 3, type: 'eighth' }), note({ degree: 4 })]),
  ]
  assertEq('an unfoldable chain (5/ | 5/ 5/ 5//) keeps every bar\'s length', barLens(rt(unfoldable)), [4, 4])
  assertEq('…and the 5 still sounds once, for 1.75 beats, with every later note on time', timeline(rt(unfoldable)), timeline(unfoldable))
  // A one-beat tie between two short ones: the short one after it used to become a dash
  const dashInside = [
    measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 4, type: 'eighth' }), note({ degree: 5, type: 'eighth' })]),
    measure([t5({ type: 'eighth' }), t5({}), t5({ type: 'eighth' }), note({ degree: 1 }), note({ degree: 2 })]),
  ]
  assertEq('5/ | 5/ - 5/ (all tied) keeps every bar\'s length', barLens(rt(dashInside)), [4, 4])
  assertEq('…and plays the 5 once, for 2.5 beats', timeline(rt(dashInside)), timeline(dashInside))
  // Inside a triplet: the third tied triplet eighth used to be a dash, which made the next note the triplet
  const tripletChain = [measure([
    note({ degree: 5, type: 'eighth', tuplet: 3 }), t5({ type: 'eighth', tuplet: 3 }), t5({ type: 'eighth', tuplet: 3 }),
    note({ degree: 1 }), note({ degree: 2, type: 'half' }),
  ])]
  assertEq('a tie chain inside a triplet keeps the bar\'s length', realLens(rt(tripletChain)), [4])
  assertEq('…and every note after it starts on time (the 1 on beat 1, the 2 on beat 2)', timeline(rt(tripletChain)).slice(-2), [[1, 1], [2, 2]])
  // A triplet half tied to a triplet quarter: a dash after a triplet note lengthened the note and
  // handed its triplet slot to the next one
  const tripletTie = [measure([
    note({ degree: 5, tuplet: 3 }), t5({ type: 'half', tuplet: 3 }), note({ degree: 1 }), note({ degree: 2 }),
  ])]
  assertEq('a tied triplet half keeps the bar\'s length', realLens(rt(tripletTie)), [4])
  assertEq('…and plays the 5 once, for two beats', timeline(rt(tripletTie)), timeline(tripletTie))
  // 32nd fractions no value spells even with dashes (0.625 beats): the 32nd is a `-///` of its own
  const thirtySecond = [
    measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 4, type: 'eighth' }), note({ degree: 5, type: 'eighth' })]),
    measure([t5({ type: 'eighth' }), t5({ type: '32nd' }), note({ degree: 1, type: '32nd' }), note({ degree: 2, type: '16th' }), note({ degree: 3 }), note({ degree: 4 }), note({ degree: 5 })]),
  ]
  assertEq('a 5/ 5/// chain keeps every bar\'s length', barLens(rt(thirtySecond)), [4, 4])
  assertEq('…every note starts on time and the 5 sounds once', timeline(rt(thirtySecond)),
    [[0, 1], [1, 1], [2, 1], [3, 0.5], [3.5, 1.125], [4.625, 0.125], [4.75, 0.25], [5, 1], [6, 1], [7, 1]])
  // A short tie with no digit to continue (after a rest): its own length, not a one-beat dash
  const afterRest = [measure([note({ degree: 0, rest: true }), t5({ type: 'eighth' }), note({ degree: 1, type: 'eighth' }), note({ degree: 2 }), note({ degree: 3 })])]
  assertEq('a short tie after a rest keeps the bar\'s length', barLens(rt(afterRest)), [4])

  // A one-beat dash tie between the two: the arc spans it
  const overDash = [
    measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 5 })]),
    measure([note({ degree: 5, tie: true }), note({ degree: 5, type: 'eighth', tie: true }), note({ degree: 1 }), note({ degree: 2 }), note({ degree: 4, type: 'eighth' })]),
  ]
  assertEq('5 | - 5/: the arc runs from the first 5 over the dash', bodyOf(overDash), '| 1 2 3 ( 5 | - 5/ ) 1 2 4/ ||')
  assertEq('…every bar keeps its length', barLens(rt(overDash)), [4, 4])
  assertEq('…and the 5 still sounds once, for 2.5 beats', timeline(rt(overDash)), timeline(overDash))
  const sameBar = [measure([note({ degree: 5 }), note({ degree: 5, tie: true }), note({ degree: 5, type: 'eighth', tie: true }), note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3, type: 'eighth' })])]
  assertEq('5 - 5/ inside one bar keeps the bar and the sound', [barLens(rt(sameBar)), timeline(rt(sameBar))], [barLens(sameBar), timeline(sameBar)])

  // A tie that is a whole number of beats stays a dash
  const wholeBeat = [
    measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 5 })]),
    measure([note({ degree: 5, tie: true, type: 'half' }), note({ degree: 1, type: 'half' })]),
  ]
  assertEq('whole-beat continuations keep being written -', bodyOf(wholeBeat), '| 1 2 3 5 | -- 1- ||')

  // On the page: a digit and an arc
  const svg = renderJianpuSVG(typed, 'C', '4/4', 'T', 1200, '', false)
  assertEq('typed (5/ | 5/) draws a tie arc', /class="jn-tie"/.test(svg), true)
})

describe('Tie chains adding up to x.75 beats stay one note', () => {
  const tied = (p: Partial<NoteObject>) => note({ degree: 5, tie: true, ...p })
  const five = () => note({ degree: 5 })
  const press = (m: Measure[]) => parseFromText(serializeToText(m, 'C', '4/4', '', ''), 'C', '4/4', '', '').measures
  const sounds = (m: Measure[]) => buildPlaybackEvents(expandRepeats(m), m, 'C', '4/4').map(e => [e.startBeat, e.durBeats, e.midi])
  const lens = (m: Measure[]) => m.map(x => (x as MeasureArray).reduce((s, n) => s + noteBeats(n), 0))
  const eighth = tied({ type: 'eighth' })
  const sixteenth = tied({ type: '16th' })
  const cases: Array<[string, NoteObject[], number]> = [
    ['5 ⌒ 5/ ⌒ 5//', [five(), eighth, sixteenth], 1.75],
    ['5 ⌒ 5 ⌒ 5/ ⌒ 5//', [five(), tied({}), eighth, sixteenth], 2.75],
    ['5 ⌒ 5// ⌒ 5///', [five(), sixteenth, tied({ type: '32nd' })], 1.375],
  ]
  for (const [name, chain, beats] of cases) {
    // The rest of the 4/4 bar, ending on a 32nd where the chain does
    const left = 4 - beats
    const filler = splitDuration(left).map(v => note({ degree: 1, ...v }))
    const model = [measure([...chain, ...filler])]
    let back: Measure[] = model
    for (let i = 1; i <= 3; i++) {
      back = press(back)
      assertEq(`${name}: one attack of ${beats} beats (应用 #${i})`, sounds(back)[0], sounds(model)[0])
      assertEq(`${name}: …same sound and bar length (应用 #${i})`, [sounds(back), lens(back)], [sounds(model), lens(model)])
    }
  }

  // A double stop held through a link that names no chord: the chord is still the first note's
  const chord = [{ degree: 3, octave: 0, accidental: '' as const }]
  const rest = () => splitDuration(2.25).map(v => note({ degree: 1, ...v }))
  const stop = (later: NoteObject['chordNotes']) =>
    [measure([note({ degree: 5, chordNotes: chord }), eighth, tied({ type: '16th', chordNotes: later }), ...rest()])]
  const held = stop(chord)
  assertEq('5:3 ⌒ 5/ ⌒ 5:3// is written as one continuation', bodyOf(held), '| ( 5:3 5:3./ ) 1- 1// ||')
  let back: Measure[] = held
  for (let i = 1; i <= 3; i++) {
    back = press(back)
    assertEq(`5:3 ⌒ 5/ ⌒ 5:3//: one attack, same bar length (应用 #${i})`, [sounds(back), lens(back)], [sounds(held), lens(held)])
  }
  assertEq('…the page draws both links as digits under tie arcs', scoreArcs(held).ties.size, 2)
  const across = [
    measure([note({ degree: 1, type: 'half', dot: true }), note({ degree: 5, type: 'eighth', chordNotes: chord }), eighth]),
    measure([tied({ type: 'eighth', chordNotes: chord }), note({ degree: 1, type: 'half', dot: true }), note({ degree: 1, type: 'eighth' })]),
  ]
  assertEq('…across a barline too', [scoreArcs(across).ties.size, scoreArcs(across).textTies.size], [2, 2])
  const other = stop([{ degree: 1, octave: 0, accidental: '' }])
  assertEq('a link naming another chord is not joined', [scoreArcs(other).ties.size, bodyOf(other)], [1, '| ( 5:3 5:3/ ) 5:1// 1- 1// ||'])
})

describe('A dash a note cannot hold is its own piece (roundtrip-invariant/04, 05)', () => {
  const five = (p: Partial<NoteObject> = {}) => note({ degree: 5, ...p })
  const press = (m: Measure[]) => parseFromText(serializeToText(m, 'C', '4/4', '', ''), 'C', '4/4', '', '').measures
  const sounds = (m: Measure[]) => buildPlaybackEvents(expandRepeats(m), m, 'C', '4/4').map(e => [+e.startBeat.toFixed(6), +e.durBeats.toFixed(6), e.midi])
  const lens = (m: Measure[]) => m.map(x => +(x as MeasureArray).reduce((s, n) => s + noteBeats(n), 0).toFixed(6))
  // [start, length] of the events only, rounded like `sounds`
  const times = (m: Measure[]) => sounds(m).map(e => [e[0], e[1]])
  const r = (x: number) => +x.toFixed(6)

  const model = (name: string, m: Measure[], text: string | null) => {
    if (text !== null) assertEq(`${name}: text`, bodyOf(m), text)
    let back = m
    for (let i = 1; i <= 3; i++) {
      back = press(back)
      assertEq(`${name}: same sound and bar length (应用 #${i})`, [sounds(back), lens(back)], [sounds(m), lens(m)])
    }
  }
  const tail = () => [note({ degree: 1, type: 'half' })]
  model('~3:1 5/ ⌒ quarter', [measure([five({ type: 'eighth', tuplet: 3, tupletLen: 1 }), five({ tie: true }), ...tail()])], '| ~3:1 5/ - 1- ||')
  model('~3:1 5 ⌒ quarter', [measure([five({ tuplet: 3, tupletLen: 1 }), five({ tie: true }), ...tail()])], '| ~3:1 5 - 1- ||')
  const d32 = () => five({ type: '32nd', dot: true })
  const next = () => [note({ degree: 1 }), note({ degree: 2 })]
  model('5./// ⌒ quarter', [measure([d32(), five({ tie: true }), ...next()])], '| 5./// - 1 2 ||')
  model('5/ ⌒ 5./// ⌒ quarter', [measure([five({ type: 'eighth' }), five({ type: '32nd', dot: true, tie: true }), five({ tie: true }), ...next()])], '| ( 5/ 5./// ) - 1 2 ||')
  assertEq('5./// ⌒ quarter: the next note starts at 1.1875', times(press([measure([d32(), five({ tie: true }), ...next()])]))[1][0], 1.1875)

  const typed = (name: string, text: string, len: number, events: number[][]) => {
    const m = ms(text)
    assertEq(`${text}: ${name}: bar length`, lens(m), [r(len)])
    assertEq(`${text}: ${name}: attacks`, times(m), events.map(e => e.map(r)))
    assertEq(`${text}: …and after 应用`, [sounds(press(m)), lens(press(m))], [sounds(m), lens(m)])
    // Cursor sync: every note has its own position, and a dash piece's is its dash
    const p = parse(text)
    const notes = p.measures.flatMap(x => isMeasure(x) ? x.slice() : [])
    assertEq(`${text}: one position per note, ties on their dashes`,
      [p.positions.length, ...p.positions.filter((_, i) => notes[i].tie).map(x => /-$/.test(text.slice(x.start, x.end)))],
      [notes.length, ...notes.filter(n => n.tie).map(() => true)])
  }
  const t = 1 / 3
  typed('3 sounds 1/3 + 1', '| ~3 1/ 2/ 3/ - 5 5 |', 4, [[0, t], [t, t], [2 * t, t + 1], [2, 1], [3, 1]])
  typed('3 sounds 1/3 + 2', '| ~3 1/ 2/ 3/ -- 5 |', 4, [[0, t], [t, t], [2 * t, t + 2], [3, 1]])
  typed('a rest goes on as a rest', '| ~3 1/ 2/ 0/ - 5 5 |', 4, [[0, t], [t, t], [2, 1], [3, 1]])
  typed('three X hits', '| ~3 X/ X/ X/ - 5 5 |', 4, [[0, t], [t, t], [2 * t, t + 1], [2, 1], [3, 1]])
  assertEq('…all three are X', sounds(ms('| ~3 X/ X/ X/ - 5 5 |')).filter(e => e[2] === null).length, 3)
  typed('a dotted 32nd rest', '| 0./// - 5 |', 2.1875, [[1.1875, 1]])
  assertEq('the new piece is a tie without a tuplet, on the dash', (() => {
    const text = '| ~3 1/ 2/ 3/ - |'
    const p = parse(text)
    const n = (p.measures[0] as MeasureArray)[3]
    const pos = p.positions[3]
    return [n.degree, n.tie, n.tuplet ?? null, text.slice(pos.start, pos.end)]
  })(), [3, true, null, '-'])
  assertEq('inside an unfinished group the dash joins', (ms('| ~3:2 1 - 2 |')[0] as MeasureArray).map(n => [n.degree, n.type, n.tuplet]), [[1, 'half', 3], [2, 'quarter', 3]])
  // A tuplet whole note with a tail of ties: a further dash lands on the tail, not on the tuplet note
  typed('a long note in a finished group', '| ~3:1 1---- - |', 4 * 2 / 3 + 2, [[0, 4 * 2 / 3 + 2]])
  // The next group's marker is already written: the group before it is over, and a dash takes no slot
  typed('a dash after the next marker', '| ~3 1/ 2/ 3/ ~3 - 4/ 5/ 6/ |', 3, [[0, t], [t, t], [2 * t, t + 1], [2, t], [2 + t, t], [2 + 2 * t, t]])
  typed('a slur closing on the dash', '| ( ~3 1/ 2/ 3/ - ) 5 |', 3, [[0, t], [t, t], [2 * t, t + 1], [2, 1]])
  assertEq('…stays one slur', scoreArcs(ms('| ( ~3 1/ 2/ 3/ - ) 5 |')).slurs.size, 1)
  // A tie draws no marks and the text writes none for it, so a mark there would be lost on 应用
  for (const [text, out] of [
    ['| ~3 1/ 2/ 3/ -[>] 5 |', '| ~3 1/ 2/ 3/[>] - 5 ||'],
    ['| ~3 1/ 2/ 3/ -[2] 5 |', '| ~3 1/ 2/ 3/[2] - 5 ||'],
    ['| 5./// -[>] 1 |', '| 5.///[>] - 1 ||'],
    ['| 1----[>] 2 |', '| 1---[>] - 2 ||'],
  ]) assertEq(`${text}: a mark after the dash belongs to the held note`, bodyOf(ms(text)), out)
  // …also when the dash opens a bar and the held note is in an earlier one
  for (const [text, out] of [
    ['| 1--- | -[>] 5 |', '| 1---[>] | - 5 ||'],
    ['| 1--- | -[2] 5 |', '| 1---[2] | - 5 ||'],
    ['| 1---[.] | -[>] 5 |', '| 1---[>] | - 5 ||'],
    ['| 1--- | ---- | -[>] 5 |', '| 1---[>] | ---- | - 5 ||'],
  ]) assertEq(`${text}: a mark on a bar-start dash belongs to the held note`, bodyOf(ms(text)), out)
  // Nothing to continue (start of the text, after a rest or a [N] block): no throw, and no
  // mark lands on an earlier note
  for (const text of ['-[>] 1', '| 5 0 0 0 | -[>] 1 |', '| 5 | [4] | -[>] 1 |', '| 5 | 0 | -[>] 1 |', '| 5 0 | -[>] 1 |']) {
    const marked = ms(text).flatMap(m => Array.isArray(m) ? m : []).filter(n => n.articulation && !n.tie)
    assertEq(`${text}: no earlier note is marked`, marked.length, 0)
  }
})

describe('A tie chain across a barline stays one note (roundtrip-invariant/03)', () => {
  const five = (p: Partial<NoteObject> = {}) => note({ degree: 5, ...p })
  const tie = (p: Partial<NoteObject> = {}) => five({ tie: true, ...p })
  const e = (p: Partial<NoteObject> = {}) => tie({ type: 'eighth', ...p })
  const one = (p: Partial<NoteObject> = {}) => note({ degree: 1, ...p })
  const press = (m: Measure[]) => parseFromText(serializeToText(m, 'C', '4/4', '', ''), 'C', '4/4', '', '').measures
  const sounds = (m: Measure[]) => buildPlaybackEvents(expandRepeats(m), m, 'C', '4/4').map(x => [+x.startBeat.toFixed(6), +x.durBeats.toFixed(6), x.midi])
  const lens = (m: Measure[]) => m.map(x => +(x as MeasureArray).reduce((s, n) => s + noteBeats(n), 0).toFixed(6))
  // Three presses: the same sound and bar lengths each time
  const held = (name: string, m: Measure[], text: string) => {
    assertEq(`${name}: text`, bodyOf(m), text)
    let back = m
    for (let i = 1; i <= 3; i++) {
      back = press(back)
      assertEq(`${name}: same sound and bar length (应用 #${i})`, [sounds(back), lens(back)], [sounds(m), lens(m)])
    }
    return back
  }
  const bar2 = () => [e(), one({ type: 'eighth', dot: true }), one({ type: 'half' }), one({ type: '16th' })]

  const first = [measure([five({ type: 'half', dot: true }), e()]), measure(bar2())]
  held('5-- ⌒ 5/ | ⌒ 5/', first, '| ( 5/ --- | 5/ ) 1./ 1- 1// ||')
  assertEq('…one attack of 4 beats', sounds(press(first))[0].slice(0, 2), [0, 4])

  const second = [measure([five({ type: 'eighth' }), e()]), measure([tie(), e(), one()])]
  held('5/ ⌒ 5/ | ⌒ 5 ⌒ 5/', second, '| ( 5 | 5. ) 1 ||')
  assertEq('…one attack of 2.5 beats', sounds(press(second))[0].slice(0, 2), [0, 2.5])

  const dashBar = [measure([five({ type: 'eighth' }), e()]), measure([tie({ type: 'whole' })]), measure([e(), one()])]
  held('a middle bar of dashes only', dashBar, '| ( 5 | ---- | 5/ ) 1 ||')

  // Links that fill their part of a later bar with whole beats are dashes and need no digit, so the
  // arc is free for the bar that does
  const dottedQ = (p: Partial<NoteObject> = {}) => tie({ dot: true, ...p })
  held('a middle bar of two dotted quarters (6/8)', [
    measure([one({ dot: true }), five({ dot: true })]), measure([dottedQ(), dottedQ()]), measure([dottedQ(), one({ dot: true })]),
  ], '| 1. ( 5. | --- | 5. ) 1. ||')
  held('short links in three bars, the middle one whole', [
    measure([five({ type: 'eighth' }), e()]), measure([e(), e()]), measure([e(), one()]),
  ], '| ( 5 | - | 5/ ) 1 ||')
  held('a middle bar of five beats', [
    measure([five({ type: 'eighth' })]), measure([dottedQ(), dottedQ(), tie({ type: 'half' })]), measure([e(), one()]),
  ], '| ( 5/ | ---- - | 5/ ) 1 ||')
  // With no other bar to take the arc it stays here: `( 5 | - 5 )` would read as a tie, not a slur
  const bowed = [measure([five({ slurStart: true })]), measure([e(), e(), five({ slurStop: true })])]
  assertEq('a slur past a bar of whole beats: text', bodyOf(bowed), '| ( ( 5 | 5 ) 5 ) ||')
  assertEq('…two attacks', sounds(press(bowed)).map(x => x[0]), [0, 2])
  // A slur that ends inside a bar of dashes: on its last link kept, before it left out like any
  // slur that ends between a tie's notes; the text has no lone bracket
  const slurTo = (a: Partial<NoteObject>, b: Partial<NoteObject>) => [
    measure([one({ slurStart: true }), five({ type: 'eighth' }), e()]), measure([e(a), e(b), one()]),
  ]
  held('a slur to the last link of a bar of dashes', slurTo({}, { slurStop: true }), '| ( 1 ( 5/ 5/ ) | - ) 1 ||')
  held('a slur to its first link', slurTo({ slurStop: true }, {}), '| 1 ( 5/ 5/ ) | - 1 ||')

  // A held note no value spells together with its links, when the links are whole beats: the
  // reader keeps the dash as a piece of its own
  held('a dotted 32nd held for a beat', [
    measure([five({ type: '32nd', dot: true }), e(), e()]), measure([e(), one()]),
  ], '| ( 5./// - | 5/ ) 1 ||')
  held('the same total inside one bar', [
    measure([five(), e(), e(), tie({ type: '32nd', dot: true }), one()]),
  ], '| ( 5 5./// ) - 1 ||')
  const triplet = (p: Partial<NoteObject>) => note({ type: 'eighth', tuplet: 3, ...p })
  held('the last note of a triplet held for a beat', [
    measure([triplet({ degree: 1 }), triplet({ degree: 2 }), triplet({ degree: 5 }), e(), e()]), measure([e(), one()]),
  ], '| ~3 1/ 2/ ( 5/ - | 5/ ) 1 ||')

  const chord = [{ degree: 3, octave: 0, accidental: '' as const }]
  const marked = [
    measure([one(), one(), five({ type: 'half', dot: false, chordNotes: chord, articulation: 'accent' }), e()]),
    measure([e(), one()]),
  ]
  const back = held('a double stop with a mark', [measure([five({ type: 'half', dot: true, chordNotes: chord, articulation: 'accent' }), e()]), measure([e(), one()])], '| ( 5:3/[>] --- | 5:3/ ) 1 ||')
  assertEq('…the mark is kept on the held note', (back[0] as MeasureArray)[0].articulation, 'accent')
  assertEq('…both voices are held for 4 beats', sounds(back).filter(x => x[0] === 0).map(x => x[1]), [4, 4])
  held('…after other notes in its bar', marked, '| 1 1 ( 5:3/[>] -- | 5:3/ ) 1 ||')

  // A slur that ends just before the chain, one that starts right after it, and one through it
  const slurred = [
    measure([one({ slurStart: true }), note({ degree: 2, slurStop: true }), five({ type: 'eighth' }), e()]),
    measure([e(), note({ degree: 3, type: 'eighth', slurStart: true }), note({ degree: 4, slurStop: true })]),
  ]
  held('slurs beside the chain', slurred, '| ( 1 2 ) ( 5 | 5/ ) ( 3/ 4 ) ||')
  assertEq('…both are kept', scoreArcs(press(slurred)).slurs.size, 2)
  const through = [
    measure([one({ slurStart: true }), five({ type: 'eighth' }), e()]),
    measure([e(), note({ degree: 3, type: 'eighth', slurStop: true })]),
  ]
  held('a slur through the chain', through, '| ( 1 ( 5 | 5/ ) 3/ ) ||')
  // The held note would carry the tie's arc, which the slur's end does not nest with: `-/` instead
  held('a slur ending on the held note', [
    measure([one({ slurStart: true }), five({ type: 'eighth', slurStop: true }), e()]),
    measure([e(), one()]),
  ], '| ( 1 5/ ) -/ | -/ 1 ||')

  // What the text cannot say still keeps every bar's length
  const exact = (name: string, m: Measure[]) => {
    const back = press(m)
    const starts = sounds(back).map(x => x[0])
    assertEq(`${name}: bar lengths and every start stay`, [lens(back), sounds(m).every(x => starts.includes(x[0]))], [lens(m), true])
  }
  exact('two later bars with digits', [measure([five({ type: 'quarter', dot: true })]), measure([tie({ dot: true })]), measure([tie({ dot: true }), one()])])
  exact('a triplet note held for 1.5 beats', [measure([triplet({ degree: 1 }), triplet({ degree: 2 }), triplet({ degree: 5 }), e(), tie()]), measure([e(), one()])])
  exact('a 0.625-beat held part', [measure([one(), five({ type: '32nd' }), e()]), measure([e(), one()])])
})

describe('Direction tags work anywhere in a bar', () => {
  const tags = { fine: 'Fine', dc: 'D.C.', ds: 'D.S.', segno: 'Segno', coda: 'Coda', tocoda: 'To Coda' }
  for (const [tag, dir] of Object.entries(tags)) {
    const want = shape(ms(`| 1 2 3 4 ||&${tag}`))
    assertEq(`&${tag} on the barline`, want, [`1234 &${dir}`])
    for (const t of [`| &${tag} 1 2 3 4 |`, `| 1 2 &${tag} 3 4 |`, `| 1 2 3 4 &${tag} |`]) {
      assertEq(t, shape(ms(t)), want)
    }
  }
  assertEq('other words stay dynamics', ['mf', 'ff', 'sfz', 'xyz', 'Segno', 'constructor'].map(w => {
    const m = ms(`| &${w} 1 2 3 4 |`)[0] as MeasureArray
    return [m._dynamic, dirText(m)]
  }), [['mf', ''], ['ff', ''], ['sfz', ''], ['xyz', ''], ['Segno', ''], ['constructor', '']])
  assertEq('||&constructor is a double bar and a dynamic', shape(ms('| 1 ||&constructor 2 |')), ['1 pickup', '2 &constructor'])
  assertEq('a dynamic and a direction on one bar', shape(ms('| &mf &segno 1 2 3 4 |')), ['1234 &Segno &mf'])
  assertEq(':|&mf is still the next bar\'s dynamic', shape(ms('| 1 :|&mf 2 |')), ['1 :| pickup', '2 &mf'])
  assertEq('a tag in the bar and one on its barline: both', shape(ms('| 1 &segno 2 ||&ds |')), ['12 &Segno+D.S.'])
  assertEq('…also two inside the bar', shape(ms('| &fine 1 &dc 2 |')), ['12 &Fine+D.C.'])
  assertEq('after the last barline', shape(ms('| 1 2 3 4 | &fine')), ['1234 &Fine'])
  assertEq('…with a closing barline behind it', shape(ms('| 1 2 3 4 | &fine ||')), ['1234 &Fine'])
  assertEq('before a repeat end with no notes', shape(ms('| 1 2 3 4 | &fine :|')), ['1234 :| &Fine'])
  assertEq('at the start of a line it waits for its notes', shape(ms('| 1 | &segno\n| 2 |')), ['1 pickup', '2 &Segno'])
  // Between two bars: glued to the barline it is the bar before, after a space or newline after a plain
  // `|` the bar after (after a bare `||` or a `:|` an end sign is the bar before: test-line-breaks.ts)
  assertEq('glued to the barline: the bar before', shape(ms('| 1 2 3 4 ||&ds 5 6 7 1 |')), ['1234 &D.S.', '5671'])
  assertEq('after `||` and a space: the bar before', shape(ms('| 1 2 3 4 || &ds 5 6 7 1 |')), ['1234 &D.S.', '5671'])
  for (const t of ['| 1 2 3 4 |\n&ds\n5 6 7 1 |', '| 1 2 3 4 |\n&ds\n| 5 6 7 1 |']) {
    assertEq(`${JSON.stringify(t)}: the bar after`, shape(ms(t)), ['1234', '5671 &D.S.'])
  }
  assertEq('after a repeat end and a space: the bar before', shape(ms('| 1 2 3 4 :| &ds 5 6 7 1 |')), ['1234 :| &D.S.', '5671'])
  assertEq('after [N] and a barline: the bar after', shape(ms('| [4] | &segno 5 6 7 1 |')), ['[4]', '5671 &Segno'])
  assertEq('before [N]: the first bar', shape(ms('| &segno [4] |')), ['0 &Segno', '[3]'])
  assertEq('…with a volta, still only the first', shape(ms('| {1} &segno [2] |')), ['0 &Segno {1}', '0 {1}'])
  assertEq('after [N]: the last bar', shape(ms('| [4] &ds |')), ['[3]', '0 &D.S.'])
  assertEq('after [N] with no barline', shape(ms('| [4] &ds')), ['[3]', '0 &D.S.'])
  assertEq('after [N], two tags', shape(ms('| [4] &fine &ds | 1 |')), ['[3]', '0 &Fine+D.S.', '1'])
  assertEq('after [N] and a barline, at the end of the text', shape(ms('| [4] | &fine')), ['[3]', '0 &Fine'])
  assertEq('positions around a split block', positionsAgree('| 1 | [4] &ds | 2 3 |'), true)
  // No bar before the closing mark (start of the text): the tag waits for the first notes
  assertEq('a tag then :| before any note', shape(ms('&fine :| 1 2 3 4 |')), ['1234 &Fine'])
  assertEq('…then ||&tag: both', shape(ms('&ds ||&fine 1 2 3 4 |')), ['1234 &D.S.+Fine'])
  assertEq('||&tag before any note', shape(ms('||&segno 1 2 3 4 |')), ['1234 &Segno'])
  assertEq(':|&tag before any note', shape(ms(':|&segno 1 2 3 4 |')), ['1234 &Segno'])
  assertEq('…the repeat start written with it stays', shape(ms('|: &segno :| 1 2 3 4 |')), ['1234 |: &Segno'])
  const typed = ms('| &segno 1 2 3 4 |')
  assertEq('written back on the barline', bodyOf(typed).includes('||&segno'), true)
})

// ── A mark inside a tie's arc (followups-2026-12 02) ──────────────────────
describe('a mark written inside a tie arc goes on the held note', () => {
  const marks = (text: string) => (ms(text) as MeasureArray[]).flatMap(m => m.map(n => [n.tie ? '-' : String(n.degree), n.articulation || '', n.graceNote?.degree ?? 0]))
  assertEq('( 5 | 5[>] ): the accent is on the first 5', marks('( 5 | 5[>] )'), [['5', 'accent', 0], ['-', '', 0]])
  assertEq('( 5 5/[>] ): a short tie', marks('( 5 5/[>] )'), [['5', 'accent', 0], ['-', '', 0]])
  assertEq('( 5 | 5[2] ): a grace note', marks('( 5 | 5[2] )'), [['5', '', 2], ['-', '', 0]])
  assertEq('the second note is a long one: ( 5 5----[>] )', marks('( 5 5----[>] )')[0], ['5', 'accent', 0])
  assertEq('a mark on both notes: the later one wins', marks('( 5[.] | 5[>][3] )'), [['5', 'accent', 3], ['-', '', 0]])
  assertEq('…of each kind: the first note keeps the kind the second lacks', marks('( 5[2] 5[>] )'), [['5', 'accent', 2], ['-', '', 0]])
  assertEq('a slur keeps its mark where it was written', marks('( 5 | 6[>] )'), [['5', '', 0], ['6', 'accent', 0]])
  assertEq('after 应用 the accent is still written', bodyOf(ms('( 5 | 5[>] )')).includes('[>]'), true)
})

// ── A rest at an arc's edge (followups-2026-12 05) ────────────────────────
describe('a rest at an arc edge is not part of the arc', () => {
  const sound = (t: string) => { const p = parse(t); return buildPlaybackEvents(expandRepeats(p.measures), p.measures, p.keyStr, p.timeStr).map(e => [e.startBeat, e.durBeats, e.midi]) }
  const again = (t: string) => { const p = parse(t); return serializeToText(p.measures, p.keyStr, p.timeStr, '', '') }
  const flags = (measures: Measure[]) => measures.map(m => (m as MeasureArray).map(n => `${n.degree}${n.slurStart ? '(' : ''}${n.slurStop ? ')' : ''}`).join(' '))
  // [as typed, the same music with the rest written outside the arc]
  const cases: Array<[string, string]> = [
    ['( 0 5 5 ) 1', '0 ( 5 5 ) 1'],
    ['( 5 5 0 ) 1', '( 5 5 ) 0 1'],
    ['( 0 5 5 0 )', '0 ( 5 5 ) 0'],
    ['( 0 0 5 5 )', '0 0 ( 5 5 )'],
    ['( 0 5 6 ) 1', '0 ( 5 6 ) 1'],
    ['( 5 0 5 ) 1', '5 0 5 1'],
    ['( 0 5 ) 1 2 3', '0 5 1 2 3'],
    ['( 0 | 5 5 ) 1 2', '0 | ( 5 5 ) 1 2'],
    ['( 5 | 5 0 ) 1 2', '( 5 | 5 ) 0 1 2'],
    ['1 2 3 ( 0 5 | 5 0 ) 1 2 3', '1 2 3 0 ( 5 | 5 ) 0 1 2 3'],
    ['( 5 6 | 0 ) 1 2 3', '( 5 6 ) | 0 1 2 3'],
  ]
  for (const [typed, outside] of cases) {
    assertEq(`${typed}: sounds like ${outside}`, sound(typed), sound(outside))
    assertEq(`${typed}: sounds the same after 应用`, sound(again(typed)), sound(typed))
    assertEq(`${typed}: and after a second`, sound(again(again(typed))), sound(typed))
  }
  assertEq('( 0 5 5 ) is one long 5', sound('( 0 5 5 ) 1'), [[1, 2, 67], [3, 1, 60]])
  assertEq('( 5 6 0 ): the slur ends on the 6', flags(ms('| ( 5 6 0 ) 1 |'))[0], '5( 6) 0 1')
  assertEq('( 0 5 6 ): the slur starts on the 5', flags(ms('| ( 0 5 6 ) 1 |'))[0], '0 5( 6) 1')
})

// ── Several directions on one bar (followups-2026-12 03) ──────────────────
describe('several directions on one bar', () => {
  const dirs = (t: string) => shape(ms(t))
  const want = ['1234 &To Coda+D.S.']
  for (const t of ['| 1 2 3 4 &tocoda &ds |', '| 1 2 3 4 ||&tocoda&ds', '| 1 2 3 4 ||&tocoda&ds |', '| &tocoda 1 2 &ds 3 4 |',
    '| 1 2 3 4 &tocoda ||&ds', '| 1 2 3 4 | &tocoda&ds', '| 1 2 3 4 | &tocoda &ds']) {
    assertEq(t, dirs(t), want)
  }
  assertEq('on a repeat end', dirs('|: 1 2 3 4 :|&tocoda&ds'), ['1234 |: :| &To Coda+D.S.'])
  assertEq('a repeated kind keeps the last', dirs('| 1 2 3 4 ||&fine&ds&fine'), ['1234 &D.S.+Fine'])
  assertEq('…glued to the barline, an end sign across a space too', dirs('| 1 2 3 4 ||&tocoda &ds 5 6 7 1 |'), ['1234 &To Coda+D.S.', '5671'])
  assertEq('a dynamic after the glued tags is the next bar\'s', dirs('| 1 2 3 4 ||&tocoda&ds&mf 5 6 7 1 |'), ['1234 &To Coda+D.S.', '5671 &mf'])
  assertEq('before [N]: on the first rest', dirs('&segno &fine [4] 1 |'), ['0 &Segno+Fine', '[3]', '1'])
  assertEq('after [N]: on the last rest', dirs('| [4] ||&tocoda&ds'), ['[3]', '0 &To Coda+D.S.'])
  assertEq('…spaced too', dirs('| [4] &tocoda &ds |'), ['[3]', '0 &To Coda+D.S.'])

  const two = [bar({ _directions: ['To Coda', 'D.S.'] }), bar()]
  assertEq('written glued, in order', bodyOf(two), '| 1 2 3 4 ||&tocoda&ds | 1 2 3 4 ||')
  assertEq('…with a repeat end', bodyOf([bar({ _repeatEnd: true, _directions: ['D.S.', 'Fine'] })]), '| 1 2 3 4 :|&ds&fine |')
  assertEq('…free text has no tag', bodyOf([bar({ _directions: ['rit.', 'Fine'] }), bar()]), '| 1 2 3 4 ||&fine | 1 2 3 4 ||')
  const once = bodyOf(two)
  assertEq('应用 twice: the text has settled', bodyOf(ms(bodyOf(ms(once)))), once)

  const typed = ms('| 1 2 3 4 ||&tocoda&ds | 1 2 3 4 |')
  assertEq('transposing keeps both', shape(transposeNoteObjects(typed, 'C', 'G'))[0].split(' &')[1], 'To Coda+D.S.')
  assertEq('the note popup keeps both', shape(withNoteEdited(typed, 0, 0, { degree: 5 }))[0], '5234 &To Coda+D.S.')
  assertEq('a marked rest is not collapsed into [N]', bodyOf(ms('| 0--- ||&segno&fine | 0--- | 1 2 3 4 |')), '| 0--- ||&segno&fine | 0--- | 1 2 3 4 ||')
})

describe('a repeat end after a [N] block and a plain or double barline (followups-2026-12 06)', () => {
  const want = shape(ms('| 1111 | [4] :|'))
  assertEq('[4] :| (the reading to match)', want, ['1111', '[3]', '0 :|'])
  for (const text of ['| 1111 | [4] | :|', '| 1111 | [4] || :|', '| 1111 | [4]\n|\n:|', '| 1111 | [4] | | :|', '| 1111 | [4] | &f :|']) {
    assertEq(`${JSON.stringify(text)}: the same`, shape(ms(text)), want)
  }
  assertEq('[2] || :| 5: the block is split, the next bar goes on', shape(ms('| [2] || :| 5 |')), ['0', '0 :|', '5'])
  assertEq('[4] | alone keeps the block', shape(ms('| 1111 | [4] |')), ['1111', '[4]'])
})

describe('a [N] block with signs before it on its line (followups-2026-12 06)', () => {
  // With the barline written out is the reading to match
  for (const sign of ['&mf', '<', '{1}', '1=D', '@3/4', '&segno', '&mf <', '(']) {
    const text = `1 2 3 4\n${sign} [4]`
    assertEq(`${JSON.stringify(text)} reads as with a barline`, ms(text), ms(`1 2 3 4\n| ${sign} [4]`))
  }
  assertEq('&mf [4]: a block, the mark on its first rest', shape(ms('1 2 3 4\n&mf [4]')), ['1234', '0 &mf', '[3]'])
  assertEq('a blank line before it still starts a new line', ms('1 2 3 4\n\n&mf [4]'), ms('1 2 3 4\n\n| &mf [4]'))
  const closed = ms('( 1 2 3 4\n) [4]')
  assertEq('a ) first on the line still closes the notes above', closed, ms('( 1 2 3 4 )\n| [4]'))
  assertEq('…and one followed by a mark', ms('( 1 2 3 4\n) &mf [4]'), ms('( 1 2 3 4 )\n| &mf [4]'))
  assertEq('a note before it on the line: still a grace note', shape(ms('1 2 3 4\n&mf 5[2]')), ['12345 &mf'])
  assertEq('signs on the same line as the notes: still a grace note', shape(ms('1 2 3 4 &mf [2]')), ['1234 &mf'])
})

describe('a dash with a length glued to what is before it (followups-2026-12 06)', () => {
  const glued: Array<[string, string]> = [
    ['5-/', '5 -/'], ['5-.', '5 -.'], ['5-//', '5 -//'], ['5-./', '5 -./'], ['5-///', '5 -///'],
    ['5 -/6/', '5 -/ 6/'], ['5-/6', '5 -/ 6'], ['12-/', '1 2 -/'], ['5\'-/', '5\' -/'], ['#5,-.', '#5, -.'],
    ['5:3-/', '5:3 -/'], ['5:3--/', '5:3- -/'], ['X-/', 'X -/'], ['0-/', '0 -/'], ['0-.5/', '0 -. 5/'],
    ['5--/', '5- -/'], ['5 --.', '5 - -.'], ['5 ---//', '5 -- -//'], ['5 -/-/', '5 -/ -/'], ['5 -/--', '5 -/ --'],
    ['5/-/', '5/ -/'], ['5.-/', '5. -/'], ['5--//6', '5- -// 6'], ['5[tr]-/', '5[tr] -/'], ['5-/[>]', '5 -/[>]'],
    ['(5-/)', '( 5 -/ )'], ['~3 1/-/2/', '~3 1/ -/ 2/'],
  ]
  for (const [a, b] of glued) assertEq(`${JSON.stringify(a)} = ${JSON.stringify(b)}`, ms(`${a} |`), ms(`${b} |`))
  assertEq('5-/ holds the 5 for half a beat', ms('5-/ |')[0], ms('5 -/ |')[0])
  // Plain dashes keep their meaning
  for (const [text, beats] of [['5-', [2]], ['5--', [3]], ['5/-', [1]], ['5.-', [1]]] as const) {
    assertEq(`${text} as before`, (ms(`${text} |`)[0] as MeasureArray).map(n => noteBeats(n)), beats)
  }
  // Each piece has its own text range, for the caret
  const spans = (text: string) => parse(text).positions.map(p => text.slice(p.start, p.end))
  assertEq('caret ranges', spans('5-/ 3 -/6/ |'), ['5', '-/', '3', '-/', '6/'])
  assertEq('…with plain dashes before the last', spans('5--/ |'), ['5-', '-/'])
})

describe('one save settles a held chain (followups-2026-12 06)', () => {
  const save = (measures: Measure[]) => serializeToText(measures, 'C', '4/4', '')
  const sounds = (m: Measure[]) => buildPlaybackEvents(expandRepeats(m), m, 'C', '4/4').map(e => [e.startBeat, e.durBeats, e.midi])
  for (const typed of ['5. -. -', '5. -. - |', '( 5. 5. ) - |', '5 - -/ -/ |', '5/ -/ - - |', '5./// -.// - 1 |']) {
    const score = ms(typed)
    const first = save(score)
    assertEq(`${typed}: saving twice gives the same text`, save(ms(first)), first)
    assertEq('…the same page', ms(save(ms(first))), ms(first))
    assertEq('…and the same sound', sounds(ms(first)), sounds(score))
  }
  assertEq('5. -. - is 5--- at once', save(ms('5. -. - |')).split('\n')[1], '| 5--- ||')
  // An ABC `M:3+2/8` or `M:none`: the header reader has no such time, the score's own must stay
  for (const time of ['3+2/8', 'none']) {
    const text = serializeToText(ms('1 1/ 5 | - 2 |'), 'C', time, '')
    assertEq(`Time: ${time} is kept`, text.split('\n')[0], `Key: C   Time: ${time}`)
  }
  assertEq('a two-note tie of one beat stays two notes', save(ms('( 5/ 5/ ) |')).split('\n')[1], '| ( 5/ 5/ ) ||')
})

describe('a held note that opens a second ending (followups-2026-12 06)', () => {
  const typed = '|: 1 2 3 4 | {1} 5 5 5 6 :| {2} -/ 1/ 2 3 4 ||'
  const score = ms(typed)
  assertEq('no arc from the first ending, so no digit of it', scoreArcs(score).ties.size, 0)
  assertEq('…the text keeps the dash', bodyOf(score).includes('{2} -/ 1/'), true)
  const events = buildPlaybackEvents(expandRepeats(score), score, 'C', '4/4')
  assertEq('…and playback holds the note before the first ending', events.filter(e => e.durBeats === 1.5).map(e => e.midi), [65])
  assertEq('…also a {3}, and an ending 1 whose :| is a bar later', [
    '|: 1 2 3 4 | {1} 5 5 5 6 :| {2} 5 5 5 7 :| {3} -/ 1/ 2 3 4 ||', '|: 1 2 3 4 | {1} 5 5 5 5 | 5 5 5 6 :| {2} -/ 1/ 2 3 4 ||',
  ].map(t => scoreArcs(ms(t)).ties.size), [0, 0])
  // Not an ending: the {2} has no {1} before it, so it follows the bar before it
  assertEq('a plain {2} keeps its arc', scoreArcs(ms('|: 1 2 3 4 | {2} -/ 1/ 2 3 4 ||')).ties.size, 1)
  assertEq('a hold inside one ending keeps its arc', scoreArcs(ms('|: 1 | {1} 5 5 5 6 | -/ 1/ 2 3 4 :| {2} 1 ||')).ties.size, 1)
  const tuplet = ms('|: 1 2 3 4 | {1} 5 5 5 6 :| {2} ( 6 ~3 6 ) 2 3 1 ||')
  assertEq('a hold only an arc can write is still written', bodyOf(ms(bodyOf(tuplet))), bodyOf(tuplet))
})

// ============================================================================

console.log(`\n${'='.repeat(50)}`)
console.log(`Results: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
