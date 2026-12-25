// Line breaks, double barlines and held notes: a completely blank line in the text editor starts a new
// line on the page, a bare `||` ends a section with two thin lines, and a dash with a length (`-.`, `-/`)
// holds the note before it for that long.
// Run via: npx tsx scripts/test-line-breaks.ts

import { computeOrigIdxMap, parseFromText, serializeToText, withNoteEdited } from '../src/lib/editor'
import { parseXMLToNoteObjects, transposeNoteObjects } from '../src/lib/parser'
import { parseABC } from '../src/lib/abcParser'
import { buildPlaybackEvents, expandRepeats } from '../src/lib/playback'
import { DOMParser } from 'linkedom'
import { renderJianpuSVG } from '../src/lib/renderer'
import { noteBeats } from '../src/lib/duration'
import { scoreArcs } from '../src/lib/slurs'
import { mergeOcrResults, normalizeOcrText } from '../src/lib/vision/utils'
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

const HEADER = 'Key: C   Time: 4/4'
const parse = (body: string) => parseFromText(`${HEADER}\n${body}`)
// Which bars / blocks start a new line
const breaks = (ms: Measure[]) => ms.flatMap((m, i) => ((m as { _lineBreak?: true })._lineBreak ? [i] : []))
const breaksOf = (body: string) => breaks(parse(body).measures)
const write = (p: ReturnType<typeof parseFromText>) => serializeToText(p.measures, p.keyStr, p.timeStr, p.tempoStr, p.titleStr)
const bodyOf = (text: string) => text.slice(text.indexOf('\n') + 1)
const saved = (body: string) => bodyOf(write(parse(body)))
const shape = (ms: Measure[]) => ms.map((m) => (Array.isArray(m) ? m.length : `[${m._multiRest}]`))

const BAR = '1 2 3 4'
const bars = (n: number) => Array(n).fill(BAR).join(' | ')

describe('parseFromText: where a blank line breaks', () => {
  assertEq('between two bars', breaksOf('| 1 2 3 4 |\n\n| 5 6 7 1 ||'), [1])
  assertEq('a line of spaces is blank', breaksOf('| 1 2 3 4 |\n  \t \n| 5 6 7 1 ||'), [1])
  assertEq('CRLF text', breaksOf('| 1 2 3 4 |\r\n\r\n| 5 6 7 1 ||'), [1])
  assertEq('three blank lines are one break', breaksOf('| 1 2 3 4 |\n\n\n\n| 5 6 7 1 ||'), [1])
  assertEq('one Enter is none', breaksOf('| 1 2 3 4 |\n| 5 6 7 1 ||'), [])
  assertEq('after the header, before the first bar', breaksOf('\n\n| 1 2 3 4 | 5 6 7 1 ||'), [])
  assertEq('a header with a blank line before the body', breaks(parseFromText('Title: a\n\nKey: C\n\n| 1 | 2 ||').measures), [])
  assertEq('after the last bar', breaksOf('| 1 2 3 4 | 5 6 7 1 ||\n\n\n'), [])
  assertEq('inside a bar', breaksOf('| 1 2\n\n3 4 | 5 6 7 1 ||'), [])
  assertEq('inside a bar, before a held dash', breaksOf('| 1 2 3\n\n- | 5 6 7 1 ||'), [])
  assertEq('inside a bar, before a mark that stands at its end', ['[>]', ')', '&ds', '!'].map((mark) => breaksOf(`| 1 2 3 4\n\n${mark} | 5 6 7 1 ||`)), [[], [], [], []])
  assertEq('barline before the blank only', breaksOf('1 2 3 4 |\n\n5 6 7 1'), [1])
  assertEq('barline after the blank only', breaksOf('1 2 3 4\n\n| 5 6 7 1'), [1])
  assertEq('a bar that starts with a dash', breaksOf('| 1 2 3 4 |\n\n- - - - ||'), [1])
  assertEq('before a [N] block', breaksOf('| 1 2 3 4 |\n\n[3] | 1 ||'), [1])
  assertEq('after a [N] block', breaksOf('| 1 | [3]\n\n1 2 ||'), [2])
  assertEq('before and after `:|`', [breaksOf('|: 1 2 3 4\n\n:| 5 ||'), breaksOf('|: 1 2 3 4 :|\n\n|: 5 :|')], [[1], [1]])
})

describe('what is written before a bar\'s first note stays with that bar', () => {
  const m = parse('| 1 2 3 4 |\n\n|: {1} 1=D @3/4 &mf < 5 6 7 :| 1 ||').measures[1] as Extract<Measure, unknown[]>
  assertEq('repeat, volta, key, meter, dynamic, hairpin', [m._lineBreak, m._repeatStart, m._volta, m._key, m._timeSig, m._dynamic, m._wedge], [true, true, 1, 'D', '3/4', 'mf', 'cresc'])
  const early = parse('| 1 2 3 4 |: {1}\n\n&mf 5 6 7 1 :| 1 ||').measures[1] as Extract<Measure, unknown[]>
  assertEq('a blank line after those marks still breaks before their bar', [early._lineBreak, early._repeatStart, early._volta, early._dynamic], [true, true, 1, 'mf'])
})

describe('saving', () => {
  const text = '| 1 2 3 4\n\n| 5 6 7 1 ||'
  assertEq('one blank line before the bar', saved(text), text)
  assertEq('however it was typed', saved('1 2 3 4 |\n  \n\n\n5 6 7 1'), text)
  for (const body of [
    '| 1 2 3 4 |\n\n|: {1} 1=D @3/4 &mf < 5 6 7 :| ! 1 ||',
    '|: 1 2 3 4 :|\n\n|: 5 :|',
    '| 1 2 3 4 ||&ds\n\n| 5 ||',
    '| ( 1 2 3 4\n\n| 5 ) 6 7 1 ||',
    '| 1 2 3 ( 5\n\n| 5 ) 6 7 1 ||',
    '| 1 2 3 4\n\n| [4]\n\n| 1 ||',
    '| 1 |\n\n&f [4] | 1 ||',
    '| 1 |\n\n{1} [2] | 1 ||',
    '| 1 | [4]\n\n:|',
    '| 1 | 0---\n\n| 0--- ||',
  ]) {
    const once = write(parse(body))
    assertEq(`${JSON.stringify(body)} settles`, write(parseFromText(once)), once)
    assertEq(`${JSON.stringify(body)} keeps its breaks`, breaks(parseFromText(once).measures), breaks(parse(body).measures))
  }
})

