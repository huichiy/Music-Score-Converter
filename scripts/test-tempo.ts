// Tempo changes inside a piece (`_tempo`): the readers, the text form, the drawing, playback, the full score.
// Run via: npx tsx scripts/test-tempo.ts

import { DOMParser } from 'linkedom'
import pkg from '@tonejs/midi'
import { midiToJianpu, parseXMLToNoteObjects, transposeNoteObjects } from '../src/lib/parser'
import { parseABC } from '../src/lib/abcParser'
import { parseXmlPart } from '../src/lib/scoreFile'
import { parseFromText, serializeToText } from '../src/lib/editor'
import { isCollapsibleRest, renderJianpuSVG, tempoWidthOf } from '../src/lib/renderer'
import { renderFullScoreSVG } from '../src/lib/fullScoreSvg'
import { buildFullScore } from '../src/lib/fullScore'
import type { FullPart } from '../src/lib/fullScore'
import { applyFullScoreTextEdit, parseFullScore, serializeFullScore } from '../src/lib/fullScoreText'
import { buildFullPlayback, buildPlaybackEvents, buildTempoMap, expandRepeats, secondsAt, tempoAt, totalBeatsOf } from '../src/lib/playback'
import type { Measure, MeasureArray } from '../src/types/score'

const { Midi } = pkg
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

const temposOf = (ms: Measure[]) => ms.map((m) => (Array.isArray(m) ? (m as MeasureArray)._tempo ?? 0 : -1))
const xml = (s: string) => new DOMParser().parseFromString(s, 'text/xml') as unknown as Document

describe('MusicXML', () => {
  const N = '<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>'
  const H = '<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><type>half</type></note>'
  const metro = (n: number, unit = 'quarter') => `<direction><direction-type><metronome><beat-unit>${unit}</beat-unit><per-minute>${n}</per-minute></metronome></direction-type></direction>`
  const sound = (n: number) => `<sound tempo="${n}"/>`
  const part = (...bars: string[]) => `<part>${bars.map((b, i) => `<measure number="${i + 1}">${b}</measure>`).join('')}</part>`
  const read = (...parts: string[]) => xml(`<score-partwise>${parts.join('')}</score-partwise>`)
  const tempos = (doc: Document, i = 0) => {
    const p = parseXmlPart(doc, i, 'x.xml', xml)
    return [p.tempoStr, ...temposOf(p.measures)]
  }
  assertEq('a new mark is a change, the first is the header\'s', tempos(read(part(metro(72) + N, N, metro(120) + N, N))), ['72', 0, 0, 120, 0])
  assertEq('half = 60 is 120 quarters', tempos(read(part(metro(72) + N, metro(60, 'half') + N))), ['72', 0, 120])
  assertEq('the same tempo again is no change', tempos(read(part(metro(72) + N, sound(72) + N))), ['72', 0, 0])
  assertEq('inside a bar: from the next bar on', tempos(read(part(metro(72) + N, H + sound(60) + H, N, N))), ['72', 0, 0, 60, 0])
  assertEq('...unless that one has its own', tempos(read(part(metro(72) + N, H + sound(60) + H, sound(90) + N))), ['72', 0, 0, 90])
  assertEq('after a <backup> to the start it is at the start', tempos(read(part(metro(72) + N, N + '<backup><duration>4</duration></backup>' + sound(60) + N))), ['72', 0, 60])
  assertEq('metronome and sound of one mark: the first counts', tempos(read(part(metro(72) + N, metro(100) + sound(99) + N))), ['72', 0, 100])
  const two = read(part(metro(72) + N, metro(120) + N, N), part(N, N, metro(80) + N))
  assertEq('a part without marks has the other part\'s', tempos(two, 1), ['72', 0, 120, 80])
  assertEq('...and the other way round', tempos(two, 0), ['72', 0, 120, 80])
  assertEq('no mark at all', tempos(read(part(N, N))), ['', 0, 0])
  assertEq('read without a file around it', temposOf(parseXMLToNoteObjects(read(part(metro(72) + N, metro(120) + N)))), [0, 120])
})

