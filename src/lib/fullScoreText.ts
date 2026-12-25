// Full score (总谱) as Route B text: one shared header, then `[name]` and each ticked part's text.
// Pure: no store, no DOM. Reuses `serializeToText`, `parseFromText`, `scoreOrder`, `keepEdit`,
// `parseHeaderLine`, `readKey`, `noteBeats`, `barBeatsOf`, `blockLengthOf`, `isWholeRestMeasure`.

import { keepEdit, levelBars, octaveShiftOf, scoreOrder } from './fullScore'
import type { FullPart, FullScore } from './fullScore'
import type { ParsedPart } from './scoreFile'
import { computeOrigIdxMap, parseFromText, serializeToText } from './editor'
import type { NotePosition } from './editor'
import { shiftKey, tonicSemiOf, transposeNoteObjects } from './parser'
import { blockLengthOf, isWholeRestMeasure } from './renderer'
import { noteBeats } from './duration'
import { barBeatsOf } from './meter'
import { KEY_CHANGE_SRC, cleanTitle, parseHeaderLine, readKey } from './textHeader'
import type { Measure, MeasureArray, NoteObject } from '@/types/score'

export interface TextSection {
  name: string
  index: number
}

export interface ParsedSectionDetail {
  partIndex: number
  sectionName: string
  sectionStart: number
  bodyOffset: number
  bodyText: string
  sectionKey: string
  measures: Measure[]
  positions: NotePosition[]
}

export interface ParsedFullScoreDetail {
  parts: FullPart[]
  notices: string[]
  title: string
  tempo: string
  timeStr: string
  keyStr: string
  sectionStart: number[]
  sections: ParsedSectionDetail[]
  /** Bars whose tempo was changed in some section (bar → its new tempo); `parts` have them all */
  tempoChanges: Map<number, number | undefined>
}

export interface FullScoreNotePos {
  partIndex: number
  dataM: number
  noteIdx: number
  start: number
  end: number
}

export interface FullScoreRestPos {
  partIndex: number
  restBarStart: number
  restBarEnd: number
  start: number
  end: number
}

export interface FullScoreCursorMap {
  notes: FullScoreNotePos[]
  rests: FullScoreRestPos[]
  sectionBounds: { partIndex: number; start: number; end: number }[]
}

// ── Helpers ──────────────────────────────────────────────────

const mod12 = (n: number) => ((n % 12) + 12) % 12
const sameKey = (a: string, b: string) => tonicSemiOf(a) === tonicSemiOf(b)
const movedKey = (key: string, semis: number) => (mod12(semis) === 0 ? key : shiftKey(key, semis, key))

function orderParts(parts: FullPart[]): FullPart[] {
  const inFile = [...parts].sort((a, b) => a.index - b.index)
  return scoreOrder(inFile.map((p) => p.name)).map((i) => inFile[i])
}

function majorityKey(keys: string[]): string {
  const tally: { key: string; count: number }[] = []
  for (const key of keys) {
    const entry = tally.find((t) => sameKey(t.key, key))
    if (entry) entry.count++
    else tally.push({ key, count: 1 })
  }
  return tally.reduce((best, t) => (t.count > best.count ? t : best)).key
}

function cloneMeasureWithKey(m: MeasureArray, newKey: string): MeasureArray {
  const out = [...m] as unknown as MeasureArray
  const from = m as unknown as Record<string, unknown>
  const to = out as unknown as Record<string, unknown>
  for (const k of Object.keys(m)) {
    if (!/^\d+$/.test(k)) to[k] = from[k]
  }
  out._key = newKey
  return out
}

function shiftMeasureKeys(measures: Measure[], semis: number): Measure[] {
  if (mod12(semis) === 0) return measures
  return measures.map((m) => (Array.isArray(m) && m._key ? cloneMeasureWithKey(m as MeasureArray, movedKey(m._key, semis)) : m))
}

function sanitizeSectionName(raw: string, place: number): string {
  const s = raw.replace(/\s+/g, ' ').trim().replace(/[[【［]/g, '（').replace(/[\]】］]/g, '）')
  if (!s) return `声部 ${place}`
  if (/^\d+$/.test(s)) return `声部 ${s}`
  return s
}

/** Unique, bracket-safe section names in the given row order: `二胡`, `二胡 (2)`, `声部 N`. */
export function sectionNames(rows: { index: number; name: string }[]): TextSection[] {
  const used = new Set<string>()
  const out: TextSection[] = []
  for (let i = 0; i < rows.length; i++) {
    const base = sanitizeSectionName(rows[i].name, i + 1)
    let name = base
    if (used.has(name)) {
      let k = 2
      while (used.has(`${base} (${k})`)) k++
      name = `${base} (${k})`
    }
    used.add(name)
    out.push({ name, index: rows[i].index })
  }
  return out
}

// ── Register of transposing parts ─────────────────────────────

/** What a stretch of bars in one written key sounds off its digits, in semitones */
interface Register { bar: number; key: string; shift: number }

function registers({ measures, keyStr }: ParsedPart, semis: number): Register[] {
  const out: Register[] = []
  let key = keyStr
  let bar = 0
  for (const m of measures as Measure[]) {
    if (Array.isArray(m)) {
      const { _key, _octaveShift } = m as MeasureArray
      key = _key ?? key
      const shift = _octaveShift ?? octaveShiftOf(key, semis)
      if (_key || shift !== out[out.length - 1]?.shift) out.push({ bar, key, shift })
    }
    bar += Array.isArray(m) ? 1 : blockLengthOf(m)
  }
  return out
}

