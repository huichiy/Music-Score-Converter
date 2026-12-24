// Regression tests for the second renderer audit (17 layout / drawing bugs).
// Run via: npx tsx scripts/test-audit2-renderer.ts
//
// Everything is asserted on the SVG string: positions are read back out of the
// markup, so a test fails when something is drawn in the wrong place, not when
// an internal helper is renamed. Baselines: the first staff sits at y = 100
// (no tempo) / 120 (tempo), lines are 80 apart, a note starts at x = 20.

import { readFileSync } from 'node:fs'
import { DOMParser } from 'linkedom'
import { computeOrigIdxMap, parseFromText } from '../src/lib/editor'
import { parseXMLToNoteObjects } from '../src/lib/parser'
import { renderJianpuSVG } from '../src/lib/renderer'
import type { ChordNote, Measure, MeasureArray, NoteObject } from '../src/types/score'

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

// Floats out of the layout math (26.666…, stretched widths) compare within a hair
function assertNear(label: string, actual: number | number[], expected: number | number[], eps = 0.01) {
  const a = Array.isArray(actual) ? actual : [actual]
  const e = Array.isArray(expected) ? expected : [expected]
  const ok = a.length === e.length && a.every((v, i) => Math.abs(v - e[i]) <= eps)
  if (ok) {
    pass++
    console.log(`  ✓ ${label}`)
  } else {
    fail++
    console.log(`  ✗ ${label}`)
    console.log(`    expected: ${JSON.stringify(e)}`)
    console.log(`    actual:   ${JSON.stringify(a)}`)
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

type Meta = Partial<MeasureArray>

function measure(notes: NoteObject[], meta: Meta = {}): MeasureArray {
  const arr = notes.slice() as unknown as MeasureArray
  arr._repeatStart = false
  arr._repeatEnd = false
  arr._directions = []
  arr._dynamic = ''
  arr._wedge = null
  Object.assign(arr, meta)
  return arr
}

const wholeRest = (meta: Meta = {}) => measure([note({ rest: true, degree: 0, type: 'whole' })], meta)
const bar = (meta: Meta = {}) => measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 4 })], meta)
const chord = (degree: number, octave = 0, accidental: ChordNote['accidental'] = ''): ChordNote => ({ degree, octave, accidental })

const render = (ms: Measure[], time = '4/4', mpl = 0, width = 800, tempo = '') =>
  renderJianpuSVG(ms, 'C', time, 'T', width, tempo, false, mpl)

// ── readers ────────────────────────────────────────────────────────────────
interface T { x: number; y: number; attrs: string; text: string }
const texts = (svg: string): T[] =>
  [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"([^>]*)>([^<]*)<\/text>/g)]
    .map(m => ({ x: parseFloat(m[1]), y: parseFloat(m[2]), attrs: m[3], text: m[4] }))
const sized = (svg: string, size: number) => texts(svg).filter(t => t.attrs.includes(`font-size="${size}"`))
const mainNotes = (svg: string) => texts(svg).filter(t => t.attrs.includes('class="jn-note"'))
const byText = (svg: string, s: string) => texts(svg).filter(t => t.text === s)
const circles = (svg: string, r: string) =>
  [...svg.matchAll(new RegExp(`<circle cx="([\\d.-]+)" cy="([\\d.-]+)" r="${r}"`, 'g'))]
    .map(m => ({ x: parseFloat(m[1]), y: parseFloat(m[2]) }))
const arcs = (svg: string) =>
  [...svg.matchAll(/<path d="M ([\d.-]+),([\d.-]+) Q ([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)"/g)]
    .map(m => ({ x1: parseFloat(m[1]), y: parseFloat(m[2]), x2: parseFloat(m[5]) }))
// Thin barlines of the first line only (the final barline's thick twin sits 4px further right)
const lastBarline = (svg: string) =>
  Math.max(...[...svg.matchAll(/<line x1="([\d.]+)" y1="85" x2="\1" y2="105" stroke="[^"]+" stroke-width="1"\/>/g)].map(m => parseFloat(m[1])))
const dataMs = (svg: string) => [...svg.matchAll(/data-m="(\d+)"/g)].map(m => parseInt(m[1]))
const distinct = (xs: number[]) => xs.filter((x, i) => xs.indexOf(x) === i)
// The italic size-10 number printed at the start of a line
const lineNumbers = (svg: string) => texts(svg).filter(t => t.attrs.includes('font-size="10" font-style="italic"') && /^\d+$/.test(t.text))
const voltas = (svg: string) =>
  [...svg.matchAll(/<g class="jn-volta">\n?<line x1="([\d.]+)" y1="([\d.]+)"[^>]*\/>(?:\n<line [^>]*\/>\n<text x="([\d.]+)")?/g)]
    .map(m => ({ x1: parseFloat(m[1]), y: parseFloat(m[2]), labelX: m[3] === undefined ? null : parseFloat(m[3]) }))

// ============================================================================

describe('1. Header does not collide with the first measure number', () => {
  const plain = render([bar()])
  const tempo = render([bar()], '4/4', 0, 800, '120')
  const y = (svg: string, s: string) => texts(svg).find(t => t.text.startsWith(s))!.y
  assertEq('title y', y(plain, 'T'), 30)
  assertEq('key line y', y(plain, 'Key:'), 54)
  assertEq('tempo line y', y(tempo, 'Tempo:'), 71)
  // the staff must stay where it was: first barline top is baseline - 15
  assertEq('no tempo: staff baseline stays 100', /<line x1="20" y1="85" x2="20" y2="105"/.test(plain), true)
  assertEq('tempo: staff baseline stays 120', /<line x1="20" y1="105" x2="20" y2="125"/.test(tempo), true)
  // measure number: font 10 at baseline - 30; its glyph top is ~8 above that
  const num = (svg: string) => lineNumbers(svg)[0].y
  assertEq('measure number baselines', [num(plain), num(tempo)], [70, 90])
  assertEq('key line sits clear above the number', num(plain) - 8 > y(plain, 'Key:') + 3, true)
  assertEq('tempo line sits clear above the number', num(tempo) - 8 > y(tempo, 'Tempo:') + 3, true)
  assertEq('key line sits clear below the title', y(plain, 'Key:') - 12 > y(plain, 'T') + 6, true)
  assertEq('tempo line sits clear below the key line', y(tempo, 'Tempo:') - 11 > y(tempo, 'Key:') + 3, true)
})

describe('2. Volta label is pushed right of the measure number', () => {
  const eight = Array.from({ length: 10 }, (_, k) => bar(k === 9 ? { _volta: 1 } : {}))
  let v = voltas(render(eight, '4/4', 1))[0]
  assertEq('line start, 2-digit number (10): label 4 + 6×2 + 4 right of the bracket', v.labelX! - v.x1, 20)

  v = voltas(render([bar({ _volta: 1 }), bar()], '4/4', 1))[0]
  assertEq('line start, 1-digit number: 4 + 6 + 4', v.labelX! - v.x1, 14)

  v = voltas(render([bar(), bar({ _volta: 1 })], '4/4', 2))[0]
  assertEq('mid-line measure draws no number: label stays at +4', v.labelX! - v.x1, 4)

  // A pickup is not counted, so the first line prints no number to avoid
  v = voltas(render([bar({ _pickup: true, _volta: 1 }), bar()], '4/4', 2))[0]
  assertEq('pickup first measure prints no number: label stays at +4', v.labelX! - v.x1, 4)

  // The second measure of a joined bracket draws no label at all
  const joined = voltas(render([bar({ _volta: 1 }), bar({ _volta: 1 })], '4/4', 1))
  assertEq('joined volta: only the first one has a label', joined.map(x => x.labelX !== null), [true, false])
})

describe('3. A slur continued on the next line starts clear of the measure number', () => {
  // 2 per line; the slur opens on the last note of measure 2 (line 1) and closes in measure 3 (line 2)
  const m1 = measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 4, slurStart: true })])
  const m2 = measure([note({ degree: 5 }), note({ degree: 6, slurStop: true }), note({ degree: 7 }), note({ degree: 1 })])
  const a = arcs(render([bar(), m1, m2, bar()], '4/4', 2))
  assertEq('two pieces: end of line 1, then line 2', a.map(x => x.y), [70, 150])
  assertEq('continued arc starts at startX + 22', a[1].x1, 42)
  assertEq('…and ends on the note', a[1].x2 > 42, true)

  // Stopping on the very first note of the next line must not draw a backwards arc
  const m2b = measure([note({ degree: 5, slurStop: true }), note({ degree: 6 }), note({ degree: 7 }), note({ degree: 1 })])
  const b = arcs(render([bar(), m1, m2b, bar()], '4/4', 2))
  assertEq('stop on the line\'s first note: every arc has a positive length', b.every(x => x.x2 > x.x1), true)
})

describe('4. Grace notes get their own room', () => {
  const g = (accidental: '' | '#' | 'b' = '') => ({ degree: 2, octave: 0, accidental })
  const withGrace = (extra: Partial<NoteObject> = {}, grace = g()) =>
    [measure([note({ graceNote: grace, ...extra }), note(), note(), note()])]
  const without = (extra: Partial<NoteObject> = {}) => [measure([note(extra), note(), note(), note()])]

  let svg = render(withGrace())
  assertEq('main digit shifts by the 14px of room (20 + 14 + 2)', mainNotes(svg)[0].x, 36)
  assertEq('the next note moves by the same amount', mainNotes(svg)[1].x, 76)
  assertEq('the bar is 14px wider', lastBarline(svg) - lastBarline(render(without())), 14)
  let gr = sized(svg, 11)[0]
  assertEq('the grace digit sits inside its room, right of the barline', gr.x >= 20 && gr.x + 6 < 36, true)

  svg = render(withGrace({}, g('#')))
  assertEq('a grace accidental adds 4 more', lastBarline(svg) - lastBarline(render(without())), 18)
  assertEq('main digit shifts by 18', mainNotes(svg)[0].x, 40)
  gr = sized(svg, 11)[0]
  const gAcc = sized(svg, 7)[0]
  assertEq('grace accidental and digit both inside the room', gAcc.x >= 20 && gr.x + 6 < 40 && gAcc.x < gr.x, true)

  // On the first note of the SECOND measure the grace must not cross into the previous bar
  const two = render([bar(), measure([note({ graceNote: g() }), note(), note(), note()])])
  const boundary = 20 + 160
  gr = sized(two, 11)[0]
  assertEq('grace of a bar\'s first note is right of the barline', gr.x >= boundary, true)

  // A rest or a tie draws no grace, so reserves nothing
  const restG = [measure([note({ rest: true, degree: 0, graceNote: g() }), note(), note(), note()])]
  const tieG = [measure([note({ tie: true, graceNote: g() }), note(), note(), note()])]
  assertEq('rest: no room reserved, none drawn', [lastBarline(render(restG)), sized(render(restG), 11).length], [180, 0])
  assertEq('tie: no room reserved, none drawn', [lastBarline(render(tieG)), sized(render(tieG), 11).length], [180, 0])

  // Everything that belongs to the note moves with the digit
  const loaded: Partial<NoteObject> = { dot: true, octave: 1, articulation: 'accent', chordNotes: [chord(5)] }
  const a = render(without(loaded))
  const b = render(withGrace(loaded))
  const shift = (x: number[], y: number[]) => x.map((v, i) => y[i] - v)
  // The accent moves its line down under the measure number, so heights are read from the digit
  const digitY = (svg: string) => mainNotes(svg)[0].y
  assertEq('duration dot', shift(circles(a, '1.5').filter(c => c.y === digitY(a) - 4).map(c => c.x), circles(b, '1.5').filter(c => c.y === digitY(b) - 4).map(c => c.x)), [14])
  assertEq('octave dot', shift(circles(a, '1.5').filter(c => c.y === digitY(a) - 18).map(c => c.x), circles(b, '1.5').filter(c => c.y === digitY(b) - 18).map(c => c.x)), [14])
  assertEq('articulation', shift(byText(a, '&gt;').map(t => t.x), byText(b, '&gt;').map(t => t.x)), [14])
  assertEq('chord row', shift(sized(a, 16).map(t => t.x), sized(b, 16).map(t => t.x)), [14])
  const half = render([measure([note({ type: 'half', graceNote: g() }), note({ type: 'half' })])])
  const halfNo = render([measure([note({ type: 'half' }), note({ type: 'half' })])])
  assertNear('extension dash', byText(half, '-')[0].x - byText(halfNo, '-')[0].x, 14)
  const slurred = render([measure([note({ graceNote: g(), slurStart: true }), note(), note({ slurStop: true }), note()])])
  assertEq('slur anchor (20 + 14 + 2)', arcs(slurred)[0].x1, 36)
})

