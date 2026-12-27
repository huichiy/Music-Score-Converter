import { useScoreStore } from '@/store/scoreStore'
import { transposeOptions } from '@/lib/scoreFile'
import { useT } from '@/hooks/useT'

interface TransposeSelectProps {
  onTranspose: (key: string) => void
}

export default function TransposeSelect({ onTranspose }: TransposeSelectProps) {
  const t = useT()
  const isConverted = useScoreStore((s) => s.isConverted)
  const scoreView = useScoreStore((s) => s.scoreView)
  const originalKeyStr = useScoreStore((s) => s.originalKeyStr)
  const baseFullScore = useScoreStore((s) => s.baseFullScore)
  const fullScore = useScoreStore((s) => s.fullScore)
  const transposeKey = useScoreStore((s) => s.transposeKey)

  if (!isConverted) return null

  const baseKey = scoreView === 'full' ? (baseFullScore?.keyStr || fullScore?.keyStr || originalKeyStr) : originalKeyStr
  const currentValue = transposeKey || baseKey

  return (
    <div className="space-y-2">
      <label className="text-xs font-medium uppercase tracking-widest" style={{ color: 'var(--color-muted)' }}>
        {t('转调')}
      </label>
      <div style={{ position: 'relative' }}>
        <select
          value={currentValue}
          onChange={(e) => onTranspose(e.target.value === baseKey ? '' : e.target.value)}
          className="w-full rounded-lg px-3 py-2 text-sm outline-none appearance-none cursor-pointer"
          style={{
            background: 'var(--color-surface-2)',
            border: '1px solid var(--color-border)',
            color: 'var(--color-foreground)',
            paddingRight: '28px',
          }}
        >
          {transposeOptions(baseKey).map((o) => (
            <option key={o.value} value={o.value}>{t(o.label)}</option>
          ))}
        </select>
        <span style={{
          position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
          fontSize: 10, color: 'var(--color-muted)', pointerEvents: 'none',
        }}>▾</span>
      </div>
    </div>
  )
}
