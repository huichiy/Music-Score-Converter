// Shared horizontal layout grid for the full score (总谱): every bar's line, x, width and lead,
// plus `digitAt(beat)` / `slotEnd(beat)` so all parts align vertically on equal beats.
// Pure: no DOM, no store. Imports every width, room and line-breaking helper from renderer.ts.

import type { MeasureArray } from '@/types/score'
import { noteBeats } from './duration'
import { parseMeter } from './meter'
import {
  DIGIT_WIDTH,
  DOUBLE_BAR_GAP,
  KEY_SIG_WIDTH,
  RENDER_CONFIG,
  digitOffsetOf,
  extraBeatsOf,
  isWholeRestMeasure,
  noteWidthOf,
  ornamentsByNote,
  planLines,
  roomsOf,
  tempoWidthOf,
  timeSigWidthOf,
  wholeRestSymbols,
} from './renderer'
import type { ItemWidth } from './renderer'

export interface GridBar {
  line: number
  x: number
  width: number
  /** Fixed width at the bar's start before beat 0: key change, time signature, repeat start */
  lead: number
  /** Left edge of the digit sounding at `beat` (0-indexed within the bar) */
  digitAt(beat: number): number
  /** Right edge of the grid slot starting at `beat` */
  slotEnd(beat: number): number
}

export interface ScoreGrid {
  bars: GridBar[]
  lines: number
  left: number
  right: number
}

const BEAT_EPS = 1e-6
// Air between a barline and the first digit, on top of the 2px a digit starts into its slot: with
// several rows on one barline a digit standing right against it reads as part of the line
const BAR_AIR = 6

interface Segment {
  start: number
  end: number
  startIdx: number
  endIdx: number
  left: number
  right: number
  nextLeft: number
}

interface BarLayout {
  beats: number[]
  d: number[]
  barEndBeat: number
  naturalContentW: number
  lead: number
  hasDouble: boolean
  nextRepeatTakes: boolean
  doubleW: number
}

/** Merge raw beat values within BEAT_EPS, snapping near-integers to exact integers. */
function uniqueBeats(raw: number[]): number[] {
  const snapped = raw.map((b) => (Math.abs(b - Math.round(b)) <= BEAT_EPS ? Math.round(b) : b))
  snapped.sort((a, b) => a - b)
  const out: number[] = []
  for (const b of snapped) {
    if (out.length === 0 || b - out[out.length - 1] > BEAT_EPS) out.push(b)
  }
  return out
}

function indexOfBeat(beats: number[], target: number): number {
  let lo = 0
  let hi = beats.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const diff = beats[mid] - target
    if (Math.abs(diff) <= BEAT_EPS) return mid
    if (diff < 0) lo = mid + 1
    else hi = mid - 1
  }
  // Fallback: nearest beat
  let best = 0
  let bestDist = Infinity
  for (let i = 0; i < beats.length; i++) {
    const dist = Math.abs(beats[i] - target)
    if (dist < bestDist) { bestDist = dist; best = i }
  }
  return best
}

/**
 * Plan the shared horizontal grid for all rows of a full score.
 * Collects every onset across all rows (plus every beat inside notes longer than a beat and
 * inside whole-bar rests), walks onsets left to right so left-of-digit marks take their room
 * before the shared digit x, breaks lines via `planLines`, and distributes line slack in
 * proportion to beats.
 */
