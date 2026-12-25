// The full-score model (src/lib/fullScore.ts): part families, score order, rows of equal length with
// shared marks, concert keys of transposing parts, transposing a whole score.
// Run via: npx tsx scripts/test-full-score.ts

import { FAMILY_LABEL, familyOf, scoreOrder, buildFullScore, transposeFullScore, collectParts, keepEdit } from '../src/lib/fullScore'
import type { Family, FullPart, FullRow, FullScore } from '../src/lib/fullScore'
import { applyFullScoreTextEdit, buildFullScoreCursorMap, carryRegister, parseFullScore, parseFullScoreDetailed, prepareFullScoreParts, sectionNames, serializeFullScore } from '../src/lib/fullScoreText'
import type { TextSection } from '../src/lib/fullScoreText'
import { useScoreStore } from '../src/store/scoreStore'
import type { PartSource } from '../src/lib/scoreFile'
import { computeOrigIdxMap, parseFromText, serializeToText } from '../src/lib/editor'
import { noteBeats } from '../src/lib/duration'
import { jianpuToSemitone, transposeNoteObjects } from '../src/lib/parser'
import {
  activeSpanAt, buildFullPlayback, buildPlaybackEvents, buildRowTimelines,
  expandRepeats, nearestNoteStart, totalBeatsOf,
} from '../src/lib/playback'
import { peakPolyphony, polyphonyFor, rowVolumeDb } from '../src/lib/tonePlayer'
import { renderRowOnGrid } from '../src/lib/renderer'
import type { RowLine } from '../src/lib/renderer'
import { renderFullScoreSVG, headerBottomOf } from '../src/lib/fullScoreSvg'
import type { SystemBox } from '../src/lib/fullScoreSvg'
import { pageBreaks, pageFrame, pageLabel, sanitizeExportName, sliceSvgMarkup } from '../src/lib/exportPages'
import { assemblePagesZip, clampExportScale } from '../src/lib/downloader'
import JSZip from 'jszip'
import { planGrid } from '../src/lib/scoreGrid'
import type { GridBar, ScoreGrid } from '../src/lib/scoreGrid'
import { ScoreFileError, listParts, parseScoreXml, parseXmlPart } from '../src/lib/scoreFile'
import type { ParsedPart, XmlParser } from '../src/lib/scoreFile'
import { DOMParser } from 'linkedom'
import { readFileSync } from 'node:fs'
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

const parse: XmlParser = (text) => new DOMParser().parseFromString(text, 'text/xml') as unknown as Document
const fixture = (name: string) => readFileSync(new URL(`../tests/${name}`, import.meta.url), 'utf8')

const note = (p: Partial<NoteObject> = {}): NoteObject => ({
  degree: 1, octave: 0, type: 'quarter', dot: false, tie: false, rest: false,
  accidental: '', slurStart: false, slurStop: false, ...p,
})
const rest = (type: NoteObject['type'] = 'whole'): NoteObject => note({ degree: 0, rest: true, type })
/** A measure from notes, with marks. */
const bar = (notes: NoteObject[], marks: Partial<MeasureArray> = {}): MeasureArray =>
  Object.assign([...notes], marks) as MeasureArray
const quarters = (...degrees: number[]): NoteObject[] => degrees.map((degree) => note({ degree }))
const full = (marks: Partial<MeasureArray> = {}): MeasureArray => bar(quarters(1, 2, 3, 4), marks)
const silent = (marks: Partial<MeasureArray> = {}): MeasureArray => bar([rest()], marks)

const part = (measures: Measure[], over: Partial<ParsedPart> = {}): ParsedPart => ({
  measures: measures as MeasureArray[], keyStr: 'C', timeStr: '4/4', titleStr: 'T', tempoStr: '90', ...over,
})
const fp = (index: number, name: string, p: ParsedPart): FullPart => ({ index, name, part: p })

/** Marks of a measure, as a plain object (indices left out) */
const marksOf = (m: Measure): Record<string, unknown> => {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(m).sort()) if (!/^\d+$/.test(k)) out[k] = (m as unknown as Record<string, unknown>)[k]
  return out
}
/** Everything a measure list holds, deeply, so a later change to the input shows */
const snapshot = (ms: Measure[]) => JSON.stringify(ms.map((m) => ({ notes: Array.isArray(m) ? [...m] : m, marks: marksOf(m) })))
const marksAt = (s: FullScore, row: number, bar: number) => marksOf(s.rows[row].measures[bar])
const names = (s: FullScore) => s.rows.map((r) => r.name)

// ── Families ─────────────────────────────────────────────────

describe('familyOf', () => {
  const table: Record<Family, string[]> = {
    wind: ['梆笛', '曲笛', '新笛', '高音笙', '低音笙', '唢呐', '管子', '箫', '小号', '圆号', '单簧管', 'Flute', 'Oboe', 'Bassoon', 'Bass Clarinet', 'Trumpet', 'Horn'],
    plucked: ['琵琶', '柳琴', '月琴', '扬琴', '中阮', '大阮', '古筝', '三弦', '箜篌', 'Guitar', 'Harp', 'Bass Guitar'],
    percussion: ['鼓', '排鼓', '板鼓', '定音鼓', '大锣', '小镲', '云锣', '木鱼', '碰铃', 'Timpani', 'Bass Drum', 'Percussion'],
    strings: ['二胡', '高胡', '板胡', '革胡', '低音革胡', '大提琴', '倍大提琴', '低音提琴', 'Violin', 'Viola', 'Cello', 'Double Bass'],
    voice: ['女高音', '合唱', 'Voice', 'Choir'],
    other: ['钢琴', 'Piano', 'Part 3', ''],
  }
  for (const family of Object.keys(table) as Family[]) {
    assertEq(`${family}: ${table[family].join(' ')}`, table[family].map((n) => familyOf(n)), table[family].map(() => family))
  }
  assertEq('case and spaces do not matter', ['  flute ', 'CELLO', 'bass  drum'].map(familyOf), ['wind', 'strings', 'percussion'])
  assertEq('labels', FAMILY_LABEL, { wind: '吹管', plucked: '弹拨', percussion: '打击', strings: '拉弦', voice: '人声', other: '其他' })
})

describe('scoreOrder', () => {
  assertEq('by family, file order inside one', scoreOrder(['二胡', '笛子', '鼓', '琵琶', '大提琴', '笙', '中胡']), [1, 5, 3, 2, 0, 4, 6])
  assertEq('already in order stays', scoreOrder(['笛子', '琵琶', '鼓', '二胡', '合唱', '钢琴']), [0, 1, 2, 3, 4, 5])
  assertEq('stable for one family', scoreOrder(['Cello', 'Violin', 'Viola']), [0, 1, 2])
  assertEq('other last', scoreOrder(['钢琴', '', '笛子']), [2, 0, 1])
  assertEq('none', scoreOrder([]), [])
})

// ── The fixture file ─────────────────────────────────────────

const doc = parseScoreXml(fixture('full_score.xml'), parse)
const FILE_NAMES = listParts(doc).names
const fileParts: FullPart[] = FILE_NAMES.map((name, index) => fp(index, name, parseXmlPart(doc, index, 'full_score.xml', parse)))

describe('tests/full_score.xml', () => {
  assertEq('seven parts in file order', FILE_NAMES, ['二胡', '笛子', '鼓', '琵琶', '大提琴', '笙', '中胡'])
  assertEq('every part has 8 bars', fileParts.map((p) => p.part.measures.length), [8, 8, 8, 8, 8, 8, 8])
  assertEq('a single part has no transposeSemis', fileParts.map((p) => 'transposeSemis' in p.part), fileParts.map(() => false))
  assertEq('and exactly the fields it had', Object.keys(fileParts[0].part).sort(), ['keyStr', 'measures', 'tempoStr', 'timeStr', 'titleStr'])

  const s = buildFullScore([...fileParts].reverse())   // ticked in any order
  assertEq('rows in score order', names(s), ['笛子', '笙', '琵琶', '鼓', '二胡', '大提琴', '中胡'])
  assertEq('row index is the file index', s.rows.map((r) => r.index), [1, 5, 3, 2, 0, 4, 6])
  assertEq('families', s.rows.map((r) => r.family), ['wind', 'wind', 'plucked', 'percussion', 'strings', 'strings', 'strings'])
  assertEq('header', [s.keyStr, s.timeStr, s.tempoStr, s.titleStr], ['D', '4/4', '72', '茉莉花'])
  assertEq('every row is D', s.rows.map((r) => r.keyStr), s.rows.map(() => 'D'))
  assertEq('no row has a key change mark', s.rows.map((r) => '_key' in r.measures[0]), s.rows.map(() => false))
  assertEq('8 bars each', s.rows.map((r) => r.measures.length), [8, 8, 8, 8, 8, 8, 8])
  assertEq('bar lengths', s.barBeats, [4, 4, 4, 4, 4, 4, 4, 4])
  assertEq('no transposition', s.rows.map((r) => r.transposeSemis), [0, 0, 0, 0, 0, 0, 0])
  assertEq('the repeat is on every row, also 鼓 which had none', s.rows.map((r) => [r.measures[0]._repeatStart ?? false, r.measures[3]._repeatEnd ?? false]), s.rows.map(() => [true, true]))
  assertEq('no repeat elsewhere', s.rows.map((r) => r.measures.filter((m, i) => i !== 0 && m._repeatStart || i !== 3 && m._repeatEnd).length), [0, 0, 0, 0, 0, 0, 0])
  assertEq('鼓 rests bars 1-2 as whole-bar rests, one per bar', [s.rows[3].measures[0], s.rows[3].measures[1]].map((m) => m.map((n) => [n.rest, n.type])), [[[true, 'whole']], [[true, 'whole']]])
  const dizi = s.rows[0].measures
  assertEq('笛子 keeps its trill, slur, grace note', [dizi[0][0].ornaments, dizi[0][2].slurStart, dizi[0][3].slurStop, dizi[1][0].graceNote?.degree], [['trill'], true, true, 2])
  assertEq('琵琶 keeps its sixteenths', s.rows[2].measures[0].map((n) => n.type).filter((t) => t === '16th').length, 16)
  assertEq('鼓 keeps its unpitched hits', s.rows[3].measures[2].map((n) => n.degree), [0, 0, 0, 0])
  assertEq('the parts were not changed', fileParts.map((p) => p.part.measures.length), [8, 8, 8, 8, 8, 8, 8])

  const two = buildFullScore([fileParts[1], fileParts[4]])
  assertEq('a subset', names(two), ['笛子', '大提琴'])
  assertEq('a single part is a one-row score', buildFullScore([fileParts[1]]).rows.length, 1)
})

// ── Rows ─────────────────────────────────────────────────────

describe('rows of equal length', () => {
  const a = part([full(), { _multiRest: 3 }, full()])
  const s = buildFullScore([fp(0, '笛子', a)])
  assertEq('[N] becomes N single whole-bar rests', s.rows[0].measures.map((m) => [m.length, m[0].rest, m[0].type]),
    [[4, false, 'quarter'], [1, true, 'whole'], [1, true, 'whole'], [1, true, 'whole'], [4, false, 'quarter']])
  assertEq('which are plain arrays', s.rows[0].measures.every(Array.isArray), true)
  assertEq('bar lengths', s.barBeats, [4, 4, 4, 4, 4])

  const blk = part([full(), { _multiRest: 2, _lineBreak: true, _doubleBar: true }, full()])
  const sb = buildFullScore([fp(0, '笛子', blk)])
  assertEq('the block\'s own marks: line break on the first, double line on the last', sb.rows[0].measures.map(marksOf),
    [{}, { _lineBreak: true }, { _doubleBar: true }, {}])

  const short = part([full(), full()])
  const long = part([full(), full(), full(), full()])
  const s2 = buildFullScore([fp(0, '笛子', long), fp(1, '琵琶', short)])
  assertEq('the longest part sets the bar count', s2.rows.map((r) => r.measures.length), [4, 4])
  assertEq('a short part is padded with whole-bar rests', s2.rows[1].measures.slice(2).map((m) => [m.length, m[0].rest, m[0].type]), [[1, true, 'whole'], [1, true, 'whole']])
  assertEq('the padding is separate arrays', s2.rows[1].measures[2] !== s2.rows[1].measures[3], true)
  assertEq('bar lengths', s2.barBeats, [4, 4, 4, 4])

  const empty = part([])
  assertEq('an empty part is all rests', buildFullScore([fp(0, '笛子', long), fp(1, '鼓', empty)]).rows[1].measures.length, 4)
})

describe('bar lengths', () => {
  const triple = part([bar(quarters(1, 2, 3)), bar(quarters(1, 2, 3)), silent()], { timeStr: '3/4' })
  assertEq('written length of the notes; the meter when all rest', buildFullScore([fp(0, 'a', triple)]).barBeats, [3, 3, 3])
  const six8 = part([bar([note({ type: 'quarter', dot: true }), note({ type: 'quarter', dot: true })]), silent()], { timeStr: '6/8' })
  assertEq('6/8', buildFullScore([fp(0, 'a', six8)]).barBeats, [3, 3])
  const longer = part([full(), bar(quarters(1, 2, 3, 4, 5))])   // 5 beats in a 4/4 bar
  const shorter = part([bar(quarters(1, 2, 3)), full()])
  assertEq('the longest row wins', buildFullScore([fp(0, 'a', longer), fp(1, '鼓', shorter)]).barBeats, [4, 5])
  const tuplet = part([bar([note({ tuplet: 3, type: 'eighth' }), note({ tuplet: 3, type: 'eighth' }), note({ tuplet: 3, type: 'eighth' }), note({ type: 'half' }), note({ type: 'quarter' })])])
  assertEq('a tuplet counts what it plays', buildFullScore([fp(0, 'a', tuplet)]).barBeats, [4])
  const grace = part([bar([note({ graceNote: { degree: 2, octave: 0, accidental: '' }, type: 'whole' })])])
  assertEq('a grace note takes no time', buildFullScore([fp(0, 'a', grace)]).barBeats, [4])
  const change = part([full(), full({ _timeSig: '3/4' }), silent(), silent()], { timeStr: '4/4' })
  assertEq('a meter change moves the rest bars', buildFullScore([fp(0, 'a', change)]).barBeats, [4, 4, 3, 3])
  const mixed = part([bar(quarters(1, 2, 3)), silent()], { timeStr: '3/4' })
  assertEq('a bar of rests beside a bar of notes does not stretch it', buildFullScore([fp(0, 'a', mixed), fp(1, 'b', part([silent(), silent()], { timeStr: '3/4' }))]).barBeats, [3, 3])
})

describe('marks of the whole piece', () => {
  const top = part([full({ _repeatStart: true }), full(), full({ _volta: 1 }), full({ _repeatEnd: true })])
  const mid = part([full(), full({ _timeSig: '3/4' }), full({ _doubleBar: true }), full({ _volta: 2 })])
  const low = part([full(), full(), full({ _lineBreak: true }), full({ _pickup: true })])
  const s = buildFullScore([fp(0, '笛子', top), fp(1, '琵琶', mid), fp(2, '二胡', low)])
  assertEq('rows', names(s), ['笛子', '琵琶', '二胡'])
  const per = (b: number) => [0, 1, 2].map((r) => marksAt(s, r, b))
  assertEq('repeat start in one part is on all', per(0), [{ _repeatStart: true }, { _repeatStart: true }, { _repeatStart: true }])
  assertEq('time signature', per(1), [{ _timeSig: '3/4' }, { _timeSig: '3/4' }, { _timeSig: '3/4' }])
  assertEq('double line and line break, volta 1 vs none', per(2), [
    { _doubleBar: true, _lineBreak: true, _volta: 1 },
    { _doubleBar: true, _lineBreak: true, _volta: 1 },
    { _doubleBar: true, _lineBreak: true, _volta: 1 },
  ])
  assertEq('repeat end, volta 2 (the only one), pickup', per(3), [
    { _pickup: true, _repeatEnd: true, _volta: 2 }, { _pickup: true, _repeatEnd: true, _volta: 2 }, { _pickup: true, _repeatEnd: true, _volta: 2 },
  ])
  const c1 = part([full({ _volta: 1, _timeSig: '2/4' })])
  const c2 = part([full({ _volta: 2, _timeSig: '3/4' })])
  const sc = buildFullScore([fp(0, '琵琶', c2), fp(1, '笛子', c1)])
  assertEq('a conflict is taken from the topmost row (笛子 is on top)', [marksAt(sc, 0, 0), marksAt(sc, 1, 0)], [{ _timeSig: '2/4', _volta: 1 }, { _timeSig: '2/4', _volta: 1 }])
  const v0 = part([full({ _volta: 0 })])
  assertEq('volta 0 is a value, not nothing', [marksAt(buildFullScore([fp(0, '笛子', v0), fp(1, '琵琶', part([full()]))]), 1, 0)], [{ _volta: 0 }])
  const padded = buildFullScore([fp(0, '笛子', part([full(), full()])), fp(1, '琵琶', part([full(), full(), full({ _repeatEnd: true })]))])
  assertEq('a mark on a bar one part does not have reaches its padding', padded.rows.map((r) => marksOf(r.measures[2])), [{ _repeatEnd: true }, { _repeatEnd: true }])
})

describe('a pickup bar', () => {
  const beat = (): MeasureArray => Object.assign([full()[0]], { _pickup: true }) as MeasureArray
  const silentIn = buildFullScore([fp(0, '笛子', part([beat(), full()])), fp(1, '二胡', part([silent({ _pickup: true }), full()]))])
  assertEq('a silent part rests one beat, not a whole bar', silentIn.rows[1].measures[0].map((n) => [n.type, n.rest]), [['quarter', true]])
  assertEq('the bar is one beat long', silentIn.barBeats, [1, 4])
  const dropped = buildFullScore([fp(0, '笛子', part([beat(), full(), full()])), fp(1, '二胡', part([full(), silent()]))])
  assertEq('a part without the pickup starts one bar later', dropped.rows[1].measures.map((m) => m[0].rest), [true, false, true])
  const short = buildFullScore([fp(0, '笛子', part([beat(), full(), full(), full()])), fp(1, '二胡', part([full(), silent()]))])
  assertEq('a part that is shorter for another reason is only filled at its end', short.rows[1].measures.map((m) => m[0].rest), [false, true, true, true])
})

describe('directions', () => {
  const a = part([full({ _directions: ['Segno'] }), full(), full()])
  const b = part([full({ _directions: ['D.C. al Fine'] }), full({ _directions: ['Fine'] }), full()])
  const c = part([full({ _directions: ['Segno', 'rit.'] }), full(), full({ _directions: ['Coda'] })])
  const s = buildFullScore([fp(0, '笛子', a), fp(1, '琵琶', b), fp(2, '二胡', c)])
  assertEq('the union is on the first row', [0, 1, 2].map((i) => s.rows[0].measures[i]._directions), [['Segno', 'D.C. al Fine'], ['Fine'], ['Coda']])
  assertEq('the others keep only their own free text', s.rows.slice(1).map((r) => r.measures.map((m) => m._directions)), [[undefined, undefined, undefined], [['rit.'], undefined, undefined]])
  const words = (...texts: (string[] | null)[]) => buildFullScore(texts.map((d, i) => fp(i, `Part ${i}`, part([d ? full(d.length ? { _directions: d } : {}) : silent()]))))
    .rows.map((r) => r.measures[0]._directions)
  assertEq('"pizz." of a lower row stays with that row', words([], ['pizz.']), [undefined, ['pizz.']])
  assertEq('"rit." of every playing row stands once, on top', words(['rit.'], null, ['rit.', 'pizz.']), [['rit.'], undefined, ['pizz.']])
  const conflict = buildFullScore([fp(0, '笛子', part([full({ _directions: ['Segno'] })])), fp(1, '琵琶', part([full({ _directions: ['segno'] })]))])
  assertEq('one of each kind; the topmost row wins the spelling', conflict.rows[0].measures[0]._directions, ['Segno'])
  const none = buildFullScore([fp(0, '笛子', part([full()])), fp(1, '琵琶', part([full()]))])
  assertEq('no directions at all: no empty list', none.rows.map((r) => '_directions' in r.measures[0]), [false, false])
})

