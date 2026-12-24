// Pure playback scheduling — no DOM, no audio, no Tone.js.
// Unit-tested in scripts/test-roundtrip.ts and scripts/test-playback-fixes.ts.
//
// Two stages:
//   expandRepeats()       score order → linear performance order (repeats, voltas, D.C./D.S./Fine)
//   buildPlaybackEvents() linear order → timed note events (times in BEATS)
//
// Times are in beats (quarter note = 1) so tempo lives entirely in the player:
// the speed slider just changes Transport.bpm, no re-deriving of music. Tempo changes
// inside the piece are a list beside the events (`buildTempoMap`).

import type { Measure, MeasureArray, MultiRestBlock, NoteObject, Ornament } from '@/types/score'
import type { FullScore } from './fullScore'
import { isUnpitched } from '../types/score'
import { noteToMidi } from './parser'
import { noteBeats } from './duration'
import { computeOrigIdxMap } from './editor'
import { classifyDirection } from './directions'
import { barBeatsOf } from './meter'
import { isWholeRestMeasure } from './renderer'

/** One measure occurrence in performance order; `measureIdx` indexes the ORIGINAL array. */
export interface ExpandedEntry { measureIdx: number }

/** Most passes a repeat section gets, whatever ending number a file writes. */
const MAX_PASSES = 8

/**
 * Unroll `|:` / `:|` repeats, `{N}` voltas and a D.C. / D.S. jump into
 * performance order.
 *
 * A repeat section is played as many times as the highest ending number in the
 * bracket that closes it (at least twice, at most MAX_PASSES). On pass k the
 * measures of ending `{k}` play (and those with no volta), so `{1} {2} {3}` plays
 * three passes, each with its own ending. A pass with no ending of its own plays
 * the bracket's nearest lower one: an import reads a shared ending "1, 2" as
 * `{1}`, so `{1} {3}` plays `{1}`, `{1}`, `{3}`. A `:|` sends a pass back; so does
 * the end of pass k's ending (k >= 2) when the bracket has a later ending,
 * because Route B writes `:|` on the `{1}` bar only. An ending past the first with no
 * `{1}` before it in its section is a plain bar, played whenever it is reached.
 *
 * A `:|` with no `|:` of its own repeats from the end of the previous repeated
 * section (from the start of the score when there was none), which is standard
 * notation behavior: `A :| B :|` plays A A B B.
 *
 * D.C. / D.S. is the standard single jump: at the end of a measure whose
 * `_directions` hold "D.C." the performance goes back to measure 0; "D.S." goes
 * back to the nearest "Segno" (to measure 0 when there is none). Afterwards
 * repeats are NOT taken again, only the last ending of each volta bracket
 * (a `{3}` when there is one) plays, and a "Fine" measure ends the piece (Fine
 * is ignored on the way down).
 * Only one jump happens per performance.
 *
 * To Coda: only after that jump, at the end of a "To Coda" measure the performance
 * continues at the first "Coda" measure after it (nothing to jump to: it plays on).
 * Before the jump To Coda is ignored. One Coda jump per performance: a To Coda met
 * after it (one inside the Coda) is ignored.
 */
