import { useScoreStore } from '@/store/scoreStore'

interface ScoreOutputProps {
  svgHtml: string
  outputRef: React.RefObject<HTMLDivElement>
  onNoteClick: (m: number, n: number, p?: number, rest?: boolean) => void
  onNoteSeek?: (m: number, n: number, p?: number) => void
}

export default function ScoreOutput({ svgHtml, outputRef, onNoteClick, onNoteSeek }: ScoreOutputProps) {
  const editModeA = useScoreStore((s) => s.editModeA)
  const scoreView = useScoreStore((s) => s.scoreView)
  const isFull = scoreView === 'full'

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as Element
    // A beat of a whole-bar rest can only be edited: there is nothing to play from
    const beatEl = target.closest('[data-b]') as HTMLElement | null
    if (beatEl) {
      const bar = beatEl.closest('[data-rest-m]') as HTMLElement | null
      if (editModeA && bar) onNoteClick(parseInt(bar.dataset.restM!), parseInt(beatEl.dataset.b!), isFull ? parseInt(bar.dataset.p!) : undefined, true)
      return
    }
    const noteEl = target.closest('[data-m]') as HTMLElement | null
    if (!noteEl) return
    const m = parseInt(noteEl.dataset.m ?? '-1')
    const n = parseInt(noteEl.dataset.n ?? '-1')
    if (m < 0 || n < 0) return
    // In the full score the row says whose note it is
    const p = isFull ? parseInt(noteEl.dataset.p ?? '') : undefined
    if (Number.isNaN(p)) return
    // Edit mode owns the click; otherwise clicking a note starts playback there
    if (editModeA) onNoteClick(m, n, p)
    else onNoteSeek?.(m, n, p)
  }

  return (
    <div
      ref={outputRef}
      className={`score-output px-4 py-6 ${editModeA ? 'edit-mode' : ''}`}
      dangerouslySetInnerHTML={{ __html: svgHtml }}
      onClick={handleClick}
    />
  )
}
