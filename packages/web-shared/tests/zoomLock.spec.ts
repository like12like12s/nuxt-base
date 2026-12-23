// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installZoomLock, isZoomFree, pageZoomed, zoomedClass, type ZoomLockView } from '../src/zoomLock'

// the pinch-zoom lock (zoomLock). iOS ignores user-scalable=no, so the
// gesture events and the two-finger touchmove are cancelled by the page itself.
// The lock must cancel a pinch outside the viewer, never inside it, never while
// the page is zoomed (the only way out of a zoom is a pinch), and must not touch
// a one-finger scroll.

// jsdom has no TouchEvent/Touch — the lock reads only touches.length, so a
// cancelable Event with a `touches` property is a faithful stand-in
function touch(type: string, count: number, target: EventTarget = app): Event {
  const e = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(e, 'touches', { value: Array.from({ length: count }, () => ({})) })
  target.dispatchEvent(e)
  return e
}
function gesture(type: string, target: EventTarget = app): Event {
  const e = new Event(type, { bubbles: true, cancelable: true })
  target.dispatchEvent(e)
  return e
}
const cancelled = (e: Event) => e.defaultPrevented

/** window.visualViewport as the lock sees it; resized() is what the browser fires on a zoom */
class FakeView implements ZoomLockView {
  scale = 1
  listening = false
  removed: Array<() => void> = []
  listener: (() => void) | null = null
  addEventListener(_type: 'resize', fn: () => void): void { this.listening = true; this.listener = fn }
  removeEventListener(_type: 'resize', fn: () => void): void { this.removed.push(fn) }
  resized(): void { this.listener!() }
}

let app: HTMLElement
let free: HTMLElement
let freeImg: HTMLElement
let view: FakeView
/** every lock a test installed — afterEach removes them all, or one leaks into the next test */
let stops: Array<() => void> = []
let stop: () => void

function mount(v: ZoomLockView | null = view): () => void {
  const s = installZoomLock(document, v)
  stops.push(s)
  return s
}
const hasZoomedClass = () => document.documentElement.classList.contains(zoomedClass())
const btn = () => document.getElementById('btn')!

beforeEach(() => {
  document.body.innerHTML = '<div id="app"><button id="btn">b</button></div><div data-zoom-free><img id="free-img" /></div>'
  app = document.getElementById('app')!
  free = document.querySelector('[data-zoom-free]')!
  freeImg = document.getElementById('free-img')!
  view = new FakeView()
  stops = []
  stop = mount()
})
afterEach(() => { for (const s of stops) s() })

describe('pageZoomed', () => {
  it('1 and a hair above it is at rest; a real zoom is zoomed; no scale is not zoomed', () => {
    expect(pageZoomed(1)).toBe(false)
    expect(pageZoomed(1.005)).toBe(false)
    expect(pageZoomed(0.4)).toBe(false)
    expect(pageZoomed(1.02)).toBe(true)
    expect(pageZoomed(3)).toBe(true)
    expect(pageZoomed(undefined)).toBe(false)
    expect(pageZoomed(null)).toBe(false)
    expect(pageZoomed(Number.NaN)).toBe(false)
  })
})

describe('isZoomFree', () => {
  it('the zone itself, anything inside it, nothing else, nothing without a closest()', () => {
    expect(isZoomFree(free)).toBe(true)
    expect(isZoomFree(freeImg)).toBe(true)
    expect(isZoomFree(btn())).toBe(false)
    expect(isZoomFree(document.body)).toBe(false)
    expect(isZoomFree(document)).toBe(false)
    expect(isZoomFree(null)).toBe(false)
  })
})