export function expandRepeats(measures: Measure[]): ExpandedEntry[] {
  const out: ExpandedEntry[] = []

  const arrOf = (idx: number): MeasureArray | null => {
    const m = measures[idx]
    return Array.isArray(m) ? (m as MeasureArray) : null
  }
  // A `{2}` (or higher) with no `{1}` before it in its section is no ending: the bar is simply
  // played. A section ends at the next `|:`, or at the first bar without a volta after a `:|`
  const plain = new Set<number>()
  let firstEnding = false
  let sentBack = false
  for (let k = 0; k < measures.length; k++) {
    const arr = arrOf(k)
    const n = arr?._volta
    if (arr?._repeatStart || (sentBack && n === undefined)) firstEnding = sentBack = false
    if (n === 1) firstEnding = true
    else if (n !== undefined && n > 1 && !firstEnding) plain.add(k)
    if (arr?._repeatEnd) sentBack = true
  }
  const voltaOf = (idx: number): number | undefined => (plain.has(idx) ? undefined : arrOf(idx)?._volta)

  // The last ending of each volta bracket (a run of consecutive volta measures;
  // a lower number starts the next bracket). After D.C. / D.S. only that one plays.
  const lastVolta: (number | undefined)[] = []
  const bracketEndings: number[][] = []   // each bracket measure → its bracket's ending numbers, ascending
  for (let s = 0; s < measures.length; ) {
    const first = voltaOf(s)
    if (first === undefined) { s++; continue }
    let e = s
    let last = first
    const endings = [first]
    while (e + 1 < measures.length) {
      const v = voltaOf(e + 1)
      if (v === undefined || v < last) break
      e++
      if (v > last) endings.push(v)
      last = v
    }
    for (let k = s; k <= e; k++) { lastVolta[k] = last; bracketEndings[k] = endings }
    s = e + 1
  }

  // Passes through the repeat section that a measure of a bracket closes: the
  // bracket's highest ending number, never fewer than two (nor more than MAX_PASSES).
  const passesAt = (idx: number): number => Math.min(MAX_PASSES, Math.max(2, lastVolta[idx] ?? 0))

  // Runaway guard: a bar is played at most once a pass, in as many passes as the score's
  // longest bracket asks for, and once more after the D.C. / D.S. jump
  const cap = measures.length * (measures.reduce((most, _, k) => Math.max(most, passesAt(k)), 2) + 1)

  // The ending that plays on pass p in measure idx's bracket: `{p}`, or the nearest
  // lower ending when the bracket skips p ({1} {3}: pass 2 plays {1}). Outside a
  // bracket, or past its last ending, just p.
  const endingFor = (idx: number, p: number): number | undefined => {
    const last = lastVolta[idx]
    if (last === undefined || p > last) return p
    let ending: number | undefined
    for (const n of bracketEndings[idx]) if (n <= p) ending = n
    return ending
  }

  // The kinds of the directions on a bar, in the order they are written
  const kindsOf = (idx: number) => (arrOf(idx)?._directions ?? []).map(classifyDirection)

  // D.S. target: the nearest Segno at or before the jump, else any Segno, else the start (= D.C.)
  const segnoFor = (from: number): number => {
    for (let k = from; k >= 0; k--) {
      if (kindsOf(k).includes('segno')) return k
    }
    const any = measures.findIndex((_, k) => kindsOf(k).includes('segno'))
    return any >= 0 ? any : 0
  }

  let i = 0
  let sectionStart = 0
  let sectionEnd = -1   // the `:|` measure that sent pass 1 back; later measures are past the section
  let pass = 1
  // Set right after a jump back: prevents the section's `|:` from resetting `pass`
  // to 1 (which would loop forever).
  let justJumped = false
  let afterJump = false // the D.C. / D.S. jump has been taken
  let codaTaken = false // the To Coda jump has been taken

  while (i < measures.length && out.length < cap) {
    const arr = arrOf(i)
    const volta = voltaOf(i)

    // A later pass has walked past its section (the `:|` measure and the ending
    // of this pass are behind us): start over from here, so a later `:|` with no
    // `|:` repeats from THIS measure and a later `{1}` is a pass-1 ending again.
    if (!afterJump && pass >= 2 && i > sectionEnd && (volta === undefined || volta !== endingFor(i, pass))) {
      sectionStart = i
      pass = 1
    }

    if (!afterJump && arr?._repeatStart && !justJumped) {
      sectionStart = i
      pass = 1
    }
    justJumped = false

    if (volta !== undefined && volta !== (afterJump ? lastVolta[i] : endingFor(i, pass))) {
      i++
      continue
    }

    out.push({ measureIdx: i })

    // Back to the section start for the next pass: at a `:|`, or at the last measure
    // of this pass's ending when the bracket still has a later ending to play.
    const endsPass = arr?._repeatEnd || (pass >= 2 && volta !== undefined && voltaOf(i + 1) !== volta)
    if (!afterJump && endsPass && pass < passesAt(i)) {
      pass++
      sectionEnd = i
      i = sectionStart
      justJumped = true
      continue
    }

    // A bar can carry several: To Coda first, then Fine (both only after a jump), then D.C. / D.S.
    const kinds = kindsOf(i)
    if (afterJump && !codaTaken && kinds.includes('tocoda')) {
      const coda = measures.findIndex((_, k) => k > i && kindsOf(k).includes('coda'))
      if (coda >= 0) {
        codaTaken = true
        i = coda
        continue
      }
    }
    if (afterJump && kinds.includes('fine')) break
    const jump = kinds.filter((k) => k === 'dc' || k === 'ds').pop() // both on a bar: the last written
    if (!afterJump && jump) {
      afterJump = true
      i = jump === 'ds' ? segnoFor(i) : 0
      continue
    }

    i++
  }

  return out
}

