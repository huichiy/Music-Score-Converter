// The full-score model (src/lib/fullScore.ts): part families, score order, rows of equal length with
// shared marks, concert keys of transposing parts, transposing a whole score.
// Run via: npx tsx scripts/test-full-score.ts

import { FAMILY_LABEL, familyOf, scoreOrder, buildFullScore, transposeFullScore } from '../src/lib/fullScore'
import type { Family, FullPart, FullRow, FullScore } from '../src/lib/fullScore'
import { jianpuToSemitone } from '../src/lib/parser'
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

console.log(`\nResults: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
