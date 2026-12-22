// @vitest-environment happy-dom
// Every name the package publishes follows the `prefix` option — an app that already has CSS and listeners for its own
// names moves over without touching them, and nothing leaks out under the default prefix.
import { afterEach, describe, expect, it } from 'vitest'
import { foldKeyboard, installKeyboardInset, resetKeyboardMemory } from '../src/keyboardInset'
import { startLiveSafeArea } from '../src/safeArea'
import { installZoomLock } from '../src/zoomLock'

const html = document.documentElement
const names = () => `${html.getAttribute('style') ?? ''} ${html.className}`

afterEach(() => {
  html.removeAttribute('style')
  html.className = ''
  document.body.innerHTML = ''
  localStorage.clear()
  resetKeyboardMemory()
})

describe('prefix', () => {
  it('keyboardInset: variables, classes, events and the storage key', () => {
    const vv = Object.assign(new EventTarget(), { height: 938, offsetTop: 0, scale: 1 })
    const events: string[] = []
    const win = Object.assign(new EventTarget(), {
      innerWidth: 1408, innerHeight: 938, scrollY: 0, visualViewport: vv, document,
      requestAnimationFrame: (cb: FrameRequestCallback) => { cb(0); return 0 },
      cancelAnimationFrame: () => {},
    })
    for (const p of ['zz', 'app']) for (const e of ['kb', 'kb-fallback', 'kb-fold']) win.addEventListener(`${p}-${e}`, () => events.push(`${p}-${e}`))
    document.body.innerHTML = '<textarea></textarea>'
    const off = installKeyboardInset(win as unknown as Window, { prefix: 'zz' })
    document.querySelector('textarea')!.focus()
    const read = (h: number) => { vv.height = h; vv.dispatchEvent(new Event('resize')) }
    read(541) // a real keyboard
    expect(names()).toContain('--zz-kb: 397px')
    expect(names()).toContain('--zz-vv-h: 541px')
    expect(names()).toContain('zz-kb-open')
    read(938)
    expect(Object.keys(localStorage)).toEqual(['zz-kb-mem'])
    read(-32) // an unusable reading: guessed
    expect(names()).toContain('zz-kb-guess')
    foldKeyboard(win as unknown as Window, { prefix: 'zz' })
    read(-32)
    off()
    expect(new Set(events)).toEqual(new Set(['zz-kb', 'zz-kb-fold', 'zz-kb-fallback']))
    expect(names()).not.toMatch(/app-/)
  })

  it('safeArea: no inset at all marks the top as zero under the prefix', () => {
    startLiveSafeArea({ prefix: 'zz' })
    expect([...html.classList]).toEqual(['zz-safe-top-0'])
  })

  it('zoomLock: the zoomed class', () => {
    const view = { scale: 2, addEventListener() {}, removeEventListener() {} }
    const off = installZoomLock(document, view, { prefix: 'zz' })
    expect([...html.classList]).toEqual(['zz-zoomed'])
    off()
    expect([...html.classList]).toEqual([])
  })
})
