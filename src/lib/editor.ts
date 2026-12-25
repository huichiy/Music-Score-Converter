import type { Articulation, ChordNote, GraceNote, Measure, MeasureArray, NoteObject, Ornament } from '@/types/score'
import { isUnpitched } from '../types/score'
import { blockLengthOf, isCollapsibleRest, isWholeRestMeasure, joinsRestRun, restRunStart, wholeRestSymbols } from './renderer'
import { durationBeats, tupletFactor } from './duration'
import { addDirections, classifyDirection } from './directions'
import { barBeatsOf, parseMeter } from './meter'
import { ORNAMENTS, allowedOrnaments, ornamentOfText, withOrnament } from './ornaments'
import { pitchInKey, splitDuration } from './parser'
import { isPitchedTie, sameTiePitch, scoreArcs } from './slurs'
import { KEY_CHANGE_SRC, KEY_CHANGE_TOK, TEMPO_CHANGE_SRC, cleanTitle, parseHeaderLine, readKey, readTempoChange } from './textHeader'

// Compute renderer's origIdx for each measure index in the parsed array.
// Mirrors collapseRestRuns + the per-measure origIdx incrementing in renderer.ts.
// Returns a Map: originalMeasureIdx -> origIdx (only for measures that contribute
// to data-m on note elements; whole-rest measures are absent since their `0`s
// have no data-m).
export function computeOrigIdxMap(measures: Measure[]): Map<number, number> {
  const map = new Map<number, number>()
  let origIdx = 0
  let i = 0
  while (i < measures.length) {
    const m = measures[i]
    if (!Array.isArray(m)) {
      origIdx += blockLengthOf(m)
      i++
      continue
    }
    if (isCollapsibleRest(m)) {
      // Look ahead for run of consecutive collapsible rests (collapseRestRuns groups 2+)
      let j = i + 1
      while (joinsRestRun(measures, j)) j++
      const runLen = j - i
      if (runLen >= 2) origIdx += runLen
      // single whole-rest: origIdx not incremented (renderer's isWholeMeasureRest path skips it)
      i = j
    } else if (isWholeRestMeasure(m)) {
      // Marked whole-rest (repeat sign, dynamic, volta…) renders as a single
      // whole-rest measure: no origIdx increment
      i++
    } else {
      map.set(i, origIdx)
      origIdx++
      i++
    }
  }
  return map
}

// Inverse of computeOrigIdxMap: the renderer's data-m → index into `measures`
// (-1 when no measure carries that data-m). data-m is NOT an array index once a
// whole rest or [N] block sits before the note, so anything that reads a
// clicked note's data-m and looks it up in the measure array must go through this.
export function measureIdxFromOrigIdx(measures: Measure[], origIdx: number): number {
  for (const [arrayIdx, o] of computeOrigIdxMap(measures)) {
    if (o === origIdx) return arrayIdx
  }
  return -1
}

/**
 * A whole-bar rest as the rests the page draws for it, one a beat, so that one of them can be edited.
 * The bar's marks stay, a breath goes to the last beat. null when it is no such bar, or when the beats
 * drawn do not add up to it.
 */
export function restBeats(measures: Measure[], measureIdx: number, timeStr: string): MeasureArray | null {
  const bar = measures[measureIdx]
  if (!isWholeRestMeasure(bar)) return null
  let time = timeStr
  for (const m of measures.slice(0, measureIdx + 1)) time = (m as MeasureArray)._timeSig ?? time
  const { beats, beatType } = parseMeter(time)
  const { count, dotted, beamLines } = wholeRestSymbols(beats, beatType)
  const type = (['quarter', 'eighth', '16th', '32nd'] as const)[beamLines]
  if (Math.abs(count * durationBeats(type, dotted) - barBeatsOf(time)) > 1e-6) return null
  const [rest] = bar as MeasureArray
  const { ornaments, ...plain } = rest
  const notes = Array.from({ length: count }, (_, i): NoteObject => ({
    ...plain, type, dot: dotted, ...(ornaments && i === count - 1 ? { ornaments } : {}),
  }))
  return Object.assign(notes as MeasureArray, Object.fromEntries(Object.entries(bar).filter(([k]) => k.startsWith('_'))))
}

/** Whether the popup was confirmed on a beat of rest as it was */
export function leavesRest(rest: NoteObject, updated: Partial<NoteObject>): boolean {
  const now = editedNote(rest, updated)
  return now.rest && now.type === rest.type && now.dot === rest.dot
    && JSON.stringify(now.ornaments ?? []) === JSON.stringify(rest.ornaments ?? [])
}

// One note after a popup edit. `updated` is what the popup sends (degree, octave, type,
// dot, accidental, rest); everything else on the note has to follow from it.
export function editedNote(old: NoteObject, updated: Partial<NoteObject>): NoteObject {
  const note: NoteObject = { ...old, ...updated }
  if (note.rest) {
    // A rest has no pitch to tie, double-stop, ornament or slur: left behind they drew
    // "-" or a chord digit under the 0
    note.degree = 0
    note.octave = 0
    note.accidental = ''
    note.tie = false
    note.slurStart = false
    note.slurStop = false
    delete note.chordNotes
    delete note.graceNote
    delete note.articulation
  } else if (old.tie && (note.degree !== old.degree || note.octave !== old.octave || note.accidental !== old.accidental)) {
    // A tie continuation is drawn as "-" and takes its pitch from the note before, so a
    // new pitch on it showed nothing at all; it is a note of its own now
    note.tie = false
  }
  // An X (unpitched hit) has no pitch: an octave or accidental picked in the popup
  // would stick to it unseen (an X draws neither and the text editor never writes them)
  if (isUnpitched(note)) {
    note.octave = 0
    note.accidental = ''
  }
  // Only what this note may keep: a rest the breath, an X what needs no pitch, a tie none
  const ornaments = allowedOrnaments(note)
  if (ornaments) note.ornaments = ornaments
  else delete note.ornaments
  return note
}

// The ornaments the popup offers for `old` as it is being edited into `updated`: what
// `editedNote` would let that note keep
export function offeredOrnaments(old: NoteObject, updated: Partial<NoteObject>): Ornament[] {
  return editedNote(old, { ...updated, ornaments: ORNAMENTS.map((o) => o.id) }).ornaments ?? []
}

// Copy of `measures` with one note patched. An edited measure keeps EVERY own
// property of the old one (_volta, _timeSig, _key, and any `_` field added
// later) — a hand-picked list silently dropped the newer ones.
//
// The notes tied on to the edited one sound its pitch (or its silence), so they take it too: left
// behind, they would no longer be the held note on the page. `keyStr` is the opening key: past a
// `_key` change the same pitch has other digits.
export function withNoteEdited(
  measures: Measure[],
  measureIdx: number,
  noteIdx: number,
  updated: Partial<NoteObject>,
  keyStr = 'C',
): Measure[] {
  const old = measures[measureIdx]
  if (!Array.isArray(old) || !old[noteIdx]) return measures
  const result = [...measures]
  const edit = (mi: number): MeasureArray => {
    const from = result[mi] as MeasureArray
    if (from !== measures[mi]) return from
    const arr = [...from] as unknown as MeasureArray
    for (const key of Object.keys(from)) {
      if (!/^\d+$/.test(key)) (arr as unknown as Record<string, unknown>)[key] = (from as unknown as Record<string, unknown>)[key]
    }
    result[mi] = arr
    return arr
  }
  const before = old[noteIdx]
  const note = editedNote(before, updated)
  edit(measureIdx)[noteIdx] = note
  const samePitch = note.degree === before.degree && note.octave === before.octave && note.accidental === before.accidental
  if (note.rest === before.rest && samePitch) return result

  let key = keyStr
  for (const m of measures.slice(0, measureIdx + 1)) if (Array.isArray(m)) key = m._key ?? key
  const noteKey = key
  for (const { mi, ni } of tiedAfter(measures, measureIdx, noteIdx)) {
    const m = measures[mi] as MeasureArray
    if (ni === 0) key = m._key ?? key
    const { degree, octave, accidental } = pitchInKey(note, noteKey, key)
    edit(mi)[ni] = note.rest ? editedNote(m[ni], { rest: true }) : { ...m[ni], degree, octave, accidental }
  }
  return result
}

// Where the notes tied on to one note are, across barlines (another note, a rest or a [N] block ends it)
function tiedAfter(measures: Measure[], measureIdx: number, noteIdx: number): Array<{ mi: number; ni: number }> {
  const found: Array<{ mi: number; ni: number }> = []
  let ni = noteIdx + 1
  for (let mi = measureIdx; mi < measures.length; mi++, ni = 0) {
    const m = measures[mi]
    if (!Array.isArray(m)) break
    for (; ni < m.length && m[ni].tie && !m[ni].rest; ni++) found.push({ mi, ni })
    if (ni < m.length) break
  }
  return found
}

// ============================================================================
// Serialize (note objects → text)
// ============================================================================

const ARTIC_TO_SYM: Record<string, string> = {
  accent: '>',
  staccato: '.',
  tenuto: '-',
  marcato: '^',
  fermata: '$',
}

const SYM_TO_ARTIC: Record<string, Articulation> = {
  '>': 'accent',
  '.': 'staccato',
  '-': 'tenuto',
  '^': 'marcato',
  '$': 'fermata',
}

function durationSuffix(type: NoteObject['type'], dot: boolean): string {
  if (type === 'quarter') return dot ? '.' : ''
  if (type === 'half') return dot ? '--' : '-'
  // Dotted whole = 6 beats (6/4, 3/2): five dashes, one beat each
  if (type === 'whole') return dot ? '-----' : '---'
  if (type === 'eighth') return dot ? './' : '/'
  if (type === '16th') return dot ? './/' : '//'
  if (type === '32nd') return dot ? './//' : '///'
  return ''
}

// One mark per octave, no cap. Anything outside ±2 used to serialize to an
// empty string, so a 大提琴 / 革胡 part at octave -3 silently jumped three
// octaves the moment the text editor round-tripped it. `octaveFromMarks`
// already parsed arbitrary run lengths — only this side was truncating.
function octaveSuffix(oct: number): string {
  if (oct > 0) return "'".repeat(oct)
  if (oct < 0) return ','.repeat(-oct)
  return ''
}

