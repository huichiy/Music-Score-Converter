import { useScoreStore } from '@/store/scoreStore'

interface ScoreOutputProps {
  svgHtml: string
  outputRef: React.RefObject<HTMLDivElement>
  onNoteClick: (m: number, n: number) => void
  onNoteSeek?: (m: number, n: number, p?: number) => void
}

export default function ScoreOutput({ svgHtml, outputRef, onNoteClick, onNoteSeek }: ScoreOutputProps) {
  const editModeA = useScoreStore((s) => s.editModeA)
  const scoreView = useScoreStore((s) => s.scoreView)
  const isFull = scoreView === 'full'

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as Element
    const noteEl = target.closest('[data-m]') as HTMLElement | null
    if (!noteEl) return
    const m = parseInt(noteEl.dataset.m ?? '-1')
    const n = parseInt(noteEl.dataset.n ?? '-1')
    if (m < 0 || n < 0) return
    // Popup edit is disabled in full score; clicking a note seeks to that row's event
    if (isFull) {
      const p = noteEl.dataset.p !== undefined ? parseInt(noteEl.dataset.p) : NaN
      if (!Number.isNaN(p)) onNoteSeek?.(m, n, p)
      return
    }
    // Edit mode owns the click; otherwise clicking a note starts playback there
    if (editModeA) onNoteClick(m, n)
    else onNoteSeek?.(m, n)
  }

  return (
    <div
      ref={outputRef}
      className={`score-output px-4 py-6 ${!isFull && editModeA ? 'edit-mode' : ''}`}
      dangerouslySetInnerHTML={{ __html: svgHtml }}
      onClick={handleClick}
    />
  )
}