/**
 * The part with `_octaveShift` on the bars that do not sound where their written key alone puts them.
 * A key that was there before keeps its shift; `forNew` gives the shift of a key that was not.
 */
function withRegisters(part: ParsedPart, semis: number, was: Register[], forNew: (key: string, bar: number, last: number | undefined) => number): ParsedPart {
  let key = part.keyStr
  let shift: number | undefined
  let bar = 0
  const measures = (part.measures as Measure[]).map((m) => {
    const at = bar
    bar += Array.isArray(m) ? 1 : blockLengthOf(m)
    if (!Array.isArray(m)) return m
    const own = (m as MeasureArray)._key
    key = own ?? key
    const here = was.find((r) => r.bar === at && sameKey(r.key, key))
    if (here) shift = here.shift
    else if (own || shift === undefined) shift = was.find((r) => sameKey(r.key, key))?.shift ?? forNew(key, at, shift)
    const out = Object.assign([...m] as MeasureArray, Object.fromEntries(Object.entries(m).filter(([k]) => k.startsWith('_'))))
    delete out._octaveShift
    if (shift !== octaveShiftOf(key, semis)) out._octaveShift = shift
    return out
  })
  return { ...part, measures: measures as MeasureArray[] }
}

/**
 * Full-score text: a key typed there is the concert key, and the digits are read in it as in every other
 * part. The written key follows, and from some keys to others that alone puts a transposing part an octave
 * off, so a stretch whose key was retyped keeps the shift it had. `before` is the part as it was, `moved`
 * the semitones the text showed its keys transposed by, when `part` stays in the keys of the text.
 */
function keepRegister(part: ParsedPart, before: ParsedPart, moved: number): ParsedPart {
  const semis = before.transposeSemis ?? 0
  if (mod12(semis) === 0) return part
  const was = registers(before, semis).map((r) => ({ ...r, key: shiftKey(r.key, moved, r.key) }))
  // The opening key retyped: its stretch is the old first one, whatever later stretch has that key too
  const first = was[0]
  const known = first && !sameKey(first.key, part.keyStr) ? [{ ...first, key: part.keyStr }, ...was.slice(1)] : was
  return withRegisters(part, semis, known, (key, bar, last) => was.find((r) => r.bar === bar)?.shift ?? last ?? octaveShiftOf(key, semis))
}

/** One part's own text: the marks `keepRegister` left are not in it. They stay where the key has stayed. */
export function carryRegister(part: ParsedPart, before: ParsedPart): ParsedPart {
  if (!before.measures.some((m) => m._octaveShift !== undefined)) return part
  const semis = before.transposeSemis ?? 0
  return withRegisters(part, semis, registers(before, semis), (key) => octaveShiftOf(key, semis))
}

// ── Pickup ───────────────────────────────────────────────────

/**
 * The text has no sign for a pickup: the reader takes a short first bar for one. When that bar is as long
 * as it was it stays what it was, or a part one bar shorter than the others would be moved a bar on.
 */
export function keepPickup(part: ParsedPart, before: ParsedPart): ParsedPart {
  const [now, was] = [part.measures[0], before.measures[0]] as (Measure | undefined)[]
  if (!Array.isArray(now) || !Array.isArray(was)) return part
  const beats = (m: Measure) => (m as MeasureArray).reduce((sum, n) => sum + noteBeats(n), 0)
  if (Math.abs(beats(now) - beats(was)) > 1e-6 || !!(now as MeasureArray)._pickup === !!(was as MeasureArray)._pickup) return part
  const first = Object.assign([...now] as MeasureArray, Object.fromEntries(Object.entries(now).filter(([k]) => k.startsWith('_'))))
  if ((was as MeasureArray)._pickup) first._pickup = true
  else delete first._pickup
  return { ...part, measures: [first, ...part.measures.slice(1)] }
}

// ── Tempo changes ────────────────────────────────────────────

/** `♩=N` of every sounded bar, a `[N]` block counted as N bars */
function temposByBar(measures: Measure[]): (number | undefined)[] {
  return measures.flatMap((m) => (Array.isArray(m) ? [(m as MeasureArray)._tempo] : new Array<undefined>(blockLengthOf(m)).fill(undefined)))
}

/**
 * The tempo belongs to the whole piece, but every section writes it: what was changed in one section,
 * deleted included, is meant for all of them. Bar index → the new tempo; the topmost section wins.
 */
function changedTempos(before: Measure[][], after: Measure[][]): Map<number, number | undefined> {
  const changed = new Map<number, number | undefined>()
  after.forEach((measures, i) => {
    const old = temposByBar(before[i])
    temposByBar(measures).forEach((bpm, bar) => {
      if (bpm !== old[bar] && !changed.has(bar)) changed.set(bar, bpm)
    })
  })
  return changed
}

