import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useScoreStore } from '@/store/scoreStore'
import {
  activeSpanAt, buildFullPlayback, buildPlaybackEvents, buildRowTimelines, buildTempoMap,
  expandRepeats, nearestNoteStart, totalBeatsOf,
} from '@/lib/playback'
import { createPlayer, type Player } from '@/lib/tonePlayer'

const DEFAULT_BPM = 90

const noteKey = (partIdx: number | undefined, measureIdx: number, noteIdx: number) =>
  partIdx !== undefined ? `${partIdx}:${measureIdx}:${noteIdx}` : `${measureIdx}:${noteIdx}`

export function usePlayback(scoreRef: React.RefObject<HTMLDivElement | null>) {
  const currentMeasures = useScoreStore((s) => s.currentMeasures)
  const currentKeyStr = useScoreStore((s) => s.currentKeyStr)
  const originalTimeStr = useScoreStore((s) => s.originalTimeStr)
  const originalTempoStr = useScoreStore((s) => s.originalTempoStr)
  const scoreView = useScoreStore((s) => s.scoreView)
  const fullScore = useScoreStore((s) => s.fullScore)

  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle')
  const [positionBeats, setPositionBeats] = useState(0)
  const [rate, setRateState] = useState(1)
  const [error, setError] = useState('')
  const playerRef = useRef<Player | null>(null)
  // The first play() awaits the lazy Tone import. One shared in-flight promise,
  // so a second click in that window can't build a second PolySynth.
  const playerLoadRef = useRef<Promise<Player> | null>(null)
  const rafRef = useRef<number | null>(null)
  // Mirrors of state that async callbacks must read fresh (not from a stale closure)
  const positionRef = useRef(0)
  const rateRef = useRef(1)
  // Bumped by every stop and every score change: a play() that finds a different
  // number after an await was superseded and must not touch the player.
  const runRef = useRef(0)
  const startingRunRef = useRef(-1)
  const unmountedRef = useRef(false)

  // Cached SVG note lookup + per-row rAF cursors + currently lit DOM elements so the
  // rAF loop stays O(rows) per frame even on a 30-part × 200-bar full score.
  const indexedSvgRef = useRef<Element | null>(null)
  const noteMapRef = useRef<Map<string, Element>>(new Map())
  const litElsRef = useRef<Map<number, { key: string; el: Element }>>(new Map())
  const cursorsRef = useRef<number[]>([])

  // Supersede whatever play() is mid-await; it returns at its next run check.
  const cancelRun = useCallback(() => { runRef.current++ }, [])

  // The tempo the score writes, if any: a trill's speed follows it. The slider is not part of it
  const tempo = parseInt(scoreView === 'full' ? (fullScore?.tempoStr ?? '') : originalTempoStr) || undefined

  const events = useMemo(() => {
    if (scoreView === 'full') {
      return fullScore ? buildFullPlayback(fullScore) : []
    }
    if (!currentMeasures || currentMeasures.length === 0) return []
    return buildPlaybackEvents(expandRepeats(currentMeasures), currentMeasures, currentKeyStr, originalTimeStr, tempo)
  }, [scoreView, fullScore, currentMeasures, currentKeyStr, originalTimeStr, tempo])

  const timelines = useMemo(() => buildRowTimelines(events), [events])
  const totalBeats = useMemo(() => totalBeatsOf(events), [events])
  const tempos = useMemo(() => {
    const measures = scoreView === 'full' ? (fullScore?.rows[0]?.measures ?? []) : (currentMeasures ?? [])
    const time = scoreView === 'full' ? (fullScore?.timeStr ?? '') : originalTimeStr
    return buildTempoMap(expandRepeats(measures), measures, time, tempo ?? DEFAULT_BPM, scoreView === 'full' ? fullScore?.barBeats : undefined)
  }, [scoreView, fullScore, currentMeasures, originalTimeStr, tempo])
  const rowCount = scoreView === 'full' ? (fullScore?.rows.length ?? 0) : 1

  const setPos = useCallback((beat: number) => {
    positionRef.current = beat
    setPositionBeats(beat)
  }, [])

  const clearHighlight = useCallback((root: HTMLElement | null) => {
    litElsRef.current.forEach(({ el }) => el.classList.remove('jn-note-playing'))
    litElsRef.current.clear()
    if (!root) return
    root.querySelectorAll('.jn-note-playing').forEach((el) => el.classList.remove('jn-note-playing'))
  }, [])

  const syncHighlight = useCallback((root: HTMLElement | null, pos: number) => {
    if (!root) return
    const svg = root.firstElementChild
    if (svg !== indexedSvgRef.current) {
      indexedSvgRef.current = svg
      const map = new Map<string, Element>()
      if (svg) {
        svg.querySelectorAll('[data-m]').forEach((el) => {
          const m = el.getAttribute('data-m')
          const n = el.getAttribute('data-n')
          const p = el.getAttribute('data-p')
          if (m === null || n === null) return
          const key = p !== null ? `${p}:${m}:${n}` : `${m}:${n}`
          if (!map.has(key)) map.set(key, el)
        })
      }
      noteMapRef.current = map
      litElsRef.current.clear()
    }
    if (cursorsRef.current.length !== timelines.length) {
      cursorsRef.current = timelines.map(() => -1)
    }
    for (let r = 0; r < timelines.length; r++) {
      const tl = timelines[r]
      const { cursor, span: sounding } = activeSpanAt(tl.spans, cursorsRef.current[r], pos)
      // A single part keeps its last note lit through a rest, so the eye has a place on the page;
      // in a full score the other rows give it one, and a silent row goes dark
      const span = tl.partIdx === undefined ? (tl.spans[cursor] ?? null) : sounding
      cursorsRef.current[r] = cursor
      const nextKey = span ? noteKey(tl.partIdx, span.measureIdx, span.noteIdx) : ''
      const prev = litElsRef.current.get(r)
      if (prev?.key === nextKey) continue
      if (prev) {
        prev.el.classList.remove('jn-note-playing')
        litElsRef.current.delete(r)
      }
      if (nextKey) {
        const el = noteMapRef.current.get(nextKey)
        if (el) {
          el.classList.add('jn-note-playing')
          litElsRef.current.set(r, { key: nextKey, el })
        }
      }
    }
  }, [timelines])

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
  }, [])

  // `letRing`: the piece ended by itself, so don't cut the last notes short
  const halt = useCallback((letRing: boolean) => {
    cancelRun()
    stopLoop()
    playerRef.current?.stop(letRing)
    cursorsRef.current = []
    setStatus('idle')
    setPos(0)
    clearHighlight(scoreRef.current)
  }, [cancelRun, stopLoop, setPos, clearHighlight, scoreRef])

  // Not `halt` itself: PlaybackBar uses it as an onClick, which would pass the
  // click event in as `letRing`.
  const stop = useCallback(() => halt(false), [halt])

  // rAF loop: single source for both the progress bar and the follow highlight
  const startLoop = useCallback(() => {
    stopLoop()
    const tick = () => {
      const p = playerRef.current
      if (!p) return
      const pos = p.positionBeats()
      setPos(pos)
      if (pos >= totalBeats) { halt(true); return }   // auto-stop and reset at the end

      syncHighlight(scoreRef.current, pos)

      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [halt, stopLoop, setPos, totalBeats, syncHighlight, scoreRef])

  const ensurePlayer = useCallback((): Promise<Player> => {
    if (playerRef.current) return Promise.resolve(playerRef.current)
    if (!playerLoadRef.current) {
      playerLoadRef.current = createPlayer()
        .then((p) => {
          // Unmounted while Tone was loading: nobody will ever dispose this one
          if (unmountedRef.current) {
            p.dispose()
            throw new Error('unmounted')
          }
          playerRef.current = p
          return p
        })
        .finally(() => { playerLoadRef.current = null })
    }
    return playerLoadRef.current
  }, [])

  // `fromBeat` lets "click a note to start there" begin at that note instead of
  // starting at 0 and immediately jumping (which would blip the first note).
  // Without it, a stopped player starts where the slider was left.
  const play = useCallback(async (fromBeat?: number) => {
    if (events.length === 0) return
    setError('')
    // Resuming from pause: the schedule is still loaded, just start the clock.
    // Honor an explicit fromBeat (click-a-note while paused) instead of
    // resuming at the pause point.
    if (status === 'paused' && playerRef.current) {
      if (fromBeat !== undefined) {
        playerRef.current.seekBeat(fromBeat)
        setPos(fromBeat)
      }
      playerRef.current.play()
      setStatus('playing')
      startLoop()
      return
    }

    const run = runRef.current
    if (startingRunRef.current === run) return   // double click while the first start is still loading
    startingRunRef.current = run
    try {
      const player = await ensurePlayer()
      if (run !== runRef.current) return   // stopped or score changed while Tone loaded
      await player.load(events, tempos, rowCount)
      if (run !== runRef.current) return
      player.setRate(rateRef.current)
      const startAt = fromBeat ?? (positionRef.current < totalBeats ? positionRef.current : 0)
      if (startAt > 0) player.seekBeat(startAt)
      setPos(startAt)
      player.play()
      setStatus('playing')
      startLoop()
    } catch {
      if (unmountedRef.current || run !== runRef.current) return
      setError('音频加载失败，请重试')
      setStatus('idle')
    } finally {
      if (startingRunRef.current === run) startingRunRef.current = -1
    }
  }, [events, tempos, rowCount, totalBeats, startLoop, status, ensurePlayer, setPos])

  // Re-loading the score, resetting, switching view, unticking parts, or transposing must silence any running audio
  useEffect(() => {
    stop()
  }, [events, stop])

  useEffect(() => {
    unmountedRef.current = false
    return () => {
      unmountedRef.current = true
      cancelRun()
      stopLoop()
      playerRef.current?.dispose()
      playerRef.current = null
    }
  }, [cancelRun, stopLoop])

  const pause = useCallback(() => {
    if (status !== 'playing') {
      // A first start still loading Tone (status stays 'idle'): cancel it too
      if (startingRunRef.current === runRef.current) cancelRun()
      return
    }
    stopLoop()
    playerRef.current?.pause()
    setStatus('paused')
  }, [status, cancelRun, stopLoop])

  // Seek works whether we're playing, paused, or stopped. If audio hasn't been
  // created yet (nothing played so far) we only move the visual position; the
  // next play() starts from there.
  const seekBeat = useCallback((beat: number) => {
    const clamped = Math.max(0, Math.min(beat, totalBeats))
    setPos(clamped)
    playerRef.current?.seekBeat(clamped)
    if (status === 'playing') startLoop()
    else if (status === 'paused') syncHighlight(scoreRef.current, clamped)
  }, [status, startLoop, syncHighlight, totalBeats, setPos, scoreRef])

  const seekToNote = useCallback(async (measureIdx: number, noteIdx: number, partIdx?: number) => {
    // A note inside a repeat sounds more than once: take the pass we're closest to
    const start = nearestNoteStart(events, measureIdx, noteIdx, positionRef.current, partIdx)
    if (start === null) return
    if (status === 'playing') {
      seekBeat(start)
      return
    }
    // Not playing (idle or paused): start fresh from the clicked note
    await play(start)
  }, [events, status, seekBeat, play])

  const setRate = useCallback((r: number) => {
    rateRef.current = r
    setRateState(r)
    playerRef.current?.setRate(r)   // takes effect mid-playback
  }, [])

  // The practice speed belongs to the piece: another file starts at its own tempo
  const currentFile = useScoreStore((s) => s.currentFile)
  useEffect(() => {
    if (currentFile) setRate(1)
  }, [currentFile, setRate])

  return {
    status,
    positionBeats,
    totalBeats,
    rate,
    tempos,
    error,
    canPlay: events.length > 0,
    play,
    stop,
    pause,
    seekBeat,
    seekToNote,
    setRate,
  }
}
