// The interface language (中 / EN), remembered per browser. Chinese is the default: this is a
// tool for Chinese orchestra players, and English is the alternative they opt into.
//
// Storage is only ever touched inside try. A `typeof localStorage` guard outside it is not
// safe: when storage is blocked the global getter itself throws, and this runs at store init,
// so an escaped throw white-screens the app. (A missing global — Node tests — is a
// ReferenceError the catch absorbs.)

import type { Lang } from './i18n'

export const LANG_KEY = 'jianpu.lang.v1'
export const DEFAULT_LANG: Lang = 'zh'

export function loadLang(): Lang {
  try {
    const raw = localStorage.getItem(LANG_KEY)
    // Missing or tampered values fall back to the default
    return raw === 'zh' || raw === 'en' ? raw : DEFAULT_LANG
  } catch {
    return DEFAULT_LANG
  }
}

export function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    // Private-mode or quota failures: the choice just isn't remembered
  }
}

/** The `lang` attribute for <html>: lets screen readers pick a voice and browsers pick CJK glyph forms. */
export function htmlLangOf(lang: Lang): string {
  return lang === 'en' ? 'en' : 'zh-CN'
}
