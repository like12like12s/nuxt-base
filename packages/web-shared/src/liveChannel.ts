// One server-push channel (EventSource) that survives what breaks a bare one: it lets go of the connection while the
// page is hidden (a browser allows 6 per host over HTTP/1.1, shared by all tabs), reconnects when the server answered
// an error (EventSource gives up for good on a non-200), starts over when the network returns (a socket that slept may
// still look open), and falls back to polling where the stream never works (no EventSource; with `helloEvent`, a proxy that
// buffers).
import type { SseEvent } from './sse.js'

/** `paused` = the page is hidden; `down` = no connection now, another try follows; `polling` = the fallback runs */
export type LiveState = 'stopped' | 'paused' | 'connecting' | 'up' | 'down' | 'polling'

export interface LiveChannelOptions {
  url: string | (() => string)
  onEvent: (e: SseEvent) => void
  /** named events to listen to, besides the unnamed ones (`message`) */
  events?: readonly string[]
  /** The stream counts as up only once this event arrived (it reaches `onEvent` too): a proxy that buffers opens the
   * stream and delivers nothing. Without it such a stream looks up. */
  helloEvent?: string
  /** no `helloEvent` this long after connecting (or after a drop, while the browser retries) = a failure */
  helloMs?: number
  /** Up. `again` = anything but the first try right after `start()` (it was up before, waited for the page to be shown,
   * or failed first): events may have been missed, load the data once. */
  onOpen?: (again: boolean) => void
  onState?: (state: LiveState) => void
  /** the fallback; runs at once, then `pollMs` after each run ended */
  poll?: () => unknown
  pollMs?: number
  /** failures in a row before `poll` takes over (until the page is shown again, the network returns, or `restart()`) */
  failsBeforePoll?: number
  /** wait before try number `fails + 1` after the server refused the stream */
  retryMs?: (fails: number) => number
}

export interface LiveChannel {
  start(): void
  stop(): void
  /** drop the connection and open a new one (the url changed) */
  restart(): void
  state(): LiveState
}

const CLOSED = 2 // EventSource.CLOSED, which a page without EventSource cannot read

export function createLiveChannel(opts: LiveChannelOptions): LiveChannel {
  const { pollMs = 15_000, failsBeforePoll = 3, helloMs = 10_000, retryMs = (n) => Math.min(2000 * 2 ** (n - 1), 16_000) } = opts
  let state: LiveState = 'stopped'
  let source: EventSource | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let fails = 0
  let missed = false
  // Every callback may call stop() or restart(). drop() starts a new round: code that goes on after a callback (or an
  // await) checks that its round is still the current one.
  let round = 0

  const set = (s: LiveState) => {
    if (s === state) return
    state = s
    opts.onState?.(s)
  }
  const drop = () => {
    round++
    clearTimeout(timer)
    source?.close()
    source = null
  }
  const pollLoop = async () => {
    const my = round
    try { await opts.poll?.() } catch { /* offline: the next round tries again */ }
    if (my === round) timer = setTimeout(pollLoop, pollMs)
  }
  const fallBack = () => {
    drop()
    if (!opts.poll) return set('down')
    const my = round
    set('polling')
    if (my === round) void pollLoop()
  }
  const open = () => {
    drop()
    if (typeof EventSource === 'undefined') return fallBack()
    const my = round
    set('connecting')
    if (my !== round) return
    const url = typeof opts.url === 'function' ? opts.url() : opts.url
    if (my !== round) return
    const s = new EventSource(url)
    source = s
    const up = () => {
      if (source !== s || state === 'up') return
      clearTimeout(timer)
      fails = 0
      const again = missed
      missed = true
      set('up')
      if (source === s) opts.onOpen?.(again)
    }
    const failed = (gone: boolean) => {
      if (source !== s) return
      clearTimeout(timer)
      fails++
      missed = true
      if (opts.poll && fails >= failsBeforePoll) return fallBack()
      if (gone) {
        drop()
        timer = setTimeout(open, retryMs(fails))
      } else if (opts.helloEvent) awaitHello() // the browser's own retry can hang as well, with no event at all
      set('down') // last: the callback may stop the channel, which clears the timer above
    }
    const awaitHello = () => {
      clearTimeout(timer)
      timer = setTimeout(() => failed(true), helloMs)
    }
    const deliver = (event: string) => (e: Event) => {
      if (source !== s) return // stopped by an earlier handler of the same burst
      if (event === opts.helloEvent) up()
      if (source === s) opts.onEvent({ event, data: (e as MessageEvent<string>).data })
    }
    for (const name of new Set(['message', ...(opts.helloEvent ? [opts.helloEvent] : []), ...(opts.events ?? [])])) s.addEventListener(name, deliver(name))
    s.onopen = () => {
      if (source !== s) return
      if (opts.helloEvent) awaitHello()
      else up()
    }
    // not CLOSED = still CONNECTING: the browser retries by itself
    s.onerror = () => failed(s.readyState === CLOSED)
    if (opts.helloEvent) awaitHello()
  }
  const fresh = () => {
    fails = 0
    if (!document.hidden) return open()
    missed = true
    drop()
    set('paused')
  }
  const again = () => {
    missed = true
    fresh()
  }
  return {
    start() {
      if (state !== 'stopped' || typeof document === 'undefined') return
      document.addEventListener('visibilitychange', again)
      window.addEventListener('online', again)
      missed = false
      fresh()
    },
    stop() {
      if (state === 'stopped') return
      document.removeEventListener('visibilitychange', again)
      window.removeEventListener('online', again)
      drop()
      set('stopped')
    },
    restart() { if (state !== 'stopped') again() },
    state: () => state,
  }
}
