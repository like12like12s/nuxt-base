// On-screen keyboard for a full-height web app. WebKit ignores interactive-widget=resizes-content and never shrinks
// the layout viewport (or dvh) for the keyboard, so a bottom composer sits UNDER it. The visual viewport does shrink:
// this tracks it and publishes what the app's CSS needs on <html> (`<p>` = the `prefix` option, default 'app'):
//
//   --<p>-kb       the covered height in px (0px when closed)
//   --<p>-vv-top / --<p>-vv-h   the visible box, set only while open
//   .<p>-kb-open   a keyboard is up       .<p>-kb-guess   ...and its height is a guess (show a fold button)
//   window event `<p>-kb` (detail = covered px): a list pinned to its end re-sticks after the shrink
//
// While the keyboard is open the app shell is pinned to the visual viewport (position: fixed at vv-top, height vv-h):
// iOS also PANS the visual viewport to reveal the caret, which would push the header out of view (README has the CSS).
//
// What the readings really look like on iOS / iPadOS, and what is done about each:
//  - a gap under KB_MIN_PX is NOT a keyboard: a floating / split keyboard leaves ~0, a hardware keyboard only shows the
//    shortcut bar. Nothing moves then.
//  - some third-party keyboards make iOS report a keyboard as tall as the screen (vv.height = -32 on a 938px layout).
//    That says "a keyboard is up", not how tall: while a text field has focus the inset falls back to the last real
//    readings at this viewport size (localStorage), else KB_EST_FRACTION of the layout height.
//  - that bogus reading can stay after the keyboard is gone, and the hide-keyboard key keeps the caret in the field (no
//    focusout). While the inset is a guess these end it as well: a key only a hardware keyboard sends (held while focus
//    moves between fields; a fresh focus or a usable reading guesses again), and a one-finger tap outside the field
//    and outside any control (KEEP_FOCUS, or [data-keep-kb]), which blurs the field like a native app.
//  - a usable reading with a ~0 layout gap can still be a keyboard: iOS shrank innerHeight and scrolled the document
//    instead (shrunkLayout below).
// Each guessed episode ends with a `<p>-kb-fallback` window event (how long, what ended it, which signals fired) for
// the app's telemetry.
import { DEFAULT_PREFIX, type PrefixOptions } from './names.js'

export const KB_MIN_PX = 100
/** a covered share above this is no real keyboard (iPhone landscape tops out ~0.65) */
export const KB_MAX_FRACTION = 0.8
/** fallback height share for an unusable reading: real iPad readings were 0.42-0.52. Guess LOW: a too-tall guess
 *  leaves an empty band under the composer; the fold button covers the rest */
export const KB_EST_FRACTION = 0.42

/** where the published inset came from: the visual viewport, a remembered
 *  reading, the fraction estimate, or no keyboard */
export type KbSource = 'vv' | 'mem' | 'est' | 'none'

export interface KbReading { kb: number; top: number; h: number; src: KbSource }

export interface KbInput {
  innerHeight: number
  vvHeight: number
  vvOffsetTop: number
  scale?: number
  /** a text field has focus (the keyboard can be up) */
  editing?: boolean
  /** the tallest layout viewport seen at this width — iOS sometimes shrinks innerHeight itself */
  baseHeight?: number
  /** the last usable covered height at this viewport size */
  remembered?: number | null
  /** an unusable reading must not be guessed into an inset (a hardware keyboard is in use) */
  noFallback?: boolean
  /** window.scrollY — iOS may scroll the document instead of panning the visual viewport */
  scrollY?: number
  /** this opening's iOS document scroll / pan was undone by the installer (scrollTo 0) */
  panUndone?: boolean
}

/** pure: is this visual viewport reading something a keyboard can produce? */
export function plausibleReading(innerHeight: number, vvHeight: number, vvOffsetTop: number): boolean {
  if (!Number.isFinite(vvHeight) || !Number.isFinite(vvOffsetTop) || vvHeight <= 0) return false
  return innerHeight - vvHeight - vvOffsetTop <= innerHeight * KB_MAX_FRACTION
}

