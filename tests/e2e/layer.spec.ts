import { test, expect, type Locator, type Page } from '@playwright/test'

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  return errors
}

/** WCAG contrast of an element's text, or of its inset ring, on the nearest background behind it (opaque colours only). Painted on a canvas because Tailwind colours compute to oklch(). */
function contrast(el: Locator, of: 'text' | 'ring' = 'text') {
  return el.evaluate((node, of) => {
    const ctx = document.createElement('canvas').getContext('2d')!
    const luminance = (color: string) => {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => {
        const c = v / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }) as [number, number, number]
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    // the ring is the element's edge: what it has to stand out from is the surface outside
    let behind: Element = of === 'ring' ? node.parentElement! : node
    while (behind !== document.body && getComputedStyle(behind).backgroundColor === 'rgba(0, 0, 0, 0)') behind = behind.parentElement!
    const bg = luminance(getComputedStyle(behind).backgroundColor)
    const style = getComputedStyle(node)
    const color = of === 'ring' ? style.boxShadow.match(/(\w+\([^)]*\)) 0px 0px 0px 1px inset/)?.[1] : style.color
    if (!color) return 0
    const fg = luminance(color)
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
  }, of)
}

test('layer renders: tokens, components, async patterns, head defaults, no JS errors', { tag: ['@smoke'] }, async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto('/')
  await expect(page.getByTestId('title')).toHaveText('nuxt-base playground')

  // Tailwind actually compiled the layer's classes (component lives in the layer, not the app)
  const btn = page.getByTestId('btn-primary')
  const bg = await btn.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(bg).not.toBe('rgba(0, 0, 0, 0)')
  // token utility (bg-accent) resolves to the same colour as the Btn primary (emerald-700)
  const swatch = await page.getByTestId('swatch-accent').evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(swatch).toBe(bg)
  // body background = --color-bg (zinc-950), not browser default white
  const body = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(body).not.toBe('rgba(0, 0, 0, 0)')
  expect(body).not.toBe('rgb(255, 255, 255)')

  // apps write small text in text-faint, so the token itself has to pass WCAG 1.4.3 (t5347)
  expect(await contrast(page.getByRole('heading', { name: 'Tokens' })), 'text-faint').toBeGreaterThanOrEqual(4.5)
  // error messages in apps are small text-danger on any of the three surfaces; bg-danger stays the dark fill (t5490)
  for (const text of ['on bg', 'on surface', 'on surface-2']) {
    expect(await contrast(page.getByTestId('danger-text').getByText(text, { exact: true })), `text-danger ${text}`).toBeGreaterThanOrEqual(4.5)
  }
  // three different surfaces, else a missing bg-surface would measure the page background three times
  const surfaces = await page.getByTestId('danger-text').locator('p').evaluateAll(els => els.map(el => getComputedStyle(el).backgroundColor))
  expect(new Set(surfaces).size).toBe(3)
  const dangerFill = await page.getByRole('button', { name: 'Danger', exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor)
  await expect(page.getByTestId('swatch-danger')).toHaveCSS('background-color', dangerFill)

  // head defaults (SPA → applied client-side by useSiteHead)
  await expect(page).toHaveTitle('nuxt-base playground')
  expect(await page.locator('html').getAttribute('class')).toContain('dark')
  expect(await page.locator('html').getAttribute('lang')).toBe('th')
  expect(await page.locator('meta[property="og:site_name"]').getAttribute('content')).toBe('nuxt-base playground')

  // toast via useToast
  await btn.click()
  await expect(page.getByText('primary clicked')).toBeVisible()

  // async patterns: loading skeleton has no empty text; error shows message + retry returns to data
  await page.getByRole('radio', { name: 'loading' }).click()
  await expect(page.getByTestId('async').getByRole('status')).toBeVisible()
  await expect(page.getByTestId('async')).not.toContainText('ยังไม่มี')
  await page.getByRole('radio', { name: 'error' }).click()
  await expect(page.getByTestId('async').getByRole('alert')).toContainText('API 503')
  await page.getByTestId('async').getByRole('button', { name: 'ลองใหม่' }).click()
  await expect(page.getByTestId('async')).toContainText('item 1')
  await page.getByRole('radio', { name: 'empty' }).click()
  await expect(page.getByTestId('async')).toContainText('ยังไม่มีรายการ')
  // WCAG 1.4.3: every line of the empty state is small text, >= 4.5:1; it sits straight on the page background here (t5109)
  for (const text of ['ยังไม่มีรายการ', 'เริ่มด้วยการเพิ่มรายการแรก', 'กด N เพื่อเพิ่มรายการ']) {
    expect(await contrast(page.getByTestId('async').getByText(text, { exact: true })), text).toBeGreaterThanOrEqual(4.5)
  }

  // t3729: the cards' skeleton is the real component with placeholder rows - nothing below moves when the data lands
  const cardsBox = page.getByTestId('skel-cards')
  await expect(cardsBox.locator('.nb-skeleton')).toHaveCount(1)
  await expect(cardsBox.getByRole('status')).toBeAttached()
  // page coordinates: the click below scrolls the toggle into view
  const docY = () => page.getByTestId('skel-after').evaluate(el => el.getBoundingClientRect().top + window.scrollY)
  const before = await docY()
  await cardsBox.screenshot({ path: 'test-results/skeleton-cards-loading.png' })
  await page.getByTestId('skel-toggle').click()
  await expect(cardsBox).toContainText('Roomfit')
  await expect(cardsBox.locator('.nb-skeleton')).toHaveCount(0)
  const after = await docY()
  await cardsBox.screenshot({ path: 'test-results/skeleton-cards-loaded.png' })
  expect(Math.abs(after - before), `moved ${after - before}px`).toBeLessThan(1)

  // auth hook disabled → ready + anonymous
  await expect(page.getByTestId('auth')).toHaveText('enabled=false ready=true user=anonymous')

  await page.screenshot({ path: 'test-results/playground-index.png', fullPage: true })
  expect(errors).toEqual([])
})