/** For every bar, what holds there: `pick` reads a change off a bar, which lasts until the next one, in SCORE order */
function inForce<T>(measures: Measure[], start: T, pick: (m: MeasureArray) => T | undefined): T[] {
  let run = start
  return measures.map((m) => (run = (Array.isArray(m) ? pick(m as MeasureArray) : undefined) ?? run))
}

const barLengths = (measures: Measure[], timeStr: string) =>
  inForce(measures, barBeatsOf(timeStr), (m) => (m._timeSig ? barBeatsOf(m._timeSig) : undefined))

/**
 * The beat each entry of `expanded` starts at, and one more: the end. Written lengths only (a short bar
 * is not padded; a lone whole rest is one bar of the meter), or `barBeats` when given (full score).
 */
function entryStarts(expanded: ExpandedEntry[], measures: Measure[], timeStr: string, barBeats?: number[]): number[] {
  const barLen = barLengths(measures, timeStr)
  const starts = [0]
  let beat = 0
  for (const { measureIdx } of expanded) {
    const m = measures[measureIdx]
    if (barBeats) beat += barBeats[measureIdx] ?? barLen[measureIdx]
    else if (!Array.isArray(m)) beat += ((m as MultiRestBlock)._multiRest || 0) * barLen[measureIdx]
    else if (isWholeRestMeasure(m)) beat += barLen[measureIdx]
    else for (const note of m) beat += noteBeats(note)
    starts.push(beat)
  }
  return starts
}

/** From `beat` (of the performance) on, `bpm` quarter notes a minute */
export interface TempoChange { beat: number; bpm: number }

/**
 * The tempos of a performance, the first at beat 0. A bar has the tempo in force there in SCORE order,
 * so a repeat or a D.C. goes back to the tempo written at the place it returns to.
 */
export function buildTempoMap(
  expanded: ExpandedEntry[], measures: Measure[], timeStr: string, tempo: number, barBeats?: number[],
): TempoChange[] {
  const tempoOf = inForce(measures, tempo, (m) => m._tempo)
  const starts = entryStarts(expanded, measures, timeStr, barBeats)
  const out: TempoChange[] = [{ beat: 0, bpm: tempo }]
  expanded.forEach(({ measureIdx }, k) => {
    const bpm = tempoOf[measureIdx]
    if (bpm === out[out.length - 1].bpm) return
    // Bars with no length at all leave only the last one's
    if (out[out.length - 1].beat === starts[k]) out.pop()
    out.push({ beat: starts[k], bpm })
  })
  return out
}

/** The tempo at `beat`; a change counts from its own beat on */
export function tempoAt(tempos: TempoChange[], beat: number): number {
  let bpm = tempos[0].bpm
  for (const t of tempos) if (t.beat <= beat + 1e-3) bpm = t.bpm
  return bpm
}

/** Seconds from the start of the piece to `beat`, at `rate` times the written speed */
export function secondsAt(tempos: TempoChange[], beat: number, rate = 1): number {
  let seconds = 0
  tempos.forEach(({ beat: from, bpm }, i) => {
    const to = Math.min(beat, tempos[i + 1]?.beat ?? Infinity)
    if (to > from) seconds += ((to - from) / (bpm * rate)) * 60
  })
  return seconds
}

