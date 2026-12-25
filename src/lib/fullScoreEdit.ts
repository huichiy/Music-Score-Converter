// Click-to-edit in the full score: from a note on the page back to the part it belongs to.
// Pure: no store, no DOM.

import { editedNote, measureIdxFromOrigIdx, withNoteEdited } from './editor'
import { levelBars } from './fullScore'
import type { FullPart, FullRow, FullScore } from './fullScore'
import { pitchInKey } from './parser'
import { blockLengthOf } from './renderer'
import type { ParsedPart } from './scoreFile'
import type { Measure, MeasureArray, NoteObject } from '../types/score'

/** A note as the drawing names it: the part (`data-p`), `data-m` and `data-n` */
export interface FullNoteAt { p: number; m: number; n: number }

interface Found {
  part: ParsedPart
  /** Index into `part.measures` */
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

/** Which of the part's measures is bar `bar` of the score; -1 for a block of rests or a bar the part has not got */
function measureOfBar(parts: FullPart[], p: number, part: ParsedPart, bar: number): number {
  const levelled = levelBars(parts).find((x) => x.index === p)
  // A part that enters after the pickup was given a silent one in front
  let at = levelled && levelled.part.measures[0] !== part.measures[0] ? 1 : 0
  const measures = part.measures as Measure[]
  for (let i = 0; i < measures.length; i++) {
    if (Array.isArray(measures[i]) && at === bar) return i
    at += Array.isArray(measures[i]) ? 1 : blockLengthOf(measures[i])
    if (at > bar) return -1
  }
  return -1
}

function find(parts: FullPart[], base: FullScore, shown: FullScore, { p, m, n }: FullNoteAt): Found | null {
  const part = parts.find((x) => x.index === p)?.part
  const row = base.rows.find((r) => r.index === p)
  const shownRow = shown.rows.find((r) => r.index === p)
  if (!part || !row || !shownRow) return null
  const bar = measureIdxFromOrigIdx(shownRow.measures, m)
  const shownNote = (shownRow.measures[bar] as MeasureArray | undefined)?.[n]
  const rowNote = (row.measures[bar] as MeasureArray | undefined)?.[n]
  const measureIdx = measureOfBar(parts, p, part, bar)
  const note = (part.measures[measureIdx] as MeasureArray | undefined)?.[n]
  if (!shownNote || !rowNote || !note) return null
  // A bar of rest is written to the length of the other rows: those rests are not the part's own
  if (!samePitch(note, rowNote) || note.rest !== rowNote.rest || note.type !== rowNote.type || note.dot !== rowNote.dot) return null
  return { part, measureIdx, note, shownNote, key: keyAt(row, bar), shownKey: keyAt(shownRow, bar) }
}

/** The note to open the card with, as the page shows it; null when it is not one of the part's own */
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
  const { part, measureIdx, note, shownNote, key, shownKey } = found
  const wanted = editedNote(shownNote, updated)
  // A pitch nobody touched keeps the part's own spelling
  const { degree, octave, accidental } = samePitch(wanted, shownNote) && wanted.rest === shownNote.rest
    ? note
    : pitchInKey(wanted, shownKey, key)
  const measures = withNoteEdited(part.measures, measureIdx, at.n, { ...updated, degree, octave, accidental }, part.keyStr)
  return { ...part, measures: measures as MeasureArray[] }
}