/** pure: the covered height for a usable viewport reading (exported for unit tests) */
export function keyboardInset(innerHeight: number, vvHeight: number, vvOffsetTop: number, scale = 1): number {
  // pinch zoom shrinks the visual viewport too — a zoomed page is not a keyboard
  if (scale > 1.01) return 0
  if (!plausibleReading(innerHeight, vvHeight, vvOffsetTop)) return 0
  const gap = Math.round(innerHeight - vvHeight - vvOffsetTop)
  return gap >= KB_MIN_PX ? gap : 0
}

const NONE: KbReading = { kb: 0, top: 0, h: 0, src: 'none' }

/** pure: what to publish for one reading — the inset plus the box the shell is pinned to */
export function readKeyboard(r: KbInput): KbReading {
  const scale = r.scale ?? 1
  if (scale > 1.01) return NONE
  if (plausibleReading(r.innerHeight, r.vvHeight, r.vvOffsetTop)) {
    const kb = keyboardInset(r.innerHeight, r.vvHeight, r.vvOffsetTop, scale)
    if (kb > 0) return { kb, top: Math.max(0, Math.round(r.vvOffsetTop)), h: Math.round(r.vvHeight), src: 'vv' }
    return shrunkLayout(r)
  }
  if (!r.editing || r.noFallback) return NONE
  const base = Math.max(r.baseHeight ?? 0, r.innerHeight)
  const mem = r.remembered && r.remembered >= KB_MIN_PX ? r.remembered : null
  const est = mem ?? Math.round(base * KB_EST_FRACTION)
  // the part iOS already took off the layout viewport is not covered any more
  const kb = Math.min(est - (base - r.innerHeight), Math.round(r.innerHeight * KB_MAX_FRACTION))
  if (kb < KB_MIN_PX) return NONE
  return { kb, top: 0, h: r.innerHeight - kb, src: mem ? 'mem' : 'est' }
}

/** iOS took the keyboard off the LAYOUT viewport (innerHeight shrank) and scrolled the document to the caret
 *  instead of panning the visual viewport — seen on an iPad at the first opening after a boot: innerHeight 591,
 *  vv 541@+348, scrollY 348 on a 938 layout. The layout gap reads ~0, so without this nothing would be pinned. The keyboard is the full layout height less the
 *  visual one (938 - 541 = 397, the same keyboard read 398 a few seconds later); the visible box
 *  starts where the document scroll left it. Only while a field has focus and the document
 *  scrolled — a shorter innerHeight alone (URL bar, a resize) is no keyboard. */
function shrunkLayout(r: KbInput): KbReading {
  const base = r.baseHeight ?? 0
  if (!r.editing || base - r.innerHeight < KB_MIN_PX) return NONE
  // the document must have scrolled to the caret too: a plain shorter window (Android
  // resizes-content, a desktop window or DevTools, a URL bar) is no iOS keyboard
  if (!(r.panUndone || (r.vvOffsetTop > 0 && (r.scrollY ?? 0) > 0))) return NONE
  const kb = Math.round(base - r.vvHeight)
  if (kb < KB_MIN_PX || kb > base * KB_MAX_FRACTION) return NONE
  const h = Math.round(r.vvHeight)
  const top = Math.min(Math.max(0, Math.round(r.vvOffsetTop - (r.scrollY ?? 0))), Math.max(0, Math.round(r.innerHeight) - h))
  return { kb, top, h, src: 'vv' }
}

/** a focused element that brings up the on-screen keyboard */
export function isEditable(el: Element | null): boolean {
  if (!el) return false
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled
  if (el instanceof HTMLInputElement) {
    const nonText = ['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']
    return !nonText.includes(el.type) && !el.readOnly && !el.disabled
  }
  return el instanceof HTMLElement && el.isContentEditable
}

const HW_ONLY_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'Home', 'End', 'PageUp', 'PageDown',
  'Meta', 'Control', 'Alt', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
])

/** pure: a key no iPad on-screen keyboard sends, so a hardware keyboard is attached.
 *  Tab and Shift are left out: the large iPad on-screen layouts have both. */
export function isHardwareKey(e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>): boolean {
  return e.metaKey || e.ctrlKey || e.altKey || HW_ONLY_KEYS.has(e.key)
}

