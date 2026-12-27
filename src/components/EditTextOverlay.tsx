import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { ORNAMENTS } from '@/lib/ornaments'
import { useScoreStore } from '@/store/scoreStore'
import { serializeToText, parseFromText } from '@/lib/editor'
import type { NotePosition } from '@/lib/editor'
import { renderJianpuSVG } from '@/lib/renderer'
import { buildFullScore, collectParts } from '@/lib/fullScore'
import type { FullPart } from '@/lib/fullScore'
import { renderFullScoreSVG } from '@/lib/fullScoreSvg'
import {
  buildFullScoreCursorMap,
  parseFullScore,
  parseFullScoreDetailed,
  prepareFullScoreParts,
  serializeFullScore,
} from '@/lib/fullScoreText'
import type { FullScoreCursorMap } from '@/lib/fullScoreText'
import type { XmlParser } from '@/lib/scoreFile'
import { useT } from '@/hooks/useT'

const parseXml: XmlParser = (text) => new DOMParser().parseFromString(text, 'text/xml')

interface EditTextOverlayProps {
  onSave: (text: string) => void
  onClose: () => void
}

const GUIDE_SECTIONS: { label: string; items: [string, string][] }[] = [
  {
    label: '描述头',
    items: [
      ['Key: G', '调号，G / Bb / ♭B / 1=G 都行'],
      ['Time: 3/4', '拍号'],
      ['Tempo: 96', '速度，♩=96 也行'],
      ['key: G', '字段名不分大小写'],
    ],
  },
  {
    label: '音符',
    items: [
      ['1–7', '度数'],
      ['0', '休止符'],
      ['X', '无音高打击（鼓、锣），可加时值'],
      ["1'", '高八度'],
      ["1''", '高八度×2'],
      ['1,', '低八度'],
      ['1,,', '低八度×2'],
      ['#1', '升号'],
      ['b1', '降号'],
    ],
  },
  {
    label: '时值',
    items: [
      ['1', '四分（默认）'],
      ['1-', '二分'],
      ['1--', '附点二分'],
      ['1---', '全音符'],
      ['1-----', '附点全音符'],
      ['1/', '八分'],
      ['1//', '十六分'],
      ['1.', '附点四分'],
      ['1./', '附点八分'],
      ['1.//', '附点十六分'],
      ['1234', '不加空格连写也行'],
      ['1/2/', '八分音符连写'],
    ],
  },
  {
    label: '长音（前面的音继续，不再吹；前后要有空格）',
    items: [
      ['-', '多一拍'],
      ['-.', '多一拍半'],
      ['-/', '多半拍'],
      ['-//', '多四分之一拍（-./ -.// -/// 同理）'],
      ['-~', '连音里多占一格四分（二分写 -~-）'],
      ['(5. | 5.) | -.', '3/8 拍一个 5 按住三小节'],
    ],
  },
  {
    label: '力度',
    items: [
      ['&pp', '很弱'],
      ['&p', '弱'],
      ['&mp', '中弱'],
      ['&mf', '中强'],
      ['&f', '强'],
      ['&ff', '很强'],
      ['&fff', '极强'],
      ['&fp', '强后弱'],
      ['&sfp', '突强后弱'],
      ['&sfz', '突强重音'],
    ],
  },
  {
    label: '渐强渐弱',
    items: [
      ['<', '渐强开始'],
      ['>', '渐弱开始'],
      ['!', '结束'],
    ],
  },
  {
    label: '单音表情',
    items: [
      ['1[>]', '重音 accent'],
      ['1[.]', '短促 staccato'],
      ['1[-]', '保持 tenuto'],
      ['1[^]', '强重音 marcato'],
      ['1[$]', '延长 fermata'],
    ],
  },
  {
    label: '倚音',
    items: [
      ['1[2]', '2 装饰 1'],
      ['1[#2]', '可带升降号'],
    ],
  },
  {
    label: '笛子装饰音（颤音、叠音、打音、波音会出声）',
    items: ORNAMENTS.map(({ text, aliases, name }): [string, string] => [
      `1[${text}]`,
      aliases ? `${name}（${aliases.map((a) => `1[${a}]`).join(' ')} 也可以）` : name,
    ]),
  },
  {
    label: '连线',
    items: [
      ['(1 2 3)', '括号内连奏'],
      ['(5/ 5/)', '相同两音 = 延音线（只发一次声）'],
    ],
  },
  {
    label: '小节线',
    items: [
      ['|', '普通'],
      ['||', '双竖线（最后一小节后是终止线）'],
      ['空一行', '两个小节之间空一行，谱面换行'],
      ['|:', '反复开始'],
      [':|', '反复结束'],
      ['||&fine', 'Fine 终止'],
      ['||&dc', 'D.C. 从头反复'],
      ['||&ds', 'D.S. 从记号反复'],
      ['||&segno', 'Segno 记号'],
      ['||&tocoda', 'To Coda（D.C. / D.S. 之后跳到 Coda）'],
      ['||&coda', 'Coda 记号'],
      [':|&fine', '反复结束 + Fine（dc / ds / segno / coda / tocoda 同理）'],
      ['||&tocoda&ds', '一个小节几个记号：连写'],
      ['&segno', '也可以直接写在小节里（fine / dc / ds / coda / tocoda 同理）'],
      ['&ds ||', '记号写在双线前：记号 + 双线（紧贴的 ||&ds 是单线）'],
      ['|| &ds', '|| 或 :| 后空格 / 换行：fine dc ds tocoda 归前一小节，segno coda 归后一小节'],
    ],
  },
  {
    label: '休止',
    items: [
      ['[N]', 'N 小节休止压缩（最多 999）'],
    ],
  },
  {
    label: '跳房子 / 连音 / 变拍号 / 变调 / 变速',
    items: [
      ['{1}', '第 1 遍结尾（跳房子），写在小节线后'],
      ['~3', '三连音：其后 3 个音一组'],
      ['~3:2', '三连音只含其后 2 个音（四分+八分）'],
      ['@3/4', '从本小节起变拍号'],
      ['1=D', '从本小节起变调，写在小节开头'],
      ['♩=96', '从本小节起变速，写在小节开头；q=96 也行，数字后要空格'],
    ],
  },
  {
    label: '总谱',
    items: [
      ['[笛子]', '单独一行标出声部；[4] 纯数字仍是休止方块'],
      ['1=Bb', '写在声部名下一行，表示该声部用自己的调'],
      ['小节数', '各声部小节数须一致；公用反复和记号取各声部合集'],
    ],
  },
]

