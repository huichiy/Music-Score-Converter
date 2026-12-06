import type { Measure, NoteObject } from '@/types/score'
import { noteBeats } from './duration'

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
}

/**
 * A tie continuation that is drawn as its digit again: shorter than one beat (length, not
 * note type: a dotted eighth or a triplet quarter counts). One beat or longer stays a `-`.
 * An X hit has no pitch to draw again, so it keeps the dash too.
 */
function isShortTie(note: NoteObject): boolean {
  return note.tie && !note.rest && note.degree !== 0 && noteBeats(note) < 1 - 1e-9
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
 * must be that digit's pitch: a popup edit of the note before leaves the tie behind, and the
 * playback sounds the edited pitch, so the continuation stays a dash. A rest, a multi-rest block
 * or the start of the score before it leaves nothing to continue: a dash too.
 */
export function scoreArcs(measures: Measure[]): ScoreArcs {
  const slurs = new Map<NoteObject, NoteObject>()
  const ties = new Map<NoteObject, NoteObject>()
  let open: NoteObject | null = null
  // The last note drawn as a digit: what a short tie continues. A `-` leaves it as it is
  let digit: NoteObject | null = null
  for (const m of measures) {
    if (!Array.isArray(m)) { digit = null; continue }
    for (const note of m as NoteObject[]) {
      if (note.rest) { digit = null; continue }
      if (note.slurStop && open) { slurs.set(open, note); open = null }
      if (note.slurStart) open = note
      if (!note.tie) digit = note
      else if (digit && isShortTie(note) && samePitch(digit, note)) {
        ties.set(digit, note)
        digit = note
      }
    }
  }
  return { slurs, ties }
}

function samePitch(a: NoteObject, b: NoteObject): boolean {
  return a.degree === b.degree && a.octave === b.octave && a.accidental === b.accidental
}
