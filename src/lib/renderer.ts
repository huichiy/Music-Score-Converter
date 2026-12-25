import type { ChordNote, Measure, MeasureArray, NoteObject, Ornament } from '@/types/score'
import { isUnpitched } from '../types/score'
import type { FullRow } from './fullScore'
import type { ScoreGrid } from './scoreGrid'
import { parseMeter } from './meter'
import { scoreArcs } from './slurs'
import { noteBeats, tupletFactor } from './duration'
import { classifyDirection } from './directions'
import { allowedOrnaments } from './ornaments'

export const RENDER_CONFIG = {
  noteWidths: {
    whole: 160, half: 80, quarter: 40,
    eighth: 30, '16th': 16, '32nd': 14,
  } as Record<string, number>,
  lineHeight: 80,
  paddingTopWithTempo: 100,
  paddingTopDefault: 80,
  startX: 20,
  fontSize: 18,
  minWidth: 300,
  padding: 40,
  repeatSignWidth: 12,
  multiRestMaxWidth: 160,
}

// Width of one digit at font-size 18 (Inter digits are ~0.6em): where a duration dot goes, how long a rest's underline is
export const DIGIT_WIDTH = 18 * 0.6
// "1=D" label for a mid-piece key change, drawn before the measure like the time sig
export const KEY_SIG_WIDTH = 32
// Room for a mid-piece time signature label: "3/4" takes 24px, "12/8" ran into the first note
export const timeSigWidthOf = (ts: string | undefined) => ts ? 24 + Math.max(0, ts.length - 3) * 8 : 0
// Room for a tempo change's label, "♩=96"
export const tempoWidthOf = (bpm: number | undefined) => bpm ? Math.ceil(16 + 8.5 * (String(bpm).length + 1)) : 0
// Room a grace note takes in front of its main note (+ extra when it carries an accidental)
const GRACE_ROOM = 14
const GRACE_ACCIDENTAL_ROOM = 4
// A note with an accidental (or a chord stack with one) draws it at +2 and the digit at +10, so the
// accidental never touches the barline; the note is that much wider
const ACCIDENTAL_ROOM = 8
// A slur continued onto a new line starts here, right of the measure number it would otherwise run through
const SLUR_CONTINUE_DX = 22
// A tie arc leaves the right of its first digit and lands on the left of the digit it continues
const TIE_START_DX = 8
const TIE_END_DX = 3
// A hairpin reaches baseline + 35; the next line's volta bracket sits at its baseline - 44
const HAIRPIN_CLEARANCE = 8
// How far below the baseline a line reaches (chord stacks aside): to its beams, its dynamics or a hairpin
const LINE_REACH = 14
const LINE_REACH_DYNAMIC = 27
const LINE_REACH_HAIRPIN = 37

// Inter is only guaranteed on the page, not inside an exported <img>: without
// fallbacks the PNG/JPEG export renders the whole score in the default serif
export const FONT_FAMILY = "Inter, system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif"

export const SVG_COLORS = { dark: '#FFFFFF', light: '#0A0A0A' } as const

