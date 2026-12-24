// Audio layer for playback — the only file that knows Tone.js exists.
//
// Lazy-loaded exactly like pdfjs in pdfTools.ts: the import only happens when
// the user actually presses play, so the main bundle is unaffected.
//
// Everything here speaks BEATS, not seconds. Events are scheduled in Transport
// ticks, so the speed slider (Transport.bpm) and seeking are handled natively by
// Tone and never require rebuilding the event list.
//
// Tone 15.x exposes both the deprecated `Tone.Transport` singleton and the
// current `Tone.getTransport()` accessor (checked via node_modules/tone/build/esm/index.d.ts) — we use getTransport() as recommended.

import type { PlaybackEvent, TempoChange } from './playback'
import { secondsAt, tempoAt, totalBeatsOf } from './playback'

export interface Player {
  load(events: PlaybackEvent[], tempos: TempoChange[], rowCount?: number): Promise<void>
  play(): void
  pause(): void
  /** Stop and rewind. `letRing` keeps the sounding notes' own release tail
   *  instead of cutting them — used when the piece ends by itself. */
  stop(letRing?: boolean): void
  seekBeat(beat: number): void
  setRate(rate: number): void
  /** Where the LISTENER is in the piece, in beats (not where the scheduler is). */
  positionBeats(): number
  readonly totalBeats: number
  dispose(): void
}

type ToneModule = typeof import('tone')

/** The melody synth's volume for a single part, in dB. */
const MELODY_DB = -8
/** How far an X hit sits under the melody, in dB. */
const X_HIT_STEP_DB = 4
/** The drum's pitch. Not lower: at C2 nearly all of the hit sat under 150 Hz,
 *  which laptop and phone speakers don't play, so the X was silent there. */
const X_HIT_NOTE = 'G3'
const MIN_POLYPHONY = 64
const MAX_POLYPHONY = 256
const MAX_ROW_DROP_DB = -14
// A note's release (half a second) in beats, at the fastest one can choose
const POLYPHONY_WINDOW_BEATS = 2
const LIMITER_THRESHOLD_DB = -1

/**
 * Melody volume in dB for `rows` simultaneous rows: falls as −10·log10(rows) dB
 * below `MELODY_DB`, with the drop never below −14 dB. Single part (1 row) stays
 * at `MELODY_DB` (-8 dB).
 */
export function rowVolumeDb(rows: number): number {
  const n = Math.max(1, rows)
  const drop = Math.max(MAX_ROW_DROP_DB, -10 * Math.log10(n))
  return MELODY_DB + drop
}

/**
 * Greatest number of pitched notes sounding within `windowBeats` (an active note
 * plus its release window, i.e. `[startBeat, startBeat + durBeats + windowBeats]`).
 */
export function peakPolyphony(events: PlaybackEvent[], windowBeats = POLYPHONY_WINDOW_BEATS): number {
  const starts: number[] = []
  const ends: number[] = []
  for (const ev of events) {
    if (ev.midi === null) continue
    starts.push(ev.startBeat)
    ends.push(ev.startBeat + ev.durBeats + windowBeats)
  }
  if (starts.length === 0) return 0
  starts.sort((a, b) => a - b)
  ends.sort((a, b) => a - b)
  let cur = 0
  let best = 0
  let i = 0
  let j = 0
  while (i < starts.length) {
    if (starts[i] <= ends[j] + 1e-9) {
      cur++
      if (cur > best) best = cur
      i++
    } else {
      cur--
      j++
    }
  }
  return best
}

/** PolySynth `maxPolyphony` for `events`: single part stays 64; multi-row clamps peak to [64, 256]. */
export function polyphonyFor(events: PlaybackEvent[], rows = 1): number {
  if (rows <= 1) return MIN_POLYPHONY
  return Math.min(MAX_POLYPHONY, Math.max(MIN_POLYPHONY, peakPolyphony(events)))
}

