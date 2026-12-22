// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { KB_EST_FRACTION, KB_MIN_PX, KEEP_FOCUS, foldKeyboard, isHardwareKey, keyboardInset, installKeyboardInset, plausibleReading, readKeyboard, resetKeyboardMemory, type KbFallbackEpisode } from '../src/keyboardInset'

describe('keyboardInset', () => {
  it('docked on-screen keyboard: the covered height', () => {
    expect(keyboardInset(1194, 790, 0)).toBe(404)
  })
  it('iOS scrolled the layout viewport to reveal the caret: offsetTop counts as visible', () => {
    expect(keyboardInset(1194, 790, 120)).toBe(284)
  })
  it('floating / split keyboard (gap ~0) and the hardware-keyboard bar: no inset', () => {
    expect(keyboardInset(1194, 1194, 0)).toBe(0)
    expect(keyboardInset(1194, 1140, 0)).toBe(0)
    expect(keyboardInset(1194, 1194 - KB_MIN_PX + 1, 0)).toBe(0)
  })
  it('never negative (pinch zoom shrinks vv too, but offsetTop grows with it)', () => {
    expect(keyboardInset(800, 900, 0)).toBe(0)
  })
  it('pinch zoom is not a keyboard', () => {
    expect(keyboardInset(1194, 597, 300, 2)).toBe(0)
  })
})

// real readings (installed iPad app with a third-party keyboard):
// vv "1408x-32@1+0" on a 938px layout viewport — iOS reported a keyboard as tall
// as the 970px screen, and the shell was pinned to a -32px height.
describe('unusable visual viewport readings', () => {
  it('the real reading is not plausible and gives no vv inset', () => {
    expect(plausibleReading(938, -32, 0)).toBe(false)
    expect(keyboardInset(938, -32, 0)).toBe(0) // was 970: the collapsed shell
    expect(plausibleReading(938, 0, 0)).toBe(false)
    expect(plausibleReading(938, Number.NaN, 0)).toBe(false)
    expect(plausibleReading(938, 541, 0)).toBe(true) // the native keyboard on the same iPad
    expect(plausibleReading(938, 454, 0)).toBe(true)
  })
  it('a usable reading pins the shell to the visual viewport, as before', () => {
    expect(readKeyboard({ innerHeight: 938, vvHeight: 541, vvOffsetTop: 0, editing: true })).toEqual({ kb: 397, top: 0, h: 541, src: 'vv' })
    expect(readKeyboard({ innerHeight: 1194, vvHeight: 790, vvOffsetTop: 120 })).toEqual({ kb: 284, top: 120, h: 790, src: 'vv' })
  })
  it('replay: focused composer + the bogus reading → the remembered height, never a negative pin', () => {
    const r = readKeyboard({ innerHeight: 938, vvHeight: -32, vvOffsetTop: 0, editing: true, baseHeight: 938, remembered: 397 })
    expect(r).toEqual({ kb: 397, top: 0, h: 541, src: 'mem' })
  })
  it('nothing remembered: the fraction estimate of the full layout height', () => {
    const r = readKeyboard({ innerHeight: 938, vvHeight: -32, vvOffsetTop: 0, editing: true, baseHeight: 938, remembered: null })
    expect(r.src).toBe('est')
    expect(r.kb).toBe(Math.round(938 * KB_EST_FRACTION))
    expect(r.h).toBe(938 - r.kb)
    expect(r.h).toBeGreaterThan(0)
  })
  it('no field focused: an unusable reading is ignored', () => {
    expect(readKeyboard({ innerHeight: 938, vvHeight: -32, vvOffsetTop: 0, editing: false, remembered: 397 })).toEqual({ kb: 0, top: 0, h: 0, src: 'none' })
  })
  it('iOS already shrank the layout viewport (real reading "1408x-32@1+414", ih 524): only the rest is covered', () => {
    // 938 → 524 took 414 off — more than the 397 keyboard: nothing left to lift
    expect(readKeyboard({ innerHeight: 524, vvHeight: -32, vvOffsetTop: 414, editing: true, baseHeight: 938, remembered: 397 }).kb).toBe(0)
    expect(readKeyboard({ innerHeight: 800, vvHeight: -32, vvOffsetTop: 0, editing: true, baseHeight: 938, remembered: 397 })).toEqual({ kb: 259, top: 0, h: 541, src: 'mem' })
  })
  it('the fallback never covers more than KB_MAX_FRACTION of the layout viewport', () => {
    const r = readKeyboard({ innerHeight: 400, vvHeight: -32, vvOffsetTop: 0, editing: true, baseHeight: 400, remembered: 390 })
    expect(r.kb).toBe(320)
    expect(r.h).toBe(80)
  })
  it('pinch zoom is still not a keyboard', () => {
    expect(readKeyboard({ innerHeight: 938, vvHeight: -32, vvOffsetTop: 0, scale: 2, editing: true, remembered: 397 }).kb).toBe(0)
  })
})

