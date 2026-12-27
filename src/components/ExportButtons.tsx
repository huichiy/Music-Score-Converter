import { useCallback, useEffect, useRef, useState } from 'react'
import { useScoreStore } from '@/store/scoreStore'
import { downloadAsImage, downloadFullScore, downloadPdf } from '@/lib/downloader'
import { headerBottomOf } from '@/lib/fullScoreSvg'
import { isGenericPartName } from '@/lib/partMatch'
import { useT } from '@/hooks/useT'

interface ExportButtonsProps {
  svgRef: React.RefObject<HTMLDivElement | null>
  isDark: boolean
}

type Format = 'png' | 'pdf' | 'jpg'
type Feedback = 'ok' | 'fail'

const FEEDBACK_MS = 1500
const FEEDBACK_TEXT: Record<Feedback, string> = { ok: '已导出 ✓', fail: '导出失败 ✗' }
const STATUS_TEXT: Record<Feedback, string> = { ok: '已导出', fail: '导出失败' }

const LABELS: Record<Format, string> = { png: '导出 PNG', pdf: '导出 PDF（A4 打印）', jpg: '或导出 JPEG' }

// The PDF is laid out for paper from the score itself, not from what the window shows
async function exportPdf(): Promise<boolean> {
  const s = useScoreStore.getState()
  const { printFull, printPart } = await import('@/lib/printLayout')
  if (s.scoreView === 'full' && s.fullScore) {
    return downloadPdf(printFull(s.fullScore, s.measuresPerLine), s.fullScore.titleStr)
  }
  if (!s.currentMeasures) return false
  // One part of several: the sheet and the file say whose it is
  const part = s.partNames.length > 1 ? s.partNames[s.selectedPartIdx] ?? '' : ''
  const title = [s.originalTitleStr, isGenericPartName(part) ? '' : part].filter(Boolean).join(' - ')
  return downloadPdf(
    printPart(s.currentMeasures, s.currentKeyStr, s.originalTimeStr, s.originalTitleStr, s.originalTempoStr, s.measuresPerLine),
    title,
  )
}

export default function ExportButtons({ svgRef, isDark }: ExportButtonsProps) {
  const t = useT()
  const isConverted = useScoreStore((s) => s.isConverted)
  // The feedback is React state, not a write to the button's textContent: React owns that
  // text node, and overwriting it left the label stuck on whatever the timer restored.
  const [feedback, setFeedback] = useState<Partial<Record<Format, Feedback>>>({})
  const [activeFormat, setActiveFormat] = useState<Format | null>(null)
  const [liveStatus, setLiveStatus] = useState('')
  const timers = useRef<Partial<Record<Format, number>>>({})
  const exporting = useRef(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    const pending = timers.current
    return () => {
      mounted.current = false
      Object.values(pending).forEach((t) => window.clearTimeout(t))
    }
  }, [])

  const showFeedback = useCallback((format: Format, result: Feedback) => {
    if (!mounted.current) return   // the export finished after the sidebar was gone
    window.clearTimeout(timers.current[format])   // a second click restarts the 1.5 s, it does not cut it short
    setFeedback((f) => ({ ...f, [format]: result }))
    setLiveStatus(STATUS_TEXT[result])
    timers.current[format] = window.setTimeout(() => {
      setFeedback((f) => ({ ...f, [format]: undefined }))
    }, FEEDBACK_MS)
  }, [])

  if (!isConverted) return null

  const busy = activeFormat !== null

  const run = async (format: Format, exportIt: () => Promise<boolean>) => {
    if (exporting.current) return   // block any second export while one is running
    exporting.current = true
    setActiveFormat(format)
    setLiveStatus('导出中…')
    try {
      showFeedback(format, await exportIt().catch(() => false) ? 'ok' : 'fail')
    } finally {
      exporting.current = false
      if (mounted.current) setActiveFormat(null)
    }
  }

  const exportImage = (type: 'image/png' | 'image/jpeg', ext: 'png' | 'jpg') => run(ext, async () => {
    const svgEl = svgRef.current?.querySelector('svg') as SVGElement | null | undefined
    if (!svgEl) return false
    const { scoreView, fullScore, fullScoreSystems } = useScoreStore.getState()
    return scoreView === 'full' && fullScore
      ? downloadFullScore(type, ext, svgEl, isDark, {
          systems: fullScoreSystems,
          title: fullScore.titleStr,
          headerBottom: headerBottomOf(fullScore.tempoStr),
        })
      : downloadAsImage(type, ext, svgEl, isDark)
  })

  const labelOf = (format: Format) => {
    const result = feedback[format]
    return activeFormat === format ? t('导出中…') : t(result ? FEEDBACK_TEXT[result] : LABELS[format])
  }

  return (
    <div className="space-y-2">
      <label className="text-xs font-medium uppercase tracking-widest" style={{ color: 'var(--color-muted)' }}>
        {t('导出')}
      </label>
      <span className="sr-only" role="status" aria-live="polite">
        {t(liveStatus)}
      </span>
      <button
        type="button"
        disabled={busy}
        aria-busy={activeFormat === 'png'}
        onClick={() => exportImage('image/png', 'png')}
        className="w-full rounded-lg py-2 text-sm font-medium transition-opacity"
        style={{
          background: 'var(--color-accent)',
          color: '#fff',
          border: 'none',
          opacity: busy ? 0.7 : 1,
          cursor: busy ? 'wait' : 'pointer',
        }}
        onMouseEnter={e => { if (!busy) e.currentTarget.style.opacity = '0.85' }}
        onMouseLeave={e => { e.currentTarget.style.opacity = busy ? '0.7' : '1' }}
      >
        {labelOf('png')}
      </button>
      <button
        type="button"
        disabled={busy}
        aria-busy={activeFormat === 'pdf'}
        onClick={() => run('pdf', exportPdf)}
        className="w-full rounded-lg py-2 text-sm font-medium"
        style={{
          background: 'var(--color-surface-2)',
          color: 'var(--color-foreground)',
          border: '1px solid var(--color-border)',
          opacity: busy ? 0.7 : 1,
          cursor: busy ? 'wait' : 'pointer',
        }}
      >
        {labelOf('pdf')}
      </button>
      <button
        type="button"
        disabled={busy}
        aria-busy={activeFormat === 'jpg'}
        onClick={() => exportImage('image/jpeg', 'jpg')}
        className="w-full py-1 text-xs transition-colors"
        style={{
          background: 'none',
          border: 'none',
          color: 'var(--color-muted)',
          opacity: busy ? 0.65 : 1,
          cursor: busy ? 'wait' : 'pointer',
        }}
        onMouseEnter={e => { if (!busy) e.currentTarget.style.color = 'var(--color-foreground)' }}
        onMouseLeave={e => { e.currentTarget.style.color = 'var(--color-muted)' }}
      >
        {labelOf('jpg')}
      </button>
    </div>
  )
}