describe('a break cuts a run of silent bars', () => {
  const blocks = parse('[2]\n\n[3]').measures
  assertEq('[2] and [3] stay two blocks', [shape(blocks), breaks(blocks)], [['[2]', '[3]'], [1]])
  const rests = parse('| 1 | 0--- |\n\n0--- | 0--- | 2 ||')
  assertEq('two rests with a break between them do not merge', saved('| 1 | 0--- |\n\n0--- | 2 ||'), '| 1 | 0---\n\n| 0--- | 2 ||')
  assertEq('a run after the break still merges, and keeps the break', saved('| 1 | 0--- |\n\n0--- | 0--- | 2 ||'), '| 1 | 0---\n\n| [2] | 2 ||')
  const svg = renderJianpuSVG(rests.measures, 'C', '4/4', '', 2000, '', false, 0)
  const restGroups = [...svg.matchAll(/data-rest-m="(\d+)"/g)].map((g) => +g[1])
  assertEq('the renderer draws the rest before the break on its own', restGroups, [1, 2])
  const dataM = [...svg.matchAll(/data-m="(\d+)"/g)].map((g) => +g[1])
  assertEq('data-m is what computeOrigIdxMap says', dataM, [...computeOrigIdxMap(rests.measures).values()])
  assertEq('data-rest-m of the caret in the run after the break', rests.positions.flatMap((p) => p.restMeasureIdx ?? []), [1, 2, 2])
  const split = parse('| 1 |\n\n[4] :|').measures
  assertEq('a block split by a closing mark keeps its break at its start', [shape(split), breaks(split)], [[1, '[3]', 1], [1]])
})

describe('the break survives transposition and a popup edit', () => {
  const ms = parse('| 1 2 3 4 |\n\n| 5 6 7 1 |\n\n[3] | 1 ||').measures
  assertEq('transposition', breaks(transposeNoteObjects(ms, 'C', 'D')), [1, 2])
  assertEq('popup edit', breaks(withNoteEdited(ms, 1, 0, { degree: 2 })), [1, 2])
})

describe('the caret positions do not move', () => {
  const text = `${HEADER}\n| 1 2 |\n\n\n| 3 4 ||`
  assertEq('each note is found where it was typed', parseFromText(text).positions.map((p) => text.slice(p.start, p.end)), ['1', '2', '3', '4'])
})

describe('normalizeOcrText: the model does not decide the lines', () => {
  assertEq('blank lines leave the body', normalizeOcrText('| 1 2 |\n\n| 3 4 |\n  \n　\n| 5 ||'), '| 1 2 |\n| 3 4 |\n| 5 ||')
  assertEq('the one after the header stays', normalizeOcrText('Title: a\nKey: C\n\n| 1 |\n\n| 2 ||'), 'Title: a\nKey: C\n\n| 1 |\n| 2 ||')
  assertEq('a fenced reply', normalizeOcrText('```\n| 1 |\n\n| 2 ||\n```'), '| 1 |\n| 2 ||')
})

// ── Layout ──────────────────────────────────────────────────────────────────

const svgOf = (body: string, width: number, perLine: number) => {
  const p = parse(body)
  return renderJianpuSVG(p.measures, p.keyStr, p.timeStr, '', width, '', false, perLine)
}
// The bars (data-m) on each line, top to bottom
function linesOf(svg: string): number[][] {
  const lines = new Map<number, Set<number>>()
  for (const [, y, m] of svg.matchAll(/<text x="[^"]*" y="([^"]*)"[^>]*data-m="(\d+)"/g)) {
    if (!lines.has(+y)) lines.set(+y, new Set())
    lines.get(+y)!.add(+m)
  }
  return [...lines].sort((a, b) => a[0] - b[0]).map(([, ms]) => [...ms])
}
const counts = (svg: string) => linesOf(svg).map((l) => l.length)
// Room for n bars of four quarters (160px each; 40 of padding and 20 of margin)
const fits = (n: number) => 60 + 160 * n + 20

describe('layout: sections between breaks', () => {
  assertEq('bars 1-2 and 3-6 are lines of 2 and 4', linesOf(svgOf(`| ${bars(2)}\n\n| ${bars(4)} ||`, 1000, 4)), [[0, 1], [2, 3, 4, 5]])
  assertEq('4 bars where 3 fit are 2 + 2', counts(svgOf(`| 1 |\n\n| ${bars(4)} ||`, fits(3), 4)), [1, 2, 2])
  assertEq('7 bars, at most 4, are 4 + 3', counts(svgOf(`| 1 |\n\n| ${bars(7)} ||`, 1400, 4)), [1, 4, 3])
  assertEq('9 bars, at most 4, are 3 + 3 + 3', counts(svgOf(`| 1 |\n\n| ${bars(9)} ||`, 1400, 4)), [1, 3, 3, 3])
  assertEq('a section before a break is balanced too', counts(svgOf(`| ${bars(5)}\n\n| 1 ||`, 1400, 4)), [3, 2, 1])
  // 8 quarters (320px), 8 quarters, then two bars of 2 (80px): 2 + 2 does not fit 500px
  const wide = `${BAR} ${BAR}`
  assertEq('an even split that does not fit falls back to one that does', counts(svgOf(`| 1 |\n\n| ${wide} | ${wide} | 1 2 | 3 4 ||`, 560, 4)), [1, 1, 3])
  assertEq('a lone last bar stays when it fits beside nothing', counts(svgOf(`| 1 |\n\n| ${bars(3)} | ${wide} ${wide} ||`, fits(3), 4)), [1, 3, 1])
  assertEq('one bar per line', counts(svgOf(`| ${bars(2)}\n\n| ${bars(2)} ||`, 1000, 1)), [1, 1, 1, 1])
  assertEq('auto: wraps by width inside a section', counts(svgOf(`| ${bars(2)}\n\n| ${bars(5)} ||`, fits(3), 0)), [2, 3, 2])
  assertEq('auto: and leaves no lone bar', counts(svgOf(`| ${bars(2)}\n\n| ${bars(4)} ||`, fits(3), 0)), [2, 2, 2])
  assertEq('auto without a break wraps as before', counts(svgOf(`| ${bars(4)} ||`, fits(3), 0)), [3, 1])
  assertEq('a [N] block starts its line', linesOf(svgOf('| 1 |\n\n[3] | 2 ||', 1000, 4)).length, 2)
})

// Where the lines end: the x of the last barline on each line
const lineEnds = (svg: string) => {
  const ends = new Map<number, number>()
  for (const [, x, y] of svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="\1"/g)) ends.set(+y, Math.max(ends.get(+y) ?? 0, +x))
  return [...ends].sort((a, b) => a[0] - b[0]).map(([, x]) => Math.round(x))
}