test('Tooltip escapes an overflow:hidden pane; a disabled Select is really disabled (t2546)', { tag: ['@smoke'] }, async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto('/')
  const pane = page.getByTestId('clip-pane')
  await expect(page.getByRole('tooltip')).toHaveCount(0) // nothing at rest
  await page.getByTestId('clip-action').hover()
  const tip = page.getByRole('tooltip')
  await expect(tip).toHaveText('Delete clip')
  await expect(tip).toBeVisible()
  const t = (await tip.boundingBox())!
  const p = (await pane.boundingBox())!
  // the bubble sits above the 40px pane, outside its clip box — before t2546 it was cut off there
  expect(t.y + t.height).toBeLessThanOrEqual(p.y)
  // nothing paints over it: the topmost element at its centre is the bubble (hit-testing skips
  // pointer-events:none, so lift that for the probe only)
  const top = await tip.evaluate((el, [x, y]) => {
    el.style.pointerEvents = 'auto'
    const hit = document.elementFromPoint(x!, y!)
    el.style.pointerEvents = ''
    return hit === el
  }, [t.x + t.width / 2, t.y + t.height / 2])
  expect(top).toBe(true)
  await page.mouse.move(0, 0)
  await expect(tip).toHaveCount(0)
  await expect(page.getByTestId('clip-select')).toBeDisabled()
  expect(errors).toEqual([])
})

test('Tooltip: a tap on a touch screen leaves no bubble, a mouse and the keyboard show it (t6938)', { tag: ['@smoke'] }, async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await page.goto('/')
  const button = page.getByTestId('clip-action')
  const tip = page.getByRole('tooltip')
  await button.tap()
  await page.waitForTimeout(200)
  await expect(tip).toHaveCount(0)
  await button.hover()
  await expect(tip).toHaveText('Delete clip')
  await page.mouse.move(0, 0)
  await button.evaluate((el) => (el as HTMLElement).blur())
  await page.keyboard.press('Shift')
  await button.focus()
  await expect(tip).toHaveText('Delete clip')
  await button.tap()
  await expect(tip).toHaveCount(0)
  await ctx.close()
})

