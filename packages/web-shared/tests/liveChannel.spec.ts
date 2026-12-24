// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLiveChannel, type LiveChannel, type LiveChannelOptions } from '../src/liveChannel'

class FakeSource extends EventTarget {
  static all: FakeSource[] = []
  readyState = 0
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(public url: string) { super(); FakeSource.all.push(this) }
  open() { this.readyState = 1; this.onopen?.() }
  /** closed = the server answered an error: EventSource gives up. Else it retries by itself. */
  fail(closed: boolean) { this.readyState = closed ? 2 : 0; this.onerror?.() }
  send(event: string, data: string) { this.dispatchEvent(new MessageEvent(event, { data })) }
  close() { this.readyState = 2 }
}
const last = () => FakeSource.all.at(-1)!
const openCount = () => FakeSource.all.filter((s) => s.readyState !== 2).length

let hidden = false
const setHidden = (h: boolean) => { hidden = h; document.dispatchEvent(new Event('visibilitychange')) }
beforeEach(() => {
  vi.useFakeTimers()
  FakeSource.all = []
  hidden = false
  vi.stubGlobal('EventSource', FakeSource)
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
})
let stop = () => {}
afterEach(() => { stop(); vi.useRealTimers(); vi.unstubAllGlobals() })

function make(opts: Partial<LiveChannelOptions> = {}) {
  const log: string[] = []
  const ch: LiveChannel = createLiveChannel({
    url: '/stream',
    onEvent: (e) => log.push(`${e.event}:${e.data}`),
    onOpen: (again) => log.push(again ? 'open again' : 'open'),
    ...opts,
  })
  stop = ch.stop
  ch.start()
  return { ch, log }
}

