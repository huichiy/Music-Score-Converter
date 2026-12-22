import type { Measure, NoteObject } from '@/types/score'
import { durationBeats, noteBeats, tupletFactor } from './duration'

/** The arcs a score can actually show: slurs, and the arcs of ties shorter than one beat. */
export interface ScoreArcs {
  /** slur start note → its stop note */
  slurs: Map<NoteObject, NoteObject>
  /**
   * short tie: the digit a continuation carries on (the note before it, or the one before a
   * one-beat `-`) → the continuation. The continuation is
   * drawn as the digit again under this arc (a 增时线 `-` is always one beat). A chain
   * (5/ 5/ 5/) has one entry per link, so a key can itself be a value.
   */
  ties: Map<NoteObject, NoteObject>
  /**
   * The ties the text editor writes as the digit again inside one arc (`( 5/ | 5/ )`, `( 5 | 5. )`):
   * every short tie, and a continuation of a beat or more that is not a whole number of beats
   * (a dotted quarter). The score draws the second kind as `-`, but in text every `-` is one beat,
   * so dashes would change the bar's length. Paired by the same rule as `ties`; only the
   * serializer reads it.
   */
  textTies: Map<NoteObject, NoteObject>
}

/** A tie continuation with a pitch to draw again: not a rest, not after an X hit (degree 0) */
export function isPitchedTie(note: NoteObject): boolean {
  return note.tie && !note.rest && note.degree !== 0
}

/**
 * A tie continuation that is drawn as its digit again: shorter than one beat (length, not
 * note type: a dotted eighth or a triplet quarter counts). One beat or longer stays a `-`.
 * An X hit has no pitch to draw again, so it keeps the dash too.
 */
function isShortTie(note: NoteObject): boolean {
  return isPitchedTie(note) && noteBeats(note) < 1 - 1e-9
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
 * Ties: a short tie continuation joins the last digit before it, across a barline too: the note
 * right before, or the one before a one-beat `-` (`5 - | 5/` is one arc from the first 5). It
 * must be the held note's pitch (`sameTiePitch`, chord notes included): a popup edit of the note
 * before leaves the tie behind, and the playback sounds the edited pitch, so the continuation
 * stays a dash. A rest, a multi-rest block
 * or the start of the score before it leaves nothing to continue: a dash too.
 */
export function scoreArcs(measures: Measure[]): ScoreArcs {
  const slurs = new Map<NoteObject, NoteObject>()
  const ties = new Map<NoteObject, NoteObject>()
  const textTies = new Map<NoteObject, NoteObject>()
  let open: NoteObject | null = null
  // The note being held. A tie is compared with it, not with the link before: a link may name no
  // chord (it carries the held one on) and a later link name it again
  let held: NoteObject | null = null
  // The last note drawn (written) as a digit: what a short tie continues. A `-` leaves it as it is
  let digit: NoteObject | null = null
  let textDigit: NoteObject | null = null
  for (const m of measures) {
    if (!Array.isArray(m)) { held = null; digit = null; textDigit = null; continue }
    for (const note of m as NoteObject[]) {
      if (note.rest) { held = null; digit = null; textDigit = null; continue }
      if (note.slurStop && open) { slurs.set(open, note); open = null }
      if (note.slurStart) open = note
      if (!note.tie) { held = note; digit = note; textDigit = note; continue }
      if (held && digit && isShortTie(note) && sameTiePitch(held, note)) {
        ties.set(digit, note)
        digit = note
      }
      if (held && textDigit && isTextTie(note) && sameTiePitch(held, note)) {
        textTies.set(textDigit, note)
        textDigit = note
      }
    }
  }
  return { slurs, ties, textTies }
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
  if (prev.degree !== next.degree || prev.octave !== next.octave || prev.accidental !== next.accidental) return false
  const chord = next.chordNotes ?? []
  if (chord.length === 0) return true
  const before = prev.chordNotes ?? []
  return chord.length === before.length && chord.every((cn, i) =>
    cn.degree === before[i].degree && cn.octave === before[i].octave && cn.accidental === before[i].accidental)
}
