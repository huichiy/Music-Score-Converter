// Full-score (总谱) SVG page assembler: stacks rows rendered on a shared horizontal grid
// into systems with part names, family brackets, system lines, group barlines, repeat signs,
// double barlines and the shared header. Pure: no store, no DOM (theme read via svgColorOf).

import type { FullScore } from './fullScore'
import { planGrid } from './scoreGrid'
import {
  DOUBLE_BAR_GAP,
  FONT_FAMILY,
  RENDER_CONFIG,
  escapeSVG,
  renderBarlineSpan,
  renderHeader,
  renderRepeatDots,
  renderRepeatEndLines,
  renderRepeatStartLines,
  renderRowOnGrid,
  svgColorOf,
} from './renderer'
import type { RowLine } from './renderer'

export interface SystemBox {
  top: number
  bottom: number
}

/** Bottom y of `renderHeader` (title + Key/Time + optional Tempo) in full-score SVG coordinates. */
export function headerBottomOf(tempoStr: string): number {
  return tempoStr ? 76 : 58
}

const MIN_ROW_STEP = 54
const ROW_INK_GAP = 8
const SYSTEM_GAP = 40
const NAME_FONT_SIZE = 14
const NAME_TO_BRACKET = 12
const BRACKET_TO_SYSTEM = 14 // clear of a thick repeat line on the system line
const BRACKET_HOOK = 8
const BRACKET_STROKE = 2
const NAME_MAX_WIDE = 110
const NAME_MAX_NARROW = 64
const NAME_NARROW_BREAKPOINT = 600
const NAME_MIN_SQUEEZE = 0.7
const BARLINE_UP = 18
const BARLINE_DOWN = 8
const BRACKET_TOP_INK = BARLINE_UP + BRACKET_STROKE / 2
const BRACKET_BOTTOM_INK = BARLINE_DOWN + BRACKET_STROKE / 2
const HEADER_GAP = 10
const BOTTOM_PAD = 24
// Covers the thick final double barline (+4, half-stroke 1.5) and a line-end replaced double bar (+4)
const FINAL_OVERHANG = DOUBLE_BAR_GAP + 2