describe('the parts are not changed', () => {
  const a = part([full({ _repeatStart: true, _directions: ['Segno'] }), { _multiRest: 2 }])
  const b = part([silent({ _volta: 1 }), full({ _directions: ['Fine'] }), full()], { keyStr: 'G' })
  const c = part([full()], { keyStr: 'D' })
  const before = [a, b, c].map((p) => snapshot(p.measures))
  const parts = [fp(0, '笛子', a), fp(1, '琵琶', b), fp(2, '二胡', c)]
  const s = buildFullScore(parts)
  assertEq('measures untouched', [a, b, c].map((p) => snapshot(p.measures)), before)
  assertEq('the part lists are the same lists', [a.measures.length, b.measures.length, c.measures.length], [2, 3, 1])
  s.rows[0].measures[0][0].degree = 7
  s.rows[0].measures[0]._volta = 9
  assertEq('editing the score does not reach the input', [a, b, c].map((p) => snapshot(p.measures)), before)
  transposeFullScore(buildFullScore(parts), 'F')
  assertEq('nor does transposing', [a, b, c].map((p) => snapshot(p.measures)), before)
})

describe('errors', () => {
  let err: unknown = null
  try { buildFullScore([]) } catch (e) { err = e }
  assertEq('no part throws a ScoreFileError', err instanceof ScoreFileError, true)
  assertEq('and says something', typeof (err as Error).message === 'string' && (err as Error).message.length > 0, true)
})

// ── Keys, transposing parts ──────────────────────────────────

const XML = (name: string, fifths: number, transpose = '') =>
  `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>${name}</part-name></score-part></part-list>` +
  `<part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>${fifths}</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${transpose}</attributes>` +
  '<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure>' +
  '<measure number="2"><note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part></score-partwise>'
const xmlPart = (name: string, fifths: number, transpose = ''): ParsedPart => parseXmlPart(parseScoreXml(XML(name, fifths, transpose), parse), 0, 'x.xml', parse)
const BB = '<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>'

describe('transposing parts: the reader', () => {
  assertEq('chromatic -2', xmlPart('Clarinet', 2, BB).transposeSemis, -2)
  assertEq('octave-change -1 is 12 more', xmlPart('Bass Clarinet', 2, '<transpose><chromatic>-2</chromatic><octave-change>-1</octave-change></transpose>').transposeSemis, -14)
  assertEq('octave change alone', xmlPart('Piccolo', 0, '<transpose><chromatic>0</chromatic><octave-change>1</octave-change></transpose>').transposeSemis, 12)
  assertEq('zero is not written', 'transposeSemis' in xmlPart('Flute', 0, '<transpose><chromatic>0</chromatic></transpose>'), false)
  assertEq('no transpose element', 'transposeSemis' in xmlPart('Flute', 0), false)
  assertEq('a number that is not one is ignored', 'transposeSemis' in xmlPart('Flute', 0, '<transpose><chromatic>x</chromatic></transpose>'), false)
  assertEq('absurd numbers are held to a sane range', Math.abs(xmlPart('Flute', 0, '<transpose><chromatic>99999999</chromatic></transpose>').transposeSemis ?? 0) <= 96, true)
  assertEq('the part itself is as before', xmlPart('Clarinet', 2, BB).keyStr, 'D')
})

describe('transposing parts in the score', () => {
  // Concert C score: a flute written in C, a B♭ clarinet written in D (fifths 2) that sounds a tone lower
  const flute = xmlPart('Flute', 0)
  const clar = xmlPart('Clarinet', 2, BB)
  const s = buildFullScore([fp(0, 'Flute', flute), fp(1, 'Clarinet', clar)])
  assertEq('the clarinet is in the concert key', s.rows.map((r) => r.keyStr), ['C', 'C'])
  assertEq('header', s.keyStr, 'C')
  assertEq('its digits stay as written (C4 D4 in written D: 7 1)', s.rows[1].measures.map((m) => m[0].degree), clar.measures.map((m) => m[0].degree))
  assertEq('semitones kept on the row', s.rows.map((r) => r.transposeSemis), [0, -2])
  assertEq('no key mark, the key is the header\'s', s.rows.map((r) => '_key' in r.measures[0]), [false, false])

  // Written in C, it sounds B♭: a different key from the score's
  const clarC = xmlPart('Clarinet', 0, BB)
  const sC = buildFullScore([fp(0, 'Flute', flute), fp(1, 'Clarinet', clarC)])
  assertEq('written 1=C of a B♭ clarinet is concert 1=B♭', sC.rows.map((r) => r.keyStr), ['C', 'Bb'])
  assertEq('header is the first on a tie', sC.keyStr, 'C')
  assertEq('a row in another key says so on its first bar', sC.rows.map((r) => r.measures[0]._key), [undefined, 'Bb'])
  assertEq('and only there', sC.rows[1].measures[1]._key, undefined)
  assertEq('its digits are as written', sC.rows[1].measures.map((m) => m[0].degree), [1, 2])
  assertEq('the part\'s own measures got no mark', clarC.measures[0]._key, undefined)

  // Header key: the key most parts share
  const sMajority = buildFullScore([fp(0, 'Flute', flute), fp(1, 'Clarinet', clarC), fp(2, '笛子', flute)])
  assertEq('majority: the clarinet is not the header', [sMajority.keyStr, sMajority.rows.map((r) => r.keyStr)], ['C', ['C', 'Bb', 'C']])
  const sMajority2 = buildFullScore([fp(0, 'Flute', flute), fp(1, 'Clarinet', clarC), fp(2, 'Bass Clarinet', xmlPart('Bass Clarinet', 0, BB))])
  assertEq('majority: two B♭ parts make B♭ the header, the flute gets a mark', [sMajority2.keyStr, sMajority2.rows.map((r) => [r.name, r.keyStr, r.measures[0]._key])],
    ['Bb', [['Flute', 'C', 'C'], ['Clarinet', 'Bb', undefined], ['Bass Clarinet', 'Bb', undefined]]])

  // Octave: the key moves by the semitones, digits and octave marks stay
  const bass = xmlPart('Bass Clarinet', 0, '<transpose><chromatic>-2</chromatic><octave-change>-1</octave-change></transpose>')
  const sBass = buildFullScore([fp(0, 'Flute', flute), fp(1, 'Bass Clarinet', bass)])
  assertEq('the octave is the row\'s transposeSemis, the key only moves by the rest', sBass.rows.map((r) => [r.keyStr, r.transposeSemis]), [['C', 0], ['Bb', -14]])
  assertEq('octave marks as written', sBass.rows[1].measures[0][0].octave, bass.measures[0][0].octave)

  // A key change inside a transposing part moves with the part
  const kc = part([full(), full({ _key: 'G' })], { keyStr: 'C', transposeSemis: -2 } as Partial<ParsedPart>)
  const skc = buildFullScore([fp(0, 'Flute', part([full(), full()])), fp(1, 'Clarinet', kc)])
  assertEq('a mid-piece key moves by the same semitones', skc.rows[1].measures.map((m) => m._key), ['Bb', 'F'])
  assertEq('the input keeps its own', kc.measures.map((m) => m._key), [undefined, 'G'])
  const same = part([full(), full({ _key: 'D' })], { keyStr: 'C' })
  assertEq('a key change back to the header key needs no first-bar mark', buildFullScore([fp(0, 'Flute', part([full(), full()])), fp(1, 'Clarinet', same)]).rows[1].measures.map((m) => m._key), [undefined, 'D'])
})

describe('the header key by majority', () => {
  const k = (key: string) => part([full()], { keyStr: key })
  assertEq('three of four', buildFullScore([fp(0, 'a', k('C')), fp(1, 'b', k('G')), fp(2, 'c', k('G')), fp(3, 'd', k('G'))]).keyStr, 'G')
  assertEq('a tie goes to the first (in score order)', buildFullScore([fp(0, '二胡', k('G')), fp(1, '笛子', k('C'))]).keyStr, 'C')
  assertEq('two against two, first in score order', buildFullScore([fp(0, '二胡', k('G')), fp(1, '笛子', k('C')), fp(2, '大提琴', k('G')), fp(3, '笙', k('C'))]).keyStr, 'C')
  const mixed = buildFullScore([fp(0, '笛子', k('C')), fp(1, '琵琶', k('G')), fp(2, '二胡', k('G'))])
  assertEq('a part in another key gets the mark on its first bar', mixed.rows.map((r) => [r.keyStr, r.measures[0]._key]), [['C', 'C'], ['G', undefined], ['G', undefined]])
  const enh = buildFullScore([fp(0, '笛子', k('F#')), fp(1, '琵琶', k('Gb'))])
  assertEq('F# and Gb are one key; the first spelling is the header\'s', [enh.keyStr, enh.rows.map((r) => r.keyStr), enh.rows.map((r) => r.measures[0]._key)], ['F#', ['F#', 'F#'], [undefined, undefined]])
})

// ── Transposing the whole score ──────────────────────────────

describe('transposeFullScore', () => {
  const s = buildFullScore(fileParts)
  const g = transposeFullScore(s, 'G')
  assertEq('header and rows', [g.keyStr, g.rows.map((r) => r.keyStr)], ['G', g.rows.map(() => 'G')])
  assertEq('the other header fields stay', [g.timeStr, g.tempoStr, g.titleStr, g.barBeats], [s.timeStr, s.tempoStr, s.titleStr, s.barBeats])
  assertEq('F♯ (3 in D) is 7, an octave down, in G', [g.rows[0].measures[0][0].degree, g.rows[0].measures[0][0].octave], [7, -1])
  assertEq('marks survive', g.rows.map((r) => [r.measures[0]._repeatStart, r.measures[3]._repeatEnd]), g.rows.map(() => [true, true]))
  assertEq('the ornaments, slurs and the grace note survive', [g.rows[0].measures[0][0].ornaments, g.rows[0].measures[0][2].slurStart, g.rows[0].measures[1][0].graceNote?.degree], [['trill'], true, 6])
  assertEq('rows, names, families, bar lengths unchanged', [g.rows.map((r) => [r.index, r.name, r.family, r.transposeSemis]), g.barBeats], [s.rows.map((r) => [r.index, r.name, r.family, r.transposeSemis]), s.barBeats])
  assertEq('the input is the same', JSON.stringify(s.rows.map((r) => snapshot(r.measures))), JSON.stringify(buildFullScore(fileParts).rows.map((r) => snapshot(r.measures))))
  assertEq('same key: same score', transposeFullScore(s, 'D').rows.map((r) => snapshot(r.measures)), s.rows.map((r) => snapshot(r.measures)))
  assertEq('there and back', transposeFullScore(g, 'D').rows.map((r) => r.measures.map((m) => [...m].map((n) => [n.degree, n.octave, n.accidental]))), s.rows.map((r) => r.measures.map((m) => [...m].map((n) => [n.degree, n.octave, n.accidental]))))

  // A row in another key moves by the same interval and keeps its mark
  const mix = buildFullScore([fp(0, 'Flute', xmlPart('Flute', 0)), fp(1, 'Clarinet', xmlPart('Clarinet', 0, BB))])
  const mg = transposeFullScore(mix, 'G')
  assertEq('C → G is 7 up: B♭ → F', [mg.keyStr, mg.rows.map((r) => r.keyStr)], ['G', ['G', 'F']])
  assertEq('the other-key row keeps a mark on its first bar, the header-key row has none', mg.rows.map((r) => r.measures[0]._key), [undefined, 'F'])
  assertEq('and not later', mg.rows[1].measures[1]._key, undefined)
  const back = transposeFullScore(mg, 'C')
  assertEq('back again: B♭', [back.keyStr, back.rows.map((r) => [r.keyStr, r.measures[0]._key])], ['C', [['C', undefined], ['Bb', 'Bb']]])

  // A row that is only in the header key now (another row's mark goes away with the change of key)
  const same = buildFullScore([fp(0, 'Flute', xmlPart('Flute', 0)), fp(1, 'Clarinet', xmlPart('Clarinet', 2, BB))])
  assertEq('rows that agree still agree after', transposeFullScore(same, 'Eb').rows.map((r) => [r.keyStr, '_key' in r.measures[0]]), [['Eb', false], ['Eb', false]])

  // A mid-piece key change moves with the row
  const kc = buildFullScore([fp(0, '笛子', part([full(), full({ _key: 'G' }), full()]))])
  const kg = transposeFullScore(kc, 'D')
  assertEq('a key change inside a row moves by the same interval (G is C up a tone: A)', [kg.keyStr, kg.rows[0].measures.map((m) => m._key)], ['D', [undefined, 'A', undefined]])
})

describe('the real sound of a transposing row', () => {
  // sound = written pitch + transposeSemis; the row reads in the concert key, octaveShifts make up the register
  const keyAt = (measures: Measure[], opening: string, m: number) =>
    measures.slice(0, m + 1).reduce((key, bar) => (Array.isArray(bar) && bar._key) || key, opening)
  const sounding = (row: FullRow, m: number): number => {
    const n = row.measures[m][0]
    return jianpuToSemitone(n.degree, n.octave, n.accidental, keyAt(row.measures, row.keyStr, m)) + (row.octaveShifts?.[m] ?? 0)
  }
  const written = (p: ParsedPart, m: number): number => {
    const n = p.measures[m][0]
    return jianpuToSemitone(n.degree, n.octave, n.accidental, keyAt(p.measures, p.keyStr, m)) + (p.transposeSemis ?? 0)
  }
  const cases: [string, ParsedPart][] = [
    ['clarinet written D', xmlPart('Clarinet', 2, BB)],
    ['clarinet written C', xmlPart('Clarinet', 0, BB)],
    ['clarinet written A♭', xmlPart('Clarinet', -4, BB)],
    ['bass clarinet written C', xmlPart('Bass Clarinet', 0, '<transpose><chromatic>-2</chromatic><octave-change>-1</octave-change></transpose>')],
    ['piccolo written C', xmlPart('Piccolo', 0, '<transpose><chromatic>0</chromatic><octave-change>1</octave-change></transpose>')],
    ['alto sax written C (-9)', xmlPart('Alto Sax', 0, '<transpose><chromatic>-9</chromatic></transpose>')],
    ['a part that does not transpose', xmlPart('Flute', 3)],
  ]
  for (const [label, p] of cases) {
    const s = buildFullScore([fp(0, '笛子', xmlPart('Flute', 0)), fp(1, label, p)])
    const row = s.rows[1]
    assertEq(`${label}: both notes sound at written + semis`, [0, 1].map((m) => sounding(row, m)), [0, 1].map((m) => written(p, m)))
    for (const target of ['A', 'Eb']) {
      assertEq(`${label}: the same sound after transposing to ${target}`, [0, 1].map((m) => sounding(transposeFullScore(s, target).rows[1], m)), [0, 1].map((m) => written(p, m)))
    }
  }
  const flat = buildFullScore([fp(0, 'Flute', xmlPart('Flute', 0)), fp(1, 'Clarinet', xmlPart('Clarinet', 2, BB))])
  assertEq('a row that needs no shift has none written', flat.rows.map((r) => 'octaveShifts' in r), [false, false])
  const c = buildFullScore([fp(0, 'Flute', xmlPart('Flute', 0)), fp(1, 'Clarinet', xmlPart('Clarinet', 0, BB))])
  assertEq('B♭ clarinet written in C sounds an octave below the key\'s register', c.rows.map((r) => r.octaveShifts), [undefined, [-12, -12]])

  // Written C → D inside a B♭ clarinet part is concert B♭ → C: only the first key needs the octave
  const turning = { ...part([full(), full({ _key: 'D' }), full({ _key: 'C' })]), transposeSemis: -2 }
  const t = buildFullScore([fp(0, 'Clarinet', turning)])
  assertEq('a key change inside the part gets its own register', t.rows[0].octaveShifts, [-12, 0, -12])
  assertEq('so every bar sounds at written + semis', [0, 1, 2].map((m) => sounding(t.rows[0], m)), [0, 1, 2].map((m) => written(turning, m)))
  assertEq('and after transposing', [0, 1, 2].map((m) => sounding(transposeFullScore(t, 'E').rows[0], m)), [0, 1, 2].map((m) => written(turning, m)))
})

describe('limits', () => {
  const huge = buildFullScore([fp(0, '笛子', part([full(), { _multiRest: 1e9 }, full()]))])
  assertEq('a block of a billion bars is held to 999', huge.rows[0].measures.length, 1001)
  const odd = buildFullScore([fp(0, '笛子', part([full(), { _multiRest: NaN }, { _multiRest: -4 }, { _multiRest: 2.9 }, {} as never, full()]))])
  assertEq('NaN and negative blocks are no bars, 2.9 is two, junk is skipped', odd.rows[0].measures.length, 4)
  const t0 = Date.now()
  const many = Array.from({ length: 30 }, (_, i) => fp(i, `Part ${i + 1}`, part(Array.from({ length: 200 }, (_, b) => (b % 7 === 3 ? silent() : full(b % 5 === 0 ? { _repeatStart: true } : {}))))))
  const big = transposeFullScore(buildFullScore(many), 'G')
  assertEq('30 parts × 200 bars build and transpose', [big.rows.length, big.rows[29].measures.length, big.barBeats.length], [30, 200, 200])
  assertEq('in well under a second', Date.now() - t0 < 1000, true)
})

// ── Task 2: Grid & one part drawn on a shared grid ───────────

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