/** A single sounding note: when it starts, how long it lasts, and where it lives on screen. */
export interface PlaybackEvent {
  startBeat: number    // beats from the start of playback
  durBeats: number
  midi: number | null  // null = an unpitched X hit (percussion sound)
  measureIdx: number   // renderer origIdx == SVG data-m (for the follow highlight)
  noteIdx: number      // == SVG data-n
  partIdx?: number     // full score: FullRow.index == SVG data-p (absent in single part)
  ornamentPart?: true  // a later note of an ornament: the same occurrence as the one before it
  // On the first event of a note that is tied on: the continuations it sounds through, this time
  holds?: { measureIdx: number; noteIdx: number }[]
}

/** Grace note (倚音) length, taken from the front of its main note. */
export const GRACE_BEATS = 0.125

/** The length of one ornament note: a 32nd. A trill's follows the tempo (`trillBeats`) */
const ORNAMENT_BEATS = 0.125

// A trill's note lengths, and the speed it aims at
const TRILL_LENGTHS = [1 / 16, 1 / 12, 1 / 8, 1 / 6, 1 / 4]
const TRILL_NOTES_PER_SECOND = 12

/** The length of a trill's notes at `tempo` (beats a minute): the one closest to 12 a second */
function trillBeats(tempo: number | undefined): number {
  if (!tempo || tempo <= 0) return ORNAMENT_BEATS
  const off = (len: number) => Math.abs(tempo / 60 / len - TRILL_NOTES_PER_SECOND)
  return TRILL_LENGTHS.reduce((best, len) => (off(len) < off(best) ? len : best))
}

// The ornaments that are heard, the winner first: a note with several sounds only that one
const SOUNDED: Ornament[] = ['trill', 'dieyin', 'dayin', 'mordent']

/**
 * MIDI pitch of the next step of `key`'s scale above (1) or below (-1) `note`, never altered.
 * It steps from the note's degree, and on past a step that doesn't clear the note's own
 * pitch: above #3 is 5, because 4 sounds the same.
 */
function neighbourOf(note: NoteObject, step: 1 | -1, key: string): number {
  const own = noteToMidi(note.degree, note.octave, note.accidental, key)
  let { degree, octave } = note
  let midi: number
  do {
    degree += step
    if (degree > 7) { degree = 1; octave++ }
    if (degree < 1) { degree = 7; octave-- }
    midi = noteToMidi(degree, octave, '', key)
  } while ((midi - own) * step <= 0)
  return midi
}

/** A struck note whose ornament is heard */
interface Sounded { ornament: Ornament; upper: number; lower: number; trill: number }

/**
 * The notes `main`, at its full length (ties included), is played as. Their lengths add up to
 * its own, so nothing moves. Too short for the ornament: `main` alone, plain.
 */
function ornamentNotes(main: PlaybackEvent, { ornament, upper, lower, trill }: Sounded): PlaybackEvent[] {
  const slotsOf = (len: number) => Math.floor(main.durBeats / len + 1e-6)
  const least = ornament === 'trill' ? 4 : ornament === 'mordent' ? 3 : 2
  // A trill too short for the tempo's length (an eighth at 120) goes in 32nds, or it would be silent
  const len = ornament === 'trill' && slotsOf(trill) >= least ? trill : ORNAMENT_BEATS
  const slots = slotsOf(len)
  if (slots < least) return [main]
  const own = main.midi
  // Every note but the last is one slot long
  const pitches = ornament === 'dieyin' ? [upper, own]
    : ornament === 'dayin' ? [lower, own]
    : ornament === 'mordent' ? [own, upper, own]
    // In turn, ending on the note: an odd number of them
    : Array.from({ length: slots % 2 ? slots : slots - 1 }, (_, k) => (k % 2 ? upper : own))
  const last = pitches.length - 1
  return pitches.map((midi, k) => ({
    ...main,
    midi,
    startBeat: main.startBeat + k * len,
    durBeats: k === last ? main.durBeats - last * len : len,
    ...(k > 0 && { ornamentPart: true as const }),
  }))
}