describe('layout: stretching', () => {
  // 1000px: a full line ends at 960 (the final barline 4 later); 4 bars of 160 are stretched to 235 each
  const ends = (body: string, width = 1000, perLine = 4) => lineEnds(svgOf(body, width, perLine))
  const half = 20 + (960 - 20) / 2
  assertEq('a short line keeps the stretch of the full line above it', ends(`| ${bars(4)}\n\n| ${bars(2)}\n\n| ${bars(4)} ||`), [960, half, 964])
  assertEq('before the first full line, it takes the stretch of the one below', ends(`| ${bars(2)}\n\n| ${bars(4)} ||`), [half, 964])
  assertEq('so do several short lines at the start', ends(`| ${bars(2)}\n\n| ${BAR}\n\n| ${bars(4)} ||`), [half, 20 + 235, 964])
  assertEq('a [N] block alone on the first line too', ends(`[4]\n\n| ${bars(4)} ||`)[0], 20 + 235)
  assertEq('a short line that would run past the page is stretched only to its edge', ends(`| ${bars(3)} 1 2 3 4 1 2 3 4\n\n| ${bars(4)} ||`)[0], 960)
  const wide = Array(7).fill(BAR).join(' ')
  assertEq('a bar wider than the page does not undo the stretch', ends(`| ${bars(4)}\n\n| ${wide}\n\n| ${bars(2)} ||`), [960, 20 + 7 * 160, half + 4])
  assertEq('no full line, the longest has 3 bars: it fills the page, bars stay equally wide', ends(`| ${bars(3)}\n\n| ${bars(3)}\n\n| ${bars(2)} ||`), [960, 960, 651])
  assertEq('no line has more than 2 bars: natural widths', ends(`| ${bars(2)}\n\n| ${bars(1)} ||`), [340, 184])
  assertEq('one short line without a break: natural width', ends(`| ${bars(3)} ||`), [504])
  assertEq('auto stretches nothing', ends(`| ${bars(2)}\n\n| ${bars(4)} ||`, 1000, 0), [340, 664])
})

describe('layout: what crosses a break crosses it as any line end', () => {
  const slur = svgOf('| 1 2 3 ( 4\n\n| 5 ) 6 7 1 ||', 1000, 4)
  assertEq('an open slur is drawn on both lines', [...slur.matchAll(/<path d="M [^"]* Q /g)].length, 2)
  const volta = svgOf('| {1} 1 2 3 4\n\n| {1} 5 6 7 1 ||', 1000, 4)
  assertEq('a volta continues with one label', [[...volta.matchAll(/class="jn-volta"/g)].length, [...volta.matchAll(/>1\.<\/text>/g)].length], [2, 1])
  const hairpin = svgOf('| < 1 2 3 4\n\n| 5 6 7 1 ! | 2 ||', 1000, 4)
  const open = svgOf('| < 1 2 3 4 | 5 6 7 1 ! | 2 ||', 1000, 1)
  const wedges = (s: string) => [...s.matchAll(/opacity="0\.7"/g)].length
  assertEq('a hairpin goes on', wedges(hairpin), wedges(open))
  const numbers = [...svgOf(`| ${bars(2)}\n\n| ${bars(5)} ||`, 1000, 4).matchAll(/font-size="10" font-style="italic"[^>]*>(\d+)<\/text>/g)].map((g) => +g[1])
  assertEq('measure numbers count on', numbers, [1, 3, 6])
})

// ── Double barlines ─────────────────────────────────────────────────────────

const doubles = (ms: Measure[]) => ms.flatMap((m, i) => ((m as { _doubleBar?: true })._doubleBar ? [i] : []))
// Each bar as its notes (or [N]) with its repeat end, double line and directions
const marks = (ms: Measure[]) => ms.map((m) => {
  if (!Array.isArray(m)) return `[${m._multiRest}]${(m as { _doubleBar?: true })._doubleBar ? ' ||' : ''}`
  const a = m as MeasureArray
  return a.map((n) => n.degree).join('') + (a._repeatStart ? ' |:' : '') + (a._repeatEnd ? ' :|' : '') + (a._doubleBar ? ' ||' : '')
    + (a._directions?.length ? ` &${a._directions.join('+')}` : '')
})
const marksOf = (body: string) => marks(parse(body).measures)
const settles = (body: string) => {
  const once = write(parse(body))
  assertEq(`${JSON.stringify(body)} settles`, write(parseFromText(once)), once)
  assertEq(`${JSON.stringify(body)} reads back the same`, marks(parseFromText(once).measures), marksOf(body))
}

describe('parseFromText: a bare `||` is a double barline', () => {
  assertEq('inside the text', doubles(parse('| 1 2 3 4 || 5 6 7 1 | 1 ||').measures), [0])
  assertEq('not on the last bar', doubles(parse('| 1 2 3 4 | 5 6 7 1 ||').measures), [])
  assertEq('a glued `||&ds` is single', marksOf('| 1 2 3 4 ||&ds 5 6 7 1 |'), ['1234 &D.S.', '5671'])
  assertEq('a sign inside the bar, then `||`, is both', marksOf('1 2 3 4 &ds || 5 6 7 1 |'), ['1234 || &D.S.', '5671'])
  assertEq('`||&mf` is a bare `||` and the next bar\'s dynamic', marksOf('1 2 ||&mf 5 |'), ['12 ||', '5'])
  assertEq('`| ||` doubles the bar before', marksOf('1 2 | || 3 4 | 5 ||'), ['12 ||', '34', '5'])
  assertEq('`|| |` and `|| ||` add no bar', [marksOf('1 || | 2 |'), marksOf('1 || || 2 |')], [['1 ||', '2'], ['1 ||', '2']])
  assertEq('`||` before any note marks nothing', marksOf('|| 1 2 || 3 |'), ['12 ||', '3'])
  assertEq('`||:` is read as `||`, no repeat', marksOf('1 ||: 2 |'), ['1 ||', '2'])
  assertEq('`:||` stays a repeat end', marksOf('1 :|| 2 |'), ['1 :|', '2'])
  assertEq('`|| :|` is a repeat end', marksOf('1 || :| 2 |'), ['1 :|', '2'])
  assertEq('`:| ||` is a repeat end', marksOf('1 :| || 2 |'), ['1 :|', '2'])
  assertEq('before `|:`', marksOf('1 || |: 2 :|'), ['1 ||', '2 |: :|'])
  assertEq('a [N] block', marksOf('1 | [4] || 2 |'), ['1', '[4] ||', '2'])
  assertEq('a [N] block cut by a closing mark keeps it on its last bar', marksOf('1 | [4] || &ds | 2 |'), ['1', '[3]', '0 || &D.S.', '2'])
})