describe('5. Accidentals keep clear of the barline', () => {
  const svg = render([measure([note({ accidental: '#' }), note(), note(), note()])])
  assertEq('accidental at +2', texts(svg).find(t => t.text === '#')!.x, 22)
  assertEq('digit at +10', mainNotes(svg)[0].x, 30)
  assertEq('the note is 8 wider (was 6)', lastBarline(svg) - 180, 8)

  // Chord rows: one column for every digit when anything in the stack has an accidental
  const mixed = render([measure([note({ degree: 5, chordNotes: [chord(3), chord(1, 0, '#')] }), note(), note(), note()])])
  assertEq('rows share one column', distinct(sized(mixed, 16).map(t => t.x)), [30])
  assertEq('…and so does the main digit', mainNotes(mixed)[0].x, 30)
  assertEq('chord accidental at +2 of the column', sized(mixed, 9).map(t => t.x), [22])

  const mainAcc = render([measure([note({ degree: 5, accidental: 'b', chordNotes: [chord(3), chord(1)] }), note(), note(), note()])])
  assertEq('accidental on the main note only: rows still in the digit column', distinct(sized(mainAcc, 16).map(t => t.x)), [30])

  const none = render([measure([note({ degree: 5, chordNotes: [chord(3), chord(1)] }), note(), note(), note()])])
  assertEq('no accidental anywhere: digits stay at +2', distinct(sized(none, 16).map(t => t.x)), [22])
  assertEq('…and the bar is not wider', lastBarline(none), 180)

  const flat = render([measure([note({ degree: 5, accidental: 'b' }), note(), note(), note()])])
  assertEq('b is placed like #', texts(flat).find(t => t.text === 'b')!.x, 22)
})

describe('6. Chord rows start below a low-octave dot', () => {
  const rowsOf = (octave: number, extra: Partial<NoteObject> = {}) =>
    render([measure([note({ octave, chordNotes: [chord(3)], ...extra }), note(), note(), note()])])
  assertEq('octave 0: first row still at baseline + 16', sized(rowsOf(0), 16)[0].y, 116)
  assertEq('octave -1: pushed down by 6 + 4', sized(rowsOf(-1), 16)[0].y, 126)
  assertEq('octave -2: pushed down by 12 + 4', sized(rowsOf(-2), 16)[0].y, 132)
  assertEq('octave +1 (dots above): rows unmoved', sized(rowsOf(1), 16)[0].y, 116)

  const svg = rowsOf(-1)
  const dot = circles(svg, '1.5').find(c => c.y > 100)!
  assertEq('the dot is clear of the digit\'s glyph top', dot.y + 1.5 < sized(svg, 16)[0].y - 12, true)

  // 16ths: dots start under the 2nd beam line, rows under the dot
  const sixteenth = render([measure([note({ type: '16th', octave: -2, chordNotes: [chord(3)] })])])
  const lowestDot = Math.max(...circles(sixteenth, '1.5').map(c => c.y))
  assertEq('16th: row clears the deepest dot', sized(sixteenth, 16)[0].y - 12 > lowestDot + 1.5, true)

  // The next line and the dynamic mirror it: extent 10 + 16 = 26
  const number5 = (svg2: string) => lineNumbers(svg2).find(t => t.text === '5')!.y
  const five = (first: MeasureArray) => [first, bar(), bar(), bar(), bar()]
  const plain5 = number5(render(five(bar())))
  const lowRow = measure([note({ octave: -1, chordNotes: [chord(3)] }), note(), note(), note()])
  assertEq('line 2 starts 26 lower', number5(render(five(lowRow))) - plain5, 26)
  const plainRow = measure([note({ chordNotes: [chord(3)] }), note(), note(), note()])
  assertEq('(octave 0 chord: 16)', number5(render(five(plainRow))) - plain5, 16)
  const dyn = render([measure([note({ octave: -1, chordNotes: [chord(3)] }), note(), note(), note()], { _dynamic: 'mf' })])
  assertEq('dynamic text moves with it (122 + 26)', byText(dyn, 'mf')[0].y, 148)

  // A tie draws no dots of its own, so nothing to avoid
  const tie = render([measure([note({ tie: true, octave: -1, chordNotes: [chord(3)] })])])
  assertEq('tie: rows keep their normal start', sized(tie, 16)[0].y, 116)
})

describe('7. A dotted whole note draws 5 extension marks', () => {
  const dashes = (n: Partial<NoteObject>) => byText(render([measure([note({ type: 'whole', ...n })])]), '-').length
  assertEq('whole: 3', dashes({}), 3)
  assertEq('dotted whole: 5 (6 beats)', dashes({ dot: true }), 5)
  const half = (n: Partial<NoteObject>) => byText(render([measure([note({ type: 'half', ...n }), note({ type: 'half' })])]), '-').length
  assertEq('half: 1 (+ the other half note\'s own mark)', half({}), 2)
  assertEq('dotted half: 2', half({ dot: true }) - 1, 2)

  // (a lone whole rest is a whole-measure rest and draws the meter's row of 0s instead, so give it company)
  const rest = render([measure([note({ type: 'whole', dot: true, rest: true, degree: 0 }), note()])], '12/8')
  assertEq('dotted whole rest: the 0 plus 5 more', byText(rest, '0').length, 6)

  // They stay inside the note's own width and evenly spaced
  const svg = render([measure([note({ type: 'whole', dot: true })])])
  const xs = byText(svg, '-').map(t => t.x)
  const steps = xs.slice(1).map((x, i) => x - xs[i])
  assertEq('evenly spaced', steps.every(s => Math.abs(s - steps[0]) < 0.01), true)
  assertEq('inside the note', xs[xs.length - 1] < lastBarline(svg), true)
})

describe('8. A tied chord shows dashes in every row', () => {
  const tied = render([measure([note({
    tie: true, degree: 5, accidental: '#', octave: -1,
    chordNotes: [chord(3, -1, 'b'), chord(1, 1, '#')],
  })])])
  assertEq('main + 2 rows all draw -', byText(tied, '-').length, 3)
  assertEq('no chord digit left', sized(tied, 16).every(t => t.text === '-'), true)
  assertEq('no accidental', texts(tied).filter(t => ['#', 'b'].includes(t.text)).length, 0)
  assertEq('no octave dots', circles(tied, '1.5').length, 0)
  assertEq('rows at +16 and +32', sized(tied, 16).map(t => t.y), [116, 132])
  assertEq('rows in the plain column', distinct(sized(tied, 16).map(t => t.x)), [22])
})

describe('9. A rest never draws chord rows', () => {
  const stale = measure([note({ rest: true, degree: 0, chordNotes: [chord(3), chord(5)] }), note(), note(), note()])
  const svg = render([stale, bar(), bar(), bar(), bar()])
  assertEq('no chord row text', sized(svg, 16).length, 0)
  assertEq('line 2 is not pushed down (baseline 180)', lineNumbers(svg).find(t => t.text === '5')!.y, 150)
})

describe('10. Slurs: only ones that close are drawn', () => {
  const open = measure([note({ slurStart: true }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 4 })])
  assertEq('a start with no end draws nothing, however many lines follow',
    arcs(render([open, bar(), bar(), bar(), bar()], '4/4', 2)).length, 0)

  const edited = measure([note({ slurStart: true }), note({ degree: 2 }), note({ degree: 0, rest: true, slurStop: true }), note({ degree: 4 })])
  assertEq('a stop edited into a rest: no arc', arcs(render([edited, bar(), bar(), bar()], '4/4', 2)).length, 0)

  const pair = measure([note({ slurStart: true }), note({ degree: 2 }), note({ degree: 3, slurStop: true }), note({ degree: 4 })])
  const unclosedThenPair = arcs(render([open, pair], '4/4', 0))
  assertEq('an unclosed start does not steal the next slur', unclosedThenPair.map(a => a.x1), [20 + 160 + 2])

  // Line wraps inside a multi-rest block carry the slur like any other wrap
  const stopLate = measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3, slurStop: true }), note({ degree: 4 })])
  const throughRests = arcs(render([measure([note({ slurStart: true }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 4 })]), { _multiRest: 3 }, stopLate], '4/4', 1))
  assertEq('three pieces, one per line', throughRests.map(a => a.y), [70, 150, 230])
  assertEq('line 1 from right of its measure number, later pieces from startX + 22', throughRests.map(a => a.x1), [30, 42, 42])

  // Same score, wrapped by width instead of by count
  const wide = measure([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3, slurStop: true }), note({ degree: 4 }), note({ degree: 5 }), note({ degree: 6 })])
  // (300 wide: the 240px first measure leaves no room for the 120px block, which leaves none for `wide`)
  const auto = arcs(render([measure([note({ slurStart: true }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 4 }), note({ degree: 5 }), note({ degree: 6 })]), { _multiRest: 3 }, wide], '4/4', 0, 300))
  assertEq('auto layout carries it through the block too', auto.map(a => a.y), [70, 150, 230])
})

describe('11. Tuplet bracket follows the real group length', () => {
  const brackets = (svg: string) => (svg.match(/class="jn-tuplet"/g) || []).length
  const bracketXs = (svg: string) => {
    const g = /<g class="jn-tuplet">\n<line x1="([\d.]+)"[^>]*\/>\n<line x1="[\d.]+" y1="[\d.]+" x2="([\d.]+)"/.exec(svg)
    return g ? [parseFloat(g[1]), parseFloat(g[2])] : []
  }
  // quarter + eighth under a 3: two notes close the group
  const qe = [measure([
    note({ type: 'quarter', tuplet: 3, tupletLen: 2 }), note({ type: 'eighth', tuplet: 3 }),
    note({ degree: 3 }), note({ degree: 4 }),
  ])]
  let svg = render(qe)
  assertEq('quarter + eighth triplet: one bracket', brackets(svg), 1)
  assertEq('its digit is the tuplet number', texts(svg).some(t => t.attrs.includes('font-style="italic"') && t.text === '3' && t.y === 75.5), true)
  assertNear('it spans exactly the two notes (its left end right of the line\'s measure number)', bracketXs(svg), [30, 20 + 40 * (2 / 3) + 30 * (2 / 3) - 2], 0.5)

  // a plain triplet still waits for 3 notes; two notes then a normal one is no bracket
  const three = [measure([note({ type: 'eighth', tuplet: 3 }), note({ type: 'eighth', tuplet: 3 }), note({ type: 'eighth', tuplet: 3 }), note()])]
  assertEq('plain eighth triplet: one bracket', brackets(render(three)), 1)
  const short = [measure([note({ type: 'eighth', tuplet: 3 }), note({ type: 'eighth', tuplet: 3 }), note(), note()])]
  assertEq('group cut short by a normal note: none', brackets(render(short)), 0)
  const cutByBar = [measure([note(), note(), note({ type: 'eighth', tuplet: 3 }), note({ type: 'eighth', tuplet: 3 })]), bar()]
  assertEq('group cut short by the barline: none', brackets(render(cutByBar)), 0)

  // two groups back to back
  const twoGroups = [measure([
    note({ type: 'quarter', tuplet: 3, tupletLen: 2 }), note({ type: 'eighth', tuplet: 3 }),
    note({ type: 'quarter', tuplet: 3, tupletLen: 2 }), note({ type: 'eighth', tuplet: 3 }),
  ])]
  svg = render(twoGroups)
  assertEq('two groups: two brackets', brackets(svg), 2)
})