type FullCaretTarget =
  | { kind: 'note'; partIndex: number; dataM: number; noteIdx: number }
  | { kind: 'rest'; partIndex: number; restBarStart: number; restBarEnd: number }

export default function EditTextOverlay({ onSave, onClose }: EditTextOverlayProps) {
  const t = useT()
  const editTextVisible = useScoreStore((s) => s.editTextVisible)
  const scoreView = useScoreStore((s) => s.scoreView)
  const partSource = useScoreStore((s) => s.partSource)
  const partNames = useScoreStore((s) => s.partNames)
  const partEdits = useScoreStore((s) => s.partEdits)
  const hiddenParts = useScoreStore((s) => s.hiddenParts)
  const currentFile = useScoreStore((s) => s.currentFile)
  const transposeKey = useScoreStore((s) => s.transposeKey)
  const currentMeasures = useScoreStore((s) => s.currentMeasures)
  const currentKeyStr = useScoreStore((s) => s.currentKeyStr)
  const originalTimeStr = useScoreStore((s) => s.originalTimeStr)
  const originalTempoStr = useScoreStore((s) => s.originalTempoStr)
  const originalTitleStr = useScoreStore((s) => s.originalTitleStr)
  const measuresPerLine = useScoreStore((s) => s.measuresPerLine)

  const isFull = scoreView === 'full' && !!partSource

  const [text, setText] = useState('')
  const [showGuide, setShowGuide] = useState(false)
  const [previewSvg, setPreviewSvg] = useState('')
  const [caretPos, setCaretPos] = useState(0)
  const [previewWidth, setPreviewWidth] = useState(540)
  // Why the last 保存 did nothing (or why full-score text isn't valid yet); shown in the title bar,
  // because anything the app reports (errorMsg) is painted behind this full-screen overlay
  const [saveError, setSaveError] = useState('')
  const [notices, setNotices] = useState<string[]>([])
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 600px)').matches)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(max-width: 600px)')
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const positionsRef = useRef<NotePosition[]>([])
  const shownPartsRef = useRef<FullPart[]>([])
  const fullCursorMapRef = useRef<FullScoreCursorMap>({ notes: [], rests: [], sectionBounds: [] })
  const lastGoodSvg = useRef<string>('')

  // Seed text from store when opening
  useEffect(() => {
    if (!editTextVisible) return
    if (isFull && partSource) {
      const { parts } = collectParts(partSource, partNames, partEdits, hiddenParts, currentFile?.name ?? '', parseXml)
      const shown = prepareFullScoreParts(parts, transposeKey)
      shownPartsRef.current = shown
      fullCursorMapRef.current = { notes: [], rests: [], sectionBounds: [] }
      setText(serializeFullScore(shown))
      setCaretPos(0)
      setSaveError('')
      setNotices([])
      setPreviewSvg('')
      lastGoodSvg.current = ''
      return
    }
    if (currentMeasures) {
      shownPartsRef.current = []
      fullCursorMapRef.current = { notes: [], rests: [], sectionBounds: [] }
      setText(serializeToText(currentMeasures, currentKeyStr, originalTimeStr, originalTempoStr, originalTitleStr))
      setCaretPos(0)
      setSaveError('')
      setNotices([])
    }
  }, [
    editTextVisible, isFull, partSource, partNames, partEdits, hiddenParts, currentFile, transposeKey,
    currentMeasures, currentKeyStr, originalTimeStr, originalTempoStr, originalTitleStr,
  ])

  // Observe preview pane width so renderer can adapt
  useEffect(() => {
    if (!editTextVisible || !previewRef.current) return
    const el = previewRef.current
    const ro = new ResizeObserver(entries => {
      for (const entry of entries) {
        const w = entry.contentRect.width
        if (w > 0) setPreviewWidth(w)
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [editTextVisible])

  // Debounced live preview render
  useEffect(() => {
    if (!editTextVisible) return
    const timer = setTimeout(() => {
      if (isFull) {
        if (shownPartsRef.current.length === 0) return
        try {
          const parsed = parseFullScoreDetailed(text, shownPartsRef.current)
          const score = buildFullScore(parsed.parts)
          const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
          const { svg } = renderFullScoreSVG(score, previewWidth - 40, measuresPerLine, isDark)
          fullCursorMapRef.current = buildFullScoreCursorMap(parsed, score)
          setPreviewSvg(svg)
          lastGoodSvg.current = svg
          setSaveError('')
          setNotices(parsed.notices)
        } catch (err) {
          // Keep the last good preview and show the refusal message; never throw, never lose text
          setSaveError((err as Error).message || '格式有误')
          setNotices([])
        }
        return
      }
      try {
        const parsed = parseFromText(text, currentKeyStr, originalTimeStr, originalTempoStr, originalTitleStr)
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
        const svg = renderJianpuSVG(
          parsed.measures,
          parsed.keyStr,
          parsed.timeStr,
          parsed.titleStr || '',
          previewWidth - 40,
          parsed.tempoStr,
          isDark,
          measuresPerLine,
        )
        setPreviewSvg(svg)
        lastGoodSvg.current = svg
        positionsRef.current = parsed.positions
      } catch {
        // Parser is tolerant and never throws in practice; if it does, keep the last good preview
      }
    }, 180)
    return () => clearTimeout(timer)
  }, [text, previewWidth, editTextVisible, isFull, currentKeyStr, originalTimeStr, originalTempoStr, originalTitleStr, measuresPerLine])

  // Find which note the caret currently sits in (single-part mode). Returns either a regular note
  // position (measureIdx >= 0) or a rest-measure position (restMeasureIdx defined) or null.
  const currentNote = useMemo(() => {
    if (isFull) return null
    const positions = positionsRef.current
    // Primary: caret is INSIDE a token's range
    for (const p of positions) {
      if (caretPos >= p.start && caretPos <= p.end) {
        // Highlightable note OR rest-measure token — both are returned
        if (p.measureIdx >= 0) return p
        if (p.restMeasureIdx !== undefined) return p
        return null
      }
    }
    // Fallback: caret in whitespace between tokens — last highlightable note
    let best: NotePosition | null = null
    for (const p of positions) {
      if (p.measureIdx < 0) continue
      if (p.end <= caretPos) {
        if (!best || p.end > best.end) best = p
      }
    }
    return best
  }, [caretPos, previewSvg, isFull]) // re-run when previewSvg changes (positions updated)

  // Find which note or rest the caret currently sits in (full-score mode).
  const currentFullTarget = useMemo<FullCaretTarget | null>(() => {
    if (!isFull) return null
    const map = fullCursorMapRef.current
    for (const p of map.notes) {
      if (caretPos >= p.start && caretPos <= p.end) {
        return { kind: 'note', partIndex: p.partIndex, dataM: p.dataM, noteIdx: p.noteIdx }
      }
    }
    for (const r of map.rests) {
      if (caretPos >= r.start && caretPos <= r.end) {
        return { kind: 'rest', partIndex: r.partIndex, restBarStart: r.restBarStart, restBarEnd: r.restBarEnd }
      }
    }
    // Fallback: caret in whitespace inside a section — last note or rest in that same section
    const sec = map.sectionBounds.find((b) => caretPos >= b.start && caretPos <= b.end)
    if (!sec) return null
    let bestEnd = -1
    let best: FullCaretTarget | null = null
    for (const p of map.notes) {
      if (p.partIndex === sec.partIndex && p.end <= caretPos && p.end > bestEnd) {
        bestEnd = p.end
        best = { kind: 'note', partIndex: p.partIndex, dataM: p.dataM, noteIdx: p.noteIdx }
      }
    }
    for (const r of map.rests) {
      if (r.partIndex === sec.partIndex && r.end <= caretPos && r.end > bestEnd) {
        bestEnd = r.end
        best = { kind: 'rest', partIndex: r.partIndex, restBarStart: r.restBarStart, restBarEnd: r.restBarEnd }
      }
    }
    return best
  }, [caretPos, previewSvg, isFull])

  // Apply highlight class to corresponding SVG element
  useEffect(() => {
    if (!previewRef.current) return
    previewRef.current.querySelectorAll('.jn-note-current').forEach(el => el.classList.remove('jn-note-current'))
    previewRef.current.querySelectorAll('.jn-rest-current').forEach(el => el.classList.remove('jn-rest-current'))
    if (isFull) {
      if (!currentFullTarget) return
      if (currentFullTarget.kind === 'note') {
        const el = previewRef.current.querySelector(
          `[data-p="${currentFullTarget.partIndex}"][data-m="${currentFullTarget.dataM}"][data-n="${currentFullTarget.noteIdx}"]`,
        )
        el?.classList.add('jn-note-current')
      } else {
        for (let b = currentFullTarget.restBarStart; b <= currentFullTarget.restBarEnd; b++) {
          const g = previewRef.current.querySelector(
            `[data-p="${currentFullTarget.partIndex}"][data-rest-m="${b}"]`,
          )
          g?.classList.add('jn-rest-current')
        }
      }
      return
    }
    if (currentNote) {
      if (currentNote.measureIdx >= 0) {
        const el = previewRef.current.querySelector(`[data-m="${currentNote.measureIdx}"][data-n="${currentNote.noteIdx}"]`)
        el?.classList.add('jn-note-current')
      } else if (currentNote.restMeasureIdx !== undefined) {
        const g = previewRef.current.querySelector(`[data-rest-m="${currentNote.restMeasureIdx}"]`)
        g?.classList.add('jn-rest-current')
      }
    }
  }, [currentNote, currentFullTarget, previewSvg, isFull])

  // Track caret position globally — fires on arrow keys, clicks, selection drag
  useEffect(() => {
    if (!editTextVisible) return
    const handler = () => {
      if (document.activeElement === textareaRef.current && textareaRef.current) {
        setCaretPos(textareaRef.current.selectionStart)
      }
    }
    document.addEventListener('selectionchange', handler)
    return () => document.removeEventListener('selectionchange', handler)
  }, [editTextVisible])

  // Click in preview → jump caret in textarea
  const handlePreviewClick = useCallback((e: React.MouseEvent) => {
    if (!textareaRef.current) return
    if (isFull) {
      const noteEl = (e.target as Element).closest('[data-p][data-m][data-n]') as Element | null
      if (noteEl) {
        const p = parseInt(noteEl.getAttribute('data-p')!, 10)
        const m = parseInt(noteEl.getAttribute('data-m')!, 10)
        const n = parseInt(noteEl.getAttribute('data-n')!, 10)
        const pos = fullCursorMapRef.current.notes.find(
          (item) => item.partIndex === p && item.dataM === m && item.noteIdx === n,
        )
        if (pos) {
          textareaRef.current.focus()
          textareaRef.current.setSelectionRange(pos.start, pos.end)
          setCaretPos(pos.start)
        }
        return
      }
      const restEl = (e.target as Element).closest('[data-p][data-rest-m]') as Element | null
      if (restEl) {
        const p = parseInt(restEl.getAttribute('data-p')!, 10)
        const restBar = parseInt(restEl.getAttribute('data-rest-m')!, 10)
        const pos = fullCursorMapRef.current.rests.find(
          (item) => item.partIndex === p && restBar >= item.restBarStart && restBar <= item.restBarEnd,
        )
        if (pos) {
          textareaRef.current.focus()
          textareaRef.current.setSelectionRange(pos.start, pos.end)
          setCaretPos(pos.start)
        }
      }
      return
    }
    const target = (e.target as Element).closest('[data-m][data-n]') as Element | null
    if (!target) return
    const m = parseInt(target.getAttribute('data-m')!)
    const n = parseInt(target.getAttribute('data-n')!)
    const pos = positionsRef.current.find(p => p.measureIdx === m && p.noteIdx === n && p.measureIdx >= 0)
    if (pos) {
      textareaRef.current.focus()
      textareaRef.current.setSelectionRange(pos.start, pos.end)
      setCaretPos(pos.start)
    }
  }, [isFull])

  // In single-part mode, the message belongs to the text it was raised for; in full-score mode,
  // the live preview manages saveError so invalid-text refusals don't flicker on every keystroke.
  useEffect(() => {
    if (!isFull) setSaveError('')
  }, [text, editTextVisible, isFull])

  // One path for the 保存 button and ⌘↵. Refusals stop saving and display in saveError.
  const handleSave = useCallback(() => {
    if (isFull) {
      try {
        parseFullScore(text, shownPartsRef.current)
      } catch (err) {
        setSaveError((err as Error).message || '无法保存')
        return
      }
      onSave(text)
      return
    }
    const parsed = parseFromText(text, currentKeyStr, originalTimeStr, originalTempoStr, originalTitleStr)
    if (parsed.measures.length === 0) {
      setSaveError('没有可以渲染的小节，未保存')
      return
    }
    onSave(text)
  }, [text, isFull, currentKeyStr, originalTimeStr, originalTempoStr, originalTitleStr, onSave])

  // Keyboard shortcuts
  useEffect(() => {
    if (!editTextVisible) return
    const handler = (e: KeyboardEvent) => {
      // Esc / ⌘↵ pressed to pick or confirm an IME candidate (Chinese input) are not
      // ours: they used to close the overlay and throw the edits away. 229 = Safari's
      // composing keyCode, whose isComposing is already false
      if (e.isComposing || e.keyCode === 229) return
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') handleSave()
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [editTextVisible, handleSave, onClose])

  if (!editTextVisible) return null

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 50,
      display: 'flex',
      flexDirection: 'column',
      background: 'var(--color-background)',
    }}>
      {/* Inline styles for highlight + SVG sizing */}
      <style>{`
        .jn-note-current { fill: var(--color-accent) !important; font-weight: 700; }
        .jn-rest-current .jn-rest-rect { stroke: var(--color-accent); stroke-width: 1.2; stroke-dasharray: 3 2; opacity: 0.7; }
        .edit-preview .jn-rest-rect { pointer-events: all; }
        .edit-preview svg { max-width: 100%; height: auto; display: block; }
      `}</style>

      {/* Title bar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: isMobile ? '0 14px' : '0 20px',
        height: '48px',
        borderBottom: '1px solid var(--color-border)',
        flexShrink: 0,
      }}>
        <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--color-muted)', letterSpacing: '0.02em', whiteSpace: 'nowrap' }}>
          {t('简谱 · Jianpu Notation')}
        </div>

        {!isMobile && saveError && (
          <div role="alert" style={{ flex: 1, minWidth: 0, margin: '0 12px', fontSize: '12px', color: 'var(--color-accent)', textAlign: 'right' }}>
            {t(saveError)}
          </div>
        )}

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
          <button
            onClick={() => setShowGuide(v => !v)}
            style={{
              padding: '4px 12px',
              borderRadius: '6px',
              fontSize: '12px',
              background: showGuide ? 'var(--color-surface-2)' : 'none',
              border: '1px solid var(--color-border)',
              color: showGuide ? 'var(--color-foreground)' : 'var(--color-muted)',
              cursor: 'pointer',
            }}
          >
            {t('? 格式')}
          </button>
          <button
            onClick={onClose}
            style={{
              padding: '4px 12px',
              borderRadius: '6px',
              fontSize: '12px',
              background: 'var(--color-surface-2)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-muted)',
              cursor: 'pointer',
            }}
          >
            {t('取消')}
          </button>
          <button
            onClick={handleSave}
            style={{
              padding: '4px 16px',
              borderRadius: '6px',
              fontSize: '12px',
              background: 'var(--color-accent)',
              border: 'none',
              color: '#fff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {t('保存并渲染')}
          </button>
        </div>
      </div>

      {isMobile && saveError && (
        <div
          role="alert"
          style={{
            padding: '6px 14px',
            borderBottom: '1px solid var(--color-border)',
            background: 'var(--color-surface)',
            fontSize: '12px',
            color: 'var(--color-accent)',
            lineHeight: '1.4',
            flexShrink: 0,
          }}
        >
          {t(saveError)}
        </div>
      )}

      {/* Body: main column (text top / preview bottom) + optional right drawer */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {/* Main column */}
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
          {/* Textarea (top half) */}
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onClick={() => textareaRef.current && setCaretPos(textareaRef.current.selectionStart)}
            onKeyUp={() => textareaRef.current && setCaretPos(textareaRef.current.selectionStart)}
            autoFocus
            style={{
              // On mobile, give the textarea slightly more room (60%) than the preview (40%)
              // because composing is the active task; preview is for verification.
              flex: isMobile ? '1 1 60%' : '1 1 50%',
              minHeight: 0,
              padding: isMobile ? '16px 18px' : '24px 32px',
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--color-foreground)',
              fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
              fontSize: isMobile ? '13px' : '14px',
              lineHeight: '1.8',
              resize: 'none',
            }}
            spellCheck={false}
          />

          {/* Non-blocking notices (e.g. bar-length differences in full score) */}
          {isFull && notices.length > 0 && (
            <div
              role="status"
              style={{
                padding: isMobile ? '6px 18px' : '8px 32px',
                borderTop: '1px solid var(--color-border)',
                background: 'var(--color-surface-2)',
                fontSize: '12px',
                color: 'var(--color-muted)',
                lineHeight: '1.5',
                flexShrink: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
              }}
            >
              {notices.map((msg) => (
                <div key={msg}>{t(msg)}</div>
              ))}
            </div>
          )}

          {/* Divider */}
          <div style={{
            height: '1px',
            background: 'var(--color-border)',
            flexShrink: 0,
          }} />

          {/* Live preview (bottom half) */}
          <div
            ref={previewRef}
            onClick={handlePreviewClick}
            className="edit-preview"
            style={{
              flex: isMobile ? '1 1 40%' : '1 1 50%',
              minHeight: 0,
              padding: isMobile ? '12px 18px' : '20px 32px',
              overflow: 'auto',
              background: 'var(--color-surface)',
              cursor: 'default',
            }}
            dangerouslySetInnerHTML={{ __html: previewSvg || lastGoodSvg.current }}
          />
        </div>

        {/* Format-reference drawer — slides in from the right on desktop,
            fullscreen overlay on mobile so it doesn't squeeze the workspace */}
        {showGuide && (
          <div style={{
            position: isMobile ? 'absolute' : 'static',
            top: isMobile ? '48px' : undefined,    // sit below title bar
            right: isMobile ? 0 : undefined,
            bottom: isMobile ? 0 : undefined,
            left: isMobile ? 0 : undefined,
            zIndex: isMobile ? 51 : undefined,
            width: isMobile ? 'auto' : '280px',
            borderLeft: isMobile ? 'none' : '1px solid var(--color-border)',
            padding: '20px 18px',
            flexShrink: 0,
            overflowY: 'auto',
            background: 'var(--color-surface)',
          }}>
            <div style={{
              fontSize: '10px',
              fontWeight: 600,
              letterSpacing: '0.1em',
              color: 'var(--color-muted)',
              marginBottom: '16px',
              textTransform: 'uppercase',
            }}>
              {t('格式说明')}
            </div>

            {GUIDE_SECTIONS.map(({ label, items }) => (
              <div key={label} style={{ marginBottom: '16px' }}>
                <div style={{
                  fontSize: '10px',
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                  color: 'var(--color-muted)',
                  marginBottom: '6px',
                  textTransform: 'uppercase',
                }}>{t(label)}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {items.map(([sym, desc]) => (
                    <div key={sym} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <code style={{
                        fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
                        fontSize: '11px',
                        color: 'var(--color-accent)',
                        background: 'var(--color-surface-2)',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        minWidth: '60px',
                        textAlign: 'center',
                        flexShrink: 0,
                      }}>
                        {t(sym)}
                      </code>
                      <span style={{ fontSize: '11px', color: 'var(--color-muted)' }}>{t(desc)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            <div style={{
              marginTop: '20px',
              paddingTop: '14px',
              borderTop: '1px solid var(--color-border)',
              fontSize: '10px',
              color: 'var(--color-muted)',
              lineHeight: '1.6',
            }}>
              {t('⌘↵ 保存 · Esc 取消')}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
