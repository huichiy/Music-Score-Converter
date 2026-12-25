// The full score (总谱) as data: the ticked parts of one file as rows of equal bar count that share
// their barlines and marks. Pure: no store, no DOM. The grid (scoreGrid.ts), the drawing and the
// playback read this model; none of them looks at a ParsedPart again.

import { shiftKey, splitDuration, tonicSemiOf, transposeNoteObjects } from './parser'
import { addDirections, classifyDirection } from './directions'
import { noteBeats } from './duration'
import { barBeatsOf } from './meter'
import { isWholeRestMeasure } from './renderer'
import { ScoreFileError, parseSourcePart } from './scoreFile'
import type { ParsedPart, PartSource, XmlParser } from './scoreFile'
import type { Measure, MeasureArray, NoteObject } from '../types/score'

// ── Families ─────────────────────────────────────────────────

export type Family = 'wind' | 'plucked' | 'percussion' | 'strings' | 'voice' | 'other'

export const FAMILY_LABEL: Record<Family, string> = {
  wind: '吹管', plucked: '弹拨', percussion: '打击', strings: '拉弦', voice: '人声', other: '其他',
}

/** The order the families stand in a score, top to bottom */
const FAMILY_ORDER: Family[] = ['wind', 'plucked', 'percussion', 'strings', 'voice', 'other']

// Substring keywords, lower case. A part name is tried against the families in this order, so a word
// that belongs to two (低音笙 is a 笙, not 低音革胡's kind; "Bass Clarinet" is a clarinet, not a bass)
// is settled by the instrument's own word, never by 低音 / Bass alone. Never add a bare 琴 (钢琴,
// 大提琴 and 扬琴 are three families), 弦 (三弦 is plucked, 弦乐 is strings), 管 (管风琴) or 梆
// (梆笛 is a flute, 梆子 a block).
const KEYWORDS: Record<Exclude<Family, 'other'>, string[]> = {
  wind: [
    '笛', '箫', '笙', '唢呐', '管子', '喉管', '巴乌', '葫芦丝', '埙', '吹管',
    '小号', '圆号', '长号', '大号', '簧管', '大管', '巴松', '萨克斯',
    'flute', 'piccolo', 'oboe', 'bassoon', 'clarinet', 'sax', 'trumpet', 'trombone', 'horn', 'tuba', 'cornet',
    'recorder', 'fife', 'bagpipe', 'cor anglais',
    'dizi', 'qudi', 'bangdi', 'xindi', 'dongxiao', 'sheng', 'suona', 'guanzi', 'houguan', 'bawu', 'hulusi',
  ],
  plucked: [
    '琵琶', '柳琴', '月琴', '扬琴', '阮', '筝', '三弦', '箜篌', '竖琴', '古琴', '秦琴', '吉他', '弹拨',
    'guitar', 'harp', 'pipa', 'guzheng', 'yangqin', 'ruan', 'liuqin', 'yueqin', 'guqin', 'qinqin', 'sanxian', 'konghou', 'mandolin', 'banjo', 'zither', 'koto',
  ],
  percussion: [
    '鼓', '锣', '镲', '钹', '木鱼', '碰铃', '铃', '梆子', '编钟', '三角铁', '打击',
    'drum', 'timpani', 'percussion', 'cymbal', 'gong', 'triangle', 'snare', 'tambourine', 'castanet',
    'xylophone', 'marimba', 'vibraphone', 'glockenspiel', 'chime', 'bell', 'woodblock', 'wood block',
    'dagu', 'xiaogu', 'paigu', 'tanggu', 'bangu', 'daluo', 'xiaoluo', 'yunluo', 'muyu', 'bianzhong',
  ],
  strings: [
    '胡', '提琴', '马头琴', '弦乐', '拉弦',
    'violin', 'viola', 'cello', 'double bass', 'contrabass', 'fiddle', 'strings',
    'erhu', 'gaohu', 'zhonghu', 'dahu', 'gehu', 'banhu', 'jinghu',
  ],
  voice: [
    '女高音', '男高音', '女中音', '男低音', '合唱', '人声', '独唱', '声乐',
    'voice', 'vocal', 'choir', 'chorus', 'soprano', 'mezzo', 'alto', 'tenor', 'baritone', 'singer',
  ],
}