/** a tap here must not dismiss the keyboard: fields, controls, and the composer form around them */
// tabindex=-1 marks a programmatic-focus container (a whole menu, a scroller), not a control
export const KEEP_FOCUS = [
  'input', 'textarea', 'select', 'button', 'a', 'label', 'summary', 'form', '[tabindex]:not([tabindex="-1"])', '[aria-haspopup]', '[data-keep-kb]',
  '[role="button"]', '[role="link"]', '[role="option"]', '[role="menuitem"]', '[role="tab"]', '[role="switch"]', '[role="checkbox"]',
  '[contenteditable]:not([contenteditable="false"])',
].join(', ')
/** a pointer that moved more than this (px) or stayed down longer (ms) scrolled or pressed — not a tap */
const TAP_SLOP_PX = 10
const TAP_MAX_MS = 600

/** 'hidden' = the page went to the background (or the installer was removed) with the guess still up */
export type KbFallbackEnd = 'blur' | 'tap' | 'hwkey' | 'vv' | 'hidden' | 'fold' | 'other'

/** detail of the `<prefix>-kb-fallback` window event: one fallback episode, from its first frame to its last */
export interface KbFallbackEpisode {
  ms: number
  src: 'mem' | 'est'
  kb: number
  end: KbFallbackEnd
  /** visualViewport resize/scroll and window resize events during the episode */
  vv_ev: number
  win_ev: number
  /** keydowns during the episode, and whether the first carried a `code` (hardware keys do; never the key itself) */
  keys: number
  k1_code: boolean | null
}

type Memory = Record<string, number | number[]>
/** the remembered heights per storage key (`<prefix>-kb-mem`) */
const memCache = new Map<string, Memory>()

function memAll(store: string): Memory {
  const hit = memCache.get(store)
  if (hit) return hit
  let all: Memory | null = null
  try { all = JSON.parse(localStorage.getItem(store) ?? '{}') as Memory } catch { /* unreadable: start empty */ }
  if (!all || typeof all !== 'object') all = {}
  memCache.set(store, all)
  return all
}

/** a stored entry: the last MEM_KEEP whole keyboards (an older build stored one number) */
function memList(v: unknown): number[] {
  const list = Array.isArray(v) ? v : [v]
  return list.filter((n): n is number => typeof n === 'number' && n >= KB_MIN_PX)
}

function memRead(store: string, key: string): number | null {
  const list = memList(memAll(store)[key])
  return list.length ? Math.min(...list) : null
}

// Guess low: the guess is the SMALLEST of the last MEM_KEEP whole keyboards at this size — one
// iPad's keyboards read 398 and 484 (a taller layout), and the guess must not
// leave a band under the composer when the short one is up. Only the last few count, so a
// one-off short keyboard (a compact third-party one) ages out instead of pinning the guess low.
const MEM_KEEP = 3
function memWrite(store: string, key: string, kb: number): void {
  const all = memAll(store)
  const list = [...memList(all[key]), kb].slice(-MEM_KEEP)
  all[key] = list
  try { localStorage.setItem(store, JSON.stringify(all)) } catch { /* private mode / blocked storage: the estimate covers it */ }
}

/** for the composer's fold button — blur the field, which hides whatever keyboard is up.
 *  The page cannot see a keyboard go away while its height is a guess. */
export function foldKeyboard(win: Window = window, { prefix = DEFAULT_PREFIX }: PrefixOptions = {}): void {
  const el = win.document.activeElement
  if (!isEditable(el)) return
  win.dispatchEvent(new Event(`${prefix}-kb-fold`))
  ;(el as HTMLElement).blur()
}

/** touch screens only — a desktop window never has iOS's focus scroll to undo */
function coarse(win: Window): boolean {
  try { return !!win.matchMedia?.('(pointer: coarse)').matches } catch { return false }
}

const UNDO_MAX = 3

/** test hook: forget the in-memory copy of the remembered heights */
export function resetKeyboardMemory(): void { memCache.clear() }

let lastSource: KbSource = 'none'
/** where the inset on <html> came from (for telemetry) */
export function keyboardSource(): KbSource { return lastSource }