interface SvgText { x: number; y: number; attrs: string; text: string }
const svgTexts = (svg: string): SvgText[] =>
  [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"([^>]*)>([^<]*)<\/text>/g)]
    .map((m) => ({ x: parseFloat(m[1]), y: parseFloat(m[2]), attrs: m[3], text: m[4] }))
const noteTexts = (svg: string) => svgTexts(svg).filter((t) => t.attrs.includes('class="jn-note"'))
const dashTexts = (svg: string) => svgTexts(svg).filter((t) => t.text === '-' && !t.attrs.includes('class="jn-note"') && t.attrs.includes('font-size="18"'))
const restZeroTexts = (svg: string) => {
  const out: SvgText[] = []
  for (const g of svg.matchAll(/<g class="jn-rest-group"[^>]*>([\s\S]*?)<\/g>/g)) {
    out.push(...svgTexts(g[1]).filter((t) => t.text === '0' && t.attrs.includes('font-size="18"')))
  }
  return out
}
const slurPaths = (svg: string) =>
  [...svg.matchAll(/<path d="M ([\d.-]+),([\d.-]+) Q ([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)"/g)]
    .map((m) => ({ x1: parseFloat(m[1]), y: parseFloat(m[2]), x2: parseFloat(m[5]) }))

/** Parse Route B body (with time signature) into plain MeasureArray[] */
const parseBars = (body: string, time = '4/4'): MeasureArray[] => {
  const parsed = parseFromText(`Title: T\nKey: 1=C\nTime: ${time}\n${body}`)
  return parsed.measures.filter(Array.isArray) as MeasureArray[]
}

const mkRow = (index: number, name: string, measures: MeasureArray[], keyStr = 'C'): FullRow => ({
  index, name, family: familyOf(name), keyStr, measures, transposeSemis: 0,
})

const DIGIT_W = 18 * 0.6

describe('grid alignment: 笛子 / 笙 / 琵琶', () => {
  const diziBars = parseBars("3 3/ 5/ 6/ 1'/ 1'/ 6/")
  const shengBars = parseBars('3 - 6 -')
  const pipaBars = parseBars("3// 3// 3// 3// 5// 5// 5// 5// 6/ 6/ 1'/ 6/")
  const rows = [
    mkRow(0, '笛子', diziBars),
    mkRow(1, '笙', shengBars),
    mkRow(2, '琵琶', pipaBars),
  ]
  const grid: ScoreGrid = planGrid(rows.map((r) => r.measures), '4/4', 700, 4, 80)
  assertEq('one line, one bar', [grid.lines, grid.bars.length, grid.left], [1, 1, 80])
  const rendered: RowLine[][] = rows.map((r, i) => renderRowOnGrid(r, '4/4', grid, { top: i === 0, partIndex: i, isDark: false }))
  const [diziSvg, shengSvg, pipaSvg] = rendered.map((ls) => ls[0].svg)
  const diziNotes = noteTexts(diziSvg)
  const shengNotes = noteTexts(shengSvg)
  const shengDashes = dashTexts(shengSvg)
  const pipaNotes = noteTexts(pipaSvg)

  // Beat 0 (beat 1): dizi[0]='3', sheng[0]='3', pipa[0]='3'
  assertNear('beat 1 digits align across all 3 rows', [diziNotes[0].x, shengNotes[0].x, pipaNotes[0].x], [diziNotes[0].x, diziNotes[0].x, diziNotes[0].x])
  // Beat 1 (beat 2): dizi[1]='3/', sheng dash[0]='-', pipa[4]='5//'
  assertNear('beat 2: 笛子 3/, 笙 -, 琵琶 5// share exact x', [diziNotes[1].x, shengDashes[0].x, pipaNotes[4].x], [diziNotes[1].x, diziNotes[1].x, diziNotes[1].x])
  // Beat 1.5: dizi[2]='5/', pipa[6]='5//'
  assertNear('beat 2.5: 笛子 5/ and 琵琶 5// align', diziNotes[2].x, pipaNotes[6].x)
  // Beat 2 (beat 3): dizi[3]='6/', sheng[1]='6', pipa[8]='6/'
  assertNear('beat 3: 笛子 6/, 笙 6, 琵琶 6/ align', [diziNotes[3].x, shengNotes[1].x, pipaNotes[8].x], [diziNotes[3].x, diziNotes[3].x, diziNotes[3].x])
  // Beat 2.5: dizi[4]="1'/", pipa[9]='6/'
  assertNear('beat 3.5: 笛子 1\'/ and 琵琶 6/ align', diziNotes[4].x, pipaNotes[9].x)
  // Beat 3 (beat 4): dizi[5]="1'/", sheng dash[1]='-', pipa[10]="1'/"
  assertNear('beat 4: 笛子 1\'/, 笙 -, 琵琶 1\'/ align', [diziNotes[5].x, shengDashes[1].x, pipaNotes[10].x], [diziNotes[5].x, diziNotes[5].x, diziNotes[5].x])
  // Beat 3.5: dizi[6]='6/', pipa[11]='6/'
  assertNear('beat 4.5: 笛子 6/ and 琵琶 6/ align', diziNotes[6].x, pipaNotes[11].x)
  // Every digit matches grid.bars[0].digitAt(beat)
  assertNear('笙 dashes stand at grid.bars[0].digitAt(1) and digitAt(3)', [shengDashes[0].x, shengDashes[1].x], [grid.bars[0].digitAt(1), grid.bars[0].digitAt(3)])
})

describe('grid alignment with accidental, grace note, before-ornament, 剁音, TK', () => {
  const cases: [string, string][] = [
    ['accidental #', '#1 #2 #3 #4'],
    ['grace note', '1[2] 2[3] 3[4] 4[5]'],
    ['before-ornament 上滑', '1[上滑] 2[上滑] 3[上滑] 4[上滑]'],
    ['剁音 (duoyin)', '1[剁] 2[剁] 3[剁] 4[剁]'],
    ['TK sign', '1[TK] 2[TK] 3[TK] 4[TK]'],
    ['mixed on beat 0 & beat 2', '#1[2][上滑] 2 3[剁][TK] 4'],
  ]
  for (const [label, decorated] of cases) {
    const plain = mkRow(0, '笛子', parseBars('1 2 3 4'))
    const dec = mkRow(1, '琵琶', parseBars(decorated))
    const grid = planGrid([plain.measures, dec.measures], '4/4', 700, 4, 80)
    const s0 = renderRowOnGrid(plain, '4/4', grid, { top: true, partIndex: 0, isDark: false })[0].svg
    const s1 = renderRowOnGrid(dec, '4/4', grid, { top: false, partIndex: 1, isDark: false })[0].svg
    const xs0 = noteTexts(s0).map((t) => t.x)
    const xs1 = noteTexts(s1).map((t) => t.x)
    assertNear(`${label}: all 4 digits align with plain row`, xs1, xs0)
    // Beat 0's digit stays inside bar and leaves room for anything before it
    assertEq(`${label}: beat 0 digit >= bar left`, xs0[0] >= grid.bars[0].x + grid.bars[0].lead, true)
    // All non-digit left marks sit >= bar.x
    const allTexts = svgTexts(s1)
    assertEq(`${label}: no text left of bar.x`, allTexts.every((t) => t.x >= grid.bars[0].x), true)
  }
})

describe('grid alignment: tuplets and minimum digit width', () => {
  // Triplet over two eighths
  const trip = mkRow(0, '笛子', parseBars('~3 1/ 2/ 3/ 4 5 6'))
  const eights = mkRow(1, '琵琶', parseBars('1/ 2/ 4 5 6'))
  const g3 = planGrid([trip.measures, eights.measures], '4/4', 700, 4, 80)
  const t3 = noteTexts(renderRowOnGrid(trip, '4/4', g3, { top: true, partIndex: 0, isDark: false })[0].svg).map((t) => t.x)
  const e2 = noteTexts(renderRowOnGrid(eights, '4/4', g3, { top: false, partIndex: 1, isDark: false })[0].svg).map((t) => t.x)
  assertNear('3-over-2: beat 0 and beat 1..3 align', [t3[0], t3[3], t3[4], t3[5]], [e2[0], e2[2], e2[3], e2[4]])
  assertEq('3-over-2: strict time order 0 < 1/3 < 1/2 < 2/3 < 1', t3[0] < t3[1] && t3[1] < e2[1] && e2[1] < t3[2] && t3[2] < t3[3], true)

  // 5-tuplet over 4 sixteenths
  const quint = mkRow(0, '笛子', parseBars('~5 1// 2// 3// 4// 5// 6 7 1'))
  const sixts = mkRow(1, '琵琶', parseBars('1// 2// 3// 4// 6 7 1'))
  const g5 = planGrid([quint.measures, sixts.measures], '4/4', 700, 4, 80)
  const q5 = noteTexts(renderRowOnGrid(quint, '4/4', g5, { top: true, partIndex: 0, isDark: false })[0].svg).map((t) => t.x)
  const s4 = noteTexts(renderRowOnGrid(sixts, '4/4', g5, { top: false, partIndex: 1, isDark: false })[0].svg).map((t) => t.x)
  assertNear('5-over-4: beat 0 and beats 1..3 align', [q5[0], q5[5], q5[6], q5[7]], [s4[0], s4[4], s4[5], s4[6]])
  assertEq('5-over-4: strict time order across all internal onsets',
    q5[0] < q5[1] && q5[1] < s4[1] && s4[1] < q5[2] && q5[2] < s4[2] && s4[2] < q5[3] && q5[3] < s4[3] && s4[3] < q5[4] && q5[4] < q5[5], true)

  // No two digits of a row closer than DIGIT_WIDTH, even for 16th triplets and 32nd triplets
  const dense = mkRow(0, '笛子', parseBars('~3 1/// 2/// 3/// ~3 4// 5// 6// ~3 1// 2// 3// 5'))
  const gDense = planGrid([dense.measures], '4/4', 700, 4, 80)
  const dxs = noteTexts(renderRowOnGrid(dense, '4/4', gDense, { top: true, partIndex: 0, isDark: false })[0].svg).map((t) => t.x)
  const minGap = dxs.slice(1).reduce((m, x, i) => Math.min(m, x - dxs[i]), Infinity)
  assertEq(`no two digits closer than DIGIT_WIDTH (${DIGIT_W}), got ${minGap.toFixed(2)}`, minGap >= DIGIT_W, true)
})

describe('grid alignment: 6/8 and 5/8 whole-bar rests', () => {
  // 6/8: two dotted 0s at beats 0 and 1.5
  const m68 = mkRow(0, '笛子', parseBars('1/ 2/ 3/ 4/ 5/ 6/', '6/8'))
  const r68 = mkRow(1, '笙', [silent()])
  const g68 = planGrid([m68.measures, r68.measures], '6/8', 700, 4, 80)
  const n68 = noteTexts(renderRowOnGrid(m68, '6/8', g68, { top: true, partIndex: 0, isDark: false })[0].svg)
  const r68Svg = renderRowOnGrid(r68, '6/8', g68, { top: false, partIndex: 1, isDark: false })[0].svg
  const z68 = restZeroTexts(r68Svg)
  assertEq('6/8 whole-bar rest draws 2 zeros', z68.length, 2)
  assertNear('6/8 zeros align with 1/ (beat 0) and 4/ (beat 1.5)', [z68[0].x, z68[1].x], [n68[0].x, n68[3].x])
  assertEq('6/8 zeros carry duration dots', [...r68Svg.matchAll(/<circle /g)].length, 2)

  // 5/8: five underlined 0s at beats 0, 0.5, 1, 1.5, 2
  const m58 = mkRow(0, '笛子', parseBars('1/ 2/ 3/ 4/ 5/', '5/8'))
  const r58 = mkRow(1, '笙', [silent()])
  const g58 = planGrid([m58.measures, r58.measures], '5/8', 700, 4, 80)
  const n58 = noteTexts(renderRowOnGrid(m58, '5/8', g58, { top: true, partIndex: 0, isDark: false })[0].svg)
  const r58Svg = renderRowOnGrid(r58, '5/8', g58, { top: false, partIndex: 1, isDark: false })[0].svg
  const z58 = restZeroTexts(r58Svg)
  assertEq('5/8 whole-bar rest draws 5 zeros', z58.length, 5)
  assertNear('5/8 zeros align with all 5 eighth notes', z58.map((z) => z.x), n58.map((n) => n.x))
  assertEq('5/8 zeros carry 5 underlines', [...r58Svg.matchAll(/<line /g)].length, 5)
})

describe('grid alignment: 3-beat bar over 4-beat bar', () => {
  const b3 = mkRow(0, '笛子', [bar(quarters(1, 2, 3)), full()])
  const b4 = mkRow(1, '琵琶', [full(), full()])
  const g = planGrid([b3.measures, b4.measures], '4/4', 700, 4, 80)
  const n0 = noteTexts(renderRowOnGrid(b3, '4/4', g, { top: true, partIndex: 0, isDark: false })[0].svg)
  const n1 = noteTexts(renderRowOnGrid(b4, '4/4', g, { top: false, partIndex: 1, isDark: false })[0].svg)
  assertNear('bar 1 beats 0..2 align', [n0[0].x, n0[1].x, n0[2].x], [n1[0].x, n1[1].x, n1[2].x])
  assertNear('bar 2 beat 0 aligns after mismatched bar 1', n0[3].x, n1[4].x)
  assertEq('bar 1 beat 3 sits right of beat 2', n1[3].x > n1[2].x + DIGIT_W, true)
})

describe('grid lines: slur across line end and _lineBreak', () => {
  // 5 bars, perLine = 4 -> bars 0-3 on line 0, bar 4 on line 1; slur from bar 3 last note to bar 4 first note
  const ms = [full(), full(), full(), full(), full()]
  ms[3][3].slurStart = true
  ms[4][0].slurStop = true
  const row = mkRow(0, '笛子', ms)
  const g = planGrid([ms], '4/4', 800, 4, 80)
  assertEq('5 bars at 4/line -> 2 lines', [g.lines, g.bars.map((b) => b.line)], [2, [0, 0, 0, 0, 1]])
  const lines = renderRowOnGrid(row, '4/4', g, { top: true, partIndex: 0, isDark: false })
  assertEq('returns 2 RowLines', lines.length, 2)
  assertEq('slur drawn on line 0', slurPaths(lines[0].svg).length, 1)
  assertEq('slur continued on line 1', slurPaths(lines[1].svg).length, 1)
  assertNear('line 0 slur reaches line 0 right edge', slurPaths(lines[0].svg)[0].x2, g.bars[3].x + g.bars[3].width)

  // Bars 1-2 / 3-6 with a _lineBreak on bar index 2 (bar 3)
  const brk = [full(), full(), full({ _lineBreak: true }), full(), full(), full()]
  const gBrk = planGrid([brk], '4/4', 800, 4, 80)
  assertEq('_lineBreak splits bars 1-2 / 3-6', [gBrk.lines, gBrk.bars.map((b) => b.line)], [2, [0, 0, 1, 1, 1, 1]])
  // Full line (bars 3-6) stretches to available width
  assertNear('full line 1 reaches left + available', gBrk.bars[5].x + gBrk.bars[5].width, 80 + 800)
})

describe('grid drawing rules: data-p, top-only marks, no barlines/header, up/down', () => {
  const r0 = mkRow(0, '笛子', [
    full({ _repeatStart: true, _volta: 1, _directions: ['Segno'] }),
    silent(),
    silent(),
    full({ _repeatEnd: true, _doubleBar: true, _directions: ['Fine'], _dynamic: 'mf', _wedge: 'cresc' }),
  ])
  const r1 = mkRow(1, '二胡', [
    full({ _repeatStart: true, _volta: 1, _directions: ['pizz.'] }),
    silent(),
    silent(),
    bar([note({ degree: 5, octave: -2, chordNotes: [{ degree: 1, octave: -2, accidental: '' }] }), note({ degree: 6 }), note({ degree: 5 }), note({ degree: 3 })], { _repeatEnd: true, _doubleBar: true }),
  ])
  const g = planGrid([r0.measures, r1.measures], '4/4', 800, 4, 80)
  const topLines = renderRowOnGrid(r0, '4/4', g, { top: true, partIndex: 0, isDark: false })
  const botLines = renderRowOnGrid(r1, '4/4', g, { top: false, partIndex: 1, isDark: false })
  const topSvg = topLines[0].svg
  const botSvg = botLines[0].svg

  // No header, barline, repeat sign, or double line
  assertEq('no header text', /Key:|Time:|Tempo:/.test(topSvg), false)
  assertEq('no barline', /y1="-15" y2="5"/.test(topSvg) || /y1="-15" y2="5"/.test(botSvg), false)
  assertEq('no repeat sign', /stroke-width="3"/.test(topSvg) || /stroke-width="3"/.test(botSvg), false)

  // Measure number and volta only with top
  assertEq('top has measure number and volta', topSvg.includes('jn-volta') && svgTexts(topSvg).some((t) => t.text === '1' && t.attrs.includes('font-size="10"')), true)
  assertEq('non-top has no measure number and no volta', botSvg.includes('jn-volta') || svgTexts(botSvg).some((t) => t.text === '1' && t.attrs.includes('font-size="10"')), false)

  // Directions as stored on each row
  assertEq('top draws Segno and Fine', topSvg.includes('jn-segno') && topSvg.includes('Fine'), true)
  assertEq('bottom draws its own pizz. and no Segno', botSvg.includes('pizz.') && !botSvg.includes('jn-segno'), true)

  // data-p on every note and rest group, and data-m matches computeOrigIdxMap
  const topNotes = noteTexts(topSvg)
  const botNotes = noteTexts(botSvg)
  assertEq('every top note has data-p="0"', topNotes.every((t) => t.attrs.includes('data-p="0"')), true)
  assertEq('every bottom note has data-p="1"', botNotes.every((t) => t.attrs.includes('data-p="1"')), true)
  const topRestGroups = [...topSvg.matchAll(/<g class="jn-rest-group"([^>]*)>/g)].map((m) => m[1])
  assertEq('2 uncollapsed rest groups with data-p="0"', [topRestGroups.length, topRestGroups.every((a) => a.includes('data-p="0"'))], [2, true])
  const origMap = computeOrigIdxMap(r0.measures)
  const bar3DataM = topNotes[4].attrs.match(/data-m="(\d+)"/)?.[1]
  assertEq('bar 3 data-m matches computeOrigIdxMap across 2 consecutive rests', Number(bar3DataM), origMap.get(3))

  // up/down bounds reflect ink (volta on top -> up >= 44; hairpin on top -> down >= 35; chord with octave -2 on bottom -> down > 30)
  assertEq('top up covers volta (>= 44)', topLines[0].up >= 44, true)
  assertEq('top down covers hairpin (>= 35)', topLines[0].down >= 35, true)
  assertEq('bottom down covers low chord stack (> 30)', botLines[0].down > 30, true)
  assertEq('bottom up < top up (no volta/measure number)', botLines[0].up < topLines[0].up, true)
})

describe('grid extras: beaming continuity, short ties, proportional slack, lead, top headroom', () => {
  // Beamed eighths in Row 0 over sixteenths in Row 1: beam underline connects without gap
  const r0 = mkRow(0, '笛子', parseBars('1/ 2/ 3 4 5'))
  const r1 = mkRow(1, '琵琶', parseBars('1// 2// 3// 4// 3 4 5'))
  const gBeam = planGrid([r0.measures, r1.measures], '4/4', 700, 4, 80)
  const sBeam = renderRowOnGrid(r0, '4/4', gBeam, { top: true, partIndex: 0, isDark: false })[0].svg
  const beamLines = [...sBeam.matchAll(/<line x1="([\d.-]+)" y1="4" x2="([\d.-]+)" y2="4"/g)]
    .map((m) => ({ x1: parseFloat(m[1]), x2: parseFloat(m[2]) }))
  assertEq('two beamed eighths produce 2 underline segments', beamLines.length, 2)
  assertNear('connected beam segments meet with zero gap', beamLines[0].x2, beamLines[1].x1)

  // Short tie across a line break is drawn on both lines
  const tieBars = [
    bar([note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 5, type: 'eighth' }), note({ degree: 5, type: 'eighth' })]),
    bar([note({ degree: 5, type: 'eighth', tie: true }), note({ degree: 6, type: 'eighth' }), note({ degree: 1 }), note({ degree: 2 }), note({ degree: 3 })], { _lineBreak: true }),
  ]
  const gTie = planGrid([tieBars], '4/4', 700, 4, 80)
  const tieLines = renderRowOnGrid(mkRow(0, '笛子', tieBars), '4/4', gTie, { top: true, partIndex: 0, isDark: false })
  assertEq('cross-line short tie drawn on line 0 and line 1', [tieLines[0].svg.includes('class="jn-tie"'), tieLines[1].svg.includes('class="jn-tie"')], [true, true])

  // Proportional slack: bar with half note (2 beats) + two quarters (1 beat each), stretched to 400
  const propBars = [bar([note({ degree: 1, type: 'half' }), note({ degree: 2 }), note({ degree: 3 })])]
  const gNat = planGrid([propBars], '4/4', 400, 0, 80)
  const gStr = planGrid([propBars], '4/4', 400, 1, 80)
  const slack = gStr.bars[0].width - gNat.bars[0].width
  const d0Nat = gNat.bars[0].digitAt(0); const d2Nat = gNat.bars[0].digitAt(2); const d3Nat = gNat.bars[0].digitAt(3)
  const d0Str = gStr.bars[0].digitAt(0); const d2Str = gStr.bars[0].digitAt(2); const d3Str = gStr.bars[0].digitAt(3)
  assertNear('beat 0 stays fixed when slack is added', d0Str, d0Nat)
  assertNear('half note span grows by 2/4 of slack', (d2Str - d0Str) - (d2Nat - d0Nat), slack * 0.5)
  assertNear('quarter note span grows by 1/4 of slack', (d3Str - d2Str) - (d3Nat - d2Nat), slack * 0.25)

  // One row has _key, both have _timeSig and _repeatStart: lead reserves all three and digits align
  const k0 = mkRow(0, '笛子', [full({ _timeSig: '3/4', _repeatStart: true })])
  const k1 = mkRow(1, '单簧管', [full({ _key: 'Bb', _timeSig: '3/4', _repeatStart: true })])
  const gLead = planGrid([k0.measures, k1.measures], '4/4', 700, 4, 80)
  assertEq('lead reserves key (32) + timeSig (24) + repeatStart (12) = 68', gLead.bars[0].lead, 68)
  const ks0 = renderRowOnGrid(k0, '4/4', gLead, { top: true, partIndex: 0, isDark: false })[0].svg
  const ks1 = renderRowOnGrid(k1, '4/4', gLead, { top: false, partIndex: 1, isDark: false })[0].svg
  assertNear('digits align after per-row _key + shared _timeSig + _repeatStart', noteTexts(ks0).map((t) => t.x), noteTexts(ks1).map((t) => t.x))
  const ts0 = svgTexts(ks0).find((t) => t.text === '3/4')!
  const ts1 = svgTexts(ks1).find((t) => t.text === '3/4')!
  assertNear('_timeSig aligns vertically across rows', ts0.x, ts1.x)

  // Top headroom: tall ornament stack + volta lifts volta and increases RowLine.up
  const plainTop = mkRow(0, '笛子', [full({ _volta: 1 })])
  const crowdTop = mkRow(0, '笛子', [bar([note({ degree: 1, octave: 2, ornaments: ['trill', 'duoyin', 'tongueTK'] }), note({ degree: 2 }), note({ degree: 3 }), note({ degree: 4 })], { _volta: 1 })])
  const gH = planGrid([crowdTop.measures], '4/4', 700, 4, 80)
  const plainL = renderRowOnGrid(plainTop, '4/4', gH, { top: true, partIndex: 0, isDark: false })[0]
  const crowdL = renderRowOnGrid(crowdTop, '4/4', gH, { top: true, partIndex: 0, isDark: false })[0]
  assertEq(`crowded top volta increases up (${crowdL.up} > ${plainL.up})`, crowdL.up > plainL.up, true)
})

