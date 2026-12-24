// The score laid out for A4 paper, for the PDF: always the same width, whatever the window's is (a
// phone's would put two bars on a line), and always dark on white. Pure: no store, no DOM.

import type { Measure } from '../types/score'
import type { FullScore } from './fullScore'
import { pageBreaks, pageFrame } from './exportPages'
import type { PageSlice } from './exportPages'
import { headerBottomOf, renderFullScoreSVG } from './fullScoreSvg'
import { renderJianpuLines } from './renderer'

export interface PrintLayout { svg: string; width: number; pages: PageSlice[] }

// A digit is about 3 mm high on paper: read from a music stand
const PART_WIDTH = 840
// A full score starts at about 2.4 mm, and gets smaller until its tallest system fits a page
const FULL_WIDTHS = [1000, 1150, 1300, 1500, 1750, 2000]

const widthOf = (svg: string) => parseFloat(/<svg\b[^>]*?\swidth="([\d.]+)"/.exec(svg)?.[1] ?? '0')

export function printPart(
  measures: Measure[], keyStr: string, timeStr: string, titleStr: string, tempoStr: string, measuresPerLine: number,
): PrintLayout {
  const { svg, lines } = renderJianpuLines(measures, keyStr, timeStr, titleStr, PART_WIDTH, tempoStr, false, measuresPerLine)
  const width = widthOf(svg)
  return { svg, width, pages: pageBreaks(lines, width, headerBottomOf(tempoStr)) }
}

export function printFull(score: FullScore, measuresPerLine: number): PrintLayout {
  let layout: PrintLayout = { svg: '', width: 0, pages: [] }
  for (const w of FULL_WIDTHS) {
    const { svg, systems } = renderFullScoreSVG(score, w, measuresPerLine, false)
    const width = widthOf(svg)
    layout = { svg, width, pages: pageBreaks(systems, width, headerBottomOf(score.tempoStr)) }
    const { room } = pageFrame(width)
    if (layout.pages.every((page) => page.height <= room)) break
    // What still does not fit at the widest is made smaller as a page (`renderPageBlob`)
  }
  return layout
}
