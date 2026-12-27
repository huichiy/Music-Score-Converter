// Interface language: every Chinese string the interface can show has an English one, and the choice is kept.
// The strings are read out of the source, so a new one without English fails here.
// Run via: npx tsx scripts/test-i18n.ts

import { readFileSync, readdirSync } from 'node:fs'
import ts from 'typescript'
import { translate } from '../src/lib/i18n'
import { DEFAULT_LANG, LANG_KEY, htmlLangOf, loadLang, saveLang } from '../src/lib/langPrefs'
import { ORNAMENTS } from '../src/lib/ornaments'

let pass = 0
let fail = 0
function assertEq(label: string, actual: unknown, expected: unknown) {
  const [a, e] = [JSON.stringify(actual), JSON.stringify(expected)]
  if (a === e) { pass++; console.log(`  ✓ ${label}`) }
  else { fail++; console.log(`  ✗ ${label}\n    expected: ${e}\n    actual:   ${a}`) }
}

const CJK = /[\u4e00-\u9fff]/

/** Every string with Chinese in a file; `${…}` in a template is `hole(i)`. `raw` is text in JSX outside t() */
function strings(file: string, hole: (i: number) => string): { text: string; raw: boolean; node: ts.Node }[] {
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found: { text: string; raw: boolean; node: ts.Node }[] = []
  const visit = (n: ts.Node): void => {
    let text: string | null = null
    if (ts.isJsxText(n) || ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) text = n.text
    else if (ts.isTemplateExpression(n)) text = n.head.text + n.templateSpans.map((x, i) => hole(i) + x.literal.text).join('')
    if (text !== null && CJK.test(text)) {
      let shown: ts.Node = n   // in the drawing: JSX text, an attribute, or `{cond ? '…' : '…'}`
      while (shown.parent && !ts.isJsxExpression(shown) && !ts.isFunctionLike(shown)) shown = shown.parent
      const raw = ts.isJsxText(n) || ts.isJsxAttribute(n.parent) || (ts.isJsxExpression(shown) && !inCall(n, /^t$/))
      found.push({ text, raw, node: n })
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return found
}
const inCall = (n: ts.Node, name: RegExp): boolean => {
  for (let p = n.parent; p && !ts.isFunctionLike(p); p = p.parent) if ((ts.isCallExpression(p) || ts.isNewExpression(p)) && name.test(p.expression.getText())) return true
  return false
}

console.log('\n── every Chinese string of the interface has English ──')
{
  const files = [...readdirSync('src/components').map((f) => `src/components/${f}`), 'src/App.tsx', 'src/hooks/useOcr.ts', 'src/hooks/usePlayback.ts', 'src/hooks/useFileHandler.ts']
  // The score's own text and code to type stay as they are; the button shows the language it switches to
  const kept = new Set(['茉莉花（片段）', '[笛子]', '简谱导入', '中', '切换为中文'])
  const missing: string[] = []
  const bare: string[] = []
  let seen = 0
  for (const f of files) for (const { text, raw, node } of strings(f, (i) => `{${i}}`)) {
    if (kept.has(text) || inCall(node, /^console\./)) continue
    seen++
    if (raw && !(f.endsWith('Sidebar.tsx') && text === '简谱转换')) bare.push(`${f}: ${text.trim()}`)
    // A name in a template is any text: the ornament line and the skipped-parts notice are patterns
    const as = ts.isTemplateExpression(node) && !inCall(node, /^t$/) ? strings(f, () => 'x').find((s) => s.node.pos === node.pos)!.text : text
    const en = translate('en', as)
    if (en === as || CJK.test(en)) missing.push(`${f}: ${text}`)
  }
  assertEq(`all ${seen} strings`, missing, [])
  assertEq('none is shown without t()', bare, [])
}

console.log('\n── every message the lib code can throw ──')
{
  const missing: string[] = []
  let seen = 0
  const check = (f: string, text: string) => { seen++; const en = translate('en', text); if (en === text || CJK.test(en)) missing.push(`${f}: ${text}`) }
  for (const f of ['scoreFile.ts', 'fullScore.ts', 'fullScoreText.ts', 'pdfTools.ts', 'vision/index.ts', 'vision/utils.ts'].map((x) => `src/lib/${x}`)) {
    for (const { text, node } of strings(f, () => '7')) if (inCall(node, /Error$|\.push$|loadErrorMessage/) && !text.startsWith('[错误')) check(f, text)
  }
  for (const f of ['src/lib/vision/utils.ts', 'src/lib/parser.ts', 'src/lib/scoreFile.ts']) {
    for (const { text, node } of strings(f, () => '7')) {
      let p: ts.Node = node
      while (p.parent && !ts.isVariableDeclaration(p)) p = p.parent
      if (ts.isVariableDeclaration(p) && /(_MSG|Msg|NO_MIDI_NOTES|EMPTY_PART)$/.test(p.name.getText())) check(f, text)
    }
  }
  for (const { text } of strings('src/lib/vision/types.ts', () => '7')) check('types.ts', text)
  for (const { text } of strings('src/lib/vision/utils.ts', (i) => (i === 0 ? 'Gemini（默认渠道）' : '503')).filter((s) => s.text.includes('调用失败'))) check('utils.ts', text)
  for (const o of ORNAMENTS) check('ornaments.ts', o.name)
  check('ornaments.ts', '打音（1[丁] 1[扌] 也可以）'.replace(/1\[.\] 1\[.\]/, '1[x] 1[y]'))
  assertEq(`all ${seen} messages`, missing, [])
}

console.log('\n── translate ──')
assertEq('Chinese is the text itself', translate('zh', '第 {0} 页', 3), '第 3 页')
assertEq('English with a value', translate('en', '第 {0} 页', 3), 'Page 3')
assertEq('a value that looks like a placeholder, or like nothing', [translate('en', '框选自 {0}', '{1}.png'), translate('en', '共 {0} 页')], ['Area from {1}.png', '{0} pages'])
assertEq('part names inside a message stay', translate('en', '[笛子] 有 8 小节，[二胡] 有 9 小节。每个声部的小节数要一样'), '[笛子] has 8 bars, [二胡] has 9. Every part needs the same number of bars.')
assertEq('unknown text comes back unchanged', [translate('en', 'quota exceeded'), translate('en', '笛子'), translate('en', ''), translate('en', 'constructor')], ['quota exceeded', '笛子', '', 'constructor'])
assertEq('Chinese shows a lib message as thrown', translate('zh', '文件太大（上限 20 MB）'), '文件太大（上限 20 MB）')

console.log('\n── the choice is kept ──')
{
  const g = globalThis as { localStorage?: unknown }
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const box = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v) } })
  assertEq('Chinese at first', [DEFAULT_LANG, loadLang()], ['zh', 'zh'])
  saveLang('en')
  assertEq('English remembered', [loadLang(), box.get(LANG_KEY)], ['en', 'en'])
  box.set(LANG_KEY, 'fr')
  assertEq('a value that is no language', loadLang(), 'zh')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked') } })
  saveLang('en')
  assertEq('blocked storage does not throw', loadLang(), 'zh')
  if (had) Object.defineProperty(globalThis, 'localStorage', had)
  else delete g.localStorage
  assertEq('html lang', [htmlLangOf('zh'), htmlLangOf('en')], ['zh-CN', 'en'])
}

console.log(`\nResults: ${pass} passed, ${fail} failed`)
if (fail > 0) process.exit(1)