function graceNoteToText(g: GraceNote): string {
  let s = ''
  if (g.accidental === '#') s += '#'
  else if (g.accidental === 'b') s += 'b'
  s += g.degree.toString()
  s += octaveSuffix(g.octave)
  return s
}

/**
 * A tie continuation no arc carries, as dashes: one per beat (`-`), or one dash with the note's own
 * length (`-.`, `-/`), which also fills one tuplet slot. A plain `-` in a tuplet is a full beat outside
 * the group, so there a quarter is `-~`, a half `-~-`, as `1` and `1-` are for a note
 */
function heldToken(note: NoteObject): string {
  const beats = durationBeats(note.type, note.dot)
  if (tupletFactor(note.tuplet) === 1 && Math.abs(beats - Math.round(beats)) < 1e-9) return '-'.repeat(Math.max(1, Math.round(beats)))
  const suffix = durationSuffix(note.type, note.dot)
  return suffix && !suffix.startsWith('-') ? `-${suffix}` : `-~${suffix}`
}

// `strike`: a continuation a dash with a length cannot stand for: nothing comes before it (the first
// note of the score), or it names a chord the held note does not have
function serializeNote(tied: NoteObject, strike = false): string {
  let note = tied
  if (note.tie) {
    const held = heldToken(note)
    // The reader ignores a `-/` at the very start, so there it is struck, and the bar keeps its time
    // Plain dashes keep their old reading either way
    if (/^-+$/.test(held) || !strike) return held
    // Struck again: the one continuation text cannot write
    note = { ...note, tie: false }
  }

  // A percussion hit has a length and nothing else: X, no octave / accidental / chord.
  // It used to be written 0 and came back as a rest
  const unpitched = isUnpitched(note)
  let tok = ''
  if (!note.rest && !unpitched) {
    if (note.accidental === '#') tok += '#'
    else if (note.accidental === 'b') tok += 'b'
  }
  tok += note.rest ? '0' : unpitched ? 'X' : note.degree.toString()
  if (!note.rest && !unpitched) {
    tok += octaveSuffix(note.octave)
    // Chord notes (double stops): 5:3, 6:#4,:1 — duration suffix applies to the whole chord
    if (note.chordNotes) {
      for (const cn of note.chordNotes) {
        tok += ':'
        if (cn.accidental === '#') tok += '#'
        else if (cn.accidental === 'b') tok += 'b'
        tok += cn.degree.toString() + octaveSuffix(cn.octave)
      }
    }
  }
  tok += durationSuffix(note.type, note.dot)

  // Grace note bracket (e.g. 1[2])
  if (note.graceNote) tok += `[${graceNoteToText(note.graceNote)}]`

  // Ornament brackets (e.g. 1[tr]), in the table's order. A tie continuation written as its own
  // digit has none (`tied`, not `note`): they were written on the struck note
  for (const id of allowedOrnaments(tied) ?? []) {
    tok += `[${ORNAMENTS.find((o) => o.id === id)!.text}]`
  }

  // Articulation bracket (e.g. 1[>])
  if (note.articulation) {
    const sym = ARTIC_TO_SYM[note.articulation]
    if (sym) tok += `[${sym}]`
  }

  return tok
}

// Only the directions Route B has a tag for; free text ("rit.") has none.
// Goes through the shared classifier so "Da Capo al Fine" is written, not dropped.
function directionToTag(dir: string): string {
  switch (classifyDirection(dir)) {
    case 'fine': return '&fine'
    case 'dc': return '&dc'
    case 'ds': return '&ds'
    case 'segno': return '&segno'
    case 'coda': return '&coda'
    case 'tocoda': return '&tocoda'
    default: return ''
  }
}

type TieValue = { type: NoteObject['type']; dot: boolean }

/**
 * The arcs the text can write, from the one pairing (`scoreArcs`): slurs, and the ties a dash
 * cannot write (`textTies`: not a whole number of beats, or in a tuplet),
 * each written as the digit again inside an arc with the note it continues: `( 5/ | 5/ )`,
 * `( 5 | 5. )`.
 *
 * Two things the text form cannot say are settled here. A chain `5/ 5/ 5/` has no arc that
 * joins three notes (that is a slur), so the tie notes right after an arc's continuation in its
 * bar (its run) are written inside that continuation: as one longer value when the run adds up
 * to one, else as a value and whole-beat dashes, the same length for the reader
 * (`( 5/ | 5// ) -` is 1.25 beats). When the chain has a link in the held note's bar and goes on
 * in a later one, the held note is written with its bar's run the same way (`( 5/ --- | 5/ )`,
 * the reader counts no dash as a note of the arc) and the arc goes to the later bar's run, folded
 * from its barline (`( 5 | 5. )`). A bar of the chain whose links add up to whole beats is written
 * as dashes when another bar takes the arc (`( 5. | --- | 5. )`). What no arc takes (a run no value
 * and dashes spell, a second later bar, an X) is left to `serializeNote`: a dash with its own length
 * (`-.`, `-/`), which holds the note without striking it.
 *
 * And the model holds one arc at a time, so a slur that begins or ends BETWEEN a tie's two notes
 * cannot nest with the tie's arc: the tie's links are all written as dashes and the slur is kept
 * (`( 1 5 ) -/`). Only when one of them names another chord is the arc written and the
 * slur left out. A slur that runs through both notes, starts on the first or ends
 * on the last nests cleanly.
 */
function writableArcs(measures: Measure[], keyStr: string) {
  const { slurs, textTies: ties, otherChords } = scoreArcs(measures, keyStr)
  const tieEnds = new Set(ties.values())
  const notes: NoteObject[] = []
  const order = new Map<NoteObject, number>()
  const barOf = new Map<NoteObject, MeasureArray>()
  const barAt = new Map<MeasureArray, number>()
  measures.forEach((m, mi) => {
    if (!Array.isArray(m)) return
    barAt.set(m as MeasureArray, mi)
    for (const n of m) { order.set(n, notes.length); notes.push(n); barOf.set(n, m as MeasureArray) }
  })

  // Notes written inside the continuation before them, and that continuation's written value
  const folded = new Set<NoteObject>()
  const foldedValue = new Map<NoteObject, TieValue>()
  const dashesAfter = new Map<NoteObject, number>()
  const tieOpens = new Set<NoteObject>()
  const tieHeads = new Map<NoteObject, NoteObject>()
  const tieEndOf = new Map<NoteObject, NoteObject>()
  const written: Array<[number, number]> = []
  // The slurs (by their first note) that cross a tie's arc from note `i` to note `j`: one of their
  // ends falls between the two, so the arcs do not nest. Read off the notes the arc spans, not off
  // every slur of the score: a long score has as many slurs as ties
  const slurStartOf = new Map([...slurs].map(([start, stop]) => [stop, start]))
  const crossing = (i: number, j: number): NoteObject[] => {
    const found: NoteObject[] = []
    for (let k = i; k <= j; k++) {
      if (k > i && slurs.has(notes[k])) found.push(notes[k])
      const start = k < j ? slurStartOf.get(notes[k]) : undefined
      if (start) found.push(start)
    }
    return found
  }
  // The held note or link `start` and the links tied on right after it in its bar, each compared
  // with the held note (`head`): a link may name no chord and a later one name it
  const runFrom = (start: NoteObject, head: NoteObject) => {
    const bar = barOf.get(start)!
    const run = [start]
    for (let i = bar.indexOf(start) + 1; i < bar.length && isPitchedTie(bar[i]) && sameTiePitch(head, bar[i]); i++) run.push(bar[i])
    return run
  }
  // Writes a run as its first note with a longer value and whole-beat dashes, when it has a spelling
  const fold = (run: NoteObject[], spelled = run.length > 1 ? runValue(run) : null) => {
    if (!spelled) return false
    for (const n of run.slice(1)) folded.add(n)
    foldedValue.set(run[0], spelled.value)
    if (spelled.dashes > 0) dashesAfter.set(run[0], spelled.dashes)
    return true
  }
  // A slur's end on the run's last note is written after the note the run is written as. A slur
  // with an end between the two notes is left out (below)
  const spans = (first: NoteObject, rep: NoteObject, end: NoteObject) => {
    if (end !== rep) tieEndOf.set(rep, end)
    written.push([order.get(first)!, order.get(end)!])
  }
  for (const [from, to] of ties) {
    // A link further down a chain is part of its head's run
    if (tieEnds.has(from)) continue
    const headBar = barOf.get(from)!
    // The chain's later bars, each with its first link no dash writes and its links from the barline
    const bars: Array<{ link: NoteObject; run: NoteObject[] }> = []
    const seen = new Set([headBar])
    for (let link: NoteObject | undefined = to; link; link = ties.get(link)) {
      const bar = barOf.get(link)!
      if (seen.has(bar)) continue
      seen.add(bar)
      const run = isPitchedTie(bar[0]) && sameTiePitch(from, bar[0]) ? runFrom(bar[0], from) : []
      bars.push({ link, run: run.includes(link) ? run : [link] })
    }
    // The arc goes to one bar: the first whose links do not add up to whole beats, else the first
    // with a link no dash writes. Another bar of whole beats is written as dashes, which need no arc
    const ownLink = barOf.get(to) === headBar
    const target = bars.find(b => !wholeBeats(b.run)) ?? (ownLink ? undefined : bars[0])
    for (const { run } of bars) {
      if (run !== target?.run && wholeBeats(run) && fold(run)) spans(run[0], run[0], run[run.length - 1])
    }

    const before = written.length
    // The note the arc's second digit is written at
    let rep = to
    let run: NoteObject[] | null = null
    if (target && !ownLink) rep = target.link
    else if (target) {
      // The held note has links in its own bar too: it takes them, and the arc goes to the later bar
      const headRun = runFrom(from, from)
      if (headRun[headRun.length - 1] === headBar[headBar.length - 1] && fold(headRun, heldValue(headRun))) {
        rep = target.link
        // The later bar's links fold from its barline on (`- 5/` = `5.`), when they can
        if (fold(target.run)) { rep = target.run[0]; run = target.run }
      }
    }
    if (!run) {
      run = runFrom(rep, from)
      if (!fold(run)) run = [rep]
    }
    tieOpens.add(from)
    tieHeads.set(rep, from)
    spans(from, rep, run[run.length - 1])

    // A slur that begins or ends inside these arcs does not nest with them. When every note tied on
    // here can be written as a dash, write them so and keep the slur: no arc, nothing folded
    if (!written.slice(before).some(([i, j]) => crossing(i, j).length > 0)) continue
    const chain = tiedAfter(measures, barAt.get(headBar)!, headBar.indexOf(from)).map(({ mi, ni }) => (measures[mi] as MeasureArray)[ni])
    if (chain.every(n => !otherChords.has(n))) {
      written.length = before
      tieOpens.delete(from)
      for (const n of [from, ...chain]) {
        folded.delete(n)
        foldedValue.delete(n)
        dashesAfter.delete(n)
        tieHeads.delete(n)
        tieEndOf.delete(n)
      }
    }
  }

  // What is left to drop: a slur crossing an arc that had to be written
  const pairs = new Map(slurs)
  for (const [i, j] of written) for (const start of crossing(i, j)) pairs.delete(start)
  return { pairs, otherChords, slurEnds: new Set(pairs.values()), tieOpens, tieHeads, tieEndOf, folded, foldedValue, dashesAfter }
}