test('Toggle: the edge of an off switch stands out from every surface (t6943)', { tag: ['@smoke'] }, async ({ page }) => {
  await page.goto('/')
  const toggle = page.getByRole('switch').first()
  if (await toggle.getAttribute('aria-checked') === 'true') await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  for (const surface of ['on bg', 'on surface', 'on surface-2']) {
    const place = await page.getByTestId('danger-text').getByText(surface, { exact: true }).elementHandle()
    await toggle.evaluate((el, place) => place!.append(el), place)
    // polled: the colour change is animated
    await expect.poll(() => contrast(toggle, 'ring'), surface).toBeGreaterThanOrEqual(3)
  }
})

test('Dropdown menu, HelpPopover panel and UiHint bubble escape an overflow:hidden pane; a disabled Slider is really disabled (t3424)', { tag: ['@smoke'] }, async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto('/')
  const p = (await page.getByTestId('clip-pane').boundingBox())!
  // a popup that escaped the 40px pane: mostly outside its box and topmost at its own centre
  async function escaped(loc: ReturnType<Page['locator']>) {
    await expect(loc).toBeVisible()
    const b = (await loc.boundingBox())!
    expect(b.y + b.height > p.y + p.height || b.y < p.y).toBe(true)
    const top = await loc.evaluate((el, [x, y]) => {
      const hit = document.elementFromPoint(x!, y!)
      return !!hit && el.contains(hit)
    }, [b.x + b.width / 2, b.y + b.height / 2])
    expect(top).toBe(true)
  }
  await page.getByRole('button', { name: 'Clip actions' }).click()
  await escaped(page.getByRole('menu'))
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  await page.getByTestId('clip-pane').getByRole('button', { name: 'How to read' }).click()
  await escaped(page.getByRole('dialog', { name: 'Legend' }))
  await page.mouse.click(1, 1)
  await expect(page.getByRole('dialog', { name: 'Legend' })).toHaveCount(0)

  await page.getByTestId('clip-pane').getByRole('button', { name: 'info' }).click()
  await escaped(page.getByRole('tooltip').filter({ hasText: 'Hint text outside the pane' }))
  await page.mouse.click(1, 1)
  await expect(page.getByRole('tooltip')).toHaveCount(0)

  await expect(page.getByTestId('clip-pane').getByRole('slider', { name: 'Gain' })).toBeDisabled()
  expect(errors).toEqual([])
})

test('dialogs: focus goes in, Tab stays in, Esc closes the newest only, focus comes back (t7001)', { tag: ['@smoke'] }, async ({ page }) => {
  await page.goto('/')
  const opener = page.getByRole('button', { name: 'Open drawer' })
  await opener.focus()
  await page.keyboard.press('Enter')
  const drawer = page.getByRole('dialog', { name: 'Edit' })
  await expect(drawer.getByRole('button', { name: 'Close' })).toBeFocused()
  const note = drawer.getByRole('textbox')
  await note.focus()

  // the Esc that makes the drawer ask must not answer the question as well
  await page.keyboard.press('Escape')
  const ask = page.getByRole('dialog', { name: 'Discard the note?' })
  const keep = ask.getByRole('button', { name: 'Keep' })
  const discard = ask.getByRole('button', { name: 'Discard' })
  await expect(keep).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(discard).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(keep).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(discard).toBeFocused()

  // Esc on the question leaves the drawer open, with the focus back where it was
  await page.keyboard.press('Escape')
  await expect(ask).toBeHidden()
  await expect(drawer).toBeVisible()
  await expect(note).toBeFocused()

  // both close at once: back to the button that opened the first
  await page.keyboard.press('Escape')
  await discard.click()
  await expect(drawer).toBeHidden()
  await expect(opener).toBeFocused()

  // nothing to focus inside: the dialog itself has it and Tab does not reach the page behind
  await page.getByRole('button', { name: 'Open modal' }).click()
  const plain = page.getByRole('dialog', { name: 'Demo' })
  await expect(plain).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(plain).toBeFocused()
})