/** The measures with those tempos; a `[N]` block is split where one starts inside it */
function withTempos(measures: Measure[], tempos: Map<number, number | undefined>): Measure[] {
  if (tempos.size === 0) return measures
  const out: Measure[] = []
  let bar = 0
  for (const m of measures) {
    if (Array.isArray(m)) {
      if (tempos.has(bar) && tempos.get(bar) !== (m as MeasureArray)._tempo) {
        const copy = Object.assign([...m] as MeasureArray, m)
        const bpm = tempos.get(bar)
        if (bpm) copy._tempo = bpm
        else delete copy._tempo
        out.push(copy)
      } else out.push(m)
      bar++
      continue
    }
    const length = blockLengthOf(m)
    const { _lineBreak, _doubleBar } = m as { _lineBreak?: true; _doubleBar?: true }
    const cuts = Array.from({ length }, (_, k) => k).filter((k) => tempos.get(bar + k))
    if (cuts.length === 0) out.push(m)
    else {
      const pieces: Measure[] = []
      let from = 0
      for (const k of [...cuts, length]) {
        if (k > from) pieces.push({ _multiRest: k - from } as Measure)
        if (k < length) pieces.push(Object.assign([restBar()] as unknown as MeasureArray, { _tempo: tempos.get(bar + k) }))
        from = k + 1
      }
      if (_lineBreak) (pieces[0] as { _lineBreak?: true })._lineBreak = true
      if (_doubleBar) (pieces[pieces.length - 1] as { _doubleBar?: true })._doubleBar = true
      out.push(...pieces)
    }
    bar += length
  }
  return out
}

const restBar = (): NoteObject => (
  { degree: 0, octave: 0, type: 'whole', dot: false, tie: false, rest: true, accidental: '', slurStart: false, slurStop: false }
)

// ── Serialization ────────────────────────────────────────────

function stripSerializerHeader(text: string): string {
  const nl = text.indexOf('\n')
  return nl >= 0 ? text.slice(nl + 1) : text
}

/**
 * Serialize ticked parts (before union of marks) into one Route B full-score text:
 * shared header once at the top, then `[name]` (and `1=X` when the part is in its own key)
 * followed by `serializeToText`'s body for each part in score order.
 */
export function serializeFullScore(parts: FullPart[]): string {
  if (parts.length === 0) return ''
  const ordered = orderParts(parts)
  const sections = sectionNames(ordered)

  const concertKeys = ordered.map((p) => movedKey(p.part.keyStr, p.part.transposeSemis ?? 0))
  const headerKey = majorityKey(concertKeys)
  const headerTime = ordered[0].part.timeStr
  const headerTempo = ordered[0].part.tempoStr
  const headerTitle = cleanTitle(ordered[0].part.titleStr)

  const titleLine = headerTitle ? `Title: ${headerTitle}\n` : ''
  const header = `${titleLine}Key: ${headerKey}   Time: ${headerTime}${headerTempo ? '   Tempo: ' + headerTempo : ''}`

  const blocks = ordered.map((p, i) => {
    const semis = p.part.transposeSemis ?? 0
    const partKey = concertKeys[i]
    const measures = shiftMeasureKeys(p.part.measures, semis)
    const body = stripSerializerHeader(serializeToText(measures, partKey, headerTime, headerTempo, ''))
    const keyLine = sameKey(partKey, headerKey) ? '' : `1=${partKey}\n`
    return `[${sections[i].name}]\n${keyLine}${body}`
  })

  return `${header}\n\n${blocks.join('\n\n')}`
}

// ── Parsing & Validation ─────────────────────────────────────

interface LineSpan {
  text: string
  start: number
  end: number // before \r or \n
  nextStart: number // start of the next line (or input.length)
}

function splitLinesWithOffsets(input: string): LineSpan[] {
  const out: LineSpan[] = []
  let i = 0
  while (i <= input.length) {
    let end = i
    while (end < input.length && input[end] !== '\n' && input[end] !== '\r') end++
    const nextStart = end >= input.length
      ? input.length
      : (input[end] === '\r' && input[end + 1] === '\n' ? end + 2 : end + 1)
    out.push({ text: input.slice(i, end), start: i, end, nextStart })
    if (end >= input.length) break
    i = nextStart
  }
  return out
}

// Section line on a line of its own; ASCII [], full-width 【】 and ［］ accepted; all-digits stays a rest block
const SECTION_LINE_RE = /^\s*[\[【［]([^\[\]【】［］]+)[\]】］]\s*$/
const SECTION_KEY_LINE_RE = new RegExp(`^\\s*(?:${KEY_CHANGE_SRC})\\s*$`)

function matchSectionLine(line: string): string | null {
  const m = SECTION_LINE_RE.exec(line)
  if (!m) return null
  const inner = m[1].replace(/\s+/g, ' ').trim()
  if (!inner || /^\d+$/.test(inner)) return null
  return inner
}

interface RawSection {
  name: string
  start: number
  firstLineIdx: number
  endLineIdx: number // exclusive
}