/**
 * A run of tied notes (no tuplets) as one value when its total is one; else a value under a beat
 * (a quarter for a whole number) and whole-beat dashes. The reader adds the dashes to the value and
 * re-spells the total, or keeps them as a piece of their own when no values spell it (`5./// -`):
 * the same length either way. null when the part under a beat is no value (0.625): the run's notes
 * are then written one by one.
 */
function runValue(run: NoteObject[]): { value: TieValue; dashes: number } | null {
  if (run.some(n => tupletFactor(n.tuplet) !== 1)) return null
  const total = run.reduce((s, n) => s + durationBeats(n.type, n.dot), 0)
  const one = beatsToType(total)
  if (Math.abs(durationBeats(one.type, one.dot) - total) < 1e-6) return { value: one, dashes: 0 }
  const whole = Math.floor(total + 1e-6)
  const value: TieValue = total - whole < 1e-6 ? { type: 'quarter', dot: false } : beatsToType(total - whole)
  const dashes = Math.round(total - durationBeats(value.type, value.dot))
  if (dashes < 1 || Math.abs(durationBeats(value.type, value.dot) + dashes - total) > 1e-6) return null
  return { value, dashes }
}

/** How many beats a run of tied notes lasts when dashes can write all of it, else 0 */
function wholeBeats(run: NoteObject[]): number {
  if (run.some(n => tupletFactor(n.tuplet) !== 1)) return 0
  const total = run.reduce((s, n) => s + durationBeats(n.type, n.dot), 0)
  return Math.abs(total - Math.round(total)) < 1e-6 ? Math.round(total) : 0
}

/**
 * A held note with the links of its bar (runValue). The last note of a tuplet group keeps its own
 * value and takes whole-beat links as dashes, which the reader leaves outside the full group
 */
function heldValue(run: NoteObject[]): { value: TieValue; dashes: number } | null {
  const [head, ...links] = run
  if (tupletFactor(head.tuplet) === 1) return runValue(run)
  const dashes = wholeBeats(links)
  return dashes > 0 ? { value: { type: head.type, dot: head.dot }, dashes } : null
}

// What a save must not change while it settles: each bar's length, the notes heard (a tie lengthens
// the one before, rests run together) with their marks, and which of them a slur joins
function heard(measures: Measure[], keyStr: string): string {
  const out: Array<{ beats: number; note: unknown[] }> = []
  const soundOf = new Map<NoteObject, number>()
  const lengths: number[] = []
  let restLast = false
  for (const m of measures) {
    if (!Array.isArray(m)) { lengths.push(-m._multiRest); restLast = false; continue }
    let length = 0
    for (const n of m) {
      const beats = durationBeats(n.type, n.dot) * tupletFactor(n.tuplet)
      length += beats
      if (out.length > 0 && (n.rest ? restLast : n.tie)) out[out.length - 1].beats += beats
      else out.push({ beats, note: [n.rest, n.degree, n.octave, n.accidental, n.chordNotes, n.graceNote, n.articulation, n.ornaments] })
      restLast = n.rest
      soundOf.set(n, out.length - 1)
    }
    lengths.push(length)
  }
  const arcs = [...scoreArcs(measures, keyStr).slurs].map(([a, b]) => [soundOf.get(a), soundOf.get(b)])
  return JSON.stringify([lengths, out.map(s => [s.beats.toFixed(6), ...s.note]), arcs])
}

// How often a save reads itself back at most. Random scores need no more than 4
const SETTLE_LIMIT = 8

/**
 * The text of a score, settled: saving what it reads back as gives the same text. A held note can
 * be spelled anew by the reader (`5. -. -` is in the end `5---`), so the text is read and written
 * again until it stays, or until the next step would change what is heard (a known limit).
 */
export function serializeToText(
  measures: Measure[],
  keyStr: string,
  timeStr: string,
  tempoStr: string,
  titleStr: string = '',
): string {
  let text = writeText(measures, keyStr, timeStr, tempoStr, titleStr)
  // Only a held note is ever spelled anew
  if (!measures.some(m => Array.isArray(m) && m.some(n => n.tie))) return text
  // The header as it was given: a `Time: 3+2/8` or `Time: none` (ABC) has no other reading, so the
  // editor falls back on the score's own
  const readBack = (t: string) => parseFromText(t, keyStr, timeStr, tempoStr, titleStr)
  let read = readBack(text)
  for (let k = 0; k < SETTLE_LIMIT; k++) {
    const next = writeText(read.measures, read.keyStr, read.timeStr, read.tempoStr, read.titleStr)
    if (next === text) break
    const after = readBack(next)
    if (heard(after.measures, after.keyStr) !== heard(read.measures, read.keyStr)) break
    text = next
    read = after
  }
  return text
}

function writeText(
  measures: Measure[],
  keyStr: string,
  timeStr: string,
  tempoStr: string,
  titleStr: string = '',
): string {
  // One line: a line break in a title ("望春風\n胡阮" from MusicXML) would end the
  // header there and read "Time: 4/4" as notes
  const title = cleanTitle(titleStr)
  const titleLine = title ? `Title: ${title}\n` : ''
  const header = `${titleLine}Key: ${keyStr}   Time: ${timeStr}${tempoStr ? '   Tempo: ' + tempoStr : ''}`
  let body = ''
  let prevWedge: 'cresc' | 'dim' | null = null
  // Only slurs that close are written: an open start with no end would swallow the next one.
  const { pairs, otherChords, slurEnds, tieOpens, tieHeads, tieEndOf, folded, foldedValue, dashesAfter } = writableArcs(measures, keyStr)

  // A block of rests carries no hairpin. One still open before it is closed right here: read
  // back inside an open hairpin, `[N]` would come out as N rests each drawn with it
  const writeRestBlock = (n: number) => {
    body += barStart() + (prevWedge ? `! [${n}] ` : `[${n}] `)
    prevWedge = null
  }

  // A bare `||` just written is also the barline the next bar starts after
  let afterDouble = false
  const barStart = () => {
    const start = afterDouble ? '' : '| '
    afterDouble = false
    return start
  }
  const endDouble = () => {
    body += '|| '
    afterDouble = true
  }

  for (let mi = 0; mi < measures.length; mi++) {
    const measure = measures[mi]

    // A new line on the page is a blank line in the text
    if (mi > 0 && (measure as MeasureArray)._lineBreak) body = `${body.trimEnd()}\n\n`

    if (!Array.isArray(measure) && (measure as { _multiRest?: number })._multiRest !== undefined) {
      writeRestBlock((measure as { _multiRest: number })._multiRest)
      if ((measure as { _doubleBar?: true })._doubleBar && mi < measures.length - 1) endDouble()
      continue
    }

    // Auto-collapse 2+ consecutive whole-measure rests into [N] block. A rest
    // carrying any marking is left out (shared predicate with the renderer)
    if (isCollapsibleRest(measure)) {
      let runEnd = mi
      while (joinsRestRun(measures, runEnd + 1)) runEnd++
      const runLen = runEnd - mi + 1
      if (runLen >= 2) {
        writeRestBlock(runLen)
        mi = runEnd
        continue
      }
    }

    const m = measure as MeasureArray
    if (m._repeatStart) { body += '|: '; afterDouble = false }
    else body += barStart()

    // v3 measure-head markers, fixed order: {N} → 1=X → @N/M → ♩=N → &dyn → wedge
    // (`1=X` and `♩=N` are changes, `_key` and `_tempo`; never on the first measure, the
    // header covers it)
    if (m._volta !== undefined) {
      body += `{${m._volta}} `
    }
    if (m._key) {
      body += `1=${m._key} `
    }
    if (m._timeSig) {
      body += `@${m._timeSig} `
    }
    if (m._tempo) {
      body += `♩=${m._tempo} `
    }

    if (m._dynamic) {
      body += `&${m._dynamic} `
    }

    const currentWedge = m._wedge || null
    if (currentWedge && !prevWedge) {
      body += currentWedge === 'cresc' ? '< ' : '> '
    } else if (!currentWedge && prevWedge) {
      body += '! '
    } else if (currentWedge && prevWedge && currentWedge !== prevWedge) {
      body += '! '
      body += currentWedge === 'cresc' ? '< ' : '> '
    }
    prevWedge = currentWedge

    // Tuplet groups: a run of notes sharing tuplet === N is written as groups, each
    // prefixed with ~N (or ~N:K when the group is K notes, not N)
    let tupletN = 0
    let tupletRemaining = 0

    for (let ni = 0; ni < m.length; ni++) {
      const note = m[ni]
      // Folded into the continuation before it (written as one longer value there)
      if (folded.has(note)) continue
      if (note.tuplet) {
        if (tupletRemaining === 0 || note.tuplet !== tupletN) {
          tupletN = note.tuplet
          // A group never runs past the notes that share its tuplet
          let run = 0
          while (ni + run < m.length && m[ni + run].tuplet === tupletN) run++
          const size = Math.min(note.tupletLen ?? tupletN, run)
          tupletRemaining = size
          // A short run that the barline closes needs no :K — ~N reads back the same
          // without inventing a tupletLen. A note after it would be swallowed, so :K there
          const explicit = size !== tupletN && (note.tupletLen !== undefined || ni + run < m.length)
          body += explicit ? `~${tupletN}:${size} ` : `~${tupletN} `
        }
        tupletRemaining--
      } else {
        tupletN = 0
        tupletRemaining = 0
      }

      // A slur is written from its pair: start before the note, end after it. A note
      // that ends one slur and opens the next gets both: `( 2 )` inside `( 1 ... 3 )`
      if (pairs.has(note)) body += '( '
      // A tie a plain dash can't write (half a beat, or 1.5 beats): the arc opens on the note it
      // continues and closes after the continuation, inside any slur that runs through both
      if (tieOpens.has(note)) body += '( '

      if (tieHeads.has(note)) {
        const from = tieHeads.get(note)!
        const value = foldedValue.get(note) ?? note
        // The digit again with its own length: pitch and chord of the note it continues
        body += serializeNote({
          ...note, type: value.type, dot: value.dot, tie: false, chordNotes: from.chordNotes,
          graceNote: null, articulation: '', ornaments: undefined,
        }) + ' ) '
      } else {
        // A held note that took its own bar's links has their value (writableArcs)
        const value = foldedValue.get(note)
        const strike = (mi === 0 && ni === 0) || otherChords.has(note)
        body += serializeNote(value ? { ...note, ...value } : note, strike) + ' '
      }
      // The rest of a folded run as whole beats, which the reader adds to it (runValue)
      const dashes = dashesAfter.get(note)
      if (dashes) body += '-'.repeat(dashes) + ' '

      if (slurEnds.has(tieEndOf.get(note) ?? note)) body += ') '
    }

    // Several tags are written glued (`||&ds&segno`): spaced, a second Segno or Coda would belong to the next bar
    const tags = (m._directions ?? []).map(directionToTag).filter(Boolean)
    const tag = tags.join('')
    const isLast = mi === measures.length - 1

    if (m._repeatEnd) {
      body += tag ? `:|${tag} ` : ':| '
    } else if (m._doubleBar && !isLast) {
      // Glued to `||` a tag means a single line, so here the tags stand inside the bar
      body += tags.map((t) => `${t} `).join('')
      endDouble()
    } else if (tag) {
      body += `||${tag} `
    } else if (isLast) {
      body += '||'
    }
  }

  if (!body.trim().endsWith('|')) body += '|'

  return header + '\n' + body.trim()
}