describe('installZoomLock', () => {
  it('gesturestart / gesturechange are cancelled outside the zone', () => {
    expect(cancelled(gesture('gesturestart'))).toBe(true)
    expect(cancelled(gesture('gesturestart', btn()))).toBe(true)
    expect(cancelled(gesture('gesturechange', document.body))).toBe(true)
  })

  it('gesturestart / gesturechange inside the zone pass (the viewer still pinches)', () => {
    expect(cancelled(gesture('gesturestart', free))).toBe(false)
    expect(cancelled(gesture('gesturechange', freeImg))).toBe(false)
  })

  it('the gesture listeners are non-passive — a passive one cannot cancel', () => {
    const add = vi.spyOn(document, 'addEventListener')
    stop = mount()
    for (const type of ['gesturestart', 'gesturechange']) {
      const call = add.mock.calls.find((c) => c[0] === type)!
      expect(call[2], type).toMatchObject({ capture: true, passive: false })
    }
    add.mockRestore()
  })

  it('a one-finger scroll is never cancelled and never gets a touchmove listener', () => {
    const add = vi.spyOn(document, 'addEventListener')
    expect(cancelled(touch('touchstart', 1))).toBe(false)
    expect(cancelled(touch('touchmove', 1))).toBe(false)
    expect(cancelled(touch('touchend', 0))).toBe(false)
    expect(add.mock.calls.some((c) => c[0] === 'touchmove')).toBe(false)
    add.mockRestore()
  })

  it('two fingers: every touchmove is cancelled until the second finger lifts', () => {
    expect(cancelled(touch('touchstart', 1))).toBe(false)
    expect(cancelled(touch('touchstart', 2))).toBe(false) // the touchstart itself stays passive
    expect(cancelled(touch('touchmove', 2))).toBe(true)
    expect(cancelled(touch('touchmove', 3))).toBe(true)
    // one finger left → the lock stands down, the rest of the touch scrolls
    expect(cancelled(touch('touchend', 1))).toBe(false)
    expect(cancelled(touch('touchmove', 1))).toBe(false)
  })

  it('the second finger joining later arms it again; touchcancel stands down too', () => {
    touch('touchstart', 1)
    touch('touchstart', 2)
    touch('touchend', 1)
    touch('touchstart', 2)
    expect(cancelled(touch('touchmove', 2))).toBe(true)
    touch('touchcancel', 0)
    expect(cancelled(touch('touchmove', 1))).toBe(false)
  })

  it('two fingers inside the viewer are not cancelled', () => {
    touch('touchstart', 1, freeImg)
    touch('touchstart', 2, freeImg)
    expect(cancelled(touch('touchmove', 2, freeImg))).toBe(false)
  })

  it('touchstart / touchend / touchcancel are passive (they never block a scroll)', () => {
    const add = vi.spyOn(document, 'addEventListener')
    stop = mount()
    for (const type of ['touchstart', 'touchend', 'touchcancel']) {
      const call = add.mock.calls.find((c) => c[0] === type)!
      expect(call[2], type).toMatchObject({ passive: true })
    }
    add.mockRestore()
  })

  it('the armed touchmove listener is non-passive and gone once the touch ends', () => {
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    touch('touchstart', 2)
    const call = add.mock.calls.find((c) => c[0] === 'touchmove')!
    expect(call[2]).toMatchObject({ capture: true, passive: false })
    touch('touchend', 0)
    const gone = remove.mock.calls.filter((c) => c[0] === 'touchmove')
    expect(gone).toHaveLength(1)
    expect(gone[0]![1]).toBe(call[1]) // the same function, capture
    expect(gone[0]![2]).toBe(true)
    add.mockRestore()
    remove.mockRestore()
  })

  it('a touchmove with no fingers left stands down (no end event came)', () => {
    touch('touchstart', 2)
    expect(cancelled(touch('touchmove', 0))).toBe(false)
    const remove = vi.spyOn(document, 'removeEventListener')
    touch('touchend', 0)
    expect(remove.mock.calls.some((c) => c[0] === 'touchmove')).toBe(false)
    remove.mockRestore()
  })
})

describe('a zoomed page lifts the lock', () => {
  it('scale > 1 sets html.app-zoomed and lets a pinch through; back at 1 it locks again', () => {
    expect(hasZoomedClass()).toBe(false)
    expect(cancelled(gesture('gesturestart'))).toBe(true)

    view.scale = 2.5
    view.resized()
    expect(hasZoomedClass()).toBe(true)
    expect(cancelled(gesture('gesturestart'))).toBe(false)
    expect(cancelled(gesture('gesturechange'))).toBe(false)
    touch('touchstart', 2)
    expect(cancelled(touch('touchmove', 2))).toBe(false)

    view.scale = 1.004 // iOS may land a hair above 1 while settling: that is at rest
    view.resized()
    expect(hasZoomedClass()).toBe(false)
    expect(cancelled(gesture('gesturestart'))).toBe(true)
    touch('touchend', 0)
    touch('touchstart', 2)
    expect(cancelled(touch('touchmove', 2))).toBe(true)
  })

  it('installed on a page that is already zoomed: lifted from the start', () => {
    stop()
    view.scale = 1.8
    stop = mount()
    expect(hasZoomedClass()).toBe(true)
    expect(cancelled(gesture('gesturestart'))).toBe(false)
  })

  it('listens to visualViewport resize', () => {
    expect(view.listening).toBe(true)
  })

  it('without a visualViewport nothing is ever zoomed and nothing throws', () => {
    const noView = mount(null)
    expect(cancelled(gesture('gesturestart', document.body))).toBe(true)
    expect(hasZoomedClass()).toBe(false)
    noView()
  })
})

describe('stop', () => {
  it('removes every listener, the class and the armed touchmove', () => {
    touch('touchstart', 2)
    view.scale = 2
    view.resized()
    stop()
    expect(view.removed).toHaveLength(1)
    expect(hasZoomedClass()).toBe(false)
    expect(cancelled(gesture('gesturestart'))).toBe(false)
    expect(cancelled(touch('touchmove', 2))).toBe(false)
    // and a fresh install over the same document, back at scale 1, locks again
    view.scale = 1
    stop = mount()
    expect(cancelled(gesture('gesturestart'))).toBe(true)
  })
})
