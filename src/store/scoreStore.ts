import { create } from 'zustand'
import type { Measure, NoteObject } from '@/types/score'
import { loadMeasuresPerLine } from '../lib/layoutPrefs'
import { loadLang, saveLang } from '../lib/langPrefs'
import type { Lang } from '../lib/i18n'
import type { ParsedPart, PartSource } from '@/lib/scoreFile'
import type { FullScore } from '@/lib/fullScore'
import type { SystemBox } from '@/lib/fullScoreSvg'

// What a finished load (or a part change, or text import) replaces. Applied in one `set`,
// so no subscriber ever sees the new measures next to the old part list or key.
type ScoreCore = Pick<ScoreStore,
  'originalMeasures' | 'originalKeyStr' | 'originalTimeStr' | 'originalTitleStr' | 'originalTempoStr' |
  'currentMeasures' | 'currentKeyStr' | 'transposeKey'>
export type ScorePatch = ScoreCore & Partial<Pick<ScoreStore,
  'currentFile' | 'partSource' | 'partNames' | 'selectedPartIdx' | 'showPartSelector' | 'showAutoDetect' | 'matchedMyPart' |
  'originalTransposeSemis' | 'scoreView' | 'hiddenParts' | 'partEdits' | 'fullScore' | 'baseFullScore' | 'fullScoreSystems' |
  'editModeA' | 'popupNote' | 'editTextVisible'>>

const readIsDark = () =>
  typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark'

interface ScoreStore {
  // File
  currentFile: File | null
  // The file as already parsed (MusicXML document, or a MIDI file with several parts), so a part
  // change need not read it again; null when there is no other part to change to
  partSource: PartSource | null

  // Score state (mirrors old state.* globals)
  originalMeasures: Measure[] | null
  originalKeyStr: string
  originalTimeStr: string
  originalTitleStr: string
  originalTempoStr: string
  originalTransposeSemis: number | undefined
  currentMeasures: Measure[] | null
  currentKeyStr: string

  // Parts (MusicXML parts, or the tracks of a MIDI file)
  partNames: string[]
  selectedPartIdx: number
  showPartSelector: boolean
  showAutoDetect: boolean
  matchedMyPart: boolean   // the selected part came from the user's remembered instrument

  // Full score (总谱)
  scoreView: 'part' | 'full'
  hiddenParts: number[]
  partEdits: Record<number, ParsedPart>
  fullScore: FullScore | null      // as shown (transposed)
  baseFullScore: FullScore | null  // un-transposed full score (original header key & rows)
  fullScoreSystems: SystemBox[]    // vertical ink bounds of the exact full-score SVG on screen

  // Conversion UI
  isConverted: boolean
  isConverting: boolean
  errorMsg: string
  transposeKey: string
  measuresPerLine: number   // 0 = auto (wrap by width)

  // Editor A (click-to-edit)
  editModeA: boolean
  /** The note being edited: `data-m`, `data-n`, and in 总谱 the part (`data-p`). With `rest`, a beat of a whole-bar rest: its bar (`data-rest-m`) and `data-b` */
  popupNote: { m: number; n: number; p?: number; rest?: boolean; note: NoteObject } | null

  // Editor B (text mode)
  editTextVisible: boolean

  // OCR
  ocrFile: File | null
  ocrSource: File | null   // the whole picture ocrFile was cropped from (ocrFile itself when it is no crop)
  isOcrAnalyzing: boolean
  ocrError: string
  ocrMode: 'jianpu' | 'western'
  ocrResult: string | null // raw text from AI

  // Theme and interface language
  isDark: boolean
  lang: Lang

  // Actions
  setCurrentFile: (file: File | null) => void
  setOriginal: (
    measures: Measure[],
    keyStr: string,
    timeStr: string,
    titleStr: string,
    tempoStr: string,
  ) => void
  setCurrent: (measures: Measure[], keyStr: string) => void
  commitScore: (patch: ScorePatch) => void
  setPartNames: (names: string[]) => void
  setSelectedPartIdx: (idx: number) => void
  setShowPartSelector: (v: boolean) => void
  setShowAutoDetect: (v: boolean) => void
  setMatchedMyPart: (v: boolean) => void
  setScoreView: (view: 'part' | 'full') => void
  setPartHidden: (index: number, hidden: boolean) => void
  setPartEdit: (index: number, part: ParsedPart) => void
  setFullScore: (score: FullScore | null, base?: FullScore | null) => void
  setFullScoreSystems: (systems: SystemBox[]) => void
  setIsConverted: (v: boolean) => void
  setIsConverting: (v: boolean) => void
  setErrorMsg: (msg: string) => void
  setTransposeKey: (key: string) => void
  setMeasuresPerLine: (n: number) => void
  setEditModeA: (on: boolean) => void
  setPopupNote: (note: ScoreStore['popupNote']) => void
  setEditTextVisible: (v: boolean) => void
  setOcrFile: (file: File | null, source?: File) => void
  setIsOcrAnalyzing: (v: boolean) => void
  setOcrError: (msg: string) => void
  setOcrMode: (mode: 'jianpu' | 'western') => void
  setOcrResult: (text: string | null) => void
  setIsDark: (v: boolean) => void
  setLang: (lang: Lang) => void
  reset: () => void
}

