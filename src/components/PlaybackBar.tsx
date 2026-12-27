import type { usePlayback } from '@/hooks/usePlayback'
import { secondsAt, tempoAt } from '@/lib/playback'
import SpeedControl from './SpeedControl'
import { useT } from '@/hooks/useT'

interface PlaybackBarProps {
  playback: ReturnType<typeof usePlayback>
}

function fmt(seconds: number): string {
  const sec = Math.max(0, Math.floor(seconds))
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}

export default function PlaybackBar({ playback }: PlaybackBarProps) {
  const t = useT()
  const { status, canPlay, error, play, pause, stop, positionBeats, totalBeats, seekBeat, tempos, rate, setRate } = playback
  const isPlaying = status === 'playing'
  // Wall-clock at the current speed: the score's own tempos scaled by the slider
  const clock = (beats: number) => fmt(secondsAt(tempos, beats, rate))
  const written = tempoAt(tempos, positionBeats)

  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2"
      style={{ borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface-2)' }}
    >
      <button
        onClick={() => (isPlaying ? pause() : play())}
        disabled={!canPlay}
        title={isPlaying ? t('暂停') : status === 'paused' ? t('继续') : t('播放')}
        className="rounded-lg cursor-pointer disabled:opacity-40 shrink-0"
        style={{
          width: 34, height: 30,
          background: isPlaying ? 'var(--color-accent)' : 'var(--color-surface)',
          color: isPlaying ? '#fff' : 'var(--color-accent)',
          border: '1px solid var(--color-accent)', fontSize: 13,
        }}
      >
        {isPlaying ? '❙❙' : '▶'}
      </button>

      <button
        onClick={stop}
        disabled={!canPlay || status === 'idle'}
        title={t('停止')}
        className="rounded-lg cursor-pointer disabled:opacity-40 shrink-0"
        style={{
          width: 30, height: 30,
          background: 'var(--color-surface)', color: 'var(--color-muted)',
          border: '1px solid var(--color-border)', fontSize: 11,
        }}
      >
        ■
      </button>

      <input
        type="range"
        min={0}
        max={Math.max(1, totalBeats)}
        step={0.01}
        value={Math.min(positionBeats, totalBeats)}
        onChange={(e) => seekBeat(parseFloat(e.target.value))}
        disabled={!canPlay}
        title={t('拖动跳转')}
        style={{ flex: 1, minWidth: 80, accentColor: 'var(--color-accent)', cursor: 'pointer' }}
      />

      <span
        className="text-xs font-mono shrink-0 playback-clock"
        style={{ color: 'var(--color-muted)' }}
      >
        {clock(positionBeats)} / {clock(totalBeats)}
      </span>

      <SpeedControl written={written} rate={rate} setRate={setRate} disabled={!canPlay} />

      {error && <span className="text-xs shrink-0" style={{ color: 'var(--color-accent)' }}>{t(error)}</span>}
    </div>
  )
}