describe('full_score.xml on a shared grid', () => {
  const s = buildFullScore(fileParts)
  const grid = planGrid(s.rows.map((r) => r.measures), s.timeStr, 1200, 4, 100)
  assertEq('8 bars at 4/line (width 1200) -> 2 lines', [grid.lines, grid.bars.length], [2, 8])
  const rowLines = s.rows.map((r, i) => renderRowOnGrid(r, s.timeStr, grid, { top: i === 0, partIndex: i, isDark: false }))
  assertEq('every row produces 2 RowLines', rowLines.map((ls) => ls.length), s.rows.map(() => 2))
  // Check beat 0 of bar 0 across all playing rows (skip 鼓 which rests in bar 0)
  const bar0FirstXs = rowLines.filter((_, i) => i !== 3).map((ls) => noteTexts(ls[0].svg)[0].x)
  const drumRest0X = restZeroTexts(rowLines[3][0].svg)[0].x
  assertNear('all 6 playing rows + 鼓 rest 0 align at bar 0 beat 0', [...bar0FirstXs, drumRest0X], Array(7).fill(grid.bars[0].digitAt(0)))
  // Check every bar's slotEnd is strictly > digitAt(0)
  assertEq('the first digit of a bar stands 8 px off its barline or repeat sign', Math.min(...grid.bars.map((b: GridBar) => b.digitAt(0) - b.x - b.lead)), 8)
  assertEq('slotEnd(0) > digitAt(0) for every bar', grid.bars.every((b: GridBar) => b.slotEnd(0) > b.digitAt(0)), true)
  // Check no two digits of any row on any line are closer than DIGIT_WIDTH
  let minAnyGap = Infinity
  for (const ls of rowLines) {
    for (const l of ls) {
      const xs = noteTexts(l.svg).map((t) => t.x)
      for (let i = 1; i < xs.length; i++) minAnyGap = Math.min(minAnyGap, xs[i] - xs[i - 1])
    }
  }
  assertEq(`full_score.xml: no two digits closer than ${DIGIT_W} (got ${minAnyGap.toFixed(2)})`, minAnyGap >= DIGIT_W, true)
  // Narrower width wraps cleanly when 4 dense bars exceed available
  const narrow = planGrid(s.rows.map((r) => r.measures), s.timeStr, 900, 4, 100)
  assertEq('narrower width breaks early (> 2 lines)', narrow.lines > 2, true)
  assertEq('noteBeats sanity', noteBeats(note()), 1)
})

// ── Task 3: Full-score SVG page ──────────────────────────────

interface SvgLine { x1: number; y1: number; x2: number; y2: number; sw: number }
const svgLines = (svg: string): SvgLine[] =>
  [...svg.matchAll(/<line x1="([\d.-]+)" y1="([\d.-]+)" x2="([\d.-]+)" y2="([\d.-]+)"[^>]*stroke-width="([\d.-]+)"/g)]
    .map((m) => ({ x1: parseFloat(m[1]), y1: parseFloat(m[2]), x2: parseFloat(m[3]), y2: parseFloat(m[4]), sw: parseFloat(m[5]) }))

interface SvgCircle { cx: number; cy: number; r: number }
const svgCircles = (svg: string): SvgCircle[] =>
  [...svg.matchAll(/<circle cx="([\d.-]+)" cy="([\d.-]+)" r="([\d.-]+)"/g)]
    .map((m) => ({ cx: parseFloat(m[1]), cy: parseFloat(m[2]), r: parseFloat(m[3]) }))

const svgDims = (svg: string) => {
  const m = svg.match(/<svg[^>]*width="([\d.-]+)" height="([\d.-]+)"/)
  return m ? { width: parseFloat(m[1]), height: parseFloat(m[2]) } : { width: 0, height: 0 }
}

const partNameTexts = (svg: string) =>
  svgTexts(svg).filter((t) => t.attrs.includes('class="jn-part-name"'))

const bracketPaths = (svg: string) =>
  [...svg.matchAll(/<path class="jn-bracket" d="M ([\d.-]+),([\d.-]+) L ([\d.-]+),([\d.-]+) L ([\d.-]+),([\d.-]+) L ([\d.-]+),([\d.-]+)"[^>]*stroke-width="([\d.-]+)"/g)]
    .map((m) => ({
      hookX: parseFloat(m[1]), y1: parseFloat(m[2]),
      x: parseFloat(m[3]), y2: parseFloat(m[6]),
      hookLen: parseFloat(m[1]) - parseFloat(m[3]),
      sw: parseFloat(m[9]),
    }))

/** Row groups translated to their absolute baseline y (parsed via DOMParser so nested <g>s stay intact) */
const rowGroups = (svg: string) => {
  const d = new DOMParser().parseFromString(svg, 'image/svg+xml')
  return [...d.querySelectorAll('g.jn-row')].map((el) => {
    const tr = el.getAttribute('transform') ?? ''
    const m = tr.match(/translate\(0,\s*([\d.-]+)\)/)
    return { y: m ? parseFloat(m[1]) : 0, inner: el.innerHTML }
  })
}

describe('fullScoreSvg: names, brackets, barlines, repeats, measure numbers', () => {
  const s = buildFullScore(fileParts)
  const { svg, systems }: { svg: string; systems: SystemBox[] } = renderFullScoreSVG(s, 1100, 4, false)
  const dims = svgDims(svg)

  assertEq('valid SVG with positive dimensions', dims.width > 0 && dims.height > 0, true)
  assertEq('header uses renderHeader (title, Key, Time, Tempo)', svg.includes('茉莉花') && svg.includes('Key: 1=D') && svg.includes('Time: 4/4') && svg.includes('Tempo: 72'), true)
  assertEq('light mode uses #0A0A0A ink', svg.includes('#0A0A0A') && !svg.includes('#FFFFFF'), true)
  const darkOut = renderFullScoreSVG(s, 1100, 4, true)
  assertEq('dark mode uses #FFFFFF ink', darkOut.svg.includes('#FFFFFF') && !darkOut.svg.includes('#0A0A0A'), true)

  // Names left of every system
  assertEq('at least 2 systems', systems.length >= 2, true)
  const nameNodes = partNameTexts(svg)
  assertEq('part names repeated on every system (7 parts × systems)', nameNodes.length, 7 * systems.length)
  assertEq('names are 14px, right-aligned (text-anchor="end")', nameNodes.every((n) => n.attrs.includes('font-size="14"') && n.attrs.includes('text-anchor="end"')), true)

  // System 0 baselines read from part names
  const sys0Names = nameNodes.slice(0, 7)
  assertEq('system 0 names in score order', sys0Names.map((n) => n.text), ['笛子', '笙', '琵琶', '鼓', '二胡', '大提琴', '中胡'])
  const ys0 = sys0Names.map((n) => n.y)

  // Baselines at least 54 apart
  const minStep = ys0.slice(1).reduce((m, y, i) => Math.min(m, y - ys0[i]), Infinity)
  assertEq(`baselines at least 54 apart (got ${minStep})`, minStep >= 54, true)

  // Brackets: 吹管 (rows 0-1) and 拉弦 (rows 4-6) get brackets; 琵琶 (row 2) and 鼓 (row 3) get none
  const brackets = bracketPaths(svg)
  assertEq('2 brackets per system (吹管 + 拉弦)', brackets.length, 2 * systems.length)
  const b0Wind = brackets[0]
  const b0Str = brackets[1]
  assertEq('bracket is 2px stroke with 8px hooks', [b0Wind.sw, b0Wind.hookLen, b0Str.sw, b0Str.hookLen], [2, 8, 2, 8])
  assertNear('吹管 bracket spans ys[0]-18 to ys[1]+8', [b0Wind.y1, b0Wind.y2], [ys0[0] - 18, ys0[1] + 8])
  assertNear('拉弦 bracket spans ys[4]-18 to ys[6]+8', [b0Str.y1, b0Str.y2], [ys0[4] - 18, ys0[6] + 8])
  assertNear('names sit 12px left of bracket', sys0Names[0].x, b0Wind.x - 12)

  // System line at left joins all rows (10px right of bracket)
  const systemX = b0Wind.x + 14
  const lines = svgLines(svg)
  const sys0LeftLine = lines.find((l) => Math.abs(l.x1 - systemX) < 0.01 && Math.abs(l.x2 - systemX) < 0.01 && Math.abs(l.y1 - (ys0[0] - 18)) < 0.01 && Math.abs(l.y2 - (ys0[6] + 8)) < 0.01 && l.sw === 1)
  assertEq('system line at left joins all rows (ys[0]-18 to ys[6]+8)', !!sys0LeftLine, true)

  // Internal barlines: broken between families and joined inside bracketed families
  const firstBarRightLines = lines.filter((l) => l.x1 === l.x2 && l.x1 > systemX + 50 && l.y1 >= ys0[0] - 19 && l.y2 <= ys0[6] + 9 && l.sw === 1)
  const bar1X = Math.min(...firstBarRightLines.map((l) => l.x1))
  const bar1Segs = firstBarRightLines.filter((l) => Math.abs(l.x1 - bar1X) < 0.01).sort((a, b) => a.y1 - b.y1)
  assertEq('bar 1 barline has 4 separate segments (吹管, 琵琶, 鼓, 拉弦)', bar1Segs.length, 4)
  assertNear('bar 1 segment spans match the 4 groups',
    bar1Segs.flatMap((seg) => [seg.y1, seg.y2]),
    [ys0[0] - 18, ys0[1] + 8, ys0[2] - 18, ys0[2] + 8, ys0[3] - 18, ys0[3] + 8, ys0[4] - 18, ys0[6] + 8])

  // Repeat start on bar 0: thick + thin lines over each group, 2 dots per row (14 dots)
  const repStartThick = lines.filter((l) => l.x1 === l.x2 && Math.abs(l.x1 - systemX) < 0.01 && l.sw === 3 && l.y1 >= ys0[0] - 19 && l.y2 <= ys0[6] + 9)
  assertEq('repeat start thick line over each of 4 groups', repStartThick.length, 4)
  const repStartDots = svgCircles(svg).filter((c) => c.r === 2 && Math.abs(c.cx - (systemX + 8)) < 0.01 && c.cy >= ys0[0] - 18 && c.cy <= ys0[6] + 8)
  assertEq('repeat start has 2 dots per row (14 total)', repStartDots.length, 14)

  // Repeat end on bar 3: 2 dots per row (14 dots) + thin & thick lines over 4 groups
  const repEndAllDots = svgCircles(svg).filter((c) => c.r === 2 && Math.abs(c.cx - (systemX + 8)) > 1)
  assertEq('repeat end has 2 dots per row (14 total)', repEndAllDots.length, 14)

  // Final double line on last bar (bar 7): 4 thick lines (sw === 3) at rightmost bar end
  const lastSys = systems[systems.length - 1]
  const finalThick = lines.filter((l) => l.x1 === l.x2 && l.sw === 3 && l.y1 >= lastSys.top && l.y2 <= lastSys.bottom)
  assertEq('last bar ends with final thick line on all 4 groups', finalThick.length, 4)

  // Measure numbers once per system (only in top row)
  const measNumTexts = svgTexts(svg).filter((t) => t.attrs.includes('font-size="10"') && t.attrs.includes('font-style="italic"') && /^\d+$/.test(t.text))
  assertEq('measure numbers printed once per system', measNumTexts.length, systems.length)

  // Systems cover everything and have 40px gap between systems
  assertEq('systems[s].top >= systems[s-1].bottom + 40', systems.slice(1).every((b, i) => b.top >= systems[i].bottom + 40 - 0.01), true)
  assertEq('systems[0].top is below header (> 76)', systems[0].top > 76, true)
  assertEq('last system bottom fits inside SVG height', systems[systems.length - 1].bottom < dims.height, true)
})

describe('fullScoreSvg: brackets for single row and 其他', () => {
  // 1 wind row + 2 other rows -> ZERO brackets, 3 separate barline segments
  const s = buildFullScore([
    fp(0, '笛子', part([full(), full()])),
    fp(1, '钢琴', part([full(), full()])),
    fp(2, 'Part 3', part([full(), full()])),
  ])
  const { svg } = renderFullScoreSVG(s, 800, 4, false)
  assertEq('no bracket for single 吹管 or two 其他 rows', bracketPaths(svg).length, 0)
  const ys = partNameTexts(svg).map((n) => n.y)
  const lines = svgLines(svg)
  const midLines = lines.filter((l) => l.x1 === l.x2 && l.sw === 1 && l.x1 > 100 && l.y2 - l.y1 < 40)
  // Bar 1 right barline + Bar 2 final thin barline -> 3 segments each = 6
  assertEq('barlines broken between every row when none bracketed', midLines.length, 6)
  assertEq('system line still joins all 3 rows', lines.some((l) => l.x1 === l.x2 && Math.abs(l.y1 - (ys[0] - 18)) < 0.01 && Math.abs(l.y2 - (ys[2] + 8)) < 0.01), true)
})

describe('fullScoreSvg: _doubleBar rules', () => {
  // Bar 0: _doubleBar, Bar 1: plain -> 2 thin lines 4px apart
  // Bar 1: _doubleBar, Bar 2: _repeatStart (no key/time) on same line -> second thin line omitted
  // Bar 2: _doubleBar, Bar 3: _repeatStart on NEXT line (_lineBreak) -> second thin line drawn at end of line 0
  const ms = [
    full({ _doubleBar: true }),
    full({ _doubleBar: true }),
    full({ _repeatStart: true, _doubleBar: true }),
    full({ _repeatStart: true, _lineBreak: true }),
  ]
  const s = buildFullScore([fp(0, '笛子', part(ms)), fp(1, '笙', part(ms))])
  const { svg } = renderFullScoreSVG(s, 900, 4, false)
  const ys = partNameTexts(svg).slice(0, 2).map((n) => n.y)
  const y1 = ys[0] - 18
  const y2 = ys[1] + 8
  const sys0Thin = svgLines(svg).filter((l) => l.x1 === l.x2 && l.sw === 1 && Math.abs(l.y1 - y1) < 0.01 && Math.abs(l.y2 - y2) < 0.01).map((l) => l.x1).sort((a, b) => a - b)
  const sys0Thick = svgLines(svg).filter((l) => l.x1 === l.x2 && l.sw === 3 && Math.abs(l.y1 - y1) < 0.01 && Math.abs(l.y2 - y2) < 0.01).map((l) => l.x1)
  // Expect 4px double-bar thin pairs (NOT paired with a repeat-start thick line) at bar 0 end AND wrapped bar 2 end;
  // at bar 1 end, the thick line of bar 2's _repeatStart replaces the second thin line (no second thin line at thickX + 8)
  const pureDoublePairs = sys0Thin.filter((x, i) =>
    i > 0 && Math.abs(x - sys0Thin[i - 1] - 4) < 0.01 && !sys0Thick.some((tx) => Math.abs(tx - sys0Thin[i - 1]) < 0.01),
  )
  assertEq('two pure 4px double-bar thin pairs on system 0 (bar 0 end + wrapped bar 2 end; bar 1 omitted before repeatStart)', pureDoublePairs.length, 2)
  assertEq('bar 2 repeatStart thick line stands once on system 0', sys0Thick.length, 1)
})

describe('fullScoreSvg: header clearance (volta & words) and row ink clearance', () => {
  // Top row with volta + Segno + Fine + tall ornaments; row 0 has chord + hairpin, row 1 has high dots + ornaments + pizz.
  const topBars = [
    bar([
      note({ degree: 1, octave: 2, ornaments: ['trill', 'duoyin', 'tongueTK'], chordNotes: [{ degree: 3, octave: -2, accidental: '' }] }),
      note({ degree: 2, octave: 2 }), note({ degree: 3 }), note({ degree: 4 }),
    ], { _volta: 1, _directions: ['Segno', 'D.C. al Fine'], _dynamic: 'ff', _wedge: 'cresc' }),
    full({ _volta: 1 }),
  ]
  const lowBars = [
    bar([
      note({ degree: 5, octave: 2, ornaments: ['trill', 'duoyin'], articulation: 'accent' }),
      note({ degree: 6, octave: 2 }), note({ degree: 5 }), note({ degree: 3 }),
    ], { _directions: ['pizz.'] }),
    full(),
  ]
  for (const tempoStr of ['120', '']) {
    const s = buildFullScore([
      fp(0, '笛子', part(topBars, { tempoStr })),
      fp(1, '二胡', part(lowBars, { tempoStr })),
    ])
    const { svg, systems } = renderFullScoreSVG(s, 800, 4, false)
    const headerBottom = tempoStr ? 75 : 58
    const groups = rowGroups(svg)
    assertEq(`tempo="${tempoStr}": 2 row groups found`, groups.length, 2)
    // Check top row's volta y and words y are strictly below headerBottom
    const topY = groups[0].y
    const voltaMatch = groups[0].inner.match(/<g class="jn-volta">\s*<line[^>]*y1="([\d.-]+)"/)
    assertEq(`tempo="${tempoStr}": volta exists`, !!voltaMatch, true)
    const voltaAbsY = topY + parseFloat(voltaMatch![1])
    assertEq(`tempo="${tempoStr}": volta (${voltaAbsY}) strictly below header (${headerBottom})`, voltaAbsY > headerBottom + 4, true)
    const wordsTexts = svgTexts(groups[0].inner).filter((t) => t.text.includes('D.C.'))
    assertEq(`tempo="${tempoStr}": direction words exist`, wordsTexts.length > 0, true)
    const wordsTopAbsY = topY + wordsTexts[0].y - 9
    assertEq(`tempo="${tempoStr}": words top (${wordsTopAbsY}) strictly below header (${headerBottom})`, wordsTopAbsY > headerBottom + 4, true)
    assertEq(`tempo="${tempoStr}": systems[0].top (${systems[0].top}) covers volta & words`, systems[0].top <= Math.min(voltaAbsY, wordsTopAbsY) + 0.5, true)

    // Check row 0's lowest ink (hairpin) does not reach row 1's highest ink (ornaments/words)
    const grid = planGrid(s.rows.map((r) => r.measures), s.timeStr, 600, 4, 80)
    const rl0 = renderRowOnGrid(s.rows[0], s.timeStr, grid, { top: true, partIndex: 0, isDark: false })[0]
    const rl1 = renderRowOnGrid(s.rows[1], s.timeStr, grid, { top: false, partIndex: 1, isDark: false })[0]
    const row0Bottom = groups[0].y + rl0.down
    const row1Top = groups[1].y - rl1.up
    assertEq(`tempo="${tempoStr}": row 0 bottom (${row0Bottom}) + 8 <= row 1 top (${row1Top})`, row0Bottom + 8 <= row1Top + 0.01, true)
    assertEq(`tempo="${tempoStr}": systems[0].bottom (${systems[0].bottom}) covers row 1 ink`, systems[0].bottom >= groups[1].y + Math.max(rl1.down, 8) - 0.01, true)
  }
})

