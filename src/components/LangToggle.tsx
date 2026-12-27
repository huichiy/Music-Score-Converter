import { useScoreStore } from '@/store/scoreStore'

/** Shows the language it switches to */
export default function LangToggle({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const lang = useScoreStore((s) => s.lang)
  const setLang = useScoreStore((s) => s.setLang)
  const label = lang === 'zh' ? 'Switch to English' : '切换为中文'
  return (
    <button type="button" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')} title={label} aria-label={label}
      className={className} style={style}>
      {lang === 'zh' ? 'EN' : '中'}
    </button>
  )
}
