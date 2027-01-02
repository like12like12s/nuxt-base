import { expect, test, type Page } from '@playwright/test'

// Ways in and out of a dialog, and how long a toast with a button stays (t7001). The main path is in layer.spec.ts.
const toastBox = (page: Page) => page.locator('body > [role="status"][aria-live="polite"]')
const question = (page: Page) => page.getByRole('dialog', { name: 'Delete it?' })
const keep = (page: Page) => question(page).getByRole('button', { name: 'Keep' })

test('the Enter that opens a question does not answer it', async ({ page }) => {
  await page.goto('/dialogs')
  const command = page.getByRole('textbox', { name: 'Command' })
  await command.press('Enter')
  await expect(keep(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(question(page)).toBeHidden()
  await expect(command).toBeFocused()
})

test('focus returns to an icon button without its tooltip after a mouse, with it after the keyboard', async ({ page }) => {
  await page.goto('/dialogs')
  const button = page.getByRole('button', { name: 'Delete row' })
  await button.click()
  await keep(page).click()
  await page.mouse.move(0, 0)
  await expect(button).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(keep(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveText('Delete row')
})

test('opened from a menu item: focus returns to the menu button; from a dialog that is gone: to what opened that one', async ({ page }) => {
  await page.goto('/dialogs')
  const menu = page.getByRole('button', { name: 'Row menu' })
  await menu.click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(keep(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()

  await page.getByRole('button', { name: 'Two steps' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  const done = page.getByRole('button', { name: 'Done' })
  await expect(done).toBeFocused()
  await done.click()
  await expect(page.getByRole('button', { name: 'Two steps' })).toBeFocused()
})

test('a question over a dialog whose opener is deleted by the answer: focus stays in the dialog below', async ({ page }) => {
  await page.goto('/dialogs')
  await page.getByRole('button', { name: 'Show rows' }).click()
  await page.getByRole('button', { name: 'Delete the row' }).click()
  await page.getByRole('button', { name: 'Yes' }).click()
  await expect(page.getByRole('button', { name: 'Close rows' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Show rows' })).toBeFocused()
})

test('a player in a dialog is a Tab stop, and Tab comes back from it', async ({ page }) => {
  await page.goto('/dialogs')
  await page.getByRole('button', { name: 'Compare takes' }).click()
  const dialog = page.getByRole('dialog', { name: 'Takes' })
  const search = dialog.getByRole('button', { name: 'Search' })
  await expect(search).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByTestId('take')).toBeFocused()
  // the player has a few stops of its own; the page behind is never one
  for (let i = 0; i < 8 && !(await search.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab')
    await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  }
  await expect(search).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.getByTestId('take')).toBeFocused()
})

test('a search opened above a dialog keeps its own Tab', async ({ page }) => {
  await page.goto('/dialogs')
  await page.getByRole('button', { name: 'Compare takes' }).click()
  await page.getByRole('dialog', { name: 'Takes' }).getByRole('button', { name: 'Search' }).focus()
  await page.keyboard.press('Enter')
  const box = page.getByPlaceholder('Search...')
  await box.fill('ab')
  await box.press('Tab')
  await expect(box).toBeFocused()
  await expect(box).not.toHaveValue('ab')
})

test('a toast with a button: held while pointed at or focused, never for good', async ({ page }) => {
  await page.clock.install()
  await page.goto('/dialogs')
  const box = toastBox(page)
  const undo = box.getByRole('button', { name: 'Undo' })
  const act = page.getByRole('button', { name: 'Action toast' })

  // a plain toast runs out under the mouse; the next one must not think the mouse is still on it
  await page.getByRole('button', { name: 'Plain toast' }).click()
  await box.getByText('Plain').hover()
  await page.clock.runFor(1500)
  await expect(box).toHaveText('')
  await page.mouse.move(0, 0)
  await act.focus()
  await page.keyboard.press('Enter')
  await undo.focus()
  await act.focus()
  await page.clock.runFor(9000)
  await expect(box).toHaveText('')

  // replaced in place while the button has the focus: the new one is held too
  await act.click()
  await undo.focus()
  await act.evaluate((el) => (el as HTMLElement).click())
  await expect(box).toContainText('Moved 3')
  await page.clock.runFor(60_000)
  await expect(undo).toBeFocused()

  // a double click on Undo runs it once and throws nothing
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await undo.dblclick()
  await expect(box).toHaveText('')
  expect(errors).toEqual([])
  await act.click()
  await undo.focus()

  // replaced by one without a button: the focus goes back, and nothing is held afterwards
  await page.getByRole('button', { name: 'Plain toast' }).evaluate((el) => (el as HTMLElement).click())
  await expect(act).toBeFocused()
  await act.click()
  await undo.hover()
  await page.clock.runFor(60_000)
  await expect(undo).toBeVisible()
  await page.mouse.move(0, 0)
  await page.clock.runFor(9000)
  await expect(box).toHaveText('')
})