// the installer itself: what it learns and remembers (fake window + visual viewport, rAF flushed by hand)
function fakeWin(iw: number, ih: number) {
  const vv = Object.assign(new EventTarget(), { height: ih, offsetTop: 0, scale: 1 })
  const frames: FrameRequestCallback[] = []
  const win = Object.assign(new EventTarget(), {
    innerWidth: iw, innerHeight: ih, scrollY: 0, visualViewport: vv, document,
    requestAnimationFrame: (cb: FrameRequestCallback) => { frames.push(cb); return frames.length },
    cancelAnimationFrame: () => {},
  })
  const set = (o: { vvH?: number; top?: number; ih?: number; iw?: number; sy?: number }) => {
    if (o.sy !== undefined) win.scrollY = o.sy
    if (o.vvH !== undefined) vv.height = o.vvH
    if (o.top !== undefined) vv.offsetTop = o.top
    if (o.ih !== undefined) win.innerHeight = o.ih
    if (o.iw !== undefined) win.innerWidth = o.iw
    vv.dispatchEvent(new Event('resize'))
    while (frames.length) frames.shift()!(0)
  }
  const kb = () => document.documentElement.style.getPropertyValue('--app-kb')
  const pinH = () => document.documentElement.style.getPropertyValue('--app-vv-h')
  const pinTop = () => document.documentElement.style.getPropertyValue('--app-vv-top')
  return { win: win as unknown as Window, set, kb, pinH, pinTop }
}

