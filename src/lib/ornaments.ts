// 笛子装饰音: the one list of them — Route B spellings, order, names, and which notes take which.
// The table's order is the order a note's ornaments are stored and written in.
import type { NoteObject, Ornament } from '@/types/score'
import { isUnpitched } from '../types/score'

export const ORNAMENTS: { id: Ornament; text: string; aliases?: string[]; name: string }[] = [
  { id: 'trill', text: 'tr', name: '颤音' },
  { id: 'dieyin', text: '又', name: '叠音' },
  { id: 'dayin', text: '打', aliases: ['丁', '扌'], name: '打音' },
  { id: 'mordent', text: '~', name: '波音' },
  { id: 'flutter', text: '*', name: '花舌' },
  { id: 'slideUp', text: '上滑', name: '上滑音' },
  { id: 'slideDown', text: '下滑', name: '下滑音' },
  { id: 'runUp', text: '上历', name: '上历音' },
  { id: 'runDown', text: '下历', name: '下历音' },
  { id: 'duoyin', text: '剁', name: '剁音' },
  { id: 'zengyin', text: '赠', name: '赠音' },
  { id: 'feizhi', text: '飞', name: '飞指' },
  { id: 'tongueT', text: 'T', name: '吐音 T' },
  { id: 'tongueK', text: 'K', name: '吐音 K' },
  { id: 'tongueTK', text: 'TK', name: '吐音 TK' },
  { id: 'harmonic', text: '泛', name: '泛音' },
  { id: 'breath', text: 'v', aliases: ['V'], name: '换气' },
]

const ON_REST: Ornament[] = ['breath']
// A percussion hit has no pitch to trill or slide, but it can be breathed before and tongued
const ON_X: Ornament[] = ['flutter', 'tongueT', 'tongueK', 'tongueTK', 'breath']

/** The ornament a Route B bracket spells (`tr` of `1[tr]`), else null */
export function ornamentOfText(inner: string): Ornament | null {
  return ORNAMENTS.find((o) => o.text === inner || o.aliases?.includes(inner))?.id ?? null
}

/** `list` with `o` added: one of each, in the table's order */
export function withOrnament(list: Ornament[] | undefined, o: Ornament): Ornament[] {
  return ORNAMENTS.map((x) => x.id).filter((id) => id === o || list?.includes(id))
}

/**
 * The ornaments of `note` it may keep, or undefined when none (the field is never `[]`): a rest
 * keeps the breath, an X what needs no pitch, a tie continuation nothing (they belong to the
 * struck note), any other note all of them.
 */
export function allowedOrnaments(note: NoteObject): Ornament[] | undefined {
  if (note.tie) return undefined
  const may = note.rest ? ON_REST : isUnpitched(note) ? ON_X : null
  const kept = ORNAMENTS.map((x) => x.id).filter((id) => note.ornaments?.includes(id) && (!may || may.includes(id)))
  return kept.length > 0 ? kept : undefined
}