function inferRowCount(events: PlaybackEvent[], rowCount?: number): number {
  if (rowCount !== undefined) return Math.max(1, rowCount)
  const parts = new Set<number>()
  for (const ev of events) if (ev.partIdx !== undefined) parts.add(ev.partIdx)
  return Math.max(1, parts.size)
}

let tonePromise: Promise<ToneModule> | null = null

async function ensureTone(): Promise<ToneModule> {
  if (!tonePromise) {
    tonePromise = import('tone').catch((e) => {
      // Offline once must not mean broken until reload: let the next press try again
      tonePromise = null
      throw e
    })
  }
  return await tonePromise
}

/**
 * Build a player. Must be called from a user gesture (the play button) so the
 * browser lets us start audio.
 */
export async function createPlayer(): Promise<Player> {
  const Tone = await ensureTone()
  await Tone.start()

  const transport = Tone.getTransport()
  // Limiter + soft-ceiling shaper for multi-row playback so simultaneous parts never clip over 1.0
  // (Tone.Limiter wraps DynamicsCompressorNode with a 3 ms attack that can briefly pass extreme unison spikes).
  // Single-part playback connects straight to destination so its sound is completely unchanged
  // (DynamicsCompressorNode's 30 dB knee would otherwise compress -8 dB single-part output).
  const ceiling = new Tone.WaveShaper((x) => {
    const ax = Math.abs(x)
    if (ax <= 0.85) return x
    return Math.sign(x) * (0.85 + 0.14 * Math.tanh((ax - 0.85) / 0.14))
  }, 4096).toDestination()
  const limiter = new Tone.Limiter(LIMITER_THRESHOLD_DB).connect(ceiling)
  let routedToLimiter = false

  // PolySynth so chords (double stops) sound together; FMSynth is the
  // wind-instrument-ish preset chosen during the A/B demo.
  const synth = new Tone.PolySynth(Tone.FMSynth).toDestination()
  synth.volume.value = MELODY_DB
  // A voice stays taken until its release has died away, so a fast trill holds many at once:
  // the default 32 dropped notes on a trilled chord at a high tempo and speed
  synth.maxPolyphony = MIN_POLYPHONY
  // Unpitched X: one drum-like hit for every instrument, a fixed step under the
  // melody so it doesn't drown the tune. Sustain 0 — it dies away by itself
  // whatever the written length, so it is only ever attacked.
  const xHit = new Tone.MembraneSynth({
    pitchDecay: 0.008,
    octaves: 2,
    envelope: { attack: 0.0006, decay: 0.3, sustain: 0 },
  }).toDestination()
  xHit.volume.value = MELODY_DB - X_HIT_STEP_DB

  let total = 0
  let tempoMap: TempoChange[] = [{ beat: 0, bpm: 90 }]
  let rate = 1
  // MembraneSynth is monophonic and throws if triggered twice at the exact same audio time
  // (e.g. two percussion rows hitting on the same beat in a full score).
  let lastXTime = -1
  // Tone applies a seek one lookAhead (~100 ms) in the future, so the audible
  // clock keeps reporting the OLD position until then — which would snap the
  // slider back. Report the target until the jump has actually happened.
  let seekHold: { beat: number; until: number } | null = null

  // Never stop a stopped transport: Tone's clock then forgets when it had stopped, and the
  // next start first fires what lies just past that point (a stray note, nearly always
  // there in a trill) or the first note many times over.
  const halt = () => { if (transport.state !== 'stopped') transport.stop() }

  // The speed of the place the transport is at. A change further on is scheduled in `load`
  const setTempoAt = (beat: number) => { transport.bpm.value = tempoAt(tempoMap, beat) * rate }

  return {
    async load(events, tempos, rowCount) {
      halt()
      transport.cancel()
      transport.ticks = 0
      // Same lag as a seek: until the rewind is audible the old position shows
      seekHold = { beat: 0, until: Tone.now() + 0.05 }
      tempoMap = tempos
      setTempoAt(0)
      total = totalBeatsOf(events)

      const rows = inferRowCount(events, rowCount)
      const useLimiter = rows > 1
      if (useLimiter !== routedToLimiter) {
        synth.disconnect()
        xHit.disconnect()
        if (useLimiter) {
          synth.connect(limiter)
          xHit.connect(limiter)
        } else {
          synth.toDestination()
          xHit.toDestination()
        }
        routedToLimiter = useLimiter
      }
      const melodyDb = rowVolumeDb(rows)
      synth.volume.value = melodyDb
      xHit.volume.value = melodyDb - X_HIT_STEP_DB
      synth.maxPolyphony = polyphonyFor(events, rows)

      const ppq = transport.PPQ
      // Before the notes, so that one on the same tick is already played at the new speed
      for (const { beat, bpm } of tempos.slice(1)) {
        transport.schedule((time) => { transport.bpm.setValueAtTime(bpm * rate, time) }, `${Math.round(beat * ppq)}i`)
      }
      const scheduledXTicks = new Set<number>()
      for (const ev of events) {
        // Times MUST stay in ticks ("<n>i" is Tone's tick notation). Converting
        // to seconds here would freeze the schedule at the current BPM, so the
        // speed slider would only affect notes scheduled afterwards.
        const ticks = Math.round(ev.startBeat * ppq)
        const startTicks = `${ticks}i`
        const durTicks = `${Math.max(1, Math.round(ev.durBeats * ppq))}i`
        // Tone turns ticks into seconds at the speed of the moment: a note held over a tempo change
        // needs the seconds of each part of it
        const end = ev.startBeat + ev.durBeats
        const crosses = tempos.some((t) => t.beat > ev.startBeat + 1e-6 && t.beat < end - 1e-6)
        const midi = ev.midi
        if (midi === null) {
          if (scheduledXTicks.has(ticks)) continue
          scheduledXTicks.add(ticks)
        }
        transport.schedule((time) => {
          if (midi === null) {
            if (time <= lastXTime) return
            lastXTime = time
            xHit.triggerAttack(X_HIT_NOTE, time)
            return
          }
          synth.triggerAttackRelease(
            Tone.Frequency(midi, 'midi').toFrequency(),
            crosses ? secondsAt(tempos, end, rate) - secondsAt(tempos, ev.startBeat, rate) : durTicks,
            time,
          )
        }, startTicks)
      }
    },
    play() { transport.start() },
    pause() {
      transport.pause()
      synth.releaseAll()
    },
    stop(letRing = false) {
      halt()
      transport.ticks = 0
      setTempoAt(0)
      seekHold = null
      // Every note already carries its own scheduled release, so at the natural
      // end releaseAll() would only cut the last one short.
      if (!letRing) synth.releaseAll()
    },
    seekBeat(beat) {
      const ticks = Math.max(0, Math.round(beat * transport.PPQ))
      transport.ticks = ticks
      setTempoAt(ticks / transport.PPQ)
      // +50 ms covers the tick-boundary delay Tone adds while the transport runs
      seekHold = { beat: ticks / transport.PPQ, until: Tone.now() + 0.05 }
    },
    setRate(next) {
      rate = next
      setTempoAt(transport.ticks / transport.PPQ)
    },
    positionBeats() {
      // transport.ticks reads at Tone.now() = currentTime + lookAhead, so it
      // runs ~100 ms ahead of what the speakers play: the highlight led the
      // audio and the end-of-piece check fired before the last note ended.
      // Ask the clock about the audible instant instead.
      const t = Tone.immediate()
      if (seekHold) {
        if (t < seekHold.until) return seekHold.beat
        seekHold = null
      }
      return transport.getTicksAtTime(t) / transport.PPQ
    },
    get totalBeats() { return total },
    dispose() {
      transport.stop()
      transport.cancel()
      synth.dispose()
      xHit.dispose()
      limiter.dispose()
      ceiling.dispose()
    },
  }
}