function splitDocument(text: string, fallbackKey: string, fallbackTime: string, fallbackTempo: string, fallbackTitle: string): {
  keyStr: string
  timeStr: string
  tempoStr: string
  titleStr: string
  lines: LineSpan[]
  rawSections: RawSection[]
  hasStrayHeaderText: boolean
} {
  const lines = splitLinesWithOffsets(text)
  let keyStr = fallbackKey
  let timeStr = fallbackTime
  let tempoStr = fallbackTempo
  let titleStr = fallbackTitle

  // Find first section line
  let firstSecLine = lines.length
  for (let i = 0; i < lines.length; i++) {
    if (matchSectionLine(lines[i].text) !== null) {
      firstSecLine = i
      break
    }
  }

  // Everything before first section line must be header lines (up to 4) or blank lines
  let headerLines = 0
  let hasStrayHeaderText = false
  for (let i = 0; i < firstSecLine; i++) {
    const line = lines[i].text
    if (line.trim() === '') continue
    const fields = headerLines < 4 ? parseHeaderLine(line) : null
    if (fields) {
      headerLines++
      if (fields.title) titleStr = fields.title
      if (fields.key) keyStr = fields.key
      if (fields.time) timeStr = fields.time
      if (fields.tempo) tempoStr = fields.tempo
    } else {
      hasStrayHeaderText = true
      break
    }
  }

  // Collect all section spans
  const rawSections: RawSection[] = []
  for (let i = firstSecLine; i < lines.length; i++) {
    const name = matchSectionLine(lines[i].text)
    if (name !== null) {
      if (rawSections.length > 0) rawSections[rawSections.length - 1].endLineIdx = i
      rawSections.push({ name, start: lines[i].start, firstLineIdx: i + 1, endLineIdx: lines.length })
    }
  }

  return { keyStr, timeStr, tempoStr, titleStr, lines, rawSections, hasStrayHeaderText }
}

function soundedBarCount(measures: Measure[]): number {
  let count = 0
  for (const m of measures) count += Array.isArray(m) ? 1 : blockLengthOf(m)
  return count
}

function formatBeats(b: number): string {
  if (Math.abs(b - Math.round(b)) < 1e-4) return String(Math.round(b))
  return Number(b.toFixed(2)).toString()
}

function expandBarBeats(measures: Measure[], openingTime: string): { beats: (number | null)[]; meters: string[] } {
  const beats: (number | null)[] = []
  const meters: string[] = []
  let meter = openingTime
  for (const m of measures) {
    if (!Array.isArray(m)) {
      const n = blockLengthOf(m)
      for (let k = 0; k < n; k++) {
        beats.push(null)
        meters.push(meter)
      }
      continue
    }
    const ma = m as MeasureArray
    if (ma._timeSig) meter = ma._timeSig
    meters.push(meter)
    if (isWholeRestMeasure(ma)) {
      beats.push(null)
    } else {
      let sum = 0
      for (const n of ma) sum += noteBeats(n)
      beats.push(Math.round(sum * 1e6) / 1e6)
    }
  }
  return { beats, meters }
}

function extractSectionBody(
  text: string,
  lines: LineSpan[],
  sec: RawSection,
  defaultKey: string,
): { sectionKey: string; bodyOffset: number; bodyText: string } {
  let bodyLineIdx = sec.firstLineIdx
  let sectionKey = defaultKey
  // Check the first non-blank line under [name] for a standalone `1=X` key line
  let probe = bodyLineIdx
  while (probe < sec.endLineIdx && lines[probe].text.trim() === '') probe++
  if (probe < sec.endLineIdx && SECTION_KEY_LINE_RE.test(lines[probe].text)) {
    const k = readKey(lines[probe].text)
    if (k) {
      sectionKey = k
      bodyLineIdx = probe + 1
    }
  }

  const bodyOffset = bodyLineIdx < sec.endLineIdx
    ? lines[bodyLineIdx].start
    : (sec.endLineIdx < lines.length ? lines[sec.endLineIdx].start : text.length)
  const bodyEnd = sec.endLineIdx < lines.length ? lines[sec.endLineIdx].start : text.length
  const bodyText = text.slice(bodyOffset, bodyEnd)
  return { sectionKey, bodyOffset, bodyText }
}

const MAX_SHOWN_NOTICES = 3

/**
 * Parse a full-score text against the expected ticked `parts`. Throws `Error` with the spec's
 * messages on refusal (stray text before first section, unknown/repeated/missing section, empty
 * section, or unequal sounded bar counts). Returns bar-length mismatch notices (capped at 3 +
 * `还有 N 处`) without refusing.
 */
