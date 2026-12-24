import type { ChordNote, Measure, MeasureArray, NoteObject } from '@/types/score'
import { durationBeats, noteBeats, tupletFactor } from './duration'
import { pitchInKey } from './parser'

/** The arcs a score can actually show: slurs, and the arcs of ties that are not a whole number of beats. */
export interface ScoreArcs {
  /** slur start note → its stop note */
  slurs: Map<NoteObject, NoteObject>
  /**
   * The digit a continuation carries on (the note before it, or the one before a whole-beat
   * `-`) → the continuation that is not a whole number of beats. The continuation is
   * drawn as the digit (or X) again under this arc (a 增时线 `-` is always one beat). A chain
   * (5/ 5/ 5/) has one entry per link, so a key can itself be a value.
   */
  ties: Map<NoteObject, NoteObject>
  /**
   * The ties the text editor writes as the digit again inside one arc (`( 5/ | 5/ )`, `( 5 | 5. )`):
   * every continuation that is not a whole number of beats or is in a tuplet, X left out (every `-`
   * is one beat, so dashes would change the bar's length). Paired by the written digits, which is
   * how the text reads them back; only the serializer reads it.
   */
  textTies: Map<NoteObject, NoteObject>
  /** The chord a continuation in `ties` carries on without naming it: its digits are drawn too */
  heldChords: Map<NoteObject, ChordNote[]>
  /** Continuations that name a chord the held note does not have: a new sound, which only a note can write */
  otherChords: Set<NoteObject>
}

/** A tie continuation with a pitch to write again: not a rest, not after an X hit (degree 0) */
export function isPitchedTie(note: NoteObject): boolean {
  return note.tie && !note.rest && note.degree !== 0
}

/**
 * A tie continuation that is drawn as its digit (or X) again: not a whole number of beats (length,
 * not note type: a dotted quarter or a triplet quarter counts). Whole beats stay `-`.
 */
function isDrawnTie(note: NoteObject): boolean {
  const beats = noteBeats(note)
  return note.tie && !note.rest && Math.abs(beats - Math.round(beats)) > 1e-9
}

/**
 * A tie continuation text cannot write as dashes: every `-` is one beat of the note before, so
 * not a short one, not one that is not a whole number of beats, and not a tuplet member (a dash
 * fills no tuplet slot)
 */
function isTextTie(note: NoteObject): boolean {
  if (!isPitchedTie(note)) return false
  const beats = durationBeats(note.type, note.dot)
  return tupletFactor(note.tuplet) !== 1 || Math.abs(beats - Math.round(beats)) > 1e-9
}

/**
 * THE one list of arcs a score draws, read by the renderer (to draw) and the text serializer
 * (to write) so the score and the text never disagree about which notes an arc joins.
 *
 * Slurs: the model has one arc at a time (slurStart / slurStop flags, no numbers), so a start
 * only counts when the next slur event after it is a stop. A start that never closes (its end
 * was edited into a rest, or lives in a voice we don't convert) would otherwise trail an arc
 * across every following line, and make the text editor close it on some later, unrelated
 * slur. On one note the stop comes before the start: `( 1 ( 2 ) 3 )` ends one slur on 2 and
 * opens the next there. Rests never carry a slur.
 *
 * Ties: a continuation that is not a whole number of beats joins the last digit before it, across a
 * barline too: the note right before, or the one before a whole-beat `-` (`5 - | 5/` is one arc from
 * the first 5). It must be the held note's pitch (`sameTiePitch`, chord notes included):
 * playback sounds the held pitch whatever the tie says, so one with another pitch stays a dash. A rest,
 * a multi-rest block or the start of the score before it leaves nothing to continue: a dash too.
 * So does the start of a later ending (`{2}` after a `{1}`): what it holds is the note before the
 * first ending, not the digit on the page before it.
 *
 * `keyStr` is the opening key. With it, a continuation past a key change, written in the new key's
 * digits, is still the held pitch.
 */
