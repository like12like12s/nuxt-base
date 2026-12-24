// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPoll, kickAllPolls, setPollVisSkip } from '../src/poll'

let hidden = false
beforeEach(() => {
  vi.useFakeTimers()
  hidden = false
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
})
afterEach(() => { vi.useRealTimers() })
const setHidden = (h: boolean) => { hidden = h; document.dispatchEvent(new Event('visibilitychange')) }

describe('createPoll (pauses while hidden, catches up once on return)', () => {
  it('ticks while visible, stops while hidden, fires once on visible, resumes', () => {
    const fn = vi.fn()
    const p = createPoll(fn, 1000)
    p.start()
    vi.advanceTimersByTime(3000)
    expect(fn).toHaveBeenCalledTimes(3)
    setHidden(true)
    vi.advanceTimersByTime(60_000)
    expect(fn).toHaveBeenCalledTimes(3) // zero calls while hidden
    setHidden(false)
    expect(fn).toHaveBeenCalledTimes(4) // one catch-up on return
    vi.advanceTimersByTime(2000)
    expect(fn).toHaveBeenCalledTimes(6)
    p.stop()
    vi.advanceTimersByTime(5000)
    setHidden(true); setHidden(false)
    expect(fn).toHaveBeenCalledTimes(6) // stopped = no timer, no visibility catch-up
  })

  it('kick runs now and restarts the cadence; ignored while hidden', () => {
    const fn = vi.fn()
    const p = createPoll(fn, 1000)
    p.start()
    vi.advanceTimersByTime(900)
    p.kick()
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(900)
    expect(fn).toHaveBeenCalledTimes(1) // cadence restarted at the kick
    vi.advanceTimersByTime(100)
    expect(fn).toHaveBeenCalledTimes(2)
    setHidden(true)
    p.kick()
    expect(fn).toHaveBeenCalledTimes(2)
    p.stop()
  })

  it('starting while hidden arms nothing until visible', () => {
    hidden = true
    const fn = vi.fn()
    const p = createPoll(fn, 1000, { immediate: true })
    p.start()
    vi.advanceTimersByTime(10_000)
    expect(fn).not.toHaveBeenCalled()
    setHidden(false)
    expect(fn).toHaveBeenCalledTimes(1)
    p.stop()
  })
})

describe('createPoll backoff', () => {
  it('re-arms with the growing gap instead of the fixed interval', () => {
    const fn = vi.fn()
    const p = createPoll(fn, 999, { backoff: (n) => 1000 * 2 ** n })
    p.start()
    vi.advanceTimersByTime(999)
    expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fn).toHaveBeenCalledTimes(1) // after 1s
    vi.advanceTimersByTime(1999)
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(fn).toHaveBeenCalledTimes(2) // then 2s
    vi.advanceTimersByTime(4000)
    expect(fn).toHaveBeenCalledTimes(3) // then 4s
    p.stop()
  })
  it('a stop + start resets the backoff to its first gap', () => {
    const fn = vi.fn()
    const p = createPoll(fn, 999, { backoff: (n) => 1000 * 2 ** n })
    p.start()
    vi.advanceTimersByTime(7000) // runs at 1s, 3s, 7s
    expect(fn).toHaveBeenCalledTimes(3)
    p.stop()
    p.start()
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(4) // back to the 1s gap
    p.stop()
  })
  it('pauses while hidden and catches up once on return, like every poll', () => {
    const fn = vi.fn()
    const p = createPoll(fn, 999, { backoff: (n) => 1000 * 2 ** n })
    p.start()
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(1)
    setHidden(true)
    vi.advanceTimersByTime(30_000)
    expect(fn).toHaveBeenCalledTimes(1) // zero while hidden
    setHidden(false)
    expect(fn).toHaveBeenCalledTimes(2) // one catch-up on return
    p.stop()
  })
})

describe('a failing body and the catch-up of a whole app', () => {
  it('a body that throws or rejects keeps the cadence', async () => {
    let n = 0
    const p = createPoll(() => { n++; if (n === 1) throw new Error('sync'); return Promise.reject(new Error('async')) }, 1000)
    p.start()
    await vi.advanceTimersByTimeAsync(3000)
    expect(n).toBe(3)
    p.stop()
  })
  it('kickAllPolls runs every started poll and waits; setPollVisSkip leaves the return to it', async () => {
    let done = false
    const slow = createPoll(() => new Promise<void>((r) => setTimeout(() => { done = true; r() }, 50)), 10_000)
    const stopped = vi.fn()
    createPoll(stopped, 10_000)
    slow.start()
    const all = kickAllPolls()
    await vi.advanceTimersByTimeAsync(50)
    await all
    expect(done).toBe(true)
    expect(stopped).not.toHaveBeenCalled()
    slow.stop()

    const fn = vi.fn()
    const p = createPoll(fn, 1000)
    p.start()
    setPollVisSkip(() => true)
    setHidden(true); setHidden(false)
    expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(fn, 'the cadence goes on').toHaveBeenCalledTimes(1)
    setPollVisSkip(() => false)
    p.stop()
  })
})
