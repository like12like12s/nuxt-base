// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { copyText } from '../src/clipboard'
import { useCopyFeedback } from '../src/useCopyFeedback'

const setClipboard = (value: unknown) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value })
let copied: { text: string; parent: Element | null }[] = []
let execOk = true
beforeEach(() => {
  copied = []
  execOk = true
  document.body.innerHTML = '<button id="b">Copy</button><dialog open><button id="d">Copy</button></dialog>'
  document.execCommand = vi.fn(() => {
    const ta = document.querySelector('textarea')!
    copied.push({ text: ta.value, parent: ta.parentElement })
    return execOk
  })
})
afterEach(() => { setClipboard(undefined); vi.useRealTimers() })

describe('copyText', () => {
  it('uses the clipboard API where it works', async () => {
    const writeText = vi.fn(async () => {})
    setClipboard({ writeText })
    expect(await copyText('x')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('x')
    expect(document.execCommand).not.toHaveBeenCalled()
  })
  it.each([
    ['missing (plain http)', undefined],
    ['refused', { writeText: async () => { throw new Error('NotAllowedError') } }],
  ])('falls back when the API is %s, gives the focus back and leaves nothing behind', async (_n, api) => {
    setClipboard(api)
    const b = document.querySelector<HTMLElement>('#b')!
    b.focus()
    expect(await copyText('line 1\nline 2')).toBe(true)
    expect(copied).toEqual([{ text: 'line 1\nline 2', parent: document.body }])
    expect(document.activeElement).toBe(b)
    expect(document.querySelector('textarea')).toBeNull()
  })
  it('copies from inside an open dialog: the page outside it is inert', async () => {
    document.querySelector<HTMLElement>('#d')!.focus()
    expect(await copyText('x')).toBe(true)
    expect(copied[0]!.parent!.tagName).toBe('DIALOG')
  })
  it('nothing focused (Safari does not focus a tapped button): the open modal dialog is found, not the inert page', async () => {
    const dialog = document.querySelector('dialog')!
    const all = document.querySelectorAll.bind(document)
    vi.spyOn(document, 'querySelectorAll').mockImplementation(((s: string) => (s === 'dialog:modal' ? [dialog] : all(s))) as never)
    expect(await copyText('x')).toBe(true)
    expect(copied[0]!.parent).toBe(dialog)
    vi.restoreAllMocks()
  })
  it('execCommand said true but the field never took the focus: false, unless the copy event took the text', async () => {
    vi.spyOn(HTMLTextAreaElement.prototype, 'focus').mockImplementation(() => {})
    expect(await copyText('x')).toBe(false)
    const setData = vi.fn()
    document.execCommand = () => {
      document.dispatchEvent(Object.assign(new Event('copy', { cancelable: true }), { clipboardData: { setData } }))
      return true
    }
    expect(await copyText('y')).toBe(true)
    expect(setData).toHaveBeenCalledWith('text/plain', 'y')
    document.dispatchEvent(Object.assign(new Event('copy'), { clipboardData: { setData } }))
    expect(setData, 'the listener is gone').toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })
  it('false when both ways fail, also when execCommand throws', async () => {
    execOk = false
    expect(await copyText('x')).toBe(false)
    document.execCommand = () => { throw new Error('gone') }
    expect(await copyText('x')).toBe(false)
    expect(document.querySelector('textarea')).toBeNull()
  })
})

describe('useCopyFeedback', () => {
  it('says copied for the button that was tapped, then rests; a re-tap restarts the time', async () => {
    vi.useFakeTimers()
    const scope = effectScope()
    const f = scope.run(() => useCopyFeedback(1000))!
    expect(await f.copy('x', 'a')).toBe(true)
    expect([f.copied.value, f.isCopied('a'), f.isCopied('b')]).toEqual([true, true, false])
    vi.advanceTimersByTime(900)
    await f.copy('y', 'b')
    vi.advanceTimersByTime(900)
    expect([f.isCopied('a'), f.isCopied('b')]).toEqual([false, true])
    vi.advanceTimersByTime(100)
    expect(f.copied.value).toBe(false)
    scope.stop()
  })
  it('a refused copy is `failed`, never `copied`', async () => {
    execOk = false
    const scope = effectScope()
    const f = scope.run(() => useCopyFeedback())!
    expect(await f.copy('x')).toBe(false)
    expect([f.copied.value, f.failed.value]).toEqual([false, true])
    scope.stop()
  })
  it('an older copy that settles late does not paint over the newer one', async () => {
    let release = () => {}
    const writeText = vi.fn().mockImplementationOnce(() => new Promise<void>((r) => { release = r })).mockResolvedValue(undefined)
    setClipboard({ writeText })
    const scope = effectScope()
    const f = scope.run(() => useCopyFeedback())!
    const slow = f.copy('x', 'a')
    await f.copy('y', 'b')
    release()
    await slow
    expect([f.isCopied('a'), f.isCopied('b')]).toEqual([false, true])
    scope.stop()
  })
})