export function parseFullScoreDetailed(text: string, parts: FullPart[]): ParsedFullScoreDetail {
  if (parts.length === 0) throw new Error('至少要选一个声部')
  const ordered = orderParts(parts)
  const expected = sectionNames(ordered)
  const expectedByName = new Map<string, { orderIdx: number; sec: TextSection }>()
  expected.forEach((sec, orderIdx) => expectedByName.set(sec.name, { orderIdx, sec }))

  const fallbackConcertKeys = ordered.map((p) => movedKey(p.part.keyStr, p.part.transposeSemis ?? 0))
  const fallbackKey = majorityKey(fallbackConcertKeys)
  const fallbackTime = ordered[0].part.timeStr
  const fallbackTempo = ordered[0].part.tempoStr
  const fallbackTitle = cleanTitle(ordered[0].part.titleStr)

  const doc = splitDocument(text, fallbackKey, fallbackTime, fallbackTempo, fallbackTitle)

  if (doc.hasStrayHeaderText) {
    throw new Error('第一个声部标题之前只能写描述头（Title / Key / Time / Tempo）')
  }

  // `♩=N` on a section's first bar is the tempo of the whole piece, as `Tempo:` in the header
  let tempo = doc.tempoStr

  // Match raw sections to expected sections, refusing unknown or repeated ones
  const foundByOrderIdx = new Map<number, RawSection>()
  for (const raw of doc.rawSections) {
    const match = expectedByName.get(raw.name)
    if (!match) throw new Error(`没有 [${raw.name}] 这个声部`)
    if (foundByOrderIdx.has(match.orderIdx)) throw new Error(`[${raw.name}] 出现了多次，每个声部只能写一次`)
    foundByOrderIdx.set(match.orderIdx, raw)
  }

  // Refuse missing sections in score order
  for (let i = 0; i < expected.length; i++) {
    if (!foundByOrderIdx.has(i)) {
      throw new Error(`少了 [${expected[i].name}]，每个勾选的声部都要写`)
    }
  }

  // Parse each section with parseFromText
  const parsedSections: ParsedSectionDetail[] = []
  const parsedParts: FullPart[] = []
  const barCounts: number[] = []
  const sectionStart: number[] = []

  for (let i = 0; i < ordered.length; i++) {
    const orig = ordered[i]
    const secName = expected[i].name
    const raw = foundByOrderIdx.get(i)!
    sectionStart.push(raw.start)

    const { sectionKey, bodyOffset, bodyText } = extractSectionBody(text, doc.lines, raw, doc.keyStr)
    const parsed = parseFromText(bodyText, sectionKey, doc.timeStr, doc.tempoStr, doc.titleStr)
    if (tempo === doc.tempoStr) tempo = parsed.tempoStr
    const count = soundedBarCount(parsed.measures)
    if (count === 0) {
      throw new Error(`[${secName}] 没有可以渲染的小节`)
    }
    barCounts.push(count)

    const absPositions: NotePosition[] = parsed.positions.map((p) => ({
      ...p,
      start: p.start + bodyOffset,
      end: p.end + bodyOffset,
    }))
    parsedSections.push({
      partIndex: orig.index,
      sectionName: secName,
      sectionStart: raw.start,
      bodyOffset,
      bodyText,
      sectionKey: parsed.keyStr,
      measures: parsed.measures,
      positions: absPositions,
    })

    // Map concert key back to written key for transposing instruments (keep original spelling when unchanged)
    const semis = orig.part.transposeSemis ?? 0
    const oldConcertKey = fallbackConcertKeys[i]
    let writtenKey = parsed.keyStr
    let writtenMeasures = parsed.measures
    if (mod12(semis) !== 0) {
      writtenKey = sameKey(parsed.keyStr, oldConcertKey) ? orig.part.keyStr : movedKey(parsed.keyStr, -semis)
      writtenMeasures = shiftMeasureKeys(parsed.measures, -semis)
    }

    const partObj: ParsedPart = {
      measures: writtenMeasures as MeasureArray[],
      keyStr: writtenKey,
      timeStr: doc.timeStr,
      titleStr: doc.titleStr,
      tempoStr: doc.tempoStr,
      ...(orig.part.transposeSemis ? { transposeSemis: orig.part.transposeSemis } : {}),
    }
    parsedParts.push({ index: orig.index, name: orig.name, part: partObj })
  }

  // Bar counts must match across all parts; majority count (first in score order on a tie) is reference
  if (barCounts.length > 1) {
    const tally = new Map<number, { count: number; firstIdx: number }>()
    barCounts.forEach((c, idx) => {
      const entry = tally.get(c)
      if (entry) entry.count++
      else tally.set(c, { count: 1, firstIdx: idx })
    })
    if (tally.size > 1) {
      let refCount = barCounts[0]
      let refBest = tally.get(refCount)!
      for (const [c, info] of tally) {
        if (info.count > refBest.count) {
          refCount = c
          refBest = info
        }
      }
      const refName = expected[refBest.firstIdx].name
      const badIdx = barCounts.findIndex((c) => c !== refCount)
      throw new Error(`[${expected[badIdx].name}] 有 ${barCounts[badIdx]} 小节，[${refName}] 有 ${refCount} 小节。每个声部的小节数要一样`)
    }
  }

  const tempoChanges = changedTempos(ordered.map((p) => p.part.measures), parsedParts.map((p) => p.part.measures))
  for (const { part } of parsedParts) {
    part.tempoStr = tempo
    part.measures = withTempos(part.measures, tempoChanges) as MeasureArray[]
  }

  // Bar-length mismatch notices (do not stop saving; capped at first 3 + 还有 N 处)
  const allNotices: string[] = []
  if (parsedSections.length > 1) {
    const barTotal = barCounts[0]
    const expanded = parsedSections.map((s) => expandBarBeats(s.measures, doc.timeStr))
    for (let b = 0; b < barTotal; b++) {
      // Collect written beat lengths of non-rest parts in bar b
      const tally = new Map<number, { count: number; firstPart: number }>()
      for (let p = 0; p < expanded.length; p++) {
        const len = expanded[p].beats[b]
        if (len === null) continue
        const entry = tally.get(len)
        if (entry) entry.count++
        else tally.set(len, { count: 1, firstPart: p })
      }
      if (tally.size <= 1) continue

      // Reference beat length: majority; on a tie, prefer the meter's bar length, else first playing part
      const meterBeats = Math.round(barBeatsOf(expanded[0].meters[b]) * 1e6) / 1e6
      let maxCount = 0
      for (const info of tally.values()) if (info.count > maxCount) maxCount = info.count
      const topLens = [...tally.entries()].filter(([, info]) => info.count === maxCount)
      const refLen = topLens.length === 1
        ? topLens[0][0]
        : (topLens.find(([len]) => Math.abs(len - meterBeats) < 1e-4)?.[0] ?? topLens[0][0])

      for (let p = 0; p < expanded.length; p++) {
        const len = expanded[p].beats[b]
        if (len === null || Math.abs(len - refLen) < 1e-4) continue
        allNotices.push(
          `[${expected[p].name}] 第 ${b + 1} 小节是 ${formatBeats(len)} 拍，其他声部是 ${formatBeats(refLen)} 拍`,
        )
      }
    }
  }

  const notices = allNotices.length > MAX_SHOWN_NOTICES
    ? [...allNotices.slice(0, MAX_SHOWN_NOTICES), `还有 ${allNotices.length - MAX_SHOWN_NOTICES} 处`]
    : allNotices

  return {
    parts: parsedParts,
    notices,
    title: doc.titleStr,
    tempo,
    timeStr: doc.timeStr,
    keyStr: doc.keyStr,
    sectionStart,
    sections: parsedSections,
    tempoChanges,
  }
}

