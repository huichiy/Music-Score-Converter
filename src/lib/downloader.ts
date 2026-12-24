import { pageBreaks, pageFrame, pageLabel, sanitizeExportName, sliceSvgMarkup } from './exportPages'
import type { PageSlice } from './exportPages'
import { buildPdf } from './pdfWriter'
import type { PdfPage } from './pdfWriter'
import type { PrintLayout } from './printLayout'
import type { SystemBox } from './fullScoreSvg'
import { FONT_FAMILY, svgColorOf } from './renderer'

// iOS Safari silently produces a blank canvas past ~16.7M pixels (4096 × 4096);
// other mobile browsers have similar caps. A long score at 2× easily crosses it.
const MAX_CANVAS_PIXELS = 16_000_000
const URL_REVOKE_MS = 30_000
// A4 at 300 dpi
const PRINT_PIXELS = 2480
const PRINT_QUALITY = 0.92

/**
 * Export scale for a width × height SVG: the usual 2× for sharpness, reduced
 * just enough to stay under the canvas pixel cap. A very large score therefore
 * exports softer instead of blank.
 */
export function clampExportScale(width: number, height: number, desired = 2, maxPixels = MAX_CANVAS_PIXELS): number {
  if (!(width > 0) || !(height > 0)) return desired
  return Math.min(desired, Math.sqrt(maxPixels / (width * height)))
}

/**
 * Renders the score SVG to a canvas and saves it as an image file. Resolves true once the
 * download was triggered, false when the browser could not produce the image. It never
 * touches the DOM beyond that: the caller owns whatever feedback is shown.
 */
export async function downloadAsImage(
  type: 'image/png' | 'image/jpeg',
  extension: 'png' | 'jpg',
  svgElement: SVGElement,
  isDark: boolean,
): Promise<boolean> {
  let url = ''
  try {
    await document.fonts.ready
    const svgData = new XMLSerializer().serializeToString(svgElement)
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return false
    url = URL.createObjectURL(new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' }))

    // The browser may fail to decode the serialized SVG: that rejects, and we report false
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('svg image failed to load'))
      img.src = url
    })
    await document.fonts.ready

    const w = (svgElement as SVGSVGElement).width.baseVal.value
    const h = (svgElement as SVGSVGElement).height.baseVal.value
    const scale = clampExportScale(w, h)
    canvas.width = Math.floor(w * scale)
    canvas.height = Math.floor(h * scale)
    ctx.fillStyle = isDark ? '#131210' : '#FFFFFF'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.scale(scale, scale)
    ctx.drawImage(img, 0, 0)
    const dataUrl = canvas.toDataURL(type)
    // An unusable canvas exports as the empty data URL "data:,"
    if (dataUrl.length < 32) return false
    const link = document.createElement('a')
    link.download = `jianpu_score.${extension}`
    link.href = dataUrl
    link.click()
    return true
  } catch {
    return false
  } finally {
    if (url) URL.revokeObjectURL(url)
  }
}

export type PageImageBytes = Blob | Uint8Array

/**
 * Render pages strictly one after the other and pack them into a zip (`<safeName>_1.<ext>`, …).
 * Loads JSZip lazily and returns `null` if any page fails so callers download nothing.
 */