/**
 * Turn performance order into timed events.
 *
 * Times are in beats. `measureIdx` is the renderer's origIdx (not the array
 * index) so the highlight can find the rendered note by `data-m`/`data-n` —
 * computeOrigIdxMap is reused from editor.ts rather than re-derived, because
 * two copies of that mapping drift (see CLAUDE.md).
 *
 * `keyStr` / `timeStr` are the score's INITIAL key and meter. A mid-piece key
 * change (`_key`), temp time signature (`_timeSig`) or tempo (`_tempo`) takes effect from its
 * measure on, but is resolved here in SCORE order and looked up by each
 * entry's measure index: a repeat or D.C. jump back to an earlier measure must
 * use the key, meter and tempo in force THERE, not whatever the performance last saw.
 *
 * `tempo` is the score's written tempo (beats a minute), read only for how fast a
 * trill's notes go; the speed slider scales them with everything else.
 *
 * `barBeats` (full score): when given, each bar in `expanded` starts at the sum
 * of the `barBeats` of the bars before it, so equal beats stay aligned across
 * rows even when one row writes a short bar. Without it, written durations alone
 * advance time (single-part rule: never pad a short bar).
 *
 * `octaveShifts` (full score): per-bar octave adjustment (multiples of 12) added
 * to `noteToMidi` for transposing instruments whose concert key lives in another
 * register (`FullRow.octaveShifts`).
 */
export function buildPlaybackEvents(
  expanded: ExpandedEntry[],
  measures: Measure[],
  keyStr: string,
  timeStr: string,
  tempo?: number,
  barBeats?: number[],
  octaveShifts?: number[],
): PlaybackEvent[] {
  const origIdxMap = computeOrigIdxMap(measures)
  const events: PlaybackEvent[] = []
  const starts = entryStarts(expanded, measures, timeStr, barBeats)
  // The main note and chord voices last struck: what a tie continuation lengthens.
  // Never the grace note. Silence empties it.
  let held: PlaybackEvent[] = []
  // The first event of that note (its grace note's, if any), which records the continuations
  let struck: PlaybackEvent | null = null
  // Main notes to be played with an ornament, once every tie has given them their length
  const ornamented = new Map<PlaybackEvent, Sounded>()

  const keyOf = inForce(measures, keyStr, (m) => m._key)
  const tempoOf = inForce(measures, tempo, (m) => m._tempo)

  for (const [k, entry] of expanded.entries()) {
    const m = measures[entry.measureIdx]
    const key = keyOf[entry.measureIdx]
    const shift = octaveShifts?.[entry.measureIdx] ?? 0
    let beat = starts[k]
    const entryEnd = starts[k + 1]

    // Multi-measure rest: silence for N measures at the current meter
    if (!Array.isArray(m)) {
      if (entryEnd > beat) held = []
    } else {
      const arr = m as MeasureArray
      const origIdx = origIdxMap.get(entry.measureIdx) ?? -1

      // A lone whole rest is the notation for a fully silent bar (the renderer
      // draws it as such) — advance one bar rather than a literal whole note.
      // A partially filled measure is NOT padded when barBeats is absent: written durations only.
      if (isWholeRestMeasure(arr)) {
        held = []
      } else {
        for (let j = 0; j < arr.length; j++) {
          const noteObj = arr[j]
          const dur = noteBeats(noteObj)

          // Rest: silence, but time still moves
          if (noteObj.rest) {
            held = []
            beat += dur
            continue
          }

          // Tie continuation: the note last struck (all voices of a chord, not just the
          // melody) now ends where this continuation ends, instead of re-attacking. Set
          // from its own start: after a grace note a very short main note ends past its
          // written end. The floor is the shortest a main note sounds: 32nds in a tuplet
          // of 15 or more can leave less than that between the grace and the end.
          if (noteObj.tie) {
            beat += dur
            for (const ev of held) ev.durBeats = Math.max(0.01, beat - ev.startBeat)
            if (struck && held.length > 0) (struck.holds ??= []).push({ measureIdx: origIdx, noteIdx: j })
            continue
          }

          // Unpitched percussion (X): a hit with no pitch. It has a length and
          // nothing else, so no grace note or chord notes are read off it.
          if (isUnpitched(noteObj)) {
            const hit: PlaybackEvent = { startBeat: beat, durBeats: dur, midi: null, measureIdx: origIdx, noteIdx: j }
            events.push(hit)
            held = [hit]
            struck = hit
            beat += dur
            continue
          }

          const struckAt = events.length
          let mainStart = beat
          let mainDur = dur

          // Grace note (倚音) borrows the front of the main note
          if (noteObj.graceNote) {
            const g = noteObj.graceNote
            events.push({
              startBeat: beat,
              durBeats: GRACE_BEATS,
              midi: noteToMidi(g.degree, g.octave, g.accidental, key) + shift,
              measureIdx: origIdx,
              noteIdx: j,
            })
            mainStart = beat + GRACE_BEATS
            mainDur = Math.max(0.01, dur - GRACE_BEATS)
          }

          const firstHeld = events.length
          events.push({
            startBeat: mainStart,
            durBeats: mainDur,
            midi: noteToMidi(noteObj.degree, noteObj.octave, noteObj.accidental, key) + shift,
            measureIdx: origIdx,
            noteIdx: j,
          })

          // Chord notes (double stops) sound with the melody note
          if (noteObj.chordNotes) {
            for (const cn of noteObj.chordNotes) {
              events.push({
                startBeat: mainStart,
                durBeats: mainDur,
                midi: noteToMidi(cn.degree, cn.octave, cn.accidental, key) + shift,
                measureIdx: origIdx,
                noteIdx: j,
              })
            }
          }
          held = events.slice(firstHeld)
          struck = events[struckAt]

          const ornament = SOUNDED.find((o) => noteObj.ornaments?.includes(o))
          if (ornament) {
            ornamented.set(events[firstHeld], {
              ornament,
              upper: neighbourOf(noteObj, 1, key) + shift,
              lower: neighbourOf(noteObj, -1, key) + shift,
              trill: trillBeats(tempoOf[entry.measureIdx]),
            })
          }

          beat += dur
        }
      }
    }

    // A short bar of a full score leaves silent beats before the next barline: nothing is held across the gap
    if (barBeats && Array.isArray(m) && beat < entryEnd - 1e-6) held = []
  }

  if (ornamented.size === 0) return events
  // Chord notes are left as they are, held through. The sort (stable) puts them back in
  // start order among the ornament's notes, which the follow highlight relies on.
  return events
    .flatMap((ev) => {
      const sounded = ornamented.get(ev)
      return sounded ? ornamentNotes(ev, sounded) : [ev]
    })
    .sort((a, b) => a.startBeat - b.startBeat)
}

