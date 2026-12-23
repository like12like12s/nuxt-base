import { expect, test } from '@playwright/test'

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
