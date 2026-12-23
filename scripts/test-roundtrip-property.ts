// Property test: random scores survive the text editor (Route B) unchanged.
// Each score goes through serializeToText → parseFromText (opening the text editor and pressing
// 应用 without edits) and must come back the same for a player: same measures, same bar lengths,
// same repeat order, same notes sounding at the same beats, same markings, same text.
// Run via: npx tsx scripts/test-roundtrip-property.ts
//   ROUNDTRIP_SCORES=200000   run more scores (a deep check; the default keeps `npm run test` quick)
//   ROUNDTRIP_SEED=12345      start from another seed; a failure prints the seed that replays it:
//                             ROUNDTRIP_SEED=<seed> ROUNDTRIP_SCORES=1 npx tsx scripts/test-roundtrip-property.ts
//   ROUNDTRIP_PRESSES=5       press 应用 up to five times on scores whose text is respelled (see `respelled`)
// What the text form cannot keep is left out of the generator, each case named beside its exclusion:
// the known limits in docs/JIANPU_FORMAT.md (已知限制).

import { serializeToText, parseFromText } from '../src/lib/editor'
import { expandRepeats, buildPlaybackEvents } from '../src/lib/playback'
import { addDirections, classifyDirection } from '../src/lib/directions'
import { barBeatsOf } from '../src/lib/meter'
import { noteBeats } from '../src/lib/duration'
import { sameTiePitch, scoreArcs } from '../src/lib/slurs'
import { isCollapsibleRest, joinsRestRun } from '../src/lib/renderer'
import { ORNAMENTS, allowedOrnaments, withOrnament } from '../src/lib/ornaments'
import type { Articulation, ChordNote, Measure, MeasureArray, NoteObject } from '../src/types/score'

const SCORES = Number(process.env.ROUNDTRIP_SCORES) || 2000
const SEED = Number(process.env.ROUNDTRIP_SEED) || 20261207
// How many times a respelled score is put through 应用 (see `respelled`)
const PRESSES = Number(process.env.ROUNDTRIP_PRESSES) || 1

// mulberry32: a small seeded PRNG, so every score can be rebuilt from its seed
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ── The generator ───────────────────────────────────────────────────────────

type Value = { type: NoteObject['type']; dot: boolean; beats: number }
const v = (type: NoteObject['type'], dot: boolean, beats: number): Value => ({ type, dot, beats })
// 32nd to dotted whole
const VALUES: Value[] = [
  v('32nd', false, 0.125), v('32nd', true, 0.1875), v('16th', false, 0.25), v('16th', true, 0.375),
  v('eighth', false, 0.5), v('eighth', true, 0.75), v('quarter', false, 1), v('quarter', true, 1.5),
  v('half', false, 2), v('half', true, 3), v('whole', false, 4), v('whole', true, 6),
]
// A tie continuation's lengths: whole quarters of a beat only. Known limit (JIANPU_FORMAT.md,
// 已知限制, 连续的短延音): a tie chain whose run ends on a 32nd-note remainder (0.625 beats) has no
// value to fold into, so its later notes are struck again. Never a 32nd, never a dotted 16th.
const TIE_VALUES = VALUES.filter((x) => x.beats % 0.25 === 0 && x.beats <= 4)

// Tuplet groups: N notes of one value, `beats` long; `len` is a short group's tupletLen
type TupletShape = { n: number; values: Value[]; beats: number; len?: number }
const TUPLETS: TupletShape[] = [
  { n: 3, values: [VALUES[4], VALUES[4], VALUES[4]], beats: 1 },                  // ~3 1/ 2/ 3/
  { n: 3, values: [VALUES[6], VALUES[6], VALUES[6]], beats: 2 },                  // ~3 1 2 3
  { n: 3, values: [VALUES[6], VALUES[4]], beats: 1, len: 2 },                     // ~3:2 1 2/
  { n: 5, values: [VALUES[2], VALUES[2], VALUES[2], VALUES[2], VALUES[2]], beats: 1 },
  { n: 2, values: [VALUES[4], VALUES[4]], beats: 1.5 },                           // a duplet in 6/8
]

const KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'F', 'Bb', 'Eb', 'Ab', 'Db']
const TIMES = ['4/4', '3/4', '2/4', '6/8', '3/8', '2/2', '6/4']
const DYNAMICS = ['pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'fp', 'sfp', 'sfz']
// Known limit (JIANPU_FORMAT.md, 已知限制, 「al Coda」「al Fine」字样会变短): the "D.S. al Coda" /
// "D.C. al Fine" labels come back as D.S. / D.C. Only the tag spellings are generated.
const DIRECTIONS = ['Fine', 'D.C.', 'D.S.', 'Segno', 'Coda', 'To Coda']
const ARTICULATIONS: Articulation[] = ['accent', 'staccato', 'tenuto', 'marcato', 'fermata']

type Generated = {
  measures: Measure[]; keyStr: string; timeStr: string; tempoStr: string; titleStr: string
  /**
   * The score holds a tie the text spells as part of another note: a whole-beat tie after a note
   * of its own bar (`5 -` reads back as `5-`) or a tie chain (`5/ 5/ 5/` folds into one longer
   * continuation). Its first text is exact for the music but not the one 应用 settles on: each press
   * may join a little more. One press checks its music only; ROUNDTRIP_PRESSES=5 presses it up to
   * five times, checking the music each time and that the text has stopped changing by the last.
   */
  respelled: boolean
}

function generateScore(seed: number): Generated {
  const rnd = mulberry32(seed)
  const chance = (p: number) => rnd() < p
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1))
  const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]
  const pitchFields = () => ({
    degree: int(1, 7),
    octave: chance(0.05) ? pick([-3, 3]) : chance(0.4) ? pick([-2, -1, 1, 2]) : 0,
    accidental: chance(0.2) ? pick(['#', 'b'] as const) : ('' as const),
  })
  const blank = (value: Value): NoteObject => ({
    degree: 0, octave: 0, type: value.type, dot: value.dot, tie: false, rest: false, accidental: '',
    slurStart: false, slurStop: false,
  })

  const keyStr = pick(KEYS)
  const timeStr = pick(TIMES)
  let key = keyStr
  let bar = barBeatsOf(timeStr)
  // The note a tie continuation would continue: the note right before, across a barline too.
  // Known limit (JIANPU_FORMAT.md, 已知限制, 连续的短延音): a short tie after a rest has no digit
  // to continue and is struck again, so a tie only ever follows a pitched note.
  let prev: NoteObject | null = null
  let prevInTuplet = false
  // The chord of the note being held: any link of a tie chain may name it again
  let heldChord: ChordNote[] | undefined
  const measures: Measure[] = []
  let wedge: 'cresc' | 'dim' | null = null
  let respelled = false

  // 0 to 3 ornaments, those the note may keep. Drawn from a PRNG of their own, so a seed still
  // gives the same notes it gave before there were ornaments
  const orn = mulberry32(seed ^ 0x2f0a11)
  const ornament = (n: NoteObject): NoteObject => {
    if (orn() >= 0.2) return n
    for (let k = 1 + Math.floor(orn() * 3); k > 0; k--) n.ornaments = withOrnament(n.ornaments, ORNAMENTS[Math.floor(orn() * ORNAMENTS.length)].id)
    const kept = allowedOrnaments(n)
    if (kept) n.ornaments = kept
    else delete n.ornaments
    return n
  }
  // A tie continuation of `head`, or a new note / rest / X
  const note = (value: Value, head: NoteObject | null): NoteObject => ornament(bare(value, head))
  const bare = (value: Value, head: NoteObject | null): NoteObject => {
    const n = blank(value)
    if (head) {
      n.tie = true
      n.degree = head.degree
      n.octave = head.octave
      n.accidental = head.accidental
      // Naming no chord carries the held one on; naming the same one is the same sound
      if (heldChord && chance(0.3)) n.chordNotes = heldChord.map((c) => ({ ...c }))
      return n
    }
    heldChord = undefined
    const r = rnd()
    if (r < 0.15) {
      n.rest = true
      if (chance(0.05)) n.articulation = 'fermata'
      return n
    }
    if (r < 0.2) {
      // X: a length and nothing else (an articulation is still written)
      if (chance(0.1)) n.articulation = pick(ARTICULATIONS)
      return n
    }
    Object.assign(n, pitchFields())
    if (chance(0.12)) {
      const chord: ChordNote[] = []
      for (let k = int(1, 2); k > 0; k--) chord.push(pitchFields())
      n.chordNotes = chord
      heldChord = chord
    }
    if (chance(0.1)) n.articulation = pick(ARTICULATIONS)
    if (chance(0.06)) n.graceNote = pitchFields()
    return n
  }
  // What is left after it can still be filled: whole 32nds, or a dotted 32nd and 32nds
  const fits = (beats: number, left: number) => {
    const rest = left - beats
    return rest > -1e-9 && (rest % 0.125 < 1e-9 || rest >= 0.1875 - 1e-9)
  }
  const canContinue = (head: NoteObject | null): head is NoteObject => !!head && !head.rest && head.degree !== 0
  const count = int(1, 10)
  for (let mi = 0; mi < count; mi++) {
    // A run of silent bars as a [N] block
    if (mi > 0 && chance(0.05)) {
      measures.push({ _multiRest: int(2, 5) })
      prev = null
      continue
    }
    const m = [] as unknown as MeasureArray
    if (chance(0.15)) m._repeatStart = true
    if (chance(0.15)) m._repeatEnd = true
    if (chance(0.1)) m._volta = int(1, 3)
    if (mi > 0 && chance(0.08)) {
      key = pick(KEYS.filter((k) => k !== key))
      m._key = key
    }
    if (chance(0.08)) {
      const t = pick(TIMES.filter((t) => barBeatsOf(t) !== bar))
      m._timeSig = t
      bar = barBeatsOf(t)
    }
    if (chance(0.1)) m._dynamic = pick(DYNAMICS)
    if (chance(0.2)) wedge = wedge ? null : pick(['cresc', 'dim'] as const)
    if (wedge) m._wedge = wedge
    // Now and then two on one bar (addDirections keeps one of each kind)
    if (chance(0.08)) m._directions = addDirections([], chance(0.4) ? [pick(DIRECTIONS), pick(DIRECTIONS)] : [pick(DIRECTIONS)])

    if (chance(0.08)) {
      // A silent bar: one whole rest, whatever the meter
      m.push(ornament({ ...blank(VALUES[10]), rest: true }))
      prev = null
    } else {
      let left = bar
      while (left > 1e-9) {
        const tuplet = chance(0.1) ? pick(TUPLETS.filter((t) => fits(t.beats, left))) : undefined
        if (tuplet) {
          tuplet.values.forEach((value, k) => {
            // A tie inside a tuplet is written ~3:2 ( 5 5- ). Known limit (JIANPU_FORMAT.md, 已知限制,
            // 连续的短延音): a tie chain inside a tuplet is struck again, so only a single tie here
            const tieOk = canContinue(prev) && !prev.tie && chance(0.15)
            const n = note(value, tieOk ? prev : null)
            n.tuplet = tuplet.n
            if (k === 0 && tuplet.len) n.tupletLen = tuplet.len
            m.push(n)
            prev = n
            prevInTuplet = true
          })
          left -= tuplet.beats
          continue
        }
        // Known limit (JIANPU_FORMAT.md, 已知限制, 连续的短延音): a tie chain out of a tuplet is struck again
        const tieValues = canContinue(prev) && !(prev.tie && prevInTuplet)
          ? TIE_VALUES.filter((x) => fits(x.beats, left))
          : []
        const tie = tieValues.length > 0 && chance(0.2)
        const value = pick(tie ? tieValues : VALUES.filter((x) => fits(x.beats, left)))
        if (tie && (prev!.tie || (m.length > 0 && value.beats % 1 === 0))) respelled = true
        const n = note(value, tie ? prev : null)
        m.push(n)
        prev = n
        prevInTuplet = false
        left -= value.beats
      }
    }
    measures.push(m)
  }

  // Bars and blocks that start a new line (never the first). A PRNG of its own, as for ornaments
  const lines = mulberry32(seed ^ 0x51c0de)
  for (let i = 1; i < measures.length; i++) if (lines() < 0.12) (measures[i] as MeasureArray)._lineBreak = true

  // Bars and blocks that end with a double line (a repeat end has its own sign). A PRNG of its own
  const twoLines = mulberry32(seed ^ 0xd0b1e)
  for (let i = 0; i + 1 < measures.length; i++) {
    if (twoLines() < 0.12 && !(measures[i] as MeasureArray)._repeatEnd) (measures[i] as MeasureArray)._doubleBar = true
  }

  // Two silent bars side by side are written [2], which reads back as one block: the generator
  // writes them as the block straight away, so both sides count the same measures
  for (let i = 0; i + 1 < measures.length; i++) {
    if (!isCollapsibleRest(measures[i])) continue
    let j = i
    while (joinsRestRun(measures, j + 1)) j++
    if (j === i) continue
    const block: Measure = { _multiRest: j - i + 1 }
    if ((measures[i] as MeasureArray)._lineBreak) block._lineBreak = true
    measures.splice(i, j - i + 1, block)
  }

  addSlurs(measures, rnd)
  return { measures, respelled, keyStr, timeStr, tempoStr: chance(0.5) ? String(int(40, 200)) : '', titleStr: chance(0.3) ? 'Random' : '' }
}