/** Start tracking; returns the function that removes every listener. Without a visualViewport it does nothing. */
export function installKeyboardInset(win: Window = window, { prefix = DEFAULT_PREFIX }: PrefixOptions = {}): () => void {
  const vv = win.visualViewport
  if (!vv) return () => {}
  const store = `${prefix}-kb-mem`
  const html = win.document.documentElement
  let raf = 0
  let last = -1
  let baseW = -1
  // the full layout height at this width; 0 = not seen yet (learned only from an
  // uncovered usable reading, so a rotation with the keyboard up cannot shrink it)
  let baseH = 0
  // the tallest full-keyboard reading of the current opening, saved when it closes
  // (never a frame of the slide animation)
  let openMax = 0
  // a hardware-only key arrived (see isHardwareKey)
  let hwKb = false
  // what the next re-read was caused by (the end reason of a fallback episode)
  let cause: KbFallbackEnd = 'other'
  let episode: (Omit<KbFallbackEpisode, 'ms' | 'end'> & { start: number }) | null = null
  // iOS scrolled the document to the caret this focus and we put it back
  let panUndone = false
  // undo attempts this focus: iOS may scroll again at once (caret still hidden) — no endless fight
  let undos = 0
  const now = () => win.performance?.now?.() ?? Date.now()
  const apply = () => {
    raf = 0
    const why = cause
    cause = 'other'
    if (win.innerWidth !== baseW) { baseW = win.innerWidth; baseH = 0; openMax = 0 }
    const editing = isEditable(win.document.activeElement)
    if (!editing) { panUndone = false; undos = 0 }
    // On focus iOS
    // scrolls the whole page to the caret (vv.offsetTop / scrollY), then the pin moves the shell
    // a second time. The shell already follows the keyboard by itself, so that scroll is undone
    // at once: the page holds still and only the composer moves, once. Never while zoomed (the
    // pan is the user's), never on a mouse/desktop window, at most UNDO_MAX times per focus.
    // panUndone (the shrunk-layout pin may apply without the scroll it needs as evidence) only
    // when the document itself had scrolled — a lone vv.offsetTop on Android is no iOS keyboard.
    if (editing && undos < UNDO_MAX && (vv.scale ?? 1) <= 1.01 && (win.scrollY > 0 || vv.offsetTop > 0) && coarse(win)) {
      if (win.scrollY > 0) panUndone = true
      undos++
      win.scrollTo(0, 0)
    }
    const plausible = plausibleReading(win.innerHeight, vv.height, vv.offsetTop)
    if (plausible && vv.height >= win.innerHeight - KB_MIN_PX) baseH = Math.max(baseH, win.innerHeight)
    const memKey = baseH ? `${baseW}x${baseH}` : ''
    const r = readKeyboard({
      innerHeight: win.innerHeight, vvHeight: vv.height, vvOffsetTop: vv.offsetTop, scale: vv.scale,
      editing, baseHeight: baseH || win.innerHeight,
      remembered: memKey ? memRead(store, memKey) : null, noFallback: hwKb, scrollY: win.scrollY, panUndone,
    })
    // an on-screen keyboard was really seen: the hardware keyboard is gone
    if (r.src === 'vv') hwKb = false
    const fallback = r.src === 'mem' || r.src === 'est'
    if (fallback && !episode) {
      episode = { start: now(), src: r.src as 'mem' | 'est', kb: r.kb, vv_ev: 0, win_ev: 0, keys: 0, k1_code: null }
    } else if (!fallback && episode) {
      endEpisode(r.src === 'vv' || plausible ? 'vv' : why)
    }
    // remembered = the whole keyboard: only a reading on the full layout height, unpanned
    if (r.src === 'vv' && r.top === 0 && win.innerHeight === baseH) openMax = Math.max(openMax, r.kb)
    if (r.src !== 'vv' && openMax > 0) { if (memKey) memWrite(store, memKey, openMax); openMax = 0 }
    lastSource = r.src
    // the pin follows every pan while open, even when the covered height holds
    if (r.kb > 0) {
      html.style.setProperty(`--${prefix}-vv-top`, `${r.top}px`)
      html.style.setProperty(`--${prefix}-vv-h`, `${r.h}px`)
    }
    // the fold button shows only while the height is a guess
    html.classList.toggle(`${prefix}-kb-guess`, fallback)
    if (r.kb === last) return
    last = r.kb
    if (r.kb === 0) { html.style.removeProperty(`--${prefix}-vv-top`); html.style.removeProperty(`--${prefix}-vv-h`) }
    html.style.setProperty(`--${prefix}-kb`, `${r.kb}px`)
    html.classList.toggle(`${prefix}-kb-open`, r.kb > 0)
    win.dispatchEvent(new CustomEvent(`${prefix}-kb`, { detail: r.kb }))
  }
  // an episode still up when the page hides is reported then (the stuck case may never end
  // otherwise); a new one starts on the next frame that is still a guess
  function endEpisode(end: KbFallbackEnd): void {
    if (!episode) return
    const { start, ...rest } = episode
    episode = null
    win.dispatchEvent(new CustomEvent<KbFallbackEpisode>(`${prefix}-kb-fallback`, { detail: { ...rest, ms: Math.round(now() - start), end } }))
  }
  const schedule = () => { if (!raf) raf = win.requestAnimationFrame(apply) }
  const onVv = () => { if (episode) episode.vv_ev++; schedule() }
  const onWin = () => { if (episode) episode.win_ev++; schedule() }
  // our own tap-blur fires focusout too: keep 'tap' as the cause
  const onFocusOut = () => { if (cause === 'other') cause = 'blur'; schedule() }
  const onFold = () => { cause = 'fold' }
  const onVisible = () => { if (win.document.visibilityState === 'hidden') endEpisode('hidden'); schedule() }
  // a fresh focus (not a move between fields) may come with a detached keyboard: guess again
  const onFocusIn = (e: FocusEvent) => { if (!isEditable(e.relatedTarget as Element | null)) hwKb = false; schedule() }
  const onKey = (e: KeyboardEvent) => {
    if (episode) {
      if (episode.keys++ === 0) episode.k1_code = !!e.code
    }
    if (!isHardwareKey(e) || hwKb) return
    hwKb = true
    cause = 'hwkey'
    schedule()
  }
  // a tap outside the field while the inset is a guess: blur it (dismisses the keyboard)
  let tap: { id: number; x: number; y: number; t: number } | null = null
  let down = 0 // pointers down now: a second finger makes it a gesture, never a tap
  const onDown = (e: PointerEvent) => {
    down++
    tap = null
    if (down > 1 || !episode || e.pointerType === 'mouse') return
    const t = e.target as Element | null
    if (!t || typeof t.closest !== 'function' || t.closest(KEEP_FOCUS)) return
    tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: now() }
  }
  const onUp = (e: PointerEvent) => {
    down = Math.max(0, down - 1)
    const d = tap
    tap = null
    if (!d || !episode || e.pointerId !== d.id) return
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP_PX || now() - d.t > TAP_MAX_MS) return
    const el = win.document.activeElement
    if (!isEditable(el)) return
    cause = 'tap'
    ;(el as HTMLElement).blur()
    schedule()
  }
  const onCancel = () => { down = Math.max(0, down - 1); tap = null }
  const doc = win.document
  vv.addEventListener('resize', onVv)
  vv.addEventListener('scroll', onVv)
  win.addEventListener('resize', onWin)
  // iOS can scroll the document to the caret instead of panning the visual viewport
  win.addEventListener('scroll', onWin, { passive: true })
  // an unusable reading only counts while a field has focus — re-read on every change
  doc.addEventListener('focusin', onFocusIn)
  doc.addEventListener('focusout', onFocusOut)
  win.addEventListener(`${prefix}-kb-fold`, onFold)
  doc.addEventListener('visibilitychange', onVisible)
  doc.addEventListener('keydown', onKey, true)
  doc.addEventListener('pointerdown', onDown, true)
  doc.addEventListener('pointerup', onUp, true)
  doc.addEventListener('pointercancel', onCancel, true)
  apply()
  return () => {
    vv.removeEventListener('resize', onVv)
    vv.removeEventListener('scroll', onVv)
    win.removeEventListener('resize', onWin)
    win.removeEventListener('scroll', onWin)
    doc.removeEventListener('focusin', onFocusIn)
    doc.removeEventListener('focusout', onFocusOut)
    win.removeEventListener(`${prefix}-kb-fold`, onFold)
    doc.removeEventListener('visibilitychange', onVisible)
    doc.removeEventListener('keydown', onKey, true)
    doc.removeEventListener('pointerdown', onDown, true)
    doc.removeEventListener('pointerup', onUp, true)
    doc.removeEventListener('pointercancel', onCancel, true)
    if (raf) win.cancelAnimationFrame(raf)
    html.classList.remove(`${prefix}-kb-guess`)
    endEpisode('hidden')
  }
}