const initialState = {
  currentFile: null,
  partSource: null,
  originalMeasures: null,
  originalKeyStr: 'C',
  originalTimeStr: '4/4',
  originalTitleStr: '',
  originalTempoStr: '',
  originalTransposeSemis: undefined as number | undefined,
  currentMeasures: null,
  currentKeyStr: 'C',
  partNames: [] as string[],
  selectedPartIdx: 0,
  showPartSelector: false,
  showAutoDetect: false,
  matchedMyPart: false,
  scoreView: 'part' as 'part' | 'full',
  hiddenParts: [] as number[],
  partEdits: {} as Record<number, ParsedPart>,
  fullScore: null as FullScore | null,
  baseFullScore: null as FullScore | null,
  fullScoreSystems: [] as SystemBox[],
  isConverted: false,
  isConverting: false,
  errorMsg: '',
  transposeKey: '',
  measuresPerLine: loadMeasuresPerLine(),
  editModeA: false,
  popupNote: null,
  editTextVisible: false,
  ocrFile: null,
  ocrSource: null,
  isOcrAnalyzing: false,
  ocrError: '',
  ocrMode: 'jianpu' as const,
  ocrResult: null,
  isDark: readIsDark(),
  lang: loadLang(),
}

export const useScoreStore = create<ScoreStore>()((set) => ({
  ...initialState,

  setCurrentFile: (file) => set({ currentFile: file }),
  setOriginal: (measures, keyStr, timeStr, titleStr, tempoStr) =>
    set({ originalMeasures: measures, originalKeyStr: keyStr, originalTimeStr: timeStr, originalTitleStr: titleStr, originalTempoStr: tempoStr }),
  setCurrent: (measures, keyStr) => set({ currentMeasures: measures, currentKeyStr: keyStr }),
  commitScore: (patch) => set({
    // Replacing partSource means a new file load or fresh OCR import: reset all full-score session state.
    ...('partSource' in patch ? {
      scoreView: 'part' as const,
      hiddenParts: [],
      partEdits: {},
      fullScore: null,
      baseFullScore: null,
      fullScoreSystems: [],
      originalTransposeSemis: undefined,
      editModeA: false,
      popupNote: null,
      editTextVisible: false,
    } : {}),
    ...patch,
    isConverted: true,
    errorMsg: '',
  }),
  setPartNames: (names) => set({ partNames: names }),
  setSelectedPartIdx: (idx) => set({ selectedPartIdx: idx }),
  setShowPartSelector: (v) => set({ showPartSelector: v }),
  setShowAutoDetect: (v) => set({ showAutoDetect: v }),
  setMatchedMyPart: (v) => set({ matchedMyPart: v }),
  setScoreView: (view) => set(
    view === 'full'
      ? { scoreView: 'full', editModeA: false, popupNote: null, editTextVisible: false }
      : { scoreView: 'part', fullScoreSystems: [] },
  ),
  setPartHidden: (index, hidden) => set((state) => {
    if (hidden) {
      if (state.hiddenParts.includes(index)) return {}
      const next = [...state.hiddenParts, index]
      // The last ticked box cannot be unticked
      if (state.partNames.length > 0) {
        const visible = state.partNames.filter((_, i) => !next.includes(i)).length
        if (visible < 1) return {}
      }
      return { hiddenParts: next }
    }
    if (!state.hiddenParts.includes(index)) return {}
    return { hiddenParts: state.hiddenParts.filter((i) => i !== index) }
  }),
  setPartEdit: (index, part) => set((state) => ({
    partEdits: { ...state.partEdits, [index]: part },
  })),
  setFullScore: (fullScore, base) => set((state) => ({
    fullScore,
    baseFullScore: base !== undefined ? base : (fullScore === null ? null : state.baseFullScore),
    ...(fullScore === null ? { fullScoreSystems: [] } : {}),
  })),
  setFullScoreSystems: (fullScoreSystems) => set({ fullScoreSystems }),
  setIsConverted: (v) => set({ isConverted: v }),
  setIsConverting: (v) => set({ isConverting: v }),
  setErrorMsg: (msg) => set({ errorMsg: msg }),
  setTransposeKey: (key) => set({ transposeKey: key }),
  setMeasuresPerLine: (n) => set({ measuresPerLine: n }),
  setEditModeA: (on) => set({ editModeA: on }),
  setPopupNote: (note) => set({ popupNote: note }),
  setEditTextVisible: (v) => set({ editTextVisible: v }),
  setOcrFile: (file, source) => set({ ocrFile: file, ocrSource: file ? source ?? file : null }),
  setIsOcrAnalyzing: (v) => set({ isOcrAnalyzing: v }),
  setOcrError: (msg) => set({ ocrError: msg }),
  setOcrMode: (mode) => set({ ocrMode: mode }),
  setOcrResult: (text) => set({ ocrResult: text }),
  setIsDark: (v) => set({ isDark: v }),
  setLang: (lang) => {
    saveLang(lang)
    set({ lang })
  },
  // measuresPerLine is read fresh: initialState's value is a snapshot from page
  // load, which would undo a choice the user made since (it IS persisted).
  reset: () => set((s) => ({
    ...initialState,
    lang: s.lang,
    measuresPerLine: loadMeasuresPerLine(),
    isDark: readIsDark(),
  })),
}))
