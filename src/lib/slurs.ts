import type { Measure, NoteObject } from '@/types/score'
import { noteBeats } from './duration'

/** The arcs a score can actually show: slurs, and the arcs of ties shorter than one beat. */
export interface ScoreArcs {
  /** slur start note → its stop note */
  slurs: Map<NoteObject, NoteObject>
  /**
   * short tie: the note a continuation carries on → the continuation. The continuation is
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
export function isShortTie(note: NoteObject): boolean {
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
 * Ties: a short tie continuation joins the note right before it, across a barline too. A rest,
 * a multi-rest block or the start of the score before it leaves nothing to continue, so that
 * continuation stays a dash.
 */
export function scoreArcs(measures: Measure[]): ScoreArcs {
  const slurs = new Map<NoteObject, NoteObject>()
  const ties = new Map<NoteObject, NoteObject>()
  let open: NoteObject | null = null
  let prev: NoteObject | null = null
  for (const m of measures) {
    if (!Array.isArray(m)) { prev = null; continue }
    for (const note of m as NoteObject[]) {
      if (note.rest) { prev = null; continue }
      if (note.slurStop && open) { slurs.set(open, note); open = null }
      if (note.slurStart) open = note
      if (prev && isShortTie(note)) ties.set(prev, note)
      prev = note
    }
  }
  return { slurs, ties }
}

/** The slur half of {@link scoreArcs}: start note → stop note. */
export function slurPairs(measures: Measure[]): Map<NoteObject, NoteObject> {
  return scoreArcs(measures).slurs
}