describe('signs after `||` or `:|`', () => {
  for (const gap of [' ', '\n', '\n\n']) {
    const g = JSON.stringify(gap)
    for (const [tag, name] of [['ds', 'D.S.'], ['dc', 'D.C.'], ['fine', 'Fine'], ['tocoda', 'To Coda']]) {
      assertEq(`|| ${g} &${tag}: the bar before`, marksOf(`1 2 ||${gap}&${tag} 5 6 |`), [`12 || &${name}`, '56'])
      assertEq(`:| ${g} &${tag}: the bar before`, marksOf(`1 2 :|${gap}&${tag} 5 6 |`), [`12 :| &${name}`, '56'])
    }
    for (const [tag, name] of [['segno', 'Segno'], ['coda', 'Coda']]) {
      assertEq(`|| ${g} &${tag}: the bar after`, marksOf(`1 2 ||${gap}&${tag} 5 6 |`), ['12 ||', `56 &${name}`])
      assertEq(`:| ${g} &${tag}: the bar after`, marksOf(`1 2 :|${gap}&${tag} 5 6 |`), ['12 :|', `56 &${name}`])
    }
  }
  assertEq('a blank line before the sign still breaks before the next bar', breaksOf('1 2 ||\n\n&ds 5 6 |'), [1])
  assertEq('a blank line after it too', breaksOf('1 2 || &ds\n\n5 6 |'), [1])
  assertEq('two end signs', marksOf('1 || &tocoda &ds 5 |'), ['1 || &To Coda+D.S.', '5'])
  assertEq('a segno, then an end sign', marksOf('1 || &segno &ds 5 |'), ['1 || &D.S.', '5 &Segno'])
  assertEq('a sign and nothing after it', [marksOf('1 | 2 || &ds'), marksOf('1 | 2 || &segno')], [['1', '2 &D.S.'], ['1', '2 &Segno']])
  assertEq('`|| &ds ||`', marksOf('1 || &ds || 2 |'), ['1 || &D.S.', '2'])
  for (const [body, before] of [['1 || &mf &ds 5 |', '1 || &D.S.'], ['1 ||&mf &ds 5 |', '1 || &D.S.'], ['1 :| &mf &ds 5 |', '1 :| &D.S.']]) {
    assertEq(`${body}: the sign is the bar before's, the dynamic the next bar's`,
      [marksOf(body), (parse(body).measures[1] as MeasureArray)._dynamic], [[before, '5'], 'mf'])
  }
  assertEq('after a segno and a dynamic too', marksOf('1 || &segno &mf &ds 5 |'), ['1 || &D.S.', '5 &Segno'])
  for (const head of ['{2}', '1=D', '@3/4', '<', '|:']) {
    assertEq(`${head} opens the next bar: a sign after it is that bar's`, (parse(`1 || ${head} &fine 5 |`).measures[1] as MeasureArray)._directions, ['Fine'])
    assertEq(`a sign before ${head} is the bar before's`, (parse(`1 || &fine ${head} 5 |`).measures[0] as MeasureArray)._directions, ['Fine'])
  }
  assertEq('a plain `|` is unchanged', [marksOf('1 | &ds 5 |'), marksOf('1 |\n\n&ds 5 |')], [['1', '5 &D.S.'], ['1', '5 &D.S.']])
  assertEq('`|| | &ds` is the bar after', marksOf('1 || | &ds 5 |'), ['1 ||', '5 &D.S.'])
  assertEq('a second end sign after a glued one is the same bar\'s', [marksOf('1 ||&tocoda &ds 5 |'), marksOf('1 :|&fine\n&ds 5 |')],
    [['1 &To Coda+D.S.', '5'], ['1 :| &Fine+D.S.', '5']])
  assertEq('a segno after a glued one goes on', marksOf('1 ||&fine &segno 5 |'), ['1 &Fine', '5 &Segno'])
  assertEq('glued, before any bar', marksOf('||&segno &ds 5 |'), ['5 &Segno+D.S.'])
  assertEq('before any bar', marksOf('|| &ds 5 |'), ['5 &D.S.'])
  assertEq('after [4] ||', marksOf('1 | [4] || &fine 2 |'), ['1', '[3]', '0 || &Fine', '2'])
  assertEq('after [4] | ||', marksOf('1 | [4] | || &fine 2 |'), ['1', '[3]', '0 || &Fine', '2'])
  assertEq('a segno after [4] || goes on', marksOf('1 | [4] || &segno 2 |'), ['1', '[4] ||', '2 &Segno'])
  assertEq('a coda after [4] || and a blank line', marksOf('[4] ||\n\n&coda 2 |'), ['[4] ||', '2 &Coda'])
})

describe('saving double barlines', () => {
  assertEq('written back as `||`', saved('| 1 2 3 4 || 5 6 7 1 ||'), '| 1 2 3 4 || 5 6 7 1 ||')
  assertEq('a sign and a double line', saved('1 2 3 4 &ds || 5 6 7 1 |'), '| 1 2 3 4 &ds || 5 6 7 1 ||')
  assertEq('with a break', saved('1 2 ||\n\n5 6 |'), '| 1 2 ||\n\n5 6 ||')
  assertEq('before a repeat start', saved('1 || |: 2 :|'), '| 1 || |: 2 :|')
  assertEq('a [N] block', saved('1 | [4] || 2 |'), '| 1 | [4] || 2 ||')
  for (const body of ['1 || [4] || {1} 1=D @3/4 &mf < 5 6 7 || ! 1 ||', '1 | [4] || &ds | 2 ||', '1 ||\n\n&segno 2 || &tocoda &ds 3 |', '1 || - - | 2 ||',
    '1 | 0--- || 2 ||', '1 | 0--- || 0--- ||']) settles(body)
  const p = parse('1 2 | 3 4 ||')
  ;(p.measures[1] as MeasureArray)._doubleBar = true
  assertEq('a double line left on the last bar is not written', bodyOf(write(p)), '| 1 2 | 3 4 ||')
})

