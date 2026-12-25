// Click-to-edit in the full score: the note clicked is the note changed, whatever stands before it,
// whatever key the page is in.

import { parseHTML } from 'linkedom'
import { readFileSync } from 'node:fs'
import { computeOrigIdxMap, parseFromText, restBeats, serializeToText } from '../src/lib/editor'
import { noteBeats } from '../src/lib/duration'
import { isWholeRestMeasure } from '../src/lib/renderer'
import { buildFullScore, collectParts, transposeFullScore } from '../src/lib/fullScore'
import type { FullPart, FullScore } from '../src/lib/fullScore'
import { editFullScoreNote, fullScoreNote } from '../src/lib/fullScoreEdit'
import type { FullNoteAt } from '../src/lib/fullScoreEdit'
import { buildFullPlayback } from '../src/lib/playback'
import { listParts } from '../src/lib/scoreFile'
import type { ParsedPart, XmlParser } from '../src/lib/scoreFile'
import type { MeasureArray, NoteObject } from '../src/types/score'

let passed = 0
let failed = 0
function assertEq(label: string, actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) { passed++; console.log(`  ✓ ${label}`) }
  else { failed++; console.log(`  ✗ ${label}\n    expected: ${JSON.stringify(expected)}\n    actual:   ${JSON.stringify(actual)}`) }
}

const read = (index: number, name: string, body: string, key: string, semis?: number): FullPart => {
  const p = parseFromText(`Key: ${key}   Time: 4/4\n${body}`)
  const part: ParsedPart = { measures: p.measures as MeasureArray[], keyStr: p.keyStr, timeStr: '4/4', titleStr: '', tempoStr: '', ...(semis ? { transposeSemis: semis } : {}) }
  return { index, name, part }
}
const page = (parts: FullPart[], key: string): { base: FullScore; shown: FullScore } => {
  const base = buildFullScore(parts)
  return { base, shown: transposeFullScore(base, key || base.keyStr) }
}
/** Every note of the page as a click names it */
const clicks = (shown: FullScore): FullNoteAt[] => shown.rows.flatMap((row) =>
  [...computeOrigIdxMap(row.measures)].flatMap(([i, m]) => {
    const bar = row.measures[i]
    return Array.isArray(bar) ? bar.map((_, n) => ({ p: row.index, m, n })) : []
  }))
/** ...and every beat of its whole-bar rests */
const restClicks = (shown: FullScore): FullNoteAt[] => shown.rows.flatMap((row) => row.measures.flatMap((bar, m) =>
  (isWholeRestMeasure(bar) ? restBeats(row.measures, m, shown.timeStr)!.map((_, n) => ({ p: row.index, m, n, rest: true })) : [])))
const rowsOf = (s: FullScore) => s.rows.map((r) => ({ p: r.index, notes: r.measures.map((m) => (m as MeasureArray).map((n) => ({ ...n }))) }))
const face = (n: NoteObject) => [n.degree, n.octave, n.accidental, n.type, n.dot, n.rest]

