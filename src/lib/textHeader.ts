// Route B header lines (`Title:` / `Key:` / `Time:` / `Tempo:`). One reader for the text
// editor and for OCR merging, so a line one of them calls a header is never read as
// notes by the other.

const FIELD = '(?:Title|Key|Time|Tempo)\\s*[:：]'
export const HEADER_LINE_RE = new RegExp(`^\\s*${FIELD}`, 'i')

export interface HeaderFields { title?: string; key?: string; time?: string; tempo?: string }

/** One line, whitespace collapsed: a line break inside a title would end the header early. */
export function cleanTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim()
}

// The key grammar, in one place: `1=` (spaces allowed around `=`), an accidental before or after
// the letter. The header's `Key:` and the body's key-change token are both built from it.
const KEY_PREFIX = '1\\s*=\\s*'
const KEY_ACC = '[b♭#♯]'
const KEY_RE = new RegExp(`^\\s*(?:${KEY_PREFIX})?(${KEY_ACC}?)\\s*([A-G])(${KEY_ACC}?)`)

/**
 * The key-change token as the text body writes it (`1=D`, `1 = Bb`, `1=♭B`), for the tokenizer
 * (editor.ts) to cut out of a chunk. Nothing may sit between a leading accidental and the letter,
 * and a trailing one must be glued: `1=Db1` is D♭ then 1, `1=D b1` is D then ♭1.
 */
export const KEY_CHANGE_SRC = `${KEY_PREFIX}${KEY_ACC}?[A-G]${KEY_ACC}?`
/** Whether a body token is a key change (`1=…`), before readKey says which key */
export const KEY_CHANGE_TOK = new RegExp(`^${KEY_PREFIX}`)

// "G", "Bb", "B♭", "F♯", and the printed forms "1=G", "♭B", "bB", "#F". Also reads the `1=X`
// key-change token in the body (editor.ts), so a key is spelled the same in both places.
export function readKey(s: string): string | undefined {
  const m = s.match(KEY_RE)
  if (!m) return undefined
  const acc = m[1] || m[3]
  return m[2] + (acc === 'b' || acc === '♭' ? 'b' : acc === '#' || acc === '♯' ? '#' : '')
}

function readTime(s: string): string | undefined {
  const m = s.match(/^\s*(\d+)\s*\/\s*(\d+)/)
  if (m) return `${m[1]}/${m[2]}`
  if (/^\s*C\s*\|/.test(s)) return '2/2'
  if (/^\s*C\b/.test(s)) return '4/4'
  return undefined
}

// "120", "♩=120", "1/4=120", "c. 100": the number after the last "=", else the first one
function readTempo(s: string): string | undefined {
  const tail = s.includes('=') ? s.slice(s.lastIndexOf('=') + 1) : s
  const n = parseFloat(tail.match(/\d+(?:\.\d+)?/)?.[0] ?? '')
  return n > 0 ? String(Math.round(n)) : undefined
}

/**
 * The tempo-change token in the text body: `♩=96`, or `q=96` for a keyboard without the note. The
 * number takes every digit that follows, so the first note needs a space before it.
 */
export const TEMPO_CHANGE_SRC = '[♩qQ]\\s*[=＝]\\s*\\d+(?:\\.\\d+)?'

/** Quarter notes a minute out of such a token; undefined for `♩=0` */
export function readTempoChange(tok: string): number | undefined {
  return Number(readTempo(tok.replace('＝', '='))) || undefined
}

/**
 * The fields on one header line, or null when it isn't one. A `Title:` line is all
 * title; Key / Time / Tempo may share a line (`Key: C   Time: 4/4   Tempo: 120`).
 */
export function parseHeaderLine(line: string): HeaderFields | null {
  if (!HEADER_LINE_RE.test(line)) return null
  const title = line.match(/^\s*Title\s*[:：]\s*(.*)$/i)
  if (title) {
    const t = cleanTitle(title[1])
    return t ? { title: t } : {}
  }
  const out: HeaderFields = {}
  const re = new RegExp(`(Key|Time|Tempo)\\s*[:：]([\\s\\S]*?)(?=\\b${FIELD}|$)`, 'gi')
  for (const m of line.matchAll(re)) {
    const name = m[1].toLowerCase()
    if (name === 'key') out.key ??= readKey(m[2])
    else if (name === 'time') out.time ??= readTime(m[2])
    else out.tempo ??= readTempo(m[2])
  }
  return out
}