describe('fullScoreSvg: escaping <&> and narrow width 350 with 12-char names', () => {
  const escScore = buildFullScore([
    fp(0, '笛子 <&> "A"', part([full()])),
    fp(1, '笙 & 箫 <1>', part([full()])),
  ])
  const { svg: escSvg } = renderFullScoreSVG(escScore, 800, 4, false)
  assertEq('escaped entities in SVG', escSvg.includes('笛子 &lt;&amp;&gt; &quot;A&quot;'), true)
  const parsedXml = new DOMParser().parseFromString(escSvg, 'image/svg+xml')
  const texts = [...parsedXml.querySelectorAll('text.jn-part-name')].map((el) => el.textContent)
  assertEq('SVG parses cleanly as XML with exact names', texts, ['笛子 <&> "A"', '笙 & 箫 <1>'])

  // Width 350 with 12-character names
  const long12 = buildFullScore([
    fp(0, '高音梆笛演奏第一声部甲乙', part([full(), full(), full(), full()])),
    fp(1, '低音中笙演奏第二声部丙丁', part([full(), full(), full(), full()])),
    fp(2, 'ABCDEFGHIJKL', part([full(), full(), full(), full()])),
  ])
  const { svg: w350, systems: sys350 } = renderFullScoreSVG(long12, 350, 4, false)
  const d350 = svgDims(w350)
  assertEq('width 350 with normal quarter bars never wider than 350', d350.width <= 350, true)
  assertEq('breaks into 1 bar per line (4 systems) rather than overflowing 350', sys350.length, 4)
  const n350 = partNameTexts(w350).slice(0, 3)
  const b350 = bracketPaths(w350)[0]
  assertEq('12 CJK chars on width 350 are truncated with …', n350[0].text.endsWith('…') && n350[1].text.endsWith('…'), true)
  assertEq('12 wide ASCII chars on width 350 truncated with …', n350[2].text.endsWith('…'), true)
  assertEq('name right x <= 12 + 64 (name column capped at 64 on width < 600)', n350[0].x <= 80 && n350[0].x >= 64, true)
  assertNear('names stay 12px left of bracket on width 350', n350[0].x, b350.x - 12)
  // Check any textLength is never < 0.7 of natural width (and <= 64)
  for (const n of n350) {
    const tl = n.attrs.match(/textLength="([\d.-]+)"/)
    if (tl) assertEq(`textLength (${tl[1]}) <= 64`, parseFloat(tl[1]) <= 64.01, true)
  }

  // Squeeze without truncation when name is just over cap (e.g. 5 CJK chars = 70px on max 64 -> 64/70 = 0.91 >= 0.7)
  const midName = buildFullScore([fp(0, '低音大提琴', part([full()]))])
  const { svg: wMid } = renderFullScoreSVG(midName, 350, 4, false)
  const nMid = partNameTexts(wMid)[0]
  assertEq('5 CJK chars on width 350 kept whole and squeezed via textLength="64"', nMid.text === '低音大提琴' && nMid.attrs.includes('textLength="64"'), true)

  // One single bar wider than phone width may widen the SVG; multi-bar lines must not
  const wideBar = bar(Array.from({ length: 24 }, (_, k) => note({ degree: (k % 7) + 1, type: '16th' })))
  const oneWide = buildFullScore([fp(0, '笛子', part([wideBar, full(), full()]))])
  const { svg: wPhone, systems: sysPhone } = renderFullScoreSVG(oneWide, 350, 4, false)
  assertEq('wide single bar stands alone on its own system', sysPhone.length, 3)
  assertEq('wide single bar may widen SVG beyond 350', svgDims(wPhone).width > 350, true)
  // Two bars that each fit alone never combine into a system wider than the page
  const twoNormal = buildFullScore([fp(0, '笛子', part([full(), full()]))])
  const { svg: w350Two, systems: sys350Two } = renderFullScoreSVG(twoNormal, 350, 4, false)
  assertEq('two 160px bars break to 2 systems instead of widening past 350', [sys350Two.length, svgDims(w350Two).width <= 350], [2, true])
})

describe('fullScoreSvg: speed (30 parts × 200 bars under 2 s)', () => {
  const many = Array.from({ length: 30 }, (_, i) =>
    fp(i, i < 8 ? `笛子 ${i + 1}` : i < 16 ? `琵琶 ${i + 1}` : i < 24 ? `二胡 ${i + 1}` : `鼓 ${i + 1}`,
      part(Array.from({ length: 200 }, (_, b) => (b % 7 === 3 ? silent() : full(b % 16 === 0 ? { _repeatStart: true } : b % 16 === 7 ? { _repeatEnd: true } : {}))))))
  const big = buildFullScore(many)
  const t0 = Date.now()
  const { svg, systems } = renderFullScoreSVG(big, 1000, 4, false)
  const ms = Date.now() - t0
  assertEq(`30 parts × 200 bars rendered in ${ms} ms (< 2000 ms)`, ms < 2000, true)
  assertEq('50 systems (200 bars / 4 per line) and non-empty SVG', [systems.length, svg.length > 100000], [50, true])
})

// ── Task 4: collectParts & store actions ─────────────────────

describe('full-score text: parts of unequal length, odd names, a key typed while transposed', () => {
  const named = (index: number, name: string, p: ParsedPart): FullPart => ({ index, name, part: p })
  const flute = part([full(), full(), full(), full()], { keyStr: 'D' })
  const short = part([full(), full()], { keyStr: 'D' })
  const parts = [named(0, '笛子', flute), named(1, '二胡', short)]
  const shown = prepareFullScoreParts(parts, '')
  const text = serializeFullScore(shown)
  assertEq('a part that ends early opens with its rests written', parseFullScoreDetailed(text, shown).sections.map((s) => s.measures.reduce((n, m) => n + (Array.isArray(m) ? 1 : m._multiRest), 0)), [4, 4])
  assertEq('and saving that text changes nothing', Object.keys(applyFullScoreTextEdit(text, text, parts, shown, '').changedEdits), [])

  const odd = [named(0, '【高胡】', flute), named(1, '中胡［2］', flute)]
  assertEq('full-width brackets in a name', sectionNames(odd).map((s) => s.name), ['（高胡）', '中胡（2）'])
  assertEq('its own section lines are recognised', parseFullScoreDetailed(serializeFullScore(odd), odd).parts.length, 2)

  const inG = prepareFullScoreParts(parts, 'G')
  const textG = serializeFullScore(inG)
  const typed = textG.replace('[二胡]\n', '[二胡]\n1=A\n')
  const saved = applyFullScoreTextEdit(typed, textG, parts, inG, 'G')
  assertEq('a key typed for one part: the others keep the key on screen', [saved.transposeKey, saved.changedEdits[0]?.keyStr, saved.changedEdits[1]?.keyStr], ['', 'G', 'A'])
  const mixed = [named(0, '笛子', part([full(), full()], { keyStr: 'Gb' })), named(1, '二胡', part([full(), full()], { keyStr: 'F#' }))]
  const inB = prepareFullScoreParts(mixed, 'B')
  const textB = serializeFullScore(inB)
  const e = applyFullScoreTextEdit(textB.replace(/1(?!=)/, '7'), textB, mixed, inB, 'B')
  assertEq('one key in two spellings is not a change of key', [e.transposeKey, Object.keys(e.changedEdits).length], ['B', 1])
})

describe('a key typed in the full-score text: a transposing part stays in its register', () => {
  const read = (body: string, key: string, semis?: number): ParsedPart => {
    const p = parseFromText(`Key: ${key}   Time: 4/4\n${body}`)
    return part(p.measures as MeasureArray[], { keyStr: p.keyStr, ...(semis ? { transposeSemis: semis } : {}) })
  }
  const midi = (parts: FullPart[], index: number) => buildFullPlayback(buildFullScore(parts)).filter((e) => e.partIdx === index).map((e) => e.midi ?? 0)
  // B♭ clarinet, written in C then `to`; two parts in D
  const scoreOf = (semis: number, written: string, to: string): FullPart[] => [
    { index: 0, name: '单簧管', part: read(`| 1 2 3:5 4[2] | 1=${to} 1 X 3 4 ||`, written, semis) },
    { index: 1, name: '笛子', part: read('| 1 2 3 4 | 1 2 3 4 ||', 'D') },
    { index: 2, name: '二胡', part: read('| 1 2 3 4 | 1 2 3 4 ||', 'D') },
  ]
  const type = (parts: FullPart[], tk: string, from: RegExp, to: string) => {
    const shown = prepareFullScoreParts(parts, tk)
    const text = serializeFullScore(shown)
    const typed = text.replace(from, to)
    const { changedEdits } = applyFullScoreTextEdit(typed, text, parts, shown, tk)
    return { text, typed: parseFullScoreDetailed(typed, shown).parts, saved: parts.map((p) => ({ ...p, part: changedEdits[p.index] ?? p.part })) }
  }
  const digits = (parts: FullPart[]) => JSON.stringify(buildFullScore(parts).rows.map((r) => r.measures.map((m) => (Array.isArray(m) ? m.map((n) => [n.accidental, n.degree, n.octave]) : m))))
  const wrong: string[] = []
  let own = 0
  let header = 0
  for (const semis of [-2, -9, 3, -14]) for (const written of ['C', 'E', 'B', 'F', 'Bb']) for (const to of ['G', 'A', 'Db', 'Bb', 'E']) for (const tk of ['', 'G', 'Bb', 'F#']) {
    if (written === to) continue
    const parts = scoreOf(semis, written, to)
    const { text, typed, saved } = type(parts, tk, /^Key: \S+/m, 'Key: A')
    if (digits(saved) !== digits(typed)) wrong.push(`digits ${semis} ${written}>${to} ${tk}`)
    const { part: p } = saved[0]
    const again = parseFromText(serializeToText(p.measures, p.keyStr, p.timeStr, '', ''))
    const one = [{ ...saved[0], part: carryRegister({ ...p, measures: again.measures as MeasureArray[], keyStr: again.keyStr }, p) }, ...saved.slice(1)]
    if (midi(one, 0).join() !== midi(saved, 0).join()) wrong.push(`saved again on its own ${semis} ${written}>${to} ${tk}`)
    const before = midi(parts, 0)
    const steps = [...new Set(midi(saved, 0).map((m, i) => m - before[i]))]
    // Its own `1=` line was not touched: nothing moves. In the header's key it moves with the flute, up to the change
    if (/\[单簧管\]\n1=/.test(text)) {
      own++
      if (tk && steps.join() !== '0') wrong.push(`own ${semis} ${written}>${to} ${tk}: ${steps}`)
    } else {
      header++
      const flute = midi(saved, 1)[0] - midi(parts, 1)[0]
      if (midi(saved, 0)[0] - before[0] !== flute) wrong.push(`header ${semis} ${written}>${to} ${tk}: ${midi(saved, 0)[0] - before[0]}, flute ${flute}`)
      if (midi(saved, 0).slice(-3).join() !== before.slice(-3).join()) wrong.push(`after the change ${semis} ${written}>${to} ${tk}`)
    }
  }
  assertEq('both kinds are there', [own > 0, header > 0], [true, true])
  assertEq('no octave jumps', wrong.slice(0, 5), [])
})

describe('a short first bar that is no pickup stays none after an edit', () => {
  const bars = (n: number, first: number) => part([...Array(n)].map((_, i) => bar(i === 0 ? first : 4)), { keyStr: 'D' })
  const bar = (beats: number) => [...Array(beats)].map(() => note()) as unknown as MeasureArray
  const parts: FullPart[] = [{ index: 0, name: '笛子', part: bars(4, 3) }, { index: 1, name: '二胡', part: bars(3, 4) }]
  const text = serializeFullScore(prepareFullScoreParts(parts, ''))
  const typed = text.replace(/1(?=\D*$)/, '5').replace(/(\[笛子\]\n.*?\|.*?\| )1/, '$15')
  const { changedEdits } = applyFullScoreTextEdit(typed, text, parts, prepareFullScoreParts(parts, ''), '')
  assertEq('the flute was edited', [!!changedEdits[0], changedEdits[0]?.measures[0]._pickup], [true, undefined])
  const after = buildFullScore(parts.map((p) => ({ ...p, part: changedEdits[p.index] ?? p.part })))
  assertEq('the erhu still starts with the flute', after.rows.map((r) => (r.measures[0] as MeasureArray)[0].rest), [false, false])
})

describe('familyOf: pinyin names, as MIDI and MuseScore files have them', () => {
  const by: [Family, string[]][] = [
    ['wind', ['Bangdi', 'Qudi', 'Xiao', 'Dongxiao', 'Guan', 'Xun', '喉管']],
    ['plucked', ['Xiaoruan', 'Zheng', 'Guqin', 'Yueqin', 'Konghou']],
    ['percussion', ['Paigu', 'Luo', 'Bo', 'Xiaoluo', '编钟']],
    ['strings', ['Erhu', 'Erhu 2', 'Gaohu', 'Zhonghu', 'Bass Gehu', 'Banhu']],
  ]
  for (const [family, names] of by) assertEq(names.join(' '), names.map(familyOf), names.map(() => family))
})

describe('keepEdit: an edit made while transposed', () => {
  const own = part(quarters(1, 4, 5, 7).map((_, i) => full(i === 2 ? { _key: 'A' } : {})), { keyStr: 'D', transposeSemis: -2 })
  const shown = { ...own, measures: transposeNoteObjects(own.measures, 'D', 'G') as MeasureArray[], keyStr: 'G' }
  const kept = keepEdit(shown, 'D', 'G')
  assertEq('goes back to the part\'s own key, the transposition stays', [kept.part.keyStr, kept.transposed, kept.part.transposeSemis], ['D', true, -2])
  assertEq('note for note, key changes too', kept.part.measures.map((m) => [m._key, m.map((n) => [n.degree, n.octave, n.accidental])]), own.measures.map((m) => [m._key, m.map((n) => [n.degree, n.octave, n.accidental])]))
  assertEq('not transposed: kept as it is', keepEdit(own, 'D', 'D'), { part: own, transposed: false })
  const byHand = { ...own, keyStr: 'F' }
  assertEq('a key typed in the text editor is a change of key', keepEdit(byHand, 'D', 'G'), { part: byHand, transposed: false })
})

describe('collectParts', () => {
  const xmlSource: PartSource = { kind: 'xml', doc }

  const all = collectParts(xmlSource, FILE_NAMES, {}, [], 'full_score.xml', parse)
  assertEq('collects all 7 parts with none failed', [all.parts.length, all.failed], [7, []])
  assertEq('indices match file order', all.parts.map((p) => p.index), [0, 1, 2, 3, 4, 5, 6])

  // Hidden parts are absent
  const withHidden = collectParts(xmlSource, FILE_NAMES, {}, [0, 2, 5], 'full_score.xml', parse)
  assertEq('hidden parts absent', withHidden.parts.map((p) => p.name), ['笛子', '琵琶', '大提琴', '中胡'])
  assertEq('hidden parts produce no failures', withHidden.failed, [])

  // Edits are read before the file (including an edit saved in another key)
  const editedDizi: ParsedPart = {
    measures: [bar(quarters(5, 5, 6, 5))],
    keyStr: 'G',
    timeStr: '4/4',
    titleStr: '茉莉花',
    tempoStr: '72',
  }
  const withEdit = collectParts(xmlSource, FILE_NAMES, { 1: editedDizi }, [], 'full_score.xml', parse)
  const diziCollected = withEdit.parts.find((p) => p.index === 1)!
  assertEq('edit overrides file part and keeps saved key', [diziCollected.part.keyStr, diziCollected.part.measures[0].map((n) => n.degree)], ['G', [5, 5, 6, 5]])
  const builtWithEdit = buildFullScore(withEdit.parts)
  const diziRow = builtWithEdit.rows.find((r) => r.index === 1)!
  assertEq('edit shows in full score with its saved key mark', [builtWithEdit.keyStr, diziRow.keyStr, diziRow.measures[0]._key, diziRow.measures[0].map((n) => n.degree)], ['D', 'G', 'G', [5, 5, 6, 5]])

  // One failing part does not lose the others
  const brokenXml = `<?xml version="1.0"?><score-partwise version="3.1">
    <part-list>
      <score-part id="P1"><part-name>笛子</part-name></score-part>
      <score-part id="P2"><part-name>空声部</part-name></score-part>
      <score-part id="P3"><part-name>二胡</part-name></score-part>
    </part-list>
    <part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
    <part id="P2"></part>
    <part id="P3"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note></measure></part>
  </score-partwise>`
  const brokenDoc = parseScoreXml(brokenXml, parse)
  const brokenNames = listParts(brokenDoc).names
  const brokenSrc: PartSource = { kind: 'xml', doc: brokenDoc }
  const partial = collectParts(brokenSrc, brokenNames, {}, [], 'broken.xml', parse)
  assertEq('good parts survive one failing part', partial.parts.map((p) => p.name), ['笛子', '二胡'])
  assertEq('failing part is reported in failed', partial.failed, ['空声部'])

  // Hiding the failing part suppresses its failure
  const hiddenBroken = collectParts(brokenSrc, brokenNames, {}, [1], 'broken.xml', parse)
  assertEq('hiding failing part yields no failures', [hiddenBroken.parts.map((p) => p.name), hiddenBroken.failed], [['笛子', '二胡'], []])

  // All visible parts failing returns empty parts and lists the failed one
  const allBroken = collectParts(brokenSrc, brokenNames, {}, [0, 2], 'broken.xml', parse)
  assertEq('only failing part visible returns empty parts + failed name', [allBroken.parts.length, allBroken.failed], [0, ['空声部']])
})

