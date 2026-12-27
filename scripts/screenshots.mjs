// Capture marketing screenshots for the README.
// Chinese interface in docs/screenshots, English in docs/screenshots/en (only the shots the README shows).
// Run via: node scripts/screenshots.mjs  (dev server must already be on :7790, or set SCREENSHOT_URL)

import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const OUT = 'docs/screenshots'
mkdirSync(join(OUT, 'en'), { recursive: true })

// What the script looks for on the page, in each language
const WORDS = {
  zh: { theme: '切换', sample: '试试示例', start: '开始使用', text: '文本', format: '格式', ocr: '图片识别', model: '模型', full: '总谱' },
  en: { theme: 'theme', sample: 'Try a sample', start: 'Start', text: 'as text', format: 'Format', ocr: 'Read a picture', model: 'Model', full: 'Full score' },
}
const EN_SHOTS = ['01', '02', '04', '05', '07', '08', '11', '12']

const VIEWPORT_DESKTOP = { width: 1440, height: 900 }
const VIEWPORT_MOBILE = { width: 390, height: 844 }
const VIEWPORT_TALL = { width: 1440, height: 1400 }   // landing + below-the-fold sections
const URL = process.env.SCREENSHOT_URL ?? 'http://localhost:7790'

function delay(ms) { return new Promise(r => setTimeout(r, ms)) }

async function setTheme(page, dark, word) {
  // With the app's own button: the score is drawn in the theme's colours, so setting the attribute
  // by hand leaves it black on black
  const isDark = () => page.evaluate(() => document.documentElement.getAttribute('data-theme') === 'dark')
  if ((await isDark()) !== dark) await page.locator(`button[title*="${word}"]:visible`).first().click()
  await page.mouse.move(720, 800)   // or the pointer lights up whatever comes under it
  await delay(300)
  if ((await isDark()) !== dark) throw new Error('the theme did not switch')
}


