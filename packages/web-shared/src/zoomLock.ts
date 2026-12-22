// No pinch zoom in the app, except inside [data-zoom-free] (an image viewer). iOS ignores user-scalable=no /
// maximum-scale, so the lock is three layers that fail independently (this file owns 2 and 3, the app's CSS owns 1):
//   1. CSS: touch-action: pan-x pan-y outside [data-zoom-free] — the browser never
//      starts a pinch (nor a double-tap zoom);
//   2. gesturestart / gesturechange (Safari's own events): cancelled before the page zooms;
//   3. a touchmove with two or more fingers: cancelled (for an iOS that honours neither of
//      the above). Its listener exists only while such a touch is on screen — a permanent
//      non-passive touchmove listener on the document makes every scroll wait for the
//      main thread.
// The lock holds at page scale 1 only. A page that IS zoomed must always let the user pinch back out: <html> carries
// `<prefix>-zoomed`, which lifts all three layers until the scale is 1 again (the CSS must honour it too). Without it,
// closing the viewer while zoomed in would leave a page nobody can un-zoom.
import { DEFAULT_PREFIX, type PrefixOptions } from './names.js'

/** an element (and its subtree) where the page may still be pinched */
export const ZOOM_FREE_SELECTOR = '[data-zoom-free]'
/** the class <html> carries while the page is zoomed */
export const zoomedClass = (prefix: string = DEFAULT_PREFIX): string => `${prefix}-zoomed`
/** iOS reports exactly 1 at rest; a scale above this is a zoomed page */
export const ZOOM_EPS = 0.01

/** pure: is the page zoomed at this visual-viewport scale? (no scale = no zoom) */
export function pageZoomed(scale: number | null | undefined): boolean {
  return typeof scale === 'number' && scale > 1 + ZOOM_EPS
}

/** pure: does this event's target sit inside the one zoom-free zone? */
export function isZoomFree(target: EventTarget | null | undefined): boolean {
  return Boolean((target as Element | null | undefined)?.closest?.(ZOOM_FREE_SELECTOR))
}

type WithTouches = { touches?: ArrayLike<unknown> }
function fingers(e: object): number {
  return (e as WithTouches).touches?.length ?? 0
}

/** what the lock needs from window.visualViewport (a fake is enough in tests) */
export interface ZoomLockView {
  scale: number
  addEventListener(type: 'resize', fn: () => void): void
  removeEventListener(type: 'resize', fn: () => void): void
}

/**
 * Install the lock on `doc`. Returns the function that removes it.
 * `view` defaults to the window's visualViewport; without one the page is never
 * "zoomed" and the lock never lifts (desktop browsers: nothing can pinch there).
 */
export function installZoomLock(doc: Document = document, view: ZoomLockView | null = doc.defaultView?.visualViewport ?? null, { prefix = DEFAULT_PREFIX }: PrefixOptions = {}): () => void {
  const zoomedName = zoomedClass(prefix)
  const root = doc.documentElement
  let zoomed: boolean | null = null
  const syncZoom = (): void => {
    const z = pageZoomed(view?.scale)
    if (z === zoomed) return
    zoomed = z
    root.classList.toggle(zoomedName, z)
  }
  syncZoom()

  const cancel = (e: Event): void => {
    if (!zoomed && !isZoomFree(e.target)) e.preventDefault()
  }
  const onTouchMove = (e: Event): void => {
    // the touch ended without an end event reaching the document: stand down
    if (fingers(e) === 0) { disarm(); return }
    if (fingers(e) > 1) cancel(e)
  }
  let armed = false // a touch with two or more fingers is on screen
  const disarm = (): void => {
    if (!armed) return
    armed = false
    doc.removeEventListener('touchmove', onTouchMove, true)
  }
  const onTouchStart = (e: Event): void => {
    if (armed || fingers(e) < 2) return
    armed = true
    doc.addEventListener('touchmove', onTouchMove, { capture: true, passive: false })
  }
  const onTouchEnd = (e: Event): void => {
    if (fingers(e) < 2) disarm()
  }

  // capture: the lock decides before any component sees the gesture
  doc.addEventListener('gesturestart', cancel, { capture: true, passive: false })
  doc.addEventListener('gesturechange', cancel, { capture: true, passive: false })
  doc.addEventListener('touchstart', onTouchStart, { capture: true, passive: true })
  doc.addEventListener('touchend', onTouchEnd, { capture: true, passive: true })
  doc.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true })
  view?.addEventListener('resize', syncZoom)

  return () => {
    disarm()
    doc.removeEventListener('gesturestart', cancel, true)
    doc.removeEventListener('gesturechange', cancel, true)
    doc.removeEventListener('touchstart', onTouchStart, true)
    doc.removeEventListener('touchend', onTouchEnd, true)
    doc.removeEventListener('touchcancel', onTouchEnd, true)
    view?.removeEventListener('resize', syncZoom)
    zoomed = null
    root.classList.remove(zoomedName)
  }
}
