import { useState } from 'react'
import { useT } from '@/hooks/useT'

interface SpeedControlProps {
  /** The tempo written at the place the music is at, in BPM */
  written: number
  /** How many times the written tempo it plays at */
  rate: number
  setRate: (rate: number) => void
  disabled: boolean
}

// What can be chosen: slow practice up to well past any 快板
const MIN_BPM = 30
const MAX_BPM = 240
const STEP = 5

const buttonStyle = {
  width: 26, height: 26,
  background: 'var(--color-surface)', color: 'var(--color-foreground)',
  border: '1px solid var(--color-border)', fontSize: 14, lineHeight: 1,
}

/**
 * The practice speed, chosen in BPM: typed, by steps, or with the slider. It is kept as a rate, so a
 * piece that changes tempo keeps its proportions (60 → 120 practised at 30 becomes 60).
 */
export default function SpeedControl({ written, rate, setRate, disabled }: SpeedControlProps) {
  const t = useT()
  const bpm = Math.round(written * rate)
  // What is being typed; null when the box just shows the speed
  const [draft, setDraft] = useState<string | null>(null)

  // A faster passage of a sped-up piece may already be past the limits: it must not jump back to them
  const min = Math.min(MIN_BPM, bpm)
  const max = Math.max(MAX_BPM, bpm)
  const choose = (next: number) => setRate(Math.max(min, Math.min(max, next)) / written)

  const commit = () => {
    const typed = parseInt(draft ?? '')
    if (typed > 0 && typed !== bpm) choose(typed)
    setDraft(null)
  }

  return (
    <div className="flex items-center gap-1.5 playback-speed text-xs" style={{ color: 'var(--color-muted)' }}>
      <span className="shrink-0" title={t('每分钟多少拍（BPM）')}>{t('速度')}</span>
      <button type="button" onClick={() => choose(bpm - STEP)} disabled={disabled || bpm <= min} title={t('慢 {0}', STEP)} aria-label={t('慢 {0} BPM', STEP)}
        className="rounded-md cursor-pointer disabled:opacity-40 shrink-0" style={buttonStyle}>−</button>
      <input
        type="text"
        inputMode="numeric"
        value={draft ?? String(bpm)}
        onFocus={(e) => { setDraft(String(bpm)); e.target.select() }}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 3))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
        }}
        disabled={disabled}
        aria-label={t('播放速度（BPM）')}
        title={t('直接输入 BPM，例如 90')}
        className="playback-bpm rounded-md font-mono text-center shrink-0"
      />
      <button type="button" onClick={() => choose(bpm + STEP)} disabled={disabled || bpm >= max} title={t('快 {0}', STEP)} aria-label={t('快 {0} BPM', STEP)}
        className="rounded-md cursor-pointer disabled:opacity-40 shrink-0" style={buttonStyle}>+</button>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={bpm}
        onChange={(e) => choose(parseInt(e.target.value))}
        disabled={disabled}
        title={t('播放速度')}
        aria-label={t('播放速度')}
        style={{ accentColor: 'var(--color-accent)', cursor: 'pointer' }}
      />
      {/* Keeps its room, so that nothing moves under the pointer */}
      <button type="button" onClick={() => setRate(1)} title={t('回到谱上写的速度（{0}）', written)}
        className="cursor-pointer underline shrink-0" style={{ visibility: rate === 1 ? 'hidden' : 'visible', color: 'var(--color-muted)' }}>{t('原速')}</button>
    </div>
  )
}