describe('store actions: scoreView, hiddenParts, partEdits, fullScore', () => {
  const xmlSource: PartSource = { kind: 'xml', doc }
  const partA = parseXmlPart(doc, 1, 'full_score.xml', parse) // 笛子
  const partB = parseXmlPart(doc, 5, 'full_score.xml', parse) // 笙

  // Start clean
  useScoreStore.getState().reset()
  const s0 = useScoreStore.getState()
  assertEq('initial full-score fields', [s0.scoreView, s0.hiddenParts, s0.partEdits, s0.fullScore], ['part', [], {}, null])

  // Load multi-part file
  useScoreStore.getState().commitScore({
    originalMeasures: partA.measures,
    originalKeyStr: partA.keyStr,
    originalTimeStr: partA.timeStr,
    originalTitleStr: partA.titleStr,
    originalTempoStr: partA.tempoStr,
    currentMeasures: partA.measures,
    currentKeyStr: partA.keyStr,
    transposeKey: '',
    partSource: xmlSource,
    partNames: FILE_NAMES,
    selectedPartIdx: 1,
    showPartSelector: true,
    showAutoDetect: true,
    matchedMyPart: false,
  })

  // Edit part A (saved in key G while transposed)
  const editedA: ParsedPart = {
    measures: [bar(quarters(7, 6, 5, 3))],
    keyStr: 'G',
    timeStr: partA.timeStr,
    titleStr: partA.titleStr,
    tempoStr: partA.tempoStr,
  }
  useScoreStore.getState().setPartEdit(1, editedA)

  // Switch part A -> B (commitScore without partSource preserves partEdits & hiddenParts)
  useScoreStore.getState().commitScore({
    originalMeasures: partB.measures,
    originalKeyStr: partB.keyStr,
    originalTimeStr: partB.timeStr,
    originalTitleStr: partB.titleStr,
    originalTempoStr: partB.tempoStr,
    currentMeasures: partB.measures,
    currentKeyStr: partB.keyStr,
    transposeKey: '',
    selectedPartIdx: 5,
    showAutoDetect: false,
  })
  assertEq('edit of part A survives switch A -> B', useScoreStore.getState().partEdits[1]?.keyStr, 'G')

  // Switch back B -> A reads partEdits[1]
  const backA = useScoreStore.getState().partEdits[1]
  assertEq('part A edit still holds edited notes on return', backA?.measures[0].map((n) => n.degree), [7, 6, 5, 3])

  // Hide parts; last ticked part cannot be unticked
  useScoreStore.getState().setPartHidden(0, true)
  useScoreStore.getState().setPartHidden(2, true)
  useScoreStore.getState().setPartHidden(3, true)
  useScoreStore.getState().setPartHidden(4, true)
  useScoreStore.getState().setPartHidden(5, true)
  useScoreStore.getState().setPartHidden(6, true)
  assertEq('6 of 7 parts hidden, 1 left ticked', useScoreStore.getState().hiddenParts.length, 6)
  useScoreStore.getState().setPartHidden(1, true)
  assertEq('last ticked part cannot be unticked', useScoreStore.getState().hiddenParts.includes(1), false)
  assertEq('hidden count stays 6', useScoreStore.getState().hiddenParts.length, 6)
  useScoreStore.getState().setPartHidden(5, false)
  assertEq('re-ticking part 5 removes it from hiddenParts', useScoreStore.getState().hiddenParts.includes(5), false)

  // Collect + build full score reflects both partEdits and hiddenParts
  const cur = useScoreStore.getState()
  const collected = collectParts(cur.partSource!, cur.partNames, cur.partEdits, cur.hiddenParts, 'full_score.xml', parse)
  const fs = buildFullScore(collected.parts)
  assertEq('full score has only the 2 ticked parts', fs.rows.map((r) => r.name), ['笛子', '笙'])
  assertEq('full score carries part A edit', fs.rows[0].measures[0].map((n) => n.degree), [7, 6, 5, 3])

  // Switching to full turns off popup edit mode and clears popupNote / editTextVisible
  useScoreStore.getState().setEditModeA(true)
  useScoreStore.getState().setPopupNote({ m: 0, n: 0, note: note() })
  useScoreStore.getState().setEditTextVisible(true)
  useScoreStore.getState().setFullScore(fs)
  useScoreStore.getState().setScoreView('full')
  const inFull = useScoreStore.getState()
  assertEq('setScoreView(full) disables edit modes and keeps fullScore', [inFull.scoreView, inFull.editModeA, inFull.popupNote, inFull.editTextVisible, inFull.fullScore?.rows.length], ['full', false, null, false, 2])

  // A new load (commitScore with partSource) clears scoreView, hiddenParts, partEdits, fullScore
  useScoreStore.getState().commitScore({
    originalMeasures: partB.measures,
    originalKeyStr: partB.keyStr,
    originalTimeStr: partB.timeStr,
    originalTitleStr: partB.titleStr,
    originalTempoStr: partB.tempoStr,
    currentMeasures: partB.measures,
    currentKeyStr: partB.keyStr,
    transposeKey: '',
    partSource: null,
    partNames: ['—'],
    selectedPartIdx: 0,
    showPartSelector: false,
    showAutoDetect: false,
    matchedMyPart: false,
  })
  const afterLoad = useScoreStore.getState()
  assertEq('new load clears full-score state', [afterLoad.scoreView, afterLoad.hiddenParts, afterLoad.partEdits, afterLoad.fullScore], ['part', [], {}, null])

  // reset() clears everything too
  useScoreStore.getState().setPartNames(FILE_NAMES)
  useScoreStore.getState().setPartHidden(0, true)
  useScoreStore.getState().setPartEdit(1, editedA)
  useScoreStore.getState().setFullScore(fs)
  useScoreStore.getState().setScoreView('full')
  useScoreStore.getState().reset()
  const afterReset = useScoreStore.getState()
  assertEq('reset() clears full-score state', [afterReset.scoreView, afterReset.hiddenParts, afterReset.partEdits, afterReset.fullScore], ['part', [], {}, null])
})

// ── Task 5: Playback of all rows ─────────────────────────────

describe('buildPlaybackEvents with and without barBeats', () => {
  // Without barBeats: single-part events are unchanged (short bar is NOT padded, no partIdx)
  const shortFirst: MeasureArray[] = [bar(quarters(1, 2, 3)), bar(quarters(4, 5, 6, 7))]
  const exp2 = expandRepeats(shortFirst)
  const plain = buildPlaybackEvents(exp2, shortFirst, 'C', '4/4')
  assertEq('without barBeats: short bar compresses (bar 2 starts at beat 3)', plain.map((e) => e.startBeat), [0, 1, 2, 3, 4, 5, 6])
  assertEq('without barBeats: no partIdx field on events', plain.every((e) => !('partIdx' in e)), true)

  // With barBeats = [4, 4]: bar 2 starts at beat 4 even though bar 1 only had 3 written beats
  const aligned = buildPlaybackEvents(exp2, shortFirst, 'C', '4/4', undefined, [4, 4])
  assertEq('with barBeats: bar 2 starts at sum of bars before it (beat 4)', aligned.map((e) => e.startBeat), [0, 1, 2, 4, 5, 6, 7])

  // Across a repeat: pass 2 starts each bar at the sum of all prior expanded bars' barBeats
  const repShort: MeasureArray[] = [
    bar(quarters(1, 2, 3), { _repeatStart: true }),
    bar(quarters(4, 5), { _repeatEnd: true }),
  ]
  const repAligned = buildPlaybackEvents(expandRepeats(repShort), repShort, 'C', '4/4', undefined, [4, 4])
  assertEq('with barBeats across repeat: pass 2 starts at 8 and 12', repAligned.map((e) => e.startBeat), [0, 1, 2, 4, 5, 8, 9, 10, 12, 13])

  // Equal beats start together across rows after a bar in which one row is short
  const shortRow = part([bar(quarters(1, 2, 3)), full()])
  const normalRow = part([full(), full()])
  const fs = buildFullScore([fp(0, '笛子', shortRow), fp(1, '琵琶', normalRow)])
  const evs = buildFullPlayback(fs)
  const r0Starts = evs.filter((e) => e.partIdx === 0).map((e) => e.startBeat)
  const r1Starts = evs.filter((e) => e.partIdx === 1).map((e) => e.startBeat)
  assertEq('equal beats start together after a short bar (both rows start bar 2 at beat 4)', [r0Starts, r1Starts], [[0, 1, 2, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6, 7]])
  assertEq('buildFullPlayback output is sorted by startBeat', evs.every((e, i) => i === 0 || evs[i - 1].startBeat <= e.startBeat), true)
})

describe('buildFullPlayback: repeats, endings and D.S. in one row followed by all', () => {
  // Repeat start & volta 1 on row 0, repeat end & volta 2 on row 1, Segno / Fine / D.S. on row 2
  const r0 = part([
    bar([note({ degree: 1, type: 'whole' })], { _repeatStart: true }),
    bar([note({ degree: 2, type: 'whole' })], { _volta: 1 }),
    bar([note({ degree: 3, type: 'whole' })]),
    bar([note({ degree: 4, type: 'whole' })]),
  ])
  const r1 = part([
    bar([note({ degree: 5, type: 'whole' })]),
    bar([note({ degree: 6, type: 'whole' })], { _repeatEnd: true }),
    bar([note({ degree: 7, type: 'whole' })], { _volta: 2 }),
    bar([note({ degree: 1, octave: 1, type: 'whole' })]),
  ])
  const r2 = part([
    bar([note({ degree: 3, type: 'whole' })], { _directions: ['Segno'] }),
    bar([note({ degree: 4, type: 'whole' })]),
    bar([note({ degree: 5, type: 'whole' })], { _directions: ['Fine'] }),
    bar([note({ degree: 6, type: 'whole' })], { _directions: ['D.S. al Fine'] }),
  ])
  // Expected performance bar order: 0, 1 (pass 1), 0, 2 (pass 2), 3 (D.S. -> 0), 0, 2 (Fine -> stop)
  // = 7 bars -> beats 0, 4, 8, 12, 16, 20, 24
  const fs = buildFullScore([fp(0, '笛子', r0), fp(1, '琵琶', r1), fp(2, '二胡', r2)])
  const evs = buildFullPlayback(fs)
  const expectedBeats = [0, 4, 8, 12, 16, 20, 24]
  assertEq('row 0 follows repeats, endings, and D.S. al Fine', evs.filter((e) => e.partIdx === 0).map((e) => [e.startBeat, e.midi]),
    [[0, 60], [4, 62], [8, 60], [12, 64], [16, 65], [20, 60], [24, 64]])
  assertEq('row 1 plays in exact same order and timing', evs.filter((e) => e.partIdx === 1).map((e) => e.startBeat), expectedBeats)
  assertEq('row 2 plays in exact same order and timing', evs.filter((e) => e.partIdx === 2).map((e) => e.startBeat), expectedBeats)
  assertEq('row 2 pitches match order 0,1,0,2,3,0,2', evs.filter((e) => e.partIdx === 2).map((e) => e.midi),
    [64, 65, 64, 67, 69, 64, 67])
})

describe('buildFullPlayback: ties and ornaments per row', () => {
  // Row 0: half note tied across barline + trill; Row 1: plain quarters (no tie, no ornament)
  const tieRow = part([
    bar([note({ degree: 1, type: 'half', ornaments: ['trill'] }), note({ degree: 5, type: 'half' })]),
    bar([note({ degree: 5, type: 'quarter', tie: true }), note({ degree: 6 }), note({ degree: 5 }), note({ degree: 3 })]),
  ], { tempoStr: '120' })
  const plainRow = part([full(), full()], { tempoStr: '120' })
  const fs = buildFullScore([fp(0, '笛子', tieRow), fp(1, '琵琶', plainRow)])
  const evs = buildFullPlayback(fs)

  const dizi = evs.filter((e) => e.partIdx === 0)
  const pipa = evs.filter((e) => e.partIdx === 1)
  // Trill on beat 0..2 expands into multiple events with ornamentPart on subsequent ones
  const trillEvs = dizi.filter((e) => e.startBeat < 2 - 1e-6)
  assertEq('row 0 trill expands into >= 4 notes within [0, 2)', trillEvs.length >= 4 && trillEvs[0].ornamentPart === undefined && trillEvs.slice(1).every((e) => e.ornamentPart === true), true)
  // Tie from beat 2 (half) + bar 1 beat 0 (quarter) = durBeats 3, with holds pointing to bar 1 note 0
  const tied = dizi.find((e) => Math.abs(e.startBeat - 2) < 1e-6)!
  assertEq('row 0 tie lengthens to 3 beats across barline and records holds', [tied.durBeats, tied.holds], [3, [{ measureIdx: 1, noteIdx: 0 }]])
  // Row 1 stays completely unaffected by row 0's tie and trill
  assertEq('row 1 has 8 plain quarter events', pipa.map((e) => [e.startBeat, e.durBeats]),
    [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1]])
})

describe('buildFullPlayback: transposing instruments, _key on bar 0, and X rows', () => {
  // B♭ clarinet written in C (C4, D4) sounds 2 semitones below written pitch: B♭3 (58), C4 (60)
  const flute = xmlPart('Flute', 0)   // C4 (60), D4 (62)
  const clarC = xmlPart('Clarinet', 0, BB)   // written C4, D4 -> concert Bb3 (58), C4 (60)
  const sC = buildFullScore([fp(0, 'Flute', flute), fp(1, 'Clarinet', clarC)])
  const evC = buildFullPlayback(sC)
  assertEq('flute plays concert C4, D4', evC.filter((e) => e.partIdx === 0).map((e) => e.midi), [60, 62])
  assertEq('B♭ clarinet written in C sounds 2 semitones below written (Bb3=58, C4=60)', evC.filter((e) => e.partIdx === 1).map((e) => e.midi), [58, 60])

  // B♭ clarinet written in D (C4, D4 -> written 7 in D, 1 in D) also sounds 2 semitones below written (58, 60)
  const clarD = xmlPart('Clarinet', 2, BB)
  const sD = buildFullScore([fp(0, 'Flute', flute), fp(1, 'Clarinet', clarD)])
  const evD = buildFullPlayback(sD)
  assertEq('B♭ clarinet written in D sounds 2 semitones below written (58, 60)', evD.filter((e) => e.partIdx === 1).map((e) => e.midi), [58, 60])

  // Bass clarinet (-14 semis) sounds 14 semitones below written C4 (60) -> 46, D4 (62) -> 48
  const bass = xmlPart('Bass Clarinet', 0, '<transpose><chromatic>-2</chromatic><octave-change>-1</octave-change></transpose>')
  const sBass = buildFullScore([fp(0, 'Flute', flute), fp(1, 'Bass Clarinet', bass)])
  assertEq('bass clarinet sounds 14 semitones below written (46, 48)', buildFullPlayback(sBass).filter((e) => e.partIdx === 1).map((e) => e.midi), [46, 48])

  // Transposing the whole full score to G (+7 semitones? Wait: transposeFullScore keeps concert pitches of notes, or shifts written digits so concert pitch stays identical!)
  const sG = transposeFullScore(sC, 'G')
  assertEq('clarinet concert pitch after transposeFullScore stays consistent with key + octaveShifts',
    buildFullPlayback(sG).filter((e) => e.partIdx === 1).map((e) => e.midi), [58, 60])

  // Ornament neighbour on a B♭ clarinet (with octaveShifts = -12) trills in the shifted octave, not an octave above
  const clarTrill = part([bar([note({ degree: 1, type: 'half', ornaments: ['trill'] }), note({ degree: 2, type: 'half' })])], { keyStr: 'C', transposeSemis: -2 })
  const sTrill = buildFullScore([fp(0, 'Flute', flute), fp(1, 'Clarinet', clarTrill)])
  const trillMidis = buildFullPlayback(sTrill).filter((e) => e.partIdx === 1 && e.startBeat < 2 - 1e-6).map((e) => e.midi)
  assertEq('clarinet trill alternates Bb3 (58) and C4 (60), never an octave up (72)',
    trillMidis.length >= 4 && trillMidis.every((m) => m === 58 || m === 60) && trillMidis.includes(60), true)

  // _key on bar 0 of a row is respected even if row.keyStr differs
  const manualScore: FullScore = {
    rows: [
      { index: 0, name: '笛子', family: 'wind', keyStr: 'C', measures: [bar([note({ degree: 1 })])], transposeSemis: 0 },
      { index: 1, name: '笙', family: 'wind', keyStr: 'C', measures: [bar([note({ degree: 1 })], { _key: 'D' })], transposeSemis: 0 },
    ],
    keyStr: 'C', timeStr: '4/4', tempoStr: '90', titleStr: 'T', barBeats: [1],
  }
  const evManual = buildFullPlayback(manualScore)
  assertEq('_key on bar 0 sets that row\'s pitch (D4=62 vs C4=60)', evManual.map((e) => [e.partIdx, e.midi]), [[0, 60], [1, 62]])

  // X rows stay midi: null
  const xRow = part([bar([note({ degree: 0, rest: false }), note({ degree: 0, rest: false })])])
  const sX = buildFullScore([fp(0, '笛子', part([full()])), fp(1, '鼓', xRow)])
  const drumEvs = buildFullPlayback(sX).filter((e) => e.partIdx === 1)
  assertEq('X row emits midi: null events with its partIdx', drumEvs.map((e) => [e.partIdx, e.midi, e.startBeat]), [[1, null, 0], [1, null, 1]])
})

describe('buildFullPlayback & nearestNoteStart: tests/full_score.xml and seeking to row 3', () => {
  const s = buildFullScore(fileParts)
  const evs = buildFullPlayback(s)
  assertEq('sorted by startBeat', evs.every((e, i) => i === 0 || evs[i - 1].startBeat <= e.startBeat), true)
  assertEq('all 7 rows emit events (by row.index)', [...new Set(evs.map((e) => e.partIdx))].sort((a, b) => (a ?? 0) - (b ?? 0)), [0, 1, 2, 3, 4, 5, 6])
  // 8 bars with repeat on bars 0..3 -> 12 bars x 4 beats = 48 beats total
  assertEq('totalBeats is 48 (4 repeated + 4 + 4)', totalBeatsOf(evs), 48)
  // 鼓 (row.index === 2) has only midi: null events, resting bars 0-1 on both passes
  const gu = evs.filter((e) => e.partIdx === 2)
  assertEq('鼓 events all have midi: null', gu.length > 0 && gu.every((e) => e.midi === null), true)
  // Seeking to a note in row 3 (鼓, partIdx 2) vs another row when data-m differs
  // Build a 4-row score where row 3 (index 3) rests bar 0 so its bar 1 has data-m = 0,
  // while rows 0..2 play bar 0 so their data-m = 0 is bar 0 (beat 0)!
  const row012 = part([full(), full()])
  const row3 = part([silent(), bar(quarters(5, 6, 7, 1))])
  const s4 = buildFullScore([
    fp(0, '笛子', row012),
    fp(1, '笙', row012),
    fp(2, '琵琶', row012),
    fp(3, '二胡', row3),
  ])
  const ev4 = buildFullPlayback(s4)
  // In row 3, bar 0 is a single whole rest (doesn't advance origIdx), so bar 1 has origIdx (data-m) = 0!
  assertEq('row 3 bar 1 has data-m=0 (different from rows 0..2 whose data-m=0 is bar 0)', computeOrigIdxMap(s4.rows[3].measures).get(1), 0)
  assertEq('seeking to (m=0, n=2) in row 3 (partIdx=3) lands on beat 6 (bar 1 beat 2), NOT beat 2',
    nearestNoteStart(ev4, 0, 2, 0, 3), 6)
  assertEq('seeking to (m=0, n=2) in row 0 (partIdx=0) lands on beat 2 (bar 0 beat 2)',
    nearestNoteStart(ev4, 0, 2, 0, 0), 2)
  // Tie continuation seek in row 3
  const tiedRow3 = part([silent(), bar([note({ degree: 5, type: 'half' }), note({ degree: 5, type: 'quarter', tie: true }), note({ degree: 6 })])])
  const s4t = buildFullScore([fp(0, '笛子', row012), fp(1, '笙', row012), fp(2, '琵琶', row012), fp(3, '二胡', tiedRow3)])
  assertEq('seeking to tie continuation (m=0, n=1) in row 3 lands on held note start (beat 4)',
    nearestNoteStart(buildFullPlayback(s4t), 0, 1, 0, 3), 4)
})