describe('12. Unpitched notes are drawn X', () => {
  const svg = render([measure([note({ degree: 0, octave: -2 }), note({ degree: 0, rest: true }), note({ degree: 0, tie: true }), note({ degree: 5 })])])
  assertEq('X for the unpitched hit', mainNotes(svg).map(t => t.text), ['X', '0', '-', '5'])
  assertEq('no octave dots for it', circles(svg, '1.5').length, 0)
  const high = render([measure([note({ degree: 0, octave: 2 })])])
  assertEq('…whichever way the octave points', circles(high, '1.5').length, 0)
})

describe('13. Whole-measure rest symbols follow the meter', () => {
  const zeros = (svg: string) => byText(svg, '0')
  const underlines = (svg: string, level: number) =>
    [...svg.matchAll(new RegExp(`<line x1="[\\d.]+" y1="${100 + 4 * level}" x2="[\\d.]+" y2="${100 + 4 * level}"`, 'g'))].length
  const dots = (svg: string) => circles(svg, '1.5').filter(c => c.y === 96).length
  const rows: Array<[string, number, number, number[]]> = [
    // meter, zeros, duration dots, underlines at level 1/2/3
    ['4/4', 4, 0, [0, 0, 0]],
    ['3/4', 3, 0, [0, 0, 0]],
    ['2/2', 4, 0, [0, 0, 0]],
    ['3/2', 6, 0, [0, 0, 0]],
    ['4/1', 16, 0, [0, 0, 0]],
    ['6/8', 2, 2, [0, 0, 0]],
    ['9/8', 3, 3, [0, 0, 0]],
    ['12/8', 4, 4, [0, 0, 0]],
    ['3/8', 1, 1, [0, 0, 0]],
    ['5/8', 5, 0, [5, 0, 0]],
    ['3+2/8', 5, 0, [5, 0, 0]],
    ['7/8', 7, 0, [7, 0, 0]],
    ['3/16', 3, 0, [3, 3, 0]],
    ['3/32', 3, 0, [3, 3, 3]],
  ]
  for (const [meter, z, d, u] of rows) {
    const svg = render([wholeRest()], meter)
    assertEq(`${meter}: ${z} zeros, ${d} dots, underlines ${u.join('/')}`, [zeros(svg).length, dots(svg), [1, 2, 3].map(l => underlines(svg, l))], [z, d, u])
  }

  // evenly spread over the measure, inside the rest group
  const six = render([wholeRest()], '6/8')
  assertNear('6/8: two zeros half a bar apart', zeros(six).map(t => t.x), [22, 102])
  const group = /<g class="jn-rest-group"[^>]*>([\s\S]*?)<\/g>/.exec(six)![1]
  assertEq('…all inside the jn-rest-group', (group.match(/>0<\/text>/g) || []).length, 2)
  assertEq('…and their dots too', (group.match(/r="1.5"/g) || []).length, 2)

  // a mid-piece @6/8 changes what the rest looks like from there on
  const mid = render([bar(), wholeRest({ _timeSig: '6/8' })])
  assertEq('@6/8 on a rest measure: two dotted zeros', [zeros(mid).length, dots(mid)], [2, 2])
  // the bar numbers don't change by meter
  assertEq('beats in the header read with the shared meter parser', zeros(render([wholeRest()], '3+2/8')).length, 5)
})

describe('14. A pickup measure is not counted', () => {
  const nums = (ms: Measure[]) => lineNumbers(render(ms, '4/4', 4, 1240)).map(t => t.text)
  const eight = (first: Meta) => [bar(first), ...Array.from({ length: 7 }, () => bar())]
  assertEq('without a pickup: 1 and 5', nums(eight({})), ['1', '5'])
  assertEq('with a pickup: no number on line 1, 4 on line 2', nums(eight({ _pickup: true })), ['4'])
  assertEq('number 0 is never printed', nums(eight({ _pickup: true })).includes('0'), false)
  // data-m is a different index space and must not move
  assertEq('data-m unaffected', distinct(dataMs(render(eight({ _pickup: true })))), [0, 1, 2, 3, 4, 5, 6, 7])
})