async function capture(browser, lang) {
  const w = WORDS[lang]
  const context = await browser.newContext({ viewport: VIEWPORT_DESKTOP, deviceScaleFactor: 2 })
  await context.addInitScript((l) => localStorage.setItem('jianpu.lang.v1', l), lang)
  const page = await context.newPage()
  const shot = async (name, fullPage = false) => {
    if (lang === 'en' && !EN_SHOTS.includes(name.slice(0, 2))) return
    const path = join(OUT, lang === 'en' ? 'en' : '', name)
    await page.screenshot({ path, fullPage })
    console.log('  ✓', path)
  }

  // ─── 1. Landing — light theme, hero ─────────────────────────────
  await page.goto(URL, { waitUntil: 'networkidle' })
  await setTheme(page, false, w.theme)
  await delay(300)
  await shot('01-landing-light.png')

  // ─── 2. Landing — dark theme, hero ──────────────────────────────
  await setTheme(page, true, w.theme)
  await delay(300)
  await shot('02-landing-dark.png')

  // ─── 3. Full landing — light, tall viewport to capture intro sections ──
  await page.setViewportSize(VIEWPORT_TALL)
  await setTheme(page, false, w.theme)
  await delay(300)
  await shot('03-landing-full.png', true)

  // Back to desktop size
  await page.setViewportSize(VIEWPORT_DESKTOP)

  // ─── 4. Tool layer + sample score (light) ───────────────────────
  await setTheme(page, false, w.theme)
  await page.evaluate((word) => {
    const btns = Array.from(document.querySelectorAll('button'))
    const sample = btns.find(b => b.textContent?.includes(word))
    sample?.click()
  }, w.sample)
  await delay(1500)
  await shot('04-tool-light.png')

  // ─── 5. Tool layer + sample score (dark) ────────────────────────
  await setTheme(page, true, w.theme)
  await delay(500)
  await shot('05-tool-dark.png')

  // ─── 5b. Playback mid-play — highlighted note + progress underway ──
  // Captured while actually playing: the sounding note carries
  // .jn-note-playing and the progress bar has advanced, which shows the
  // feature far better than an idle transport strip would.
  await setTheme(page, false, w.theme)
  await delay(300)
  {
    const playBtn = page.locator('button').filter({ hasText: /^▶$/ }).first()
    await playBtn.click()
    try {
      // Wait for playback to actually start (play() awaits the lazy Tone import)
      await page.waitForFunction(() => {
        const b = [...document.querySelectorAll('button')].find(x => ['▶', '❙❙'].includes(x.textContent))
        return b && b.textContent === '❙❙'
      }, null, { timeout: 15000 })
      // Let it run a couple of beats so the highlight and progress are visibly underway
      await delay(2500)
      const painted = await page.evaluate(() => !!document.querySelector('.jn-note-playing'))
      if (!painted) console.warn('  ! no .jn-note-playing found — capturing anyway')
      await shot('11-playback-light.png')
      // Stop so later shots start from a clean state
      await page.evaluate(() => {
        const stop = [...document.querySelectorAll('button')].find(b => b.textContent === '■' && !b.disabled)
        stop?.click()
      })
      await delay(300)
    } catch {
      console.warn('  ! playback did not start (audio blocked?) — skipping 11-playback-light.png')
    }
  }

  // ─── 6. Text editor with live preview + cursor sync ─────────────
  await setTheme(page, true, w.theme)
  await page.evaluate((word) => {
    // Open Route B by clicking the ≡ button in toolbar
    const btns = Array.from(document.querySelectorAll('button'))
    const editTextBtn = btns.find(b => b.title?.includes(word) || b.getAttribute('aria-label')?.includes(word))
    editTextBtn?.click()
  }, w.text)
  await delay(1000)
  await shot('06-text-editor-dark.png')

  // Close text editor for next shots
  await page.keyboard.press('Escape')
  await delay(300)

  // ─── 7. Text editor with format drawer open ─────────────────────
  await setTheme(page, false, w.theme)
  await delay(300)
  await page.evaluate((word) => {
    const btns = Array.from(document.querySelectorAll('button'))
    const editTextBtn = btns.find(b => b.title?.includes(word) || b.getAttribute('aria-label')?.includes(word))
    editTextBtn?.click()
  }, w.text)
  await delay(500)
  await page.evaluate((word) => {
    const btns = Array.from(document.querySelectorAll('button'))
    const formatBtn = btns.find(b => b.textContent?.includes(word))
    formatBtn?.click()
  }, w.format)
  await delay(500)
  await shot('07-text-editor-format-light.png')

  // Close
  await page.keyboard.press('Escape')
  await delay(300)

  // ─── 8. OCR Settings modal (BYOK) ───────────────────────────────
  await page.evaluate((word) => {
    const btns = Array.from(document.querySelectorAll('button'))
    const ocrToggle = btns.find(b => b.textContent?.includes(word))
    ocrToggle?.click()
  }, w.ocr)
  await delay(200)
  await page.evaluate((word) => {
    const btns = Array.from(document.querySelectorAll('button'))
    const settingsBtn = btns.find(b => b.textContent?.includes(word))
    settingsBtn?.click()
  }, w.model)
  await delay(500)
  await shot('08-ocr-settings-light.png')

  // Switch to gemini to show BYOK fields
  await page.evaluate(() => {
    const radios = Array.from(document.querySelectorAll('input[type="radio"][name="provider"]'))
    radios[2]?.click()  // gemini
  })
  await delay(300)
  await shot('09-ocr-settings-byok-light.png')

  await page.keyboard.press('Escape')
  await delay(300)

  // ─── 12. Full score, mid-play ───────────────────────────────────
  await page.goto(URL, { waitUntil: 'networkidle' })
  await setTheme(page, false, w.theme)
  await page.locator('button').filter({ hasText: w.start }).first().click()
  await page.locator('input[type=file]').first().setInputFiles('tests/full_score.xml')
  await page.getByText(w.full, { exact: true }).first().click()
  await page.waitForSelector('.jn-part-name')
  await page.locator('button').filter({ hasText: /^▶$/ }).first().click()
  await page.waitForSelector('.jn-note-playing', { timeout: 15000 })
  await delay(1500)
  await shot('12-full-score-light.png')

  // ─── 10. Mobile layout ──────────────────────────────────────────
  await page.setViewportSize(VIEWPORT_MOBILE)
  await page.goto(URL, { waitUntil: 'networkidle' })
  await setTheme(page, false, w.theme)
  await delay(500)
  await shot('10-mobile-landing.png')

  await context.close()
}

;(async () => {
  // Autoplay must be allowed so the playback shot can capture a real mid-play
  // state (Tone.start() otherwise refuses in headless and nothing highlights).
  const args = ['--autoplay-policy=no-user-gesture-required']
  // Playwright's own browser may not be installed: then the machine's Chrome
  const browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, channel: 'chrome' }))
  await Promise.all(Object.keys(WORDS).map((lang) => capture(browser, lang)))
  await browser.close()
  console.log('Done.')
})().catch((e) => { console.error(e); process.exit(1) })