// ============================================================================
// Parse (text → note objects)
// ============================================================================

export type NotePosition = {
  measureIdx: number    // renderer's origIdx for note (data-m), or -1 for unhighlightable individual notes (e.g. whole-rest)
  noteIdx: number       // index within measure
  start: number         // text offset of token start
  end: number           // text offset of token end (inclusive)
  restMeasureIdx?: number  // when this token lives inside a whole-rest measure, the array index of that measure (for data-rest-m highlight)
}

type Parsed = {
  measures: Measure[]
  keyStr: string
  timeStr: string
  tempoStr: string
  titleStr: string
  positions: NotePosition[]
}

type NoteValue = { type: NoteObject['type']; dot: boolean }

/**
 * A length past four beats as the note values that make it: six beats are one dotted whole
 * note; anything else is a whole note followed by what is left (5 = whole + quarter,
 * 7 = whole + dotted half), which the caller ties on. Each dash is one beat, so a note
 * can't be spelled any other way. null when 4 beats or less: those read as before
 * (beatsToType). The tail is capped by splitDuration (256 beats), so a typo of a million dashes
 * stays small.
 */
function longNoteValues(beats: number): NoteValue[] | null {
  if (beats <= 4 + 1e-6) return null
  if (Math.abs(beats - 6) < 1e-6) return [{ type: 'whole', dot: true }]
  return [{ type: 'whole', dot: false }, ...splitDuration(beats - 4)]
}

/** 4 beats or less that no single value spells (2.5, 3.5): the values that make it, tied; else null */
function unspellableValues(beats: number): NoteValue[] | null {
  const one = beatsToType(beats)
  if (Math.abs(durationBeats(one.type, one.dot) - beats) < 1e-6) return null
  const cut = splitDuration(beats)
  return cut.length > 1 ? cut : null
}

function parseDurationSuffix(suffix: string): NoteValue & { tail?: NoteValue[] } {
  if (suffix === '') return { type: 'quarter', dot: false }
  if (suffix === '.') return { type: 'quarter', dot: true }
  if (/^-+$/.test(suffix)) {
    const n = suffix.length
    if (n === 1) return { type: 'half', dot: false }
    if (n === 2) return { type: 'half', dot: true }
    if (n === 3) return { type: 'whole', dot: false }
    // 4+ dashes: past a whole note. Five dashes (6 beats) are one dotted whole note, other
    // lengths a whole note and a tail of ties (longNoteValues)
    const [first, ...tail] = longNoteValues(n + 1)!
    return { ...first, tail }
  }
  if (suffix === '/') return { type: 'eighth', dot: false }
  if (suffix === './') return { type: 'eighth', dot: true }
  if (suffix === '//') return { type: '16th', dot: false }
  if (suffix === './/') return { type: '16th', dot: true }
  if (suffix === '///') return { type: '32nd', dot: false }
  if (suffix === './//') return { type: '32nd', dot: true }
  return { type: 'quarter', dot: false }
}

// Every written value up to a whole note
const EXACT_VALUES: NoteValue[] = (['32nd', '16th', 'eighth', 'quarter', 'half', 'whole'] as const)
  .flatMap(type => [{ type, dot: false }, { type, dot: true }])
  .filter(v => durationBeats(v.type, v.dot) <= 4)

/** The value that is exactly `b` beats; when none is, the nearest one */
function beatsToType(b: number): NoteValue {
  const exact = EXACT_VALUES.find(v => Math.abs(durationBeats(v.type, v.dot) - b) < 1e-6)
  if (exact) return { ...exact }
  if (b >= 3.75) return { type: 'whole', dot: false }
  if (b >= 2.75) return { type: 'half', dot: true }
  if (b >= 1.75) return { type: 'half', dot: false }
  if (b >= 1.25) return { type: 'quarter', dot: true }
  if (b >= 0.75) return { type: 'quarter', dot: false }
  if (b >= 0.6) return { type: 'eighth', dot: true }
  if (b >= 0.35) return { type: 'eighth', dot: false }
  if (b >= 0.2) return { type: '16th', dot: false }
  return { type: '32nd', dot: false }
}

function octaveFromMarks(marks: string | undefined): number {
  if (!marks) return 0
  return marks[0] === "'" ? marks.length : -marks.length
}

