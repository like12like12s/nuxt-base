import { expect, test } from '@playwright/test'
import { settledLayoutLint } from '../../kit/runtime/testing/layout-lint'
import { expectNoLayoutShift } from '../../kit/runtime/testing/layout-shift'
import { settledSweep } from '../../kit/runtime/testing/layout-sweep'

// packages/web-shared reaches a BUILT Nuxt app through the layer's auto-imports (unit rules: packages/web-shared/tests).
test('shared composer: grows with its text, Enter sends, the draft survives a reload', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/composer')
  await expect(page.getByTestId('composer-device'), 'imported by the package name').toHaveText(/\w/)
  const box = page.getByTestId('composer-box')
  const height = () => box.evaluate((el) => (el as HTMLElement).offsetHeight)
  const one = await height()
  await box.fill('one\ntwo\nthree')
  await expect.poll(height).toBe(one + 2 * 24)
  await box.fill(Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n'))
  await expect.poll(height, 'stops at its CSS max-height').toBe(128)

  await box.fill('half a sentence')
  await page.reload()
  await expect(box).toHaveValue('half a sentence')
  await box.press('Shift+Enter')
  await expect(page.getByTestId('composer-sent')).toBeEmpty()
  await box.press('Enter')
  await expect(page.getByTestId('composer-sent')).toContainText('half a sentence')
  await expect(box).toHaveValue('')
  await page.reload()
  await expect(box, 'a sent text leaves no draft').toHaveValue('')
  expect(errors).toEqual([])
})

test('shared composer: a pasted picture attaches, copied spreadsheet cells do not', async ({ page }) => {
  await page.goto('/composer')
  const paste = (text: string) => page.getByTestId('composer-box').evaluate((el, plain) => {
    const dt = new DataTransfer()
    if (plain) dt.setData('text/plain', plain)
    dt.items.add(new File([new Uint8Array([1])], 'shot.png', { type: 'image/png' }))
    const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
    el.dispatchEvent(e)
    return e.defaultPrevented
  }, text)
  expect(await paste('a\tb'), 'cells: the browser pastes the text').toBe(false)
  await expect(page.getByTestId('composer-files')).toBeEmpty()
  expect(await paste('')).toBe(true)
  await expect(page.getByTestId('composer-files')).toHaveText('shot.png')
})

test('live channel: real EventSource, a refused stream comes back, a hidden page lets go', async ({ page }) => {
  let refuse = false
  let tries = 0
  await page.route('**/live-stream', (route) => {
    tries++
    return refuse
      ? route.fulfill({ status: 502, body: 'restarting' })
      : route.fulfill({ status: 200, contentType: 'text/event-stream', body: `retry: 100000\nevent: change\ndata: c${tries}\n\n` })
  })
  await page.goto('/live')
  await expect(page.getByTestId('live-log')).toHaveText('first c1')
  // the body ended: the browser would retry by itself in 100 s. Back online starts over at once
  refuse = true
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.getByTestId('live-state')).toHaveText('down')
  refuse = false
  await expect(page.getByTestId('live-log'), 'EventSource gave up on the 502; the channel did not').toHaveText('first c1 again c3')

  const hide = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  await hide(true)
  await expect(page.getByTestId('live-state')).toHaveText('paused')
  await hide(false)
  await expect(page.getByTestId('live-log')).toHaveText('first c1 again c3 again c4')
})

test('copy button works without a secure context (no clipboard API)', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.goto('/live')
  await page.evaluate(() => document.addEventListener('copy', () => { document.title = `copied:${(document.activeElement as HTMLTextAreaElement).value}` }))
  await page.getByTestId('copy').click()
  await expect(page.getByTestId('copy')).toHaveText('Copied')
  await expect(page).toHaveTitle('copied:copied text')
  await expect(page.getByTestId('copy')).toBeFocused()

  // behind a modal dialog the page is inert: the text must still reach the clipboard
  await page.evaluate(() => window.addEventListener('copy', (e) => { document.title = `event:${e.clipboardData?.getData('text/plain')}:${document.activeElement?.tagName}` }))
  await page.getByTestId('open-dialog').click()
  await page.getByTestId('dialog-copy').click()
  await expect(page.getByTestId('dialog-copy')).toHaveText('Copied')
  await expect(page).toHaveTitle('event:from the dialog:TEXTAREA')
})

test('Markdown.vue: shared rules, the layer\'s look, no script address', async ({ page }) => {
  await page.goto('/live')
  const md = page.getByTestId('md')
  expect(await md.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(['https://example.com/x'])
  expect(await md.locator('input').evaluateAll((bs) => bs.map((b) => (b as HTMLInputElement).checked))).toEqual([false, true])
  await expect(md.locator('th').first(), 'the class is in the built CSS').toHaveCSS('border-top-width', '1px')
})

test('layout helpers: a floating notice passes, a pushing one is named; lint and sweep measure the page', async ({ page }) => {
  await page.goto('/live')
  await page.addStyleTag({ content: '[data-test=notice].-order-1 { order: -1 }' })
  const opts = { anchors: { copy: '[data-test=copy]' } }
  await expectNoLayoutShift(page, () => page.getByTestId('notice-float').click(), opts)
  await expect(expectNoLayoutShift(page, () => page.getByTestId('notice-push').click(), opts)).rejects.toThrow(/copy\.y moved/)
  await expect(expectNoLayoutShift(page, async () => {}, { ...opts, minAnchors: 9 })).rejects.toThrow('9 needed')
  const typo = { anchors: { ...opts.anchors, form: '#no-such' } }
  await expect(expectNoLayoutShift(page, async () => {}, typo)).rejects.toThrow('not on screen: form')
  await expectNoLayoutShift(page, async () => {}, { ...typo, optional: ['form'] })

  // scrolling to a trigger below the fold is no shift
  await page.evaluate(() => { document.querySelector('main')!.style.paddingBottom = '3000px' })
  await expectNoLayoutShift(page, () => page.evaluate(() => window.scrollTo(0, 500)), opts)
  await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('main')!.style.paddingBottom = '' })

  const lint = await settledLayoutLint(page, 6_000, 'data-test')
  expect(lint.violations).toEqual([])
  expect(lint.coverage.rows).toBeGreaterThan(0)
  const sweep = await settledSweep(page, { coarse: false, testId: 'data-test' })
  expect(sweep.hits).toEqual([])
  expect(sweep.coverage.controls).toBeGreaterThanOrEqual(3)

  await page.evaluate(() => {
    const b = document.querySelector<HTMLElement>('[data-test=copy]')!
    b.style.cssText = 'height:60px;padding-left:3px;width:20px;overflow:hidden'
  })
  expect(new Set((await settledLayoutLint(page, 6_000, 'data-test')).violations.map((v) => v.rule))).toEqual(new Set(['row-height', 'pad-asym', 'pad-scale', 'overflow']))
  expect((await settledSweep(page, { coarse: true, testId: 'data-test' })).hits.map((h) => h.rule)).toEqual(expect.arrayContaining(['clip', 'touch']))
})