describe('a silent bar with a double line stands alone', () => {
  assertEq('not collapsed with the rests after or before', marksOf('0--- | 0--- || 0--- | 0--- | 2 ||'), ['0', '0 ||', '0', '0', '2'])
  assertEq('written so', saved('0--- | 0--- || 0--- | 0--- | 2 ||'), '| 0--- | 0--- || [2] | 2 ||')
})

describe('copies keep the double line', () => {
  const ms = parse('| 1 2 || [3] || 1 ||').measures
  assertEq('transposition', doubles(transposeNoteObjects(ms, 'C', 'D')), [0, 1])
  assertEq('popup edit', doubles(withNoteEdited(ms, 0, 0, { degree: 2 })), [0, 1])
})

describe('a sign after a double line plays as one written before it', () => {
  // Segno, a bar, then the sign that jumps back, then two bars
  const heard = (body: string) => {
    const ms = parse(body).measures
    const order = expandRepeats(ms)
    return [order, buildPlaybackEvents(order, ms, 'C', '4/4')]
  }
  for (const [after, before] of [
    ['1 | &segno 2 || &ds 3 | 4 ||', '1 | &segno 2 &ds || 3 | 4 ||'],
    ['1 | &segno 2 ||\n\n&mf &ds 3 | 4 ||', '1 | &segno 2 &ds ||\n\n&mf 3 | 4 ||'],
    ['1 || &fine 2 | 3 || &dc 4 ||', '1 &fine || 2 | 3 &dc || 4 ||'],
    ['1 |: 2 :| &fine 3 | 4 || &dc 5 ||', '1 |: 2 :|&fine 3 | 4 &dc || 5 ||'],
    ['1 ||&tocoda &fine 2 || &ds &coda 3 ||', '1 &tocoda &fine | 2 &ds || &coda 3 ||'],
    ['1 | [4] || &dc 2 ||', '1 | [4] &dc || 2 ||'],
  ]) assertEq(JSON.stringify(after), heard(after), heard(before))
})

describe('OCR merging: the closing `||` of a picture is no section end', () => {
  const joined = (prev: string, next = '| 2 ||') => mergeOcrResults(prev, next)
  assertEq('it becomes a plain `|`', joined('| 1 || 3 ||'), '| 1 || 3 |\n| 2 ||')
  assertEq('three pictures', joined(joined('Key: C\n| 1 ||')), 'Key: C\n| 1 |\n| 2 |\n| 2 ||')
  assertEq('spaces and a stray barline after it', [joined('| 1 ||  '), joined('| 1 || |'), joined('| 1 | ||')], Array(3).fill('| 1 |\n| 2 ||'))
  assertEq('a sign inside the bar stays there', joined('| 1 &ds ||'), '| 1 &ds |\n| 2 ||')
  assertEq('`:|` and a glued sign keep their meaning', [joined('| 1 :|'), joined('| 1 :||'), joined('| 1 ||&fine'), joined('| 1 :|&fine')],
    ['| 1 :|\n| 2 ||', '| 1 :|\n| 2 ||', '| 1 ||&fine\n| 2 ||', '| 1 :|&fine\n| 2 ||'])
  assertEq('a sign after it is glued, a single line', [joined('| 1 || &fine'), joined('| 1 ||\n&ds &fine |'), joined('| 1 || &segno')],
    ['| 1 ||&fine\n| 2 ||', '| 1 ||&ds&fine |\n| 2 ||', '| 1 ||&segno\n| 2 ||'])
  assertEq('a repeat start stays', joined('| 1 |:'), '| 1 |:\n| 2 ||')
  assertEq('a blank line the user adds between them stays', breaksOf(joined('| 1 ||').replace('\n', '\n\n')), [1])
  assertEq('nothing to join, nothing changed', [mergeOcrResults(null, '| 1 ||'), mergeOcrResults('| 1 ||', 'Key: G')], ['| 1 ||', '| 1 ||'])
})

describe('a number in brackets at the start of a line is a [N] block, not a grace note', () => {
  assertEq('after a blank line', [shape(parse('1 2 3 4\n\n[3]').measures), breaksOf('1 2 3 4\n\n[3]')], [[4, '[3]'], [1]])
  assertEq('after one Enter', [shape(parse('1 2 3 4\n[3] |').measures), breaksOf('1 2 3 4\n[3] |')], [[4, '[3]'], []])
  assertEq('with spaces before it, and music after', shape(parse('1 2 3 4\n  [3] 5 |').measures), [4, '[3]', 1])
  assertEq('[1] too', shape(parse('1 2 3 4\n[1]').measures), [4, '[1]'])
  assertEq('no grace note is left on the note before', (parse('1 2 3 4\n[3]').measures[0] as MeasureArray)[3].graceNote, undefined)
  assertEq('on the same line it is the note\'s', (parse('1 2 3 4 [3]').measures[0] as MeasureArray)[3].graceNote?.degree, 3)
  assertEq('a mark that is no number keeps to its note', (parse('1 2 3 4\n[>]').measures[0] as MeasureArray)[3].articulation, 'accent')
})

