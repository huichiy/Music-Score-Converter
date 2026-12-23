// Dizi ornaments (src/lib/ornaments.ts): the list, the Route B brackets and the note's data.
// Run via: npx tsx scripts/test-ornaments.ts

import { ORNAMENTS, ornamentOfText, withOrnament, allowedOrnaments } from '../src/lib/ornaments'
import { serializeToText, parseFromText, editedNote } from '../src/lib/editor'
import { isCollapsibleRest } from '../src/lib/renderer'
import { noteBeats } from '../src/lib/duration'
import type { Measure, MeasureArray, NoteObject, Ornament } from '../src/types/score'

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

const note = (p: Partial<NoteObject> = {}): NoteObject => ({
  degree: 1, octave: 0, type: 'quarter', dot: false, tie: false, rest: false,
  accidental: '', slurStart: false, slurStop: false, ...p,
})

const parse = (body: string) => parseFromText(body).measures
const notes = (ms: Measure[]) => ms.flatMap((m) => (Array.isArray(m) ? Array.from(m) : []))
const ornamentsOf = (ms: Measure[]) => notes(ms).map((n) => n.ornaments ?? null)
const write = (ms: Measure[]) => serializeToText(ms, 'C', '4/4', '').split('\n').slice(1).join('\n')
/** The body of the text a body reads and writes back as */
const rewrite = (body: string) => write(parse(body))

// The spec's table, in its order: id, the spelling written, the other spellings read
const TABLE: [Ornament, string, string[]][] = [
  ['trill', 'tr', []], ['dieyin', '又', []], ['dayin', '打', ['丁', '扌']], ['mordent', '~', []],
  ['flutter', '*', []], ['slideUp', '上滑', []], ['slideDown', '下滑', []], ['runUp', '上历', []],
  ['runDown', '下历', []], ['duoyin', '剁', []], ['zengyin', '赠', []], ['feizhi', '飞', []],
  ['tongueT', 'T', []], ['tongueK', 'K', []], ['tongueTK', 'TK', []], ['harmonic', '泛', []],
  ['breath', 'v', ['V']],
]
const ALL = TABLE.map(([id]) => id)

describe('the list', () => {
  assertEq('ids in the table\'s order', ORNAMENTS.map((o) => o.id), ALL)
  assertEq('spellings', ORNAMENTS.map((o) => [o.text, o.aliases ?? []]), TABLE.map(([, t, a]) => [t, a]))
  assertEq('every ornament has a name', ORNAMENTS.every((o) => o.name.length > 0), true)
  for (const [id, text, aliases] of TABLE) {
    assertEq(`ornamentOfText ${[text, ...aliases].join(' ')}`, [text, ...aliases].map(ornamentOfText), [text, ...aliases].map(() => id))
  }
  assertEq('an unknown spelling', ['', 'x', 'TR', 't', '2', '>', 'constructor'].map(ornamentOfText), [null, null, null, null, null, null, null])
  assertEq('withOrnament on nothing', withOrnament(undefined, 'trill'), ['trill'])
  assertEq('withOrnament sorts by the table', withOrnament(['breath', 'trill'], 'flutter'), ['trill', 'flutter', 'breath'])
  assertEq('withOrnament never doubles', withOrnament(['trill'], 'trill'), ['trill'])
  const list: Ornament[] = ['trill']
  withOrnament(list, 'breath')
  assertEq('withOrnament leaves the list alone', list, ['trill'])
})

describe('which notes keep what', () => {
  const all = { ornaments: ALL }
  assertEq('a note keeps all', allowedOrnaments(note(all)), ALL)
  assertEq('a rest keeps the breath', allowedOrnaments(note({ ...all, rest: true, degree: 0 })), ['breath'])
  assertEq('an X keeps breath, flutter, T K TK', allowedOrnaments(note({ ...all, degree: 0 })), ['flutter', 'tongueT', 'tongueK', 'tongueTK', 'breath'])
  assertEq('a tie keeps none', allowedOrnaments(note({ ...all, tie: true })), undefined)
  assertEq('nothing is undefined, never []', [allowedOrnaments(note()), allowedOrnaments(note({ ornaments: [] })),
    allowedOrnaments(note({ rest: true, degree: 0, ornaments: ['trill'] }))], [undefined, undefined, undefined])
})