// Pinyin names too short to look for inside a word (Xiaoruan is a 阮, not a 箫): only as a word of their own
const WORDS: Partial<Record<Family, string[]>> = {
  wind: ['xiao', 'guan', 'xun'], plucked: ['zheng', 'qin'], percussion: ['luo', 'bo'],
}

/** The family of a part by its name; 其他 when the name says nothing (钢琴, `Part 3`, empty). */
export function familyOf(partName: string): Family {
  const name = partName.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!name) return 'other'
  const words = name.split(/[^a-z]+/)
  for (const family of FAMILY_ORDER) {
    if (family === 'other') break
    if (KEYWORDS[family].some((kw) => name.includes(kw)) || WORDS[family]?.some((w) => words.includes(w))) return family
  }
  return 'other'
}

/** Part indices in score order: by family in the order above, file order inside a family. */
export function scoreOrder(names: string[]): number[] {
  const rank = names.map((n) => FAMILY_ORDER.indexOf(familyOf(n)))
  // Sorted on (family, index): stable whatever the engine's sort does
  return names.map((_, i) => i).sort((a, b) => rank[a] - rank[b] || a - b)
}

// ── The model ────────────────────────────────────────────────

export interface FullPart { index: number; name: string; part: ParsedPart }

export interface FullRow {
  /** The part's index in its file */
  index: number
  name: string
  family: Family
  /** The concert key: the written key moved by `transposeSemis`. Digits and octave marks are as written. */
  keyStr: string
  measures: MeasureArray[]
  /** Sounding minus written pitch, as the file says (a B♭ clarinet is -2, a bass clarinet -14) */
  transposeSemis: number
  /**
   * Per bar, what to add to the semitones of a note read in the key in force there for the real sound
   * (a key only moves by `transposeSemis` mod 12 and in a fixed register: B♭ written 1=C is the B♭ above
   * middle C, the sound is the one below it, so -12). Multiples of 12; absent when every bar's is 0.
   */
  octaveShifts?: number[]
}

export interface FullScore {
  rows: FullRow[]
  /** The key most rows share, the first row's on a tie */
  keyStr: string
  timeStr: string
  tempoStr: string
  titleStr: string
  /** The written length of each bar: the longest row's, the meter's bar length when every row rests */
  barBeats: number[]
}

// A `[N]` block longer than this is not read as that many bars (Route B itself stops at 999)
const MAX_BLOCK_BARS = 999

// Marks every row carries the same (decided over all rows), written back by `mergeMarks`
const SHARED_MARKS = ['_repeatStart', '_repeatEnd', '_volta', '_timeSig', '_tempo', '_doubleBar', '_lineBreak', '_pickup', '_directions']
const FLAG_MARKS = ['_repeatStart', '_repeatEnd', '_doubleBar', '_lineBreak', '_pickup'] as const

type Marks = Record<string, unknown>
const marksIn = (m: object): Marks => m as unknown as Marks

function wholeRest(): NoteObject {
  return { degree: 0, octave: 0, type: 'whole', dot: false, tie: false, rest: true, accidental: '', slurStart: false, slurStop: false }
}

/** The note as a new object (arrays inside it too), so that nothing downstream shares the input's notes */
function cloneNote(n: NoteObject): NoteObject {
  const c: NoteObject = { ...n }
  if (n.chordNotes) c.chordNotes = n.chordNotes.map((x) => ({ ...x }))
  if (n.graceNote) c.graceNote = { ...n.graceNote }
  if (n.ornaments) c.ornaments = [...n.ornaments]
  return c
}

function cloneBar(m: MeasureArray): MeasureArray {
  const out = (m.length > 0 ? m.map(cloneNote) : [wholeRest()]) as MeasureArray
  const from = marksIn(m)
  const to = marksIn(out)
  for (const k of Object.keys(m)) if (!/^\d+$/.test(k)) to[k] = Array.isArray(from[k]) ? [...(from[k] as unknown[])] : from[k]
  return out
}

