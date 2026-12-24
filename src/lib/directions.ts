// The one classifier for a measure's direction text (Fine / D.C. / D.S. / Segno / To Coda / Coda).
// Import (what to keep), playback (where to jump) and Route B (which tag to write) all
// use it. Two copies drifted before: playback followed "Da Capo al Fine", the text
// editor dropped it, so opening and saving a score changed how it was performed.

export type DirectionKind = 'fine' | 'dc' | 'ds' | 'segno' | 'tocoda' | 'coda' | null

/**
 * Case-insensitive match on how the text STARTS, because MusicXML keeps the printed
 * words ("D.C. al Fine", "DS al Coda", "Da Capo") and engravers differ on the dots. A 𝄋 / 𝄌
 * printed in front of such words ("𝄌 To Coda") is decoration: the words decide.
 */
export function classifyDirection(text: string | undefined | null): DirectionKind {
  const d = (text ?? '').trim().toLowerCase()
  if (!d) return null
  const afterSign = d.replace(/^[𝄋𝄌]\s*/u, '')
  if (afterSign !== d) return classifyDirection(afterSign) ?? (d.startsWith('𝄋') ? 'segno' : 'coda')
  if (/^fine\b/.test(d)) return 'fine'
  if (/^(d\.?\s*c\b|da\s+capo\b)/.test(d)) return 'dc'
  if (/^(d\.?\s*s\b|dal\s+segno\b)/.test(d)) return 'ds'
  if (/^segno\b/.test(d)) return 'segno'
  if (/^to(\s+coda\b|\s*𝄌)/u.test(d)) return 'tocoda'
  if (/^coda\b/.test(d)) return 'coda'
  return null
}

/**
 * A bar's directions with `texts` written after them, in reading order: at most one of each kind,
 * a repeated kind keeps the last one written. Free text ("rit.") is no kind and is only never
 * doubled. The import and the text reader both build a bar's list here.
 */
export function addDirections(list: readonly string[] | undefined, texts: readonly string[] = []): string[] {
  let out = [...(list ?? [])]
  for (const text of texts) {
    if (!text) continue
    const kind = classifyDirection(text)
    out = [...out.filter(d => (kind ? classifyDirection(d) !== kind : d !== text)), text]
  }
  return out
}
