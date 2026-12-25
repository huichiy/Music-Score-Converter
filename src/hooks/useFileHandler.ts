import { useCallback, useRef } from 'react'
import { Midi } from '@tonejs/midi'
import { useScoreStore } from '@/store/scoreStore'
import { transposeNoteObjects } from '@/lib/parser'
import { renderJianpuSVG } from '@/lib/renderer'
import { buildFullScore, collectParts, keepEdit, transposeFullScore } from '@/lib/fullScore'
import type { FullPart, FullScore } from '@/lib/fullScore'
import { editFullScoreNote, fullScoreNote } from '@/lib/fullScoreEdit'
import type { FullNoteAt } from '@/lib/fullScoreEdit'
import { applyFullScoreTextEdit, carryRegister, keepPickup, prepareFullScoreParts, serializeFullScore } from '@/lib/fullScoreText'
import { renderFullScoreSVG } from '@/lib/fullScoreSvg'
import { parseFromText } from '@/lib/editor'
import { loadScoreFile, parseSourcePart, ScoreFileError } from '@/lib/scoreFile'
import type { ParsedPart, PartSource, XmlParser, MidiReader } from '@/lib/scoreFile'
import type { Measure, MeasureArray, NoteObject } from '@/types/score'

const SAMPLE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
<work><work-title>Twinkle Twinkle Little Star</work-title></work>
<part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list>
<part id="P1">
<measure number="1"><attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type></direction><direction placement="below"><direction-type><dynamics><mf/></dynamics></direction-type></direction><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note></measure>
<measure number="2"><note><pitch><step>A</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>A</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>G</step><octave>5</octave></pitch><duration>8</duration><type>half</type></note></measure>
<measure number="3"><note><pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note></measure>
<measure number="4"><note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>C</step><octave>5</octave></pitch><duration>8</duration><type>half</type></note></measure>
<measure number="5"><note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note></measure>
<measure number="6"><note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>D</step><octave>5</octave></pitch><duration>8</duration><type>half</type></note></measure>
<measure number="7"><note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note></measure>
<measure number="8"><note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>D</step><octave>5</octave></pitch><duration>8</duration><type>half</type></note></measure>
<measure number="9"><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>G</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note></measure>
<measure number="10"><note><pitch><step>A</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>A</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>G</step><octave>5</octave></pitch><duration>8</duration><type>half</type></note></measure>
<measure number="11"><note><pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>F</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note></measure>
<measure number="12"><note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><type>quarter</type></note><note><pitch><step>C</step><octave>5</octave></pitch><duration>8</duration><type>half</type></note></measure>
</part>
</score-partwise>`

const parseXml: XmlParser = (text) => new DOMParser().parseFromString(text, 'text/xml')
const readMidi: MidiReader = (data) => new Midi(data)

const skippedNotice = (failed: string[]) =>
  failed.length > 0 ? `${failed.join('、')} 没有可以显示的音符，总谱里先略过` : ''

export function useFileHandler(mainContentRef: React.RefObject<HTMLElement | null>) {
  // Bumped by every file load and every text import. A load that finds a different number
  // when its parse finishes was superseded: it must not commit over what is on screen now.
  const loadRun = useRef(0)

  const getContainerWidth = () => mainContentRef.current?.clientWidth ?? 540

  // Every score render goes through here so the layout settings apply everywhere
  const renderScore = (measures: Measure[], keyStr: string, timeStr: string, titleStr: string, tempoStr: string) =>
    renderJianpuSVG(measures, keyStr, timeStr, titleStr, getContainerWidth(), tempoStr, undefined, useScoreStore.getState().measuresPerLine)

  const renderFull = (score: FullScore) => {
    const { measuresPerLine, isDark } = useScoreStore.getState()
    const { svg, systems } = renderFullScoreSVG(score, getContainerWidth(), measuresPerLine, isDark)
    useScoreStore.getState().setFullScoreSystems(systems)
    return svg
  }

  const computeFullScore = (
    partSource: PartSource,
    partNames: string[],
    partEdits: Record<number, ParsedPart>,
    hiddenParts: number[],
    fileName: string,
    transposeKey: string,
  ): { base: FullScore; shown: FullScore; failed: string[] } | { empty: true; failed: string[] } => {
    const { parts, failed } = collectParts(partSource, partNames, partEdits, hiddenParts, fileName, parseXml)
    if (parts.length === 0) return { empty: true, failed }
    const base = buildFullScore(parts)
    const targetKey = transposeKey || base.keyStr
    const shown = transposeFullScore(base, targetKey)
    return { base, shown, failed }
  }

  // ──────────────────────────────────────────────────────────
  // Load a file, in two steps. Step 1 (loadScoreFile) parses and may throw; it touches no
  // store state, so a bad file leaves the score on screen, its part selector and its
  // transposition exactly as they were. Step 2 sets everything at once and renders.
  // Resolves null when a newer load superseded this one (the caller shows nothing).
  // ──────────────────────────────────────────────────────────
  const convert = useCallback(async (file: File): Promise<string | null> => {
    const run = ++loadRun.current
    let loaded
    try {
      loaded = await loadScoreFile(file, parseXml, readMidi)
    } catch (err) {
      if (run !== loadRun.current) return null   // a newer load owns the screen; this complaint is moot
      throw err
    }
    if (run !== loadRun.current) return null

    // Render before committing: if the renderer throws, the store is still untouched
    const svg = renderScore(loaded.measures, loaded.keyStr, loaded.timeStr, loaded.titleStr, loaded.tempoStr)
    useScoreStore.getState().commitScore({
      originalMeasures: loaded.measures,
      originalKeyStr: loaded.keyStr,
      originalTimeStr: loaded.timeStr,
      originalTitleStr: loaded.titleStr,
      originalTempoStr: loaded.tempoStr,
      originalTransposeSemis: loaded.transposeSemis,
      currentMeasures: loaded.measures,
      currentKeyStr: loaded.keyStr,
      // A new file starts in its own key; the previous file's transposition must not
      // survive into the selector or the next part change
      transposeKey: '',
      currentFile: loaded.file,
      partSource: loaded.partSource,
      partNames: loaded.partNames,
      selectedPartIdx: loaded.selectedPartIdx,
      matchedMyPart: loaded.matchedMyPart,
      showPartSelector: loaded.showPartSelector,
      showAutoDetect: loaded.showAutoDetect,
    })
    return svg
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A reset while a file is still being read must not be undone by that file landing later
  const cancelLoads = useCallback(() => { loadRun.current++ }, [])

  // ──────────────────────────────────────────────────────────
  // Transpose re-render (draws whichever view is currently active)
  // ──────────────────────────────────────────────────────────
  const transpose = useCallback((targetKey: string): string | null => {
    const {
      scoreView, originalMeasures, originalKeyStr, originalTimeStr, originalTitleStr, originalTempoStr,
      baseFullScore, fullScore, partSource, partNames, partEdits, hiddenParts, currentFile,
    } = useScoreStore.getState()

    if (scoreView === 'full') {
      let base = baseFullScore ?? fullScore
      if (!base && partSource) {
        const res = computeFullScore(partSource, partNames, partEdits, hiddenParts, currentFile?.name ?? '', '')
        if (!('empty' in res)) base = res.base
      }
      if (!base) return null
      const fullKey = targetKey || base.keyStr
      const shown = transposeFullScore(base, fullKey)
      const svg = renderFull(shown)
      if (originalMeasures) {
        const partKey = targetKey || originalKeyStr
        const measures = transposeNoteObjects(originalMeasures, originalKeyStr, partKey)
        useScoreStore.getState().setCurrent(measures, partKey)
      }
      useScoreStore.getState().setTransposeKey(targetKey)
      useScoreStore.getState().setFullScore(shown, base)
      return svg
    }

    if (!originalMeasures) return null
    const key = targetKey || originalKeyStr
    const measures = transposeNoteObjects(originalMeasures, originalKeyStr, key)
    useScoreStore.getState().setCurrent(measures, key)
    useScoreStore.getState().setTransposeKey(targetKey)
    return renderScore(measures, key, originalTimeStr, originalTitleStr, originalTempoStr)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ──────────────────────────────────────────────────────────
  // Sample
  // ──────────────────────────────────────────────────────────
  const loadSample = useCallback(async (): Promise<string | null> => {
    const blob = new Blob([SAMPLE_XML], { type: 'application/xml' })
    const file = new File([blob], 'Twinkle Twinkle Little Star.xml', { type: 'application/xml' })
    return convert(file)
  }, [convert])

  // ──────────────────────────────────────────────────────────
  // Part change (MusicXML or MIDI). Reads partEdits before the file, then
  // takes the same one-commit path as a load. Throws a ScoreFileError when the part has nothing to show;
  // nothing is committed then, so the selector falls back to the part still on screen.
  // ──────────────────────────────────────────────────────────
  const changePartAndRender = useCallback(async (partIdx: number): Promise<string | null> => {
    const { partSource, currentFile, transposeKey, partEdits, scoreView, fullScore } = useScoreStore.getState()
    if (!partSource) return null
    let part: ParsedPart
    if (partEdits[partIdx]) {
      part = partEdits[partIdx]
    } else {
      try {
        part = parseSourcePart(partSource, partIdx, currentFile?.name ?? '', parseXml)
      } catch (err) {
        throw err instanceof ScoreFileError ? err : new ScoreFileError('这个声部无法转换，请换一个声部')
      }
    }
    const targetKey = transposeKey || part.keyStr
    const displayMeasures = transposeNoteObjects(part.measures, part.keyStr, targetKey)
    const svg = scoreView === 'full' && fullScore
      ? renderFull(fullScore)
      : renderScore(displayMeasures, targetKey, part.timeStr, part.titleStr, part.tempoStr)
    useScoreStore.getState().commitScore({
      originalMeasures: part.measures,
      originalKeyStr: part.keyStr,
      originalTimeStr: part.timeStr,
      originalTitleStr: part.titleStr,
      originalTempoStr: part.tempoStr,
      originalTransposeSemis: part.transposeSemis,
      currentMeasures: displayMeasures,
      currentKeyStr: targetKey,
      transposeKey,
      selectedPartIdx: partIdx,
      showAutoDetect: false,
    })
    return svg
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ──────────────────────────────────────────────────────────
  // Switch between single part (单声部) and full score (总谱)
  // ──────────────────────────────────────────────────────────
  const switchScoreView = useCallback((view: 'part' | 'full'): string | null => {
    const state = useScoreStore.getState()
    if (view === state.scoreView) return null

    if (view === 'full') {
      if (!state.partSource || state.partNames.length < 2) return null
      const res = computeFullScore(
        state.partSource, state.partNames, state.partEdits, state.hiddenParts,
        state.currentFile?.name ?? '', state.transposeKey,
      )
      if ('empty' in res) {
        useScoreStore.getState().setErrorMsg(skippedNotice(res.failed) || '至少要选一个声部')
        return null
      }
      const svg = renderFull(res.shown)
      useScoreStore.getState().setFullScore(res.shown, res.base)
      useScoreStore.getState().setScoreView('full')
      useScoreStore.getState().setErrorMsg(skippedNotice(res.failed))
      return svg
    }

    if (!state.originalMeasures) return null
    const key = state.transposeKey || state.originalKeyStr
    const measures = transposeNoteObjects(state.originalMeasures, state.originalKeyStr, key)
    const svg = renderScore(measures, key, state.originalTimeStr, state.originalTitleStr, state.originalTempoStr)
    useScoreStore.getState().setCurrent(measures, key)
    useScoreStore.getState().setScoreView('part')
    useScoreStore.getState().setErrorMsg('')
    return svg
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ──────────────────────────────────────────────────────────
  // Tick / untick a part in full score
  // ──────────────────────────────────────────────────────────
  const togglePartHidden = useCallback((index: number, hidden: boolean): string | null => {
    const state = useScoreStore.getState()
    if (!state.partSource || state.partNames.length < 2) return null

    const alreadyHidden = state.hiddenParts.includes(index)
    if (hidden === alreadyHidden) return null

    const nextHidden = hidden
      ? [...state.hiddenParts, index]
      : state.hiddenParts.filter((i) => i !== index)

    const visibleCount = state.partNames.filter((_, i) => !nextHidden.includes(i)).length
    if (visibleCount < 1) return null

    if (state.scoreView !== 'full') {
      useScoreStore.getState().setPartHidden(index, hidden)
      return null
    }

    const res = computeFullScore(
      state.partSource, state.partNames, state.partEdits, nextHidden,
      state.currentFile?.name ?? '', state.transposeKey,
    )
    if ('empty' in res) {
      useScoreStore.getState().setErrorMsg(skippedNotice(res.failed) || '至少要选一个声部')
      return null
    }
    const svg = renderFull(res.shown)
    useScoreStore.getState().setPartHidden(index, hidden)
    useScoreStore.getState().setFullScore(res.shown, res.base)
    useScoreStore.getState().setErrorMsg(skippedNotice(res.failed))
    return svg
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const rerenderWithStore = useCallback((): string | null => {
    const {
      scoreView, fullScore, currentMeasures, currentKeyStr,
      originalTimeStr, originalTitleStr, originalTempoStr,
    } = useScoreStore.getState()
    if (scoreView === 'full') {
      if (!fullScore) return null
      return renderFull(fullScore)
    }
    if (!currentMeasures) return null
    return renderScore(currentMeasures, currentKeyStr, originalTimeStr, originalTitleStr, originalTempoStr)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Edited parts of the full score, in their own keys: draw it again, and keep the single part in step
  const commitFullEdits = (changedEdits: Record<number, ParsedPart>, transposeKey: string): string => {
    const {
      currentMeasures, originalMeasures, originalKeyStr, originalTimeStr, originalTempoStr, originalTitleStr,
      originalTransposeSemis, partSource, partNames, selectedPartIdx, partEdits, hiddenParts, currentFile,
    } = useScoreStore.getState()
    if (!partSource) throw new ScoreFileError('至少要选一个声部')
    const nextPartEdits = { ...partEdits, ...changedEdits }
    const fullRes = computeFullScore(partSource, partNames, nextPartEdits, hiddenParts, currentFile?.name ?? '', transposeKey)
    if ('empty' in fullRes) {
      throw new ScoreFileError(skippedNotice(fullRes.failed) || '至少要选一个声部')
    }
    const svg = renderFull(fullRes.shown)

    const editedSelected = changedEdits[selectedPartIdx]
    const nextOrigMeasures = editedSelected ? editedSelected.measures : (originalMeasures ?? fullRes.base.rows[0].measures)
    const nextOrigKey = editedSelected ? editedSelected.keyStr : originalKeyStr
    const nextOrigTime = editedSelected ? editedSelected.timeStr : originalTimeStr
    const nextOrigTitle = editedSelected ? editedSelected.titleStr : originalTitleStr
    const nextOrigTempo = editedSelected ? editedSelected.tempoStr : originalTempoStr
    const nextOrigSemis = editedSelected ? editedSelected.transposeSemis : originalTransposeSemis
    const nextSelKey = transposeKey || nextOrigKey
    const nextSelCurrent = nextOrigMeasures
      ? transposeNoteObjects(nextOrigMeasures, nextOrigKey, nextSelKey)
      : (currentMeasures ?? [])

    loadRun.current++
    useScoreStore.getState().commitScore({
      originalMeasures: nextOrigMeasures,
      originalKeyStr: nextOrigKey,
      originalTimeStr: nextOrigTime,
      originalTitleStr: nextOrigTitle,
      originalTempoStr: nextOrigTempo,
      originalTransposeSemis: nextOrigSemis,
      currentMeasures: nextSelCurrent,
      currentKeyStr: nextSelKey,
      transposeKey,
      partEdits: nextPartEdits,
      fullScore: fullRes.shown,
      baseFullScore: fullRes.base,
      scoreView: 'full',
    })
    return svg
  }

  const fullParts = (): { parts: FullPart[]; base: FullScore; shown: FullScore; transposeKey: string } | null => {
    const { partSource, partNames, partEdits, hiddenParts, currentFile, baseFullScore, fullScore, transposeKey } = useScoreStore.getState()
    if (!partSource || !baseFullScore || !fullScore) return null
    const { parts } = collectParts(partSource, partNames, partEdits, hiddenParts, currentFile?.name ?? '', parseXml)
    return { parts, base: baseFullScore, shown: fullScore, transposeKey }
  }

  // Click-to-edit in 总谱: the note under the click, and the page with it changed
  const fullNoteAt = useCallback((at: FullNoteAt): NoteObject | null => {
    const full = fullParts()
    return full && fullScoreNote(full.parts, full.base, full.shown, at)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const editFullNote = useCallback((at: FullNoteAt, updated: Partial<NoteObject>): string | null => {
    const full = fullParts()
    const part = full && editFullScoreNote(full.parts, full.base, full.shown, at, updated)
    return part ? commitFullEdits({ [at.p]: part }, full.transposeKey) : null
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Two callers. The text editor edits the loaded score in place, so a header it left
  // out falls back to that score's. OCR text is a different score: it must not inherit
  // the loaded file's title / key / tempo, and the old file's parts must go, or picking
  // a part would re-render the old file over it; and the upload box must stop showing
  // the old file's name. `fresh: true` selects the OCR behaviour.
  const loadFromText = useCallback((text: string, opts?: { fresh?: boolean }): string => {
    const {
      scoreView, currentMeasures, currentKeyStr, originalMeasures, originalKeyStr, originalTimeStr,
      originalTempoStr, originalTitleStr, originalTransposeSemis,
      partSource, partNames, selectedPartIdx, partEdits, hiddenParts, currentFile, transposeKey,
    } = useScoreStore.getState()
    const fresh = opts?.fresh ?? false

    // Full-score text save: apply only changed sections via keepEdit, keep unticked & unchanged parts
    // intact, sync the selected single-part state if it was edited, and stay in 总谱 view.
    if (!fresh && scoreView === 'full' && partSource) {
      const { parts: baseParts } = collectParts(partSource, partNames, partEdits, hiddenParts, currentFile?.name ?? '', parseXml)
      const shownParts = prepareFullScoreParts(baseParts, transposeKey)
      const initialText = serializeFullScore(shownParts)
      const applied = applyFullScoreTextEdit(text, initialText, baseParts, shownParts, transposeKey)
      return commitFullEdits(applied.changedEdits, applied.transposeKey)
    }

    const parsed = fresh
      ? parseFromText(text)
      : parseFromText(text, currentKeyStr, originalTimeStr, originalTempoStr, originalTitleStr)
    const title = parsed.titleStr || (fresh ? '' : originalTitleStr) || '简谱导入'

    const saved: ParsedPart = {
      measures: parsed.measures as MeasureArray[],
      keyStr: parsed.keyStr,
      timeStr: parsed.timeStr,
      titleStr: title,
      tempoStr: parsed.tempoStr,
      ...(!fresh && originalTransposeSemis ? { transposeSemis: originalTransposeSemis } : {}),
    }
    // One part of several: kept in its own key, the transposition stays every part's (see keepEdit)
    const several = !fresh && !!partSource && partNames.length > 1
    const kept = several ? keepEdit(saved, originalKeyStr, currentKeyStr) : { part: saved, transposed: false }
    if (several && originalMeasures) {
      const before = { ...saved, measures: originalMeasures as MeasureArray[], keyStr: originalKeyStr }
      kept.part = carryRegister(keepPickup(kept.part, before), before)
    }
    const svg = renderScore(parsed.measures, parsed.keyStr, parsed.timeStr, title, parsed.tempoStr)

    loadRun.current++   // a file still being read must not land on top of this score
    useScoreStore.getState().commitScore({
      originalMeasures: kept.part.measures,
      originalKeyStr: kept.part.keyStr,
      originalTimeStr: parsed.timeStr,
      originalTitleStr: title,
      originalTempoStr: parsed.tempoStr,
      currentMeasures: parsed.measures,
      currentKeyStr: parsed.keyStr,
      transposeKey: kept.transposed ? transposeKey : '',
      ...(several ? { partEdits: { ...partEdits, [selectedPartIdx]: kept.part } } : {}),
      ...(fresh ? {
        currentFile: null,
        partSource: null,
        partNames: [],
        selectedPartIdx: 0,
        showPartSelector: false,
        showAutoDetect: false,
        matchedMyPart: false,
      } : {}),
    })
    return svg
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return {
    convert, cancelLoads, transpose, loadSample, changePartAndRender,
    switchScoreView, togglePartHidden, rerenderWithStore, loadFromText,
    fullNoteAt, editFullNote,
  }
}