/**
 * Build playback events for every row of a full score, sorted by `startBeat`.
 * Performance order is expanded once from row 0 (which carries all steering
 * `_directions` while repeats/endings sit on every row), and every row plays in
 * that order using `score.barBeats` so equal beats line up across rows.
 */
export function buildFullPlayback(score: FullScore): PlaybackEvent[] {
  if (score.rows.length === 0) return []
  const expanded = expandRepeats(score.rows[0].measures)
  const tempo = parseInt(score.tempoStr) || undefined
  const all: PlaybackEvent[] = []
  for (const row of score.rows) {
    const rowEvents = buildPlaybackEvents(
      expanded,
      row.measures,
      row.keyStr,
      score.timeStr,
      tempo,
      score.barBeats,
      row.octaveShifts,
    )
    for (const ev of rowEvents) {
      ev.partIdx = row.index
      all.push(ev)
    }
  }
  all.sort((a, b) => a.startBeat - b.startBeat)
  return all
}

/** Total length in beats — the end of the last sounding note. */
export function totalBeatsOf(events: PlaybackEvent[]): number {
  return events.reduce((max, e) => Math.max(max, e.startBeat + e.durBeats), 0)
}

/** One contiguous sounding interval of a rendered note (grace, chords & ornaments merged). */
export interface NoteSpan {
  start: number
  end: number
  measureIdx: number
  noteIdx: number
}

