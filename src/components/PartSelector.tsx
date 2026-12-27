import { useScoreStore } from '@/store/scoreStore'
import { saveMyPart, clearMyPart, loadMyPart, isGenericPartName } from '@/lib/partMatch'
import { useT } from '@/hooks/useT'

interface PartSelectorProps {
  onPartChange: (idx: number) => Promise<boolean>
}

export default function PartSelector({ onPartChange }: PartSelectorProps) {
  const t = useT()
  const partNames = useScoreStore((s) => s.partNames)
  const selectedPartIdx = useScoreStore((s) => s.selectedPartIdx)
  const showPartSelector = useScoreStore((s) => s.showPartSelector)
  const showAutoDetect = useScoreStore((s) => s.showAutoDetect)
  const matchedMyPart = useScoreStore((s) => s.matchedMyPart)
  const setMatchedMyPart = useScoreStore((s) => s.setMatchedMyPart)
  const scoreView = useScoreStore((s) => s.scoreView)

  if (!showPartSelector || scoreView === 'full') return null

  // Picking a part by hand IS the signal that this is the user's instrument —
  // remember it so every later score defaults here instead of to the melody.
  // Auto-generated names ("Part 2") are skipped: they identify a slot, not an
  // instrument, and would auto-select that index in every unnamed score.
  const handleChange = async (idx: number) => {
    // A part that could not be shown is not the user's instrument
    if (!(await onPartChange(idx))) return
    const name = partNames[idx]
    if (name && !isGenericPartName(name)) {
      saveMyPart(name)
      setMatchedMyPart(true)
    } else {
      setMatchedMyPart(false)  // the selection no longer is the remembered part
    }
  }

  const handleForget = () => {
    clearMyPart()
    setMatchedMyPart(false)
  }

  const remembered = loadMyPart()

  return (
    <div className="space-y-2">
      <label className="text-xs font-medium uppercase tracking-widest" style={{ color: 'var(--color-muted)' }}>
        {t('声部')}
      </label>
      <select
        value={selectedPartIdx}
        onChange={(e) => handleChange(parseInt(e.target.value))}
        className="w-full rounded-lg px-3 py-2 text-sm outline-none appearance-none cursor-pointer transition-colors"
        style={{
          background: 'var(--color-surface-2)',
          border: '1px solid var(--color-border)',
          color: 'var(--color-foreground)',
        }}
      >
        {showAutoDetect && (
          <option value={selectedPartIdx}>{t('🎯 自动选择: {0}', partNames[selectedPartIdx])}</option>
        )}
        {partNames.map((name, i) => (
          <option key={i} value={i}>{name}</option>
        ))}
      </select>

      {matchedMyPart && remembered && (
        <div className="flex items-center justify-between gap-2" style={{ fontSize: 10, color: 'var(--color-muted)' }}>
          <span>{t('已记住你的声部：{0}', remembered)}</span>
          <button
            onClick={handleForget}
            title={t('改回自动选择主旋律')}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              color: 'var(--color-accent)',
              fontSize: 10,
              textDecoration: 'underline',
            }}
          >
            {t('忘记')}
          </button>
        </div>
      )}
    </div>
  )
}