describe('installKeyboardInset memory', () => {
  let ta: HTMLTextAreaElement
  beforeEach(() => {
    localStorage.clear()
    resetKeyboardMemory()
    document.body.innerHTML = '<textarea></textarea><textarea></textarea>'
    ta = document.querySelector('textarea')!
  })

  it('a native opening is remembered, then the bogus reading lifts by it', () => {
    const f = fakeWin(1408, 938)
    const off = installKeyboardInset(f.win)
    ta.focus()
    f.set({ vvH: 700 }) // slide frame
    f.set({ vvH: 541 }) // settled: 397
    expect(f.kb()).toBe('397px')
    f.set({ vvH: 800 }) // closing slide frame — must not replace the 397
    f.set({ vvH: 938 })
    expect(JSON.parse(localStorage.getItem('app-kb-mem')!)).toEqual({ '1408x938': [397] })
    f.set({ vvH: -32 })
    expect(f.kb()).toBe('397px')
    expect(f.pinH()).toBe('541px')
    // focus moves to the other field: still lifted
    document.querySelectorAll('textarea')[1].focus()
    f.set({})
    expect(f.kb()).toBe('397px')
    // blur with the broken reading: nothing lifted
    ;(document.activeElement as HTMLElement).blur()
    f.set({})
    expect(f.kb()).toBe('0px')
    off()
  })

  it('a reading taken while iOS also shrank innerHeight is not remembered as the keyboard', () => {
    const f = fakeWin(1408, 938)
    const off = installKeyboardInset(f.win)
    ta.focus()
    f.set({ ih: 800, vvH: 541 }) // covered 259 of a shrunk layout viewport
    f.set({ ih: 938, vvH: 938 })
    expect(localStorage.getItem('app-kb-mem')).toBeNull()
    f.set({ vvH: -32 }) // falls back to the estimate, not 259
    expect(f.kb()).toBe(`${Math.round(938 * KB_EST_FRACTION)}px`)
    off()
  })

  it('rotating with the keyboard up does not learn the shrunk height', () => {
    const f = fakeWin(1408, 938)
    const off = installKeyboardInset(f.win)
    ta.focus()
    f.set({ iw: 938, ih: 900, vvH: -32 }) // rotated, already shrunk, broken reading
    // no full height known yet: estimate of the current height, never a negative pin
    expect(parseFloat(f.pinH())).toBeGreaterThan(0)
    f.set({ ih: 1376, vvH: 1376 }) // keyboard gone: the full portrait height is learned
    f.set({ vvH: -32 })
    expect(f.kb()).toBe(`${Math.round(1376 * KB_EST_FRACTION)}px`)
    off()
  })

  it('focused field + hardware keyboard bar, or a tiny positive bogus height', () => {
    const f = fakeWin(1408, 938)
    const off = installKeyboardInset(f.win)
    ta.focus()
    f.set({ vvH: 938 - 55 })
    expect(f.kb()).toBe('0px')
    f.set({ vvH: 10 }) // implausible (covers 99%): the estimate, not 928
    expect(f.kb()).toBe(`${Math.round(938 * KB_EST_FRACTION)}px`)
    off()
  })
})