describe('audio mixing settings & row highlight timeline', () => {
  // Single part sound settings unchanged
  assertEq('single part volume is -8 dB', rowVolumeDb(1), -8)
  assertNear('2 rows volume is -8 - 10*log10(2)', rowVolumeDb(2), -8 - 10 * Math.log10(2), 1e-6)
  assertNear('7 rows volume is -8 - 10*log10(7)', rowVolumeDb(7), -8 - 10 * Math.log10(7), 1e-6)
  assertEq('30 rows volume drop clamps at -14 dB (-22 dB total)', rowVolumeDb(30), -22)
  assertEq('100 rows volume drop never below -14 dB (-22 dB total)', rowVolumeDb(100), -22)

  // Polyphony: single part stays 64; multi-row follows greatest number sounding within 1.5 beats, clamped [64, 256]
  const dense30 = Array.from({ length: 30 }, (_, i) =>
    fp(i, `Part ${i + 1}`, part([bar(Array.from({ length: 8 }, (_, k) => note({ degree: (k % 7) + 1, type: 'eighth' })))])))
  const evDense = buildFullPlayback(buildFullScore(dense30))
  // 30 parts x eighth notes (0.5 beat each): within 1.5 beats + 0.5 dur = 2.0 beats -> 4..5 eighths x 30 = 120..150 voices
  const peak = peakPolyphony(evDense)
  assertEq(`30 parts x eighths peakPolyphony (${peak}) is in [120, 180]`, peak >= 120 && peak <= 180, true)
  assertEq('polyphonyFor multi-row matches peak when inside [64, 256]', polyphonyFor(evDense, 30), peak)
  assertEq('polyphonyFor single part stays 64', polyphonyFor(evDense, 1), 64)
  // Low density clamps to 64
  const light = buildFullPlayback(buildFullScore([fp(0, '笛子', part([full()])), fp(1, '笙', part([full()]))]))
  assertEq('low-density multi-row clamps at 64', polyphonyFor(light, 2), 64)
  // Ultra-high density clamps at 256 (30 parts x 32nd notes -> > 350 voices within 1.5 beats)
  const ultra = Array.from({ length: 30 }, (_, i) =>
    fp(i, `Part ${i + 1}`, part([bar(Array.from({ length: 32 }, (_, k) => note({ degree: (k % 7) + 1, type: '32nd' })))])))
  assertEq('ultra-dense multi-row clamps at 256', polyphonyFor(buildFullPlayback(buildFullScore(ultra)), 30), 256)

  // Row timeline highlight: multi-row simultaneous + clears when a row goes silent + backward/forward seek
  const rA = part([bar([note({ degree: 1 }), note({ degree: 0, rest: true }), note({ degree: 3 }), note({ degree: 4 })])])
  const rB = part([bar([note({ degree: 5, type: 'half' }), note({ degree: 6, type: 'half' })])])
  const tl = buildRowTimelines(buildFullPlayback(buildFullScore([fp(0, '笛子', rA), fp(1, '琵琶', rB)])))
  assertEq('2 row timelines built', tl.map((t) => t.partIdx), [0, 1])
  const cursors = tl.map(() => -1)
  const litAt = (pos: number) => tl.map((t, i) => {
    const res = activeSpanAt(t.spans, cursors[i], pos)
    cursors[i] = res.cursor
    return res.span ? `${t.partIdx}:${res.span.measureIdx}:${res.span.noteIdx}` : null
  })
  assertEq('beat 0.5: both rows lit', litAt(0.5), ['0:0:0', '1:0:0'])
  assertEq('beat 1.5: row 0 went silent (cleared), row 1 still lit', litAt(1.5), [null, '1:0:0'])
  assertEq('beat 2.5: both rows lit on new notes', litAt(2.5), ['0:0:2', '1:0:1'])
  assertEq('backward seek to beat 0.2 restores both', litAt(0.2), ['0:0:0', '1:0:0'])
  assertEq('past end clears both', litAt(4.1), [null, null])
})

describe('buildFullPlayback & frame loop speed: 30 parts × 200 bars', () => {
  const many = Array.from({ length: 30 }, (_, i) =>
    fp(i, `Part ${i + 1}`, part(Array.from({ length: 200 }, (_, b) =>
      b % 7 === 3 ? silent() : full(b % 16 === 0 ? { _repeatStart: true } : b % 16 === 7 ? { _repeatEnd: true } : {})))))
  const big = buildFullScore(many)
  const t0 = Date.now()
  const evs = buildFullPlayback(big)
  const buildMs = Date.now() - t0
  assertEq(`30 × 200 buildFullPlayback took ${buildMs} ms (< 1000 ms)`, buildMs < 1000, true)
  assertEq('emits events for all 30 rows', evs.length > 20000, true)

  const timelines = buildRowTimelines(evs)
  const cursors = timelines.map(() => -1)
  const total = totalBeatsOf(evs)
  const t1 = Date.now()
  let hits = 0
  for (let f = 0; f < 1000; f++) {
    const pos = (f / 1000) * total
    for (let r = 0; r < timelines.length; r++) {
      const res = activeSpanAt(timelines[r].spans, cursors[r], pos)
      cursors[r] = res.cursor
      if (res.span) hits++
    }
  }
  const frameMs = Date.now() - t1
  assertEq(`1000 rAF frames across 30 rows took ${frameMs} ms (< 100 ms)`, frameMs < 100 && hits > 0, true)
})

// ── Task 6: Export in pages ──────────────────────────────────

describe('pageBreaks: no systems, one system, oversized, many systems', () => {
  const w = 1000
  // The drawing is as wide as the paper between its margins: 186 mm wide, 273 mm of it to a page
  const a4 = pageFrame(w).room

  // No systems / degenerate width
  // The paper round the drawing: 12 mm at every edge of an A4 sheet
  const f = pageFrame(1000)
  const mm = f.width / 210
  assertEq('the margins are 12 mm, left and right', [f.margin / mm, (f.width - 1000) / 2 / mm].map((x) => +x.toFixed(3)), [12, 12])
  assertEq('the sheet has the A4 shape', +(f.height / f.width).toFixed(4), +(297 / 210).toFixed(4))
  assertEq('the drawing fits between the top and bottom margins', Math.round((f.height - f.room) / 2 / mm), 12)
  assertEq('page label', [pageLabel('茉莉花', 1, 7), pageLabel('  ', 0, 2)], ['茉莉花　2 / 7', '1 / 2'])

  assertEq('no systems returns []', pageBreaks([], w, 76), [])
  assertEq('zero width returns []', pageBreaks([{ top: 86, bottom: 400 }], 0, 76), [])

  // One normal system
  assertEq('one short system -> single A4 page from y=0', pageBreaks([{ top: 86, bottom: 400 }], w, 76), [{ y: 0, height: a4 }])

  // One system taller than an A4 page
  const tallOne = pageBreaks([{ top: 86, bottom: 2000 }], w, 76)
  assertEq('one oversized system -> single page from y=0 taller than A4 covering all ink',
    [tallOne.length, tallOne[0].y, tallOne[0].height > a4, tallOne[0].y + tallOne[0].height >= 2000],
    [1, 0, true, true])

  // Many systems fitting on one page
  const twoFit: SystemBox[] = [
    { top: 86, bottom: 600 },
    { top: 640, bottom: 1200 },
  ]
  assertEq('two systems that fit -> 1 page of A4 height', pageBreaks(twoFit, w, 76), [{ y: 0, height: a4 }])

  // Many systems across multiple pages (10 systems of 400px, 40px gap)
  const tenSys: SystemBox[] = Array.from({ length: 10 }, (_, i) => ({
    top: 86 + i * 440,
    bottom: 486 + i * 440,
  }))
  const tenPages = pageBreaks(tenSys, w, 76)
  assertEq('10 systems split into 4 pages', tenPages.length, 4)
  assertEq('page 0 starts at y=0 (holds title block)', tenPages[0].y, 0)
  assertEq('contiguous non-overlapping partition',
    tenPages.slice(0, -1).every((p, i) => Math.abs((p.y + p.height) - tenPages[i + 1].y) < 1e-6), true)
  // Every cut is at the exact midpoint of a gap
  assertEq('cuts sit at exact gap midpoints (1386, 2706, 4026)',
    tenPages.slice(1).map((p) => p.y), [1386, 2706, 4026])
  // Last page is exact A4 height (blank paper below)
  assertEq('last page height equals A4 page height', tenPages[tenPages.length - 1].height, a4)
  // Every non-oversized page slice fits within A4 height
  assertEq('all normal pages fit within A4 height', tenPages.every((p) => p.height <= a4), true)
  // Every system lies strictly inside one and only one page (never cut, never duplicated)
  const owners = tenSys.map((s) =>
    tenPages.map((p, idx) => (p.y <= s.top && s.bottom <= p.y + p.height ? idx : -1)).filter((x) => x >= 0),
  )
  assertEq('every system belongs strictly to one page', owners.every((o) => o.length === 1), true)
  assertEq('systems grouped [0,1,2], [3,4,5], [6,7,8], [9]', owners.map((o) => o[0]), [0, 0, 0, 1, 1, 1, 2, 2, 2, 3])

  // Boundary: the system ends inside the page (1460) but the middle of the gap does not (1480) -> next page
  const edgeSys: SystemBox[] = [
    { top: 86, bottom: 700 },
    { top: 740, bottom: 1460 },
    { top: 1500, bottom: 1800 },
  ]
  const edgePages = pageBreaks(edgeSys, w, 76)
  assertEq('system whose gap midpoint exceeds A4 moves to next page so cut stays <= A4',
    edgePages, [{ y: 0, height: 720 }, { y: 720, height: a4 }])

  // Oversized system in the middle (normal, 1800px tall, normal)
  const midTall: SystemBox[] = [
    { top: 86, bottom: 486 },
    { top: 526, bottom: 2326 },
    { top: 2366, bottom: 2766 },
  ]
  const midPages = pageBreaks(midTall, w, 76)
  assertEq('oversized middle system gets its own page at exact gap midpoints',
    midPages, [{ y: 0, height: 506 }, { y: 506, height: 1840 }, { y: 2346, height: a4 }])

  // Oversized system at the start followed by normal system
  const firstTall: SystemBox[] = [
    { top: 86, bottom: 1700 },
    { top: 1740, bottom: 2100 },
  ]
  const firstPages = pageBreaks(firstTall, w, 76)
  assertEq('oversized first system keeps title block and gets its own height',
    firstPages, [{ y: 0, height: 1720 }, { y: 1720, height: a4 }])

  // Oversized system at the end
  const lastTall: SystemBox[] = [
    { top: 86, bottom: 486 },
    { top: 526, bottom: 2526 },
  ]
  const lastPages = pageBreaks(lastTall, w, 76)
  assertEq('oversized last system gets its own height > A4 covering all ink',
    [lastPages.length, lastPages[0].height, lastPages[1].y, lastPages[1].height > a4, lastPages[1].y + lastPages[1].height >= 2526],
    [2, 506, 506, true, true])
})

describe('pageBreaks on rendered full scores (fixture, 60 bars, 30x200)', () => {
  // tests/full_score.xml at width 1000 (4 bars/line = 2 systems -> 1 page)
  const fs = buildFullScore(fileParts)
  const { systems: sys1 } = renderFullScoreSVG(fs, 1000, 4, false)
  const p1 = pageBreaks(sys1, 1000, headerBottomOf(fs.tempoStr))
  assertEq('tests/full_score.xml at width 1000 (4 bars/line) fits on 1 page', p1.length, 1)

  // tests/full_score.xml at 2 bars/line (4 systems -> 2 pages)
  const { systems: sys2 } = renderFullScoreSVG(fs, 1000, 2, false)
  const p2 = pageBreaks(sys2, 1000, headerBottomOf(fs.tempoStr))
  assertEq('tests/full_score.xml at width 1000 (2 bars/line) splits into 2 pages', p2.length, 2)
  assertEq('cut sits at exact midpoint of gap between systems',
    p2[1].y, (sys2[2].bottom + sys2[3].top) / 2)

  // 30 parts × 200 bars: 50 oversized systems -> 50 pages, each page stays sharp at 2× under 16M cap
  const many30 = Array.from({ length: 30 }, (_, i) =>
    fp(i, `Part ${i + 1}`, part(Array.from({ length: 200 }, () => full()))))
  const big30 = buildFullScore(many30)
  const { svg: bigSvg, systems: sys30 } = renderFullScoreSVG(big30, 1000, 4, false)
  const p30 = pageBreaks(sys30, 1000, headerBottomOf(big30.tempoStr))
  const bigDims = svgDims(bigSvg)
  assertEq('30×200 splits into 50 pages (1 oversized system per page)', p30.length, 50)
  const wholeScale = clampExportScale(bigDims.width, bigDims.height)
  const minPageScale = Math.min(...p30.map((p) => clampExportScale(bigDims.width, Math.max(pageFrame(bigDims.width).height, p.height + 2 * pageFrame(bigDims.width).margin))))
  assertEq(`per-page scale (${minPageScale}) is full 2× while whole-SVG scale (${wholeScale.toFixed(2)}) was softened`,
    [minPageScale === 2, wholeScale < 1], [true, true])
})

describe('sanitizeExportName & sliceSvgMarkup', () => {
  assertEq('keeps Chinese & English title', [sanitizeExportName('茉莉花'), sanitizeExportName('Twinkle Star')], ['茉莉花', 'Twinkle Star'])
  assertEq('strips all forbidden chars /\\:*?"<>|', sanitizeExportName('A/B\\C:D*E?F"G<H>I|J'), 'ABCDEFGHIJ')
  assertEq('empty / spaces / forbidden-only / dots-only fall back to jianpu_score',
    ['', '   ', '/\\:*?"<>|', '///  :::', '...'].map(sanitizeExportName),
    ['jianpu_score', 'jianpu_score', 'jianpu_score', 'jianpu_score', 'jianpu_score'])
  assertEq('trims outer spaces & dots, keeps inner dot', sanitizeExportName('  .Op. 12: No. 1.  '), 'Op. 12 No. 1')

  const sampleSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="5000" viewBox="0 0 1000 5000"><text x="10" y="20">hi</text></svg>'
  const sliced = sliceSvgMarkup(sampleSvg, 1000, 1386, 1320, 2000, 2640)
  assertEq('sliceSvgMarkup rewrites root svg width/height/viewBox and keeps body',
    [sliced.includes('width="2000"'), sliced.includes('height="2640"'), sliced.includes('viewBox="0 1386 1000 1320"'), sliced.includes('<text x="10" y="20">hi</text>')],
    [true, true, true, true])
})

describe('assemblePagesZip & store fullScoreSystems', () => {
  // Store fullScoreSystems lifecycle
  useScoreStore.getState().reset()
  assertEq('initial fullScoreSystems is []', useScoreStore.getState().fullScoreSystems, [])
  useScoreStore.getState().setFullScoreSystems([{ top: 86, bottom: 400 }])
  assertEq('setFullScoreSystems stores boxes', useScoreStore.getState().fullScoreSystems, [{ top: 86, bottom: 400 }])
  useScoreStore.getState().setScoreView('part')
  assertEq('switching back to part clears fullScoreSystems', useScoreStore.getState().fullScoreSystems, [])
  useScoreStore.getState().setFullScoreSystems([{ top: 86, bottom: 400 }])
  useScoreStore.getState().reset()
  assertEq('reset clears fullScoreSystems', useScoreStore.getState().fullScoreSystems, [])
})

// Async test for assemblePagesZip (sequential rendering, zip contents, and failure on one page)
async function runAsyncExportTests() {
  console.log('\n── assemblePagesZip (sequential, png/jpg, failure) ──')
  const pages = [{ y: 0, height: 1300 }, { y: 1300, height: 1300 }, { y: 2600, height: 1414 }]
  let inFlight = 0
  let maxConcurrent = 0
  const order: number[] = []

  const zipBytes = await assemblePagesZip(
    pages,
    async (_p, idx) => {
      inFlight++
      maxConcurrent = Math.max(maxConcurrent, inFlight)
      order.push(idx)
      await new Promise((r) => setTimeout(r, 5))
      inFlight--
      return new Uint8Array([idx + 1, 2, 3])
    },
    '茉莉花',
    'png',
  )
  assertEq('sequential execution (max concurrency 1, order 0,1,2)', [maxConcurrent, order], [1, [0, 1, 2]])
  assertEq('zip created with non-empty bytes', zipBytes !== null && zipBytes.byteLength > 0, true)
  const parsed = await JSZip.loadAsync(zipBytes!)
  assertEq('zip entries named <title>_1.png .. _3.png',
    Object.keys(parsed.files).sort(),
    ['茉莉花_1.png', '茉莉花_2.png', '茉莉花_3.png'])

  // JPEG extension + forbidden-char title fallback
  const jpgBytes = await assemblePagesZip(
    pages.slice(0, 2),
    async (_p, idx) => new Uint8Array([0xff, 0xd8, idx]),
    sanitizeExportName('/\\:*?"<>|'),
    'jpg',
  )
  const parsedJpg = await JSZip.loadAsync(jpgBytes!)
  assertEq('jpeg zip entries with fallback name', Object.keys(parsedJpg.files).sort(), ['jianpu_score_1.jpg', 'jianpu_score_2.jpg'])

  // Failure on page 2 returns null and does not render page 3
  const called: number[] = []
  const failed = await assemblePagesZip(
    pages,
    async (_p, idx) => {
      called.push(idx)
      return idx === 1 ? null : new Uint8Array([1, 2, 3])
    },
    '茉莉花',
    'png',
  )
  assertEq('failure on page 2 returns null and stops before page 3', [failed, called], [null, [0, 1]])
}

// ── Task 7: Full score as text ───────────────────────────────

describe('sectionNames: unique and safe names', () => {
  const mk = (ns: string[]) => ns.map((name, index) => ({ index, name }))
  assertEq('plain names stay', sectionNames(mk(['笛子', '笙', '二胡'])), [
    { name: '笛子', index: 0 },
    { name: '笙', index: 1 },
    { name: '二胡', index: 2 },
  ] as TextSection[])
  assertEq('four odd names: empty, all-digits, [, ]',
    sectionNames(mk(['', '4', '笛[高', '胡]低'])).map((s) => s.name),
    ['声部 1', '声部 4', '笛（高', '胡）低'])
  assertEq('name with both brackets and whitespace',
    sectionNames(mk(['  笛子 [G调]\n高  '])).map((s) => s.name),
    ['笛子 （G调） 高'])
  assertEq('two and three parts of one name',
    sectionNames(mk(['二胡', '二胡', '二胡'])).map((s) => s.name),
    ['二胡', '二胡 (2)', '二胡 (3)'])
  assertEq('empty names numbered by place, avoiding collision',
    sectionNames(mk(['声部 2', '', ''])).map((s) => s.name),
    ['声部 2', '声部 2 (2)', '声部 3'])
  assertEq('digits collision with existing 声部 4',
    sectionNames(mk(['声部 4', '4'])).map((s) => s.name),
    ['声部 4', '声部 4 (2)'])
})

