import { useScoreStore } from '@/store/scoreStore'
import { FAMILY_LABEL, familyOf, scoreOrder } from '@/lib/fullScore'
import type { Family } from '@/lib/fullScore'
import { useT } from '@/hooks/useT'

interface FullScorePanelProps {
  onTogglePart: (index: number, hidden: boolean) => void
}

interface FamilyBucket {
  family: Family
  indices: number[]
}

export default function FullScorePanel({ onTogglePart }: FullScorePanelProps) {
  const t = useT()
  const partNames = useScoreStore((s) => s.partNames)
  const showPartSelector = useScoreStore((s) => s.showPartSelector)
  const scoreView = useScoreStore((s) => s.scoreView)
  const hiddenParts = useScoreStore((s) => s.hiddenParts)

  if (!showPartSelector || scoreView !== 'full') return null

  const hiddenSet = new Set(hiddenParts)
  const visibleCount = partNames.filter((_, i) => !hiddenSet.has(i)).length

  // Group parts in score order under their family headings
  const ordered = scoreOrder(partNames)
  const groups: FamilyBucket[] = []
  for (const idx of ordered) {
    const fam = familyOf(partNames[idx])
    const prev = groups[groups.length - 1]
    if (prev && prev.family === fam) prev.indices.push(idx)
    else groups.push({ family: fam, indices: [idx] })
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-widest" style={{ color: 'var(--color-muted)' }}>
          {t('显示声部')}
        </span>
        <span className="text-xs font-mono" style={{ color: 'var(--color-muted)' }}>
          {visibleCount}/{partNames.length}
        </span>
      </div>

      <div
        className="rounded-lg p-2.5 space-y-2.5 overflow-y-auto"
        style={{
          background: 'var(--color-surface-2)',
          border: '1px solid var(--color-border)',
          maxHeight: '240px',
        }}
      >
        {groups.map(({ family, indices }) => (
          <div key={family} className="space-y-1">
            <div
              className="text-xs font-medium"
              style={{ color: 'var(--color-muted)', fontSize: '11px', letterSpacing: '0.04em' }}
            >
              {t(FAMILY_LABEL[family])}
            </div>
            <div className="space-y-1">
              {indices.map((idx) => {
                const name = partNames[idx]
                const checked = !hiddenSet.has(idx)
                const isLastTicked = checked && visibleCount <= 1
                return (
                  <label
                    key={idx}
                    className={`flex items-center gap-2 text-xs select-none ${isLastTicked ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                    style={{
                      color: checked ? 'var(--color-foreground)' : 'var(--color-muted)',
                      opacity: isLastTicked ? 0.65 : 1,
                    }}
                    title={isLastTicked ? t('至少保留一个声部') : name}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isLastTicked}
                      onChange={(e) => onTogglePart(idx, !e.target.checked)}
                      style={{
                        accentColor: 'var(--color-accent)',
                        cursor: isLastTicked ? 'not-allowed' : 'pointer',
                        margin: 0,
                        flexShrink: 0,
                      }}
                    />
                    <span className="truncate">{name || `Part ${idx + 1}`}</span>
                  </label>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