describe('text: every ornament reads and writes back', () => {
  for (const [id, text] of TABLE) {
    const ms = parse(`| 1[${text}] 2 3 4 ||`)
    assertEq(`1[${text}]`, ornamentsOf(ms), [[id], null, null, null])
    assertEq(`1[${text}] written and written again`, [write(ms), rewrite(write(ms))], [`| 1[${text}] 2 3 4 ||`, `| 1[${text}] 2 3 4 ||`])
  }
  assertEq('1[丁] writes 1[打]', rewrite('| 1[丁] 2 3 4 ||'), '| 1[打] 2 3 4 ||')
  assertEq('1[扌] writes 1[打]', rewrite('| 1[扌] 2 3 4 ||'), '| 1[打] 2 3 4 ||')
  assertEq('1[V] writes 1[v]', rewrite('| 1[V] 2 3 4 ||'), '| 1[v] 2 3 4 ||')
  assertEq('grace, ornaments, articulation', rewrite('| 1[>][tr][2] 2 3 4 ||'), '| 1[2][tr][>] 2 3 4 ||')
  assertEq('several ornaments in the table\'s order', rewrite('| 1[v][T][又] 2 3 4 ||'), '| 1[又][T][v] 2 3 4 ||')
  assertEq('tr twice is one', ornamentsOf(parse('| 1[tr][tr] 2 3 4 ||'))[0], ['trill'])
  assertEq('after a chord, a dash suffix and a tuplet', rewrite('| 5:3[tr] 1-[v] ~3 1/[T] 2/[K] 3/[TK] ||'), '| 5:3[tr] 1-[v] ~3 1/[T] 2/[K] 3/[TK] ||')
  assertEq('a note without ornaments has no field', 'ornaments' in notes(parse('| 1[>] 2 3 4 ||'))[0], false)
  assertEq('an unknown bracket is still ignored', [ornamentsOf(parse('| 1[xyz] 2 3 4 ||'))[0], rewrite('| 1[xyz] 2 3 4 ||')], [null, '| 1 2 3 4 ||'])
  assertEq('a bracket with no note before it is ignored', ornamentsOf(parse('| [tr] 1 2 3 4 ||')), [null, null, null, null])
  assertEq('[4] is still four bars of rest', parse('| 1[tr] 2 3 4 | [4] ||')[1], { _multiRest: 4 })
})

describe('text: a held note has its ornaments once', () => {
  const dotted = parse('| 5. -[tr] 1 ||')
  assertEq('5. -[tr] puts it on the first 5', ornamentsOf(dotted), [['trill'], null, null])
  assertEq('5. -[tr] written once', [write(dotted).match(/\[tr\]/g)?.length, ornamentsOf(parse(write(dotted)))], [1, [['trill'], null, null]])
  assertEq('5. -[tr] keeps its beats', notes(parse(write(dotted))).map(noteBeats), notes(dotted).map(noteBeats))
  for (const body of ['( 5 | 5[tr] ) ||', '5 ( 5/ 5/[tr] ) ||', '5 | -[tr] ||', '1----[tr] ||', '1--- | -[tr] ||', '( 5/ 5/[tr] ) 5/ ||']) {
    const ms = parse(body)
    const marked = notes(ms).filter((n) => n.ornaments)
    assertEq(`${body}: on a struck note`, marked.map((n) => [n.tie, n.ornaments]), [[false, ['trill']]])
    const text = write(ms)
    assertEq(`${body}: written once, and again`, [text.match(/\[tr\]/g)?.length, rewrite(text)], [1, text])
  }
  assertEq('( 5 | 5[tr] ) is a tie with it on the first', ornamentsOf(parse('( 5 | 5[tr] ) ||')), [['trill'], null])
  assertEq('both notes of a tie: merged in order', ornamentsOf(parse('( 5[v] 5[tr][v] ) ||')), [['trill', 'breath'], null])
  // A held note written as one longer value, or as a digit again, carries it on the struck note
  for (const body of ['( 5/[tr] | 5/ ) ||', '( 5[tr] | 5. ) ||', '( 5/[tr] --- | 5/ ) ||', '~3:2 ( 5[tr] 5- ) ||']) {
    const text = rewrite(body)
    assertEq(`${body}: once`, [text.match(/\[tr\]/g)?.length, rewrite(text)], [1, text])
  }
  assertEq('a tie in the data writes none', write([Object.assign([note({ degree: 5, ornaments: ['trill'] }), note({ degree: 5, tie: true, ornaments: ['trill'] })], {}) as MeasureArray]).match(/\[tr\]/g)?.length, 1)
})