describe('drawing double barlines', () => {
  // The barlines: [x, line y, stroke width], left to right, line by line (a block's bracket ends are 2
  // wide, and the first line's opening barline is drawn twice)
  const barlines = (svg: string) => [...new Set([...svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="\1" y2="[\d.]+" stroke="[^"]*" stroke-width="([13])"/g)]
    .map((g) => `${g[1]} ${g[2]} ${g[3]}`))].map((l) => l.split(' ').map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0])
  const xs = (body: string, width = 1000, perLine = 0) => barlines(svgOf(body, width, perLine)).map((l) => l[0])
  assertEq('two thin lines 4px apart at the bar\'s end', barlines(svgOf(`${BAR} || ${BAR} ||`, 1000, 0)).map((l) => [l[0], l[2]]),
    [[20, 1], [180, 1], [184, 1], [344, 1], [348, 3]])
  assertEq('a single barline without it', xs(`${BAR} | ${BAR} ||`), [20, 180, 340, 344])
  assertEq('`||&ds` is single', xs(`${BAR} ||&ds ${BAR} ||`), [20, 180, 340, 344])
  assertEq('a justified line ends flush', xs(`${BAR} || ${BAR} ||`, 1000, 2).slice(-2), [960, 964])
  // Two bars per line: the first line ends with the pair, at x and x + 4
  const ends = barlines(svgOf(`${BAR} | ${BAR} || ${BAR} ||`, 1000, 2))
  const firstLine = ends.filter((l) => l[1] === ends[0][1])
  assertEq('at a line end, both inside the line', firstLine.slice(-2).map((l) => l[0]), [956, 960])
  assertEq('before `|:` the repeat sign replaces it', xs(`${BAR} || |: ${BAR} :|`), xs(`${BAR} | |: ${BAR} :|`))
  assertEq('before `|:` on a new line it is drawn', xs(`${BAR} ||\n\n|: ${BAR} :|`).slice(0, 3), [20, 180, 184])
  assertEq('before `|:` that wraps by width it is drawn', xs(`${BAR} || |: ${BAR} :|`, 260, 0).slice(0, 3), [20, 180, 184])
  // The first line ends at the same x with a plain barline, a double one, and one the repeat sign would replace
  for (const gap of ['\n', '\n\n']) {
    const lineEnd = (bar: string) => {
      const all = barlines(svgOf(`${BAR} | ${BAR} ${bar} ${BAR} | ${BAR} ||`, 1000, 2))
      return all.filter((l) => l[1] === all[0][1]).pop()![0]
    }
    assertEq('a stretched line before `|:` ends flush too', [lineEnd('|'), lineEnd(`||${gap}`), lineEnd(`||${gap}|:`)], [960, 960, 960])
  }
  const key = svgOf(`${BAR} || 1=D |: ${BAR} :|`, 1000, 0)
  assertEq('before a key change it stands left of the label', [barlines(key).map((l) => l[0]).slice(1, 3), /<text x="186"[^>]*>1=D</.test(key)], [[180, 184], true])
  assertEq('a [N] block', xs(`[4] || ${BAR} ||`), [20, 180, 184, 344, 348])
  const p = parse(`${BAR} | ${BAR} ||`)
  ;(p.measures[1] as MeasureArray)._doubleBar = true
  assertEq('the last bar gets the final barline only', barlines(renderJianpuSVG(p.measures, 'C', '4/4', '', 1000, '', false, 0)).map((l) => [l[0], l[2]]),
    [[20, 1], [180, 1], [340, 1], [344, 3]])
})

describe('importing double barlines', () => {
  const note = '<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>'
  const double = '<barline location="right"><bar-style>light-light</bar-style></barline>'
  const xml = (...bars: string[]) => parseXMLToNoteObjects(new DOMParser().parseFromString(`<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">${
    bars.map((b, i) => `<measure number="${i + 1}">${i ? '' : '<attributes><divisions>1</divisions></attributes>'}${b}</measure>`).join('')}</part></score-partwise>`, 'text/xml') as unknown as Document)
  assertEq('MusicXML light-light on the right', doubles(xml(note + double, note, note + double)), [0])
  assertEq('no location is the right', doubles(xml(note + '<barline><bar-style>light-light</bar-style></barline>', note)), [0])
  const left = double.replace('right', 'left')
  assertEq('on the next bar\'s left it is the same line', doubles(xml(note, note, left + note)), [1])
  assertEq('…with a repeat start there', marks(xml(note, left.replace('</bar-style>', '</bar-style><repeat direction="forward"/>') + note, note)), ['1 ||', '1 |:', '1'])
  assertEq('…after a repeat end', marks(xml(note + '<barline location="right"><repeat direction="backward"/></barline>', left + note)), ['1 :|', '1'])
  assertEq('the first bar\'s left and a line in the middle are no bar\'s end', doubles(xml(left + note, double.replace('right', 'middle') + note, note)), [])
  const ending = (type: string, where: string, style = '') => `<barline location="${where}">${style}<ending number="1" type="${type}"/></barline>`
  const volta = xml(note, ending('start', 'left') + note + ending('stop', 'right', '<bar-style>light-light</bar-style>'), note)
  assertEq('with the end of a volta', [doubles(volta), volta.map((m) => m._volta)], [[1], [undefined, 1, undefined]])
  assertEq('a repeat end wins', doubles(xml(note + double.replace('</bar-style>', '</bar-style><repeat direction="backward"/>'), note)), [])
  const abc = (body: string) => doubles(parseABC(`X:1\nL:1/4\nK:C\n${body}`, 'a.abc').measures)
  assertEq('ABC ||', abc('CDEF || GABc || c4 ||'), [0, 1])
  assertEq('ABC || at the next line start', abc('CDEF\n|| GABc |]'), [0])
  assertEq('ABC |] [| and |: are not', abc('CDEF |] GABc [| c4 |: c4'), [])
  assertEq('ABC :|| is a repeat end', abc('CDEF :|| GABc |'), [])
})

// ── A dash with a length holds the note before it (`-.`, `-/`, …) ──

const at = (time: string, body: string) => parseFromText(`Key: C   Time: ${time}\n${body}`)
const notesOf = (ms: Measure[]) => ms.flatMap((m) => (Array.isArray(m) ? Array.from(m) : []))
// What sounds: start and length in beats, pitch
const sounds = (p: ReturnType<typeof parseFromText>) =>
  buildPlaybackEvents(expandRepeats(p.measures), p.measures, p.keyStr, p.timeStr).map((e) => [e.startBeat, e.durBeats, e.midi])
const lengths = (ms: Measure[]) => ms.map((m) => (Array.isArray(m) ? m.reduce((sum, n) => sum + noteBeats(n), 0) : `[${m._multiRest}]`))
const tokens = (ms: Measure[]) => notesOf(ms).map((n) => `${n.rest ? '0' : n.tie ? `~${n.degree}` : n.degree}:${noteBeats(n)}`)