describe('MIDI', () => {
  const read = (tempos: [number, number][], bars = 5) => {
    const midi = new Midi()
    midi.header.setTempo(100)
    midi.header.tempos = tempos.map(([ticks, bpm]) => ({ ticks, bpm }))
    midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4], measures: 0 })
    const t = midi.addTrack()
    for (let i = 0; i < bars; i++) t.addNote({ midi: 60 + i, ticks: i * 1920, durationTicks: 1920 })
    const r = midiToJianpu(midi)
    return [r.tempoStr, ...temposOf(r.measures)]
  }
  assertEq('a change at a barline', read([[0, 100], [3840, 60]]), ['100', 0, 0, 60, 0, 0])
  assertEq('inside a bar: from the next bar', read([[0, 100], [2400, 60]]), ['100', 0, 0, 60, 0, 0])
  assertEq('a slow drift is marked once it is heard', read([[0, 100], [1920, 102], [3840, 103], [5760, 105]]), ['100', 0, 0, 0, 105, 0])
  assertEq('one tempo', read([[0, 100]]), ['100', 0, 0, 0, 0, 0])
  assertEq('none', read([]), ['', 0, 0, 0, 0, 0])
})

describe('ABC', () => {
  const read = (body: string, q = 'Q:1/4=80\n') => {
    const r = parseABC(`X:1\nT:t\nM:4/4\nL:1/4\n${q}K:C\n${body}`, 'x.abc')
    return [r.tempoStr, ...temposOf(r.measures)]
  }
  assertEq('a field line', read('CDEF|\nQ:1/4=120\nGABc|CDEF|'), ['80', 0, 120, 0])
  assertEq('an inline field', read('CDEF|[Q:1/2=60]GABc|CDEF|'), ['80', 0, 120, 0])
  assertEq('inside a bar: from the next one', read('CD[Q:1/4=120]EF|GABc|'), ['80', 0, 120])
  assertEq('ahead of the first note: the opening tempo', read('[Q:1/4=120]CDEF|GABc|', ''), ['120', 0, 0])
  assertEq('words without a number change nothing', read('CDEF|\nQ:"Allegro"\nGABc|'), ['80', 0, 0])
})

const parse = (body: string, tempo = '   Tempo: 72') => parseFromText(`Key: C   Time: 4/4${tempo}\n${body}`)

describe('the text form', () => {
  const p = parse('| 1 2 3 4 | ♩=120 1 2 3 4 | 5 6 7 1 ||')
  assertEq('♩=N', [p.tempoStr, ...temposOf(p.measures)], ['72', 0, 120, 0])
  const text = serializeToText(p.measures, 'C', '4/4', '72')
  assertEq('written back at the same place', text.includes('| ♩=120 1 2 3 4 |'), true)
  assertEq('nothing lost on the way', serializeToText(parseFromText(text).measures, 'C', '4/4', '72'), text)
  for (const t of ['q=120 ', 'Q=120 ', '♩ = 120 ', '♩＝120 ', 'q=119.6 ']) {
    assertEq(`"${t}" too`, temposOf(parse(`| 1 2 3 4 | ${t}1 2 3 4 ||`).measures), [0, 120])
  }
  assertEq('the notes after it are all there', parse('| 1 2 3 4 | q=120 1 2 3 4 ||').measures.map((m) => (m as MeasureArray).length), [4, 4])
  const first = parse('| ♩=96 1 2 3 4 | 1 2 3 4 ||')
  assertEq('on the first bar it is the header\'s', [first.tempoStr, ...temposOf(first.measures)], ['96', 0, 0])
  assertEq('the tempo in force is no change', temposOf(parse('| 1 2 3 4 | ♩=72 1 2 3 4 | ♩=60 1 2 3 4 | ♩=60 1 2 3 4 ||').measures), [0, 0, 60, 0])
  assertEq('a header without a tempo', temposOf(parse('| 1 2 3 4 | ♩=72 1 2 3 4 ||', '').measures), [0, 72])
  assertEq('♩=0 is nothing', temposOf(parse('| 1 2 3 4 | ♩=0 1 2 3 4 ||').measures), [0, 0])
  assertEq('before a barline it waits for the notes', temposOf(parse('| 1 2 3 4 | ♩=60 | 1 2 3 4 ||').measures), [0, 60])
  assertEq('before a [N] block: the first rest has it', temposOf(parse('| 1 2 3 4 | ♩=60 [4] | 1 2 3 4 ||').measures), [0, 60, -1, 0])
  const all = '| {1} 1=D @3/4 ♩=60 &f < 1 2 3 '
  const marks = parse(`| 1 2 3 4 ${all}||`)
  assertEq('in the fixed order beside the other marks', serializeToText(marks.measures, 'C', '4/4', '72').includes(all), true)
  assertEq('transposing keeps it', temposOf(transposeNoteObjects(p.measures, 'C', 'D')), [0, 120, 0])
})

