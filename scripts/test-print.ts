// The PDF: the score laid out for A4 (src/lib/printLayout.ts) and the file itself (src/lib/pdfWriter.ts).
// Run via: npx tsx scripts/test-print.ts

import { buildPdf } from '../src/lib/pdfWriter'
import { printFull, printPart } from '../src/lib/printLayout'
import type { PrintLayout } from '../src/lib/printLayout'
import { pageFrame, pageLabel } from '../src/lib/exportPages'
import { buildFullScore } from '../src/lib/fullScore'
import { parseFromText } from '../src/lib/editor'
import { renderJianpuLines, renderJianpuSVG } from '../src/lib/renderer'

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

const bars = (n: number, bar = '1 2 3 4') => `Key: C   Time: 4/4\n${Array(n).fill(bar).join(' | ')} ||`
const part = (text: string) => parseFromText(text)
const print = (text: string, perLine = 4) => {
  const p = part(text)
  return printPart(p.measures, p.keyStr, p.timeStr, '曲', p.tempoStr, perLine)
}
const roomOf = (l: PrintLayout) => pageFrame(l.width).room

describe('the PDF file', () => {
  const jpeg = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7) % 256)
  const bytes = buildPdf([{ jpeg: jpeg(300), width: 20, height: 28 }, { jpeg: jpeg(50), width: 20, height: 28 }], '茉莉花')
  const text = String.fromCharCode(...bytes)
  assertEq('starts and ends as a PDF', [text.slice(0, 8), text.trimEnd().slice(-5)], ['%PDF-1.4', '%%EOF'])
  assertEq('two A4 pages', [/\/Count (\d+)/.exec(text)?.[1], [...text.matchAll(/\/MediaBox \[0 0 595\.28 841\.89\]/g)].length], ['2', 2])
  assertEq('the title is UTF-16', /\/Title <([0-9A-F]+)>/.exec(text)?.[1], 'FEFF830983898' + '2B1')
  const at = Number(/startxref\n(\d+)/.exec(text)?.[1])
  assertEq('startxref points at the table', text.slice(at, at + 4), 'xref')
  const offsets = [...text.slice(at).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]))
  assertEq('every entry points at its object', offsets.map((o, i) => text.slice(o).startsWith(`${i + 1} 0 obj\n`)), offsets.map(() => true))
  assertEq('nine objects: three, and three a page', offsets.length, 9)
  const streams = [...text.matchAll(/\/Length (\d+) >>\nstream\n/g)]
  assertEq('every stream is as long as it says', streams.map((m) => text.slice(m.index! + m[0].length + Number(m[1])).startsWith('\nendstream')), streams.map(() => true))
})

describe('where the lines of one part stand', () => {
  const p = part(bars(10))
  const { svg, lines } = renderJianpuLines(p.measures, 'C', '4/4', '曲', 840, '', false, 4)
  assertEq('the same drawing as renderJianpuSVG', svg === renderJianpuSVG(p.measures, 'C', '4/4', '曲', 840, '', false, 4), true)
  assertEq('10 bars, 4 a line: three lines', lines.length, 3)
  assertEq('one after the other, from the top', lines.map((l, i) => l.top === (i === 0 ? 0 : lines[i - 1].bottom)), [true, true, true])
  const baselines = [...new Set([...svg.matchAll(/ y="([\d.]+)"[^>]*data-m=/g)].map((m) => Number(m[1])))]
  assertEq('each holds one row of notes', lines.map((l) => baselines.filter((y) => y > l.top && y < l.bottom).length), [1, 1, 1])
})

describe('one part on A4', () => {
  assertEq('a short piece is one page', print(bars(8)).pages.length, 1)
  assertEq('a lone page has no page number', pageLabel('曲', 0, 1), '')
  for (const [name, text] of [['plain', bars(120)], ['chords and hairpins', bars(90, '< 1:3:5 2 3, 4,, ! &f')], ['tempo line', bars(90).replace('4/4', '4/4   Tempo: 90')]]) {
    const l = print(text)
    const p = part(text)
    const { lines } = renderJianpuLines(p.measures, 'C', '4/4', '曲', 840, p.tempoStr, false, 4)
    const edges = [0, ...lines.map((x) => x.bottom)]
    assertEq(`${name}: several pages`, l.pages.length > 1, true)
    assertEq(`${name}: every page starts between two lines`, l.pages.every((x) => edges.includes(x.y)), true)
    assertEq(`${name}: every page fits the paper`, l.pages.every((x) => x.height <= roomOf(l)), true)
    assertEq(`${name}: nothing is left out`, l.pages.slice(1).every((x, i) => x.y === l.pages[i].y + l.pages[i].height), true)
  }
  assertEq('dark ink, whatever the theme', print(bars(2)).svg.includes('#0A0A0A'), true)
  assertEq('no bars: no pages to print', printPart([], 'C', '4/4', '曲', '', 4).pages.length <= 1, true)
})

describe('a full score on A4', () => {
  const score = (rows: number) => buildFullScore(Array.from({ length: rows }, (_, index) => {
    const p = part(bars(24))
    return { index, name: `二胡 ${index + 1}`, part: { measures: p.measures, keyStr: 'C', timeStr: '4/4', titleStr: '曲', tempoStr: '' } }
  }) as Parameters<typeof buildFullScore>[0])
  const few = printFull(score(4), 4)
  assertEq('four parts: the usual size', few.width >= 1000 && few.width < 1050, true)
  const many = printFull(score(26), 4)
  assertEq('26 parts: smaller, so that a system fits a page', [many.width > 1050, many.pages.every((p) => p.height <= roomOf(many))], [true, true])
  const huge = printFull(score(60), 4)
  assertEq('60 parts: one system a page (each page made smaller)', huge.pages.length, 6)
})

console.log(`\nResults: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