/** Change every note that can be clicked, one at a time, and look at the page after each */
function tryAll(label: string, parts: FullPart[], keys: string[]) {
  const wrong: string[] = []
  let edited = 0
  for (const key of keys) {
    const { base, shown } = page(parts, key)
    const before = rowsOf(shown)
    const soundBefore = buildFullPlayback(shown)
    for (const at of clicks(shown)) {
      const note = fullScoreNote(parts, base, shown, at)
      if (!note) { wrong.push(`${key || 'own key'} part ${at.p} m ${at.m} n ${at.n}: cannot be reached`); continue }
      edited++
      const where = `${key || 'own key'} part ${at.p} m ${at.m} n ${at.n}`
      const degree = (note.degree % 7) + 1
      const updated = { degree, octave: 1, accidental: '' as const, type: note.type, dot: note.dot, rest: false, ornaments: [] }
      const part = editFullScoreNote(parts, base, shown, at, updated)
      if (!part) { wrong.push(`${where}: refused`); continue }
      const next = parts.map((p) => (p.index === at.p ? { ...p, part } : p))
      const now = page(next, key).shown
      const got = fullScoreNote(next, page(next, key).base, now, at)
      if (!got || JSON.stringify(face(got)) !== JSON.stringify([degree, 1, '', note.type, note.dot, false])) wrong.push(`${where}: shows ${got && face(got)}`)
      const after = rowsOf(now)
      const differ = after.flatMap((r, i) => r.notes.flatMap((m, b) => m.flatMap((n, k) =>
        JSON.stringify(n) === JSON.stringify(before[i].notes[b]?.[k]) ? [] : [{ p: r.p, tie: n.tie }])))
      if (differ.some((d) => d.p !== at.p)) wrong.push(`${where}: another part changed`)
      // Only the note, and what is held on from it
      if (differ.filter((d) => !d.tie).length > 1) wrong.push(`${where}: ${differ.length} notes changed`)
      const sound = buildFullPlayback(now)
      if (JSON.stringify(sound.filter((e) => e.partIdx !== at.p)) !== JSON.stringify(soundBefore.filter((e) => e.partIdx !== at.p))) wrong.push(`${where}: another part sounds different`)
      const lengths = (x: FullScore) => JSON.stringify(x.barBeats)
      if (lengths(now) !== lengths(shown)) wrong.push(`${where}: a bar got another length`)
      // Confirming without a change changes nothing
      const same = editFullScoreNote(parts, base, shown, at, { ...note, ornaments: note.ornaments ?? [] })
      const again = same && page(parts.map((p) => (p.index === at.p ? { ...p, part: same } : p)), key).shown
      if (!again || JSON.stringify(rowsOf(again).map((r) => r.notes.map((m) => m.map(face)))) !== JSON.stringify(before.map((r) => r.notes.map((m) => m.map(face))))) wrong.push(`${where}: OK without a change`)
    }
    for (const at of restClicks(shown)) {
      const where = `${key || 'own key'} part ${at.p} bar ${at.m} beat ${at.n}`
      const note = fullScoreNote(parts, base, shown, at)
      if (!note?.rest) { wrong.push(`${where}: cannot be reached`); continue }
      edited++
      const save = (updated: Partial<NoteObject>) => {
        const part = editFullScoreNote(parts, base, shown, at, updated)!
        return { part, now: page(parts.map((p) => (p.index === at.p ? { ...p, part } : p)), key).shown }
      }
      const { now } = save({ degree: 3, octave: -1, accidental: '', type: note.type, dot: note.dot, rest: false, ornaments: [] })
      const row = now.rows.find((r) => r.index === at.p)!
      const bar = row.measures[at.m] as MeasureArray
      if (bar.map((x) => (x.rest ? 0 : x.degree)).join() !== bar.map((_, i) => (i === at.n ? 3 : 0)).join() || bar[at.n].octave !== -1) wrong.push(`${where}: ${bar.map((x) => x.degree)}`)
      if (Math.abs(bar.reduce((sum, x) => sum + noteBeats(x), 0) - now.barBeats[at.m]) > 1e-6) wrong.push(`${where}: the bar does not add up`)
      const others = (s: FullScore) => JSON.stringify(s.rows.map((r) => r.measures.map((m, i) => (r.index === at.p && i === at.m ? 0 : [Object.entries(m).filter(([k]) => k.startsWith('_')), (m as MeasureArray).map(face)]))))
      if (others(now) !== others(shown)) wrong.push(`${where}: something else changed`)
      if (JSON.stringify(now.barBeats) !== JSON.stringify(shown.barBeats)) wrong.push(`${where}: a bar got another length`)
      const own = parts.find((p) => p.index === at.p)!.part
      if (save({ degree: 0, type: note.type, dot: note.dot, rest: true, ornaments: [] }).part !== own) wrong.push(`${where}: OK without a change`)
      // The part alone reads its new measures back from text
      const { part } = save({ degree: 3, octave: -1, accidental: '', rest: false })
      const back = parseFromText(serializeToText(part.measures, part.keyStr, part.timeStr, '', ''))
      if (back.measures.length !== part.measures.length) wrong.push(`${where}: ${part.measures.length} measures, ${back.measures.length} from the text`)
    }
  }
  assertEq(`${label} (${edited} edits)`, wrong.slice(0, 5), [])
}