/** One part's measures as plain bars only: a `[N]` block is N bars of one whole rest */
function barsOf(measures: Measure[]): MeasureArray[] {
  const out: MeasureArray[] = []
  for (const m of measures) {
    if (Array.isArray(m)) { out.push(cloneBar(m)); continue }
    const raw = (m as { _multiRest?: unknown } | null)?._multiRest
    const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.min(MAX_BLOCK_BARS, Math.max(0, Math.floor(raw))) : 0
    for (let i = 0; i < n; i++) {
      const bar = [wholeRest()] as MeasureArray
      if (i === 0 && (m as { _lineBreak?: true })._lineBreak) bar._lineBreak = true
      if (i === n - 1 && (m as { _doubleBar?: true })._doubleBar) bar._doubleBar = true
      out.push(bar)
    }
  }
  return out
}

const mod12 = (n: number) => ((n % 12) + 12) % 12

/** A key moved by `semis`: the same key when it is a whole number of octaves, else the usual spelling of the new one */
function movedKey(key: string, semis: number): string {
  return mod12(semis) === 0 ? key : shiftKey(key, semis, key)
}

/**
 * What a transposing part's sound lacks after its digits are read in the concert key: 0 or a whole number of
 * octaves. `written` is the key on the player's page: 1=C a tone down is 1=B♭, read as the B♭ above.
 */
export function octaveShiftOf(written: string, semis: number): number {
  return semis - (tonicSemiOf(movedKey(written, semis)) - tonicSemiOf(written))
}

/** The written length of a bar in beats, or null when it is one whole-bar rest (as long as the meter says) */
function writtenBeats(bar: MeasureArray): number | null {
  if (isWholeRestMeasure(bar)) return null
  let sum = 0
  for (const n of bar) sum += noteBeats(n)
  return sum
}

/**
 * Writes the marks of the whole piece onto every row's bar `i`: flags are set when any row has them,
 * `_volta` / `_timeSig` / `_tempo` come from the topmost row that has one. The `_directions` that steer the piece
 * (Fine, D.C., Segno …) are gathered on the first row, one of each kind in the topmost row's spelling.
 * Free text ("pizz.") speaks to the player of its row and stays there, unless every row that plays in
 * this bar has it ("rit."): then the first row's is enough.
 */
function mergeMarks(rows: MeasureArray[][], i: number): void {
  const bars = rows.map((r) => r[i])
  const own = bars.map((bar) => ({ ...marksIn(bar) }))   // a snapshot: the shared marks are taken off the bars next
  for (const bar of bars) for (const k of SHARED_MARKS) delete marksIn(bar)[k]

  const shared: Marks = {}
  for (const k of FLAG_MARKS) {
    if (k === '_lineBreak' && i === 0) continue   // a line has to start before it can break
    if (own.some((m) => m[k])) shared[k] = true
  }
  const volta = own.find((m) => m._volta !== undefined)
  if (volta) shared._volta = volta._volta
  const timeSig = own.find((m) => m._timeSig)
  if (timeSig) shared._timeSig = timeSig._timeSig
  const tempo = own.find((m) => m._tempo)
  if (tempo) shared._tempo = tempo._tempo

  const textsOf = (m: Marks) => (m._directions as string[] | undefined) ?? []
  const playing = own.filter((_, r) => !isWholeRestMeasure(bars[r]))
  const forAll = (text: string) => playing.length > 1 && playing.every((m) => textsOf(m).includes(text))
  let common: string[] = []
  for (const m of own) {
    // The topmost row's spelling of a kind stays: only what is not there yet is added
    const kinds = common.map(classifyDirection)
    common = addDirections(common, textsOf(m).filter((d) => {
      const kind = classifyDirection(d)
      return kind ? !kinds.includes(kind) : forAll(d)
    }))
  }
  bars.forEach((bar, r) => {
    const texts = textsOf(own[r]).filter((d) => classifyDirection(d) === null && !forAll(d))
    const all = r === 0 ? addDirections(common, texts) : texts
    if (all.length > 0) bar._directions = all
  })

  for (const k of SHARED_MARKS) {
    if (k in shared) for (const bar of bars) marksIn(bar)[k] = shared[k]
  }
}