export function parseFullScore(
  text: string,
  parts: FullPart[],
): { parts: FullPart[]; notices: string[]; title: string; tempo: string; sectionStart: number[] } {
  const { parts: parsedParts, notices, title, tempo, sectionStart } = parseFullScoreDetailed(text, parts)
  return { parts: parsedParts, notices, title, tempo, sectionStart }
}

// ── Transposition & Saving Helpers ───────────────────────────

/**
 * Prepare ticked parts for display in the text editor, transposed to `transposeKey` when chosen,
 * in concert keys so `serializeFullScore` and the live preview match what is on screen. A part with fewer
 * bars than the others (common in MIDI) gets its rests written, as on screen: else the text would be refused as it opens.
 */
export function prepareFullScoreParts(baseParts: FullPart[], transposeKey: string): FullPart[] {
  if (baseParts.length === 0) return []
  const ordered = levelBars(orderParts(baseParts))
  const baseConcertKeys = ordered.map((p) => movedKey(p.part.keyStr, p.part.transposeSemis ?? 0))
  const baseHeaderKey = majorityKey(baseConcertKeys)

  if (!transposeKey || transposeKey === baseHeaderKey) {
    return ordered
  }

  const interval = mod12(tonicSemiOf(transposeKey) - tonicSemiOf(baseHeaderKey))
  return ordered.map((p, i) => {
    const semis = p.part.transposeSemis ?? 0
    const fromConcert = baseConcertKeys[i]
    const toConcert = shiftKey(fromConcert, interval, transposeKey)
    const concertMeasures = shiftMeasureKeys(p.part.measures, semis)
    const transposedMeasures = transposeNoteObjects(concertMeasures, fromConcert, toConcert) as MeasureArray[]
    // Already in shown concert key: drop transposeSemis on the temporary shown copy so
    // serializeFullScore and live-preview buildFullScore render it in `toConcert` directly
    return {
      index: p.index,
      name: p.name,
      part: {
        measures: transposedMeasures,
        keyStr: toConcert,
        timeStr: p.part.timeStr,
        titleStr: p.part.titleStr,
        tempoStr: p.part.tempoStr,
      },
    }
  })
}

/**
 * Apply a saved full-score text edit:
 * - Unchanged parts are NOT rewritten (their existing data stays intact)
 * - Edited parts go through `keepEdit` so edits land in each part's own key while keeping
 *   the active transposition (and keeping `transposeSemis`)
 * - If the user manually changed `Key:` or a part's `1=X`, that key is kept as written and
 *   the active transposition is cleared; every part is then saved as it is shown, or the
 *   parts left alone would jump back to the key they had before the transposition
 */