// real readings (installed iPad app):
// kb_env "1408x-32@1+0" ih 938 kb 422 src est, and device_env rows with the SAME
// reading and no field focused — the bogus reading is not a keyboard signal. The
// hide-keyboard key leaves the caret in the field (no focusout), so the estimate
// stayed after the keyboard was gone.
describe('ending a fallback inset without a focusout', () => {
  let ta: HTMLTextAreaElement
  let episodes: KbFallbackEpisode[]
  const onEp = (e: Event) => episodes.push((e as CustomEvent<KbFallbackEpisode>).detail)
  beforeEach(() => {
    localStorage.clear()
    resetKeyboardMemory()
    document.body.innerHTML = '<div id="list" tabindex="-1"><p id="msg">hi</p><button id="btn">x</button><ul><li id="opt" role="option">/cmd</li></ul><p data-keep-kb><span id="keep">k</span></p></div><form id="f"><textarea></textarea><span id="chrome">c</span></form><textarea id="t2"></textarea>'
    ta = document.querySelector('textarea')!
    episodes = []
  })
  // a failed test must not leave its installer listening on the shared document
  let offs: Array<() => void> = []
  afterEach(() => { offs.forEach((o) => o()); offs = [] })
  const install = (f: ReturnType<typeof fakeWin>) => { const o = installKeyboardInset(f.win); offs.push(o); return o }
  const est = `${Math.round(938 * KB_EST_FRACTION)}px`
  const key = (k: string, mods: Partial<KeyboardEventInit> = {}) =>
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...mods }))
  const pointer = (type: string, el: Element, x: number, y: number, pointerType = 'touch', pointerId = 1) => {
    const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
    Object.defineProperty(e, 'pointerType', { value: pointerType })
    Object.defineProperty(e, 'pointerId', { value: pointerId })
    el.dispatchEvent(e)
  }

  it('isHardwareKey: arrows, Esc, chords — never a typed character, Tab or Shift', () => {
    const k = (key: string, m: Partial<KeyboardEvent> = {}) => isHardwareKey({ key, metaKey: false, ctrlKey: false, altKey: false, ...m })
    expect(k('ArrowDown')).toBe(true)
    expect(k('Escape')).toBe(true)
    expect(k('Meta')).toBe(true)
    expect(k('v', { metaKey: true })).toBe(true)
    expect(k('a')).toBe(false)
    expect(k('Enter')).toBe(false)
    expect(k('Backspace')).toBe(false)
    expect(k('Tab')).toBe(false)
    expect(k('Shift')).toBe(false)
  })

  it('readKeyboard: noFallback drops the guess but never a usable reading', () => {
    expect(readKeyboard({ innerHeight: 938, vvHeight: -32, vvOffsetTop: 0, editing: true, noFallback: true }).kb).toBe(0)
    expect(readKeyboard({ innerHeight: 938, vvHeight: 541, vvOffsetTop: 0, editing: true, noFallback: true }).kb).toBe(397)
  })

  it('replay: bogus reading, focused composer, a hardware-only key → the inset goes, focus stays', () => {
    const f = fakeWin(1408, 938)
    f.win.addEventListener('app-kb-fallback', onEp)
    const off = install(f)
    f.set({ vvH: -32 }) // the reading with nothing focused: no lift
    expect(f.kb()).toBe('0px')
    ta.focus()
    f.set({})
    expect(f.kb()).toBe(est) // the shortcut-bar case looks exactly like an on-screen keyboard here
    expect(document.documentElement.classList.contains('app-kb-open')).toBe(true)
    key('a') // typing proves nothing
    f.set({})
    expect(f.kb()).toBe(est)
    key('ArrowLeft')
    f.set({})
    expect(f.kb()).toBe('0px')
    expect(document.documentElement.classList.contains('app-kb-open')).toBe(false)
    expect(document.activeElement).toBe(ta)
    // focus moves to another field: still the hardware keyboard, no guess
    ;(document.getElementById('t2') as HTMLTextAreaElement).focus(); f.set({})
    expect(f.kb()).toBe('0px')
    // a fresh focus (from no field): the keyboard may be detached now — guess again
    ;(document.activeElement as HTMLElement).blur(); f.set({})
    ta.focus(); f.set({})
    expect(f.kb()).toBe(est)
    expect(episodes).toHaveLength(1)
    expect(episodes[0]).toMatchObject({ src: 'est', kb: Math.round(938 * KB_EST_FRACTION), end: 'hwkey', keys: 2 })
    off()
  })

  it('a usable on-screen reading clears the hardware flag again', () => {
    const f = fakeWin(1408, 938)
    const off = install(f)
    ta.focus()
    key('Escape')
    f.set({ vvH: -32 })
    expect(f.kb()).toBe('0px')
    f.set({ vvH: 541 }) // keyboard detached, the on-screen one is up and readable
    expect(f.kb()).toBe('397px')
    f.set({ vvH: 938 }) // closes: 397 remembered
    f.set({ vvH: -32 })
    expect(f.kb()).toBe('397px') // fallback is back (the remembered height)
    off()
  })

  it('a tap on the message list blurs the field and frees the space; a drag or a control does not', () => {
    const f = fakeWin(1408, 938)
    f.win.addEventListener('app-kb-fallback', onEp)
    const off = install(f)
    ta.focus()
    f.set({ vvH: -32 })
    expect(f.kb()).toBe(est)
    const msg = document.getElementById('msg')!
    // a scroll drag on the list: not a tap
    pointer('pointerdown', msg, 100, 300); pointer('pointerup', msg, 100, 200)
    f.set({})
    expect(document.activeElement).toBe(ta)
    // a button (send, menu) keeps the keyboard
    const btn = document.getElementById('btn')!
    pointer('pointerdown', btn, 10, 10); pointer('pointerup', btn, 10, 10)
    // the composer form's own chrome keeps it too
    const chrome = document.getElementById('chrome')!
    pointer('pointerdown', chrome, 10, 10); pointer('pointerup', chrome, 10, 10)
    // a slash-menu option (role=option, outside the form) and an opted-out block keep it
    const opt = document.getElementById('opt')!
    pointer('pointerdown', opt, 10, 10); pointer('pointerup', opt, 10, 10)
    const keep = document.getElementById('keep')!
    pointer('pointerdown', keep, 10, 10); pointer('pointerup', keep, 10, 10)
    // a long press is not a tap
    const realNow = Date.now
    pointer('pointerdown', msg, 100, 300)
    Date.now = () => realNow() + 700 // the fake window has no performance: the installer reads Date.now
    pointer('pointerup', msg, 100, 300)
    Date.now = realNow
    // a second finger makes it a gesture: lifting finger 1 at finger 2's spot is no tap
    pointer('pointerdown', msg, 100, 300, 'touch', 1); pointer('pointerdown', msg, 300, 300, 'touch', 2)
    pointer('pointerup', msg, 300, 300, 'touch', 1); pointer('pointerup', msg, 300, 300, 'touch', 2)
    // a cancelled pointer (iOS took it for a scroll) is not a tap
    pointer('pointerdown', msg, 100, 300); pointer('pointercancel', msg, 100, 300); pointer('pointerup', msg, 100, 300)
    // a mouse/trackpad click is the hardware path, not ours
    pointer('pointerdown', msg, 100, 300, 'mouse'); pointer('pointerup', msg, 100, 300, 'mouse')
    f.set({})
    expect(document.activeElement).toBe(ta)
    expect(f.kb()).toBe(est)
    // a tap
    pointer('pointerdown', msg, 100, 300); pointer('pointerup', msg, 103, 302)
    f.set({})
    expect(document.activeElement).not.toBe(ta)
    expect(f.kb()).toBe('0px')
    expect(episodes.map((e) => e.end)).toEqual(['tap'])
    off()
  })

  it('no fallback, no tap-blur: a normal keyboard reading keeps native behaviour', () => {
    const f = fakeWin(1408, 938)
    const off = install(f)
    ta.focus()
    f.set({ vvH: 541 })
    const msg = document.getElementById('msg')!
    pointer('pointerdown', msg, 100, 300); pointer('pointerup', msg, 100, 300)
    expect(document.activeElement).toBe(ta)
    expect(f.kb()).toBe('397px')
    off()
  })

  it('blur ends the episode as blur; a readable viewport ends it as vv', () => {
    const f = fakeWin(1408, 938)
    f.win.addEventListener('app-kb-fallback', onEp)
    const off = install(f)
    ta.focus()
    f.set({ vvH: -32 })
    ta.blur()
    f.set({})
    ta.focus()
    f.set({})
    f.set({ vvH: 938 })
    expect(episodes.map((e) => e.end)).toEqual(['blur', 'vv'])
    expect(episodes[1].vv_ev).toBeGreaterThan(0)
    off()
  })
})