describe('15. A hairpin pushes the next line down', () => {
  const five = (first: MeasureArray) => [first, bar(), bar(), bar(), bar()]
  const num5 = (ms: Measure[]) => lineNumbers(render(ms)).find(t => t.text === '5')!.y
  assertEq('no hairpin: line 2 at 150', num5(five(bar())), 150)
  assertEq('cresc on line 1: 8 lower', num5(five(bar({ _wedge: 'cresc' }))), 158)
  assertEq('dim on line 1: 8 lower', num5(five(bar({ _wedge: 'dim' }))), 158)
  const stack = measure([note({ chordNotes: [chord(3), chord(5)] }), note(), note(), note()])
  assertEq('chords alone: 32 lower (unchanged)', num5(five(stack)), 182)
  stack._wedge = 'cresc'
  assertEq('chords under the same hairpin: 32 + 8', num5(five(stack)), 190)
  // not the whole line: only the measure carrying a hairpin needs the room
  const chordsElsewhere = [bar({ _wedge: 'cresc' }), measure([note({ chordNotes: [chord(3), chord(5)] }), note(), note(), note()]), bar(), bar(), bar()]
  assertEq('hairpin and chords in different measures: the deeper one wins', num5(chordsElsewhere), 182)

  // The next line's volta bracket no longer touches it
  const ms = [bar({ _wedge: 'cresc' }), bar(), bar(), bar(), bar({ _volta: 1 })]
  const svg = render(ms)
  const hairpinBottom = Math.max(...[...svg.matchAll(/<line x1="[\d.]+" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)"[^>]*opacity="0.7"/g)].flatMap(m => [parseFloat(m[1]), parseFloat(m[2])]))
  assertEq('hairpin bottom (baseline + 35)', hairpinBottom, 135)
  assertEq('volta line is at least 8 clear below it', voltas(svg)[0].y - hairpinBottom >= 8, true)

  // totalHeight rules are untouched
  const height = (svg2: string) => parseInt(/height="(\d+)"/.exec(svg2)![1])
  assertEq('a one-line score with a hairpin keeps baseline + 40', height(render([bar({ _wedge: 'cresc' })])), 140)
})

describe('16. A multi-rest block with no length does not crash', () => {
  const base = [bar(), bar()]
  const expected = render(base)
  for (const [label, block] of [
    ['_multiRest: 0', { _multiRest: 0 }],
    ['_multiRest: -3', { _multiRest: -3 }],
    ['_multiRest: NaN', { _multiRest: NaN }],
    ['no _multiRest at all', {}],
  ] as Array<[string, unknown]>) {
    let out = ''
    let threw = ''
    try { out = render([base[0], block as Measure, base[1]]) } catch (e) { threw = (e as Error).message }
    assertEq(`${label}: no throw`, threw, '')
    assertEq(`${label}: draws and takes nothing`, out, expected)
  }
  let threw = ''
  try { render([bar(), null as unknown as Measure, bar()]) } catch (e) { threw = (e as Error).message }
  assertEq('null entry: no throw', threw, '')

  // Zero-length blocks are not items: 4 per line is still 4 per line
  const six = [bar(), { _multiRest: 0 } as Measure, bar(), bar(), bar(), bar()]
  assertEq('line planning is unchanged', render(six, '4/4', 4, 1240), render(six.filter((_, i) => i !== 1), '4/4', 4, 1240))
  assertEq('…and the closing barline is on the last real measure', render([bar(), { _multiRest: 0 } as Measure], '4/4'), render([bar()]))

  // data-m stays in lockstep with the editor's index map
  const lock = [bar(), { _multiRest: 0 } as Measure, bar()]
  assertEq('data-m matches computeOrigIdxMap', distinct(dataMs(render(lock))), [...computeOrigIdxMap(lock).values()])
  // …and a real block still counts N
  const real = [bar(), { _multiRest: 3 } as Measure, bar()]
  assertEq('a real [3] block still advances data-m by 3', distinct(dataMs(render(real))), [0, 4])
  assertEq('…in step with computeOrigIdxMap', distinct(dataMs(render(real))), [...computeOrigIdxMap(real).values()])
})

describe('17. Articulations clear every octave dot', () => {
  // Above the digit: the line itself may move down under the measure number
  const accentRise = (octave: number) => {
    const svg = render([measure([note({ octave, articulation: 'accent' })])])
    return mainNotes(svg)[0].y - byText(svg, '&gt;')[0].y
  }
  assertEq('octave 0..4', [0, 1, 2, 3, 4].map(accentRise), [20, 26, 32, 38, 44])
  for (const o of [3, 4]) {
    const svg = render([measure([note({ octave: o, articulation: 'accent' })])])
    const topDot = Math.min(...circles(svg, '1.5').map(c => c.y))
    assertEq(`octave ${o}: the mark sits above the topmost dot`, byText(svg, '&gt;')[0].y < topDot - 1.5, true)
  }
  const fermata = render([measure([note({ octave: 3, articulation: 'fermata' })])])
  const arc = /<path d="M [\d.]+,([\d.]+) Q/.exec(fermata)
  assertEq('fermata follows the same rule', arc && parseFloat(arc[1]) < Math.min(...circles(fermata, '1.5').map(c => c.y)) - 1.5, true)
})

describe('18. A tie shorter than one beat is the digit again under a tie arc', () => {
  const q = (d: number, p: Partial<NoteObject> = {}) => note({ degree: d, ...p })
  const e = (d: number, p: Partial<NoteObject> = {}) => q(d, { type: 'eighth', ...p })
  // The tie arc is its own path (class jn-tie) so it never counts as a slur
  const tieArcs = (svg: string) =>
    [...svg.matchAll(/<path class="jn-tie" d="M ([\d.-]+),([\d.-]+) Q ([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)"/g)]
      .map(m => ({ x1: parseFloat(m[1]), y: parseFloat(m[2]), x2: parseFloat(m[5]) }))
  const underlines = (svg: string) => [...svg.matchAll(/<line x1="([\d.]+)" y1="104" x2="([\d.]+)" y2="104"/g)].length

  // 3 quarters + a half-beat 5 | the 5 carried on for half a beat, then 2 quarters and a half
  const across = [measure([q(1), q(2), q(3), e(5)]), measure([e(5, { tie: true }), q(2), q(3), q(4)])]
  const svg = render(across)
  assertEq('across a barline: the continuation is the digit, not a dash', mainNotes(svg).map(t => t.text), ['1', '2', '3', '5', '5', '2', '3', '4'])
  assertEq('…no "-" anywhere', byText(svg, '-').length, 0)
  const [from, to] = [mainNotes(svg)[3], mainNotes(svg)[4]]
  const arc = tieArcs(svg)
  assertEq('…one tie arc, no slur', [arc.length, arcs(svg).length], [1, 0])
  assertEq('…from the first 5 to the second (over the barline)', arc[0].x1 > from.x && arc[0].x1 < to.x && arc[0].x2 > to.x && arc[0].x2 < to.x + 12, true)
  assertEq('…the digit carries its own 减时线 (one underline each; the other eighth has none)', underlines(svg), 2)
  assertEq('…data-m / data-n are the same a dash would have had', mainNotes(svg).slice(3, 5).map(t => /data-m="(\d+)" data-n="(\d+)"/.exec(t.attrs)!.slice(1).join(':')), ['0:3', '1:0'])

  // within one bar, beamed with the note it continues
  const within = render([measure([e(5), e(5, { tie: true }), q(2), q(3), q(4)])])
  assertEq('within a bar: digit again, one arc', [mainNotes(within).map(t => t.text).join(''), tieArcs(within).length, byText(within, '-').length], ['55234', 1, 0])
  const beams = [...within.matchAll(/<line x1="([\d.]+)" y1="104" x2="([\d.]+)" y2="104"/g)].map(m => [parseFloat(m[1]), parseFloat(m[2])])
  assertEq('…the two eighths are beamed together (their underlines meet)', [beams.length, beams[0][1] === beams[1][0]], [2, true])

  // across a line break: closed at the line end, resumed right of the measure number
  const wrapped = tieArcs(render(across, '4/4', 1))
  assertEq('across a line break: two pieces, one per line', wrapped.map(a => a.y), [76, 156])
  assertEq('…the second stays right of the barline, at least 8px long, and covers the digit it ends on',
    [wrapped[1].x1 > 20, wrapped[1].x2 - wrapped[1].x1 >= 8, wrapped[1].x2 > mainNotes(render(across, '4/4', 1))[4].x + 5], [true, true, true])
  assertEq('…the first runs to the line end', wrapped[0].x2 > wrapped[0].x1, true)

  // dotted and tuplet continuations
  const dotted = render([measure([q(1), q(2), q(3), q(5)]), measure([q(5, { type: 'eighth', dot: true, tie: true }), e(2), q(3), q(4)])])
  assertEq('dotted continuation: digit, its duration dot, one underline, one arc', [byText(dotted, '5').length, circles(dotted, '1.5').length, tieArcs(dotted).length, byText(dotted, '-').length], [2, 1, 1, 0])
  const trip = render([measure([q(1), q(2), q(5, { tuplet: 3 }), q(3, { tuplet: 3 }), q(5, { tuplet: 3 })]), measure([q(5, { tuplet: 3, tie: true }), q(2), q(3)])])
  assertEq('tuplet continuation: digit again with an arc', [byText(trip, '5').length, tieArcs(trip).length, byText(trip, '-').length], [3, 1, 0])

  // octave dots belong to the digit again; accidentals and grace notes are not repeated
  const high = render([measure([e(5, { octave: 1, accidental: '#' }), e(5, { octave: 1, accidental: '#', tie: true })])])
  assertEq('octave dot on both digits, the sharp only on the first', [circles(high, '1.5').length, texts(high).filter(t => t.text === '#').length], [2, 1])

  // one beat or longer keeps the dash, and draws no arc
  const qtie = render([measure([q(5), q(5, { tie: true })])])
  assertEq('a one-beat tie is still "-"', [mainNotes(qtie).map(t => t.text).join(''), tieArcs(qtie).length], ['5-', 0])
  const htie = render([measure([q(5, { type: 'half' }), q(5, { type: 'half', tie: true })])])
  assertEq('a half-note tie is still one "-" on top of the half\'s own', [byText(htie, '-').length, tieArcs(htie).length], [3, 0])
  const dhtie = render([measure([q(5, { type: 'half' }), q(5, { type: 'half', dot: true, tie: true })])])
  assertEq('a dotted-half tie draws its two dashes', [byText(dhtie, '-').length, tieArcs(dhtie).length], [4, 0])

  // a tie with nothing to continue keeps its dash
  const orphan = render([measure([q(0, { rest: true }), e(5, { tie: true }), q(1)])])
  assertEq('a short tie after a rest stays a dash', [byText(orphan, '-').length, tieArcs(orphan).length], [1, 0])

  // slurs next to ties draw as before
  const both = render([measure([q(1, { slurStart: true }), e(5), e(5, { tie: true, slurStop: true }), q(2), q(3)])])
  assertEq('a slur over a tie: one slur arc and one tie arc', [arcs(both).length, tieArcs(both).length], [1, 1])
  const chain = render([measure([q(1, { slurStart: true }), q(2, { slurStop: true, slurStart: true }), q(3, { slurStop: true }), q(4)])])
  assertEq('a note that ends one slur and starts the next draws both, no tie arc', [arcs(chain).length, tieArcs(chain).length], [2, 0])

  // a tied chord draws every row as a digit
  const chordTie = render([measure([e(5, { chordNotes: [chord(3)] }), e(5, { tie: true, chordNotes: [chord(3)] })])])
  assertEq('a short tied chord redraws every voice', [byText(chordTie, '5').length, byText(chordTie, '3').length, byText(chordTie, '-').length], [2, 2, 0])

  // a 16th continuation: the digit with two underlines
  const six = render([measure([q(1), q(2), q(3), e(4), q(5, { type: '16th' }), q(5, { type: '16th', tie: true })])])
  assertEq('16th continuation: digit again, one arc, no dash', [byText(six, '5').length, tieArcs(six).length, byText(six, '-').length], [2, 1, 0])

  // 5 - | 5/: the arc leaves the 5, runs over the dash, and lands on the redrawn 5
  const overDash = render([measure([q(1), q(2), q(5, { type: 'half' })]), measure([q(5, { tie: true }), e(5, { tie: true }), e(2), q(3), q(4)])])
  const od = mainNotes(overDash)
  const odArc = tieArcs(overDash)
  assertEq('a short tie after a one-beat dash: 1 2 5 | - 5 2 3 4, one arc', [od.map(t => t.text).join(''), odArc.length], ['125-5234', 1])
  assertEq('…from the 5 before the dash, not from the dash', odArc[0].x1 > od[2].x && odArc[0].x1 < od[3].x && odArc[0].x2 > od[4].x, true)

  // the note before was edited to another pitch: the continuation still sounds that pitch, so no 5 under an arc
  const edited = render([measure([q(1), q(2), q(3), e(3)]), measure([e(5, { tie: true }), q(2), q(3), q(4)])])
  assertEq('a continuation whose note before has another pitch stays a dash', [byText(edited, '-').length, tieArcs(edited).length], [1, 0])
})

// ── A tuplet at a line start (score-fidelity-followups 02) ────────────────
// The bracket's two ends, where its line is broken for the digit, and the digit's x
const tuplets = (svg: string) => [...svg.matchAll(/<g class="jn-tuplet">([\s\S]*?)<\/g>/g)].map(([, g]) => {
  const [l, r] = [...g.matchAll(/<line x1="([\d.-]+)" y1="[\d.-]+" x2="([\d.-]+)"/g)].map(m => [parseFloat(m[1]), parseFloat(m[2])])
  return { x1: l[0], gap: [l[1], r[0]], x2: r[1], digit: texts(g)[0].x }
})

describe('a tuplet bracket at a line start clears the measure number', () => {
  const triplets = (meta: Meta = {}) => measure([0, 1, 2].map(() => note({ degree: 5, type: 'eighth', tuplet: 3 })).concat([note(), note(), note()]), meta)
  // a triplet of eighths is 60 wide; 340 wide fits one bar per line (no stretching)
  const narrow = (ms: Measure[]) => tuplets(render(ms, '4/4', 0, 340))[0]
  const one = narrow([bar(), triplets()])
  assertEq('beside a one-digit number: starts right of it, ends where it did', [one.x1, one.x2], [30, 78])
  assertEq('…the 3 centred on what is left, the line broken around it', [one.digit, one.gap], [54, [48, 60]])
  const ten = narrow([...Array.from({ length: 9 }, () => bar()), triplets()])
  assertEq('beside a two-digit number', [ten.x1, ten.x2, ten.digit], [36, 78, 57])
  const mid = tuplets(render([bar(), triplets()]))[0]
  assertEq('mid-line: unchanged', [mid.x1, mid.x2, mid.digit], [182, 238, 210])
  const later = narrow([measure([note(), ...triplets()])])
  assertEq('at a line start but not the first note: unchanged', [later.x1, later.x2], [62, 118])
  const key = narrow([bar(), triplets({ _key: 'D' })])
  assertEq('behind a 1=D label: unchanged', key.x1, 54)
  const pickup = tuplets(render([triplets({ _pickup: true }), bar()]))[0]
  assertEq('a pickup prints no number: unchanged', pickup.x1, 22)

  // 32nds beside a three-digit number: 48 - 42 leaves no room for lines around the digit
  const tiny = (n: number) => render([{ _multiRest: 98 }, bar(), measure([...Array.from({ length: n }, () => note({ degree: 5, type: '32nd', tuplet: 3, tupletLen: n })), note()])], '4/4', 0, 300)
  for (const n of [3, 2, 1]) {
    const g = tiny(n).match(/<g class="jn-tuplet">([\s\S]*?)<\/g>/)![1]
    assertEq(`${n} 32nds at bar 100: the 3 alone, right of the number, no line drawn backwards`,
      [/<line/.test(g), texts(g).map(t => t.text), texts(g)[0].x - 3 >= 20 + 18], [false, ['3'], true])
  }
})

describe('an arc clears the measure number and the volta label', () => {
  const pair = (type: NoteObject['type'], meta: Meta = {}) =>
    measure([note({ type, slurStart: true }), note({ type, slurStop: true }), note(), note()], meta)
  // One bar per line, not stretched; `n` bars go before
  const at = (n: number, ...ms: Measure[]) => render([...(n > 1 ? [{ _multiRest: n - 1 }] : []), bar(), ...ms], '4/4', 0, 240)
  const last = <X,>(xs: X[]) => xs[xs.length - 1]
  const span = (svg: string) => { const a = last(arcs(svg)); return [a.x1, a.x2] }
  const tieSpan = (svg: string) => last([...svg.matchAll(/class="jn-tie" d="M ([\d.-]+),[\d.-]+ Q [\d.-]+,[\d.-]+ ([\d.-]+),/g)]).slice(1).map(parseFloat)

  assertEq('a slur from the first note starts right of the number, ends where it did', span(at(1, pair('quarter'))), [30, 74])
  assertEq('…of two digits', span(at(9, pair('quarter'))), [36, 74])
  assertEq('…and right of a volta label beside it', span(at(1, pair('quarter', { _volta: 1 }))), [44, 74])
  assertEq('the same on a volta that starts mid-line', span(render([bar(), pair('quarter', { _volta: 1 })])), [194, 234])
  assertEq('mid-line without a label: from the note', span(render([bar(), pair('quarter')])), [182, 234])
  assertEq('two 16ths under number and label: still 8 long, never backwards', span(at(99, pair('16th', { _volta: 1 }))), [56, 64])
  assertEq('a pickup prints no number: from the note', arcs(render([pair('quarter', { _pickup: true }), bar()]))[0].x1, 22)

  // continued from the line above
  const open = measure([note(), note(), note(), note({ slurStart: true })])
  const close = (k: number, meta: Meta = {}) => measure([0, 1, 2, 3].map(j => note({ slurStop: j === k })), meta)
  assertEq('closing on the first note, beside a two-digit number', span(at(8, open, close(0))), [36, 44])
  assertEq('closing further on, past a volta label', span(at(8, open, close(1, { _volta: 1 }))), [50, 74])
  assertEq('without a label: from startX + 22, as before', span(at(8, open, close(1))), [42, 74])

  // a tie arc is as high as the number only when it is lifted over a second octave dot
  const tied = (octave: number) => measure([note({ octave }), note({ octave, type: 'eighth', tie: true }), note({ type: 'eighth' }), note()], { _volta: 1 })
  assertEq('a tie arc over two dots clears number and label', tieSpan(at(9, tied(2))), [50, 65])
  assertEq('a plain tie arc passes under them: unchanged', tieSpan(at(9, tied(0))), [30, 65])
})

// ── Segno / Coda signs (direction-placement 01) ───────────────────────────
interface Box { x1: number; y1: number; x2: number; y2: number; what: string }

const boxOf = (what: string, xs: number[], ys: number[]): Box =>
  ({ x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys), what })
const attr = (el: string, name: string) => parseFloat(el.match(new RegExp(` ${name}="([\\d.-]+)"`))?.[1] ?? 'NaN')

// The space every shape and every glyph in a piece of markup takes (glyphs estimated from the
// font size; a quadratic curve reaches halfway to its control point)
function boxes(markup: string): Box[] {
  const out: Box[] = []
  for (const [el, a, text] of markup.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)) {
    // (SVG prints a run of spaces as one)
    const size = attr(el, 'font-size'), w = size * 0.6 * text.replace(/\s+/g, ' ').length, y = attr(el, 'y')
    const x = attr(el, 'x') - (a.includes('text-anchor="end"') ? w : a.includes('text-anchor="middle"') ? w / 2 : 0)
    out.push(boxOf(`text ${text}`, [x, x + w], [y - size * 0.72, y]))
  }
  for (const [el] of markup.matchAll(/<line [^>]*>/g))
    out.push(boxOf('line', [attr(el, 'x1'), attr(el, 'x2')], [attr(el, 'y1'), attr(el, 'y2')]))
  for (const [el] of markup.matchAll(/<circle [^>]*>/g)) {
    const cx = attr(el, 'cx'), cy = attr(el, 'cy'), r = attr(el, 'r')
    out.push(boxOf('circle', [cx - r, cx + r], [cy - r, cy + r]))
  }
  for (const [, d] of markup.matchAll(/<path [^>]*\bd="([^"]+)"/g)) {
    const pts = [...d.matchAll(/([\d.-]+),([\d.-]+)/g)].map(m => [parseFloat(m[1]), parseFloat(m[2])])
    if (/ Q /.test(d)) pts[1] = [pts[1][0], (pts[0][1] + pts[1][1]) / 2]
    out.push(boxOf('path', pts.map(p => p[0]), pts.map(p => p[1])))
  }
  return out
}

const SIGN = /<g class="jn-sign (jn-segno|jn-coda)">([\s\S]*?)<\/g>/g
const signs = (svg: string) => [...svg.matchAll(SIGN)].map(([, kind, inner]) => {
  const b = boxes(inner)
  return { kind, inner, box: boxOf(kind, b.flatMap(v => [v.x1, v.x2]), b.flatMap(v => [v.y1, v.y2])) }
})
// What the sign of a one-sign score runs into
function touching(svg: string): string[] {
  const [s] = signs(svg)
  if (!s) return ['no sign']
  return boxes(svg.replace(SIGN, ''))
    .filter(b => b.x1 < s.box.x2 && b.x2 > s.box.x1 && b.y1 < s.box.y2 && b.y2 > s.box.y1)
    .map(b => `${b.what} at ${b.x1},${b.y1}`)
}
const signBox = (svg: string) => signs(svg)[0]?.box ?? boxOf('none', [NaN], [NaN])
const fromText = (text: string, width = 800, mpl = 0, tempo = '') => {
  const p = parseFromText(text, 'C', '4/4', tempo, 'T')
  return renderJianpuSVG(p.measures, p.keyStr, p.timeStr, 'T', width, tempo, false, mpl)
}
const noGlyph = (svg: string) => !/[𝄋𝄌]/u.test(svg)

describe('Segno / Coda are drawn as signs at the start of their bar', () => {
  for (const [kind, label] of [['coda', 'Coda'], ['segno', 'Segno']]) {
    const svg = render([bar(), bar({ _directions: [label] }), bar()])
    const s = signs(svg)
    const b = signBox(svg)
    // bar 2 starts at x = 20 + 8 lead-less quarters of 40
    const start = 20 + 160
    assertEq(`${label}: one sign, of shapes only, with no data-m`, [s.map(v => v.kind), /<text|data-/.test(s[0]?.inner ?? '')], [[`jn-${kind}`], false])
    assertNear(`${label}: left edge 2px into its bar`, b.x1, start + 2, 1)
    assertEq(`${label}: 14–16px tall, resting at the direction text's height`, [b.y2 - b.y1 >= 14, b.y2 - b.y1 <= 16, b.y2 <= 80, b.y2 > 78], [true, true, true, true])
    assertEq(`${label}: no word, no glyph, nothing touched`, [byText(svg, label).length, noGlyph(svg), touching(svg)], [0, true, []])
    assertEq(`${label}: in the score colour, dark too`, renderJianpuSVG([bar({ _directions: [label] })], 'C', '4/4', 'T', 800, '', true).match(SIGN)?.[0].includes('#FFFFFF'), true)
  }

  // from typed tags and from MusicXML <segno/> <coda/>
  const typed = fromText('1 2 3 4 ||&segno | 5 5 5 5 ||&coda | 6 6 6 6 ||')
  assertEq('typed ||&segno / ||&coda', signs(typed).map(v => v.kind), ['jn-segno', 'jn-coda'])
  const xml = readFileSync(new URL('../tests/fidelity_b_ds_al_coda.xml', import.meta.url), 'utf8')
  const doc = new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document
  const fid = render(parseXMLToNoteObjects(doc), '4/4', 4)
  assertEq('MusicXML <segno/> and <coda/>', signs(fid).map(v => v.kind), ['jn-segno', 'jn-coda'])
  assertEq('…the other directions keep their words', [byText(fid, 'To Coda').length, byText(fid, 'D.S. al Coda').length, byText(fid, 'Segno').length + byText(fid, 'Coda').length], [1, 1, 0])

  // the leaving marks and unknown text are where they always were
  for (const d of ['D.C.', 'D.S. al Coda', 'Fine', 'To Coda', 'rit.']) {
    const t = byText(render([bar({ _directions: [d] }), bar()]), d)[0]
    assertEq(`${d}: still right-aligned at the end of its bar`, [t?.x, t?.y, t?.attrs.includes('text-anchor="end"'), signs(render([bar({ _directions: [d] })])).length], [176, 80, true, 0])
  }

  // printed labels holding a music glyph read as words
  for (const [raw, shown] of [['D.S. al 𝄌', 'D.S. al Coda'], ['To 𝄌', 'To Coda'], ['D.S. al Coda 𝄌', 'D.S. al Coda'], ['dal 𝄋 al Fine', 'dal Segno al Fine'],
    ['𝄌 To Coda', 'To Coda'], ['To 𝄌 Coda', 'To Coda'], ['D.S. 𝄋 al Coda', 'D.S. Segno al Coda']]) {
    const svg = render([bar({ _directions: [raw] })])
    assertEq(`${raw} is printed as ${shown}`, [byText(svg, shown).length, noGlyph(svg)], [1, true])
  }

  const rest = render([bar(), wholeRest({ _directions: ['Coda'] }), bar()])
  assertNear('a whole-rest bar draws its sign at its start', signBox(rest).x1, 182, 1)
  assertEq('…outside the rest group, touching nothing', [/jn-rest-group"[^>]*>(?:(?!<\/g>)[\s\S])*jn-sign/.test(rest), touching(rest)], [false, []])
})

describe('a Segno / Coda sign touches nothing the bar draws', () => {
  const triplet = (p: Partial<NoteObject> = {}) => note({ degree: 5, type: 'eighth', tuplet: 3, ...p })
  const mark = (first: NoteObject[], meta: Meta = {}) =>
    render([bar(), measure([...first, note({ degree: 2 }), note({ degree: 3 })], { _directions: ['Segno'], ...meta }), bar()])
  const start = 182
  const cases: [string, NoteObject[], Meta][] = [
    ['one high dot', [note({ octave: 1 })], {}],
    ["5'' (two high dots)", [note({ degree: 5, octave: 2 })], {}],
    ['three high dots', [note({ octave: 3 })], {}],
    ['a grace note two octaves up', [note({ graceNote: { degree: 5, octave: 2, accidental: '#' } })], {}],
    ['an accent over a high note', [note({ octave: 1, articulation: 'accent' })], {}],
    ['a fermata', [note({ articulation: 'fermata' })], {}],
    ['a triplet on beat 1', [triplet(), triplet(), triplet()], {}],
    ['a slur from the first note', [note({ slurStart: true }), note({ slurStop: true })], {}],
    ['1=D', [note()], { _key: 'D' }],
    ['@3/4', [note()], { _timeSig: '3/4' }],
    ['a repeat start', [note()], { _repeatStart: true }],
    ['a volta label', [note()], { _volta: 2 }],
    ['a volta over two high dots', [note({ octave: 2 })], { _volta: 1 }],
  ]
  for (const [name, notes, meta] of cases) {
    const svg = mark(notes, meta)
    const b = signBox(svg)
    assertEq(`${name}: clear, and never above the volta line`, [touching(svg), !meta._volta || b.y1 > 100 - 44], [[], true])
  }
  assertNear('nothing in the way: at the bar start', signBox(mark([note()])).x1, start, 1)
  assertNear("5'': still at the bar start, lifted", signBox(mark([note({ degree: 5, octave: 2 })])).x1, start, 1)
  assertEq('…above the second dot', signBox(mark([note({ degree: 5, octave: 2 })])).y2 < 100 - 25.5, true)
  assertNear('a triplet on beat 1: still at the bar start, above the bracket', signBox(mark([triplet(), triplet(), triplet()])).x1, start, 1)
  const volta = signBox(mark([note()], { _volta: 2 }))
  const label = byText(mark([note()], { _volta: 2 }), '2.')[0]
  assertEq('a volta label: the sign sits right of it', volta.x1 > label.x + 8, true)
  const continued = render([bar({ _volta: 1 }), bar({ _volta: 1, _directions: ['Segno'] })])
  assertNear('a volta that only continues prints no label: at the bar start', signBox(continued).x1, start, 1)

  // crowded under a volta line: never through the line, and never moved to a later beat
  const boxed = mark([triplet(), triplet(), triplet()], { _volta: 1 })
  assertEq('a volta over a triplet: under the line, right of the label, over the first beat', [signBox(boxed).y1 > 100 - 44, signBox(boxed).y2 < 100 - 28, signBox(boxed).x1 - start < 20], [true, true, true])
  const fullSlur = render([measure([note({ slurStart: true }), note(), note(), note({ slurStop: true })], { _volta: 1, _directions: ['Segno'] })])
  assertEq('no room at all: the sign stays at the bar start under the volta line', [signBox(fullSlur).y1 > 100 - 44, signBox(fullSlur).x1 < 60], [true, true])

  // a slur arriving from the previous bar
  const arriving = render([measure([note({ slurStart: true }), note(), note(), note()]), measure([note({ slurStop: true }), note()], { _directions: ['Coda'] })])
  assertEq('a slur arriving from the bar before: clear', touching(arriving), [])
})

describe('a Segno / Coda sign at a line start', () => {
  // ten one-bar lines: the last carries the sign beside measure number 10
  const ten = render([...Array.from({ length: 9 }, () => bar()), bar({ _directions: ['Segno'] })], '4/4', 1)
  const num = sized(ten, 10).find(t => t.text === '10')!
  assertEq('clears a two-digit measure number', [signBox(ten).x1 >= num.x + 12, signBox(ten).x1 < 50, touching(ten)], [true, true, []])

  for (const tempo of ['', '120']) {
    for (const [name, octave] of [['plain', 0], ['two high dots', 2]] as const) {
      const svg = render([measure([note({ octave }), note()], { _directions: ['Segno'] })], '4/4', 0, 800, tempo)
      const header = tempo ? 71 + 4 : 54 + 4
      assertEq(`first line, ${name}, tempo "${tempo}": under the header, touching nothing`, [signBox(svg).y1 >= header, touching(svg)], [true, []])
    }
  }
  const tripletFirst = fromText('~3 5/ 5/ 5/ 2 3 4 ||&segno', 800, 0)
  assertEq('a triplet on the first line: clear of bracket and header, at the bar start', [touching(tripletFirst), signBox(tripletFirst).y1 >= 56, signBox(tripletFirst).x1 < 40], [[], true, true])
  const volta = fromText('1 2 3 4 | {1} 5 5 5 5 ||&coda |', 800, 1)
  assertEq('a volta bar at a line start: right of number and label', touching(volta), [])
})

// ── Headroom for a crowded sign bar (followups-2026-12 01) ────────────────
// The marks above the notes, as boxes by kind: no two kinds may overlap
function collisions(svg: string): string[] {
  const groups: [string, Box[]][] = [
    ['sign', signs(svg).map(s => s.box)],
    ['tuplet', [...svg.matchAll(/<g class="jn-tuplet">([\s\S]*?)<\/g>/g)].flatMap(([, g]) => boxes(g))],
    ['arc', boxes([...svg.replace(SIGN, '').matchAll(/<path (?:class="jn-tie" )?d="M [^>]*>/g)].map(m => m[0]).join('\n'))],
    ['volta', [...svg.matchAll(/<g class="jn-volta">([\s\S]*?)<\/g>/g)].flatMap(([, g]) => boxes(g))],
  ]
  const hit = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2
  return groups.flatMap(([n, as], i) => groups.slice(i + 1)
    .filter(([, bs]) => as.some(a => bs.some(b => hit(a, b)))).map(([m]) => `${n} / ${m}`))
}

describe('a crowded sign bar moves its line down by what it lacks', () => {
  const triplet = () => note({ degree: 5, type: 'eighth', tuplet: 3 })
  const trip = (meta: Meta) => measure([triplet(), triplet(), triplet(), note(), note(), note()], meta)
  const slurred = (meta: Meta = {}) => measure([note({ slurStart: true }), note({ slurStop: true }), note(), note()], meta)
  const baselines = (svg: string) => distinct(mainNotes(svg).map(t => t.y))
  const notesX = (svg: string) => mainNotes(svg).map(t => t.x)
  const height = (svg: string) => parseFloat(svg.match(/height="([\d.]+)"/)![1])

  // sign + volta + triplet at a line start (340 wide: one bar per line). The sign's top must be
  // 1 under the volta line and its foot 2 over the "3": 5 more than there is
  const bars = (d: string) => [bar(), trip({ _volta: 1, _directions: d ? [d] : [] }), bar()]
  const a = render(bars('Segno'), '4/4', 0, 340)
  assertEq('sign + volta + triplet at a line start: nothing overlaps', collisions(a), [])
  assertEq('…its line and every later one move down 5, the line above stays', baselines(a), [100, 185, 265])
  assertEq('…the volta line stays where it was, above the sign', [voltas(a)[0].y, signBox(a).y1 > voltas(a)[0].y], [136, true])
  assertEq('…no note moves sideways; the sheet grows by 5',
    [notesX(a), height(a)], [notesX(render(bars(''), '4/4', 0, 340)), height(render(bars(''), '4/4', 0, 340)) + 5])

  for (const [tempo, y] of [['', 100], ['120', 120]] as const) {
    const b = render([slurred({ _directions: ['Segno'] }), bar()], '4/4', 0, 800, tempo)
    assertEq(`sign + slur on the first line, tempo "${tempo}": nothing overlaps, under the header`, [collisions(b), signBox(b).y1 >= y - 43], [[], true])
    assertEq('…the line moves down 9', baselines(b), [y + 9])
  }

  const c = render([bar(), slurred({ _volta: 1, _directions: ['Coda'] })], '4/4', 0, 340)
  assertEq('sign + volta + slur: nothing overlaps', collisions(c), [])
  assertEq('…9 down, the volta line stays', [baselines(c), voltas(c)[0].y], [[100, 189], 136])

  const joined = render([slurred({ _volta: 1, _directions: ['Segno'] }), bar({ _volta: 1 })])
  assertEq('a volta that runs on stays one line on a moved line', distinct(voltas(joined).map(v => v.y)), [60]) // 4 down, under the header

  const tall = render([bar(), measure([note({ degree: 5, octave: 3, articulation: 'accent' }), note()], { _directions: ['Segno'] })], '4/4', 0, 340)
  assertEq('a sign over a very high accented note: clear, 11 down', [touching(tall), baselines(tall)], [[], [111]])

  const mid = render([bar(), slurred({ _directions: ['Segno'] })], '4/4', 0, 340)
  assertEq('a sign + slur with room enough: nothing moves', baselines(mid), [100, 180])

  // a hairpin on the line above reaches 53 over this baseline: a sign at 52 looked joined to it
  const under = (first: Meta) => render([bar(first), slurred({ _directions: ['Segno'] })], '4/4', 0, 340)
  assertEq('a sign + slur under a hairpin: 2 further down than the hairpin alone', baselines(under({ _wedge: 'cresc' })), [100, 190])
  assertEq('…a plain sign under a hairpin has room: nothing more', baselines(render([bar({ _wedge: 'cresc' }), bar({ _directions: ['Segno'] })], '4/4', 0, 340)), [100, 188])

  // the most crowded bar of a line decides, not the sum
  const two = render([slurred({ _directions: ['Segno'] }), slurred({ _directions: ['Coda'] })])
  assertEq('two crowded bars on one line: moved once', baselines(two), [109])
})

// ── Several directions on one bar (followups-2026-12 03) ──────────────────
describe('several directions on one bar', () => {
  // The word labels of a bar: one <text>, the words after the first in <tspan>s
  const labels = (svg: string) =>
    [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"([^>]*text-anchor="end"[^>]*)>((?:[^<]|<tspan[^>]*>|<\/tspan>)*)<\/text>/g)]
      .map(m => {
        const words = m[4].split(/<\/?tspan[^>]*>/).filter(Boolean)
        const squeezed = m[3].match(/textLength="([\d.]+)"/)
        // as wide as the renderer reckons it, unless squeezed
        const width = squeezed ? +squeezed[1] : words.join('').length * 6 + 8 * (words.length - 1)
        return { x1: +m[1] - width, x2: +m[1], y: +m[2], words, squeezed: !!squeezed }
      })
  const apart = (a: { x1: number; x2: number; y1: number; y2: number }, b: typeof a) => a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1
  const box = (l: ReturnType<typeof labels>[number]) => ({ x1: l.x1, x2: l.x2, y1: l.y - 9, y2: l.y + 2 })
  const boxesOf = (svg: string) => signs(svg).map(s => s.box)
  const clash = (svg: string) => {
    const all = [...boxesOf(svg), ...labels(svg).map(box)]
    return all.flatMap((a, i) => all.slice(i + 1).filter(b => !apart(a, b)).map(b => [a, b]))
  }

  const both = render([bar({ _directions: ['Segno', 'Coda'] }), bar()])
  const s = signs(both)
  assertEq('two signs, in order, side by side at the bar start', [s.map(v => v.kind), s[1].box.x1 >= s[0].box.x2, s[0].box.y2 === s[1].box.y2], [['jn-segno', 'jn-coda'], true, true])
  assertNear('…from 2px into the bar, right of the measure number', s[0].box.x1, 32, 1)

  const two = labels(render([bar({ _directions: ['To Coda', 'D.S. al 𝄌'] }), bar()]))
  assertEq('two word labels: one line at the bar end, in order, glyphs spelled out', two.map(l => [l.words, l.x2, l.y, l.squeezed]), [[['To Coda', 'D.S. al Coda'], 176, 80, false]])

  const mixed = render([bar({ _directions: ['Segno', 'Fine'] }), bar()])
  assertEq('a sign at the start, words at the end', [signs(mixed).map(v => v.kind), labels(mixed).map(l => l.words), clash(mixed)], [['jn-segno'], [['Fine']], []])

  // a narrow bar: the pair runs left of its bar, over the neighbour's sign and words if it must
  const one = (meta: Meta) => measure([note()], meta)
  const narrow = render([bar({ _directions: ['Segno'] }), one({ _directions: ['Coda'] }), one({ _directions: ['To Coda', 'D.S.'] }), bar()])
  assertEq('narrow bars in the middle of a line: nothing runs into anything', clash(narrow), [])
  const after = render([bar({ _directions: ['D.S. al Coda'] }), one({ _directions: ['To Coda', 'D.C. al Fine'] }), bar({ _directions: ['Segno', 'Coda'] })])
  assertEq('…nor into a neighbour\'s words', clash(after), [])

  // words too long for their bar stand one above the other: side by side, the first would sit over the
  // bar before and be read as that bar's
  const half = (meta: Meta = {}) => measure([note(), note()], meta) // 2/4: 80 wide, its words may start at 100
  const stacked = labels(render([half(), half({ _directions: ['To Coda', 'D.S. al Coda'] }), half()], '2/4'))
  assertEq('a 2/4 bar: two lines, in order, both ending at its barline', stacked.map(v => [v.words, v.x2, v.y]), [[['To Coda'], 176, 69], [['D.S. al Coda'], 176, 80]])
  assertEq('…neither over the bar before', stacked.every(v => v.x1 >= 100), true)
  assertEq('…a pair that fits stays on one line', labels(render([half(), half({ _directions: ['To Coda', 'D.S.'] })], '2/4')).map(v => v.words), [['To Coda', 'D.S.']])
  const three = render([half(), half({ _directions: ['Segno', 'To Coda', 'Fine', 'D.S. al Coda'], _volta: 1 }), half()], '2/4')
  assertEq('…three words, a sign and a volta: nothing runs into anything', [labels(three).length, clash(three), Math.min(...labels(three).map(v => v.y - 9)) > voltas(three)[0].y], [3, [], true])

  // the "2." of a volta label stays readable beside them
  const volta2 = render([half(), half({ _volta: 1, _repeatEnd: true, _directions: ['To Coda', 'Fine'] }), half({ _volta: 2, _directions: ['To Coda', 'D.S. al Coda'] }), half()], '2/4')
  const numbers = [...volta2.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>\d\.<\/text>/g)].map(m => ({ x1: +m[1], x2: +m[1] + 9, y1: +m[2] - 8, y2: +m[2] }))
  assertEq('…clear of the volta labels', [numbers.length, labels(volta2).flatMap(v => numbers.filter(n => !apart(box(v), n))), clash(volta2)], [2, [], []])

  // at a line start there is no room to the left: squeezed a little, then on to the right
  const edgeOf = (dirs: string[], next: Meta) => render([...Array.from({ length: 4 }, () => bar()), one({ _directions: dirs }), one(next), bar()], '4/4', 4, 340)
  const edge = render([...Array.from({ length: 4 }, () => bar()), one({ _directions: ['To Coda', 'D.S. al Coda'] })], '4/4', 4)
  const l = labels(edge)
  assertEq('a narrow first bar of a line: kept off the page edge and the measure number, still readable',
    [l.length, l[1].squeezed, l.every(v => v.x1 >= 26), l[1].x2 - l[1].x1 >= 0.75 * 12 * 6], [2, true, true, true])
  const narrowFirst = [one({ _directions: ['To Coda', 'D.S. al Coda'] }), one({ _directions: ['Segno'] }), one({ _directions: ['Fine'] })]
  assertEq('…the next bars\' sign and word clear what runs past the bar', clash(render(narrowFirst)), [])
  assertEq('…the sheet is wide enough for it', labels(edge).every(v => v.x2 <= +edge.match(/width="(\d+)"/)![1]), true)
  assertEq('…two narrow pairs in a row', clash(edgeOf(['To Coda', 'D.S.'], { _directions: ['Segno', 'Coda'] })), [])

  // headroom: marks under either kind of pair move them up, and the line down when there is no room
  const high = (dirs: string[]) => render([bar(), measure([note({ octave: 3, articulation: 'accent' }), note(), note(), note({ octave: 3 })], { _directions: dirs })])
  const words = high(['To Coda', 'D.S.'])
  const top = mainNotes(words)[7].y - 30 - 1.5 // the third dot of the last note, under the words
  assertEq('words over high dots are lifted clear of them', labels(words)[0].y + 2 <= top, true)
  const signed = high(['Segno', 'Coda'])
  assertEq('two signs over an accented high note: clear', signs(signed).map(v => v.box.y2 < mainNotes(signed)[4].y - 40), [true, true])
  assertEq('…and the line moved down for them', mainNotes(signed)[0].y > 100, true)
  const lone = render([measure([note({ slurStart: true }), note({ slurStop: true }), note(), note()], { _volta: 1, _directions: ['To Coda', 'D.S.'] })])
  assertEq('words with a volta and a slur: under the volta line', labels(lone)[0].y - 9 > voltas(lone)[0].y, true)

  const rest = render([bar(), wholeRest({ _directions: ['Coda', 'Fine'] }), bar()])
  assertEq('a whole-rest bar draws both', [signs(rest).length, labels(rest).map(v => v.words), clash(rest)], [1, [['Fine']], []])
  assertEq('free text alone on the list is written as before', byText(render([bar({ _directions: ['rit.'] }), bar()]), 'rit.').length, 1)
  assertEq('dark: both in the score colour', renderJianpuSVG([bar({ _directions: ['Segno', 'Fine'] })], 'C', '4/4', 'T', 800, '', true).includes('fill="#FFFFFF" text-anchor="end">Fine'), true)
})

// ── The last two marks on a label above the line (followups-2026-12 04) ────
// Is an arc's curve, or a fermata, on a volta's "1." or on a measure number?
function onLabels(svg: string): string[] {
  const labels = texts(svg).filter(t => t.attrs.includes('font-size="10" font-style="italic"') && !t.attrs.includes('text-anchor'))
    .map(t => ({ text: t.text, x1: t.x, x2: t.x + 6 * t.text.length, y1: t.y - 7.3, y2: t.y }))
  const curves = [...svg.matchAll(/<path (?:class="jn-tie" )?d="M ([\d.-]+),([\d.-]+) Q ([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)"/g)]
    .map(m => m.slice(1).map(Number))
  const found: string[] = []
  for (const [x1, y1, cx, cy, x2, y2] of curves) {
    for (let k = 0; k <= 100; k++) {
      const t = k / 100
      const x = x1 * (1 - t) ** 2 + 2 * t * (1 - t) * cx + t * t * x2
      const y = y1 * (1 - t) ** 2 + 2 * t * (1 - t) * cy + t * t * y2
      const l = labels.find(l => x > l.x1 && x < l.x2 && y + 0.6 > l.y1 && y - 0.6 < l.y2)
      if (l) { found.push(l.text); break }
    }
  }
  return found
}

describe('a slur passing over a volta label mid-line moves its line down', () => {
  const open = measure([note(), note(), note(), note({ slurStart: true })])
  const close = (j: number, meta: Meta = { _volta: 1 }) => measure([0, 1, 2, 3].map(i => note({ slurStop: i === j })), meta)
  const baselines = (svg: string) => distinct(mainNotes(svg).map(t => t.y))
  const height = (svg: string) => parseFloat(svg.match(/height="([\d.]+)"/)![1])

  const a = render([open, close(2), bar()])
  assertEq('nothing on the label', onLabels(a), [])
  assertEq('…the line moves down, the volta line and the number stay', [baselines(a)[0] > 100, voltas(a)[0].y, lineNumbers(a)[0].y], [true, 56, 70])
  const flat = render([bar(), bar({ _volta: 1 }), bar()])
  assertEq('…no note moves sideways; the sheet grows by the same', [mainNotes(a).map(t => t.x), height(a) - height(flat)], [mainNotes(flat).map(t => t.x), baselines(a)[0] - 100])

  const over = render([open, bar({ _volta: 1 }), close(1, {})])
  assertEq('a slur that runs on past the volta bar: clear', [onLabels(over), voltas(over)[0].y], [[], 56])

  const first = render([open, close(0)])
  assertEq('a slur ending on the volta bar\'s first note: clear', onLabels(first), [])

  const next = render([bar(), open, close(2), bar()], '4/4', 2)
  assertEq('on the second line only that line moves', [onLabels(next), baselines(next)[0]], [[], 100])
  const wrapped = render([bar(), bar(), open, bar({ _volta: 1 }), close(1, {})], '4/4', 2)
  assertEq('a slur continued from the line above: clear', onLabels(wrapped), [])

  // a plain tie arc is lower than the label: nothing moves
  const tie = render([measure([note(), note(), note(), note()]), measure([note({ type: 'eighth', tie: true }), note({ type: 'eighth' })], { _volta: 1 })])
  assertEq('a plain tie arc under a label: nothing moves', baselines(tie), [100])
  const high = render([measure([note({ octave: 3 })]), measure([note({ octave: 3, type: 'eighth', tie: true }), note()], { _volta: 1 })])
  assertEq('a tie arc lifted over two dots, onto a label: clear', onLabels(high), [])
  assertEq('a slur that ends before the volta bar: nothing moves', baselines(render([open, close(1, {}), bar({ _volta: 1 })])), [100])
})

describe('a fermata on a line\'s first note clears the measure number', () => {
  const held = (octave: number, meta: Meta = {}) => measure([note({ octave, articulation: 'fermata' }), note(), note(), note()], meta)
  const baselines = (svg: string) => distinct(mainNotes(svg).map(t => t.y))
  // [the fermata's highest point, the number's baseline] on the first line
  const gap = (svg: string) => {
    const [, y, ctrl] = svg.match(/<path d="M [\d.]+,([\d.]+) Q [\d.]+,([\d.]+)/)!.map(Number)
    return (y + ctrl) / 2 - 0.6 - lineNumbers(svg)[0].y
  }
  for (const octave of [1, 2, 3]) {
    const a = render([held(octave), bar()])
    assertEq(`octave ${octave}: below the number, which stays`, [gap(a) >= 1, lineNumbers(a)[0].y], [true, 70])
    assertEq(`…the line moves down ${6 * octave - 4}`, baselines(a), [100 + 6 * octave - 4])
  }
  assertEq('four dots up it rides clear above the number; the header above asks for 5', [baselines(render([held(4), bar()])), lineNumbers(render([held(4), bar()]))[0].y], [[105], 70])
  const tieUp = render([measure([note({ octave: 4 })]), measure([note({ octave: 4, type: 'eighth', tie: true }), note()], { _volta: 1 })])
  assertEq('…and so does a tie arc lifted clear above a volta label: only the four dots under it ask for 8, and the header over the volta for 4', baselines(tieUp), [112])
  assertEq('no octave dot: there is room', baselines(render([held(0)])), [100])
  assertEq('on the second note: nothing moves', baselines(render([measure([note(), note({ octave: 2, articulation: 'fermata' })])])), [100])
  assertEq('on a later bar: nothing moves', baselines(render([bar(), held(2)])), [100])
  assertEq('a pickup prints no number: nothing moves', baselines(render([held(2, { _pickup: true }), bar()])), [100])
  assertEq('an accidental puts it right of a one-digit number: nothing moves',
    baselines(render([measure([note({ octave: 2, articulation: 'fermata', accidental: '#' })])])), [100])
  const second = render([bar(), held(2), bar()], '4/4', 1)
  assertEq('the second line: it and the later ones move 8, the numbers stay', [baselines(second), lineNumbers(second).map(n => n.y)], [[100, 188, 268], [70, 150, 238]])

  // a sign on the same line: the number goes where the sign's headroom takes it, the fermata further
  const signed = render([held(2), measure([note({ slurStart: true }), note({ slurStop: true })], { _directions: ['Segno'] })])
  const without = render([bar(), measure([note({ slurStart: true }), note({ slurStop: true })], { _directions: ['Segno'] })])
  assertEq('with a crowded Segno: both amounts add up', [baselines(signed), lineNumbers(signed)[0].y, gap(signed) >= 1], [[baselines(without)[0] + 8], lineNumbers(without)[0].y, true])
})

describe('every mark on a line\'s first note clears the measure number and a volta label', () => {
  const baselines = (svg: string) => distinct(mainNotes(svg).map(t => t.y))
  const started = (o: Partial<NoteObject>, meta: Meta = {}) => measure([note(o), note(), note(), note()], meta)
  // One bar per line; the second line begins with bar 2 or bar 12
  const moved = (o: Partial<NoteObject>, before = 1) =>
    Math.max(...baselines(render([before > 1 ? { _multiRest: before } : bar(), started(o)], '4/4', 1))) - 180
  assertEq('accent, one and two dots up', [moved({ octave: 1, articulation: 'accent' }), moved({ octave: 2, articulation: 'accent' })], [5, 11])
  assertEq('marcato, one and two dots up', [moved({ octave: 1, articulation: 'marcato' }), moved({ octave: 2, articulation: 'marcato' })], [7, 13])
  assertEq('tenuto: room at one dot, not at two', [moved({ octave: 1, articulation: 'tenuto' }), moved({ octave: 2, articulation: 'tenuto' })], [0, 7])
  assertEq('without a dot every mark has room', (['accent', 'staccato', 'tenuto', 'marcato', 'fermata'] as const).map(articulation => moved({ articulation }, 11)), [0, 0, 0, 0, 0])
  assertEq('staccato, one dot up: half a pixel under the number, so it moves too',
    [moved({ octave: 1, articulation: 'staccato' }), moved({ octave: 1, articulation: 'staccato' }, 11)], [2, 2])
  assertEq('three octave dots too, except beside a 1', [moved({ octave: 3 }), moved({ octave: 3 }, 11), moved({ octave: 2 }, 11), baselines(render([started({ octave: 4 })]))[0]], [4, 4, 0, 100])
  assertEq('a mark over four dots: the whole stack goes under the number', moved({ octave: 4, articulation: 'fermata' }, 11), 20)
  assertEq('a grace note four dots up', moved({ graceNote: { degree: 3, octave: 4, accidental: '' } }, 11), 4)

  // Mid-line, "1." is right above the first note of its bar
  const volta = (o: Partial<NoteObject>, meta: Meta = { _volta: 1 }) => render([bar(), started(o, meta)])
  assertEq('fermata / accent / staccato / dots under a volta label', [
    volta({ octave: 2, articulation: 'fermata' }), volta({ octave: 1, articulation: 'accent' }),
    volta({ octave: 2, articulation: 'staccato' }), volta({ octave: 3 }),
  ].map(svg => [baselines(svg)[0] - 100, voltas(svg)[0].y, lineNumbers(svg)[0].y]), [[6, 56, 70], [3, 56, 70], [6, 56, 70], [2, 56, 70]])
  assertEq('a volta that only runs on prints no label: only the header gap of the line',
    baselines(render([bar({ _volta: 1 }), started({ octave: 2, articulation: 'fermata' }, { _volta: 1 })])), [104])
  assertEq('a rest or a tie draws no mark: nothing moves', [
    moved({ rest: true, degree: 0, octave: 2, articulation: 'fermata' }, 11), moved({ tie: true, octave: 3, articulation: 'accent' }, 11)], [0, 0])
})

describe('fermata and passing slur together, on the first line under the header', () => {
  for (const [tempo, y] of [['', 100], ['120', 120]] as const) {
    const svg = render([
      measure([note({ octave: 2, articulation: 'fermata' }), note(), note(), note({ slurStart: true })]),
      measure([note(), note(), note({ slurStop: true }), note()], { _volta: 1 }),
    ], '4/4', 0, 800, tempo)
    assertEq(`tempo "${tempo}": nothing on a label`, onLabels(svg), [])
    assertEq('…moved by the larger of the two, number and volta line stay',
      [distinct(mainNotes(svg).map(t => t.y)), lineNumbers(svg)[0].y, voltas(svg)[0].y], [[y + 8], y - 30, y - 44])
  }
})

describe('A lone word label stays above what is under it', () => {
  const last = (o: Partial<NoteObject>, before: Partial<NoteObject> = {}, word = 'Fine') =>
    render([measure([note(), note(), note(before), note(o)], { _directions: [word] }), bar()])
  // How high above its notes' baseline the label stands (under the header the whole line moves down)
  const riseOf = (svg: string, word = 'Fine') => mainNotes(svg)[0].y - byText(svg, word)[0].y
  assertEq('nothing under it, or one dot: the label rests 20 up',
    [riseOf(last({})), riseOf(last({ octave: 1 }))], [20, 20])
  assertEq('a second dot under it: 2 above that', riseOf(last({ type: 'eighth', octave: 2 })), 27.5)
  assertEq('…or an articulation, by its own height', (['staccato', 'accent', 'marcato'] as const).map(articulation =>
    riseOf(last({ type: 'eighth', articulation }))), [25.5, 29, 31])
  assertEq('dots or an articulation beside it (a quarter): it rests',
    [riseOf(last({ octave: 2 })), riseOf(last({ articulation: 'staccato' }))], [20, 20])
  // The label's top is 29 up; the end of a slur, 30 up, goes 2 above it
  const slurY = (svg: string) => mainNotes(svg)[0].y - Number(/<path d="M [\d.]+,([\d.]+)/.exec(svg)![1])
  const ended = last({ type: 'eighth', slurStop: true }, { slurStart: true }, 'D.C.')
  assertEq('a slur ending over it: the label rests, the slur goes up 1', [riseOf(ended, 'D.C.'), slurY(ended)], [20, 31])
  assertNear('a short tie arc: over the arc',
    riseOf(last({ type: 'eighth', tie: true }, { type: 'eighth' }, 'To Coda'), 'To Coda'), 30.6)
  assertEq('a slur that only starts under it rises clear of it: it rests',
    riseOf(render([measure([note(), note(), note(), note({ slurStart: true })], { _directions: ['Fine'] }), measure([note({ slurStop: true })])])), 20)
  assertEq('a slur that passes over it leaves it where it is', riseOf(render([
    measure([note({ slurStart: true }), note(), note(), note()]),
    measure([note(), note(), note(), note()], { _directions: ['Fine'] }),
    measure([note(), note(), note(), note({ slurStop: true })])])), 20)
  assertEq('two dots that are not under it: it rests', riseOf(render([
    measure([note({ octave: 2 }), note(), note(), note()], { _directions: ['Fine'] }), bar()])), 20)
})

describe('An arc stands above the articulations and dots under its ends', () => {
  // The end of the first arc above the baseline
  const arcAt = (svg: string) => mainNotes(svg)[0].y - Number([...svg.matchAll(/<path [^>]*?d="M ([\d.]+),([\d.]+) Q [\d.]+,[\d.]+ ([\d.]+),/g)]
    .find(m => Number(m[3]) - Number(m[1]) !== 12)![2]) // 12 wide: a fermata
  const slurred = (a: Partial<NoteObject>, b: Partial<NoteObject> = {}) =>
    arcAt(render([measure([note({ ...a, slurStart: true }), note(), note({ ...b, slurStop: true }), note()]), bar()]))
  assertEq('nothing, one or two dots, an accent, a fermata or a marcato: the slur stays at 30', [
    slurred({}), slurred({ octave: 1 }), slurred({ octave: 2 }), slurred({ articulation: 'accent' }),
    slurred({ articulation: 'fermata' }), slurred({}, { articulation: 'fermata' })], [30, 30, 30, 30, 30, 30])
  assertEq('an accent or a marcato over an octave dot, at either end: 2 above it', [
    slurred({ octave: 1, articulation: 'accent' }), slurred({}, { octave: 1, articulation: 'accent' }),
    slurred({ octave: 1, articulation: 'marcato' })], [35, 35, 37])
  assertEq('a third dot', slurred({ octave: 3 }), 33.5)
  assertEq('one in the middle, under the bow: the slur stays', arcAt(render([
    measure([note({ slurStart: true }), note({ octave: 1, articulation: 'accent' }), note({ slurStop: true }), note()]), bar()])), 30)
  assertEq('a short tie from an accented note: 2 above the accent', arcAt(render([
    measure([note(), note(), note(), note({ type: 'eighth', articulation: 'accent' })]), measure([note({ type: 'eighth', tie: true }), note()])])), 29)
  const high = { octave: 1, articulation: 'accent' as const, slurStart: true }
  assertEq('a sign clears the raised slur, closed in its bar or still open', [
    touching(render([bar(), measure([note(high), note({ slurStop: true }), note()], { _directions: ['Segno'] })], '4/4', 0, 800)),
    touching(render([bar(), measure([note(high), note(), note()], { _directions: ['Segno'] }), measure([note({ slurStop: true })])], '4/4', 0, 800))], [[], []])
})

describe('The dots of a repeat end are never over the last note', () => {
  // The dots stand 6 to 10 left of the barline; `inkEnd` is where the last note's digit or duration dot ends
  const gap = (o: Partial<NoteObject>, mpl = 0) => {
    const svg = render([measure([note(), note(), note(), note(o)], { _repeatEnd: true }), bar()], '4/4', mpl)
    const digit = mainNotes(svg).filter(t => t.attrs.includes('data-m="0" data-n="3"'))[0]
    const inkEnd = digit.x + 10.8 + (o.dot ? 5 : 0)
    return circles(svg, '2')[0].x - 2 - inkEnd
  }
  assertEq('16th, 32nd, dotted 16th and a triplet 8th: at least 1 clear',
    [gap({ type: '16th' }), gap({ type: '32nd' }), gap({ type: '16th', dot: true }), gap({ type: 'eighth', tuplet: 3 })].map(g => g >= 1), [true, true, true, true])
  assertEq('…and no further than it needs', gap({ type: '16th' }) < 2, true)
  const width = (o: Partial<NoteObject>, meta: Meta) => lastBarline(render([measure([note(o)], meta), wholeRest()], '4/4', 0, 800))
  assertEq('a quarter and an eighth have the room already: nothing moves', [{}, { type: 'eighth' as const }].map(o =>
    width(o, { _repeatEnd: true }) - width(o, {})), [0, 0])
})

describe('The header stays clear of everything on the first line', () => {
  const at = (ms: Measure[], tempo = '') => {
    const svg = render(ms, '4/4', 0, 800, tempo)
    return [mainNotes(svg)[0].y, voltas(svg)[0]?.y ?? null]
  }
  assertEq('a volta under the header: the line, its volta included, moves down 4',
    [at([bar({ _volta: 1 }), bar()]), at([bar({ _volta: 1 }), bar()], '120')], [[104, 60], [124, 80]])
  assertEq('a volta right of the header text, or on a later line: nothing moves',
    [at([bar(), bar({ _volta: 1 })]), at([bar(), bar({ _volta: 1, _lineBreak: true })])], [[100, 56], [100, 136]])
  const first = (o: Partial<NoteObject>, meta: Meta = {}) => at([measure([note(o), note(), note(), note()], meta), bar()])[0]
  assertEq('up to four dots fit', first({ octave: 4 }), 100)
  assertEq('a fifth dot reaches past 43: down by what is missing', first({ octave: 5 }), 101)
  assertEq('a fermata over four dots', first({ octave: 4, articulation: 'fermata' }), 105)
  assertEq('a grace note seven dots up, on the third note', at([
    measure([note(), note(), note({ graceNote: { degree: 1, octave: 7, accidental: '' } }), note()]), bar()])[0], 104)
  assertEq('a short tie arc lifted over four dots', at([
    measure([note({ type: 'eighth', octave: 4 }), note({ type: 'eighth', octave: 4, tie: true }), note(), note(), note()]), bar()])[0], 104)
  assertEq('a tall stack on the second line: nothing moves',
    mainNotes(render([bar(), bar({ _lineBreak: true }), measure([note({ octave: 5 }), note(), note(), note()])], '4/4', 0, 800))[0].y, 100)
  const both = render([measure([note({ octave: 5, articulation: 'fermata' }), note(), note(), note()], { _volta: 1 }), bar()])
  assertEq('a tall stack under a volta: the header gap and what the label needs', voltas(both)[0].y, 60)
  const high = render([measure([note({ octave: 5, articulation: 'accent' }), note(), note(), note()], { _volta: 1 }), bar()])
  // The accent reaches 57 up: the notes go 14 down, its top below the volta line at 60
  assertEq('…and its marks stay under the volta line, which moved with the header',
    [mainNotes(high)[0].y, voltas(high)[0].y], [118, 60])
})

describe('A triplet bracket stands above a tie arc under it', () => {
  const t = (o: Partial<NoteObject> = {}) => note({ type: 'eighth', tuplet: 3, ...o })
  // The lowest ink of the bracket (its number's foot, its hooks) and the highest of the tie, above the baseline
  const read = (svg: string) => {
    const base = mainNotes(svg)[0].y
    const group = /<g class="jn-tuplet">[\s\S]*?<\/g>/.exec(svg)![0]
    const digit = texts(group)[0]
    const tie = /<path class="jn-tie" d="M [\d.]+,([\d.]+) Q [\d.]+,([\d.]+)/.exec(svg)
    const line = /<line x1="[\d.]+" y1="([\d.]+)"/.exec(group)
    return { base, digit: base - digit.y, line: line ? base - +line[1] : null,
      tie: tie ? base - (+tie[1] + +tie[2]) / 2 : 0 }
  }
  const clear = (ms: Measure[]) => {
    const r = read(render(ms))
    return [r.digit - r.tie >= 1.5, r.line! - 5 - r.tie >= 0.5]
  }
  assertEq('a tie inside the group', clear([measure([t(), t({ tie: true }), t()]), bar()]), [true, true])
  assertEq('a tie that leaves the group from its last note',
    clear([measure([t(), t(), t(), note({ type: 'eighth', tie: true, degree: 1 })]), bar()]), [true, true])
  assertEq('a tie that comes into the group',
    clear([measure([note({ type: 'eighth' }), t({ tie: true }), t(), t()]), bar()]), [true, true])
  const r = read(render([measure([t(), t(), t()]), bar()]))
  assertEq('no tie: the bracket stays at 28', [r.line, r.digit], [28, 24.5])
  const high = read(render([measure([t({ octave: 3 }), t({ octave: 3, tie: true }), t()]), bar()]))
  assertEq('a tie lifted clear above the bracket leaves it', high.line, 28)
  const slurred = read(render([measure([t({ slurStart: true }), t({ tie: true }), t({ slurStop: true })]), bar()]))
  assertEq('a slur over the tie too: the bracket goes above both', slurred.line! - 5 >= 36, true)
})

// ============================================================================

console.log(`\n${'='.repeat(50)}`)
console.log(`Results: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