const FULL_WIDTH_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF\u3000-\u303F\uAC00-\uD7AF]/
const NARROW_ASCII_RE = /[ilI1|!.,;:'`tfrj()[\]]/
const WIDE_ASCII_RE = /[WMmw@%]/

function charWidth14(ch: string): number {
  if (ch === '…') return 12
  if (ch === ' ') return 4
  if (FULL_WIDTH_RE.test(ch)) return NAME_FONT_SIZE
  const code = ch.codePointAt(0) ?? 0
  if (code > 0xFFFF) return NAME_FONT_SIZE
  if (code < 0x80) {
    if (NARROW_ASCII_RE.test(ch)) return 5
    if (WIDE_ASCII_RE.test(ch)) return 11.5
    if (code >= 65 && code <= 90) return 9.5
    return 8
  }
  return 9
}

function measureNameWidth(name: string): number {
  let sum = 0
  for (const ch of name) sum += charWidth14(ch)
  return sum
}

function fitPartName(name: string, maxW: number): { text: string; textLength?: number } {
  if (!name || maxW <= 0) return { text: '' }
  const rawW = measureNameWidth(name)
  if (rawW <= maxW) return { text: name }
  if (rawW * NAME_MIN_SQUEEZE <= maxW) return { text: name, textLength: maxW }
  const chars = Array.from(name)
  const ellipsisW = charWidth14('…')
  const budget = maxW / NAME_MIN_SQUEEZE
  let acc = 0
  let cut = 0
  for (let i = 0; i < chars.length; i++) {
    const cw = charWidth14(chars[i])
    if (acc + cw + ellipsisW > budget) break
    acc += cw
    cut = i + 1
  }
  const truncated = chars.slice(0, cut).join('') + '…'
  const truncW = acc + ellipsisW
  return truncW > maxW ? { text: truncated, textLength: maxW } : { text: truncated }
}

interface FamilyGroup {
  start: number
  end: number
  bracketed: boolean
}

function groupsOf(rows: FullScore['rows']): FamilyGroup[] {
  const groups: FamilyGroup[] = []
  let i = 0
  while (i < rows.length) {
    const fam = rows[i].family
    if (fam === 'other') {
      groups.push({ start: i, end: i, bracketed: false })
      i++
      continue
    }
    let end = i
    while (end + 1 < rows.length && rows[end + 1].family === fam) end++
    groups.push({ start: i, end, bracketed: end > i })
    i = end + 1
  }
  return groups
}

function renderBracket(els: string[], x: number, y1: number, y2: number, color: string): void {
  els.push(
    `<path class="jn-bracket" d="M ${x + BRACKET_HOOK},${y1} L ${x},${y1} L ${x},${y2} L ${x + BRACKET_HOOK},${y2}" fill="none" stroke="${color}" stroke-width="${BRACKET_STROKE}"/>`,
  )
}

/**
 * Render an entire full score (`FullScore`) into a single SVG string, returning the vertical
 * ink bounds (`systems`) of every system for page-break export.
 */
export function renderFullScoreSVG(
  score: FullScore,
  width: number,
  measuresPerLine: number,
  isDark?: boolean,
): { svg: string; systems: SystemBox[] } {
  const svgColor = svgColorOf(isDark)
  const pageWidth = Math.max(1, Math.floor(width))
  const narrow = pageWidth < NAME_NARROW_BREAKPOINT
  const leftPad = narrow ? 12 : 20
  const rightPad = narrow ? 12 : 20
  const maxNameW = narrow ? NAME_MAX_NARROW : NAME_MAX_WIDE

  const longestNameW = score.rows.reduce((m, r) => Math.max(m, measureNameWidth(r.name)), 0)
  const nameColW = Math.min(maxNameW, Math.ceil(longestNameW))
  const nameRightX = leftPad + nameColW
  const bracketX = nameRightX + NAME_TO_BRACKET
  const systemX = bracketX + BRACKET_TO_SYSTEM

  const headerBottom = headerBottomOf(score.tempoStr)
  const barCount = score.rows.reduce((m, r) => Math.max(m, r.measures.length), 0)

  if (score.rows.length === 0 || barCount === 0) {
    const els: string[] = []
    renderHeader(els, pageWidth, systemX, svgColor, score.titleStr, score.keyStr, score.timeStr, score.tempoStr)
    const totalHeight = headerBottom + 40
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${pageWidth}" height="${totalHeight}" viewBox="0 0 ${pageWidth} ${totalHeight}">\n${els.join('\n')}\n</svg>`,
      systems: [],
    }
  }

  const available = Math.max(1, pageWidth - systemX - rightPad - FINAL_OVERHANG)
  const grid = planGrid(
    score.rows.map((r) => r.measures),
    score.timeStr,
    available,
    measuresPerLine,
    systemX,
  )

  const rowLines: RowLine[][] = score.rows.map((row, r) =>
    renderRowOnGrid(row, score.timeStr, grid, {
      top: r === 0,
      partIndex: row.index,
      isDark,
    }),
  )

  const groups = groupsOf(score.rows)
  const rowGroup = new Array<number>(score.rows.length)
  groups.forEach((g, gi) => {
    for (let r = g.start; r <= g.end; r++) rowGroup[r] = gi
  })

  const fittedNames = score.rows.map((r) => fitPartName(r.name, nameColW))

  // Precompute bar flags once across all rows so large scores (30 × 200) stay fast
  const hasRepeatStart = new Array<boolean>(barCount).fill(false)
  const hasRepeatEnd = new Array<boolean>(barCount).fill(false)
  const hasDoubleBar = new Array<boolean>(barCount).fill(false)
  const hasKey = new Array<boolean>(barCount).fill(false)
  const hasTimeSig = new Array<boolean>(barCount).fill(false)
  const hasTempo = new Array<boolean>(barCount).fill(false)
  for (let i = 0; i < barCount; i++) {
    for (let r = 0; r < score.rows.length; r++) {
      const m = score.rows[r].measures[i]
      if (!m) continue
      if (m._repeatStart) hasRepeatStart[i] = true
      if (m._repeatEnd) hasRepeatEnd[i] = true
      if (m._doubleBar) hasDoubleBar[i] = true
      if (m._key) hasKey[i] = true
      if (m._timeSig) hasTimeSig[i] = true
      if (m._tempo) hasTempo[i] = true
    }
  }

  // Bar index ranges per system line
  const lineRanges: { from: number; to: number }[] = []
  for (let i = 0; i < grid.bars.length; i++) {
    const ln = grid.bars[i].line
    if (!lineRanges[ln]) lineRanges[ln] = { from: i, to: i }
    else lineRanges[ln].to = i
  }

  const lastBarIdx = barCount - 1
  const lastBar = grid.bars[lastBarIdx]
  const lastBarRight = lastBar.x + lastBar.width + (hasRepeatEnd[lastBarIdx] ? 0 : DOUBLE_BAR_GAP)
  const rightmostX = Math.max(grid.right, lastBarRight)
  const finalWidth = Math.ceil(Math.max(pageWidth, rightmostX + rightPad))

  const els: string[] = []
  renderHeader(els, finalWidth, systemX, svgColor, score.titleStr, score.keyStr, score.timeStr, score.tempoStr)

  const minFirstBaseline = (score.tempoStr ? RENDER_CONFIG.paddingTopWithTempo : RENDER_CONFIG.paddingTopDefault) + 20
  const systems: SystemBox[] = []

  for (let s = 0; s < grid.lines; s++) {
    const range = lineRanges[s]
    if (!range) continue

    const topInk = Math.max(rowLines[0][s].up, BRACKET_TOP_INK)
    const firstY = s === 0
      ? Math.max(minFirstBaseline, headerBottom + HEADER_GAP + topInk)
      : systems[s - 1].bottom + SYSTEM_GAP + topInk

    const ys = new Array<number>(score.rows.length)
    ys[0] = firstY
    for (let r = 0; r < score.rows.length - 1; r++) {
      const sameGroup = rowGroup[r] === rowGroup[r + 1]
      const down = sameGroup ? rowLines[r][s].down : Math.max(rowLines[r][s].down, BARLINE_DOWN)
      const up = sameGroup ? rowLines[r + 1][s].up : Math.max(rowLines[r + 1][s].up, BARLINE_UP)
      const step = Math.max(MIN_ROW_STEP, down + up + ROW_INK_GAP)
      ys[r + 1] = ys[r] + step
    }

    const lastRow = score.rows.length - 1
    const sysTop = ys[0] - topInk
    const sysBottom = ys[lastRow] + Math.max(rowLines[lastRow][s].down, BRACKET_BOTTOM_INK)
    systems.push({ top: sysTop, bottom: sysBottom })

    // Part names left of every system
    for (let r = 0; r < score.rows.length; r++) {
      const fitted = fittedNames[r]
      if (!fitted.text) continue
      const fitAttr = fitted.textLength !== undefined
        ? ` textLength="${fitted.textLength}" lengthAdjust="spacingAndGlyphs"`
        : ''
      els.push(
        `<text x="${nameRightX}" y="${ys[r]}" class="jn-part-name" font-family="${FONT_FAMILY}" font-size="${NAME_FONT_SIZE}" fill="${svgColor}" text-anchor="end"${fitAttr}>${escapeSVG(fitted.text)}</text>`,
      )
    }

    // Brackets for multi-row non-other families
    for (const g of groups) {
      if (g.bracketed) {
        renderBracket(els, bracketX, ys[g.start] - BARLINE_UP, ys[g.end] + BARLINE_DOWN, svgColor)
      }
    }

    // System line at the left joining all rows
    renderBarlineSpan(els, systemX, ys[0] - BARLINE_UP, ys[lastRow] + BARLINE_DOWN, svgColor, false)

    // Row music content (translated to each row's baseline)
    for (let r = 0; r < score.rows.length; r++) {
      const content = rowLines[r][s].svg
      if (content) {
        els.push(`<g class="jn-row" data-p="${score.rows[r].index}" transform="translate(0, ${ys[r]})">\n${content}\n</g>`)
      } else {
        els.push(`<g class="jn-row" data-p="${score.rows[r].index}" transform="translate(0, ${ys[r]})"></g>`)
      }
    }

    // Repeat signs, barlines, double barlines and final double barline
    for (let i = range.from; i <= range.to; i++) {
      const bar = grid.bars[i]
      if (hasRepeatStart[i]) {
        const rx = bar.x + bar.lead - RENDER_CONFIG.repeatSignWidth
        for (const g of groups) {
          renderRepeatStartLines(els, rx, ys[g.start] - BARLINE_UP, ys[g.end] + BARLINE_DOWN, svgColor)
        }
        for (let r = 0; r < score.rows.length; r++) {
          renderRepeatDots(els, rx + 8, ys[r], svgColor)
        }
      }

      const endX = bar.x + bar.width
      if (hasRepeatEnd[i]) {
        for (let r = 0; r < score.rows.length; r++) {
          renderRepeatDots(els, endX - 8, ys[r], svgColor)
        }
        for (const g of groups) {
          renderRepeatEndLines(els, endX, ys[g.start] - BARLINE_UP, ys[g.end] + BARLINE_DOWN, svgColor)
        }
      } else if (i === lastBarIdx) {
        for (const g of groups) {
          renderBarlineSpan(els, endX, ys[g.start] - BARLINE_UP, ys[g.end] + BARLINE_DOWN, svgColor, true)
        }
      } else {
        const hasDouble = hasDoubleBar[i]
        const nextSameLine = i < range.to
        const nextRepeatTakes = nextSameLine
          && hasRepeatStart[i + 1]
          && !hasKey[i + 1]
          && !hasTimeSig[i + 1]
          && !hasTempo[i + 1]
        const drawSecondThin = hasDouble && !nextRepeatTakes
        for (const g of groups) {
          const y1 = ys[g.start] - BARLINE_UP
          const y2 = ys[g.end] + BARLINE_DOWN
          renderBarlineSpan(els, endX, y1, y2, svgColor, false)
          if (drawSecondThin) {
            renderBarlineSpan(els, endX + DOUBLE_BAR_GAP, y1, y2, svgColor, false)
          }
        }
      }
    }
  }

  const totalHeight = Math.ceil((systems.length > 0 ? systems[systems.length - 1].bottom : headerBottom) + BOTTOM_PAD)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${finalWidth}" height="${totalHeight}" viewBox="0 0 ${finalWidth} ${totalHeight}">\n${els.join('\n')}\n</svg>`
  return { svg, systems }
}