describe('fallback episode telemetry', () => {
  beforeEach(() => {
    localStorage.clear()
    resetKeyboardMemory()
    document.body.innerHTML = '<textarea></textarea>'
  })
  it('an episode still up when the page hides is reported as hidden; teardown reports too', () => {
    const f = fakeWin(1408, 938)
    const eps: KbFallbackEpisode[] = []
    f.win.addEventListener('app-kb-fallback', (e) => eps.push((e as CustomEvent<KbFallbackEpisode>).detail))
    const off = installKeyboardInset(f.win)
    document.querySelector('textarea')!.focus()
    f.set({ vvH: -32 })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    delete (document as { visibilityState?: string }).visibilityState // the prototype's own again
    expect(eps.map((e) => e.end)).toEqual(['hidden'])
    f.set({}) // back, still a guess: a new episode
    off()
    expect(eps.map((e) => e.end)).toEqual(['hidden', 'hidden'])
    expect(Object.keys(eps[0]).sort()).toEqual(['end', 'k1_code', 'kb', 'keys', 'ms', 'src', 'vv_ev', 'win_ev'])
  })
  it('KEEP_FOCUS is a valid selector list', () => {
    expect(() => document.querySelector(KEEP_FOCUS)).not.toThrow()
  })
})

// a real reading (installed iPad app, first opening after a
// boot): ih 591, vv "1408x541@1+348", scroll_y 348 on a 938 layout — iOS shrank the layout
// viewport and scrolled the document; the old read gave kb 0 (header at -348, shell bottom
// under the keyboard). 39 s later the same keyboard read the usual way: vv 541@+0, kb 398.
describe('shrunk layout viewport + document scroll', () => {
  const row = { innerHeight: 591, vvHeight: 541, vvOffsetTop: 348, scrollY: 348, editing: true, baseHeight: 938 }
  it('replay: the keyboard is the full layout less the visual viewport, pinned at the visible top', () => {
    expect(readKeyboard(row)).toEqual({ kb: 397, top: 0, h: 541, src: 'vv' })
  })
  it('the other real readings of this mode (ih 454 +484, ih 541 +397) read the same keyboards', () => {
    expect(readKeyboard({ innerHeight: 454, vvHeight: 454, vvOffsetTop: 484, scrollY: 484, editing: true, baseHeight: 938 })).toEqual({ kb: 484, top: 0, h: 454, src: 'vv' })
    expect(readKeyboard({ innerHeight: 541, vvHeight: 541, vvOffsetTop: 397, scrollY: 398, editing: true, baseHeight: 938 })).toEqual({ kb: 397, top: 0, h: 541, src: 'vv' })
  })
  it('the pin top never leaves the layout viewport', () => {
    expect(readKeyboard({ ...row, scrollY: 1 }).top).toBe(50) // 591 - 541
  })
  it('a shorter window with no document scroll is no iOS keyboard (Android resizes-content, desktop DevTools)', () => {
    expect(readKeyboard({ innerHeight: 560, vvHeight: 560, vvOffsetTop: 0, scrollY: 0, editing: true, baseHeight: 900 }).kb).toBe(0)
    expect(readKeyboard({ innerHeight: 800, vvHeight: 800, vvOffsetTop: 0, scrollY: 0, editing: true, baseHeight: 1000 }).kb).toBe(0)
    expect(readKeyboard({ ...row, scrollY: 0 }).kb).toBe(0)
  })
  it('no focused field, a small shrink (URL bar), no base yet, or pinch zoom: nothing', () => {
    expect(readKeyboard({ ...row, editing: false }).kb).toBe(0)
    expect(readKeyboard({ ...row, innerHeight: 938 - KB_MIN_PX + 1, vvHeight: 938 - KB_MIN_PX + 1, vvOffsetTop: 0, scrollY: 0 }).kb).toBe(0)
    expect(readKeyboard({ ...row, baseHeight: undefined }).kb).toBe(0)
    expect(readKeyboard({ ...row, scale: 2 }).kb).toBe(0)
  })
  it('a normal docked reading is unchanged', () => {
    expect(readKeyboard({ innerHeight: 938, vvHeight: 541, vvOffsetTop: 0, scrollY: 0, editing: true, baseHeight: 938 })).toEqual({ kb: 397, top: 0, h: 541, src: 'vv' })
  })
  it('installer replay: open in this mode → pinned; closed → the shell grows back to full', () => {
    localStorage.clear()
    resetKeyboardMemory()
    document.body.innerHTML = '<textarea></textarea>'
    const ta = document.querySelector('textarea')!
    const f = fakeWin(1408, 938)
    const off = installKeyboardInset(f.win) // learns the full 938 layout
    ta.focus()
    f.set({ ih: 591, vvH: 541, top: 348, sy: 348 })
    expect(f.kb()).toBe('397px')
    expect(f.pinH()).toBe('541px')
    expect(f.pinTop()).toBe('0px')
    expect(document.documentElement.classList.contains('app-kb-open')).toBe(true)
    // never remembered as the whole keyboard (not a full-layout reading)
    f.set({ ih: 938, vvH: 938, top: 0, sy: 0 })
    expect(f.kb()).toBe('0px')
    expect(f.pinH()).toBe('')
    expect(document.documentElement.classList.contains('app-kb-open')).toBe(false)
    expect(localStorage.getItem('app-kb-mem')).toBeNull()
    off()
    ta.remove()
  })
})