describe('the page', () => {
  const svg = (body: string, perLine = 4) => {
    const p = parse(body)
    return renderJianpuSVG(p.measures, p.keyStr, p.timeStr, 't', 900, p.tempoStr, false, perLine)
  }
  const s = svg('| 1 2 3 4 | ♩=120 5 6 7 1 ||', 0)
  assertEq('one label', [...s.matchAll(/class="jn-tempo"/g)].length, 1)
  assertEq('with its number', />=120<\/text>/.test(s), true)
  const xOf = (t: string) => Number(new RegExp(`<text x="([\\d.]+)"[^>]*data-m="1" data-n="0"`).exec(t)?.[1])
  const plain = svg('| 1 2 3 4 | 5 6 7 1 ||', 0)
  assertEq('the bar\'s notes move by the label\'s width', Math.round((xOf(s) - xOf(plain)) * 100) / 100, tempoWidthOf(120))
  const rests = parse('| 1 2 3 4 | 0--- | ♩=60 0--- | 0--- | 0--- ||').measures
  assertEq('a silent bar with a change stays a bar of its own', rests.slice(1).map(isCollapsibleRest), [true, false, true, true])
  assertEq('no change, no label', plain.includes('jn-tempo'), false)
})

describe('playback', () => {
  const map = (body: string, tempo = 72) => {
    const p = parse(body)
    return buildTempoMap(expandRepeats(p.measures), p.measures, p.timeStr, tempo).map((t) => [t.beat, t.bpm])
  }
  assertEq('one tempo', map('| 1 2 3 4 | 1 2 3 4 ||'), [[0, 72]])
  assertEq('a change at its bar', map('| 1 2 3 4 | ♩=120 1 2 3 4 | 1 2 3 4 ||'), [[0, 72], [4, 120]])
  assertEq('a repeat goes back to the tempo written there', map('|: 1 2 3 4 | ♩=120 1 2 3 4 :|'), [[0, 72], [4, 120], [8, 72], [12, 120]])
  assertEq('so does a D.C.', map('| 1 2 3 4 ||&fine 1 2 3 4 | ♩=120 1 2 3 4 ||&dc'), [[0, 72], [8, 120], [12, 72]])
  assertEq('after rests and short bars it is where the notes are', (() => {
    const p = parse('| 1 2 | [3] | @3/4 0--- | ♩=60 1 2 3 ||')
    const start = buildPlaybackEvents(expandRepeats(p.measures), p.measures, 'C', '4/4').slice(-3)[0].startBeat
    return [buildTempoMap(expandRepeats(p.measures), p.measures, '4/4', 72).slice(-1)[0].beat, start]
  })(), [17, 17])
  const tempos = [{ beat: 0, bpm: 60 }, { beat: 4, bpm: 120 }]
  assertEq('seconds', [0, 4, 6, 8].map((b) => secondsAt(tempos, b)), [0, 4, 5, 6])
  assertEq('...at half speed', secondsAt(tempos, 8, 0.5), 12)
  assertEq('the tempo at a place', [0, 3.9, 4, 9].map((b) => tempoAt(tempos, b)), [60, 60, 120, 120])
  const trill = parse('| 1---[tr] | ♩=180 1---[tr] ||', '   Tempo: 60')
  const ev = buildPlaybackEvents(expandRepeats(trill.measures), trill.measures, 'C', '4/4', 60)
  assertEq('a trill goes by the tempo of its bar', [ev[0].durBeats, ev.find((e) => e.startBeat === 4)?.durBeats], [1 / 12, 1 / 4])
  assertEq('the beats do not move', totalBeatsOf(ev), 8)
})