export function planGrid(
  rows: MeasureArray[][],
  timeStr: string,
  available: number,
  perLine: number,
  left: number,
): ScoreGrid {
  const barCount = rows.reduce((most, r) => Math.max(most, r.length), 0)
  if (barCount === 0) return { bars: [], lines: 0, left, right: left }

  const rowOrnaments = rows.map((row) => ornamentsByNote(row))
  let meter = parseMeter(timeStr)

  const barLayouts: BarLayout[] = []
  const itemWidths: ItemWidth[] = []
  const breaks: boolean[] = []

  for (let i = 0; i < barCount; i++) {
    const timeSig = rows.find((r) => r[i]?._timeSig)?.[i]._timeSig
    if (timeSig) meter = parseMeter(timeSig)
    const meterBeats = (meter.beats * 4) / meter.beatType

    const hasKey = rows.some((r) => !!r[i]?._key)
    const hasRepeatStart = rows.some((r) => !!r[i]?._repeatStart)
    const hasRepeatEnd = rows.some((r) => !!r[i]?._repeatEnd)
    const hasDouble = i < barCount - 1 && rows.some((r) => !!r[i]?._doubleBar) && !hasRepeatEnd
    const nextRepeatTakes = i < barCount - 1
      && rows.some((r) => !!r[i + 1]?._repeatStart)
      && !rows.some((r) => !!r[i + 1]?._key)
      && !rows.some((r) => !!r[i + 1]?._timeSig || !!r[i + 1]?._tempo)
    const doubleW = hasDouble && !nextRepeatTakes ? DOUBLE_BAR_GAP : 0
    const atEnd = hasDouble && nextRepeatTakes ? DOUBLE_BAR_GAP : 0
    const lead = (hasKey ? KEY_SIG_WIDTH : 0)
      + timeSigWidthOf(timeSig)
      + tempoWidthOf(rows.find((r) => r[i]?._tempo)?.[i]._tempo)
      + (hasRepeatStart ? RENDER_CONFIG.repeatSignWidth : 0)

    const allSegs: Segment[] = []
    const rawBeats: number[] = [0]

    for (let r = 0; r < rows.length; r++) {
      const measure = rows[r][i]
      if (!measure || measure.length === 0) continue
      const rooms = roomsOf(measure, meter, rowOrnaments[r], hasRepeatEnd)

      if (isWholeRestMeasure(measure)) {
        const sym = wholeRestSymbols(meter.beats, meter.beatType)
        const beatStep = meterBeats / sym.count
        const segW = RENDER_CONFIG.noteWidths.whole / sym.count
        const minRight = DIGIT_WIDTH + (sym.dotted ? 5 : 0)
        const baseRight = Math.max(segW - 2, minRight)
        for (let b = 0; b < sym.count; b++) {
          const start = b * beatStep
          const end = (b + 1) * beatStep
          rawBeats.push(start, end)
          allSegs.push({
            start,
            end,
            startIdx: 0,
            endIdx: 0,
            left: 2,
            right: baseRight + (b === sym.count - 1 ? rooms[0].tail : 0),
            nextLeft: b < sym.count - 1 ? 2 : 0,
          })
        }
        continue
      }

      const rowSegs: Segment[] = []
      let beat = 0
      for (let j = 0; j < measure.length; j++) {
        const note = measure[j]
        const dur = noteBeats(note)
        const extra = extraBeatsOf(note)
        const count = extra + 1
        const step = dur / count
        const digitOff = digitOffsetOf(note)
        // noteWidthOf(note) - digitOff = baseWidth - 2 (accidental & grace rooms cancel out)
        const baseWidth = noteWidthOf(note) - digitOff + 2
        const segW = baseWidth / count
        const minRight = DIGIT_WIDTH + (note.dot && extra === 0 ? 5 : 0)
        const segRight = Math.max(segW - 2, minRight)
        for (let b = 0; b < count; b++) {
          const start = beat + b * step
          const end = b === count - 1 ? beat + dur : beat + (b + 1) * step
          rawBeats.push(start, end)
          rowSegs.push({
            start,
            end,
            startIdx: 0,
            endIdx: 0,
            left: b === 0 ? rooms[j].lead + digitOff : 2,
            right: segRight + (b === count - 1 ? rooms[j].tail : 0),
            nextLeft: 0,
          })
        }
        beat += dur
      }
      for (let k = 0; k < rowSegs.length - 1; k++) rowSegs[k].nextLeft = rowSegs[k + 1].left
      allSegs.push(...rowSegs)
    }

    const beats = uniqueBeats(rawBeats)
    if (beats.length < 2) beats.push(meterBeats)
    const lastIdx = beats.length - 1
    const barEndBeat = beats[lastIdx]

    const endingAt: Segment[][] = Array.from({ length: beats.length }, () => [])
    const startingAtZero: Segment[] = []
    for (const seg of allSegs) {
      seg.startIdx = indexOfBeat(beats, seg.start)
      seg.endIdx = indexOfBeat(beats, seg.end)
      endingAt[seg.endIdx].push(seg)
      if (seg.startIdx === 0) startingAtZero.push(seg)
    }

    const d = new Array<number>(beats.length).fill(0)
    d[0] = BAR_AIR + startingAtZero.reduce((m, s) => Math.max(m, s.left), 2)

    for (let k = 1; k < lastIdx; k++) {
      // Strictly monotonic in time even if an earlier onset had a wide grace/accidental in another row
      let x = d[k - 1] + (beats[k] - beats[k - 1]) * 16
      for (const s of endingAt[k]) {
        if (s.nextLeft > 0) x = Math.max(x, d[s.startIdx] + s.right + s.nextLeft)
      }
      d[k] = x
    }

    let naturalContentW = d[lastIdx - 1] + DIGIT_WIDTH
    for (const s of allSegs) {
      if (s.nextLeft === 0) naturalContentW = Math.max(naturalContentW, d[s.startIdx] + s.right)
    }
    d[lastIdx] = naturalContentW

    barLayouts.push({ beats, d, barEndBeat, naturalContentW, lead, hasDouble, nextRepeatTakes, doubleW })
    itemWidths.push({ flex: naturalContentW, fixed: lead + doubleW, atEnd })
    breaks.push(i > 0 && rows.some((r) => !!r[i]?._lineBreak))
  }

  const plan = planLines(itemWidths, breaks, available, perLine > 0 ? perLine : Infinity)

  const bars: GridBar[] = []
  let line = 0
  let curX = left
  let right = left

  for (let i = 0; i < barCount; i++) {
    if (i > 0 && plan.lineStart[i]) {
      // A double barline replaced by a repeat start on the same line is drawn after all at a line end
      const prev = barLayouts[i - 1]
      if (prev.hasDouble && prev.nextRepeatTakes) right = Math.max(right, curX + DOUBLE_BAR_GAP)
      line++
      curX = left
    }
    const info = barLayouts[i]
    const scale = plan.scale[i]
    const contentW = info.naturalContentW * scale
    const slack = contentW - info.naturalContentW
    const width = info.lead + contentW
    const x = curX
    const barRight = x + width
    const m = info.beats.length - 1
    const stretchedD = new Array<number>(m)
    for (let k = 0; k < m; k++) {
      const shift = info.barEndBeat > 0 ? slack * (info.beats[k] / info.barEndBeat) : 0
      stretchedD[k] = x + info.lead + info.d[k] + shift
    }

    const digitAt = (beat: number): number => {
      if (m === 0) return x + info.lead + 2
      if (beat <= BEAT_EPS) return stretchedD[0]
      if (beat >= info.barEndBeat - BEAT_EPS) return barRight
      for (let k = 0; k < m; k++) {
        if (Math.abs(info.beats[k] - beat) <= BEAT_EPS) return stretchedD[k]
        if (info.beats[k] < beat && beat < info.beats[k + 1]) {
          const x0 = stretchedD[k]
          const x1 = k + 1 < m ? stretchedD[k + 1] : barRight
          const frac = (beat - info.beats[k]) / (info.beats[k + 1] - info.beats[k])
          return x0 + (x1 - x0) * frac
        }
      }
      return barRight
    }

    const slotEnd = (beat: number): number => {
      if (m === 0 || beat >= info.barEndBeat - BEAT_EPS) return barRight
      let idx = 0
      for (let k = 0; k < m; k++) {
        if (info.beats[k] <= beat + BEAT_EPS) idx = k
        else break
      }
      if (idx >= m - 1) return barRight
      const cur = stretchedD[idx]
      const nxt = stretchedD[idx + 1]
      return Math.min(barRight, Math.max(cur + (nxt - cur) / 2, nxt - 2))
    }

    bars.push({ line, x, width, lead: info.lead, digitAt, slotEnd })
    curX = barRight + info.doubleW
    right = Math.max(right, curX)
  }

  return { bars, lines: line + 1, left, right }
}