export function applyFullScoreTextEdit(
  newText: string,
  initialText: string,
  baseParts: FullPart[],
  shownParts: FullPart[],
  transposeKey: string,
): {
  changedEdits: Record<number, ParsedPart>
  transposeKey: string
  notices: string[]
  title: string
  tempo: string
} {
  const orderedBase = orderParts(baseParts)
  const orderedShown = orderParts(shownParts)
  const expected = sectionNames(orderedBase)

  const parsedNew = parseFullScoreDetailed(newText, orderedShown)

  // Split initialText safely even if the original file had unequal bar counts before the user fixed it
  const initConcertKeys = orderedShown.map((p) => movedKey(p.part.keyStr, p.part.transposeSemis ?? 0))
  const initFallbackKey = majorityKey(initConcertKeys)
  const initDoc = splitDocument(
    initialText,
    initFallbackKey,
    orderedShown[0].part.timeStr,
    orderedShown[0].part.tempoStr,
    cleanTitle(orderedShown[0].part.titleStr),
  )
  const initSectionByName = new Map<string, RawSection>()
  for (const raw of initDoc.rawSections) initSectionByName.set(raw.name, raw)

  const titleChanged = parsedNew.title !== initDoc.titleStr
  const tempoChanged = parsedNew.tempo !== initDoc.tempoStr
  const timeChanged = parsedNew.timeStr !== initDoc.timeStr

  const changedEdits: Record<number, ParsedPart> = {}
  const { tempoChanges } = parsedNew
  // Counted like the text: a part one empty bar short at the start has it put back
  const levelled = tempoChanges.size > 0 ? levelBars(orderedBase) : orderedBase
  const shownKeyOf = (i: number) => movedKey(orderedShown[i].part.keyStr, orderedShown[i].part.transposeSemis ?? 0)
  const initialSection = (i: number) => {
    const raw = initSectionByName.get(expected[i].name)
    return raw ? extractSectionBody(initialText, initDoc.lines, raw, initDoc.keyStr) : null
  }
  // Compared by tonic: a part in F# under a header that spells it Gb has not been changed
  const keyChangedIn = (i: number) => !sameKey(parsedNew.sections[i].sectionKey, shownKeyOf(i))
  const isTransposed = orderedBase.some((p, i) => shownKeyOf(i) !== movedKey(p.part.keyStr, p.part.transposeSemis ?? 0))
  const manualKeyChange = isTransposed && orderedBase.some((_, i) => keyChangedIn(i))

  for (let i = 0; i < orderedBase.length; i++) {
    const orig = orderedBase[i]
    const secNew = parsedNew.sections[i]
    const newConcertPart = parsedNew.parts[i].part
    const semis = orig.part.transposeSemis ?? 0
    const baseConcertKey = movedKey(orig.part.keyStr, semis)
    const shownConcertKey = shownKeyOf(i)
    const initSec = initialSection(i)

    const bodyChanged = !initSec || secNew.bodyText.trim() !== initSec.bodyText.trim()
    const keyChanged = keyChangedIn(i)
    const musicChanged = bodyChanged || keyChanged || timeChanged || manualKeyChange

    if (!musicChanged) {
      if (titleChanged || tempoChanged || tempoChanges.size > 0) {
        changedEdits[orig.index] = {
          ...orig.part,
          measures: withTempos(levelled[i].part.measures, tempoChanges) as MeasureArray[],
          titleStr: parsedNew.title || orig.part.titleStr,
          tempoStr: parsedNew.tempo,
        }
      }
      continue
    }

    const savedInShownKey: ParsedPart = {
      measures: withTempos(secNew.measures, tempoChanges) as MeasureArray[],
      keyStr: keyChanged ? secNew.sectionKey : shownConcertKey,
      timeStr: parsedNew.timeStr,
      titleStr: parsedNew.title || orig.part.titleStr,
      tempoStr: parsedNew.tempo,
    }
    const kept = manualKeyChange
      ? { part: savedInShownKey }
      : keepEdit(savedInShownKey, baseConcertKey, shownConcertKey)

    let writtenKey = kept.part.keyStr
    let writtenMeasures = kept.part.measures
    if (mod12(semis) !== 0) {
      writtenKey = sameKey(kept.part.keyStr, baseConcertKey) ? orig.part.keyStr : movedKey(kept.part.keyStr, -semis)
      writtenMeasures = shiftMeasureKeys(kept.part.measures, -semis) as MeasureArray[]
    } else if (sameKey(kept.part.keyStr, orig.part.keyStr) && kept.part.keyStr === baseConcertKey) {
      writtenKey = orig.part.keyStr
    }

    changedEdits[orig.index] = keepRegister(keepPickup({
      measures: writtenMeasures,
      keyStr: writtenKey,
      timeStr: newConcertPart.timeStr,
      titleStr: parsedNew.title || orig.part.titleStr,
      tempoStr: parsedNew.tempo,
      ...(orig.part.transposeSemis ? { transposeSemis: orig.part.transposeSemis } : {}),
    }, levelled[i].part), orig.part, manualKeyChange ? tonicSemiOf(shownConcertKey) - tonicSemiOf(baseConcertKey) : 0)
  }

  return {
    changedEdits,
    transposeKey: manualKeyChange ? '' : transposeKey,
    notices: parsedNew.notices,
    title: parsedNew.title,
    tempo: parsedNew.tempo,
  }
}

// ── Caret ↔ Preview Mapping (by sounded bar, matching data-p) ─