describe('parseFromText: a dash with a length', () => {
  const three = at('3/8', '| ( 5. | 5. ) | -. | 1. ||')
  assertEq('one note held over three bars', sounds(three), [[0, 4.5, 67], [4.5, 1.5, 60]])
  assertEq('…its bars are full', lengths(three.measures), [1.5, 1.5, 1.5, 1.5])
  assertEq('every length', ['-.', '-/', '-./', '-//', '-.//', '-///', '-.///'].map((d) => tokens(at('4/4', `5 ${d}`).measures)[1]),
    ['~5:1.5', '~5:0.5', '~5:0.75', '~5:0.25', '~5:0.375', '~5:0.125', '~5:0.1875'])
  const x = at('4/4', 'X. -// 1// 1 1')
  assertEq('an X: one hit and a full bar', [sounds(x).filter((e) => e[2] === null), lengths(x.measures)], [[[0, 1.75, null]], [4]])
  assertEq('a half beat, then a note', sounds(at('4/4', '5/ -/ 5')), [[0, 1, 67], [1, 1, 67]])
  const chord = at('4/4', "5:3' -/ 5/ 1 1")
  assertEq('a chord is held whole', [sounds(chord).slice(0, 2), notesOf(chord.measures)[1].chordNotes], [[[0, 1.5, 67], [0, 1.5, 76]], [{ accidental: '', degree: 3, octave: 1 }]])
  assertEq('a chord through a plain dash', notesOf(at('4/4', '5:3 | - - - - | -/').measures).pop()!.chordNotes, [{ accidental: '', degree: 3, octave: 0 }])
  const tup = at('4/4', '~3 1/ -/ 3/ 5 - -')
  assertEq('in a tuplet it fills a slot', [notesOf(tup.measures).slice(0, 3).map((n) => [n.tuplet, n.tie]), sounds(tup).map((e) => +(e[1] as number).toFixed(3)), +(lengths(tup.measures)[0] as number).toFixed(3)],
    [[[3, false], [3, true], [3, false]], [0.667, 0.333, 3], 4])
  assertEq('after a rest it is more rest', [tokens(at('4/4', '5 0 -/ 1').measures), sounds(at('4/4', '5 0 -/ 1')).length], [['5:1', '0:1', '0:0.5', '1:1'], 2])
  assertEq('…at the next bar too', tokens(at('4/4', '5 0 | -. 1').measures), ['5:1', '0:1', '0:1.5', '1:1'])
  const block = at('4/4', '5 | [2] | -. 1')
  assertEq('after [2] it is more rest', [tokens(block.measures), sounds(block).map((e) => e[0])], [['5:1', '0:1.5', '1:1'], [0, 10.5]])
  assertEq('at the start of the text it is ignored', [tokens(at('4/4', '-. 1').measures), tokens(at('4/4', '| -/ | 1').measures)], [['1:1'], ['1:1']])
  const marked = at('4/4', '5 -.[v] 1')
  assertEq('a mark after it is the struck note\'s', [notesOf(marked.measures)[0].ornaments, notesOf(marked.measures)[1].ornaments], [['breath'], undefined])
  assertEq('several in a row', [sounds(at('4/4', '5 -. -/ -//')), lengths(at('4/4', '5 -. -/ -//').measures)], [[[0, 3.25, 67]], [3.25]])
  const key = at('4/4', '5 - - - | 1=D -/ 1/')
  assertEq('after a key change the digit is the new key\'s, the pitch the same', [tokens(key.measures)[1], sounds(key)], ['~4:0.5', [[0, 4.5, 67], [4.5, 0.5, 62]]])
  const mid = at('4/4', '5 - - - | -/ 1=D -/ -/ - 1/ 1')
  assertEq('…a key change typed after it in its bar counts for it too', tokens(mid.measures).slice(1, 5), ['~4:0.5', '~4:0.5', '~4:0.5', '~4:1'])
  assertEq('…so saving changes no digit', tokens(parseFromText(write(mid)).measures), tokens(mid.measures))
  assertEq('…an X stays an X', tokens(at('4/4', 'X - - - | 1=D -/').measures)[1], '~0:0.5')
  assertEq('under an arc it counts as a note: with another 5 that is a slur, and the 5 is struck', tokens(at('4/4', '( 5 -/ 5 )').measures), ['5:1', '~5:0.5', '5:1'])
  assertEq('a slur may end on it', notesOf(at('4/4', '( 1 -/ ) 2').measures).map((n) => [n.slurStart, n.slurStop]), [[true, false], [false, true], [false, false]])
  assertEq('…or start on it', notesOf(at('4/4', '1 ( -/ 2 )').measures).map((n) => [n.slurStart, n.slurStop]), [[false, false], [true, false], [false, true]])
  assertEq('a plain dash after it is a beat of its own', tokens(at('4/4', '5 -/ - 5/ 1').measures), ['5:1', '~5:0.5', '~5:1', '5:0.5', '1:1'])
  assertEq('glued to a note it reads as if spaced', tokens(at('4/4', '5-/ 6 5-. 6').measures), ['5:1', '~5:0.5', '6:1', '5:1', '~5:1.5', '6:1'])
  assertEq('a blank line before it breaks there', breaks(at('4/4', '1 2 3 4 |\n\n-. 5/ 1 1').measures), [1])
})

// Sound, bar lengths and arcs come back, and the text is settled at once
function kept(label: string, p: ReturnType<typeof parseFromText>, body: string) {
  const text = write(p)
  const back = parseFromText(text)
  const arcsOf = (q: typeof p) => {
    const all = notesOf(q.measures)
    const { slurs, ties } = scoreArcs(q.measures, q.keyStr)
    return [slurs, ties].map((map) => [...map].map(([a, b]) => `${all.indexOf(a)}-${all.indexOf(b)}`).sort())
  }
  assertEq(label, [bodyOf(text), sounds(back), lengths(back.measures), arcsOf(back), write(back) === text], [body, sounds(p), lengths(p.measures), arcsOf(p), true])
}

describe('-~ holds a tuplet quarter', () => {
  const tup = parse('~3 1 -~ 3 ~3:2 5 -~- | -~ 2 -~3 1/ 2/ 3/ ||').measures as MeasureArray[]
  assertEq('two places of three, a half for `-~-`, a plain beat outside a tuplet', tup[0].map((n) => [n.degree, n.type, n.tie, n.tuplet ?? 0]),
    [[1, 'quarter', false, 3], [1, 'quarter', true, 3], [3, 'quarter', false, 3], [5, 'quarter', false, 3], [5, 'half', true, 3]])
  assertEq('`-~` then a digit is no hold', tup[1].map((n) => [n.degree, n.type, n.tie]).slice(0, 2), [[5, 'quarter', true], [2, 'quarter', false]])
  assertEq('glued on it reads the same', parse('~3 1-~ 3').measures, parse('~3 1 -~ 3').measures)
  // One long note over two places of a big triplet and on: struck twice before there was a sign for it
  const long = '| 0 0 0 5 | ~3 -~ -~ 3 0 0 ||'
  const struck = (ms: Measure[]) => buildPlaybackEvents(expandRepeats(ms), ms, 'C', '4/4').map((e) => [e.startBeat, e.durBeats].map((x) => Math.round(x * 1000) / 1000))
  const once = parse(long).measures
  assertEq('struck once', struck(once), [[3, 2.333], [5.333, 0.667]])
  assertEq('and after 应用', struck(parseFromText(serializeToText(once, 'C', '4/4', '')).measures), struck(once))
})