export function scoreArcs(measures: Measure[], keyStr?: string): ScoreArcs {
  const slurs = new Map<NoteObject, NoteObject>()
  const ties = new Map<NoteObject, NoteObject>()
  const textTies = new Map<NoteObject, NoteObject>()
  const heldChords = new Map<NoteObject, ChordNote[]>()
  const otherChords = new Set<NoteObject>()
  let key = keyStr
  let heldKey = keyStr
  let open: NoteObject | null = null
  // The note being held. A tie is compared with it, not with the link before: a link may name no
  // chord (it carries the held one on) and a later link name it again
  let held: NoteObject | null = null
  // The last note drawn (written) as a digit: what a drawn tie continues. A `-` leaves it as it is
  let digit: NoteObject | null = null
  let textDigit: NoteObject | null = null
  // Since the last `|:`: whether a `{1}` has been met, and the ending of the bar before
  let firstEnding = false
  let ending: number | undefined
  for (const m of measures) {
    if (!Array.isArray(m)) { held = null; digit = null; textDigit = null; ending = undefined; continue }
    const { _repeatStart, _volta } = m as MeasureArray
    if (_repeatStart) firstEnding = false
    if (firstEnding && _volta !== undefined && _volta > 1 && _volta !== ending) {
      digit = null
      // A tuplet may hold a tie only an arc can write, so there the text keeps it
      if (!m.some(n => n.tuplet)) textDigit = null
    }
    if (_volta === 1) firstEnding = true
    ending = _volta
    key = (m as MeasureArray)._key ?? key
    for (const note of m as NoteObject[]) {
      if (note.rest) { held = null; digit = null; textDigit = null; continue }
      if (note.slurStop && open) { slurs.set(open, note); open = null }
      if (note.slurStart) open = note
      if (!note.tie) { held = note; heldKey = key; digit = note; textDigit = note; continue }
      // The held note as the key in force writes it
      const now = held && heldKey && key ? pitchInKey(held, heldKey, key) : held
      if (held && now && !sameChord(held, note) && !sameChord(now, note)) otherChords.add(note)
      if (held && now && digit && isDrawnTie(note)) {
        const same = sameTiePitch(held, note) ? held : sameTiePitch(now, note) ? now : null
        if (same) {
          ties.set(digit, note)
          digit = note
          if (same.chordNotes && !note.chordNotes?.length) heldChords.set(note, same.chordNotes)
        }
      }
      if (held && textDigit && isTextTie(note) && sameTiePitch(held, note)) {
        textTies.set(textDigit, note)
        textDigit = note
      }
    }
  }
  return { slurs, ties, textTies, heldChords, otherChords }
}

/**
 * THE one "same pitch" test for a tie, read by the pairing above (what the renderer draws as the
 * digit again under an arc, what the serializer writes as `( a b )`) and by the text reader's
 * `( a b )` (editor.ts, `closeArc`), so the page and the text agree on which two notes a tie joins.
 * Same degree, octave and accidental; and when the continuation names chord notes, the same chord
 * notes. A continuation that names none carries the chord before it on: that is how long-note
 * pieces are made (MusicXML and the text editor tie a whole note's remainder on without repeating
 * the chord) and playback sustains every voice of a tie. One naming another chord is a new sound.
 */
export function sameTiePitch(prev: NoteObject, next: NoteObject): boolean {
  return prev.degree === next.degree && prev.octave === next.octave && prev.accidental === next.accidental && sameChord(prev, next)
}

// The chord half of `sameTiePitch`: `next` names no chord, or the one `prev` has
function sameChord(prev: NoteObject, next: NoteObject): boolean {
  const chord = next.chordNotes ?? []
  if (chord.length === 0) return true
  const before = prev.chordNotes ?? []
  return chord.length === before.length && chord.every((cn, i) =>
    cn.degree === before[i].degree && cn.octave === before[i].octave && cn.accidental === before[i].accidental)
}
