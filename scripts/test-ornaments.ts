// Dizi ornaments (src/lib/ornaments.ts): the list, the Route B brackets and the note's data.
// Run via: npx tsx scripts/test-ornaments.ts

import { ORNAMENTS, ornamentOfText, withOrnament, allowedOrnaments } from '../src/lib/ornaments'
import { serializeToText, parseFromText, editedNote, offeredOrnaments } from '../src/lib/editor'
import { isCollapsibleRest, renderJianpuSVG } from '../src/lib/renderer'
import { noteBeats } from '../src/lib/duration'
import { buildPlaybackEvents, expandRepeats, nearestNoteStart, totalBeatsOf } from '../src/lib/playback'
import { parseXMLToNoteObjects } from '../src/lib/parser'
import { DOMParser } from 'linkedom'
import { readFileSync } from 'node:fs'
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

// ── Drawing ─────────────────────────────────────────────────────────────────
// Positions are read back out of the SVG string. A text's box is an estimate from its font size.

interface Box { x1: number; x2: number; y1: number; y2: number; tag: string; s: string }

const attr = (el: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(el)?.[1]
const num = (el: string, name: string) => Number(attr(el, name))

function boxOf(el: string): Box | null {
  const tag = /^<(\w+)/.exec(el)![1]
  const b = (x1: number, x2: number, y1: number, y2: number) => ({ x1, x2, y1, y2, tag, s: el })
  if (tag === 'line') {
    return b(Math.min(num(el, 'x1'), num(el, 'x2')), Math.max(num(el, 'x1'), num(el, 'x2')), Math.min(num(el, 'y1'), num(el, 'y2')), Math.max(num(el, 'y1'), num(el, 'y2')))
  }
  if (tag === 'circle') {
    const [cx, cy, r] = [num(el, 'cx'), num(el, 'cy'), num(el, 'r')]
    return b(cx - r, cx + r, cy - r, cy + r)
  }
  if (tag === 'path') {
    // Points on each curve, not its control points: those lie well outside the ink
    const xs: number[] = [], ys: number[] = []
    for (const [, cmd, args] of attr(el, 'd')!.matchAll(/([MLQC])([^MLQC]*)/g)) {
      const n = args.match(/-?\d+(\.\d+)?/g)!.map(Number)
      const from = [xs[xs.length - 1], ys[ys.length - 1]]
      for (let i = 0; i < n.length; i += cmd === 'Q' ? 4 : 2) {
        if (cmd !== 'Q') { xs.push(n[i]); ys.push(n[i + 1]); continue }
        for (let t = 0.125; t <= 1; t += 0.125) {
          const at = (k: number) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * n[i + k] + t * t * n[i + 2 + k]
          xs.push(at(0)); ys.push(at(1))
        }
      }
    }
    return b(Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys))
  }
  if (tag === 'text') {
    const f = num(el, 'font-size')
    const content = el.replace(/<[^>]*>/g, '').replace(/&(gt|lt|amp);/g, '>')
    const cjk = /[\u3000-\u9fff]/.test(content)
    const w = attr(el, 'textLength') ? num(el, 'textLength') : [...content].reduce((sum, c) => sum + (cjk ? 1 : c === '.' ? 0.3 : 0.55), 0) * f
    const anchor = attr(el, 'text-anchor')
    const x = num(el, 'x') - (anchor === 'middle' ? w / 2 : anchor === 'end' ? w : 0)
    const y = num(el, 'y')
    return b(x, x + w, y - f * (cjk ? 0.85 : 0.73), y + f * (cjk ? 0.1 : 0))
  }
  return null
}