function parseGraceNoteText(s: string): GraceNote | null {
  const m = s.match(/^([#b])?([1-7])('+|,+)?$/)
  if (!m) return null
  return {
    accidental: (m[1] as '#' | 'b') || '',
    degree: parseInt(m[2]),
    octave: octaveFromMarks(m[3]),
  }
}

type TokenWithPos = { tok: string; start: number; end: number }

// A dash with a length (`-.`, `-/`, `-//` …): holds the note before it that long. `-~` is a quarter in a
// tuplet's place (`-~-` a half), which a plain `-` is not; a digit after the `~` makes it a tuplet mark
const HELD_LENGTH = '(?:\\.(?:/{1,3})?|/{1,3}|~(?!\\d)-{0,3})'
const HELD_DASH = new RegExp(`^-(${HELD_LENGTH})$`)

// `[N]` is capped: the renderer draws a block as N measures' worth of rests
const MAX_MULTI_REST = 999

// A completely blank line (spaces allowed): the next bar starts a new line
const BLANK_LINE_RE = /\n[^\S\n]*\n/

// What may follow a note: dashes | . | ./ .// .///  | / // ///. A suffix never starts with a
// digit, which is what lets `1234` and `1/2/` be cut into notes without backtracking.
const NOTE_SUFFIX = '(?:-+|\\.(?:/{1,3})?|/{1,3})?'
const NOTE_OCTAVE = "(?:'+|,+)"
const NOTE_SRC = `(?:[#b]?[0-7]${NOTE_OCTAVE}?(?::[#b]?[1-7]${NOTE_OCTAVE}?)*|[Xx])${NOTE_SUFFIX}`
const NOTE_AT = new RegExp(NOTE_SRC, 'y')
// A chunk holding a dash with a length, piece by piece: that dash, a run of plain dashes (up to the
// dash that carries the length), or a note whose own dashes stop there too
const HELD_PIECE = new RegExp(
  `-${HELD_LENGTH}|(?:-(?![./~]))+|${NOTE_SRC.replace(NOTE_SUFFIX, '(?:(?:-(?![./~]))+|\\.(?:/{1,3})?|/{1,3})?')}`, 'y')
const X_NOTE = new RegExp(`^[Xx](${NOTE_SUFFIX})$`)
const VOLTA_AT = /\{\d+\}/y
// A key change `1=D`: the header's key grammar (textHeader.ts), cut out of the body
const KEY_CHANGE_AT = new RegExp(KEY_CHANGE_SRC, 'y')
// A tempo change `♩=96` / `q=96`
const TEMPO_CHANGE_AT = new RegExp(TEMPO_CHANGE_SRC, 'y')
const TEMPO_CHANGE_TOK = new RegExp(`^${TEMPO_CHANGE_SRC}$`)

/**
 * A chunk that is ENTIRELY notes written without spaces (`1234`, `1/2/`, `#1b2'`), cut into
 * those notes with their offsets in the chunk. Null when any part of it is not a note: such
 * a chunk keeps its old reading (first note only, or ignored), so `6/8` stays a single 6.
 */
function splitGluedNotes(chunk: string, piece = NOTE_AT): { text: string; start: number; end: number }[] | null {
  const out: { text: string; start: number; end: number }[] = []
  let p = 0
  while (p < chunk.length) {
    piece.lastIndex = p
    const m = piece.exec(chunk)
    if (!m) return null
    out.push({ text: m[0], start: p, end: p + m[0].length })
    p += m[0].length
  }
  return out.length > 0 ? out : null
}

// Where the number after `~` (or `~N:`) ends. Digits followed by a space, ':' or the end are
// the whole number (`~10`); glued to what follows (`~31/`) only the first digit counts and
// the rest is notes.
function tupletNumberEnd(text: string, from: number): number {
  let j = from
  while (j < text.length && /\d/.test(text[j])) j++
  if (j === from) return from
  return j >= text.length || /[\s:]/.test(text[j]) ? j : from + 1
}

// The known direction tags (`&fine` …). Any other word after `&` is a dynamic.
const DIRECTION_OF_TAG: Record<string, string> = { fine: 'Fine', dc: 'D.C.', ds: 'D.S.', segno: 'Segno', coda: 'Coda', tocoda: 'To Coda' }
// An own key only: `&constructor` is a dynamic, not Object's constructor
const directionOfTag = (word: string): string | undefined =>
  Object.prototype.hasOwnProperty.call(DIRECTION_OF_TAG, word) ? DIRECTION_OF_TAG[word] : undefined
const DIRECTION_TAG_AT = /&([a-zA-Z]+)/y
// Where a closing barline's direction tags (`&tocoda&ds`, glued) end, or `from` when there are
// none. Only the known tags belong to the barline: in `:|&mf 1 2` the `&mf` is the next bar's dynamic.
function directionTagEnd(text: string, from: number): number {
  let end = from
  for (;;) {
    DIRECTION_TAG_AT.lastIndex = end
    const m = DIRECTION_TAG_AT.exec(text)
    if (!m || !directionOfTag(m[1])) return end
    end += m[0].length
  }
}
// The signs the music leaves from. Written after a `||` or a `:|` they are the bar before's;
// Segno and Coda, which it jumps to, are the next bar's
const END_DIRECTIONS = new Set(['D.S.', 'D.C.', 'Fine', 'To Coda'])
// The directions of a barline token's glued tags
const directionsOfTags = (tags: string): string[] => tags.split('&').map(directionOfTag).filter((d): d is string => !!d)

// Tags at the very end with no notes after them: the last barlines, the tags, then at most a plain
// barline. `|:` is not one of those barlines: it opens the bar the tag is in
const TRAILING_TAGS_RE = /(:\||\|\|?)([\s|]*)((?:&[a-z]+\s*)+)(\|\|?)?$/

/**
 * `| 1 2 | &fine` → `| 1 2 ||&fine`: at the end of a text such a tag belongs to the bar before,
 * but with more notes after it (a next OCR crop) to the bar after. Glued to the barline that ends
 * its bar it stays there, after a `[N]` block too; a dynamic beside it still waits for the next notes.
 */
export function keepTrailingTag(body: string): string {
  return body.replace(TRAILING_TAGS_RE, (all, bar: string, gap: string, tags: string, after = '') => {
    const words = tags.match(/&[a-z]+/g)!
    const isDirection = (w: string) => !!directionOfTag(w.slice(1))
    const directions = words.filter(isDirection)
    // `||&fine` / `:|&tocoda&ds` already is the barline form
    const glued = bar !== '|' && gap === '' ? directionsOfTags(tags.split(/\s/)[0]).length : 0
    if (directions.length === glued) return all
    const close = bar === ':|' ? ':|' : '||'
    return [close + directions.join(''), ...words.filter(w => !isDirection(w)), after].filter(Boolean).join(' ')
  })
}

// What may stand between a line's start and its `[N]`: `&xx`, hairpins, arcs, `{2}`, `1=D`, `@3/4`, `♩=96`, `~3`
const SIGN_TOK = /^(?:&|@|~\d|1\s*=|[♩qQ]\s*[=＝]|\{\d+\}$|[()<>!]$)/

/**
 * The tokens at which a `[N]` block opens a new bar by standing first on its text line, the signs
 * before it on that line not counted: the first of those signs, so they go with the block. A `)`
 * among them closes the notes of the line above first.
 */
function blockStarts(text: string, offset: number, tokens: TokenWithPos[]): Set<number> {
  const newLineAt = (i: number) => text.slice(tokens[i - 1].end - offset, tokens[i].start - offset).includes('\n')
  const starts = new Set<number>()
  tokens.forEach(({ tok }, i) => {
    if (!/^\[0*[1-9]\d*\]$/.test(tok)) return
    let j = i
    while (j > 0 && !newLineAt(j) && SIGN_TOK.test(tokens[j - 1].tok)) j--
    if (j === 0 || !newLineAt(j)) return
    while (tokens[j].tok === ')') j++
    starts.add(j)
  })
  return starts
}

function tokenize(text: string, offset: number = 0): TokenWithPos[] {
  const tokens: TokenWithPos[] = []
  const push = (tok: string, start: number, end: number) => tokens.push({ tok, start: start + offset, end: end + offset })
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (/\s/.test(ch)) { i++; continue }

    // Barlines
    if (ch === '|') {
      if (text[i + 1] === '|') {
        const j = directionTagEnd(text, i + 2)
        push(text.slice(i, j), i, j)
        i = j
      } else if (text[i + 1] === ':') {
        push('|:', i, i + 2)
        i += 2
      } else {
        push('|', i, i + 1)
        i++
      }
      continue
    }
    if (ch === ':' && text[i + 1] === '|') {
      // `:|&fine`: a repeat end that also carries a direction is one token
      const j = directionTagEnd(text, i + 2)
      push(text.slice(i, j), i, j)
      i = j
      continue
    }

    // Bracket [...]
    if (ch === '[') {
      const end = text.indexOf(']', i)
      if (end === -1) { i++; continue }
      push(text.slice(i, end + 1), i, end + 1)
      i = end + 1
      continue
    }

    // Volta {N} is a token of its own even when notes are glued to it: `{1}5 6 7 1`
    if (ch === '{') {
      VOLTA_AT.lastIndex = i
      const vm = VOLTA_AT.exec(text)
      if (vm) {
        push(vm[0], i, i + vm[0].length)
        i += vm[0].length
        continue
      }
    }

    // Key change 1=X is a token of its own even when notes are glued to it: `1=D1 2 3 4`
    if (ch === '1') {
      KEY_CHANGE_AT.lastIndex = i
      const km = KEY_CHANGE_AT.exec(text)
      if (km) {
        push(km[0], i, i + km[0].length)
        i += km[0].length
        continue
      }
    }

    // Tempo change ♩=N, spaces around the = allowed
    if (ch === '♩' || ch === 'q' || ch === 'Q') {
      TEMPO_CHANGE_AT.lastIndex = i
      const tm = TEMPO_CHANGE_AT.exec(text)
      if (tm) {
        push(tm[0], i, i + tm[0].length)
        i += tm[0].length
        continue
      }
    }

    // Tuplet ~N, and ~N:K for a group of K notes
    if (ch === '~') {
      let j = tupletNumberEnd(text, i + 1)
      if (j > i + 1) {
        if (text[j] === ':' && /\d/.test(text[j + 1] || '')) j = tupletNumberEnd(text, j + 1)
        push(text.slice(i, j), i, j)
        i = j
        continue
      }
    }

    // Slur parens / hairpins / hairpin end
    if (ch === '(' || ch === ')' || ch === '<' || ch === '>' || ch === '!') {
      push(ch, i, i + 1)
      i++
      continue
    }

    // Dynamic &xx
    if (ch === '&') {
      let j = i + 1
      while (j < text.length && /[a-zA-Z]/.test(text[j])) j++
      push(text.slice(i, j), i, j)
      i = j
      continue
    }

    // Note/extension token — read until whitespace or special char.
    // ':' stays inside the token only as a chord joiner (next char is #, b, or a degree),
    // so `5:3` is one token but `5 :| ` still tokenizes the repeat-end barline.
    let j = i
    while (j < text.length) {
      const c = text[j]
      if (/[\s|()<>!&\[\]]/.test(c)) break
      if (c === ':') {
        if (/[#b1-7]/.test(text[j + 1] || '')) { j++; continue }
        break
      }
      j++
    }
    if (j === i) { i++; continue }
    const chunk = text.slice(i, j)
    // A dash with a length glued on (`5-/`, `-/6/`) is read as if there were a space before and after it
    const pieces = /-(?:[./]|~(?!\d))/.test(chunk) ? splitGluedNotes(chunk, HELD_PIECE) : null
    if (pieces) for (const p of pieces) push(p.text, i + p.start, i + p.end)
    else push(chunk, i, j)
    i = j
  }
  return tokens
}

function emptyNote(deg: number, oct: number, acc: '#' | 'b' | '', type: NoteObject['type'], dot: boolean, isRest: boolean): NoteObject {
  return {
    degree: isRest ? 0 : deg,
    octave: isRest ? 0 : oct,
    type,
    dot,
    tie: false,
    rest: isRest,
    accidental: isRest ? '' : acc,
    slurStart: false,
    slurStop: false,
  }
}

function freshMeasure(): MeasureArray {
  const arr = [] as unknown as MeasureArray
  arr._repeatStart = false
  arr._repeatEnd = false
  arr._directions = []
  arr._dynamic = ''
  arr._wedge = null
  return arr
}

function wholeRestMeasure(): MeasureArray {
  const m = freshMeasure()
  m.push(emptyNote(0, 0, '', 'whole', false, true))
  return m
}

// What a closing barline token adds to the measure it ends
type Close = { repeat?: boolean; directions?: string[] }

function applyClose(m: MeasureArray, close?: Close) {
  if (close?.repeat) {
    m._repeatEnd = true
    delete m._doubleBar // the repeat sign stands where the double line would
  }
  if (close?.directions) m._directions = addDirections(m._directions, close.directions)
}

export function parseFromText(
  text: string,
  fallbackKeyStr = 'C',
  fallbackTimeStr = '4/4',
  fallbackTempoStr = '',
  fallbackTitleStr = '',
): Parsed {
  const lines = text.split('\n')

  let keyStr = fallbackKeyStr
  let timeStr = fallbackTimeStr
  let tempoStr = fallbackTempoStr
  let titleStr = fallbackTitleStr

  // Header lines = the first lines parseHeaderLine accepts (Title:/Key:/Time:/Tempo:, any
  // case, `1=G`, ♭B…), max 4; blank lines between them are skipped and not counted. It is
  // the reader OCR merging uses too, so a header-looking line is never read as notes.
  let headerEndIdx = 0
  let headerLines = 0
  for (let i = 0; i < lines.length && headerLines < 4; i++) {
    const fields = parseHeaderLine(lines[i])
    if (fields) {
      headerEndIdx = i + 1
      headerLines++
      if (fields.title) titleStr = fields.title
      if (fields.key) keyStr = fields.key
      if (fields.time) timeStr = fields.time
      if (fields.tempo) tempoStr = fields.tempo
    } else if (lines[i].trim() === '') {
      continue
    } else {
      break
    }
  }

  // Compute byte offset where body begins, so token positions are absolute in `text`
  const headerOffset = headerEndIdx > 0
    ? lines.slice(0, headerEndIdx).join('\n').length + 1
    : 0
  const bodyText = text.slice(headerOffset)
  const tokens = tokenize(bodyText, headerOffset)
  const startOfBlock = blockStarts(bodyText, headerOffset, tokens)

  const measures: Measure[] = []
  // Positions captured during parsing with `measureIdx` = ORIGINAL array index (will be
  // remapped to renderer's origIdx after parsing completes via computeOrigIdxMap).
  const positions: NotePosition[] = []
  let current: MeasureArray | null = null
  let lastNote: NoteObject | null = null
  // Last pitched note across measure boundaries — source for tie continuations
  // (flushMeasure resets lastNote, but a tie needs the previous measure's pitch)
  let lastRealNote: NoteObject | null = null
  let lastNotePos: { measureIdx: number; noteIdx: number } | null = null
  let activeWedge: 'cresc' | 'dim' | null = null
  // Open `(` arcs, outermost first. An arc runs from the first pitched note after its `(` to the last
  // before its `)`: a rest at an edge is not part of it (`( 0 5 5 )` is `0 ( 5 5 )`), a rest between
  // two notes is (`rests`: those waiting for a note after them). When it closes it is a tie (延音线)
  // if it enclosed exactly two notes of the same pitch, a slur otherwise (closeArc)
  type Arc = { start: NoteObject | null; digits: number; rests: number; last: NoteObject | null }
  const arcs: Arc[] = []
  // How many arcs start on a note: a tie takes back only its own arc's `slurStart`
  const startsOn = new Map<NoteObject, number>()
  // Tuplet marker ~N (or ~N:K): the following K notes (N when there is no :K; rests
  // included) get tuplet = N, and the first of them tupletLen = K when K isn't N
  let pendingTupletN = 0
  let pendingTupletRemaining = 0
  let pendingTupletLen = 0
  let pendingTupletFirst = false

  // A closing mark with no notes in front of it ends the measure BEFORE it: `1 2 3 4 | :|`
  // used to lose the repeat. When that is a `[N]` block the last rest is split off it to carry
  // the mark: `[4] :|` = a block of 3, then a rest that closes the repeat.
  const closeLast = (close: Close) => {
    const last = measures[measures.length - 1]
    if (!last) return
    if (Array.isArray(last)) { applyClose(last, close); return }
    const n = last._multiRest
    measures.pop()
    const at = measures.length
    if (n - 1 >= 2) measures.push({ _multiRest: n - 1 })
    else if (n - 1 === 1) measures.push(wholeRestMeasure())
    const tail = wholeRestMeasure()
    applyClose(tail, close)
    measures.push(tail)
    if (last._doubleBar && !close.repeat) tail._doubleBar = true
    if (last._lineBreak) (measures[at] as MeasureArray)._lineBreak = true
  }

  const flushMeasure = (close?: Close) => {
    // No bar before this barline to take its direction, or the one typed before it
    // (`&fine :|` / `||&segno` at the start): the open bar keeps it for the first notes
    const directions = addDirections(current?._directions, close?.directions)
    if (directions.length > 0 && measures.length === 0 && !current?.length) {
      current ??= freshMeasure()
      current._directions = directions
      close = undefined
    }
    // A direction tag on a bar with no notes, then a closing mark: both end the previous bar,
    // its directions first, then the barline's
    if (close && current && current.length === 0 && current._directions?.length) {
      close = { ...close, directions }
    }
    // `emptyOpenBar`: the bar under construction has no notes yet and this barline closes
    // nothing (no `:|` / direction). Any markings it carries (`|:`, `{1}`, `@3/4`, `&f`, `<`)
    // are meant for the notes that come next, so a plain barline only separates: it keeps the
    // bar instead of throwing the markings away (`|:` at a line end, `|` at the next line start)
    const emptyOpenBar = current && current.length === 0 && !close ? current : null
    if (current && current.length > 0) {
      applyClose(current, close)
      measures.push(current)
    } else if (close) {
      closeLast(close)
    }
    current = emptyOpenBar ?? freshMeasure()
    if (activeWedge) current._wedge = activeWedge
    lastNote = null
    lastNotePos = null
    // Tuplet groups don't cross barlines
    pendingTupletN = 0
    pendingTupletRemaining = 0
    pendingTupletLen = 0
    pendingTupletFirst = false
  }

  // A blank line waits for the next bar: the first note or [N] block after it starts a new line
  let pendingBreak = false
  const takeBreak = (first: Measure) => {
    if (pendingBreak) (first as MeasureArray)._lineBreak = true
    pendingBreak = false
  }

  // A tuplet slot and a pending `(` belong to the next note, however it is written
  const takeTupletSlot = (note: NoteObject) => {
    if (pendingTupletRemaining > 0) {
      note.tuplet = pendingTupletN
      if (pendingTupletFirst) {
        if (pendingTupletLen) note.tupletLen = pendingTupletLen
        pendingTupletFirst = false
      }
      pendingTupletRemaining--
    }
  }
  const startArcs = (note: NoteObject) => {
    for (const arc of arcs) {
      if (arc.start) continue
      arc.start = note
      note.slurStart = true
      startsOn.set(note, (startsOn.get(note) ?? 0) + 1)
    }
  }

  // `(1 1)` / `(5/ | 5/)`: an arc around exactly two adjacent notes of one pitch is a tie, the
  // mirror of the MusicXML rule that a tie only continues into the same pitch. "One pitch" is
  // `sameTiePitch`, the test the score's pairing uses too (degree, octave, accidental; the chord
  // notes when the second names any). Anything else, three notes included, is a slur.
  const isTiePair = (arc: Arc): boolean => {
    const a = arc.start
    const b = arc.last
    if (arc.digits !== 2 || !a || !b || a === b) return false
    if (a.rest || b.rest || a.degree === 0 || b.degree === 0 || a.tie || b.tie) return false
    return sameTiePitch(a, b)
  }

  const closeArc = () => {
    const top = arcs.length > 0 ? arcs[arcs.length - 1] : null
    if (top && top.start) {
      arcs.pop()
      if (isTiePair(top)) {
        // The second note continues the first with its own written length; the arc was no slur
        top.last!.tie = true
        // A tie draws and writes no marks: one written inside the arc (`( 5 | 5[>] )`) goes on
        // the held note, as one after the arc does, and of two marks of a kind the later wins
        const { articulation, graceNote } = top.last!
        if (articulation) top.start.articulation = articulation
        if (graceNote) top.start.graceNote = graceNote
        for (const o of top.last!.ornaments ?? []) top.start.ornaments = withOrnament(top.start.ornaments, o)
        delete top.last!.articulation
        delete top.last!.graceNote
        delete top.last!.ornaments
        const left = (startsOn.get(top.start) ?? 1) - 1
        startsOn.set(top.start, left)
        if (left <= 0) top.start.slurStart = false
        return
      }
    }
    // A slur ends on a pitched note, not on the rests before its `)`
    const end = top?.start && lastNote?.rest ? lastRealNote : lastNote
    if (end) end.slurStop = true
  }

  // The note and tie pieces `appendTail` made last. A dash after the last piece (`1---- -`,
  // `0 - - - - -`) lengthens the whole run, not just its tail, so six beats come out as one
  // dotted whole whichever way they are written
  let longRun: NoteObject[] = []
  // The rest of a note longer than a whole note, after its first value: a rest goes on as
  // rests, anything else as tie continuations of the same pitch (the playback scheduler
  // lengthens the sounding note, a chord's other voices included). A continuation may last
  // several beats (7 = whole + dotted half): the renderer draws it one `-` per beat and the
  // serializer writes one dash per beat, so the page and the text are the same as one-beat
  // pieces. The last piece becomes lastNote, so a `)` or a further dash lands on the end
  const appendTail = (from: NoteObject, tail: NoteValue[], start: number, end: number) => {
    longRun = [from]
    for (const v of tail) {
      const piece = emptyNote(from.degree, from.octave, from.accidental, v.type, v.dot, from.rest)
      piece.tie = !from.rest
      const measureIdx = measures.length
      const noteIdx = current!.length
      current!.push(piece)
      lastNote = piece
      if (!from.rest) lastRealNote = piece
      lastNotePos = { measureIdx, noteIdx }
      positions.push({ measureIdx, noteIdx, start, end })
      longRun.push(piece)
    }
  }

  // The continuations written as a dash with a length, and the plain ones copied from them, each with
  // the struck note it sounds. Their digits are that note's until every key is read (a `1=X` typed
  // later in the bar counts for them too). A plain `-` after one is its own beat: joined to it, the
  // sum would be cut up into other pieces, and again on every 应用
  const heldFrom = new Map<NoteObject, NoteObject>()
  // What a dash with a length holds: the last note or rest written, a `[N]` block's rests included
  const lastSounding = (): NoteObject | 'rest' | null => {
    const bar = current?.length ? current : measures[measures.length - 1]
    if (!bar) return null
    return Array.isArray(bar) ? bar[bar.length - 1] : 'rest'
  }
  // The struck note that `prev` (the last note) sounds; `prev` itself when a tie has nothing struck
  // before it
  const struckBefore = (prev: NoteObject): NoteObject => {
    for (let i = current?.length ? measures.length : measures.length - 1; i >= 0; i--) {
      const m = i < measures.length ? measures[i] : current!
      if (!Array.isArray(m)) break
      for (let j = m.length - 1; j >= 0; j--) {
        if (m[j].rest) return prev
        if (!m[j].tie) return m[j]
      }
    }
    return prev
  }

  // One note token: [#/b]?digit(octave)?(duration)?, a chord (':'-joined, duration at the
  // end: 5:3, 6:#4,:1-) or X (unpitched). Glued chunks are cut before they get here.
  const addNote = (tok: string, start: number, end: number) => {
    if (!current) current = freshMeasure()
    let acc: '#' | 'b' | '' = ''
    let deg = -1
    let oct = 0
    let suffix = ''
    let chordNotes: ChordNote[] | undefined
    const xm = tok.match(X_NOTE)

    if (xm) {
      deg = 0
      suffix = xm[1]
    } else if (tok.includes(':')) {
      const mainM = tok.split(':')[0].match(/^([#b])?([1-7])('+|,+)?$/)
      const parts = tok.split(':')
      if (mainM) {
        const cns: ChordNote[] = []
        let ok = true
        for (let pi = 1; pi < parts.length; pi++) {
          const isLast = pi === parts.length - 1
          const cm = parts[pi].match(/^([#b])?([1-7])('+|,+)?(.*)$/)
          if (!cm || (!isLast && cm[4])) { ok = false; break }
          cns.push({ accidental: (cm[1] as '#' | 'b') || '', degree: parseInt(cm[2]), octave: octaveFromMarks(cm[3]) })
          if (isLast) suffix = cm[4] || ''
        }
        if (ok) {
          acc = (mainM[1] as '#' | 'b') || ''
          deg = parseInt(mainM[2])
          oct = octaveFromMarks(mainM[3])
          chordNotes = cns
        }
      }
      if (deg === -1) return // malformed chord token → ignore
    } else {
      const noteMatch = tok.match(/^([#b])?([0-7])('+|,+)?(.*)$/)
      if (!noteMatch) return
      acc = (noteMatch[1] as '#' | 'b') || ''
      deg = parseInt(noteMatch[2])
      oct = octaveFromMarks(noteMatch[3])
      suffix = noteMatch[4] || ''
    }

    // X is degree 0 without being a rest: an unpitched hit
    const isRest = deg === 0 && !xm
    const { type, dot, tail } = parseDurationSuffix(suffix)

    const note = emptyNote(deg, oct, acc, type, dot, isRest)
    if (chordNotes && chordNotes.length > 0) note.chordNotes = chordNotes
    pushNote(note, start, end)
    if (tail) appendTail(note, tail, start, end)
  }

  // A written note (a dash with a length is one too): it takes a tuplet slot and counts under an arc
  const pushNote = (note: NoteObject, start: number, end: number) => {
    takeTupletSlot(note)
    if (!note.rest) startArcs(note)
    for (const arc of arcs) {
      if (!arc.start) continue
      if (note.rest) { arc.rests++; continue }
      arc.digits += arc.rests + 1
      arc.rests = 0
      arc.last = note
    }
    // measureIdx here is the ORIGINAL array index of current (which is what
    // measures.length will be when current gets flushed). Remapped to renderer's
    // origIdx in the post-processing step below.
    const measureIdx = measures.length
    const noteIdx = current!.length
    takeBreak(current!)
    current!.push(note)
    lastNote = note
    if (!note.rest) lastRealNote = note
    lastNotePos = { measureIdx, noteIdx }
    positions.push({ measureIdx, noteIdx, start, end })
  }

  // True when the token before this one was a `[N]` rest block
  let afterRest = false
  // True from a `||` or a `:|`, glued tags or not, over the `&` words that follow it: the signs the
  // music leaves from (END_DIRECTIONS) still go on the bar that barline closed. Anything else (a note,
  // a barline, `{2}`, `1=D` …) opens the next bar
  let afterEnd = false

  for (let ti = 0; ti < tokens.length; ti++) {
    const { tok, start, end } = tokens[ti]
    const prevWasRestBlock: boolean = afterRest
    afterRest = false
    const followsEnd: boolean = afterEnd
    afterEnd = false
    // A number in brackets that starts a text line (signs before it aside) is a [N] block, never a
    // grace note of the note on the line above (the bars were lost): it ends that bar as a barline would
    const startsBlock = startOfBlock.has(ti)
    // A blank line inside a bar (it has notes, and this is no barline) does nothing
    const insideBar = !!current?.length && !startsBlock && !/^:?\|/.test(tok)
    if (ti > 0 && !insideBar && BLANK_LINE_RE.test(text.slice(tokens[ti - 1].end, start))) pendingBreak = true

    if (tok === '|') {
      flushMeasure()
      continue
    }
    if (tok === '|:') {
      flushMeasure()
      if (current) current._repeatStart = true
      continue
    }
    if (tok === ':|' || tok.startsWith(':|&')) {
      flushMeasure({ repeat: true, directions: directionsOfTags(tok.slice(2)) })
      // With no bar before it there is nothing for a later sign to go back to
      afterEnd = measures.length > 0
      continue
    }
    if (tok === '||') {
      flushMeasure()
      const last = measures[measures.length - 1]
      if (last && !(Array.isArray(last) && last._repeatEnd)) last._doubleBar = true
      afterEnd = !!last
      continue
    }
    if (tok.startsWith('||&')) {
      flushMeasure({ directions: directionsOfTags(tok.slice(2)) })
      afterEnd = measures.length > 0
      continue
    }

    if (startsBlock && lastNote) flushMeasure()

    // Bracket modifier (articulation/ornament/grace note) — must be checked BEFORE multi-rest,
    // because [2] [3] etc. would otherwise collide with multi-rest's [N] regex.
    // A bracket attached to a previous note (lastNote set) is always a modifier.
    if (tok.startsWith('[') && tok.endsWith(']') && lastNote) {
      // After a dash that is a tie of its own (`~3 1/ 2/ 3/ -[>]`, `1----[>]`, `1--- | -[>]`)
      // it belongs to the note being held, in this bar or an earlier one: a tie draws no marks,
      // and the text would lose it on 应用. A rest or a [N] block (null) holds nothing
      let marked: NoteObject = lastNote
      if (marked.tie) {
        const notes = [...measures, current!].flatMap(m => (Array.isArray(m) ? m : [null]))
        let i = notes.length - 1
        while (i >= 0 && notes[i]?.tie) i--
        const held = notes[i]
        if (held && !held.rest) marked = held
      }
      const inner = tok.slice(1, -1)
      const ornament = ornamentOfText(inner)
      if (SYM_TO_ARTIC[inner]) {
        marked.articulation = SYM_TO_ARTIC[inner]
      } else if (ornament) {
        // One the note can't take (`0[tr]`) is dropped
        const kept = allowedOrnaments({ ...marked, ornaments: withOrnament(marked.ornaments, ornament) })
        if (kept) marked.ornaments = kept
      } else {
        const g = parseGraceNoteText(inner)
        if (g) marked.graceNote = g
      }
      // Extend last note's position range to include this bracket modifier
      if (lastNotePos) {
        const lastPos = positions[positions.length - 1]
        if (lastPos && lastPos.measureIdx === lastNotePos.measureIdx && lastPos.noteIdx === lastNotePos.noteIdx) {
          lastPos.end = end
        }
      }
      continue
    }

    // Multi-rest [N] — only at measure start (no lastNote)
    const mrm = tok.match(/^\[(\d+)\]$/)
    if (mrm) {
      // `[0]` would be a block the renderer can't draw
      const n = Math.min(parseInt(mrm[1]), MAX_MULTI_REST)
      if (n === 0) continue
      // The measure being built is empty here and may already carry markings (`|: [4]`,
      // `@3/4 [4]`, `&f [4]`, `{1} [2]`, `< [4]`). They go on real rest measures: a repeat
      // start, meter or dynamic on the first rest, the rest of the block after it; a volta
      // or an active hairpin on EVERY rest, because both are per measure.
      let head: MeasureArray | null = null
      if (current && current.length > 0) measures.push(current)
      else head = current
      const blockAt = measures.length
      const spansEvery = !!head && (head._volta !== undefined || !!head._wedge)
      const marksFirst = !!head && (head._repeatStart || !!head._timeSig || !!head._directions?.length || !!head._dynamic || !!head._key || !!head._tempo)
      if (head && (spansEvery || marksFirst)) {
        const first = wholeRestMeasure()
        if (head._repeatStart) first._repeatStart = true
        if (head._timeSig) first._timeSig = head._timeSig
        if (head._directions?.length) first._directions = head._directions
        if (head._dynamic) first._dynamic = head._dynamic
        if (head._key) first._key = head._key
        if (head._tempo) first._tempo = head._tempo
        if (head._volta !== undefined) first._volta = head._volta
        if (head._wedge) first._wedge = head._wedge
        measures.push(first)
        if (spansEvery) {
          for (let k = 1; k < n; k++) {
            const rest = wholeRestMeasure()
            if (head._volta !== undefined) rest._volta = head._volta
            if (head._wedge) rest._wedge = head._wedge
            measures.push(rest)
          }
        } else if (n - 1 >= 2) {
          measures.push({ _multiRest: n - 1 })
        } else if (n - 1 === 1) {
          measures.push(wholeRestMeasure())
        }
      } else {
        measures.push({ _multiRest: n })
      }
      takeBreak(measures[blockAt])
      current = freshMeasure()
      lastNote = null
      afterRest = true
      continue
    }

    // Bracket token with no preceding note (and not a multi-rest digit) → orphan, ignore
    if (tok.startsWith('[') && tok.endsWith(']')) continue

    if (tok === '(') {
      arcs.push({ start: null, digits: 0, rests: 0, last: null })
      continue
    }
    if (tok === ')') {
      closeArc()
      continue
    }

    // A marking before the first note of the text still belongs to the first bar, so the
    // bar exists as soon as one is written (`&f [4]`, `< [4]` at the start)
    if (tok === '<') {
      activeWedge = 'cresc'
      if (!current) current = freshMeasure()
      current._wedge = 'cresc'
      continue
    }
    if (tok === '>') {
      activeWedge = 'dim'
      if (!current) current = freshMeasure()
      current._wedge = 'dim'
      continue
    }
    if (tok === '!') {
      activeWedge = null
      // If '!' appears at measure start (before any notes), clear current wedge — boundary transition
      if (current && current.length === 0) current._wedge = null
      continue
    }

    // v3: volta {N}
    const voltaM = tok.match(/^\{(\d+)\}$/)
    if (voltaM) {
      if (!current) current = freshMeasure()
      current._volta = parseInt(voltaM[1])
      continue
    }

    // Key change 1=X: from this measure on (a bar with no notes yet takes it, like the markings above)
    if (KEY_CHANGE_TOK.test(tok)) {
      const k = readKey(tok)
      if (k) {
        if (!current) current = freshMeasure()
        current._key = k
      }
      continue
    }

    // Tempo change ♩=N: from this measure on, like the key change
    if (TEMPO_CHANGE_TOK.test(tok)) {
      const bpm = readTempoChange(tok)
      if (bpm) {
        if (!current) current = freshMeasure()
        current._tempo = bpm
      }
      continue
    }

    // v3: temp time signature @N/M (applies from this measure on)
    const timeSigM = tok.match(/^@(\d+\/\d+)$/)
    if (timeSigM) {
      if (!current) current = freshMeasure()
      current._timeSig = timeSigM[1]
      continue
    }

    // v3: tuplet marker ~N, or ~N:K for a group of K notes (quarter + eighth triplet = ~3:2)
    const tupletM = tok.match(/^~(\d+)(?::(\d+))?$/)
    if (tupletM) {
      pendingTupletN = parseInt(tupletM[1])
      const k = tupletM[2] ? parseInt(tupletM[2]) : pendingTupletN
      pendingTupletRemaining = pendingTupletN < 1 ? 0 : k >= 1 ? k : pendingTupletN
      pendingTupletLen = pendingTupletRemaining !== pendingTupletN ? pendingTupletRemaining : 0
      pendingTupletFirst = true
      continue
    }

    if (tok.startsWith('&')) {
      afterEnd = followsEnd
      // A direction tag is read wherever it stands in a bar. Directly after a `[N]` block it
      // closes the block's last bar, as `[4] ||&ds` does
      const direction = directionOfTag(tok.slice(1))
      if (direction) {
        if (prevWasRestBlock || (followsEnd && END_DIRECTIONS.has(direction))) {
          closeLast({ directions: [direction] })
          afterRest = prevWasRestBlock
        } else {
          if (!current) current = freshMeasure()
          current._directions = addDirections(current._directions, [direction])
        }
        continue
      }
      if (!current) current = freshMeasure()
      current._dynamic = tok.slice(1)
      continue
    }

    if (!current) current = freshMeasure()

    // `-.`, `-/` …: a note of its own length that carries the one before on, in this bar or an
    // earlier one. After a rest it is more rest; with nothing before it, nothing
    const heldDash = HELD_DASH.exec(tok)
    if (heldDash) {
      const prev = lastSounding()
      if (!prev) continue
      const { type, dot } = parseDurationSuffix(heldDash[1].replace('~', ''))
      const rest = prev === 'rest' || prev.rest
      const note = emptyNote(0, 0, '', type, dot, rest)
      if (prev !== 'rest' && !rest) {
        const struck = struckBefore(prev)
        note.degree = struck.degree
        note.octave = struck.octave
        note.accidental = struck.accidental
        if (struck.chordNotes) note.chordNotes = struck.chordNotes.map(cn => ({ ...cn }))
        note.tie = true
        heldFrom.set(note, struck)
      }
      pushNote(note, start, end)
      continue
    }

    // Extension token (standalone dashes). One beat per dash joins the note or rest before it,
    // unless that note cannot hold them: it belongs to a tuplet group that is already full (the
    // tuplet factor would shrink the dash's beat too), or no note values spell the joined length
    // (a dotted 32nd plus a beat). Then the dashes are a piece of their own, without a tuplet
    if (/^-+$/.test(tok)) {
      if (lastNote && !heldFrom.has(lastNote)) {
        // A `~N` already written for the next group (`3/ ~3 -`) means the one before it is over
        const fullTuplet = (n: NoteObject) => !!n.tuplet && (pendingTupletRemaining === 0 || pendingTupletFirst)
        const headIdx = current.indexOf(longRun[0])
        // The dash lands after the pieces of a long note: they are taken back into one note and
        // the longer total is cut up again. Not into a full tuplet group: its tail is outside it
        const inRun = longRun.length > 1 && longRun[longRun.length - 1] === lastNote && headIdx >= 0
          && current.length === headIdx + longRun.length && !fullTuplet(longRun[0])
        const held = (inRun ? longRun : [lastNote]).reduce((sum, n) => sum + durationBeats(n.type, n.dot), 0)
        const newBeats = held + tok.length
        // A dotted quarter plus a dash is 2.5 beats, which no one value spells: a half note and
        // an eighth tied on, not a half note that lost the eighth
        const values = longNoteValues(newBeats) ?? unspellableValues(newBeats) ?? [beatsToType(newBeats)]
        const spelled = values.reduce((sum, v) => sum + durationBeats(v.type, v.dot), 0)
        if (!fullTuplet(lastNote) && Math.abs(spelled - newBeats) < 1e-6) {
          if (inRun) {
            // A breath written after the rest's last piece (`0----[v] -`) goes with the rest
            for (const o of longRun.slice(1).flatMap(n => n.ornaments ?? [])) longRun[0].ornaments = withOrnament(longRun[0].ornaments, o)
            current.length = headIdx + 1
            positions.length -= longRun.length - 1
            lastNote = longRun[0]
            lastNotePos = { measureIdx: measures.length, noteIdx: headIdx }
          }
          const from: NoteObject = lastNote
          from.type = values[0].type
          from.dot = values[0].dot
          // Extend last note's text range to include this extension
          if (lastNotePos) {
            const lastPos = positions[positions.length - 1]
            if (lastPos && lastPos.measureIdx === lastNotePos.measureIdx && lastPos.noteIdx === lastNotePos.noteIdx) {
              lastPos.end = end
            }
          }
          if (values.length > 1) appendTail(from, values.slice(1), start, end)
          continue
        }
      }

      // The dashes are a note of their own, one beat per dash: at a measure start the tie
      // continuation of the previous measure's last pitched note; after a note that cannot
      // hold them, its continuation (after a rest, more rest)
      const src = lastNote ?? lastRealNote
      const rest = !!lastNote?.rest
      const long = longNoteValues(tok.length)
      const { type, dot } = long ? long[0] : beatsToType(tok.length)
      const note = emptyNote(rest ? 0 : src?.degree ?? 1, src?.octave ?? 0, src?.accidental ?? '', type, dot, rest)
      note.tie = !rest
      const struck = src && heldFrom.get(src)
      if (struck && !rest) heldFrom.set(note, struck)
      // At a measure start it is a note like any other: it fills a tuplet slot
      if (!lastNote) takeTupletSlot(note)
      if (!rest) startArcs(note)
      const measureIdx = measures.length
      const noteIdx = current.length
      takeBreak(current)
      current.push(note)
      lastNote = note
      if (!rest) lastRealNote = note
      lastNotePos = { measureIdx, noteIdx }
      positions.push({ measureIdx, noteIdx, start, end })
      if (long && long.length > 1) appendTail(note, long.slice(1), start, end)
      continue
    }

    // A note, or several written without spaces (`1234`, `1/2/`), each with its own text range
    const pieces = splitGluedNotes(tok)
    if (pieces && pieces.length > 1) {
      for (const piece of pieces) addNote(piece.text, start + piece.start, start + piece.end)
    } else {
      addNote(tok, start, end)
    }
  }

  if (current && current.length > 0) measures.push(current)
  // A direction tag typed after the last note's barline belongs to the last bar
  else if (current?._directions?.length) closeLast({ directions: current._directions })

  // The first bar starts the first line anyway, and the last ends with the final barline
  if (measures[0]) delete (measures[0] as MeasureArray)._lineBreak
  if (measures.length) delete (measures[measures.length - 1] as MeasureArray)._doubleBar

  // Key changes: `_key` means "the key changes HERE" (CLAUDE.md), so a `1=X` on the first
  // measure is the opening key (the header's job), and one repeating the key already in
  // force is no change at all: no label, same degrees, same sound.
  let runKey = keyStr
  measures.forEach((m, i) => {
    if (!Array.isArray(m) || !m._key) return
    if (i === 0) { keyStr = m._key; runKey = keyStr; delete m._key }
    else if (m._key === runKey) delete m._key
    else runKey = m._key
  })

  // Tempo changes, by the same rule
  let runTempo = Number(tempoStr) || undefined
  measures.forEach((m, i) => {
    if (!Array.isArray(m) || !m._tempo) return
    if (i === 0) { runTempo = m._tempo; tempoStr = String(runTempo); delete m._tempo }
    else if (m._tempo === runTempo) delete m._tempo
    else runTempo = m._tempo
  })

  // Held notes are written in the key of their own bar: the same pitch, other digits after a `1=X`
  if (heldFrom.size > 0) {
    const keyOf = new Map<NoteObject, string>()
    let key = keyStr
    for (const m of measures) {
      if (!Array.isArray(m)) continue
      key = m._key ?? key
      for (const n of m) keyOf.set(n, key)
    }
    for (const [note, struck] of heldFrom) {
      const { degree, octave, accidental, chordNotes } = pitchInKey(struck, keyOf.get(struck)!, keyOf.get(note)!)
      Object.assign(note, { degree, octave, accidental })
      if (note.chordNotes && chordNotes) note.chordNotes = chordNotes.map(cn => ({ ...cn }))
    }
  }

  // 弱起: a first measure shorter than its bar. Route B has no syntax for it, so it is read
  // off the lengths. A whole rest, a [N] block and a lone measure are not a pickup.
  const firstMeasure = measures[0]
  if (measures.length > 1 && Array.isArray(firstMeasure) && !isWholeRestMeasure(firstMeasure)) {
    let length = 0
    for (const n of firstMeasure) length += durationBeats(n.type, n.dot) * tupletFactor(n.tuplet)
    // Tolerance: tuplet sums are inexact (a full triplet bar can add up to 3.9999999999999996)
    if (length > 1e-9 && length < barBeatsOf(firstMeasure._timeSig ?? timeStr) - 1e-9) firstMeasure._pickup = true
  }

  // Remap position.measureIdx from "array index" to "renderer origIdx" (data-m on SVG).
  // For notes in whole-rest measures (no per-note data-m, but their <g> wrapper has
  // data-rest-m), set measureIdx = -1 AND record restMeasureIdx = array index so the
  // cursor-sync logic can highlight the rest group instead of the previous note.
  const origIdxMap = computeOrigIdxMap(measures)
  const remappedPositions: NotePosition[] = positions.map(p => {
    const o = origIdxMap.get(p.measureIdx)
    if (o !== undefined) return { ...p, measureIdx: o }
    // No origIdx → this note is inside a whole-rest measure (or some other unhighlightable spot).
    // Check if the original measure is a whole-rest; if so attach restMeasureIdx.
    // restMeasureIdx is the renderer's data-rest-m: the array index of the rest's
    // group — for a rest inside a collapsed run, the run's first measure
    const arrayIdx = p.measureIdx
    const m = measures[arrayIdx]
    return isWholeRestMeasure(m)
      ? { ...p, measureIdx: -1, restMeasureIdx: isCollapsibleRest(m) ? restRunStart(measures, arrayIdx) : arrayIdx }
      : { ...p, measureIdx: -1 }
  })

  return { measures, keyStr, timeStr, tempoStr, titleStr, positions: remappedPositions }
}
