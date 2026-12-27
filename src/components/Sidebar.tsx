import { useScoreStore } from '@/store/scoreStore'
import FileUpload from './FileUpload'
import LangToggle from './LangToggle'
import PartSelector from './PartSelector'
import FullScorePanel from './FullScorePanel'
import TransposeSelect from './TransposeSelect'
import MeasuresPerLineSelect from './MeasuresPerLineSelect'
import ExportButtons from './ExportButtons'
import OcrSection from './OcrSection'
import { useT } from '@/hooks/useT'

interface SidebarProps {
  onFile: (file: File) => void
  onPartChange: (idx: number) => Promise<boolean>
  onScoreViewChange: (view: 'part' | 'full') => void
  onTogglePartHidden: (index: number, hidden: boolean) => void
  onTranspose: (key: string) => void
  onOcrScore: (svgHtml: string) => void
  loadFromText: (text: string, opts?: { fresh?: boolean }) => string
  svgRef: React.RefObject<HTMLDivElement | null>
  isDark: boolean
  onThemeToggle: () => void
  onBackToLanding: () => void
  hidden: boolean
}

export default function Sidebar({
  onFile,
  onPartChange,
  onScoreViewChange,
  onTogglePartHidden,
  onTranspose,
  onOcrScore,
  loadFromText,
  svgRef,
  isDark,
  onThemeToggle,
  onBackToLanding,
  hidden,
}: SidebarProps) {
  const t = useT()
  const showPartSelector = useScoreStore((s) => s.showPartSelector)
  const scoreView = useScoreStore((s) => s.scoreView)
  const lang = useScoreStore((s) => s.lang)
  // `hidden`, not unmounted: an OCR result, a running export and what is typed in it stay
  return (
    <aside id="app-sidebar" hidden={hidden} className="app-sidebar flex flex-col overflow-y-auto scrollbar-hide">
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-4 shrink-0"
        style={{ borderBottom: '1px solid var(--color-border)' }}
      >
        <div className="flex items-center gap-2">
          <button
            onClick={onBackToLanding}
            className="w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0"
            style={{
              background: 'var(--color-surface-2)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-muted)',
              fontSize: '15px',
            }}
            title={t('回到首页')}
          >
            ←
          </button>
          <div>
            <div className="font-bold text-base">{t('简谱转换')}</div>
            <div className="text-xs" style={{ color: 'var(--color-muted)' }}>{lang === 'zh' ? 'Jianpu Converter' : '简谱转换'}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <LangToggle
            className="w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer"
            style={{
              background: 'var(--color-surface-2)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-muted)',
              fontSize: '12px',
            }}
          />
          <button
            onClick={onThemeToggle}
            className="w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer"
            style={{
              background: 'var(--color-surface-2)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-muted)',
              fontSize: '14px',
            }}
            title={isDark ? t('切换亮色') : t('切换暗色')}
          >
            {isDark ? '☀' : '☾'}
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col gap-4 px-4 py-4 flex-1">
        {/* Input section */}
        <FileUpload onFile={onFile} />
        {showPartSelector && (
          <div className="flex rounded-lg overflow-hidden" style={{ border: '1px solid var(--color-border)' }}>
            {(['part', 'full'] as const).map((view) => (
              <button
                key={view}
                type="button"
                aria-pressed={scoreView === view}
                onClick={() => onScoreViewChange(view)}
                className="flex-1 py-1.5 text-xs font-medium transition-colors cursor-pointer"
                style={{
                  background: scoreView === view ? 'var(--color-accent)' : 'var(--color-surface-2)',
                  color: scoreView === view ? '#fff' : 'var(--color-muted)',
                  border: 'none',
                }}
              >
                {view === 'part' ? t('单声部') : t('总谱')}
              </button>
            ))}
          </div>
        )}
        <PartSelector onPartChange={onPartChange} />
        <FullScorePanel onTogglePart={onTogglePartHidden} />
        <TransposeSelect onTranspose={onTranspose} />
        <MeasuresPerLineSelect />

        {/* Divider: input → output */}
        <div style={{ height: '0.5px', background: 'var(--color-border)', margin: '0 -4px' }} />

        {/* Output section */}
        <ExportButtons svgRef={svgRef} isDark={isDark} />
        <OcrSection onOcrScore={onOcrScore} loadFromText={loadFromText} />
      </div>

      {/* Footer */}
      <div
        className="px-4 py-3 shrink-0"
        style={{
          borderTop: '1px solid var(--color-border)',
          fontSize: '10px',
          color: 'var(--color-muted)',
        }}
      >
        <a href="https://github.com/huichiy/Music-Score-Converter" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'none' }}>
          GitHub
        </a>
        {' · '}
        <a href="https://ko-fi.com/huichiy" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'none' }}>
          Ko-fi ☕
        </a>
      </div>
    </aside>
  )
}