const elements = (svg: string) => svg.match(/<text[^>]*>.*?<\/text>|<(line|circle|path|rect)[^>]*\/>/g) ?? []
const boxes = (svg: string) => elements(svg).map(boxOf).filter((b): b is Box => !!b)
/** Every ornament drawn, in drawing order: its id and the box of all its shapes */
const orns = (svg: string) => [...svg.matchAll(/<g class="jn-orn jn-orn-(\w+)">(.*?)<\/g>/gs)].map((m) => {
  const bs = boxes(m[2])
  return {
    id: m[1], inner: m[2], x1: Math.min(...bs.map((b) => b.x1)), x2: Math.max(...bs.map((b) => b.x2)),
    y1: Math.min(...bs.map((b) => b.y1)), y2: Math.max(...bs.map((b) => b.y2)),
  }
})
const without = (svg: string) => svg.replace(/<g class="jn-orn [^>]*>.*?<\/g>/gs, '')
const overlap = (a: { x1: number; x2: number; y1: number; y2: number }, b: { x1: number; x2: number; y1: number; y2: number }) =>
  a.x1 < b.x2 - 0.01 && b.x1 < a.x2 - 0.01 && a.y1 < b.y2 - 0.01 && b.y1 < a.y2 - 0.01
/** The ornaments of `svg` touching anything else in it (the invisible rest rect aside), and each other */
function clashes(svg: string): string[] {
  const o = orns(svg)
  const rest = boxes(without(svg)).filter((b) => b.tag !== 'rect')
  const out: string[] = []
  o.forEach((a, i) => {
    for (const b of rest) if (overlap(a, b)) out.push(`${a.id} × ${b.s}`)
    for (const b of o.slice(i + 1)) if (overlap(a, b)) out.push(`${a.id} × ${b.id}`)
  })
  return out
}
/** Where the barlines stand, on a score of one line (its first one is drawn twice) */
const barlines = (svg: string) => [...new Set(boxes(without(svg)).filter((b) => b.tag === 'line' && b.x1 === b.x2).map((b) => b.x1))]
const noteTexts = (svg: string) => boxes(svg).filter((b) => b.s.includes('class="jn-note"'))
const draw = (body: string, width = 800, perLine = 0, time = '4/4') => {
  const p = parseFromText(body)
  return renderJianpuSVG(p.measures, 'C', p.timeStr ?? time, '', width, '', false, perLine)
}
const ABOVE = ['trill', 'dieyin', 'dayin', 'mordent', 'flutter', 'feizhi', 'tongueT', 'tongueK', 'tongueTK', 'harmonic', 'duoyin']
const BEFORE = ['slideUp', 'slideDown', 'runUp', 'runDown']
const AFTER = ['zengyin', 'breath']

describe('drawing: one group per ornament', () => {
  for (const [id, text] of TABLE) {
    const svg = draw(`| 1[${text}] 2 3 4 ||`)
    assertEq(`${id}: one group, clear of everything`, [orns(svg).map((o) => o.id), clashes(svg)], [[id], []])
    const [o] = orns(svg)
    if (!o) continue
    const digit = noteTexts(svg)[0]
    const side = ABOVE.includes(id) ? o.y2 <= digit.y1 && o.x1 < digit.x2 && o.x2 > digit.x1
      : BEFORE.includes(id) ? o.x2 <= digit.x1 : o.x1 >= digit.x2
    assertEq(`${id}: ${ABOVE.includes(id) ? 'above' : BEFORE.includes(id) ? 'before' : 'after'} the digit`, side, true)
    assertEq(`${id}: not a click target`, [/data-/.test(o.inner), svg.match(/data-m=/g)?.length], [false, draw('| 1 2 3 4 ||').match(/data-m=/g)?.length])
  }
  const all = draw(TABLE.map(([, t]) => `1[${t}]`).join(' ') + ' ||')
  const printed = orns(all).flatMap((o) => (o.inner.match(/<text[^>]*>.*?<\/text>/g) ?? []).map((t) => t.replace(/<[^>]*>/g, '')))
  assertEq('the only characters are tr 又 丁 飞 T K TK', printed, ['tr', '又', '丁', '飞', 'T', 'K', 'TK'])
  assertEq('a tie in the data draws none', orns(renderJianpuSVG([Object.assign([note({ degree: 5 }), note({ degree: 5, tie: true, ornaments: ['trill'] })], {}) as MeasureArray], 'C', '4/4', '', 800, '', false)), [])
})

describe('drawing: stacks', () => {
  const ids = ['trill', 'dieyin', 'dayin', 'mordent', 'flutter', 'feizhi', 'tongueT', 'harmonic', 'duoyin']
  const svg = draw(`| 1 1''[tr][又][打][~][*][飞][T][泛][剁][>] 2 3 ||`)
  const o = orns(svg)
  assertEq('stacked upwards in the table\'s order', [o.map((x) => x.id), o.every((x, i) => i === 0 || x.y2 < o[i - 1].y1)], [ids, true])
  assertEq('nothing touches', clashes(svg), [])
  const marks = boxes(without(svg)).filter((b) => (b.tag === 'circle' && b.s.includes('r="1.5"')) || b.s.includes('&gt;'))
  assertEq('above the octave dots and the accent', [marks.length, o[0].y2 <= Math.min(...marks.map((b) => b.y1))], [3, true])
  for (const body of ['| 1\'\'[tr][$] 2 3 4 ||', '| #1[tr][^] 2 3 4 ||', '| 1[2\'\'][tr][上滑] 2 3 4 ||', '| #5:3[下历][又][v] 2 3 4 ||']) {
    assertEq(`${body}: clear`, clashes(draw(body)), [])
  }
  assertEq('the fermata above is one', /<path[^>]*>\n?\s*<circle[^>]*r="1.2"/.test(draw(`| 1''[tr][$] 2 3 4 ||`)), true)
})

describe('drawing: a line makes room', () => {
  const clear = (label: string, body: string, width = 800, perLine = 0) => assertEq(label, clashes(draw(body, width, perLine)), [])
  clear('at the first line\'s start, under the header', '| 1[tr][又][打][~] 2 3 4 ||')
  clear('at a later line\'s start, under the number', '| 1 2 3 4 | 1\'[tr][又] 2 3 4 ||', 800, 1)
  clear('under a volta label', '| 1 2 3 4 | {1} 1[tr] 2 3 4 | {2} 1[上滑][飞][T][v] 2 3 4 ||')
  clear('under a volta line mid-line', '| 1 2 3 4 | {1} 1 2 3[tr][又][打][~] 4 ||')
  clear('under the hairpin of the line above', '| < 1 2 3 4 | 1 2 3[tr][又][打][~][*] 4 ||', 800, 1)
  clear('under chord rows and dots of the line above', '| 1,,:3,, 2 3 4 | 1 2 3[tr][又][打][~][*] 4 ||', 800, 1)
  const y = (svg: string) => noteTexts(svg).map((b) => num(b.s, 'y'))
  assertEq('a single mark mid-line moves nothing', y(draw('| 1 2[tr] 3 4 | 1 2 3 4 ||', 800, 1)), y(draw('| 1 2 3 4 | 1 2 3 4 ||', 800, 1)))
  assertEq('a tall stack at a line\'s start moves that line down', y(draw('| 1[tr][又][打][~] 2 3 4 ||'))[0] > y(draw('| 1 2 3 4 ||'))[0], true)
  for (const d of ['Fine', 'D.C.']) {
    clear(`${d} and a stack on the last note`, `| 1 2 3 4[tr][又] &${d === 'Fine' ? 'fine' : 'dc'} ||`)
    clear(`${d} and a breath`, `| 1 2 3 4/[v] 4/ &${d === 'Fine' ? 'fine' : 'dc'} ||`)
  }
  clear('a Segno sign over a stack', '| &segno 1[tr][又] 2 3 4 ||')
  clear('a whole rest\'s breath and a word', '| 0---[v] &fine ||')
})

describe('drawing: an arc clears a mark that stands beside its end', () => {
  // The least ink between a slur or tie arc and an ornament, the curve walked point by point
  const air = (svg: string) => Math.min(...[...svg.matchAll(/<path (?:class="jn-tie" )?d="M ([\d.-]+),([\d.-]+) Q [\d.-]+,([\d.-]+) ([\d.-]+),[\d.-]+" fill="none" stroke="[^"]+" stroke-width="1\.2"/g)]
    .flatMap((m) => orns(svg).map((o) => {
      const [x1, y, cy, x2] = [m[1], m[2], m[3], m[4]].map(Number)
      return Math.min(...Array.from({ length: 101 }, (_, i) => {
        const t = i / 100
        const px = x1 + t * (x2 - x1), py = y + 2 * t * (1 - t) * (cy - y)
        return Math.hypot(Math.max(o.x1 - px, 0, px - o.x2), Math.max(o.y1 - py, 0, py - o.y2)) - 0.6
      }))
    })))
  assertEq('a mark just after the arc ends', air(draw('~3 1// ( 2// 3// ) 4\'\'//[~] ||')) > 0.3, true)
  assertEq('a mark just before the arc starts', air(draw('~3 4\'//[飞] ( 2// 3// ) ||')) > 0.3, true)
  const arcY = (body: string) => /<path d="M [\d.]+,([\d.]+)/.exec(draw(body))![1]
  assertEq('a mark beside it that does not reach it leaves it where it is',
    arcY('~3 1// ( 2// 3// ) 4//[~] ||'), arcY('~3 1// ( 2// 3// ) 4// ||'))
})

describe('drawing: slurs, ties and tuplets clear the stack', () => {
  for (const body of [
    '| ( 1 2[tr][又][打] 3 ) 4 ||', '| ( 1\'\'[tr] 2 ) 3 4 ||', '| ( 5/[tr] 5/ ) 1 2 3 ||',
    '| ~3 1[又] 2[tr][飞] 3 1 2 ||', '| ~3 1/[v] 2/[上滑] 3/[v] 1 2 3 ||', '| {1} ( 1 2[tr][又][打][~][*] ) 3 4 ||',
  ]) assertEq(`${body}: clear`, clashes(draw(body)), [])
  assertEq('a slur on the next line', clashes(draw('| 1 2 3 ( 4 | 1[tr][又][打] ) 2 3 4 ||', 800, 1)), [])
})

describe('drawing: wide marks on neighbouring short notes', () => {
  const beat = (mark: string, len: string) => `1${len}[${mark}] 2${len}[${mark}] 3${len}[${mark}]`
  for (const mark of ['~', 'TK', '又', 'tr']) {
    for (const len of ['//', '///']) {
      const body = `| ~3 ${beat(mark, len)} ~3 ${beat(mark, len)} | ~3 ${beat(mark, len)} ||`
      assertEq(`[${mark}] on triplet ${len}: none touches the next`, [orns(draw(body)).length, clashes(draw(body))], [9, []])
    }
  }
  const wavy = orns(draw(`| ~3 ${beat('~', '//')} ||`))
  assertEq('neighbouring wavy lines do not read as one', wavy.slice(1).every((o, i) => o.x1 - wavy[i].x2 >= 2), true)
  const width = (body: string) => orns(draw(body)).map((o) => +(o.x2 - o.x1).toFixed(2))
  assertEq('where they fit they keep their size', [width('| 1//[~] 2//[TK] 3//[~] 4// 1 2 3 ||'), width('| 1 2 | 1//[~] ||')], [[12, 11, 12], [12]])
  assertEq('across a line break nothing is narrowed', orns(draw('| 1//[~] | 1//[~] ||', 800, 1)).map((o) => +(o.x2 - o.x1).toFixed(2)), [12, 12])
})

describe('drawing: before and after marks take their own room', () => {
  const bar = (mark: string) => `| 1// 2//${mark} 3// 4// 1// 2// 3// 4// 1 2 ||`
  const plain = draw(bar(''))
  const x = (svg: string) => noteTexts(svg).map((b) => b.x1)
  for (const [id, text] of TABLE.filter(([id]) => !ABOVE.includes(id))) {
    const svg = draw(bar(`[${text}]`))
    const o = orns(svg)[0]
    if (!o) { assertEq(`${id}: drawn`, false, true); continue }
    const d = noteTexts(svg)
    assertEq(`${id}: between its neighbours`, [clashes(svg), BEFORE.includes(id) ? o.x1 >= d[0].x2 : o.x2 <= d[2].x1], [[], true])
    // Only what the note needs: earlier notes stay, later ones all move by the same
    const moved = x(svg).map((v, i) => v - x(plain)[i])
    assertEq(`${id}: only the note's own room`, [moved[0], new Set(moved.slice(2).map((v) => v.toFixed(3))).size], [0, 1])
  }
  for (const [id, text] of TABLE.filter(([id]) => BEFORE.includes(id))) {
    const svg = draw(`| 1 2 3 4 | 1[${text}] 2 3 4 ||`)
    assertEq(`${id}: at a bar's start it stands clear of the barline`, orns(svg)[0].x1 - barlines(svg)[1] >= 2, true)
  }
  assertEq('a quarter note has the room already', x(draw('| 1[v] 2[赠] 3 4 ||')), x(draw('| 1 2 3 4 ||')))
  assertEq('an above mark takes no width', x(draw('| 1//[tr] 2//[TK] 3// 4// ||')), x(draw('| 1// 2// 3// 4// ||')))
  // A group's underline and bracket begin at its first note and end at its last: the room sits outside
  const spans = (svg: string, y: (b: Box) => boolean) => boxes(without(svg)).filter((b) => b.tag === 'line' && b.y1 === b.y2 && y(b)).map((b) => +(b.x2 - b.x1).toFixed(3))
  const under = (b: Box) => b.y1 > num(noteTexts(draw('| 1 ||'))[0].s, 'y') - 1
  assertEq('a lone eighth\'s underline keeps its length', spans(draw('| 1/[上历] 2 3 ||'), under), spans(draw('| 1/ 2 3 ||'), under))
  assertEq('a tuplet bracket keeps its span', spans(draw('| 1 ~3 1[上滑] 2 3[v] ||'), (b) => !under(b)), spans(draw('| 1 ~3 1 2 3 ||'), (b) => !under(b)))
  // 赠音 hangs on the note's end; the breath stands after it
  const digitEnd = (svg: string) => num(noteTexts(svg)[0].s, 'x') + 10.8
  const tail = draw('| 1[赠][v] 2 3 4 ||')
  assertEq('赠音 beside the digit, the breath after it', [orns(tail)[0].x1 - digitEnd(tail) < 2, orns(tail)[1].x1 >= orns(tail)[0].x2, clashes(tail)], [true, true, []])
  const held = draw('| 1---[赠] ||')
  const dashes = boxes(held).filter((b) => b.s.endsWith('>-</text>'))
  assertEq('赠音 after the last dash of a held note', [orns(held)[0].x1 >= num(dashes[2].s, 'x') + 8, clashes(held)], [true, []])
  const rest = draw('| 0---[v] | 1 2 3 4 ||')
  const zeros = boxes(rest).filter((b) => b.tag === 'text' && b.s.endsWith('>0</text>'))
  assertEq('a whole rest breathes after its last 0', [orns(rest).length, orns(rest)[0]?.x1 >= zeros[3].x2, clashes(rest)], [1, true, []])
  for (const t of ['6/8', '5/8', '3/16', '16/16', '12/8']) assertEq(`and in ${t}`, clashes(draw('| 0---[v] | 0--- ||', 800, 0, t)), [])
})

describe('drawing: 赠音 and 换气 come at the end of a held note', () => {
  const y = (b: Box) => num(b.s, 'y')
  /** Each ornament with the index of the note text it follows on its line (a held note's own dashes are not note texts) */
  const after = (body: string, width = 800, perLine = 0) => {
    const svg = draw(body, width, perLine)
    const d = noteTexts(svg)
    return [orns(svg).map((o) => `${o.id}@${d.reduce((at, b, i) => b.x1 < o.x1 && o.y1 > y(b) - 60 && o.y2 < y(b) + 5 ? i : at, -1)}`), clashes(svg)]
  }
  assertEq('over a barline', after('| 1--- | -[v] 2 3 4 ||'), [['breath@1'], []])
  assertEq('over a line break', after('| 1--- | -[v] 2 3 4 ||', 800, 1), [['breath@1'], []])
  assertEq('an arc over a barline', after('| 1 2 3 ( 5 | 5[赠] ) 2 3 4 ||'), [['zengyin@4'], []])
  assertEq('a short tie', after('| ( 5/[v] 5/ ) 1 2 3 ||'), [['breath@1'], []])
  assertEq('through several bars', after('| 1--- | ---- | --[赠][v] 2 3 ||'), [['zengyin@2', 'breath@2'], []])
  assertEq('the other signs stay on the struck note', after('| 2 1[tr][上滑][v]- | - 2 3 4 ||'), [['trill@1', 'slideUp@0', 'breath@2'], []])
  assertEq('a short last piece makes the room', after('| 1 2 3 ( 5 | 5//[赠][v] ) 2// 3/ 3 4 5 ||'), [['zengyin@4', 'breath@4'], []])
  assertEq('before a repeat end', after('| 1--- | 2 3 4 5- | -[v] :| 1 ||'), [['breath@5'], []])
  // A rest or a [N] block ends the hold, and a tie left behind it carries nothing
  const n = (over: Partial<NoteObject>) => note({ degree: 5, ornaments: ['breath'], ...over })
  const loose = (...bars: Measure[]) => orns(renderJianpuSVG(bars, 'C', '4/4', '', 800, '', false)).map((o) => o.x1 < 60)
  assertEq('not over a rest', loose([n({}), n({ degree: 0, rest: true, ornaments: undefined }), n({ tie: true })] as MeasureArray), [true])
  assertEq('not over a [N] block', loose([n({})] as MeasureArray, { _multiRest: 2 }, [n({ tie: true })] as MeasureArray), [true])
})

describe('drawing: the breath stands midway to the next digit or the barline', () => {
  // `end` and `next` in px: where the last ink before the breath ends, where the next digit or line begins
  const midway = (label: string, body: string, end: (svg: string) => number, next: (svg: string) => number, width = 800, perLine = 0) => {
    const svg = draw(body, width, perLine)
    const o = orns(svg).find((b) => b.id === 'breath')!
    assertEq(label, [+((o.x1 + o.x2) / 2 - (end(svg) + next(svg)) / 2).toFixed(2), clashes(svg)], [0, []])
  }
  const x = (i: number) => (svg: string) => num(noteTexts(svg)[i].s, 'x')
  const inkEnd = (i: number) => (svg: string) => x(i)(svg) + 10.8
  const texts = (char: string) => (svg: string) => boxes(svg).filter((b) => b.s.endsWith(`>${char}</text>`)).map((b) => num(b.s, 'x'))
  const barline = (k: number) => (svg: string) => barlines(svg)[k]
  midway('a quarter', '| 1 2[v] 3 4 ||', inkEnd(1), x(2))
  midway('on a stretched line', '| 1 2[v] 3 4 | 1 2 3 4 ||', inkEnd(1), x(2), 800, 2)
  midway('before an accidental', '| 1 2[v] #3 4 ||', inkEnd(1), x(2))
  midway('before a grace note', '| 1 2[v] #3[2] 4 ||', inkEnd(1), (svg) => num(boxes(svg).find((b) => b.s.includes('font-size="11"'))!.s, 'x'))
  midway('before a slide', '| 1 2[v] 3[上滑] 4 ||', inkEnd(1), x(2))
  midway('before a barline', '| 1 2 3 4[v] | 1 ||', inkEnd(3), barline(1))
  midway('after a duration dot', '| 1 2.[v] 3/ 4 ||', (svg) => inkEnd(1)(svg) + 5, x(2))
  midway('after a last dash', '| 1---[v] | 1 ||', (svg) => texts('-')(svg)[2] + 10.8, barline(1))
  midway('after the last tie of a held note', '| 1--- | -[v] 2 3 4 ||', inkEnd(1), x(2))
  midway('after a whole rest\'s last 0', '| 0---[v] | 1 ||', (svg) => texts('0')(svg)[3] + 10.8, barline(1))
  midway('before the dots of a repeat end', '| 1 2 3 4[v] :| 1 ||', inkEnd(3), (svg) => Math.min(...boxes(svg).filter((b) => b.s.includes('r="2"')).map((b) => b.x1)))
  // No room to stand midway: at least 1px to the digit before, and inside its own slot
  const tight = draw('| 1// 2//[v] 3// 4// 1 2 3 ||')
  const [o] = orns(tight)
  assertEq('in a narrow slot it keeps clear of both', [o.x1 - inkEnd(1)(tight) >= 1 - 1e-6, x(2)(tight) - 2 - o.x2 >= 1 - 1e-6], [true, true])
})

// ── Playback ────────────────────────────────────────────────────────────────

const U = 0.125
const played = (body: string, key = 'C') => {
  const ms = parse(body)
  return buildPlaybackEvents(expandRepeats(ms), ms, key, '4/4')
}
const r6 = (x: number) => +x.toFixed(6)
/** [start, length, MIDI] of every event */
const heard = (body: string, key = 'C') => played(body, key).map((e) => [r6(e.startBeat), r6(e.durBeats), e.midi])
/** `count` 32nds of a trill from `at` between `main` and `up`; the last one lasts `last` */
const trill = (at: number, main: number, up: number, count: number, last = U) =>
  Array.from({ length: count }, (_, k) => [at + k * U, k === count - 1 ? last : U, k % 2 ? up : main])

describe('playback: the four ornaments on a quarter in C', () => {
  assertEq('颤音: 32nds, on the note at both ends', heard('| 1[tr] 2 ||'), [...trill(0, 60, 62, 7, 2 * U), [1, 1, 62]])
  assertEq('叠音: the upper neighbour, then the note', heard('| 1[又] 2 ||'), [[0, U, 62], [U, 1 - U, 60], [1, 1, 62]])
  assertEq('打音: the lower neighbour, then the note', heard('| 1[打] 2 ||'), [[0, U, 59], [U, 1 - U, 60], [1, 1, 62]])
  assertEq('波音: note, upper, note', heard('| 1[~] 2 ||'), [[0, U, 60], [U, U, 62], [2 * U, 1 - 2 * U, 60], [1, 1, 62]])
})

describe('playback: the neighbour is a step of the key\'s scale', () => {
  assertEq('3 → 4, a semitone', heard('| 3[又] ||')[0], [0, U, 65])
  assertEq('7 → the next octave\'s 1', heard('| 7[又] ||')[0], [0, U, 72])
  assertEq('1 ← the octave below\'s 7', heard('| 1\'[打] ||')[0], [0, U, 71])
  assertEq('in the opening key D', heard('| 3[又] ||', 'D')[0], [0, U, 67])
  assertEq('after a mid-piece 1=D', heard('| 1 2 3 4 | 1=D 3[tr] ||').slice(4, 6), [[4, U, 66], [4 + U, U, 67]])
  assertEq('#4: up to 5, down to 3', [heard('| #4[又] ||'), heard('| #4[打] ||')].map((e) => e[0][2]), [67, 64])
  assertEq('#3 sounds as 4: up past it to 5', heard('| #3[又] ||'), [[0, U, 67], [U, 1 - U, 65]])
  assertEq('#7 sounds as 1: up to 2', heard('| #7[又] ||')[0], [0, U, 74])
  assertEq('b1 sounds as 7: down to 6', heard('| b1[打] ||')[0], [0, U, 57])
  assertEq('b4 sounds as 3: down to 2', heard('| b4[打] ||')[0], [0, U, 62])
})

describe('playback: held, short and graced notes', () => {
  assertEq('a half tied over a barline', heard('| 3 4 ( 5-[tr] | 5- ) 6 7 ||').slice(2), [...trill(2, 67, 69, 31, 2 * U), [6, 1, 69], [7, 1, 71]])
  assertEq('a dash across the barline', heard('| 1 2 3 5[tr] | - 2 3 4 ||').slice(3, -3), trill(3, 67, 69, 15, 2 * U))
  assertEq('into a repeated bar, both passes', heard('|: 5[tr] | - :|').filter((e) => e[2] === 69).length, 2 * 7)
  assertEq('tied into the repeated bar', heard('| 1 1 1 5[tr] |: - 2 :|').slice(3, -2), trill(3, 67, 69, 15, 2 * U))
  // Bar 2 is left for the Coda on the second visit, before the dash that holds its note
  const starts = played('| 1 ||&segno | 5[tr] ||&tocoda | - 2 ||&ds | 6 ||&coda |').filter((e) => e.measureIdx === 1)
  assertEq('a jump away before the dash: only the written beat trills', [starts.length, starts.filter((e) => e.startBeat >= 5).length], [15 + 7, 7])
  assertEq('into each ending of a volta', heard('|: 1 5[tr] |{1} - 2 :|{2} - 3 ||').filter((e) => e[2] === 69).length, 2 * 7)
  assertEq('叠音 on a held note: one flick, the rest to the end', heard('| 1---[又] ||'), [[0, U, 62], [U, 4 - U, 60]])
  assertEq('an eighth still trills', heard('| 1/[tr] ||'), [[0, U, 60], [U, U, 62], [2 * U, 2 * U, 60]])
  assertEq('a dotted 16th is too short for 颤音, long enough for 波音', [heard('| 1.//[tr] ||'), heard('| 1.//[~] ||').length], [[[0, 3 * U, 60]], 3])
  assertEq('a 16th: 叠音 sounds, 波音 does not', [heard('| 1//[又] ||'), heard('| 1//[~] ||')], [[[0, U, 62], [U, U, 60]], [[0, 2 * U, 60]]])
  assertEq('a 32nd sounds plain', ['tr', '又', '打', '~'].map((o) => heard(`| 1///[${o}] ||`)), Array(4).fill([[0, U, 60]]))
  assertEq('a triplet eighth: too short for 颤音 and 波音, not for 打音',
    ['tr', '~', '打'].map((o) => heard(`| ~3 1/[${o}] 2/ 3/ ||`).length), [3, 3, 4])
  assertEq('a short note tied long trills', heard('| ( 5///[tr] | 5 ) ||').length, 9)
  assertEq('grace note, then 叠音, then the note', heard('| 1[5][又] 2 ||'), [[0, U, 67], [U, U, 62], [2 * U, 1 - 2 * U, 60], [1, 1, 62]])
  assertEq('grace note takes its share before the trill', heard('| 1[5][tr] ||'), [[0, U, 67], ...trill(U, 60, 62, 7)])
  assertEq('a grace note leaving no room', heard('| 1//[5][又] ||'), [[0, U, 67], [U, U, 60]])
})

describe('playback: which one, chords, and everything else unchanged', () => {
  assertEq('颤音 wins', heard('| 1[又][tr] ||'), heard('| 1[tr] ||'))
  assertEq('叠音 before 打音 before 波音', [heard('| 1[~][打][又] ||'), heard('| 1[~][打] ||')], [heard('| 1[又] ||'), heard('| 1[打] ||')])
  assertEq('chord notes sound with the note and are held through', heard('| 5:3[~] 1 ||'),
    [[0, U, 67], [0, 1, 64], [U, U, 69], [2 * U, 1 - 2 * U, 67], [1, 1, 60]])
  assertEq('chord notes held through a tied trill', heard('| 5:3[tr] - 1 ||').filter((e) => e[2] === 64), [[0, 2, 64]])
  const ev = played('| 5:3[tr] - 1 ||')
  assertEq('every part carries the note\'s indexes', ev.slice(0, -1).every((e) => e.measureIdx === 0 && e.noteIdx === 0), true)
  assertEq('events stay in start order', ev.every((e, i) => i === 0 || e.startBeat >= ev[i - 1].startBeat), true)
  for (const o of ORNAMENTS.map((x) => x.text).filter((t) => !['tr', '又', '打', '~'].includes(t))) {
    assertEq(`[${o}] changes no event`, played(`| 1[${o}] 2 3 4 ||`), played('| 1 2 3 4 ||'))
  }
  assertEq('an X is struck once', heard('| X[*] ||'), [[0, 1, null]])
  const all = '| 1[tr] 2[又] 3[打] 4[~] | 5-[tr] 6[5][又] 7[~] ||'
  const plain = '| 1 2 3 4 | 5- 6[5] 7 ||'
  assertEq('total length', totalBeatsOf(played(all)), totalBeatsOf(played(plain)))
})

describe('playback: seeking to an ornamented note', () => {
  const ev = played('|: 1 5[tr] - 1 :|')
  assertEq('its start, from anywhere inside it', [0, 1, 1.3, 2.2, 2.9].map((b) => nearestNoteStart(ev, 0, 1, b)), Array(5).fill(1))
  assertEq('the second pass', nearestNoteStart(ev, 0, 1, 6.5), 5)
  assertEq('波音 and 叠音 too', [nearestNoteStart(played('| 1 2[~] ||'), 0, 1, 1.9), nearestNoteStart(played('| 1 2[5][又] ||'), 0, 1, 1.9)], [1, 1])
})

const xmlNote = (inner: string, rest = false, type = 'quarter', duration = 2) =>
  `<note>${rest ? '<rest/>' : '<pitch><step>C</step><octave>4</octave></pitch>'}<duration>${duration}</duration><type>${type}</type>${inner}</note>`
const words = (text: string, extra = '') => `<direction><direction-type><words>${text}</words></direction-type>${extra}</direction>`
const nots = (inner: string) => `<notations>${inner}</notations>`
/** The measures of a one-part score whose bars hold these children */
const imported = (...bars: string[]) => parseXMLToNoteObjects(new DOMParser().parseFromString(
  `<?xml version="1.0"?><score-partwise><part id="P1">${bars.map((b, i) =>
    `<measure number="${i + 1}">${i ? '' : '<attributes><divisions>2</divisions></attributes>'}${b}</measure>`).join('')}</part></score-partwise>`,
  'text/xml') as unknown as Document)

describe('MusicXML: each mapping', () => {
  const cases: [string, string, Ornament][] = [
    ['ornaments', 'trill-mark', 'trill'], ['ornaments', 'mordent', 'mordent'], ['ornaments', 'inverted-mordent', 'mordent'],
    ['technical', 'double-tongue', 'tongueTK'], ['technical', 'harmonic', 'harmonic'],
    ['articulations', 'breath-mark', 'breath'], ['articulations', 'scoop', 'slideUp'], ['articulations', 'plop', 'slideDown'],
  ]
  for (const [box, tag, id] of cases) {
    assertEq(`<${box}><${tag}>`, ornamentsOf(imported(xmlNote(nots(`<${box}><${tag}/></${box}>`)))), [[id]])
  }
  assertEq('a harmonic that only gives a touching pitch',
    ornamentsOf(imported(xmlNote(nots('<technical><harmonic><touching-pitch/></harmonic></technical>')))), [['harmonic']])
  for (const [word, id] of [['又', 'dieyin'], ['丁', 'dayin'], ['扌', 'dayin'], ['飞', 'feizhi']] as const) {
    const ms = imported(xmlNote('') + words(word) + xmlNote('') + xmlNote(''))
    assertEq(`the word ${word} goes to the next note`, ornamentsOf(ms), [null, [id], null])
    assertEq(`${word} is no direction or dynamic`, [(ms[0] as MeasureArray)._directions, (ms[0] as MeasureArray)._dynamic], [[], ''])
  }
})

describe('MusicXML: where a word lands', () => {
  assertEq('only the exact word', ornamentsOf(imported(words('又来') + words('tr') + xmlNote(''))), [null])
  assertEq('nothing left in its bar: dropped', ornamentsOf(imported(xmlNote('') + words('又'), xmlNote(''))), [null, null])
  assertEq('past a rest and a grace note', ornamentsOf(imported(words('又') + xmlNote('', true)
    + '<note><grace/><pitch><step>D</step><octave>4</octave></pitch><type>eighth</type></note>' + xmlNote(''))), [null, ['dieyin']])
  assertEq('another staff\'s word', ornamentsOf(imported(words('又', '<staff>2</staff>') + xmlNote('<voice>1</voice><staff>1</staff>'))), [null])
  assertEq('another voice\'s word', ornamentsOf(imported(words('又', '<voice>2</voice>') + xmlNote('<voice>1</voice>'))), [null])
  assertEq('two words, one note', ornamentsOf(imported(words('飞') + words('又') + xmlNote(''))), [['dieyin', 'feizhi']])
})

describe('MusicXML: ties, split values, rests and X', () => {
  const tie = (type: string) => `<tie type="${type}"/>`
  const orn = (tags: string) => nots(`<ornaments>${tags}</ornaments>`)
  const breath = nots('<articulations><breath-mark/></articulations>')
  assertEq('a double-dotted half is split: only the first piece',
    ornamentsOf(imported(xmlNote('<dot/><dot/>' + orn('<trill-mark/>') + breath, false, 'half', 7))), [['trill', 'breath'], null])
  const split = ornamentsOf(imported(xmlNote(orn('<trill-mark/>'), false, 'half', 4).replace('<type>half</type>', '<type>half</type><dot/><dot/>')))
  assertEq('…and no empty lists', split, [['trill'], null])
  const tied = imported(xmlNote(tie('start') + orn('<trill-mark/>')), words('又') + xmlNote(tie('stop') + tie('start') + breath), xmlNote(tie('stop') + orn('<mordent/>')))
  assertEq('a tied note keeps none: they go to the struck note', ornamentsOf(tied), [['trill', 'dieyin', 'mordent', 'breath'], null, null])
  assertEq('a rest keeps only the breath', ornamentsOf(imported(xmlNote(orn('<trill-mark/>') + breath, true))), [['breath']])
  const x = '<note><unpitched/><duration>2</duration><type>quarter</type>'
    + nots('<ornaments><trill-mark/></ornaments><technical><double-tongue/></technical>') + '</note>'
  assertEq('an X keeps what needs no pitch', ornamentsOf(imported(x)), [['tongueTK']])
  assertEq('a tie after a silent bar takes nothing back', ornamentsOf(imported(xmlNote(''), '', xmlNote(tie('stop') + breath))), [null, null, null])
  const two = imported(xmlNote(nots('<slur type="start"/>') + orn('<trill-mark/>') + nots('<articulations><accent/><breath-mark/></articulations>')
    + nots('<technical><double-tongue/></technical>')) + xmlNote(nots('<slur type="stop"/>')))
  assertEq('several <notations> blocks', [ornamentsOf(two), notes(two)[0].articulation, notes(two)[0].slurStart],
    [[['trill', 'tongueTK', 'breath'], null], 'accent', true])
  assertEq('a chord member\'s ornament', ornamentsOf(imported(xmlNote('') + xmlNote(orn('<trill-mark/>')).replace('<note>', '<note><chord/>'))), [['trill']])
})

describe('MusicXML: tests/test_ornaments.xml', () => {
  const xml = readFileSync(new URL('../tests/test_ornaments.xml', import.meta.url), 'utf8')
  const ms = parseXMLToNoteObjects(new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document)
  assertEq('bar by bar', ms.map((m) => Array.from(m as MeasureArray, (n) => (n.ornaments ?? []).map((o) => ORNAMENTS.find((x) => x.id === o)!.text).join('+') || '-').join(' ')), [
    'tr ~ ~ TK', '泛 v 上滑 下滑', '又 打 打 飞', '- tr+v', '- -', 'tr+v - -', 'tr+TK+v - v ~',
  ])
  const text = serializeToText(ms, 'C', '4/4', '')
  assertEq('through the text editor unchanged', ornamentsOf(parseFromText(text).measures), ornamentsOf(ms))
})

describe('playback: a trill\'s speed follows the written tempo', () => {
  const at = (body: string, tempo?: number) => {
    const ms = parse(body)
    return buildPlaybackEvents(expandRepeats(ms), ms, 'C', '4/4', tempo)
  }
  // The note length closest to 12 notes a second
  for (const [tempo, len] of [[30, 1 / 16], [40, 1 / 16], [60, 1 / 12], [90, 1 / 8], [120, 1 / 6], [130, 1 / 6], [150, 1 / 4], [180, 1 / 4], [300, 1 / 4]] as const) {
    const ev = at('| 1[tr] 2 ||', tempo)
    const slots = Math.round(1 / len)
    const count = slots % 2 ? slots : slots - 1
    assertEq(`tempo ${tempo}: ${slots} to the beat, note at both ends`, [ev.length - 1, r6(ev[0].durBeats), ev[0].midi, ev[ev.length - 2].midi], [count, r6(len), 60, 60])
    assertEq(`tempo ${tempo}: the length is the note's own`, [r6(ev[ev.length - 2].startBeat + ev[ev.length - 2].durBeats), ev[ev.length - 1].startBeat], [1, 1])
  }
  assertEq('no tempo: a 32nd', at('| 1[tr] 2 ||'), at('| 1[tr] 2 ||', 90))
  assertEq('a tempo of 0 is none', at('| 1[tr] 2 ||', 0), at('| 1[tr] 2 ||'))
  // At least 4 notes' worth of that length, else of a 32nd
  assertEq('an eighth at 120 and 180, too short for that: 32nds', [at('| 1/[tr] ||', 120), at('| 1/[tr] ||', 180)], Array(2).fill(at('| 1/[tr] ||')))
  assertEq('a triplet quarter at 180 too', at('| ~3 1[tr] 2 3 ||', 180), at('| ~3 1[tr] 2 3 ||'))
  assertEq('a 16th at 120 is too short for either', at('| 1//[tr] ||', 120).length, 1)
  assertEq('an eighth at 40 has 8 slots', at('| 1/[tr] ||', 40).length, 7)
  assertEq('a 16th at 40 has 4', at('| 1//[tr] ||', 40).length, 3)
  for (const o of ['又', '打', '~']) {
    for (const tempo of [40, 180]) assertEq(`[${o}] keeps its 32nd at ${tempo}`, at(`| 1[${o}] 2 ||`, tempo), at(`| 1[${o}] 2 ||`))
  }
  assertEq('nothing else moves with the tempo', at('| 1[5] 2:4 ( 3 | 3 ) 4 ||', 40), at('| 1[5] 2:4 ( 3 | 3 ) 4 ||'))
  const ev = at('|: 1 5[tr] - 1 :|', 60)
  assertEq('one occurrence to seek to', [1, 1.95, 2.9].map((b) => nearestNoteStart(ev, 0, 1, b)), [1, 1, 1])
  assertEq('its events follow each other', ev.every((e, i) => i === 0 || e.startBeat >= ev[i - 1].startBeat), true)
})

describe('popup: the ornaments offered for the note as edited', () => {
  const all = ORNAMENTS.map((o) => o.id)
  const x: Ornament[] = ['flutter', 'tongueT', 'tongueK', 'tongueTK', 'breath']
  assertEq('a note', offeredOrnaments(note(), {}), all)
  assertEq('a note turned into a rest', offeredOrnaments(note(), { rest: true }), ['breath'])
  assertEq('a rest', offeredOrnaments(note({ rest: true, degree: 0 }), {}), ['breath'])
  assertEq('a rest turned into a note', offeredOrnaments(note({ rest: true, degree: 0 }), { rest: false, degree: 1 }), all)
  assertEq('an X', offeredOrnaments(note({ degree: 0 }), { degree: 0, rest: false }), x)
  assertEq('an X given a degree', offeredOrnaments(note({ degree: 0 }), { degree: 3 }), all)
  assertEq('a held note', offeredOrnaments(note({ tie: true }), { degree: 1, octave: 0, accidental: '' }), [])
  assertEq('a held note given a new pitch', offeredOrnaments(note({ tie: true }), { degree: 2 }), all)
})

console.log(`\nResults: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