export async function assemblePagesZip(
  pages: PageSlice[],
  renderPage: (page: PageSlice, index: number) => Promise<PageImageBytes | null>,
  safeName: string,
  extension: 'png' | 'jpg',
): Promise<Uint8Array | null> {
  try {
    const { default: JSZip } = await import('jszip')
    const zip = new JSZip()
    for (let i = 0; i < pages.length; i++) {
      const bytes = await renderPage(pages[i], i)
      if (!bytes) return null
      if (bytes instanceof Uint8Array && bytes.byteLength === 0) return null
      if (typeof Blob !== 'undefined' && bytes instanceof Blob && bytes.size === 0) return null
      zip.file(`${safeName}_${i + 1}.${extension}`, bytes)
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array' })
    return zipBytes.byteLength > 0 ? zipBytes : null
  } catch {
    return null
  }
}

interface PageRender { blob: Blob; width: number; height: number }

// `print`: exactly one A4 sheet at 300 dpi, a system too tall for it drawn smaller. Without it the page
// is at the screen's 2x, and grows for such a system
async function renderPageBlob(
  rawSvg: string,
  width: number,
  page: PageSlice,
  label: string,
  type: 'image/png' | 'image/jpeg',
  isDark: boolean,
  print = false,
): Promise<PageRender | null> {
  const frame = pageFrame(width)
  const sheetH = print ? frame.height : Math.max(frame.height, page.height + 2 * frame.margin)
  const scale = clampExportScale(frame.width, sheetH, print ? PRINT_PIXELS / frame.width : 2)
  const shrink = print ? Math.min(1, frame.room / page.height) : 1
  const canvasW = Math.floor(frame.width * scale)
  const canvasH = Math.floor(sheetH * scale)
  const margin = Math.round(frame.margin * scale)
  const sliceW = Math.round(width * scale * shrink)
  const sliceH = Math.round(page.height * scale * shrink)
  if (!(canvasW > 0) || !(canvasH > 0) || !(sliceW > 0) || !(sliceH > 0)) return null

  const pageSvg = sliceSvgMarkup(rawSvg, width, page.y, page.height, sliceW, sliceH)
  const canvas = document.createElement('canvas')
  const img = new Image()
  let url = ''
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    url = URL.createObjectURL(new Blob([pageSvg], { type: 'image/svg+xml;charset=utf-8' }))
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('svg page image failed to load'))
      img.src = url
    })
    await document.fonts.ready

    canvas.width = canvasW
    canvas.height = canvasH
    ctx.fillStyle = isDark ? '#131210' : '#FFFFFF'
    ctx.fillRect(0, 0, canvasW, canvasH)
    ctx.drawImage(img, Math.round((canvasW - sliceW) / 2), margin, sliceW, sliceH)
    ctx.fillStyle = svgColorOf(isDark)
    ctx.font = `${margin * 0.24}px ${FONT_FAMILY}`   // 2.9 mm on paper, a little smaller than the digits
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, canvasW / 2, canvasH - margin * 0.55, canvasW - 2 * margin)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, print ? PRINT_QUALITY : undefined))
    return blob && blob.size > 0 ? { blob, width: canvasW, height: canvasH } : null
  } catch {
    return null
  } finally {
    if (url) URL.revokeObjectURL(url)
    img.src = ''
    canvas.width = 0
    canvas.height = 0
  }
}

export interface FullScoreExportOptions {
  systems: SystemBox[]
  title: string
  headerBottom: number
}

/**
 * Exports a full score: one page delegates straight to `downloadAsImage` (same filename
 * and single image as today); multiple pages render each A4-shaped page sequentially at 2×
 * (under the per-page canvas cap) into `<title>.zip` holding `<title>_1.<ext>`, …
 */
export async function downloadFullScore(
  type: 'image/png' | 'image/jpeg',
  extension: 'png' | 'jpg',
  svgElement: SVGElement,
  isDark: boolean,
  opts: FullScoreExportOptions,
): Promise<boolean> {
  const w = (svgElement as SVGSVGElement).width.baseVal.value
  const pages = pageBreaks(opts.systems, w, opts.headerBottom)
  if (pages.length <= 1) {
    return downloadAsImage(type, extension, svgElement, isDark)
  }

  try {
    await document.fonts.ready
    const rawSvg = new XMLSerializer().serializeToString(svgElement)
    const safeName = sanitizeExportName(opts.title)

    const zipBytes = await assemblePagesZip(
      pages,
      async (page, i) => (await renderPageBlob(rawSvg, w, page, pageLabel(opts.title, i, pages.length), type, isDark))?.blob ?? null,
      safeName,
      extension,
    )
    if (!zipBytes) return false

    saveBytes(zipBytes, 'application/zip', `${safeName}.zip`)
    return true
  } catch {
    return false
  }
}

function saveBytes(bytes: Uint8Array, type: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }))
  const link = document.createElement('a')
  link.download = fileName
  link.href = url
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), URL_REVOKE_MS)
}

/**
 * Saves the score as `<title>.pdf`, one A4 sheet a page. The pages are pictures: a page of text would
 * need the Chinese fonts inside the file. Resolves false when a page could not be drawn; nothing is
 * downloaded then.
 */
export async function downloadPdf(layout: PrintLayout, title: string): Promise<boolean> {
  const { svg, width, pages } = layout
  if (pages.length === 0) return false
  try {
    await document.fonts.ready
    const drawn: PdfPage[] = []
    for (let i = 0; i < pages.length; i++) {
      const page = await renderPageBlob(svg, width, pages[i], pageLabel(title, i, pages.length), 'image/jpeg', false, true)
      if (!page) return false
      drawn.push({ jpeg: new Uint8Array(await page.blob.arrayBuffer()), width: page.width, height: page.height })
    }
    saveBytes(buildPdf(drawn, title), 'application/pdf', `${sanitizeExportName(title)}.pdf`)
    return true
  } catch {
    return false
  }
}