describe('serializeFullScore & parseFullScore on tests/full_score.xml', () => {
  const beforeSnap = fileParts.map((p) => snapshot(p.part.measures))
  const t1 = serializeFullScore(fileParts)
  assertEq('input parts not mutated', fileParts.map((p) => snapshot(p.part.measures)), beforeSnap)

  // Shared header once at top, parts in score order
  const lines = t1.split('\n')
  assertEq('starts with Title line', lines[0], 'Title: 茉莉花')
  assertEq('second line has Key / Time / Tempo', lines[1], 'Key: D   Time: 4/4   Tempo: 72')
  const sectionHeaders = lines.filter((l) => /^\[[^\d\]]+\]$/.test(l))
  assertEq('sections in score order', sectionHeaders, ['[笛子]', '[笙]', '[琵琶]', '[鼓]', '[二胡]', '[大提琴]', '[中胡]'])
  assertEq('Key: appears only once (header)', lines.filter((l) => /^Key:/i.test(l)).length, 1)

  // Written before union of marks: 鼓 had no repeat in XML so it stays without |: and :|
  const drumSection = t1.slice(t1.indexOf('[鼓]'), t1.indexOf('[二胡]'))
  assertEq('鼓 has no |: before union of marks', drumSection.includes('|:'), false)
  assertEq('鼓 has [2] rest block for bars 1-2', drumSection.includes('[2]'), true)

  // Round-trip settles: text → parts → text
  const p1 = parseFullScore(t1, fileParts)
  assertEq('no notices for fixture', p1.notices, [])
  assertEq('title and tempo preserved', [p1.title, p1.tempo], ['茉莉花', '72'])
  assertEq('sectionStart matches each [name] offset in text',
    p1.sectionStart.map((off) => t1.slice(off, t1.indexOf('\n', off))),
    ['[笛子]', '[笙]', '[琵琶]', '[鼓]', '[二胡]', '[大提琴]', '[中胡]'])
  const t2 = serializeFullScore(p1.parts)
  assertEq('fixture text → parts → text settles on first pass', t2, t1)
  const p2 = parseFullScore(t2, p1.parts)
  assertEq('saving twice adds no _lineBreak anywhere',
    p2.parts.every((fpItem) => fpItem.part.measures.every((m) => !(m as MeasureArray)._lineBreak)),
    true)

  // Deleting a repeat in only one part: comes back via buildFullScore union
  const noDiziRepeat = t1.replace('[笛子]\n|:', '[笛子]\n|')
  const pNoRep = parseFullScore(noDiziRepeat, fileParts)
  const rebuilt = buildFullScore(pNoRep.parts)
  assertEq('repeat deleted in 笛子 only comes back through union',
    rebuilt.rows.every((r) => r.measures[0]._repeatStart === true),
    true)
})

describe('parseFullScore: validation messages & edge cases', () => {
  const twoParts = [
    fp(0, '笛子', part([full(), full(), full(), full(), full(), full(), full(), full()], { keyStr: 'D', titleStr: '测试', tempoStr: '80' })),
    fp(1, '二胡', part([full(), full(), full(), full(), full(), full(), full(), full()], { keyStr: 'D', titleStr: '测试', tempoStr: '80' })),
  ]
  const baseText = serializeFullScore(twoParts)

  const catchMsg = (fn: () => unknown): string => {
    try { fn(); return '' } catch (e) { return (e as Error).message }
  }

  // Exact spec message for bar count mismatch
  const sevenErhu = `Key: D   Time: 4/4\n\n[笛子]\n| 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 ||\n\n[二胡]\n| 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 ||`
  assertEq('exact bar count mismatch message',
    catchMsg(() => parseFullScore(sevenErhu, twoParts)),
    '[二胡] 有 7 小节，[笛子] 有 8 小节。每个声部的小节数要一样')

  // Top part shorter in a 3-part score blames the top part against majority
  const threeParts = [...twoParts, fp(2, '琵琶', part([full(), full(), full(), full(), full(), full(), full(), full()], { keyStr: 'D' }))]
  const shortTop = `Key: D   Time: 4/4\n\n[笛子]\n| 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 ||\n\n[琵琶]\n| [8] ||\n\n[二胡]\n| [8] ||`
  assertEq('bar count blames differing top part against majority',
    catchMsg(() => parseFullScore(shortTop, threeParts)),
    '[笛子] 有 7 小节，[琵琶] 有 8 小节。每个声部的小节数要一样')

  // [4] counts as 4 bars, and [4] alone on a line is a rest block, not a section line
  const withRestBlock = `Key: D   Time: 4/4\n\n[笛子]\n| 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 ||\n\n[二胡]\n[4]\n| 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 ||`
  const pRestBlock = parseFullScore(withRestBlock, twoParts)
  assertEq('[4] alone on a line stays a rest block and counts as 4 bars (4+4=8)',
    [pRestBlock.parts[1].part.measures.length, (pRestBlock.parts[1].part.measures[0] as unknown as { _multiRest: number })._multiRest],
    [5, 4])

  // Missing, repeated, unknown section lines
  const missingMsg = catchMsg(() => parseFullScore('Key: D   Time: 4/4\n\n[笛子]\n| 1 2 3 4 ||', twoParts))
  assertEq('missing [二胡] refused naming it', missingMsg.includes('[二胡]'), true)

  const repeatedMsg = catchMsg(() => parseFullScore(baseText + '\n\n[笛子]\n| 1 2 3 4 ||', twoParts))
  assertEq('repeated [笛子] refused naming it', repeatedMsg.includes('[笛子]'), true)

  const unknownMsg = catchMsg(() => parseFullScore(baseText + '\n\n[唢呐]\n| 1 2 3 4 ||', twoParts))
  assertEq('unknown [唢呐] refused naming it', unknownMsg.includes('[唢呐]'), true)

  // Text before first section line that is not a header line is refused
  const strayBefore = catchMsg(() => parseFullScore('Key: D   Time: 4/4\n| 1 2 3 4 |\n\n[笛子]\n| 1 2 3 4 ||\n\n[二胡]\n| 1 2 3 4 ||', twoParts))
  assertEq('stray text before first section line refused', strayBefore.length > 0, true)

  // Section with no notes is refused
  const emptySec = catchMsg(() => parseFullScore('Key: D   Time: 4/4\n\n[笛子]\n| 1 2 3 4 ||\n\n[二胡]\n   \n', twoParts))
  assertEq('empty section refused naming [二胡]', emptySec.includes('[二胡]'), true)
  const bothEmpty = catchMsg(() => parseFullScore('Key: D   Time: 4/4\n\n[笛子]\n\n[二胡]\n', twoParts))
  assertEq('both sections empty refused', bothEmpty.includes('[笛子]'), true)

  // Section line on a line of its own only; spaces around it, full-width 【】 and ［］, Windows \r\n
  const fullWidth = 'Key: D   Time: 4/4\r\n\r\n  【笛子】  \r\n| 1 2 3 4 | 5 6 7 1 ||\r\n\r\n  ［二胡］\r\n| 1 2 3 4 | 5 6 7 1 ||\r\n'
  const pFW = parseFullScore(fullWidth, twoParts)
  assertEq('full-width brackets and Windows CRLF parse cleanly',
    [pFW.parts.length, pFW.parts[0].part.measures.length, pFW.parts[1].part.measures.length],
    [2, 2, 2])
  assertEq('sectionStart offsets point exactly to section lines in CRLF text',
    pFW.sectionStart.map((o) => fullWidth.slice(o, fullWidth.indexOf('\r\n', o)).trim()),
    ['【笛子】', '［二胡］'])

  // [二胡] inline with notes is NOT a section line (so [二胡] is reported missing)
  const inlineSec = catchMsg(() => parseFullScore('Key: D   Time: 4/4\n\n[笛子]\n| 1 2 3 4 | [二胡] | 5 6 7 1 ||', twoParts))
  assertEq('inline [二胡] is not a section line -> missing [二胡]', inlineSec.includes('[二胡]'), true)

  // Bar-length mismatch notice: exact spec wording, does not throw, capped at 3 + 还有 N 处
  const oneNoticeText = 'Key: D   Time: 4/4\n\n[笛子]\n| 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 ||\n\n[二胡]\n| 1 2 3 4 | 1 2 3 4 | 1 2 3 | 1 2 3 4 ||'
  const pOneNotice = parseFullScore(oneNoticeText, twoParts)
  assertEq('exact bar-length mismatch notice wording',
    pOneNotice.notices,
    ['[二胡] 第 3 小节是 3 拍，其他声部是 4 拍'])

  const fiveNoticesText = 'Key: D   Time: 4/4\n\n[笛子]\n| 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 | 1 2 3 4 ||\n\n[二胡]\n| 1 2 3 | 1 2 3 | 1 2 3 | 1 2 3 | 1 2 3 ||'
  const pFiveNotices = parseFullScore(fiveNoticesText, twoParts)
  assertEq('notice list capped at first 3 + 还有 N 处',
    pFiveNotices.notices,
    [
      '[二胡] 第 1 小节是 3 拍，其他声部是 4 拍',
      '[二胡] 第 2 小节是 3 拍，其他声部是 4 拍',
      '[二胡] 第 3 小节是 3 拍，其他声部是 4 拍',
      '还有 2 处',
    ])

  // Blank line between sections is NOT a _lineBreak; blank line inside a section IS a _lineBreak
  const withBreakText = 'Key: D   Time: 4/4\n\n[笛子]\n| 1 2 3 4 | 5 6 7 1 |\n\n| 1 2 3 4 | 5 6 7 1 ||\n\n\n[二胡]\n| 1 2 3 4 | 5 6 7 1 |\n| 1 2 3 4 | 5 6 7 1 ||\n'
  const pBrk = parseFullScore(withBreakText, twoParts)
  assertEq('blank line inside 笛子 sets _lineBreak on bar 2 only',
    pBrk.parts[0].part.measures.map((m) => !!(m as MeasureArray)._lineBreak),
    [false, false, true, false])
  assertEq('blank lines between sections set no _lineBreak on 二胡',
    pBrk.parts[1].part.measures.map((m) => !!(m as MeasureArray)._lineBreak),
    [false, false, false, false])
  const reBrk = serializeFullScore(pBrk.parts)
  const pBrk2 = parseFullScore(reBrk, pBrk.parts)
  assertEq('saving twice keeps exact same _lineBreak flags',
    pBrk2.parts.map((x) => x.part.measures.map((m) => !!(m as MeasureArray)._lineBreak)),
    [[false, false, true, false], [false, false, false, false]])
})

describe('odd names, duplicate names, own key, transposing parts, and transposed score', () => {
  // Odd names + duplicate names full round-trip
  const oddParts = [
    fp(0, '', part([full(), full()], { keyStr: 'C' })),
    fp(1, '4', part([full(), full()], { keyStr: 'C' })),
    fp(2, '笛[高]', part([full(), full()], { keyStr: 'C' })),
    fp(3, '二胡', part([full(), full()], { keyStr: 'C' })),
    fp(4, '二胡', part([full(), full()], { keyStr: 'C' })),
  ]
  const oddText = serializeFullScore(oddParts)
  const oddParsed = parseFullScore(oddText, oddParts)
  assertEq('odd & duplicate names round-trip settles', serializeFullScore(oddParsed.parts), oddText)
  assertEq('original part names preserved after parse',
    oddParsed.parts.map((p) => p.name),
    ['笛[高]', '二胡', '二胡', '', '4'])

  // A part in its own key (1=Bb right under section line, including starting with [4] rest block)
  const ownKeyParts = [
    fp(0, '笛子', part([full(), full(), full(), full(), full()], { keyStr: 'C' })),
    fp(1, '笙', part([full(), full(), full(), full(), full()], { keyStr: 'C' })),
    fp(2, '单簧管', part([{ _multiRest: 4 }, full()], { keyStr: 'Bb' })),
  ]
  const ownText = serializeFullScore(ownKeyParts)
  assertEq('part in own key writes 1=Bb right under its section line',
    ownText.includes('[单簧管]\n1=Bb\n'),
    true)
  const ownParsed = parseFullScore(ownText, ownKeyParts)
  assertEq('part in own key keeps keyStr Bb and [4] intact',
    [ownParsed.parts[2].part.keyStr, (ownParsed.parts[2].part.measures[0] as unknown as { _multiRest: number })._multiRest],
    ['Bb', 4])
  assertEq('part in own key settles', serializeFullScore(ownParsed.parts), ownText)

  // Transposing instrument (B♭ clarinet written C, transposeSemis -2 -> concert Bb)
  const clarTrans = xmlPart('Clarinet', 0, BB)
  const fluteTrans = xmlPart('Flute', 0)
  const trParts = [fp(0, 'Flute', fluteTrans), fp(1, 'Clarinet', clarTrans)]
  const trText = serializeFullScore(trParts)
  assertEq('transposing B♭ clarinet shows concert key 1=Bb in text', trText.includes('[Clarinet]\n1=Bb\n'), true)
  const trParsed = parseFullScore(trText, trParts)
  assertEq('transposing clarinet keeps written key C and transposeSemis -2',
    [trParsed.parts[1].part.keyStr, trParsed.parts[1].part.transposeSemis],
    ['C', -2])
  assertEq('transposing clarinet settles', serializeFullScore(trParsed.parts), trText)

  // Transposed score: edit in G (from D), keepEdit lands edit in D, transposition stays G, unchanged parts untouched
  const shownInG = prepareFullScoreParts(fileParts, 'G')
  const gText = serializeFullScore(shownInG)
  assertEq('transposed text shows Key: G', gText.includes('Key: G   Time: 4/4'), true)
  // Change first note of [笛子] from 7, to 6,
  const diziStart = gText.indexOf('[笛子]')
  const editedGText = gText.slice(0, diziStart) + gText.slice(diziStart).replace('7,[tr]', '6,[tr]')
  const applied = applyFullScoreTextEdit(editedGText, gText, fileParts, shownInG, 'G')
  assertEq('transposition stays G when key line unchanged', applied.transposeKey, 'G')
  assertEq('only 笛子 (index 1) was edited; other 6 parts untouched',
    Object.keys(applied.changedEdits).map(Number),
    [1])
  assertEq('edited 笛子 landed back in D with transposed note (6, in G = E4 = 2 in D)',
    [applied.changedEdits[1].keyStr, applied.changedEdits[1].measures[0][0].degree],
    ['D', 2])

  // Manual Key: change while transposed -> stays as written and clears transposeKey
  const manualKeyText = gText.replace('Key: G', 'Key: F')
  const appliedManual = applyFullScoreTextEdit(manualKeyText, gText, fileParts, shownInG, 'G')
  assertEq('manual Key: change clears transposeKey', appliedManual.transposeKey, '')
  assertEq('all parts get F as written',
    Object.values(appliedManual.changedEdits).every((p) => p.keyStr === 'F'),
    true)
})

describe('caret ↔ preview mapping in full score (by bar, notes & rests)', () => {
  const t1 = serializeFullScore(fileParts)
  const detailed = parseFullScoreDetailed(t1, fileParts)
  const score = buildFullScore(detailed.parts)
  const map = buildFullScoreCursorMap(detailed, score)

  // 鼓 (partIndex 2): bars 0-1 are [2] in text, bar 2 is X X X X.
  // In built score, bar 0 has _repeatStart (from union), so bar 2 gets data-m="0", NOT data-m="2"!
  const drumRow = score.rows.find((r) => r.name === '鼓')!
  const drumBuiltOrig = computeOrigIdxMap(drumRow.measures)
  assertEq('鼓 bar 2 built data-m is 0 (bars 0-1 are whole rests)', drumBuiltOrig.get(2), 0)

  const drumXPos = map.notes.find((p) => p.partIndex === drumRow.index && p.dataM === 0 && p.noteIdx === 0)
  assertEq('drum bar 2 first X mapped to data-p=2, data-m=0, data-n=0', !!drumXPos, true)
  assertEq('its text slice is X', t1.slice(drumXPos!.start, drumXPos!.end), 'X')

  // [2] rest block in 鼓 maps to rest bars 0..1
  const drumRestPos = map.rests.find((p) => p.partIndex === drumRow.index && p.restBarStart === 0 && p.restBarEnd === 1)
  assertEq('drum [2] mapped to rest bars 0..1', !!drumRestPos, true)
  assertEq('its text slice is [2]', t1.slice(drumRestPos!.start, drumRestPos!.end), '[2]')
})

describe('200 random multi-part scores: text → parts → text settles', () => {
  // Self-contained seeded generator (does not import from scratch/)
  let s = 20261224
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]
  const PART_POOL = ['笛子', '笙', '琵琶', '鼓', '二胡', '中胡', '大提琴', '钢琴', '二胡', '4', '', '笛[高]']
  const KEY_POOL = ['C', 'G', 'D', 'F', 'Bb', 'Eb', 'A']
  const TIME_POOL = ['4/4', '3/4', '2/4', '6/8']
  const BAR_SNIPPETS: Record<string, string[]> = {
    '4/4': ['1 2 3 4', '1/ 2/ 3/ 4/ 5 -', '( 1 2 3 ) 4', '5[tr] 6/ 5/ 3 -', '0---', 'X X X X', '1[2] #4 b7 1\'', '~3 1/ 2/ 3/ 4 5 6'],
    '3/4': ['1 2 3', '1/ 2/ 3 4', '5. 6/ 5', '0---', 'X X X', '( 1 2 ) 3[>]'],
    '2/4': ['1 2', '1/ 2/ 3/ 4/', '5 -', '0---', 'X/ X/ X'],
    '6/8': ['1/ 2/ 3/ 4/ 5/ 6/', '1. 2.', '0---', '5/ 6/ 5/ 3.'],
  }

  let settled = 0
  let firstFailure = ''
  for (let i = 0; i < 200; i++) {
    const timeStr = pick(TIME_POOL)
    const tempoStr = rnd() < 0.6 ? String(60 + Math.floor(rnd() * 80)) : ''
    const titleStr = rnd() < 0.5 ? `曲目 ${i + 1}` : ''
    const mainKey = pick(KEY_POOL)
    const numParts = 2 + Math.floor(rnd() * 4)
    const numBars = 2 + Math.floor(rnd() * 7)
    const parts: FullPart[] = []
    for (let p = 0; p < numParts; p++) {
      const name = pick(PART_POOL)
      const partKey = rnd() < 0.2 ? pick(KEY_POOL) : mainKey
      const bars: string[] = []
      let b = 0
      while (b < numBars) {
        if (b + 2 <= numBars && rnd() < 0.15) {
          const run = 2 + Math.floor(rnd() * Math.min(3, numBars - b - 1))
          bars.push(`[${run}]`)
          b += run
          continue
        }
        let snippet = pick(BAR_SNIPPETS[timeStr])
        if (b === 0 && rnd() < 0.25) snippet = `|: ${snippet}`
        if (b > 0 && rnd() < 0.12) snippet = `&mf ${snippet}`
        if (b > 0 && rnd() < 0.1) snippet = `1=${pick(KEY_POOL)} ${snippet}`
        if (b > 0 && b < numBars - 1 && rnd() < 0.12) snippet = `\n\n| ${snippet}`
        bars.push(snippet)
        b++
      }
      const body = '| ' + bars.join(' | ') + ' ||'
      const parsed = parseFromText(`Title: ${titleStr}\nKey: ${partKey}   Time: ${timeStr}${tempoStr ? '   Tempo: ' + tempoStr : ''}\n${body}`)
      parts.push(fp(p, name, {
        measures: parsed.measures as MeasureArray[],
        keyStr: parsed.keyStr,
        timeStr: parsed.timeStr,
        titleStr: parsed.titleStr,
        tempoStr: parsed.tempoStr,
      }))
    }

    const t1 = serializeFullScore(parts)
    const r1 = parseFullScore(t1, parts)
    const t2 = serializeFullScore(r1.parts)
    const r2 = parseFullScore(t2, r1.parts)
    const t3 = serializeFullScore(r2.parts)
    if (t2 === t3) {
      settled++
    } else if (!firstFailure) {
      firstFailure = `score #${i}: t2 !== t3`
    }
  }
  assertEq(`200 random multi-part scores settle (${firstFailure || 'all ok'})`, settled, 200)
})

runAsyncExportTests().then(() => {
  console.log(`\nResults: ${pass} passed, ${fail} failed`)
  if (fail > 0) process.exit(1)
})