// guess LOW + a fold-keyboard button; and no iOS document scroll
// on focus (the page moved twice: iOS's scroll to the caret, then the pin).
describe('guess low, fold button, no document scroll', () => {
  let ta: HTMLTextAreaElement
  const episodes: KbFallbackEpisode[] = []
  const onEp = (e: Event) => episodes.push((e as CustomEvent<KbFallbackEpisode>).detail)
  beforeEach(() => {
    localStorage.clear()
    resetKeyboardMemory()
    episodes.length = 0
    document.body.innerHTML = '<textarea></textarea>'
    ta = document.querySelector('textarea')!
  })
  afterEach(() => { document.documentElement.classList.remove('app-kb-guess') })

  const openClose = (f: ReturnType<typeof fakeWin>, vvH: number) => {
    ta.focus(); f.set({ vvH }); f.set({ vvH: 938 }); ta.blur(); f.set({})
  }
  it('replay: keyboards of 484 then 398 (and 484 again) on this iPad → the guess is 398, not the last', () => {
    const f = fakeWin(1408, 938)
    const off = installKeyboardInset(f.win)
    openClose(f, 454) // 484
    openClose(f, 541) // 398
    openClose(f, 454) // 484 again: never raises the guess
    expect(JSON.parse(localStorage.getItem('app-kb-mem')!)).toEqual({ '1408x938': [484, 397, 484] })
    ta.focus(); f.set({ vvH: -32 })
    expect(f.kb()).toBe('397px') // the last one would guess 484 here: an 86px band under the composer
    off()
  })
  it('a one-off short keyboard ages out after 3 openings (the guess can grow back)', () => {
    const f = fakeWin(1408, 938)
    const off = installKeyboardInset(f.win)
    openClose(f, 688) // a compact keyboard: 250
    openClose(f, 541); openClose(f, 541)
    ta.focus(); f.set({ vvH: -32 })
    expect(f.kb()).toBe('250px')
    ta.blur(); f.set({ vvH: 938 })
    openClose(f, 541)
    ta.focus(); f.set({ vvH: -32 })
    expect(f.kb()).toBe('397px')
    off()
  })
  it('an older build\'s single stored number still reads', () => {
    localStorage.setItem('app-kb-mem', JSON.stringify({ '1408x938': 420 }))
    resetKeyboardMemory()
    const f = fakeWin(1408, 938)
    const off = installKeyboardInset(f.win)
    f.set({}); ta.focus(); f.set({ vvH: -32 })
    expect(f.kb()).toBe('420px')
    off()
  })
  it('nothing remembered: the low end of the real readings (0.42)', () => {
    expect(KB_EST_FRACTION).toBe(0.42)
    expect(readKeyboard({ innerHeight: 938, vvHeight: -32, vvOffsetTop: 0, editing: true, baseHeight: 938 }).kb).toBe(394)
  })
  it('html.app-kb-guess only while the height is a guess; the fold button ends it (end: fold)', () => {
    const f = fakeWin(1408, 938)
    f.win.addEventListener('app-kb-fallback', onEp)
    const off = installKeyboardInset(f.win)
    ta.focus(); f.set({ vvH: 541 })
    expect(document.documentElement.classList.contains('app-kb-guess')).toBe(false) // a real reading
    f.set({ vvH: -32 })
    expect(document.documentElement.classList.contains('app-kb-guess')).toBe(true)
    foldKeyboard(f.win)
    f.set({})
    expect(document.activeElement).not.toBe(ta)
    expect(f.kb()).toBe('0px')
    expect(document.documentElement.classList.contains('app-kb-guess')).toBe(false)
    expect(episodes.map((e) => e.end)).toEqual(['fold'])
    off()
  })
  it('foldKeyboard with no field focused does nothing', () => {
    const f = fakeWin(1408, 938)
    let fired = 0
    f.win.addEventListener('app-kb-fold', () => fired++)
    foldKeyboard(f.win)
    expect(fired).toBe(0)
  })

  /** a touch window whose scrollTo puts iOS's pan back, like WebKit does */
  function touchWin(iw: number, ih: number, coarse = true) {
    const f = fakeWin(iw, ih)
    const w = f.win as unknown as { matchMedia: (q: string) => { matches: boolean }; scrollTo: (x: number, y: number) => void; scrollY: number; visualViewport: { offsetTop: number } }
    let calls = 0
    w.matchMedia = () => ({ matches: coarse })
    w.scrollTo = () => { calls++; w.scrollY = 0; w.visualViewport.offsetTop = 0 }
    return { ...f, calls: () => calls }
  }
  it('iOS pans the page to the caret → put back at once; the shell is pinned at the top, one move', () => {
    const f = touchWin(390, 664)
    const off = installKeyboardInset(f.win)
    ta.focus()
    f.set({ vvH: 274, top: 120 }) // iPhone: 390 keyboard, iOS panned 120 to the caret
    expect(f.calls()).toBe(1)
    expect(f.kb()).toBe('390px')
    expect(f.pinTop()).toBe('0px')
    expect(f.pinH()).toBe('274px')
    off()
  })
  it('the shrunk-layout mode still pins after its scroll was put back', () => {
    const f = touchWin(1408, 938)
    const off = installKeyboardInset(f.win)
    ta.focus()
    f.set({ ih: 591, vvH: 541, top: 348, sy: 348 })
    expect(f.calls()).toBe(1)
    expect(f.kb()).toBe('397px')
    expect(f.pinTop()).toBe('0px')
    ta.blur(); f.set({ ih: 938, vvH: 938 })
    expect(f.kb()).toBe('0px')
    off()
  })
  it('iOS scrolls back each time: at most 3 undos per focus, no endless fight', () => {
    const f = touchWin(390, 664)
    const w = f.win as unknown as { scrollTo: () => void; scrollY: number }
    let calls = 0
    w.scrollTo = () => { calls++ } // iOS keeps the page where it is
    const off = installKeyboardInset(f.win)
    ta.focus()
    for (let i = 0; i < 6; i++) f.set({ vvH: 274, top: 120, sy: 120 })
    expect(calls).toBe(3)
    ta.blur(); f.set({}); ta.focus(); f.set({ vvH: 274, top: 120, sy: 120 })
    expect(calls).toBe(4) // a new focus gets its own tries
    off()
  })
  it('Android resizes-content with a lone vv.offsetTop (no document scroll): no shrunk-layout lift', () => {
    const f = touchWin(412, 915)
    const off = installKeyboardInset(f.win)
    f.set({})
    ta.focus()
    f.set({ ih: 600, vvH: 600, top: 8 }) // the layout already shrank for the keyboard
    f.set({ ih: 600, vvH: 600 })
    expect(f.kb()).toBe('0px')
    off()
  })
  it('never on a desktop window, with no field focused, or while pinch-zoomed', () => {
    const d = touchWin(1280, 800, false)
    let off = installKeyboardInset(d.win)
    ta.focus(); d.set({ vvH: 500, top: 50 })
    expect(d.calls()).toBe(0)
    off()
    const t = touchWin(390, 664)
    off = installKeyboardInset(t.win)
    ta.blur(); t.set({ vvH: 664, top: 40 })
    expect(t.calls()).toBe(0)
    ta.focus()
    ;(t.win.visualViewport as unknown as { scale: number }).scale = 2
    t.set({ vvH: 300, top: 200 })
    expect(t.calls()).toBe(0)
    off()
  })
})