describe('saving a held note', () => {
  kept('the old form stays', at('3/8', '( 5. | 5. ) | 1. ||'), '| ( 5. | 5. ) | 1. ||')
  kept('the third piece', at('3/8', '( 5. | 5. ) | -. | 1. ||'), '| ( 5. | 5. ) | -. | 1. ||')
  kept('…a fourth', at('3/8', '( 5. | 5. ) | -. | -. ||'), '| ( 5. | 5. ) | -. | -. ||')
  kept('a held chord', at('3/8', '( 5:3. | 5. ) | -. ||'), '| ( 5:3. | 5:3. ) | -. ||')
  kept('the remainder of an X', at('4/4', 'X. -// 1// 1 1'), '| X. -// 1// 1 1 ||')
  kept('a tie whose first note ends a slur', at('4/4', '( 1 5 ) -/ 1/ 1'), '| ( 1 5 ) -/ 1/ 1 ||')
  kept('a slur that starts on the continuation', at('4/4', '5 ( -/ 1/ ) 1 1'), '| 5 ( -/ 1/ ) 1 1 ||')
  kept('a slur through both stays with the old form', at('4/4', '( 1 ( 5/ 5/ ) 3 ) 1'), '| ( 1 ( 5/ 5/ ) 3 ) 1 ||')
  kept('a slur from the held note to the same pitch stays a slur', at('4/4', '( 1 ( 5/ ) -/ 5 )'), '| ( 1 ( 5/ ) -/ 5 ) ||')
  kept('a key change between', at('4/4', '5 - - - | 1=D -/ 1/ 1 1'), '| 5--- | 1=D -/ 1/ 1 1 ||')
  kept('after a rest it is a rest', at('4/4', '5 0 -/ 1/'), '| 5 0 0/ 1/ ||')
  const first = at('4/4', '5/ 1/ 1 1 1')
  ;(first.measures[0] as MeasureArray)[0].tie = true
  assertEq('a tie with nothing before it keeps its length', lengths(parseFromText(write(first)).measures), lengths(first.measures))
})

describe('drawing a held note', () => {
  const draw = (p: ReturnType<typeof parseFromText>) => renderJianpuSVG(p.measures, p.keyStr, p.timeStr, '', 900, '', false, 4)
  const digits = (svg: string) => [...svg.matchAll(/<text [^>]*data-n="\d+" class="jn-note">([^<]*)</g)].map((m) => m[1])
  const tieArcs = (svg: string) => (svg.match(/class="jn-tie"/g) ?? []).length
  const three = draw(at('3/8', '( 5. | 5. ) | -. ||'))
  assertEq('the digit again under one arc a link', [digits(three), tieArcs(three)], [['5', '5', '5'], 2])
  assertEq('…with its dot', (three.match(/<circle /g) ?? []).length, 3)
  const half = draw(at('4/4', '5 -/ 5/ 1 1'))
  assertEq('a half beat has its beam line', [digits(half), tieArcs(half)], [['5', '5', '5', '1', '1'], 1])
  const x = draw(at('4/4', 'X. -// 1// 1 1'))
  assertEq('an X', [digits(x).slice(0, 2), tieArcs(x)], [['X', 'X'], 1])
  const chord = draw(at('4/4', '5:3 -. 1/'))
  assertEq('a chord', [(chord.match(/>3</g) ?? []).length, tieArcs(chord)], [2, 1])
  const whole = draw(at('4/4', '5 | - - - - ||'))
  assertEq('whole beats stay dashes', [digits(whole)[1], tieArcs(whole)], ['-', 0])
  const key = draw(at('4/4', '5 - - - | 1=D -. 1/ 1 1'))
  assertEq('across a key change: the new digit, under an arc', [digits(key).slice(0, 2), tieArcs(key)], [['5', '4'], 1])
})

describe('a popup edit of a held note', () => {
  const three = at('3/8', '( 5. | 5. ) | -. | 1. ||')
  const edit = (p: ReturnType<typeof parseFromText>, bar: number, updated: Partial<NoteObject>) =>
    ({ ...p, measures: withNoteEdited(p.measures, bar, 0, updated, p.keyStr) })
  // No continuation may be left as a `-` with a dot: each is the digit now held, under an arc
  const page = (p: ReturnType<typeof parseFromText>) => {
    const svg = renderJianpuSVG(p.measures, p.keyStr, p.timeStr, '', 900, '', false, 4)
    return [[...svg.matchAll(/<text [^>]*data-n="\d+" class="jn-note">([^<]*)</g)].map((m) => m[1]).join(''), (svg.match(/class="jn-tie"/g) ?? []).length]
  }
  const six = edit(three, 0, { degree: 6 })
  assertEq('a new pitch: the notes tied on follow', [page(six), sounds(six)], [['6661', 2], [[0, 4.5, 69], [4.5, 1.5, 60]]])
  assertEq('…and saving keeps the page', page(parseFromText(write(six))), page(six))
  assertEq('…an octave', page(edit(three, 0, { octave: 1 })), ['5551', 2])
  assertEq('…an X', page(edit(three, 0, { degree: 0, rest: false })), ['XXX1', 2])
  assertEq('a rest: what was held is silent, so it is rest', [page(edit(three, 0, { rest: true })), sounds(edit(three, 0, { rest: true }))], [['0001', 0], [[4.5, 1.5, 60]]])
  const middle = edit(three, 1, { degree: 6 })
  assertEq('a new pitch on a continuation: struck, and what comes after holds it', [page(middle), sounds(middle).map((e) => e[2])], [['5661', 1], [67, 69, 60]])
  assertEq('a length or an ornament changes no other note', [page(edit(three, 1, { type: 'eighth', dot: false })), page(edit(three, 0, { ornaments: ['trill'] }))], [['5551', 2], ['5551', 2]])
  const key = at('4/4', '5 - - - | 1=D -. 1/ 1 1')
  const moved = edit(key, 0, { degree: 6 })
  assertEq('past a key change it follows in the new key', [tokens(moved.measures)[1], sounds(moved)[0]], ['~5:1.5', [0, 5.5, 69]])
  const chord = at('4/4', '5:3 -. 1/ 1')
  assertEq('a chord keeps its other notes', notesOf(edit(chord, 0, { degree: 6 }).measures).slice(0, 2).map((n) => [n.degree, n.chordNotes?.[0].degree]), [[6, 3], [6, 3]])
  assertEq('the original score is not changed', page(three), ['5551', 2])
})

console.log(`\nResults: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
