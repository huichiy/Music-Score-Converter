import { useScoreStore } from '@/store/scoreStore'
import { useT } from '@/hooks/useT'

interface ToolbarProps {
  onEditModeA: () => void
  onEditModeB: () => void
  onReset: () => void
  sidebarHidden: boolean
  onToggleSidebar: () => void
}

export default function Toolbar({ onEditModeA, onEditModeB, onReset, sidebarHidden, onToggleSidebar }: ToolbarProps) {
  const t = useT()
  const originalTitleStr = useScoreStore((s) => s.originalTitleStr)
  const originalKeyStr = useScoreStore((s) => s.originalKeyStr)
  const originalTimeStr = useScoreStore((s) => s.originalTimeStr)
  const currentKeyStr = useScoreStore((s) => s.currentKeyStr)
  const transposeKey = useScoreStore((s) => s.transposeKey)
  const editModeA = useScoreStore((s) => s.editModeA)
  const editTextVisible = useScoreStore((s) => s.editTextVisible)
  const scoreView = useScoreStore((s) => s.scoreView)
  const fullScore = useScoreStore((s) => s.fullScore)

  const isFull = scoreView === 'full'
  const displayTitle = (isFull && fullScore?.titleStr) || originalTitleStr || t('未命名')
  const displayKey = isFull
    ? (fullScore?.keyStr || transposeKey || originalKeyStr)
    : (transposeKey || currentKeyStr || originalKeyStr)
  const displayTime = (isFull && fullScore?.timeStr) || originalTimeStr || '4/4'

  const btnBase = 'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'

  return (
    <div
      className="flex items-center justify-between px-4 py-3 gap-4"
      style={{
        borderBottom: '1px solid var(--color-border)',
        background: 'var(--color-surface)',
      }}
    >
      {/* Score info */}
      <div className="flex items-center gap-3 min-w-0">
        {/* One button for both ways, always in the same place */}
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-expanded={!sidebarHidden}
          aria-controls="app-sidebar"
          aria-label={sidebarHidden ? t('显示侧栏') : t('隐藏侧栏')}
          title={sidebarHidden ? t('显示侧栏') : t('隐藏侧栏')}
          className="w-8 h-8 flex items-center justify-center rounded-lg cursor-pointer shrink-0"
          style={{
            background: 'var(--color-surface-2)',
            border: '1px solid var(--color-border)',
            color: 'var(--color-muted)',
          }}
        >
          {/* A page with its side panel, filled in while the panel shows */}
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
            <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
            <path d="M6 2.5v11" />
            {!sidebarHidden && <path d="M3.75 5v6" strokeWidth="2.2" />}
          </svg>
        </button>
        <h2 className="font-semibold text-base truncate">{displayTitle}</h2>
        {/* On a phone the title needs the room; the score's own header says both */}
        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <span
            className="text-xs px-2 py-0.5 rounded-md font-mono"
            style={{ background: 'var(--color-surface-2)', color: 'var(--color-muted)' }}
          >
            {displayKey}
          </span>
          <span
            className="text-xs px-2 py-0.5 rounded-md font-mono"
            style={{ background: 'var(--color-surface-2)', color: 'var(--color-muted)' }}
          >
            {displayTime}
          </span>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onEditModeA}
          className={btnBase}
          style={{
            background: editModeA ? 'var(--color-accent)' : 'var(--color-surface-2)',
            color: editModeA ? '#fff' : 'var(--color-muted)',
            border: '1px solid var(--color-border)',
          }}
          title={t('点击音符编辑')}
        >
          {t('✏ 点击编辑')}
        </button>
        <button
          onClick={onEditModeB}
          className={btnBase}
          style={{
            background: editTextVisible ? 'var(--color-accent)' : 'var(--color-surface-2)',
            color: editTextVisible ? '#fff' : 'var(--color-muted)',
            border: '1px solid var(--color-border)',
          }}
          title={t('文本编辑模式')}
        >
          {t('≡ 文本')}
        </button>

        {/* Reset — destructive, separated, minimal */}
        <button
          onClick={onReset}
          title={t('重置 / 返回')}
          style={{
            marginLeft: 6,
            background: 'none',
            border: 'none',
            padding: '4px 6px',
            cursor: 'pointer',
            color: 'var(--color-faint)',
            fontSize: 16,
            lineHeight: 1,
            borderRadius: 4,
            transition: 'color 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.color = 'var(--color-accent)')}
          onMouseLeave={e => (e.currentTarget.style.color = 'var(--color-faint)')}
        >
          ✕
        </button>
      </div>
    </div>
  )
}