// One slur at a time (the model has no slur numbers): a stop, then maybe the next start on the
// same note. Rests never carry one.
function addSlurs(measures: Measure[], rnd: () => number) {
  const notes = measures.flatMap((m) => (Array.isArray(m) ? Array.from(m) : []))
  const { textTies } = scoreArcs(measures)
  const arcTies = new Set(textTies.values())
  let i = 0
  while (i < notes.length) {
    if (rnd() > 0.15 || notes[i].rest || notes[i].tie) { i++; continue }
    const span = 1 + Math.floor(rnd() * 6)
    const j = i + span
    if (j >= notes.length) break
    const start = notes[i]
    const stop = notes[j]
    if (stop.rest || stop.tie) { i++; continue }
    // Known limit (JIANPU_FORMAT.md, 已知限制, 一次只有一条弧线): a slur that ends between a tie's
    // two notes cannot nest with the tie's arc and is left out of the text. Ending on a tie's
    // first note is that case, a tie written as dashes included: `( 1 5. ) -` reads back as a
    // half note and an eighth tied in an arc, `( 1 ( 5- ) 5/ )`, and the slur goes on the next 应用
    if (j + 1 < notes.length && notes[j + 1].tie) { i++; continue }
    // Known limit (JIANPU_FORMAT.md, 已知限制, 只括两个相同音的连线会读成延音线; ADR 0001): an arc
    // around exactly two written notes of one pitch is a tie. Ties written as dashes are no notes.
    const between = notes.slice(i + 1, j)
    if (sameTiePitch(start, stop) && start.degree !== 0 && between.every((n) => n.tie && !arcTies.has(n))) { i++; continue }
    start.slurStart = true
    stop.slurStop = true
    i = rnd() < 0.3 ? j : j + 1
  }
}

