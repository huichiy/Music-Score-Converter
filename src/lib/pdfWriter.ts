// A minimal PDF writer: A4 pages, each one JPEG picture that fills the sheet. Pure, no DOM.

export interface PdfPage { jpeg: Uint8Array; width: number; height: number }   // size in pixels

// A4 in PDF points (1/72 inch)
const A4_WIDTH = 595.28
const A4_HEIGHT = 841.89

/** A PDF text string: UTF-16 with a byte order mark, so a Chinese title reads right */
function pdfText(s: string): string {
  let hex = 'FEFF'
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase()
  return `<${hex}>`
}

export function buildPdf(pages: PdfPage[], title: string): Uint8Array {
  const chunks: Uint8Array[] = []
  let size = 0
  const push = (part: string | Uint8Array) => {
    // Everything written as text here is ASCII, but for the comment that marks the file as binary
    const bytes = typeof part === 'string' ? Uint8Array.from(part, (c) => c.charCodeAt(0)) : part
    chunks.push(bytes)
    size += bytes.length
  }
  const offsets: number[] = []
  const object = (id: number, body: string, stream?: Uint8Array) => {
    offsets[id] = size
    push(`${id} 0 obj\n${body}\n`)
    if (stream) { push('stream\n'); push(stream); push('\nendstream\n') }
    push('endobj\n')
  }

  push('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n')
  // 1 catalog, 2 page tree, 3 info, then page / contents / picture for every page
  const pageId = (i: number) => 4 + i * 3
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`)
  object(3, `<< /Title ${pdfText(title)} >>`)
  const draw = Uint8Array.from(`q ${A4_WIDTH} 0 0 ${A4_HEIGHT} 0 0 cm /Im Do Q`, (c) => c.charCodeAt(0))
  pages.forEach(({ jpeg, width, height }, i) => {
    const id = pageId(i)
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH} ${A4_HEIGHT}] /Resources << /XObject << /Im ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`)
    object(id + 1, `<< /Length ${draw.length} >>`, draw)
    object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg)
  })

  const xref = size
  const count = offsets.length
  push(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let id = 1; id < count; id++) push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

  const out = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length }
  return out
}