/** Per-row highlight timeline for O(1)-amortized rAF lookups without scanning all events. */
export interface RowTimeline {
  partIdx: number | undefined
  spans: NoteSpan[]
}

/** Group sorted `PlaybackEvent[]` by row into merged non-overlapping note spans. */
export function buildRowTimelines(events: PlaybackEvent[]): RowTimeline[] {
  const byPart = new Map<number | undefined, NoteSpan[]>()
  for (const ev of events) {
    let spans = byPart.get(ev.partIdx)
    if (!spans) {
      spans = []
      byPart.set(ev.partIdx, spans)
    }
    const end = ev.startBeat + ev.durBeats
    const last = spans[spans.length - 1]
    if (last && last.measureIdx === ev.measureIdx && last.noteIdx === ev.noteIdx && ev.startBeat <= last.end + 1e-6) {
      if (end > last.end) last.end = end
    } else {
      spans.push({ start: ev.startBeat, end, measureIdx: ev.measureIdx, noteIdx: ev.noteIdx })
    }
  }
  const out: RowTimeline[] = []
  byPart.forEach((spans, partIdx) => out.push({ partIdx, spans }))
  return out
}

/**
 * Find the span sounding at `pos` in one row, starting from the previous frame's `cursor`.
 * Normal playback advances 0 or 1 step (O(1)); seeks fall back to binary search (O(log N)).
 * Returns `span: null` whenever the row is silent at `pos`.
 */
export function activeSpanAt(
  spans: NoteSpan[],
  cursor: number,
  pos: number,
): { cursor: number; span: NoteSpan | null } {
  const n = spans.length
  if (n === 0) return { cursor: -1, span: null }
  let idx = cursor
  if (idx >= n || (idx >= 0 && spans[idx].start > pos + 1e-6)) {
    let lo = 0
    let hi = n - 1
    idx = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (spans[mid].start <= pos + 1e-6) { idx = mid; lo = mid + 1 }
      else hi = mid - 1
    }
  } else if (idx + 1 < n && spans[idx + 1].start <= pos + 1e-6) {
    if (idx + 8 < n && spans[idx + 8].start <= pos + 1e-6) {
      let lo = idx + 1
      let hi = n - 1
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        if (spans[mid].start <= pos + 1e-6) { idx = mid; lo = mid + 1 }
        else hi = mid - 1
      }
    } else {
      while (idx + 1 < n && spans[idx + 1].start <= pos + 1e-6) idx++
    }
  }
  if (idx < 0) return { cursor: -1, span: null }
  const s = spans[idx]
  return { cursor: idx, span: pos < s.end - 1e-6 ? s : null }
}

/**
 * Where a clicked note starts (a held note's continuation, `-` or digit: where the held note
 * starts), when it sounds more than once (a repeat or a
 * D.C. replays it): the occurrence closest to `nearBeat`, the current playback
 * position. A grace note and its main note share (measureIdx, noteIdx) but are
 * one occurrence — it starts at the grace; so are the notes of an ornament.
 * In a full score, pass `partIdx` (`data-p`) to match only that row's events.
 * Returns null when no event matches.
 */
export function nearestNoteStart(
  events: PlaybackEvent[],
  measureIdx: number,
  noteIdx: number,
  nearBeat: number,
  partIdx?: number,
): number | null {
  let best: number | null = null
  let lastStart = -Infinity
  for (const ev of events) {
    if (partIdx !== undefined && ev.partIdx !== partIdx) continue
    const is = (at: { measureIdx: number; noteIdx: number }) => at.measureIdx === measureIdx && at.noteIdx === noteIdx
    if (!is(ev) && !ev.holds?.some(is)) continue
    // Same occurrence as the previous match (grace + main, chord voices, an ornament): skip
    if (ev.ornamentPart || ev.startBeat - lastStart <= GRACE_BEATS + 1e-6) continue
    lastStart = ev.startBeat
    if (best === null || Math.abs(ev.startBeat - nearBeat) < Math.abs(best - nearBeat)) {
      best = ev.startBeat
    }
  }
  return best
}
