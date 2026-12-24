// Pure pagination and filename helpers for multi-page full-score export.
// No store, no DOM: unit-tested directly under tsx.

import type { SystemBox } from './fullScoreSvg'

const A4_RATIO = 297 / 210
const LAST_PAGE_BOTTOM_PAD = 24
const FORBIDDEN_FILENAME_RE = /[/\\:*?"<>|\x00-\x1f]+/g
const SVG_OPEN_TAG_RE = /<svg\b[^>]*>/
const SVG_DIM_ATTR_RE = /\s+(?:width|height|viewBox|preserveAspectRatio)=(?:"[^"]*"|'[^']*')/g

export interface PageSlice {
  y: number
  height: number
}

// Printers cut off the outer few mm of the paper, so the drawing stays this far from every edge
const PAGE_MARGIN_MM = 12
const A4_WIDTH_MM = 210

/** The A4 sheet round a drawing of `width`, in the drawing's own pixels; `room` is the height left between the margins. */
export function pageFrame(width: number): { width: number; height: number; margin: number; room: number } {
  if (!(width > 0)) return { width: 0, height: 0, margin: 0, room: 0 }
  const mm = width / (A4_WIDTH_MM - 2 * PAGE_MARGIN_MM)
  const margin = PAGE_MARGIN_MM * mm
  const sheet = width + 2 * margin
  const height = sheet * A4_RATIO
  return { width: sheet, height, margin, room: Math.floor(height - 2 * margin) }
}

/** What stands at the foot of page `index` (from 0): 「茉莉花　2 / 7」; nothing on a lone page */
export function pageLabel(title: string, index: number, count: number): string {
  if (count < 2) return ''
  const name = title.trim()
  return `${name ? name + '　' : ''}${index + 1} / ${count}`
}

/**
 * Split a full-score SVG's vertical `systems` into slices that fill A4 sheets with margins (`pageFrame`).
 * - Returns `[]` when there are no systems or `width <= 0`.
 * - Page 0 starts at `y = 0` so it holds the title block (`0..headerBottom`).
 * - Every page holds at least one whole system; cuts sit at the midpoint of the gap
 *   between adjacent systems so no slur, tie or mark is ever cut at a page edge.
 * - A system taller than an A4 page gets a page of its own height.
 * - The last page is as tall as an A4 page like the others (blank paper below), unless
 *   its single system exceeds the A4 height.
 */
export function pageBreaks(
  systems: SystemBox[],
  width: number,
  headerBottom: number,
): PageSlice[] {
  if (systems.length === 0 || !(width > 0)) return []
  const pageH = pageFrame(width).room
  const cutAfter = (i: number) => (systems[i].bottom + systems[i + 1].top) / 2

  const pages: PageSlice[] = []
  let start = 0
  let startY = 0

  while (start < systems.length) {
    // At least one whole system per page
    let end = start
    while (end + 1 < systems.length) {
      const next = end + 1
      const nextEnd = next < systems.length - 1 ? cutAfter(next) : systems[next].bottom
      if (nextEnd - startY > pageH) break
      end = next
    }

    if (end < systems.length - 1) {
      const cut = cutAfter(end)
      const sliceEnd = start === 0 ? Math.max(cut, headerBottom) : cut
      pages.push({ y: startY, height: sliceEnd - startY })
      startY = sliceEnd
    } else {
      const contentBottom = start === 0
        ? Math.max(systems[end].bottom, headerBottom)
        : systems[end].bottom
      const contentH = contentBottom - startY
      const height = contentH <= pageH ? pageH : Math.ceil(contentH + LAST_PAGE_BOTTOM_PAD)
      pages.push({ y: startY, height })
    }
    start = end + 1
  }

  return pages
}

/**
 * Clean a score title for use as a `.zip` and per-page image file name.
 * Strips `/\:*?"<>|` (and control chars), collapses runs of whitespace, trims outer
 * spaces/dots, and falls back to `'jianpu_score'` when empty.
 */
export function sanitizeExportName(title: string): string {
  const cleaned = title
    .replace(FORBIDDEN_FILENAME_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .trim()
  return cleaned || 'jianpu_score'
}

/**
 * Rewrite only the root `<svg>` tag's dimensions and `viewBox` so a single page slice
 * `[y, y + sliceHeight]` rasterizes at `(pixelWidth, pixelHeight)` and clips strictly
 * at the page edges.
 */
export function sliceSvgMarkup(
  svgMarkup: string,
  width: number,
  y: number,
  sliceHeight: number,
  pixelWidth: number,
  pixelHeight: number,
): string {
  return svgMarkup.replace(SVG_OPEN_TAG_RE, (tag) => {
    const selfClosing = tag.endsWith('/>')
    const body = (selfClosing ? tag.slice(0, -2) : tag.slice(0, -1)).replace(SVG_DIM_ATTR_RE, '')
    const attrs = ` width="${pixelWidth}" height="${pixelHeight}" viewBox="0 ${y} ${width} ${sliceHeight}" preserveAspectRatio="xMinYMin meet"`
    return `${body}${attrs}${selfClosing ? '/>' : '>'}`
  })
}
