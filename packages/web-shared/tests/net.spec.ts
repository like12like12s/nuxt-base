// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBackSignal, type BackSignal } from '../src/net'

let now = 1_000_000
let online = true
let hidden = false
let net: BackSignal
const setHidden = (h: boolean) => { hidden = h; document.dispatchEvent(new Event('visibilitychange')) }
beforeEach(() => {
  online = true
  hidden = false
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  net = createBackSignal()
})
afterEach(() => { net.stop(); vi.restoreAllMocks() })

describe('createBackSignal', () => {
  it('counts a return to the foreground and `online`, not going hidden', () => {
    setHidden(true)
    expect(net.backCount.value).toBe(0)
    setHidden(false)
    expect(net.backCount.value).toBe(1)
    now += 60_000
    window.dispatchEvent(new Event('online'))
    expect(net.backCount.value).toBe(2)
  })
  it('two signals of one return count once', () => {
    setHidden(false)
    now += 400
    net.noteOnline()
    expect(net.backCount.value).toBe(1)
  })
  it('shown while still offline, online 400 ms later: online is a new chance', () => {
    online = false
    setHidden(false)
    now += 400
    online = true
    net.noteOnline()
    expect(net.backCount.value).toBe(2)
  })
  it('a drop and a return inside the window: the return counts', () => {
    setHidden(false)
    now += 300
    window.dispatchEvent(new Event('offline'))
    now += 300
    net.noteOnline()
    expect(net.backCount.value).toBe(2)
  })
  it('manualRetry always counts; stop() ends it all', () => {
    net.noteOnline()
    net.manualRetry()
    expect(net.backCount.value).toBe(2)
    net.stop()
    now += 60_000
    setHidden(false)
    window.dispatchEvent(new Event('online'))
    expect(net.backCount.value).toBe(2)
  })
  it('listenOnline: false leaves `online` to the app', () => {
    const own = createBackSignal({ listenOnline: false })
    window.dispatchEvent(new Event('online'))
    expect(own.backCount.value).toBe(0)
    own.noteOnline()
    expect(own.backCount.value).toBe(1)
    own.stop()
  })
})
