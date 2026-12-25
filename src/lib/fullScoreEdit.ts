// Click-to-edit in the full score: from a note on the page back to the part it belongs to.
// Pure: no store, no DOM.

import { editedNote, leavesRest, measureIdxFromOrigIdx, restBeats, withNoteEdited } from './editor'
import { levelBars } from './fullScore'
import type { FullPart, FullRow, FullScore } from './fullScore'
import { pitchInKey } from './parser'
import { blockLengthOf, isWholeRestMeasure } from './renderer'
import type { ParsedPart } from './scoreFile'
import type { Measure, MeasureArray, NoteObject } from '../types/score'

/**
 * A note as the drawing names it: the part (`data-p`), `data-m` and `data-n`. With `rest` it is a beat of
 * a whole-bar rest: `m` is the bar (`data-rest-m`), `n` the beat (`data-b`)
 */
export interface FullNoteAt { p: number; m: number; n: number; rest?: boolean }

interface Found {
  part: ParsedPart
  /** The part's measures with the note in them: a silent bar is written out as its beats */
  measures: Measure[]
  measureIdx: number
  note: NoteObject
  /** The note as the page shows it, transposed or not */
  shownNote: NoteObject
  /** The keys the digits are in, there and on the page */
  key: string
  shownKey: string
}

const samePitch = (a: NoteObject, b: NoteObject) => a.degree === b.degree && a.octave === b.octave && a.accidental === b.accidental

function keyAt(row: FullRow, bar: number): string {
  let key = row.keyStr
  for (const m of row.measures.slice(0, bar + 1)) if (Array.isArray(m)) key = (m as MeasureArray)._key ?? key
  return key
}

/** Which of `measures` holds bar `bar`, and which bar of it (a block has several); null past the end */
function measureOfBar(measures: Measure[], bar: number): { idx: number; inside: number } | null {
  let at = 0
  for (let idx = 0; idx < measures.length; idx++) {
    const length = Array.isArray(measures[idx]) ? 1 : blockLengthOf(measures[idx])
    if (bar < at + length) return bar < at ? null : { idx, inside: bar - at }
    at += length
  }
  return null
}

const wholeRest = (): MeasureArray =>
  [{ degree: 0, octave: 0, type: 'whole', dot: false, tie: false, rest: true, accidental: '', slurStart: false, slurStop: false }] as unknown as MeasureArray

/** A silent bar (of a block, too) with `notes` in it. Its marks stay where they were */
function withBarWritten(measures: Measure[], { idx, inside }: { idx: number; inside: number }, notes: NoteObject[]): { measures: Measure[]; measureIdx: number } {
  const old = measures[idx]
  const written = notes.map((n) => ({ ...n })) as MeasureArray
  if (Array.isArray(old)) {
    Object.assign(written, Object.fromEntries(Object.entries(old).filter(([k]) => k.startsWith('_'))))
    return { measures: measures.map((m, i) => (i === idx ? written : m)), measureIdx: idx }
  }
  // The octave of a transposing part, as in the bars before it in that key
  for (let i = idx - 1; i >= 0; i--) {
    const m = measures[i] as MeasureArray
    if (!Array.isArray(m)) continue
    if (m._octaveShift !== undefined) written._octaveShift = m._octaveShift
    break
  }
  const rests = (n: number): Measure[] => (n === 0 ? [] : n === 1 ? [wholeRest()] : [{ _multiRest: n } as Measure])
  const before = rests(inside)
  const pieces = [...before, written, ...rests(blockLengthOf(old) - inside - 1)]
  const marks = old as { _lineBreak?: true; _doubleBar?: true }
  if (marks._lineBreak) (pieces[0] as MeasureArray)._lineBreak = true
  if (marks._doubleBar) (pieces[pieces.length - 1] as MeasureArray)._doubleBar = true
  return { measures: [...measures.slice(0, idx), ...pieces, ...measures.slice(idx + 1)], measureIdx: idx + before.length }
}

function find(parts: FullPart[], base: FullScore, shown: FullScore, { p, m, n, rest }: FullNoteAt): Found | null {
  const part = parts.find((x) => x.index === p)?.part
  const row = base.rows.find((r) => r.index === p)
  const shownRow = shown.rows.find((r) => r.index === p)
  if (!part || !row || !shownRow) return null
  const bar = rest ? m : measureIdxFromOrigIdx(shownRow.measures, m)
  const keys = { key: keyAt(row, bar), shownKey: keyAt(shownRow, bar) }
  const shownBar = rest ? restBeats(shownRow.measures, bar, shown.timeStr) : (shownRow.measures[bar] as MeasureArray | undefined)
  const shownNote = shownBar?.[n]
  if (!shownBar || !shownNote) return null

  // The bars the score put in are not in the part's own measures: a pickup it waits through, the end
  // after its last bar. They are taken over when one of them is written in
  const levelled = levelBars(parts).find((x) => x.index === p)!.part.measures as Measure[]
  const waits = levelled[0] !== part.measures[0] ? 1 : 0
  const own = bar < waits ? null : measureOfBar(part.measures, bar - waits)
  const measures: Measure[] = own ? part.measures : levelled
  const place = own ?? measureOfBar(levelled, bar)
  if (!place) return null

  const there = measures[place.idx]
  if (Array.isArray(there) && !isWholeRestMeasure(there)) {
    const note = there[n]
    const rowNote = (row.measures[bar] as MeasureArray)[n]
    // Never another note than the one on the page
    if (rest || !note || !samePitch(note, rowNote) || note.rest !== rowNote.rest || note.type !== rowNote.type || note.dot !== rowNote.dot) return null
    return { part, measures, measureIdx: place.idx, note, shownNote, ...keys }
  }
  if (shownBar.some((x) => !x.rest)) return null
  const opened = withBarWritten(measures, place, shownBar)
  if (bar === 0 && (row.measures[0] as MeasureArray)._pickup) (opened.measures[0] as MeasureArray)._pickup = true
  return { part, ...opened, note: shownNote, shownNote, ...keys }
}

/** The note to open the card with, as the page shows it; null when nothing there can be edited */
export function fullScoreNote(parts: FullPart[], base: FullScore, shown: FullScore, at: FullNoteAt): NoteObject | null {
  return find(parts, base, shown, at)?.shownNote ?? null
}

/**
 * The part with that note changed. `updated` is in the key on the page; the part stays in its own.
 * `base` is the score of `parts`, `shown` the same score as transposed on the page.
 */
export function editFullScoreNote(
  parts: FullPart[], base: FullScore, shown: FullScore, at: FullNoteAt, updated: Partial<NoteObject>,
): ParsedPart | null {
  const found = find(parts, base, shown, at)
  if (!found) return null
  const { part, measures, measureIdx, note, shownNote, key, shownKey } = found
  // A silent bar stays one whole-bar rest until something is written in it
  if (!part.measures.includes(measures[measureIdx] as MeasureArray) && leavesRest(shownNote, updated)) return part
  const wanted = editedNote(shownNote, updated)
  // A pitch nobody touched keeps the part's own spelling
  const { degree, octave, accidental } = samePitch(wanted, shownNote) && wanted.rest === shownNote.rest
    ? note
    : pitchInKey(wanted, shownKey, key)
  const edited = withNoteEdited(measures, measureIdx, at.n, { ...updated, degree, octave, accidental }, part.keyStr)
  return { ...part, measures: edited as MeasureArray[] }
}
