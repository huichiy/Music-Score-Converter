import type { NoteObject } from '@/types/score'

// How long a note lasts, in beats (a quarter is 1). The one copy of the duration table and the
// tuplet correction: slurs.ts needs "is it shorter than a beat" and cannot import editor.ts /
// renderer.ts (both import it), so both functions live here and those two re-export them.
export function durationBeats(type: NoteObject['type'], dot: boolean): number {
  const base: Record<string, number> = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125 }
  const b = base[type] || 1
  return dot ? b * 1.5 : b
}

// Tuplet duration correction: N notes in the time of pow2floor(N). A power of two can't
// be that (4 in the time of 4 is no tuplet): those belong to compound meter, where a
// duplet is 2 in the time of 3, a quadruplet 4 in 3, an octuplet 8 in 6
export function tupletFactor(n: number | undefined): number {
  if (!n || n < 2) return 1
  if (n === 2) return 3 / 2
  let p = 1
  while (p * 2 <= n) p *= 2
  return p === n ? 3 / 4 : p / n
}

// A note's real length in beats: written value, dot, tuplet
export function noteBeats(note: Pick<NoteObject, 'type' | 'dot' | 'tuplet'>): number {
  return durationBeats(note.type, note.dot) * tupletFactor(note.tuplet)
}