console.log('\n── every note, one at a time ──')
const KEYS = ['', 'G', 'Bb', 'F#']
tryAll('blocks of rests, a key change, ties, chords, grace notes', [
  read(0, '笛子', '| 1 2 3:5 4[2] | [3] | 1=G 5 6/ 7/ (1 | 1) - 2. 3/ ||', 'D'),
  read(1, '二胡', '| 1 - 3 - | 0 | 1 2 3 4 | #1 b2 3, 4\' | 1 1 1 1 | 1 - - - ||', 'D'),
  read(2, '大提琴', '| [2] | 1 2 3 4 ||', 'D'),
], KEYS)
tryAll('transposing instruments, one with a key change', [
  read(0, '单簧管', '| 1 2 3 4 | 1=G 1 2 3 4 | 1=B 5 6 7 1\' ||', 'C', -2),
  read(1, '圆号', '| 1 2 3 4 | 0 | 1 2 3 4 ||', 'A', -7),
  read(2, '笛子', '| 1 2 3 4 | 1 2 3 4 | 1 2 3 4 ||', 'D'),
  read(3, '二胡', '| 1 2 3 4 | 1 2 3 4 | 1 2 3 4 ||', 'D'),
], KEYS)
tryAll('a pickup one part comes in after', [
  read(0, '笛子', '| 5 | 1 2 3 4 | 1 2 3 4 ||', 'D'),
  read(1, '二胡', '| 1 2 3 4 | 5 6 7 1 ||', 'D'),
  read(2, '大提琴', '| 1 2 3 4 ||', 'D'),
], KEYS)
tryAll('blocks with a line break and a double line, a meter change, a short part', [
  read(0, '笛子', '| 1 2 3 4 | @6/8 1. 2. | 1. 2. | @3/4 1 2 3 | 1 2 3 | 1 2 3 ||', 'D'),
  read(1, '二胡', '| [6] ||', 'D'),
  read(2, '中阮', '| 1 - - - |\n\n[3] || 1 2 3 ||', 'D'),
  read(3, '单簧管', '| 1 2 3 4 | [2] ||', 'C', -2),
], KEYS)
tryAll('an X and a rest become notes', [
  read(0, '鼓', '| X 0 X/ X/ X | X - 0 X ||', 'C'),
  read(1, '笛子', '| 1 2 3 4 | 1 2 3 4 ||', 'C'),
], ['', 'E'])

console.log('\n── what the edit does ──')
{
  const parts = [read(0, '单簧管', '| 1 2 3 4 ||', 'C', -2), read(1, '笛子', '| 1 2 3 4 ||', 'D'), read(2, '二胡', '| 1 2 3 4 ||', 'D')]
  const { base, shown } = page(parts, 'G')
  const at = { p: 0, m: 0, n: 1 }
  const sound = (s: FullScore) => buildFullPlayback(s).filter((e) => e.partIdx === 0).map((e) => e.midi ?? 0)
  const note = fullScoreNote(parts, base, shown, at)!
  const up = editFullScoreNote(parts, base, shown, at, { ...note, octave: note.octave + 1 })!
  const now = page([{ ...parts[0], part: up }, ...parts.slice(1)], 'G').shown
  assertEq('an octave up on a transposed clarinet is an octave up in sound', sound(now).map((x, i) => x - sound(shown)[i]), [0, 12, 0, 0])
  assertEq('the part keeps its own key and transposition', [up.keyStr, up.transposeSemis], ['C', -2])
  const rest = editFullScoreNote(parts, base, shown, at, { rest: true, degree: 0, accidental: '' })!
  assertEq('a note becomes a rest', (rest.measures[0] as MeasureArray).map((n) => n.rest), [false, true, false, false])
  assertEq('no such part, bar or note', [{ p: 9, m: 0, n: 0 }, { p: 0, m: 9, n: 0 }, { p: 0, m: 0, n: 9 }].map((x) => fullScoreNote(parts, base, shown, x)), [null, null, null])
  const hidden = page(parts.slice(1), '')
  assertEq('a part that is not on the page', fullScoreNote(parts.slice(1), hidden.base, hidden.shown, at), null)
}

console.log('\n── tests/full_score.xml ──')
{
  const parseXml: XmlParser = (t) => new (parseHTML('<html></html>').DOMParser)().parseFromString(t, 'text/xml') as unknown as Document
  const doc = parseXml(readFileSync('tests/full_score.xml', 'utf8'))
  const names = listParts(doc).names
  const { parts } = collectParts({ kind: 'xml', doc } as never, names, {}, [], 'full_score.xml', parseXml)
  tryAll('every note of the fixture', parts, ['', 'F'])
}

console.log(`\nResults: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