describe('createLiveChannel', () => {
  it('delivers unnamed and listed events; start twice opens one stream', () => {
    const { ch, log } = make({ events: ['change'] })
    ch.start()
    expect(FakeSource.all).toHaveLength(1)
    last().open()
    last().send('message', '1')
    last().send('change', '2')
    last().send('other', '3')
    expect(log).toEqual(['open', 'message:1', 'change:2'])
    expect(ch.state()).toBe('up')
  })

  it('a hidden page holds no connection; back again it says so, to load what was missed', () => {
    const { ch, log } = make()
    last().open()
    setHidden(true)
    expect(openCount()).toBe(0)
    expect(ch.state()).toBe('paused')
    setHidden(false)
    last().open()
    expect(log).toEqual(['open', 'open again'])
  })

  it('started while hidden: connects when shown', () => {
    hidden = true
    make()
    expect(FakeSource.all).toHaveLength(0)
    setHidden(false)
    expect(openCount()).toBe(1)
  })

  it('a refused stream is tried again with a growing gap, up to 16 s', () => {
    const { ch } = make()
    const gaps: number[] = []
    for (let i = 0; i < 5; i++) {
      const n = FakeSource.all.length
      last().fail(true)
      expect(ch.state()).toBe('down')
      let ms = 0
      while (FakeSource.all.length === n) { vi.advanceTimersByTime(1000); ms += 1000 }
      gaps.push(ms)
    }
    expect(gaps).toEqual([2000, 4000, 8000, 16_000, 16_000])
  })

  it('a dropped connection the browser retries itself is left to it', () => {
    const { ch, log } = make()
    last().open()
    last().fail(false)
    expect(ch.state()).toBe('down')
    vi.advanceTimersByTime(60_000)
    expect(FakeSource.all).toHaveLength(1)
    last().open()
    expect(log).toEqual(['open', 'open again'])
  })

  it('polls after 3 failures in a row, and tries the stream again when the page returns', async () => {
    const poll = vi.fn(async () => {})
    const { ch } = make({ poll, pollMs: 1000 })
    last().fail(true); vi.advanceTimersByTime(2000)
    last().fail(true); vi.advanceTimersByTime(4000)
    expect(poll).not.toHaveBeenCalled()
    last().fail(true)
    expect(ch.state()).toBe('polling')
    expect(poll).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(3000)
    expect(poll).toHaveBeenCalledTimes(4)
    setHidden(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(poll, 'hidden: no requests').toHaveBeenCalledTimes(4)
    setHidden(false)
    last().open()
    expect(ch.state()).toBe('up')
    await vi.advanceTimersByTimeAsync(5000)
    expect(poll).toHaveBeenCalledTimes(4)
  })

  it('a poll that ends after the channel stopped does not arm another; a rejected one does not end the loop', async () => {
    let release = () => {}
    const poll = vi.fn().mockRejectedValueOnce(new Error('offline')).mockImplementation(() => new Promise<void>((r) => { release = r }))
    const { ch } = make({ poll, pollMs: 1000, failsBeforePoll: 1 })
    last().fail(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(poll).toHaveBeenCalledTimes(2)
    ch.stop()
    release()
    await vi.advanceTimersByTimeAsync(5000)
    expect(poll).toHaveBeenCalledTimes(2)
  })

  it('helloEvent: an open stream that delivers nothing is not up', () => {
    const { ch, log } = make({ helloEvent: 'hello' })
    last().open()
    expect(ch.state()).toBe('connecting')
    last().send('hello', '{}')
    expect(ch.state()).toBe('up')
    expect(log).toEqual(['open', 'hello:{}'])
  })

  it('helloEvent that never comes (a proxy that buffers) counts as a failure, up to the fallback', () => {
    const poll = vi.fn()
    const { ch, log } = make({ helloEvent: 'hello', helloMs: 1000, retryMs: () => 1, poll, pollMs: 1e6 })
    for (let i = 0; i < 3; i++) {
      last().open()
      vi.advanceTimersByTime(1000)
      expect(openCount()).toBe(0)
      vi.advanceTimersByTime(1)
    }
    expect(ch.state()).toBe('polling')
    expect(poll).toHaveBeenCalledTimes(1)
    expect(log).toEqual([])
  })
  it('helloEvent: a retry of the browser that hangs without any event is given up', () => {
    const poll = vi.fn()
    const { ch } = make({ helloEvent: 'hello', helloMs: 1000, retryMs: () => 1, poll, pollMs: 1e6 })
    last().open()
    last().send('hello', '')
    last().fail(false) // dropped; the browser reconnects, the proxy holds the headers back
    expect(ch.state()).toBe('down')
    vi.advanceTimersByTime(1000)
    vi.advanceTimersByTime(1)
    expect(FakeSource.all.length).toBe(2)
    expect(openCount()).toBe(1)
    vi.advanceTimersByTime(1000)
    expect(ch.state()).toBe('polling')
    expect(poll).toHaveBeenCalledTimes(1)
  })
  it('helloEvent in time: the wait is over for good', () => {
    const { ch } = make({ helloEvent: 'hello', helloMs: 1000 })
    last().open()
    last().send('hello', '')
    vi.advanceTimersByTime(60_000)
    expect(ch.state()).toBe('up')
    expect(FakeSource.all).toHaveLength(1)
  })

  it.each([
    ['started while hidden', () => { hidden = true }, () => setHidden(false)],
    ['the first try failed', () => {}, () => { last().fail(true); vi.advanceTimersByTime(2000) }],
    ['the network returned before the first open', () => {}, () => window.dispatchEvent(new Event('online'))],
  ])('a late first connection says `again`: %s', (_n, before, then) => {
    before()
    const { log } = make()
    then()
    last().open()
    expect(log).toEqual(['open again'])
  })

  describe('stop() and restart() from inside a callback hold', () => {
    const quiet = (poll: ReturnType<typeof vi.fn>) => {
      const n = FakeSource.all.length
      vi.advanceTimersByTime(120_000)
      expect(FakeSource.all).toHaveLength(n)
      expect(openCount()).toBe(0)
      expect(poll).not.toHaveBeenCalled()
    }
    it.each(['connecting', 'up', 'down', 'polling'] as const)('onState(%s) -> stop()', (at) => {
      const poll = vi.fn()
      const { ch, log } = make({ poll, pollMs: 10, failsBeforePoll: at === 'polling' ? 1 : 9, onState: (s) => { if (s === at) stop() } })
      if (at !== 'connecting') { if (at === 'up') last().open(); else last().fail(true) }
      expect(ch.state()).toBe('stopped')
      quiet(poll)
      expect(log).toEqual([])
    })
    it('the url function and onOpen -> stop(): nothing opens, the hello is not delivered', () => {
      const poll = vi.fn()
      make({ poll, url: () => { stop(); return '/x' } })
      quiet(poll)
      const { log } = make({ helloEvent: 'hello', onOpen: () => stop() })
      last().send('hello', '1')
      expect(log).toEqual([])
      quiet(poll)
    })
    it('onState(down) -> restart(): one connection, and it stays', () => {
      let once = true
      const { ch } = make({ onState: (s) => { if (s === 'down' && once) { once = false; ch.restart() } } })
      last().fail(true)
      expect(openCount()).toBe(1)
      last().open()
      vi.advanceTimersByTime(60_000)
      expect(FakeSource.all).toHaveLength(2)
      expect(ch.state()).toBe('up')
    })
  })

  it('the network returning starts over: a socket that slept may still look open', () => {
    make()
    last().open()
    window.dispatchEvent(new Event('online'))
    expect(FakeSource.all).toHaveLength(2)
    expect(openCount()).toBe(1)
  })

  it('stop() during the wait for a retry: nothing opens later, and a late event is not delivered', () => {
    const { ch, log } = make()
    const s = last()
    s.open()
    s.fail(true)
    ch.stop()
    vi.advanceTimersByTime(60_000)
    setHidden(false)
    s.send('message', 'late')
    expect(FakeSource.all).toHaveLength(1)
    expect(log).toEqual(['open'])
  })

  it('restart() reads the url again', () => {
    let id = 1
    const { ch } = make({ url: () => `/s/${id}` })
    id = 2
    ch.restart()
    expect(FakeSource.all.map((s) => s.url)).toEqual(['/s/1', '/s/2'])
    expect(openCount()).toBe(1)
  })

  it('no EventSource: polls at once, or stays down without a poll', () => {
    vi.stubGlobal('EventSource', undefined)
    const poll = vi.fn()
    expect(make({ poll }).ch.state()).toBe('polling')
    expect(poll).toHaveBeenCalledTimes(1)
    stop()
    expect(make().ch.state()).toBe('down')
  })
})