/** The header's tonic is the identity of a key: F♯ and G♭ are one, B and C♭ (an octave apart in Jianpu's register) are not */
const sameKey = (a: string, b: string) => tonicSemiOf(a) === tonicSemiOf(b)

/** Gives the bar a `_key`, a copy when it has to change */
function withKeyMark(measures: MeasureArray[], key: string): MeasureArray[] {
  if (measures.length === 0 || measures[0]._key !== undefined) return measures
  const first = [...measures[0]] as MeasureArray
  const from = marksIn(measures[0])
  for (const k of Object.keys(measures[0])) if (!/^\d+$/.test(k)) marksIn(first)[k] = from[k]
  first._key = key
  return [first, ...measures.slice(1)]
}

/**
 * Collect the visible parts of a multi-part source for the full score.
 * Hidden parts are skipped; saved edits take precedence over re-parsing the source;
 * parts that fail to parse are omitted and reported in `failed`.
 */
export function collectParts(
  source: PartSource,
  names: string[],
  edits: Record<number, ParsedPart>,
  hidden: readonly number[],
  fileName: string,
  parse: XmlParser,
): { parts: FullPart[]; failed: string[] } {
  const hiddenSet = new Set(hidden)
  const parts: FullPart[] = []
  const failed: string[] = []
  for (let index = 0; index < names.length; index++) {
    if (hiddenSet.has(index)) continue
    const name = names[index]
    const edited = edits[index]
    if (edited) {
      parts.push({ index, name, part: edited })
      continue
    }
    try {
      const part = parseSourcePart(source, index, fileName, parse)
      parts.push({ index, name, part })
    } catch {
      failed.push(name)
    }
  }
  return { parts, failed }
}

/**
 * An edit of one part of a file, ready to keep: `shown` as it was saved on screen, `fileKey` the part's own
 * key, `shownKey` the key it was shown in. Saved while transposed, it is moved back to the part's own key,
 * so the part stays in step with the others and the transposition still applies to all of them. Text saved
 * with another `Key:` than the one shown is a change of key by hand and stays as written.
 */
export function keepEdit(shown: ParsedPart, fileKey: string, shownKey: string): { part: ParsedPart; transposed: boolean } {
  if (shownKey === fileKey || shown.keyStr !== shownKey) return { part: shown, transposed: false }
  const measures = transposeNoteObjects(shown.measures, shownKey, fileKey) as MeasureArray[]
  return { part: { ...shown, measures, keyStr: fileKey }, transposed: true }
}

/**
 * Every part with the same number of bars: a shorter one is filled with rests at its end. The reader drops
 * a pickup bar with nothing at all in it: that is put back first, or the part would run a bar early.
 */
export function levelBars(parts: FullPart[]): FullPart[] {
  const rows = parts.map((p) => barsOf(p.part.measures))
  const count = rows.reduce((most, b) => Math.max(most, b.length), 0)
  const pickup = rows.some((b) => b.length === count && b[0]?._pickup)
  return parts.map((p, i) => {
    const before = pickup && rows[i].length === count - 1 && !rows[i][0]?._pickup
    const after = count - rows[i].length - (before ? 1 : 0)
    if (!before && after === 0) return p
    const measures: Measure[] = [...p.part.measures]
    if (before) measures.unshift([wholeRest()] as MeasureArray)
    if (after === 1) measures.push([wholeRest()] as MeasureArray)
    // A block is read as at most MAX_BLOCK_BARS bars
    else for (let left = after; left > 0; left -= MAX_BLOCK_BARS) measures.push({ _multiRest: Math.min(left, MAX_BLOCK_BARS) } as Measure)
    return { ...p, part: { ...p.part, measures: measures as ParsedPart['measures'] } }
  })
}