const SIGN_BEFORE_BLOCK = /^(?:&[a-zA-Z]*|@\d+\/\d+|~\d+(?::\d+)?|1\s*=\s*[b♭#♯]?[A-G][b♭#♯]?|[♩qQ]\s*[=＝]\s*\d+(?:\.\d+)?|\{\d+\}|[()<>!])$/

/** Find `[N]` multi-rest tokens in a section body (excluding note-attached grace brackets `1[2]`). */
function findRestBlockSpans(bodyText: string, bodyOffset: number): { start: number; end: number; bars: number }[] {
  const out: { start: number; end: number; bars: number }[] = []
  let i = 0
  let hasNoteInBar = false
  let lineHasOnlySigns = true

  while (i < bodyText.length) {
    const ch = bodyText[i]
    if (ch === '\n' || ch === '\r') {
      lineHasOnlySigns = true
      i++
      continue
    }
    if (/\s/.test(ch)) { i++; continue }

    if (ch === '|') {
      if (bodyText[i + 1] === '|' || bodyText[i + 1] === ':') i += 2
      else i++
      hasNoteInBar = false
      lineHasOnlySigns = false
      continue
    }
    if (ch === ':' && bodyText[i + 1] === '|') {
      i += 2
      hasNoteInBar = false
      lineHasOnlySigns = false
      continue
    }

    if (ch === '[') {
      const close = bodyText.indexOf(']', i)
      if (close === -1) { i++; continue }
      const inner = bodyText.slice(i + 1, close)
      if (/^0*[1-9]\d*$/.test(inner) && (!hasNoteInBar || lineHasOnlySigns)) {
        const bars = Math.min(parseInt(inner, 10), 999)
        out.push({ start: bodyOffset + i, end: bodyOffset + close + 1, bars })
        hasNoteInBar = false
        lineHasOnlySigns = false
      }
      i = close + 1
      continue
    }

    // Read a non-whitespace chunk up to special delimiter
    let j = i + 1
    if (!/[()<>!]/.test(ch)) {
      while (j < bodyText.length && !/[\s|()<>!\[\]]/.test(bodyText[j])) j++
    }
    const tok = bodyText.slice(i, j)
    if (!SIGN_BEFORE_BLOCK.test(tok)) {
      hasNoteInBar = true
      lineHasOnlySigns = false
    }
    i = j
  }
  return out
}

/**
 * Map every text token (regular notes, whole-bar rests `0---`, and `[N]` rest blocks) in a parsed
 * full-score text to the SVG elements emitted by `renderFullScoreSVG(score, ...)` by sounded bar
 * index, matching each row's `data-p` and built `computeOrigIdxMap(row.measures)`.
 */
export function buildFullScoreCursorMap(parsed: ParsedFullScoreDetail, score: FullScore): FullScoreCursorMap {
  const notes: FullScoreNotePos[] = []
  const rests: FullScoreRestPos[] = []
  const sectionBounds: { partIndex: number; start: number; end: number }[] = []

  const rowByPart = new Map(score.rows.map((r) => [r.index, r]))

  for (const sec of parsed.sections) {
    const row = rowByPart.get(sec.partIndex)
    if (!row) continue

    sectionBounds.push({
      partIndex: sec.partIndex,
      start: sec.bodyOffset,
      end: sec.bodyOffset + sec.bodyText.length,
    })

    // Sounded bar start for each entry in sec.measures
    const arrayIdxToBar: number[] = []
    let barCursor = 0
    for (let i = 0; i < sec.measures.length; i++) {
      arrayIdxToBar.push(barCursor)
      const m = sec.measures[i]
      barCursor += Array.isArray(m) ? 1 : blockLengthOf(m)
    }

    const partOrigToArrayIdx = new Map<number, number>()
    for (const [arrIdx, origIdx] of computeOrigIdxMap(sec.measures)) {
      partOrigToArrayIdx.set(origIdx, arrIdx)
    }
    const builtRowOrigMap = computeOrigIdxMap(row.measures)

    // Track which sounded bars already got a position from sec.positions (written notes / `0---`)
    const coveredBars = new Set<number>()
    const restRunCursor = new Map<number, number>()

    for (const p of sec.positions) {
      if (p.measureIdx >= 0) {
        const arrIdx = partOrigToArrayIdx.get(p.measureIdx)
        if (arrIdx === undefined) continue
        const barIdx = arrayIdxToBar[arrIdx]
        coveredBars.add(barIdx)
        const dataM = builtRowOrigMap.get(barIdx)
        if (dataM !== undefined) {
          notes.push({ partIndex: sec.partIndex, dataM, noteIdx: p.noteIdx, start: p.start, end: p.end })
        } else {
          rests.push({ partIndex: sec.partIndex, restBarStart: barIdx, restBarEnd: barIdx, start: p.start, end: p.end })
        }
      } else if (p.restMeasureIdx !== undefined) {
        // In a collapsed run of written `0---` bars, parseFromText gave all of them the run's first arrayIdx;
        // step through the run in order so each `0---` maps to its own sounded bar
        const offsetInRun = restRunCursor.get(p.restMeasureIdx) ?? 0
        restRunCursor.set(p.restMeasureIdx, offsetInRun + 1)
        const arrIdx = p.restMeasureIdx + offsetInRun
        if (arrIdx >= arrayIdxToBar.length) continue
        const barIdx = arrayIdxToBar[arrIdx]
        coveredBars.add(barIdx)
        const dataM = builtRowOrigMap.get(barIdx)
        if (dataM !== undefined) {
          // A whole-bar rest shortened to match a pickup bar renders as a regular note with data-m / data-n=0
          notes.push({ partIndex: sec.partIndex, dataM, noteIdx: 0, start: p.start, end: p.end })
        } else {
          rests.push({ partIndex: sec.partIndex, restBarStart: barIdx, restBarEnd: barIdx, start: p.start, end: p.end })
        }
      }
    }

    // Remaining sounded bars with no NotePosition came from `[N]` multi-rest blocks
    const blockSpans = findRestBlockSpans(sec.bodyText, sec.bodyOffset)
    const uncoveredBars: number[] = []
    for (let b = 0; b < barCursor; b++) {
      if (!coveredBars.has(b)) uncoveredBars.push(b)
    }
    let u = 0
    for (const span of blockSpans) {
      if (u >= uncoveredBars.length) break
      const firstBar = uncoveredBars[u]
      const take = Math.min(span.bars, uncoveredBars.length - u)
      const lastBar = uncoveredBars[u + take - 1]
      u += take
      rests.push({ partIndex: sec.partIndex, restBarStart: firstBar, restBarEnd: lastBar, start: span.start, end: span.end })
    }
  }

  return { notes, rests, sectionBounds }
}