// Known limit (JIANPU_FORMAT.md, 已知限制, 跨小节的延音链): the text has one arc for a held note, so a
// chain of ties can put a digit in only one bar after the held note's. A bar needs a digit when
// dashes cannot write its links: they do not add up to whole beats, or one is in a tuplet. Left
// out: a chain with two later bars that need one; and a chain with one, and a link in the held
// note's bar that no dash writes, when the held note and its bar's links are not one value plus
// whole-beat dashes (0.625 beats; a tuplet, unless only the held note is in it and whole beats follow)
function beyondText(measures: Measure[]): boolean {
  type Link = { n: NoteObject; bar: number }
  const chains: Link[][] = []
  let chain: Link[] | null = null
  measures.forEach((m, bar) => {
    if (!Array.isArray(m)) { chain = null; return }
    for (const n of m as NoteObject[]) {
      if (n.tie && chain) chain.push({ n, bar })
      else if (n.rest) chain = null
      else chains.push(chain = [{ n, bar }])
    }
  })
  const inTuplet = (links: Link[]) => links.some((l) => !!l.n.tuplet)
  const beatsOf = (links: Link[]) => links.reduce((s, l) => s + noteBeats(l.n), 0)
  const spellable = (beats: number) => beats % 1 === 0 || VALUES.some((x) => x.beats === beats || x.beats === beats % 1)
  const dashes = (links: Link[]) => !inTuplet(links) && beatsOf(links) % 1 === 0
  return chains.some(([head, ...links]) => {
    const inBar = (bar: number) => links.filter((l) => l.bar === bar)
    const later = [...new Set(links.map((l) => l.bar))].filter((bar) => bar !== head.bar && !dashes(inBar(bar)))
    if (later.length === 0) return false
    if (later.length > 1) return true
    const own = inBar(head.bar)
    if (dashes(own)) return false
    return inTuplet([head, ...own]) || !spellable(beatsOf([head, ...own]))
  })
}

// ── What a player would notice ──────────────────────────────────────────────

const r6 = (x: number) => Math.round(x * 1e6) / 1e6
const lengths = (ms: Measure[]) => ms.map((m) => (Array.isArray(m) ? r6(m.reduce((s, n) => s + noteBeats(n), 0)) : `[${m._multiRest}]`))
const order = (ms: Measure[]) => expandRepeats(ms).map((e) => e.measureIdx)
const events = (ms: Measure[], key: string, time: string) =>
  buildPlaybackEvents(expandRepeats(ms), ms, key, time)
    .map((e) => [r6(e.startBeat), r6(e.durBeats), e.midi])
    .sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)