/** `parts` are the ticked ones, any order. Throws a ScoreFileError when empty. */
export function buildFullScore(parts: FullPart[]): FullScore {
  if (parts.length === 0) throw new ScoreFileError('至少要选一个声部')
  const inFile = [...parts].sort((a, b) => a.index - b.index)
  const ordered = levelBars(scoreOrder(inFile.map((p) => p.name)).map((i) => inFile[i]))

  // Every row as plain bars, all equally many
  const bars = ordered.map((p) => barsOf(p.part.measures))
  const count = bars.reduce((most, b) => Math.max(most, b.length), 0)
  for (let i = 0; i < count; i++) mergeMarks(bars, i)

  // Concert keys, and the header key: the one most rows share, the topmost row's on a tie
  const semis = ordered.map((p) => p.part.transposeSemis ?? 0)
  const keys = ordered.map((p, r) => movedKey(p.part.keyStr, semis[r]))
  const tally: { key: string; count: number }[] = []
  for (const key of keys) {
    const entry = tally.find((t) => sameKey(t.key, key))
    if (entry) entry.count++
    else tally.push({ key, count: 1 })
  }
  const header = tally.reduce((best, t) => (t.count > best.count ? t : best)).key

  const rows: FullRow[] = ordered.map((p, r) => {
    const key = sameKey(keys[r], header) ? header : keys[r]
    let written = p.part.keyStr
    const octaveShifts: number[] = []
    let measures = bars[r]
    for (const m of measures) {
      // A key change inside the row moves like the row's key
      if (m._key) {
        written = m._key
        m._key = movedKey(written, semis[r])
      }
      octaveShifts.push((m as MeasureArray)._octaveShift ?? octaveShiftOf(written, semis[r]))
    }
    if (!sameKey(key, header)) measures = withKeyMark(measures, key)
    return {
      index: p.index, name: p.name, family: familyOf(p.name), keyStr: key, measures, transposeSemis: semis[r],
      ...(octaveShifts.some((s) => s !== 0) ? { octaveShifts } : {}),
    }
  })

  // Bar lengths: what the longest row writes; a bar every row rests is as long as the meter says
  const first = ordered[0].part
  const barBeats: number[] = []
  let meter = first.timeStr
  for (let i = 0; i < count; i++) {
    const timeSig = marksIn(bars[0][i])._timeSig
    if (typeof timeSig === 'string') meter = timeSig
    let longest: number | null = null
    for (const row of bars) {
      const b = writtenBeats(row[i])
      if (b !== null && (longest === null || b > longest)) longest = b
    }
    barBeats.push(longest ?? barBeatsOf(meter))
    // A whole-bar rest is as long as the meter says; beside a shorter bar (a pickup) it is as long as that bar
    if (longest !== null && longest > 0 && longest < barBeatsOf(meter) - 1e-6) {
      for (const row of bars) if (isWholeRestMeasure(row[i])) {
        const [rest] = row[i]
        row[i].splice(0, 1, ...splitDuration(longest).map((v) => ({ ...rest, ...v })))
      }
    }
  }

  return { rows, keyStr: header, timeStr: first.timeStr, tempoStr: first.tempoStr, titleStr: first.titleStr, barBeats }
}

/** Every row moved by the interval from the header key to `targetKey`. */
export function transposeFullScore(score: FullScore, targetKey: string): FullScore {
  if (targetKey === score.keyStr) return { ...score, rows: score.rows.map((r) => ({ ...r })) }
  const interval = mod12(tonicSemiOf(targetKey) - tonicSemiOf(score.keyStr))
  const rows = score.rows.map((row) => {
    const to = shiftKey(row.keyStr, interval, targetKey)
    // The row's own key mark goes with the move (transposeNoteObjects drops it, it is re-set below)
    let measures = transposeNoteObjects(row.measures, row.keyStr, to) as MeasureArray[]
    if (!sameKey(to, targetKey)) measures = withKeyMark(measures, to)
    return { ...row, keyStr: to, measures }
  })
  return { ...score, rows, keyStr: targetKey }
}