export function svgColorOf(isDark?: boolean): string {
  const dark = isDark ?? (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark')
  return dark ? SVG_COLORS.dark : SVG_COLORS.light
}

// The Segno / Coda box, and the space kept between it and whatever it rests above
const SIGN_SIZE = 14
const SIGN_GAP = 2
// Heights above the baseline. The sign rests where the direction text does and lifts over the notes'
// marks. Its top has to stay at 52, or a little lower under a hairpin of the line above (which reaches
// 53), a volta line (44) or the header; a bar that needs more moves its line down by the difference (headroom)
const SIGN_REST = 20
const SIGN_TOP = 52
const SIGN_TOP_HAIRPIN = 50
const SIGN_TOP_LOW = 43
// A volta line (baseline - 44) under the header's text on the first line moves that whole line down this much
const VOLTA_UNDER_HEADER = 4
// The word labels (11px italic): their height, their resting baseline, and on a bar with several
// directions the width reckoned per letter, the gap between two and the step from one line to the next
const WORDS_HEIGHT = 9
const WORDS_LINE = 11
const WORDS_REST = 20
const WORDS_CHAR_WIDTH = 6
const WORDS_GAP = 8
const WORDS_SQUEEZE = 0.75 // narrower than this share of their width, words are unreadable
// How far above the baseline each mark reaches at most (see the drawing code of each)
const ARTICULATION_REACH = 29
const TUPLET_LINE_REACH = 28.5
const TUPLET_DIGIT_REACH = 32
const SLUR_REACH = 36
const TIE_REACH = 28
// For the labels above a line: where their baselines are, and how far the marks under them reach
const LABEL_REACH = 32
const NUMBER_REACH = 30
// The 10px digits of either reach this far above their baseline
const LABEL_HEIGHT = 7.5
const ARC_HALF_STROKE = 0.6
// Each articulation's ink around the point renderArticulation puts it at (20 above the baseline, 6 more
// per octave dot): half its width, and how far above that point its foot and its top are
const ARTICULATION_INK: Record<string, { half: number; foot: number; top: number }> = {
  accent: { half: 4, foot: 0.5, top: 7 },
  staccato: { half: 1.5, foot: 0.5, top: 3.5 },
  tenuto: { half: 3.6, foot: 1.4, top: 2.6 },
  marcato: { half: 4, foot: 4, top: 9 },
  fermata: { half: 6, foot: 0, top: 4 },
}

// 笛子装饰音: where each goes and the box it is drawn in. `above` marks stack over the digit in the
// table's order (ornaments.ts), from STACK_FOOT or higher to clear dots and articulation, 剁音 last; `before` and
// `after` ones stand beside it, their foot fixed. renderOrnaments, the note's room, aboveOfNote and
// marksOfNote all read this one table
const ORNAMENT_INK: Record<Ornament, { w: number; h: number; side?: 'before' | 'after'; foot?: number }> = {
  trill: { w: 9, h: 8 },
  dieyin: { w: 10, h: 10 },
  dayin: { w: 10, h: 10 },
  mordent: { w: 12, h: 5 },
  flutter: { w: 7, h: 7 },
  slideUp: { w: 8, h: 8, side: 'before', foot: 3 },
  slideDown: { w: 8, h: 8, side: 'before', foot: 3 },
  runUp: { w: 10, h: 14, side: 'before', foot: 0 },
  runDown: { w: 10, h: 14, side: 'before', foot: 0 },
  duoyin: { w: 8, h: 10 },
  zengyin: { w: 7, h: 8, side: 'after', foot: 9 },
  feizhi: { w: 10, h: 10 },
  tongueT: { w: 6, h: 7 },
  tongueK: { w: 6, h: 7 },
  tongueTK: { w: 11, h: 7 },
  harmonic: { w: 6, h: 6 },
  breath: { w: 6, h: 8, side: 'after', foot: 17 },
}
// What an above mark prints when it is a character; the others are drawn
const ORNAMENT_CHARS: Partial<Record<Ornament, string>> = {
  trill: 'tr', dieyin: '又', dayin: '丁', feizhi: '飞', tongueT: 'T', tongueK: 'K', tongueTK: 'TK',
}
const STACK_FOOT = 17 // the digit reaches about 13
const STACK_GAP = 1.5
// Before marks start this far into the slot: at a bar's start they would stand on the barline
const BEFORE_GAP = 2.5
// Between the two thin lines of a double barline
export const DOUBLE_BAR_GAP = 4
// A repeat end's dots and lines stand inside its bar's last slot: after marks keep left of them
const REPEAT_END_KEEP = 10
// A slur, tie arc or tuplet bracket over a note with ornaments goes this far above the highest one
// (a bracket's end hooks hang 5 below its line), and then reaches this much higher than its own base
const ARC_OVER = 2
const ARC_AIR = 0.5 // an arc's end closer than this to a mark beside it touches it
const TUPLET_OVER = 6
const SLUR_BASE = 30
const TIE_BASE = 24
const TUPLET_BASE = 28

export function escapeSVG(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// "♩=96". The note is drawn: few fonts have the sign, and an exported picture shows whatever it finds
function renderTempo(els: string[], x: number, y: number, bpm: number, color: string): void {
  els.push(`<g class="jn-tempo"><ellipse cx="${x + 5}" cy="${y - 2}" rx="3" ry="2.2" transform="rotate(-20 ${x + 5} ${y - 2})" fill="${color}"/>`
    + `<line x1="${x + 7.6}" y1="${y - 2.8}" x2="${x + 7.6}" y2="${y - 12}" stroke="${color}" stroke-width="1"/>`
    + `<text x="${x + 10}" y="${y}" font-family="${FONT_FAMILY}" font-size="13" font-weight="600" fill="${color}">=${bpm}</text></g>`)
}

// A measure that is nothing but one whole rest — drawn as a row of `0`s
export function isWholeRestMeasure(m: Measure): boolean {
  return Array.isArray(m) && m.length === 1 && m[0].rest && m[0].type === 'whole'
}

// Whole-rest measures that may merge into a [N] block. One that carries ANY
// marking must stay a real measure or the marking vanishes: volta bracket,
// time/key label, repeat signs, dynamic, hairpin, D.C./Fine text, an ornament on the rest.
// editor.ts (computeOrigIdxMap, serializer) imports this instead of keeping
// its own copy — the two must agree exactly or the data-m index space drifts.
export function isCollapsibleRest(m: Measure): boolean {
  if (!isWholeRestMeasure(m)) return false
  const a = m as MeasureArray
  return a._volta === undefined && !a._timeSig && !a._key && !a._tempo
    && !a._repeatStart && !a._repeatEnd && !a._doubleBar && !a._dynamic && !a._wedge && !a._directions?.length
    && !a[0].ornaments?.length
}

// Whether measures[i] goes on a run of silent bars started before it: a collapsible rest that does
// not start a new line. The one place that says a line break cuts a run
export function joinsRestRun(measures: Measure[], i: number): boolean {
  return i < measures.length && isCollapsibleRest(measures[i]) && !(measures[i] as MeasureArray)._lineBreak
}

// Collapse runs of 2+ collapsible rests into { _multiRest: N }. `first[k]` is
// the index in the INPUT array of output item k's first measure (a parsed
// `[N]` block is one input entry, a collapsed run is N) — the shared index
// space for data-rest-m and the text editor's restMeasureIdx.
export function collapseRestRunsIndexed(measures: Measure[]): { items: Measure[]; first: number[] } {
  const items: Measure[] = []
  const first: number[] = []
  let i = 0
  while (i < measures.length) {
    first.push(i)
    if (isCollapsibleRest(measures[i])) {
      let run = 1
      while (joinsRestRun(measures, i + run)) run++
      const block: Measure = { _multiRest: run }
      if ((measures[i] as MeasureArray)._lineBreak) block._lineBreak = true
      items.push(run >= 2 ? block : measures[i])
      i += run
    } else {
      items.push(measures[i])
      i++
    }
  }
  return { items, first }
}

export function collapseRestRuns(measures: Measure[]): Measure[] {
  return collapseRestRunsIndexed(measures).items
}

// Index of the first measure of the collapsible-rest run that contains
// measures[i] (i itself for a lone rest)
export function restRunStart(measures: Measure[], i: number): number {
  let s = i
  while (s > 0 && joinsRestRun(measures, s) && isCollapsibleRest(measures[s - 1])) s--
  return s
}

function getBeamingLines(type: string): number {
  if (type === 'eighth') return 1
  if (type === '16th') return 2
  if (type === '32nd') return 3
  return 0
}

export function renderHeader(
  els: string[], maxWidth: number, startX: number, color: string,
  titleStr: string, keyStr: string, timeStr: string, tempoStr: string,
): void {
  els.push(`<text x="${maxWidth / 2}" y="30" font-family="${FONT_FAMILY}" font-size="24" font-weight="600" fill="${color}" text-anchor="middle">${escapeSVG(titleStr)}</text>`)
  // The first staff sits at y = 100 / 120 and its measure number at baseline - 30: the key and tempo
  // lines stay above that (they used to be drawn right on top of it)
  els.push(`<text x="${startX}" y="54" font-family="${FONT_FAMILY}" font-size="14" font-weight="500" fill="${color}">Key: 1=${escapeSVG(keyStr)}   Time: ${escapeSVG(timeStr)}</text>`)
  if (tempoStr) {
    els.push(`<text x="${startX}" y="71" font-family="${FONT_FAMILY}" font-size="13" fill="${color}">Tempo: ${escapeSVG(tempoStr)}</text>`)
  }
}

export function renderBarlineSpan(els: string[], x: number, y1: number, y2: number, color: string, isFinal: boolean): void {
  els.push(`<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${color}" stroke-width="1"/>`)
  if (isFinal) {
    els.push(`<line x1="${x + 4}" y1="${y1}" x2="${x + 4}" y2="${y2}" stroke="${color}" stroke-width="3"/>`)
  }
}

export function renderRepeatStartLines(els: string[], x: number, y1: number, y2: number, color: string): void {
  els.push(`<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${color}" stroke-width="3"/>`)
  els.push(`<line x1="${x + 4}" y1="${y1}" x2="${x + 4}" y2="${y2}" stroke="${color}" stroke-width="1"/>`)
}

export function renderRepeatEndLines(els: string[], x: number, y1: number, y2: number, color: string): void {
  els.push(`<line x1="${x - 4}" y1="${y1}" x2="${x - 4}" y2="${y2}" stroke="${color}" stroke-width="1"/>`)
  els.push(`<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${color}" stroke-width="3"/>`)
}

export function renderRepeatDots(els: string[], cx: number, y: number, color: string): void {
  els.push(`<circle cx="${cx}" cy="${y - 7}" r="2" fill="${color}"/>`)
  els.push(`<circle cx="${cx}" cy="${y - 1}" r="2" fill="${color}"/>`)
}

export function renderBarline(els: string[], x: number, y: number, color: string, isFinal: boolean): void {
  renderBarlineSpan(els, x, y - 15, y + 5, color, isFinal)
}

function renderRepeatStart(els: string[], x: number, y: number, color: string): void {
  renderRepeatStartLines(els, x, y - 15, y + 5, color)
  renderRepeatDots(els, x + 8, y, color)
}

function renderRepeatEnd(els: string[], x: number, y: number, color: string): void {
  renderRepeatDots(els, x - 8, y, color)
  renderRepeatEndLines(els, x, y - 15, y + 5, color)
}

// One dot per octave, stacked 6px apart. Deliberately NOT capped at 2: a
// 大提琴 / 革胡 / 大阮 part sits three octaves below the tonic often enough that
// capping silently drew the wrong pitch (a C2 looked like a mid-register note).
// Beam underlines sit at y + 4 per line, so below-dots start under the last one
// (a 16th's 2nd / a 32nd's 3rd line used to cut through the first dot).
function renderOctaveDots(els: string[], cx: number, y: number, octave: number, color: string, beamLines = 0): void {
  const belowStart = y + 10 + Math.max(0, beamLines - 1) * 4
  for (let i = 0; i < Math.abs(octave); i++) {
    const cy = octave > 0 ? y - 18 - i * 6 : belowStart + i * 6
    els.push(`<circle cx="${cx}" cy="${cy}" r="1.5" fill="${color}"/>`)
  }
}

// Beam group length in quarter-beats. Simple meters beam per beat (4 / beat
// type); compound meters (6/8, 9/8, 12/8) beam per dotted beat, i.e. 3 eighths.
function beamGroupLength(beats: number, beatType: number): number {
  return beatType === 8 && beats % 3 === 0 ? 1.5 : 4 / beatType
}

// Which beam group a position (in quarter-beats) falls into. Tuplet durations
// are inexact floats (6 sixteenth-sextuplets sum to 0.9999999999999999), so a
// note exactly on a group boundary must not floor into the previous group.
function beamGroupOf(pos: number, groupLen: number): number {
  return Math.floor(pos / groupLen + 1e-9)
}

// `slotX`..`slotEnd` is what the note takes of the line, `x`..its ornaments' rooms left out: a connected
// underline runs to the slot's edges, one that begins or ends here stays with the note itself.
// naturalWidth = noteWidth before line stretching: an underline that ends here
// keeps that length, so a stretched lone eighth doesn't look beamed to its neighbour
function renderBeamingUnderlines(
  els: string[], measure: MeasureArray, j: number,
  slotX: number, x: number, slotEnd: number, naturalWidth: number, currentY: number,
  cumulative: number[], beamGroup: number, color: string,
): void {
  const linesCnt = getBeamingLines(measure[j].type)
  for (let l = 1; l <= linesCnt; l++) {
    const noteBeat = beamGroupOf(cumulative[j], beamGroup)
    const prevBeat = j > 0 ? beamGroupOf(cumulative[j - 1], beamGroup) : -1
    const nextBeat = j < measure.length - 1 ? beamGroupOf(cumulative[j + 1], beamGroup) : -1
    const connectLeft = j > 0 && getBeamingLines(measure[j - 1].type) >= l && prevBeat === noteBeat
    const connectRight = j < measure.length - 1 && getBeamingLines(measure[j + 1].type) >= l && nextBeat === noteBeat
    const x1 = connectLeft ? slotX : x + 2
    const x2 = connectRight ? slotEnd : x + naturalWidth - 2
    els.push(`<line x1="${x1}" y1="${currentY + l * 4}" x2="${x2}" y2="${currentY + l * 4}" stroke="${color}" stroke-width="1"/>`)
  }
}

// Beats a note lasts beyond its own digit, drawn as dashes (0s for a rest). A dotted whole is
// 6 beats: the digit plus 5, not plus 3. The dash drawing and the "no duration dot" test both
// read this, so they cannot disagree.
export function extraBeatsOf(note: NoteObject): number {
  if (note.type === 'whole') return note.dot ? 5 : 3
  if (note.type === 'half') return note.dot ? 2 : 1
  return 0
}

function renderExtensionDashes(
  els: string[], note: NoteObject, currentX: number,
  numXOffset: number, noteWidth: number, currentY: number, color: string,
  dashXs?: number[],
): number {
  const extraBeats = extraBeatsOf(note)
  if (extraBeats > 0) {
    const dashStep = (noteWidth - numXOffset) / (extraBeats + 1)
    for (let b = 1; b <= extraBeats; b++) {
      const extChar = note.rest ? '0' : '-'
      const dx = dashXs ? dashXs[b - 1] : currentX + numXOffset + b * dashStep
      els.push(`<text x="${dx}" y="${currentY}" font-family="${FONT_FAMILY}" font-size="18" fill="${color}">${extChar}</text>`)
    }
  }
  return extraBeats
}

function renderMultiRestBracket(
  els: string[], currentX: number, currentY: number,
  N: number, blockW: number, color: string,
): number {
  const lineY = currentY - 8
  const lx1 = currentX + 4
  const lx2 = currentX + blockW - 4
  const midX = (lx1 + lx2) / 2
  els.push(`<line x1="${lx1}" y1="${lineY}" x2="${lx2}" y2="${lineY}" stroke="${color}" stroke-width="3"/>`)
  els.push(`<line x1="${lx1}" y1="${lineY - 5}" x2="${lx1}" y2="${lineY + 5}" stroke="${color}" stroke-width="2"/>`)
  els.push(`<line x1="${lx2}" y1="${lineY - 5}" x2="${lx2}" y2="${lineY + 5}" stroke="${color}" stroke-width="2"/>`)
  els.push(`<text x="${midX}" y="${lineY - 7}" font-family="${FONT_FAMILY}" font-size="12" font-weight="600" fill="${color}" text-anchor="middle">${N}</text>`)
  return blockW
}

function renderArticulation(els: string[], cx: number, y: number, kind: string, color: string, octave: number): void {
  // One octave dot per 6px, uncapped like the dots themselves: the mark rides above the topmost one
  const yAbove = y - 20 - 6 * Math.max(0, octave)
  if (kind === 'accent') {
    els.push(`<text x="${cx}" y="${yAbove}" font-family="${FONT_FAMILY}" font-size="11" font-weight="600" fill="${color}" text-anchor="middle">&gt;</text>`)
  } else if (kind === 'staccato') {
    els.push(`<circle cx="${cx}" cy="${yAbove - 2}" r="1.5" fill="${color}"/>`)
  } else if (kind === 'tenuto') {
    els.push(`<line x1="${cx - 3}" y1="${yAbove - 2}" x2="${cx + 3}" y2="${yAbove - 2}" stroke="${color}" stroke-width="1.2" stroke-linecap="round"/>`)
  } else if (kind === 'marcato') {
    els.push(`<text x="${cx}" y="${yAbove}" font-family="${FONT_FAMILY}" font-size="12" font-weight="700" fill="${color}" text-anchor="middle">^</text>`)
  } else if (kind === 'fermata') {
    els.push(`<path d="M ${cx - 6},${yAbove} Q ${cx},${yAbove - 7} ${cx + 6},${yAbove}" fill="none" stroke="${color}" stroke-width="1.2"/>`)
    els.push(`<circle cx="${cx}" cy="${yAbove - 2}" r="1.2" fill="${color}"/>`)
  }
}

// Where a grace note's digit sits in its room
const graceDigitOffset = (g: { accidental: string }) => g.accidental ? 7 : 3

function renderGraceNote(els: string[], x: number, y: number, g: { degree: number; octave: number; accidental: string }, color: string): void {
  // Small grace note drawn inside the room graceRoomOf() reserved at the main note's left edge `x`.
  // It used to hang 10px LEFT of x, which on a bar's first note is the previous measure (or the margin).
  const gx = x
  const gy = y - 4
  const offset = graceDigitOffset(g)
  if (g.accidental) {
    els.push(`<text x="${gx + 1}" y="${gy - 5}" font-family="${FONT_FAMILY}" font-size="7" fill="${color}">${g.accidental}</text>`)
  }
  els.push(`<text x="${gx + offset}" y="${gy}" font-family="${FONT_FAMILY}" font-size="11" font-style="italic" fill="${color}">${g.degree}</text>`)
  // Octave dots for the grace note — one per octave (5px apart, the glyph is
  // smaller than a melody note). Previously drew at most one, so a 倚音 two
  // octaves out was already displayed at the wrong pitch.
  for (let d = 0; d < Math.abs(g.octave); d++) {
    const cy = g.octave > 0 ? gy - 11 - d * 5 : gy + 4 + d * 5
    els.push(`<circle cx="${gx + offset + 3}" cy="${cy}" r="1.2" fill="${color}"/>`)
  }
}

function renderVoltaBracket(
  els: string[], x1: number, x2: number, y: number,
  num: number, drawHead: boolean, color: string, labelShift = 0,
): void {
  const vy = y - 44
  els.push(`<g class="jn-volta">`)
  els.push(`<line x1="${x1}" y1="${vy}" x2="${x2}" y2="${vy}" stroke="${color}" stroke-width="1"/>`)
  if (drawHead) {
    els.push(`<line x1="${x1}" y1="${vy}" x2="${x1}" y2="${vy + 8}" stroke="${color}" stroke-width="1"/>`)
    // At a line start the label would sit on the measure number (same height, x = 20): labelShift is that number's width
    els.push(`<text x="${x1 + 4 + labelShift}" y="${vy + 12}" font-family="${FONT_FAMILY}" font-size="10" font-style="italic" fill="${color}">${num}.</text>`)
  }
  els.push(`</g>`)
}

// Returns what it drew, for `above`. The digit takes 12px of the bracket: a group with less than that
// (32nds beside a three-digit measure number) gets the digit alone, never lines drawn backwards
// `over`: the highest ornament (or, with a tie in the group, arc) under it, which its line and end hooks go above
function renderTupletBracket(els: string[], x1: number, x2: number, y: number, n: number, color: string, over = 0): Above[] {
  const lift = Math.max(TUPLET_BASE, over + TUPLET_OVER) - TUPLET_BASE
  const by = y - TUPLET_BASE - lift
  const mid = Math.max((x1 + x2) / 2, x1 + 3)
  const drawn: Above[] = [{ x1: mid - 6, x2: mid + 6, rise: TUPLET_DIGIT_REACH + lift }]
  els.push(`<g class="jn-tuplet">`)
  if (x2 - x1 >= 12) {
    els.push(`<line x1="${x1}" y1="${by}" x2="${mid - 6}" y2="${by}" stroke="${color}" stroke-width="1"/>`)
    els.push(`<line x1="${mid + 6}" y1="${by}" x2="${x2}" y2="${by}" stroke="${color}" stroke-width="1"/>`)
    els.push(`<line x1="${x1}" y1="${by}" x2="${x1}" y2="${by + 5}" stroke="${color}" stroke-width="1"/>`)
    els.push(`<line x1="${x2}" y1="${by}" x2="${x2}" y2="${by + 5}" stroke="${color}" stroke-width="1"/>`)
    drawn.push({ x1, x2, rise: TUPLET_LINE_REACH + lift })
  }
  els.push(`<text x="${mid}" y="${by + 3.5}" font-family="${FONT_FAMILY}" font-size="10" font-style="italic" fill="${color}" text-anchor="middle">${n}</text>`)
  els.push(`</g>`)
  return drawn
}

// What a note draws, as predicates both the drawing and the width/extent maths read
// (a second copy is how a stale `accidental` on a rest once took up width it never drew)
const drawsGrace = (n: NoteObject) => !!n.graceNote && !n.rest && !n.tie
// `redrawn`: a tie continuation drawn as its digit or X again (slurs.ts, isDrawnTie), which is a
// pitch like any other: octave dots yes, accidental and grace note no (a tie repeats neither)
const drawsOctaveDots = (n: NoteObject, redrawn = false) => !n.rest && (!n.tie || redrawn) && !isUnpitched(n)

// Room reserved in front of a note for its grace note, inside the note's own width
function graceRoomOf(note: NoteObject): number {
  return drawsGrace(note) ? GRACE_ROOM + (note.graceNote!.accidental ? GRACE_ACCIDENTAL_ROOM : 0) : 0
}

// An accidental on the note OR on any chord row opens the accidental column for the whole stack,
// so every digit of a double stop lines up. A tie draws no accidentals; a rest draws nothing.
function hasStackAccidental(note: NoteObject): boolean {
  if (note.rest || note.tie) return false
  return !!note.accidental || !!note.chordNotes?.some(cn => !!cn.accidental)
}

// Where the digit sits from the note's left edge: right of its grace room and accidental column
export const digitOffsetOf = (note: NoteObject) => graceRoomOf(note) + (hasStackAccidental(note) ? 10 : 2)

// The first digit a note draws, its grace note's included
const firstDigitOf = (note: NoteObject) => drawsGrace(note) ? graceDigitOffset(note.graceNote!) : digitOffsetOf(note)

interface ChordRow { cn: ChordNote; y: number }

// Where a note's chord rows go, as baseline offsets, and how far down the stack reaches.
// renderNote draws from this and chordExtent reads `height`, so the next line and the dynamic
// always move by exactly what was drawn. A rest has no rows (an edited-away note can still carry
// stale chordNotes). Rows are 16px apart; octave dots need 6px per dot so they land in the gap
// between digits instead of on the neighbouring row. Beam underlines (4px each) would run through
// the first row, and so would the main note's own low-octave dots (first one at +10): start below both.
function chordRowsOf(note: NoteObject, redrawn = false): { rows: ChordRow[]; height: number } {
  if (note.rest || !note.chordNotes || note.chordNotes.length === 0) return { rows: [], height: 0 }
  let y = getBeamingLines(note.type) * 4
  if (drawsOctaveDots(note, redrawn) && note.octave < 0) y += -note.octave * 6 + 4
  const rows: ChordRow[] = []
  for (const cn of note.chordNotes) {
    // A tie's rows are "-": no octave, so no room for dots
    const dash = note.tie && !redrawn
    const above = dash ? 0 : Math.max(0, cn.octave)
    const below = dash ? 0 : Math.max(0, -cn.octave)
    y += 16 + above * 6
    rows.push({ cn, y })
    y += below * 6
  }
  return { rows, height: y }
}

function renderNote(
  els: string[], note: NoteObject, currentX: number, currentY: number,
  color: string, mIdx: number, nIdx: number, redrawn = false, partIndex?: number,
): number {
  const graceRoom = graceRoomOf(note)
  const colX = currentX + graceRoom
  const numXOffset = digitOffsetOf(note)
  // A tie is a "-" unless it is not a whole number of beats: then it is its digit again (`redrawn`)
  const dash = note.tie && !redrawn
  const displayStr = dash ? '-' : note.rest ? '0' : note.degree === 0 ? 'X' : note.degree.toString()
  if (!note.rest && !note.tie && note.accidental) {
    els.push(`<text x="${colX + 2}" y="${currentY - 8}" font-family="${FONT_FAMILY}" font-size="10" fill="${color}">${note.accidental}</text>`)
  }
  // Grace note (倚音) — small number before main
  if (drawsGrace(note)) {
    renderGraceNote(els, currentX, currentY, note.graceNote!, color)
  }
  const partAttr = partIndex !== undefined ? ` data-p="${partIndex}"` : ''
  const dataAttrs = `${partAttr} data-m="${mIdx}" data-n="${nIdx}" class="jn-note"`
  els.push(`<text x="${currentX + numXOffset}" y="${currentY}" font-family="${FONT_FAMILY}" font-size="18" fill="${color}"${dataAttrs}>${displayStr}</text>`)
  // Articulation above the note
  if (note.articulation && !note.rest && !note.tie) {
    const noteCenterX = currentX + numXOffset + 5
    renderArticulation(els, noteCenterX, currentY, note.articulation, color, note.octave)
  }

  for (const { cn, y } of chordRowsOf(note, redrawn).rows) {
    const chordY = currentY + y
    const digitX = currentX + numXOffset
    if (dash) {
      // A tied chord continues every voice: a "-" per row, not digits that read as a new attack
      els.push(`<text x="${digitX}" y="${chordY}" font-family="${FONT_FAMILY}" font-size="16" fill="${color}">-</text>`)
      continue
    }
    if (cn.accidental && !note.tie) {
      els.push(`<text x="${colX + 2}" y="${chordY - 6}" font-family="${FONT_FAMILY}" font-size="9" fill="${color}">${cn.accidental}</text>`)
    }
    els.push(`<text x="${digitX}" y="${chordY}" font-family="${FONT_FAMILY}" font-size="16" fill="${color}">${cn.degree}</text>`)
    // Same uncapped rule as the melody line above
    const dotCx = digitX + 5
    for (let d = 0; d < Math.abs(cn.octave); d++) {
      const cy = cn.octave > 0 ? chordY - 14 - d * 6 : chordY + 6 + d * 6
      els.push(`<circle cx="${dotCx}" cy="${cy}" r="1.5" fill="${color}"/>`)
    }
  }
  return numXOffset
}

// Vertical space a note's chord rows take below its baseline
function chordExtent(note: NoteObject, redrawn = false): number {
  return chordRowsOf(note, redrawn).height
}

export function noteWidthOf(note: NoteObject): number {
  const { noteWidths } = RENDER_CONFIG
  return (noteWidths[note.type] || 40) * (note.dot ? 1.5 : 1) * tupletFactor(note.tuplet)
    + (hasStackAccidental(note) ? ACCIDENTAL_ROOM : 0) + graceRoomOf(note)
}

const isAfter = (id: Ornament) => ORNAMENT_INK[id].side === 'after'

// The ornaments drawn at each note. They are stored on the struck note, but 赠音 and 换气 come at the
// end of its sound: on a held note they stand at the last tie that continues it, in whatever bar.
// A rest or a [N] block ends the hold
export function ornamentsByNote(measures: Measure[]): Map<NoteObject, Ornament[]> {
  const at = new Map<NoteObject, Ornament[]>()
  let ending: Ornament[] = []
  let last: NoteObject | null = null
  const release = () => {
    if (last && ending.length > 0) at.set(last, [...(at.get(last) ?? []), ...ending])
    ending = []
    last = null
  }
  for (const m of measures) {
    if (!Array.isArray(m)) { release(); continue }
    for (const note of m as MeasureArray) {
      if (note.tie && !note.rest) {
        if (last) last = note
        continue
      }
      release()
      const ids = note.ornaments ? allowedOrnaments(note) ?? [] : []
      const own = ids.filter(id => !isAfter(id))
      if (own.length > 0) at.set(note, own)
      ending = ids.filter(isAfter)
      last = note
      if (note.rest) release()
    }
  }
  release()
  return at
}

const sideWidth = (ids: Ornament[]) => ids.reduce((sum, id) => sum + ORNAMENT_INK[id].w + 1, 0)

// The width a note's slot takes beyond the note: `lead` in front of it, `tail` behind it. Before
// marks always need their own; after marks and a repeat end's dots (`keep`, what the sign takes of
// the slot) only what the note has not got free behind its last digit, dash or dot
export interface Room { lead: number; tail: number }

function roomOf(note: NoteObject, ids: Ornament[], keep: number): Room {
  const after = ids.filter(isAfter)
  const before = sideWidth(ids.filter(id => ORNAMENT_INK[id].side === 'before'))
  const lead = before > 0 ? before + BEFORE_GAP - 1 : 0
  if (after.length === 0 && keep === 0) return { lead, tail: 0 }
  const width = noteWidthOf(note)
  return { lead, tail: Math.max(0, Math.ceil(sideWidth(after) + 1 + keep - (width - inkEndOf(note, digitOffsetOf(note), width)))) }
}

// Where a note's own ink ends, from its left edge: its last dash (a rest's 0), its duration dot or
// its digit. `width` is the note's, rooms left out
function inkEndOf(note: NoteObject, numXOffset: number, width: number): number {
  const extra = extraBeatsOf(note)
  return numXOffset + (extra > 0 ? extra * (width - numXOffset) / (extra + 1) : 0)
    + DIGIT_WIDTH + (note.dot && extra === 0 ? 5 : 0)
}

// The same for a whole-rest bar's row of 0s, `width` wide
function restRowEnd(meter: { beats: number; beatType: number }, width: number): number {
  const sym = wholeRestSymbols(meter.beats, meter.beatType)
  return (sym.count - 1) * width / sym.count + 2 + DIGIT_WIDTH + (sym.dotted ? 5 : 0)
}

// The rooms of a bar's notes, in note order. A whole-rest bar is its row of 0s: one entry
export function roomsOf(
  measure: MeasureArray,
  meter: { beats: number; beatType: number },
  ornaments: Map<NoteObject, Ornament[]>,
  repeatEnd?: boolean,
): Room[] {
  const hasRepeatEnd = repeatEnd ?? !!measure._repeatEnd
  const keepAt = (j: number) => hasRepeatEnd && j === measure.length - 1 ? REPEAT_END_KEEP : 0
  if (!isWholeRestMeasure(measure)) return measure.map((note, j) => roomOf(note, ornaments.get(note) ?? [], keepAt(j)))
  const after = ornaments.get(measure[0]) ?? []
  if (after.length === 0) return [{ lead: 0, tail: 0 }]
  const width = RENDER_CONFIG.noteWidths['whole']
  return [{ lead: 0, tail: Math.max(0, Math.ceil(sideWidth(after) + 1 + keepAt(0) - (width - restRowEnd(meter, width)))) }]
}

// One ornament where it is drawn: across x1..x2, from `foot` to `top` above the baseline
interface Placed extends Mark { id: Ornament }

// The ornaments `ids` at a note. `x` is the note's left edge, `inkEnd` where its ink ends (the 赠音 arc hangs on
// that), `slot` what it takes of the line with its rooms, `next` where the next digit is (a grace note's
// counts), or the barline (a repeat end's dots): the breath stands midway from `inkEnd` to it. `keep` as in roomOf.
// `apart`: how far the nearest digit beside this one is; an above mark wider than that is drawn narrower,
// so two on neighbouring 16th triplets do not touch
function placeOrnaments(
  note: NoteObject, ids: Ornament[], x: number, numXOffset: number, inkEnd: number,
  slot: { x1: number; x2: number }, next: number, keep: number, redrawn: boolean, apart = Infinity,
): Placed[] {
  if (ids.length === 0) return []
  const up = Math.max(0, note.octave)
  const dots = drawsOctaveDots(note, redrawn) && up > 0 ? 13.5 + 6 * up : 0
  const ink = note.articulation && !note.rest ? ARTICULATION_INK[note.articulation] : undefined
  let foot = Math.max(STACK_FOOT, dots + SIGN_GAP, ink ? 20 + 6 * up + ink.top + SIGN_GAP : 0)
  const cx = x + numXOffset + 5.5
  let before = slot.x1 + BEFORE_GAP
  // In a narrow slot it only stays 1px clear of what is before it (a 赠音 arc too) and of the slot's end
  const breathW = ORNAMENT_INK.breath.w
  const breathAt = Math.min(slot.x2 - keep - breathW - 1, Math.max(
    inkEnd + 1 + (ids.includes('zengyin') ? ORNAMENT_INK.zengyin.w + 1 : 0), (inkEnd + next - breathW) / 2))
  // Stacked in the table's order, but the 剁音 arrow on top of the others
  return [...ids].sort((a, b) => Number(a === 'duoyin') - Number(b === 'duoyin')).map((id) => {
    const { w: full, h, side, foot: fixed = 0 } = ORNAMENT_INK[id]
    // Two wavy lines need more air than two characters, or they read as one long line
    const w = side ? full : Math.min(full, apart - (ORNAMENT_CHARS[id] ? 0.5 : 2.5))
    if (side) {
      const x1 = side === 'before' ? before : id === 'breath' ? breathAt : inkEnd + 1.5
      if (side === 'before') before += w + 1
      return { id, x1, x2: x1 + w, foot: fixed, top: fixed + h }
    }
    const placed = { id, x1: cx - w / 2, x2: cx + w / 2, foot, top: foot + h }
    foot += h + STACK_GAP
    return placed
  })
}

const topOf = (marks: Mark[]) => marks.reduce((top, m) => Math.max(top, m.top), 0)

// Their boxes for signs and words, which keep SIGN_GAP to the sides of them too
const aboveOfOrnaments = (marks: Placed[]): Above[] => marks.map(m => ({ x1: m.x1 - SIGN_GAP, x2: m.x2 + SIGN_GAP, rise: m.top, rough: true }))

// A wavy line from (x1, y1) to (x2, y2): four bows, one to each side in turn
function wavyPath(x1: number, y1: number, x2: number, y2: number): string {
  const [dx, dy] = [(x2 - x1) / 4, (y2 - y1) / 4]
  const k = 1.6 / Math.hypot(dx, dy)
  let d = `M ${x1},${y1}`
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 0 ? k : -k
    d += ` Q ${x1 + dx * (i + 0.5) - dy * side},${y1 + dy * (i + 0.5) + dx * side} ${x1 + dx * (i + 1)},${y1 + dy * (i + 1)}`
  }
  return d
}

// Each in its own group with no data-m: an ornament is never a click or seek target
function renderOrnaments(els: string[], marks: Placed[], y: number, color: string): void {
  for (const { id, x1, x2, foot, top } of marks) {
    const [t, b, mx] = [y - top, y - foot, (x1 + x2) / 2]
    const my = (t + b) / 2
    const path = (d: string) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>`
    const char = ORNAMENT_CHARS[id]
    let shape = ''
    if (char) {
      // textLength holds each to its box whatever face draws it. A CJK character hangs a little below its baseline
      const size = /[A-Za-z]/.test(char) && id !== 'trill' ? 9 : 10
      const style = id === 'trill' ? ' font-style="italic" font-weight="600"' : ''
      const baseline = /[A-Za-z]/.test(char) ? b : b - 1
      shape = `<text x="${mx}" y="${baseline}" font-family="${FONT_FAMILY}" font-size="${size}"${style} fill="${color}" text-anchor="middle" textLength="${x2 - x1}" lengthAdjust="spacingAndGlyphs">${char}</text>`
    } else if (id === 'mordent') {
      const at = (eighths: number) => x1 + (x2 - x1) * eighths / 8
      shape = path(`M ${x1},${my} Q ${at(1)},${t} ${at(2)},${my} Q ${at(3)},${b} ${at(4)},${my} Q ${at(5)},${t} ${at(6)},${my} Q ${at(7)},${b} ${x2},${my}`)
    } else if (id === 'flutter') {
      shape = path(`M ${x1},${my} L ${x2},${my} M ${x1 + 1},${t} L ${x2 - 1},${b} M ${x1 + 1},${b} L ${x2 - 1},${t}`)
    } else if (id === 'harmonic') {
      shape = `<circle cx="${mx}" cy="${my}" r="${(x2 - x1) / 2 - 0.5}" fill="none" stroke="${color}" stroke-width="1"/>`
    } else if (id === 'duoyin') {
      shape = path(`M ${x1},${t} L ${mx + 1},${t} L ${mx + 1},${b} M ${mx - 2},${b - 3.5} L ${mx + 1},${b} L ${x2},${b - 3.5}`)
    } else if (id === 'slideUp') {
      shape = path(`M ${x1},${b} L ${x2},${t} M ${x2 - 4},${t} L ${x2},${t} L ${x2},${t + 4}`)
    } else if (id === 'slideDown') {
      shape = path(`M ${x1},${t} L ${x2},${b} M ${x2 - 4},${b} L ${x2},${b} L ${x2},${b - 4}`)
    } else if (id === 'runUp') {
      shape = path(wavyPath(x1 + 1, b - 1, x2 - 1, t + 1))
    } else if (id === 'runDown') {
      shape = path(wavyPath(x1 + 1, t + 1, x2 - 1, b - 1))
    } else if (id === 'zengyin') {
      shape = path(`M ${x1},${b} Q ${x2 - 1},${b - 1} ${x2},${t}`)
    } else {
      shape = path(`M ${x1},${t} L ${mx},${b} L ${x2},${t}`)
    }
    els.push(`<g class="jn-orn jn-orn-${id}">${shape}</g>`)
  }
}

// What a whole-measure rest looks like in a meter: how many symbols, whether each carries a
// duration dot, how many beam underlines. 6/8 is two dotted rests, 2/2 four zeros (half-note
// beats), 5/8 five eighth rests (one underline each), 3/16 three 16th rests (two each).
export function wholeRestSymbols(beats: number, beatType: number): { count: number; dotted: boolean; beamLines: number } {
  switch (beatType) {
    case 1: return { count: beats * 4, dotted: false, beamLines: 0 }
    case 2: return { count: beats * 2, dotted: false, beamLines: 0 }
    case 8: return beats % 3 === 0
      ? { count: beats / 3, dotted: true, beamLines: 0 }
      : { count: beats, dotted: false, beamLines: 1 }
    case 16: return { count: beats, dotted: false, beamLines: 2 }
    case 32: return { count: beats, dotted: false, beamLines: 3 }
    default: return { count: beats, dotted: false, beamLines: 0 }
  }
}

// A layout item's width before stretching: `flex` stretches when a line is
// justified (notes, multi-rest block), `fixed` doesn't (time-sig label, repeat sign).
// `atEnd`: more fixed width when the item is the last of its line
export interface ItemWidth { flex: number; fixed: number; atEnd?: number }

export interface LinePlan { lineStart: boolean[]; scale: number[] }

// How many items go on each line: `perLine`, or fewer when the next one would overflow the width
// (narrow screens stay readable instead of shrinking the whole score)
function filledLines(widths: ItemWidth[], available: number, perLine: number): number[] {
  const counts: number[] = []
  for (let i = 0; i < widths.length;) {
    let flex = 0
    let fixed = 0
    let j = i
    while (j < widths.length && j - i < perLine) {
      if (j > i && flex + fixed + widths[j].flex + widths[j].fixed > available) break
      flex += widths[j].flex
      fixed += widths[j].fixed
      j++
    }
    counts.push(j - i)
    i = j
  }
  return counts
}

// How many items go on each line of a section (the items between two line breaks): as few lines as
// `perLine` and the width allow, then no lone last bar where a split without one fits, then counts as
// even as the widths let them be, the longer lines first (7 bars at most 4 = 4 + 3).
// An item wider than the line stands alone
function balancedLines(widths: ItemWidth[], available: number, perLine: number): number[] {
  const n = widths.length
  // best[i]: the best split of widths[i..n), compared by lines, then loneLast, then squares
  const best: { lines: number; loneLast: number; squares: number; count: number }[] = []
  best[n] = { lines: 0, loneLast: 0, squares: 0, count: 0 }
  for (let i = n - 1; i >= 0; i--) {
    let width = 0
    for (let count = 1; count <= perLine && i + count <= n; count++) {
      width += widths[i + count - 1].flex + widths[i + count - 1].fixed
      if (count > 1 && width > available) break
      const rest = best[i + count]
      const split = {
        lines: rest.lines + 1,
        loneLast: i + count === n ? Number(count === 1 && n > 1) : rest.loneLast,
        squares: rest.squares + count * count,
        count,
      }
      // On a tie the later, longer first line wins
      if (!best[i] || (split.lines - best[i].lines || split.loneLast - best[i].loneLast || split.squares - best[i].squares) <= 0) best[i] = split
    }
  }
  const counts: number[] = []
  for (let i = 0; i < n; i += best[i].count) counts.push(best[i].count)
  return counts
}

// Where each line starts and how far it is stretched. A score with line breaks is split section by
// section (the items between two breaks), evenly; one without is filled line by line. The flex widths
// of a full line are stretched to fill the width, so barlines end flush right. A section's short last
// line takes the stretch of the nearest full line above it, or of the first one below when there is
// none, rather than spreading a few measures out. When every line was broken off short by hand, the
// longest one fills the width instead (from FILL_FROM bars up: one or two spread out read badly) and the
// others take its stretch. `perLine` = Infinity is the automatic setting, which stretches nothing
const FILL_FROM = 3
export function planLines(widths: ItemWidth[], breaks: boolean[], available: number, perLine: number): LinePlan {
  const split = breaks.includes(true) ? balancedLines : filledLines
  const lines: { from: number; to: number; full: boolean; fill: number }[] = []
  for (let from = 0, end = 1; end <= widths.length; end++) {
    if (end < widths.length && !breaks[end]) continue
    for (const count of split(widths.slice(from, end), available, perLine)) {
      const items = widths.slice(from, from + count)
      const flex = items.reduce((sum, w) => sum + w.flex, 0)
      const fixed = items.reduce((sum, w) => sum + w.fixed, items[count - 1].atEnd ?? 0)
      // A lone measure wider than the line overflows as before; never squash notes
      const fill = perLine === Infinity || flex <= 0 ? 1 : Math.max(1, (available - fixed) / flex)
      lines.push({ from, to: from + count, full: from + count < end || count === perLine, fill })
      from += count
    }
  }
  const lineStart = widths.map(() => false)
  const scale = widths.map(() => 1)
  const longest = breaks.includes(true) ? lines.filter((l) => l.to - l.from >= FILL_FROM).map((l) => l.fill) : []
  let fullLine = lines.find((l) => l.full)?.fill ?? (longest.length > 0 ? Math.min(...longest) : 1)
  for (const { from, to, full, fill } of lines) {
    if (full) fullLine = fill
    lineStart[from] = true
    scale.fill(Math.min(fill, fullLine), from, to)
  }
  return { lineStart, scale }
}

// How many measures a multi-rest block stands for. Every non-array measure is such a block, so
// bad data ({ _multiRest: 0 }, a negative, NaN, a missing field) is a block of no length, not a
// crash. editor.ts's computeOrigIdxMap imports this for its data-m count.
export function blockLengthOf(m: Measure): number {
  const n = (m as { _multiRest?: unknown } | null)?._multiRest
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0
}

// The arc now open: the note it stops at, where its piece on this line starts, and `left`, which that
// piece may not cross (the measure number or volta label beside its first note)
// `over`: the highest ornament under this piece, which the arc goes above
interface OpenArc { stop: NoteObject | null; x: number; left: number; y: number; lift: number; over: number }

// Where an open arc's piece on this line runs, ending at `end`: at least 8px long (one that closes on
// a line's first note would start right of its own end), and never left of `arc.left`
function arcSpan(arc: OpenArc, end: number): { x1: number; x2: number } {
  const x1 = Math.max(arc.left, Math.min(arc.x, end - 8))
  return { x1, x2: Math.max(end, x1 + 8) }
}

// An arc as it was drawn: its ends sit `base` above the baseline and its control point `bow` higher
// `lifted`: raised over ornaments
interface DrawnArc extends Above { base: number; bow: number; lifted: boolean }

function drawArc(els: string[], arc: OpenArc, end: number, color: string, base: number, bow: number, cls = ''): { x1: number; x2: number; base: number; bow: number } {
  const { x1, x2 } = arcSpan(arc, end)
  const arcY = arc.y - base
  const midX = (x1 + x2) / 2
  els.push(`<path ${cls}d="M ${x1},${arcY} Q ${midX},${arcY - bow} ${x2},${arcY}" fill="none" stroke="${color}" stroke-width="1.2"/>`)
  return { x1, x2, base, bow }
}

// Both arc drawers return what they drew, for `above` and for the volta labels it passes over
function renderSlurArc(els: string[], arc: OpenArc, end: number, color: string): DrawnArc {
  const base = Math.max(SLUR_BASE, arc.over + ARC_OVER)
  return { ...drawArc(els, arc, end, color, base, 12), rise: SLUR_REACH + base - SLUR_BASE, lifted: base > SLUR_BASE }
}

// The arc of a tie: lower and flatter than a slur (which may run over it), and lifted above
// the octave dots of its notes (the 2nd dot up sits at y - 24). Its own class keeps it apart from slurs.
function renderTieArc(els: string[], arc: OpenArc, end: number, color: string): DrawnArc {
  const own = TIE_BASE + arc.lift
  const base = Math.max(own, arc.over + ARC_OVER)
  return { ...drawArc(els, arc, end, color, base, 8, 'class="jn-tie" '), rise: TIE_REACH + base - TIE_BASE, lifted: base > own }
}

// Whether an arc runs into the ink of a mark, or closer to it than ARC_AIR. Walked point by point
// where it is over the mark (or beside it, at an end)
function arcTouches(arc: DrawnArc, mark: Mark): boolean {
  const near = ARC_HALF_STROKE + ARC_AIR
  if (mark.x1 > arc.x2 + near || mark.x2 < arc.x1 - near) return false
  const at = (x: number) => Math.min(1, Math.max(0, (x - arc.x1) / (arc.x2 - arc.x1)))
  const [from, to] = [at(mark.x1 - near), at(mark.x2 + near)]
  for (let i = 0; i <= 20; i++) {
    const t = from + (to - from) * i / 20
    const x = arc.x1 + t * (arc.x2 - arc.x1)
    const rise = arc.base + 2 * arc.bow * t * (1 - t)
    if (Math.hypot(Math.max(mark.x1 - x, 0, x - mark.x2), Math.max(mark.foot - rise, 0, rise - mark.top)) < near) return true
  }
  return false
}

// Something drawn above a line's baseline: where it lies across, and how high it reaches. An arc
// drawn whole carries its curve (`base`, `bow`); one still open is a box from `foot` up. `rough`: a
// note's outline, more air than ink: a lone label goes by the marks themselves
interface Above { x1: number; x2: number; rise: number; base?: number; bow?: number; foot?: number; rough?: true }

// The lowest and highest point of `a` between x1 and x2
function heightsOver(a: Above, x1: number, x2: number): { low: number; high: number } {
  if (a.base === undefined) return { low: a.foot ?? 0, high: a.rise }
  const t1 = Math.max(0, (x1 - a.x1) / (a.x2 - a.x1))
  const t2 = Math.min(1, (x2 - a.x1) / (a.x2 - a.x1))
  const at = (t: number) => a.base! + 2 * a.bow! * t * (1 - t)
  return { low: Math.min(at(t1), at(t2)) - ARC_HALF_STROKE, high: at(Math.min(Math.max(0.5, t1), t2)) + ARC_HALF_STROKE }
}

// How far above the baseline a lone word label across x1..x2 rests: at WORDS_REST, or over whatever
// reaches into it there. A slur stays above a resting label; one lifted by something else goes over it too
function loneWordsRise(above: Above[], ink: Mark[], x1: number, x2: number): number {
  const across = (a: { x1: number; x2: number }) => a.x1 < x2 && a.x2 > x1
  const under = [
    ...above.filter(a => !a.rough && across(a)).map(a => heightsOver(a, x1, x2)),
    ...ink.filter(across).map(m => ({ low: m.foot, high: m.top })),
  ]
  let rise = WORDS_REST
  for (let again = true; again;) {
    again = false
    for (const { low, high } of under) {
      if (high > rise && low < rise + WORDS_HEIGHT) {
        rise = high + SIGN_GAP
        again = true
      }
    }
  }
  return rise
}

// What one note draws higher than a digit: octave dots, articulation, its grace note's dots, its
// ornaments. `x` is the note's left edge. Brackets and arcs span notes and are added where they are drawn.
function aboveOfNote(note: NoteObject, x: number, numXOffset: number, redrawn: boolean, orns: Placed[]): Above[] {
  const up = Math.max(0, note.octave)
  const dots = drawsOctaveDots(note, redrawn) && up > 0 ? 13.5 + 6 * up : 0
  const mark = note.articulation && !note.rest && !note.tie ? ARTICULATION_REACH + 6 * up : 0
  const above: Above[] = [{ x1: x + numXOffset - 2, x2: x + numXOffset + 13, rise: Math.max(dots, mark), rough: true }]
  if (drawsGrace(note)) above.push({ x1: x, x2: x + graceRoomOf(note), rise: 11.2 + 5 * note.graceNote!.octave, rough: true })
  above.push(...aboveOfOrnaments(orns))
  return above
}

// How far above the baseline a sign (or a row of signs, or words: `width`) at `x` rests: over
// whatever is drawn under it. Moved right instead, it would mark a later beat; a bar with no room
// for it lowers its whole line (headroom)
function signRise(above: Above[], x: number, width = SIGN_SIZE, rest = SIGN_REST): number {
  const under = above.filter(a => a.x1 < x + width && a.x2 > x)
  return Math.max(rest, ...under.map(a => a.rise + SIGN_GAP))
}

// What a line's headroom clears besides signs. Each returns how far the line has to move down for
// it, 0 when the two do not touch: the volta line, its label and the measure number stay

// An arc passing over a volta label ("1.", its baseline LABEL_REACH above the line's)
function arcOverLabel(arc: DrawnArc, label: { x1: number; x2: number }): number {
  const from = Math.max(label.x1, arc.x1)
  const to = Math.min(label.x2, arc.x2)
  // Beside the label, or a tie lifted so far that it rides above it
  // (One raised over ornaments never rides above it: the volta line is there)
  if (from >= to || (!arc.lifted && arc.base > LABEL_REACH + LABEL_HEIGHT + 1)) return 0
  // The curve is highest at its middle: the point of the label nearest to it
  const t = Math.min(Math.max(0.5, (from - arc.x1) / (arc.x2 - arc.x1)), (to - arc.x1) / (arc.x2 - arc.x1))
  const rise = arc.base + 2 * arc.bow * t * (1 - t)
  return rise + ARC_HALF_STROKE > LABEL_REACH ? Math.ceil(rise + SIGN_GAP - LABEL_REACH) : 0
}

// One mark above a digit: where it lies across, and its lowest and highest point above the baseline
interface Mark { x1: number; x2: number; foot: number; top: number }

// The octave dots, articulation, grace note dots and ornaments of one note, one by one (`aboveOfNote`
// is their rough outline, for signs). `x` is the note's left edge
function marksOfNote(note: NoteObject, x: number, numXOffset: number, redrawn: boolean, orns: Placed[]): Mark[] {
  const up = Math.max(0, note.octave)
  const marks: Mark[] = []
  const dot = (cx: number, cy: number, r: number) => marks.push({ x1: cx - r, x2: cx + r, foot: cy - r, top: cy + r })
  if (drawsOctaveDots(note, redrawn)) for (let i = 0; i < up; i++) dot(x + numXOffset + 5.5, 18 + 6 * i, 1.5)
  const ink = note.articulation && !note.rest && !note.tie ? ARTICULATION_INK[note.articulation] : undefined
  if (ink) {
    const cx = x + numXOffset + 5
    const at = 20 + 6 * up
    marks.push({ x1: cx - ink.half, x2: cx + ink.half, foot: at + ink.foot, top: at + ink.top })
  }
  if (drawsGrace(note)) {
    const g = note.graceNote!
    for (let i = 0; i < g.octave; i++) dot(x + (g.accidental ? 10 : 6), 15 + 5 * i, 1.2)
  }
  marks.push(...orns)
  return marks
}

// A note's marks under a label (the measure number or a volta's "1."), whose baseline is `reach` above
// the line's. When one of them comes within 1px of it, everything under the label goes below it.
// Marks that all ride above the label, or end under it, ask for nothing
function marksUnderLabel(marks: Mark[], label: { x1: number; x2: number }, reach: number): number {
  const across = marks.filter(m => m.x1 < label.x2 && m.x2 > label.x1)
  if (!across.some(m => m.top > reach - 1 && m.foot < reach + LABEL_HEIGHT + 1)) return 0
  return Math.ceil(Math.max(...across.map(m => m.top)) + SIGN_GAP - reach)
}

// The two signs, as shapes in a SIGN_SIZE box whose bottom left corner is (x, y). Paths, never the
// characters 𝄋 / 𝄌: most fonts have no glyph for them, and an exported PNG would show an empty box.
function renderSign(els: string[], kind: 'segno' | 'coda', x: number, y: number, color: string): void {
  const top = y - SIGN_SIZE
  const stroke = `fill="none" stroke="${color}" stroke-width="1.3" stroke-linecap="round"`
  els.push(`<g class="jn-sign jn-${kind}">`)
  if (kind === 'coda') {
    els.push(`<circle cx="${x + 7}" cy="${top + 7}" r="4.5" ${stroke}/>`)
    els.push(`<line x1="${x}" y1="${top + 7}" x2="${x + 14}" y2="${top + 7}" ${stroke}/>`)
    els.push(`<line x1="${x + 7}" y1="${top}" x2="${x + 7}" y2="${y}" ${stroke}/>`)
  } else {
    els.push(`<path d="M ${x + 10},${top + 3} C ${x + 10},${top} ${x + 4},${top} ${x + 4},${top + 4} C ${x + 4},${top + 7} ${x + 10},${top + 7} ${x + 10},${top + 10} C ${x + 10},${top + 14} ${x + 4},${top + 14} ${x + 4},${top + 11}" ${stroke}/>`)
    els.push(`<line x1="${x + 2}" y1="${y - 1}" x2="${x + 12}" y2="${top + 1}" ${stroke}/>`)
    els.push(`<circle cx="${x + 1.3}" cy="${top + 5}" r="1.3" fill="${color}"/>`)
    els.push(`<circle cx="${x + 12.7}" cy="${top + 9}" r="1.3" fill="${color}"/>`)
  }
  els.push(`</g>`)
}

// Printed words that hold the music glyphs ("D.S. al 𝄌") are spelled out, for the same reason; a
// glyph beside its own word ("𝄌 To Coda") is left out
function spellSigns(text: string): string {
  return text
    .replace(/𝄌/gu, /coda/i.test(text) ? ' ' : ' Coda ')
    .replace(/𝄋/gu, /segno/i.test(text) ? ' ' : ' Segno ')
    .replace(/\s+/g, ' ').trim()
}

export function renderJianpuSVG(
  measures: Measure[],
  keyStr: string,
  timeStr: string,
  titleStr = 'Untitled',
  containerWidth = 540,
  tempoStr = '',
  isDark?: boolean,
  measuresPerLine = 0,
): string {
  return renderJianpuLines(measures, keyStr, timeStr, titleStr, containerWidth, tempoStr, isDark, measuresPerLine).svg
}

/** `renderJianpuSVG` with where each line stands: `top` of a line is the `bottom` of the one above, and
 *  nothing is drawn across it, so a page may end there. */
export function renderJianpuLines(
  measures: Measure[],
  keyStr: string,
  timeStr: string,
  titleStr = 'Untitled',
  containerWidth = 540,
  tempoStr = '',
  isDark?: boolean,
  measuresPerLine = 0,
): { svg: string; lines: { top: number; bottom: number }[] } {
  // A line's headroom must be known before its first bar is drawn, and it depends on what that
  // line's bars draw. So the drawing itself says what each line lacks, and a score with a crowded
  // line is drawn again with those lines moved down: no second copy of the layout to keep in step
  const draw = (headroom: Headroom[]) => drawScore(headroom, measures, keyStr, timeStr, titleStr, containerWidth, tempoStr, isDark, measuresPerLine)
  const first = draw([])
  // A mark under the number needs its room on top of a sign's, which the number moves down with; a
  // mark or an arc under a volta label only needs the line to be that far down
  // What reaches into the header needs less on a line that already moves down for its volta
  const headroom = first.lacking.map(l => ({ down: Math.max(l.sign + l.number, l.volta, l.top - l.header), number: l.sign, header: l.header }))
  const { svg, bottoms } = headroom.some(h => h && (h.down > 0 || h.header > 0)) ? draw(headroom) : first
  return { svg, lines: bottoms.map((bottom, i) => ({ top: i === 0 ? 0 : bottoms[i - 1], bottom })) }
}

export interface RowLine { svg: string; up: number; down: number }   // y relative to the baseline: ink reaches from -up to +down

export function renderRowOnGrid(
  row: FullRow,
  timeStr: string,
  grid: ScoreGrid,
  opts: { top: boolean; partIndex: number; isDark?: boolean },
): RowLine[] {
  if (grid.lines === 0 || row.measures.length === 0) return []
  const draw = (headroom: Headroom[]) => drawScore(
    headroom, row.measures, row.keyStr, timeStr, '', 0, '', opts.isDark, 0,
    { grid, top: opts.top, partIndex: opts.partIndex },
  )
  const first = draw([])
  const headroom = first.lacking.map(l => ({ down: Math.max(l.sign + l.number, l.volta, l.top - l.header), number: l.sign, header: l.header }))
  return (headroom.some(h => h && (h.down > 0 || h.header > 0)) ? draw(headroom) : first).rowLines
}

// How far a line's baseline moves down, and how much of that its measure number moves with it.
// `header`: how much further the whole line moves, its volta line included (the first line)
interface Headroom { down: number; number: number; header: number }

// What a line lacks: for the top of a sign or of words, for marks under its measure number, for marks, arcs and words under a volta label.
// On the first line also `top`, for marks and arcs that reach into the header, and `header`, for a volta line under it
interface Lacking { sign: number; number: number; volta: number; top: number; header: number }

interface GridDrawOpts { grid: ScoreGrid; top: boolean; partIndex: number }

// `headroom[line]` moves that line down (volta lines stay, so they end up that much higher above
// the notes). `lacking[line]` is what the line needs
function drawScore(
  headroom: Headroom[],
  measures: Measure[],
  keyStr: string,
  timeStr: string,
  titleStr: string,
  containerWidth: number,
  tempoStr: string,
  isDark: boolean | undefined,
  measuresPerLine: number,
  gridOpts?: GridDrawOpts,
): { svg: string; lacking: Lacking[]; rowLines: RowLine[]; bottoms: number[] } {
  const svgColor = svgColorOf(isDark)
  const { noteWidths, lineHeight } = RENDER_CONFIG
  const startX = gridOpts ? gridOpts.grid.left : RENDER_CONFIG.startX

  // Mutable: a measure's _timeSig switches the meter from that measure on
  let meter = parseMeter(timeStr)
  let beamGroup = beamGroupLength(meter.beats, meter.beatType)
  const keySigWidth = KEY_SIG_WIDTH
  const maxWidth = Math.max(RENDER_CONFIG.minWidth, containerWidth - RENDER_CONFIG.padding)
  const paddingTop = tempoStr ? RENDER_CONFIG.paddingTopWithTempo : RENDER_CONFIG.paddingTopDefault

  let currentX = startX
  let line = 0
  const lacking: Lacking[] = []
  const lack = (kind: keyof Lacking, by: number) => {
    const l = (lacking[line] ??= { sign: 0, number: 0, volta: 0, top: 0, header: 0 })
    l[kind] = Math.max(l[kind], by)
  }
  // Where the volta labels printed on the current line lie across
  let voltaLabels: { x1: number; x2: number }[] = []
  // Signs, words and ornaments are kept under the header by their ceiling; this does the same for the
  // rest of what starts at `x1`, under the header's text on the first line. In a volta's bar what has to
  // be cleared is the volta line, which moves with the header: the whole amount is the line's
  let voltaBar = false
  const clearOfHeader = (x1: number, rise: number) => {
    if (line === 0 && x1 < headerRight) lack(voltaBar ? 'volta' : 'top', Math.ceil(rise - SIGN_TOP_LOW))
  }
  const clearOfLabels = (arc: DrawnArc) => {
    if (arc.x1 < headerRight) clearOfHeader(arc.x1, heightsOver(arc, arc.x1, headerRight).high)
    for (const label of voltaLabels) lack('volta', arcOverLabel(arc, label))
    return arc
  }
  let currentY = gridOpts ? 0 : paddingTop + 20 + (headroom[0]?.down ?? 0) + (headroom[0]?.header ?? 0)
  const svgElements: string[] = []
  const rowLines: RowLine[] = []
  let lineUp = 15
  let lineDown = 4
  const reachUp = (u: number) => { if (u > lineUp) lineUp = u }
  const reachDown = (d: number) => { if (d > lineDown) lineDown = d }
  const flushRowLine = () => {
    if (!gridOpts) return
    rowLines[line] = { svg: svgElements.join('\n'), up: Math.ceil(lineUp), down: Math.ceil(lineDown) }
    svgElements.length = 0
    lineUp = 15
    lineDown = 4
  }
  let maxTotalWidth = startX
  let maxBottomY = 0
  // Between two lines: under a line's dynamics or hairpins, over the signs of the next one
  const bottoms: number[] = []
  let lineReach = LINE_REACH

  // The arcs that can actually be drawn (slurs: start note → its stop note; ties: note → the short
  // continuation it joins). A slur start with no end never opens an arc, so it cannot trail across
  // every following line. A continuation in `tieEnds` is drawn as its digit, not a dash.
  const { slurs: slurEnds, ties: tieEnds, heldChords } = scoreArcs(measures, keyStr)
  const redrawn = new Set(tieEnds.values())
  // A continuation that carries a chord on without naming it is drawn with the chord's digits
  const chordNotesOf = (note: NoteObject): NoteObject => {
    const chordNotes = heldChords.get(note)
    return chordNotes ? { ...note, chordNotes } : note
  }
  const ornamentsAt = ornamentsByNote(measures)
  // The one slur / tie arc currently open (`lift`: a tie arc rides above the octave dots)
  const slur: OpenArc = { stop: null, x: 0, left: 0, y: 0, lift: 0, over: 0 }
  const tie: OpenArc = { stop: null, x: 0, left: 0, y: 0, lift: 0, over: 0 }
  // What the line has drawn so far that the labels of a bar with several directions must clear:
  // they may run left of their bar. `lineStartX`: right of the line's measure number
  let lineAbove: Above[] = []
  let lineStartX = startX
  // The marks of the line's notes with its resting word labels, and its drawn arcs (`at`: where in
  // svgElements), for settleArc, and how high its bars let an arc go (the header aside: clearOfHeader)
  let lineInk: Mark[] = []
  interface LineArc { render: typeof renderSlurArc; arc: OpenArc; end: number; at: number }
  let lineArcs: LineArc[] = []
  let lineBars: { x1: number; ceiling: number }[] = []
  // An arc goes above the ornaments of its own notes. Any other ink can still stand where an end comes
  // down (an accent over an octave dot, a mark of the note beside it): the arc is raised over it too
  const settleArc = ({ render, arc, end, at }: LineArc): DrawnArc => {
    const out: string[] = []
    let drawn = render(out, arc, end, svgColor)
    for (;;) {
      const hit = lineInk.filter(m => m.top + ARC_OVER > drawn.base && arcTouches(drawn, m))
      if (hit.length === 0) break
      arc.over = topOf(hit)
      drawn = render(out, arc, end, svgColor)
    }
    svgElements[at] = out[out.length - 1]
    clearOfLabels(drawn)
    if (gridOpts) reachUp(drawn.rise + ARC_HALF_STROKE)
    if (out.length > 1) {
      const over = lineBars.filter((bar, k) => bar.x1 < drawn.x2 && (lineBars[k + 1]?.x1 ?? Infinity) > drawn.x1)
      lack('sign', Math.ceil(drawn.rise + ARC_HALF_STROKE - Math.min(...over.map(bar => bar.ceiling))))
    }
    return drawn
  }
  const arcOnLine = (render: typeof renderSlurArc, arc: OpenArc, end: number): DrawnArc => {
    const placed = { render, arc: { ...arc }, end, at: svgElements.length }
    lineArcs.push(placed)
    return settleArc(placed)
  }
  // How high the ends of an arc still open will be: over what already reaches its own height (`own`)
  const openBase = (arc: OpenArc, own: number) =>
    Math.max(own, Math.max(arc.over, topOf(lineInk.filter(m => m.x2 > arc.x && m.top > own))) + ARC_OVER)
  // Once more when the line is complete: what stands after an arc is only placed now
  const settleArcs = () => {
    lineArcs.forEach(settleArc)
    lineInk = []
    lineArcs = []
    lineBars = []
  }
  // Signs or words of an earlier bar that run past its end: the next bar's clear them
  let carried: Above[] = []
  // The digit drawn last, on the baseline `y`
  let prevDigit = { x: 0, y: -1 }
  // Volta continuity: consecutive measures with the same _volta share one bracket
  let prevVoltaNum: number | null = null

  if (!gridOpts) renderHeader(svgElements, maxWidth, startX, svgColor, titleStr, keyStr, timeStr, tempoStr)
  // Roughly where the header's lowest text ends: a sign on the first line stays under it
  const headerRight = gridOpts ? -Infinity : startX + 7.5 * (tempoStr ? `Tempo: ${tempoStr}` : `Key: 1=${keyStr} Time: ${timeStr}`).length
  if (!gridOpts) renderBarline(svgElements, startX, currentY, svgColor, false)

  // `restIdx[i]` = index of measures[i] in the array the caller passed in (before
  // collapsing), so data-rest-m matches the text editor's restMeasureIdx
  const collapsed = collapseRestRunsIndexed(measures)
  // On a grid, whole-bar rests are drawn bar by bar (never collapsed), so compute the same
  // origIdx per bar that computeOrigIdxMap gives (so playback's data-m matches)
  const gridOrigIdx: number[] = []
  const kept: Measure[] = []
  const restIdx: number[] = []
  if (gridOpts) {
    let o = 0
    for (const item of collapsed.items) {
      if (!Array.isArray(item)) {
        const n = blockLengthOf(item)
        for (let k = 0; k < n; k++) gridOrigIdx.push(o)
        o += n
      } else if (isWholeRestMeasure(item)) {
        gridOrigIdx.push(o)
      } else {
        gridOrigIdx.push(o)
        o++
      }
    }
    measures.forEach((m, k) => { kept.push(m); restIdx.push(k) })
  } else {
    // A multi-rest block of no length is not a measure: dropped before line planning so it costs no
    // slot, width or line break (and takes no part in the data-m count beyond its max(0, N))
    collapsed.items.forEach((m, k) => {
      if (!Array.isArray(m) && blockLengthOf(m) < 1) return
      kept.push(m)
      restIdx.push(collapsed.first[k])
    })
  }
  measures = kept

  // The meter in force at each bar, for the room of a whole rest's breath
  let widthMeter = parseMeter(timeStr)
  const roomWidth = (rooms: Room[]) => rooms.reduce((sum, r) => sum + r.lead + r.tail, 0)
  // A double line at the end of measures[i] (never the last bar, and a repeat end has its own sign).
  // `repeatTakesIt`: the next bar's repeat sign, with no label between, replaces it on the same line
  const hasDoubleBar = (i: number) => {
    const m = measures[i]
    return i < measures.length - 1 && !!(m as MeasureArray)._doubleBar && !(m as MeasureArray)._repeatEnd
  }
  const repeatTakesIt = (i: number) => {
    const next = measures[i + 1] as MeasureArray | undefined
    return !!next?._repeatStart && !next._key && !next._timeSig && !next._tempo
  }
  const doubleWidthOf = (i: number) => hasDoubleBar(i) && !repeatTakesIt(i) ? DOUBLE_BAR_GAP : 0
  const itemWidth = (m: Measure, i: number): ItemWidth => {
    // At a line's end the double line is drawn after all, inside the line's width
    const atEnd = hasDoubleBar(i) && repeatTakesIt(i) ? DOUBLE_BAR_GAP : 0
    if (!Array.isArray(m)) {
      return { flex: Math.min(RENDER_CONFIG.multiRestMaxWidth, maxWidth * 0.4), fixed: doubleWidthOf(i), atEnd }
    }
    if (m._timeSig) widthMeter = parseMeter(m._timeSig)
    return {
      flex: m.reduce((sum, note) => sum + noteWidthOf(note), 0),
      fixed: doubleWidthOf(i) + timeSigWidthOf(m._timeSig) + tempoWidthOf(m._tempo) + (m._key ? keySigWidth : 0)
        + (m._repeatStart ? RENDER_CONFIG.repeatSignWidth : 0) + roomWidth(roomsOf(m, widthMeter, ornamentsAt)),
      atEnd,
    }
  }
  // 0 = auto: wrap whenever the next measure doesn't fit (ragged right edge). A score with line
  // breaks is planned in either setting
  const breaks = measures.map((m, i) => i > 0 && !!(m as MeasureArray)._lineBreak)
  const plan = !gridOpts && (measuresPerLine > 0 || breaks.includes(true))
    ? planLines(measures.map(itemWidth), breaks, maxWidth - startX, measuresPerLine > 0 ? measuresPerLine : Infinity)
    : null

  // A pickup (弱起) measure is drawn but not counted: numbering starts at 0 and the label is skipped
  const first = measures[0]
  let actualMeasureNum = Array.isArray(first) && first._pickup ? 0 : 1
  let origIdx = 0
  // Deepest chord stack / hairpin on the current line: the next line starts that much lower
  let lineChordExtra = 0
  // Whether this line, and the one above it, carry a hairpin
  let hairpinHere = false
  let hairpinAbove = false

  // A double line that a repeat start replaces, kept until it is known whether that bar stays on
  // the line: at a line's end it is drawn after all
  let replaced: { x: number; y: number } | null = null
  const secondLine = (x: number, y: number) => {
    renderBarline(svgElements, x, y, svgColor, false)
    if (x > maxTotalWidth) maxTotalWidth = x
  }
  // What closes measures[i] after its barline at currentX, when that is not the final one
  const closeDouble = (i: number) => {
    if (!hasDoubleBar(i)) return
    if (repeatTakesIt(i)) replaced = { x: currentX, y: currentY }
    else secondLine(currentX += DOUBLE_BAR_GAP, currentY)
  }

  // Start a new line. An open slur or tie arc is closed at the line's end and picks up again after
  // the measure number (startX + 22 — from startX it ran straight through it). Both the measure and
  // the multi-rest branch wrap through here.
  const wrapLine = () => {
    if (!gridOpts && replaced) secondLine(replaced.x + DOUBLE_BAR_GAP, replaced.y)
    if (slur.stop) arcOnLine(renderSlurArc, slur, currentX)
    if (tie.stop) arcOnLine(renderTieArc, tie, currentX)
    settleArcs()
    flushRowLine()
    bottoms.push(currentY + lineReach)
    lineReach = LINE_REACH
    voltaLabels = []
    lineAbove = []
    carried = []
    currentX = startX
    line++
    if (gridOpts) {
      currentY = 0
      prevDigit = { x: 0, y: -1 }
    } else {
      currentY += lineHeight + lineChordExtra + (headroom[line]?.down ?? 0)
    }
    lineChordExtra = 0
    hairpinAbove = hairpinHere
    hairpinHere = false
    for (const arc of [slur, tie]) {
      if (arc.stop) {
        arc.x = startX + (!gridOpts || gridOpts.top ? SLUR_CONTINUE_DX : 3)
        arc.left = startX + 3
        arc.y = currentY
      }
      arc.over = 0
    }
  }
  // The italic measure number and the barline at a line's start; returns how many digits of
  // number were printed (none for a pickup's 0), which a volta label on this measure must clear
  const startLine = (): number => {
    let digits = 0
    if ((!gridOpts || gridOpts.top) && actualMeasureNum > 0) {
      const stays = (headroom[line]?.down ?? 0) - (headroom[line]?.number ?? 0)
      svgElements.push(`<text x="${currentX}" y="${currentY - stays - NUMBER_REACH}" font-family="${FONT_FAMILY}" font-size="10" font-style="italic" fill="${svgColor}">${actualMeasureNum}</text>`)
      if (gridOpts) reachUp(stays + NUMBER_REACH + LABEL_HEIGHT)
      digits = String(actualMeasureNum).length
    }
    lineStartX = currentX + (digits > 0 ? digits * 6 + 4 : 0)
    if (!gridOpts) renderBarline(svgElements, currentX, currentY, svgColor, false)
    return digits
  }

  for (let i = 0; i < measures.length; i++) {
    const measure = measures[i]
    const lineScale = plan ? plan.scale[i] : 1

    if (!Array.isArray(measure)) {
      const N = blockLengthOf(measure)
      const blockW = Math.min(RENDER_CONFIG.multiRestMaxWidth, maxWidth * 0.4)
      origIdx += N
      if (plan ? plan.lineStart[i] && i > 0 : currentX + blockW + doubleWidthOf(i) > maxWidth && currentX > startX) wrapLine()
      replaced = null
      if (currentX === startX) startLine()
      // Same data-rest-m group as a single whole rest, keyed by the block's first measure
      svgElements.push(`<g class="jn-rest-group" data-rest-m="${restIdx[i]}">`)
      svgElements.push(`<rect class="jn-rest-rect" x="${currentX + 2}" y="${currentY - 28}" width="${blockW * lineScale - 4}" height="26" fill="none" stroke="none" rx="3"/>`)
      currentX += renderMultiRestBracket(svgElements, currentX, currentY, N, blockW * lineScale, svgColor)
      svgElements.push(`</g>`)
      if (i === measures.length - 1) {
        renderBarline(svgElements, currentX, currentY, svgColor, true)
        if (currentX + 4 > maxTotalWidth) maxTotalWidth = currentX + 4
      } else {
        renderBarline(svgElements, currentX, currentY, svgColor, false)
        closeDouble(i)
      }
      if (currentX > maxTotalWidth) maxTotalWidth = currentX
      actualMeasureNum += N
      prevVoltaNum = null
      continue
    }

    const measureArr = measure
    const gbar = gridOpts?.grid.bars[i]

    if (measureArr._timeSig) {
      meter = parseMeter(measureArr._timeSig)
      beamGroup = beamGroupLength(meter.beats, meter.beatType)
    }

    let measureWidth = 0
    const rooms = roomsOf(measureArr, meter, ornamentsAt)
    if (!gbar) {
      for (const note of measureArr) measureWidth += noteWidthOf(note)
      measureWidth += timeSigWidthOf(measureArr._timeSig) + tempoWidthOf(measureArr._tempo)
      if (measureArr._key) measureWidth += keySigWidth
      measureWidth += roomWidth(rooms) + doubleWidthOf(i)
    }

    if (gbar ? gbar.line !== line : (plan ? plan.lineStart[i] && i > 0 : currentX + measureWidth > maxWidth && currentX > startX)) wrapLine()
    replaced = null
    if (gbar) currentX = gbar.x

    const atLineStart = gbar ? (i === 0 || gridOpts!.grid.bars[i - 1].line !== gbar.line) : currentX === startX
    const numberDigits = atLineStart ? startLine() : 0
    // What a volta label, a tuplet bracket, a sign or an arc at a line start must clear: the measure
    // number's width
    const labelShift = numberDigits > 0 ? numberDigits * 6 + 4 : 0
    // Everything drawn above this bar's baseline, for placing its signs and words
    const above: Above[] = [...carried]
    const drawn: Above[] = [] // the boxes of this bar's signs and words

    const measureStartX = currentX
    const showVolta = (!gridOpts || gridOpts.top) && measureArr._volta !== undefined
    voltaBar = showVolta
    // The highest anything over this bar may reach: a sign, words, ornaments and what is raised over them
    const ceilingAt = (x: number) => showVolta || (line === 0 && x < headerRight) ? SIGN_TOP_LOW
      : !gridOpts && hairpinAbove ? SIGN_TOP_HAIRPIN : gridOpts ? Infinity : SIGN_TOP
    lineBars.push({ x1: measureStartX, ceiling: ceilingAt(Infinity) })

    const voltaHead = showVolta && prevVoltaNum !== measureArr._volta
    // Right of the measure number and of a volta's "N." label: where a sign or an arc may begin
    const labelEnd = measureStartX + labelShift + (voltaHead ? 6 * String(measureArr._volta).length + 8 : 0)
    // Slurs, and tie arcs lifted over octave dots, are as high as those labels; a plain tie arc passes below
    if (voltaHead) {
      const x1 = measureStartX + labelShift + 4
      voltaLabels.push({ x1, x2: x1 + 6 * String(measureArr._volta).length + 3 })
    }
    if (!gridOpts && line === 0 && measureArr._volta !== undefined && measureStartX < headerRight) lack('header', VOLTA_UNDER_HEADER)
    const clearLabels = (arc: OpenArc) => {
      if (arc === tie && tie.lift === 0 && tie.over + ARC_OVER <= TIE_BASE) return
      arc.x = Math.max(arc.x, labelEnd)
      arc.left = Math.max(arc.left, labelEnd)
    }
    if (atLineStart) {
      if (slur.stop) clearLabels(slur)
      if (tie.stop) clearLabels(tie)
    }

    if (measureArr._key) {
      svgElements.push(`<text x="${currentX + 2}" y="${currentY}" font-family="${FONT_FAMILY}" font-size="13" font-weight="600" fill="${svgColor}">1=${escapeSVG(measureArr._key)}</text>`)
      if (!gbar) currentX += keySigWidth
    }

    // On the shared grid the labels end where the repeat sign or the first note begins
    const labelsEnd = gbar ? gbar.x + gbar.lead - (measureArr._repeatStart ? RENDER_CONFIG.repeatSignWidth : 0) : 0
    if (measureArr._timeSig) {
      const tsX = gbar ? labelsEnd - tempoWidthOf(measureArr._tempo) - timeSigWidthOf(measureArr._timeSig) : currentX
      svgElements.push(`<text x="${tsX + 2}" y="${currentY}" font-family="${FONT_FAMILY}" font-size="13" font-weight="600" fill="${svgColor}">${escapeSVG(measureArr._timeSig)}</text>`)
      if (!gbar) currentX += timeSigWidthOf(measureArr._timeSig)
    }

    // One tempo for the whole score: a full score writes it on the top row
    if (measureArr._tempo) {
      if (!gridOpts || gridOpts.top) renderTempo(svgElements, gbar ? labelsEnd - tempoWidthOf(measureArr._tempo) : currentX, currentY, measureArr._tempo, svgColor)
      if (!gbar) currentX += tempoWidthOf(measureArr._tempo)
    }

    if (gbar) {
      currentX = gbar.x + gbar.lead
    } else if (measureArr._repeatStart) {
      renderRepeatStart(svgElements, currentX, currentY, svgColor)
      currentX += RENDER_CONFIG.repeatSignWidth
    }

    // A lone whole rest draws its own row of 0s here, then shares the closing
    // barline / repeat sign / volta / direction / dynamic / hairpin code below
    // with every other measure (it used to `continue` and drop those markings)
    const isWholeMeasureRest = isWholeRestMeasure(measureArr)
    if (isWholeMeasureRest) {
      const wmWidth = gbar ? gbar.width - gbar.lead : noteWidths['whole'] * lineScale
      // One symbol per beat the meter counts in (6/8: two dotted rests, 5/8: five eighth rests…)
      const sym = wholeRestSymbols(meter.beats, meter.beatType)
      const step = wmWidth / sym.count
      const beatStep = ((meter.beats * 4) / meter.beatType) / sym.count
      // Wrap the rest "0"s in a <g> with data-rest-m so text-editor cursor sync
      // can outline the whole group when caret is in the matching 0--- token.
      const restPartAttr = gridOpts ? ` data-p="${gridOpts.partIndex}"` : ''
      svgElements.push(`<g class="jn-rest-group"${restPartAttr} data-rest-m="${restIdx[i]}">`)
      for (let b = 0; b < sym.count; b++) {
        const zx = gbar ? gbar.digitAt(b * beatStep) : currentX + b * step + 2
        svgElements.push(`<text x="${zx}" y="${currentY}" font-family="${FONT_FAMILY}" font-size="18" fill="${svgColor}" class="jn-rest-beat" data-b="${b}">0</text>`)
        // Same dot as a dotted note's, same underlines as a short note's
        if (sym.dotted) {
          svgElements.push(`<circle cx="${zx + DIGIT_WIDTH + 3}" cy="${currentY - 4}" r="1.5" fill="${svgColor}"/>`)
        }
        for (let l = 1; l <= sym.beamLines; l++) {
          svgElements.push(`<line x1="${zx}" y1="${currentY + l * 4}" x2="${zx + DIGIT_WIDTH}" y2="${currentY + l * 4}" stroke="${svgColor}" stroke-width="1"/>`)
        }
      }
      // Invisible hit/highlight rect spanning the group — gets outlined when active.
      svgElements.push(`<rect class="jn-rest-rect" x="${currentX - 2}" y="${currentY - 18}" width="${wmWidth}" height="26" fill="none" stroke="none" rx="3"/>`)
      svgElements.push(`</g>`)
      const slot = gbar ? { x1: currentX, x2: gbar.x + gbar.width } : { x1: currentX, x2: currentX + wmWidth + rooms[0].tail }
      const keep = measureArr._repeatEnd ? REPEAT_END_KEEP : 0
      const restInkEnd = gbar
        ? gbar.digitAt((sym.count - 1) * beatStep) + DIGIT_WIDTH + (sym.dotted ? 5 : 0)
        : currentX + restRowEnd(meter, wmWidth)
      const orns = placeOrnaments(measureArr[0], ornamentsAt.get(measureArr[0]) ?? [], currentX, 2, restInkEnd, slot, slot.x2 - keep, keep, false)
      renderOrnaments(svgElements, orns, currentY, svgColor)
      above.push(...aboveOfOrnaments(orns))
      lineInk.push(...orns)
      if (gridOpts) {
        if (sym.beamLines > 0) reachDown(sym.beamLines * 4 + 0.5)
        reachUp(topOf(orns))
      }
      currentX = slot.x2
    }

    const cumulative: number[] = []
    {
      let acc = 0
      for (const note of measureArr) {
        cumulative.push(acc)
        acc += noteBeats(note)
      }
    }

    // Tuplet group in progress: where it began, how many notes it still wants, the digit to print.
    // Its length is the first note's `tupletLen` when the group isn't `tuplet` notes long
    // (a quarter + eighth triplet has 2).
    let tupletStartX: number | null = null
    let tupletLeft = 0
    let tupletDigit = 0
    let tupletOver = 0
    // The tie arcs (the height of their ends and of their middle) and the highest slur over the group's
    // notes. A tie arc that runs where the bracket is gets the bracket above it, and above a slur too
    let tupletTies: { foot: number; top: number }[] = []
    let tupletSlur = 0

    // The row of 0s above already stands in for a whole-rest measure's single note
    const noteCount = isWholeMeasureRest ? 0 : measureArr.length
    const noteOrigIdx = gridOpts ? gridOrigIdx[i] : origIdx
    for (let j = 0; j < noteCount; j++) {
      const note = measureArr[j]
      const naturalWidth = noteWidthOf(note)
      let slotX: number
      let x: number
      let slotEnd: number
      let noteWidth: number
      let dashXs: number[] | undefined
      if (gbar) {
        const startBeat = cumulative[j]
        const digitPos = gbar.digitAt(startBeat)
        x = digitPos - digitOffsetOf(note)
        slotX = x - rooms[j].lead
        if (j < noteCount - 1) {
          const nextNote = measureArr[j + 1]
          slotEnd = gbar.digitAt(cumulative[j + 1]) - digitOffsetOf(nextNote) - rooms[j + 1].lead
        } else {
          slotEnd = gbar.x + gbar.width
        }
        noteWidth = Math.max(naturalWidth, slotEnd - x - rooms[j].tail)
        const extra = extraBeatsOf(note)
        if (extra > 0) {
          const step = noteBeats(note) / (extra + 1)
          dashXs = Array.from({ length: extra }, (_, k) => gbar.digitAt(startBeat + (k + 1) * step))
        }
      } else {
        noteWidth = naturalWidth * lineScale
        // The note itself starts after the room of its before marks
        slotX = currentX
        x = slotX + rooms[j].lead
        slotEnd = x + noteWidth + rooms[j].tail
      }

      if (note.tuplet && tupletLeft === 0) {
        tupletStartX = x
        tupletLeft = note.tupletLen ?? note.tuplet
        tupletDigit = note.tuplet
        tupletOver = 0
        tupletTies = []
        tupletSlur = 0
      } else if (!note.tuplet) {
        tupletStartX = null
        tupletLeft = 0
      }

      const isRedrawn = redrawn.has(note)
      const numXOffset = renderNote(svgElements, chordNotesOf(note), x, currentY, svgColor, noteOrigIdx, j, isRedrawn, gridOpts?.partIndex)
      const keep = measureArr._repeatEnd && j === measureArr.length - 1 ? REPEAT_END_KEEP : 0
      const next = j < noteCount - 1 ? slotEnd + rooms[j + 1].lead + firstDigitOf(measureArr[j + 1]) : slotEnd - keep
      // To the digits on both sides, over a barline too
      const digit = x + numXOffset
      const nextDigit = slotEnd + (j < noteCount - 1 ? rooms[j + 1].lead + digitOffsetOf(measureArr[j + 1]) : 2)
      const apart = Math.min(nextDigit - digit, prevDigit.y === currentY ? digit - prevDigit.x : Infinity)
      prevDigit = { x: digit, y: currentY }
      const noteInkEnd = gbar
        ? (dashXs ? dashXs[dashXs.length - 1] + DIGIT_WIDTH : digit + DIGIT_WIDTH + (note.dot ? 5 : 0))
        : x + inkEndOf(note, numXOffset, noteWidth)
      const orns = placeOrnaments(note, ornamentsAt.get(note) ?? [], x, numXOffset, noteInkEnd, { x1: slotX, x2: slotEnd }, next, keep, isRedrawn, apart)
      renderOrnaments(svgElements, orns, currentY, svgColor)
      const top = topOf(orns)
      // Arcs and brackets over this note go above its ornaments
      if (slur.stop) slur.over = Math.max(slur.over, top)
      if (tie.stop) tie.over = Math.max(tie.over, top)
      if (tupletStartX !== null) tupletOver = Math.max(tupletOver, top)
      const marks = marksOfNote(note, x, numXOffset, isRedrawn, orns)
      lineInk.push(...marks)
      if (gridOpts) {
        reachUp(topOf(marks))
        const beamLines = getBeamingLines(note.type)
        if (beamLines > 0) reachDown(beamLines * 4 + 0.5)
        if (drawsOctaveDots(note, isRedrawn) && note.octave < 0) {
          reachDown(10 + Math.max(0, beamLines - 1) * 4 + (-note.octave - 1) * 6 + 1.5)
        }
        if (drawsGrace(note) && note.graceNote!.octave < 0) {
          reachDown((-note.graceNote!.octave - 1) * 5 + 1.2)
        }
        const cExt = chordExtent(chordNotesOf(note), isRedrawn)
        if (cExt > 0) reachDown(cExt + 2)
      }
      const underSlur = !!slur.stop || slurEnds.has(note)
      const underTie = !!tie.stop || tieEnds.has(note)

      // Stop BEFORE start: a note can end one slur and open the next (MusicXML
      // <slur stop/><slur start/>). Starting first overwrote the open arc's
      // origin, so the first arc was lost and the second one drawn from nowhere.
      if (slur.stop === note) {
        above.push(arcOnLine(renderSlurArc, slur, x + numXOffset + 12))
        slur.stop = null
      }
      const pairedStop = slurEnds.get(note)
      if (pairedStop) {
        slur.stop = pairedStop
        slur.x = x + graceRoomOf(note) + 2
        slur.over = top
        slur.left = startX
        slur.y = currentY
        clearLabels(slur)
      }

      // A tie arc closes the same way (stop before start: in a chain 5/ 5/ 5/ the middle note does both)
      if (tie.stop === note) {
        above.push(arcOnLine(renderTieArc, tie, x + numXOffset + TIE_END_DX))
        tie.stop = null
      }
      const tieTo = tieEnds.get(note)
      if (tieTo) {
        tie.stop = tieTo
        tie.x = x + numXOffset + TIE_START_DX
        tie.over = top
        tie.left = startX
        tie.y = currentY
        // Over the dots of both its digits (a key change can give the second a higher octave)
        tie.lift = 6 * Math.max(0, note.octave - 1, tieTo.octave - 1)
        clearLabels(tie)
      }

      if (underTie) {
        // `foot`: where it would run, were it not raised over a mark (which is then in the bracket's way too)
        const base = openBase(tie, TIE_BASE + tie.lift)
        tupletTies.push({ foot: TIE_BASE + tie.lift - ARC_HALF_STROKE, top: TIE_REACH + base - TIE_BASE + ARC_HALF_STROKE })
      }
      if (underSlur) tupletSlur = Math.max(tupletSlur, SLUR_REACH + openBase(slur, SLUR_BASE) - SLUR_BASE + ARC_HALF_STROKE)

      const extraBeats = renderExtensionDashes(svgElements, note, x, numXOffset, noteWidth, currentY, svgColor, dashXs)

      if (note.dot && extraBeats === 0) {
        svgElements.push(`<circle cx="${x + numXOffset + DIGIT_WIDTH + 3}" cy="${currentY - 4}" r="1.5" fill="${svgColor}"/>`)
      }

      const cx = x + numXOffset + 5.5
      if (drawsOctaveDots(note, isRedrawn)) {
        renderOctaveDots(svgElements, cx, currentY, note.octave, svgColor, getBeamingLines(note.type))
        if (note.octave < 0) lineReach = Math.max(lineReach, 10 + Math.max(0, getBeamingLines(note.type) - 1) * 4 - (note.octave + 1) * 6 + 2)
      }

      renderBeamingUnderlines(svgElements, measureArr, j, slotX, x, slotEnd, naturalWidth, currentY, cumulative, beamGroup, svgColor)
      above.push(...aboveOfNote(note, x, numXOffset, isRedrawn, orns))
      // How high this note's ornaments reach, with what is raised over them
      const reach = top === 0 ? 0 : Math.max(top,
        underSlur && top + ARC_OVER > SLUR_BASE ? top + ARC_OVER + SLUR_REACH - SLUR_BASE : 0,
        underTie && top + ARC_OVER > TIE_BASE + tie.lift ? top + ARC_OVER + TIE_REACH - TIE_BASE : 0,
        note.tuplet && top + TUPLET_OVER > TUPLET_BASE ? top + TUPLET_OVER + TUPLET_DIGIT_REACH - TUPLET_BASE : 0)
      if (reach > 0) lack('sign', Math.ceil(reach - ceilingAt(x)))
      if (numberDigits > 0 || voltaHead || line === 0) {
        for (const m of marks) clearOfHeader(m.x1, m.top)
        if (reach > top) marks.push({ x1: x + numXOffset, x2: x + numXOffset + 11, foot: top, top: reach })
        // Every digit but a 1 reaches a little past its 6px
        const numberEnd = startX + 6 * numberDigits + (actualMeasureNum % 10 === 1 ? 0 : 0.5)
        if (numberDigits > 0) lack('number', marksUnderLabel(marks, { x1: startX, x2: numberEnd }, NUMBER_REACH))
        if (voltaHead) lack('volta', marksUnderLabel(marks, voltaLabels[voltaLabels.length - 1], LABEL_REACH))
      }

      currentX = slotEnd

      if (note.tuplet && tupletLeft > 0) {
        tupletLeft--
        if (tupletLeft === 0 && tupletStartX !== null) {
          // At a line start the bracket begins right of the measure number (its left hook ran through
          // it); elsewhere labelShift is 0 and startX is left of every group
          // A tie that ends under the bracket's number where it stands asks for nothing (three octave
          // dots up); each one it goes above can bring it up into the next
          let over = tupletOver
          const reaches = (t: { foot: number; top: number }) =>
            t.top > over && t.foot < TUPLET_DIGIT_REACH + Math.max(0, over + TUPLET_OVER - TUPLET_BASE)
          for (let hit = tupletTies.filter(reaches); hit.length > 0; hit = tupletTies.filter(reaches)) {
            over = Math.max(...hit.map(t => t.top), tupletSlur)
          }
          const lifted = over > tupletOver
          // Lifted over an arc it is as high as a volta's "N.", so it starts right of that too
          const x1 = Math.max(tupletStartX + 2, startX + labelShift, lifted ? labelEnd : 0)
          const tupletEndX = gbar && j === noteCount - 1
            ? Math.min(x + noteWidth, Math.max(x + naturalWidth, gbar.digitAt(cumulative[j] + noteBeats(note)) - 2)) - 2
            : x + noteWidth - 2
          const bracket = renderTupletBracket(svgElements, x1, tupletEndX, currentY, tupletDigit, svgColor, over)
          if (lifted) for (const b of bracket) lack('sign', Math.ceil(b.rise - ceilingAt(b.x1)))
          for (const b of bracket) {
            clearOfHeader(b.x1, b.rise)
            if (gridOpts) reachUp(b.rise)
          }
          above.push(...bracket)
          tupletStartX = null
        }
      }
    }

    if (gbar) {
      currentX = gbar.x + gbar.width
    } else {
      if (i === measures.length - 1 && !measureArr._repeatEnd) {
        renderBarline(svgElements, currentX, currentY, svgColor, true)
        if (currentX + 4 > maxTotalWidth) maxTotalWidth = currentX + 4
      } else if (!measureArr._repeatEnd) {
        renderBarline(svgElements, currentX, currentY, svgColor, false)
        closeDouble(i)
      }

      if (measureArr._repeatEnd) {
        renderRepeatEnd(svgElements, currentX, currentY, svgColor)
      }
    }

    if (currentX > maxTotalWidth) maxTotalWidth = currentX

    if (showVolta) {
      // A volta line stays where it was: on a moved line it is that much higher, over the sign
      renderVoltaBracket(svgElements, measureStartX, currentX, currentY - (headroom[line]?.down ?? 0), measureArr._volta!, voltaHead, svgColor, labelShift)
      if (gridOpts) reachUp((headroom[line]?.down ?? 0) + 44.5)
    }
    prevVoltaNum = showVolta ? measureArr._volta! : null

    const directions = measureArr._directions ?? []
    if (directions.length > 0) {
      // Segno and Coda mark where the music jumps to: signs at the bar's start (right of the
      // measure number and of a volta's "N." label). The marks the music leaves from, and any
      // other words, stay at the bar's end
      const kinds = directions.map(classifyDirection)
      const signs = kinds.filter((k): k is 'segno' | 'coda' => k === 'segno' || k === 'coda')
      const words = directions.filter((_, k) => kinds[k] !== 'segno' && kinds[k] !== 'coda').map(spellSigns)
      const widthOf = (line: string[]) => line.join('').length * WORDS_CHAR_WIDTH + (line.length - 1) * WORDS_GAP
      // Arcs still open here run on past the bar
      if (slur.stop) {
        const base = openBase(slur, SLUR_BASE)
        above.push({ x1: slur.x, x2: currentX, rise: SLUR_REACH + base - SLUR_BASE, foot: base - ARC_HALF_STROKE })
      }
      if (tie.stop) {
        const base = openBase(tie, TIE_BASE + tie.lift)
        above.push({ x1: tie.x, x2: currentX, rise: TIE_REACH + base - TIE_BASE, foot: base - ARC_HALF_STROKE })
      }
      // Several directions, or an earlier bar's running into this one: everything is measured. So is
      // a lone label that something (a dot, an arc, an ornament) reaches into where it would rest
      const several = directions.length > 1 || carried.length > 0
      const loneRise = several || words.length === 0 ? WORDS_REST
        : loneWordsRise([...lineAbove, ...above], lineInk, currentX - 4 - widthOf(words), currentX - 4)
      if (signs.length > 0) {
        const x = labelEnd + 2
        const width = signs.length * (SIGN_SIZE + SIGN_GAP) - SIGN_GAP
        // A row wider than its bar runs on over the next: it clears what the line already holds
        const rise = signRise(several ? [...lineAbove, ...above] : above, x, width)
        lack('sign', rise + SIGN_SIZE - ceilingAt(x))
        signs.forEach((kind, k) => renderSign(svgElements, kind, x + k * (SIGN_SIZE + SIGN_GAP), currentY - rise, svgColor))
        drawn.push({ x1: x, x2: x + width, rise: rise + SIGN_SIZE })
        above.push(...drawn)
      }

      if (words.length > 0) {
        // Words too long for their bar stand one above the other: side by side, the first would sit
        // over the bar before and be read as that bar's
        const stacked = words.length > 1 && widthOf(words) > currentX - 4 - measureStartX - labelShift
        const lines = stacked ? words.map(w => [w]) : [words]
        const natural = Math.max(...lines.map(widthOf))
        const height = WORDS_HEIGHT + (lines.length - 1) * WORDS_LINE
        let right = currentX - 4
        let width = natural
        let rise = WORDS_REST
        if (several || loneRise > WORDS_REST) {
          // They may still run left of their bar as far as the line's start, lifted over whatever is
          // there. With less room they are squeezed a little, then run on to the right
          width = Math.max(Math.min(natural, right - lineStartX), natural * WORDS_SQUEEZE)
          right = Math.max(right, lineStartX + width)
          const x = right - width
          rise = several ? signRise([...lineAbove, ...above], x, width, WORDS_REST) : loneRise
          lack('sign', rise + height - ceilingAt(x))
          // Words as high as a volta's "N." go below it: the label stays where it is
          if (voltaLabels.some(l => l.x1 < right && l.x2 > x)) lack('volta', rise + height + SIGN_GAP - LABEL_REACH)
          if (right > maxTotalWidth) maxTotalWidth = right
        } else {
          // A slur's end can come down close over it (the letters end a little short of the reckoned width)
          lineInk.push({ x1: right - width + 1.5, x2: right, foot: WORDS_REST, top: WORDS_REST + WORDS_HEIGHT })
        }
        const box = { x1: right - width, x2: right, rise: rise + height }
        drawn.push(box)
        // A lone label is in the way of a later bar's pair, but of nothing in its own bar
        lineAbove.push(box)
        lines.forEach((line, k) => {
          const y = currentY - rise - (lines.length - 1 - k) * WORDS_LINE
          const fit = widthOf(line) > width ? ` textLength="${width}" lengthAdjust="spacingAndGlyphs"` : ''
          const spans = line.map((w, n) => n === 0 ? escapeSVG(w) : `<tspan dx="${WORDS_GAP}">${escapeSVG(w)}</tspan>`).join('')
          svgElements.push(`<text x="${right}" y="${y}" font-family="${FONT_FAMILY}" font-size="11" font-style="italic" font-weight="500" fill="${svgColor}" text-anchor="end"${fit}>${spans}</text>`)
        })
      }
    }
    if (gridOpts) for (const d of drawn) reachUp(d.rise + 1)
    carried = [...carried, ...drawn].filter(d => d.x2 > currentX)
    lineAbove.push(...above)

    const chordOffset = measureArr.reduce((m, n) => Math.max(m, chordExtent(chordNotesOf(n), redrawn.has(n))), 0)
    if (chordOffset > 0) maxBottomY = Math.max(maxBottomY, currentY + chordOffset + 36)
    // A hairpin reaches baseline + 35 + chord stack: the next line's volta bracket (its baseline - 44) needs room
    lineChordExtra = Math.max(lineChordExtra, chordOffset + (measureArr._wedge ? HAIRPIN_CLEARANCE : 0))
    lineReach = Math.max(lineReach, chordOffset + (measureArr._wedge ? LINE_REACH_HAIRPIN : measureArr._dynamic ? LINE_REACH_DYNAMIC : LINE_REACH))

    if (measureArr._dynamic) {
      svgElements.push(`<text x="${measureStartX + 2}" y="${currentY + 22 + chordOffset}" font-family="${FONT_FAMILY}" font-size="12" font-style="italic" font-weight="600" fill="${svgColor}">${escapeSVG(measureArr._dynamic)}</text>`)
      if (gridOpts) reachDown(22 + chordOffset + 4)
    }

    if (measureArr._wedge) {
      hairpinHere = true
      const hairpinY = currentY + 30 + chordOffset
      const hairpinH = 5
      const mStartX = measureStartX + 4
      const mEndX = currentX - 4
      if (measureArr._wedge === 'cresc') {
        svgElements.push(`<line x1="${mStartX}" y1="${hairpinY}" x2="${mEndX}" y2="${hairpinY - hairpinH}" stroke="${svgColor}" stroke-width="1" opacity="0.7"/>`)
        svgElements.push(`<line x1="${mStartX}" y1="${hairpinY}" x2="${mEndX}" y2="${hairpinY + hairpinH}" stroke="${svgColor}" stroke-width="1" opacity="0.7"/>`)
      } else {
        svgElements.push(`<line x1="${mStartX}" y1="${hairpinY - hairpinH}" x2="${mEndX}" y2="${hairpinY}" stroke="${svgColor}" stroke-width="1" opacity="0.7"/>`)
        svgElements.push(`<line x1="${mStartX}" y1="${hairpinY + hairpinH}" x2="${mEndX}" y2="${hairpinY}" stroke="${svgColor}" stroke-width="1" opacity="0.7"/>`)
      }
      if (gridOpts) reachDown(30 + chordOffset + hairpinH + 0.5)
    }

    actualMeasureNum++
    // A lone whole rest has no data-m of its own and does not advance origIdx
    // (computeOrigIdxMap mirrors this)
    if (!isWholeMeasureRest) origIdx++
  }

  settleArcs()
  flushRowLine()

  if (gridOpts) {
    while (rowLines.length < gridOpts.grid.lines) rowLines.push({ svg: '', up: 15, down: 4 })
    return { svg: '', lacking, rowLines, bottoms }
  }

  const totalHeight = Math.max(currentY + 40, maxBottomY + 8)
  // Stretched lines leave float noise (1194.0000000000002) in the width
  const finalWidth = Math.ceil(Math.max(maxWidth, maxTotalWidth + 20))

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${finalWidth}" height="${totalHeight}" viewBox="0 0 ${finalWidth} ${totalHeight}">
    ${svgElements.join('\n')}
  </svg>`
  bottoms.push(totalHeight)
  return { svg, lacking, rowLines, bottoms }
}
