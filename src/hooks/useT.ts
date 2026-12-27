import { useCallback } from 'react'
import { useScoreStore } from '@/store/scoreStore'
import { translate } from '@/lib/i18n'

/**
 * `const t = useT()`: `t('导出 PNG')` for the app's own text, `t('第 {0} 页', n)` with a value in it, and
 * `t(errorMsg)` for a message kept in Chinese (thrown by lib code, or put in the store).
 */
export function useT(): (zh: string, ...values: (string | number)[]) => string {
  const lang = useScoreStore((s) => s.lang)
  return useCallback((zh, ...values) => translate(lang, zh, ...values), [lang])
}