describe('the full score', () => {
  const fp = (index: number, name: string, body: string): FullPart => {
    const p = parse(body)
    return { index, name, part: { measures: p.measures as MeasureArray[], keyStr: 'C', timeStr: '4/4', titleStr: 't', tempoStr: '72' } }
  }
  const T = '| 1 2 3 4 | 1 2 3 4 | ♩=120 1 2 3 4 | 1 2 3 4 ||'
  const parts = [fp(0, '笛子', T), fp(1, '二胡', T), fp(2, '大提琴', '| 1 2 3 4 | 1 2 3 4 | ♩=120 0--- | 1 2 3 4 ||')]
  const score = buildFullScore(parts)
  assertEq('every row has it', score.rows.map((r) => temposOf(r.measures)), [[0, 0, 120, 0], [0, 0, 120, 0], [0, 0, 120, 0]])
  assertEq('a change in one part is everybody\'s', buildFullScore([fp(0, '笛子', '| 1 2 3 4 | 1 2 3 4 ||'), fp(1, '二胡', '| 1 2 3 4 | ♩=60 1 2 3 4 ||')]).rows.map((r) => temposOf(r.measures)), [[0, 60], [0, 60]])
  const svg = renderFullScoreSVG(score, 1200, 4).svg
  assertEq('drawn once, on the top row', [...svg.matchAll(/class="jn-tempo"/g)].length, 1)
  assertEq('played', buildTempoMap(expandRepeats(score.rows[0].measures), score.rows[0].measures, '4/4', 72, score.barBeats).map((t) => [t.beat, t.bpm]), [[0, 72], [8, 120]])
  assertEq('...at the same beats as before', totalBeatsOf(buildFullPlayback(score)), 16)

  const text = serializeFullScore(parts)
  const apply = (typed: string) => {
    const { changedEdits, tempo } = applyFullScoreTextEdit(typed, text, parts, parts, '')
    const saved = parts.map((p) => ({ ...p, part: changedEdits[p.index] ?? p.part }))
    const shown = buildFullScore(parseFullScore(typed, parts).parts)
    const after = buildFullScore(saved)
    return { tempo, parts: saved.map((p) => temposOf(p.part.measures)), same: temposOf(shown.rows[0].measures).join() === temposOf(after.rows[0].measures).join(), edits: Object.keys(changedEdits).length }
  }
  const nth = (s: string, from: string, to: string, n: number) => { let k = 0; return s.split(from).reduce((a, b) => a + (++k === n ? to : from) + b) }
  assertEq('nothing typed, nothing saved', apply(text).edits, 0)
  for (const n of [1, 2, 3]) {
    assertEq(`changed in section ${n}: in all of them`, apply(nth(text, '♩=120', '♩=90', n)), { tempo: '72', parts: Array(3).fill([0, 0, 90, 0]), same: true, edits: 3 })
    assertEq(`deleted in section ${n}: in all of them`, apply(nth(text, '♩=120 ', '', n)), { tempo: '72', parts: Array(3).fill([0, 0, 0, 0]), same: true, edits: 3 })
  }
  assertEq('new in one section', apply(text.replace('| 1 2 3 4 | 1 2 3 4 |', '| 1 2 3 4 | q=50 1 2 3 4 |')).parts, Array(3).fill([0, 50, 120, 0]))
  assertEq('on a section\'s first bar it is the piece\'s tempo', apply(text.replace('| 1 2 3 4 |', '| q=50 1 2 3 4 |')).tempo, '50')

  const block = [fp(0, '笛子', '| 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 ||'), fp(1, '二胡', '| 1 2 3 4 | [4] ||')]
  const before = serializeFullScore(block)
  const edited = applyFullScoreTextEdit(before.replace('1 2 3 4 | 1 2 3 4 | 1 2 3 4 |', '1 2 3 4 | 1 2 3 4 | q=60 1 2 3 4 |'), before, block, block, '').changedEdits
  assertEq('a change inside the other part\'s [N] block cuts it', edited[1].measures.map((m) => (Array.isArray(m) ? (m as MeasureArray)._tempo ?? 0 : (m as unknown as { _multiRest: number })._multiRest)), [0, 1, 60, 2])
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