test('Toast: the live region is there before any message; its action works, stays while focused and moves nothing (t7001)', { tag: ['@smoke'] }, async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  const region = page.locator('body > [role="status"][aria-live="polite"]')
  await expect(region).toHaveCount(1)
  await expect(region).toHaveText('')
  const move = page.getByRole('button', { name: 'Move card' })
  const before = await move.boundingBox()
  await move.click()
  await expect(region).toContainText('Moved to Closed')
  expect(await move.boundingBox()).toEqual(before)

  const undo = region.getByRole('button', { name: 'Undo' })
  await undo.focus()
  await page.clock.runFor(60_000)
  await expect(undo).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('card-place')).toHaveText('New')
  await expect(region).toHaveText('')
  await expect(move).toBeFocused()

  await move.click()
  await page.clock.runFor(7_000)
  await expect(undo).toBeVisible()
  await page.clock.runFor(2_000)
  await expect(region).toHaveText('')
})

test('error page from the layer renders for unknown routes', { tag: ['@smoke'] }, async ({ page }) => {
  const errors = watchErrors(page)
  await page.goto('/does-not-exist')
  await expect(page.getByRole('heading', { name: 'ไม่พบหน้านี้' })).toBeVisible()
  await expect(page.getByText('404')).toBeVisible()
  // large text: >= 3:1 (WCAG 1.4.3)
  expect(await contrast(page.getByText('404', { exact: true }))).toBeGreaterThanOrEqual(3)
  await page.getByRole('button', { name: 'กลับหน้าแรก' }).click()
  await expect(page.getByTestId('title')).toBeVisible()
  expect(errors.filter((e) => !e.includes('404') && !e.includes('NUXT_E1005'))).toEqual([])
})

test('default favicon ships with the layer (apps without public/favicon.svg get no 404)', { tag: ['@smoke'] }, async ({ request }) => {
  const res = await request.get('/favicon.svg')
  expect(res.status()).toBe(200)
  expect(await res.text()).toContain('<svg')
})

test('auth hook route answers 401 without proxy headers and a user with them', { tag: ['@smoke'] }, async ({ request }) => {
  const anon = await request.get('/api/_me')
  expect(anon.status()).toBe(401)
  const me = await request.get('/api/_me', { headers: { 'x-authentik-username': 'not', 'x-authentik-email': 'n@x', 'x-authentik-groups': 'admins|dev' } })
  expect(me.status()).toBe(200)
  expect(await me.json()).toEqual({ id: 'not', name: 'not', email: 'n@x', groups: ['admins', 'dev'] })
})

// gzip as well as br: browsers offer br only over https or on localhost, so a LAN http URL gets gzip
for (const encoding of ['br', 'gzip']) {
  test(`the shell's JS and CSS are served compressed with ${encoding} (t5159)`, { tag: ['@smoke'] }, async ({ request }) => {
    const get = (url: string, enc: string) => request.get(url, { headers: { 'accept-encoding': enc } })
    const shell = await (await get('/', 'identity')).text()
    const assets = [...new Set(shell.match(/\/_nuxt\/[\w.-]+\.(?:js|css)/g))]
    expect(assets.some((a) => a.endsWith('.js'))).toBe(true)
    let checked = 0
    for (const url of assets) {
      const raw = await get(url, 'identity')
      expect(raw.headers()['content-encoding'], url).toBeUndefined()
      const plain = await raw.body()
      if (plain.length < 1024) continue // nitro leaves tiny files alone
      const res = await get(url, encoding)
      expect(res.status(), url).toBe(200)
      expect(res.headers()['content-encoding'], url).toBe(encoding)
      expect(res.headers()['vary'], url).toContain('Accept-Encoding')
      expect(Number(res.headers()['content-length']), url).toBeLessThan(plain.length)
      expect((await res.body()).equals(plain), `${url}: same content once decompressed`).toBe(true)
      checked++
    }
    expect(checked).toBeGreaterThan(0)
  })
}