describe('text: rests and X', () => {
  assertEq('0[v] stays', [ornamentsOf(parse('0[v] 1 2 3 ||'))[0], rewrite('0[v] 1 2 3 ||')], [['breath'], '| 0[v] 1 2 3 ||'])
  assertEq('0[tr] is dropped', [ornamentsOf(parse('0[tr] 1 2 3 ||'))[0], rewrite('0[tr] 1 2 3 ||')], [null, '| 0 1 2 3 ||'])
  assertEq('X[T] stays', [ornamentsOf(parse('X[T] 1 2 3 ||'))[0], rewrite('X[T] 1 2 3 ||')], [['tongueT'], '| X[T] 1 2 3 ||'])
  assertEq('X[tr] is dropped', [ornamentsOf(parse('X[tr] 1 2 3 ||'))[0], rewrite('X[tr] 1 2 3 ||')], [null, '| X 1 2 3 ||'])
  // A rest past four beats is several rests; a dash after it joins them into one again
  for (const body of ['0----[v] - ||', '0 - - - -[v] - ||']) {
    assertEq(`${body}: the breath stays`, [ornamentsOf(parse(body)), rewrite(body)], [[['breath']], '| 0-----[v] ||'])
  }
})

describe('text editor: the caret range of a note covers its brackets', () => {
  const ranges = (body: string) => parseFromText(body).positions.map((p) => [p.measureIdx, p.noteIdx, p.restMeasureIdx ?? null, body.slice(p.start, p.end)])
  assertEq('several brackets, a note glued on', ranges('1[2][tr][>]2[*] 3'), [[0, 0, null, '1[2][tr][>]'], [0, 1, null, '2[*]'], [0, 2, null, '3']])
  // Array index for a rest's group (data-rest-m); the lone whole rests take no data-m
  assertEq('a whole rest with a breath, then a [N] block', ranges('1 | 0---[v] | [2] | 5[tr]'),
    [[0, 0, null, '1'], [-1, 0, 1, '0---[v]'], [3, 0, null, '5[tr]']])
})

describe('a whole rest with an ornament stays its own bar', () => {
  const rest = (p: Partial<NoteObject> = {}) => [note({ degree: 0, rest: true, type: 'whole', ...p })] as MeasureArray
  assertEq('not collapsible', [isCollapsibleRest(rest()), isCollapsibleRest(rest({ ornaments: ['breath'] }))], [true, false])
  const ms = parse('1 2 3 4 | 0---[v] | 0--- | 0--- ||')
  assertEq('read', ornamentsOf(ms)[4], ['breath'])
  const text = write(ms)
  assertEq('written', text, '| 1 2 3 4 | 0---[v] | [2] |')
  assertEq('written again', [rewrite(text), ornamentsOf(parse(text))[4]], [text, ['breath']])
})

describe('the popup edit keeps only what the note may', () => {
  const old = note({ ornaments: ['trill', 'breath'] })
  assertEq('a new pitch keeps them', editedNote(old, { degree: 2 }).ornaments, ['trill', 'breath'])
  assertEq('a rest keeps the breath', editedNote(old, { rest: true }).ornaments, ['breath'])
  assertEq('a rest with none left has no field', 'ornaments' in editedNote(note({ ornaments: ['trill'] }), { rest: true }), false)
  assertEq('an X', editedNote(note({ ornaments: ['trill', 'tongueK'] }), { degree: 0 }).ornaments, ['tongueK'])
  assertEq('an update sets them', editedNote(note(), { ornaments: ['dieyin'] }).ornaments, ['dieyin'])
  assertEq('[] and undefined remove them', [[], undefined].map((ornaments) => 'ornaments' in editedNote(old, { ornaments })), [false, false])
  assertEq('a note that stays a tie gets none', 'ornaments' in editedNote(note({ tie: true }), { ornaments: ['trill'] }), false)
  assertEq('a tie given a new pitch may', editedNote(note({ tie: true }), { degree: 2, ornaments: ['trill'] }).ornaments, ['trill'])
})

console.log(`\nResults: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
