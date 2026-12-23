// Line breaks: a completely blank line in the text editor starts a new line on the page.
// Run via: npx tsx scripts/test-line-breaks.ts

import { computeOrigIdxMap, parseFromText, serializeToText, withNoteEdited } from '../src/lib/editor'
import { transposeNoteObjects } from '../src/lib/parser'
import { renderJianpuSVG } from '../src/lib/renderer'
import { normalizeOcrText } from '../src/lib/vision/utils'
import type { Measure } from '../src/types/score'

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
  assertEq('no full line anywhere: natural widths', ends(`| ${bars(2)}\n\n| ${bars(3)} ||`), [340, 504])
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

console.log(`\nResults: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