// A direction compared by what it does
const markings = (ms: Measure[]) => ms.map((m) => {
  if (!Array.isArray(m)) return null
  const a = m as MeasureArray
  return [!!a._repeatStart, !!a._repeatEnd, a._volta ?? null, a._key ?? null, a._timeSig ?? null,
    a._dynamic || null, a._wedge || null, (a._directions ?? []).map(classifyDirection)]
})

// The bars and blocks that start a new line
const lineBreaks = (ms: Measure[]) => ms.flatMap((m, i) => ((m as MeasureArray)._lineBreak ? [i] : []))

// The bars and blocks that end with a double line
const doubleBars = (ms: Measure[]) => ms.flatMap((m, i) => ((m as MeasureArray)._doubleBar ? [i] : []))

// Every ornament with the bar and the beat its note starts at
const ornaments = (ms: Measure[]) => ms.flatMap((m, mi) => {
  if (!Array.isArray(m)) return []
  let beat = 0
  return (m as NoteObject[]).flatMap((n) => {
    const at = r6(beat)
    beat += noteBeats(n)
    return n.ornaments ? [[mi, at, n.tie, n.ornaments]] : []
  })
})

/** Every difference between the score and what 应用 makes of its text; empty when none */
function roundTripDiffs(score: Generated): { text: string; diffs: string[] } {
  const diffs: string[] = []
  const same = (label: string, got: unknown, want: unknown) => {
    const g = JSON.stringify(got)
    const w = JSON.stringify(want)
    if (g !== w) diffs.push(`${label}\n      before: ${w}\n      after:  ${g}`)
  }
  const write = (s: Generated | ReturnType<typeof parseFromText>) => serializeToText(s.measures, s.keyStr, s.timeStr, s.tempoStr, s.titleStr)
  const text = write(score)
  // Every press must keep the music, and any other score's text must come back at once. A respelled
  // score's text is checked only when it gets more presses than one: it must then have settled
  const presses = score.respelled ? PRESSES : 1
  let written = text
  for (let press = 1; press <= presses; press++) {
    const back = parseFromText(written)
    const after = press > 1 ? ` (应用 #${press})` : ''
    same(`header${after}`, [back.keyStr, back.timeStr, back.tempoStr, back.titleStr], [score.keyStr, score.timeStr, score.tempoStr, score.titleStr])
    same(`measure count${after}`, back.measures.length, score.measures.length)
    same(`measure lengths (beats)${after}`, lengths(back.measures), lengths(score.measures))
    same(`repeat order (expandRepeats)${after}`, order(back.measures), order(score.measures))
    same(`playback events (start, length, pitch)${after}`, events(back.measures, back.keyStr, back.timeStr), events(score.measures, score.keyStr, score.timeStr))
    same(`markings${after}`, markings(back.measures), markings(score.measures))
    same(`ornaments${after}`, ornaments(back.measures), ornaments(score.measures))
    same(`line breaks${after}`, lineBreaks(back.measures), lineBreaks(score.measures))
    same(`double barlines${after}`, doubleBars(back.measures), doubleBars(score.measures))
    if (diffs.length > 0) break
    const again = write(back)
    if (again === written) break
    if (press === presses && !(score.respelled && presses === 1)) same(`text written again${after}`, again, written)
    written = again
  }
  return { text, diffs }
}

// ── Run ─────────────────────────────────────────────────────────────────────

const started = Date.now()
let failed = 0
let beyond = 0
for (let i = 0; i < SCORES; i++) {
  const seed = SEED + i
  const score = generateScore(seed)
  if (beyondText(score.measures)) { beyond++; continue }
  const { text, diffs } = roundTripDiffs(score)
  if (diffs.length === 0) continue
  failed++
  if (failed <= 3) {
    console.log(`  ✗ seed ${seed}: ${diffs.length} difference(s) after 应用`)
    for (const d of diffs) console.log(`    - ${d}`)
    console.log(`    text:\n${text.split('\n').map((l) => `      ${l}`).join('\n')}`)
    console.log(`    replay: ROUNDTRIP_SEED=${seed} ROUNDTRIP_SCORES=1 npx tsx scripts/test-roundtrip-property.ts`)
  }
}
const secs = ((Date.now() - started) / 1000).toFixed(1)
if (failed === 0) console.log(`  ✓ ${SCORES} random scores (seeds ${SEED}–${SEED + SCORES - 1}) unchanged by 应用 (${secs}s)`)
console.log(`  ${beyond} left out: a tie chain past what the text can say (beyondText)`)
console.log(`\nResults: ${SCORES - failed - beyond} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
